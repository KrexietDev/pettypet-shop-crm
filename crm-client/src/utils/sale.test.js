import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { percentOff, salePercentOf, salePriceOf, toDateTimeInput, variantPercent, windowStatus } from './sale'

describe('toDateTimeInput', () => {
  it('converts API datetime to datetime-local value', () => {
    expect(toDateTimeInput('2026-10-31 18:00:00')).toBe('2026-10-31T18:00')
  })
  it('returns empty string for empty values', () => {
    expect(toDateTimeInput(null)).toBe('')
    expect(toDateTimeInput('')).toBe('')
  })
})

describe('salePercentOf', () => {
  it('accepts comma decimals and rounds to one digit', () => {
    expect(salePercentOf({ salePercent: '12,345' })).toBe(12.3)
  })
  it('ignores out-of-range percents', () => {
    expect(salePercentOf({ salePercent: 0 })).toBe(0)
    expect(salePercentOf({ salePercent: 100 })).toBe(0)
    expect(salePercentOf({ salePercent: -5 })).toBe(0)
    expect(salePercentOf(undefined)).toBe(0)
  })
})

describe('salePriceOf', () => {
  it('lets a percent win over a typed sale price', () => {
    expect(salePriceOf({ price: 200, salePercent: 25, salePrice: 190 })).toBe(150)
  })
  it('falls back to the typed sale price', () => {
    expect(salePriceOf({ price: 200, salePrice: '179,5' })).toBe(179.5)
  })
  it('rounds to cents', () => {
    expect(salePriceOf({ price: 99.99, salePercent: 33 })).toBe(66.99)
  })
})

describe('percentOff / variantPercent', () => {
  it('computes the discount of a typed sale price', () => {
    expect(percentOff(200, 150)).toBe(25)
    expect(variantPercent({ price: 200, salePrice: 150 })).toBe(25)
  })
  it('is 0 when there is no real discount', () => {
    expect(percentOff(200, 0)).toBe(0)
    expect(percentOff(200, 250)).toBe(0)
    expect(percentOff(0, 10)).toBe(0)
  })
  it('prefers the entered percent', () => {
    expect(variantPercent({ price: 200, salePercent: 10, salePrice: 100 })).toBe(10)
  })
})

describe('windowStatus', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-15T12:00:00')) })
  afterEach(() => vi.useRealTimers())

  it('is orange when disabled', () => {
    expect(windowStatus(false, null, null).tone).toBe('orange')
  })
  it('is blue before the start', () => {
    expect(windowStatus(true, '2026-11-20 10:00:00', null).tone).toBe('blue')
  })
  it('is red after the end', () => {
    expect(windowStatus(true, null, '2026-11-01 10:00:00').tone).toBe('red')
  })
  it('is green while running, with or without an end date', () => {
    expect(windowStatus(true, '2026-11-01 10:00:00', '2026-11-30 10:00:00').tone).toBe('green')
    expect(windowStatus(true, null, null)).toEqual({ tone: 'green', label: 'Діє' })
  })
})
