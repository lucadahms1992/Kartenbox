// Liest den Katalog aus `catalog/` und schreibt ihn in die Supabase-Tabellen (siehe supabase/catalog.sql).
//
//   node scripts/import-catalog.mjs --dry-run   nur prüfen, nichts schreiben
//   node scripts/import-catalog.mjs             prüfen und in Supabase schreiben
//   node scripts/import-catalog.mjs --sql       SQL zum Einfügen in den Supabase-SQL-Editor ausgeben
//                                               (Alternative ohne service_role-Schlüssel)
//
// Zum Schreiben braucht es SUPABASE_SERVICE_ROLE_KEY in `.env.local` (Supabase → Project Settings →
// API → service_role). Dieser Schlüssel darf nie ins Repo oder in eine NEXT_PUBLIC_-Variable.
//
// Aufbau von `catalog/`:
//   sets.csv                 id,name,manufacturer,year
//   <set-id>/pools.csv       pool,kind,base_print       kind: base | insert | autograph
//   <set-id>/parallels.csv   pool,name,print,numbered   print leer = ohne Auflage; numbered: ja/nein
//   <set-id>/cards.csv       id,pool,num,player,club,rookie,auto   id leer = wird erzeugt

import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { buildCatalogue, tierSlug } from '../lib/catalog.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const catalogDir = path.join(root, 'catalog');
const dryRun = process.argv.includes('--dry-run');
const sqlOut = process.argv.includes('--sql');
// Bei --sql geht das SQL auf stdout, alle Meldungen auf stderr
const log = sqlOut ? console.error : console.log;

function parseCsv(file) {
  const text = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
  // Deutsches Excel speichert CSV mit Semikolon
  const firstLine = text.split(/\r?\n/)[0];
  const sep = firstLine.includes(';') && !firstLine.includes(',') ? ';' : ',';
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((v) => v.trim() !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((v) => v.trim() !== '')) rows.push(row);
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
}

const int = (v) => (v === '' ? null : Number(v));
const yes = (v) => ['ja', 'yes', 'true', '1', 'x'].includes(v.toLowerCase());

const sets = parseCsv(path.join(catalogDir, 'sets.csv')).map((s, i) => ({ ...s, sort: i }));
const pools = [];
const parallels = [];
const cards = [];

for (const set of sets) {
  const dir = path.join(catalogDir, set.id);
  if (!fs.existsSync(dir)) continue;
  parseCsv(path.join(dir, 'pools.csv')).forEach((p, i) => {
    pools.push({ set_id: set.id, pool: p.pool, kind: p.kind, base_print: int(p.base_print), sort: i });
  });
  if (fs.existsSync(path.join(dir, 'parallels.csv'))) {
    parseCsv(path.join(dir, 'parallels.csv')).forEach((t, i) => {
      const print = int(t.print);
      parallels.push({
        set_id: set.id, pool: t.pool, name: t.name, print,
        numbered: t.numbered === '' ? print != null : yes(t.numbered), sort: i,
      });
    });
  }
  parseCsv(path.join(dir, 'cards.csv')).forEach((c) => {
    cards.push({
      id: c.id || `${set.id}-${tierSlug(c.pool)}-${c.num}`,
      set_id: set.id, pool: c.pool, num: int(c.num), player: c.player, club: c.club,
      rookie: yes(c.rookie), auto: yes(c.auto),
    });
  });
}

const kinds = ['base', 'insert', 'autograph'];
const errors = [];
pools.forEach((p) => { if (!kinds.includes(p.kind)) errors.push(`Pool "${p.pool}": kind muss ${kinds.join('/')} sein`); });
cards.forEach((c) => {
  if (!c.player) errors.push(`Karte ${c.id}: Spieler fehlt`);
  if (c.num == null || Number.isNaN(c.num)) errors.push(`Karte ${c.id}: Nummer fehlt`);
});

const built = buildCatalogue({ sets, pools, parallels, cards });
errors.push(...built.errors);

log(`${sets.length} Sets, ${pools.length} Pools, ${parallels.length} Parallelen, ${cards.length} Karten`);
log(`→ ${built.catalogue.length} Katalogeinträge in der App`);
if (errors.length) {
  console.error(`\n${errors.length} Fehler:\n- ${errors.slice(0, 30).join('\n- ')}`);
  process.exit(1);
}
if (sqlOut) {
  const lit = (v) => (v == null ? 'null' : typeof v === 'boolean' || typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
  const insert = (table, rows, conflict) => {
    if (!rows.length) return '';
    const cols = Object.keys(rows[0]);
    const updates = cols.filter((c) => !conflict.includes(c)).map((c) => `${c} = excluded.${c}`).join(', ');
    return `insert into ${table} (${cols.join(', ')}) values\n`
      + rows.map((r) => `(${cols.map((c) => lit(r[c])).join(', ')})`).join(',\n')
      + `\non conflict (${conflict.join(', ')}) do update set ${updates};\n\n`;
  };
  process.stdout.write(
    '-- Erzeugt von scripts/import-catalog.mjs --sql\n\n'
    + insert('catalog_sets', sets, ['id'])
    + insert('catalog_pools', pools, ['set_id', 'pool'])
    + insert('catalog_parallels', parallels, ['set_id', 'pool', 'name'])
    + insert('catalog_cards', cards, ['id'])
  );
  process.exit(0);
}
if (dryRun) {
  console.log('Prüfung ok (--dry-run, nichts geschrieben).');
  process.exit(0);
}

const env = Object.fromEntries(
  fs.readFileSync(path.join(root, '.env.local'), 'utf8').split('\n')
    .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)).filter(Boolean)
    .map(([, k, v]) => [k, v.replace(/^["']|["']$/g, '')])
);
if (!env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error('SUPABASE_SERVICE_ROLE_KEY fehlt in .env.local.');
  process.exit(1);
}
const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

async function upsert(table, rows, onConflict) {
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await supabase.from(table).upsert(rows.slice(i, i + 500), { onConflict });
    if (error) throw new Error(`${table}: ${error.message}`);
  }
  console.log(`✓ ${table}: ${rows.length}`);
}

await upsert('catalog_sets', sets, 'id');
await upsert('catalog_pools', pools, 'set_id,pool');
await upsert('catalog_parallels', parallels, 'set_id,pool,name');
await upsert('catalog_cards', cards, 'id');
console.log('Import fertig.');
