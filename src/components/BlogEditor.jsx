import { useEffect, useMemo, useState } from 'react'
import styles from './ReceiptCompare.module.css'
import own from './RoutePlanner.module.css'
import editor from './BlogEditor.module.css'
import { WRITER_ROLES, deletePost, getMe, listPosts, savePost } from '../lib/auth'
import { markdownToHtml } from '../lib/markdown'
import { useLang } from '../lib/i18n'
import LanguageSwitch from './LanguageSwitch'
import SiteMenu from './SiteMenu'

const EMPTY = { id: null, title: '', description: '', body: '', status: 'draft' }

const TEXT = {
  nl: {
    title: 'Blogpost schrijven',
    lead: 'Schrijf een post voor de PrijsVink-blog. Als je hem instuurt, kijkt een beheerder hem na en zet hem online.',
    loading: 'Laden…',
    signIn: 'Log eerst in.',
    signInLink: 'Naar inloggen →',
    notWriter: 'Je account heeft nog geen schrijfrechten. Vraag de beheerder om de rol "writer".',
    postTitle: 'Titel',
    description: 'Korte beschrijving (voor de lijst en zoekmachines)',
    body: 'Tekst (Markdown: ## kop, **vet**, *schuin*, - lijst, [link](https://…))',
    preview: 'Voorbeeld',
    saveDraft: 'Concept opslaan',
    submit: 'Insturen voor review',
    update: 'Wijziging insturen',
    saving: 'Bezig…',
    saved: 'Opgeslagen.',
    submitted: 'Ingestuurd. Een beheerder kijkt ernaar.',
    newPost: 'Nieuwe post',
    mine: 'Mijn posts',
    none: 'Nog geen posts.',
    edit: 'Bewerken',
    remove: 'Verwijderen',
    removeConfirm: 'Dit concept verwijderen?',
    status: { draft: 'concept', review: 'in review', published: 'gepubliceerd', closed: 'afgewezen' },
    view: 'Bekijk',
    review: 'Review',
    locked: 'Deze post is gepubliceerd of afgewezen en kan hier niet meer worden aangepast.',
    limits: (n) => `${n} / 50.000 tekens`,
    errors: {
      'title, description and text are required': 'Vul titel, beschrijving en tekst in.',
      'too long': 'Te lang: titel max. 120, beschrijving max. 300, tekst max. 50.000 tekens.',
      'unsafe html': 'Gebruik geen scripts, iframes of formulieren in de tekst.',
      'too many requests': 'Te vaak opgeslagen. Probeer het over een uur opnieuw.',
      'submit failed': 'Opgeslagen, maar insturen lukte niet. Probeer het later opnieuw.',
      'post is no longer editable': 'Deze post kan niet meer worden aangepast.',
    },
    error: (m) => `Er ging iets mis: ${m}`,
  },
  en: {
    title: 'Write a blog post',
    lead: 'Write a post for the PrijsVink blog. When you submit it, an admin reviews it and puts it online.',
    loading: 'Loading…',
    signIn: 'Sign in first.',
    signInLink: 'Go to sign in →',
    notWriter: 'Your account cannot write posts yet. Ask the admin for the "writer" role.',
    postTitle: 'Title',
    description: 'Short description (for the list and search engines)',
    body: 'Text (Markdown: ## heading, **bold**, *italic*, - list, [link](https://…))',
    preview: 'Preview',
    saveDraft: 'Save draft',
    submit: 'Submit for review',
    update: 'Submit changes',
    saving: 'Working…',
    saved: 'Saved.',
    submitted: 'Submitted. An admin will review it.',
    newPost: 'New post',
    mine: 'My posts',
    none: 'No posts yet.',
    edit: 'Edit',
    remove: 'Delete',
    removeConfirm: 'Delete this draft?',
    status: { draft: 'draft', review: 'in review', published: 'published', closed: 'declined' },
    view: 'View',
    review: 'Review',
    locked: 'This post is published or declined and can no longer be edited here.',
    limits: (n) => `${n} / 50,000 characters`,
    errors: {
      'title, description and text are required': 'Fill in the title, description and text.',
      'too long': 'Too long: title max 120, description max 300, text max 50,000 characters.',
      'unsafe html': 'Do not use scripts, iframes or forms in the text.',
      'too many requests': 'Saved too often. Please try again in an hour.',
      'submit failed': 'Saved, but submitting failed. Please try again later.',
      'post is no longer editable': 'This post can no longer be edited.',
    },
    error: (m) => `Something went wrong: ${m}`,
  },
}

export default function BlogEditor() {
  const [lang] = useLang()
  const t = TEXT[lang]
  const [me, setMe] = useState(undefined)
  const [posts, setPosts] = useState([])
  const [post, setPost] = useState(EMPTY)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const canWrite = me && WRITER_ROLES.includes(me.user.role)
  const locked = post.status === 'published' || post.status === 'closed'
  const preview = useMemo(() => markdownToHtml(post.body), [post.body])

  const refresh = () => listPosts().then((d) => setPosts(d.posts)).catch(() => {})

  useEffect(() => {
    getMe()
      .then((data) => {
        setMe(data)
        if (data && WRITER_ROLES.includes(data.user.role)) refresh()
      })
      .catch((e) => {
        setMe(null)
        setError(TEXT[lang].error(e.message))
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const save = async (submit) => {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const { post: saved } = await savePost(
        { id: post.id, title: post.title, description: post.description, body: post.body },
        submit,
      )
      setPost(saved)
      setNotice(submit ? t.submitted : t.saved)
      refresh()
    } catch (e) {
      setError(t.errors[e.message] ?? t.error(e.message))
      refresh()
    } finally {
      setBusy(false)
    }
  }

  const remove = async (id) => {
    if (!window.confirm(t.removeConfirm)) return
    try {
      await deletePost(id)
      if (post.id === id) setPost(EMPTY)
      refresh()
    } catch (e) {
      setError(t.error(e.message))
    }
  }

  const field = (key) => ({
    value: post[key],
    disabled: busy || locked,
    onChange: (e) => setPost((p) => ({ ...p, [key]: e.target.value })),
  })

  return (
    <div className={`${styles.page} ${editor.wide}`}>
      <header className={styles.header}>
        <div className={styles.topBar}>
          <SiteMenu />
          <LanguageSwitch />
        </div>
        <h1>{t.title}</h1>
        <p className={styles.lead}>{t.lead}</p>
      </header>

      {me === undefined && <p className={styles.muted}>{t.loading}</p>}
      {me === null && (
        <p>{t.signIn} <a href="/account/">{t.signInLink}</a></p>
      )}
      {me && !canWrite && <p className={styles.warn}>{t.notWriter}</p>}

      {canWrite && (
        <>
          <section className={own.card}>
            <div className={styles.input}>
              <label htmlFor="post-title">{t.postTitle}</label>
              <input id="post-title" className={own.address} maxLength={120} {...field('title')} />
              <label htmlFor="post-description">{t.description}</label>
              <input id="post-description" className={own.address} maxLength={300} {...field('description')} />
              <div className={editor.split}>
                <div>
                  <label htmlFor="post-body">{t.body}</label>
                  <textarea id="post-body" className={editor.body} rows={18} maxLength={50000} {...field('body')} />
                  <p className={styles.muted}>{t.limits(post.body.length)}</p>
                </div>
                <div>
                  <p className={editor.previewLabel}>{t.preview}</p>
                  <article className={editor.preview}>
                    {post.title && <h1>{post.title}</h1>}
                    {/* markdownToHtml escapes all HTML in the text first. */}
                    <div dangerouslySetInnerHTML={{ __html: preview }} />
                  </article>
                </div>
              </div>
              {locked ? (
                <p className={styles.muted}>{t.locked}</p>
              ) : (
                <div className={styles.inputButtons}>
                  <button type="button" disabled={busy} onClick={() => save(false)}>{busy ? t.saving : t.saveDraft}</button>
                  <button type="button" className={styles.primary} disabled={busy} onClick={() => save(true)}>
                    {post.status === 'review' ? t.update : t.submit}
                  </button>
                </div>
              )}
              {notice && <p className={styles.status} role="status">{notice}</p>}
              {error && <p className={styles.error} role="alert">{error}</p>}
            </div>
          </section>

          <section className={own.card}>
            <div className={editor.listHead}>
              <h2>{t.mine}</h2>
              <button type="button" onClick={() => { setPost(EMPTY); setNotice(''); setError('') }}>{t.newPost}</button>
            </div>
            {posts.length === 0 ? (
              <p className={styles.muted}>{t.none}</p>
            ) : (
              <ul className={editor.list}>
                {posts.map((p) => (
                  <li key={p.id}>
                    <span>
                      <strong>{p.title}</strong>{' '}
                      <span className={`${editor.badge} ${editor[p.status]}`}>{t.status[p.status]}</span>
                    </span>
                    <span className={editor.actions}>
                      <button type="button" onClick={() => { setPost(p); setNotice(''); setError('') }}>{t.edit}</button>
                      {p.status === 'draft' && <button type="button" onClick={() => remove(p.id)}>{t.remove}</button>}
                      {p.pr_url && p.status === 'review' && <a href={p.pr_url} target="_blank" rel="noopener noreferrer">{t.review} ↗</a>}
                      {p.url && <a href={p.url}>{t.view} →</a>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  )
}
