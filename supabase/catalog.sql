-- Katalog-Tabellen für Kartenbox. Einmal im Supabase-SQL-Editor ausführen, danach befüllt
-- `node scripts/import-catalog.mjs` die Tabellen aus den CSV-Dateien in `catalog/`.
-- Lesen darf jeder (auch ohne Login), schreiben nur der Import mit dem service_role-Schlüssel.

create table if not exists catalog_sets (
  id text primary key,
  name text not null,
  manufacturer text,
  year text,
  sort int not null default 0
);

create table if not exists catalog_pools (
  set_id text not null references catalog_sets(id) on delete cascade,
  pool text not null,
  kind text not null check (kind in ('base', 'insert', 'autograph')),
  base_print int,
  sort int not null default 0,
  primary key (set_id, pool)
);

create table if not exists catalog_parallels (
  set_id text not null,
  pool text not null,
  name text not null,
  print int,
  numbered boolean not null default true,
  sort int not null default 0,
  primary key (set_id, pool, name),
  foreign key (set_id, pool) references catalog_pools(set_id, pool) on delete cascade
);

create table if not exists catalog_cards (
  id text primary key,
  set_id text not null,
  pool text not null,
  num int not null,
  player text not null,
  club text,
  rookie boolean not null default false,
  auto boolean not null default false,
  foreign key (set_id, pool) references catalog_pools(set_id, pool) on delete cascade
);

alter table catalog_sets enable row level security;
alter table catalog_pools enable row level security;
alter table catalog_parallels enable row level security;
alter table catalog_cards enable row level security;

drop policy if exists "Katalog lesbar" on catalog_sets;
drop policy if exists "Katalog lesbar" on catalog_pools;
drop policy if exists "Katalog lesbar" on catalog_parallels;
drop policy if exists "Katalog lesbar" on catalog_cards;
create policy "Katalog lesbar" on catalog_sets for select using (true);
create policy "Katalog lesbar" on catalog_pools for select using (true);
create policy "Katalog lesbar" on catalog_parallels for select using (true);
create policy "Katalog lesbar" on catalog_cards for select using (true);
