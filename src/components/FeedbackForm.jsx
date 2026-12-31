import { useEffect, useRef, useState } from 'react'
import styles from './FeedbackForm.module.css'
import { API_BASE } from '../supermarkets'
import { LOCALES, useLang } from '../lib/i18n'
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
  'zh-Hans': {
    title: '意见反馈',
    lead: '发现了错误、有商品信息不对，或者有什么想法？请告诉我们。每条留言我们都会看。',
    message: '你的留言',
    messageHint: '哪里出了问题，或者你希望看到什么？',
    contact: '电子邮件或其他联系方式（选填，如需回复）',
    send: '发送',
    sending: '发送中…',
    loading: '正在加载表单…',
    thanks: '感谢你的反馈！',
    thanksReply: '我们已收到你的留言，会通过你留下的联系方式回复。',
    thanksNoReply: '我们已收到你的留言。',
    again: '再发一条留言',
    back: '返回',
    off: '反馈表单暂时无法使用，请稍后再试。',
    widgetFailed: '垃圾信息检查无法加载。请检查网络连接并重新加载页面。',
    invalid: '你的留言为空或太长。',
    captchaFailed: '垃圾信息检查未通过，请重试。',
    tooMany: '你发送的留言太多了，请一小时后再试。',
    failed: '发送失败，请稍后再试。',
    privacy: '我们会保存你的留言、你填写的联系方式（如有）以及你来自的页面。不保存 IP 地址。垃圾信息检查由 Cloudflare Turnstile 提供。',
    privacyLink: '隐私',
  },
  'zh-Hant': {
    title: '意見回饋',
    lead: '發現錯誤、商品資訊有誤，或有任何想法？請告訴我們。每則留言我們都會閱讀。',
    message: '你的留言',
    messageHint: '哪裡出了問題，或你希望看到什麼？',
    contact: '電子郵件或其他聯絡方式（選填，如需回覆）',
    send: '送出',
    sending: '送出中…',
    loading: '正在載入表單…',
    thanks: '感謝你的回饋！',
    thanksReply: '我們已收到你的留言，會透過你留下的聯絡方式回覆。',
    thanksNoReply: '我們已收到你的留言。',
    again: '再送出一則留言',
    back: '返回',
    off: '回饋表單暫時無法使用，請稍後再試。',
    widgetFailed: '垃圾訊息檢查無法載入。請檢查網路連線並重新載入頁面。',
    invalid: '你的留言是空的或太長。',
    captchaFailed: '垃圾訊息檢查未通過，請再試一次。',
    tooMany: '你送出的留言太多了，請一小時後再試。',
    failed: '送出失敗，請稍後再試。',
    privacy: '我們會保存你的留言、你填寫的聯絡方式（如有）以及你來自的頁面。不保存 IP 位址。垃圾訊息檢查由 Cloudflare Turnstile 提供。',
    privacyLink: '隱私',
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
        // Turnstile knows zh-CN and zh-TW, not zh-Hans / zh-Hant.
        language: lang.startsWith('zh') ? LOCALES[lang] : lang,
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
