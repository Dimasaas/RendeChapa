import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const admins = sqliteTable('admins', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const companies = sqliteTable('companies', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  cnpj: text('cnpj').unique(),
  email: text('email'),
  phone: text('phone'),
  address: text('address'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  companyId: integer('company_id').references(() => companies.id),
  role: text('role').notNull().default('user'), // 'user' | 'admin' (company admin)
  status: text('status').notNull().default('pending'), // 'pending', 'active', 'suspended'
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const sessions = sqliteTable('sessions', {
  id: text('id').primaryKey(),
  userId: integer('user_id').references(() => users.id),
  adminId: integer('admin_id').references(() => admins.id),
  expiresAt: integer('expires_at').notNull(),
});

// === CORE ERP: Cutting Plan ===

export const cuttingPlans = sqliteTable('cutting_plans', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  companyId: integer('company_id').notNull().references(() => companies.id),
  createdBy: integer('created_by').references(() => users.id),
  name: text('name').notNull(),
  status: text('status').notNull().default('draft'), // 'draft' | 'active' | 'completed'
  materialType: text('material_type'), // e.g. 'Aço', 'Alumínio', 'Madeira'
  sheetWidth: integer('sheet_width'),   // mm
  sheetHeight: integer('sheet_height'), // mm
  valueReais: integer('value_reais').default(0), // job value in cents (R$ x 100)
  notes: text('notes'),
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const cutPieces = sqliteTable('cut_pieces', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  planId: integer('plan_id').notNull().references(() => cuttingPlans.id),
  label: text('label'),        // optional description / part name
  width: integer('width').notNull(),   // mm
  height: integer('height').notNull(), // mm
  quantity: integer('quantity').notNull().default(1),
  sortOrder: integer('sort_order').default(0),
});

// === Subscription Plans ===

export const subscriptionPlans = sqliteTable('subscription_plans', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),          // '30 Dias', '6 Meses', '1 Ano'
  durationDays: integer('duration_days').notNull(), // 30, 180, 365
  priceReais: integer('price_reais').notNull(),     // price in cents (R$ x 100)
  description: text('description'),
  isActive: integer('is_active').notNull().default(1), // 1 = available
});

export const companySubscriptions = sqliteTable('company_subscriptions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  companyId: integer('company_id').notNull().references(() => companies.id),
  planId: integer('plan_id').notNull().references(() => subscriptionPlans.id),
  startsAt: text('starts_at').notNull(),
  expiresAt: text('expires_at').notNull(),
  status: text('status').notNull().default('active'), // 'active' | 'expired' | 'cancelled'
  createdAt: text('created_at').notNull().default(sql`CURRENT_TIMESTAMP`),
});
