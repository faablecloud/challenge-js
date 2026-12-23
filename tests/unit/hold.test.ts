// @vitest-environment jsdom
import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  HoldCancelledError,
  createPress,
  holdTexts,
  showHoldDialog
} from '../../src/hold'
import { postWithChallenge } from '../../src/solver'

const shadow = () =>
  document.querySelector('[data-faable-hold]')?.shadowRoot ?? null
const holdButton = () => shadow()!.querySelector('.hold') as HTMLButtonElement

describe('createPress', () => {
  it('gives the evidence only once the press lasted holdMs', () => {
    const p = createPress(1500)
    p.down(0, {
      via: 'pointer',
      pointerType: 'touch',
      pressure: 0.4,
      trusted: true
    })
    p.move({ pressure: 0.6, trusted: true })
    p.move({ pressure: 0.5, trusted: false })
    expect(p.progress(750)).toBe(0.5)
    expect(p.done(1499)).toBeNull()
    expect(p.done(1500)).toEqual({
      ms: 1500,
      via: 'pointer',
      pt: 'touch',
      moves: 2,
      pv: 82,
      tr: false
    })
  })

  it('a reset goes back to zero; the keyboard has no pointer type', () => {
    const p = createPress(1500)
    p.down(0, { via: 'pointer', trusted: true })
    p.reset()
    expect(p.progress(1000)).toBe(0)
    expect(p.done(2000)).toBeNull()
    p.down(100, { via: 'keyboard', pointerType: 'mouse', trusted: true })
    expect(p.done(1600)?.pt).toBeNull()
    expect(p.done(1600)?.via).toBe('keyboard')
  })
})

describe('holdTexts', () => {
  it('region, then base language, then English', () => {
    expect(holdTexts('es-ES').button).toBe('Mantén pulsado')
    expect(holdTexts('ca').button).toBe('Mantén premut')
    expect(holdTexts('xx').button).toBe('Press and hold')
    expect(holdTexts(undefined).button).toBe('Press and hold')
  })
})

describe('showHoldDialog', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: [
        'setTimeout',
        'clearTimeout',
        'performance',
        'requestAnimationFrame',
        'cancelAnimationFrame'
      ]
    })
  })
  afterEach(() => {
    vi.useRealTimers()
    document.body.innerHTML = ''
  })

  const down = (pointerType = 'mouse') =>
    holdButton().dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        pointerType,
        pressure: 0.5
      })
    )
  const up = () =>
    holdButton().dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))

  it('a held pointer resolves after holdMs, and the dialog goes away', async () => {
    const done = showHoldDialog(1500, { lang: 'es' })
    expect(shadow()!.querySelector('dialog')!.hasAttribute('open')).toBe(true)
    expect(shadow()!.querySelector('.label')!.textContent).toBe(
      'Mantén pulsado'
    )
    expect(shadow()!.activeElement).toBe(holdButton())
    down('touch')
    await vi.advanceTimersByTimeAsync(1530)
    const e = await done
    expect(e.via).toBe('pointer')
    expect(e.pt).toBe('touch')
    expect(e.ms).toBeGreaterThanOrEqual(1500)
    expect(e.tr).toBe(false) // dispatched by the test, not by a person
    expect(shadow()).toBeNull()
  })

  it('letting go early starts over', async () => {
    let settled = false
    const done = showHoldDialog(1500).then(e => ((settled = true), e))
    down()
    await vi.advanceTimersByTimeAsync(800)
    up()
    await vi.advanceTimersByTimeAsync(1500)
    expect(settled).toBe(false)
    expect((shadow()!.querySelector('.bar') as HTMLElement).style.width).toBe(
      '0%'
    )
    down()
    await vi.advanceTimersByTimeAsync(1530)
    expect((await done).ms).toBeGreaterThanOrEqual(1500)
  })

  it('Space held counts like a press: the keyboard alternative', async () => {
    const done = showHoldDialog(1500)
    holdButton().dispatchEvent(
      new KeyboardEvent('keydown', { key: ' ', bubbles: true })
    )
    await vi.advanceTimersByTimeAsync(1530)
    const e = await done
    expect(e.via).toBe('keyboard')
    expect(e.pt).toBeNull()
  })

  it('the cancel button and the signal reject with HoldCancelledError', async () => {
    const first = showHoldDialog(1500)
    ;(shadow()!.querySelector('.cancel') as HTMLButtonElement).click()
    await expect(first).rejects.toBeInstanceOf(HoldCancelledError)
    expect(shadow()).toBeNull()

    const stop = new AbortController()
    const second = showHoldDialog(1500, { signal: stop.signal })
    stop.abort()
    await expect(second).rejects.toBeInstanceOf(HoldCancelledError)
    expect(shadow()).toBeNull()
  })
})

describe('postWithChallenge with a manual challenge', () => {
  const hold = {
    id: 'h1',
    kind: 'hold',
    hold_ms: 1500,
    seed: 'seed',
    email_hash: createHash('sha256').update('a@b.c').digest('hex'),
    difficulty: 4,
    expires_at: new Date(Date.now() + 300_000).toISOString()
  }
  const press = {
    ms: 1600,
    via: 'pointer' as const,
    pt: 'mouse' as const,
    moves: 3,
    pv: 0,
    tr: true
  }

  it('sends the nonce and the press together', async () => {
    const sent: unknown[] = []
    const r = await postWithChallenge(
      async c => {
        sent.push(c)
        return c
          ? { data: { ok: true } }
          : {
              error: new Error('x'),
              code: 'challenge_required',
              data: { details: hold }
            }
      },
      undefined,
      { onHold: async c => (expect(c.hold_ms).toBe(1500), press) }
    )
    expect(r.data).toEqual({ ok: true })
    expect(sent).toHaveLength(2)
    expect(sent[1]).toMatchObject({ id: 'h1', hold: press })
    expect(typeof (sent[1] as { nonce: string }).nonce).toBe('string')
  })

  it('a cancelled hold sends nothing again and rejects with HoldCancelledError', async () => {
    let sends = 0
    await expect(
      postWithChallenge(
        async () => (
          (sends += 1),
          {
            error: new Error('x'),
            code: 'challenge_required',
            data: { details: hold }
          }
        ),
        undefined,
        { onHold: async () => Promise.reject(new HoldCancelledError()) }
      )
    ).rejects.toBeInstanceOf(HoldCancelledError)
    expect(sends).toBe(1)
  })
})
