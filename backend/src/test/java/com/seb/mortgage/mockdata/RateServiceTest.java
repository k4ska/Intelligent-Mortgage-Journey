package com.seb.mortgage.mockdata;

import static org.assertj.core.api.Assertions.assertThat;

import com.seb.mortgage.bank.BankCatalogService;
import com.seb.mortgage.bank.OfferCalculator;
import com.seb.mortgage.profile.LoanProfileAssembler;
import com.seb.mortgage.profile.ProfileField;
import com.seb.mortgage.profile.ProfileFieldView;
import com.seb.mortgage.property.PropertyView;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

class RateServiceTest {

	private record Response(int status, String body) {}

	private HttpServer server;
	private String url;

	private final AtomicReference<Response> response =
			new AtomicReference<>(new Response(503, ""));

	private final AtomicInteger requests = new AtomicInteger();

	@BeforeEach
	void startServer() throws IOException {
		server = HttpServer.create(
				new InetSocketAddress("127.0.0.1", 0), 0);

		server.createContext("/euribor", exchange -> {
			requests.incrementAndGet();

			Response current = response.get();

			byte[] body = current.body()
					.getBytes(StandardCharsets.UTF_8);

			exchange.getResponseHeaders().set(
					"Content-Type", "application/xml; charset=UTF-8");

			exchange.sendResponseHeaders(
					current.status(), body.length);

			try (var output = exchange.getResponseBody()) {
				output.write(body);
			} finally {
				exchange.close();
			}
		});

		server.start();

		url = "http://127.0.0.1:"
				+ server.getAddress().getPort()
				+ "/euribor";
	}

	@AfterEach
	void stopServer() {
		server.stop(0);
	}

	@Test
	void fetchesTheNewestValidObservationAndCachesIt() {
		RateService rates = new RateService(true, 2.1, url);

		publish(
				obs("2024-01-04", "2.785"),
				obs("2024-01-02", "2.123"),
				obs("2024-01-05", "NaN"),
				obs("2999-01-01", "5.0"),
				obs("bad-date", "4.0"));

		assertThat(rates.rateFor("VARIABLE", null))
				.isEqualTo(2.1);

		rates.refresh();

		assertThat(rates.rateFor("VARIABLE", null))
				.isEqualTo(2.79);

		assertThat(rates.all().getFirst().annualRatePct())
				.isEqualTo(2.79);

		assertThat(rates.rateFor("UNKNOWN", null))
				.isEqualTo(2.79);

		assertThat(rates.rateFor("FIXED", 5))
				.isEqualTo(2.4);

		assertThat(requests.get()).isEqualTo(1);

		publish(obs("2024-01-08", "2.9"));

		rates.refresh();

		assertThat(rates.rateFor("VARIABLE", null))
				.isEqualTo(2.9);

		assertThat(requests.get()).isEqualTo(2);
	}

	@Test
	void fallsBackUntilTheFirstSuccessfulRefreshAndKeepsTheLastGoodRate() {
		RateService rates = new RateService(true, 3.25, url);

		rates.refresh();

		assertThat(rates.rateFor("VARIABLE", null))
				.isEqualTo(3.25);

		publish(obs("2024-01-04", "2.6"));

		rates.refresh();

		assertThat(rates.rateFor("VARIABLE", null))
				.isEqualTo(2.6);

		response.set(new Response(503, ""));

		rates.refresh();

		assertThat(rates.rateFor("VARIABLE", null))
				.isEqualTo(2.6);

		response.set(new Response(200, "not XML"));

		rates.refresh();

		assertThat(rates.rateFor("VARIABLE", null))
				.isEqualTo(2.6);

		publish(obs("2024-01-05", "NaN"));

		rates.refresh();

		assertThat(rates.rateFor("VARIABLE", null))
				.isEqualTo(2.6);

		publish(obs("2024-01-02", "1.5"));

		rates.refresh();

		assertThat(rates.rateFor("VARIABLE", null))
				.isEqualTo(2.6);
	}

	@Test
	void disabledModeNeverContactsTheProvider() {
		RateService rates = new RateService(false, 3.25, url);

		publish(obs("2024-01-04", "2.7"));

		rates.refresh();

		assertThat(rates.rateFor("VARIABLE", null))
				.isEqualTo(3.25);

		assertThat(requests.get()).isZero();

		assertThat(new RateService().rateFor("VARIABLE", null))
				.isEqualTo(2.1);
	}

	@Test
	void newCalculationsUseTheUpdatedRateButNegotiationKeepsTheOriginalRate() {
		RateService rates = new RateService(true, 2.1, url);

		AffordabilityCalculator affordability =
				new AffordabilityCalculator();

		LoanProfileAssembler loans =
				new LoanProfileAssembler(affordability, rates);

		OfferCalculator offers =
				new OfferCalculator(rates, affordability);

		var bank = new BankCatalogService().find("seb");

		var snapshot = new OfferCalculator.Snapshot(
				List.of(
						field("netIncome", "5000"),
						field("savings", "40000")),
				new PropertyView(
						null,
						List.of(field("price", "200000"))));

		var original = offers.calculate(snapshot, bank).offer();

		assertThat(original.euriborPct()).isEqualTo(2.1);
		assertThat(original.ratePct()).isEqualTo(3.75);

		publish(obs("2024-01-04", "2.8"));

		rates.refresh();

		assertThat(loans.terms(bank.baseMarginPct()).variableRatePct())
				.isEqualTo(2.8);

		assertThat(loans.terms(bank.baseMarginPct()).ratePct())
				.isEqualTo(4.45);

		var updated = offers.calculate(snapshot, bank).offer();

		assertThat(updated.euriborPct()).isEqualTo(2.8);
		assertThat(updated.ratePct()).isEqualTo(4.45);

		assertThat(updated.monthlyPayment())
				.isGreaterThan(original.monthlyPayment());

		assertThat(original.euriborPct()).isEqualTo(2.1);

		assertThat(offers.withMargin(original, 1.5).euriborPct())
				.isEqualTo(2.1);

		assertThat(offers.withMargin(original, 1.5).ratePct())
				.isEqualTo(3.6);
	}

	private void publish(String... observations) {
		response.set(new Response(200, """
				<message:GenericData xmlns:message="http://www.sdmx.org/resources/sdmxml/schemas/v2_1/message"
				  xmlns:generic="http://www.sdmx.org/resources/sdmxml/schemas/v2_1/data/generic">
				  <message:DataSet><generic:Series>
				""" + String.join("", observations) + """
				  </generic:Series></message:DataSet>
				</message:GenericData>
				"""));
	}

	private static String obs(String date, String value) {
		return "<generic:Obs><generic:ObsDimension value=\""
				+ date
				+ "\"/><generic:ObsValue value=\""
				+ value
				+ "\"/></generic:Obs>";
	}

	private static ProfileFieldView field(String key, String value) {
		return new ProfileFieldView(
				key,
				value,
				ProfileField.Source.CHAT,
				ProfileField.Status.CONFIRMED);
	}
}