/**
 * How the form was used before it was sent, as counters (arch backlog §695).
 * Never what was typed nor where: focus events on fields (`f`), whether a key
 * was pressed (`k`) or something pasted (`p`), pointer and touch moves (`m`;
 * a script's click() makes one or two, a person dozens) and taps with a finger
 * (`t`: with autofill on a phone there is no key and no move). Only events the
 * browser itself raised count.
 *
 * They are known when the form is SENT, and the token is usually issued
 * before, on the first focus. So they do not go with `/v1/challenge`: they are
 * added to the token in the form's hidden field, and the service reads them
 * when the site verifies it. No extra request, and the send does not wait.
 *
 * ⚠️ A contract with `challenge/src/risk/interaction.ts`: change both. Only
 * characters a token already has.
 */
export type Interaction = {
  f: number
  k: boolean
  p: boolean
  m: number
  t: number
}

const MAX_COUNT = 999
/** Counters from less than this are not sent: a widget drawn just before the
 * send would say «no interaction» of a person who did interact. */
export const MIN_TRACKED_MS = 2_000

let tracking: { since: number; ix: Interaction } | null = null
// Tests only: jsdom cannot raise a trusted event.
let acceptUntrusted = false
let listening = false

/** Starts counting, once per page. */
export const trackInteraction = (): void => {
  if (
    tracking ||
    typeof document === 'undefined' ||
    typeof document.addEventListener !== 'function'
  )
    return
  tracking = { since: Date.now(), ix: { f: 0, k: false, p: false, m: 0, t: 0 } }
  if (listening) return
  listening = true
  const on = (type: string, fn: (ix: Interaction, ev: Event) => void) =>
    document.addEventListener(
      type,
      ev => {
        if (tracking && (ev.isTrusted || acceptUntrusted)) fn(tracking.ix, ev)
      },
      { capture: true, passive: true }
    )
  const more = (n: number) => Math.min(n + 1, MAX_COUNT)
  on('focusin', ix => (ix.f = more(ix.f)))
  on('keydown', ix => (ix.k = true))
  on('paste', ix => (ix.p = true))
  on('pointermove', ix => (ix.m = more(ix.m)))
  on('touchmove', ix => (ix.m = more(ix.m)))
  on('touchstart', ix => (ix.t = more(ix.t)))
}

/**
 * The counters so far, or `undefined` when they did not run long enough. For
 * a client that sends them itself: auth-js, as `client_env.ix`.
 */
export const readInteraction = (): Interaction | undefined =>
  tracking && Date.now() - tracking.since >= MIN_TRACKED_MS
    ? { ...tracking.ix }
    : undefined

/** The token as the form posts it: with the counters, if they ran enough. */
export const withInteraction = (token: string): string => {
  const ix = readInteraction()
  if (!ix) return token
  const { f, k, p, m, t } = ix
  return `${token}-f${f}k${k ? 1 : 0}p${p ? 1 : 0}m${m}t${t}`
}

/** As the service reads it (`interactionSignals`): a person used the page. */
const used = ({ k, p, m, t }: Interaction) => k || p || t > 0 || m >= 3

/**
 * The token for whoever reads it outside the form's submit (`execute()`, the
 * callback): with the counters only when they already show a person. Read too
 * early they would be zero, and say «no interaction» of someone about to type;
 * without them, the service knows nothing and says nothing.
 */
export const withInteractionSeen = (token: string): string =>
  tracking && used(tracking.ix) ? withInteraction(token) : token

/** For tests: start over. `untrusted` counts script-raised events too. */
export const __resetInteraction = (untrusted = false): void => {
  tracking = null
  acceptUntrusted = untrusted
}
