import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_LISTS, MAX_NAME, cleanName, countItems, defaultName, deleteList, emptyStore, findByName, isChanged, parseStore,
  renameList, saveList, serializeStore, setActive, sortedLists,
} from './lists.js'

test('names are one trimmed line with a length limit', () => {
  assert.equal(cleanName('  Week\n boodschappen  '), 'Week boodschappen')
  assert.equal(cleanName(null), '')
  assert.equal(cleanName('x'.repeat(100)).length, MAX_NAME)
})

test('save a new list, then overwrite it by name', () => {
  const first = saveList(emptyStore(), 'Week', 'melk\nbrood', 1000)
  assert.equal(first.error, undefined)
  assert.equal(first.store.active, first.id)
  assert.deepEqual(first.store.lists, [{ id: first.id, name: 'Week', text: 'melk\nbrood', updated: 1000 }])

  const again = saveList(first.store, ' week ', 'kaas', 2000)
  assert.equal(again.id, first.id)
  assert.equal(again.store.lists.length, 1)
  assert.equal(again.store.lists[0].text, 'kaas')
  assert.equal(again.store.lists[0].name, 'week')
  assert.equal(again.store.lists[0].updated, 2000)
  // The old store is not changed.
  assert.equal(first.store.lists[0].text, 'melk\nbrood')
})

test('save refuses an empty name, an empty list and a full store', () => {
  const store = emptyStore()
  assert.equal(saveList(store, '  ', 'melk').error, 'name')
  assert.equal(saveList(store, 'Week', ' \n ').error, 'text')
  let full = store
  for (let i = 0; i < MAX_LISTS; i += 1) full = saveList(full, `L${i}`, 'melk', i).store
  assert.equal(full.lists.length, MAX_LISTS)
  assert.equal(saveList(full, 'one more', 'melk').error, 'full')
  // Overwriting an existing name still works when full.
  assert.equal(saveList(full, 'L3', 'kaas').error, undefined)
})

test('two saves in the same millisecond get different ids', () => {
  const a = saveList(emptyStore(), 'A', 'melk', 5)
  const b = saveList(a.store, 'B', 'kaas', 5)
  assert.notEqual(a.id, b.id)
})

test('rename: free name works, a taken name or empty name does not', () => {
  let { store, id } = saveList(emptyStore(), 'Week', 'melk', 1)
  const other = saveList(store, 'Feest', 'chips', 2)
  store = other.store
  assert.equal(renameList(store, id, 'Feest').error, 'taken')
  assert.equal(renameList(store, id, 'FEEST').error, 'taken')
  assert.equal(renameList(store, id, ' ').error, 'name')
  assert.equal(renameList(store, 'nope', 'X').error, 'missing')
  // Same list, other case: allowed.
  assert.equal(renameList(store, id, 'WEEK').store.lists[0].name, 'WEEK')
  const renamed = renameList(store, id, 'Zaterdag').store
  assert.equal(findByName(renamed, 'zaterdag').id, id)
  assert.equal(renamed.active, store.active)
})

test('delete clears active only when the active list goes', () => {
  const a = saveList(emptyStore(), 'A', 'melk', 1)
  const b = saveList(a.store, 'B', 'kaas', 2) // B is active
  assert.equal(deleteList(b.store, a.id).active, b.id)
  const gone = deleteList(b.store, b.id)
  assert.equal(gone.active, null)
  assert.deepEqual(gone.lists.map((l) => l.name), ['A'])
})

test('parse keeps good lists and drops bad data', () => {
  assert.deepEqual(parseStore(null), emptyStore())
  assert.deepEqual(parseStore('not json'), emptyStore())
  assert.deepEqual(parseStore('{"lists":5}'), emptyStore())
  const raw = JSON.stringify({
    active: 'b',
    lists: [
      { id: 'a', name: ' Week ', text: 'melk', updated: 3 },
      { id: 'b', name: '', text: 'no name' },
      { id: 'c', name: 'week', text: 'same name again' },
      { name: 'no id', text: 'x' },
      { id: 'd', name: 'Feest', text: 7 },
    ],
  })
  const store = parseStore(raw)
  assert.deepEqual(store.lists, [
    { id: 'a', name: 'Week', text: 'melk', updated: 3 },
    { id: 'd', name: 'Feest', text: '7', updated: 0 },
  ])
  assert.equal(store.active, null) // 'b' was dropped
  const round = parseStore(serializeStore(setActive(store, 'd')))
  assert.equal(round.active, 'd')
})

test('sorting, counting, changes and default names', () => {
  let store = saveList(emptyStore(), 'Oud', 'a', 1).store
  store = saveList(store, 'Nieuw', 'b', 9).store
  assert.deepEqual(sortedLists(store).map((l) => l.name), ['Nieuw', 'Oud'])
  assert.equal(countItems('2 x melk\n\n  \nbrood\n'), 2)
  const id = findByName(store, 'Oud').id
  assert.equal(isChanged(store, id, ' a \n'), false)
  assert.equal(isChanged(store, id, 'a\nb'), true)
  assert.equal(isChanged(store, 'missing', 'x'), false)
  assert.equal(setActive(store, 'missing').active, null)
  const label = (n) => `Lijst ${n}`
  assert.equal(defaultName(store, label), 'Lijst 3')
  store = saveList(store, 'Lijst 3', 'c', 10).store
  assert.equal(defaultName(store, label), 'Lijst 4')
})
