import { localLicense, localQuote } from '../config/pricing'

/** Ответ кабинета: сколько стоит версия сейчас и сколько стартовых мест осталось */
interface Quote {
  readonly amountRub: number
  readonly remaining: number
  readonly total: number
}

/**
 * Строгая проверка ответа: страница верит только цене из каталога и остатку в границах стартовых мест
 * Всё остальное — сбой: остаток остаётся скрытым, стартовая цена из разметки не меняется
 */
export const readQuote = (body: unknown): Quote | undefined => {
  if (typeof body !== 'object' || body === null) return undefined
  const { amountRub, remaining, total } = body as Record<string, unknown>
  if (typeof amountRub !== 'number' || !Number.isInteger(amountRub)) return undefined
  if (amountRub !== localLicense.promoPriceRub && amountRub !== localLicense.priceRub) return undefined
  if (typeof total !== 'number' || total !== localLicense.promoTotal) return undefined
  if (typeof remaining !== 'number' || !Number.isInteger(remaining)) return undefined
  if (remaining < 0 || remaining > localLicense.promoTotal) return undefined
  return { amountRub, remaining, total }
}

/**
 * Остаток стартовых мест у локальной версии: строка «осталось N из 20» скрыта в разметке и появляется только после
 * ответа кабинета. Мест не осталось — цена меняется на обычную, а остаток не показывается. Сбой, таймаут или чужой
 * ответ оставляют страницу как есть: стартовая цена и никакого числа мест
 */
export const initLocalSeats = (): void => {
  const root = document.querySelector<HTMLElement>('[data-local-quote]')
  if (root === null) return
  const price = root.querySelector<HTMLElement>('[data-local-price]')
  const seats = root.querySelector<HTMLElement>('[data-local-seats]')
  if (price === null || seats === null) return

  // Подписи приходят из каталога переводами: шаблоны лежат в data-атрибутах, своих строк скрипт не держит
  const priceTemplate = price.dataset.priceTemplate ?? ''
  const seatsTemplate = seats.dataset.seatsTemplate ?? ''
  const lang = document.documentElement.lang === '' ? 'ru' : document.documentElement.lang
  const number = new Intl.NumberFormat(lang)

  const show = (quote: Quote): void => {
    const soldOut = quote.remaining === 0
    const amountRub = soldOut ? localLicense.priceRub : quote.amountRub
    price.textContent = priceTemplate.replace('{amount}', number.format(amountRub))
    if (soldOut) {
      seats.textContent = ''
      seats.hidden = true
      return
    }
    seats.textContent = seatsTemplate
      .replace('{left}', number.format(quote.remaining))
      .replace('{total}', number.format(quote.total))
    seats.hidden = false
  }

  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), localQuote.timeoutMs)
  fetch(localQuote.url, { cache: 'no-store', headers: { accept: 'application/json' }, signal: controller.signal })
    .then((response) => (response.ok ? response.json() : undefined))
    .then((body) => {
      const quote = readQuote(body)
      if (quote !== undefined) show(quote)
    })
    .catch(() => {
      // Сбой или таймаут: остаток скрыт, цена остаётся стартовой
    })
    .finally(() => window.clearTimeout(timer))
}
