-- Investment detail from fund documents. The cash side of every row here is
-- also a booking in the monthly account statement; these tables add what the
-- statement lacks (ISIN, units, price, commission, withholding tax).
create table if not exists trades (
  id uuid primary key default gen_random_uuid(),
  owner text not null,
  file_id uuid not null references files(id) on delete cascade,
  kind text not null check (kind in ('buy', 'reinvest', 'distribution', 'fee')),
  trade_date date not null,
  isin text,
  name text,
  units numeric(18, 6),
  price numeric(18, 6),
  gross bigint not null,
  commission bigint not null default 0,
  tax bigint not null default 0,
  total bigint not null,
  box jsonb,
  dedupe_key text not null,
  unique (owner, dedupe_key)
);
create index if not exists trades_isin on trades (owner, isin, trade_date);

-- Point-in-time positions from holdings statements (Depotauszug).
create table if not exists holdings (
  id uuid primary key default gen_random_uuid(),
  owner text not null,
  file_id uuid not null references files(id) on delete cascade,
  as_of date not null,
  isin text not null,
  name text not null,
  currency text not null,
  units numeric(18, 6) not null,
  price numeric(18, 6) not null,
  value bigint not null,
  box jsonb,
  unique (owner, as_of, isin)
);
