import { integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const ritualRecords = sqliteTable('ritual_records', {
 id: text('id').primaryKey(), kind: text('kind').notNull(), revision: integer('revision').notNull(),
 payload: text('payload').notNull(), updatedAt: text('updated_at').notNull(), lastMutationId: text('last_mutation_id').notNull(),
});

export const catalogMovies = sqliteTable('catalog_movies', {
 id: integer('id').primaryKey(), payload: text('payload').notNull(),
});
export const roomState = sqliteTable('room_state', {
 id: integer('id').primaryKey(), revision: integer('revision').notNull().default(0),
 payload: text('payload').notNull(), updatedAt: text('updated_at').notNull(),
});
export const roomMembers = sqliteTable('room_members', {
 userId: text('user_id').primaryKey(), role: text('role').notNull(), joinedAt: text('joined_at').notNull(),
}, table => [uniqueIndex('one_member_per_role').on(table.role)]);
export const roomInvites = sqliteTable('room_invites', {
 tokenHash: text('token_hash').primaryKey(), expiresAt: text('expires_at').notNull(),
 createdBy: text('created_by').notNull(), usedBy: text('used_by'), usedAt: text('used_at'),
});

// Username/password authentication. Existing room/history tables remain unchanged.
export const authUsers = sqliteTable('auth_users', {
 id: text('id').primaryKey(), name: text('name').notNull(), email: text('email').notNull().unique(),
 emailVerified: integer('email_verified',{mode:'boolean'}).notNull().default(false), image: text('image'),
 createdAt: integer('created_at',{mode:'timestamp_ms'}).notNull(), updatedAt: integer('updated_at',{mode:'timestamp_ms'}).notNull(),
 username: text('username').unique(), displayUsername: text('display_username'),
});
export const authSessions = sqliteTable('auth_sessions', {
 id: text('id').primaryKey(), expiresAt: integer('expires_at',{mode:'timestamp_ms'}).notNull(),
 token: text('token').notNull().unique(), createdAt: integer('created_at',{mode:'timestamp_ms'}).notNull(),
 updatedAt: integer('updated_at',{mode:'timestamp_ms'}).notNull(), ipAddress: text('ip_address'), userAgent: text('user_agent'),
 userId: text('user_id').notNull().references(()=>authUsers.id,{onDelete:'cascade'}),
});
export const authAccounts = sqliteTable('auth_accounts', {
 id: text('id').primaryKey(), accountId: text('account_id').notNull(), providerId: text('provider_id').notNull(),
 userId: text('user_id').notNull().references(()=>authUsers.id,{onDelete:'cascade'}),
 accessToken: text('access_token'), refreshToken: text('refresh_token'), idToken: text('id_token'),
 accessTokenExpiresAt: integer('access_token_expires_at',{mode:'timestamp_ms'}), refreshTokenExpiresAt: integer('refresh_token_expires_at',{mode:'timestamp_ms'}),
 scope: text('scope'), password: text('password'), createdAt: integer('created_at',{mode:'timestamp_ms'}).notNull(),
 updatedAt: integer('updated_at',{mode:'timestamp_ms'}).notNull(),
});
export const authVerifications = sqliteTable('auth_verifications', {
 id: text('id').primaryKey(), identifier: text('identifier').notNull(), value: text('value').notNull(),
 expiresAt: integer('expires_at',{mode:'timestamp_ms'}).notNull(), createdAt: integer('created_at',{mode:'timestamp_ms'}).notNull(),
 updatedAt: integer('updated_at',{mode:'timestamp_ms'}).notNull(),
});
export const authRateLimits = sqliteTable('auth_rate_limits', {
 id: text('id').primaryKey(), key: text('key').notNull().unique(), count: integer('count').notNull(),
 lastRequest: integer('last_request').notNull(),
});
export const sharedLogin = sqliteTable('shared_login', {
 id: integer('id').primaryKey(), authUserId: text('auth_user_id').unique().references(()=>authUsers.id),
 memberUserId: text('member_user_id').notNull().references(()=>roomMembers.userId),
 reservationToken: text('reservation_token').notNull(), createdAt: text('created_at').notNull(),
});
