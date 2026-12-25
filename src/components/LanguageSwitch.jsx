import styles from './LanguageSwitch.module.css'
import { useLang } from '../lib/i18n'

const LABEL = { nl: 'Taal', en: 'Language' }
const OPTIONS = [
  { id: 'nl', short: 'NL', name: 'Nederlands' },
  { id: 'en', short: 'EN', name: 'English' },
]

/** Two small buttons, NL and EN. The choice is saved for every page. */
export default function LanguageSwitch({ className = '' }) {
  const [lang, setLang] = useLang()
  return (
    <div className={`${styles.switch} ${className}`} role="group" aria-label={LABEL[lang]}>
      {OPTIONS.map((option) => (
        <button
          key={option.id}
          type="button"
          lang={option.id}
          className={styles.option}
          aria-pressed={lang === option.id}
          aria-label={option.name}
          title={option.name}
          onClick={() => setLang(option.id)}
        >
          {option.short}
        </button>
      ))}
    </div>
  )
}
