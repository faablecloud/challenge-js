// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  MIN_TRACKED_MS,
  __resetInteraction,
  trackInteraction,
  withInteraction
} from '../../src/interaction'

const TOKEN = `fct_${'aB3-_'.repeat(8)}xyz`
const raise = (type: string, times = 1) => {
  for (let i = 0; i < times; i++) {
    document.body.dispatchEvent(new Event(type, { bubbles: true }))
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  __resetInteraction(true)
})
afterEach(() => {
  __resetInteraction()
  vi.useRealTimers()
})

// The service's contract: challenge/src/risk/interaction.test.ts has the same
// vector.
it('counts what happened, in the format the service reads', () => {
  trackInteraction()
  raise('focusin', 3)
  raise('keydown')
  raise('pointermove', 57)
  vi.advanceTimersByTime(MIN_TRACKED_MS)
  expect(withInteraction(TOKEN)).toBe(`${TOKEN}-f3k1p0m57t0`)
})

it('a phone: autofill and taps', () => {
  trackInteraction()
  raise('focusin')
  raise('touchstart', 2)
  vi.advanceTimersByTime(MIN_TRACKED_MS)
  expect(withInteraction(TOKEN)).toBe(`${TOKEN}-f1k0p0m0t2`)
})

it('says nothing when it did not look long enough, or at all', () => {
  expect(withInteraction(TOKEN)).toBe(TOKEN)
  trackInteraction()
  vi.advanceTimersByTime(MIN_TRACKED_MS - 1)
  expect(withInteraction(TOKEN)).toBe(TOKEN)
})

it('events a script raised do not count, and counters stop at 999', () => {
  __resetInteraction(false)
  trackInteraction()
  raise('keydown')
  vi.advanceTimersByTime(MIN_TRACKED_MS)
  expect(withInteraction(TOKEN)).toBe(`${TOKEN}-f0k0p0m0t0`)
  __resetInteraction(true)
  trackInteraction()
  raise('pointermove', 1_200)
  vi.advanceTimersByTime(MIN_TRACKED_MS)
  expect(withInteraction(TOKEN)).toBe(`${TOKEN}-f0k0p0m999t0`)
})
