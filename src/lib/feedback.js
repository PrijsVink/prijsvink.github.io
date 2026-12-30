// Feedback form helpers (/feedback/). The API checks the Turnstile token
// with Cloudflare and stores the message (api src/feedback.rs).

export const MAX_MESSAGE = 2000
export const MAX_CONTACT = 200
export const TURNSTILE_SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

/** The page the visitor came from: ?from=/route/ (a path on this site only). */
export function fromPage(search) {
  const from = new URLSearchParams(search).get('from') ?? ''
  return from.startsWith('/') && !from.startsWith('//') && from.length <= 200 ? from : ''
}

/** Text key for an API error status. */
export function errorKey(status) {
  if (status === 400) return 'invalid'
  if (status === 403) return 'captchaFailed'
  if (status === 429) return 'tooMany'
  if (status === 503) return 'off'
  return 'failed'
}

let loading = null

/** Loads Cloudflare's Turnstile script once, only on the feedback page. */
export function loadTurnstile(doc = document, win = window) {
  if (win.turnstile) return Promise.resolve(win.turnstile)
  loading ??= new Promise((resolve, reject) => {
    const script = doc.createElement('script')
    script.src = TURNSTILE_SCRIPT
    script.async = true
    script.onload = () => (win.turnstile ? resolve(win.turnstile) : reject(new Error('turnstile missing')))
    script.onerror = () => {
      loading = null
      reject(new Error('turnstile failed to load'))
    }
    doc.head.append(script)
  })
  return loading
}
