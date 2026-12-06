package com.seb.mortgage.advisor;

import com.seb.mortgage.agent.Explanations;
import com.seb.mortgage.bank.BankCatalogService;
import com.seb.mortgage.bank.EmailThread;
import com.seb.mortgage.documents.DocumentService;
import com.seb.mortgage.documents.DocumentType;
import com.seb.mortgage.documents.DocumentView;
import com.seb.mortgage.mockdata.AffordabilityCalculator;
import com.seb.mortgage.profile.LoanProfile;
import com.seb.mortgage.profile.LoanProfileAssembler;
import com.seb.mortgage.profile.ProfileField;
import com.seb.mortgage.profile.ProfileFieldView;
import com.seb.mortgage.profile.ProfileKey;
import com.seb.mortgage.profile.ProfileService;
import com.seb.mortgage.property.ListingReader;
import com.seb.mortgage.property.PropertyKey;
import com.seb.mortgage.property.PropertyService;
import com.seb.mortgage.property.PropertyView;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.function.Consumer;
import java.util.function.Supplier;
import java.util.regex.Pattern;

/**
 * The advisor's tools for one turn of one user's conversation. Each tool runs our code,
 * may push an event for the panels, and returns a short note the advisor reads. A new
 * instance is made per turn, so a tool can only ever act for the user who's talking.
 */
class AdvisorTools {

	static final String UPDATE_PROFILE_DESCRIPTION = """
			Save facts the user told you about themselves to their profile, as soon as they say
			them. Allowed keys:
			- netIncome: monthly net income after tax, in euros
			- employment: employment type, e.g. employed, self-employed, student, retired
			- savings: savings available for the down payment, in euros
			- monthlyDebtPayments: monthly payments on other loans and leases, in euros
			- creditCardLimits: the total limit of all credit cards and overdrafts, used or not, in euros
			- hasCoApplicant: yes or no, whether someone is buying together with the user
			- coApplicantNetIncome: the co-applicant's monthly net income, in euros
			- dependants: number of children or other dependants in the household
			- monthlyLivingCosts: what the household spends a month on living (food, transport,
			  utilities, ...), without loan payments, in euros
			Euro amounts are plain numbers like 2350, with no currency or thousands separators.
			For each fact, give in quote the user's own words that state it, copied exactly
			(e.g. "I work at a bank" for employment=employed). Only save what the user actually
			said; never guess a value. A fact without a real quote, or a number the user never
			wrote, is refused.""";

	static final String UPDATE_PROPERTY_DESCRIPTION = """
			Save what the user told you about the home they have in mind. Allowed keys:
			- type: apartment, house, plot or new_build
			- price: the asking price, in euros
			- location: the address, or at least the town and district
			- size: the living area in square metres
			- rooms: the number of rooms
			- yearBuilt: the year the property was built
			Euro amounts are plain numbers like 189000, with no currency or thousands separators.
			For each value, give in quote the user's own words that state it, copied exactly from
			their message (or from the listing text they pasted); without one it is refused.
			Set fromPastedText to true when you picked the values out of listing text the user
			pasted: they stay uncertain until the user says they're right, and then you save them
			again with fromPastedText false. Set newProperty to true when the user now has a
			different home in mind; the old one is forgotten.""";

	/** A fact to save: one of the allowed keys, its value, and the user's words that state it. */
	record FieldUpdate(
			@ToolParam(description = "One of the allowed keys") String key,
			@ToolParam(description = "The value to save") String value,
			@ToolParam(description = "The user's own words that state this value, copied exactly from their message")
			String quote) {}

	private final UUID userId;
	private final ProfileService profile;
	private final PropertyService property;
	private final ListingReader listings;
	private final BankCatalogService banks;
	private final LoanProfileAssembler loans;
	private final DocumentService documents;
	private final Phases phases;
	private final UserStatements stated;
	private final Consumer<StreamEvent> emit;
	/** The bank thread an inbox turn is about (#80); null in the chat. */
	private final Inbox inbox;
	/** Selected language for this turn only (also used to check an email draft). */
	private AdvisorLanguage responseLanguage = AdvisorLanguage.EN;
	private final AffordabilityCalculator calculator = new AffordabilityCalculator();
	/** The chart this turn showed, if any, to save with the reply (#130). */
	private volatile RateChart chart;
	/** The bank whose accepted offer the chart shows, or null when it is the advisor's estimate. */
	private volatile String chartBank;
	/** The offer the user accepted, looked up when a chart is drawn; none unless the turn sets it. */
	private Supplier<Optional<BankThreads.AcceptedOffer>> acceptedOffer = Optional::empty;
	/** The affordability check's result, when it could run this turn; the chart shown with it (#160). */
	private volatile LoanProfileAssembler.Checked affordability;
	/** Keys saved as the user's estimate this turn: only a later message can confirm them (#140). */
	private final Set<ProfileKey> guessedNow = java.util.EnumSet.noneOf(ProfileKey.class);
	/** Every tool call this turn and what it returned, for the number check (#67). */
	private final List<ToolUse> used = new CopyOnWriteArrayList<>();

	record ToolUse(String name, String result) {}

	/**
	 * An inbox turn (#80): the thread the user asks next to, how drafts to it are checked,
	 * and everything the user has said, this turn included.
	 */
	record Inbox(BankThreads.BankThread thread, ReplyDrafts drafts, List<String> said) {}

	/** A gap for the user to fill in, like "[Your name]": it would go to the bank as it is (#127). */
	private static final Pattern PLACEHOLDER = Pattern.compile("\\[[^\\]]*\\]");
	/** Words that ask to apply, or say yes to the advisor's offer to (#128). */
	private static final Pattern ASKS_TO_APPLY = Pattern.compile(
			"\\b(apply|applying|application|banks?|send|submit|go ahead|yes|yeah|yep|sure|ok|okay|let'?s|please|"
					+ "do it|jah|sobib|nõus|näita(?:\\s+mulle)?(?:\\s+saadaolevaid)?\\s+panku|"
					+ "(?:esitada|esita|saata|saada)\\s+(?:oma\\s+)?(?:kodu)?laenutaotlus\\p{L}*|taotleda\\s+kodulaenu|pankadele\\s+saata|"
					+ "да|согласен|согласна|давайте|(?:подать|отправить)\\s+(?:мою\\s+)?заявку|"
					+ "оформить\\s+(?:ипотеку|жилищный\\s+кредит)|покаж(?:и|ите)(?:\\s+мне)?(?:\\s+доступные)?\\s+банки)\\b",
			Pattern.CASE_INSENSITIVE | Pattern.UNICODE_CASE | Pattern.UNICODE_CHARACTER_CLASS);

	/** Tools that only work next to a bank thread in the inbox. */
	static final Set<String> INBOX_TOOLS = Set.of("draftReply");

	AdvisorTools(UUID userId, ProfileService profile, PropertyService property, ListingReader listings,
			BankCatalogService banks, LoanProfileAssembler loans, DocumentService documents, Phases phases,
			UserStatements stated, Consumer<StreamEvent> emit) {
		this(userId, profile, property, listings, banks, loans, documents, phases, stated, emit, null);
	}

	AdvisorTools(UUID userId, ProfileService profile, PropertyService property, ListingReader listings,
			BankCatalogService banks, LoanProfileAssembler loans, DocumentService documents, Phases phases,
			UserStatements stated, Consumer<StreamEvent> emit, Inbox inbox) {
		this.userId = userId;
		this.profile = profile;
		this.property = property;
		this.listings = listings;
		this.banks = banks;
		this.loans = loans;
		this.documents = documents;
		this.phases = phases;
		this.stated = stated;
		this.emit = emit;
		this.inbox = inbox;
	}

	/** Whether this turn can offer the tool: the inbox tools only next to a thread. */
	boolean offers(String name) {
		return inbox != null || !INBOX_TOOLS.contains(name);
	}

	/** Called by the advisor for each tool it ran this turn. */
	void record(String name, String result) {
		used.add(new ToolUse(name, result));
	}

	List<ToolUse> used() {
		return List.copyOf(used);
	}

	/** Where the conversation is right now; read again before each act round, since tools change it. */
	Phases.Current phase() {
		return phases.current(userId);
	}

	@Tool(name = "updateProfile", description = UPDATE_PROFILE_DESCRIPTION)
	String updateProfile(@ToolParam(description = "The facts to save") List<FieldUpdate> fields) {
		List<ProfileFieldView> saved = new ArrayList<>();
		List<ProfileFieldView> guessed = new ArrayList<>();
		List<String> problems = new ArrayList<>();
		List<FieldUpdate> updates = new ArrayList<>(fields == null ? List.<FieldUpdate>of() : fields);
		inferNoneFacts(updates);
		for (FieldUpdate field : updates) {
			ProfileKey key = ProfileKey.fromKey(field.key()).orElse(null);
			if (key == null) {
				problems.add(field.key() + " is not an allowed key");
				continue;
			}
			try {
				String value = key.normalize(field.value());
				boolean number = key.type() == ProfileKey.Type.AMOUNT || key.type() == ProfileKey.Type.COUNT;
				if (!stated.containsQuote(field.quote()) || number && !stated.containsNumber(value)) {
					problems.add(notSaid(field.key(), value));
					continue;
				}
				// What the user says about themselves needs no confirmation, unless they only guessed it
				// ("about 2400"). Saying the same value again, once asked, confirms it (#140).
				boolean guess = stated.hedged(field.quote(), value) && !alreadyGuessed(key, value);
				ProfileFieldView view = profile.save(userId, key, value, ProfileField.Source.CHAT,
						guess ? ProfileField.Status.UNCERTAIN : ProfileField.Status.CONFIRMED);
				saved.add(view);
				if (guess) {
					guessed.add(view);
					guessedNow.add(key);
				}
			} catch (IllegalArgumentException e) {
				problems.add(e.getMessage());
			}
		}
		List<DocumentView> settled = List.of();
		if (!saved.isEmpty()) {
			emit.accept(StreamEvent.profileUpdated(saved));
			// A correction of a value read from a document replaces it there and settles that document too.
			documents.correct(userId, saved);
			settled = documents.settle(userId);
			settled.forEach(document -> emit.accept(StreamEvent.documentStatus(document)));
		}

		StringBuilder note = new StringBuilder();
		if (!saved.isEmpty()) {
			note.append("Saved: ")
					.append(String.join(", ", saved.stream().map(f -> f.key() + "=" + f.value()).toList()))
					.append(". ");
		}
		if (!guessed.isEmpty()) {
			note.append("These are only the user's estimate, so they are saved as uncertain: ")
					.append(String.join(", ", guessed.stream().map(f -> f.key() + "=" + f.value()).toList()))
					.append(". In your reply, ask once whether that is the figure to use; when the user says yes or "
							+ "gives the exact figure, save it again and it is confirmed. ");
		}
		settled.forEach(document -> note.append(document.type()).append(" is now confirmed. "));
		if (!problems.isEmpty()) {
			note.append("Not saved: ").append(String.join("; ", problems)).append('.');
		}
		return note.isEmpty() ? "Nothing to save." : note.toString().trim();
	}

	@Tool(name = "lookupListing", description = """
			Read a kv.ee listing the user pasted a link to, and save it as the home they have in
			mind (it replaces any earlier one). Call it once per link. If it says the page
			couldn't be read, don't try again; ask the user instead.""")
	String lookupListing(@ToolParam(description = "The kv.ee link, as the user pasted it") String url) {
		return switch (listings.read(url)) {
			case ListingReader.Lookup.NotRead notRead -> {
				Optional<String> canonicalUrl = ListingReader.canonicalListingUrl(url);
				if (canonicalUrl.isPresent()) {
					PropertyView saved = property.saveListingUrl(userId, canonicalUrl.get());
					emit.accept(StreamEvent.propertyUpdated(saved));
				}
				yield "Couldn't read the listing: " + notRead.reason()
						+ ". Don't try again. Ask the user for the property type (apartment, house, plot or new "
						+ "build), the price and the location, or to paste the listing's text.";
			}
			case ListingReader.Lookup.Found found -> {
				PropertyView saved = property.replaceFromListing(userId, found.url(), found.values());
				emit.accept(StreamEvent.propertyUpdated(saved));
				yield "Read the listing and saved: " + describe(saved) + "." + stillMissing();
			}
		};
	}

	@Tool(name = "updateProperty", description = UPDATE_PROPERTY_DESCRIPTION)
	String updateProperty(@ToolParam(description = "The values to save") List<FieldUpdate> fields,
			@ToolParam(description = "True if you picked the values out of pasted listing text", required = false)
			Boolean fromPastedText,
			@ToolParam(description = "True if this is a different home than the one saved before", required = false)
			Boolean newProperty) {
		Map<PropertyKey, String> values = new EnumMap<>(PropertyKey.class);
		List<String> problems = new ArrayList<>();
		for (FieldUpdate field : fields == null ? List.<FieldUpdate>of() : fields) {
			PropertyKey key = PropertyKey.fromKey(field.key()).orElse(null);
			if (key == null) {
				problems.add(field.key() + " is not an allowed key");
				continue;
			}
			try {
				String value = key.normalize(field.value());
				boolean numeric = key == PropertyKey.PRICE || key == PropertyKey.SIZE
						|| key == PropertyKey.ROOMS || key == PropertyKey.YEAR_BUILT;
				if (!stated.containsQuote(field.quote()) || numeric && !stated.containsNumber(value)) {
					problems.add(notSaid(field.key(), value));
					continue;
				}
				values.put(key, value);
			} catch (IllegalArgumentException e) {
				problems.add(e.getMessage());
			}
		}

		// A price alone doesn't make a different home: "what if the price was X" wiped the saved one (#120).
		if (Boolean.TRUE.equals(newProperty) && property.active(userId).isPresent()
				&& !values.containsKey(PropertyKey.TYPE) && !values.containsKey(PropertyKey.LOCATION)) {
			return "Nothing saved: a different home needs at least its type or location, and the saved home "
					+ "stays. If the user only asked what would happen at another price, that is a question, not a "
					+ "new home: answer it in words.";
		}

		StringBuilder note = new StringBuilder();
		if (!values.isEmpty()) {
			boolean uncertain = Boolean.TRUE.equals(fromPastedText);
			PropertyView saved = property.updateFromChat(userId, values,
					uncertain ? ProfileField.Status.UNCERTAIN : ProfileField.Status.CONFIRMED,
					Boolean.TRUE.equals(newProperty));
			emit.accept(StreamEvent.propertyUpdated(saved));
			note.append("Saved").append(uncertain ? " as uncertain" : "").append(": ")
					.append(String.join(", ", values.entrySet().stream()
							.map(e -> e.getKey().key() + "=" + e.getValue()).toList()))
					.append(". ");
			if (uncertain) {
				note.append("Read these back to the user and ask if they're right. ");
			}
		}
		if (!problems.isEmpty()) {
			note.append("Not saved: ").append(String.join("; ", problems)).append(". ");
		}
		if (note.isEmpty()) {
			return "Nothing to save.";
		}
		return note.toString().trim() + stillMissing();
	}

	/** The same value is already saved as the user's estimate: saying it again, once asked, confirms it. */
	private boolean alreadyGuessed(ProfileKey key, String value) {
		return !guessedNow.contains(key) && profile.fields(userId).stream().anyMatch(field -> field.key().equals(key.key())
				&& field.value().equals(value) && field.source() == ProfileField.Source.CHAT
				&& field.status() == ProfileField.Status.UNCERTAIN);
	}

	/** "No debts", "no children" and "no credit cards" are explicit zero values, not guesses. */
	private void inferNoneFacts(List<FieldUpdate> updates) {
		List<String[]> facts = List.of(
				new String[] { "monthlyDebtPayments", "no monthly debt payments", "no monthly debts",
						"no other loans", "no debt payments", "mul ei ole laene", "mul pole laene",
						"laenud puuduvad", "laene ei ole", "нет кредитов", "кредитов нет", "нет других кредитов", "нет платежей по кредитам" },
				new String[] { "creditCardLimits", "no credit cards", "no credit card",
						"no credit cards or overdrafts", "no overdrafts", "mul ei ole krediitkaarte", "mul pole krediitkaarte",
						"krediitkaardid puuduvad", "krediitkaarte ei ole", "нет кредитных карт", "кредитных карт нет", "нет овердрафта" },
				new String[] { "dependants", "no dependants", "no children", "no kids", "mul ei ole lapsi", "mul pole lapsi",
						"mul ei ole ülalpeetavaid", "ülalpeetavad puuduvad", "lapsi ei ole", "нет детей", "детей нет", "нет иждивенцев", "иждивенцев нет" });
		for (String[] fact : facts) {
			String key = fact[0];
			boolean already = updates.stream().anyMatch(update -> key.equals(update.key()));
			if (already) {
				continue;
			}
			for (int i = 1; i < fact.length; i++) {
				String quote = fact[i];
				if (stated.saidNow(quote)) {
					updates.add(new FieldUpdate(key, "0", quote));
					break;
				}
			}
		}
	}

	/** A value without the user's words behind it: the advisor guessed it, so it isn't saved (#88). */
	private static String notSaid(String key, String value) {
		return key + "=" + value + " was not saved because the user never said it (quote their exact words); "
				+ "if they haven't told you, ask them instead";
	}

	private static String describe(PropertyView view) {
		return String.join(", ", view.fields().stream().map(f -> f.key() + "=" + f.value()).toList());
	}

	private String stillMissing() {
		List<PropertyKey> missing = property.missing(userId);
		return missing.isEmpty() ? "" : " Still missing: "
				+ String.join(", ", missing.stream().map(PropertyKey::key).toList()) + ". Ask the user about it.";
	}

	@Tool(name = "checkAffordability", description = """
			Check with our affordability rules whether the user can afford the home they have in
			mind. Call it when they ask if they can afford it, or once you know the property and
			their finances; when you save facts in the same step, call it after them. It picks
			the loan term and rate itself. If it lists facts that are missing, ask the user for
			them, two or three at a time; never guess them. Explain the result in plain words using only
			its numbers.""")
	String checkAffordability() {
		List<ProfileFieldView> values = property.active(userId).map(PropertyView::fields).orElse(List.of());
		return switch (loans.check(profile.fields(userId), values, terms())) {
			case LoanProfileAssembler.Missing missing -> cantTellYet(missing);
			case LoanProfileAssembler.Checked checked -> {
				phases.affordabilityDiscussed(userId);
				affordability = checked;
				yield describe(checked);
			}
		};
	}

	/** Set once on the per-turn tools, before the model runs. */
	AdvisorTools responseLanguage(AdvisorLanguage language) {
		this.responseLanguage = language;
		return this;
	}

	/** Lets charts show the offer the user accepted instead of the estimate (#160). */
	AdvisorTools acceptedOffer(Supplier<Optional<BankThreads.AcceptedOffer>> lookup) {
		this.acceptedOffer = lookup;
		return this;
	}

	@Tool(name = "showRateChart", description = """
			Show the user a chart in the chat of their monthly payment at today's Euribor and at
			1 point lower and 1, 2 and 3 points higher, next to the payment the stress test
			checked. Call it when the user asks to see, or wants a chart of, how interest rates
			or Euribor change their payment. Then explain it briefly with its numbers.""")
	String showRateChart() {
		Optional<BankThreads.AcceptedOffer> accepted = acceptedOffer.get();
		if (accepted.isPresent()) {
			RateChart shown = RateChart.of(accepted.get().offer(), calculator);
			chart = shown;
			chartBank = accepted.get().bank();
			emit.accept(StreamEvent.chart(shown.view(chartBank)));
			return describe(shown) + " The chart is for the offer they accepted from " + chartBank + ".";
		}
		List<ProfileFieldView> values = property.active(userId).map(PropertyView::fields).orElse(List.of());
		return switch (loans.check(profile.fields(userId), values, terms())) {
			case LoanProfileAssembler.Missing missing -> "No chart yet: it needs the loan. " + cantTellYet(missing);
			case LoanProfileAssembler.Checked checked -> {
				RateChart shown = RateChart.of(checked, calculator);
				chart = shown;
				emit.accept(StreamEvent.chart(shown.view()));
				yield describe(shown);
			}
		};
	}

	/** The chart this turn showed, or null. */
	RateChart chart() {
		return chart;
	}

	/** The chart this turn showed as the chat shows it, with its title, or null. */
	ChartView chartView() {
		return chart == null ? null : chartBank == null ? chart.view() : chart.view(chartBank);
	}

	/**
	 * Shows the rate chart without the model asking for it (#160, point 3): the user might
	 * want it but not think to ask. Only when the affordability check ran this turn and the
	 * model showed no chart; the reply has finished streaming, so the caller sends it.
	 *
	 * @return the chart to show with the reply, or null
	 */
	RateChart chartWithAffordability() {
		if (chart != null || affordability == null) {
			return null;
		}
		chart = RateChart.of(affordability, calculator);
		return chart;
	}

	private static String describe(RateChart chart) {
		StringBuilder note = new StringBuilder("The chart is now shown in the chat. For a loan of ")
				.append(euros(chart.loanAmount())).append(" over ").append(chart.termYears())
				.append(" years with a margin of ").append(number(chart.marginPct())).append("%, the monthly payment is: ");
		note.append(String.join("; ", chart.points().stream()
				.map(point -> "at Euribor " + number(point.euriborPct()) + "% (rate " + number(point.ratePct()) + "%) "
						+ euros(point.monthlyPayment()) + (point.today() ? " (today)" : ""))
				.toList()));
		note.append(". The stress test already checked a payment of ").append(euros(chart.stressedPayment()))
				.append(" at ").append(number(chart.stressRatePct())).append("%. Don't list every point again; ")
				.append("say what a rise of 1 or 2 points would mean for them.");
		return note.toString();
	}

	@Tool(name = "suggestAffordableRange", description = """
			Work out the price range of homes the user could afford, with our affordability rules.
			Call it when the home they have in mind is too expensive, or when they ask how much
			they could afford. If it lists facts that are missing, ask the user for them, two or
			three at a time. Describe what they could afford (price range, size, or a cheaper area) using
			only its numbers.""")
	String suggestAffordableRange() {
		return switch (loans.range(profile.fields(userId), terms())) {
			case LoanProfileAssembler.Missing missing -> cantTellYet(missing);
			case LoanProfileAssembler.PriceRange range -> {
				phases.affordabilityDiscussed(userId);
				yield describe(range);
			}
		};
	}

	/** The rate the checks assume: the variable rate plus the banks' middle margin, like their offers. */
	private LoanProfileAssembler.Terms terms() {
		return loans.terms(banks.typicalBaseMarginPct());
	}

	private static String cantTellYet(LoanProfileAssembler.Missing missing) {
		StringBuilder note = new StringBuilder("Can't tell yet.");
		if (!missing.missing().isEmpty()) {
			note.append(" Still missing: ").append(String.join(", ", missing.missing())).append('.');
		}
		if (!missing.unconfirmed().isEmpty()) {
			note.append(" Not confirmed by the user yet: ").append(String.join(", ", missing.unconfirmed()))
					.append('.');
		}
		return note.append(" Ask the user for the first two or three of these together, in one natural question; don't guess any.")
				.toString();
	}

	private static String describe(LoanProfileAssembler.Checked checked) {
		LoanProfile profile = checked.profile();
		LoanProfile.Financials money = profile.financials();
		LoanProfile.Household household = profile.household();
		double stressedRate = AffordabilityCalculator.stressedRate(checked.terms().ratePct());

		StringBuilder note = new StringBuilder();
		note.append("Affordable: ").append(checked.affordable() ? "yes" : "no").append(". ");
		note.append("Price ").append(euros(profile.property().purchasePrice()))
				.append(", down payment ").append(euros(money.downPayment()))
				.append(", loan ").append(euros(profile.loanRequest().amount()))
				.append(" (loan-to-value ").append(number(money.ltv())).append("%, at most ")
				.append(number(AffordabilityCalculator.TYPICAL_MAX_LTV_PCT)).append("%). ");
		note.append(rate(checked.terms(), profile.loanRequest().termYears()));
		note.append("Monthly payment ").append(euros(money.estimatedMonthlyPayment()))
				.append("; at the stress-test rate of ").append(number(stressedRate)).append("% it would be ")
				.append(euros(money.stressedMonthlyPayment())).append(". ");
		note.append("All loan payments incl. this one take ").append(number(money.dti()))
				.append("% of net income, and ").append(number(money.stressedDti()))
				.append("% at the stress-test rate (at most ").append(number(AffordabilityCalculator.MAX_DTI_PCT))
				.append("%). ");
		if (money.creditLimitMonthlyCost() > 0) {
			note.append("Credit card limits count as ").append(euros(money.creditLimitMonthlyCost()))
					.append(" a month of those payments. ");
		}
		note.append("Living costs counted: ").append(euros(money.monthlyLivingCosts())).append(" a month");
		if (household.enteredMonthlyCosts() != null && household.enteredMonthlyCosts() < money.monthlyLivingCosts()) {
			note.append(" (the user said ").append(euros(household.enteredMonthlyCosts()))
					.append(", but banks count at least ").append(euros(household.minimumMonthlyCosts()))
					.append(" for ").append(plural(household.adults(), "adult"))
					.append(" and ").append(plural(household.dependants(), "dependant")).append(')');
		}
		note.append(". Left each month after debts, living costs and the stressed payment: ")
				.append(euros(money.monthlyBufferAfterStress())).append(" (at least ")
				.append(euros(AffordabilityCalculator.MIN_STRESS_BUFFER)).append(" needed). ");
		note.append("Largest loan the rules allow: ").append(euros(checked.maxLoan().amount())).append('.');
		if (!checked.affordable()) {
			note.append(" Too expensive because: ").append(String.join("; ", profile.riskIndicators()))
					.append(". Call suggestAffordableRange to tell the user what they could afford instead.");
		}
		return note.toString();
	}

	private String describe(LoanProfileAssembler.PriceRange range) {
		StringBuilder note = new StringBuilder();
		if (range.longest().amount() <= 0) {
			note.append("The user can't borrow anything yet. What limits it: ")
					.append(limitedBy(range.longest().limitedBy())).append(". ");
		} else {
			note.append("Putting in their savings of ").append(euros(range.savings()))
					.append(", the user could afford a home priced up to ").append(euros(range.standardMaxPrice()))
					.append(" with a ").append(LoanProfileAssembler.TERM_YEARS).append("-year loan");
			if (range.longestMaxPrice() > range.standardMaxPrice()) {
				note.append(", or up to ").append(euros(range.longestMaxPrice())).append(" with a ")
						.append(LoanProfileAssembler.MAX_TERM_YEARS).append("-year loan (the longest allowed)");
			}
			note.append(". What limits it: ").append(limitedBy(range.longest().limitedBy())).append(". ");
		}
		note.append(rate(range.terms(), LoanProfileAssembler.TERM_YEARS));
		if (range.longest().amount() > 0) {
			property.active(userId).ifPresent(home -> note.append(compared(home, range)));
		}
		return note.toString().trim();
	}

	/** How the range compares with the user's property, and the size it buys at that listing's price per m². */
	private static String compared(PropertyView home, LoanProfileAssembler.PriceRange range) {
		Double price = confirmedNumber(home, PropertyKey.PRICE);
		if (price == null) {
			return "";
		}
		double gap = price - range.longestMaxPrice();
		StringBuilder note = new StringBuilder("The home they have in mind costs ").append(euros(price)).append(", ")
				.append(euros(Math.abs(gap))).append(gap > 0 ? " more" : " less").append(" than the top of that range. ");
		Double size = confirmedNumber(home, PropertyKey.SIZE);
		if (size != null && size > 0) {
			double perSquareMetre = price / size;
			note.append("At that listing's price of ").append(euros(perSquareMetre))
					.append(" per m², the range buys about ").append(Math.round(range.standardMaxPrice() / perSquareMetre));
			if (range.longestMaxPrice() > range.standardMaxPrice()) {
				note.append(" to ").append(Math.round(range.longestMaxPrice() / perSquareMetre));
			}
			note.append(" m² in a similar area.");
		}
		return note.toString();
	}

	private static Double confirmedNumber(PropertyView home, PropertyKey key) {
		return home.fields().stream()
				.filter(f -> f.key().equals(key.key()) && f.status() == ProfileField.Status.CONFIRMED)
				.findFirst()
				.map(f -> {
					try {
						return Double.valueOf(f.value());
					} catch (NumberFormatException e) {
						return null;
					}
				})
				.orElse(null);
	}

	private static String rate(LoanProfileAssembler.Terms terms, int termYears) {
		return "Assumed: " + termYears + " years at " + number(terms.ratePct()) + "% a year (the 6-month Euribor of "
				+ number(terms.variableRatePct()) + "% plus a typical bank margin of " + number(terms.marginPct())
				+ "%). ";
	}

	private static String limitedBy(AffordabilityCalculator.LoanLimit limit) {
		return switch (limit) {
			case INCOME -> "income: all loan payments may take at most "
					+ number(AffordabilityCalculator.MAX_DTI_PCT) + "% of net income at the stress-test rate";
			case STRESS -> "what is left each month after debts and living costs at the stress-test rate";
			case DOWN_PAYMENT -> "the down payment: savings must cover at least "
					+ number(100 - AffordabilityCalculator.TYPICAL_MAX_LTV_PCT) + "% of the price";
		};
	}

	private static String plural(int count, String noun) {
		return count + " " + noun + (count == 1 ? "" : "s");
	}

	/** Whole euros, as a plain number like the saved values. */
	private static String euros(double amount) {
		return Long.toString(Math.round(amount));
	}

	private static String number(double value) {
		return BigDecimal.valueOf(value).stripTrailingZeros().toPlainString();
	}

	@Tool(name = "explainTerm", description = """
			Look up what a mortgage term means in our glossary, e.g. Euribor, margin, loan-to-value,
			stress test, down payment, valuation. Call it whenever the user asks what a term means
			or how something works, and base your explanation on the entry it returns.""")
	String explainTerm(@ToolParam(description = "The term, e.g. \"Euribor\" or \"loan-to-value\"") String topic) {
		return Explanations.find(topic)
				.map(found -> "Glossary entry for " + found.key() + ": " + found.entry().text()
						+ (found.entry().related().isEmpty() ? "" : " Related topics: "
								+ String.join(", ", found.entry().related()) + ".")
						+ " Explain it in your own plain words, based only on this entry.")
				.orElseGet(() -> "\"" + topic + "\" is not in the glossary. Topics it has: "
						+ String.join(", ", Explanations.topics()) + ". If one of them is what the user means, "
						+ "look that up instead. Otherwise keep your answer short and general, say it is general "
						+ "information, and don't state any figures or rules as facts.");
	}

	@Tool(name = "requestDocument", description = """
			Mark the documents the bank will need as needed, so they show in the user's documents
			panel with where to get each one. These are the only documents there are: ID (ID card
			or passport), PAYSLIP (proof of income), BANK_STATEMENT (last 6 months),
			DOWN_PAYMENT_PROOF, VALUATION (valuation report, ordered after picking the property),
			PURCHASE_AGREEMENT, and only when the user buys with a co-applicant: CO_APPLICANT_ID
			and CO_APPLICANT_PAYSLIP. Ask for all the ones the user needs in one call. Then tell
			the user about exactly these documents, with why each is needed and where to get it
			as it returns; don't add others or change the details.""")
	String requestDocument(@ToolParam(description = "The document types, e.g. [\"ID\", \"PAYSLIP\"]") List<String> types) {
		List<String> notes = new ArrayList<>();
		for (String type : types == null ? List.<String>of() : types) {
			notes.add(requestOne(type));
		}
		return notes.isEmpty() ? "No document types given." : String.join(" ", notes);
	}

	private String requestOne(String type) {
		DocumentType documentType = DocumentType.parse(type).orElse(null);
		if (documentType == null) {
			return type + " is not a document type (use one of: " + String.join(", ",
					Arrays.stream(DocumentType.values()).map(Enum::name).toList()) + ").";
		}
		if (!documents.applies(userId, documentType)) {
			return documentType + " is only needed when the user buys with a co-applicant; don't ask for it.";
		}
		DocumentView document = documents.request(userId, documentType);
		return switch (document.status()) {
			case UPLOADED -> documentType + " (" + document.label() + ") is already uploaded.";
			case CONFIRMED -> documentType + " (" + document.label() + ") is already uploaded and confirmed.";
			default -> {
				emit.accept(StreamEvent.documentStatus(document));
				yield documentType + " (" + document.label() + ") is needed. Why: " + document.why()
						+ " Where to get it: " + document.whereToGet() + " Tip: " + document.tips();
			}
		};
	}

	@Tool(name = "confirmDocument", description = """
			Call it when the user says the values you read from an uploaded document are right.
			Give the document type and, in quote, the user's own words saying so, copied exactly
			from their latest message (e.g. "yes, that's right"). If they correct a value instead,
			save the corrected value with updateProfile and don't call this.""")
	String confirmDocument(@ToolParam(description = "The document type, e.g. PAYSLIP") String type,
			@ToolParam(description = "The user's own words from their latest message saying the values are right")
			String quote) {
		DocumentType documentType = DocumentType.parse(type).orElse(null);
		if (documentType == null) {
			return type + " is not a document type.";
		}
		if (!stated.saidNow(quote)) {
			return "Not confirmed: the user hasn't said in their latest message that the values from the "
					+ documentType + " are right (quote their exact words). Ask them first.";
		}
		try {
			DocumentService.Confirmed confirmed = documents.confirm(userId, documentType);
			if (!confirmed.fields().isEmpty()) {
				emit.accept(StreamEvent.profileUpdated(confirmed.fields()));
			}
			emit.accept(StreamEvent.documentStatus(confirmed.document()));
			return documentType + " is confirmed" + (confirmed.fields().isEmpty() ? "." : ", and so are "
					+ String.join(", ", confirmed.fields().stream().map(f -> f.key() + "=" + f.value()).toList()) + ".");
		} catch (IllegalArgumentException e) {
			return "Not confirmed: " + e.getMessage() + ".";
		}
	}

	@Tool(name = "checkReadiness", description = """
			Check whether everything a bank needs is in place: the profile facts, the property
			and the required documents, all confirmed by the user. Returns what is still missing.
			Call it when the user asks what is left to do before going to the banks.""")
	String checkReadiness() {
		Phases.Readiness readiness = phases.readiness(userId);
		return readiness.ready()
				? "Ready: everything a bank needs is confirmed. Ask whether they'd like to apply; they pick the banks "
						+ "and send the application themselves."
				: "Not ready yet. Still needed: " + readiness.describe() + ". Tell the user what is left, the most "
						+ "important first.";
	}

	@Tool(name = "showBankPicker", description = """
			Show the user a card where they pick the banks to send their application to. Call it
			only when the user's latest message asks to apply or go to the banks (or says yes to
			your offer to), never on your own. If the user isn't ready yet, this tells you what is
			still missing; ask the user for it instead.""")
	String showBankPicker(@ToolParam(description = "The user's own words from their latest message asking to "
			+ "apply or go to the banks, or saying yes to it") String quote) {
		// The prompt alone didn't stop it opening after an unrelated message (#128).
		if (!stated.saidNow(quote) || !ASKS_TO_APPLY.matcher(quote).find() || stated.declinesApplicationNow()) {
			return "Not shown: the user's latest message doesn't ask to apply. Don't open the bank picker on "
					+ "your own; if it fits, ask whether they'd like to send their application to the banks.";
		}
		// Once an offer is accepted the journey is done; the banks would refuse a new application (#119).
		Optional<String> accepted = phases.acceptedBank(userId);
		if (accepted.isPresent()) {
			return "The user already accepted " + accepted.get() + "'s offer, so they can't apply again and the "
					+ "bank picker was not shown. Tell them kindly, and help with the next steps of that offer.";
		}
		// Only the advisor in the ready phase has this tool, but it checks again (#73).
		Phases.Readiness readiness = phases.readiness(userId);
		if (!readiness.ready()) {
			return "Not ready yet, so the bank picker was not shown. Still needed: " + readiness.describe()
					+ ". Tell the user what is left.";
		}
		emit.accept(StreamEvent.bankPicker(banks.banks().stream()
				.map(bank -> new StreamEvent.BankOption(bank.id(), bank.name()))
				.toList()));
		return "The bank picker is now shown under the chat. Tell the user they can tick one or more "
				+ "banks there and send the application. The application is their profile and property; it has "
				+ "no message or cover letter, so don't offer to write one.";
	}

	@Tool(name = "draftReply", description = """
			Put a reply to the bank in the reply box of the thread the user is looking at, for the
			user to edit and send themselves. Call it when the user asks for help answering the
			bank (a question, a lower margin, a polite "no thanks"). Write the whole email: short,
			polite and calm, in the user's voice, using only figures from the bank's emails, the
			profile and the user's own words. Use the application-selected response language. End with
			"Best regards" or its equivalent in that language, no name, and leave no
			gaps in square brackets like [Your name]. You never send anything yourself.""")
	String draftReply(@ToolParam(description = "The email body, ready to edit and send") String body) {
		if (inbox == null) {
			return "Drafts only work next to a bank's email thread in the inbox; nothing was drafted.";
		}
		BankThreads.BankThread thread = inbox.thread();
		if (thread.status() == EmailThread.Status.ACCEPTED || thread.status() == EmailThread.Status.DECLINED) {
			return "The thread with " + thread.bank() + " is " + thread.status().name().toLowerCase(Locale.ROOT)
					+ ", so the user can't reply there any more; nothing was drafted.";
		}
		if (body == null || body.isBlank()) {
			return "Nothing was drafted: the body is empty.";
		}
		if (PLACEHOLDER.matcher(body).find()) {
			return "Not drafted: it has a gap in square brackets for the user to fill in. Write the whole email "
					+ "without one, and end with an appropriate closing in the selected language and no name.";
		}
		ReplyDrafts.Checked checked = inbox.drafts().check(userId, thread, body.strip(), inbox.said(), responseLanguage);
		if (!checked.passed()) {
			return "Not drafted: " + checked.problem() + ". Draft it again with only those figures, or none.";
		}
		emit.accept(StreamEvent.draftReply(thread.threadId(), checked.body()));
		return "The draft is now in the reply box for " + thread.bank() + ": \"" + checked.body() + "\" Tell the "
				+ "user in a sentence that it's there for them to edit and send; don't repeat it in full, and "
				+ "don't say it was sent.";
	}
}
