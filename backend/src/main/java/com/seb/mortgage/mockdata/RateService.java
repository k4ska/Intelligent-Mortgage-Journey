package com.seb.mortgage.mockdata;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import java.io.IOException;
import java.io.StringReader;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/**
 * Published six-month Euribor, with a cached value and a mock fallback.
 * Fixed rates remain mock data.
 */
@Service
public class RateService {

	private static final Logger log = LoggerFactory.getLogger(RateService.class);

	private static final double DEFAULT_EURIBOR_6M_PCT = 2.1;

	private static final String DEFAULT_URL =
			"https://api.statistiken.bundesbank.de/rest/data/"
			+ "BBIG1/D.D0.EUR.MMKT.EURIBOR.M06.BID._Z"
			+ "?lastNObservations=10&format=sdmx_generic_xml";

	private static final String SDMX_GENERIC =
			"http://www.sdmx.org/resources/sdmxml/schemas/v2_1/data/generic";

	private static final Duration TIMEOUT = Duration.ofSeconds(5);

	public record Rate(String rateType, int fixedYears, double annualRatePct, String note) {}

	private record Observation(LocalDate date, double ratePct) {}

	private final boolean enabled;
	private final double fallback;
	private final URI url;
	private final HttpClient client;

	private volatile Observation latest;

	/** The deterministic rate used by existing plain unit tests. */
	public RateService() {
		this(false, DEFAULT_EURIBOR_6M_PCT, DEFAULT_URL);
	}

	@Autowired
	public RateService(
			@Value("${APP_EURIBOR_ENABLED:false}") boolean enabled,
			@Value("${APP_EURIBOR_FALLBACK_PCT:2.1}") double fallback) {

		this(enabled, fallback, DEFAULT_URL);
	}

	/** Testable without contacting the external provider. */
	RateService(boolean enabled, double fallback, String url) {
		if (!validRate(fallback)) {
			throw new IllegalArgumentException("Invalid Euribor fallback percentage");
		}

		this.enabled = enabled;
		this.fallback = round2(fallback);
		this.url = URI.create(url);
		this.client = enabled
				? HttpClient.newBuilder().connectTimeout(TIMEOUT).build()
				: null;

		log.info("Euribor updates {}. Initial fallback: {}%",
				enabled ? "enabled" : "disabled", this.fallback);
	}

	/**
	 * Refresh immediately after startup, then six hours after
	 * each attempt by default.
	 */
	@Scheduled(fixedDelayString = "${APP_EURIBOR_REFRESH_MS:21600000}")
	public synchronized void refresh() {
		if (!enabled) {
			return;
		}

		try {
			HttpRequest request = HttpRequest.newBuilder(url)
					.timeout(TIMEOUT)
					.header("Accept", "application/xml")
					.GET()
					.build();

			var pending = client.sendAsync(
					request, HttpResponse.BodyHandlers.ofString());

			HttpResponse<String> response;

			try {
				response = pending.get(
						TIMEOUT.toMillis(), TimeUnit.MILLISECONDS);
			} catch (TimeoutException | InterruptedException e) {
				pending.cancel(true);
				throw e;
			}

			if (response.statusCode() != 200) {
				throw new IOException("HTTP " + response.statusCode());
			}

			Observation observation = parseLatest(response.body());

			if (latest != null && observation.date().isBefore(latest.date())) {
				throw new IOException(
						"Provider returned an older observation: "
								+ observation.date());
			}

			latest = observation;

			log.info(
					"Euribor updated: {}% (Bundesbank observation {}, applied rate {}%)",
					observation.ratePct(),
					observation.date(),
					round2(observation.ratePct()));

		} catch (InterruptedException e) {
			Thread.currentThread().interrupt();

			log.warn(
					"Euribor refresh interrupted; keeping {}%",
					currentRate());

		} catch (Exception e) {
			log.warn(
					"Euribor refresh failed ({}); using {}% ({})",
					e.getMessage(),
					currentRate(),
					latest == null
							? "configured fallback"
							: "cached observation " + latest.date());
		}
	}

	private static Observation parseLatest(String xml) throws Exception {
		DocumentBuilderFactory factory =
				DocumentBuilderFactory.newDefaultInstance();

		factory.setNamespaceAware(true);
		factory.setFeature(
				"http://apache.org/xml/features/disallow-doctype-decl",
				true);

		factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
		factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");

		NodeList observations = factory.newDocumentBuilder()
				.parse(new InputSource(new StringReader(xml)))
				.getElementsByTagNameNS(SDMX_GENERIC, "Obs");

		LocalDate today = LocalDate.now(ZoneId.of("Europe/Tallinn"));

		Observation newest = null;

		for (int i = 0; i < observations.getLength(); i++) {
			Element obs = (Element) observations.item(i);

			NodeList dates =
					obs.getElementsByTagNameNS(SDMX_GENERIC, "ObsDimension");

			NodeList values =
					obs.getElementsByTagNameNS(SDMX_GENERIC, "ObsValue");

			if (dates.getLength() == 0 || values.getLength() == 0) {
				continue;
			}

			try {
				LocalDate date = LocalDate.parse(
						((Element) dates.item(0)).getAttribute("value"));

				double rate = Double.parseDouble(
						((Element) values.item(0)).getAttribute("value"));

				if (validRate(rate)
						&& !date.isAfter(today)
						&& (newest == null || date.isAfter(newest.date()))) {

					newest = new Observation(date, rate);
				}

			} catch (java.time.format.DateTimeParseException
					 | NumberFormatException ignored) {
				// Missing or invalid observations must not
				// replace a usable rate.
			}
		}

		if (newest == null) {
			throw new IOException(
					"No valid six-month Euribor observation");
		}

		return newest;
	}

	private static boolean validRate(double value) {
		return Double.isFinite(value)
				&& value >= -10
				&& value <= 100;
	}

	private static double round2(double value) {
		return BigDecimal.valueOf(value)
				.setScale(2, RoundingMode.HALF_UP)
				.doubleValue();
	}

	private double currentRate() {
		Observation cached = latest;

		return cached == null
				? fallback
				: round2(cached.ratePct());
	}

	public List<Rate> all() {
		return List.of(
				new Rate(
						"VARIABLE", 0, currentRate(),
						"6-month Euribor; the payment can move every 6 months"),

				new Rate(
						"FIXED", 2, 2.2,
						"Fixed for 2 years, then reverts to variable"),

				new Rate(
						"FIXED", 5, 2.4,
						"Fixed for 5 years"),

				new Rate(
						"FIXED", 10, 2.7,
						"Fixed for 10 years; highest certainty")
		);
	}

	/**
	 * Best-guess rate for a given rate type / fixed period.
	 * Falls back to the variable rate.
	 */
	public double rateFor(String rateType, Integer fixedYears) {
		List<Rate> rates = all();

		return rates.stream()
				.filter(r -> r.rateType().equalsIgnoreCase(
						rateType == null ? "VARIABLE" : rateType))
				.filter(r -> fixedYears == null
						|| r.fixedYears() == fixedYears)
				.mapToDouble(Rate::annualRatePct)
				.findFirst()
				.orElse(rates.getFirst().annualRatePct());
	}
}