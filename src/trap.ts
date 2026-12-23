/**
 * The hidden trap field of a protected form (auth arch §672, F1).
 *
 * A person never sees it, so it stays empty; a bot that fills every input of
 * the form fills it too. The widget sends its value as `hp` in `/v1/answer`,
 * and the service marks the token with the `honeypot` signal (refused when
 * the site's automation policy is `deny`).
 *
 * Same contract as `addTrapField` in @faable/auth-js: inputs marked with
 * `data-faable-trap`, so one form never gets two.
 */

/** Marks the trap inputs (shared with @faable/auth-js). */
export const TRAP_MARKER = 'data-faable-trap'

/** Plausible names, so a form-filling bot fills it; the first one free wins. */
const TRAP_NAMES = ['website', 'homepage', 'url_site']

/**
 * Adds the trap field to `form` (once) and returns it. Hidden off-screen
 * rather than with `display: none`, which some bots skip; out of the tab
 * order, of autofill and of screen readers, so no person reaches it. Never
 * takes the name of a field the form already has.
 */
export const addTrap = (form: HTMLFormElement): HTMLInputElement => {
  const existing = form.querySelector<HTMLInputElement>(`input[${TRAP_MARKER}]`)
  if (existing) return existing
  const doc = form.ownerDocument
  const taken = (n: string) => !!form.querySelector(`[name="${n}"]`)
  const name = TRAP_NAMES.find(n => !taken(n)) ?? `fc_trap_${TRAP_NAMES.length}`
  const box = doc.createElement('div')
  box.setAttribute('aria-hidden', 'true')
  box.style.cssText =
    'position:absolute;left:-10000px;top:auto;width:1px;height:1px;overflow:hidden'
  const label = doc.createElement('label')
  label.textContent = 'Website'
  const input = doc.createElement('input')
  input.type = 'text'
  input.name = name
  input.tabIndex = -1
  input.autocomplete = 'off'
  input.setAttribute(TRAP_MARKER, '')
  label.appendChild(input)
  box.appendChild(label)
  form.appendChild(box)
  return input
}

/** True when a bot wrote in the trap. */
export const trapFilled = (input: HTMLInputElement | null): boolean =>
  !!input && input.value.trim() !== ''
