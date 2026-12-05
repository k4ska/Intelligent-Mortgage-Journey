<script setup lang="ts">
import type { InboxEmail } from '~/types/api'
import { useAdvisorStore } from '~/stores/advisor'
import { useInboxStore } from '~/stores/inbox'
import {
  advisorPrompts,
  copy,
  dateLocale,
  formatUnreadCount,
  formatYears,
  localizeCondition,
  localizeError,
  localizeEmailSubject,
  localizeEmailPreview,
  language,
} from '~/utils/copy'
import { formatCents, formatMoney, formatNumber } from '~/utils/numbers'
import { statusClass } from '~/utils/offers'
import { localizeBankEmailBody } from '~/utils/bankEmail'

const inbox = useInboxStore()
const advisor = useAdvisorStore()
const confirmationEmail = ref<InboxEmail | null>(null)
const confirming = ref(false)
const question = ref('')
const assistantLog = ref<HTMLElement | null>(null)
const threadMessages = computed(() => advisor.messages.filter(message => message.threadId === inbox.selectedThreadId))
const lastMessage = computed(() => threadMessages.value.at(-1))

onMounted(() => {
  void inbox.load()
  void advisor.load()
})

watch(() => inbox.selectedThreadId, () => {
  confirmationEmail.value = null
  confirming.value = false
  question.value = ''
})

watch(() => `${inbox.selectedThreadId}:${threadMessages.value.length}:${lastMessage.value?.text.length}`, async () => {
  await nextTick()

  if (assistantLog.value) {
    assistantLog.value.scrollTop = assistantLog.value.scrollHeight
  }
})

const replyInput = ref<HTMLTextAreaElement | null>(null)

// The reply box grows with its text (an advisor draft is several paragraphs), up to
// about half the screen; past that it scrolls.
async function fitReply() {
  await nextTick()

  const box = replyInput.value

  if (!box) return

  box.style.height = 'auto'
  box.style.height = `${Math.min(box.scrollHeight + 2, window.innerHeight * 0.45)}px`
}

watch(() => [inbox.replyDraft, inbox.selectedThreadId], fitReply)

// A bank answers a reply straight away; show its email instead of leaving it below the fold.
const emailList = ref<HTMLElement | null>(null)

watch(() => [inbox.selectedThreadId, inbox.activeThread?.emails.length], async ([threadId], [previousThreadId] = []) => {
  await nextTick()

  const list = emailList.value

  if (!list) return

  // A newly opened thread starts at the top; a new email in the same thread scrolls to it.
  if (threadId === previousThreadId) {
    list.lastElementChild?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    })
  } else {
    list.scrollTop = 0
  }
})

// Only the newest offer in a thread can be accepted; a counter-offer replaces the earlier ones.
const latestOfferId = computed(() =>
  inbox.activeThread?.emails
    .filter(email => email.from === 'BANK' && email.type === 'offer' && email.offer)
    .at(-1)?.id
)

const canReply = computed(() =>
  !!inbox.activeThread &&
  ['OPEN', 'OFFER', 'NEGOTIATING', 'CLOSED'].includes(inbox.activeThread.status)
)

function formatTime(value: string) {
  const date = new Date(value)

  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(dateLocale.value, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(date)
}

// Offer expiry is a calendar date, not a timestamp.
// UTC avoids accidentally displaying the previous day in another time zone.
function formatOfferDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`)

  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(dateLocale.value, {
      dateStyle: 'medium',
      timeZone: 'UTC',
    }).format(date)
}

async function sendReply() {
  const body = inbox.replyDraft.trim()

  if (!body) return

  const threadId = inbox.selectedThreadId

  if (await inbox.reply(body) && inbox.selectedThreadId === threadId) {
    inbox.replyDraft = ''
  }
}

const questionInput = ref<HTMLTextAreaElement | null>(null)

async function askAdvisor(prompt = question.value) {
  const text = prompt.trim()

  if (!text) return

  const threadId = inbox.selectedThreadId

  if (await inbox.assist(text) && inbox.selectedThreadId === threadId) {
    question.value = ''
  }

  // The box is disabled while the advisor answers, which drops the focus; give it back.
  await nextTick()
  questionInput.value?.focus()
}

// Like the chat: Enter asks, Shift+Enter is a new line.
function onQuestionKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault()
    void askAdvisor()
  }
}

function askToAccept(email: InboxEmail) {
  if (inbox.accepting || inbox.replyingThreadId || !email.offer) return

  confirmationEmail.value = email
  confirming.value = true
}

async function confirmAcceptance() {
  const threadId = inbox.activeThread?.threadId
  const emailId = confirmationEmail.value?.id

  if (!threadId || emailId == null) return

  confirming.value = false
  confirmationEmail.value = null

  await inbox.accept(threadId, emailId)
}
</script>

<template>
  <div class="mx-auto flex h-full min-h-0 w-full max-w-[1700px] flex-col gap-3 p-3 md:flex-row lg:gap-4 lg:p-4">
    <section class="app-panel flex min-h-0 flex-col md:w-[290px] md:shrink-0" :aria-label="copy.inboxTitle">
      <div class="app-panel-header">
        <UIcon name="i-lucide-inbox" class="text-lg" />
        <h1 class="font-semibold">{{ copy.inboxTitle }}</h1>

        <span v-if="inbox.unreadCount" class="ml-auto text-sm text-[var(--ui-text-muted)]">
          {{ formatUnreadCount(inbox.unreadCount) }}
        </span>
      </div>

      <div class="min-h-0 overflow-y-auto">
        <p v-if="inbox.loading && !inbox.loaded" class="p-4 text-sm text-[var(--ui-text-muted)]">
          {{ copy.inboxLoading }}
        </p>

        <div v-if="inbox.error" class="space-y-2 p-4 text-sm" role="alert">
          <p class="text-red-600">
            {{ localizeError(inbox.error) }}
          </p>

          <UButton color="neutral" variant="soft" size="sm" @click="inbox.load(true)">
            {{ copy.retry }}
          </UButton>
        </div>

        <button
          v-else-if="inbox.loaded && inbox.threads.length"
          type="button"
          class="flex w-full items-center gap-3 border-b border-[var(--ui-border)] p-4 text-left hover:bg-[var(--ui-bg-muted)] focus-visible:outline-2 focus-visible:outline-[var(--ui-primary)]"
          :class="!inbox.selectedThreadId ? 'bg-[var(--ui-bg-muted)]' : ''"
          :aria-current="!inbox.selectedThreadId ? 'true' : undefined"
          @click="inbox.showBoard()"
        >
          <span class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--ui-primary)] text-white">
            <UIcon name="i-lucide-scale" />
          </span>

          <span class="min-w-0">
            <span class="block text-sm font-semibold">
              {{ copy.offersTitle }}
            </span>

            <span class="block truncate text-xs text-[var(--ui-text-muted)]">
              {{ copy.offersNav }}
            </span>
          </span>
        </button>

        <p v-if="inbox.loaded && !inbox.threads.length && !inbox.error" class="p-5 text-sm text-[var(--ui-text-muted)]">
          {{ copy.inboxEmpty }}
        </p>

        <button
          v-for="thread in inbox.threads"
          :key="thread.threadId"
          type="button"
          class="block w-full border-b border-[var(--ui-border)] p-4 text-left hover:bg-[var(--ui-bg-muted)] focus-visible:outline-2 focus-visible:outline-[var(--ui-primary)]"
          :class="inbox.selectedThreadId === thread.threadId ? 'bg-[var(--ui-bg-muted)]' : ''"
          :aria-current="inbox.selectedThreadId === thread.threadId ? 'true' : undefined"
          @click="inbox.open(thread.threadId)"
        >
          <span class="flex items-center gap-2">
            <span
              v-if="thread.unread"
              class="size-2 shrink-0 rounded-full bg-[var(--ui-primary)]"
              :aria-label="copy.unread"
            />

            <span class="min-w-0 flex-1 truncate text-sm font-semibold">
              {{ thread.bank.name }}
            </span>

            <span class="shrink-0 text-xs text-[var(--ui-text-dimmed)]">
              {{ formatTime(thread.lastEmail.createdAt) }}
            </span>
          </span>

          <span class="mt-1 block truncate text-sm font-medium">
            {{ localizeEmailSubject(thread.lastEmail.subject, thread.bank.name) }}
          </span>

          <span class="mt-1 block truncate text-sm text-[var(--ui-text-muted)]">
            {{ localizeEmailPreview(thread.lastEmail.preview) }}
          </span>

          <span :class="['mt-2 inline-block rounded-md px-2 py-0.5 text-xs font-medium', statusClass(thread.status)]">
            {{ copy.inboxStatus[thread.status] }}
          </span>
        </button>
      </div>
    </section>

    <div class="flex min-h-0 min-w-0 flex-1 flex-col gap-3 xl:flex-row lg:gap-4">
      <section class="app-panel flex min-h-0 min-w-0 flex-1 flex-col" :aria-label="copy.inboxSelectThread">
        <template v-if="inbox.activeThread">
          <div class="app-panel-header">
            <UIcon name="i-lucide-mail-open" class="text-lg" />

            <h2 class="min-w-0 flex-1 truncate">
              {{ inbox.activeThread.bank.name }}
            </h2>

            <span :class="['shrink-0 rounded-md px-2 py-0.5 text-xs font-medium', statusClass(inbox.activeThread.status)]">
              {{ copy.inboxStatus[inbox.activeThread.status] }}
            </span>
          </div>

          <div ref="emailList" class="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 lg:p-5" aria-live="polite">
            <article
              v-for="email in inbox.activeThread.emails"
              :key="email.id"
              :class="email.from === 'BANK' && email.type === 'confirmation'
                ? 'rounded-xl border border-green-200 bg-green-50 p-4 dark:border-green-900 dark:bg-green-950'
                : 'rounded-xl border border-[var(--ui-border)] p-4'"
            >
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span class="text-sm font-semibold">
                  {{ email.from === 'BANK' ? inbox.activeThread.bank.name : copy.fromYou }}
                </span>

                <time class="text-xs text-[var(--ui-text-muted)]" :datetime="email.createdAt">
                  {{ formatTime(email.createdAt) }}
                </time>
              </div>

              <h3 :class="['mt-3 font-semibold', email.from === 'BANK' && email.type === 'confirmation' ? 'text-green-800 dark:text-green-200' : '']">
                {{ localizeEmailSubject(email.subject, inbox.activeThread.bank.name) }}
              </h3>

              <p :class="['mt-3 whitespace-pre-wrap break-words text-sm leading-6', email.from === 'BANK' && email.type === 'confirmation' ? 'text-green-800 dark:text-green-200' : '']">
                {{ email.from === 'BANK'
                  ? localizeBankEmailBody(email.body, language)
                  : email.body }}
              </p>

              <div v-if="email.offer" class="mt-4 space-y-3 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-bg-muted)] p-4">
                <h4 class="font-semibold">
                  {{ copy.inboxOfferTitle }}
                </h4>

                <dl class="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <dt class="text-[var(--ui-text-muted)]">
                      {{ copy.inboxOfferAmount }}
                    </dt>
                    <dd class="font-semibold">
                      {{ formatMoney(email.offer.amount) }}
                    </dd>
                  </div>

                  <div>
                    <dt class="text-[var(--ui-text-muted)]">
                      {{ copy.inboxOfferRate }}
                    </dt>
                    <dd class="font-semibold">
                      {{ formatNumber(email.offer.euriborPct, 2) }}% +
                      {{ formatNumber(email.offer.marginPct, 2) }}% =
                      {{ formatNumber(email.offer.ratePct, 2) }}%
                    </dd>
                  </div>

                  <div>
                    <dt class="text-[var(--ui-text-muted)]">
                      {{ copy.inboxOfferTerm }}
                    </dt>
                    <dd class="font-semibold">
                      {{ formatYears(email.offer.termYears) }}
                    </dd>
                  </div>

                  <div>
                    <dt class="text-[var(--ui-text-muted)]">
                      {{ copy.inboxOfferMonthly }}
                    </dt>
                    <dd class="font-semibold">
                      {{ formatCents(email.offer.monthlyPayment) }}
                    </dd>
                  </div>

                  <div>
                    <dt class="text-[var(--ui-text-muted)]">
                      {{ copy.inboxOfferValidUntil }}
                    </dt>
                    <dd class="font-semibold">
                      {{ formatOfferDate(email.offer.validUntil) }}
                    </dd>
                  </div>
                </dl>

                <div v-if="email.offer.conditions.length" class="text-sm">
                  <p class="font-semibold">
                    {{ copy.inboxOfferConditions }}
                  </p>

                  <ul class="mt-1 list-disc space-y-1 pl-5">
                    <li v-for="condition in email.offer.conditions" :key="condition">
                      {{ localizeCondition(condition) }}
                    </li>
                  </ul>
                </div>

                <UButton
                  v-if="email.id === latestOfferId && !['ACCEPTED', 'CLOSED', 'DECLINED'].includes(inbox.activeThread.status)"
                  icon="i-lucide-check-circle"
                  :disabled="inbox.accepting || !!inbox.replyingThreadId"
                  :loading="inbox.accepting"
                  @click="askToAccept(email)"
                >
                  {{ copy.inboxAccept }}
                </UButton>
              </div>
            </article>

            <p
              v-if="inbox.replyingThreadId === inbox.activeThread.threadId && inbox.activeThread.status !== 'CLOSED'"
              class="flex items-center gap-2 text-sm text-[var(--ui-text-muted)]"
              role="status"
            >
              <UIcon name="i-lucide-loader-circle" class="animate-spin" aria-hidden="true" />
              {{ inbox.activeThread.bank.name }} {{ copy.inboxTyping }}
            </p>
          </div>

          <div v-if="canReply" class="shrink-0 space-y-2 border-t border-[var(--ui-border)] p-4">
            <p v-if="inbox.replyError" class="text-sm text-red-600" role="alert">
              {{ localizeError(inbox.replyError) }}
            </p>

            <form class="space-y-2" @submit.prevent="sendReply">
              <label for="bank-reply" class="block text-sm font-medium">
                {{ copy.inboxReplyPlaceholder }}
              </label>

              <textarea
                id="bank-reply"
                ref="replyInput"
                v-model="inbox.replyDraft"
                rows="4"
                class="app-input w-full resize-y"
                :placeholder="copy.inboxReplyPlaceholder"
                :disabled="!!inbox.replyingThreadId || inbox.accepting"
              />

              <div class="flex justify-end">
                <UButton
                  type="submit"
                  icon="i-lucide-send"
                  :disabled="!inbox.replyDraft.trim() || !!inbox.replyingThreadId || inbox.accepting"
                  :loading="!!inbox.replyingThreadId"
                >
                  {{ copy.inboxReplySend }}
                </UButton>
              </div>
            </form>
          </div>

          <p v-if="inbox.acceptError" class="border-t border-[var(--ui-border)] p-4 text-sm text-red-600" role="alert">
            {{ localizeError(inbox.acceptError) }}
          </p>

          <p
            v-else-if="inbox.activeThread.status === 'ACCEPTED'"
            class="flex items-center gap-2 border-t border-green-200 bg-green-50 p-4 text-sm font-medium text-green-800 dark:border-green-900 dark:bg-green-950 dark:text-green-200"
            role="status"
          >
            <UIcon name="i-lucide-circle-check" aria-hidden="true" />
            {{ copy.inboxAcceptedNotice }}
          </p>
        </template>

        <InboxOffersBoard v-else-if="!inbox.selectedThreadId" />

        <div v-else class="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center text-sm text-[var(--ui-text-muted)]">
          <UIcon name="i-lucide-mail-open" class="text-3xl" />

          <p v-if="inbox.opening">
            {{ copy.threadLoading }}
          </p>

          <template v-else-if="inbox.threadError">
            <p class="text-red-600" role="alert">
              {{ localizeError(inbox.threadError) }}
            </p>

            <UButton color="neutral" variant="soft" @click="inbox.open(inbox.selectedThreadId)">
              {{ copy.retry }}
            </UButton>
          </template>

          <p v-else>
            {{ copy.inboxSelectThread }}
          </p>
        </div>
      </section>

      <section
        v-if="inbox.activeThread"
        class="app-panel flex min-h-[320px] min-w-0 flex-col xl:min-h-0 xl:w-[350px] xl:shrink-0"
        :aria-label="copy.inboxAdvisorTitle"
      >
        <div class="app-panel-header">
          <UIcon name="i-lucide-messages-square" class="text-lg" />
          <h2>{{ copy.inboxAdvisorTitle }}</h2>
        </div>

        <div
          ref="assistantLog"
          class="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-4"
          role="log"
          aria-live="polite"
          aria-relevant="additions text"
        >
          <p v-if="advisor.loading" class="text-sm text-[var(--ui-text-muted)]">
            {{ copy.loading }}
          </p>

          <p v-else-if="!threadMessages.length" class="text-sm text-[var(--ui-text-muted)]">
            {{ copy.inboxAdvisorHint }}
          </p>

          <ChatMessageBubble
            v-for="message in threadMessages"
            :key="message.id"
            :message="message"
            :streaming="inbox.assistingThreadId === inbox.selectedThreadId"
          />
        </div>

        <div class="shrink-0 space-y-3 border-t border-[var(--ui-border)] p-3">
          <p v-if="inbox.assistError" class="text-sm text-red-600" role="alert">
            {{ localizeError(inbox.assistError) }}
          </p>

          <div class="flex flex-wrap gap-2">
            <UButton
              size="xs"
              color="neutral"
              variant="soft"
              :disabled="!!inbox.assistingThreadId || advisor.sending || !advisor.loaded"
              @click="askAdvisor(advisorPrompts.explain)"
            >
              {{ copy.inboxExplainPrompt }}
            </UButton>

            <UButton
              size="xs"
              color="neutral"
              variant="soft"
              :disabled="!!inbox.assistingThreadId || advisor.sending || !advisor.loaded"
              @click="askAdvisor(advisorPrompts.draft)"
            >
              {{ copy.inboxDraftPrompt }}
            </UButton>
          </div>

          <form class="flex items-end gap-2" @submit.prevent="askAdvisor()">
            <textarea
              ref="questionInput"
              v-model="question"
              rows="2"
              class="app-input min-w-0 flex-1 resize-y"
              :placeholder="copy.inboxAskPlaceholder"
              :aria-label="copy.inboxAskPlaceholder"
              :disabled="!!inbox.assistingThreadId || advisor.sending || !advisor.loaded"
              @keydown="onQuestionKeydown"
            />

            <UButton
              type="submit"
              icon="i-lucide-arrow-up"
              :aria-label="copy.inboxAskSend"
              :disabled="!question.trim() || !!inbox.assistingThreadId || advisor.sending || !advisor.loaded"
              :loading="!!inbox.assistingThreadId"
            />
          </form>
        </div>
      </section>
    </div>

    <UModal
      v-model:open="confirming"
      :title="copy.inboxAcceptTitle"
      :description="copy.inboxAcceptBody"
      :close="false"
    >
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton
            color="neutral"
            variant="ghost"
            :label="copy.inboxAcceptCancel"
            @click="confirming = false"
          />

          <UButton
            icon="i-lucide-check-circle"
            :label="copy.inboxAcceptConfirm"
            @click="confirmAcceptance"
          />
        </div>
      </template>
    </UModal>
  </div>
</template>