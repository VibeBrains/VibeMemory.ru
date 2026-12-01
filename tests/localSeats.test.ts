import { describe, expect, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { localLicense, localQuote } from '../src/config/pricing'
import { CABINET_URL } from '../src/config/site'
import { readQuote } from '../src/scripts/localSeats'

/*
 * Живая цена локальной версии: страница верит только цене из каталога и остатку в границах стартовых мест,
 * чужие и кривые значения считаются сбоем — тогда на экране остаётся стартовая цена и скрытая строка остатка
 */

const ROOT = join(import.meta.dir, '..')
const PAGES = [
  { lang: 'ru', file: join(ROOT, 'dist', 'index.html') },
  { lang: 'en', file: join(ROOT, 'dist', 'en', 'index.html') },
]

/** Цена так, как её рисует страница: число в локали посетителя */
const money = (lang: string, rub: number): string => new Intl.NumberFormat(lang).format(rub)

/** Блок «Полностью локально» собранной страницы: от его открытия до конца, без соседних тарифов */
const localBlock = (html: string): string => {
  // ищем атрибут с адресом, а не имя селектора из скрипта: строка `[data-local-quote]` живёт и в коде страницы
  const start = html.indexOf('data-local-quote="')
  expect(start).toBeGreaterThan(-1)
  const end = html.indexOf('</section>', start)
  expect(end).toBeGreaterThan(start)
  return html.slice(start, end)
}

describe('readQuote', () => {
  test('принимаются обе цены каталога: стартовая и обычная', () => {
    for (const amountRub of [localLicense.promoPriceRub, localLicense.priceRub]) {
      expect(readQuote({ amountRub, remaining: 3, total: localLicense.promoTotal })).toEqual({
        amountRub,
        remaining: 3,
        total: localLicense.promoTotal,
      })
    }
  })

  test('остаток принимается в границах стартовых мест: 0, 1 и 20', () => {
    for (const remaining of [0, 1, localLicense.promoTotal]) {
      const quote = readQuote({
        amountRub: localLicense.promoPriceRub,
        remaining,
        total: localLicense.promoTotal,
      })
      expect(quote?.remaining).toBe(remaining)
    }
  })

  test('чужая цена — сбой, а не новое обещание банку', () => {
    const prices = [0, 11999, 12001, 14999, 15001, localLicense.promoPriceRub + 0.5, -localLicense.priceRub, '12000', null]
    for (const amountRub of prices) {
      expect(readQuote({ amountRub, remaining: 1, total: localLicense.promoTotal })).toBeUndefined()
    }
  })

  test('чужое число стартовых мест и остаток вне границ — сбой', () => {
    for (const total of [0, 19, 21, 20.5, '20', null, undefined]) {
      expect(readQuote({ amountRub: localLicense.promoPriceRub, remaining: 1, total })).toBeUndefined()
    }
    for (const remaining of [-1, 21, 1.5, '1', null, undefined, Number.NaN]) {
      expect(readQuote({ amountRub: localLicense.promoPriceRub, remaining, total: localLicense.promoTotal })).toBeUndefined()
    }
  })

  test('ответ без остатка не считается измеренным остатком', () => {
    expect(readQuote({ amountRub: localLicense.promoPriceRub, total: localLicense.promoTotal })).toBeUndefined()
    expect(readQuote({ remaining: 0, total: localLicense.promoTotal })).toBeUndefined()
  })

  test('не объект и чужая форма ответа — сбой', () => {
    for (const body of [null, undefined, 12000, 'quote', [], true]) {
      expect(readQuote(body)).toBeUndefined()
    }
    expect(readQuote({ quote: { amountRub: localLicense.promoPriceRub, remaining: 1, total: localLicense.promoTotal } })).toBeUndefined()
  })
})

describe('markup', () => {
  test('the site is built before this check', () => {
    expect(PAGES.every(({ file }) => existsSync(file))).toBe(true)
  })

  test('блок спрашивает кабинет по адресу из каталога и держит узлы цены и остатка', () => {
    for (const { file } of PAGES) {
      const block = localBlock(readFileSync(file, 'utf8'))
      expect(block).toContain(`data-local-quote="${localQuote.url}"`)
      expect(block).toContain('data-local-price')
      expect(block).toContain('data-seats-template')
    }
  })

  test('до ответа на странице стартовая цена, а обычная не показывается', () => {
    for (const { lang, file } of PAGES) {
      const block = localBlock(readFileSync(file, 'utf8'))
      expect(block).toContain(money(lang, localLicense.promoPriceRub))
      expect(block).not.toContain(money(lang, localLicense.priceRub))
    }
  })

  test('строка остатка лежит скрытой: неизмеренный остаток не выдаёт себя за измеренный', () => {
    for (const { file } of PAGES) {
      const block = localBlock(readFileSync(file, 'utf8'))
      const tag = block.match(/<p[^>]*data-local-seats[^>]*>/)?.[0] ?? ''
      expect(tag).toContain('data-local-seats')
      expect(tag).toMatch(/\shidden\b/)
    }
  })

  test('кнопка ведёт на покупку в кабинете, а почты в блоке нет', () => {
    for (const { file } of PAGES) {
      const block = localBlock(readFileSync(file, 'utf8'))
      expect(block).toContain(`href="${CABINET_URL}/license"`)
      expect(block).toContain('data-goal="local_request"')
      expect(block).not.toContain('mailto:')
    }
  })
})
