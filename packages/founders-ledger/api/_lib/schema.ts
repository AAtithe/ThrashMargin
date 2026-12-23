// GENERATED from shared/portal/server/schema.ts by scripts/sync-shared.mjs. Do not edit this copy: edit the original,
// then run `npm run sync-shared`. `npm run check` fails while any copy differs.
import type { Pool, PoolClient } from 'pg';

/**
 * Additions to the database the API makes for itself, so nothing is ever run by hand in Supabase.
 * Idempotent, and run at most once per server instance. The full schema, these included, is in
 * db/schema.sql at the repo root; keep the two in step.
 *
 * Every lookup is scoped to our own schema: Supabase has its own auth.users table, with a `role`
 * column, and an unscoped check once found that one and skipped adding ours.
 *
 * Runs under an advisory lock, so two server instances starting together cannot race each other's
 * CREATE TABLE (Postgres can fail one of two concurrent CREATE TABLE IF NOT EXISTS).
 *
 * The lock is taken only when something is missing (`isCurrent`). It used to be taken on every cold
 * start: the welcome page asks every game for its saves at once, so a visit after a quiet spell woke
 * several instances that queued for this one lock, timed out, and answered 503 in every game
 * (2026-12-22).
 */
let ready: Promise<void> | null = null;

export function ensureSchema(db: Pool): Promise<void> {
  if (!ready) {
    ready = migrate(db).catch(err => {
      ready = null; // retried on the next request rather than cached as failed
      throw err;
    });
  }
  return ready;
}

const LOCK_KEY = 74_210_031; // arbitrary, fixed: identifies this migration's advisory lock

/**
 * Columns a later round added to tables that already existed, as [table, column, type]. Kept as lists, so
 * a block's guard and the columns it adds can never disagree: `addColumns` checks every one, and a column
 * put in a list later reaches a database that has all the others. (match_seats.summoned_at was once
 * added inside a block guarded by an older column alone, and would never have reached a database that
 * already had it; `npm run test:api` now drops each column of these lists in turn and requires it back.)
 */
export const MATCH_TURN_COLUMNS = [
  ['matches', 'name', 'VARCHAR(60)'],
  ['matches', 'turn_hours', 'SMALLINT'],
  ['matches', 'turn_seat', 'SMALLINT'],
  ['matches', 'turn_key', 'VARCHAR(64)'],
  ['matches', 'turn_since', 'TIMESTAMPTZ'],
  ['matches', 'nudged_at', 'TIMESTAMPTZ'],
  ['match_seats', 'retired_at', 'TIMESTAMPTZ'],
  ['match_seats', 'retired_why', 'VARCHAR(8)'],
  // The table's last call to each seat (packages/thrash-margin/api/_lib/tableCall.ts): one email in half an hour.
  ['match_seats', 'summoned_at', 'TIMESTAMPTZ'],
] as const;
export const MATCH_ROUND_COLUMNS = [
  ['matches', 'turn_seats', "SMALLINT[] NOT NULL DEFAULT '{}'"],
  ['match_seats', 'nudged_key', 'VARCHAR(64)'],
] as const;
/** Every column in the lists above, for the test that each reaches a database lacking only it. */
export const LISTED_COLUMNS: readonly (readonly [string, string, string])[] = [...MATCH_TURN_COLUMNS, ...MATCH_ROUND_COLUMNS];

/**
 * Everything `apply` adds, so an up-to-date database is recognised in one query with no lock. A step
 * added to `apply` must be listed here too: `hasColumn` and `hasTable` throw for a name that is not,
 * and `npm run test:api` runs every step, so a forgotten one fails there rather than never running live.
 */
const REQUIRED_COLUMNS: [table: string, column: string][] = [
  ['users', 'role'],
  ['users', 'password_changed_at'],
  ['users', 'game_access'],
  ['users', 'status'],
  ['games', 'version'],
  ['login_failures', 'address'],
  // Online play (this branch, merged 2026-12-23): turn reminders, and every column in the lists above.
  ['users', 'turn_emails'],
  ...LISTED_COLUMNS.map(([t, c]) => [t, c] as [string, string]),
];
const REQUIRED_TABLES = ['login_failures', 'admin_audit', 'portal_settings', 'rate_events', 'fireline_daily', 'outreach_contacts', 'outreach_sends',
  // Online play and the Founder's Ledger's cohorts (this branch, merged 2026-12-23).
  'matches', 'match_seats', 'match_actions', 'match_checkpoints', 'ledger_cohorts', 'ledger_cohort_members', 'ledger_cohort_answers'];

/** Whether the database already has everything `apply` adds, `secureTables` included. Read only. */
async function isCurrent(db: Pool): Promise<boolean> {
  const { rows } = await db.query(
    `SELECT NOT EXISTS (
              SELECT 1 FROM unnest($1::text[], $2::text[]) AS r(t, col)
              WHERE NOT EXISTS (SELECT 1 FROM information_schema.columns i
                                WHERE i.table_schema = current_schema() AND i.table_name = r.t AND i.column_name = r.col))
        AND NOT EXISTS (
              SELECT 1 FROM unnest($3::text[]) AS r(t) WHERE to_regclass(current_schema() || '.' || r.t) IS NULL)
        AND NOT EXISTS (
              SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
              WHERE n.nspname = current_schema() AND c.relkind = 'r' AND c.relname = ANY($4::text[]) AND NOT c.relrowsecurity)
        AND NOT EXISTS (
              SELECT 1 FROM pg_class c
              JOIN pg_namespace n ON n.oid = c.relnamespace
              CROSS JOIN LATERAL aclexplode(c.relacl) a
              JOIN pg_roles r ON r.oid = a.grantee
              WHERE n.nspname = current_schema() AND r.rolname = ANY($5::text[])
                AND ((c.relkind = 'r' AND c.relname = ANY($4::text[])) OR c.relkind = 'S')) AS ok`,
    [REQUIRED_COLUMNS.map(r => r[0]), REQUIRED_COLUMNS.map(r => r[1]), REQUIRED_TABLES, SECURED_TABLES, DATA_API_ROLES],
  );
  return rows[0].ok;
}

async function migrate(db: Pool): Promise<void> {
  if (await isCurrent(db)) return;
  const c = await db.connect();
  let failed = false;
  try {
    await c.query('BEGIN');
    // Shorter than the client's own 8 second limit (db.ts), so Postgres gives up first and cleanly.
    await c.query(`SET LOCAL lock_timeout = '5s'`);
    await c.query('SELECT pg_advisory_xact_lock($1)', [LOCK_KEY]);
    await apply(c);
    await c.query('COMMIT');
  } catch (err) {
    failed = true;
    throw err;
  } finally {
    // After a failure the connection is closed, not pooled: closing it rolls back. A query that timed
    // out is still running on it, and once granted the lock it would hold it, with nobody to let go.
    c.release(failed);
  }
}

async function hasColumn(c: PoolClient, table: string, column: string): Promise<boolean> {
  if (!REQUIRED_COLUMNS.some(r => r[0] === table && r[1] === column)) throw new Error(`REQUIRED_COLUMNS lacks ${table}.${column}`);
  const { rowCount } = await c.query(
    `SELECT 1 FROM information_schema.columns
     WHERE table_schema = current_schema() AND table_name = $1 AND column_name = $2`,
    [table, column],
  );
  return !!rowCount;
}


/**
 * Adds whichever of `cols` the database lacks (one read for the lot, then an ALTER only where one is
 * missing, since ALTER TABLE locks the table even as a no-op). Returns the columns added, as 'table.column'.
 */
async function addColumns(c: PoolClient, cols: readonly (readonly [string, string, string])[]): Promise<Set<string>> {
  const tables = [...new Set(cols.map(x => x[0]))];
  const { rows } = await c.query(
    `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = ANY($1)`,
    [tables],
  );
  const have = new Set(rows.map(r => `${r.table_name}.${r.column_name}`));
  const added = new Set<string>();
  for (const [table, column, type] of cols) {
    if (have.has(`${table}.${column}`)) continue;
    await c.query(`ALTER TABLE ${c.escapeIdentifier(table)} ADD COLUMN IF NOT EXISTS ${c.escapeIdentifier(column)} ${type}`);
    added.add(`${table}.${column}`);
  }
  return added;
}

async function hasTable(c: PoolClient, table: string): Promise<boolean> {
  if (!REQUIRED_TABLES.includes(table)) throw new Error(`REQUIRED_TABLES lacks ${table}`);
  return tableExists(c, table);
}

async function tableExists(c: PoolClient, table: string): Promise<boolean> {
  const { rows } = await c.query(`SELECT to_regclass(current_schema() || '.' || $1) IS NOT NULL AS t`, [table]);
  return rows[0].t;
}

// Each step is checked before it runs because ALTER TABLE takes a table lock even when
// IF NOT EXISTS makes it a no-op.
async function apply(c: PoolClient): Promise<void> {
  if (!(await hasColumn(c, 'users', 'role'))) {
    await c.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS role VARCHAR(16) NOT NULL DEFAULT 'user'`);
    await c.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_constraint
                       WHERE conname = 'users_role_check' AND conrelid = 'users'::regclass) THEN
          ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('user', 'admin'));
        END IF;
      END $$;`);
  }

  // Sessions issued before this moment are refused (see auth.ts), so changing or resetting a
  // password signs out every other device.
  if (!(await hasColumn(c, 'users', 'password_changed_at'))) {
    await c.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ`);
  }

  // Save version, so a stale tab or device cannot overwrite newer progress (see saves.ts).
  if (!(await hasColumn(c, 'games', 'version'))) {
    await c.query(`ALTER TABLE games ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 0`);
  }

  if (!(await hasTable(c, 'login_failures'))) {
    await c.query(`
      CREATE TABLE IF NOT EXISTS login_failures (
        id            BIGSERIAL PRIMARY KEY,
        username_key  VARCHAR(64) NOT NULL,
        at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`);
    await c.query(`CREATE INDEX IF NOT EXISTS idx_login_failures_key_at ON login_failures (username_key, at)`);
  }

  // Failed sign-ins are also counted per network, not only per username (auth/[mode].ts).
  if (!(await hasColumn(c, 'login_failures', 'address'))) {
    await c.query(`ALTER TABLE login_failures ADD COLUMN IF NOT EXISTS address VARCHAR(64)`);
    await c.query(`CREATE INDEX IF NOT EXISTS idx_login_failures_address_at ON login_failures (address, at)`);
  }

  if (!(await hasTable(c, 'admin_audit'))) {
    await c.query(`
      CREATE TABLE IF NOT EXISTS admin_audit (
        id               BIGSERIAL PRIMARY KEY,
        at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        actor_id         UUID REFERENCES users(id) ON DELETE SET NULL,
        actor_username   VARCHAR(32) NOT NULL,
        target_id        UUID REFERENCES users(id) ON DELETE SET NULL,
        target_username  VARCHAR(32) NOT NULL,
        action           VARCHAR(32) NOT NULL,
        detail           TEXT
      )`);
    await c.query(`CREATE INDEX IF NOT EXISTS idx_admin_audit_at ON admin_audit (at DESC)`);
  }

  // Which games an account may play (access.ts in the Thrash Margin API). NULL means every game,
  // so every account that existed before this column keeps everything it had.
  if (!(await hasColumn(c, 'users', 'game_access'))) {
    await c.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS game_access JSONB`);
  }

  // Account status (Admin page): 'active', 'pending' (registered while approval was required, not yet
  // approved) or 'suspended'. Only 'active' accounts can sign in or use a session (auth.ts). Every
  // existing account becomes 'active', so nobody is locked out when this is added.
  if (!(await hasColumn(c, 'users', 'status'))) {
    await c.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS status VARCHAR(16) NOT NULL DEFAULT 'active'`);
    await c.query(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_constraint
                       WHERE conname = 'users_status_check' AND conrelid = 'users'::regclass) THEN
          ALTER TABLE users ADD CONSTRAINT users_status_check CHECK (status IN ('active', 'pending', 'suspended'));
        END IF;
      END $$;`);
  }

  // Portal-wide settings changed on the Admin page, one row per setting. 'new_account_games': the
  // games a newly registered account starts with; 'require_approval': whether it must be approved first.
  if (!(await hasTable(c, 'portal_settings'))) {
    await c.query(`
      CREATE TABLE IF NOT EXISTS portal_settings (
        key         VARCHAR(64) PRIMARY KEY,
        value       JSONB NOT NULL,
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`);
  }

  // Registration and feedback limits (see rateLimit.ts).
  if (!(await hasTable(c, 'rate_events'))) {
    await c.query(`
      CREATE TABLE IF NOT EXISTS rate_events (
        id      BIGSERIAL PRIMARY KEY,
        bucket  VARCHAR(32) NOT NULL,
        key     VARCHAR(128) NOT NULL,
        at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`);
    await c.query(`CREATE INDEX IF NOT EXISTS idx_rate_events ON rate_events (bucket, key, at)`);
  }

  // Matches between several accounts (matches.ts). Created together: the three only make sense as a set.
  if (!(await hasTable(c, 'matches'))) {
    await c.query(`
      CREATE TABLE IF NOT EXISTS matches (
        id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        game         VARCHAR(16) NOT NULL,
        status       VARCHAR(16) NOT NULL DEFAULT 'lobby'
                     CONSTRAINT matches_status_check CHECK (status IN ('lobby', 'active', 'finished', 'abandoned')),
        host_id      UUID REFERENCES users(id) ON DELETE SET NULL,
        seat_count   SMALLINT NOT NULL,
        invite_code  VARCHAR(16) UNIQUE,
        config       JSONB NOT NULL,
        state        JSONB,
        version      INTEGER NOT NULL DEFAULT 0,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`);
    await c.query(`
      CREATE TABLE IF NOT EXISTS match_seats (
        match_id   UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
        seat       SMALLINT NOT NULL,
        user_id    UUID REFERENCES users(id) ON DELETE SET NULL,
        joined_at  TIMESTAMPTZ,
        PRIMARY KEY (match_id, seat),
        UNIQUE (match_id, user_id)
      )`);
    await c.query(`
      CREATE TABLE IF NOT EXISTS match_actions (
        match_id  UUID NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
        seq       INTEGER NOT NULL,
        seat      SMALLINT NOT NULL,
        action    JSONB NOT NULL,
        at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (match_id, seq)
      )`);
    await c.query(`CREATE INDEX IF NOT EXISTS idx_match_seats_user ON match_seats (user_id)`);
    await c.query(`CREATE INDEX IF NOT EXISTS idx_matches_game_status ON matches (game, status)`);
    await c.query(`
      CREATE OR REPLACE FUNCTION update_updated_at() RETURNS TRIGGER AS $$
      BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
      $$ LANGUAGE plpgsql`);
    await c.query(`CREATE OR REPLACE TRIGGER matches_updated_at BEFORE UPDATE ON matches FOR EACH ROW EXECUTE FUNCTION update_updated_at()`);
  }

  // Whose turn it is, kept beside the state so lists and reminders never read a whole board; the turn
  // limit the host chose; and seats handed to the computer (left, or out of time). matches.ts.
  if ((await addColumns(c, MATCH_TURN_COLUMNS)).has('matches.turn_since')) {
    await c.query(`CREATE INDEX IF NOT EXISTS idx_matches_turn ON matches (status, turn_since)`);
  }

  // A turn that waits on several seats at once (a game played in rounds, such as Banco's week):
  // matches.turn_seats lists them; turn_seat stays as the first, for anything that reads one. Reminders
  // move from the match to the seat (match_seats.nudged_key: the turn key that seat was last emailed
  // about), so each waiting player gets one per round. A running match's current state is carried
  // over, so nobody is emailed twice for the turn they were already reminded of.
  {
    const added = await addColumns(c, MATCH_ROUND_COLUMNS);
    if (added.has('matches.turn_seats')) await c.query(`UPDATE matches SET turn_seats = ARRAY[turn_seat] WHERE turn_seat IS NOT NULL`);
    if (added.has('match_seats.nudged_key')) {
      await c.query(
        `UPDATE match_seats s SET nudged_key = m.turn_key FROM matches m
         WHERE s.match_id = m.id AND s.seat = m.turn_seat AND m.nudged_at IS NOT NULL`,
      );
    }
  }

  // Turn reminders for online matches (packages/thrash-margin/api/_lib/turnNudges.ts): on unless the
  // player turns them off on the Profile page or by the reminder's own link.
  if (!(await hasColumn(c, 'users', 'turn_emails'))) {
    await c.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS turn_emails BOOLEAN NOT NULL DEFAULT TRUE`);
  }

  // Save points of a game played in lockstep through the relay (matchApi.ts, op=checkpoint): the latest
  // state every seat still in agreed on, each seat's claim, and a state awaiting agreement. Its own
  // block, so a database that already has the match tables gets it too.
  if (!(await hasTable(c, 'match_checkpoints'))) {
    await c.query(`
      CREATE TABLE IF NOT EXISTS match_checkpoints (
        match_id   UUID PRIMARY KEY REFERENCES matches(id) ON DELETE CASCADE,
        tick       INTEGER NOT NULL DEFAULT 0,
        hash       TEXT,
        state      JSONB,
        claims     JSONB NOT NULL DEFAULT '{}'::jsonb,
        pending    JSONB,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`);
  }

  // Fireline's daily challenge (2026-12-10; packages/fireline/src/sim/daily.ts): each account's best
  // survival score per UTC day, written by the server from the saved battle, never from a number sent.
  if (!(await hasTable(c, 'fireline_daily'))) {
    await c.query(`
      CREATE TABLE IF NOT EXISTS fireline_daily (
        user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        day         DATE NOT NULL,
        score       INTEGER NOT NULL,
        held        INTEGER NOT NULL,
        ticks       INTEGER NOT NULL,
        game_id     UUID NOT NULL,
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (user_id, day)
      )`);
    await c.query(`CREATE INDEX IF NOT EXISTS idx_fireline_daily_day ON fireline_daily (day, score DESC)`);
  }
  // The Founder's Ledger cohorts (2026-12-20; packages/founders-ledger/api/game/cohort.ts): a group plays
  // the same set of judgement calls and, once each has answered a call, sees how the group decided.
  // Answers cascade from membership, so leaving or being removed takes a person's answers with them.
  if (!(await hasTable(c, 'ledger_cohorts'))) {
    await c.query(`
      CREATE TABLE IF NOT EXISTS ledger_cohorts (
        id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        owner_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name        VARCHAR(60) NOT NULL,
        deck        VARCHAR(16) NOT NULL,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )`);
  }
  if (!(await hasTable(c, 'ledger_cohort_members'))) {
    await c.query(`
      CREATE TABLE IF NOT EXISTS ledger_cohort_members (
        cohort_id   UUID NOT NULL REFERENCES ledger_cohorts(id) ON DELETE CASCADE,
        user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        show_name   BOOLEAN NOT NULL DEFAULT FALSE,
        joined_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (cohort_id, user_id)
      )`);
    await c.query(`CREATE INDEX IF NOT EXISTS idx_ledger_cohort_members_user ON ledger_cohort_members (user_id)`);
  }
  if (!(await hasTable(c, 'ledger_cohort_answers'))) {
    await c.query(`
      CREATE TABLE IF NOT EXISTS ledger_cohort_answers (
        cohort_id   UUID NOT NULL,
        user_id     UUID NOT NULL,
        card_id     VARCHAR(32) NOT NULL,
        pick        SMALLINT NOT NULL,
        answered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (cohort_id, user_id, card_id),
        FOREIGN KEY (cohort_id, user_id) REFERENCES ledger_cohort_members(cohort_id, user_id) ON DELETE CASCADE
      )`);
  }
  // Email to friends about the games (Admin page, Email friends; packages/thrash-margin/api/_lib/outreach.ts).
  // A contact is a friend's address the admin typed in, not an account. Every send is one row, so the
  // page can show who has had which email and nobody gets the same one twice by accident. A contact who
  // unsubscribes keeps their row (status 'unsubscribed') so they are never re-added and mailed again.
  if (!(await hasTable(c, 'outreach_contacts'))) {
    await c.query(`
      CREATE TABLE IF NOT EXISTS outreach_contacts (
        id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        email            VARCHAR(254) NOT NULL,
        name             VARCHAR(80),
        status           VARCHAR(16) NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'unsubscribed')),
        added_by         UUID REFERENCES users(id) ON DELETE SET NULL,
        created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        unsubscribed_at  TIMESTAMPTZ
      )`);
    await c.query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_outreach_contacts_email ON outreach_contacts (LOWER(email))`);
  }
  if (!(await hasTable(c, 'outreach_sends'))) {
    await c.query(`
      CREATE TABLE IF NOT EXISTS outreach_sends (
        id           BIGSERIAL PRIMARY KEY,
        contact_id   UUID NOT NULL REFERENCES outreach_contacts(id) ON DELETE CASCADE,
        template     VARCHAR(32) NOT NULL,
        subject      VARCHAR(200) NOT NULL,
        sent_by      UUID REFERENCES users(id) ON DELETE SET NULL,
        sent_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        provider_id  VARCHAR(128)
      )`);
    await c.query(`CREATE INDEX IF NOT EXISTS idx_outreach_sends_contact ON outreach_sends (contact_id, sent_at)`);
  }

  // Two tables from the original single-game server that nothing reads. Dropped only while they
  // hold nothing of value: player_stats rows were only ever created with every counter at its
  // default, and game_actions was never written by this API. Anything else is left alone.
  if (await tableExists(c, 'player_stats')) {
    const { rowCount } = await c.query(
      `SELECT 1 FROM player_stats
       WHERE games_played <> 0 OR games_won <> 0 OR games_lost <> 0 OR avg_turns IS NOT NULL LIMIT 1`,
    );
    if (!rowCount) await c.query('DROP TABLE player_stats');
  }
  if (await tableExists(c, 'game_actions')) {
    const { rowCount } = await c.query('SELECT 1 FROM game_actions LIMIT 1');
    if (!rowCount) await c.query('DROP TABLE game_actions');
  }

  await secureTables(c);
}

/**
 * Every table this API owns, closed to Supabase's Data API (PostgREST). Supabase publishes the
 * public schema to anyone with the project URL and anon key, and grants `anon` and `authenticated`
 * full rights on new tables by default; with row-level security off, that meant anyone could read
 * and rewrite users (emails, password hashes) and every save. Nothing here uses that route: this API
 * connects as the tables' owner, and an owner is exempt from row-level security unless it is FORCEd,
 * which it deliberately is not. So enabling it with no policies, and revoking those grants, shuts
 * the Data API out entirely without changing anything the API itself does.
 *
 * Run inside a savepoint: if the connecting role cannot alter a table (it is not the owner), the
 * failure is logged loudly and the rest of the setup still commits, rather than every request in
 * every game failing. db/schema.sql applies the same statements; keep the two in step.
 */
export const SECURED_TABLES = ['users', 'games', 'feedback', 'login_failures', 'admin_audit', 'rate_events', 'portal_settings', 'matches', 'match_seats', 'match_actions', 'match_checkpoints', 'outreach_contacts', 'outreach_sends', 'fireline_daily', 'ledger_cohorts', 'ledger_cohort_members', 'ledger_cohort_answers'];
const DATA_API_ROLES = ['anon', 'authenticated'];

async function secureTables(c: PoolClient): Promise<void> {
  await c.query('SAVEPOINT secure_tables');
  try {
    const { rows: tables } = await c.query(
      `SELECT c.relname, c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = current_schema() AND c.relkind = 'r' AND c.relname = ANY($1)`,
      [SECURED_TABLES],
    );
    for (const t of tables) {
      if (!t.relrowsecurity) await c.query(`ALTER TABLE ${c.escapeIdentifier(t.relname)} ENABLE ROW LEVEL SECURITY`);
    }

    // Revoked only where a grant exists, so a database already locked down costs a read, not a
    // catalogue write, on every cold start.
    const { rows: grantees } = await c.query(
      `SELECT DISTINCT r.rolname FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
       CROSS JOIN LATERAL aclexplode(c.relacl) a
       JOIN pg_roles r ON r.oid = a.grantee
       WHERE n.nspname = current_schema() AND r.rolname = ANY($2)
         AND ((c.relkind = 'r' AND c.relname = ANY($1)) OR c.relkind = 'S')`,
      [SECURED_TABLES, DATA_API_ROLES],
    );
    const { rows: [{ schema }] } = await c.query('SELECT current_schema() AS schema');
    const list = tables.map(t => c.escapeIdentifier(t.relname)).join(', ');
    for (const { rolname } of grantees) {
      const role = c.escapeIdentifier(rolname);
      if (list) await c.query(`REVOKE ALL ON ${list} FROM ${role}`);
      await c.query(`REVOKE ALL ON ALL SEQUENCES IN SCHEMA ${c.escapeIdentifier(schema)} FROM ${role}`);
    }
    await c.query('RELEASE SAVEPOINT secure_tables');
  } catch (err) {
    await c.query('ROLLBACK TO SAVEPOINT secure_tables');
    console.error('SECURITY: could not enable row-level security on the portal tables', err);
  }
}
