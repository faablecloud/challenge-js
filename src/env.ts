/**
 * What the widget reads of the page's environment and sends with
 * `/v1/challenge` (arch/auth/challenge-page-gate.md §3): the fields the
 * service turns into automation signals (`challenge/src/risk/automation.ts`).
 * The page challenge's interstitial reads the same fields.
 *
 * Nothing here identifies a person: no canvas, no fonts, no audio — only
 * what says "this browser is driven by a program": the WebDriver flag, the
 * User-Agent as the page sees it, properties headless Chromium is known to
 * lack, and the number of CPU cores (against the proof of work's speed). It never throws and never waits more than a few
 * milliseconds: a form is never slower because of it.
 */
export type ClientEnv = {
  wd?: boolean
  ua?: string
  brands?: string[]
  mobile?: boolean
  pl?: number
  lang?: number
  chrome?: boolean
  ow?: number
  oh?: number
  np?: string
  pq?: string
  /** navigator.hardwareConcurrency: the service weighs the proof of work's
   * speed against it (auth §672 F0). */
  hc?: number
}

export const collectEnv = async (timeoutMs = 50): Promise<ClientEnv> => {
  const env: ClientEnv = {}
  try {
    if (typeof navigator === 'undefined') return env
    const n = navigator as Navigator & {
      userAgentData?: { brands?: { brand: string }[]; mobile?: boolean }
    }
    env.wd = n.webdriver === true
    env.ua = n.userAgent
    if (n.plugins) env.pl = n.plugins.length
    if (n.languages) env.lang = n.languages.length
    if (n.userAgentData) {
      env.brands = (n.userAgentData.brands ?? []).map(b => b.brand)
      env.mobile = !!n.userAgentData.mobile
    }
    if (typeof n.hardwareConcurrency === 'number')
      env.hc = n.hardwareConcurrency
    if (typeof window !== 'undefined') {
      env.chrome = 'chrome' in window
      env.ow = window.outerWidth
      env.oh = window.outerHeight
    }
    if (typeof Notification !== 'undefined') env.np = Notification.permission
    if (n.permissions?.query) {
      const state = await Promise.race([
        n.permissions
          .query({ name: 'notifications' as PermissionName })
          .then(s => s.state as string),
        new Promise<undefined>(r => setTimeout(() => r(undefined), timeoutMs))
      ]).catch(() => undefined)
      if (state) env.pq = state
    }
  } catch {
    // An exotic browser: send what we have.
  }
  return env
}
