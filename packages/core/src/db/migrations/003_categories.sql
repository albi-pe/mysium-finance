-- Categories: a fixed two-level Swiss preset (owner = '*'), modelled on the BFS household
-- budget survey (HABE). Users may add their own (owner = username) later.
create table if not exists categories (
  id text primary key,                 -- stable key, e.g. 'food.groceries'
  owner text not null default '*',
  parent_id text references categories(id),
  name text not null,
  kind text not null check (kind in ('expense', 'income', 'transfer', 'savings')),
  sort integer not null default 0
);

create table if not exists rules (
  id uuid primary key default gen_random_uuid(),
  owner text not null,
  field text not null check (field in ('merchant', 'counterparty', 'text', 'hint')),
  pattern text not null,               -- case-insensitive substring
  category_id text not null references categories(id),
  created_at timestamptz not null default now(),
  unique (owner, field, pattern)
);

alter table transactions add column if not exists merchant text;
alter table transactions add column if not exists category_id text references categories(id);
alter table transactions add column if not exists category_source text
  check (category_source in ('transfer', 'user', 'rule', 'seed', 'model', 'llm'));
alter table transactions add column if not exists category_confidence real;
create index if not exists transactions_category on transactions (owner, category_id);

create table if not exists budgets (
  owner text not null,
  category_id text not null references categories(id),
  monthly_limit bigint not null check (monthly_limit > 0),
  primary key (owner, category_id)
);

create table if not exists goals (
  id uuid primary key default gen_random_uuid(),
  owner text not null,
  name text not null,
  target bigint not null check (target > 0),
  saved bigint not null default 0,
  due date,
  created_at timestamptz not null default now()
);

-- A shared cost and the paybacks that make it net: money in that is a reimbursement
-- is neither income nor the full expense.
create table if not exists reimbursements (
  id uuid primary key default gen_random_uuid(),
  owner text not null,
  expense_id uuid not null references transactions(id) on delete cascade,
  income_id uuid not null references transactions(id) on delete cascade,
  unique (income_id)
);

create table if not exists settings (owner text not null, key text not null, value jsonb not null, primary key (owner, key));
