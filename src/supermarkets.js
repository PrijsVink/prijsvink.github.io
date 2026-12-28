// Shops shown on the site. The logo class is `${id}_logo` in
// components/ProductSearch.module.css.
export const supermarkets = [
  // Albert Heijn is hidden: AH blocks crawling, so its prices are stale.
  // { id: 'ah_nl', name: 'Albert Heijn' },
  // kind: 'supermarket', 'drugstore' (care, health, household) or 'webshop'
  // (web shop prices, plus shipping); the shop picker selects a kind at once.
  { id: 'jm_nl', name: 'Jumbo', kind: 'supermarket' },
  { id: 'lidl_nl', name: 'Lidl', kind: 'supermarket' },
  { id: 'aldi_nl', name: 'Aldi', kind: 'supermarket' },
  { id: 'dekamarkt_nl', name: 'DekaMarkt', kind: 'supermarket' },
  { id: 'hoogvliet_nl', name: 'Hoogvliet', kind: 'supermarket' },
  { id: 'dirk_nl', name: 'Dirk', kind: 'supermarket' },
  { id: 'spar_nl', name: 'SPAR', kind: 'supermarket' },
  { id: 'vomar_nl', name: 'Vomar', kind: 'supermarket' },
  { id: 'poiesz_nl', name: 'Poiesz', kind: 'supermarket' },
  // Amazing Oriental: Asian supermarket web shop.
  { id: 'oriental_nl', name: 'Amazing Oriental', kind: 'webshop' },
  { id: 'da_nl', name: 'DA', kind: 'drugstore' },
  // drogisterij.net: a drugstore, but a web shop.
  { id: 'drogisterijnet_nl', name: 'Drogisterij.net', kind: 'drugstore', webshop: true },
]

/** Shop ids of one kind ('supermarket', 'drugstore', 'webshop'). */
export const shopsOfKind = (kind) =>
  supermarkets.filter((store) => store.kind === kind || (kind === 'webshop' && store.webshop)).map((store) => store.id)

export const supermarketMap = Object.fromEntries(
  supermarkets.map((store) => [store.id, store.name]),
)

// VITE_API_BASE=http://localhost:3000/api/v1 npm run dev, to test a local API.
export const API_BASE = import.meta.env?.VITE_API_BASE ?? 'https://api.prijsvink.xyz/api/v1'
