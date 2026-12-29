import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default(''),
  avatarUrl: text('avatar_url').notNull().default(''),
  role: text('role').notNull().default('user'),
  planId: text('plan_id').notNull().default('free'),
  credits: integer('credits').notNull().default(6000),
  totalCreditsUsed: integer('total_credits_used').notNull().default(0),
  isSuspended: boolean('is_suspended').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const subscriptionPlans = pgTable('subscription_plans', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  audience: text('audience').notNull(),
  priceMonthlyUsd: integer('price_monthly_usd').notNull(),
  creditsPerMonth: integer('credits_per_month').notNull(),
  maxResolution: text('max_resolution').notNull(),
  maxDurationSec: integer('max_duration_sec').notNull(),
  maxVariations: integer('max_variations').notNull().default(2),
  featuresJson: text('features_json').notNull(),
  stripePriceId: text('stripe_price_id'),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const providerConfigs = pgTable('provider_configs', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  modality: text('modality').notNull(), // 'video' | 'image'
  description: text('description').notNull().default(''),
  isEnabled: boolean('is_enabled').notNull().default(true),
  envKeyName: text('env_key_name').notNull(),
  modelsJson: text('models_json').notNull(),
  costMultiplier: integer('cost_multiplier').notNull().default(100),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const generations = pgTable('generations', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  type: text('type').notNull(), // 'text_to_video' | 'image_to_video' | 'text_to_image'
  provider: text('provider').notNull(),
  model: text('model').notNull(),
  prompt: text('prompt').notNull(),
  enhancedPrompt: text('enhanced_prompt'),
  aspectRatio: text('aspect_ratio').notNull().default('16:9'),
  durationSec: integer('duration_sec'),
  resolution: text('resolution').notNull().default('720p'),
  quality: text('quality'),
  style: text('style'),
  animationPreset: text('animation_preset'),
  variations: integer('variations').notNull().default(1),
  sourceImageFilename: text('source_image_filename'),
  outputFilesJson: text('output_files_json').notNull().default('[]'),
  externalJobId: text('external_job_id'),
  status: text('status').notNull().default('queued'), // 'queued' | 'processing' | 'completed' | 'failed'
  errorMessage: text('error_message'),
  creditsCost: integer('credits_cost').notNull().default(0),
  creditsRefunded: boolean('credits_refunded').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at'),
});

export const creditTransactions = pgTable('credit_transactions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  generationId: integer('generation_id').references(() => generations.id, {
    onDelete: 'set null',
  }),
  amount: integer('amount').notNull(),
  reason: text('reason').notNull(),
  balanceAfter: integer('balance_after').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const promptEnhancements = pgTable('prompt_enhancements', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  originalPrompt: text('original_prompt').notNull(),
  enhancedPrompt: text('enhanced_prompt').notNull(),
  stylePreset: text('style_preset').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const supportTickets = pgTable('support_tickets', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  status: text('status').notNull().default('open'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const orangeMoneySettings = pgTable('orange_money_settings', {
  id: integer('id').primaryKey().default(1),
  isEnabled: boolean('is_enabled').notNull().default(false),
  phoneNumber: text('phone_number').notNull().default(''),
  accountName: text('account_name').notNull().default(''),
  currency: text('currency').notNull().default('SLE'),
  exchangeNote: text('exchange_note').notNull().default(''),
  instructions: text('instructions')
    .notNull()
    .default(
      'Send the exact amount to our Orange Money number, then submit your sender phone number and the Transaction ID from your confirmation SMS.',
    ),
  planPricesLocalJson: text('plan_prices_local_json').notNull().default('{}'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const orangeMoneyPayments = pgTable('orange_money_payments', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  planId: text('plan_id')
    .references(() => subscriptionPlans.id)
    .notNull(),
  amountUsd: integer('amount_usd').notNull(),
  amountLocal: text('amount_local').notNull().default(''),
  creditsToGrant: integer('credits_to_grant').notNull(),
  senderPhone: text('sender_phone').notNull(),
  transactionRef: text('transaction_ref').notNull().unique(),
  userNote: text('user_note').notNull().default(''),
  adminNote: text('admin_note').notNull().default(''),
  status: text('status').notNull().default('pending'),
  reviewedBy: integer('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
  reviewedAt: timestamp('reviewed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const chatMessages = pgTable('chat_messages', {
  id: serial('id').primaryKey(),
  clientUserId: integer('client_user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  senderUserId: integer('sender_user_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  senderRole: text('sender_role').notNull(), // 'user' | 'admin'
  body: text('body').notNull(),
  isReadByAdmin: boolean('is_read_by_admin').notNull().default(false),
  isReadByUser: boolean('is_read_by_user').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  generations: many(generations),
  creditTransactions: many(creditTransactions),
  promptEnhancements: many(promptEnhancements),
  supportTickets: many(supportTickets),
}));

export const generationsRelations = relations(generations, ({ one }) => ({
  user: one(users, {
    fields: [generations.userId],
    references: [users.id],
  }),
}));

export const creditTransactionsRelations = relations(creditTransactions, ({ one }) => ({
  user: one(users, {
    fields: [creditTransactions.userId],
    references: [users.id],
  }),
  generation: one(generations, {
    fields: [creditTransactions.generationId],
    references: [generations.id],
  }),
}));
