# @faable/challenge

Bot protection for any form, without puzzles, cookies or third parties. The
widget solves a small proof of work in the browser and leaves a one-time token
in your form; your backend verifies it with Faable before doing anything.

## 1. Add the widget

```html
<form action="/contact" method="post">
  <input name="email" type="email" />
  <div class="faable-challenge" data-sitekey="fcs_pk_…"></div>
  <button>Send</button>
</form>
<script src="https://challenge.faable.com/v1/api.js" async defer></script>
```

The widget starts solving on the first interaction with the form, so the token
is usually ready before the person presses send. If they send earlier, the
submit waits for the token and continues on its own. The token is posted as
`faable-challenge-response` and renewed automatically while the form is open.

Inside a form, the widget also adds a hidden trap field (named `website`, or
`homepage` if the form already has a `website` field). People never see it, so
it stays empty; bots that fill every input fill it too. Its value goes with the
answer, and the token's `signals` then include `honeypot` (with the `deny`
automation policy, verification fails). The field is posted with the form, so
your server receives it as an empty extra field: ignore it.

When the form is sent, the widget adds to the token how the form was used, as
counters: focus events, whether a key was pressed or something pasted, pointer
moves and taps (`fct_…-f3k1p0m57t0`). Never what was typed nor where. Send the
token to verify as it comes. A form sent with none of that gets the
`no-interaction` signal, which only informs. A token you read yourself
(`execute()`, `getResponse()`, the callback) before the form's submit carries
them only once they show someone using the page, so reading it early never marks
anyone.

With a bundler:

```ts
import { getResponse, render, reset } from '@faable/challenge'

const id = render(document.querySelector('#challenge')!, {
  sitekey: 'fcs_pk_…',
  action: 'contact'
})
// after a send in a single-page app, the token is spent:
reset(id)
```

Options (`data-*` attributes or `render()` options): `sitekey`, `action`,
`execution` (`interaction` · `load` · `manual` with `execute()`),
`responseField`, `callback`, `expired-callback`, `error-callback`,
`before-interactive-callback`, `after-interactive-callback`. Theme, size and
language: `faable-challenge--dark|--light|--auto`,
`faable-challenge--compact|--normal`, `data-lang="es"`. Events on the element:
`faable-challenge:solving|done|error|idle`.

## 2. Verify on your server

```bash
curl -X POST https://challenge.faable.com/v1/verify \
  -H 'content-type: application/json' \
  -d '{"secret":"fcs_sk_…","response":"<faable-challenge-response>","remoteip":"<client IP>"}'
```

```json
{
  "success": true,
  "hostname": "www.example.com",
  "action": "contact",
  "challenge_ts": "2026-11-18T08:24:16.049Z",
  "error-codes": []
}
```

`remoteip` is optional: `remoteip_match` tells you whether it is the IP that
solved the challenge, and never fails the verify. A token is valid for 5
minutes, for your site's domains, and can be verified once.

## For Faable Auth

auth-js builds its signup protection on the same solver and widget
(`solveChallenge`, `postWithChallenge`, `mountChallengeWidget`), exported here.

auth-js also sends how the page was used, as counters, with each signup:
`trackInteraction()` starts them and `readInteraction()` gives them, or
`undefined` in their first two seconds. They are the widget's own, so both
products read a form the same way.

### Hold to continue

A site with **Hold to continue** on (its page in the dashboard) asks for a
button when the score is high. The widget opens the dialog when the person sends
the form, clicks the badge or the page calls `execute()`, never on load. Closing
it calls `error-callback` with a `HoldCancelledError`. Around the dialog,
`before-interactive-callback` and `after-interactive-callback`: stop your own
timeouts there.

For signups with Faable Auth:

When a signup's risk is high and the application asked for it, Faable Auth
answers with a challenge of `kind: 'hold'`: the proof of work plus a button the
person holds for 1.5 seconds (Space or Enter held works too).
`postWithChallenge` shows `showHoldDialog`, a small modal in its own shadow DOM
(English, Spanish or Catalan, from the page's `lang`), while the proof of work
runs, and sends both back. Pass `onHold` to draw your own:

```ts
import {
  HoldCancelledError,
  createPress,
  postWithChallenge
} from '@faable/challenge'

await postWithChallenge(send, onChallenge, {
  onHold: challenge => myHoldModal(challenge.hold_ms) // resolves with createPress(…).done(…)
})
```

Closing the dialog rejects with `HoldCancelledError` and nothing is sent again.
The server waits for the hold by its own clock; what the page measured of the
press only feeds the risk score.

License: MIT.
