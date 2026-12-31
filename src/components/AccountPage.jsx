import { useEffect, useState } from 'react'
import styles from './ReceiptCompare.module.css'
import own from './RoutePlanner.module.css'
import { WRITER_ROLES, deleteAccount, exportUrl, getMe, logout, providers, sendLink, socialStart, updateMe } from '../lib/auth'
import { useLang } from '../lib/i18n'
import LanguageSwitch from './LanguageSwitch'
import SiteMenu from './SiteMenu'

const PROVIDER_NAMES = { google: 'Google', github: 'GitHub' }
const ROLE = {
  nl: { user: 'gebruiker', supporter: 'supporter', writer: 'schrijver', moderator: 'moderator', admin: 'beheerder' },
  en: { user: 'user', supporter: 'supporter', writer: 'writer', moderator: 'moderator', admin: 'admin' },
  'zh-Hans': { user: '用户', supporter: '支持者', writer: '作者', moderator: '版主', admin: '管理员' },
  'zh-Hant': { user: '使用者', supporter: '支持者', writer: '作者', moderator: '版主', admin: '管理員' },
}

const TEXT = {
  nl: {
    title: 'Account',
    lead: 'Log in of maak een account. Je hebt geen wachtwoord nodig: we sturen je een inloglink, of je logt in met een bestaand account.',
    leadSocial: 'Log in of maak een account met een account dat je al hebt. Geen wachtwoord nodig.',
    emailLabel: 'E-mailadres',
    sendLink: 'Stuur inloglink',
    sending: 'Versturen…',
    sent: (email) => `Check je mail: we hebben een inloglink gestuurd naar ${email}. De link werkt 15 minuten.`,
    devLink: 'Testmodus: open de link hier',
    or: 'of',
    with: (name) => `Inloggen met ${name}`,
    privacy: 'We bewaren je e-mailadres en wanneer je inlogt. Geen trackers, geen nieuwsbrief zonder dat je erom vraagt. Je kunt je account altijd verwijderen.',
    privacyLink: 'Privacy',
    loading: 'Laden…',
    signedInAs: 'Ingelogd als',
    role: 'Rol',
    since: 'Lid sinds',
    nameLabel: 'Naam (optioneel)',
    save: 'Opslaan',
    saved: 'Opgeslagen.',
    linked: 'Gekoppeld',
    logout: 'Uitloggen',
    export: 'Mijn gegevens downloaden',
    danger: 'Account verwijderen',
    deleteInfo: 'Je account, je koppelingen en je sessies worden direct gewist. Dit kan niet ongedaan worden gemaakt.',
    deleteConfirm: 'Weet je het zeker? Je account wordt definitief verwijderd.',
    deleted: 'Je account is verwijderd.',
    soon: 'Binnenkort: lijsten en favorieten bewaren, prijsalerts.',
    write: 'Blogpost schrijven →',
    errors: {
      'invalid email': 'Dat e-mailadres klopt niet.',
      'too many requests': 'Te veel pogingen. Probeer het over een uur opnieuw.',
      'email failed': 'De mail kon niet verstuurd worden. Probeer het later opnieuw.',
      'no verified email': 'Dat account heeft geen bevestigd e-mailadres.',
    },
    error: (msg) => `Er ging iets mis: ${msg}`,
  },
  en: {
    title: 'Account',
    lead: 'Sign in or create an account. No password needed: we email you a sign-in link, or you sign in with an account you already have.',
    leadSocial: 'Sign in or create an account with an account you already have. No password needed.',
    emailLabel: 'Email address',
    sendLink: 'Send sign-in link',
    sending: 'Sending…',
    sent: (email) => `Check your email: we sent a sign-in link to ${email}. The link works for 15 minutes.`,
    devLink: 'Test mode: open the link here',
    or: 'or',
    with: (name) => `Sign in with ${name}`,
    privacy: 'We store your email address and when you sign in. No trackers, no newsletter unless you ask for one. You can delete your account at any time.',
    privacyLink: 'Privacy',
    loading: 'Loading…',
    signedInAs: 'Signed in as',
    role: 'Role',
    since: 'Member since',
    nameLabel: 'Name (optional)',
    save: 'Save',
    saved: 'Saved.',
    linked: 'Linked',
    logout: 'Sign out',
    export: 'Download my data',
    danger: 'Delete account',
    deleteInfo: 'Your account, linked logins and sessions are erased at once. This cannot be undone.',
    deleteConfirm: 'Are you sure? Your account will be deleted for good.',
    deleted: 'Your account has been deleted.',
    soon: 'Coming soon: save lists and favourites, price alerts.',
    write: 'Write a blog post →',
    errors: {
      'invalid email': 'That email address is not valid.',
      'too many requests': 'Too many tries. Please try again in an hour.',
      'email failed': 'The email could not be sent. Please try again later.',
      'no verified email': 'That account has no confirmed email address.',
    },
    error: (msg) => `Something went wrong: ${msg}`,
  },
  'zh-Hans': {
    title: '账户',
    lead: '登录或创建账户。无需密码：我们会通过电子邮件给你发送登录链接，你也可以用已有的账户登录。',
    leadSocial: '用你已有的账户登录或创建账户。无需密码。',
    emailLabel: '电子邮件地址',
    sendLink: '发送登录链接',
    sending: '正在发送…',
    sent: (email) => `请查收电子邮件：我们已向 ${email} 发送登录链接。链接 15 分钟内有效。`,
    devLink: '测试模式：在这里打开链接',
    or: '或',
    with: (name) => `用 ${name} 登录`,
    privacy: '我们保存你的电子邮件地址和登录时间。没有追踪器，除非你要求，否则不发送新闻邮件。你可以随时删除你的账户。',
    privacyLink: '隐私',
    loading: '加载中…',
    signedInAs: '已登录为',
    role: '角色',
    since: '注册时间',
    nameLabel: '名字（可选）',
    save: '保存',
    saved: '已保存。',
    linked: '已关联',
    logout: '退出登录',
    export: '下载我的数据',
    danger: '删除账户',
    deleteInfo: '你的账户、关联的登录方式和会话会立即被清除。此操作无法撤销。',
    deleteConfirm: '确定吗？你的账户将被永久删除。',
    deleted: '你的账户已删除。',
    soon: '即将推出：保存清单和收藏、价格提醒。',
    write: '写一篇博客文章 →',
    errors: {
      'invalid email': '该电子邮件地址无效。',
      'too many requests': '尝试次数过多。请一小时后再试。',
      'email failed': '电子邮件无法发送。请稍后再试。',
      'no verified email': '该账户没有已验证的电子邮件地址。',
    },
    error: (msg) => `出错了：${msg}`,
  },
  'zh-Hant': {
    title: '帳戶',
    lead: '登入或建立帳戶。不需要密碼：我們會用電子郵件寄給你登入連結，你也可以用現有的帳戶登入。',
    leadSocial: '用你現有的帳戶登入或建立帳戶。不需要密碼。',
    emailLabel: '電子郵件地址',
    sendLink: '寄送登入連結',
    sending: '寄送中…',
    sent: (email) => `請查看電子郵件：我們已將登入連結寄到 ${email}。連結 15 分鐘內有效。`,
    devLink: '測試模式：在這裡開啟連結',
    or: '或',
    with: (name) => `使用 ${name} 登入`,
    privacy: '我們會儲存你的電子郵件地址和登入時間。沒有追蹤器，除非你要求，否則不寄送電子報。你可以隨時刪除你的帳戶。',
    privacyLink: '隱私',
    loading: '載入中…',
    signedInAs: '目前登入',
    role: '角色',
    since: '加入時間',
    nameLabel: '名稱（選填）',
    save: '儲存',
    saved: '已儲存。',
    linked: '已連結',
    logout: '登出',
    export: '下載我的資料',
    danger: '刪除帳戶',
    deleteInfo: '你的帳戶、連結的登入方式和工作階段會立即清除。此動作無法復原。',
    deleteConfirm: '確定嗎？你的帳戶將被永久刪除。',
    deleted: '你的帳戶已刪除。',
    soon: '即將推出：儲存清單和收藏、價格提醒。',
    write: '撰寫部落格文章 →',
    errors: {
      'invalid email': '這個電子郵件地址無效。',
      'too many requests': '嘗試次數過多。請一小時後再試。',
      'email failed': '電子郵件無法寄出。請稍後再試。',
      'no verified email': '這個帳戶沒有已驗證的電子郵件地址。',
    },
    error: (msg) => `發生錯誤：${msg}`,
  },
}

export default function AccountPage() {
  const [lang] = useLang()
  const t = TEXT[lang]
  const [me, setMe] = useState(undefined) // undefined: loading, null: signed out
  const [methods, setMethods] = useState({ email: false, social: [] })
  const [email, setEmail] = useState('')
  const [name, setName] = useState('')
  const [notice, setNotice] = useState('')
  const [devLink, setDevLink] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const show = (e) => setError(t.errors[e.message] ?? t.error(e.message))

  useEffect(() => {
    const fromUrl = new URLSearchParams(location.search).get('error')
    if (fromUrl) setError(TEXT[lang].errors[fromUrl] ?? TEXT[lang].error(fromUrl))
    getMe()
      .then((data) => {
        setMe(data)
        setName(data?.user.display_name ?? '')
      })
      .catch((e) => {
        setMe(null)
        setError(TEXT[lang].error(e.message))
      })
    providers().then(setMethods).catch(() => {})
    // Once, on load: the language at that moment is fine for these messages.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const submitEmail = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    setNotice('')
    try {
      // The sign-in email exists in Dutch and English only: Chinese gets English.
      const result = await sendLink(email.trim(), lang === 'nl' ? 'nl' : 'en', '/account/')
      setNotice(t.sent(email.trim()))
      setDevLink(result.dev_link ?? '')
    } catch (e) {
      show(e)
    } finally {
      setBusy(false)
    }
  }

  const saveName = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      // The API stores 'nl' or 'en' only (the email language): Chinese gets English.
      setMe(await updateMe({ display_name: name, lang: lang === 'nl' ? 'nl' : 'en' }))
      setNotice(t.saved)
    } catch (e) {
      show(e)
    } finally {
      setBusy(false)
    }
  }

  const signOut = async () => {
    setBusy(true)
    try {
      await logout()
      setMe(null)
      setNotice('')
    } catch (e) {
      show(e)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!window.confirm(t.deleteConfirm)) return
    setBusy(true)
    try {
      await deleteAccount()
      setMe(null)
      setNotice(t.deleted)
    } catch (e) {
      show(e)
    } finally {
      setBusy(false)
    }
  }

  const messages = (
    <>
      {notice && <p className={styles.status} role="status">{notice}</p>}
      {devLink && <p><a href={devLink}>{t.devLink}</a></p>}
      {error && <p className={styles.error} role="alert">{error}</p>}
    </>
  )

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.topBar}>
          <SiteMenu />
          <LanguageSwitch />
        </div>
        <h1>{t.title}</h1>
      </header>

      {me === undefined && <p className={styles.muted}>{t.loading}</p>}

      {me === null && (
        <section className={own.card}>
          <p className={styles.lead}>{methods.email ? t.lead : t.leadSocial}</p>
          {methods.email && (
          <form className={styles.input} onSubmit={submitEmail}>
            <label htmlFor="account-email">{t.emailLabel}</label>
            <input
              id="account-email"
              className={own.address}
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <div className={styles.inputButtons}>
              <button type="submit" className={styles.primary} disabled={busy}>{busy ? t.sending : t.sendLink}</button>
            </div>
          </form>
          )}
          {methods.social.length > 0 && (
            <>
              {methods.email && <p className={styles.muted}>{t.or}</p>}
              <div className={styles.inputButtons}>
                {methods.social.map((p) => (
                  <a key={p} className={own.social} href={socialStart(p)}>{t.with(PROVIDER_NAMES[p] ?? p)}</a>
                ))}
              </div>
            </>
          )}
          {messages}
          <p className={styles.privacy}>{t.privacy} <a href="/privacy/">{t.privacyLink}</a></p>
        </section>
      )}

      {me && (
        <>
          <section className={own.card}>
            <dl className={own.facts}>
              <dt>{t.signedInAs}</dt>
              <dd>{me.user.email}</dd>
              <dt>{t.role}</dt>
              <dd>{ROLE[lang][me.user.role] ?? me.user.role}</dd>
              <dt>{t.since}</dt>
              <dd>{me.user.created_at.slice(0, 10)}</dd>
              {me.linked.length > 0 && (
                <>
                  <dt>{t.linked}</dt>
                  <dd>{me.linked.map((p) => PROVIDER_NAMES[p] ?? p).join(', ')}</dd>
                </>
              )}
            </dl>
            <form className={styles.input} onSubmit={saveName}>
              <label htmlFor="account-name">{t.nameLabel}</label>
              <input id="account-name" className={own.address} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
              <div className={styles.inputButtons}>
                <button type="submit" disabled={busy}>{t.save}</button>
                <button type="button" disabled={busy} onClick={signOut}>{t.logout}</button>
                <a className={own.social} href={exportUrl()}>{t.export}</a>
              </div>
            </form>
            {messages}
            {WRITER_ROLES.includes(me.user.role) && <p><a href="/write/">{t.write}</a></p>}
            <p className={styles.muted}>{t.soon}</p>
          </section>
          <section className={own.card}>
            <h2>{t.danger}</h2>
            <p className={styles.privacy}>{t.deleteInfo}</p>
            <button type="button" className={own.danger} disabled={busy} onClick={remove}>{t.danger}</button>
          </section>
        </>
      )}
    </div>
  )
}
