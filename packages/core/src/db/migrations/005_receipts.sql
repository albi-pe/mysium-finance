-- Receipts, their line items, and the splits a receipt writes onto its bank booking.
-- transaction_splits.category_id references categories (003); the FK is added when both land.
create table if not exists receipts (
  id uuid primary key default gen_random_uuid(),
  owner text not null,
  file_id uuid not null unique references files(id) on delete cascade,
  merchant text,
  receipt_date date,
  total bigint,
  currency text not null default 'CHF',
  payment_hint text,
  matched_transaction_id uuid unique references transactions(id) on delete set null,
  match_score real,
  status text not null default 'pending'
    check (status in ('pending', 'review', 'extracted', 'matched', 'ambiguous', 'unmatched')),
  note text,
  model text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists receipts_owner on receipts (owner, status);

create table if not exists receipt_items (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references receipts(id) on delete cascade,
  position integer not null,
  text text not null,
  qty real,
  amount bigint not null,
  category_label text not null,
  bbox jsonb
);
create index if not exists receipt_items_receipt on receipt_items (receipt_id, position);

create table if not exists transaction_splits (
  id uuid primary key default gen_random_uuid(),
  transaction_id uuid not null references transactions(id) on delete cascade,
  amount bigint not null,
  category_id uuid,
  category_label text,
  source text not null check (source in ('rule', 'model', 'llm', 'user', 'receipt')),
  confidence real,
  receipt_item_id uuid references receipt_items(id) on delete set null
);
create index if not exists transaction_splits_txn on transaction_splits (transaction_id);

-- Small key/value state, e.g. when the inference endpoint last answered.
create table if not exists kv (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
