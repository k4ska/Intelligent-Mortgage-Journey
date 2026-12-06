import type { ChatInput } from '~/composables/useApi'
import type { ApplicationResult, BankOption, ChartType, ChatChart, ChatMessage, DocumentType, DocumentView, InboxEmail, InboxThread, InboxThreadDetail, MortgageOffer, Profile, ProfileField, Property, PropertyField, StreamEvent } from '~/types/api'
import { mergeProfileFields } from '~/utils/profile'
import type { Language } from '~/utils/copy'
import { mockGreeting, mockText, mockIncome, mockConfirms, mockCorrection, mockWantsBanks, mockWantsDocuments, mockWantsDraft, mockWantsBetterOffer } from './advisorLanguage'

// Explicit development-only mock. Never sends or stores passwords. It intentionally
// does NOT simulate secure authentication: use the real API for that.
interface MockUser { id: string; email: string }
interface MockData { messages: ChatMessage[]; profile: Profile; documents?: DocumentView[]; pendingDocumentType?: DocumentType; nextId: number }
const USERS = 'mortgage-mock-users'
const CURRENT = 'mortgage-mock-current'

function read<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) || '') as T }
  catch { return fallback }
}
function write(key: string, value: unknown) { localStorage.setItem(key, JSON.stringify(value)) }
function users() { return read<MockUser[]>(USERS, []) }
function current(): MockUser {
  const user = read<MockUser | null>(CURRENT, null)
  if (!user) throw Object.assign(new Error('Not authenticated'), { status: 401 })
  return user
}
function key(user: MockUser) { return `mortgage-mock-data:${user.id}` }
function data(user: MockUser, selected: Language = 'en'): MockData {
  const stored = read<MockData | null>(key(user), null)
  if (stored) return stored
  const created: MockData = {
    messages: [{ id: 1, role: 'advisor', text: mockGreeting(selected), createdAt: new Date().toISOString(), corrected: false }],
    profile: { fields: [], property: null },
    nextId: 2,
  }
  save(user, created)
  return created
}
function save(user: MockUser, value: MockData) { write(key(user), value) }
export function mockMe(): MockUser { return current() }
export function mockRegister(email: string): MockUser {
  const normalized = email.trim().toLowerCase()
  if (users().some(user => user.email === normalized)) {
    throw Object.assign(new Error('Email already registered'), { status: 409 })
  }
  const user = { id: `mock-${normalized}`, email: normalized }
  write(USERS, [...users(), user])
  return user
}
export function mockLogin(email: string): MockUser {
  const user = users().find(user => user.email === email.trim().toLowerCase())
  if (!user) throw Object.assign(new Error('Invalid credentials'), { status: 401 })
  write(CURRENT, user)
  return user
}
export function mockLogout() { localStorage.removeItem(CURRENT) }
export function mockChat(selected: Language = 'en'): ChatMessage[] { return data(current(), selected).messages }
/** Start over: forget this user's chat, profile and inbox; the account stays. */
export function mockReset(selected: Language = 'en'): ChatMessage[] {
  const user = current()
  localStorage.removeItem(key(user))
  localStorage.removeItem(inboxKey(user))
  return data(user, selected).messages
}
export function mockProfile(): Profile { return data(current()).profile }

/** Like the backend: the chart buttons appear once the income and the home's price are known. */
export function mockChartTypes(): ChartType[] {
  const { profile } = data(current())
  const known = profile.fields.some(field => field.key === 'netIncome') && profile.property?.fields.some(field => field.key === 'price')
  return known ? ['rate_payment', 'cost_breakdown'] : []
}

/** Fixed sample figures; the real ones come from the backend's calculator. */
export function mockShowChart(chartType: ChartType): ChatMessage {
  if (!mockChartTypes().includes(chartType)) throw Object.assign(new Error('Loan not known yet'), { status: 409 })
  const user = current()
  const state = data(user)
  const chart: ChatChart = chartType === 'rate_payment'
    ? {
        chartType, title: 'Your monthly payment if Euribor changes',
        data: {
          loanAmount: 160000, termYears: 30, marginPct: 1.6, stressRatePct: 6, stressedPayment: 959.28,
          points: [1.1, 2.1, 3.1, 4.1, 5.1].map((euriborPct, i) => ({
            euriborPct, ratePct: Math.round((euriborPct + 1.6) * 100) / 100, monthlyPayment: [648.96, 735.07, 826.04, 921.33, 1020.4][i]!, today: i === 1,
          })),
        },
      }
    : {
        chartType, title: 'What the home costs over the whole loan',
        data: { price: 189000, downPayment: 29000, loanAmount: 160000, termYears: 30, ratePct: 3.7, monthlyPayment: 736.46, totalInterest: 105125.6 },
      }
  const message: ChatMessage = {
    id: state.nextId++, role: 'advisor', createdAt: new Date().toISOString(), corrected: false, chart,
    text: chartType === 'rate_payment'
      ? 'Here is how your monthly payment would change if Euribor goes up or down.'
      : 'Here is what the home costs in all: your down payment, the loan, and the interest over the whole term.',
  }
  state.messages.push(message)
  save(user, state)
  return message
}

// The mocked checklist mirrors DocumentType on the backend. Files are never stored.
const DOCUMENT_TEMPLATES: DocumentView[] = [
  { id: null, type: 'ID', label: 'ID card or passport', status: 'NOT_NEEDED_YET', whereToGet: 'Your own ID card or passport.', why: 'The bank has to know who it lends to.', tips: "Check that it is valid for the next few months; an expired document can't be used.", fileName: null, values: {} },
  { id: null, type: 'PAYSLIP', label: 'Proof of income (payslips or an income statement)', status: 'NOT_NEEDED_YET', whereToGet: 'Your employer, or the Tax and Customs Board (EMTA) e-services.', why: 'It shows that your income is real and regular, which decides how much you can borrow.', tips: 'Banks look at about the last 6 months. A permanent contract past its trial period counts best; if you changed jobs recently, tell the bank up front.', fileName: null, values: {} },
  { id: null, type: 'BANK_STATEMENT', label: 'Bank statement, last 6 months', status: 'NOT_NEEDED_YET', whereToGet: 'Your internet bank.', why: 'It shows your salary coming in, your regular spending and any loan payments the bank should count.', tips: "In the months before applying, avoid new consumer loans or hire purchase, stay out of overdraft, close credit cards you don't use (banks count the limit), and have an explanation ready for any large or unusual transfers.", fileName: null, values: {} },
  { id: null, type: 'DOWN_PAYMENT_PROOF', label: 'Proof of down payment funds', status: 'NOT_NEEDED_YET', whereToGet: 'Your internet bank (savings account statement).', why: 'Banks lend only part of the price; it shows you have the rest yourself.', tips: 'Keep the money in your own account for a while before applying. If part of it is a gift from family, say so and be ready to show where it came from.', fileName: null, values: {} },
  { id: null, type: 'VALUATION', label: 'Valuation report', status: 'NOT_NEEDED_YET', whereToGet: 'A bank-approved licensed valuator, ordered after you have picked the property.', why: 'The bank lends against what the home is worth, not just its asking price.', tips: 'Order it only once you have agreed on the home, from a valuator your bank accepts.', fileName: null, values: {} },
  { id: null, type: 'PURCHASE_AGREEMENT', label: 'Purchase agreement or reservation', status: 'NOT_NEEDED_YET', whereToGet: 'The seller or the real estate agent.', why: 'It shows which home you are buying and on what terms.', tips: 'A reservation or preliminary agreement is usually enough to apply; check that its price matches what you told the bank.', fileName: null, values: {} },
  { id: null, type: 'CO_APPLICANT_ID', label: "Co-applicant's ID card or passport", status: 'NOT_NEEDED_YET', whereToGet: 'The co-applicant.', why: 'The bank has to know everyone who borrows.', tips: 'Check that it is valid for the next few months.', fileName: null, values: {} },
  { id: null, type: 'CO_APPLICANT_PAYSLIP', label: "Co-applicant's proof of income", status: 'NOT_NEEDED_YET', whereToGet: 'The co-applicant: their employer or EMTA e-services.', why: 'The bank counts both incomes, so it needs proof of theirs too.', tips: 'The same as yours: banks look at about the last 6 months of regular income.', fileName: null, values: {} },
]

function checklist(state: MockData): DocumentView[] {
  const hasCoApplicant = state.profile.fields.some(field => field.key === 'hasCoApplicant' && field.value === 'yes')
  return DOCUMENT_TEMPLATES
    .filter(template => !template.type.startsWith('CO_APPLICANT_') || hasCoApplicant || state.documents?.some(doc => doc.type === template.type))
    .map(template => {
      const stored = state.documents?.find(doc => doc.type === template.type)
      return { ...(stored ?? template), values: { ...(stored?.values ?? {}) } }
    })
}

function documentStatus(document: DocumentView): StreamEvent {
  const { type, label, status, whereToGet, why, tips, fileName } = document
  return { type: 'document_status', data: { type, label, status, whereToGet, why, tips, fileName } }
}

export function mockDocuments(): DocumentView[] { return checklist(data(current())) }

export function mockUploadDocument(type: DocumentType, file: File): DocumentView {
  const user = current()
  const state = data(user)
  const document = checklist(state).find(item => item.type === type)
  if (!document) throw Object.assign(new Error('Document does not apply'), { status: 400 })
  const updated: DocumentView = {
    ...document, id: document.id ?? `mock-${type.toLowerCase()}`,
    status: 'UPLOADED', fileName: file.name || 'document', values: {},
  }
  state.documents = checklist(state).map(item => item.type === type ? updated : item)
  save(user, state)
  return updated
}

/** The trigger's reply has no user bubble, just like the backend. */
function mockDocumentTrigger(input: Extract<ChatInput, { trigger: 'DOCUMENT_UPLOADED' }>, language: Language): Response {
  const user = current()
  const state = data(user)
  const document = checklist(state).find(doc => doc.id === input.documentId)
  if (!document) throw Object.assign(new Error('No such document'), { status: 404 })
  if (document.status !== 'UPLOADED' || Object.keys(document.values).length) {
    throw Object.assign(new Error('Document was already read'), { status: 409 })
  }

  const reads: Partial<Record<DocumentType, Partial<Record<ProfileField['key'], string>>>> = {
    PAYSLIP: { netIncome: '2350' },
    BANK_STATEMENT: { monthlyDebtPayments: '150', monthlyLivingCosts: '900' },
    DOWN_PAYMENT_PROOF: { savings: '30000' },
    CO_APPLICANT_PAYSLIP: { coApplicantNetIncome: '2000' },
  }
  const values = { ...reads[document.type] }
  const fields: ProfileField[] = []
  for (const key of Object.keys(values) as ProfileField['key'][]) {
    // Do not contradict a value the user already told the advisor.
    const value = state.profile.fields.find(field => field.key === key)?.value ?? values[key]!
    values[key] = value
    fields.push({ key, value, source: 'DOCUMENT', status: 'UNCERTAIN', sourceDocument: document.type })
  }
  mergeProfileFields(state.profile.fields, fields)
  const updated: DocumentView = { ...document, values, status: fields.length ? 'UPLOADED' : 'CONFIRMED' }
  state.documents = checklist(state).map(doc => doc.type === document.type ? updated : doc)
  state.pendingDocumentType = fields.length ? document.type : undefined
  state.messages.push({ id: state.nextId++, role: 'system', text: `Uploaded ${document.fileName} as: ${document.label}`, createdAt: new Date().toISOString(), corrected: false })
  save(user, state)

  const labels = {
    netIncome: mockText(language, 'netIncome', 'netosissetulek', 'чистый доход'),
    monthlyDebtPayments: mockText(language, 'monthlyDebtPayments', 'laenumaksed', 'платежи по кредитам'),
    monthlyLivingCosts: mockText(language, 'monthlyLivingCosts', 'elamiskulud', 'расходы на жизнь'),
    savings: mockText(language, 'savings', 'säästud', 'сбережения'),
    coApplicantNetIncome: mockText(language, 'coApplicantNetIncome', 'kaastaotleja netosissetulek', 'чистый доход созаявителя'),
  } as Partial<Record<ProfileField['key'], string>>
  const readValues = fields.map(field => `${labels[field.key] ?? field.key}: ${field.value}`).join(', ')
  const answer = fields.length
    ? mockText(language,
        `I read ${fields.map(field => `${field.key}: ${field.value}`).join(', ')} from your ${document.label.toLowerCase()}. Is that right?`,
        `Lugesin dokumendist järgmised väärtused: ${readValues}. Kas need on õiged?`,
        `Я прочитал из документа следующие значения: ${readValues}. Всё верно?`)
    : mockText(language,
        `Thanks, your ${document.label.toLowerCase()} has been confirmed.`,
        'Aitäh, sinu dokument on kinnitatud.',
        'Спасибо, ваш документ подтверждён.')
  return mockReply(user, state, answer, [
    ...(fields.length ? [{ type: 'profile_updated', data: { fields } } as StreamEvent] : []),
    documentStatus(updated),
  ], false, language)
}

function mockReply(user: MockUser, state: MockData, answer: string, events: StreamEvent[], corrected = false, language: Language = 'en'): Response {
  const parts = answer.match(/.{1,12}/gs) || [answer]
  const encoder = new TextEncoder()
  let cancelled = false
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: StreamEvent) => {
        controller.enqueue(encoder.encode(`event:${event.type}\ndata:${JSON.stringify(event.data)}\n\n`))
      }
      try {
        for (const event of events) emit(event)
        for (const delta of parts) {
          await new Promise(resolve => setTimeout(resolve, 65))
          if (cancelled) return
          emit({ type: 'text', data: { delta } })
        }
        const id = state.nextId++
        const finalAnswer = corrected
          ? mockText(language, 'I cannot guarantee approval. A bank needs to assess your finances and application first.',
          "Ma ei saa heakskiitu garanteerida. Pank peab esmalt hindama sinu rahaasju ja taotlust.", "Я не могу гарантировать одобрение. Банк должен сначала оценить ваше финансовое положение и заявку.")
          : answer
        state.messages.push({ id, role: 'advisor', text: finalAnswer, createdAt: new Date().toISOString(), corrected })
        save(user, state)
        if (corrected) emit({ type: 'corrected', data: { messageId: id, text: finalAnswer } })
        emit({ type: 'done', data: { messageId: id } })
        controller.close()
      } catch (error) { controller.error(error) }
    },
    cancel() { cancelled = true },
  })
  return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
}

function detectIncome(message: string): ProfileField[] {
  // A deliberately small mock rule for testing profile_updated before text, not an AI.
  const amount = mockIncome(message)
  return amount !== undefined
    ? [{ key: 'netIncome', value: String(amount), source: 'CHAT', status: 'CONFIRMED' }]
    : []
}

// A made-up property for the mock. Listing data is confirmed; values inferred from
// pasted page text are uncertain until the user confirms them in chat.
function sampleProperty(listingUrl: string | null, source: PropertyField['source'], status: PropertyField['status']): Property {
  return {
    listingUrl,
    fields: [
      { key: 'type', value: 'APARTMENT', source, status },
      { key: 'price', value: '189000', source, status },
      { key: 'location', value: 'Tallinn, Kesklinn', source, status },
      { key: 'size', value: '61.4', source, status },
      { key: 'rooms', value: '3', source, status },
      { key: 'yearBuilt', value: '1937', source, status },
    ],
  }
}

// Development fixtures only. The real picker always uses the banks from the SSE event;
// these match the bank ids the backend uses (#51).
const MOCK_BANKS: BankOption[] = [
  { id: 'seb', name: 'SEB' },
  { id: 'swedbank', name: 'Swedbank' },
  { id: 'lhv', name: 'LHV' },
  { id: 'luminor', name: 'Luminor' },
  { id: 'coop', name: 'Coop Pank' },
]

interface MockInboxData {
  nextId: number
  threads: InboxThread[]
  emails: Record<string, InboxEmail[]>
}

function inboxKey(user: MockUser) { return `mortgage-mock-inbox:${user.id}` }
function inboxData(user: MockUser): MockInboxData {
  return read<MockInboxData>(inboxKey(user), { nextId: 1, threads: [], emails: {} })
}

export function mockSubmitApplication(bankIds: string[]): ApplicationResult {
  const user = current()
  const selected = [...new Set(bankIds)]
  if (!selected.length || selected.some(id => !MOCK_BANKS.some(bank => bank.id === id))) {
    throw Object.assign(new Error('Invalid banks'), { status: 400 })
  }

  const state = inboxData(user)
  const applicationId = `mock-application-${state.nextId++}`
  const threads: ApplicationResult['threads'] = []
  for (const id of selected) {
    const bank = MOCK_BANKS.find(option => option.id === id)!
    const threadId = `mock-thread-${state.nextId++}`
    const createdAt = new Date().toISOString()
    const subject = 'Your mortgage application'
    const body = `Thank you for applying to ${bank.name}. Could you confirm the property you would like to buy and the loan amount you need? We look forward to hearing from you.`
    const email: InboxEmail = {
      id: `mock-email-${state.nextId++}`,
      from: 'BANK',
      type: 'question',
      subject,
      body,
      offer: null,
      createdAt,
    }
    state.emails[threadId] = [email]
    state.threads.unshift({
      threadId,
      bank,
      status: 'OPEN',
      unread: true,
      lastEmail: { subject, preview: body.slice(0, 120), createdAt },
      offer: null,
      previousOffer: null,
    })
    threads.push({ threadId, bankId: id, status: 'OPEN' })
  }
  write(inboxKey(user), state)
  return { applicationId, threads }
}

export function mockGetInbox(): InboxThread[] {
  const state = inboxData(current())
  // Like the backend, each thread carries its latest offer and the one it replaced.
  return state.threads.map((thread) => {
    const offers = (state.emails[thread.threadId] ?? [])
      .filter(email => email.from === 'BANK' && email.type === 'offer' && email.offer)
      .map(email => email.offer!)
    return { ...thread, offer: offers.at(-1) ?? null, previousOffer: offers.at(-2) ?? null }
  })
}

export function mockGetThread(threadId: string): InboxThreadDetail {
  const user = current()
  const state = inboxData(user)
  const thread = state.threads.find(item => item.threadId === threadId)
  if (!thread) throw Object.assign(new Error('Thread not found'), { status: 404 })
  thread.unread = false
  write(inboxKey(user), state)
  return { threadId, bank: thread.bank, status: thread.status, emails: state.emails[threadId] || [] }
}

/** One response stream for out-of-band chat triggers, without a user bubble. */
function mockTriggerReply(answer: string): Response {
  const user = current()
  const state = data(user)
  const encoder = new TextEncoder()
  const id = state.nextId++
  state.messages.push({ id, role: 'advisor', text: answer, createdAt: new Date().toISOString(), corrected: false })
  save(user, state)
  return new Response(new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(encoder.encode(`event:text\ndata:${JSON.stringify({ delta: answer })}\n\n`))
      controller.enqueue(encoder.encode(`event:done\ndata:${JSON.stringify({ messageId: id })}\n\n`))
      controller.close()
    },
  }), { headers: { 'Content-Type': 'text/event-stream' } })
}

function mockOfferAccepted(threadId: string, language: Language): Response {
  const thread = inboxData(current()).threads.find(item => item.threadId === threadId && item.status === 'ACCEPTED')
  if (!thread) throw Object.assign(new Error('Offer not accepted'), { status: 409 })
  return mockTriggerReply(mockText(language,
        `You accepted ${thread.bank.name}'s mortgage offer. Next, arrange signing, any required property valuation, and home insurance with the bank.`,
        `Võtsid vastu panga ${thread.bank.name} kodulaenupakkumise. Järgmisena lepi pangaga kokku allkirjastamine, vajalik hindamine ja kodukindlustus.`,
        `Вы приняли предложение банка ${thread.bank.name}. Согласуйте с банком подписание договора, необходимую оценку и страхование жилья.`))
}

function mockApplicationSent(applicationId: string, language: Language): Response {
  // The mock owns only applications via its persisted bank threads. Validate the ID
  // format and that there really are threads before generating an advisor response.
  const inbox = inboxData(current())
  if (!/^mock-application-\d+$/.test(applicationId) || !inbox.threads.length) {
    throw Object.assign(new Error('Application not found'), { status: 404 })
  }
  const banks = [...new Set(inbox.threads.map(item => item.bank.name))].join(', ')
  return mockTriggerReply(mockText(language,
        `Your application has been sent to ${banks}. Open the Inbox to read their responses, and ask me for help explaining offers or drafting replies.`,
        `Sinu taotlus saadeti pankadele ${banks}. Loe vastuseid postkastist ja küsi minult abi pakkumiste selgitamisel või vastuste koostamisel.`,
        `Ваша заявка отправлена в банки: ${banks}. Откройте почту, чтобы прочитать ответы; я могу объяснить предложения или помочь составить ответ.`))
}

/** Streaming advisor turns from the inbox; saved in the SAME mock conversation as chat. */
export function mockAssist(threadId: string, text: string, language: Language = 'en'): Response {
  const user = current()
  const inbox = inboxData(user)
  const thread = inbox.threads.find(item => item.threadId === threadId)
  if (!thread) throw Object.assign(new Error('Thread not found'), { status: 404 })
  if (!text.trim()) throw Object.assign(new Error('Question required'), { status: 400 })
  const history = data(user)
  const createdAt = new Date().toISOString()
  history.messages.push({ id: history.nextId++, role: 'user', text: text.trim(), createdAt, corrected: false, threadId })
  save(user, history)

  const offer = inbox.emails[threadId]?.find(item => item.offer)?.offer
  const wantsDraft = mockWantsDraft(text)
  const answer = wantsDraft
    ? mockText(language,
        `Here is a suggested reply to ${thread.bank.name}. You can edit it before sending. Nothing has been sent to the bank.`,
        `Koostasin vastuse pangale ${thread.bank.name}. Saad seda enne saatmist muuta. Pangale ei ole midagi saadetud.`,
        `Я подготовил ответ банку ${thread.bank.name}. Вы можете отредактировать его перед отправкой. Банку ничего не отправлено.`)
    : offer
      ? mockText(language,
        `${thread.bank.name} has offered €${offer.amount.toLocaleString('en-US')} over ${offer.termYears} years at ${offer.euriborPct}% Euribor plus a ${offer.marginPct}% margin (${offer.ratePct}% total). The simulated monthly payment is €${offer.monthlyPayment}. Review the conditions and expiry before deciding.`,
        `${thread.bank.name} pakub €${offer.amount} laenu ${offer.termYears} aastaks. Euribor on ${offer.euriborPct}% ja marginaal ${offer.marginPct}% (kokku ${offer.ratePct}%). Kuumakse on €${offer.monthlyPayment}. Vaata tingimusi ja kehtivusaega.`,
        `${thread.bank.name} предлагает кредит на €${offer.amount} сроком ${offer.termYears} лет. Euribor — ${offer.euriborPct}%, маржа — ${offer.marginPct}% (всего ${offer.ratePct}%). Ежемесячный платёж — €${offer.monthlyPayment}. Проверьте условия и срок действия.`)
      : mockText(language,
        `${thread.bank.name} has asked for more information. You can reply here, or ask me to draft a response.`,
        `${thread.bank.name} küsis lisateavet. Saad siin vastata või paluda mul vastus koostada.`,
        `${thread.bank.name} запросил дополнительную информацию. Вы можете ответить здесь или попросить меня составить ответ.`)
  const draft = mockText(language,
        `Hello ${thread.bank.name},\n\nThank you for your response. Could you please clarify the offer conditions and let me know if a lower margin is possible?\n\nBest regards`,
        `Tere, ${thread.bank.name}!\n\nTäname vastuse eest. Kas saaksite täpsustada pakkumise tingimusi ja öelda, kas madalam marginaal on võimalik?\n\nLugupidamisega`,
        `Здравствуйте, ${thread.bank.name}!\n\nСпасибо за ответ. Не могли бы вы уточнить условия предложения и сообщить, возможно ли снизить маржу?\n\nС уважением`)
  const encoder = new TextEncoder()
  let cancelled = false
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: StreamEvent) => controller.enqueue(encoder.encode(`event:${event.type}\ndata:${JSON.stringify(event.data)}\n\n`))
      try {
        const parts = answer.match(/.{1,22}/gs) ?? [answer]
        for (const delta of parts) {
          await new Promise(resolve => setTimeout(resolve, 45))
          if (cancelled) return
          emit({ type: 'text', data: { delta } })
        }
        if (wantsDraft) emit({ type: 'draft_reply', data: { threadId, body: draft } })
        const id = history.nextId++
        history.messages.push({ id, role: 'advisor', text: answer, createdAt: new Date().toISOString(), corrected: false, threadId })
        save(user, history)
        emit({ type: 'done', data: { messageId: id } })
        controller.close()
      } catch (error) { controller.error(error) }
    },
    cancel() { cancelled = true },
  })
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } })
}

/** A reply is persisted first. The API promise resolves only after the bank responds. */
export async function mockReplyToThread(threadId: string, body: string): Promise<void> {
  const user = current()
  const state = inboxData(user)
  const thread = state.threads.find(item => item.threadId === threadId)
  if (!thread) throw Object.assign(new Error('Thread not found'), { status: 404 })
  if (!body.trim()) throw Object.assign(new Error('Empty reply'), { status: 400 })
  if (['ACCEPTED', 'DECLINED'].includes(thread.status)) {
    throw Object.assign(new Error('Thread is no longer open'), { status: 409 })
  }
  const emails = state.emails[threadId] || []
  emails.push({
    id: `mock-email-${state.nextId++}`, from: 'USER', type: 'reply',
    subject: `Re: ${emails.at(-1)?.subject ?? 'Mortgage application'}`, body: body.trim(),
    offer: null, createdAt: new Date().toISOString(),
  })
  state.emails[threadId] = emails
  write(inboxKey(user), state)
  // A closed thread takes the user's last "no thanks" but gets no bank answer.
  if (thread.status === 'CLOSED') return

  // Like #78, the bank replies within this same POST request.
  await new Promise(resolve => setTimeout(resolve, 1200))
  const latest = inboxData(user)
  const updated = latest.threads.find(item => item.threadId === threadId)
  if (!updated || ['CLOSED', 'ACCEPTED'].includes(updated.status)) return
  // Like the backend: asking for more lowers the margin 0.15 a step, down to 1.5%, then "final".
  const lastOffer = latest.emails[threadId]?.filter(email => email.type === 'offer' && email.offer).at(-1)?.offer
  const asks = mockWantsBetterOffer(body)
  const validUntil = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
  let email: InboxEmail
  if (lastOffer && !asks) {
    email = {
      id: `mock-email-${latest.nextId++}`, from: 'BANK', type: 'confirmation', subject: 'We will be in touch soon',
      body: 'Thank you for your reply. We have received it and will send you any additional information as soon as possible.',
      offer: null, createdAt: new Date().toISOString(),
    }
  } else if (lastOffer && lastOffer.marginPct <= 1.5) {
    email = {
      id: `mock-email-${latest.nextId++}`, from: 'BANK', type: 'message', subject: 'Re: your mortgage offer',
      body: 'Thank you for your message. Our current offer is already the best we can do, so it stays as it is.',
      offer: null, createdAt: new Date().toISOString(),
    }
  } else {
    const marginPct = lastOffer ? Math.round((lastOffer.marginPct - 0.15) * 100) / 100 : 1.8
    const ratePct = Math.round((2.5 + marginPct) * 100) / 100
    const offer: MortgageOffer = {
      amount: 150000, termYears: 25, euriborPct: 2.5, marginPct, ratePct,
      monthlyPayment: Math.round(817 - (1.8 - marginPct) * 80), validUntil,
      conditions: ['Property valuation accepted by the bank', 'Home insurance before disbursement'],
    }
    const answer = lastOffer
      ? `Thank you for your message. We can lower our margin to ${marginPct}%.${marginPct <= 1.5 ? ' This is our final offer.' : ''}`
      : 'Thank you for the additional information. We can offer you the following mortgage terms.'
    email = {
      id: `mock-email-${latest.nextId++}`, from: 'BANK', type: 'offer',
      subject: lastOffer ? 'Our updated offer' : 'Your mortgage offer', body: answer, offer, createdAt: new Date().toISOString(),
    }
    updated.status = 'OFFER'
  }
  latest.emails[threadId]!.push(email)
  updated.unread = true
  updated.lastEmail = { subject: email.subject, preview: email.body, createdAt: email.createdAt }
  write(inboxKey(user), latest)
}

export function mockAcceptOffer(threadId: string, emailId: string | number): void {
  const user = current()
  const state = inboxData(user)
  const thread = state.threads.find(item => item.threadId === threadId)
  if (!thread) throw Object.assign(new Error('Thread not found'), { status: 404 })
  if (state.threads.some(item => item.status === 'ACCEPTED')) {
    throw Object.assign(new Error('An offer is already accepted'), { status: 409 })
  }
  const email = state.emails[threadId]?.find(item => String(item.id) === String(emailId))
  if (thread.status !== 'OFFER' && thread.status !== 'NEGOTIATING') throw Object.assign(new Error('No open offer'), { status: 409 })
  if (!email || email.from !== 'BANK' || email.type !== 'offer' || !email.offer) {
    throw Object.assign(new Error('Only a bank offer can be accepted'), { status: 400 })
  }
  if (state.emails[threadId]?.filter(item => item.type === 'offer' && item.offer).at(-1) !== email) {
    throw Object.assign(new Error('A newer offer replaced this one'), { status: 409 })
  }
  for (const item of state.threads) item.status = item.threadId === threadId ? 'ACCEPTED' : 'CLOSED'
  const message: InboxEmail = {
    id: `mock-email-${state.nextId++}`, from: 'BANK', type: 'confirmation',
    subject: 'Mortgage offer accepted',
    body: 'We have received your acceptance. Please visit your branch to arrange signing the contract.',
    offer: null, createdAt: new Date().toISOString(),
  }
  state.emails[threadId]!.push(message)
  thread.unread = true
  thread.lastEmail = { subject: message.subject, preview: message.body, createdAt: message.createdAt }
  write(inboxKey(user), state)
}

export function mockSend(input: ChatInput, language: Language = 'en'): Response {
  if (typeof input !== 'string') {
    switch (input.trigger) {
      case 'DOCUMENT_UPLOADED': return mockDocumentTrigger(input, language)
      case 'OFFER_ACCEPTED': return mockOfferAccepted(input.threadId, language)
      case 'APPLICATION_SENT': return mockApplicationSent(input.applicationId, language)
    }
  }
  const text = input
  const user = current()
  const state = data(user)
  state.messages.push({ id: state.nextId++, role: 'user', text, createdAt: new Date().toISOString(), corrected: false })
  const fields = detectIncome(text)
  if (/\b(?:have|with|using) (?:a )?co.applicant\b/i.test(text) || /taotlen koos|mul on kaastaotleja|подаю вместе|у меня есть созаявитель/iu.test(text)) {
    fields.push({ key: 'hasCoApplicant', value: 'yes', source: 'CHAT', status: 'CONFIRMED' })
  }
  mergeProfileFields(state.profile.fields, fields)

  let propertyUpdate: Property | null = null
  let propertyReply = ''
  const link = text.match(/\b(?:https?:\/\/)?(?:www\.)?kv\.ee\/[^\s<>"']+/i)?.[0]
    .replace(/[.,;!?)]*$/, '')
  if (link) {
    const listingUrl = /^https?:\/\//i.test(link) ? link : `https://${link}`
    propertyUpdate = sampleProperty(listingUrl, 'LISTING', 'CONFIRMED')
    propertyReply = mockText(language, 'I have added a sample property from that kv.ee link.',
          "Lisasin kv.ee lingilt näidiskinnisvara.", "Я добавил пример недвижимости по ссылке kv.ee.")
  } else if (/^\s*(?:pasted (?:page|listing) text|kuulutuse tekst|текст объявления):/iu.test(text)) {
    propertyUpdate = sampleProperty(null, 'CHAT', 'UNCERTAIN')
    propertyReply = mockText(language, 'I have extracted sample details from the pasted page text. Are these correct?',
          "Lisasin kleebitud kuulutusest näidisandmed. Kas need on õiged?", "Я добавил пример данных из объявления. Всё верно?")
  }

  const documentEvents: StreamEvent[] = []
  let documentReply = ''
  const waiting = checklist(state).filter(document => document.status === 'UPLOADED' && Object.keys(document.values).length > 0)
  const pending = waiting.find(document => document.type === state.pendingDocumentType) ?? waiting[0]
  const confirmed = mockConfirms(text)
  const correction = mockCorrection(text)
  if (pending && (confirmed || correction)) {
    const readKeys = Object.keys(pending.values) as ProfileField['key'][]
    const confirmedFields = state.profile.fields.filter(field => readKeys.includes(field.key))
    for (const field of confirmedFields) {
      if (correction && confirmedFields.length === 1) {
        field.value = correction[1]!.replace(/[\s,]/g, '')
        field.source = 'CHAT'
        delete field.sourceDocument
      }
      field.status = 'CONFIRMED'
    }
    const updated: DocumentView = { ...pending, status: 'CONFIRMED' }
    state.pendingDocumentType = undefined
    state.documents = checklist(state).map(document => document.type === pending.type ? updated : document)
    if (confirmedFields.length) documentEvents.push({ type: 'profile_updated', data: { fields: confirmedFields } })
    documentEvents.push(documentStatus(updated))
    documentReply = mockText(language, 'Thanks — I have confirmed the values from your document.',
          "Aitäh, kinnitasin dokumendi väärtused.", "Спасибо, я подтвердил данные из вашего документа.")
  } else if (confirmed && state.profile.property?.fields.some(field => field.status === 'UNCERTAIN')) {
    const existing = state.profile.property
    propertyUpdate = { ...existing, fields: existing.fields.map(field => ({ ...field, status: 'CONFIRMED' as const })) }
    propertyReply = mockText(language, 'Thanks — I have confirmed the property details.',
          "Aitäh, kinnitasin kinnisvara andmed.", "Спасибо, я подтвердил данные о недвижимости.")
  }

  const askingForDocuments = mockWantsDocuments(text)
  if (askingForDocuments) {
    const requested: DocumentType[] = ['ID', 'PAYSLIP', 'BANK_STATEMENT', 'DOWN_PAYMENT_PROOF']
    if (state.profile.fields.some(field => field.key === 'hasCoApplicant' && field.value === 'yes')) {
      requested.push('CO_APPLICANT_ID', 'CO_APPLICANT_PAYSLIP')
    }
    const currentDocuments = checklist(state)
    state.documents = currentDocuments.map(document => requested.includes(document.type) && document.status === 'NOT_NEEDED_YET'
      ? { ...document, id: `mock-${document.type.toLowerCase()}`, status: 'NEEDED' as const }
      : document)
    for (const document of state.documents) {
      if (requested.includes(document.type)) documentEvents.push(documentStatus(document))
    }
    documentReply = mockText(language, 'I have requested the documents needed for your application. You can upload them in the left panel.',
          "Märkisin taotluse jaoks vajalikud dokumendid. Saad need vasakul üles laadida.", "Я отметил необходимые документы. Вы можете загрузить их в левой панели.")
  }
  if (propertyUpdate) state.profile.property = propertyUpdate
  save(user, state)

  const wantsBanks = mockWantsBanks(text)
  const ready = state.profile.fields.some(field => field.key === 'netIncome')
  const showPicker = wantsBanks && ready
  const shouldCorrect = /\bcorrect me\b/i.test(text) || /paranda mind|исправь меня/iu.test(text)
  const answer = shouldCorrect
    ? mockText(language, 'Your loan is guaranteed to be approved.',
          "Sinu laen kiidetakse kindlasti heaks.", "Ваш кредит гарантированно одобрят.")
    : documentReply || (wantsBanks
      ? showPicker
        ? mockText(language, 'You can choose one or more banks below and send your application.',
          "Saad allpool valida ühe või mitu panka ning taotluse saata.", "Вы можете выбрать один или несколько банков ниже и отправить заявку.")
        : mockText(language, 'Before we contact banks, please tell me your monthly net income.',
          "Enne pankade poole pöördumist ütle palun oma igakuine netosissetulek.", "Прежде чем обратиться в банки, укажите свой ежемесячный чистый доход.")
      : propertyUpdate
        ? propertyReply
        : fields.length
          ? mockText(language, 'Thanks — I have added those details to your profile. What else should I know?',
          "Aitäh, lisasin andmed sinu profiilile. Mida peaksin veel teadma?", "Спасибо, я добавил данные в ваш профиль. Что ещё мне нужно знать?")
          : mockText(language, 'Thanks for sharing. Tell me a little more about your finances or the home you are looking for.',
          "Aitäh! Räägi veidi rohkem oma rahaasjadest või kodust, mida otsid.", "Спасибо! Расскажите немного подробнее о своих финансах или жилье, которое ищете."))
  return mockReply(user, state, answer, [
    ...(fields.length ? [{ type: 'profile_updated', data: { fields } } as StreamEvent] : []),
    ...(propertyUpdate ? [{ type: 'property_updated', data: { property: propertyUpdate } } as StreamEvent] : []),
    ...documentEvents,
    ...(showPicker ? [{ type: 'bank_picker', data: { banks: MOCK_BANKS } } as StreamEvent] : []),
  ], shouldCorrect, language)
}
