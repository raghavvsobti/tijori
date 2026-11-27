-- Core tables: one row per domain entity, columns named to match @tijori/core's field names
-- so repositories can map straight across with no renaming layer.

create table accounts (
  id text primary key,
  profile_id text not null,
  currency text not null,
  kind text not null,
  institution text not null,
  last4 text,
  sms_senders text not null -- JSON array of strings
);

create table categories (
  id text primary key,
  name text not null,
  kind text not null
);

create table category_rules (
  id text primary key,
  category_id text not null references categories(id),
  keywords text not null, -- JSON array of strings
  account_id text references accounts(id)
);

create table raw_messages (
  id text primary key,
  sender text not null,
  body text not null,
  received_at text not null
);

create index raw_messages_received_at on raw_messages(received_at);

create table entries (
  id text primary key,
  account_id text not null references accounts(id),
  kind text not null,
  amount_minor integer not null,
  currency text not null,
  occurred_at text not null,
  merchant text,
  category_id text references categories(id),
  source text not null,
  transfer_id text,
  raw_message_id text references raw_messages(id),
  note text
);

create index entries_account_id on entries(account_id);
create index entries_occurred_at on entries(occurred_at);

create table candidates (
  id text primary key,
  raw_message_id text not null references raw_messages(id),
  account_id text not null references accounts(id),
  amount_minor integer not null,
  currency text not null,
  merchant text,
  occurred_at text not null,
  suggested_category_id text references categories(id)
);

create table log_events (
  id integer primary key autoincrement,
  recorded_at text not null default (strftime('%Y-%m-%dT%H:%M:%f', 'now')),
  payload text not null -- JSON-serialized LogEvent
);
