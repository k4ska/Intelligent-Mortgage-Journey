package com.seb.mortgage.advisor;

import java.util.List;
import java.util.NoSuchElementException;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.messages.MessageType;
import org.springframework.ai.chat.messages.SystemMessage;
import org.springframework.ai.chat.messages.ToolResponseMessage;
import org.springframework.ai.chat.messages.UserMessage;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;
import org.springframework.ai.chat.prompt.ChatOptions;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.ai.model.tool.ToolCallingChatOptions;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.JdbcTemplate;

import com.seb.mortgage.bank.Application;
import com.seb.mortgage.bank.ApplicationRepository;
import com.seb.mortgage.bank.BankAgent;
import com.seb.mortgage.bank.EmailGateway;
import com.seb.mortgage.conversation.ConversationService;
import com.seb.mortgage.conversation.Message;
import com.seb.mortgage.documents.Document;
import com.seb.mortgage.documents.DocumentService;
import com.seb.mortgage.documents.DocumentType;
import com.seb.mortgage.profile.ProfileField;
import com.seb.mortgage.profile.ProfileFieldView;
import com.seb.mortgage.profile.ProfileKey;
import com.seb.mortgage.profile.ProfileService;
import com.seb.mortgage.property.PropertyKey;
import com.seb.mortgage.property.PropertyService;

import reactor.core.publisher.Flux;

/** One advisor turn, end to end through the orchestrator, without a real LLM. */
class AdvisorOrchestratorTest {

	@Nested
	@SpringBootTest(properties = "spring.ai.openai.api-key=")
	@SuppressWarnings("unused")
	class WithoutKey {

		@Autowired AdvisorOrchestrator orchestrator;
		@Autowired ConversationService conversations;

		@Test
		void givesTheCannedReplyAndSavesBothMessages() {
			UUID userId = UUID.randomUUID();

			List<StreamEvent> events = orchestrator.send(userId, "Could I get a loan?").collectList().block();

			assertThat(events).extracting(StreamEvent::type).containsExactly("text", "done");
			assertThat(events.get(0)).isEqualTo(StreamEvent.text(AdvisorOrchestrator.OFFLINE_REPLY));

			List<Message> history = conversations.history(userId);
			assertThat(history).extracting(Message::getRole)
					.containsExactly(Message.Role.ADVISOR, Message.Role.USER, Message.Role.ADVISOR);
			assertThat(history).extracting(Message::getText).containsExactly(
					ConversationService.GREETING, "Could I get a loan?", AdvisorOrchestrator.OFFLINE_REPLY);
			assertThat(events.get(1)).isEqualTo(StreamEvent.done(history.get(2).getId()));
		}

		@Autowired DocumentService documents;
		@Autowired ProfileService profile;

		/** #72: without a key the upload turn gives the canned reply, and nothing is read or invented. */
		@Test
		void anUploadReadsNothing() {
			UUID userId = UUID.randomUUID();
			profile.save(userId, ProfileKey.NET_INCOME, "2300", ProfileField.Source.CHAT, ProfileField.Status.CONFIRMED);
			documents.request(userId, DocumentType.PAYSLIP);
			UUID payslip = documents.upload(userId, DocumentType.PAYSLIP, "payslip.pdf").id();

			List<StreamEvent> events = orchestrator.documentUploaded(userId, payslip).collectList().block();

			assertThat(events).extracting(StreamEvent::type).containsExactly("document_status", "text", "done");
			assertThat(events.get(1)).isEqualTo(StreamEvent.text(AdvisorOrchestrator.OFFLINE_REPLY));
			assertThat(profile.fields(userId)).extracting(ProfileFieldView::source)
					.containsExactly(ProfileField.Source.CHAT);
			assertThat(conversations.history(userId)).extracting(Message::getRole)
					.containsExactly(Message.Role.ADVISOR, Message.Role.SYSTEM, Message.Role.ADVISOR);
			assertThat(conversations.history(userId).get(1).getText())
					.isEqualTo("Uploaded payslip.pdf as: " + DocumentType.PAYSLIP.label());
		}
	}

	@Nested
	@SpringBootTest(properties = "spring.ai.openai.api-key=sk-dummy")
	@Import(WithModel.FakeModelConfig.class)
	@SuppressWarnings("unused")
	class WithModel {

		@TestConfiguration
		static class FakeModelConfig {

			@Bean
			@Primary
			FakeChatModel fakeChatModel() {
				return new FakeChatModel();
			}
		}

		/**
		 * Plays the model in both steps of a turn. Act ({@code call}): answers "Hello there",
		 * or, for a message ending in {@link #INVENTS}, replays #88: it writes a reply and
		 * calls updateProfile with values the user never gave. For {@link #SAVES_THEN_CHECKS}
		 * it saves the income, then checks affordability in the next round (#94); for
		 * {@link #NEVER_STOPS} it calls a tool every round. Reply ({@code stream}): the reply
		 * written after the tools ran. For {@link #MAKES_UP} it answers without tools with a
		 * payment nobody gave.
		 * It also plays the verifier (#67), answering with {@link #verdict}. It remembers the
		 * prompt of each call.
		 */
		static class FakeChatModel implements ChatModel {
			static final String INVENTS = "only a house";
			static final String INVENTED_TEXT = "Thanks, I've saved your savings as €0.";
			static final String SAVES_THEN_CHECKS = "I earn 2350 a month, can I afford it?";
			static final String NEVER_STOPS = "check it again and again";
			/** Starts writing a reply, then calls a tool after all (#138). */
			static final String WRITES_THEN_CALLS = "What is Euribor anyway?";
			static final String WRITTEN_FIRST = "Let me look that up. ";
			static final String MAKES_UP = "What would I pay a month?";
			static final String MADE_UP_REPLY = "You would pay about €1,234 a month.";
			static final String APPROVE = "{\"approved\":true,\"rewrite\":null}";
			static final String SAFE_REPLY = "I can't give a monthly payment yet. What is your net income?";
			static final String REJECT = "{\"approved\":false,\"rewrite\":\"" + SAFE_REPLY + "\"}";
			/** Makes the verifier's call fail. */
			static final String BROKEN = "broken";
			static final String READ = "{\"values\":[{\"key\":\"netIncome\",\"value\":\"2350\"}]}";
			static final String READ_BACK = "I read €2,350 net from your payslip. Is that right?";
			static final String CONFIRMS = "Yes, that's right";
			static final String CORRECTS = "No, it's 2,400";
			static final String TO_THE_BANKS = "Send my application to the banks";
			static final String LHV_OFFER = "We can offer you 150000 euros over 25 years at a margin of 1.8%.";
			static final String HELP_REPLY = "Help me reply";
			static final String DRAFT = "Thank you for the offer. Could you lower the margin from 1.8%?";
			static final String TRIGGERED = "Here is what happened.";
			static final String SAVES_PROPERTY_AND_CHECKS = "no credit cards, apartment in Kalamaja 198000";

			volatile String verdict = APPROVE;
			final AtomicInteger verifierCalls = new AtomicInteger();

			/** Every act call of the last turn, in order. */
			final List<Prompt> actPrompts = new CopyOnWriteArrayList<>();
			volatile Prompt actPrompt;
			volatile Prompt replyPrompt;
			volatile Prompt verifierPrompt;

			/** Like OpenAI's: options that can carry tools. */
			@Override
			public ChatOptions getOptions() {
				return ToolCallingChatOptions.builder().build();
			}

			@Override
			public ChatResponse call(Prompt prompt) {
				List<org.springframework.ai.chat.messages.Message> messages = prompt.getInstructions();
				if (messages.stream().anyMatch(m -> m instanceof SystemMessage
						&& m.getText().contains("quality-and-safety checker"))) {
					verifierPrompt = prompt;
					verifierCalls.incrementAndGet();
					if (verdict.equals(BROKEN)) {
						throw new IllegalStateException("verifier down");
					}
					return new ChatResponse(List.of(new Generation(new AssistantMessage(verdict))));
				}
				if (messages.stream().anyMatch(m -> m instanceof SystemMessage
						&& m.getText().contains("document reader in a prototype"))) {
					return new ChatResponse(List.of(new Generation(new AssistantMessage(READ))));
				}
				if (messages.getLast() instanceof SystemMessage note && note.getText().startsWith("The user just uploaded")) {
					actPrompt = prompt;
					return new ChatResponse(List.of(new Generation(new AssistantMessage(READ_BACK))));
				}
				if (messages.getLast() instanceof SystemMessage note && note.getText().startsWith("The user just")) {
					actPrompt = prompt;
					return new ChatResponse(List.of(new Generation(new AssistantMessage(TRIGGERED))));
				}
				int lastUser = 0;
				for (int i = 0; i < messages.size(); i++) {
					if (messages.get(i) instanceof UserMessage) {
						lastUser = i;
					}
				}
				if (lastUser == messages.size() - 1) {
					actPrompts.clear();
				}
				actPrompt = prompt;
				actPrompts.add(prompt);
				String user = messages.get(lastUser).getText();
				// Earlier turns have no tool messages, so these are this turn's rounds so far.
				long round = messages.subList(lastUser, messages.size()).stream()
						.filter(ToolResponseMessage.class::isInstance).count() + 1;

				if (user.endsWith(INVENTS) && round == 1) {
					return toolCall(INVENTED_TEXT, "updateProfile",
							"{\"fields\":[{\"key\":\"savings\",\"value\":\"0\",\"quote\":\"only a house\"},"
									+ "{\"key\":\"netIncome\",\"value\":\"3300\",\"quote\":\"only a house\"}]}");
				}
				if (user.equals(SAVES_THEN_CHECKS) && round == 1) {
					return toolCall("Saving that.", "updateProfile",
							"{\"fields\":[{\"key\":\"netIncome\",\"value\":\"2350\",\"quote\":\"I earn 2350 a month\"}]}");
				}
				if (user.equals(SAVES_THEN_CHECKS) && round == 2) {
					return toolCall("Now checking.", "checkAffordability", "{}");
				}
				if (user.equals(SAVES_PROPERTY_AND_CHECKS) && round == 1) {
					return toolCall("Saving the property.", "updateProperty",
							"{\"fields\":[{\"key\":\"type\",\"value\":\"apartment\",\"quote\":\"apartment in Kalamaja\"},"
									+"{\"key\":\"price\",\"value\":\"198000\",\"quote\":\"198000\"},"
									+"{\"key\":\"location\",\"value\":\"Kalamaja, Tallinn\",\"quote\":\"Kalamaja\"}],"
									+"\"newProperty\":true}");
				}
				if (user.equals(CONFIRMS) && round == 1) {
					return toolCall("", "confirmDocument", "{\"type\":\"PAYSLIP\",\"quote\":\"Yes, that's right\"}");
				}
				if (user.equals(CORRECTS) && round == 1) {
					return toolCall("", "updateProfile",
							"{\"fields\":[{\"key\":\"netIncome\",\"value\":\"2400\",\"quote\":\"it's 2,400\"}]}");
				}
				if (user.endsWith(HELP_REPLY) && round == 1) {
					return toolCall("Drafting.", "draftReply", "{\"body\":\"" + DRAFT + "\"}");
				}
				if (user.equals(TO_THE_BANKS) && round == 1) {
					return toolCall("Sending it.", "showBankPicker", "{}");
				}
				if (user.equals(MAKES_UP)) {
					return new ChatResponse(List.of(new Generation(new AssistantMessage(MADE_UP_REPLY))));
				}
				if (user.equals(NEVER_STOPS)) {
					// A new save that is refused every round: a save may always need another round.
					return toolCall("Again.", "updateProfile",
							"{\"fields\":[{\"key\":\"netIncome\",\"value\":\"" + round + "\",\"quote\":\"again\"}]}");
				}
				return new ChatResponse(List.of(new Generation(new AssistantMessage(round == 1 ? "Hello there" : "Done."))));
			}

			private static ChatResponse toolCall(String text, String tool, String arguments) {
				AssistantMessage call = AssistantMessage.builder().content(text)
						.toolCalls(List.of(new AssistantMessage.ToolCall("call-" + tool, "function", tool, arguments)))
						.build();
				return new ChatResponse(List.of(new Generation(call)));
			}

			/** The first act round streams (#138); the reply step is the call after the tools. */
			@Override
			public Flux<ChatResponse> stream(Prompt prompt) {
				List<org.springframework.ai.chat.messages.Message> messages = prompt.getInstructions();
				boolean replyStep = messages.getLast() instanceof SystemMessage note
						&& note.getText().startsWith("You just used your tools");
				if (!replyStep) {
					if (messages.getLast().getText().equals(WRITES_THEN_CALLS)) {
						actPrompts.clear();
						actPrompt = prompt;
						actPrompts.add(prompt);
						return Flux.just(new ChatResponse(List.of(new Generation(new AssistantMessage(WRITTEN_FIRST)))),
								toolCall("", "explainTerm", "{\"topic\":\"Euribor\"}"));
					}
					return Flux.just(call(prompt));
				}
				replyPrompt = prompt;
				return Flux.just("Got it. ", "How much do you earn per month?").map(text ->
						new ChatResponse(List.of(new Generation(new AssistantMessage(text)))));
			}
		}

		@Autowired AdvisorOrchestrator orchestrator;
		@Autowired ConversationService conversations;
		@Autowired FakeChatModel model;
		@Autowired ProfileService profile;
		@Autowired DocumentService documents;
		@Autowired PropertyService property;

		@BeforeEach
		void approveByDefault() {
			model.verdict = FakeChatModel.APPROVE;
			model.verifierCalls.set(0);
		}

		@Test
		void aTurnWithoutToolsIsOneCall() {
			UUID userId = UUID.randomUUID();

			List<StreamEvent> events = orchestrator.send(userId, "Hi").collectList().block();

			assertThat(events).extracting(StreamEvent::type).containsExactly("text", "done");
			assertThat(conversations.history(userId)).last().extracting(Message::getText).isEqualTo("Hello there");
			// No figures and no money tools: the verifier isn't asked (#67).
			assertThat(model.verifierCalls).hasValue(0);
		}

		/** #67: a figure from nowhere sends the reply to the verifier, whose safe version replaces it. */
		@Test
		void aMadeUpNumberIsCorrected() {
			UUID userId = UUID.randomUUID();
			model.verdict = FakeChatModel.REJECT;

			List<StreamEvent> events = orchestrator.send(userId, FakeChatModel.MAKES_UP).collectList().block();

			assertThat(model.verifierCalls).hasValue(1);
			Message saved = conversations.history(userId).getLast();
			assertThat(saved.getText()).isEqualTo(FakeChatModel.SAFE_REPLY);
			assertThat(events).extracting(StreamEvent::type).containsExactly("text", "corrected", "done");
			assertThat(events.get(1)).isEqualTo(StreamEvent.corrected(saved.getId(), FakeChatModel.SAFE_REPLY));
			assertThat(events.get(2)).isEqualTo(StreamEvent.done(saved.getId()));
		}

		@Test
		void anApprovedReplyStands() {
			UUID userId = UUID.randomUUID();

			List<StreamEvent> events = orchestrator.send(userId, FakeChatModel.MAKES_UP).collectList().block();

			assertThat(model.verifierCalls).hasValue(1);
			assertThat(events).extracting(StreamEvent::type).containsExactly("text", "done");
			assertThat(conversations.history(userId).getLast().getText()).isEqualTo(FakeChatModel.MADE_UP_REPLY);
		}

		@Test
		void aBrokenVerifierDoesNotBreakTheTurn() {
			UUID userId = UUID.randomUUID();
			model.verdict = FakeChatModel.BROKEN;

			List<StreamEvent> events = orchestrator.send(userId, FakeChatModel.MAKES_UP).collectList().block();

			assertThat(model.verifierCalls).hasPositiveValue();
			assertThat(events).extracting(StreamEvent::type).containsExactly("text", "done");
			assertThat(conversations.history(userId).getLast().getText()).isEqualTo(FakeChatModel.MADE_UP_REPLY);
		}

		/** A turn that checked affordability is verified even when its reply has no figures. */
		@Test
		void selectedLanguageSurvivesToolRoundsAndVerification() {
			UUID userId = UUID.randomUUID();
			allKeyFactsButTheIncome(userId);
			orchestrator.send(userId, FakeChatModel.SAVES_THEN_CHECKS, AdvisorLanguage.RU).collectList().block();
			assertThat(model.actPrompt.getContents()).contains("Application-selected response language: Russian");
			assertThat(model.replyPrompt.getContents()).contains("Application-selected response language: Russian");
			assertThat(model.verifierPrompt.getContents()).contains("including any rewrite, must be in Russian");
			assertThat(conversations.history(userId)).extracting(Message::getText)
					.doesNotContain(AdvisorLanguage.RU.instruction());
			orchestrator.send(userId, "Tere", AdvisorLanguage.ET).collectList().block();
			assertThat(model.actPrompt.getContents()).contains("Application-selected response language: Estonian")
					.doesNotContain("Application-selected response language: Russian");
			orchestrator.send(userId, "Hi").collectList().block();
			assertThat(model.actPrompt.getContents()).contains("Application-selected response language: English");
		}

		@Test
		void aMoneyTurnIsAlwaysVerified() {
			UUID userId = UUID.randomUUID();
			allKeyFactsButTheIncome(userId);

			List<StreamEvent> events = orchestrator.send(userId, FakeChatModel.SAVES_THEN_CHECKS).collectList().block();

			assertThat(model.verifierCalls).hasValue(1);
			assertThat(events).extracting(StreamEvent::type).doesNotContain("corrected").endsWith("done");
		}

		/** #88: act, then a separate reply call that sees what the tools did but no tools. */
		@Test
		void aTurnWithToolsActsThenRepliesWithoutTools() {
			UUID userId = UUID.randomUUID();

			List<StreamEvent> events = orchestrator.send(userId, "It's " + FakeChatModel.INVENTS).collectList().block();

			// The invented values were refused, so nothing was saved and the panel wasn't told anything.
			assertThat(events).extracting(StreamEvent::type).doesNotContain("profile_updated");
			assertThat(profile.fields(userId)).isEmpty();
			// Only the reply step's text reaches the user, streamed; the act step's text is dropped.
			assertThat(events).filteredOn(e -> e.type().equals("text")).extracting(e -> e.data().get("delta"))
					.containsExactly("Got it. ", "How much do you earn per month?");
			assertThat(conversations.history(userId)).last().extracting(Message::getText)
					.isEqualTo("Got it. How much do you earn per month?");
			// The act step had the tools; the reply step has none, only a note of what they did.
			assertThat(((ToolCallingChatOptions) model.actPrompt.getOptions()).getToolCallbacks()).isNotEmpty();
			assertThat(((ToolCallingChatOptions) model.replyPrompt.getOptions()).getToolCallbacks()).isNullOrEmpty();
			assertThat(model.replyPrompt.getInstructions()).extracting(m -> m.getMessageType())
					.doesNotContain(MessageType.TOOL);
			assertThat(model.replyPrompt.getContents())
					.contains("savings=0 was not saved because the user never said it")
					.doesNotContain(FakeChatModel.INVENTED_TEXT);
		}

		/** #94: a later round sees what the earlier one's tools returned, so it can save, then check. */
		@Test
		void aTurnCanSaveAFactThenCheckWithIt() {
			UUID userId = UUID.randomUUID();
			allKeyFactsButTheIncome(userId);

			List<StreamEvent> events = orchestrator.send(userId, FakeChatModel.SAVES_THEN_CHECKS).collectList().block();

			assertThat(events).extracting(StreamEvent::type).contains("profile_updated");
			assertThat(profile.fields(userId)).extracting(f -> f.key() + "=" + f.value()).contains("netIncome=2350");
			// Saving facts immediately triggers the affordability check in code, with no extra act loop.
			assertThat(model.actPrompts).hasSize(1);
			assertThat(toolNames(model.actPrompts.get(0))).doesNotContain("checkAffordability");
			// The model never sees the text it wrote next to its calls, and neither does the user.
			assertThat(model.actPrompts.get(0).getContents()).doesNotContain("Saving that.");
			assertThat(model.replyPrompt.getContents())
					.contains("- updateProfile: Saved: netIncome=2350.")
					.contains("- checkAffordability: Can't tell yet. Still missing: creditCardLimits")
					.doesNotContain("Saving that.", "Now checking.", "Done.");
			assertThat(model.replyPrompt.getInstructions()).extracting(m -> m.getMessageType())
					.doesNotContain(MessageType.TOOL);
			assertThat(conversations.history(userId)).last().extracting(Message::getText)
					.isEqualTo("Got it. How much do you earn per month?");
		}

		@Test
		void savingTheCompletePropertyChecksAffordabilityInTheSameTurn() {
			UUID userId = UUID.randomUUID();
			profile.save(userId, ProfileKey.NET_INCOME, "2450", ProfileField.Source.CHAT, ProfileField.Status.CONFIRMED);
			profile.save(userId, ProfileKey.CO_APPLICANT_NET_INCOME, "2100", ProfileField.Source.CHAT,
					ProfileField.Status.CONFIRMED);
			profile.save(userId, ProfileKey.SAVINGS, "40000", ProfileField.Source.CHAT, ProfileField.Status.CONFIRMED);
			profile.save(userId, ProfileKey.MONTHLY_DEBT_PAYMENTS, "0", ProfileField.Source.CHAT,
					ProfileField.Status.CONFIRMED);
			profile.save(userId, ProfileKey.CREDIT_CARD_LIMITS, "0", ProfileField.Source.CHAT,
					ProfileField.Status.CONFIRMED);
			profile.save(userId, ProfileKey.HAS_CO_APPLICANT, "yes", ProfileField.Source.CHAT,
					ProfileField.Status.CONFIRMED);
			profile.save(userId, ProfileKey.MONTHLY_LIVING_COSTS, "1200", ProfileField.Source.CHAT,
					ProfileField.Status.CONFIRMED);
			profile.save(userId, ProfileKey.DEPENDANTS, "0", ProfileField.Source.CHAT,
					ProfileField.Status.CONFIRMED);

			List<StreamEvent> events = orchestrator.send(userId,
					FakeChatModel.SAVES_PROPERTY_AND_CHECKS).collectList().block();

			assertThat(events).extracting(StreamEvent::type).contains("property_updated");
			assertThat(model.replyPrompt.getContents())
					.contains("- updateProperty:")
					.contains("- checkAffordability:");
			assertThat(conversations.history(userId)).last().extracting(Message::getText)
					.isNotNull();
		}

		/** #73: asking for the banks too early shows no picker, and the advisor knows what's still needed. */
		@Test
		void goingToTheBanksTooEarly() {
			UUID userId = UUID.randomUUID();

			List<StreamEvent> events = orchestrator.send(userId, FakeChatModel.TO_THE_BANKS).collectList().block();

			assertThat(events).extracting(StreamEvent::type).doesNotContain("bank_picker");
			assertThat(toolNames(model.actPrompts.getFirst())).doesNotContain("showBankPicker");
			assertThat(model.actPrompts.getFirst().getContents())
					.contains("Where the conversation is now: getting to know you.")
					.contains("The user can't go to the banks yet").contains("netIncome").contains("a property");
			assertThat(model.replyPrompt.getContents())
					.contains("- showBankPicker: showBankPicker isn't available yet, at this stage (getting to know you)")
					.contains("The user can't go to the banks yet");
		}

		private void allKeyFactsButTheIncome(UUID userId) {
			for (ProfileKey key : List.of(ProfileKey.SAVINGS, ProfileKey.MONTHLY_DEBT_PAYMENTS)) {
				profile.save(userId, key, "0", ProfileField.Source.CHAT, ProfileField.Status.CONFIRMED);
			}
			profile.save(userId, ProfileKey.HAS_CO_APPLICANT, "no", ProfileField.Source.CHAT,
					ProfileField.Status.CONFIRMED);
		}

		private static List<String> toolNames(Prompt prompt) {
			List<ToolCallback> callbacks = ((ToolCallingChatOptions) prompt.getOptions()).getToolCallbacks();
			return callbacks == null ? List.of()
					: callbacks.stream().map(callback -> callback.getToolDefinition().name()).toList();
		}

		@Test
		void repeatedProfileSavingsStopAfterTheImmediateAffordabilityCheck() {
			UUID userId = UUID.randomUUID();

			List<StreamEvent> events = orchestrator.send(userId, FakeChatModel.NEVER_STOPS).collectList().block();

			assertThat(model.actPrompts).hasSize(1);
			assertThat(events).extracting(StreamEvent::type).containsSubsequence("text", "done");
			assertThat(model.replyPrompt.getContents().split("- updateProfile:", -1))
					.hasSize(2);
		}

		/** #138: a reply without tools streams; if the model then calls a tool, the text starts again. */
		@Test
		void textBeforeAToolCallIsReplacedByTheReply() {
			UUID userId = UUID.randomUUID();

			List<StreamEvent> events = orchestrator.send(userId, FakeChatModel.WRITES_THEN_CALLS).collectList().block();

			assertThat(events).extracting(StreamEvent::type).containsSubsequence("text", "text_restart", "text", "done");
			assertThat(events.getFirst()).isEqualTo(StreamEvent.text(FakeChatModel.WRITTEN_FIRST));
			assertThat(model.actPrompts).hasSize(1);
			assertThat(model.replyPrompt.getContents()).contains("- explainTerm: Glossary entry for");
			assertThat(conversations.history(userId)).last().extracting(Message::getText)
					.isEqualTo("Got it. How much do you earn per month?");
		}

		/** #72: the upload is read, the advisor asks to confirm, and "yes" confirms it all. */
		@Test
		void anUploadIsReadThenConfirmed() {
			UUID userId = UUID.randomUUID();
			documents.request(userId, DocumentType.PAYSLIP);
			UUID payslip = documents.upload(userId, DocumentType.PAYSLIP, "payslip.pdf").id();

			List<StreamEvent> events = orchestrator.documentUploaded(userId, payslip).collectList().block();

			assertThat(events).extracting(StreamEvent::type)
					.containsExactly("profile_updated", "document_status", "text", "done");
			assertThat(profile.fields(userId)).containsExactly(new ProfileFieldView("netIncome", "2350",
					ProfileField.Source.DOCUMENT, ProfileField.Status.UNCERTAIN, "PAYSLIP"));
			assertThat(events.get(2)).isEqualTo(StreamEvent.text(FakeChatModel.READ_BACK));
			assertThat(model.actPrompt.getInstructions().getLast().getText())
					.contains("netIncome=2350").contains("ask whether it's right");
			// The figure is in the profile, so the number check passes without the verifier.
			assertThat(model.verifierCalls).hasValue(0);

			List<StreamEvent> confirmed = orchestrator.send(userId, FakeChatModel.CONFIRMS).collectList().block();

			assertThat(confirmed).extracting(StreamEvent::type).contains("profile_updated", "document_status");
			assertThat(profile.fields(userId)).extracting(ProfileFieldView::status)
					.containsExactly(ProfileField.Status.CONFIRMED);
			assertThat(status(userId)).isEqualTo(Document.Status.CONFIRMED);
			// Later turns see the upload as a note in the conversation.
			assertThat(model.actPrompt.getContents()).contains("Uploaded payslip.pdf as:");
		}

		@Test
		void aCorrectionAfterAnUploadSavesTheUsersValue() {
			UUID userId = UUID.randomUUID();
			documents.request(userId, DocumentType.PAYSLIP);
			UUID payslip = documents.upload(userId, DocumentType.PAYSLIP, "payslip.pdf").id();
			orchestrator.documentUploaded(userId, payslip).collectList().block();

			orchestrator.send(userId, FakeChatModel.CORRECTS).collectList().block();

			assertThat(profile.fields(userId)).containsExactly(new ProfileFieldView("netIncome", "2400",
					ProfileField.Source.CHAT, ProfileField.Status.CONFIRMED, null));
			assertThat(status(userId)).isEqualTo(Document.Status.CONFIRMED);
		}

		@Test
		void aDocumentIsReadOnceAndOnlyForItsOwner() {
			UUID userId = UUID.randomUUID();
			documents.request(userId, DocumentType.PAYSLIP);
			UUID payslip = documents.upload(userId, DocumentType.PAYSLIP, "payslip.pdf").id();
			orchestrator.documentUploaded(userId, payslip).collectList().block();

			assertThatThrownBy(() -> orchestrator.documentUploaded(userId, payslip))
					.isInstanceOf(IllegalStateException.class);
			assertThatThrownBy(() -> orchestrator.documentUploaded(UUID.randomUUID(), payslip))
					.isInstanceOf(NoSuchElementException.class);
		}

		private Document.Status status(UUID userId) {
			return documents.checklist(userId).stream().filter(d -> d.type() == DocumentType.PAYSLIP).findFirst()
					.orElseThrow().status();
		}

		@Test
		void theAdvisorSeesTheEarlierConversationAndTheProfile() {
			UUID userId = UUID.randomUUID();
			orchestrator.send(userId, "I earn 2350 a month").collectList().block();

			orchestrator.send(userId, "What do you know about me?").collectList().block();

			String prompt = model.actPrompt.getContents();
			assertThat(prompt)
					.contains(ConversationService.GREETING)
					.contains("I earn 2350 a month")
					.contains("Hello there")
					.contains("What the user's profile, property, documents and bank emails say so far")
					.endsWith("What do you know about me?");
		}
	

		// ---- The advisor at the banks (#80) ----

		@Autowired ApplicationRepository applications;
		@Autowired EmailGateway gateway;
		@Autowired JdbcTemplate jdbc;

		/** An application to SEB and LHV; LHV's thread has an offer. Returns the threads, SEB's first. */
		private List<UUID> applied(UUID userId) {
			UUID applicationId = applications.save(new Application(userId, "{}", "[\"seb\",\"lhv\"]")).getId();
			UUID seb = gateway.createThread(applicationId, userId, "seb").getId();
			gateway.addBankEmail(seb, new BankAgent.Draft("question", "Your application", "What is your income?"));
			UUID lhv = gateway.createThread(applicationId, userId, "lhv").getId();
			gateway.addBankEmail(lhv, new BankAgent.Draft("offer", "Your offer", FakeChatModel.LHV_OFFER));
			return List.of(seb, lhv);
		}

		@Test
		void nextToAThreadTheAdvisorDraftsAReplyButSendsNothing() {
			UUID userId = UUID.randomUUID();
			UUID lhv = applied(userId).get(1);

			List<StreamEvent> events = orchestrator.assist(userId, lhv, FakeChatModel.HELP_REPLY).collectList().block();

			assertThat(events).contains(StreamEvent.draftReply(lhv, FakeChatModel.DRAFT));
			assertThat(events).extracting(StreamEvent::type).endsWith("done");
			// The advisor saw the bank's email and which thread the question was asked next to.
			assertThat(toolNames(model.actPrompts.getFirst())).contains("draftReply");
			assertThat(model.actPrompts.getFirst().getContents()).contains(FakeChatModel.LHV_OFFER)
					.endsWith("[next to the email thread with LHV] " + FakeChatModel.HELP_REPLY);
			// The draft went past the verifier for its tone.
			assertThat(model.verifierCalls).hasValue(1);
			// Both messages are in the one conversation, tagged with the thread; the user's as they wrote it.
			List<Message> history = conversations.history(userId);
			assertThat(history.subList(history.size() - 2, history.size()))
					.extracting(Message::getRole, Message::getText, Message::getThreadId)
					.containsExactly(tuple(Message.Role.USER, FakeChatModel.HELP_REPLY, lhv),
							tuple(Message.Role.ADVISOR, "Got it. How much do you earn per month?", lhv));
			// The draft itself is never an email: the thread still has only the bank's.
			assertThat(gateway.emails(lhv)).hasSize(1);
		}

		@Test
		void aDraftTheVerifierRejectsIsReplacedByItsCalmerVersion() {
			UUID userId = UUID.randomUUID();
			UUID lhv = applied(userId).get(1);
			model.verdict = FakeChatModel.REJECT;

			List<StreamEvent> events = orchestrator.assist(userId, lhv, FakeChatModel.HELP_REPLY).collectList().block();

			assertThat(events).contains(StreamEvent.draftReply(lhv, FakeChatModel.SAFE_REPLY))
					.doesNotContain(StreamEvent.draftReply(lhv, FakeChatModel.DRAFT));
		}

		@Test
		void inTheChatTheAdvisorCannotDraft() {
			UUID userId = UUID.randomUUID();
			UUID lhv = applied(userId).get(1);
			orchestrator.assist(userId, lhv, "Explain this offer").collectList().block();

			List<StreamEvent> events = orchestrator.send(userId, FakeChatModel.HELP_REPLY).collectList().block();

			assertThat(toolNames(model.actPrompts.getFirst())).doesNotContain("draftReply");
			assertThat(events).extracting(StreamEvent::type).doesNotContain("draft_reply");
			assertThat(model.replyPrompt.getContents())
					.contains("draftReply only works next to a bank's email thread in the inbox");
			// Chat turns see the bank emails, and what was asked in the inbox and where.
			assertThat(model.actPrompts.getFirst().getContents()).contains(FakeChatModel.LHV_OFFER)
					.contains("[next to the email thread with LHV] Explain this offer");
		}

		@Test
		void aThreadIsOnlyItsOwners() {
			UUID lhv = applied(UUID.randomUUID()).get(1);

			assertThatThrownBy(() -> orchestrator.assist(UUID.randomUUID(), lhv, "Explain this offer"))
					.isInstanceOf(NoSuchElementException.class);
		}

		@Test
		void afterSendingTheApplicationTheAdvisorSaysWhatTheBanksSaid() {
			UUID userId = UUID.randomUUID();
			applied(userId);
			UUID applicationId = jdbc.queryForObject(
					"SELECT id FROM mortgage_application WHERE user_id = ?", UUID.class, userId);

			List<StreamEvent> events = orchestrator.applicationSent(userId, applicationId).collectList().block();

			assertThat(events).extracting(StreamEvent::type).containsExactly("text", "done");
			assertThat(conversations.history(userId)).extracting(Message::getRole, Message::getText)
					.contains(tuple(Message.Role.SYSTEM, "Sent the application to SEB and LHV"));
			assertThat(model.actPrompt.getInstructions().getLast().getText())
					.startsWith("The user just sent their application to SEB and LHV.");
			assertThat(model.actPrompt.getContents()).contains(FakeChatModel.LHV_OFFER, "What is your income?");
			assertThatThrownBy(() -> orchestrator.applicationSent(UUID.randomUUID(), applicationId))
					.isInstanceOf(NoSuchElementException.class);
		}

		@Test
		void afterAcceptingTheAdvisorGivesTheNextSteps() {
			UUID userId = UUID.randomUUID();
			UUID lhv = applied(userId).get(1);
			assertThatThrownBy(() -> orchestrator.offerAccepted(userId, lhv)).isInstanceOf(IllegalStateException.class);
			jdbc.update("UPDATE email_thread SET status = 'ACCEPTED' WHERE id = ?", lhv);

			List<StreamEvent> events = orchestrator.offerAccepted(userId, lhv).collectList().block();

			assertThat(events).extracting(StreamEvent::type).containsExactly("text", "done");
			assertThat(conversations.history(userId)).extracting(Message::getText)
					.contains("Accepted the offer from LHV");
			assertThat(model.actPrompt.getInstructions().getLast().getText())
					.startsWith("The user just accepted LHV's offer.")
					.contains("notary", "home insurance", "Their threads with SEB are now closed",
							"next to that bank's thread in the inbox");
		}
	}
}
