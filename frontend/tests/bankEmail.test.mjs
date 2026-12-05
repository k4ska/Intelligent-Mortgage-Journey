import assert from 'node:assert/strict'
import { test } from 'node:test'
import { localizeBankEmailBody } from '../app/utils/bankEmail.ts'

const original =
  'Thank you for your application. We have received it and will guide you through each step. We can offer €160 000 over 25 years at a total rate of 3.75% (Euribor 2.1% plus a margin of 1.65%). The estimated monthly payment is €822.61. The offer is valid until 2027-01-04.'

test('preserves the original English email', () => {
  assert.equal(
    localizeBankEmailBody(original, 'en'),
    original,
  )
})

test('translates initial mortgage offers into Russian', () => {
  const result = localizeBankEmailBody(original, 'ru')

  assert.ok(result.includes('Спасибо за вашу заявку'))
  assert.ok(result.includes('25 лет'))
  assert.ok(result.includes('ежемесячный платёж'))
  assert.ok(result.includes('Предложение действительно до'))
})

test('translates initial mortgage offers into Estonian', () => {
  const result = localizeBankEmailBody(original, 'et')

  assert.ok(result.includes('Täname sind taotluse eest'))
  assert.ok(result.includes('25 aastat'))
  assert.ok(result.includes('Hinnanguline kuumakse'))
  assert.ok(result.includes('Pakkumine kehtib kuni'))
})

test('preserves all financial values in both translations', () => {
  const numbers = text => text.match(/\d+(?:\.\d+)?/g)

  for (const language of ['et', 'ru']) {
    assert.deepEqual(
      numbers(localizeBankEmailBody(original, language)),
      numbers(original),
    )
  }
})

test('translates all five initial bank greetings', () => {
  const terms = original.slice(original.indexOf(' We can offer'))

  const greetings = [
    'Thank you for your application. We have received it and will guide you through each step.',
    'Hi, and thanks for choosing Swedbank! Your application is with us.',
    'Application received.',
    'Dear applicant, we hereby confirm receipt of your mortgage application.',
    "Thank you for reaching out to Coop Pank. We're happy to look at your application.",
  ]

  for (const greeting of greetings) {
    const email = greeting + terms

    for (const language of ['et', 'ru']) {
      const result = localizeBankEmailBody(email, language)

      assert.notEqual(result, email)
      assert.ok(!result.includes('We can offer'))
    }
  }
})

test('translates counter-offers and final-offer notices', () => {
  const terms = original.slice(original.indexOf(' We can offer'))

  const counter =
    'We have reviewed your request. Our margin is lowered.'
    + terms
    + ' This is our final offer.'

  const russian = localizeBankEmailBody(counter, 'ru')
  const estonian = localizeBankEmailBody(counter, 'et')

  assert.ok(russian.includes('Наша маржа снижена.'))
  assert.ok(russian.includes('Это наше окончательное предложение.'))

  assert.ok(estonian.includes('Meie marginaali on vähendatud.'))
  assert.ok(estonian.includes('See on meie lõplik pakkumine.'))
})

test('preserves unknown email bodies', () => {
  const custom = 'Please contact our office for additional information.'

  assert.equal(localizeBankEmailBody(custom, 'ru'), custom)
  assert.equal(localizeBankEmailBody(custom, 'et'), custom)
})