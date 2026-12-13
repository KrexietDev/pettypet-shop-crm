export const toDateTimeInput = (value) => value ? String(value).replace(' ', 'T').slice(0, 16) : ''

const shortDate = (value) => new Date(String(value).replace(' ', 'T')).toLocaleString('uk-UA', {
  day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
})

export const windowStatus = (enabled, startsAt, endsAt) => {
  if (!enabled) return { tone: 'orange', label: 'Вимкнено' }
  const now = new Date()
  if (startsAt && new Date(String(startsAt).replace(' ', 'T')) > now) return { tone: 'blue', label: `Стартує ${shortDate(startsAt)}` }
  if (endsAt && new Date(String(endsAt).replace(' ', 'T')) < now) return { tone: 'red', label: 'Завершена' }
  return { tone: 'green', label: endsAt ? `Діє до ${shortDate(endsAt)}` : 'Діє' }
}

const toNumber = (value) => Number(String(value ?? '').replace(',', '.')) || 0

export const salePercentOf = (variant) => {
  const pct = Math.round(toNumber(variant?.salePercent) * 10) / 10
  return pct > 0 && pct < 100 ? pct : 0
}

export const salePriceOf = (variant) => {
  const pct = salePercentOf(variant)
  return pct ? Math.round(toNumber(variant?.price) * (100 - pct)) / 100 : toNumber(variant?.salePrice)
}

export const variantPercent = (variant) => salePercentOf(variant) || percentOff(variant?.price, salePriceOf(variant))

export const percentOff = (price, salePrice) => {
  const p = Number(price) || 0
  const s = Number(salePrice) || 0
  return p > 0 && s > 0 && s < p ? Math.round((1 - s / p) * 100) : 0
}
