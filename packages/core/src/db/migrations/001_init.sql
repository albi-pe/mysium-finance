-- Amounts are integer Rappen (bigint). Every row carries owner (the identity provider's username).
create table if not exists files (
  id uuid primary key default gen_random_uuid(),
  owner text not null,
  sha256 text not null,
  name text not null,
  mime text not null,
  size integer not null,
  kind text not null,
  uploaded_at timestamptz not null default now(),
  unique (owner, sha256)
);

create table if not exists parses (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null references files(id) on delete cascade,
  parser text not null,
  parser_version integer not null,
  status text not null check (status in ('ok', 'review', 'failed')),
  checks jsonb not null default '[]',
  pages jsonb not null default '[]',
  summary jsonb not null default '{}',
  error text,
  current boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists parses_file on parses (file_id) where current;

create table if not exists accounts (
  id uuid primary key default gen_random_uuid(),
  owner text not null,
  kind text not null check (kind in ('account', 'card')),
  number text not null,
  name text,
  unique (owner, number)
);

create table if not exists statements (
  id uuid primary key default gen_random_uuid(),
  owner text not null,
  account_id uuid not null references accounts(id),
  file_id uuid not null references files(id) on delete cascade,
  period_start date,
  period_end date,
  opening bigint not null,
  closing bigint not null,
  reconciled boolean not null
);

create table if not exists transactions (
  id uuid primary key default gen_random_uuid(),
  owner text not null,
  account_id uuid not null references accounts(id),
  file_id uuid not null references files(id) on delete cascade,
  booking_date date not null,
  value_date date,
  purchase_date date,
  amount bigint not null,
  currency text not null default 'CHF',
  text text not null,
  details text[] not null default '{}',
  counterparty text,
  category_hint text,
  fx jsonb,
  boxes jsonb not null default '[]',
  dedupe_key text not null,
  unique (owner, dedupe_key)
);
create index if not exists transactions_date on transactions (owner, booking_date desc);

-- The job queue. Workers claim with FOR UPDATE SKIP LOCKED and hold a lease;
-- `requires = 'llm'` jobs are only claimed while the inference endpoint answers.
create table if not exists jobs (
  id bigserial primary key,
  kind text not null,
  payload jsonb not null,
  requires text not null default 'cpu' check (requires in ('cpu', 'llm')),
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  attempts integer not null default 0,
  max_attempts integer not null default 5,
  run_after timestamptz not null default now(),
  lease_until timestamptz,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists jobs_claim on jobs (requires, run_after) where status = 'queued';

create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now());
