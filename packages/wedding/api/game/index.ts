import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { Pool } from 'pg';
import { v4 as uuid } from 'uuid';
import { getDb } from '../_lib/db';
import { requireUser } from '../_lib/auth';
import { handleCors } from '../_lib/cors';
import { queryParam } from '../_lib/query';
import { createGame, isGameId, MAX_ACCOUNT_BYTES, MAX_SAVE_BYTES, sendGameLimit } from '../_lib/saves';
import { applyOps, emptyPlan, normalisePlan, parseOps } from '../../shared/plan';

/**
 * The wedding planner: one plan, shared by the couple.
 *
 * Stored in the shared `games` table like every game, with `game = 'wedding'`. The account that
 * creates the plan owns it (`owner_id`); the owner adds the other half of the couple by username,
 * and those accounts are kept in `config.members` as user ids. Owner and members read and edit the
 * plan alike; only the owner adds or removes members or deletes the plan, and a member may leave.
 *
 * Served at /api/play/wedding through api/play/[kind].ts, which signs the caller in (401) and checks
 * the account has this app (403; it is opt-in, off until an admin turns it on) before this runs. So a
 * member needs the app turned on too: being added to a plan grants nothing on its own.
 *
 * Every query below names the caller in its WHERE clause (`owner_id = me`, or `me` in members). There
 * is no read or write path by plan id alone.
 *
 * Edits arrive as operations on single items (PATCH, shared/plan.ts), never as a whole plan, and the
 * server applies them to the stored plan under a row lock. Two people editing at once each keep
 * their changes; only an edit to the same item by both at once is decided by which lands last.
 *
 *   GET                      the caller's plan, with its state: { plan: null } when there is none
 *   POST                     create the caller's plan (returns the one they are in if any)
 *   GET    ?id=&since=n      the plan if it changed since version n, else { unchanged: true }
 *   PATCH  ?id=   {ops}      apply edits; returns the new state and version
 *   POST   ?id=&member=add    {username}   owner only
 *   POST   ?id=&member=remove {username}   owner, or a member removing themselves
 *   DELETE ?id=              owner only
 */
const GAME_KIND = 'wedding';
const MAX_MEMBERS = 4;

type Db = Pool;
interface Row { id: string; owner_id: string; state: unknown; version: number; config: unknown }

const ACCESS = `game = '${GAME_KIND}' AND (owner_id::text = $1::text OR COALESCE(config->'members', '[]'::jsonb) ? $1::text)`;

function membersOf(config: unknown): string[] {
  const m = config && typeof config === 'object' ? (config as { members?: unknown }).members : undefined;
  return Array.isArray(m) ? m.filter((x): x is string => typeof x === 'string') : [];
}

async function planFor(db: Db, userId: string): Promise<Row | undefined> {
  const { rows } = await db.query(
    `SELECT id, owner_id, state, version, config FROM games WHERE ${ACCESS} ORDER BY created_at ASC LIMIT 1`,
    [userId],
  );
  return rows[0];
}

async function planById(db: Db, userId: string, id: string): Promise<Row | undefined> {
  const { rows } = await db.query(`SELECT id, owner_id, state, version, config FROM games WHERE ${ACCESS} AND id = $2`, [userId, id]);
  return rows[0];
}

/** Who shares the plan, by username, and whether each has the app turned on. */
async function people(db: Db, row: Row, me: string) {
  const ids = [row.owner_id, ...membersOf(row.config)];
  const { rows } = await db.query(
    `SELECT id, username, (game_access IS NOT NULL AND game_access ? '${GAME_KIND}') AS has_access
     FROM users WHERE id = ANY($1::uuid[])`,
    [ids],
  );
  const byId = new Map(rows.map(r => [r.id as string, r]));
  return ids
    .filter(id => byId.has(id))
    .map(id => ({ username: byId.get(id).username as string, owner: id === row.owner_id, you: id === me, hasAccess: byId.get(id).has_access === true }));
}

async function reply(db: Db, row: Row, me: string) {
  return {
    plan: { id: row.id, role: row.owner_id === me ? 'owner' : 'member', people: await people(db, row, me) },
    state: normalisePlan(row.state),
    version: row.version,
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handleCors(req, res)) return;
  const user = await requireUser(req, res);
  if (!user) return;
  const db = getDb();
  const me = user.userId;

  // From req.url, never req.query, which logs a deprecation warning on Vercel; see _lib/query.ts.
  const id = queryParam(req, 'id');
  if (id !== undefined && !isGameId(id)) return res.status(404).json({ message: 'Plan not found' });

  try {
    if (id === undefined) {
      if (req.method === 'GET') {
        const row = await planFor(db, me);
        return res.json(row ? await reply(db, row, me) : { plan: null });
      }
      if (req.method === 'POST') {
        // One plan per account, owned or shared: a second create returns the plan they are already in.
        const existing = await planFor(db, me);
        if (existing) return res.status(200).json(await reply(db, existing, me));
        const newId = uuid();
        const created = await createGame(db, {
          id: newId, ownerId: me, game: GAME_KIND, status: 'active', turn: 0, state: emptyPlan(), config: { members: [] },
        });
        if (!created) return sendGameLimit(res);
        const row = await planById(db, me, newId);
        return res.status(201).json(await reply(db, row!, me));
      }
      return res.status(405).end();
    }

    if (req.method === 'GET') {
      const row = await planById(db, me, id);
      if (!row) return res.status(404).json({ message: 'Plan not found' });
      const since = Number(queryParam(req, 'since'));
      if (Number.isInteger(since) && since === row.version) return res.json({ unchanged: true, version: row.version });
      return res.json(await reply(db, row, me));
    }

    if (req.method === 'PATCH') {
      const ops = parseOps(req.body?.ops);
      if (typeof ops === 'string') return res.status(400).json({ message: ops });
      // The row is locked for the length of one edit (FOR UPDATE), so edits from both people queue
      // behind each other and every one is applied to the plan as the last one left it.
      const client = await db.connect();
      try {
        await client.query('BEGIN');
        const { rows: found } = await client.query(
          `SELECT owner_id, state FROM games WHERE ${ACCESS} AND id = $2 FOR UPDATE`,
          [me, id],
        );
        const row = found[0] as { owner_id: string; state: unknown } | undefined;
        const refuse = async (status: number, message: string) => {
          await client.query('ROLLBACK');
          return res.status(status).json({ message });
        };
        if (!row) return await refuse(404, 'Plan not found');
        const after = applyOps(normalisePlan(row.state), ops);
        if (!after) return await refuse(413, 'That list is as long as the planner keeps.');
        const json = JSON.stringify(after);
        const bytes = Buffer.byteLength(json, 'utf8');
        if (bytes > MAX_SAVE_BYTES) return await refuse(413, 'The plan is larger than the portal accepts.');
        // Counted against the owner's storage, whoever is editing.
        const { rows: used } = await client.query(
          'SELECT COALESCE(SUM(pg_column_size(state)), 0)::bigint AS n FROM games WHERE owner_id = $1 AND id <> $2',
          [row.owner_id, id],
        );
        if (Number(used[0].n) + bytes > MAX_ACCOUNT_BYTES) return await refuse(413, "The plan owner's account is out of storage.");
        const tasksDone = Object.values(after.tasks).filter(t => t.done).length;
        const { rows } = await client.query(
          'UPDATE games SET state = $2, turn = $3, version = version + 1, updated_at = NOW() WHERE id = $1 RETURNING version',
          [id, json, tasksDone],
        );
        await client.query('COMMIT');
        return res.json({ state: after, version: rows[0].version });
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    }

    if (req.method === 'POST') {
      const action = queryParam(req, 'member');
      if (action !== 'add' && action !== 'remove') return res.status(400).json({ message: 'Unknown request' });
      const row = await planById(db, me, id);
      if (!row) return res.status(404).json({ message: 'Plan not found' });
      const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
      if (!username || username.length > 32) return res.status(400).json({ message: 'A username is required' });
      const { rows: found } = await db.query(
        "SELECT id FROM users WHERE LOWER(username) = LOWER($1) AND status = 'active'",
        [username],
      );
      const target = found[0]?.id as string | undefined;
      const members = membersOf(row.config);
      const isOwner = row.owner_id === me;

      if (action === 'add') {
        if (!isOwner) return res.status(403).json({ message: 'Only the person who created the plan can add people to it.' });
        if (!target) return res.status(404).json({ message: 'No active account has that username.' });
        if (target === row.owner_id || members.includes(target)) return res.status(409).json({ message: 'That account already shares this plan.' });
        if (members.length >= MAX_MEMBERS) return res.status(409).json({ message: `A plan is shared with at most ${MAX_MEMBERS} other accounts.` });
        const { rows: other } = await db.query(`SELECT 1 FROM games WHERE ${ACCESS}`, [target]);
        if (other.length) return res.status(409).json({ message: 'That account already has a wedding plan of its own.' });
        members.push(target);
      } else {
        if (!target || !members.includes(target)) return res.status(404).json({ message: 'That account does not share this plan.' });
        if (!isOwner && target !== me) return res.status(403).json({ message: 'Only the person who created the plan can remove someone else.' });
        members.splice(members.indexOf(target), 1);
      }
      await db.query(
        `UPDATE games SET config = jsonb_set(COALESCE(config, '{}'::jsonb), '{members}', $3::jsonb), updated_at = NOW()
         WHERE ${ACCESS} AND id = $2`,
        [me, id, JSON.stringify(members)],
      );
      if (action === 'remove' && target === me) return res.json({ left: true });
      const fresh = await planById(db, me, id);
      return res.json(await reply(db, fresh!, me));
    }

    if (req.method === 'DELETE') {
      const { rowCount } = await db.query(`DELETE FROM games WHERE id = $1 AND owner_id = $2 AND game = '${GAME_KIND}'`, [id, me]);
      if (!rowCount) return res.status(403).json({ message: 'Only the person who created the plan can delete it.' });
      return res.json({ success: true });
    }

    return res.status(405).end();
  } catch (err) {
    console.error('wedding planner error', err);
    return res.status(500).json({ message: 'Server error' });
  }
}
