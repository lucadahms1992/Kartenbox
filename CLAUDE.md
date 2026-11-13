# Kartenbox – Projektkontext für Claude Code

Web-App zum Tracken von Fußball-Sammelkarten (DACH-Fokus). Aktuell Set: Topps Chrome Bundesliga 25/26 (Set-ID `s1`). Geplant: andere Sammlungen entdecken, Marktplatz, KI-Schätzwert.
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

## Datenmodell in page.jsx
CLUBS, RARITY_ORDER, PARALLEL_COLORS, FIXED_PRINT_RUNS, SETS, BASE_CARDS (101), REFRACTOR/WAVE/LAVA/ALL_NUMBERED_TIERS, `expandParallels`, INSERT_SETS, `buildInsertCards`, CATALOGUE (~3800 Karten, IDs eindeutig). Parallelen starten mit `num=null`; Spieler-Suche klappt 1..N einzeln auf. Autogramm-Achse über `-auto`-IDs. Seriennummern: `formatSerial`, `pushKnownSerial`.

## WICHTIG: Stand-Abweichung
- Das Repo (gepusht) enthält Favoriten, Impressum/Datenschutz, Passwortschutz, Foto-Upload.
- NICHT im Repo: Insert-Parallelen (`INSERT_PARALLEL_TIERS`, Ultrabeam /50 via `INSERT_BASE_PRINT_OVERRIDE`), White/Lava-Refractor-Ergänzungen, Pool-Auswahl im Massenupload. Diese stecken nur in `kartenbox-prototype.jsx` (Vorschau-Variante ohne Supabase, mit Demo-Daten). Diese Teile müssen in `app/page.jsx` übernommen werden (Supabase-Logik dort beibehalten).

## Arbeitsregeln
- Änderungen erst zeigen/prüfen, nicht ungefragt pushen; Deploy erst, wenn Luca „deployen“ sagt.
- Bilder von Topps/Panini nicht verwenden; nur Nutzerfotos.
- Erst Topps Chrome Bundesliga 25/26 fertigstellen, bevor weitere Sets folgen.
- Rechtliches: kein Rechtsrat.

## Offene Punkte
- Insert-Parallelen etc. ins Repo übernehmen und deployen
- Wild Jungle / Let's Go-Parallelen, Base-Autographs/Dual/Triple/Chrome Superior, Sapphire
- „Entdecken“ an echte Nutzer anbinden, „Passwort vergessen“
- Marktplatz, KI-Schätzwert
- Basic-Auth entfernen, Rechtstexte prüfen lassen
