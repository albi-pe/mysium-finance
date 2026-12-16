-- Per-device tokens for the iOS share-sheet Shortcut. Only the SHA-256 is stored;
-- the plaintext is shown once at creation.
create table if not exists ingest_tokens (
  id uuid primary key default gen_random_uuid(),
  owner text not null,
  name text not null,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index if not exists ingest_tokens_owner on ingest_tokens (owner);
