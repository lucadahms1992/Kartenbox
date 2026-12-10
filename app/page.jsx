'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { supabase } from '../lib/supabaseClient';
import { buildCatalogue, poolKey, tierSlug } from '../lib/catalog.mjs';
import { Search, Plus, Users, X, Trash2, ChevronLeft, Sparkles, LayoutGrid, ShieldCheck, Lock, Camera, MapPin, User, LogOut, Mail, KeyRound, Star } from 'lucide-react';

const C = {
  bg: '#F1E7C6',
  surface: '#FBF3DC',
  surfaceLight: '#FFFCF2',
  ink: '#1C1A15',
  muted: '#8C7F5E',
  red: '#E4032E',
  blue: '#0056A4',
  green: '#0C8A46',
  gold: '#C9A227',
  border: '#DFC98D',
  danger: '#C1272D',
};

const CLUBS = {
  'FC Augsburg': { p: '#BA3733', s: '#046A38' },
  '1. FC Union Berlin': { p: '#EB1923', s: '#FFD100' },
  'SV Werder Bremen': { p: '#1D9053', s: '#FFFFFF' },
  'Borussia Dortmund': { p: '#FDE100', s: '#000000' },
  'Eintracht Frankfurt': { p: '#E1000F', s: '#000000' },
  'SC Freiburg': { p: '#E2001A', s: '#000000' },
  'Hamburger SV': { p: '#0A2240', s: '#FFFFFF' },
  '1. FC Heidenheim': { p: '#E2001A', s: '#004B93' },
  'TSG 1899 Hoffenheim': { p: '#1961B5', s: '#FFFFFF' },
  '1. FC Köln': { p: '#ED1C24', s: '#FFFFFF' },
  'RB Leipzig': { p: '#DD0741', s: '#FFFFFF' },
  'Bayer 04 Leverkusen': { p: '#E32221', s: '#000000' },
  '1. FSV Mainz 05': { p: '#C3141E', s: '#FFFFFF' },
  'Borussia Mönchengladbach': { p: '#00A651', s: '#000000' },
  'FC Bayern München': { p: '#DC052D', s: '#0A2240' },
  'FC St. Pauli': { p: '#603017', s: '#FFFFFF' },
  'VfB Stuttgart': { p: '#E30613', s: '#FFFFFF' },
  'VfL Wolfsburg': { p: '#65B32E', s: '#FFFFFF' },
  'SpVgg Greuther Fürth': { p: '#00612E', s: '#FFFFFF' },
  'FC Schalke 04': { p: '#004D9D', s: '#FFFFFF' },
  '1. FC Kaiserslautern': { p: '#DD0000', s: '#FFFFFF' },
};

// Farbe je Parallel-Familie fürs Karten-Rahmen-Styling — orientiert an der echten Refractor-Farbe.
const PARALLEL_COLORS = {
  'Aqua Refractor': '#3FBFBF',
  'Blue Refractor': '#0056A4',
  'Green Refractor': '#0C8A46',
  'Purple Refractor': '#7B3FA0',
  'ToppsFractor': '#8A8F98',
  'Gold Refractor': '#C9A227',
  'White Refractor': '#D9D4C7',
  'Orange Refractor': '#E2711D',
  'Black Refractor': '#1C1A15',
  'Red Refractor': '#C1272D',
};

// Der Katalog (Sets, Karten, Parallelen) liegt in Supabase und wird aus den CSV-Dateien in
// `catalog/` importiert (scripts/import-catalog.mjs). Beim Start wird er einmal geladen.
// CAT enthält die unveränderten Vorlagen, CATALOGUE eine Kopie, die danach noch um
// Nutzerkarten und gezogene Exemplare wächst.
let CAT = buildCatalogue({ sets: [], pools: [], parallels: [], cards: [] });
const CATALOGUE = [];

// Aktuelles Hauptset (Topps Chrome Bundesliga 25/26) als Vorauswahl in den Formularen
const DEFAULT_SET_ID = 's1';

async function fetchAll(table, orderColumns) {
  const rows = [];
  for (let from = 0; ; from += 1000) {
    let query = supabase.from(table).select('*');
    orderColumns.forEach((col) => { query = query.order(col); });
    const { data, error } = await query.range(from, from + 999);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

// Nur einmal laden: ein zweiter Ladevorgang würde bereits ergänzte Nutzerkarten wieder verwerfen
// (React ruft Effekte im Entwicklungsmodus doppelt auf).
let cataloguePromise = null;
function loadCatalogue() {
  cataloguePromise ||= (async () => {
    const [sets, pools, parallels, cards] = await Promise.all([
      fetchAll('catalog_sets', ['id']),
      fetchAll('catalog_pools', ['set_id', 'pool']),
      fetchAll('catalog_parallels', ['set_id', 'pool', 'name']),
      fetchAll('catalog_cards', ['id']),
    ]);
    CAT = buildCatalogue({ sets, pools, parallels, cards });
    if (CAT.errors.length) console.warn('Katalog-Fehler:', CAT.errors);
    CATALOGUE.splice(0, CATALOGUE.length, ...CAT.catalogue.map((c) => ({ ...c })));
  })().catch((e) => { cataloguePromise = null; throw e; });
  return cataloguePromise;
}

const setById = (id) => CAT.sets.find((s) => s.id === id);

// Demo-Modus nur lokal (`npm run dev`): kein Login nötig, Sammlung = MY_OWNED, nichts wird in
// Supabase gespeichert. Abschalten mit NEXT_PUBLIC_DEMO_MODE=false in `.env.local`.
const DEMO_MODE = process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_DEMO_MODE !== 'false';

// Karten aus Checkliste/Massenupload stehen nicht fest im Katalog, sondern werden aus ihrer ID
// rekonstruiert: `<Vorlage>[-<Seriennummer>][-auto]`, z. B. `tcb2526-5-goldrefractor-12-auto`.
// So tauchen sie nach dem Neuladen wieder in der Sammlung auf.
function resolveCatalogueEntry(id) {
  const existing = CATALOGUE.find((c) => c.id === id);
  if (existing) return existing;
  const auto = id.endsWith('-auto');
  const rest = auto ? id.slice(0, -'-auto'.length) : id;
  let template = CAT.templatesById.get(rest);
  let num = null;
  if (!template) {
    const m = rest.match(/^(.*)-(\d+)$/);
    if (!m) return null;
    template = CAT.templatesById.get(m[1]);
    num = Number(m[2]);
    if (!template || template.print == null || num > template.print) return null;
  }
  const entry = { ...template, id, auto: auto || template.auto, num: num ?? template.num };
  CATALOGUE.push(entry);
  return entry;
}

const MY_OWNED = [
  { id: 'tcb2526-84-goldrefractor-12', cond: 'PSA 10', price: 45, estValue: 68, sellPrice: 60, isPublic: true, isFavorite: true },
  { id: 'tcb2526-82-superfractor-1', cond: 'PSA 9', price: 38, estValue: 210, sellPrice: null, isPublic: true, isFavorite: true },
  { id: 'tcb2526-18-redrefractor-2', cond: 'Roh / ungeprüft', price: 6, estValue: 9, sellPrice: null, isPublic: true },
  { id: 'tcb2526-59-greenrefractor-34', cond: 'PSA 9', price: 12, estValue: 15, sellPrice: 20, isPublic: true },
  { id: 'tcb2526-81-orangerefractor-11', cond: 'Roh / ungeprüft', price: 5, estValue: 6, sellPrice: null, isPublic: true },
  { id: 'tcb2526-81-orangerefractor-20', cond: 'PSA 8', price: 7, estValue: 8, sellPrice: null, isPublic: true },
  { id: 'tcb2526-81-orangerefractor-11-auto', cond: 'PSA 9', price: 65, estValue: 95, sellPrice: null, isPublic: true },
  { id: 'tcb2526-101-orangerefractor-2-auto', cond: 'Roh / ungeprüft', price: 0, estValue: 0, sellPrice: null, isPublic: true },
  { id: 'tcb2526-96-purplerefractor-41', cond: 'Roh / ungeprüft', price: 3, estValue: 3, sellPrice: null, isPublic: true },
  { id: 'hk-auto-1', cond: 'PSA 10', price: 890, estValue: 1450, sellPrice: null, isPublic: false },
];

const OTHERS = [
  { id: 'u1', name: 'Fabian K.', club: 'Borussia Dortmund', city: 'Dortmund', owned: ['tcb2526-16', 'tcb2526-17', 'tcb2526-19', 'tcb2526-20', 'tcb2526-21', 'hk-auto-3'] },
  { id: 'u2', name: 'Sina M.', club: 'FC Bayern München', city: 'Schweinfurt', owned: ['tcb2526-79', 'tcb2526-80', 'tcb2526-81', 'tcb2526-83', 'hk-auto-12'] },
  { id: 'u3', name: 'Timo R.', club: 'RB Leipzig', city: 'Leipzig', owned: ['tcb2526-55', 'tcb2526-57', 'tcb2526-58', 'tcb2526-60', 'tcb2526-61', 'hk-auto-25'] },
  { id: 'u4', name: 'Jonas P.', club: 'FC Bayern München', city: 'Würzburg', owned: ['tcb2526-79', 'tcb2526-80', 'tcb2526-83', 'tcb2526-84', 'hk-auto-7'] },
  { id: 'u5', name: 'Miriam T.', club: 'Eintracht Frankfurt', city: 'Frankfurt am Main', owned: ['tcb2526-23', 'tcb2526-24', 'tcb2526-27', 'tcb2526-28', 'tcb2526-25'] },
];

// Formatiert Seriennummer/Auflage null-sicher — frisch generierte Parallelen kennen ihre
// gezogene Nummer noch nicht ("?"), bis der Nutzer sie beim Hinzufügen einträgt.
function formatSerial(entry) {
  const numPart = entry.num != null ? `#${String(entry.num).padStart(3, '0')}` : '#?';
  const printPart = entry.print != null ? `/${entry.print}` : '';
  return numPart + printPart;
}

function rarityStyle(rarity, auto) {
  if (auto || rarity.includes('SuperFractor') || rarity === 'FrozenFractor') {
    return { border: `2px solid ${C.gold}`, glow: true };
  }
  const family = Object.keys(PARALLEL_COLORS).find((key) => rarity.startsWith(key) || rarity.endsWith(` ${key}`));
  if (family) return { border: `1.5px solid ${PARALLEL_COLORS[family]}`, glow: false };
  if (rarity.includes('Wave')) return { border: `1.5px solid ${C.blue}`, glow: false };
  if (rarity.includes('Lava')) return { border: `1.5px solid #B8321E`, glow: false };
  if (CAT.insertNames.some((s) => rarity.startsWith(s))) {
    return { border: `1.5px dashed ${C.blue}`, glow: false };
  }
  return { border: `1.5px solid rgba(28,26,21,0.3)`, glow: false };
}

function stickerTilt(id) {
  // deterministic pseudo-random tilt so stickers look hand-placed, not uniform
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 997;
  return (h % 5) - 2; // -2deg .. 2deg
}

function Card({ entry, owned, onClick, photo }) {
  const club = CLUBS[entry.club] || { p: C.gold, s: C.ink };
  const rs = rarityStyle(entry.rarity, entry.auto);
  const tilt = stickerTilt(entry.id);
  return (
    <button
      onClick={onClick}
      className="group relative flex flex-col text-left rounded-md overflow-hidden transition-transform duration-200 hover:-translate-y-1 hover:rotate-0"
      style={{
        background: C.surface,
        border: rs.border,
        aspectRatio: '5/7',
        width: '100%',
        transform: `rotate(${tilt}deg)`,
        boxShadow: '2px 3px 6px rgba(28,26,21,0.25)',
      }}
    >
      {photo && (
        <img src={photo} alt={entry.player} className="absolute inset-0 w-full h-full object-cover" />
      )}
      {/* peeled corner */}
      <div
        className="absolute bottom-0 right-0 pointer-events-none"
        style={{
          width: 0,
          height: 0,
          borderStyle: 'solid',
          borderWidth: '0 0 14px 14px',
          borderColor: `transparent transparent ${C.bg} transparent`,
          filter: 'drop-shadow(-1px -1px 1px rgba(28,26,21,0.3))',
        }}
      />
      {rs.glow && (
        <div
          className="pointer-events-none absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300"
          style={{
            background: `linear-gradient(115deg, transparent 30%, rgba(255,255,255,0.7) 45%, rgba(255,255,255,0.95) 50%, rgba(255,255,255,0.7) 55%, transparent 70%)`,
            backgroundSize: '250% 250%',
            animation: 'shimmer 1.8s ease-in-out infinite',
          }}
        />
      )}
      {!photo && (
        <>
          <div style={{ height: '8px', background: `linear-gradient(90deg, ${club.p}, ${club.s})` }} />
          <div className="flex-1 flex flex-col items-center justify-center px-2 gap-1">
            <div
              className="w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold"
              style={{ background: club.s, color: '#fff', border: `2px solid ${club.p}` }}
            >
              {(() => { const parts = entry.player.split(' '); return parts[parts.length - 1]?.[0] || 'X'; })()}
            </div>
            <div className="text-center leading-tight" style={{ color: C.ink, fontFamily: 'Bungee, sans-serif', fontSize: '12px', letterSpacing: '0.2px' }}>
              {entry.player}
            </div>
            <div className="text-[10px]" style={{ color: C.muted, fontFamily: 'Inter, sans-serif' }}>{entry.pos || entry.club.split(' ').slice(-1)[0]} · {entry.season}</div>
          </div>
        </>
      )}
      {owned && owned.isPublic === false && (
        <div
          className="absolute top-2 left-2 w-4 h-4 rounded-full flex items-center justify-center"
          style={{ background: C.ink, color: '#FFFCF2' }}
        >
          <Lock size={9} />
        </div>
      )}
      {owned && owned.isFavorite && (
        <div
          className="absolute bottom-9 left-2 w-5 h-5 rounded-full flex items-center justify-center"
          style={{ background: C.gold, border: `1px solid ${C.ink}` }}
        >
          <Star size={11} color={C.ink} fill={C.ink} />
        </div>
      )}
      {entry.auto && (
        <div
          className="absolute top-2 right-2 px-1.5 py-0.5 rounded"
          style={{ background: C.red, color: '#FFFCF2', fontFamily: 'Bungee, sans-serif', fontSize: '7px', letterSpacing: '0.5px' }}
        >
          AUTO
        </div>
      )}
      {entry.rookie && !entry.auto && (
        <div
          className="absolute top-2 right-2 px-1.5 py-0.5 rounded"
          style={{ background: C.blue, color: '#FFFCF2', fontFamily: 'Bungee, sans-serif', fontSize: '7px', letterSpacing: '0.5px' }}
        >
          RC
        </div>
      )}
      {!photo && (
        <div className="text-center px-2" style={{ color: C.muted, fontFamily: 'Inter, sans-serif', fontSize: '9px' }}>
          {setById(entry.setId)?.name}
        </div>
      )}
      <div
        className="flex items-center justify-between px-2 py-1"
        style={
          photo
            ? { background: 'linear-gradient(to top, rgba(11,10,8,0.85), rgba(11,10,8,0.15))', fontFamily: '"IBM Plex Mono", monospace', fontSize: '10px', color: '#FFFCF2' }
            : { background: 'rgba(28,26,21,0.08)', fontFamily: '"IBM Plex Mono", monospace', fontSize: '10px', color: C.muted }
        }
      >
        <span>{formatSerial(entry)}</span>
        {owned && owned.price != null && <span style={{ color: C.gold }}>€{owned.price}</span>}
      </div>
    </button>
  );
}

function EmptySlot() {
  return (
    <div
      className="flex items-center justify-center rounded-md"
      style={{
        border: `2px dashed ${C.border}`,
        background: 'repeating-linear-gradient(135deg, rgba(28,26,21,0.03) 0px, rgba(28,26,21,0.03) 6px, transparent 6px, transparent 12px)',
        aspectRatio: '5/7',
        color: C.muted,
        fontFamily: 'Bungee, sans-serif',
        fontSize: '9px',
        letterSpacing: '0.5px',
      }}
    >
      FEHLT
    </div>
  );
}

function BinderPages({ entries, ownedMap, onCardClick, photos = {} }) {
  const pages = [];
  for (let i = 0; i < entries.length; i += 9) pages.push(entries.slice(i, i + 9));
  if (pages.length === 0) pages.push([]);
  return (
    <div className="flex flex-col gap-8">
      {pages.map((page, pi) => (
        <div
          key={pi}
          className="rounded-sm p-4"
          style={{ background: C.surface, border: `1px solid ${C.border}`, boxShadow: '0 4px 10px rgba(28,26,21,0.12)' }}
        >
          <div
            className="flex items-center justify-between mb-4 px-3 py-1.5 rounded-sm"
            style={{
              background: `radial-gradient(rgba(28,26,21,0.14) 1px, transparent 1.4px)`,
              backgroundSize: '7px 7px',
              backgroundColor: C.bg,
              border: `1px solid ${C.border}`,
            }}
          >
            <span style={{ fontFamily: 'Bungee, sans-serif', color: C.ink, fontSize: '12px', letterSpacing: '1px' }}>SEITE {pi + 1}</span>
            <span style={{ fontFamily: '"IBM Plex Mono", monospace', color: C.muted, fontSize: '11px' }}>{page.length}/9</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
            {(() => {
              const slots = [...page];
              while (slots.length < 9) slots.push(null);
              return slots.map((entry, idx) =>
                entry ? (
                  <Card key={entry.id} entry={entry} owned={ownedMap[entry.id]} onClick={() => onCardClick(entry)} photo={photos[entry.id]?.front} />
                ) : (
                  <EmptySlot key={idx} />
                )
              );
            })()}
          </div>
        </div>
      ))}
    </div>
  );
}

const ACCENTS = ['#E4032E', '#0056A4', '#C9A227', '#8C7F5E'];

function StatPill({ label, value, index = 0, delta, isPrivate }) {
  return (
    <div className="relative overflow-hidden flex flex-col items-start px-4 py-2 rounded-sm" style={{ background: C.surfaceLight, border: `1px solid ${C.border}` }}>
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '4px', background: ACCENTS[index % ACCENTS.length] }} />
      <div className="flex items-center gap-1.5" style={{ marginTop: '2px' }}>
        <span style={{ fontFamily: 'Bungee, sans-serif', fontSize: '20px', color: C.ink }}>{value}</span>
        {delta != null && (
          <span style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '11px', fontWeight: 600, color: delta >= 0 ? C.green : C.danger }}>
            {delta >= 0 ? '+' : ''}{delta}%
          </span>
        )}
      </div>
      <div className="flex items-center gap-1">
        <span style={{ fontFamily: 'Inter, sans-serif', fontSize: '10px', color: C.muted, letterSpacing: '0.3px' }}>{label}</span>
        {isPrivate && <Lock size={9} color={C.muted} />}
      </div>
    </div>
  );
}

function findOwner(cardId, ownedMap, othersList) {
  if (ownedMap[cardId]) return { name: 'Du', mine: true };
  const other = othersList.find((o) => o.owned.includes(cardId));
  return other ? { name: other.name, collector: other } : null;
}

function EditionMatrix({ group, ownedMap, othersList, onViewCollector }) {
  const rep = group[0];
  const total = rep.print;
  const byNum = Object.fromEntries(group.map((c) => [c.num, c]));
  return (
    <div className="rounded-sm p-4" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
      <div className="flex items-center gap-3 mb-4">
        <div style={{ width: '56px' }}>
          <Card entry={rep} owned={null} onClick={() => {}} />
        </div>
        <div>
          <div style={{ fontFamily: 'Bungee, sans-serif', fontSize: '13px', color: C.ink }}>{rep.player}</div>
          <div style={{ fontSize: '11px', color: C.muted }}>
            {setById(rep.setId)?.name}{rep.auto ? ' · Autograph' : ''} · Auflage 1/{total} – {total}/{total}
          </div>
        </div>
      </div>
      <div className="grid grid-cols-5 gap-1.5">
        {Array.from({ length: total }, (_, i) => i + 1).map((num) => {
          const entry = byNum[num];
          const owner = entry ? findOwner(entry.id, ownedMap, othersList) : null;
          const clickable = owner && !owner.mine && owner.collector;
          return (
            <div
              key={num}
              onClick={() => clickable && onViewCollector(owner.collector)}
              className="flex flex-col items-center justify-center rounded-sm px-1 py-1.5"
              style={{
                background: owner ? (owner.mine ? C.gold : C.surfaceLight) : 'transparent',
                border: `1.5px ${owner ? 'solid' : 'dashed'} ${owner ? C.ink : C.border}`,
                cursor: clickable ? 'pointer' : 'default',
              }}
            >
              <span style={{ fontFamily: '"IBM Plex Mono", monospace', fontSize: '10px', color: C.ink }}>{num}/{total}</span>
              <span style={{ fontSize: '8px', color: C.muted, textAlign: 'center', lineHeight: 1.2 }}>{owner ? owner.name : 'unbekannt'}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function SimpleMatchRow({ entry, ownedMap, othersList, onViewCollector }) {
  const owner = findOwner(entry.id, ownedMap, othersList);
  return (
    <div className="flex items-center justify-between px-3 py-2 rounded-lg" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
      <div>
        <div style={{ color: C.ink, fontSize: '13px' }}>{entry.player} · {entry.club}</div>
        <div style={{ color: C.muted, fontSize: '11px' }}>
          {setById(entry.setId)?.name} · {formatSerial(entry)}{entry.auto ? ' · Autograph' : ''}
        </div>
      </div>
      {owner?.mine && <span style={{ color: C.gold, fontSize: '11px', fontWeight: 600 }}>In deiner Sammlung</span>}
      {owner && !owner.mine && (
        <button onClick={() => onViewCollector(owner.collector)} style={{ color: C.blue, fontSize: '11px', fontWeight: 600 }}>
          {owner.name} ansehen
        </button>
      )}
      {!owner && <span style={{ color: C.muted, fontSize: '11px' }}>Nicht erfasst</span>}
    </div>
  );
}


function ChecklistRow({ entry, checked, disabled, onToggle }) {
  const club = CLUBS[entry.club] || { p: C.gold, s: C.ink };
  return (
    <label
      className="flex items-center gap-2 px-2 py-1.5 rounded-md text-xs"
      style={{
        background: checked ? C.surfaceLight : 'transparent',
        border: `1px solid ${C.border}`,
        opacity: disabled ? 0.55 : 1,
        cursor: disabled ? 'default' : 'pointer',
      }}
    >
      <input type="checkbox" checked={checked} disabled={disabled} onChange={() => onToggle(entry)} />
      <span style={{ width: 8, height: 8, borderRadius: '50%', background: club?.p || C.muted, flexShrink: 0 }} />
      <span style={{ fontFamily: '"IBM Plex Mono", monospace', color: C.muted, width: '48px', flexShrink: 0 }}>
        {entry.print > 1 && entry.baseNum != null && entry.num != null
          ? `${entry.num}/${entry.print}`
          : `#${String(entry.baseNum ?? entry.num).padStart(3, '0')}`}
      </span>
      <span style={{ color: C.ink, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{entry.player}</span>
      {entry.auto && (
        <span className="px-1.5 py-0.5 rounded" style={{ background: C.red, color: '#FFFCF2', fontFamily: 'Bungee, sans-serif', fontSize: '8px', flexShrink: 0 }}>
          AUTO
        </span>
      )}
      {entry.rarity !== 'Base' && <span style={{ color: C.muted, fontSize: '10px', flexShrink: 0 }}>{entry.rarity}</span>}
      {disabled && <span style={{ color: C.green, fontSize: '10px', flexShrink: 0 }}>✓ besitzt du</span>}
    </label>
  );
}

function CollectorRow({ u, badge, onClick, myCity }) {
  const sameCity = myCity && u.city && u.city.toLowerCase() === myCity.toLowerCase();
  return (
    <button
      onClick={onClick}
      className="flex items-center justify-between flex-wrap gap-2 px-4 py-3 rounded-xl transition-colors hover:brightness-95 w-full"
      style={{ background: C.surface, border: `1px solid ${C.border}` }}
    >
      <div className="flex items-center gap-3 min-w-0">
        <div
          className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0"
          style={{ background: C.surfaceLight, color: C.ink, fontFamily: 'Bungee, sans-serif', fontSize: '13px', border: `1px solid ${C.border}` }}
        >
          {u.name[0]}
        </div>
        <div className="text-left min-w-0">
          <div style={{ color: C.ink, fontSize: '13px', fontWeight: 600 }}>{u.name}</div>
          <div style={{ color: C.muted, fontSize: '11px' }} className="truncate">Fan von {u.club}{u.city ? ` · ${u.city}` : ''}</div>
        </div>
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        {sameCity && (
          <span
            className="px-2 py-1 rounded-full flex items-center gap-1"
            style={{ background: C.green, color: '#FFFCF2', fontFamily: 'Bungee, sans-serif', fontSize: '9px', letterSpacing: '0.3px' }}
          >
            <MapPin size={9} /> GLEICHE STADT
          </span>
        )}
        {badge && (
          <span
            className="px-2 py-1 rounded-full"
            style={{ background: badge.color, color: '#FFFCF2', fontFamily: 'Bungee, sans-serif', fontSize: '9px', letterSpacing: '0.3px' }}
          >
            {badge.text}
          </span>
        )}
        <span style={{ fontFamily: '"IBM Plex Mono", monospace', color: C.green, fontSize: '12px' }}>{u.owned.length} Karten</span>
      </div>
    </button>
  );
}

function AuthScreen({ mode, setMode, email, setEmail, password, setPassword, error, busy, onSubmit }) {
  return (
    <div style={{ background: C.bg, minHeight: '100vh' }} className="w-full flex items-center justify-center px-4">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Bungee&family=Inter:wght@400;500;600;700&display=swap');
      `}</style>
      <div className="w-full max-w-sm rounded-2xl p-6" style={{ background: C.surface, border: `1px solid ${C.border}` }}>
        <div className="flex items-center justify-center gap-2 mb-6">
          <div style={{ width: 12, height: 12, borderRadius: '50%', background: `radial-gradient(circle at 35% 30%, #fff, ${C.ink} 75%)`, border: `1.5px solid ${C.ink}` }} />
          <span style={{ fontFamily: 'Bungee, sans-serif', fontSize: '22px' }}>
            <span style={{ color: C.red }}>KARTEN</span><span style={{ color: C.blue }}>BOX</span>
          </span>
        </div>

        <div className="flex items-center gap-1 rounded-full p-1 mb-5" style={{ background: C.surfaceLight, border: `1px solid ${C.border}` }}>
          {[{ key: 'login', label: 'Anmelden' }, { key: 'signup', label: 'Registrieren' }].map(({ key, label }) => (
            <button
              key={key}
              onClick={() => setMode(key)}
              className="flex-1 py-1.5 rounded-full text-xs font-semibold"
              style={{ background: mode === key ? C.blue : 'transparent', color: mode === key ? '#FFFCF2' : C.muted }}
            >
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={onSubmit} className="flex flex-col gap-3">
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg" style={{ background: C.surfaceLight, border: `1px solid ${C.border}` }}>
            <Mail size={14} color={C.muted} />
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="E-Mail-Adresse"
              className="bg-transparent flex-1 text-sm"
              style={{ color: C.ink }}
            />
          </div>
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg" style={{ background: C.surfaceLight, border: `1px solid ${C.border}` }}>
            <KeyRound size={14} color={C.muted} />
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Passwort (mind. 6 Zeichen)"
              className="bg-transparent flex-1 text-sm"
              style={{ color: C.ink }}
            />
          </div>

          {error && (
            <div style={{ color: error.startsWith('Bestätigungs') ? C.green : C.danger, fontSize: '11px' }}>{error}</div>
          )}

          <button
            type="submit"
            disabled={busy}
            className="mt-1 w-full py-2 rounded-lg text-sm font-semibold"
            style={{ background: C.gold, color: C.ink, opacity: busy ? 0.6 : 1 }}
          >
            {busy ? 'Einen Moment...' : mode === 'signup' ? 'Konto erstellen' : 'Anmelden'}
          </button>
        </form>

        {mode === 'signup' && (
          <div style={{ color: C.muted, fontSize: '10px', marginTop: '10px', textAlign: 'center' }}>
            Nach der Registrierung bekommst du eine Bestätigungs-Mail — erst danach kannst du dich anmelden.
          </div>
        )}
      </div>

      <div className="flex items-center gap-4 mt-5">
        <a href="/impressum" style={{ color: C.muted, fontSize: '11px', textDecoration: 'none' }}>Impressum</a>
        <a href="/datenschutz" style={{ color: C.muted, fontSize: '11px', textDecoration: 'none' }}>Datenschutz</a>
      </div>
    </div>
  );
}

export default function KartenboxPrototype() {
  const [view, setView] = useState('sammlung');
  const [session, setSession] = useState(undefined); // undefined = wird noch geprüft
  const [authLoading, setAuthLoading] = useState(true);
  const [dataLoading, setDataLoading] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [profileSaved, setProfileSaved] = useState(false);
  const [profile, setProfile] = useState({
    firstName: '',
    lastName: '',
    username: '',
    city: '',
    favoriteClub: Object.keys(CLUBS)[0],
    bio: '',
    isPublic: true,
    showRealName: false,
  });
  const [selectedEntry, setSelectedEntry] = useState(null);
  const [selectedCollector, setSelectedCollector] = useState(null);
  const [owned, setOwned] = useState([]);
  const [photos, setPhotos] = useState({});
  const [catalogReady, setCatalogReady] = useState(false);
  const [catalogError, setCatalogError] = useState('');

  useEffect(() => {
    loadCatalogue()
      .then(() => setCatalogReady(true))
      .catch((e) => setCatalogError(e.message));
  }, []);

  // Session prüfen + auf Änderungen (Login/Logout) reagieren
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  // Profil, Sammlung und gemeinsame Custom-Karten aus der Datenbank laden, sobald eingeloggt
  useEffect(() => {
    if (!catalogReady) return;
    if (!session) {
      if (DEMO_MODE) MY_OWNED.forEach((o) => resolveCatalogueEntry(o.id));
      setOwned(DEMO_MODE ? MY_OWNED : []);
      setPhotos({});
      return;
    }
    let cancelled = false;
    setDataLoading(true);
    (async () => {
      let { data: profileRow } = await supabase.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
      if (!profileRow) {
        const defaults = {
          id: session.user.id,
          first_name: '',
          last_name: '',
          username: session.user.email.split('@')[0],
          city: '',
          favorite_club: Object.keys(CLUBS)[0],
          bio: '',
          is_public: true,
          show_real_name: false,
        };
        const { data: inserted } = await supabase.from('profiles').insert(defaults).select().single();
        profileRow = inserted;
      }

      const { data: customRows } = await supabase.from('custom_cards').select('*');
      (customRows || []).forEach((c) => {
        if (!CATALOGUE.find((existing) => existing.id === c.id)) {
          CATALOGUE.push({
            id: c.id, player: c.player, club: c.club, pos: '', season: c.season,
            setId: c.set_id, rarity: c.rarity, num: c.num, baseNum: c.base_num, print: c.print, auto: c.auto,
          });
        }
      });

      const { data: ownedRows } = await supabase.from('owned_cards').select('*').eq('user_id', session.user.id);
      (ownedRows || []).forEach((r) => {
        const entry = resolveCatalogueEntry(r.card_id);
        if (entry && r.serial_num != null) entry.num = r.serial_num;
      });

      if (cancelled) return;
      setProfile({
        firstName: profileRow.first_name || '',
        lastName: profileRow.last_name || '',
        username: profileRow.username || '',
        city: profileRow.city || '',
        favoriteClub: profileRow.favorite_club || Object.keys(CLUBS)[0],
        bio: profileRow.bio || '',
        isPublic: profileRow.is_public,
        showRealName: profileRow.show_real_name,
      });
      setOwned((ownedRows || []).map((r) => ({
        id: r.card_id,
        cond: r.cond,
        price: r.price,
        estValue: r.est_value,
        sellPrice: r.sell_price,
        isPublic: r.is_public,
        isFavorite: r.is_favorite,
      })));
      const photoMap = {};
      (ownedRows || []).forEach((r) => {
        if (r.front_photo_url || r.back_photo_url) {
          photoMap[r.card_id] = { front: r.front_photo_url, back: r.back_photo_url };
        }
      });
      setPhotos(photoMap);
      setDataLoading(false);
    })();
    return () => { cancelled = true; };
  }, [session?.user?.id, catalogReady]);

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      if (authMode === 'signup') {
        const { error } = await supabase.auth.signUp({ email: authEmail, password: authPassword });
        if (error) throw error;
        setAuthError('Bestätigungs-Mail verschickt — bitte Posteingang prüfen und den Link klicken, dann kannst du dich anmelden.');
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: authEmail, password: authPassword });
        if (error) throw error;
      }
    } catch (err) {
      setAuthError(err.message || 'Etwas ist schiefgelaufen.');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSignOut() {
    await supabase.auth.signOut();
    setView('sammlung');
  }

  async function saveProfile() {
    if (!session) return;
    await supabase.from('profiles').update({
      first_name: profile.firstName,
      last_name: profile.lastName,
      username: profile.username,
      city: profile.city,
      favorite_club: profile.favoriteClub,
      bio: profile.bio,
      is_public: profile.isPublic,
      show_real_name: profile.showRealName,
    }).eq('id', session.user.id);
    setProfileSaved(true);
    setTimeout(() => setProfileSaved(false), 2000);
  }

  async function handlePhotoCapture(cardId, side, file) {
    if (!file) return;
    const previewUrl = URL.createObjectURL(file);
    setPhotos((prev) => ({ ...prev, [cardId]: { ...prev[cardId], [side]: previewUrl } }));
    if (!session) return;
    const path = `${session.user.id}/${cardId}-${side}-${Date.now()}.jpg`;
    const { error } = await supabase.storage.from('card-photos').upload(path, file, { upsert: true });
    if (error) { console.error('Foto-Upload fehlgeschlagen:', error.message); return; }
    const { data } = supabase.storage.from('card-photos').getPublicUrl(path);
    setPhotos((prev) => ({ ...prev, [cardId]: { ...prev[cardId], [side]: data.publicUrl } }));
    const column = side === 'front' ? 'front_photo_url' : 'back_photo_url';
    await supabase.from('owned_cards').update({ [column]: data.publicUrl }).eq('user_id', session.user.id).eq('card_id', cardId);
  }

  async function removePhoto(cardId, side) {
    setPhotos((prev) => ({ ...prev, [cardId]: { ...prev[cardId], [side]: null } }));
    if (!session) return;
    const column = side === 'front' ? 'front_photo_url' : 'back_photo_url';
    await supabase.from('owned_cards').update({ [column]: null }).eq('user_id', session.user.id).eq('card_id', cardId);
  }
  const [filterClub, setFilterClub] = useState('Alle');
  const [filterRarity, setFilterRarity] = useState('Alle');
  const [filterSet, setFilterSet] = useState('Alle');
  const [filterFavorite, setFilterFavorite] = useState(false);
  const [search, setSearch] = useState('');
  const [wantQuery, setWantQuery] = useState('');
  const [addMode, setAddMode] = useState('einzeln');
  const [bulkSetId, setBulkSetId] = useState(DEFAULT_SET_ID);
  const [bulkPool, setBulkPool] = useState('Base');
  const [bulkRarity, setBulkRarity] = useState('Base');
  const [bulkPlayerSearch, setBulkPlayerSearch] = useState('');
  const [bulkAuto, setBulkAuto] = useState('ohne');
  const [bulkSelected, setBulkSelected] = useState({});
  const [shuffleSeed, setShuffleSeed] = useState(0);
  const [addForm, setAddForm] = useState({ player: '', season: '2025/26', setId: DEFAULT_SET_ID, rarity: 'Base', serialNum: '', serialTotal: '', auto: false, price: '', sellPrice: '', isPublic: true });
  const detectedClub = useMemo(() => {
    const match = CATALOGUE.find((c) => c.player.toLowerCase() === addForm.player.trim().toLowerCase());
    return match?.club || '';
  }, [addForm.player]);

  const ownedMap = useMemo(() => Object.fromEntries(owned.map((o) => [o.id, o])), [owned]);
  const myEntries = useMemo(
    () => CATALOGUE.filter((c) => ownedMap[c.id])
      .filter((c) => filterClub === 'Alle' || c.club === filterClub)
      .filter((c) => filterRarity === 'Alle' || c.rarity.includes(filterRarity))
      .filter((c) => filterSet === 'Alle' || c.setId === filterSet)
      .filter((c) => !filterFavorite || ownedMap[c.id]?.isFavorite),
    [ownedMap, filterClub, filterRarity, filterSet, filterFavorite, catalogReady]
  );

  const totalPurchase = owned.reduce((sum, o) => sum + (Number(o.price) || 0), 0);
  const totalEstValue = owned.reduce((sum, o) => sum + (Number(o.estValue ?? o.price) || 0), 0);
  const growthPercent = totalPurchase > 0 ? Math.round(((totalEstValue - totalPurchase) / totalPurchase) * 100) : 0;
  const completion = Math.round((owned.length / CATALOGUE.length) * 100);

  const missingIds = useMemo(() => CATALOGUE.filter((c) => !ownedMap[c.id]).map((c) => c.id), [ownedMap, catalogReady]);

  const topMatches = useMemo(() => {
    return OTHERS.map((o) => ({ ...o, matchCount: o.owned.filter((id) => missingIds.includes(id)).length }))
      .filter((o) => o.matchCount > 0)
      .sort((a, b) => b.matchCount - a.matchCount)
      .slice(0, 2);
  }, [missingIds]);

  const randomPicks = useMemo(() => {
    const excludeIds = topMatches.map((o) => o.id);
    const pool = OTHERS.filter((o) => !excludeIds.includes(o.id));
    const arr = [...pool];
    let seed = shuffleSeed * 7919 + 13;
    for (let i = arr.length - 1; i > 0; i--) {
      seed = (seed * 9301 + 49297) % 233280;
      const j = Math.floor((seed / 233280) * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr.slice(0, 2);
  }, [shuffleSeed, topMatches]);

  const wantGroups = useMemo(() => {
    if (!wantQuery.trim()) return [];
    const tokens = wantQuery.toLowerCase().split(/\s+/).filter(Boolean);
    const matches = CATALOGUE.filter((c) => {
      const set = setById(c.setId);
      const hay = `${c.player} ${c.club} ${set?.name} ${set?.manufacturer} ${c.rarity} ${c.season} ${c.auto ? 'autograph auto' : ''}`.toLowerCase();
      return tokens.every((t) => hay.includes(t));
    });
    const map = {};
    matches.forEach((c) => {
      const key = `${c.player}|${c.setId}|${c.rarity}|${c.auto}`;
      (map[key] ||= []).push(c);
    });
    return Object.values(map);
  }, [wantQuery, catalogReady]);

  function viewCollector(collector) {
    setView('entdecken');
    setSelectedCollector(collector);
  }

  const bulkPools = Object.values(CAT.pools).filter((p) => p.setId === bulkSetId);
  const bulkPoolInfo = CAT.pools[poolKey(bulkSetId, bulkPool)];
  const bulkIsBasePool = bulkPoolInfo?.kind === 'base';
  const bulkTiers = bulkPoolInfo?.tiers || [];
  // Auflage der gewählten Stufe, sofern sich die Exemplare einzeln abhaken lassen
  const bulkSerialPrint = bulkRarity === 'Base'
    ? bulkPoolInfo?.basePrint || null
    : bulkTiers.find((t) => t.name === bulkRarity)?.print || null;

  const bulkList = useMemo(() => {
    if (!bulkPoolInfo) return [];
    const q = bulkPlayerSearch.trim().toLowerCase();
    const poolCards = bulkPoolInfo.cards.filter((c) => !q || c.player.toLowerCase().includes(q));
    // Die Autogramm-Achse gibt es nur beim Base-Set; Autogramm-Pools sind von sich aus signiert
    const autoFlags = !bulkIsBasePool ? [false] : bulkAuto === 'beide' ? [false, true] : [bulkAuto === 'mit'];

    // null steht für die Grundkarte des Pools (Base-Karte bzw. Insert ohne Parallele)
    const tiers = bulkRarity === 'Alle' ? [null, ...bulkTiers]
      : bulkRarity === 'Base' ? [null]
      : bulkTiers.filter((t) => t.name === bulkRarity);

    const rows = [];
    poolCards.forEach((card) => {
      tiers.forEach((tier) => {
        const template = tier ? CAT.templatesById.get(`${card.id}-${tierSlug(tier.name)}`) : card;
        if (!template) return;
        // Auf einen Spieler eingegrenzt + nummerierte Stufe -> alle Exemplare 1..N einzeln,
        // je Autogramm-Variante als eigene, unterscheidbare Karte
        const print = tier ? tier.print : bulkPoolInfo.basePrint;
        const expand = bulkRarity !== 'Alle' && q.length > 0 && print > 1;
        const variants = expand
          ? Array.from({ length: print }, (_, i) => ({ ...template, id: `${template.id}-${i + 1}`, num: i + 1 }))
          : [template];
        variants.forEach((v) => {
          autoFlags.forEach((auto) => rows.push(auto ? { ...v, id: `${v.id}-auto`, auto: true } : v));
        });
      });
    });
    return rows;
  }, [bulkPoolInfo, bulkIsBasePool, bulkTiers, bulkRarity, bulkPlayerSearch, bulkAuto]);
  const bulkSelectedCount = Object.keys(bulkSelected).length;

  function toggleBulk(entry) {
    setBulkSelected((prev) => {
      const next = { ...prev };
      if (next[entry.id]) delete next[entry.id];
      else next[entry.id] = entry;
      return next;
    });
  }

  function selectAllVisible() {
    setBulkSelected((prev) => {
      const next = { ...prev };
      bulkList.forEach((c) => { if (!ownedMap[c.id]) next[c.id] = c; });
      return next;
    });
  }

  function deselectAllVisible() {
    setBulkSelected((prev) => {
      const next = { ...prev };
      bulkList.forEach((c) => { delete next[c.id]; });
      return next;
    });
  }

  async function submitBulkUpload() {
    const toAdd = Object.values(bulkSelected).filter((c) => !ownedMap[c.id]);
    if (toAdd.length === 0) return;
    toAdd.forEach((c) => {
      if (!CATALOGUE.find((existing) => existing.id === c.id)) CATALOGUE.push(c);
    });
    setOwned((prev) => [
      ...prev,
      ...toAdd.map((c) => ({ id: c.id, cond: 'Roh / ungeprüft', price: 0, estValue: 0, sellPrice: null, isPublic: true, isFavorite: false })),
    ]);
    setBulkSelected({});
    if (session) {
      await supabase.from('owned_cards').insert(
        toAdd.map((c) => ({ user_id: session.user.id, card_id: c.id, cond: 'Roh / ungeprüft', price: 0, est_value: 0, is_public: true }))
      );
    }
  }

  const searchResults = useMemo(() => {
    if (!search.trim()) return [];
    const q = search.toLowerCase();
    return CATALOGUE.filter((c) => {
      const set = setById(c.setId);
      return (
        c.player.toLowerCase().includes(q) ||
        c.club.toLowerCase().includes(q) ||
        set?.name.toLowerCase().includes(q) ||
        set?.manufacturer.toLowerCase().includes(q)
      );
    });
  }, [search, catalogReady]);

  async function addToCollection(entry, price) {
    if (ownedMap[entry.id]) return;
    const row = { id: entry.id, cond: 'Roh / ungeprüft', price: Number(price) || 0, estValue: Number(price) || 0, sellPrice: null, isPublic: true, isFavorite: false };
    setOwned((prev) => [...prev, row]);
    if (session) {
      await supabase.from('owned_cards').insert({
        user_id: session.user.id, card_id: entry.id, cond: row.cond, price: row.price, est_value: row.estValue, sell_price: null, is_public: true,
      });
    }
  }

  async function removeFromCollection(id) {
    setOwned((prev) => prev.filter((o) => o.id !== id));
    setSelectedEntry(null);
    if (session) await supabase.from('owned_cards').delete().eq('user_id', session.user.id).eq('card_id', id);
  }

  async function togglePublic(id) {
    let newVal = true;
    setOwned((prev) => prev.map((o) => {
      if (o.id !== id) return o;
      newVal = !o.isPublic;
      return { ...o, isPublic: newVal };
    }));
    if (session) await supabase.from('owned_cards').update({ is_public: newVal }).eq('user_id', session.user.id).eq('card_id', id);
  }

  async function toggleFavorite(id) {
    let newVal = true;
    setOwned((prev) => prev.map((o) => {
      if (o.id !== id) return o;
      newVal = !o.isFavorite;
      return { ...o, isFavorite: newVal };
    }));
    if (session) await supabase.from('owned_cards').update({ is_favorite: newVal }).eq('user_id', session.user.id).eq('card_id', id);
  }

  async function updateSellPrice(id, value) {
    const sellPrice = value === '' ? null : Number(value);
    setOwned((prev) => prev.map((o) => (o.id === id ? { ...o, sellPrice } : o)));
    if (session) await supabase.from('owned_cards').update({ sell_price: sellPrice }).eq('user_id', session.user.id).eq('card_id', id);
  }

  async function updateSerialNum(id, value) {
    const entry = CATALOGUE.find((c) => c.id === id);
    if (!entry) return;
    const num = value === '' ? null : Number(value);
    entry.num = num;
    setSelectedEntry((prev) => (prev && prev.id === id ? { ...prev, num } : prev));
    if (session) await supabase.from('owned_cards').update({ serial_num: num }).eq('user_id', session.user.id).eq('card_id', id);
  }

  const clubOptions = ['Alle', ...Object.keys(CLUBS)];
  const rarityOptions = ['Alle', ...CAT.rarityOrder];

  if (authLoading || !catalogReady) {
    return (
      <div style={{ background: C.bg, minHeight: '100vh' }} className="w-full flex items-center justify-center px-4 text-center">
        <span style={{ fontFamily: 'Inter, sans-serif', color: C.muted, fontSize: '13px' }}>
          {catalogError ? `Kartenkatalog konnte nicht geladen werden (${catalogError}).` : 'Lädt...'}
        </span>
      </div>
    );
  }

  if (!session && !DEMO_MODE) {
    return (
      <AuthScreen
        mode={authMode}
        setMode={setAuthMode}
        email={authEmail}
        setEmail={setAuthEmail}
        password={authPassword}
        setPassword={setAuthPassword}
        error={authError}
        busy={authBusy}
        onSubmit={handleAuthSubmit}
      />
    );
  }

  return (
    <div style={{ background: C.bg, minHeight: '100%', fontFamily: 'Inter, sans-serif' }} className="w-full">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Bungee&family=Inter:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500&display=swap');
        @keyframes shimmer { 0% { background-position: 0% 0%; } 100% { background-position: 100% 100%; } }
        button { cursor: pointer; }
        select, input { outline: none; }
      `}</style>

      {/* Nav */}
      <div className="flex items-center justify-between gap-2 px-3 sm:px-5 py-3 flex-wrap" style={{ borderBottom: `1px solid #E4D5A8`, background: C.bg }}>
        <div className="flex items-center gap-2">
          <div style={{ width: 12, height: 12, borderRadius: '50%', background: `radial-gradient(circle at 35% 30%, #fff, ${C.ink} 75%)`, border: `1.5px solid ${C.ink}` }} />
          <span style={{ fontFamily: 'Bungee, sans-serif', fontSize: '18px', letterSpacing: '0.5px' }} className="sm:text-xl">
            <span style={{ color: C.red }}>KARTEN</span><span style={{ color: C.blue }}>BOX</span>
          </span>
        </div>
        <div className="flex items-center gap-1 rounded-full p-1 overflow-x-auto" style={{ background: C.surfaceLight, maxWidth: '100%' }}>
          {[
            { key: 'sammlung', label: 'Meine Sammlung', icon: LayoutGrid },
            { key: 'entdecken', label: 'Entdecken', icon: Users },
            { key: 'hinzufuegen', label: 'Karte hinzufügen', icon: Plus },
            { key: 'profil', label: 'Profil', icon: User },
          ].map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => { setView(key); setSelectedCollector(null); }}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full transition-colors flex-shrink-0"
              style={{
                background: view === key ? C.blue : 'transparent',
                color: view === key ? '#FFFCF2' : C.muted,
                fontSize: '12px',
                fontWeight: 600,
              }}
            >
              <Icon size={15} />
              <span className="hidden sm:inline">{label}</span>
            </button>
          ))}
        </div>
        <button
          onClick={() => { setView('profil'); setSelectedCollector(null); }}
          className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0"
          style={{ background: C.gold, color: C.ink, fontFamily: 'Bungee, sans-serif', fontSize: '12px', border: `1.5px solid ${C.ink}` }}
        >
          {(profile.firstName[0] || '') + (profile.lastName[0] || '')}
        </button>
      </div>

      <div className="max-w-5xl mx-auto px-3 sm:px-5 py-6">
        {view === 'sammlung' && (
          <>
            <div className="flex flex-wrap items-center gap-3 mb-6">
              <StatPill index={0} label="KARTEN GESAMT" value={owned.length} />
              <StatPill index={1} label="SET KOMPLETT" value={`${completion}%`} />
              <StatPill index={2} label="GESCHÄTZTER WERT" value={`€${totalEstValue}`} delta={growthPercent} />
              <StatPill index={3} label="ANKAUFSSUMME" value={`€${totalPurchase}`} isPrivate />
            </div>
            <div className="flex flex-wrap items-center gap-3 mb-6">
              <select
                value={filterClub}
                onChange={(e) => setFilterClub(e.target.value)}
                className="rounded-lg px-3 py-1.5 text-xs"
                style={{ background: C.surfaceLight, color: C.ink, border: '1px solid #DFC98D' }}
              >
                {clubOptions.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <select
                value={filterRarity}
                onChange={(e) => setFilterRarity(e.target.value)}
                className="rounded-lg px-3 py-1.5 text-xs"
                style={{ background: C.surfaceLight, color: C.ink, border: '1px solid #DFC98D' }}
              >
                {rarityOptions.map((r) => <option key={r} value={r}>{r === 'Alle' ? 'Alle Seltenheiten' : r}</option>)}
              </select>
              <select
                value={filterSet}
                onChange={(e) => setFilterSet(e.target.value)}
                className="rounded-lg px-3 py-1.5 text-xs"
                style={{ background: C.surfaceLight, color: C.ink, border: '1px solid #DFC98D' }}
              >
                <option value="Alle">Alle Sets</option>
                {CAT.sets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <button
                onClick={() => setFilterFavorite((v) => !v)}
                className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold"
                style={{
                  background: filterFavorite ? C.gold : C.surfaceLight,
                  color: filterFavorite ? C.ink : C.muted,
                  border: `1px solid ${filterFavorite ? C.ink : '#DFC98D'}`,
                }}
              >
                <Star size={12} fill={filterFavorite ? C.ink : 'none'} />
                Nur Favoriten
              </button>
              {(filterClub !== 'Alle' || filterRarity !== 'Alle' || filterSet !== 'Alle' || filterFavorite) && (
                <button
                  onClick={() => { setFilterClub('Alle'); setFilterRarity('Alle'); setFilterSet('Alle'); setFilterFavorite(false); }}
                  className="text-xs px-2 py-1"
                  style={{ color: C.muted }}
                >
                  Zurücksetzen
                </button>
              )}
            </div>
            <BinderPages entries={myEntries} ownedMap={ownedMap} onCardClick={setSelectedEntry} photos={photos} />
          </>
        )}

        {view === 'entdecken' && !selectedCollector && (
          <div className="flex flex-col gap-8">
            {topMatches.length > 0 && (
              <div className="flex flex-col gap-3">
                <h2 style={{ fontFamily: 'Bungee, sans-serif', color: C.ink, fontSize: '16px', letterSpacing: '0.5px' }}>FÜR DICH INTERESSANT</h2>
                {topMatches.map((u) => (
                  <CollectorRow
                    key={u.id}
                    u={u}
                    myCity={profile.city}
                    badge={{ text: `${u.matchCount} FEHLEN DIR`, color: C.red }}
                    onClick={() => setSelectedCollector(u)}
                  />
                ))}
              </div>
            )}

            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 style={{ fontFamily: 'Bungee, sans-serif', color: C.ink, fontSize: '16px', letterSpacing: '0.5px' }}>ZUFÄLLIG ENTDECKEN</h2>
                <button onClick={() => setShuffleSeed((s) => s + 1)} style={{ color: C.blue, fontSize: '11px', fontWeight: 600 }}>
                  🔀 Andere Vorschläge
                </button>
              </div>
              {randomPicks.map((u) => (
                <CollectorRow key={u.id} u={u} myCity={profile.city} badge={{ text: 'SPANNENDE SAMMLUNG', color: C.blue }} onClick={() => setSelectedCollector(u)} />
              ))}
            </div>

            <div className="flex flex-col gap-3">
              <h2 style={{ fontFamily: 'Bungee, sans-serif', color: C.ink, fontSize: '16px', letterSpacing: '0.5px' }}>KARTE SUCHEN, DIE DU BRAUCHST</h2>
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg" style={{ background: C.surfaceLight, border: `1px solid ${C.border}` }}>
                <Search size={14} color={C.muted} />
                <input
                  value={wantQuery}
                  onChange={(e) => setWantQuery(e.target.value)}
                  placeholder="z. B. Topps Chrome Bundesliga 25/26 Harry Kane Autograph"
                  className="bg-transparent flex-1 text-sm"
                  style={{ color: C.ink }}
                />
              </div>
              {wantQuery.trim() && wantGroups.length === 0 && (
                <div style={{ color: C.muted, fontSize: '12px' }}>Keine passende Karte im Katalog gefunden.</div>
              )}
              {wantGroups.map((group, gi) =>
                group[0].print > 1 ? (
                  <EditionMatrix key={gi} group={group} ownedMap={ownedMap} othersList={OTHERS} onViewCollector={viewCollector} />
                ) : (
                  <SimpleMatchRow key={gi} entry={group[0]} ownedMap={ownedMap} othersList={OTHERS} onViewCollector={viewCollector} />
                )
              )}
            </div>

            <div className="flex flex-col gap-3 pt-2" style={{ borderTop: `1px solid ${C.border}` }}>
              <h2 style={{ fontFamily: 'Bungee, sans-serif', color: C.ink, fontSize: '16px', letterSpacing: '0.5px', marginTop: '16px' }}>ALLE SAMMLER</h2>
              {OTHERS.map((u) => (
                <CollectorRow key={u.id} u={u} myCity={profile.city} onClick={() => setSelectedCollector(u)} />
              ))}
            </div>
          </div>
        )}

        {view === 'entdecken' && selectedCollector && (
          <>
            <button
              onClick={() => setSelectedCollector(null)}
              className="flex items-center gap-1 mb-4 text-xs"
              style={{ color: C.muted }}
            >
              <ChevronLeft size={14} /> Zurück zu Sammlern
            </button>
            <h2 style={{ fontFamily: 'Bungee, sans-serif', color: C.ink, fontSize: '18px', marginBottom: '16px' }}>
              SAMMLUNG VON {selectedCollector.name.toUpperCase()}
            </h2>
            <BinderPages
              entries={CATALOGUE.filter((c) => selectedCollector.owned.includes(c.id))}
              ownedMap={{}}
              onCardClick={setSelectedEntry}
            />
          </>
        )}

        {view === 'hinzufuegen' && (
          <div className="flex flex-col gap-5 max-w-lg">
            <div className="flex items-center gap-1 rounded-full p-1 w-fit flex-wrap" style={{ background: C.surfaceLight, border: `1px solid ${C.border}` }}>
              {[
                { key: 'einzeln', label: 'Einzeln hinzufügen' },
                { key: 'checkliste', label: 'Ganzes Set abhaken' },
              ].map(({ key, label }) => (
                <button
                  key={key}
                  onClick={() => setAddMode(key)}
                  className="px-3 py-1.5 rounded-full text-xs font-semibold"
                  style={{ background: addMode === key ? C.blue : 'transparent', color: addMode === key ? '#FFFCF2' : C.muted }}
                >
                  {label}
                </button>
              ))}
            </div>

            {addMode === 'einzeln' && (
              <div className="flex flex-col gap-6">
                <div>
                  <label style={{ color: C.muted, fontSize: '11px' }}>Spieler oder Verein suchen</label>
                  <div className="flex items-center gap-2 mt-1 px-3 py-2 rounded-lg" style={{ background: C.surfaceLight, border: '1px solid #DFC98D' }}>
                    <Search size={14} color={C.muted} />
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="z. B. Wagner oder Fürth"
                      className="bg-transparent flex-1 text-sm"
                      style={{ color: C.ink }}
                    />
                  </div>
                </div>

                {searchResults.length > 0 && (
                  <div className="flex flex-col gap-2">
                    {searchResults.map((r) => (
                      <div key={r.id} className="flex items-center justify-between px-3 py-2 rounded-lg" style={{ background: C.surface, border: '1px solid #E8D9A6' }}>
                        <div>
                          <div style={{ color: C.ink, fontSize: '13px' }}>{r.player} · {r.club}</div>
                          <div style={{ color: C.muted, fontSize: '11px' }}>
                            {setById(r.setId)?.name} · {formatSerial(r)}{r.auto ? ' · Autograph' : ''}
                          </div>
                        </div>
                        {ownedMap[r.id] ? (
                          <span style={{ color: C.green, fontSize: '11px' }}>Bereits in Sammlung</span>
                        ) : (
                          <button
                            onClick={() => addToCollection(r, 0)}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold"
                        style={{ background: C.green, color: C.ink }}
                      >
                        <Plus size={12} /> Hinzufügen
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {search.trim() && searchResults.length === 0 && (
              <div style={{ color: C.muted, fontSize: '12px' }}>Keine Treffer im Katalog. Lege die Karte manuell an:</div>
            )}

            <div className="pt-2" style={{ borderTop: '1px solid #E8D9A6' }}>
              <div style={{ color: C.ink, fontFamily: 'Bungee, sans-serif', fontSize: '14px', marginBottom: '10px', marginTop: '14px' }}>
                MANUELL ANLEGEN
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  placeholder="Spielername"
                  value={addForm.player}
                  onChange={(e) => setAddForm({ ...addForm, player: e.target.value })}
                  className="px-3 py-2 rounded-lg text-sm col-span-2"
                  style={{ background: C.surfaceLight, color: C.ink, border: '1px solid #DFC98D' }}
                />
                <div
                  className="flex items-center px-3 py-2 rounded-lg text-sm col-span-2"
                  style={{ background: C.surface, border: `1px dashed ${C.border}`, color: detectedClub ? C.ink : C.muted }}
                >
                  {detectedClub ? `Verein: ${detectedClub}` : 'Verein wird automatisch anhand des Spielernamens erkannt'}
                </div>
                <select
                  value={addForm.setId}
                  onChange={(e) => setAddForm({ ...addForm, setId: e.target.value })}
                  className="px-3 py-2 rounded-lg text-sm col-span-2"
                  style={{ background: C.surfaceLight, color: C.ink, border: '1px solid #DFC98D' }}
                >
                  {CAT.sets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <select
                  value={addForm.rarity}
                  onChange={(e) => {
                    const r = e.target.value;
                    const fixed = CAT.fixedPrintRuns[r];
                    setAddForm({
                      ...addForm,
                      rarity: r,
                      serialTotal: fixed ? String(fixed) : '',
                      serialNum: r === 'SuperFractor' ? '1' : '',
                    });
                  }}
                  className="px-3 py-2 rounded-lg text-sm col-span-2"
                  style={{ background: C.surfaceLight, color: C.ink, border: '1px solid #DFC98D' }}
                >
                  {CAT.rarityOrder.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
                {addForm.rarity !== 'Base' && (
                  <div className="col-span-2 flex items-end gap-2">
                    <div className="flex-1">
                      <label style={{ color: C.muted, fontSize: '10px' }}>Seriennummer</label>
                      <input
                        type="number"
                        min="1"
                        value={addForm.serialNum}
                        disabled={addForm.rarity === 'SuperFractor'}
                        onChange={(e) => setAddForm({ ...addForm, serialNum: e.target.value })}
                        placeholder="z. B. 21"
                        className="w-full px-3 py-2 rounded-lg text-sm mt-1"
                        style={{ background: C.surfaceLight, color: C.ink, border: '1px solid #DFC98D' }}
                      />
                    </div>
                    <span style={{ color: C.muted, paddingBottom: '10px' }}>/</span>
                    <div className="flex-1">
                      <label style={{ color: C.muted, fontSize: '10px' }}>Gesamtauflage</label>
                      <input
                        type="number"
                        min="1"
                        value={addForm.serialTotal}
                        disabled={!!CAT.fixedPrintRuns[addForm.rarity]}
                        onChange={(e) => setAddForm({ ...addForm, serialTotal: e.target.value })}
                        placeholder="z. B. 50"
                        className="w-full px-3 py-2 rounded-lg text-sm mt-1"
                        style={{ background: C.surfaceLight, color: C.ink, border: '1px solid #DFC98D', opacity: CAT.fixedPrintRuns[addForm.rarity] ? 0.7 : 1 }}
                      />
                    </div>
                  </div>
                )}
                <input
                  placeholder="Ankaufspreis (€)"
                  value={addForm.price}
                  onChange={(e) => setAddForm({ ...addForm, price: e.target.value })}
                  className="px-3 py-2 rounded-lg text-sm"
                  style={{ background: C.surfaceLight, color: C.ink, border: '1px solid #DFC98D' }}
                />
                <input
                  placeholder="Gewünschter Verkaufspreis (€)"
                  value={addForm.sellPrice}
                  onChange={(e) => setAddForm({ ...addForm, sellPrice: e.target.value })}
                  className="px-3 py-2 rounded-lg text-sm"
                  style={{ background: C.surfaceLight, color: C.ink, border: '1px solid #DFC98D' }}
                />
                <label className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm" style={{ background: C.surfaceLight, color: C.ink, border: '1px solid #DFC98D' }}>
                  <input
                    type="checkbox"
                    checked={addForm.auto}
                    onChange={(e) => setAddForm({ ...addForm, auto: e.target.checked })}
                  />
                  Autograph
                </label>
                <label className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm" style={{ background: C.surfaceLight, color: C.ink, border: '1px solid #DFC98D' }}>
                  <input
                    type="checkbox"
                    checked={addForm.isPublic}
                    onChange={(e) => setAddForm({ ...addForm, isPublic: e.target.checked })}
                  />
                  Öffentlich sichtbar
                </label>
              </div>
              {!addForm.isPublic && (
                <div className="mt-2 flex items-center gap-1.5" style={{ color: C.muted, fontSize: '11px' }}>
                  <Lock size={12} /> Nur du siehst diese Karte — sie taucht bei anderen Sammlern nicht auf.
                </div>
              )}
              <button
                disabled={!addForm.player.trim()}
                onClick={async () => {
                  const id = 'custom-' + Date.now();
                  const isBase = addForm.rarity === 'Base';
                  const num = isBase ? CATALOGUE.length + 1 : (Number(addForm.serialNum) || 1);
                  const print = isBase ? null : (Number(addForm.serialTotal) || CAT.fixedPrintRuns[addForm.rarity] || 1);
                  const newCard = { id, player: addForm.player, club: detectedClub || 'Unbekannter Verein', pos: '', season: addForm.season, setId: addForm.setId, rarity: addForm.rarity, num, print, auto: addForm.auto };
                  CATALOGUE.push(newCard);
                  const price = Number(addForm.price) || 0;
                  const sellPrice = addForm.sellPrice === '' ? null : Number(addForm.sellPrice);
                  setOwned((prev) => [...prev, { id, cond: 'Roh / ungeprüft', price, estValue: price, sellPrice, isPublic: addForm.isPublic, isFavorite: false }]);
                  setAddForm({ player: '', season: '2025/26', setId: DEFAULT_SET_ID, rarity: 'Base', serialNum: '', serialTotal: '', auto: false, price: '', sellPrice: '', isPublic: true });
                  setSearch('');
                  if (session) {
                    await supabase.from('custom_cards').insert({
                      id, player: newCard.player, club: newCard.club, season: newCard.season, set_id: newCard.setId,
                      rarity: newCard.rarity, num: newCard.num, print: newCard.print, auto: newCard.auto, created_by: session.user.id,
                    });
                    await supabase.from('owned_cards').insert({
                      user_id: session.user.id, card_id: id, cond: 'Roh / ungeprüft', price, est_value: price, sell_price: sellPrice, is_public: addForm.isPublic,
                    });
                  }
                }}
                className="mt-3 w-full py-2 rounded-lg text-sm font-semibold"
                style={{ background: addForm.player.trim() ? C.gold : '#DFC98D', color: addForm.player.trim() ? C.ink : C.muted }}
              >
                Karte zur Sammlung hinzufügen
              </button>
            </div>
              </div>
            )}

            {addMode === 'checkliste' && (
              <div className="flex flex-col gap-3">
                <div className="flex items-center gap-2">
                  <select
                    value={bulkSetId}
                    onChange={(e) => { setBulkSetId(e.target.value); setBulkPool('Base'); setBulkRarity('Base'); }}
                    className="px-3 py-2 rounded-lg text-sm flex-1"
                    style={{ background: C.surfaceLight, color: C.ink, border: `1px solid ${C.border}` }}
                  >
                    {CAT.sets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={bulkPool}
                    onChange={(e) => { setBulkPool(e.target.value); setBulkRarity('Base'); }}
                    className="px-3 py-2 rounded-lg text-sm flex-1"
                    style={{ background: C.surfaceLight, color: C.ink, border: `1px solid ${C.border}` }}
                  >
                    {bulkPools.length === 0 && <option value="Base">Noch keine Checkliste für dieses Set</option>}
                    {bulkPools.map((p) => (
                      <option key={p.pool} value={p.pool}>
                        {p.kind === 'base' ? 'Base-Set' : p.kind === 'insert' ? `Insert: ${p.pool}` : p.pool} ({p.cards.length})
                      </option>
                    ))}
                  </select>
                  <select
                    value={bulkRarity}
                    onChange={(e) => setBulkRarity(e.target.value)}
                    className="px-3 py-2 rounded-lg text-sm"
                    style={{ background: C.surfaceLight, color: C.ink, border: `1px solid ${C.border}` }}
                  >
                    <option value="Alle">Alle Seltenheiten</option>
                    <option value="Base">{bulkIsBasePool ? 'Base' : 'Grundkarte'}</option>
                    {bulkTiers.map((t) => (
                      <option key={t.name} value={t.name}>{t.name}{t.print ? ` /${t.print}` : ''}</option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2 px-3 py-2 rounded-lg" style={{ background: C.surfaceLight, border: `1px solid ${C.border}` }}>
                  <Search size={14} color={C.muted} />
                  <input
                    value={bulkPlayerSearch}
                    onChange={(e) => setBulkPlayerSearch(e.target.value)}
                    placeholder="Nach Spieler filtern, z. B. Musiala"
                    className="bg-transparent flex-1 text-sm"
                    style={{ color: C.ink }}
                  />
                </div>

                {bulkIsBasePool && (
                <div className="flex items-center gap-1 rounded-full p-1 w-fit flex-wrap" style={{ background: C.surfaceLight, border: `1px solid ${C.border}` }}>
                  {[
                    { key: 'ohne', label: 'Ohne Autogramm' },
                    { key: 'mit', label: 'Mit Autogramm' },
                    { key: 'beide', label: 'Beide zeigen' },
                  ].map(({ key, label }) => (
                    <button
                      key={key}
                      onClick={() => setBulkAuto(key)}
                      className="px-3 py-1 rounded-full text-xs font-semibold"
                      style={{ background: bulkAuto === key ? C.red : 'transparent', color: bulkAuto === key ? '#FFFCF2' : C.muted }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                )}

                {bulkSerialPrint > 1 && !bulkPlayerSearch.trim() && (
                  <div style={{ color: C.muted, fontSize: '10px', marginTop: '-6px' }}>
                    Tipp: Spieler suchen, um alle {bulkSerialPrint} einzelnen Exemplare (1/{bulkSerialPrint} – {bulkSerialPrint}/{bulkSerialPrint}) einzeln abzuhaken.
                  </div>
                )}

                <div className="flex items-center justify-between">
                  <span style={{ color: C.muted, fontSize: '11px' }}>{bulkList.length} Karten in dieser Auswahl</span>
                  <div className="flex items-center gap-3">
                    <button onClick={selectAllVisible} style={{ color: C.blue, fontSize: '11px', fontWeight: 600 }}>Alle auswählen</button>
                    <button onClick={deselectAllVisible} style={{ color: C.muted, fontSize: '11px', fontWeight: 600 }}>Auswahl leeren</button>
                  </div>
                </div>

                <div className="flex flex-col gap-1 overflow-y-auto pr-1" style={{ maxHeight: '420px' }}>
                  {bulkList.map((entry) => (
                    <ChecklistRow
                      key={entry.id}
                      entry={entry}
                      checked={!!bulkSelected[entry.id] || !!ownedMap[entry.id]}
                      disabled={!!ownedMap[entry.id]}
                      onToggle={toggleBulk}
                    />
                  ))}
                  {bulkList.length === 0 && (
                    <div style={{ color: C.muted, fontSize: '12px', padding: '8px 0' }}>Keine Karten für diese Kombination aus Set und Seltenheit.</div>
                  )}
                </div>

                <div
                  className="sticky bottom-0 flex items-center justify-between px-4 py-3 rounded-lg mt-1"
                  style={{ background: C.surface, border: `1px solid ${C.border}`, boxShadow: '0 -2px 8px rgba(28,26,21,0.08)' }}
                >
                  <span style={{ color: C.ink, fontSize: '12px', fontWeight: 600 }}>{bulkSelectedCount} ausgewählt</span>
                  <button
                    disabled={bulkSelectedCount === 0}
                    onClick={submitBulkUpload}
                    className="px-4 py-2 rounded-lg text-xs font-semibold"
                    style={{ background: bulkSelectedCount > 0 ? C.gold : C.border, color: bulkSelectedCount > 0 ? C.ink : C.muted }}
                  >
                    {bulkSelectedCount > 0 ? `${bulkSelectedCount} Karten hinzufügen` : 'Karten hinzufügen'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {view === 'profil' && (
          <div className="flex flex-col gap-6 max-w-lg">
            <div className="flex items-center gap-4">
              <div
                className="w-16 h-16 rounded-full flex items-center justify-center"
                style={{ background: C.gold, color: C.ink, fontFamily: 'Bungee, sans-serif', fontSize: '22px', border: `2px solid ${C.ink}` }}
              >
                {(profile.firstName[0] || '') + (profile.lastName[0] || '')}
              </div>
              <div>
                <div style={{ fontFamily: 'Bungee, sans-serif', color: C.ink, fontSize: '16px' }}>
                  @{profile.username || 'nutzername'}
                </div>
                <div className="flex items-center gap-1.5" style={{ color: C.muted, fontSize: '12px' }}>
                  {profile.firstName} {profile.lastName}
                  {!profile.showRealName && (
                    <span className="flex items-center gap-1"><Lock size={10} /> nur für dich sichtbar</span>
                  )}
                </div>
              </div>
            </div>

            <div>
              <div style={{ color: C.ink, fontFamily: 'Bungee, sans-serif', fontSize: '13px', marginBottom: '10px' }}>PERSÖNLICHE ANGABEN</div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label style={{ color: C.muted, fontSize: '10px' }}>Vorname</label>
                  <input
                    value={profile.firstName}
                    onChange={(e) => setProfile({ ...profile, firstName: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg text-sm mt-1"
                    style={{ background: C.surfaceLight, color: C.ink, border: `1px solid ${C.border}` }}
                  />
                </div>
                <div>
                  <label style={{ color: C.muted, fontSize: '10px' }}>Nachname</label>
                  <input
                    value={profile.lastName}
                    onChange={(e) => setProfile({ ...profile, lastName: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg text-sm mt-1"
                    style={{ background: C.surfaceLight, color: C.ink, border: `1px solid ${C.border}` }}
                  />
                </div>
                <div className="col-span-2">
                  <label style={{ color: C.muted, fontSize: '10px' }}>Hobbyname (öffentlich sichtbar statt echtem Namen)</label>
                  <input
                    value={profile.username}
                    onChange={(e) => setProfile({ ...profile, username: e.target.value })}
                    placeholder="z. B. CardCollector92"
                    className="w-full px-3 py-2 rounded-lg text-sm mt-1"
                    style={{ background: C.surfaceLight, color: C.ink, border: `1px solid ${C.border}` }}
                  />
                </div>
                <div className="col-span-2">
                  <label className="flex items-center gap-1.5" style={{ color: C.muted, fontSize: '10px' }}>
                    <MapPin size={11} /> Stadt
                  </label>
                  <input
                    value={profile.city}
                    onChange={(e) => setProfile({ ...profile, city: e.target.value })}
                    placeholder="z. B. Schweinfurt"
                    className="w-full px-3 py-2 rounded-lg text-sm mt-1"
                    style={{ background: C.surfaceLight, color: C.ink, border: `1px solid ${C.border}` }}
                  />
                  <div style={{ color: C.muted, fontSize: '10px', marginTop: '4px' }}>
                    Damit findest du Sammler in deiner Nähe — schau mal unter "Entdecken", ob schon jemand aus deiner Stadt dabei ist.
                  </div>
                </div>
                <div className="col-span-2">
                  <label style={{ color: C.muted, fontSize: '10px' }}>Lieblingsverein</label>
                  <select
                    value={profile.favoriteClub}
                    onChange={(e) => setProfile({ ...profile, favoriteClub: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg text-sm mt-1"
                    style={{ background: C.surfaceLight, color: C.ink, border: `1px solid ${C.border}` }}
                  >
                    {Object.keys(CLUBS).map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div className="col-span-2">
                  <label style={{ color: C.muted, fontSize: '10px' }}>Kurze Bio (optional)</label>
                  <textarea
                    value={profile.bio}
                    onChange={(e) => setProfile({ ...profile, bio: e.target.value })}
                    placeholder="Sammle seit 2019 vor allem Bundesliga-Rookies..."
                    rows={2}
                    className="w-full px-3 py-2 rounded-lg text-sm mt-1"
                    style={{ background: C.surfaceLight, color: C.ink, border: `1px solid ${C.border}` }}
                  />
                </div>
              </div>
            </div>

            <div>
              <div style={{ color: C.ink, fontFamily: 'Bungee, sans-serif', fontSize: '13px', marginBottom: '10px' }}>SICHTBARKEIT</div>
              <div className="flex flex-col gap-2">
                <label className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs" style={{ background: C.surfaceLight, border: `1px solid ${C.border}`, color: C.ink }}>
                  <input type="checkbox" checked={profile.isPublic} onChange={(e) => setProfile({ ...profile, isPublic: e.target.checked })} />
                  Profil öffentlich (unter "Entdecken" für andere Sammler sichtbar)
                  {!profile.isPublic && (
                    <span className="flex items-center gap-1 ml-auto" style={{ color: C.muted }}><Lock size={11} /> nur du siehst dein Profil</span>
                  )}
                </label>
                <label
                  className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs"
                  style={{ background: C.surfaceLight, border: `1px solid ${C.border}`, color: profile.isPublic ? C.ink : C.muted, opacity: profile.isPublic ? 1 : 0.5 }}
                >
                  <input
                    type="checkbox"
                    checked={profile.showRealName}
                    disabled={!profile.isPublic}
                    onChange={(e) => setProfile({ ...profile, showRealName: e.target.checked })}
                  />
                  Echten Namen öffentlich zeigen
                  {!profile.showRealName && (
                    <span className="flex items-center gap-1 ml-auto" style={{ color: C.muted }}><Lock size={11} /> standardmäßig aus — andere sehen nur "@{profile.username || 'nutzername'}"</span>
                  )}
                </label>
              </div>
              <div style={{ color: C.muted, fontSize: '10px', marginTop: '8px' }}>
                Einzelne Karten kannst du unabhängig davon über "Öffentlich sichtbar" in der Kartenansicht ausblenden.
              </div>
            </div>

            <div className="flex items-center gap-3 pt-2" style={{ borderTop: `1px solid ${C.border}` }}>
              <button
                onClick={saveProfile}
                className="px-4 py-2 rounded-lg text-sm font-semibold mt-4"
                style={{ background: C.gold, color: C.ink }}
              >
                {profileSaved ? 'Gespeichert ✓' : 'Profil speichern'}
              </button>
              <button
                onClick={handleSignOut}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold mt-4"
                style={{ background: 'transparent', border: `1px solid ${C.danger}`, color: C.danger }}
              >
                <LogOut size={14} /> Abmelden
              </button>
            </div>
          </div>
        )}
      </div>

      <footer className="max-w-5xl mx-auto px-3 sm:px-5 py-6 flex items-center gap-4" style={{ borderTop: `1px solid ${C.border}` }}>
        <a href="/impressum" style={{ color: C.muted, fontSize: '11px', textDecoration: 'none' }}>Impressum</a>
        <a href="/datenschutz" style={{ color: C.muted, fontSize: '11px', textDecoration: 'none' }}>Datenschutz</a>
      </footer>

      {/* Detail modal */}
      {selectedEntry && (
        <div
          className="fixed inset-0 flex items-center justify-center p-3 sm:p-6 z-50"
          style={{ background: 'rgba(0,0,0,0.6)' }}
          onClick={() => setSelectedEntry(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="rounded-2xl p-5 w-full max-w-sm overflow-y-auto"
            style={{ background: C.surface, border: '1px solid #DFC98D', maxHeight: '90vh' }}
          >
            <div className="flex items-center justify-between mb-3">
              <span style={{ fontFamily: 'Bungee, sans-serif', color: C.ink, fontSize: '15px' }}>{selectedEntry.player}</span>
              <div className="flex items-center gap-2">
                {ownedMap[selectedEntry.id] && (
                  <button onClick={() => toggleFavorite(selectedEntry.id)} title="Favorit">
                    <Star
                      size={18}
                      color={ownedMap[selectedEntry.id].isFavorite ? C.gold : C.muted}
                      fill={ownedMap[selectedEntry.id].isFavorite ? C.gold : 'none'}
                    />
                  </button>
                )}
                <button onClick={() => setSelectedEntry(null)}><X size={16} color={C.muted} /></button>
              </div>
            </div>
            <div className="w-32 mx-auto mb-4">
              <Card entry={selectedEntry} owned={ownedMap[selectedEntry.id]} onClick={() => {}} photo={photos[selectedEntry.id]?.front} />
            </div>
            <div className="flex flex-col gap-2 text-xs" style={{ color: C.ink }}>
              <div className="flex justify-between"><span style={{ color: C.muted }}>Verein</span><span>{selectedEntry.club}</span></div>
              <div className="flex justify-between"><span style={{ color: C.muted }}>Saison</span><span>{selectedEntry.season}</span></div>
              <div className="flex justify-between"><span style={{ color: C.muted }}>Set</span><span>{setById(selectedEntry.setId)?.name}</span></div>
              <div className="flex justify-between"><span style={{ color: C.muted }}>Hersteller</span><span>{setById(selectedEntry.setId)?.manufacturer}</span></div>
              <div className="flex justify-between"><span style={{ color: C.muted }}>Seltenheit</span><span>{selectedEntry.rarity}{selectedEntry.auto && !selectedEntry.rarity.includes('Autograph') ? ' · Autograph' : ''}{selectedEntry.rookie ? ' · Rookie Card' : ''}</span></div>
              <div className="flex justify-between"><span style={{ color: C.muted }}>Auflage</span><span>{formatSerial(selectedEntry)}</span></div>
              {ownedMap[selectedEntry.id] && selectedEntry.rarity !== 'Base' && selectedEntry.num == null && (
                <div className="flex items-center gap-2 mt-1">
                  <span style={{ color: C.muted, fontSize: '11px', flexShrink: 0 }}>Gezogene Seriennummer eintragen</span>
                  <input
                    type="number"
                    min="1"
                    max={selectedEntry.print || undefined}
                    placeholder="z. B. 21"
                    onChange={(e) => updateSerialNum(selectedEntry.id, e.target.value)}
                    className="px-2 py-1 rounded text-xs flex-1"
                    style={{ background: C.surfaceLight, border: `1px solid ${C.border}`, color: C.ink }}
                  />
                </div>
              )}
              {ownedMap[selectedEntry.id] && (
                <div className="flex justify-between"><span style={{ color: C.muted }}>Zustand</span><span>{ownedMap[selectedEntry.id].cond}</span></div>
              )}
              {ownedMap[selectedEntry.id] && (
                <div className="flex justify-between"><span style={{ color: C.muted }}>Ankaufspreis</span><span>€{ownedMap[selectedEntry.id].price ?? 0}</span></div>
              )}
            </div>

            {ownedMap[selectedEntry.id] && (
              <div className="mt-3 flex items-center gap-2">
                <span style={{ color: C.muted, fontSize: '11px', flexShrink: 0 }}>Gewünschter Verkaufspreis</span>
                <div className="flex items-center gap-1 px-2 py-1 rounded-lg flex-1" style={{ background: C.surfaceLight, border: `1px solid ${C.border}` }}>
                  <span style={{ fontSize: '12px', color: C.muted }}>€</span>
                  <input
                    type="number"
                    value={ownedMap[selectedEntry.id].sellPrice ?? ''}
                    onChange={(e) => updateSellPrice(selectedEntry.id, e.target.value)}
                    placeholder="—"
                    className="bg-transparent flex-1 text-xs"
                    style={{ color: C.ink }}
                  />
                </div>
              </div>
            )}

            {ownedMap[selectedEntry.id] && (
              <label className="mt-3 flex items-center gap-2 px-3 py-2 rounded-lg text-xs" style={{ background: C.surfaceLight, border: `1px solid ${C.border}`, color: C.ink }}>
                <input type="checkbox" checked={ownedMap[selectedEntry.id].isPublic !== false} onChange={() => togglePublic(selectedEntry.id)} />
                Öffentlich sichtbar
                {ownedMap[selectedEntry.id].isPublic === false && (
                  <span className="flex items-center gap-1 ml-auto" style={{ color: C.muted }}><Lock size={11} /> nur für dich</span>
                )}
              </label>
            )}

            {ownedMap[selectedEntry.id] && (
              <div className="mt-3">
                <div style={{ fontSize: '11px', color: C.muted, marginBottom: '6px' }}>Eigene Fotos (Echtheits- &amp; Zustandsnachweis)</div>
                <div className="grid grid-cols-2 gap-2">
                  {['front', 'back'].map((side) => {
                    const photo = photos[selectedEntry.id]?.[side];
                    const inputId = `photo-${side}-${selectedEntry.id}`;
                    return (
                      <div key={side} className="relative">
                        {photo ? (
                          <div className="relative rounded-lg overflow-hidden" style={{ border: `1px solid ${C.border}` }}>
                            <img src={photo} alt={side === 'front' ? 'Vorderseite' : 'Rückseite'} className="w-full object-cover" style={{ aspectRatio: '5/7' }} />
                            <button
                              onClick={() => removePhoto(selectedEntry.id, side)}
                              className="absolute top-1 right-1 w-5 h-5 rounded-full flex items-center justify-center"
                              style={{ background: 'rgba(28,26,21,0.7)', color: '#FFFCF2' }}
                            >
                              <X size={11} />
                            </button>
                          </div>
                        ) : (
                          <label
                            htmlFor={inputId}
                            className="flex flex-col items-center justify-center gap-1 rounded-lg cursor-pointer"
                            style={{ border: `1.5px dashed ${C.border}`, aspectRatio: '5/7', color: C.muted }}
                          >
                            <Camera size={16} />
                            <span style={{ fontSize: '10px' }}>{side === 'front' ? 'Vorderseite' : 'Rückseite'}</span>
                            <input
                              id={inputId}
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => handlePhotoCapture(selectedEntry.id, side, e.target.files?.[0])}
                            />
                          </label>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="mt-4 flex items-center gap-2 px-3 py-2 rounded-lg" style={{ background: C.surfaceLight }}>
              <Sparkles size={13} color={C.gold} />
              <span style={{ fontSize: '11px', color: C.muted }}>KI-Schätzwert folgt in Phase 2 — aktuell manueller Preis</span>
            </div>

            {ownedMap[selectedEntry.id] && (
              <button
                onClick={() => removeFromCollection(selectedEntry.id)}
                className="mt-4 w-full flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-semibold"
                style={{ background: 'transparent', border: `1px solid ${C.danger}`, color: C.danger }}
              >
                <Trash2 size={13} /> Aus Sammlung entfernen
              </button>
            )}
            {!ownedMap[selectedEntry.id] && view === 'entdecken' && (
              <div className="mt-4 flex items-center gap-1.5 text-xs" style={{ color: C.muted }}>
                <ShieldCheck size={13} /> Teil der Sammlung eines anderen Nutzers
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
