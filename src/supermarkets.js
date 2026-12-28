// Shops shown on the site. The logo class is `${id}_logo` in
// components/ProductSearch.module.css.
export const supermarkets = [
  // Albert Heijn is hidden: AH blocks crawling, so its prices are stale.
  // { id: 'ah_nl', name: 'Albert Heijn' },
  { id: 'jm_nl', name: 'Jumbo' },
  { id: 'lidl_nl', name: 'Lidl' },
  { id: 'aldi_nl', name: 'Aldi' },
  { id: 'dekamarkt_nl', name: 'DekaMarkt' },
  { id: 'hoogvliet_nl', name: 'Hoogvliet' },
  { id: 'dirk_nl', name: 'Dirk' },
  { id: 'spar_nl', name: 'SPAR' },
  { id: 'vomar_nl', name: 'Vomar' },
  { id: 'poiesz_nl', name: 'Poiesz' },
  // Web shop (Amazing Oriental): web shop prices, plus shipping.
  { id: 'oriental_nl', name: 'Amazing Oriental' },
  // Drugstore (drogisterij): care, health and household products.
  { id: 'da_nl', name: 'DA' },
  // Web shop (drogisterij.net): web shop prices, plus shipping.
  { id: 'drogisterijnet_nl', name: 'Drogisterij.net' },
]

export const supermarketMap = Object.fromEntries(
  supermarkets.map((store) => [store.id, store.name]),
)

// VITE_API_BASE=http://localhost:3000/api/v1 npm run dev, to test a local API.
export const API_BASE = import.meta.env?.VITE_API_BASE ?? 'https://api.prijsvink.xyz/api/v1'
