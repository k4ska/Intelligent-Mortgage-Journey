import type { Language } from './copy'

type Translation = readonly [string, string, string]

const greetings: Translation[] = [
  [
    'Thank you for your application. We have received it and will guide you through each step.',
    'Täname sind taotluse eest. Oleme selle kätte saanud ja juhendame sind igal sammul.',
    'Спасибо за вашу заявку. Мы получили её и будем сопровождать вас на каждом этапе.',
  ],
  [
    'Hi, and thanks for choosing Swedbank! Your application is with us.',
    'Tere ja täname, et valisid Swedbanki! Sinu taotlus on meieni jõudnud.',
    'Здравствуйте! Спасибо, что выбрали Swedbank! Мы получили вашу заявку.',
  ],
  [
    'Application received.',
    'Taotlus on kätte saadud.',
    'Заявка получена.',
  ],
  [
    'Dear applicant, we hereby confirm receipt of your mortgage application.',
    'Hea taotleja, kinnitame sinu kodulaenutaotluse kättesaamist.',
    'Уважаемый заявитель, подтверждаем получение вашей заявки на жилищный кредит.',
  ],
  [
    "Thank you for reaching out to Coop Pank. We're happy to look at your application.",
    'Täname, et pöördusid Coop Panga poole. Vaatame hea meelega sinu taotluse läbi.',
    'Спасибо, что обратились в Coop Pank. Мы с удовольствием рассмотрим вашу заявку.',
  ],
]

const counterOpenings: Translation[] = [
  [
    'Thanks for getting back to us! We took another look and we can make you a better offer.',
    'Täname vastuse eest! Vaatasime sinu taotluse uuesti läbi ja saame teha parema pakkumise.',
    'Спасибо за ваш ответ! Мы повторно рассмотрели заявку и можем предложить более выгодные условия.',
  ],
  [
    'We have reviewed your request. Our margin is lowered.',
    'Vaatasime sinu taotluse läbi. Meie marginaali on vähendatud.',
    'Мы рассмотрели ваш запрос. Наша маржа снижена.',
  ],
  [
    'Thank you for your message. Having reconsidered your application, we are pleased to offer you a reduced margin.',
    'Täname sõnumi eest. Pärast taotluse uuesti läbivaatamist saame pakkuda madalamat marginaali.',
    'Спасибо за ваше сообщение. Повторно рассмотрев заявку, мы рады предложить вам сниженную маржу.',
  ],
  [
    "Thank you for asking, we're glad you did. We have looked at your application again and can lower our margin for you.",
    'Täname küsimuse eest. Vaatasime sinu taotluse uuesti läbi ja saame marginaali vähendada.',
    'Спасибо за ваш вопрос. Мы повторно рассмотрели вашу заявку и можем снизить маржу.',
  ],
  [
    'Thank you for your message. We have looked at your application again and can lower our margin.',
    'Täname sõnumi eest. Vaatasime sinu taotluse uuesti läbi ja saame marginaali vähendada.',
    'Спасибо за ваше сообщение. Мы повторно рассмотрели заявку и можем снизить нашу маржу.',
  ],
]

const competingLines: Translation[] = [
  [
    "We know you have another offer on the table, so we've gone as low as we can.",
    'Teame, et sul on teine pakkumine, seega oleme marginaali võimalikult palju vähendanud.',
    'Мы знаем, что у вас есть другое предложение, поэтому снизили маржу до минимально возможного уровня.',
  ],
  [
    'Given the competing offer you mentioned, this is our lowest margin.',
    'Arvestades sinu mainitud konkureerivat pakkumist, on see meie madalaim marginaal.',
    'Учитывая упомянутое вами предложение другого банка, это наша минимальная маржа.',
  ],
  [
    'We have taken into account the offer you received from another bank.',
    'Oleme arvestanud teisest pangast saadud pakkumisega.',
    'Мы учли предложение, полученное вами от другого банка.',
  ],
  [
    "We understand another bank has made you an offer, so we've done our best to beat it.",
    'Mõistame, et teine pank on teinud sulle pakkumise, ning oleme püüdnud teha parema pakkumise.',
    'Мы понимаем, что другой банк сделал вам предложение, поэтому постарались предложить более выгодные условия.',
  ],
  [
    "We have taken the other bank's offer you mentioned into account and gone to our lowest margin.",
    'Oleme arvestanud sinu mainitud teise panga pakkumisega ja vähendanud marginaali miinimumini.',
    'Мы учли упомянутое вами предложение другого банка и снизили маржу до минимума.',
  ],
]

const finalLines: Translation[] = [
  [
    'This is our final offer.',
    'See on meie lõplik pakkumine.',
    'Это наше окончательное предложение.',
  ],
  [
    "This is our final offer, and we'd love to have you with us.",
    'See on meie lõplik pakkumine ja meil oleks hea meel sind oma kliendina näha.',
    'Это наше окончательное предложение, и мы будем рады видеть вас среди наших клиентов.',
  ],
]

const fixedMockOffers: Translation[] = [
  [
    'Thank you for the additional information. We can offer you the following mortgage terms.',
    'Täname lisateabe eest. Saame pakkuda sulle järgmisi kodulaenutingimusi.',
    'Спасибо за дополнительную информацию. Мы можем предложить вам следующие условия жилищного кредита.',
  ],
]

function translate(
  text: string,
  entries: Translation[],
  index: 1 | 2,
): string | undefined {
  return entries.find(entry => entry[0] === text)?.[index]
}

function translateOpening(
  opening: string,
  index: 1 | 2,
): string | undefined {
  const initial = translate(opening, greetings, index)

  if (initial) return initial

  const counter = translate(opening, counterOpenings, index)

  if (counter) return counter

  for (const entry of counterOpenings) {
    for (const competing of competingLines) {
      if (opening === `${entry[0]} ${competing[0]}`) {
        return `${entry[index]} ${competing[index]}`
      }
    }
  }

  return undefined
}

function formatTerm(years: string, language: Language): string {
  const count = Number(years)

  if (language === 'et') {
    return `${years} ${count === 1 ? 'aasta' : 'aastat'}`
  }

  if (language === 'ru') {
    const category = new Intl.PluralRules('ru').select(count)

    const word = category === 'one'
      ? 'год'
      : category === 'few'
        ? 'года'
        : 'лет'

    return `${years} ${word}`
  }

  return `${years} ${count === 1 ? 'year' : 'years'}`
}

/**
 * Localize recognized bank offer templates for display only.
 * Never modify the saved email or recalculate its financial values.
 */
export function localizeBankEmailBody(
  body: string,
  language: Language,
): string {
  if (language === 'en') return body

  const index = language === 'et' ? 1 : 2

  const mockOffer = translate(body, fixedMockOffers, index)

  if (mockOffer) return mockOffer

  const mockCounter =
    /^Thank you for your message\. We can lower our margin to (-?\d+(?:\.\d+)?)%\.( This is our final offer\.)?$/.exec(body)

  if (mockCounter) {
    const margin = mockCounter[1]
    const final = Boolean(mockCounter[2])

    if (language === 'et') {
      return `Täname sõnumi eest. Saame vähendada oma marginaali ${margin}%-ni.`
        + (final ? ' See on meie lõplik pakkumine.' : '')
    }

    return `Спасибо за ваше сообщение. Мы можем снизить нашу маржу до ${margin}%.`
      + (final ? ' Это наше окончательное предложение.' : '')
  }

  const offerPattern =
    /^(.*?) We can offer (€[\d ]+) over (\d+) years at a total rate of (-?\d+(?:\.\d+)?%) \(Euribor (-?\d+(?:\.\d+)?%) plus a margin of (-?\d+(?:\.\d+)?%)\)\. The estimated monthly payment is (€[\d ]+\.\d{2})\. The offer is valid until (\d{4}-\d{2}-\d{2})\.(?: (.*))?$/

  const match = offerPattern.exec(body)

  if (!match) return body

  const [
    ,
    opening,
    amount,
    years,
    rate,
    euribor,
    margin,
    payment,
    validUntil,
    ending,
  ] = match

  const translatedOpening = translateOpening(opening!, index)

  // Do not partially rewrite an unknown or custom email.
  if (!translatedOpening) return body

  const translatedEnding = ending
    ? translate(ending, finalLines, index)
    : ''

  if (ending && !translatedEnding) return body

  const term = formatTerm(years!, language)

  const translatedTerms = language === 'et'
    ? `Saame pakkuda sulle laenu summas ${amount} perioodiks ${term} kogu intressimääraga ${rate} (Euribor ${euribor} ja marginaal ${margin}). Hinnanguline kuumakse on ${payment}. Pakkumine kehtib kuni ${validUntil}.`
    : `Мы можем предложить вам кредит на сумму ${amount} сроком на ${term} по общей процентной ставке ${rate} (Euribor ${euribor} плюс маржа ${margin}). Расчётный ежемесячный платёж составляет ${payment}. Предложение действительно до ${validUntil}.`

  return [
    translatedOpening,
    translatedTerms,
    translatedEnding,
  ].filter(Boolean).join(' ')
}