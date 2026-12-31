// Language of the site: Dutch ('nl'), English ('en'), Simplified Chinese
// ('zh-Hans') or Traditional Chinese ('zh-Hant'). No dependencies.
// The choice is saved in localStorage and wins on every page; without a
// saved choice the browser language decides. The detection functions are
// pure and tested in i18n.test.js.
import { useSyncExternalStore } from 'react'

export const LANG_KEY = 'prijsvink.lang.v1'
export const LANGS = ['nl', 'en', 'zh-Hans', 'zh-Hant']

export const isLang = (value) => LANGS.includes(value)

/** Chinese script for a browser language tag: zh-Hant, zh-TW, zh-HK and zh-MO are Traditional. */
export function chineseScript(tag) {
  const t = String(tag ?? '').toLowerCase()
  if (!/^zh(-|$)/.test(t)) return null
  if (/-hans(-|$)/.test(t)) return 'zh-Hans' // an explicit script wins over the region
  return /-(hant|tw|hk|mo)(-|$)/.test(t) ? 'zh-Hant' : 'zh-Hans'
}

/**
 * 'nl' when any browser language is Dutch (nl, nl-NL, nl-BE); else Chinese
 * when the first browser language is Chinese; else 'en'.
 */
export function browserLang(languages = []) {
  if (languages.some((l) => String(l ?? '').toLowerCase().startsWith('nl'))) return 'nl'
  return chineseScript(languages[0]) ?? 'en'
}

/** A valid saved choice wins; otherwise the browser languages decide. */
export function pickLang(saved, languages = []) {
  return isLang(saved) ? saved : browserLang(languages)
}

/** navigator.languages, or navigator.language when that list is missing. */
export function navigatorLanguages(nav = globalThis.navigator) {
  if (!nav) return []
  if (Array.isArray(nav.languages) && nav.languages.length > 0) return nav.languages
  return nav.language ? [nav.language] : []
}

function readSaved() {
  try {
    return globalThis.localStorage?.getItem(LANG_KEY) ?? null
  } catch {
    return null // Private mode or storage blocked.
  }
}

export const detectLang = () => pickLang(readSaved(), navigatorLanguages())

// One shared value per page, so every component that calls useLang()
// changes together.
let current = null
const listeners = new Set()

function getLang() {
  if (current === null) {
    current = detectLang()
    applyToDocument(current)
  }
  return current
}

function applyToDocument(lang) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.lang = lang
  // Pages carry their title per language (data-title-nl, -en, -zh-hans,
  // -zh-hant); a page without a Chinese title keeps the English one.
  const title = root.getAttribute?.(`data-title-${lang.toLowerCase()}`) ?? (lang.startsWith('zh') ? root.getAttribute?.('data-title-en') : null)
  if (title) document.title = title
}

function update(lang) {
  if (!isLang(lang) || lang === current) return
  current = lang
  applyToDocument(lang)
  listeners.forEach((fn) => fn())
}

export function setLang(lang) {
  if (!isLang(lang)) return
  try {
    globalThis.localStorage?.setItem(LANG_KEY, lang)
  } catch {
    // Private mode: the choice holds for this page only.
  }
  update(lang)
}

// A choice made in another tab.
function onStorage(event) {
  if (event.key === LANG_KEY || event.key === null) update(detectLang())
}

function subscribe(fn) {
  if (listeners.size === 0 && typeof window !== 'undefined') window.addEventListener('storage', onStorage)
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
    if (listeners.size === 0 && typeof window !== 'undefined') window.removeEventListener('storage', onStorage)
  }
}

/** [lang, setLang]: the current language and a function to change and save it. */
export function useLang() {
  const lang = useSyncExternalStore(subscribe, getLang, () => 'nl')
  return [lang, setLang]
}

/** The entry for `lang` in a { nl, en, 'zh-Hans', 'zh-Hant' } object; English when it is missing. */
export const pick = (dict, lang) => dict[lang] ?? (lang === 'nl' ? undefined : dict.en) ?? dict.nl

/** Locale for dates and numbers in `lang`. */
export const LOCALES = { nl: 'nl-NL', en: 'en-GB', 'zh-Hans': 'zh-CN', 'zh-Hant': 'zh-TW' }

/** The dictionary for the current language: useText({ nl: {...}, en: {...} }). */
export function useText(dict) {
  const [lang] = useLang()
  return pick(dict, lang)
}
