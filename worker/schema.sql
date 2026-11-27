-- Wingman on D1. Same logical data as the Firestore layout; the owner is uid 'owner' in settings/state/devices
-- (the owner has no users row: its key is the TORN_KEY secret). State and settings are JSON text.
CREATE TABLE IF NOT EXISTS users (
  uid TEXT PRIMARY KEY,            -- 'p<tornId>'
  name TEXT NOT NULL DEFAULT '',
  torn_key_enc TEXT NOT NULL DEFAULT '',
  ff_key_enc TEXT NOT NULL DEFAULT '',
  token_hash TEXT NOT NULL DEFAULT '',
  key_last4 TEXT,
  key_level TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  has_device INTEGER NOT NULL DEFAULT 0,
  last_tick_at INTEGER NOT NULL DEFAULT 0, -- kept for compatibility; no longer written every tick
  backoff_until INTEGER NOT NULL DEFAULT 0, -- set for 10 minutes after a key problem, cleared by PUT /key
  created_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS users_token ON users(token_hash);

CREATE TABLE IF NOT EXISTS settings (uid TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS state (uid TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS devices (
  uid TEXT NOT NULL, token TEXT NOT NULL, platform TEXT NOT NULL DEFAULT 'android', seen INTEGER NOT NULL,
  PRIMARY KEY (uid, token)
);

-- Data that is the same for every player (yata, hist, loot, stocks, stockhist, gyms, calendar, bounties, release, fcmToken, tickLease).
-- at = when it was fetched (seconds); for tickLease it is the time the lease runs out.
CREATE TABLE IF NOT EXISTS shared (k TEXT PRIMARY KEY, json TEXT NOT NULL, at INTEGER NOT NULL DEFAULT 0);

CREATE TABLE IF NOT EXISTS testers (email TEXT PRIMARY KEY, at INTEGER NOT NULL);

-- Fixed-window rate limits (sign-up / key check per IP, tests and checks per user). Old rows are swept hourly.
CREATE TABLE IF NOT EXISTS ratelimit (k TEXT PRIMARY KEY, n INTEGER NOT NULL, reset INTEGER NOT NULL);
