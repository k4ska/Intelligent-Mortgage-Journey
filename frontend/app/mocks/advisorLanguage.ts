import type { Language } from '../utils/copy'

export function mockText(language: Language, en: string, et: string, ru: string): string {
  return language === 'et' ? et : language === 'ru' ? ru : en
}

export function mockGreeting(language: Language): string {
  return mockText(language, 'Hi, how can I help you?', 'Tere! Kuidas saan sind aidata?', 'Здравствуйте! Чем могу помочь?')
}

// Development fixtures only, not a general natural-language parser.
export function mockIncome(text: string): number | undefined {
  const english = text.match(/(?:earn|income|salary|make|take.home)[^\d€]{0,45}€?\s*([\d\s,.]+)/i)
  if (english) {
    const amount = Number(english[1]!.trim().replace(/[\s,]/g, ''))
    return Number.isFinite(amount) && amount > 0 ? amount : undefined
  }
  const match = text.match(/(?:netosissetulek|netopalk|sissetulek|palk|teenin|доход|зарплат[а-яё]*|зарабатываю|получаю)[^\d€]{0,70}€?\s*(\d+(?:[ \u00a0\u202f]\d{3})*(?:[.,]\d+)?)(?:\s*(tuhat|tuhandet|тыс\.?|тысяча|тысячи|тысяч)(?![\p{L}]))?/iu)
  if (!match) return undefined
  const amount = Number(match[1]!.replace(/\s/g, '').replace(',', '.')) * (match[2] ? 1000 : 1)
  return Number.isFinite(amount) && amount > 0 ? amount : undefined
}

export function mockConfirms(text: string): boolean {
  return /^(?:yes|yes,? (?:that['’]s |it is )?correct|confirm|jah|jah,? (?:see on )?õige|kinnitan|да|да,? (?:всё|все|это) верно|верно|подтверждаю)[.!]?$/iu.test(text.trim())
}

export function mockCorrection(text: string): RegExpExecArray | null {
  return /^(?:no|not quite|ei|нет|не совсем)[,;:]? .*?([\d][\d\s,.]*)/iu.exec(text.trim())
}

export function mockWantsBanks(text: string): boolean {
  if (/(?:ei soovi|ei taha|ära saada|ei ole valmis|не хочу|не буду|не готов[а]?|не отправляй|не подавай)/iu.test(text)) return false
  return (/\b(banks?|lenders?)\b/i.test(text) && /\b(apply|application|send|pick|choose|show|ready|go)\b/i.test(text))
    || /(?:esita(?:da)?|saata|taotleda)\s+(?:oma\s+)?(?:kodu)?laenutaotlus|taotleda\s+kodulaenu|näita(?:\s+mulle)?(?:\s+saadaolevaid)?\s+panku|pankadele\s+saata/iu.test(text)
    || /(?:подать|отправить)\s+(?:мою\s+)?заявку|оформить\s+(?:ипотеку|жилищный кредит)|покаж(?:и|ите)(?:\s+мне)?(?:\s+доступные)?\s+банки/iu.test(text)
}

export function mockWantsDocuments(text: string): boolean {
  return (/\b(documents?|paperwork|payslip)\b/i.test(text) && /\b(need|ask|request|upload|show)\b/i.test(text))
    || (/dokument|palgaleht/iu.test(text) && /vaja|millise|näita|laadi|küsi/iu.test(text))
    || (/документ|справк[аиу]/iu.test(text) && /нуж|какие|покаж|загруз|требу/iu.test(text))
}

export function mockWantsDraft(text: string): boolean {
  return /\b(draft|reply|respond|negotiate|margin)\b/i.test(text)
    || /aita\s+vastata|koosta\s+vastus|kirjuta\s+vastus|läbirääkim|marginaal/iu.test(text)
    || /помочь\s+с\s+ответом|помог(?:и|ите)(?:\s+мне)?\s+ответить|состав(?:ь|ьте|ить)\s+ответ|напиш(?:и|ите)\s+ответ|черновик|переговор|сниз\p{L}*\s+марж/iu.test(text)
}

export function mockWantsBetterOffer(text: string): boolean {
  return /\b(lower|better|reduce|discount|cheaper|negotiat\w*|match|beat|margin|improve)\b/i.test(text)
    || /madalam|vähenda|parem\s+pakkumine|soodsam|alanda/iu.test(text)
    || /сниз|пониз|уменьш|улучш|более\s+выгодн|лучш[а-яё]*\s+предложен/iu.test(text)
}
