import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { PoolClient } from 'pg';
import { randomBytes } from 'crypto';
import bcrypt from 'bcryptjs';
import { getDb } from '../_lib/db';
import { requireUser } from '../_lib/auth';
import { handleCors } from '../_lib/cors';
import { queryParam } from '../_lib/query';
import { isAdmin, lockAdmins, recordAudit } from '../_lib/admin';
import { countsByGame, GAMES_BY_TITLE_SQL, GAME_KEYS } from '../../shared/games';
import {
  draftFor, featuredGame, monthName, monthOf, parseContacts, portalUrl, renderEmail, sendBatch, SendError, sendingConfigured,
  SEQUENCE_KEYS, TEMPLATES, TEMPLATE_KEYS, unsubscribeUrl, writeMonthlyNote, writeWithClaude, writerConfigured,
} from '../_lib/outreach';
import { getMonthlySettings, letterFor, nextRunDate, portalStats, runMonthly, saveMonthlySettings, whoIsDue } from '../_lib/outreachMonthly';
import { isGameKey, isOptIn, NEW_ACCOUNT_GAMES, newAccountAccess, parseGameList, REQUIRE_APPROVAL, requiresApproval, resolveAccess } from '../_lib/access';

// Combines what were two separate functions (users.ts, feedback.ts) into one, dispatching on
// the [resource] route param — Vercel's Hobby plan caps a deployment at 12 serverless
// functions, and the portal's three games plus this admin surface were pushing past it.
// URLs are unchanged: /api/admin/users and /api/admin/feedback still resolve here, alongside
// /api/admin/reset-password, /api/admin/audit, /api/admin/access, /api/admin/access-all and
// /api/admin/settings, /api/admin/status, /api/admin/approve, /api/admin/reject,
// /api/admin/delete-account and the Email friends tab's /api/admin/outreach* (see _lib/outreach.ts).

const ROLES = ['user', 'admin'] as const;

async function listUsers(res: VercelResponse) {
  const db = getDb();
  try {
    const { rows } = await db.query(
      `SELECT
         u.id, u.username, u.email, u.role, u.status, u.created_at, u.last_login_at, u.game_access,
         ${GAMES_BY_TITLE_SQL} AS by_game,
         COUNT(g.id) FILTER (WHERE g.status = 'active')                 AS active_games,
         COUNT(g.id) FILTER (WHERE g.status = 'victory')                AS wins
       FROM users u
       LEFT JOIN games g ON g.owner_id = u.id
       GROUP BY u.id
       ORDER BY u.created_at DESC`,
    );
    const users = rows.map(r => ({
      id: r.id,
      username: r.username,
      email: r.email,
      role: r.role === 'admin' ? 'admin' : 'user',
      status: r.status,
      registeredAt: new Date(r.created_at).getTime(),
      lastLoginAt: r.last_login_at ? new Date(r.last_login_at).getTime() : null,
      gamesByTitle: countsByGame(r.by_game),
      games: resolveAccess(r.game_access),
      activeGames: Number(r.active_games),
      wins: Number(r.wins),
    }));
    return res.json({ users });
  } catch (err) {
    console.error('admin list users error', err);
    return res.status(500).json({ message: 'Server error' });
  }
}

// Runs `work` in one transaction on a dedicated connection, so a change and its audit row are
// written together or not at all. The pool has a single connection (see _lib/db.ts), so nothing
// inside `work` may use getDb() directly.
async function inTransaction<T>(work: (c: PoolClient) => Promise<T>): Promise<T> {
  const client = await getDb().connect();
  try {
    await client.query('BEGIN');
    const out = await work(client);
    await client.query('COMMIT');
    return out;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

async function usernames(c: PoolClient, ids: string[]): Promise<Map<string, { username: string; role: string }>> {
  const { rows } = await c.query('SELECT id, username, role FROM users WHERE id = ANY($1::uuid[])', [ids]);
  return new Map(rows.map(r => [r.id, { username: r.username, role: r.role }]));
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// PATCH /api/admin/users { id, role } — grant or remove admin.
//
// An admin cannot change their own role. That one rule is what keeps the portal from ever being
// left with no admin: the caller is always an admin and always stays one, so demoting anyone else
// can never remove the last. It also stops an admin locking themselves out by a mis-click.
async function updateUserRole(req: VercelRequest, res: VercelResponse, callerId: string) {
  const { id, role } = req.body ?? {};
  if (typeof id !== 'string' || !UUID_RE.test(id) || !(ROLES as readonly unknown[]).includes(role)) {
    return res.status(400).json({ message: 'id and role (user|admin) required' });
  }
  if (id === callerId) {
    return res.status(400).json({ message: 'You cannot change your own role. Ask another admin.' });
  }
  try {
    const found = await inTransaction(async c => {
      // The caller was an admin when the request began; another admin may have removed them since.
      if (!(await lockAdmins(c, callerId)).stillAdmin) return 'forbidden' as const;
      const names = await usernames(c, [callerId, id]);
      const target = names.get(id);
      if (!target) return false;
      if (target.role === role) return true; // already so; nothing to change or record
      await c.query('UPDATE users SET role = $1 WHERE id = $2', [role, id]);
      await recordAudit(c, {
        actorId: callerId,
        actorUsername: names.get(callerId)?.username ?? '(unknown)',
        targetId: id,
        targetUsername: target.username,
        action: role === 'admin' ? 'grant_admin' : 'remove_admin',
      });
      return true;
    });
    if (found === 'forbidden') return res.status(403).json({ message: 'Admin access only' });
    if (!found) return res.status(404).json({ message: 'User not found' });
    return res.json({ success: true });
  } catch (err) {
    console.error('admin update role error', err);
    return res.status(500).json({ message: 'Server error' });
  }
}

const RECENT_ADMIN_DAYS = 30;

// Unambiguous characters only (no 0/O, 1/l/I), so it can be read out or typed from a message.
const TEMP_ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function temporaryPassword(): string {
  const bytes = randomBytes(12);
  const chars = Array.from(bytes, b => TEMP_ALPHABET[b % TEMP_ALPHABET.length]);
  return [chars.slice(0, 4), chars.slice(4, 8), chars.slice(8, 12)].map(g => g.join('')).join('-');
}

// POST /api/admin/reset-password { id } — sets a new random password and returns it once, for the
// admin to pass on. The player then changes it on their Profile page.
//
// Not for your own account (use Profile, which asks for the current password) and not for another
// admin's: an admin able to reset another admin's password could take over that account, so admin
// accounts change their own passwords only. Nor for an account that stopped being an admin in the
// last RECENT_ADMIN_DAYS: otherwise one admin could demote another, reset their password, sign in
// as them and promote them back, taking the account over in three logged but unprevented steps.
// Clears the account's failed sign-in count, so a player locked out by the attempt limit can sign
// in straight away.
async function resetPassword(req: VercelRequest, res: VercelResponse, callerId: string) {
  const { id } = req.body ?? {};
  if (typeof id !== 'string' || !UUID_RE.test(id)) return res.status(400).json({ message: 'id required' });
  if (id === callerId) {
    return res.status(400).json({ message: 'Change your own password on your Profile page.' });
  }
  const password = temporaryPassword();
  const hash = await bcrypt.hash(password, 12);
  try {
    const outcome = await inTransaction(async c => {
      const names = await usernames(c, [callerId, id]);
      const target = names.get(id);
      if (!target) return 'not_found' as const;
      if (target.role === 'admin') return 'admin' as const;
      const { rowCount: wasAdmin } = await c.query(
        `SELECT 1 FROM admin_audit
         WHERE target_id = $1 AND action = 'remove_admin' AND at > NOW() - make_interval(days => $2)
         LIMIT 1`,
        [id, RECENT_ADMIN_DAYS],
      );
      if (wasAdmin) return 'recent_admin' as const;
      // Also signs the player out everywhere (api/_lib/auth.ts), in case the account was taken over.
      await c.query('UPDATE users SET password = $1, password_changed_at = NOW() WHERE id = $2', [hash, id]);
      await c.query('DELETE FROM login_failures WHERE username_key = LOWER($1)', [target.username]);
      await recordAudit(c, {
        actorId: callerId,
        actorUsername: names.get(callerId)?.username ?? '(unknown)',
        targetId: id,
        targetUsername: target.username,
        action: 'reset_password',
      });
      return 'ok' as const;
    });
    if (outcome === 'not_found') return res.status(404).json({ message: 'User not found' });
    if (outcome === 'admin') {
      return res.status(403).json({ message: "Admins change their own password on their Profile page." });
    }
    if (outcome === 'recent_admin') {
      return res.status(403).json({
        message: `This account was an admin within the last ${RECENT_ADMIN_DAYS} days, so its password cannot be reset here. Its owner can change it on their Profile page.`,
      });
    }
    return res.json({ temporaryPassword: password });
  } catch (err) {
    console.error('admin reset password error', err);
    return res.status(500).json({ message: 'Server error' });
  }
}

// --- Game access (see _lib/access.ts) ----------------------------------------------------------
//
// Turning a game off does not delete anything: the account's saves for it stay, unreachable, and
// come back as they were if the game is turned on again.

// PATCH /api/admin/access { id, game, enabled } — one game, on or off, for one account.
// One game at a time, not a whole list, so two admins changing different games for the same account
// cannot undo each other: each change reads and writes the account's row under a lock.
async function updateAccess(req: VercelRequest, res: VercelResponse, callerId: string) {
  const { id, game, enabled } = req.body ?? {};
  if (typeof id !== 'string' || !UUID_RE.test(id) || !isGameKey(game) || typeof enabled !== 'boolean') {
    return res.status(400).json({ message: 'id, game and enabled (true|false) required' });
  }
  try {
    const out = await inTransaction(async c => {
      const { rows } = await c.query('SELECT username, game_access FROM users WHERE id = $1 FOR UPDATE', [id]);
      if (!rows[0]) return null;
      const current = resolveAccess(rows[0].game_access);
      if (current.includes(game) === enabled) return current; // already so; nothing to change or record
      const next = enabled ? GAME_KEYS.filter(k => k === game || current.includes(k)) : current.filter(k => k !== game);
      await c.query('UPDATE users SET game_access = $1::jsonb WHERE id = $2', [JSON.stringify(next), id]);
      const names = await usernames(c, [callerId]);
      await recordAudit(c, {
        actorId: callerId,
        actorUsername: names.get(callerId)?.username ?? '(unknown)',
        targetId: id,
        targetUsername: rows[0].username,
        action: enabled ? 'grant_game' : 'revoke_game',
        detail: game,
      });
      return next;
    });
    if (!out) return res.status(404).json({ message: 'User not found' });
    return res.json({ games: out });
  } catch (err) {
    console.error('admin update access error', err);
    return res.status(500).json({ message: 'Server error' });
  }
}

// POST /api/admin/access-all { game, enabled } — one game, on or off, for every existing account.
// New accounts are not affected: they follow the "new accounts" setting below.
async function updateAccessAll(req: VercelRequest, res: VercelResponse, callerId: string) {
  const { game, enabled } = req.body ?? {};
  if (!isGameKey(game) || typeof enabled !== 'boolean') {
    return res.status(400).json({ message: 'game and enabled (true|false) required' });
  }
  try {
    const changed = await inTransaction(async c => {
      // An account at NULL already has every game but the opt-in ones (_lib/access.ts). Turning an
      // ordinary game off gives it every default game but that one; turning an opt-in game on gives it
      // the defaults plus that game. Either way a NULL account is only rewritten when it must change.
      const optIn = isOptIn(game);
      const defaults = resolveAccess(null);
      let rowCount = 0;
      if (enabled) {
        rowCount += (await c.query(
          `UPDATE users SET game_access = game_access || to_jsonb($1::text)
           WHERE game_access IS NOT NULL AND NOT (game_access ? $1)`,
          [game],
        )).rowCount ?? 0;
        if (optIn) {
          rowCount += (await c.query('UPDATE users SET game_access = $1::jsonb WHERE game_access IS NULL', [
            JSON.stringify(GAME_KEYS.filter(k => k === game || defaults.includes(k))),
          ])).rowCount ?? 0;
        }
      } else {
        rowCount += (await c.query(
          `UPDATE users SET game_access = game_access - $1::text WHERE game_access IS NOT NULL AND game_access ? $1`,
          [game],
        )).rowCount ?? 0;
        if (!optIn) {
          rowCount += (await c.query('UPDATE users SET game_access = $1::jsonb WHERE game_access IS NULL', [
            JSON.stringify(defaults.filter(k => k !== game)),
          ])).rowCount ?? 0;
        }
      }
      const names = await usernames(c, [callerId]);
      await recordAudit(c, {
        actorId: callerId,
        actorUsername: names.get(callerId)?.username ?? '(unknown)',
        targetId: null,
        targetUsername: '(all accounts)',
        action: enabled ? 'grant_game' : 'revoke_game',
        detail: game,
      });
      return rowCount ?? 0;
    });
    return res.json({ success: true, changed });
  } catch (err) {
    console.error('admin update access for all error', err);
    return res.status(500).json({ message: 'Server error' });
  }
}

// GET /api/admin/settings — { newAccountGames, saved, requireApproval }. `saved` is false while the
// games setting has never been changed, in which case new accounts get every game but the opt-in ones,
// including any added to the portal later.
async function getSettings(res: VercelResponse) {
  try {
    const db = getDb();
    const games = await newAccountAccess(db);
    return res.json({ newAccountGames: games ?? resolveAccess(null), saved: games !== null, requireApproval: await requiresApproval(db) });
  } catch (err) {
    console.error('admin get settings error', err);
    return res.status(500).json({ message: 'Server error' });
  }
}

// PUT /api/admin/settings { newAccountGames?: [game keys], requireApproval?: boolean } — the games a new
// account starts with, and whether it must be approved before it can sign in. Either or both.
async function updateSettings(req: VercelRequest, res: VercelResponse, callerId: string) {
  const body = req.body ?? {};
  const games = body.newAccountGames === undefined ? undefined : parseGameList(body.newAccountGames);
  const approval = body.requireApproval;
  if (games === null) return res.status(400).json({ message: 'newAccountGames must be a list of game keys' });
  if (approval !== undefined && typeof approval !== 'boolean') {
    return res.status(400).json({ message: 'requireApproval must be true or false' });
  }
  if (games === undefined && approval === undefined) return res.status(400).json({ message: 'Nothing to update' });
  try {
    await inTransaction(async c => {
      const names = await usernames(c, [callerId]);
      const actorUsername = names.get(callerId)?.username ?? '(unknown)';
      const put = (key: string, value: unknown) =>
        c.query(
          `INSERT INTO portal_settings (key, value, updated_at) VALUES ($1, $2::jsonb, NOW())
           ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
          [key, JSON.stringify(value)],
        );
      if (games) {
        await put(NEW_ACCOUNT_GAMES, games);
        await recordAudit(c, {
          actorId: callerId, actorUsername, targetId: null, targetUsername: '(new accounts)',
          action: 'set_new_account_games', detail: games.join(','),
        });
      }
      if (approval !== undefined) {
        await put(REQUIRE_APPROVAL, approval);
        await recordAudit(c, {
          actorId: callerId, actorUsername, targetId: null, targetUsername: '(new accounts)',
          action: 'set_require_approval', detail: approval ? 'on' : 'off',
        });
      }
    });
    const db = getDb();
    const saved = await newAccountAccess(db);
    return res.json({ newAccountGames: saved ?? resolveAccess(null), saved: saved !== null, requireApproval: await requiresApproval(db) });
  } catch (err) {
    console.error('admin update settings error', err);
    return res.status(500).json({ message: 'Server error' });
  }
}

// --- Account status (see _lib/access.ts and shared auth.ts) -------------------------------------
//
// 'active' accounts sign in and play. 'pending' accounts registered while approval was required and
// wait in the Admin page's queue. 'suspended' accounts cannot sign in, and any session they hold stops
// working on its next request, because getUser checks the status every time. Their saves are kept.
//
// None of these may target the caller or an admin: remove the admin role first (which has its own
// rules). That keeps an admin from locking out or deleting another admin in one step.

const MAX_NOTE = 500;

function cleanNote(raw: unknown): string | undefined {
  return typeof raw === 'string' && raw.trim() ? raw.trim().slice(0, MAX_NOTE) : undefined;
}

type Target = { username: string; role: string; status: string };

/**
 * Inside a transaction: re-checks that the caller is still an admin (locking the admin rows, as role
 * changes do) and locks the target's row. Returns the target, or the reason it cannot be acted on.
 */
async function lockTarget(c: PoolClient, callerId: string, id: string): Promise<Target | 'forbidden' | 'not_found' | 'self' | 'admin'> {
  if (id === callerId) return 'self';
  if (!(await lockAdmins(c, callerId)).stillAdmin) return 'forbidden';
  const { rows } = await c.query('SELECT username, role, status FROM users WHERE id = $1 FOR UPDATE', [id]);
  if (!rows[0]) return 'not_found';
  if (rows[0].role === 'admin') return 'admin';
  return rows[0];
}

const REFUSALS: Record<string, [number, string]> = {
  self: [400, 'You cannot do this to your own account.'],
  forbidden: [403, 'Admin access only'],
  not_found: [404, 'User not found'],
  admin: [403, 'This account is an admin. Remove its admin role first.'],
  not_pending: [409, 'This account is not waiting for approval.'],
  pending: [409, 'This account is waiting for approval. Approve or reject it instead.'],
};

function sendOutcome(res: VercelResponse, outcome: string | Record<string, unknown>) {
  if (typeof outcome !== 'string') return res.json(outcome);
  const [status, message] = REFUSALS[outcome] ?? [500, 'Server error'];
  return res.status(status).json({ message });
}

async function actorName(c: PoolClient, callerId: string): Promise<string> {
  return (await usernames(c, [callerId])).get(callerId)?.username ?? '(unknown)';
}

/** Deletes an account and what it owns, as the Profile page's own deletion does (api/profile.ts). */
async function deleteAccountRows(c: PoolClient, id: string, username: string): Promise<void> {
  await c.query('DELETE FROM login_failures WHERE username_key = LOWER($1)', [username]);
  await c.query(`DELETE FROM rate_events WHERE bucket = 'feedback' AND key = $1`, [id]);
  await c.query('DELETE FROM users WHERE id = $1', [id]);
}

// PATCH /api/admin/status { id, status: 'suspended' | 'active', note? } — suspend or reinstate.
async function updateStatus(req: VercelRequest, res: VercelResponse, callerId: string) {
  const { id, status } = req.body ?? {};
  if (typeof id !== 'string' || !UUID_RE.test(id) || (status !== 'suspended' && status !== 'active')) {
    return res.status(400).json({ message: 'id and status (suspended|active) required' });
  }
  try {
    const outcome = await inTransaction(async c => {
      const t = await lockTarget(c, callerId, id);
      if (typeof t === 'string') return t;
      if (t.status === 'pending') return 'pending';
      if (t.status !== status) {
        // Suspending also stamps password_changed_at, which refuses every session issued before now
        // (shared auth.ts). So reinstating an account does not bring an old session back to life:
        // they sign in afresh.
        await c.query(
          `UPDATE users SET status = $1::varchar, password_changed_at = CASE WHEN $1::varchar = 'suspended' THEN NOW() ELSE password_changed_at END
           WHERE id = $2`,
          [status, id],
        );
        await recordAudit(c, {
          actorId: callerId, actorUsername: await actorName(c, callerId), targetId: id, targetUsername: t.username,
          action: status === 'suspended' ? 'suspend' : 'unsuspend', detail: cleanNote(req.body?.note),
        });
      }
      return { status };
    });
    return sendOutcome(res, outcome);
  } catch (err) {
    console.error('admin update status error', err);
    return res.status(500).json({ message: 'Server error' });
  }
}

// POST /api/admin/approve { id, note? } — a pending account becomes active, with the "new accounts"
// games as they stand now (the setting may have changed while it waited).
async function approveAccount(req: VercelRequest, res: VercelResponse, callerId: string) {
  const { id } = req.body ?? {};
  if (typeof id !== 'string' || !UUID_RE.test(id)) return res.status(400).json({ message: 'id required' });
  try {
    const outcome = await inTransaction(async c => {
      const t = await lockTarget(c, callerId, id);
      if (typeof t === 'string') return t;
      if (t.status !== 'pending') return 'not_pending';
      const access = await newAccountAccess(c);
      await c.query(`UPDATE users SET status = 'active', game_access = $1::jsonb WHERE id = $2`, [
        access === null ? null : JSON.stringify(access),
        id,
      ]);
      await recordAudit(c, {
        actorId: callerId, actorUsername: await actorName(c, callerId), targetId: id, targetUsername: t.username,
        action: 'approve_account', detail: cleanNote(req.body?.note),
      });
      return { status: 'active', games: resolveAccess(access) };
    });
    return sendOutcome(res, outcome);
  } catch (err) {
    console.error('admin approve error', err);
    return res.status(500).json({ message: 'Server error' });
  }
}

// POST /api/admin/reject { id, note? } — a pending account is deleted. It never played, so there is
// nothing of value to keep; the history keeps its name and the note. They may register again, and
// would wait in the queue again.
async function rejectAccount(req: VercelRequest, res: VercelResponse, callerId: string) {
  const { id } = req.body ?? {};
  if (typeof id !== 'string' || !UUID_RE.test(id)) return res.status(400).json({ message: 'id required' });
  try {
    const outcome = await inTransaction(async c => {
      const t = await lockTarget(c, callerId, id);
      if (typeof t === 'string') return t;
      if (t.status !== 'pending') return 'not_pending';
      await recordAudit(c, {
        actorId: callerId, actorUsername: await actorName(c, callerId), targetId: id, targetUsername: t.username,
        action: 'reject_account', detail: cleanNote(req.body?.note),
      });
      await deleteAccountRows(c, id, t.username);
      return { success: true };
    });
    return sendOutcome(res, outcome);
  } catch (err) {
    console.error('admin reject error', err);
    return res.status(500).json({ message: 'Server error' });
  }
}

// POST /api/admin/delete-account { id, confirm, note? } — deletes an account and every save it owns.
// `confirm` must repeat the account's username exactly, so a mis-click cannot do it. Not for your own
// account (the Profile page does that, and asks for your password) and not for an admin's.
async function deleteAccount(req: VercelRequest, res: VercelResponse, callerId: string) {
  const { id, confirm } = req.body ?? {};
  if (typeof id !== 'string' || !UUID_RE.test(id) || typeof confirm !== 'string') {
    return res.status(400).json({ message: 'id and confirm (the username) required' });
  }
  try {
    const outcome = await inTransaction(async c => {
      const t = await lockTarget(c, callerId, id);
      if (typeof t === 'string') return t;
      if (confirm !== t.username) return 'mismatch';
      await recordAudit(c, {
        actorId: callerId, actorUsername: await actorName(c, callerId), targetId: id, targetUsername: t.username,
        action: 'delete_account', detail: cleanNote(req.body?.note),
      });
      await deleteAccountRows(c, id, t.username);
      return { success: true };
    });
    if (outcome === 'mismatch') return res.status(400).json({ message: 'Type the username exactly to confirm.' });
    return sendOutcome(res, outcome);
  } catch (err) {
    console.error('admin delete account error', err);
    return res.status(500).json({ message: 'Server error' });
  }
}

// GET /api/admin/audit — the most recent 100 access changes, newest first.
async function listAudit(res: VercelResponse) {
  try {
    const { rows } = await getDb().query(
      `SELECT id, at, actor_username, target_username, action, detail
       FROM admin_audit ORDER BY at DESC, id DESC LIMIT 100`,
    );
    return res.json({
      entries: rows.map(r => ({
        id: String(r.id),
        at: new Date(r.at).getTime(),
        actor: r.actor_username,
        target: r.target_username,
        action: r.action,
        detail: r.detail,
      })),
    });
  } catch (err) {
    console.error('admin list audit error', err);
    return res.status(500).json({ message: 'Server error' });
  }
}

async function listFeedback(res: VercelResponse) {
  const db = getDb();
  try {
    const { rows } = await db.query(
      `SELECT f.id, f.game, f.type, f.message, f.status, f.created_at,
              u.username
       FROM feedback f
       LEFT JOIN users u ON u.id = f.user_id
       ORDER BY f.created_at DESC
       LIMIT 200`,
    );
    const items = rows.map(r => ({
      id: r.id,
      game: r.game,
      type: r.type,
      message: r.message,
      status: r.status,
      createdAt: new Date(r.created_at).getTime(),
      username: r.username ?? '(deleted user)',
    }));
    return res.json({ items });
  } catch (err) {
    console.error('admin list feedback error', err);
    return res.status(500).json({ message: 'Server error' });
  }
}

async function updateFeedback(req: VercelRequest, res: VercelResponse) {
  const { id, status } = req.body ?? {};
  if (typeof id !== 'string' || !UUID_RE.test(id) || (status !== 'open' && status !== 'resolved')) {
    return res.status(400).json({ message: 'id and status (open|resolved) required' });
  }
  const db = getDb();
  try {
    await db.query('UPDATE feedback SET status = $1 WHERE id = $2', [status, id]);
    return res.json({ success: true });
  } catch (err) {
    console.error('admin update feedback error', err);
    return res.status(500).json({ message: 'Server error' });
  }
}

/* ---------- Email friends (Admin page, Email friends tab; _lib/outreach.ts) ---------- */

const MAX_SUBJECT = 200;
const MAX_BODY = 20_000;

// GET /api/admin/outreach — the friends list with what each has been sent, the email sequence with
// its drafts, and whether sending and Claude are set up.
async function getOutreach(req: VercelRequest, res: VercelResponse) {
  try {
    const db = getDb();
    const { rows: contacts } = await db.query(
      `SELECT c.id, c.email, c.name, c.status, c.created_at, c.unsubscribed_at,
              COALESCE(json_agg(json_build_object('template', s.template, 'sentAt', s.sent_at) ORDER BY s.sent_at)
                       FILTER (WHERE s.id IS NOT NULL), '[]') AS sent
       FROM outreach_contacts c LEFT JOIN outreach_sends s ON s.contact_id = c.id
       GROUP BY c.id ORDER BY c.created_at DESC, c.email`,
    );
    const portal = portalUrl(req);
    const now = new Date();
    const monthly = await getMonthlySettings(db);
    // The next letter's month: this one until its run has finished, then the next.
    const nextMonth = monthly.lastMonth === monthOf(now) ? monthOf(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))) : monthOf(now);
    const { due, resting } = await whoIsDue(db, nextMonth, now);
    return res.json({
      monthly: {
        ...monthly,
        cron: !!process.env.CRON_SECRET,
        nextRun: nextRunDate(monthly, now),
        nextMonth,
        nextMonthName: monthName(nextMonth),
        featured: featuredGame(nextMonth).label,
        due: due.length,
        dueLetter: due.filter(d => d.template.startsWith('monthly-')).length,
        resting,
      },
      sending: sendingConfigured(),
      writer: writerConfigured(),
      from: sendingConfigured() ? process.env.OUTREACH_FROM : null,
      portal,
      sequence: SEQUENCE_KEYS,
      templates: TEMPLATES.map(t => ({ key: t.key, label: t.label, purpose: t.purpose, ...draftFor(t.key, portal)! })),
      contacts: contacts.map(r => ({
        id: r.id,
        email: r.email,
        name: r.name,
        status: r.status,
        addedAt: new Date(r.created_at).getTime(),
        unsubscribedAt: r.unsubscribed_at ? new Date(r.unsubscribed_at).getTime() : null,
        sent: (r.sent as { template: string; sentAt: string }[]).map(x => ({ template: x.template, sentAt: new Date(x.sentAt).getTime() })),
      })),
    });
  } catch (err) {
    console.error('admin outreach list error', err);
    return res.status(500).json({ message: 'Server error' });
  }
}

// POST /api/admin/outreach-contacts { list } — adds friends from pasted text, one per line.
// An address already on the list is left as it is: in particular, a friend who unsubscribed stays
// unsubscribed and cannot be put back by adding them again.
async function addContacts(req: VercelRequest, res: VercelResponse, callerId: string) {
  const list = req.body?.list;
  if (typeof list !== 'string' || !list.trim() || list.length > 50_000) {
    return res.status(400).json({ message: 'Paste one or more email addresses' });
  }
  const { contacts, rejected } = parseContacts(list);
  if (contacts.length > 500) return res.status(400).json({ message: 'At most 500 addresses at a time' });
  try {
    // The ids of the people actually added, so the Admin page can send them the introduction at once.
    const addedIds: string[] = [];
    for (const c of contacts) {
      const { rows } = await getDb().query(
        `INSERT INTO outreach_contacts (email, name, added_by) VALUES ($1, $2, $3)
         ON CONFLICT ((LOWER(email))) DO NOTHING RETURNING id`,
        [c.email, c.name, callerId],
      );
      if (rows[0]) addedIds.push(rows[0].id);
    }
    return res.json({ added: addedIds.length, addedIds, existing: contacts.length - addedIds.length, rejected });
  } catch (err) {
    console.error('admin outreach add error', err);
    return res.status(500).json({ message: 'Server error' });
  }
}

// POST /api/admin/outreach-remove { id } — takes a friend off the list, with their send history.
// Not for a friend who unsubscribed: their row is what stops them being added and mailed again.
async function removeContact(req: VercelRequest, res: VercelResponse) {
  const { id } = req.body ?? {};
  if (typeof id !== 'string' || !UUID_RE.test(id)) return res.status(400).json({ message: 'id required' });
  try {
    const { rows } = await getDb().query('SELECT status FROM outreach_contacts WHERE id = $1', [id]);
    if (!rows[0]) return res.status(404).json({ message: 'Not on the list' });
    if (rows[0].status === 'unsubscribed') {
      return res.status(400).json({ message: 'They unsubscribed, so they stay on the list as unsubscribed. That is what stops them being emailed again.' });
    }
    await getDb().query('DELETE FROM outreach_contacts WHERE id = $1', [id]);
    return res.json({ success: true });
  } catch (err) {
    console.error('admin outreach remove error', err);
    return res.status(500).json({ message: 'Server error' });
  }
}

// POST /api/admin/outreach-draft { template, brief?, subject?, body? } — with no brief and no draft,
// the built-in draft; otherwise Claude writes one from the brief and the current draft.
async function draftEmail(req: VercelRequest, res: VercelResponse) {
  const { template, brief, subject, body } = req.body ?? {};
  if (typeof template !== 'string' || !TEMPLATE_KEYS.includes(template)) return res.status(400).json({ message: 'Unknown email' });
  const portal = portalUrl(req);
  const base = draftFor(template, portal)!;
  if (req.body?.ai !== true) return res.json(base);
  if (!writerConfigured()) return res.status(503).json({ message: 'Writing with Claude is not set up: add ANTHROPIC_API_KEY.', code: 'writer_off' });
  const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
  try {
    const out = await writeWithClaude(portal, str(brief, 2000).trim(), {
      subject: str(subject, MAX_SUBJECT) || base.subject,
      body: str(body, MAX_BODY) || base.body,
    });
    if (!out) return res.status(502).json({ message: 'Claude did not return a usable email. Try again, or edit the draft yourself.' });
    return res.json(out);
  } catch (err) {
    console.error('admin outreach draft error', err);
    return res.status(502).json({ message: 'Could not reach Claude. Try again, or edit the draft yourself.' });
  }
}

// POST /api/admin/outreach-send { template, subject, body, contactIds, test? }
//
// test: true sends one copy to the admin's own account address, unrecorded, to see it in an inbox.
// Otherwise sends to the chosen friends who are still subscribed and, for an email in the sequence,
// have not had it before; anyone skipped is listed with the reason. Up to 100 at a time, through one
// request to the email service. The whole send runs under a lock with the recording, so a double
// click cannot email anyone twice, and a send the service refuses records nothing.
async function sendOutreach(req: VercelRequest, res: VercelResponse, callerId: string) {
  const { template, subject, body, contactIds, test } = req.body ?? {};
  if (typeof template !== 'string' || !TEMPLATE_KEYS.includes(template)) return res.status(400).json({ message: 'Unknown email' });
  if (typeof subject !== 'string' || !subject.trim() || subject.length > MAX_SUBJECT) return res.status(400).json({ message: 'Write a subject line' });
  if (typeof body !== 'string' || !body.trim() || body.length > MAX_BODY) return res.status(400).json({ message: 'Write the email first' });
  if (!sendingConfigured()) {
    return res.status(503).json({ message: 'Sending is not set up: add RESEND_API_KEY and OUTREACH_FROM in Vercel.', code: 'sending_off' });
  }
  const portal = portalUrl(req);

  if (test === true) {
    try {
      const { rows } = await getDb().query('SELECT username, email FROM users WHERE id = $1', [callerId]);
      if (!rows[0]?.email) return res.status(400).json({ message: 'Your account has no email address to send a test to.' });
      const preview = `${portal}/api/unsubscribe?preview=1`;
      const email = renderEmail({ subject: `[Test] ${subject}`, body, name: rows[0].username, unsubscribe: preview, portal, kicker: kickerFor(req.body?.kicker) });
      await sendBatch([{ ...email, to: rows[0].email, unsubscribe: preview }]);
      return res.json({ sent: 1, to: rows[0].email, skipped: [] });
    } catch (err) {
      if (err instanceof SendError) return res.status(502).json({ message: `The email service refused it: ${err.message}` });
      console.error('admin outreach test send error', err);
      return res.status(502).json({ message: 'Could not send the test email' });
    }
  }

  if (!Array.isArray(contactIds) || !contactIds.length || !contactIds.every(id => typeof id === 'string' && UUID_RE.test(id))) {
    return res.status(400).json({ message: 'Choose who to send it to' });
  }
  if (contactIds.length > 100) return res.status(400).json({ message: 'At most 100 friends at a time' });

  try {
    const outcome = await inTransaction(async c => {
      await c.query('SELECT pg_advisory_xact_lock($1)', [74_210_077]); // one send at a time, portal-wide
      const { rows } = await c.query(
        `SELECT c.id, c.email, c.name, c.status,
                EXISTS (SELECT 1 FROM outreach_sends s WHERE s.contact_id = c.id AND s.template = $2) AS had_it
         FROM outreach_contacts c WHERE c.id = ANY($1::uuid[])`,
        [contactIds, template],
      );
      const skipped: { email: string; reason: string }[] = [];
      const go = rows.filter(r => {
        if (r.status !== 'active') { skipped.push({ email: r.email, reason: 'unsubscribed' }); return false; }
        if (r.had_it && template !== 'custom') { skipped.push({ email: r.email, reason: 'already had this email' }); return false; }
        return true;
      });
      if (!go.length) return { sent: 0, skipped };
      const emails = go.map(r => {
        const unsubscribe = unsubscribeUrl(portal, r.id);
        return { ...renderEmail({ subject, body, name: r.name, unsubscribe, portal }), to: r.email, unsubscribe };
      });
      const ids = await sendBatch(emails);
      const storedSubject = subject.trim().slice(0, MAX_SUBJECT);
      for (let i = 0; i < go.length; i++) {
        await c.query(
          'INSERT INTO outreach_sends (contact_id, template, subject, sent_by, provider_id) VALUES ($1, $2, $3, $4, $5)',
          [go[i].id, template, storedSubject, callerId, ids[i] || null],
        );
      }
      await recordAudit(c, {
        actorId: callerId,
        actorUsername: await actorName(c, callerId),
        targetId: null,
        targetUsername: go.length === 1 ? `(1 friend)` : `(${go.length} friends)`,
        action: 'send_outreach',
        detail: `${template}: ${storedSubject}`.slice(0, 300),
      });
      return { sent: go.length, skipped };
    });
    return res.json(outcome);
  } catch (err) {
    if (err instanceof SendError) return res.status(502).json({ message: `The email service refused it, so nothing was sent: ${err.message}` });
    console.error('admin outreach send error', err);
    return res.status(500).json({ message: 'Server error. Nothing was recorded as sent.' });
  }
}

/** The small line beside the masthead in a test or preview. */
const kickerFor = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 40) : undefined);

// POST /api/admin/outreach-preview { subject, body, name?, kicker? } or { monthly: true, note? }
// — the email exactly as it will arrive, as HTML, for the Admin page to show in a frame.
async function previewEmail(req: VercelRequest, res: VercelResponse) {
  const portal = portalUrl(req);
  const name = typeof req.body?.name === 'string' ? req.body.name.slice(0, 80) : null;
  const unsubscribe = `${portal}/api/unsubscribe?preview=1`;
  try {
    if (req.body?.monthly === true) {
      const db = getDb();
      const s = await getMonthlySettings(db);
      const now = new Date();
      const month = s.lastMonth === monthOf(now) ? monthOf(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))) : monthOf(now);
      const note = typeof req.body?.note === 'string' ? req.body.note.slice(0, 1200) : null;
      const letter = letterFor(portal, month, s, await portalStats(db), note);
      const email = renderEmail({ ...letter, name, unsubscribe, portal, kicker: `${monthName(month)} ${month.slice(0, 4)}` });
      return res.json({ subject: email.subject, html: email.html });
    }
    const { subject, body } = req.body ?? {};
    if (typeof subject !== 'string' || typeof body !== 'string' || subject.length > MAX_SUBJECT || body.length > MAX_BODY) {
      return res.status(400).json({ message: 'subject and body required' });
    }
    const email = renderEmail({ subject, body, name, unsubscribe, portal, kicker: kickerFor(req.body?.kicker) });
    return res.json({ subject: email.subject, html: email.html });
  } catch (err) {
    console.error('admin outreach preview error', err);
    return res.status(500).json({ message: 'Server error' });
  }
}

// PUT /api/admin/outreach-monthly { enabled?, day?, autoWrite?, note? } — the monthly letter's settings.
async function updateMonthly(req: VercelRequest, res: VercelResponse, callerId: string) {
  const b = req.body ?? {};
  if (b.enabled !== undefined && typeof b.enabled !== 'boolean') return res.status(400).json({ message: 'enabled must be true or false' });
  if (b.autoWrite !== undefined && typeof b.autoWrite !== 'boolean') return res.status(400).json({ message: 'autoWrite must be true or false' });
  if (b.day !== undefined && !(Number.isInteger(b.day) && b.day >= 1 && b.day <= 28)) return res.status(400).json({ message: 'day must be 1 to 28' });
  if (b.note !== undefined && (typeof b.note !== 'string' || b.note.length > 1200)) return res.status(400).json({ message: 'The note is too long' });
  try {
    const out = await inTransaction(async c => {
      const s = await getMonthlySettings(c);
      const next = {
        ...s,
        ...(b.enabled !== undefined ? { enabled: b.enabled } : {}),
        ...(b.day !== undefined ? { day: b.day } : {}),
        ...(b.autoWrite !== undefined ? { autoWrite: b.autoWrite } : {}),
        ...(b.note !== undefined ? { note: b.note.trim() } : {}),
      };
      await saveMonthlySettings(c, next);
      if (next.enabled !== s.enabled || next.day !== s.day) {
        await recordAudit(c, {
          actorId: callerId, actorUsername: await actorName(c, callerId), targetId: null, targetUsername: '(friends list)',
          action: 'set_monthly_email', detail: next.enabled ? `on, day ${next.day}` : 'off',
        });
      }
      return next;
    });
    return res.json(out);
  } catch (err) {
    console.error('admin outreach monthly settings error', err);
    return res.status(500).json({ message: 'Server error' });
  }
}

// POST /api/admin/outreach-monthly-note { brief? } — Claude writes an opening note for the next
// letter, for the admin to read, edit and save. Nothing is saved here.
async function monthlyNote(req: VercelRequest, res: VercelResponse) {
  if (!writerConfigured()) return res.status(503).json({ message: 'Writing with Claude is not set up: add ANTHROPIC_API_KEY.', code: 'writer_off' });
  try {
    const db = getDb();
    const s = await getMonthlySettings(db);
    const now = new Date();
    const month = s.lastMonth === monthOf(now) ? monthOf(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))) : monthOf(now);
    const brief = typeof req.body?.brief === 'string' ? req.body.brief.slice(0, 2000) : '';
    const note = await writeMonthlyNote(portalUrl(req), month, await portalStats(db), brief);
    if (!note) return res.status(502).json({ message: 'Claude did not return a usable note. Try again, or write your own.' });
    return res.json({ note });
  } catch (err) {
    console.error('admin outreach monthly note error', err);
    return res.status(502).json({ message: 'Could not reach Claude. Try again, or write your own.' });
  }
}

// POST /api/admin/outreach-monthly-run — sends this month's letter now, instead of waiting for the
// day. The same rules as the cron's run (one email per friend per month, nobody emailed recently),
// and it counts as this month's run, so the cron does not send again.
async function runMonthlyNow(req: VercelRequest, res: VercelResponse, callerId: string) {
  try {
    const db = getDb();
    const { rows } = await db.query('SELECT username FROM users WHERE id = $1', [callerId]);
    const outcome = await runMonthly(db, new Date(), portalUrl(req), { force: true, actorId: callerId, actorName: rows[0]?.username ?? '(unknown)' });
    if (outcome.status === 'skipped') return res.status(409).json({ message: `Nothing sent: ${outcome.reason}.`, ...outcome });
    if (outcome.status === 'failed') return res.status(502).json({ message: `The email service refused part of it (${outcome.error}). ${outcome.sent} sent; the rest go at the next run.`, ...outcome });
    return res.json(outcome);
  } catch (err) {
    console.error('admin outreach monthly run error', err);
    return res.status(500).json({ message: 'Server error' });
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handleCors(req, res)) return;

  const user = await requireUser(req, res);
  if (!user) return;
  if (!(await isAdmin(getDb(), user.userId))) return res.status(403).json({ message: 'Admin access only' });

  const resource = queryParam(req, 'resource');

  if (resource === 'users' && req.method === 'GET') return listUsers(res);
  if (resource === 'users' && req.method === 'PATCH') return updateUserRole(req, res, user.userId);
  if (resource === 'reset-password' && req.method === 'POST') return resetPassword(req, res, user.userId);
  if (resource === 'audit' && req.method === 'GET') return listAudit(res);
  if (resource === 'access' && req.method === 'PATCH') return updateAccess(req, res, user.userId);
  if (resource === 'access-all' && req.method === 'POST') return updateAccessAll(req, res, user.userId);
  if (resource === 'settings' && req.method === 'GET') return getSettings(res);
  if (resource === 'settings' && req.method === 'PUT') return updateSettings(req, res, user.userId);
  if (resource === 'status' && req.method === 'PATCH') return updateStatus(req, res, user.userId);
  if (resource === 'approve' && req.method === 'POST') return approveAccount(req, res, user.userId);
  if (resource === 'reject' && req.method === 'POST') return rejectAccount(req, res, user.userId);
  if (resource === 'delete-account' && req.method === 'POST') return deleteAccount(req, res, user.userId);
  if (resource === 'outreach' && req.method === 'GET') return getOutreach(req, res);
  if (resource === 'outreach-contacts' && req.method === 'POST') return addContacts(req, res, user.userId);
  if (resource === 'outreach-remove' && req.method === 'POST') return removeContact(req, res);
  if (resource === 'outreach-draft' && req.method === 'POST') return draftEmail(req, res);
  if (resource === 'outreach-send' && req.method === 'POST') return sendOutreach(req, res, user.userId);
  if (resource === 'outreach-preview' && req.method === 'POST') return previewEmail(req, res);
  if (resource === 'outreach-monthly' && req.method === 'PUT') return updateMonthly(req, res, user.userId);
  if (resource === 'outreach-monthly-note' && req.method === 'POST') return monthlyNote(req, res);
  if (resource === 'outreach-monthly-run' && req.method === 'POST') return runMonthlyNow(req, res, user.userId);
  if (resource === 'feedback' && req.method === 'GET') return listFeedback(res);
  if (resource === 'feedback' && req.method === 'PATCH') return updateFeedback(req, res);

  return res.status(404).json({ message: 'Not found' });
}
