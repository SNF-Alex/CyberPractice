// Drizzle schema for Neon Postgres
const { pgTable, text, serial, timestamp, uniqueIndex } = require('drizzle-orm/pg-core');

const appSecrets = pgTable(
  'app_secrets',
  {
    id: serial('id').primaryKey(),
    keyName: text('key_name').notNull(),
    keyValue: text('key_value').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({
    keyNameUnique: uniqueIndex('app_secrets_key_name_unique').on(t.keyName),
  })
);

// Wide keys table with explicit columns
const keysWide = pgTable('keys', {
  id: serial('id').primaryKey(),
  'VITE_EMAILJS_SERVICE_ID': text('VITE_EMAILJS_SERVICE_ID'),
  'VITE_EMAILJS_TEMPLATE_ID': text('VITE_EMAILJS_TEMPLATE_ID'),
  'VITE_EMAILJS_PUBLIC_KEY': text('VITE_EMAILJS_PUBLIC_KEY'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

module.exports = { appSecrets, keysWide };
