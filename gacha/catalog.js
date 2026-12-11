/* Public, read-only archive data. Real records will be imported in the next phase.
   Card: {id, name, stars: 1..6, season: integer >= 3, image: '/gacha/assets/cards/...', description}
   Collector: {id, name, season: integer >= 3, total, unique, completion: 0..100}
   Never store credentials or private user data in this file. */
window.CHERRY_GACHA = { seasons: [3], cards: [], collectors: [] };
