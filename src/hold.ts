/**
 * The manual challenge "hold to continue" (auth arch §672 F2,
 * arch/auth/challenge-hold-plan.md). When the server answers a challenge of
 * `kind: 'hold'`, a person holds a button for `hold_ms` (1.5 s) while the
 * proof of work runs in the background; the answer carries what this page
 * measured of the press (`HoldEvidence`).
 *
 * The server trusts its own clock (the answer cannot come back sooner than
 * `hold_ms` after the challenge was issued), not this report: the evidence is
 * a signal for the risk score, never a proof. The format is a contract with
 * Faable Challenge (`src/lib/hold.ts`) and Faable Auth
 * (`src/services/signup_protection/hold.ts`): change the three together.
 *
 * Accessibility (a requirement, §4.3): Space or Enter held counts like a
 * press, the button takes the focus, the progress is announced to screen
 * readers, and Escape cancels.
 */

/** What the page measured of the press that completed the challenge. */
export type HoldEvidence = {
  /** How long the press lasted. */
  ms: number
  via: 'pointer' | 'keyboard'
  /** The pointerType of a pointer press; null for the keyboard. */
  pt: 'mouse' | 'touch' | 'pen' | null
  /** Move events during the press (at most 999). */
  moves: number
  /** Spread of the pressure ×1000 (meaningful for touch and pen only). */
  pv: number
  /** Whether every event of the press was isTrusted. */
  tr: boolean
}

/** Thrown when the person closes the dialog instead of holding. */
export class HoldCancelledError extends Error {
  readonly code = 'challenge_cancelled'
  constructor() {
    super('The manual challenge was cancelled')
    this.name = 'HoldCancelledError'
  }
}

const POINTER_TYPES = ['mouse', 'touch', 'pen'] as const

/**
 * One press, measured. Pure (the clock comes in), so the tests drive it:
 * `down` starts it, `move` counts, `progress` says how far it is, and `done`
 * gives the evidence once it has lasted `holdMs` — or null.
 */
export const createPress = (holdMs: number) => {
  let start: number | null = null
  let via: HoldEvidence['via'] = 'pointer'
  let pt: HoldEvidence['pt'] = null
  let moves = 0
  let trusted = true
  let pressures: number[] = []

  const pressure = (p: number | undefined) => {
    if (typeof p === 'number' && Number.isFinite(p)) pressures.push(p)
  }

  return {
    get pressed() {
      return start !== null
    },
    down(
      t: number,
      input: {
        via: HoldEvidence['via']
        pointerType?: string
        pressure?: number
        trusted: boolean
      }
    ) {
      start = t
      via = input.via
      pt =
        input.via === 'keyboard'
          ? null
          : (POINTER_TYPES.find(p => p === input.pointerType) ?? 'mouse')
      moves = 0
      trusted = input.trusted
      pressures = []
      pressure(input.pressure)
    },
    move(input: { pressure?: number; trusted: boolean }) {
      if (start === null) return
      moves = Math.min(999, moves + 1)
      trusted = trusted && input.trusted
      pressure(input.pressure)
    },
    /** Released or interrupted before the end: back to zero. */
    reset() {
      start = null
    },
    progress(t: number): number {
      return start === null ? 0 : Math.min(1, (t - start) / holdMs)
    },
    done(t: number): HoldEvidence | null {
      if (start === null || t - start < holdMs) return null
      const mean =
        pressures.reduce((a, b) => a + b, 0) / (pressures.length || 1)
      const sd = Math.sqrt(
        pressures.reduce((a, b) => a + (b - mean) ** 2, 0) /
          (pressures.length || 1)
      )
      return {
        ms: Math.ceil(t - start),
        via,
        pt,
        moves,
        pv: Math.min(1000, Math.round(sd * 1000)),
        tr: trusted
      }
    }
  }
}

export type HoldTexts = {
  title: string
  button: string
  hint: string
  half: string
  done: string
  cancel: string
}

export const HOLD_TEXTS: Record<string, HoldTexts> = {
  en: {
    title: 'One more step',
    button: 'Press and hold',
    hint: 'Press and hold the button, or the space bar, for a moment to continue.',
    half: 'Halfway there',
    done: 'Done',
    cancel: 'Cancel'
  },
  es: {
    title: 'Un paso más',
    button: 'Mantén pulsado',
    hint: 'Mantén pulsado el botón, o la barra espaciadora, un momento para continuar.',
    half: 'A medio camino',
    done: 'Hecho',
    cancel: 'Cancelar'
  },
  ca: {
    title: 'Un pas més',
    button: 'Mantén premut',
    hint: 'Mantén premut el botó, o la barra espaiadora, un moment per continuar.',
    half: 'A mig camí',
    done: 'Fet',
    cancel: 'Cancel·la'
  }
}

/** The texts for a language tag: region → base → English. */
export const holdTexts = (lang?: string | null): HoldTexts => {
  const tag = (lang ?? '').trim()
  return (
    HOLD_TEXTS[tag] ??
    HOLD_TEXTS[tag.split('-')[0].toLowerCase()] ??
    HOLD_TEXTS.en
  )
}

export type HoldDialogOptions = {
  /** Language of the texts; default: the page's <html lang>, then the browser's. */
  lang?: string
  signal?: AbortSignal
}

const STYLE = `
:host{all:initial}
dialog{border:0;border-radius:14px;padding:24px;max-width:340px;width:calc(100% - 48px);
  font:15px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#111;background:#fff;
  box-shadow:0 12px 40px rgba(0,0,0,.25);text-align:center}
dialog::backdrop{background:rgba(0,0,0,.45)}
h2{font-size:17px;margin:0 0 6px}
p{margin:0 0 16px;color:#555;font-size:14px}
.hold{position:relative;overflow:hidden;width:100%;height:52px;border:0;border-radius:10px;
  background:#e8e8ec;color:#111;font:600 15px system-ui,sans-serif;cursor:pointer;
  touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
.hold:focus-visible{outline:3px solid #2563eb;outline-offset:2px}
.bar{position:absolute;inset:0 auto 0 0;width:0;background:#111}
.label{position:relative;mix-blend-mode:difference;color:#fff}
.cancel{margin-top:12px;background:none;border:0;color:#555;font:14px system-ui,sans-serif;
  cursor:pointer;text-decoration:underline}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@media (prefers-color-scheme:dark){dialog{background:#1c1c1f;color:#f2f2f2}p,.cancel{color:#aaa}
  .hold{background:#333;color:#f2f2f2}.bar{background:#f2f2f2}}
`

const pageLang = (): string | undefined => {
  if (typeof document !== 'undefined' && document.documentElement?.lang) {
    return document.documentElement.lang
  }
  return typeof navigator !== 'undefined' ? navigator.language : undefined
}

/**
 * The default dialog: a modal, in its own shadow DOM so the page's CSS cannot
 * break it, that resolves with the evidence once the button (or Space/Enter)
 * has been held for `holdMs`, and rejects with HoldCancelledError on Escape,
 * the cancel button or the signal.
 */
export const showHoldDialog = (
  holdMs: number,
  opts: HoldDialogOptions = {}
): Promise<HoldEvidence> =>
  new Promise((resolve, reject) => {
    if (typeof document === 'undefined') {
      reject(new Error('The manual challenge needs a page to show its button'))
      return
    }
    const t = holdTexts(opts.lang ?? pageLang())
    const now = () =>
      typeof performance !== 'undefined' ? performance.now() : Date.now()
    const host = document.createElement('div')
    host.setAttribute('data-faable-hold', '')
    const root = host.attachShadow({ mode: 'open' })
    root.innerHTML = `<style>${STYLE}</style>
<dialog aria-labelledby="t" aria-describedby="h">
  <h2 id="t"></h2><p id="h"></p>
  <button type="button" class="hold"><span class="bar"></span><span class="label"></span></button>
  <div class="sr" aria-live="polite"></div>
  <button type="button" class="cancel"></button>
</dialog>`
    const dialog = root.querySelector('dialog') as HTMLDialogElement
    const button = root.querySelector('.hold') as HTMLButtonElement
    const bar = root.querySelector('.bar') as HTMLElement
    const live = root.querySelector('[aria-live]') as HTMLElement
    const cancelButton = root.querySelector('.cancel') as HTMLButtonElement
    ;(root.querySelector('#t') as HTMLElement).textContent = t.title
    ;(root.querySelector('#h') as HTMLElement).textContent = t.hint
    ;(root.querySelector('.label') as HTMLElement).textContent = t.button
    cancelButton.textContent = t.cancel

    const press = createPress(holdMs)
    let timer: ReturnType<typeof setTimeout> | null = null
    let frame: number | null = null
    let half = false
    let settled = false

    const raf =
      typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame
        : (cb: FrameRequestCallback) =>
            setTimeout(() => cb(now()), 50) as unknown as number
    const caf =
      typeof cancelAnimationFrame === 'function'
        ? cancelAnimationFrame
        : (id: number) => clearTimeout(id)

    const paint = () => {
      const p = press.progress(now())
      bar.style.width = `${Math.round(p * 100)}%`
      if (!half && p >= 0.5) {
        half = true
        live.textContent = t.half
      }
      frame = press.pressed ? raf(paint) : null
    }
    const stop = () => {
      if (timer) clearTimeout(timer)
      if (frame !== null) caf(frame)
      timer = null
      frame = null
    }
    const finish = (fn: () => void) => {
      if (settled) return
      settled = true
      stop()
      opts.signal?.removeEventListener('abort', onAbort)
      try {
        if (dialog.open && typeof dialog.close === 'function') dialog.close()
      } catch {
        // A dialog the browser already closed.
      }
      host.remove()
      fn()
    }
    const complete = () => {
      const evidence = press.done(now())
      if (!evidence) return
      live.textContent = t.done
      bar.style.width = '100%'
      finish(() => resolve(evidence))
    }
    const begin = (input: Parameters<typeof press.down>[1]) => {
      if (settled || press.pressed) return
      half = false
      press.down(now(), input)
      paint()
      // A little past the end: the evidence must say at least holdMs.
      timer = setTimeout(complete, holdMs + 20)
    }
    const release = () => {
      if (settled || !press.pressed) return
      // Let go a frame before the timer: it still counts if it lasted.
      const evidence = press.done(now())
      if (evidence) return complete()
      stop()
      press.reset()
      bar.style.width = '0%'
      half = false
    }
    const cancel = () => finish(() => reject(new HoldCancelledError()))
    function onAbort() {
      cancel()
    }

    button.addEventListener('pointerdown', ev => {
      ev.preventDefault()
      try {
        button.setPointerCapture?.(ev.pointerId)
      } catch {
        // jsdom and old browsers.
      }
      begin({
        via: 'pointer',
        pointerType: ev.pointerType,
        pressure: ev.pressure,
        trusted: ev.isTrusted
      })
    })
    button.addEventListener('pointermove', ev =>
      press.move({ pressure: ev.pressure, trusted: ev.isTrusted })
    )
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, release)
    }
    // A long press on a phone opens the context menu, not the challenge.
    button.addEventListener('contextmenu', ev => ev.preventDefault())
    button.addEventListener('keydown', ev => {
      if (ev.key !== ' ' && ev.key !== 'Enter') return
      ev.preventDefault()
      if (ev.repeat) return
      begin({ via: 'keyboard', trusted: ev.isTrusted })
    })
    button.addEventListener('keyup', ev => {
      if (ev.key === ' ' || ev.key === 'Enter') release()
    })
    button.addEventListener('blur', release)
    cancelButton.addEventListener('click', cancel)
    dialog.addEventListener('cancel', ev => {
      ev.preventDefault()
      cancel()
    })
    dialog.addEventListener('keydown', ev => {
      if (ev.key === 'Escape') cancel()
    })
    if (opts.signal?.aborted) return cancel()
    opts.signal?.addEventListener('abort', onAbort)

    document.body.appendChild(host)
    if (typeof dialog.showModal === 'function') {
      try {
        dialog.showModal()
      } catch {
        dialog.setAttribute('open', '')
      }
    } else {
      dialog.setAttribute('open', '')
    }
    button.focus()
  })
