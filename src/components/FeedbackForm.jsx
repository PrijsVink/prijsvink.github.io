import { useEffect, useRef, useState } from 'react'
import styles from './FeedbackForm.module.css'
import { API_BASE } from '../supermarkets'
import { useLang } from '../lib/i18n'
import { MAX_CONTACT, MAX_MESSAGE, errorKey, fromPage, loadTurnstile } from '../lib/feedback'
import LanguageSwitch from './LanguageSwitch'
import SiteMenu from './SiteMenu'

const TEXT = {
  nl: {
    title: 'Feedback',
    lead: 'Een fout gezien, een product dat niet klopt, of een idee? Laat het ons weten. We lezen elk bericht.',
    message: 'Je bericht',
    messageHint: 'Wat ging er mis, of wat zou je graag zien?',
    contact: 'E-mail of ander contact (optioneel, als je antwoord wilt)',
    send: 'Versturen',
    sending: 'Versturen…',
    loading: 'Formulier laden…',
    thanks: 'Bedankt voor je feedback!',
    thanksReply: 'We hebben je bericht ontvangen en reageren via het contact dat je gaf.',
    thanksNoReply: 'We hebben je bericht ontvangen.',
    again: 'Nog een bericht sturen',
    back: 'Terug',
    off: 'Het feedbackformulier is nu niet beschikbaar. Probeer het later opnieuw.',
    widgetFailed: 'De spamcontrole kon niet laden. Controleer je verbinding en laad de pagina opnieuw.',
    invalid: 'Je bericht is leeg of te lang.',
    captchaFailed: 'De spamcontrole is niet gelukt. Probeer het opnieuw.',
    tooMany: 'Je hebt veel berichten gestuurd. Probeer het over een uur opnieuw.',
    failed: 'Versturen is niet gelukt. Probeer het later opnieuw.',
    privacy: 'We bewaren je bericht, het contact als je dat invult en de pagina waar je vandaan kwam. Geen IP-adres. De spamcontrole is van Cloudflare Turnstile.',
    privacyLink: 'Privacy',
  },
  en: {
    title: 'Feedback',
    lead: 'Spotted a mistake, a product that is wrong, or have an idea? Let us know. We read every message.',
    message: 'Your message',
    messageHint: 'What went wrong, or what would you like to see?',
    contact: 'Email or other contact (optional, if you want a reply)',
    send: 'Send',
    sending: 'Sending…',
    loading: 'Loading the form…',
    thanks: 'Thanks for your feedback!',
    thanksReply: 'We got your message and will reply through the contact you gave.',
    thanksNoReply: 'We got your message.',
    again: 'Send another message',
    back: 'Back',
    off: 'The feedback form is not available right now. Please try again later.',
    widgetFailed: 'The spam check could not load. Check your connection and reload the page.',
    invalid: 'Your message is empty or too long.',
    captchaFailed: 'The spam check failed. Please try again.',
    tooMany: 'You sent many messages. Please try again in an hour.',
    failed: 'Sending failed. Please try again later.',
    privacy: 'We store your message, the contact if you fill it in, and the page you came from. No IP address. The spam check is by Cloudflare Turnstile.',
    privacyLink: 'Privacy',
  },
}

export default function FeedbackForm() {
  const [lang] = useLang()
  const t = TEXT[lang]
  const from = typeof location !== 'undefined' ? fromPage(location.search) : ''
  const [siteKey, setSiteKey] = useState(null) // null: loading, '': form off
  const [message, setMessage] = useState('')
  const [contact, setContact] = useState('')
  const [token, setToken] = useState('')
  const [status, setStatus] = useState('') // '', 'sending', 'sent', or a TEXT key for an error
  const [sentWithContact, setSentWithContact] = useState(false)
  const box = useRef(null)
  const widget = useRef(null)

  useEffect(() => {
    let live = true
    fetch(`${API_BASE}/feedback`)
      .then((r) => (r.ok ? r.json() : { site_key: '' }))
      .then((d) => live && setSiteKey(d.site_key || ''))
      .catch(() => live && setSiteKey(''))
    return () => { live = false }
  }, [])

  // Draws the Turnstile widget once the site key is known and the form shows.
  useEffect(() => {
    if (!siteKey || status === 'sent' || !box.current) return undefined
    let live = true
    loadTurnstile().then((turnstile) => {
      if (!live || !box.current) return
      widget.current = turnstile.render(box.current, {
        sitekey: siteKey,
        language: lang,
        callback: (value) => setToken(value),
        'expired-callback': () => setToken(''),
        'error-callback': () => setToken(''),
      })
    }, () => live && setStatus('widgetFailed'))
    return () => {
      live = false
      if (widget.current) window.turnstile?.remove(widget.current)
      widget.current = null
      setToken('')
    }
  }, [siteKey, status === 'sent', lang]) // eslint-disable-line react-hooks/exhaustive-deps

  const ready = Boolean(token) && message.trim().length > 0 && status !== 'sending'

  async function send(event) {
    event.preventDefault()
    if (!ready) return
    setStatus('sending')
    try {
      const response = await fetch(`${API_BASE}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, contact, page: from, captcha: token }),
      })
      if (!response.ok) throw Object.assign(new Error('feedback failed'), { status: response.status })
      setSentWithContact(contact.trim().length > 0)
      setMessage('')
      setContact('')
      setStatus('sent')
    } catch (err) {
      setStatus(errorKey(err.status))
      // A Turnstile token works once: get a fresh one for the next try.
      setToken('')
      if (widget.current) window.turnstile?.reset(widget.current)
    }
  }

  let body
  if (siteKey === null) {
    body = <p className={styles.muted}>{t.loading}</p>
  } else if (!siteKey) {
    body = <p className={styles.error} role="alert">{t.off}</p>
  } else if (status === 'sent') {
    body = (
      <div className={styles.thanks} role="status">
        <h2>{t.thanks}</h2>
        <p>{sentWithContact ? t.thanksReply : t.thanksNoReply}</p>
        <div className={styles.actions}>
          {from && <a className={styles.link} href={from}>← {t.back}</a>}
          <button type="button" className={styles.secondary} onClick={() => setStatus('')}>{t.again}</button>
        </div>
      </div>
    )
  } else {
    const error = status && status !== 'sending' ? t[status] : ''
    body = (
      <form className={styles.form} onSubmit={send}>
        <label className={styles.field}>
          <span>{t.message}</span>
          <textarea
            rows={6}
            required
            maxLength={MAX_MESSAGE}
            value={message}
            placeholder={t.messageHint}
            onChange={(e) => setMessage(e.target.value)}
          />
          <small className={styles.count}>{message.length} / {MAX_MESSAGE}</small>
        </label>
        <label className={styles.field}>
          <span>{t.contact}</span>
          <input
            type="text"
            maxLength={MAX_CONTACT}
            autoComplete="email"
            value={contact}
            onChange={(e) => setContact(e.target.value)}
          />
        </label>
        <div ref={box} className={styles.captcha} />
        {error && <p className={styles.error} role="alert">{error}</p>}
        <button type="submit" className={styles.primary} disabled={!ready}>
          {status === 'sending' ? t.sending : t.send}
        </button>
      </form>
    )
  }

  return (
    <div className={styles.page}>
      <header>
        <div className={styles.topBar}>
          <SiteMenu />
          <LanguageSwitch />
        </div>
        <h1>{t.title}</h1>
        <p className={styles.lead}>{t.lead}</p>
      </header>
      {body}
      <p className={styles.muted}>
        {t.privacy} <a href="/privacy/">{t.privacyLink}</a>
      </p>
    </div>
  )
}
