import type { AgentStatus, ApplicationResult, ChartType, ChatMessage, ConversationSummary, DocumentType, DocumentView, InboxThread, InboxThreadDetail, Profile } from '~/types/api'
import { mockAcceptOffer, mockAssist, mockChartTypes, mockChat, mockShowChart, mockDocuments, mockGetInbox, mockGetThread, mockLogin, mockLogout, mockMe, mockProfile, mockRegister, mockReplyToThread, mockSend, mockSubmitApplication, mockUploadDocument } from '~/mocks/advisor'
import { language } from '~/utils/copy'
import { mockListConversations, mockNewConversation, mockResetConversations, mockSelectConversation } from '~/mocks/conversations'

export interface AuthUser { id: string; email: string }
export type ChatInput = string
  | { trigger: 'DOCUMENT_UPLOADED'; documentId: string }
  | { trigger: 'OFFER_ACCEPTED'; threadId: string }
  | { trigger: 'APPLICATION_SENT'; applicationId: string }

/** All backend URLs and the optional explicit mock switch live in one place. */
export function useApi() {
  const { public: config } = useRuntimeConfig()
  const base = config.apiBase

  // Runtime environment variables can arrive as strings from Docker.
  const mock = String(config.mockApi) === 'true'

  const request = <T>(path: string, options: Parameters<typeof $fetch>[1] = {}) =>
    $fetch<T>(`${base}${path}`, { credentials: 'same-origin', ...options })

  // Run mocks asynchronously so their errors reject like real requests instead of throwing.
  const later = <T>(fn: () => T): Promise<T> => Promise.resolve().then(fn)

  /** Shared POST-SSE transport for both the main chat and inbox advisor.
   *  EventSource cannot POST JSON; fetch provides the ReadableStream we need. */
  const postStream = async (path: string, body: unknown, signal?: AbortSignal): Promise<Response> => {
    const response = await fetch(`${base}${path}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      body: JSON.stringify(body),
      signal,
    })
    if (!response.ok) throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status })
    if (!response.body) throw new Error('Missing SSE response body')
    return response
  }

  return {
    isMock: mock,
    getMe: (): Promise<AuthUser> => mock ? later(mockMe) : request<AuthUser>('/auth/me'),
    register: (email: string, password: string): Promise<AuthUser> => mock
      ? later(() => mockRegister(email))
      : request<AuthUser>('/auth/register', { method: 'POST', body: { email, password } }),
    login: (email: string, password: string): Promise<AuthUser> => mock
      ? later(() => mockLogin(email))
      : request<AuthUser>('/auth/login', { method: 'POST', body: { email, password } }),
    logout: (): Promise<void> => mock
      ? later(mockLogout)
      : request<void>('/auth/logout', { method: 'POST' }),
    getChat: (): Promise<ChatMessage[]> => {
      const selected = language.value
      return mock
        ? later(() => mockChat(selected))
        : request<ChatMessage[]>('/chat', { query: { language: selected } })
    },
    getConversations: (): Promise<ConversationSummary[]> => {
      const selected = language.value
      return mock
        ? later(() => mockListConversations(selected))
        : request<ConversationSummary[]>('/chat/conversations', { query: { language: selected } })
    },
    newConversation: (): Promise<ConversationSummary> => {
      const selected = language.value
      return mock
        ? later(() => mockNewConversation(selected))
        : request<ConversationSummary>('/chat/conversations', { method: 'POST', query: { language: selected } })
    },
    selectConversation: (id: string): Promise<void> => mock
      ? later(() => mockSelectConversation(id))
      : request<void>(`/chat/conversations/${encodeURIComponent(id)}/select`, { method: 'POST' }),
    // Wipes the user's conversation, profile, property, documents and bank emails.
    resetChat: (): Promise<ChatMessage[]> => {
      const selected = language.value
      return mock
        ? later(() => mockResetConversations(selected))
        : request<ChatMessage[]>('/chat/reset', { method: 'POST', query: { language: selected } })
    },
    /** The charts the buttons under the chat can show now; none until the loan is known (#160). */
    getChartTypes: (): Promise<ChartType[]> => mock
      ? later(mockChartTypes)
      : request<ChartType[]>('/chat/charts'),
    /** Shows a chart without the model: the server saves it as an advisor message and returns it. */
    showChart: (chartType: ChartType): Promise<ChatMessage> => mock
      ? later(() => mockShowChart(chartType))
      : request<ChatMessage>('/chat/charts', { method: 'POST', body: { chartType } }),
    getProfile: (): Promise<Profile> => mock
      ? later(mockProfile)
      : request<Profile>('/profile'),
    getDocuments: (): Promise<DocumentView[]> => mock
      ? later(mockDocuments)
      : request<DocumentView[]>('/documents'),
    uploadDocument: (type: DocumentType, file: File): Promise<DocumentView> => {
      if (mock) return later(() => mockUploadDocument(type, file))
      const form = new FormData()
      form.append('file', file)
      return request<DocumentView>(`/documents/${encodeURIComponent(type)}`, { method: 'POST', body: form })
    },
    getAgentStatus: () => request<AgentStatus>('/agent/status'),
    sendApplication: (bankIds: string[]): Promise<ApplicationResult> => mock
      ? later(() => mockSubmitApplication(bankIds))
      : request<ApplicationResult>('/applications', { method: 'POST', body: { bankIds } }),
    getInbox: (): Promise<InboxThread[]> => mock
      ? later(mockGetInbox)
      : request<InboxThread[]>('/inbox'),
    getInboxThread: (threadId: string): Promise<InboxThreadDetail> => mock
      ? later(() => mockGetThread(threadId))
      : request<InboxThreadDetail>(`/inbox/${encodeURIComponent(threadId)}`),
    replyToThread: (threadId: string, body: string): Promise<unknown> => mock
      ? mockReplyToThread(threadId, body)
      : request<unknown>(`/inbox/${encodeURIComponent(threadId)}/reply`, { method: 'POST', body: { body } }),
    acceptOffer: (threadId: string, emailId: string | number): Promise<unknown> => mock
      ? later(() => mockAcceptOffer(threadId, emailId))
      : request<unknown>(`/inbox/${encodeURIComponent(threadId)}/accept`, { method: 'POST', body: { emailId } }),
    sendMessage: (input: ChatInput, signal?: AbortSignal): Promise<Response> => {
      const selected = language.value
      return mock
        ? later(() => mockSend(input, selected))
        : postStream('/chat/messages', { ...(typeof input === 'string' ? { text: input } : input), language: selected }, signal)
    },
    assistThread: (threadId: string, text: string, signal?: AbortSignal): Promise<Response> => {
      const selected = language.value
      return mock
        ? later(() => mockAssist(threadId, text, selected))
        : postStream(`/inbox/${encodeURIComponent(threadId)}/assist`, { text, language: selected }, signal)
    },
  }
}
