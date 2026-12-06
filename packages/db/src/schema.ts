import { int, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** Drizzle schema mirroring migrations/0001_init.sql. Column names match the SQL exactly. */

export const accounts = sqliteTable('accounts', {
  id: text('id').primaryKey(),
  profileId: text('profile_id').notNull(),
  currency: text('currency').notNull(),
  kind: text('kind').notNull(),
  institution: text('institution').notNull(),
  last4: text('last4'),
  smsSenders: text('sms_senders').notNull(),
  archived: int('archived').notNull().default(0),
});

export const categories = sqliteTable('categories', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  kind: text('kind').notNull(),
});

export const categoryRules = sqliteTable('category_rules', {
  id: text('id').primaryKey(),
  categoryId: text('category_id').notNull(),
  keywords: text('keywords').notNull(),
  accountId: text('account_id'),
});

export const rawMessages = sqliteTable('raw_messages', {
  id: text('id').primaryKey(),
  sender: text('sender').notNull(),
  body: text('body').notNull(),
  receivedAt: text('received_at').notNull(),
});

export const entries = sqliteTable('entries', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  kind: text('kind').notNull(),
  amountMinor: int('amount_minor').notNull(),
  currency: text('currency').notNull(),
  occurredAt: text('occurred_at').notNull(),
  merchant: text('merchant'),
  categoryId: text('category_id'),
  source: text('source').notNull(),
  transferId: text('transfer_id'),
  rawMessageId: text('raw_message_id'),
  note: text('note'),
});

export const candidates = sqliteTable('candidates', {
  id: text('id').primaryKey(),
  rawMessageId: text('raw_message_id').notNull(),
  accountId: text('account_id').notNull(),
  amountMinor: int('amount_minor').notNull(),
  currency: text('currency').notNull(),
  merchant: text('merchant'),
  occurredAt: text('occurred_at').notNull(),
  suggestedCategoryId: text('suggested_category_id'),
});

export const logEvents = sqliteTable('log_events', {
  id: int('id').primaryKey({ autoIncrement: true }),
  recordedAt: text('recorded_at').notNull(),
  payload: text('payload').notNull(),
});

export const appSettings = sqliteTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});
