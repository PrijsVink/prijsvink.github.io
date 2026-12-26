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
      const result = await sendLink(email.trim(), lang, '/account/')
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
      setMe(await updateMe({ display_name: name, lang }))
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
          <p className={styles.privacy}>{t.privacy} <a href="/privacy/">Privacy</a></p>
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
