package com.seb.mortgage.bank;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;

import com.seb.mortgage.profile.ProfileField;
import com.seb.mortgage.profile.ProfileKey;
import com.seb.mortgage.profile.ProfileService;
import com.seb.mortgage.property.PropertyKey;
import com.seb.mortgage.property.PropertyService;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Negotiating the margin through the API. No API key in tests, so the {@link Negotiator}
 * reads replies by keywords. SEB: base margin 1.65%, lowest 1.35%, 2 rounds.
 */
@SpringBootTest
@AutoConfigureMockMvc
class NegotiationFlowTest {

	@Autowired MockMvc mvc;
	@Autowired ObjectMapper mapper;
	@Autowired ProfileService profile;
	@Autowired PropertyService properties;

	private record Thread(MockHttpSession session, String id) {}

	@Test
	void eachAskLowersTheMarginOneStepUntilTheFinalOffer() throws Exception {
		Thread seb = sebOffer();

		reply(seb, "Could you lower the margin a little?");
		JsonNode second = lastEmail(seb);
		assertThat(second.path("type").asString()).isEqualTo("offer");
		assertThat(second.path("offer").path("marginPct").asDouble()).isEqualTo(1.5);
		assertThat(second.path("body").asString()).contains("margin of 1.5%").doesNotContain("final offer");
		assertThat(thread(seb).path("status").asString()).isEqualTo("OFFER");

		reply(seb, "Thanks, can you do any better?");
		JsonNode third = lastEmail(seb);
		assertThat(third.path("offer").path("marginPct").asDouble()).isEqualTo(1.35);
		assertThat(third.path("body").asString()).contains("This is our final offer.");

		reply(seb, "Please lower it once more.");
		JsonNode fourth = lastEmail(seb);
		assertThat(fourth.path("type").asString()).isEqualTo("message");
		assertThat(fourth.path("offer").isNull()).isTrue();
		assertThat(fourth.path("body").asString()).contains("already the best we can do");
	}

	@Test
	void anotherBanksOfferGetsTheLowestMarginStraightAway() throws Exception {
		Thread seb = sebOffer();

		reply(seb, "LHV offered me a better deal, can you match it?");

		JsonNode counter = lastEmail(seb);
		assertThat(counter.path("offer").path("marginPct").asDouble()).isEqualTo(1.35);
		assertThat(counter.path("body").asString()).contains("This is our final offer.")
				.contains("other bank's offer you mentioned");
	}

	@Test
	void eachBankWritesItsCounterOfferInItsOwnTone() {
		BankCatalogService catalog = new BankCatalogService();
		BankAgent agent = new BankAgent(null, null, mapper);
		OfferCalculator.Offer offer = new OfferCalculator.Offer(160000, 25, 2.1, 1.5, 3.6, 809.6, java.util.List.of(),
				java.time.LocalDate.of(2026, 12, 2));

		java.util.Set<String> openings = new java.util.HashSet<>();
		for (BankCatalogService.Bank bank : catalog.banks()) {
			String body = agent.counterOffer(bank, offer, false, false).body();
			assertThat(body).contains("margin of 1.5%");
			openings.add(body.substring(0, body.indexOf("We can offer")));
		}
		assertThat(openings).hasSize(catalog.banks().size());
	}

	@Test
	void aLowerMarginLowersTheRateAndThePayment() throws Exception {
		Thread seb = sebOffer();
		JsonNode first = lastEmail(seb).path("offer");

		reply(seb, "Can you lower the margin?");

		JsonNode better = lastEmail(seb).path("offer");
		assertThat(better.path("amount").asDouble()).isEqualTo(first.path("amount").asDouble());
		assertThat(better.path("ratePct").asDouble()).isEqualTo(first.path("ratePct").asDouble() - 0.15,
				org.assertj.core.data.Offset.offset(0.001));
		assertThat(better.path("monthlyPayment").asDouble()).isLessThan(first.path("monthlyPayment").asDouble());
	}

	@Test
	void aReplyThatAsksNothingGetsTheUsualAnswer() throws Exception {
		Thread seb = sebOffer();

		reply(seb, "Thank you, I'll think about it.");

		JsonNode answer = lastEmail(seb);
		assertThat(answer.path("type").asString()).isEqualTo("confirmation");
		assertThat(thread(seb).path("emails").size()).isEqualTo(3);
	}

	@Test
	void theBankAnswersTheCommonQuestions() throws Exception {
		Thread seb = sebOffer();

		reply(seb, "Can I make extra repayments early without a fee? And could the term be 30 years instead?");

		JsonNode answer = lastEmail(seb);
		assertThat(answer.path("type").asString()).isEqualTo("message");
		assertThat(answer.path("body").asString()).contains("Early repayment: you can pay extra")
				.contains("Over 30 years the estimated monthly payment would be")
				.doesNotContain("Documents:");
		assertThat(thread(seb).path("status").asString()).isEqualTo("OFFER");
	}

	@Test
	void aQuestionNextToAnAskGetsTheCounterOfferThenTheAnswer() throws Exception {
		Thread seb = sebOffer();

		reply(seb, "Could you lower the margin? And what documents do you need from me?");

		JsonNode emails = thread(seb).path("emails");
		assertThat(emails.get(emails.size() - 2).path("offer").path("marginPct").asDouble()).isEqualTo(1.5);
		assertThat(emails.get(emails.size() - 1).path("body").asString()).contains("Documents: before signing");
	}

	@Test
	void acceptingGetsTheNextSteps() throws Exception {
		Thread seb = sebOffer();

		accept(seb, lastEmail(seb).path("id").asString()).andExpect(status().isNoContent());

		JsonNode confirmation = lastEmail(seb);
		assertThat(confirmation.path("subject").asString()).isEqualTo("Your mortgage with SEB: next steps");
		assertThat(confirmation.path("body").asString()).contains("valuation report", "home insurance",
				"SEB branch to sign the loan contract", "notary");
	}

	@Test
	void theContractFeeIsAShareOfTheLoanWithAMinimum() {
		assertThat(BankAgent.contractFee(163000)).isEqualTo(815);
		assertThat(BankAgent.contractFee(40000)).isEqualTo(300);
	}

	@Test
	void onlyTheNewestOfferCanBeAccepted() throws Exception {
		Thread seb = sebOffer();
		String firstOffer = lastEmail(seb).path("id").asString();
		reply(seb, "Could you lower the margin?");
		String newerOffer = lastEmail(seb).path("id").asString();

		accept(seb, firstOffer).andExpect(status().isConflict());
		accept(seb, newerOffer).andExpect(status().isNoContent());
		assertThat(thread(seb).path("status").asString()).isEqualTo("ACCEPTED");
	}

	@Test
	void afterAcceptingAnOfferTheUserCantApplyAgain() throws Exception {
		Thread seb = sebOffer();
		accept(seb, lastEmail(seb).path("id").asString()).andExpect(status().isNoContent());

		mvc.perform(post("/api/applications").session(seb.session())
						.contentType(MediaType.APPLICATION_JSON).content("{\"bankIds\":[\"coop\"]}"))
				.andExpect(status().isConflict());

		assertThat(thread(seb).path("status").asString()).isEqualTo("ACCEPTED");
	}

	@Test
	void theInboxListsEachThreadsOfferAndTheOneItReplaced() throws Exception {
		Thread seb = sebOffer();
		JsonNode first = summary(seb);
		assertThat(first.path("offer").path("marginPct").asDouble()).isEqualTo(1.65);
		assertThat(first.path("previousOffer").isNull()).isTrue();

		reply(seb, "Could you lower the margin a little?");
		JsonNode countered = summary(seb);
		assertThat(countered.path("offer").path("marginPct").asDouble()).isEqualTo(1.5);
		assertThat(countered.path("previousOffer").path("marginPct").asDouble()).isEqualTo(1.65);
		assertThat(countered.path("offer").path("monthlyPayment").asDouble())
				.isLessThan(countered.path("previousOffer").path("monthlyPayment").asDouble());
	}

	@Test
	void acceptingAnOfferLeavesTheClosedThreadsRead() throws Exception {
		Thread seb = sebOffer("seb", "lhv");
		accept(seb, lastEmail(seb).path("id").asString()).andExpect(status().isNoContent());

		JsonNode inbox = mapper.readTree(mvc.perform(get("/api/inbox").session(seb.session()))
				.andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
		JsonNode lhv = null;
		for (JsonNode thread : inbox) {
			if ("lhv".equals(thread.path("bank").path("id").asString())) {
				lhv = thread;
			}
		}
		assertThat(lhv).isNotNull();
		assertThat(lhv.path("status").asString()).isEqualTo("CLOSED");
		assertThat(lhv.path("unread").asBoolean()).isFalse();
	}

	@Test
	void theKeywordReaderTellsAnAskFromAQuestion() {
		Negotiator negotiator = new Negotiator(null, new BankCatalogService());
		BankCatalogService.Bank seb = new BankCatalogService().find("seb");

		assertThat(negotiator.byKeywords(seb, "Could you lower the margin?").asksForBetterOffer()).isTrue();
		assertThat(negotiator.byKeywords(seb, "Kas madalam marginaal on võimalik?").asksForBetterOffer()).isTrue();
		assertThat(negotiator.byKeywords(seb, "Можно ли снизить маржу?").asksForBetterOffer()).isTrue();
		assertThat(negotiator.byKeywords(seb, "Какие документы нужны?").asksForBetterOffer()).isFalse();
		assertThat(negotiator.byKeywords(seb, "Какие документы нужны?").questions())
				.contains(NegotiationAgent.Question.DOCUMENTS);
		assertThat(negotiator.byKeywords(seb, "What documents do you need?").asksForBetterOffer()).isFalse();
		assertThat(negotiator.byKeywords(seb, "Swedbank offered less, can you match it?").mentionsCompetingOffer())
				.isTrue();
		assertThat(negotiator.byKeywords(seb, "SEB, can you lower the margin?").mentionsCompetingOffer()).isFalse();
		assertThat(negotiator.byKeywords(seb, "Are there any fees, and can I pay it off early?").questions())
				.containsExactly(NegotiationAgent.Question.EARLY_REPAYMENT, NegotiationAgent.Question.FEES);
		assertThat(negotiator.byKeywords(seb, "Thanks, I'll think about it.").questions()).isEmpty();
	}

	/** A user with an offer from SEB: the first email in the thread. */
	private Thread sebOffer() throws Exception {
		return sebOffer("seb");
	}

	/** The same, applying to these banks too; SEB is the first. */
	private Thread sebOffer(String... bankIds) throws Exception {
		String credentials = "{\"email\":\"negotiate-" + UUID.randomUUID() + "@example.com\",\"password\":\"password123\"}";
		mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content(credentials))
				.andExpect(status().isCreated());
		var login = mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content(credentials))
				.andExpect(status().isOk()).andReturn();
		UUID userId = UUID.fromString(mapper.readTree(login.getResponse().getContentAsString()).path("id").asString());
		MockHttpSession session = (MockHttpSession) login.getRequest().getSession(false);
		profile.save(userId, ProfileKey.NET_INCOME, "5000", ProfileField.Source.CHAT, ProfileField.Status.CONFIRMED);
		profile.save(userId, ProfileKey.SAVINGS, "40000", ProfileField.Source.CHAT, ProfileField.Status.CONFIRMED);
		properties.updateFromChat(userId, Map.of(PropertyKey.TYPE, "APARTMENT", PropertyKey.PRICE, "200000",
				PropertyKey.LOCATION, "Tallinn"), ProfileField.Status.CONFIRMED, true);
		String response = mvc.perform(post("/api/applications").session(session)
						.contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(Map.of("bankIds", bankIds))))
				.andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
		String sebThread = null;
		for (JsonNode thread : mapper.readTree(response).path("threads")) {
			if ("seb".equals(thread.path("bankId").asString()) || sebThread == null) {
				sebThread = thread.path("threadId").asString();
			}
		}
		Thread seb = new Thread(session, sebThread);
		assertThat(lastEmail(seb).path("offer").path("marginPct").asDouble()).isEqualTo(1.65);
		return seb;
	}

	private void reply(Thread thread, String body) throws Exception {
		mvc.perform(post("/api/inbox/" + thread.id() + "/reply").session(thread.session())
						.contentType(MediaType.APPLICATION_JSON).content(mapper.writeValueAsString(Map.of("body", body))))
				.andExpect(status().isNoContent());
	}

	private org.springframework.test.web.servlet.ResultActions accept(Thread thread, String emailId) throws Exception {
		return mvc.perform(post("/api/inbox/" + thread.id() + "/accept").session(thread.session())
				.contentType(MediaType.APPLICATION_JSON).content("{\"emailId\":\"" + emailId + "\"}"));
	}

	private JsonNode thread(Thread thread) throws Exception {
		return mapper.readTree(mvc.perform(get("/api/inbox/" + thread.id()).session(thread.session()))
				.andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
	}

	/** The thread as the inbox list shows it. */
	private JsonNode summary(Thread thread) throws Exception {
		for (JsonNode item : mapper.readTree(mvc.perform(get("/api/inbox").session(thread.session()))
				.andExpect(status().isOk()).andReturn().getResponse().getContentAsString())) {
			if (thread.id().equals(item.path("threadId").asString())) {
				return item;
			}
		}
		throw new AssertionError("Thread not in the inbox: " + thread.id());
	}

	private JsonNode lastEmail(Thread thread) throws Exception {
		JsonNode emails = thread(thread).path("emails");
		return emails.get(emails.size() - 1);
	}
}
