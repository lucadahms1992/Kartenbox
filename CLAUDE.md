# Kartenbox – Projektkontext für Claude Code

Web-App zum Tracken von Fußball-Sammelkarten (DACH-Fokus). Sets im Katalog: Topps Chrome Bundesliga 25/26 (`s1`, inkl. aller Autogramm-Serien) und Topps Chrome Sapphire Bundesliga 25/26 (`s10`). Geplant: andere Sammlungen entdecken, Marktplatz, KI-Schätzwert.
Besitzer: Luca Dahms (Solo-Projekt, Kommunikation auf Deutsch). Er nennt den Assistenten „Oliver“.

## Stack
- Next.js 14 (App Router), React 18, Tailwind, lucide-react
- Single-File-App `app/page.jsx` (`'use client'`, ~2200 Zeilen)
- Supabase: Auth (E-Mail/Passwort), Postgres mit RLS, Storage-Bucket `card-photos`; Client in `lib/supabaseClient.js`
- Hosting: Vercel, Deploy per `git push` auf `main` (GitHub: lucadahms1992/Kartenbox) → https://kartenbox.vercel.app
- `middleware.js`: HTTP Basic Auth (SITE_USER/SITE_PASSWORD), Header nur ASCII. Zum Aufheben Datei löschen, sobald Impressum/Datenschutz rechtlich bereit sind.
- Env (Vercel + `.env.local`, nie committen): NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SITE_USER, SITE_PASSWORD
- Rechtsseiten: `app/impressum`, `app/datenschutz` (Privatperson; nicht anwaltlich geprüft)

## Supabase-Tabellen
`profiles`, `custom_cards`, `owned_cards` (u.a. cond, price, est_value, sell_price, is_public, front/back_photo_url, serial_num, is_favorite). Schema liegt nicht als Datei vor; bei Änderungen SQL im Supabase-SQL-Editor ausführen.
Katalog: `catalog_sets`, `catalog_pools`, `catalog_parallels`, `catalog_cards` (Schema in `supabase/catalog.sql`, nur lesbar; geschrieben wird nur per Import).

## Katalog
- Quelle sind die CSV-Dateien in `catalog/` (`sets.csv`, je Set `<set-id>/pools.csv`, `parallels.csv`, `cards.csv`; Format im Kopf von `scripts/import-catalog.mjs`).
- `node scripts/import-catalog.mjs --dry-run` prüft, ohne `--dry-run` wird nach Supabase geschrieben (braucht `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`).
  Ohne Schlüssel: `--sql` gibt das SQL aus, das man im Supabase-SQL-Editor ausführt (so wurde der Katalog am 10.12.2026 erstmals eingespielt).
- `lib/catalog.mjs` (`buildCatalogue`) erzeugt daraus die Kartenliste, für App und Import gleich. Pools = Base-Set, Insert-Sets, Autogramm-Serien; jede Pool-Karte existiert in jeder Parallele ihres Pools.
- IDs: Karte `<id>`, Parallele `<id>-<stufe>`, Exemplar `<vorlage>-<seriennr>[-auto]`. Bestehende IDs nie ändern, sonst verlieren Sammlungen Karten. `resolveCatalogueEntry` in page.jsx rekonstruiert Exemplare aus der ID.
- Autogramme sind eigene Pools (kind `autograph`, z. B. „Autograph“, „Dual Autographs“). Den alten Schalter „Mit Autogramm“ im Massenupload gibt es nicht mehr; bestehende `-auto`-IDs aus dem Base-Set werden weiter aufgelöst.
- Dual/Triple/Superior/Gold Magic wurden aus dem mehrspaltigen Checklisten-PDF zusammengesetzt; bei „/25 or less“-Serien ist `base_print` die Höchstauflage.
- Neue Sets: offizielle Checkliste (Topps/Beckett/checklistinsider) in die CSV-Struktur übertragen. Keine Daten von TCDB oder CardSight (Nutzungsbedingungen verbieten das).
- Lokal (`npm run dev`) läuft ein Demo-Modus ohne Login und ohne Passwortschutz (Sammlung = `MY_OWNED`); abschalten mit `NEXT_PUBLIC_DEMO_MODE=false`.

## WICHTIG: Stand-Abweichung
- Das Repo (gepusht) enthält Favoriten, Impressum/Datenschutz, Passwortschutz, Foto-Upload.
- Deployt am 10.12.2026: Insert-Parallelen, White/Lava-Refractor, Ultrabeam /50 (laut Checklisten eigentlich unnummeriert, in `catalog/s1/pools.csv` änderbar), Pool-Auswahl im Massenupload, Katalog aus Supabase. Katalog-Tabellen sind in Supabase angelegt und befüllt (10.12.2026).

## Arbeitsregeln
- Änderungen erst zeigen/prüfen, nicht ungefragt pushen; Deploy erst, wenn Luca „deployen“ sagt.
- Bilder von Topps/Panini nicht verwenden; nur Nutzerfotos.
- Erst Topps Chrome Bundesliga 25/26 fertigstellen, bevor weitere Sets folgen.
- Rechtliches: kein Rechtsrat.

## Offene Punkte
- Autogramm-/Sapphire-Katalog ist in Supabase, der passende Code (Commit „Autogramm-Serien und Topps Chrome Sapphire …“) ist noch nicht deployt
- Supabase Free pausiert das Projekt bei Inaktivität (zuletzt bis 10.12.2026 pausiert) → ggf. Upgrade oder regelmäßige Nutzung
- „Entdecken“ an echte Nutzer anbinden, „Passwort vergessen“
- Marktplatz, KI-Schätzwert
- Basic-Auth entfernen, Rechtstexte prüfen lassen
