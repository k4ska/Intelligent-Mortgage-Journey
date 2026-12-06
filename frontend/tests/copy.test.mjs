import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { computed } from 'vue'

import {
  advisorPrompts,
  copy,
  dateLocale,
  formatYears,
  formatOfferCount,
  formatSelectedBanks,
  formatUnreadCount,
  language,
  localizeChartTitle,
  localizeCondition,
  localizeConversationTitle,
  localizeDocument,
  localizeError,
  restoreLanguage,
  setLanguage,
  localizeEmployment,
  localizeEmailSubject,
  localizeEmailPreview,
  localizeSystemMessage,
  localizeFixedAdvisorMessage,
} from '../app/utils/copy.ts'

const key = 'mortgage-ui-language'

let storage

beforeEach(() => {
  storage = new Map()

  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: name => storage.get(name) ?? null,
        setItem: (name, value) => storage.set(name, value),
      },
    },
  })

  setLanguage('en')
})

afterEach(() => {
  setLanguage('en')
  delete globalThis.window
})

test('switches existing reactive labels between all three languages', () => {
  const label = computed(() => copy.profileFields.netIncome)

  assert.equal(language.value, 'en')
  assert.equal(label.value, 'Monthly net income')

  setLanguage('et')

  assert.equal(language.value, 'et')
  assert.equal(copy.chatTab, 'Vestlus')
  assert.equal(label.value, 'Igakuine netosissetulek')
  assert.equal(copy.inboxStatus.OFFER, 'Pakkumine')
  assert.equal(dateLocale.value, 'et-EE')

  setLanguage('ru')

  assert.equal(language.value, 'ru')
  assert.equal(copy.chatTab, 'Чат')
  assert.equal(label.value, 'Ежемесячный чистый доход')
  assert.equal(copy.inboxStatus.OFFER, 'Предложение')
  assert.equal(dateLocale.value, 'ru-RU')

  setLanguage('en')

  assert.equal(language.value, 'en')
  assert.equal(label.value, 'Monthly net income')
  assert.equal(dateLocale.value, 'en-GB')
})

test('persists and restores the language, rejecting unsupported values', () => {
  setLanguage('et')

  assert.equal(storage.get(key), 'et')

  setLanguage('fr')

  assert.equal(language.value, 'et')

  setLanguage('en')
  storage.set(key, 'et')
  restoreLanguage()

  assert.equal(language.value, 'et')

  storage.set(key, 'ru')
  restoreLanguage()

  assert.equal(language.value, 'ru')
  assert.equal(storage.get(key), 'ru')

  storage.set(key, 'invalid')
  restoreLanguage()

  assert.equal(language.value, 'en')
})

test('still switches when browser storage is blocked', () => {
  window.localStorage.setItem = () => {
    throw new Error('blocked')
  }

  setLanguage('et')

  assert.equal(copy.login, 'Logi sisse')

  setLanguage('ru')

  assert.equal(copy.login, 'Войти')

  setLanguage('en')

  assert.equal(copy.login, 'Log in')
})

test('retranslates an already displayed error without changing the saved string', () => {
  const original = copy.authError

  setLanguage('et')

  assert.equal(localizeError(original), copy.authError)

  assert.equal(
    localizeError('Something went wrong. Please try again.'),
    copy.genericError,
  )

  const translated = copy.authError

  setLanguage('ru')

  assert.equal(localizeError(translated), copy.authError)

  const russian = copy.authError

  setLanguage('en')

  assert.equal(localizeError(russian), original)
  assert.equal(localizeError(translated), original)

  assert.equal(
    localizeError('Unknown server error'),
    'Unknown server error',
  )

  assert.equal(localizeError(''), '')
})

test('localizes known document and chart text without mutating backend data', () => {
  const doc = {
    type: 'ID',
    label: 'ID card or passport',
    why: 'why',
    whereToGet: 'where',
    tips: 'tips',
  }

  const title =
    "Your monthly payment with SEB's offer if Euribor changes"

  setLanguage('et')

  assert.equal(
    localizeDocument(doc).label,
    'ID-kaart või pass',
  )

  assert.equal(
    localizeChartTitle(title),
    'Sinu kuumakse panga SEB pakkumise korral Euribori muutudes',
  )

  assert.equal(
    localizeChartTitle('What the home costs over the whole loan'),
    copy.costChartTitle,
  )

  assert.equal(
    localizeConversationTitle('New conversation'),
    copy.newConversation,
  )

  assert.equal(
    localizeConversationTitle('My own title'),
    'My own title',
  )

  assert.equal(
    localizeCondition('Home insurance before disbursement'),
    'Kodukindlustus enne laenu väljamakset',
  )

  assert.equal(
    localizeCondition('A new condition'),
    'A new condition',
  )

  assert.equal(doc.label, 'ID card or passport')
  assert.equal(advisorPrompts.draft, 'Help me reply')

  setLanguage('ru')

  assert.equal(
    localizeDocument(doc).label,
    'ID-карта или паспорт',
  )

  assert.equal(
    localizeChartTitle(title),
    'Ваш платёж по предложению банка SEB при изменении Euribor',
  )

  assert.equal(
    localizeConversationTitle('New conversation'),
    'Новая беседа',
  )

  assert.equal(
    localizeCondition('Home insurance before disbursement'),
    'Страхование жилья до выдачи кредита',
  )

  assert.equal(advisorPrompts.draft, 'Help me reply')

  setLanguage('en')

  assert.equal(localizeDocument(doc).label, doc.label)
  assert.equal(localizeChartTitle(title), title)
})

test('formats Russian singular, few and many forms correctly', () => {
  setLanguage('ru')

  assert.equal(formatYears(1), '1 год')
  assert.equal(formatYears(2), '2 года')
  assert.equal(formatYears(5), '5 лет')
  assert.equal(formatYears(11), '11 лет')
  assert.equal(formatYears(21), '21 год')
  assert.equal(formatYears(22), '22 года')
  assert.equal(formatYears(25), '25 лет')

  assert.equal(
    formatOfferCount(1),
    '1 действующее предложение',
  )

  assert.equal(
    formatOfferCount(3),
    '3 действующих предложения',
  )

  assert.equal(
    formatOfferCount(5),
    '5 действующих предложений',
  )

  assert.equal(formatSelectedBanks(0), copy.bankPickerNone)

  assert.equal(
    formatSelectedBanks(1),
    '1 банк выбран',
  )

  assert.equal(
    formatSelectedBanks(2),
    '2 банка выбрано',
  )

  assert.equal(
    formatSelectedBanks(5),
    '5 банков выбрано',
  )

  assert.equal(
    formatUnreadCount(2),
    'Непрочитанные: 2',
  )

  setLanguage('et')

  assert.equal(formatYears(1), '1 aasta')
  assert.equal(formatYears(25), '25 aastat')

  setLanguage('en')

  assert.equal(formatYears(1), '1 year')
  assert.equal(formatOfferCount(2), '2 live offers')
})

test('localizes known employment values without rewriting unknown values', () => {
  setLanguage('ru')

  assert.equal(
    localizeEmployment('employed'),
    'Работает по найму',
  )

  assert.equal(
    localizeEmployment('self-employed'),
    'Самозанятость',
  )

  assert.equal(
    localizeEmployment('Permanent contract at a bank'),
    'Permanent contract at a bank',
  )

  setLanguage('et')

  assert.equal(
    localizeEmployment('employed'),
    'Töötab',
  )

  setLanguage('en')

  assert.equal(
    localizeEmployment('employed'),
    'employed',
  )
})

test('localizes known email subjects without changing unknown correspondence', () => {
  const original = 'Your mortgage offer from LHV'

  setLanguage('ru')

  assert.equal(
    localizeEmailSubject(original, 'LHV'),
    'LHV: предложение по жилищному кредиту',
  )

  assert.equal(
    localizeEmailSubject('Our updated offer from LHV', 'LHV'),
    'LHV: обновлённое предложение',
  )

  assert.equal(
    localizeEmailSubject('An unrelated subject', 'LHV'),
    'An unrelated subject',
  )

  setLanguage('et')

  assert.equal(
    localizeEmailSubject(original, 'LHV'),
    'LHV: sinu kodulaenupakkumine',
  )

  setLanguage('en')

  assert.equal(
    localizeEmailSubject(original, 'LHV'),
    original,
  )
})

test('localizes offer previews without changing financial values', () => {
  const original =
    'Offer: 4.2%, €862.31 a month, valid until 2027-01-04'

  setLanguage('ru')

  const russian = localizeEmailPreview(original)

  assert.ok(
    russian.startsWith('Предложение: 4.2%, €862.31 в месяц'),
  )

  assert.ok(russian.includes('действует до'))

  setLanguage('et')

  const estonian = localizeEmailPreview(original)

  assert.ok(
    estonian.startsWith('Pakkumine: 4.2%, €862.31 kuus'),
  )

  assert.ok(estonian.includes('kehtib kuni'))

  assert.equal(
    localizeEmailPreview('Thank you for your message.'),
    'Thank you for your message.',
  )

  setLanguage('en')

  assert.equal(
    localizeEmailPreview(original),
    original,
  )
})

test('localizes fixed system notifications and preserves their dynamic values', () => {
  const original =
    'Sent the application to SEB, Swedbank and LHV'

  setLanguage('ru')

  assert.equal(
    localizeSystemMessage(original),
    'Заявка отправлена в банки: SEB, Swedbank и LHV',
  )

  assert.equal(
    localizeSystemMessage('Accepted the offer from SEB'),
    'Предложение банка SEB принято',
  )

  assert.equal(
    localizeSystemMessage(
      'Uploaded id.pdf as: ID card or passport',
    ),
    'Файл загружен: id.pdf (ID-карта или паспорт)',
  )

  setLanguage('et')

  assert.equal(
    localizeSystemMessage(original),
    'Taotlus saadeti pankadele SEB, Swedbank ja LHV',
  )

  assert.equal(
    localizeSystemMessage('Unknown notification'),
    'Unknown notification',
  )

  setLanguage('en')

  assert.equal(
    localizeSystemMessage(original),
    original,
  )
})

test('preserves saved greetings and generated replies while localizing chart introductions', () => {
  setLanguage('ru')

  assert.equal(
    localizeFixedAdvisorMessage('Hi, how can I help you?'),
    'Hi, how can I help you?',
  )

  assert.equal(
    localizeFixedAdvisorMessage(
      'Your mortgage application looks affordable.',
    ),
    'Your mortgage application looks affordable.',
  )

  setLanguage('et')

  assert.equal(
    localizeFixedAdvisorMessage('Здравствуйте! Чем могу помочь?'),
    'Здравствуйте! Чем могу помочь?',
  )

  assert.equal(
    localizeFixedAdvisorMessage('Here is how your monthly payment would change if Euribor goes up or down.'),
    'Siin on näha, kuidas sinu kuumakse Euribori tõustes või langedes muutuks.',
  )

  setLanguage('en')

  assert.equal(
    localizeFixedAdvisorMessage('Tere! Kuidas saan sind aidata?'),
    'Tere! Kuidas saan sind aidata?',
  )
})