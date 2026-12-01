import { describe, expect, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { localLicense } from '../src/config/pricing'
import { CABINET_URL } from '../src/config/site'

/*
 * Цена локальной версии на лендинге: блок показывает цену и остаток из каталога — обычную цену зачёркнутой,
 * цену лендинга акцентной и заданный остаток мест. Запроса котировки больше нет: числа статические, поэтому тест
 * держит разметку собранных страниц, а не ответ кабинета
 */

const ROOT = join(import.meta.dir, '..')
const PAGES = [
  { lang: 'ru', file: join(ROOT, 'dist', 'index.html') },
  { lang: 'en', file: join(ROOT, 'dist', 'en', 'index.html') },
]

/** Цена так, как её рисует страница: число в локали посетителя */
const money = (lang: string, rub: number): string => new Intl.NumberFormat(lang).format(rub)

/** Остаток так, как его рисует страница: «Осталось 17 из 20» и «17 of 20 left» */
const seatsText = (lang: string): string =>
  lang === 'ru'
    ? `Осталось ${money(lang, localLicense.seatsLeft)} из ${money(lang, localLicense.promoTotal)}`
    : `${money(lang, localLicense.seatsLeft)} of ${money(lang, localLicense.promoTotal)} left`

/** Полный остаток мест: такой строки на лендинге быть не должно */
const fullSeatsText = (lang: string): string =>
  lang === 'ru'
    ? `${money(lang, localLicense.promoTotal)} из ${money(lang, localLicense.promoTotal)}`
    : `${money(lang, localLicense.promoTotal)} of ${money(lang, localLicense.promoTotal)} left`

/** Блок «Полностью локально» собранной страницы: от его открытия до конца, без соседних тарифов */
const localBlock = (html: string): string => {
  // ищем id блока: он стоит в разметке страницы, поэтому тест не зависит от структуры заголовков
  const start = html.indexOf('id="local"')
  expect(start).toBeGreaterThan(-1)
  const end = html.indexOf('</section>', start)
  expect(end).toBeGreaterThan(start)
  return html.slice(start, end)
}

describe('markup', () => {
  test('the site is built before this check', () => {
    expect(PAGES.every(({ file }) => existsSync(file))).toBe(true)
  })

  test('над ценой стоит обычная цена зачёркнутой, а основная цена — цена лендинга', () => {
    for (const { lang, file } of PAGES) {
      const block = localBlock(readFileSync(file, 'utf8'))
      // зачёркивание держит сам тег s, а класс local-old задаёт приглушённый цвет и размер
      const oldTag = block.match(/<s[^>]*local-old[^>]*>/)?.[0] ?? ''
      expect(oldTag).toContain('local-old')
      const start = block.indexOf(oldTag)
      const oldPrice = block.indexOf(money(lang, localLicense.priceRub))
      const mainPrice = block.indexOf(money(lang, localLicense.promoPriceRub))
      expect(start).toBeGreaterThan(-1)
      // обычная цена стоит над ценой лендинга: сначала зачёркнутая, ниже — акцентная
      expect(start).toBeLessThan(oldPrice)
      expect(oldPrice).toBeLessThan(mainPrice)
    }
  })

  test('остаток на странице задан каталогом: 17 из 20', () => {
    for (const { lang, file } of PAGES) {
      const block = localBlock(readFileSync(file, 'utf8'))
      expect(block).toContain(seatsText(lang))
      expect(block).not.toContain(fullSeatsText(lang))
    }
  })

  test('старой цены 12 000 ₽ в блоке больше нет', () => {
    for (const { lang, file } of PAGES) {
      const block = localBlock(readFileSync(file, 'utf8'))
      expect(block).not.toContain(money(lang, 12000))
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
