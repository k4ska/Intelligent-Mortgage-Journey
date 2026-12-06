import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  mockGreeting, mockText, mockIncome, mockConfirms, mockCorrection,
  mockWantsBanks, mockWantsDocuments, mockWantsDraft, mockWantsBetterOffer,
} from '../app/mocks/advisorLanguage.ts'

test('mock replies use the explicitly requested language', () => {
  assert.equal(mockText('en', 'Hi', 'Tere', 'Привет'), 'Hi')
  assert.equal(mockText('et', 'Hi', 'Tere', 'Привет'), 'Tere')
  assert.equal(mockText('ru', 'Hi', 'Tere', 'Привет'), 'Привет')
  assert.equal(mockGreeting('en'), 'Hi, how can I help you?')
  assert.equal(mockGreeting('et'), 'Tere! Kuidas saan sind aidata?')
  assert.equal(mockGreeting('ru'), 'Здравствуйте! Чем могу помочь?')
})

test('mock income recognizes common inputs in three languages', () => {
  assert.equal(mockIncome('I earn 5,000 euros'), 5000)
  assert.equal(mockIncome('Minu netosissetulek on 5 000 eurot'), 5000)
  assert.equal(mockIncome('Мой ежемесячный доход составляет 5 000 евро'), 5000)
  assert.equal(mockIncome('Мой доход 5 тысяч евро'), 5000)
  assert.equal(mockIncome('Мой доход 2,5 тысячи евро'), 2500)
  assert.equal(mockIncome('Мне нужна квартира'), undefined)
})

test('mock application and document requests recognize common localized phrases', () => {
  assert.ok(mockWantsBanks('I want to apply to the banks'))
  assert.ok(mockWantsBanks('Soovin esitada kodulaenutaotluse'))
  assert.ok(mockWantsBanks('Я хочу подать заявку на кредит'))
  assert.ok(!mockWantsBanks('Я не хочу подать заявку'))
  assert.ok(!mockWantsBanks('Ma ei soovi esitada kodulaenutaotlust'))
  assert.ok(mockWantsDocuments('Milliseid dokumente on vaja?'))
  assert.ok(mockWantsDocuments('Какие документы нужны?'))
  assert.ok(!mockWantsDocuments('Tere'))
})

test('mock document confirmations and corrections work in three languages', () => {
  for (const text of ['Yes, that’s correct', 'Jah, see on õige', 'Да, всё верно']) assert.ok(mockConfirms(text))
  for (const text of ['No, 2400', 'Ei, 2400', 'Нет, 2400']) assert.equal(mockCorrection(text)?.[1]?.trim(), '2400')
  assert.ok(!mockConfirms('Нет'))
})

test('mock localized advisor shortcuts and negotiation requests are recognized', () => {
  for (const text of ['Help me reply', 'Aita vastata', 'Помочь с ответом']) assert.ok(mockWantsDraft(text))
  for (const text of ['Explain this offer', 'Selgita pakkumist', 'Объяснить предложение']) assert.ok(!mockWantsDraft(text))
  assert.ok(mockWantsBetterOffer('Kas madalam marginaal on võimalik?'))
  assert.ok(mockWantsBetterOffer('Можно ли снизить маржу?'))
})
