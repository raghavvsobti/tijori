// Generated copy of migrations/*.sql, embedded because a phone has no Node fs to read them with.
// migrations.test.ts fails if this file and the .sql files differ.
export const MIGRATIONS: { id: string; sql: string }[] = [
  {
    id: "0001_init",
    sql: "-- Core tables: one row per domain entity, columns named to match @tijori/core's field names\n-- so repositories can map straight across with no renaming layer.\n\ncreate table accounts (\n  id text primary key,\n  profile_id text not null,\n  currency text not null,\n  kind text not null,\n  institution text not null,\n  last4 text,\n  sms_senders text not null -- JSON array of strings\n);\n\ncreate table categories (\n  id text primary key,\n  name text not null,\n  kind text not null\n);\n\ncreate table category_rules (\n  id text primary key,\n  category_id text not null references categories(id),\n  keywords text not null, -- JSON array of strings\n  account_id text references accounts(id)\n);\n\ncreate table raw_messages (\n  id text primary key,\n  sender text not null,\n  body text not null,\n  received_at text not null\n);\n\ncreate index raw_messages_received_at on raw_messages(received_at);\n\ncreate table entries (\n  id text primary key,\n  account_id text not null references accounts(id),\n  kind text not null,\n  amount_minor integer not null,\n  currency text not null,\n  occurred_at text not null,\n  merchant text,\n  category_id text references categories(id),\n  source text not null,\n  transfer_id text,\n  raw_message_id text references raw_messages(id),\n  note text\n);\n\ncreate index entries_account_id on entries(account_id);\ncreate index entries_occurred_at on entries(occurred_at);\n\ncreate table candidates (\n  id text primary key,\n  raw_message_id text not null references raw_messages(id),\n  account_id text not null references accounts(id),\n  amount_minor integer not null,\n  currency text not null,\n  merchant text,\n  occurred_at text not null,\n  suggested_category_id text references categories(id)\n);\n\ncreate table log_events (\n  id integer primary key autoincrement,\n  recorded_at text not null default (strftime('%Y-%m-%dT%H:%M:%f', 'now')),\n  payload text not null -- JSON-serialized LogEvent\n);\n",
  },
  {
    id: "0002_app_settings",
    sql: "create table app_settings (\n  key text primary key,\n  value text not null\n);\n",
  },
  {
    id: "0003_account_archive",
    sql: "alter table accounts add column archived integer not null default 0;\n",
  },
];
