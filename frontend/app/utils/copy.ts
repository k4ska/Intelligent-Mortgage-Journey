import { computed, readonly, ref, shallowReactive } from 'vue'
import type { DocumentType, DocumentView } from '~/types/api'

export type Language = 'en' | 'et' | 'ru'
type Triple = readonly [string, string, string]

// Each tuple contains English, Estonian and Russian.
const messages = {
  appName: ["Intelligent Mortgage Journey", "Intelligent Mortgage Journey", "Intelligent Mortgage Journey"],
  prototype: ["Prototype. Not affiliated with any bank. Offers are simulated.", "Prototüüp. Ei ole seotud ühegi pangaga. Pakkumised on simuleeritud.", "Прототип. Не связан ни с одним банком. Предложения смоделированы."],
  chatTab: ["Chat", "Vestlus", "Чат"],
  inboxTab: ["Inbox", "Postkast", "Почта"],
  logout: ["Log out", "Logi välja", "Выйти"],
  startOver: ["Start over", "Alusta uuesti", "Начать заново"],
  startOverTitle: ["Start over?", "Alustada uuesti?", "Начать заново?"],
  startOverBody: ["This permanently deletes ALL saved conversations, profile information, documents and bank emails. Your account stays.", "See kustutab jäädavalt KÕIK salvestatud vestlused, profiiliandmed, dokumendid ja pangakirjad. Sinu konto jääb alles.", "Все сохранённые беседы, данные профиля, документы и письма банков будут удалены безвозвратно. Ваш аккаунт сохранится."],
  startOverConfirm: ["Delete and start over", "Kustuta ja alusta uuesti", "Удалить и начать заново"],
  startOverCancel: ["Cancel", "Tühista", "Отмена"],
  startOverError: ["Could not start over. Please try again.", "Uuesti alustamine ebaõnnestus. Palun proovi uuesti.", "Не удалось начать заново. Попробуйте ещё раз."],
  theme: ["Toggle color mode", "Vaheta värvirežiimi", "Переключить тему"],
  loginTitle: ["Welcome back", "Tere tulemast tagasi", "С возвращением"],
  loginSubtitle: ["Log in to continue your mortgage conversation.", "Kodulaenuvestluse jätkamiseks logi sisse.", "Войдите, чтобы продолжить обсуждение жилищного кредита."],
  registerTitle: ["Create an account", "Loo konto", "Создать аккаунт"],
  registerSubtitle: ["Save your conversation and pick up where you left off.", "Salvesta vestlus ja jätka sealt, kus pooleli jäi.", "Сохраните беседу и продолжите с того места, где остановились."],
  email: ["Email", "E-post", "Электронная почта"],
  password: ["Password", "Parool", "Пароль"],
  login: ["Log in", "Logi sisse", "Войти"],
  register: ["Register", "Registreeru", "Зарегистрироваться"],
  noAccount: ["Don't have an account?", "Sul pole veel kontot?", "Нет аккаунта?"],
  hasAccount: ["Already have an account?", "Sul on juba konto?", "Уже есть аккаунт?"],
  mockNotice: ["Mock mode: demo accounts and messages are stored only in this browser. No real authentication is performed.", "Demorežiim: demokontod ja sõnumid salvestatakse ainult sellesse brauserisse. Tegelikku autentimist ei toimu.", "Деморежим: тестовые аккаунты и сообщения хранятся только в этом браузере. Настоящая аутентификация не выполняется."],
  documents: ["Documents", "Dokumendid", "Документы"],
  documentsPlaceholder: ["Your requested documents and uploads will appear here in a later step.", "Nõutud ja üles laaditud dokumendid ilmuvad siia hiljem.", "Запрошенные и загруженные документы появятся здесь позже."],
  documentsEmpty: ["There are no documents to show yet.", "Dokumente veel ei ole.", "Документов пока нет."],
  documentsLoadError: ["Could not load your documents. Try reloading the conversation.", "Dokumentide laadimine ebaõnnestus. Proovi vestlus uuesti laadida.", "Не удалось загрузить документы. Попробуйте перезагрузить беседу."],
  documentNotNeeded: ["Optional", "Valikuline", "Необязательно"],
  documentNeeded: ["Needed", "Vajalik", "Необходимо"],
  documentUploaded: ["Uploaded — check in chat", "Üles laaditud – kontrolli vestluses", "Загружен — проверьте в чате"],
  documentConfirmed: ["Confirmed", "Kinnitatud", "Подтверждён"],
  documentWhereToGet: ["Where to get it", "Kust saada", "Где получить"],
  documentTips: ["Tips", "Nõuanded", "Советы"],
  documentDetails: ["Why and where to get it", "Miks on vaja ja kust saada", "Зачем нужен и где получить"],
  documentUpload: ["Upload", "Laadi üles", "Загрузить"],
  documentUploading: ["Uploading…", "Üleslaadimine…", "Загрузка…"],
  documentUploadError: ["Could not upload the document. Please try again.", "Dokumendi üleslaadimine ebaõnnestus. Palun proovi uuesti.", "Не удалось загрузить документ. Попробуйте ещё раз."],
  documentTriggerError: ["The file was uploaded, but the advisor could not check it. Please try uploading it again.", "Fail laaditi üles, kuid nõustaja ei saanud seda kontrollida. Palun laadi fail uuesti üles.", "Файл загружен, но консультант не смог его проверить. Попробуйте загрузить его снова."],
  chatTitle: ["Your mortgage advisor", "Sinu kodulaenunõustaja", "Ваш консультант по жилищному кредиту"],
  chatHistory: ["Chat history", "Vestluste ajalugu", "История чатов"],
  newConversation: ["New conversation", "Uus vestlus", "Новая беседа"],
  conversationSwitchError: ["Could not switch conversations. Please try again.", "Vestluse vahetamine ebaõnnestus. Palun proovi uuesti.", "Не удалось переключить беседу. Попробуйте ещё раз."],
  sharedJourneyNotice: ["Profile, documents and bank emails are shared across all chats.", "Profiil, dokumendid ja pangakirjad on kõigis vestlustes ühised.", "Профиль, документы и письма банков общие для всех чатов."],
  chartEuribor: ["Euribor", "Euribor", "Euribor"],
  chartYears: ["years", "aastat", "лет"],
  chartMargin: ["margin", "marginaal", "маржа"],
  chartToday: ["today", "täna", "сегодня"],
  chartStress: ["Stress test checked", "Stressitest", "Стресс-тест"],
  costDownPayment: ["Your down payment", "Sinu sissemakse", "Первоначальный взнос"],
  costLoan: ["The loan", "Laenusumma", "Сумма кредита"],
  costInterest: ["Interest over the term", "Intress kogu laenuperioodil", "Проценты за весь срок"],
  costTotal: ["Total cost of the home", "Kodu kogukulu", "Полная стоимость жилья"],
  costMonthly: ["a month", "kuus", "в месяц"],
  costNote: ["Interest is the monthly payment times the number of months, less the loan, if today’s rate stayed the same.", "Kui tänane intressimäär jääks samaks, oleks intressikulu kuumakse korrutatuna kuude arvuga, millest lahutatakse laenusumma.", "При неизменной текущей ставке сумма процентов равна ежемесячному платежу, умноженному на число месяцев, за вычетом суммы кредита."],
  chartActionsLabel: ["Show me", "Näita mulle", "Показать"],
  chartActionCompare: ["Compare bank offers", "Võrdle pangapakkumisi", "Сравнить предложения банков"],
  chartError: ["Could not show the chart. Please try again.", "Graafiku kuvamine ebaõnnestus. Palun proovi uuesti.", "Не удалось показать график. Попробуйте ещё раз."],
  chartAxis: ["Monthly payment at each 6-month Euribor level, with the bank's margin on top.", "Kuumakse 6 kuu Euribori eri tasemetel koos panga marginaaliga.", "Ежемесячный платёж при разных значениях 6-месячного Euribor с учётом маржи банка."],
  correctedLabel: ["Corrected", "Parandatud", "Исправлено"],
  correctedTooltip: ["The advisor's first answer had a mistake and was corrected.", "Nõustaja esimeses vastuses oli viga ja see parandati.", "В первом ответе консультанта была ошибка, которая была исправлена."],
  chatHint: ["Describe your situation or ask a question to get started.", "Alustamiseks kirjelda oma olukorda või esita küsimus.", "Опишите свою ситуацию или задайте вопрос."],
  chatPlaceholder: ["Type a message…", "Kirjuta sõnum…", "Введите сообщение…"],
  send: ["Send", "Saada", "Отправить"],
  sending: ["Advisor is replying…", "Nõustaja vastab…", "Консультант отвечает…"],
  loading: ["Loading your conversation…", "Vestluse laadimine…", "Загрузка беседы…"],
  retry: ["Try again", "Proovi uuesti", "Повторить"],
  profile: ["Profile", "Profiil", "Профиль"],
  profileEmpty: ["Facts you share with the advisor will appear here automatically.", "Nõustajaga jagatud andmed ilmuvad siia automaatselt.", "Данные, которыми вы поделитесь с консультантом, появятся здесь автоматически."],
  property: ["Property", "Kinnisvara", "Недвижимость"],
  propertyEmpty: ["A property you discuss with the advisor will appear here.", "Nõustajaga arutatud kinnisvara ilmub siia.", "Обсуждаемый с консультантом объект недвижимости появится здесь."],
  viewListing: ["View listing", "Vaata kuulutust", "Посмотреть объявление"],
  unknown: ["Not provided", "Esitamata", "Не указано"],
  uncertain: ["Needs confirmation", "Vajab kinnitamist", "Требует подтверждения"],
  sourceChat: ["from chat", "vestlusest", "из чата"],
  sourceListing: ["from listing", "kuulutusest", "из объявления"],
  sourceDocument: ["from document", "dokumendist", "из документа"],
  yes: ["Yes", "Jah", "Да"],
  no: ["No", "Ei", "Нет"],
  inboxTitle: ["Inbox", "Postkast", "Почта"],
  offersTitle: ["Compare offers", "Võrdle pakkumisi", "Сравнение предложений"],
  offersNav: ["All offers side by side", "Kõik pakkumised kõrvuti", "Все предложения в одном месте"],
  offersCountOne: ["live offer", "kehtiv pakkumine", "действующее предложение"],
  offersCountMany: ["live offers", "kehtivat pakkumist", "действующих предложений"],
  offersEmpty: ["When you send your application, every bank’s offer shows up here side by side.", "Pärast taotluse saatmist kuvatakse siin kõikide pankade pakkumised kõrvuti.", "После отправки заявки здесь появятся предложения всех банков для сравнения."],
  offersToChat: ["Back to the advisor", "Tagasi nõustaja juurde", "Вернуться к консультанту"],
  offersBank: ["Bank", "Pank", "Банк"],
  offersTotal: ["Total repaid", "Tagasimaksed kokku", "Общая сумма выплат"],
  offersStatus: ["Status", "Olek", "Статус"],
  offersBest: ["Best", "Parim", "Лучшее"],
  offersPerMonth: ["a month", "kuus", "в месяц"],
  offersPerMonthShort: ["/mo", "/kuu", "/мес."],
  offersSpreadLead: ["The best offer is", "Parim pakkumine on", "Лучшее предложение дешевле на"],
  offersSpreadTotal: ["or", "ehk", "или на"],
  offersSpreadEnd: ["over the whole loan, cheaper than the most expensive one.", "kogu laenuperioodi jooksul soodsam kui kalleim pakkumine.", "за весь срок кредита по сравнению с самым дорогим предложением."],
  offersWaiting: ["Waiting for the bank’s offer", "Panga pakkumise ootel", "Ожидание предложения банка"],
  offersDeclined: ["The bank declined the application", "Pank lükkas taotluse tagasi", "Банк отклонил заявку"],
  offersOpenThread: ["open the conversation", "ava vestlus", "открыть переписку"],
  offersFootnote: ["Total repaid is the monthly payment times the number of months, with today’s Euribor. Click a bank to read its emails, negotiate or accept.", "Tagasimaksete kogusumma on kuumakse korrutatuna kuude arvuga tänase Euribori korral. Kirjade lugemiseks, läbirääkimisteks või pakkumise kinnitamiseks vali pank.", "Общая сумма выплат — ежемесячный платёж, умноженный на число месяцев, при текущем Euribor. Выберите банк, чтобы прочитать письма, обсудить условия или принять предложение."],
  bankPickerTitle: ["Choose banks", "Vali pangad", "Выберите банки"],
  bankPickerHint: ["Select one or more banks to receive your application.", "Vali üks või mitu panka, kellele taotlus saata.", "Выберите один или несколько банков для отправки заявки."],
  bankPickerNone: ["Tick at least one bank to send your application.", "Taotluse saatmiseks vali vähemalt üks pank.", "Выберите хотя бы один банк для отправки заявки."],
  bankPickerOne: ["bank selected", "pank valitud", "банк выбран"],
  bankPickerMany: ["banks selected", "panka valitud", "банков выбрано"],
  sendApplication: ["Send application", "Saada taotlus", "Отправить заявку"],
  sendingApplication: ["Sending application…", "Taotluse saatmine…", "Отправка заявки…"],
  applicationError: ["Could not send your application. Please try again.", "Taotluse saatmine ebaõnnestus. Palun proovi uuesti.", "Не удалось отправить заявку. Попробуйте ещё раз."],
  applicationSentNotice: ["Application sent. You can check the Inbox for any answers.", "Taotlus on saadetud. Vastuseid saad vaadata postkastist.", "Заявка отправлена. Ответы банков можно посмотреть в почте."],
  inboxEmpty: ["No bank conversations yet.", "Pankadega pole veel vestlusi.", "Переписки с банками пока нет."],
  inboxLoading: ["Loading your inbox…", "Postkasti laadimine…", "Загрузка почты…"],
  threadLoading: ["Opening conversation…", "Vestluse avamine…", "Открытие переписки…"],
  inboxLoadError: ["Could not load your inbox. Please try again.", "Postkasti laadimine ebaõnnestus. Palun proovi uuesti.", "Не удалось загрузить почту. Попробуйте ещё раз."],
  threadLoadError: ["Could not open this conversation. Please try again.", "Vestluse avamine ebaõnnestus. Palun proovi uuesti.", "Не удалось открыть переписку. Попробуйте ещё раз."],
  inboxSelectThread: ["Select a conversation to read the emails.", "Kirjade lugemiseks vali vestlus.", "Выберите переписку для просмотра писем."],
  unread: ["Unread", "Lugemata", "Непрочитанные"],
  fromYou: ["You", "Sina", "Вы"],
  inboxReplyPlaceholder: ["Write your reply to the bank…", "Kirjuta pangale vastus…", "Напишите ответ банку…"],
  inboxReplySend: ["Send reply", "Saada vastus", "Отправить ответ"],
  inboxReplySending: ["Sending…", "Saatmine…", "Отправка…"],
  inboxReplyError: ["Could not send the reply. Please try again.", "Vastuse saatmine ebaõnnestus. Palun proovi uuesti.", "Не удалось отправить ответ. Попробуйте ещё раз."],
  inboxReplyRefreshError: ["Reply sent, but the conversation could not be refreshed. Reopen the thread to see the bank’s answer.", "Vastus saadeti, kuid vestlust ei saanud värskendada. Panga vastuse nägemiseks ava vestlus uuesti.", "Ответ отправлен, но переписку не удалось обновить. Откройте её снова, чтобы увидеть ответ банка."],
  inboxTyping: ["is typing…", "kirjutab…", "печатает…"],
  inboxOfferTitle: ["Mortgage offer", "Kodulaenupakkumine", "Предложение жилищного кредита"],
  inboxOfferAmount: ["Loan amount", "Laenusumma", "Сумма кредита"],
  inboxOfferRate: ["Interest rate", "Intressimäär", "Процентная ставка"],
  inboxOfferTerm: ["Term", "Laenuperiood", "Срок кредита"],
  inboxOfferYears: ["years", "aastat", "лет"],
  inboxOfferMonthly: ["Monthly payment", "Kuumakse", "Ежемесячный платёж"],
  inboxOfferConditions: ["Conditions", "Tingimused", "Условия"],
  inboxOfferValidUntil: ["Valid until", "Kehtib kuni", "Действительно до"],
  inboxAccept: ["Accept offer", "Nõustu pakkumisega", "Принять предложение"],
  inboxAcceptTitle: ["Accept this offer?", "Nõustuda pakkumisega?", "Принять это предложение?"],
  inboxAcceptBody: ["You will accept this bank’s offer and the other threads will be closed. This cannot be undone.", "Nõustud selle panga pakkumisega ja ülejäänud vestlused suletakse. Seda ei saa tagasi võtta.", "Вы примете предложение этого банка, а остальные переписки будут закрыты. Это действие нельзя отменить."],
  inboxAcceptCancel: ["Cancel", "Tühista", "Отмена"],
  inboxAcceptConfirm: ["Accept offer", "Nõustu pakkumisega", "Принять предложение"],
  inboxAccepting: ["Accepting…", "Kinnitamine…", "Принятие…"],
  inboxAcceptError: ["Could not accept the offer. Please try again.", "Pakkumise kinnitamine ebaõnnestus. Palun proovi uuesti.", "Не удалось принять предложение. Попробуйте ещё раз."],
  inboxAcceptedNotice: ["Accepted. The bank will send you the next steps and any additional information as soon as possible.", "Pakkumine kinnitatud. Pank saadab sulle järgmised sammud ja lisainfo esimesel võimalusel.", "Предложение принято. Банк сообщит о дальнейших шагах и дополнительной информации при первой возможности."],
  inboxAdvisorTitle: ["Advisor for this thread", "Vestluse nõustaja", "Консультант по переписке"],
  inboxAdvisorHint: ["Ask me to explain this bank’s messages or help you write a reply.", "Palu mul selgitada panga sõnumeid või aidata vastust koostada.", "Попросите объяснить сообщения банка или помочь составить ответ."],
  inboxExplainPrompt: ["Explain this offer", "Selgita pakkumist", "Объяснить предложение"],
  inboxDraftPrompt: ["Help me reply", "Aita vastata", "Помочь с ответом"],
  inboxAskPlaceholder: ["Ask about this conversation…", "Küsi selle vestluse kohta…", "Задайте вопрос о переписке…"],
  inboxAskSend: ["Ask advisor", "Küsi nõustajalt", "Спросить консультанта"],
  inboxAssistError: ["The advisor could not answer. Please try again.", "Nõustaja ei saanud vastata. Palun proovi uuesti.", "Консультант не смог ответить. Попробуйте ещё раз."],
  inboxAssistLoadError: ["Could not load the advisor conversation. Please retry.", "Nõustaja vestluse laadimine ebaõnnestus. Palun proovi uuesti.", "Не удалось загрузить беседу с консультантом. Попробуйте ещё раз."],
  authError: ["Could not sign in. Please check your details and try again.", "Sisselogimine ebaõnnestus. Kontrolli andmeid ja proovi uuesti.", "Не удалось войти. Проверьте данные и попробуйте ещё раз."],
  registerError: ["Could not create your account. Please try again.", "Konto loomine ebaõnnestus. Palun proovi uuesti.", "Не удалось создать аккаунт. Попробуйте ещё раз."],
  registerInvalid: ["Please enter a valid email address and a password.", "Palun sisesta kehtiv e-posti aadress ja parool.", "Введите действительный адрес электронной почты и пароль."],
  emailExists: ["An account with that email already exists.", "Selle e-posti aadressiga konto on juba olemas.", "Аккаунт с таким адресом уже существует."],
  accountCreated: ["Your account was created. Please log in to continue.", "Konto on loodud. Jätkamiseks logi sisse.", "Аккаунт создан. Войдите, чтобы продолжить."],
  sessionExpired: ["Your session has expired. Please log in again.", "Sinu seanss on aegunud. Palun logi uuesti sisse.", "Срок действия сеанса истёк. Войдите снова."],
  logoutError: ["Could not log out. Please check your connection and try again.", "Väljalogimine ebaõnnestus. Kontrolli ühendust ja proovi uuesti.", "Не удалось выйти. Проверьте соединение и попробуйте ещё раз."],
  loadError: ["Could not load your conversation. Please try again.", "Vestluse laadimine ebaõnnestus. Palun proovi uuesti.", "Не удалось загрузить беседу. Попробуйте ещё раз."],
  sendError: ["Your message could not be sent. Please try again.", "Sõnumi saatmine ebaõnnestus. Palun proovi uuesti.", "Не удалось отправить сообщение. Попробуйте ещё раз."],
  streamIncomplete: ["The reply was interrupted. Please try again.", "Vastus katkes. Palun proovi uuesti.", "Ответ был прерван. Попробуйте ещё раз."],
  languageLabel: ["Language", "Keel", "Язык"],
  mobilePanels: ["Mortgage journey mobile panels", "Kodulaenuteekonna mobiilivaated", "Мобильные разделы жилищного кредита"],
  journeyPanels: ["Mortgage journey panels", "Kodulaenuteekonna vaated", "Разделы жилищного кредита"],
  genericError: ["Something went wrong. Please try again.", "Midagi läks valesti. Palun proovi uuesti.", "Что-то пошло не так. Попробуйте ещё раз."],
  rateChartTitle: ["Your monthly payment if Euribor changes", "Sinu kuumakse Euribori muutudes", "Ваш ежемесячный платёж при изменении Euribor"],
  costChartTitle: ["What the home costs over the whole loan", "Kodu kogukulu kogu laenuperioodil", "Полная стоимость жилья за весь срок кредита"],
  rateOfferChartTitle: ["Your monthly payment with {bank}'s offer if Euribor changes", "Sinu kuumakse panga {bank} pakkumise korral Euribori muutudes", "Ваш платёж по предложению банка {bank} при изменении Euribor"],
  costOfferChartTitle: ["What the home costs with {bank}'s offer", "Kodu kogukulu panga {bank} pakkumise korral", "Полная стоимость жилья по предложению банка {bank}"],
} as const satisfies Record<string, Triple>

const chartAction = {
  rate_payment: ["What if rates rise?", "Mis juhtub, kui intress tõuseb?", "Что будет, если ставка вырастет?"],
  cost_breakdown: ["Total cost breakdown", "Kogukulu jaotus", "Структура полной стоимости"],
} as const satisfies Record<string, Triple>

const propertyFields = {
  type: ["Type", "Tüüp", "Тип"],
  price: ["Price", "Hind", "Цена"],
  location: ["Location", "Asukoht", "Местоположение"],
  size: ["Size", "Pindala", "Площадь"],
  rooms: ["Rooms", "Tube", "Количество комнат"],
  yearBuilt: ["Year built", "Ehitusaasta", "Год постройки"],
} as const satisfies Record<string, Triple>

const propertyTypes = {
  APARTMENT: ["Apartment", "Korter", "Квартира"],
  HOUSE: ["House", "Maja", "Дом"],
  PLOT: ["Plot", "Krunt", "Участок"],
  NEW_BUILD: ["New build", "Uusarendus", "Новостройка"],
} as const satisfies Record<string, Triple>

const profileFields = {
  netIncome: ["Monthly net income", "Igakuine netosissetulek", "Ежемесячный чистый доход"],
  employment: ["Employment", "Töösuhe", "Занятость"],
  savings: ["Savings", "Säästud", "Сбережения"],
  monthlyDebtPayments: ["Monthly debt payments", "Igakuised laenumaksed", "Ежемесячные платежи по долгам"],
  creditCardLimits: ["Credit card limits", "Krediitkaartide limiidid", "Лимиты кредитных карт"],
  hasCoApplicant: ["Co-applicant", "Kaastaotleja", "Созаявитель"],
  coApplicantNetIncome: ["Co-applicant net income", "Kaastaotleja netosissetulek", "Чистый доход созаявителя"],
  dependants: ["Dependants", "Ülalpeetavad", "Иждивенцы"],
  monthlyLivingCosts: ["Monthly living costs", "Igakuised elamiskulud", "Ежемесячные расходы на жизнь"],
} as const satisfies Record<string, Triple>

const inboxStatus = {
  OPEN: ["Open", "Avatud", "Открыто"],
  OFFER: ["Offer", "Pakkumine", "Предложение"],
  NEGOTIATING: ["Negotiating", "Läbirääkimised", "Переговоры"],
  ACCEPTED: ["Accepted", "Kinnitatud", "Принято"],
  DECLINED: ["Declined", "Tagasi lükatud", "Отклонено"],
  CLOSED: ["Closed", "Suletud", "Закрыто"],
} as const satisfies Record<string, Triple>

function select<T extends Record<string, Triple>>(
  entries: T,
  index: 0 | 1 | 2,
): { [K in keyof T]: string } {
  return Object.fromEntries(
    Object.entries(entries).map(([key, values]) => [key, values[index]])
  ) as { [K in keyof T]: string }
}

function dictionary(index: 0 | 1 | 2) {
  return {
    ...select(messages, index),
    chartAction: select(chartAction, index),
    propertyFields: select(propertyFields, index),
    propertyTypes: select(propertyTypes, index),
    profileFields: select(profileFields, index),
    inboxStatus: select(inboxStatus, index),
  }
}

// The existing SPA has one browser-local language, shared across all screens.
const STORAGE_KEY = 'mortgage-ui-language'

const dictionaries = {
  en: dictionary(0),
  et: dictionary(1),
  ru: dictionary(2),
}

const activeLanguage = ref<Language>('en')

export const language = readonly(activeLanguage)

export const dateLocale = computed(() => ({
  en: 'en-GB',
  et: 'et-EE',
  ru: 'ru-RU',
}[language.value]))

export const copy = shallowReactive({ ...dictionaries.en })

// Keep the canonical advisor commands unchanged, including in mock mode.
export const advisorPrompts = {
  explain: messages.inboxExplainPrompt[0],
  draft: messages.inboxDraftPrompt[0],
}

export function setLanguage(next: string) {
  if (next !== 'en' && next !== 'et' && next !== 'ru') return

  Object.assign(copy, dictionaries[next])
  activeLanguage.value = next

  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, next)
    }
  } catch {
    // Storage can be unavailable; switching still works in memory.
  }
}

export function restoreLanguage() {
  if (typeof window === 'undefined') return

  try {
    const saved = window.localStorage.getItem(STORAGE_KEY)
    setLanguage(saved === 'et' || saved === 'ru' ? saved : 'en')
  } catch {
    // English is the default when storage is unavailable.
  }
}

// Existing stores hold display strings. Recognize any translation so a visible
// error also changes language, without touching store state or server messages.
export function localizeError(value: string): string {
  const values = Object.values(messages).find(
    values => values.some(text => text === value)
  )

  const index = ({
    en: 0,
    et: 1,
    ru: 2,
  } as const)[language.value]

  return values ? values[index] : value
}

// Chart titles are part of saved backend data. Translate only known templates,
// including the accepted-offer variants; retain the bank name and all chart data.
export function localizeChartTitle(title: string): string {
  if (language.value === 'en') return title

  if (title === messages.rateChartTitle[0]) return copy.rateChartTitle
  if (title === messages.costChartTitle[0]) return copy.costChartTitle

  const rate = /^Your monthly payment with (.+)'s offer if Euribor changes$/.exec(title)

  if (rate) {
    return copy.rateOfferChartTitle.replace('{bank}', () => rate[1]!)
  }

  const cost = /^What the home costs with (.+)'s offer$/.exec(title)

  if (cost) {
    return copy.costOfferChartTitle.replace('{bank}', () => cost[1]!)
  }

  return title
}

export function localizeConversationTitle(title: string): string {
  return title === messages.newConversation[0] ? copy.newConversation : title
}

// These eight document descriptions mirror the backend's DocumentType catalog.
// Translate by stable type, not by guessing from the English label.
type DocumentText = Pick<DocumentView, 'label' | 'why' | 'whereToGet' | 'tips'>

const estonianDocuments: Record<DocumentType, DocumentText> = {
  ID: {
    label: 'ID-kaart või pass',
    why: 'Pank peab teadma, kellele ta laenu annab.',
    whereToGet: 'Sinu enda ID-kaart või pass.',
    tips: 'Kontrolli, et dokument kehtiks veel vähemalt mõne kuu jooksul; aegunud dokumenti ei saa kasutada.',
  },
  PAYSLIP: {
    label: 'Sissetulekut tõendav dokument (palgalehed või tulutõend)',
    why: 'See näitab, et sissetulek on tegelik ja regulaarne, millest sõltub laenusumma.',
    whereToGet: 'Tööandjalt või Maksu- ja Tolliameti (EMTA) e-teenustest.',
    tips: 'Pangad vaatavad ligikaudu viimase kuue kuu sissetulekut. Kõige parem on tähtajatu tööleping pärast katseaega; kui oled hiljuti töökohta vahetanud, teavita sellest panka.',
  },
  BANK_STATEMENT: {
    label: 'Kontoväljavõte, viimased 6 kuud',
    why: 'See näitab laekuvat palka, regulaarseid kulutusi ja laenumakseid, mida pank peab arvestama.',
    whereToGet: 'Sinu internetipangast.',
    tips: 'Väldi taotlusele eelnevatel kuudel uusi tarbimislaene ja järelmakseid, ära kasuta arvelduskrediiti, sulge kasutamata krediitkaardid (pank arvestab limiiti) ning ole valmis selgitama suuri või ebatavalisi ülekandeid.',
  },
  DOWN_PAYMENT_PROOF: {
    label: 'Sissemakse vahendite tõend',
    why: 'Pank laenab vaid osa hinnast; tõend näitab, et ülejäänud summa on sul olemas.',
    whereToGet: 'Sinu internetipangast (hoiukonto väljavõte).',
    tips: 'Hoia raha enne taotlemist mõnda aega oma kontol. Kui osa rahast on pereliikme kingitus, ütle seda ja ole valmis raha päritolu tõendama.',
  },
  VALUATION: {
    label: 'Hindamisakt',
    why: 'Pank annab laenu kinnisvara väärtuse, mitte ainult müügihinna alusel.',
    whereToGet: 'Telli pärast kinnisvara valimist panga aktsepteeritud kutseliselt hindajalt.',
    tips: 'Telli hindamisakt alles siis, kui oled kinnisvara osas kokku leppinud, ja vali panga aktsepteeritud hindaja.',
  },
  PURCHASE_AGREEMENT: {
    label: 'Ostuleping või broneerimisleping',
    why: 'See näitab, millist kinnisvara ja millistel tingimustel ostad.',
    whereToGet: 'Müüjalt või kinnisvaramaaklerilt.',
    tips: 'Taotlemiseks piisab tavaliselt broneerimis- või eellepingust; kontrolli, et hind vastaks pangale esitatud hinnale.',
  },
  CO_APPLICANT_ID: {
    label: 'Kaastaotleja ID-kaart või pass',
    why: 'Pank peab teadma kõiki laenuvõtjaid.',
    whereToGet: 'Kaastaotlejalt.',
    tips: 'Kontrolli, et dokument kehtiks veel vähemalt mõne kuu jooksul.',
  },
  CO_APPLICANT_PAYSLIP: {
    label: 'Kaastaotleja sissetulekut tõendav dokument',
    why: 'Pank arvestab mõlema sissetulekut, seega vajab ka kaastaotleja sissetuleku tõendit.',
    whereToGet: 'Kaastaotleja tööandjalt või EMTA e-teenustest.',
    tips: 'Nagu sinu puhulgi, vaatab pank ligikaudu viimase kuue kuu regulaarset sissetulekut.',
  },
}

const russianDocuments: Record<DocumentType, DocumentText> = {
  ID: {
    label: 'ID-карта или паспорт',
    why: 'Банк должен знать, кому выдаёт кредит.',
    whereToGet: 'Ваша ID-карта или паспорт.',
    tips: 'Убедитесь, что документ действителен ещё хотя бы несколько месяцев; просроченный документ использовать нельзя.',
  },
  PAYSLIP: {
    label: 'Подтверждение дохода (расчётные листки или справка)',
    why: 'Подтверждает наличие регулярного дохода, от которого зависит сумма кредита.',
    whereToGet: 'У работодателя или в электронных сервисах Налогово-таможенного департамента (EMTA).',
    tips: 'Банки проверяют доход примерно за последние шесть месяцев. Предпочтителен бессрочный трудовой договор после испытательного срока; сообщите банку, если недавно сменили работу.',
  },
  BANK_STATEMENT: {
    label: 'Выписка по счёту за последние 6 месяцев',
    why: 'Показывает поступления зарплаты, регулярные расходы и платежи по кредитам, которые банк должен учитывать.',
    whereToGet: 'В вашем интернет-банке.',
    tips: 'Избегайте новых потребительских кредитов и рассрочек за несколько месяцев до заявки, не пользуйтесь овердрафтом, закройте неиспользуемые кредитные карты (банк учитывает лимит) и будьте готовы объяснить крупные или необычные переводы.',
  },
  DOWN_PAYMENT_PROOF: {
    label: 'Подтверждение средств на первоначальный взнос',
    why: 'Банк финансирует только часть стоимости; документ подтверждает наличие оставшейся суммы.',
    whereToGet: 'В интернет-банке (выписка со сберегательного счёта).',
    tips: 'Храните средства на своём счёте некоторое время до подачи заявки. Если часть средств подарена родственником, сообщите об этом и будьте готовы подтвердить происхождение денег.',
  },
  VALUATION: {
    label: 'Отчёт об оценке недвижимости',
    why: 'Банк выдаёт кредит исходя из стоимости недвижимости, а не только цены продажи.',
    whereToGet: 'Закажите у профессионального оценщика, которого принимает банк, после выбора недвижимости.',
    tips: 'Заказывайте оценку после согласования объекта и выбирайте оценщика, которого принимает банк.',
  },
  PURCHASE_AGREEMENT: {
    label: 'Договор купли-продажи или бронирования',
    why: 'Показывает, какую недвижимость и на каких условиях вы покупаете.',
    whereToGet: 'У продавца или маклера.',
    tips: 'Для подачи заявки обычно достаточно договора бронирования или предварительного договора; проверьте, что цена совпадает с указанной банку.',
  },
  CO_APPLICANT_ID: {
    label: 'ID-карта или паспорт созаявителя',
    why: 'Банк должен знать всех заёмщиков.',
    whereToGet: 'У созаявителя.',
    tips: 'Убедитесь, что документ действителен ещё хотя бы несколько месяцев.',
  },
  CO_APPLICANT_PAYSLIP: {
    label: 'Подтверждение дохода созаявителя',
    why: 'Банк учитывает доход обоих заявителей, поэтому ему нужно подтверждение дохода созаявителя.',
    whereToGet: 'У работодателя созаявителя или в электронных сервисах EMTA.',
    tips: 'Как и в вашем случае, банк проверяет регулярный доход примерно за последние шесть месяцев.',
  },
}

export function localizeDocument(document: DocumentView): DocumentText {
  if (language.value === 'et') {
    return estonianDocuments[document.type] ?? document
  }

  if (language.value === 'ru') {
    return russianDocuments[document.type] ?? document
  }

  return document
}

// Only the current fixed prototype conditions are translated. Other bank-generated
// text is displayed verbatim, rather than rewriting the terms of a stored offer.
const estonianConditions: Record<string, string> = {
  'Valuation confirms the property value': 'Hindamisakt kinnitab kinnisvara väärtust',
  'Final approval is subject to document verification': 'Lõplik heakskiit sõltub dokumentide kontrollist',
  'Property valuation accepted by the bank': 'Pank aktsepteerib kinnisvara hindamisakti',
  'Home insurance before disbursement': 'Kodukindlustus enne laenu väljamakset',
}

const russianConditions: Record<string, string> = {
  'Valuation confirms the property value': 'Оценка подтверждает стоимость недвижимости',
  'Final approval is subject to document verification': 'Окончательное одобрение зависит от проверки документов',
  'Property valuation accepted by the bank': 'Оценка недвижимости принята банком',
  'Home insurance before disbursement': 'Страхование жилья до выдачи кредита',
}

export function localizeCondition(condition: string): string {
  const translations = language.value === 'et' ? estonianConditions
    : language.value === 'ru' ? russianConditions : null

  return translations && Object.hasOwn(translations, condition)
    ? translations[condition]!
    : condition
}

// Language-specific plural forms.
const russianPlurals = new Intl.PluralRules('ru')

function russianForm(
  count: number,
  one: string,
  few: string,
  many: string,
) {
  const category = russianPlurals.select(count)

  return category === 'one' ? one
    : category === 'few' ? few
      : many
}

export function formatYears(count: number): string {
  const word = language.value === 'ru'
    ? russianForm(count, 'год', 'года', 'лет')
    : count === 1
      ? (language.value === 'en' ? 'year' : 'aasta')
      : copy.chartYears

  return `${count} ${word}`
}

export function formatOfferCount(count: number): string {
  const word = language.value === 'ru'
    ? russianForm(
      count,
      'действующее предложение',
      'действующих предложения',
      'действующих предложений',
    )
    : count === 1 ? copy.offersCountOne : copy.offersCountMany

  return `${count} ${word}`
}

export function formatSelectedBanks(count: number): string {
  if (!count) return copy.bankPickerNone

  const word = language.value === 'ru'
    ? russianForm(
      count,
      'банк выбран',
      'банка выбрано',
      'банков выбрано',
    )
    : count === 1 ? copy.bankPickerOne : copy.bankPickerMany

  return `${count} ${word}`
}

export function formatUnreadCount(count: number): string {
  if (language.value === 'ru') return `Непрочитанные: ${count}`

  return `${count} ${copy.unread.toLowerCase()}`
}

// Additional presentation-only translations for fixed backend templates.
// Stored profile facts, messages and emails are never modified.

function localizedText(en: string, et: string, ru: string): string {
  return language.value === 'et' ? et
    : language.value === 'ru' ? ru
      : en
}

const employmentValues: Record<string, Triple> = {
  employed: [
    'employed',
    'Töötab',
    'Работает по найму',
  ],
  'self-employed': [
    'self-employed',
    'Iseendale tööandja',
    'Самозанятость',
  ],
  unemployed: [
    'unemployed',
    'Töötu',
    'Не работает',
  ],
  student: [
    'student',
    'Üliõpilane',
    'Студент',
  ],
  retired: [
    'retired',
    'Pensionär',
    'На пенсии',
  ],
}

export function localizeEmployment(value: string): string {
  if (language.value === 'en') return value

  const key = value.trim().toLowerCase()

  if (!Object.hasOwn(employmentValues, key)) return value

  const translation = employmentValues[key]!

  return localizedText(
    translation[0],
    translation[1],
    translation[2],
  )
}

// Backend-generated email subject templates.
// Unknown subjects remain exactly as received.
export function localizeEmailSubject(
  subject: string,
  bank: string,
): string {
  if (language.value === 'en') return subject

  const templates: Triple[] = [
    [
      `Your mortgage offer from ${bank}`,
      `${bank}: sinu kodulaenupakkumine`,
      `${bank}: предложение по жилищному кредиту`,
    ],
    [
      `Our updated offer from ${bank}`,
      `${bank}: uuendatud pakkumine`,
      `${bank}: обновлённое предложение`,
    ],
    [
      `Your mortgage application from ${bank}`,
      `${bank}: sinu kodulaenutaotlus`,
      `${bank}: ваша заявка на жилищный кредит`,
    ],
    [
      `Re: your mortgage offer from ${bank}`,
      `Re: ${bank}: sinu kodulaenupakkumine`,
      `Re: ${bank}: предложение по жилищному кредиту`,
    ],
    [
      `Re: your questions to ${bank}`,
      `Re: sinu küsimused pangale ${bank}`,
      `Re: ваши вопросы банку ${bank}`,
    ],
    [
      `Your mortgage with ${bank}: next steps`,
      `Sinu kodulaen pangas ${bank}: järgmised sammud`,
      `Ваш жилищный кредит в ${bank}: дальнейшие шаги`,
    ],
    [
      'Your mortgage application is received',
      'Sinu kodulaenutaotlus on kätte saadud',
      'Ваша заявка на жилищный кредит получена',
    ],
    [
      'We will be in touch soon',
      'Võtame sinuga peagi ühendust',
      'Мы скоро с вами свяжемся',
    ],
    [
      'Your mortgage application',
      'Sinu kodulaenutaotlus',
      'Ваша заявка на жилищный кредит',
    ],
    [
      'Mortgage application',
      'Kodulaenutaotlus',
      'Заявка на жилищный кредит',
    ],
    [
      'Your mortgage offer',
      'Sinu kodulaenupakkumine',
      'Ваше предложение по жилищному кредиту',
    ],
    [
      'Our updated offer',
      'Meie uuendatud pakkumine',
      'Наше обновлённое предложение',
    ],
    [
      'Re: your mortgage offer',
      'Re: sinu kodulaenupakkumine',
      'Re: ваше предложение по жилищному кредиту',
    ],
    [
      'Mortgage offer accepted',
      'Kodulaenupakkumine kinnitatud',
      'Предложение по жилищному кредиту принято',
    ],
  ]

  const translation = templates.find(
    ([english]) => english === subject
  )

  if (translation) {
    return localizedText(
      translation[0],
      translation[1],
      translation[2],
    )
  }

  // The backend automatically prefixes reply subjects with "Re: ".
  if (subject.startsWith('Re: ')) {
    return `Re: ${localizeEmailSubject(subject.slice(4), bank)}`
  }

  return subject
}

// Translate the application's generated offer summary, not email prose.
// Preserve the original interest rate and payment exactly.
export function localizeEmailPreview(preview: string): string {
  if (language.value === 'en') return preview

  const match = /^Offer: (-?\d+(?:\.\d+)?%), (€[\d \u00a0\u202f]+\.\d{2}) a month(.*)$/.exec(preview)

  if (!match) return preview

  const [, rate, payment, suffix = ''] = match

  const summary = localizedText(
    `Offer: ${rate}, ${payment} a month`,
    `Pakkumine: ${rate}, ${payment} kuus`,
    `Предложение: ${rate}, ${payment} в месяц`,
  )

  const expiry = /^, valid until (\d{4}-\d{2}-\d{2})$/.exec(suffix)

  if (expiry) {
    const originalDate = expiry[1]!
    const date = new Date(`${originalDate}T00:00:00Z`)

    const displayedDate = Number.isNaN(date.getTime())
      ? originalDate
      : new Intl.DateTimeFormat(dateLocale.value, {
        dateStyle: 'medium',
        timeZone: 'UTC',
      }).format(date)

    return summary + localizedText(
      `, valid until ${displayedDate}`,
      `, kehtib kuni ${displayedDate}`,
      `, действует до ${displayedDate}`,
    )
  }

  // Preserve other actual email excerpts.
  return summary + suffix
}

const originalDocumentLabels: Record<DocumentType, string> = {
  ID: 'ID card or passport',
  PAYSLIP: 'Proof of income (payslips or an income statement)',
  BANK_STATEMENT: 'Bank statement, last 6 months',
  DOWN_PAYMENT_PROOF: 'Proof of down payment funds',
  VALUATION: 'Valuation report',
  PURCHASE_AGREEMENT: 'Purchase agreement or reservation',
  CO_APPLICANT_ID: "Co-applicant's ID card or passport",
  CO_APPLICANT_PAYSLIP: "Co-applicant's proof of income",
}

function localizeDocumentLabel(label: string): string {
  const type = (Object.keys(originalDocumentLabels) as DocumentType[])
    .find(key => originalDocumentLabels[key] === label)

  if (!type) return label

  return localizedText(
    label,
    estonianDocuments[type].label,
    russianDocuments[type].label,
  )
}

function localizeBankList(value: string): string {
  const banks = value.split(/, | and /)

  return new Intl.ListFormat(dateLocale.value, {
    style: 'long',
    type: 'conjunction',
  }).format(banks)
}

// Only call this for messages with role === 'system'.
export function localizeSystemMessage(message: string): string {
  if (language.value === 'en') return message

  const sent = /^Sent the application to (.+)$/.exec(message)

  if (sent) {
    const banks = localizeBankList(sent[1]!)

    return localizedText(
      message,
      `Taotlus saadeti pankadele ${banks}`,
      `Заявка отправлена в банки: ${banks}`,
    )
  }

  const accepted = /^Accepted the offer from (.+)$/.exec(message)

  if (accepted) {
    const bank = accepted[1]!

    return localizedText(
      message,
      `Panga ${bank} pakkumine kinnitati`,
      `Предложение банка ${bank} принято`,
    )
  }

  const uploaded = /^Uploaded (.+) as: (.+)$/.exec(message)

  if (uploaded) {
    const file = uploaded[1]!
    const label = localizeDocumentLabel(uploaded[2]!)

    return localizedText(
      message,
      `Fail üles laaditud: ${file} (${label})`,
      `Файл загружен: ${file} (${label})`,
    )
  }

  return message
}

// These advisor messages are fixed by the backend, not generated by AI.
// All other advisor messages are displayed verbatim.
export function localizeFixedAdvisorMessage(message: string): string {
  if (language.value === 'en') return message

  switch (message) {
    case 'Hi, how can I help you?':
      return localizedText(
        message,
        'Tere! Kuidas saan sind aidata?',
        'Здравствуйте! Чем могу помочь?',
      )

    case 'Here is how your monthly payment would change if Euribor goes up or down.':
      return localizedText(
        message,
        'Siin on näha, kuidas sinu kuumakse Euribori tõustes või langedes muutuks.',
        'Вот как изменится ваш ежемесячный платёж при повышении или снижении Euribor.',
      )

    case 'Here is what the home costs in all: your down payment, the loan, and the interest over the whole term.':
      return localizedText(
        message,
        'Siin on kodu kogukulu: sinu sissemakse, laenusumma ja intress kogu laenuperioodil.',
        'Вот полная стоимость жилья: первоначальный взнос, сумма кредита и проценты за весь срок.',
      )

    default:
      return message
  }
}