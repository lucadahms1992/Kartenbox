// Baut aus den Katalog-Tabellen (Supabase bzw. CSV-Dateien in `catalog/`) die Kartenliste der App.
// Wird von der App und vom Import-Skript genutzt, damit beide dieselben Karten-IDs erzeugen.
//
// Pools sind die Teil-Checklisten eines Sets: das Base-Set, jedes Insert-Set, Autogramm-Serien.
// Jede Pool-Karte existiert zusätzlich in jeder Parallele ihres Pools. IDs:
//   Karte:      <id aus cards.csv>                 z. B. tcb2526-5, insert-ultrabeam-3
//   Parallele:  <Karten-ID>-<Stufe>                z. B. tcb2526-5-goldrefractor
//   Exemplar:   <Vorlage>-<Seriennummer>[-auto]    z. B. tcb2526-5-goldrefractor-12-auto

export const tierSlug = (name) => name.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();

export const poolKey = (setId, pool) => `${setId}|${pool}`;

export function makeParallel(card, tier, rarity = tier.name) {
  return {
    ...card,
    id: `${card.id}-${tierSlug(tier.name)}`,
    rarity,
    // 1/1 steht fest; unnummerierte Parallelen behalten die Checklisten-Nummer;
    // bei nummerierten ist die gezogene Seriennummer zunächst offen ("?").
    num: tier.print === 1 ? 1 : tier.numbered ? null : (card.baseNum ?? card.num),
    baseNum: card.baseNum ?? card.num,
    print: tier.print,
  };
}

function cardRarity(pool) {
  if (pool.kind === 'base') return 'Base';
  if (pool.kind === 'autograph') return 'Autograph';
  return pool.pool;
}

export function buildCatalogue({ sets, pools, parallels, cards }) {
  const errors = [];
  const setsById = Object.fromEntries(sets.map((s) => [s.id, s]));
  const poolsByKey = {};

  [...pools].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)).forEach((p) => {
    if (!setsById[p.set_id]) errors.push(`Pool "${p.pool}": unbekanntes Set ${p.set_id}`);
    poolsByKey[poolKey(p.set_id, p.pool)] = {
      setId: p.set_id, pool: p.pool, kind: p.kind, basePrint: p.base_print ?? null, tiers: [], cards: [],
    };
  });

  [...parallels].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)).forEach((t) => {
    const pool = poolsByKey[poolKey(t.set_id, t.pool)];
    if (!pool) { errors.push(`Parallele "${t.name}": unbekannter Pool ${t.set_id}/${t.pool}`); return; }
    const print = t.print ?? null;
    pool.tiers.push({ name: t.name, print, numbered: t.numbered ?? print != null });
  });

  const catalogue = [];
  [...cards].sort((a, b) => (a.num ?? 0) - (b.num ?? 0)).forEach((c) => {
    const pool = poolsByKey[poolKey(c.set_id, c.pool)];
    if (!pool) { errors.push(`Karte ${c.id}: unbekannter Pool ${c.set_id}/${c.pool}`); return; }
    const card = {
      id: c.id, player: c.player, club: c.club || '', pos: '', season: setsById[c.set_id]?.year || '',
      setId: c.set_id, pool: pool.pool, rarity: cardRarity(pool),
      num: c.num, print: null, auto: !!c.auto, rookie: !!c.rookie,
    };
    // Nummerierte Pool-Karten: 1/1 steht fest, sonst ist die Seriennummer offen
    if (pool.basePrint === 1) Object.assign(card, { num: 1, baseNum: c.num, print: 1 });
    else if (pool.basePrint > 1) Object.assign(card, { num: null, baseNum: c.num, print: pool.basePrint });
    pool.cards.push(card);
    catalogue.push(card);
    pool.tiers.forEach((tier) => {
      const rarity = pool.kind === 'base' ? tier.name : `${card.rarity} ${tier.name}`;
      catalogue.push(makeParallel(card, tier, rarity));
    });
  });

  const seen = new Set();
  catalogue.forEach((c) => {
    if (seen.has(c.id)) errors.push(`Doppelte Karten-ID: ${c.id}`);
    seen.add(c.id);
  });

  // Filter-Reihenfolge: Base, Base-Parallelen (Wave/Lava je als eine Familie), Autogramme, Inserts
  const poolList = Object.values(poolsByKey);
  const baseTiers = poolList.filter((p) => p.kind === 'base').flatMap((p) => p.tiers);
  const tierFamily = (name) => (/ Wave Refractor$/.test(name) ? 'Wave Refractor' : / Lava Refractor$/.test(name) ? 'Lava Refractor' : name);
  const insertNames = [...new Set(poolList.filter((p) => p.kind === 'insert').map((p) => p.pool))];
  const rarityOrder = [...new Set([
    'Base',
    ...baseTiers.map((t) => tierFamily(t.name)),
    ...(poolList.some((p) => p.kind === 'autograph') ? ['Autograph'] : []),
    ...insertNames,
  ])];
  const fixedPrintRuns = {};
  baseTiers.forEach((t) => { if (t.print != null && !(t.name in fixedPrintRuns)) fixedPrintRuns[t.name] = t.print; });

  return {
    sets: [...sets].sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)),
    catalogue,
    templatesById: new Map(catalogue.map((c) => [c.id, c])),
    pools: poolsByKey,
    rarityOrder,
    fixedPrintRuns,
    insertNames,
    errors,
  };
}
