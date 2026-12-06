package com.seb.mortgage.bank;

import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;

/**
 * Whether a reply to an offer asks for a better one. With an API key the
 * {@link NegotiationAgent} reads it; without one, or when it fails, a few keywords do.
 */
@Component
public class Negotiator {

	private static final Logger log = LoggerFactory.getLogger(Negotiator.class);

	private static final Pattern ASKS = Pattern.compile(
			"\\b(lower|better|reduce|discount|cheaper|negotiat\\w*|match|beat|margin|improve|madalam\\p{L}*\\s+marginaal\\p{L}*|parem\\p{L}*\\s+pakkumin\\p{L}*|vähendad?a?\\s+marginaali|alandad?a?\\s+marginaali|сниз\\p{L}*\\s+марж\\p{L}*|пониз\\p{L}*\\s+марж\\p{L}*|уменьш\\p{L}*\\s+марж\\p{L}*|более\\s+выгодн\\p{L}*\\s+предложен\\p{L}*)\\b", Pattern.UNICODE_CHARACTER_CLASS);
	private static final Pattern OTHER_BANK = Pattern.compile("\\b(?:(another|other) (bank|offer)|teis\\p{L}*\\s+pang\\p{L}*|друг\\p{L}*\\s+банк\\p{L}*)\\b", Pattern.UNICODE_CHARACTER_CLASS);
	private static final Map<NegotiationAgent.Question, Pattern> QUESTIONS = Map.of(
			NegotiationAgent.Question.EARLY_REPAYMENT, Pattern.compile(
					"\\b(early|earlier|extra|prepay\\w*|pay (it )?off|ahead of time|sooner|ennetähtaeg\\p{L}*|досрочн\\p{L}*)\\b", Pattern.UNICODE_CHARACTER_CLASS),
			NegotiationAgent.Question.LONGER_TERM, Pattern.compile(
					"\\b(\\d{2} years|longer|extend\\w*|pikem\\p{L}*\\s+laenuperiood\\p{L}*|pikendad?a?|продл\\p{L}*\\s+срок|увелич\\p{L}*\\s+срок|\\d{2}\\s+лет)\\b", Pattern.UNICODE_CHARACTER_CLASS),
			NegotiationAgent.Question.DOCUMENTS, Pattern.compile("\\b(documents?|papers?|paperwork|payslips?|dokument\\p{L}*|palgaleh\\p{L}*|документ\\p{L}*|справк\\p{L}*)\\b", Pattern.UNICODE_CHARACTER_CLASS),
			NegotiationAgent.Question.FEES, Pattern.compile("\\b(fees?|charges?|commission|costs? of|lepingutasu\\p{L}*|teenustasu\\p{L}*|комисси\\p{L}*|сбор\\p{L}*)\\b", Pattern.UNICODE_CHARACTER_CLASS));

	private final ObjectProvider<NegotiationAgent> agent;
	private final BankCatalogService banks;

	public Negotiator(ObjectProvider<NegotiationAgent> agent, BankCatalogService banks) {
		this.agent = agent;
		this.banks = banks;
	}

	public NegotiationAgent.Reading read(BankCatalogService.Bank bank, String reply) {
		NegotiationAgent reader = agent.getIfAvailable();
		if (reader != null) {
			try {
				return reader.read(bank.name(), reply);
			} catch (RuntimeException e) {
				log.warn("Negotiation reader failed, falling back to keywords: {}", e.toString());
			}
		}
		return byKeywords(bank, reply);
	}

	NegotiationAgent.Reading byKeywords(BankCatalogService.Bank bank, String reply) {
		String text = reply.toLowerCase(Locale.ROOT);
		boolean asks = ASKS.matcher(text).find();
		boolean otherBank = OTHER_BANK.matcher(text).find() || banks.banks().stream()
				.filter(other -> !other.id().equals(bank.id()))
				.anyMatch(other -> Pattern.compile("\\b" + Pattern.quote(other.name().toLowerCase(Locale.ROOT)) + "\\b")
						.matcher(text).find());
		List<NegotiationAgent.Question> questions = Arrays.stream(NegotiationAgent.Question.values())
				.filter(question -> QUESTIONS.get(question).matcher(text).find())
				.toList();
		return new NegotiationAgent.Reading(asks, asks && otherBank, questions);
	}
}
