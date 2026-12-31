// Saved shopping lists for the route page. Stored in localStorage only
// (LISTS_KEY); nothing is sent anywhere. The functions here are pure: they
// take a store and return a new one. Tested in lists.test.js.
//
// Store: { active: id | null, lists: [{ id, name, text, updated }] }
// `active` is the saved list that was loaded or saved last.

export const LISTS_KEY = 'prijsvink.lists.v1'
export const MAX_LISTS = 50
export const MAX_NAME = 60
export const MAX_TEXT = 10000

export const emptyStore = () => ({ active: null, lists: [] })

/** A list name: one line, trimmed, spaces collapsed, at most MAX_NAME characters. */
export const cleanName = (name) => String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME)

const sameName = (a, b) => cleanName(a).toLocaleLowerCase() === cleanName(b).toLocaleLowerCase()

/** The store from its saved JSON; bad or missing data gives an empty store. */
export function parseStore(raw) {
  let data
  try {
    data = typeof raw === 'string' ? JSON.parse(raw) : raw
  } catch {
    return emptyStore()
  }
  if (!data || !Array.isArray(data.lists)) return emptyStore()
  const lists = []
  for (const list of data.lists) {
    const name = cleanName(list?.name)
    if (!name || typeof list.id !== 'string' || !list.id) continue
    if (lists.some((l) => l.id === list.id || sameName(l.name, name))) continue
    lists.push({
      id: list.id,
      name,
      text: String(list.text ?? '').slice(0, MAX_TEXT),
      updated: Number.isFinite(list.updated) ? list.updated : 0,
    })
    if (lists.length === MAX_LISTS) break
  }
  const active = lists.some((l) => l.id === data.active) ? data.active : null
  return { active, lists }
}

export const serializeStore = (store) => JSON.stringify(store)

/** Saved lists, newest first. */
export const sortedLists = (store) => [...store.lists].sort((a, b) => b.updated - a.updated || a.name.localeCompare(b.name))

export const findList = (store, id) => store.lists.find((l) => l.id === id) ?? null

export const findByName = (store, name) => store.lists.find((l) => sameName(l.name, name)) ?? null

/** Number of products in a list text: its non-empty lines. */
export const countItems = (text) => String(text ?? '').split('\n').filter((line) => line.trim()).length

const newId = (store, now) => {
  let id = `l${now.toString(36)}`
  for (let n = 1; findList(store, id); n += 1) id = `l${now.toString(36)}-${n}`
  return id
}

/**
 * Save `text` under `name`. A list with the same name (case ignored) is
 * overwritten. Returns { store, id } or { store, error } with error
 * 'name' (empty name), 'text' (empty list) or 'full' (MAX_LISTS reached).
 */
export function saveList(store, name, text, now = Date.now()) {
  const clean = cleanName(name)
  if (!clean) return { store, error: 'name' }
  const body = String(text ?? '').slice(0, MAX_TEXT)
  if (!body.trim()) return { store, error: 'text' }
  const existing = findByName(store, clean)
  if (existing) {
    const lists = store.lists.map((l) => (l.id === existing.id ? { ...l, name: clean, text: body, updated: now } : l))
    return { store: { active: existing.id, lists }, id: existing.id }
  }
  if (store.lists.length >= MAX_LISTS) return { store, error: 'full' }
  const id = newId(store, now)
  return { store: { active: id, lists: [...store.lists, { id, name: clean, text: body, updated: now }] }, id }
}

/** Rename a list. Errors: 'name' (empty), 'taken' (another list has it), 'missing'. */
export function renameList(store, id, name) {
  const clean = cleanName(name)
  if (!findList(store, id)) return { store, error: 'missing' }
  if (!clean) return { store, error: 'name' }
  const other = findByName(store, clean)
  if (other && other.id !== id) return { store, error: 'taken' }
  return { store: { ...store, lists: store.lists.map((l) => (l.id === id ? { ...l, name: clean } : l)) } }
}

export function deleteList(store, id) {
  return {
    active: store.active === id ? null : store.active,
    lists: store.lists.filter((l) => l.id !== id),
  }
}

/** Mark a list as the one in use (after loading it). */
export const setActive = (store, id) => ({ ...store, active: findList(store, id) ? id : null })

/** True when `text` differs from the saved text of list `id` (whitespace at the ends ignored). */
export function isChanged(store, id, text) {
  const list = findList(store, id)
  return !!list && list.text.trim() !== String(text ?? '').trim()
}

/** A free default name such as "Lijst 3" from a label function: (n) => `Lijst ${n}`. */
export function defaultName(store, label) {
  for (let n = store.lists.length + 1; ; n += 1) {
    if (!findByName(store, label(n))) return label(n)
  }
}
