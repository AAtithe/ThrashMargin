-- The portal's complete database schema: every table the five games and the portal use.
--
-- This is the source of truth for rebuilding the database from nothing (a new Supabase project, a
-- restore, a test database). Paste it into the Supabase SQL editor, or `psql $DATABASE_URL -f
-- db/schema.sql`. Every statement is idempotent, so it is also safe to run against the live
-- database: it only adds what is missing.
--
-- The live database does not need it run by hand. The API adds every later column and table itself on first
-- use (shared/portal/server/schema.ts); keep both in step.
-- The CI API tests build their database from this file, so a table missing here fails CI.

-- Users
CREATE TABLE IF NOT EXISTS users (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username       VARCHAR(32) UNIQUE NOT NULL,
  email          VARCHAR(255) UNIQUE NOT NULL,
  password       VARCHAR(255) NOT NULL,
  last_login_at  TIMESTAMPTZ,
  role           VARCHAR(16) NOT NULL DEFAULT 'user' CONSTRAINT users_role_check CHECK (role IN ('user', 'admin')),
  -- Sessions issued before this are refused, so a password change signs out every device.
  password_changed_at  TIMESTAMPTZ,
  -- The games this account may play, as a JSON array of game keys; NULL means every game.
  -- New accounts copy portal_settings 'new_account_games'. See packages/thrash-margin/api/_lib/access.ts.
  game_access    JSONB,
  -- 'active' | 'pending' (waiting for an admin's approval) | 'suspended'. Only active accounts can
  -- sign in or use a session (shared/portal/server/auth.ts).
  status         VARCHAR(16) NOT NULL DEFAULT 'active' CONSTRAINT users_status_check CHECK (status IN ('active', 'pending', 'suspended')),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Idempotent migration for the already-deployed instance — see the `games.game` migration
-- below for why this pattern is used instead of a separate numbered migration file.
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS role VARCHAR(16) NOT NULL DEFAULT 'user';
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS game_access JSONB;
ALTER TABLE users ADD COLUMN IF NOT EXISTS status VARCHAR(16) NOT NULL DEFAULT 'active';
-- Online match turn reminders (packages/thrash-margin/api/_lib/turnNudges.ts); off from the Profile page or the email's link.
ALTER TABLE users ADD COLUMN IF NOT EXISTS turn_emails BOOLEAN NOT NULL DEFAULT TRUE;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                 WHERE conname = 'users_status_check' AND conrelid = 'users'::regclass) THEN
    ALTER TABLE users ADD CONSTRAINT users_status_check CHECK (status IN ('active', 'pending', 'suspended'));
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                 WHERE conname = 'users_role_check' AND conrelid = 'users'::regclass) THEN
    ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('user', 'admin'));
  END IF;
END $$;

-- Games
-- `game` discriminates which app owns this row so Thrash Margin, Banco di Niccolo, The Tea Race
-- (and any future game) can share one users/games/auth infrastructure instead of standing up a
-- second database. Existing rows predate this column and default to 'thrash_margin', so no
-- backfill is needed. There is deliberately no CHECK constraint on the value: adding a game means
-- adding a string, not running a migration. Keep new values within VARCHAR(16).
CREATE TABLE IF NOT EXISTS games (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game        VARCHAR(16) NOT NULL DEFAULT 'thrash_margin',  -- see GAMES in packages/thrash-margin/shared/games.ts
  mode        VARCHAR(16) NOT NULL DEFAULT 'single',  -- 'single' | 'pvp'
  status      VARCHAR(16) NOT NULL DEFAULT 'active',  -- 'active' | 'victory' | 'defeated'
  turn        INTEGER NOT NULL DEFAULT 1,
  version     INTEGER NOT NULL DEFAULT 0,                -- bumped on every save; see api/_lib/saves.ts
  state       JSONB NOT NULL,                          -- full GameState blob
  config      JSONB NOT NULL,                          -- GameConfig snapshot
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Idempotent migration for a database created before the `game` column existed (e.g. the
-- already-deployed Supabase instance) — running this file again against a fresh install is a
-- harmless no-op since the column is already in the CREATE TABLE above.
ALTER TABLE games ADD COLUMN IF NOT EXISTS game VARCHAR(16) NOT NULL DEFAULT 'thrash_margin';
ALTER TABLE games ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 0;

-- Feedback / bug reports / ideas, submitted by any signed-in user against any of the portal's
-- games (or 'general' for portal-wide feedback). Admin-only to read; any signed-in user can
-- submit. `user_id` is nullable with ON DELETE SET NULL so a deleted account doesn't take its
-- feedback history with it.
CREATE TABLE IF NOT EXISTS feedback (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID REFERENCES users(id) ON DELETE SET NULL,
  game        VARCHAR(16) NOT NULL DEFAULT 'general',  -- a game key, or 'general'
  type        VARCHAR(16) NOT NULL DEFAULT 'idea',     -- 'bug' | 'idea' | 'comment'
  message     TEXT NOT NULL,
  status      VARCHAR(16) NOT NULL DEFAULT 'open',     -- 'open' | 'resolved'
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Sign-in attempt limit: one row per failed attempt, keyed on the lower-cased username (whether or
-- not the account exists). Rows older than a day are pruned on each failure.
CREATE TABLE IF NOT EXISTS login_failures (
  id            BIGSERIAL PRIMARY KEY,
  username_key  VARCHAR(64) NOT NULL,
  address       VARCHAR(64),             -- the caller's network (IPv6 cut to its /64); see auth/[mode].ts
  at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE login_failures ADD COLUMN IF NOT EXISTS address VARCHAR(64);

-- Permanent record of access changes made on the Admin page. Usernames are copied in so the history
-- still reads correctly after an account is deleted.
CREATE TABLE IF NOT EXISTS admin_audit (
  id               BIGSERIAL PRIMARY KEY,
  at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actor_id         UUID REFERENCES users(id) ON DELETE SET NULL,
  actor_username   VARCHAR(32) NOT NULL,
  target_id        UUID REFERENCES users(id) ON DELETE SET NULL,
  target_username  VARCHAR(32) NOT NULL,
  action           VARCHAR(32) NOT NULL,  -- 'grant_admin' | 'remove_admin' | 'reset_password' | 'grant_game' | 'revoke_game' | 'set_new_account_games'
                                         -- | 'set_require_approval' | 'approve_account' | 'reject_account' | 'suspend' | 'unsuspend' | 'delete_account'
  detail           TEXT
);

-- Registration and feedback limits: one row per counted event, pruned after a day.
CREATE TABLE IF NOT EXISTS rate_events (
  id      BIGSERIAL PRIMARY KEY,
  bucket  VARCHAR(32) NOT NULL,   -- 'register' (key: network address) | 'feedback' (key: user id)
  key     VARCHAR(128) NOT NULL,
  at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Portal-wide settings changed on the Admin page. 'new_account_games': the JSON array of game keys a
-- newly registered account starts with (no row: every game). 'require_approval': true or false (no
-- row: false), whether a new account waits for an admin's approval before it can sign in.
CREATE TABLE IF NOT EXISTS portal_settings (
  key         VARCHAR(64) PRIMARY KEY,
  value       JSONB NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Matches: one game played by several accounts, the server running the rules
-- (shared/portal/server/matches.ts, multiplayer-scope.md). Apart from `games`, whose every query is
-- scoped to a single owner. A deleted account's seats empty (user_id NULL) and its matches carry on
-- for everyone else; the action log keeps the seat, never the account.
CREATE TABLE IF NOT EXISTS matches (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game         VARCHAR(16) NOT NULL,                  -- a game key, as games.game
  status       VARCHAR(16) NOT NULL DEFAULT 'lobby'
               CONSTRAINT matches_status_check CHECK (status IN ('lobby', 'active', 'finished', 'abandoned')),
  host_id      UUID REFERENCES users(id) ON DELETE SET NULL,
  seat_count   SMALLINT NOT NULL,
  invite_code  VARCHAR(16) UNIQUE,                    -- set only while in the lobby
  config       JSONB NOT NULL,
  state        JSONB,                                 -- NULL until the host starts the match
  version      INTEGER NOT NULL DEFAULT 0,            -- bumped on every change; what waiting players poll
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  name         VARCHAR(60),                           -- the board's name, for lists
  turn_hours   SMALLINT,                              -- the host's turn limit; NULL for none
  turn_seat    SMALLINT,                              -- the first seat waited on; NULL when nobody
  turn_seats   SMALLINT[] NOT NULL DEFAULT '{}',      -- every seat waited on (several in a game played in rounds)
  turn_key     VARCHAR(64),                           -- changes with every new turn (MatchRules.turnOf)
  turn_since   TIMESTAMPTZ,                           -- when that turn began
  nudged_at    TIMESTAMPTZ                            -- no longer used: reminders are per seat (match_seats.nudged_key)
);

CREATE TABLE IF NOT EXISTS match_seats (
  match_id   UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  seat       SMALLINT NOT NULL,
  user_id    UUID REFERENCES users(id) ON DELETE SET NULL,  -- NULL: open, or its account was deleted
  joined_at  TIMESTAMPTZ,
  retired_at TIMESTAMPTZ,                                   -- the seat was handed to the computer
  retired_why VARCHAR(8),                                   -- 'left' or 'timeout'
  summoned_at TIMESTAMPTZ,                                  -- the table's last call to this seat (tableCall.ts)
  nudged_key VARCHAR(64),                                   -- the turn key this seat was last emailed about
  PRIMARY KEY (match_id, seat),
  UNIQUE (match_id, user_id)
);

-- Every accepted action, in order: the record of the match.
CREATE TABLE IF NOT EXISTS match_actions (
  match_id  UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  seq       INTEGER NOT NULL,
  seat      SMALLINT NOT NULL,
  action    JSONB NOT NULL,
  at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (match_id, seq)
);

-- Save points of a game played in lockstep through the relay (shared/portal/server/matchApi.ts,
-- op=checkpoint): the latest state every seat still in agreed on, each seat's claim [tick, hash], and a
-- state uploaded and awaiting agreement.
CREATE TABLE IF NOT EXISTS match_checkpoints (
  match_id   UUID PRIMARY KEY REFERENCES matches(id) ON DELETE CASCADE,
  tick       INTEGER NOT NULL DEFAULT 0,
  hash       TEXT,
  state      JSONB,
  claims     JSONB NOT NULL DEFAULT '{}'::jsonb,
  pending    JSONB,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_match_seats_user ON match_seats (user_id);
CREATE INDEX IF NOT EXISTS idx_matches_game_status ON matches (game, status);
CREATE INDEX IF NOT EXISTS idx_matches_turn ON matches (status, turn_since);

-- Fireline's daily challenge (packages/fireline/src/sim/daily.ts): each account's best survival score
-- per UTC day. Written by the server from the saved battle when a finished daily attempt is saved.
CREATE TABLE IF NOT EXISTS fireline_daily (
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day         DATE NOT NULL,
  score       INTEGER NOT NULL,
  held        INTEGER NOT NULL,
  ticks       INTEGER NOT NULL,
  game_id     UUID NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, day)
);

-- The Founder's Ledger cohorts (packages/founders-ledger/api/game/cohort.ts): a group plays the same set
-- of judgement calls and, once each has answered a call, sees how the group decided. Every query names
-- the caller as a member. An answer is final; leaving or being removed deletes that person's answers.
CREATE TABLE IF NOT EXISTS ledger_cohorts (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        VARCHAR(60) NOT NULL,
  deck        VARCHAR(16) NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS ledger_cohort_members (
  cohort_id   UUID NOT NULL REFERENCES ledger_cohorts(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  show_name   BOOLEAN NOT NULL DEFAULT FALSE,
  joined_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (cohort_id, user_id)
);
CREATE TABLE IF NOT EXISTS ledger_cohort_answers (
  cohort_id   UUID NOT NULL,
  user_id     UUID NOT NULL,
  card_id     VARCHAR(32) NOT NULL,
  pick        SMALLINT NOT NULL,
  answered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (cohort_id, user_id, card_id),
  FOREIGN KEY (cohort_id, user_id) REFERENCES ledger_cohort_members(cohort_id, user_id) ON DELETE CASCADE
);

-- player_stats and game_actions, from the original single-game server, were never read by this API
-- and are no longer created. The API drops them from an existing database while they are empty.

-- Indexes
CREATE INDEX IF NOT EXISTS idx_rate_events ON rate_events (bucket, key, at);
CREATE INDEX IF NOT EXISTS idx_fireline_daily_day ON fireline_daily (day, score DESC);
CREATE INDEX IF NOT EXISTS idx_ledger_cohort_members_user ON ledger_cohort_members (user_id);
CREATE INDEX IF NOT EXISTS idx_login_failures_key_at ON login_failures (username_key, at);
CREATE INDEX IF NOT EXISTS idx_login_failures_address_at ON login_failures (address, at);
CREATE INDEX IF NOT EXISTS idx_admin_audit_at ON admin_audit (at DESC);
CREATE INDEX IF NOT EXISTS idx_games_owner    ON games(owner_id);
CREATE INDEX IF NOT EXISTS idx_games_status   ON games(status);
CREATE INDEX IF NOT EXISTS idx_games_owner_game ON games(owner_id, game);
CREATE INDEX IF NOT EXISTS idx_feedback_game   ON feedback(game);
CREATE INDEX IF NOT EXISTS idx_feedback_status ON feedback(status);
CREATE INDEX IF NOT EXISTS idx_feedback_created ON feedback(created_at DESC);

-- Email to friends about the games (Admin page). See packages/thrash-margin/api/_lib/outreach.ts.
CREATE TABLE IF NOT EXISTS outreach_contacts (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email            VARCHAR(254) NOT NULL,
  name             VARCHAR(80),
  status           VARCHAR(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'unsubscribed')),
  added_by         UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  unsubscribed_at  TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_outreach_contacts_email ON outreach_contacts (LOWER(email));

CREATE TABLE IF NOT EXISTS outreach_sends (
  id           BIGSERIAL PRIMARY KEY,
  contact_id   UUID NOT NULL REFERENCES outreach_contacts(id) ON DELETE CASCADE,
  template     VARCHAR(32) NOT NULL,
  subject      VARCHAR(200) NOT NULL,
  sent_by      UUID REFERENCES users(id) ON DELETE SET NULL,
  sent_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  provider_id  VARCHAR(128)
);
CREATE INDEX IF NOT EXISTS idx_outreach_sends_contact ON outreach_sends (contact_id, sent_at);

-- Auto-update updated_at
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER users_updated_at  BEFORE UPDATE ON users  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE OR REPLACE TRIGGER games_updated_at  BEFORE UPDATE ON games  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE OR REPLACE TRIGGER matches_updated_at BEFORE UPDATE ON matches FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- Row-level security, on every table, with no policies.
--
-- Supabase publishes the public schema through its Data API (PostgREST) to anyone holding the
-- project URL and the anon key, and grants the `anon` and `authenticated` roles full rights on
-- every table here by default. Nothing in this portal uses that route: the API connects directly as
-- the tables' owner (DATABASE_URL), and an owner is not subject to row-level security unless it is
-- FORCEd, which it deliberately is not. Enabling it with no policies therefore closes the Data API
-- completely (every row hidden, every write refused) without changing anything the API does.
-- The grants are revoked as well, so a policy added by mistake later still exposes nothing.
-- The API applies the same on first use (shared/portal/server/schema.ts, secureTables).
ALTER TABLE users          ENABLE ROW LEVEL SECURITY;
ALTER TABLE games          ENABLE ROW LEVEL SECURITY;
ALTER TABLE feedback       ENABLE ROW LEVEL SECURITY;
ALTER TABLE login_failures ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_audit    ENABLE ROW LEVEL SECURITY;
ALTER TABLE rate_events    ENABLE ROW LEVEL SECURITY;
ALTER TABLE portal_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE matches        ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_seats    ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_actions  ENABLE ROW LEVEL SECURITY;
ALTER TABLE outreach_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE outreach_sends ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_checkpoints ENABLE ROW LEVEL SECURITY;
ALTER TABLE fireline_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE ledger_cohorts ENABLE ROW LEVEL SECURITY;
ALTER TABLE ledger_cohort_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE ledger_cohort_answers ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE r TEXT;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON users, games, feedback, login_failures, admin_audit, rate_events, portal_settings, matches, match_seats, match_actions, match_checkpoints, outreach_contacts, outreach_sends, fireline_daily, ledger_cohorts, ledger_cohort_members, ledger_cohort_answers FROM %I', r);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', r);
    END IF;
  END LOOP;
END $$;
