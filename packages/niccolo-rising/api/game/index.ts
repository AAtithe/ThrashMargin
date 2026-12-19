import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { PoolClient } from 'pg';
import { v4 as uuid } from 'uuid';
import { getDb } from '../_lib/db';
import { requireUser } from '../_lib/auth';
import { handleCors } from '../_lib/cors';
import { queryParam } from '../_lib/query';
import { cleanName, createGame, isGameId, saveState, sendGameLimit, sendSaveResult } from '../_lib/saves';
import { createInitialState, migrateState } from '../../src/sim/state';
import {
  buyListed, duelPlayer, foundHouse, joinHouse, leaveHouse, listItem, processAction, unlistItem, whyIllegal,
} from '../../src/sim/actions';
import { randomInt } from 'crypto';
import { parseKeptAction } from '../../src/sim/serverKept';
import { MAX_SAVE_BYTES } from '../_lib/saves';

/**
 * The same `games` table every other game in the portal uses, discriminated by the `game` column.
 * 'niccolo_rising' is 14 characters, inside the column's VARCHAR(16), and the column carries no
 * CHECK constraint, so a fifth game needs no migration.
 */
const GAME_KIND = 'niccolo_rising';

/**
 * One function for `/api/play/niccolo-rising` (list, create) and `?id=` (load, save, delete), for
 * the reason Steady Eddie's records: the Hobby plan's 12-function ceiling. All five games now share one function, api/play/[kind].ts.
 *
 * Every route calls requireUser first and refuses the request without a verified session. That is the portal's real
 * sign-in boundary (CLAUDE.md, invariant 1) and must never be made optional.
 *
 * A character kept by the server (GameState.keptByServer, chosen at creation) is the exception to the
 * portal's usual trust model, where a browser saves its own game: its save is never written by a
 * browser (PUT refused), and every action goes through `POST ?id=...&act=1`, which stamps the
 * server's own time, runs the game's reducer under a row lock, and stores the result. That is what
 * lets two players' characters meet in a duel with neither side's state written by a browser
 * (multiplayer-scope.md §4.4). An ordinary character works exactly as before.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handleCors(req, res)) return;

  const user = await requireUser(req, res);
  if (!user) return;

  const db = getDb();
  const id = queryParam(req, 'id');
  // A malformed id cannot exist; answered here rather than as a database error.
  if (id !== undefined && !isGameId(id)) return res.status(404).json({ message: 'Game not found' });

  if (id === undefined) {
    if (req.method === 'POST') {
      const name = cleanName(req.body?.name, 'Claes');
      const seed = typeof req.body?.seed === 'string' ? req.body.seed.slice(0, 64) : undefined;
      const keptByServer = req.body?.keptByServer === true;
      const newId = uuid();
      // The server's clock, not the client's, starts the character. An ordinary character's browser
      // is authoritative after this (see the design doc, section 4); a kept one's never is.
      const state = createInitialState(newId, name, { seed, createdAt: Date.now(), keptByServer });
      try {
        const created = await createGame(db, {
          id: newId, ownerId: user.userId, game: GAME_KIND, status: 'active', turn: state.level, state, config: {},
        });
        if (!created) return sendGameLimit(res);
        return res.status(201).json({ gameId: newId, state, version: 0 });
      } catch (err) {
        console.error('create niccolo-rising game error', err);
        return res.status(500).json({ message: 'Server error' });
      }
    }

    if (req.method === 'GET') {
      try {
        const { rows } = await db.query(
          `SELECT id, status, turn, state->>'name' AS name, (state->>'keptByServer') = 'true' AS kept,
                  EXTRACT(EPOCH FROM updated_at) * 1000 AS saved_at
           FROM games WHERE owner_id = $1 AND game = $2 ORDER BY updated_at DESC LIMIT 50`,
          [user.userId, GAME_KIND],
        );
        const saves = rows.map(r => ({
          id: r.id,
          name: r.name ?? 'Claes',
          turn: Number(r.turn) || 1,
          status: r.status,
          savedAt: Math.round(parseFloat(r.saved_at)),
          keptByServer: r.kept === true,
        }));
        return res.json({ saves });
      } catch (err) {
        console.error('list niccolo-rising games error', err);
        return res.status(500).json({ message: 'Server error' });
      }
    }

    return res.status(405).end();
  }

  if (req.method === 'GET' && queryParam(req, 'rivals') === '1') return rivals(res, db, id, user.userId);
  if (req.method === 'GET' && queryParam(req, 'market') === '1') return market(res, db, id, user.userId);
  if (req.method === 'GET' && queryParam(req, 'houses') === '1') return houses(res, db, id, user.userId);
  if (req.method === 'POST' && queryParam(req, 'found') === '1') return found(req, res, db, id, user.userId);
  if (req.method === 'POST' && queryParam(req, 'join') === '1') return join(req, res, db, id, user.userId);
  if (req.method === 'POST' && queryParam(req, 'quit') === '1') return quit(res, db, id, user.userId);
  const expelId = queryParam(req, 'expel');
  if (req.method === 'POST' && expelId !== undefined) return expel(res, db, id, expelId, user.userId);
  if (req.method === 'POST' && queryParam(req, 'stall') === '1') return stall(req, res, db, id, user.userId);
  const unstallId = queryParam(req, 'unstall');
  if (req.method === 'POST' && unstallId !== undefined) return unstall(res, db, id, unstallId, user.userId);
  const purchaseId = queryParam(req, 'purchase');
  if (req.method === 'POST' && purchaseId !== undefined) return purchase(req, res, db, id, purchaseId, user.userId);
  const duelTarget = queryParam(req, 'duel');
  if (req.method === 'POST' && duelTarget !== undefined) return duel(res, db, id, duelTarget, user.userId);

  if (req.method === 'GET') {
    try {
      const { rows } = await db.query(
        'SELECT state, version FROM games WHERE id = $1 AND owner_id = $2 AND game = $3',
        [id, user.userId, GAME_KIND],
      );
      if (!rows[0]) return res.status(404).json({ message: 'Character not found' });
      return res.json({ state: rows[0].state, version: rows[0].version });
    } catch (err) {
      console.error('get niccolo-rising game error', err);
      return res.status(500).json({ message: 'Server error' });
    }
  }

  // `act=1`, not `op=act`: the portal's dispatcher sends every `op` request to a game's match handler.
  if (req.method === 'POST' && queryParam(req, 'act') === '1') return act(req, res, db, id, user.userId);

  if (req.method === 'PUT') {
    const { state } = req.body ?? {};
    if (!state || typeof state !== 'object') return res.status(400).json({ message: 'state required' });
    // Only the server makes a kept character, at creation; a browser cannot turn its own save into one.
    if (state.keptByServer !== undefined) return res.status(400).json({ message: 'A character is kept by the server only from its creation.' });
    try {
      const { rows: stored } = await db.query(
        `SELECT (state->>'keptByServer') = 'true' AS kept FROM games WHERE id = $1 AND owner_id = $2 AND game = $3`,
        [id, user.userId, GAME_KIND],
      );
      if (stored[0]?.kept) return res.status(409).json({ message: 'This character is kept by the server: its actions go through the server, not a save.', code: 'kept_by_server' });
      // A character has no end state: it is always active. `turn` carries the level for the list.
      const level = Number.isFinite(state.level) ? Number(state.level) : 1;
      const result = await saveState(db, {
        id, ownerId: user.userId, game: GAME_KIND, state, status: 'active', turn: level,
        version: req.body?.version,
      });
      return sendSaveResult(res, result);
    } catch (err) {
      console.error('save niccolo-rising state error', err);
      return res.status(500).json({ message: 'Server error' });
    }
  }

  if (req.method === 'DELETE') {
    try {
      await db.query('DELETE FROM games WHERE id = $1 AND owner_id = $2 AND game = $3', [id, user.userId, GAME_KIND]);
      return res.json({ success: true });
    } catch (err) {
      console.error('delete niccolo-rising game error', err);
      return res.status(500).json({ message: 'Server error' });
    }
  }

  return res.status(405).end();
}

/**
 * One action for a character kept by the server: the browser's action, rebuilt from its known fields
 * with the server's time in place of the browser's, run by the game's own reducer under a row lock
 * (so two tabs sending at once are applied one after the other). A refused action answers 422 with
 * the reducer's own reason, and the stored character, so the browser can show what the server has.
 */
async function act(req: VercelRequest, res: VercelResponse, db: ReturnType<typeof getDb>, id: string, userId: string) {
  const c = await db.connect();
  try {
    await c.query('BEGIN');
    const { rows } = await c.query(
      `SELECT state, version, NOW() AS now FROM games WHERE id = $1 AND owner_id = $2 AND game = $3 FOR UPDATE`,
      [id, userId, GAME_KIND],
    );
    if (!rows[0]) { await c.query('ROLLBACK'); return res.status(404).json({ message: 'Character not found' }); }
    const state = migrateState(rows[0].state);
    if (!state.keptByServer) {
      await c.query('ROLLBACK');
      return res.status(409).json({ message: 'This character is saved by its browser, not kept by the server.', code: 'not_kept' });
    }
    const now = new Date(rows[0].now).getTime();
    const action = parseKeptAction(req.body?.action, now);
    if (!action) {
      await c.query('ROLLBACK');
      return res.status(422).json({ message: 'That action is not one the game knows.', code: 'illegal', state, version: rows[0].version });
    }
    const next = processAction(state, action);
    if (next === state) {
      await c.query('ROLLBACK');
      return res.status(422).json({ message: whyIllegal(state, action) ?? 'That is not possible now.', code: 'illegal', state, version: rows[0].version });
    }
    const json = JSON.stringify(next);
    if (Buffer.byteLength(json, 'utf8') > MAX_SAVE_BYTES) {
      await c.query('ROLLBACK');
      return res.status(413).json({ message: 'That is larger than the portal accepts.', code: 'too_large' });
    }
    const level = Number.isFinite(next.level) ? Number(next.level) : 1;
    const { rows: up } = await c.query(
      `UPDATE games SET state = $2::jsonb, turn = $3, version = version + 1, updated_at = NOW() WHERE id = $1 RETURNING version`,
      [id, json, level],
    );
    await c.query('COMMIT');
    return res.json({ state: next, version: up[0].version });
  } catch (err) {
    await c.query('ROLLBACK').catch(() => {});
    console.error('act niccolo-rising error', err);
    return res.status(500).json({ message: 'Server error' });
  } finally {
    c.release();
  }
}

/**
 * Other accounts' characters kept by the server, for a kept character to duel: name, level, owner and
 * where they are (free in Bruges, in the Infirmary or the Steen until a time, on the road, abroad), as
 * stored. Never their stats, purse or anything else. Nearest in level first. An account that is not
 * active is never listed.
 */
async function rivals(res: VercelResponse, db: ReturnType<typeof getDb>, id: string, userId: string) {
  try {
    const { rows: me } = await db.query(
      `SELECT turn, (state->>'keptByServer') = 'true' AS kept, state->'house'->>'id' AS house_id FROM games WHERE id = $1 AND owner_id = $2 AND game = $3`,
      [id, userId, GAME_KIND],
    );
    if (!me[0]) return res.status(404).json({ message: 'Character not found' });
    if (!me[0].kept) return res.status(409).json({ message: 'Only a character kept by the server can duel other players.', code: 'not_kept' });
    const { rows } = await db.query(
      `SELECT g.id, g.state->>'name' AS name, g.turn AS level, u.username AS owner,
              g.state->'status'->>'kind' AS kind, g.state->'status'->>'until' AS until, g.state->'status'->>'arrives' AS arrives,
              g.state->'house'->>'id' AS house_id
       FROM games g JOIN users u ON u.id = g.owner_id
       WHERE g.game = $1 AND g.owner_id <> $2 AND (g.state->>'keptByServer') = 'true' AND u.status = 'active'
       ORDER BY ABS(g.turn - $3), g.updated_at DESC LIMIT 30`,
      [GAME_KIND, userId, me[0].turn],
    );
    return res.json({
      rivals: rows.map(r => ({
        id: r.id,
        name: r.name ?? 'A stranger',
        level: Number(r.level) || 1,
        owner: r.owner,
        status: r.kind ?? 'free',
        until: r.until ? Number(r.until) : r.arrives ? Number(r.arrives) : null,
        housemate: !!me[0].house_id && r.house_id === me[0].house_id,
      })),
    });
  } catch (err) {
    console.error('rivals niccolo-rising error', err);
    return res.status(500).json({ message: 'Server error' });
  }
}

/**
 * A duel between this account's kept character and another account's: both rows locked (in id
 * order, so two duels at once cannot deadlock), both brought to the database's clock, the fight run
 * by `duelPlayer`, and both results stored. A refusal answers 422 with its reason and this character.
 */
async function duel(res: VercelResponse, db: ReturnType<typeof getDb>, id: string, targetId: string, userId: string) {
  if (!isGameId(targetId)) return res.status(404).json({ message: 'No such character.' });
  const c = await db.connect();
  try {
    await c.query('BEGIN');
    const { rows } = await c.query(
      `SELECT g.id, g.owner_id, g.state, g.version, u.status AS owner_status, NOW() AS now
       FROM games g JOIN users u ON u.id = g.owner_id
       WHERE g.id = ANY($1::uuid[]) AND g.game = $2 ORDER BY g.id FOR UPDATE OF g`,
      [[id, targetId], GAME_KIND],
    );
    const mine = rows.find(r => r.id === id && r.owner_id === userId);
    const theirs = rows.find(r => r.id === targetId && r.id !== id);
    if (!mine) { await c.query('ROLLBACK'); return res.status(404).json({ message: 'Character not found' }); }
    if (!theirs || theirs.owner_status !== 'active') { await c.query('ROLLBACK'); return res.status(404).json({ message: 'No such character.' }); }
    if (theirs.owner_id === userId) {
      await c.query('ROLLBACK');
      return res.status(422).json({ message: 'You cannot fight your own characters.', code: 'illegal', state: mine.state, version: mine.version });
    }
    const now = new Date(rows[0].now).getTime();
    const r = duelPlayer(migrateState(mine.state), migrateState(theirs.state), now);
    if (r.refusal) {
      await c.query('ROLLBACK');
      return res.status(422).json({ message: r.refusal, code: 'illegal', state: mine.state, version: mine.version });
    }
    const save = (gameId: string, st: typeof r.attacker) => c.query(
      `UPDATE games SET state = $2::jsonb, turn = $3, version = version + 1, updated_at = NOW() WHERE id = $1 RETURNING version`,
      [gameId, JSON.stringify(st), Number.isFinite(st.level) ? st.level : 1],
    );
    const up = await save(id, r.attacker);
    await save(targetId, r.defender);
    await c.query('COMMIT');
    return res.json({ state: r.attacker, version: up.rows[0].version });
  } catch (err) {
    await c.query('ROLLBACK').catch(() => {});
    console.error('duel niccolo-rising error', err);
    return res.status(500).json({ message: 'Server error' });
  } finally {
    c.release();
  }
}

// ---------------------------------------------------------------------------------------------
// The market between players: lots kept characters have put up (rising_listings)
// ---------------------------------------------------------------------------------------------

/** Lots one kept character may have up at once. */
const MAX_STALLS = 10;

type Db = ReturnType<typeof getDb>;

/** Runs `f` in a transaction on one client, rolling back on anything thrown. */
async function inTx<T>(db: Db, f: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await db.connect();
  try {
    await c.query('BEGIN');
    const out = await f(c);
    await c.query('COMMIT');
    return out;
  } catch (err) {
    await c.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    c.release();
  }
}

/** Thrown inside a transaction to roll it back and answer with a status. */
class Answer { constructor(public status: number, public body: Record<string, unknown>) {} }

async function send(res: VercelResponse, label: string, f: () => Promise<Record<string, unknown>>) {
  try {
    return res.json(await f());
  } catch (err) {
    if (err instanceof Answer) return res.status(err.status).json(err.body);
    console.error(`${label} niccolo-rising error`, err);
    return res.status(500).json({ message: 'Server error' });
  }
}

const saveChar = (c: PoolClient, gameId: string, st: { level: number }) => c.query(
  `UPDATE games SET state = $2::jsonb, turn = $3, version = version + 1, updated_at = NOW() WHERE id = $1 RETURNING version`,
  [gameId, JSON.stringify(st), Number.isFinite(st.level) ? st.level : 1],
);

/**
 * Every lot up at the Waterhalle from active accounts' kept characters, cheapest first for each
 * item, with this character's own marked: item, quantity, price each and the seller's name.
 */
async function market(res: VercelResponse, db: Db, id: string, userId: string) {
  return send(res, 'market', async () => {
    const { rows: me } = await db.query(
      `SELECT (state->>'keptByServer') = 'true' AS kept FROM games WHERE id = $1 AND owner_id = $2 AND game = $3`,
      [id, userId, GAME_KIND],
    );
    if (!me[0]) throw new Answer(404, { message: 'Character not found' });
    if (!me[0].kept) throw new Answer(409, { message: 'Only a character kept by the server can trade with other players.', code: 'not_kept' });
    const { rows } = await db.query(
      `SELECT l.id, l.item_id, l.qty, l.price, l.seller_id, g.state->>'name' AS seller
       FROM rising_listings l JOIN games g ON g.id = l.seller_id JOIN users u ON u.id = g.owner_id
       WHERE u.status = 'active' ORDER BY l.item_id, l.price, l.created_at LIMIT 300`,
    );
    return {
      listings: rows.map(r => ({
        id: r.id, itemId: r.item_id, qty: r.qty, price: r.price, seller: r.seller ?? 'A stranger', mine: r.seller_id === id,
      })),
    };
  });
}

/** Puts a lot up: the character gives up the items (listItem) and the lot is recorded, together. */
async function stall(req: VercelRequest, res: VercelResponse, db: Db, id: string, userId: string) {
  const { itemId, qty, price } = req.body ?? {};
  return send(res, 'stall', () => inTx(db, async c => {
    const { rows } = await c.query(
      `SELECT state, NOW() AS now FROM games WHERE id = $1 AND owner_id = $2 AND game = $3 FOR UPDATE`,
      [id, userId, GAME_KIND],
    );
    if (!rows[0]) throw new Answer(404, { message: 'Character not found' });
    const { rows: n } = await c.query(`SELECT COUNT(*)::int AS n FROM rising_listings WHERE seller_id = $1`, [id]);
    if (n[0].n >= MAX_STALLS) throw new Answer(409, { message: `You may have ${MAX_STALLS} lots up at once. Take one down first.`, code: 'limit' });
    if (typeof itemId !== 'string' || itemId.length > 32) throw new Answer(422, { message: 'No such item.', code: 'illegal' });
    const r = listItem(migrateState(rows[0].state), itemId, qty, price, new Date(rows[0].now).getTime());
    if (r.refusal) throw new Answer(422, { message: r.refusal, code: 'illegal', state: rows[0].state });
    const up = await saveChar(c, id, r.state);
    await c.query(`INSERT INTO rising_listings (seller_id, item_id, qty, price) VALUES ($1, $2, $3, $4)`, [id, itemId, qty, price]);
    return { state: r.state, version: up.rows[0].version };
  }));
}

/** Takes one of this character's own lots back: the items come home (unlistItem) and the lot goes. */
async function unstall(res: VercelResponse, db: Db, id: string, listingId: string, userId: string) {
  if (!isGameId(listingId)) return res.status(404).json({ message: 'No such lot.' });
  return send(res, 'unstall', () => inTx(db, async c => {
    const { rows: lot } = await c.query(`SELECT item_id, qty, seller_id FROM rising_listings WHERE id = $1 FOR UPDATE`, [listingId]);
    if (!lot[0] || lot[0].seller_id !== id) throw new Answer(404, { message: 'No such lot.' });
    const { rows } = await c.query(
      `SELECT state, NOW() AS now FROM games WHERE id = $1 AND owner_id = $2 AND game = $3 FOR UPDATE`,
      [id, userId, GAME_KIND],
    );
    if (!rows[0]) throw new Answer(404, { message: 'No such lot.' });
    const r = unlistItem(migrateState(rows[0].state), lot[0].item_id, lot[0].qty, new Date(rows[0].now).getTime());
    if (r.refusal) throw new Answer(422, { message: r.refusal, code: 'illegal', state: rows[0].state });
    const up = await saveChar(c, id, r.state);
    await c.query(`DELETE FROM rising_listings WHERE id = $1`, [listingId]);
    return { state: r.state, version: up.rows[0].version };
  }));
}

/**
 * Buys from another account's lot: the lot is locked first, then both characters in id order (as a
 * duel locks them), so no two requests can deadlock; the sale (buyListed) is applied to both, and
 * the lot shrinks or goes. Never from one's own characters, so goods and groats cannot be passed
 * between one player's characters through the market.
 */
async function purchase(req: VercelRequest, res: VercelResponse, db: Db, id: string, listingId: string, userId: string) {
  if (!isGameId(listingId)) return res.status(404).json({ message: 'No such lot.' });
  const qty = req.body?.qty;
  return send(res, 'purchase', () => inTx(db, async c => {
    const { rows: lot } = await c.query(`SELECT item_id, qty, price, seller_id FROM rising_listings WHERE id = $1 FOR UPDATE`, [listingId]);
    if (!lot[0]) throw new Answer(404, { message: 'That lot has gone.', code: 'gone' });
    if (!Number.isInteger(qty) || qty < 1 || qty > lot[0].qty) throw new Answer(422, { message: `There are ${lot[0].qty} in that lot.`, code: 'illegal' });
    const { rows } = await c.query(
      `SELECT g.id, g.owner_id, g.state, u.status AS owner_status, NOW() AS now
       FROM games g JOIN users u ON u.id = g.owner_id
       WHERE g.id = ANY($1::uuid[]) AND g.game = $2 ORDER BY g.id FOR UPDATE OF g`,
      [[id, lot[0].seller_id], GAME_KIND],
    );
    const buyer = rows.find(r => r.id === id && r.owner_id === userId);
    const seller = rows.find(r => r.id === lot[0].seller_id);
    if (!buyer) throw new Answer(404, { message: 'Character not found' });
    if (!seller || seller.owner_status !== 'active') throw new Answer(404, { message: 'That lot has gone.', code: 'gone' });
    if (seller.owner_id === userId) throw new Answer(422, { message: 'That stall is one of your own characters\'.', code: 'illegal', state: buyer.state });
    const r = buyListed(migrateState(buyer.state), migrateState(seller.state), lot[0].item_id, qty, lot[0].price, new Date(rows[0].now).getTime());
    if (r.refusal) throw new Answer(422, { message: r.refusal, code: 'illegal', state: buyer.state });
    const up = await saveChar(c, id, r.buyer);
    await saveChar(c, seller.id, r.seller);
    if (qty === lot[0].qty) await c.query(`DELETE FROM rising_listings WHERE id = $1`, [listingId]);
    else await c.query(`UPDATE rising_listings SET qty = qty - $2 WHERE id = $1`, [listingId, qty]);
    return { state: r.buyer, version: up.rows[0].version };
  }));
}

// ---------------------------------------------------------------------------------------------
// Houses between players: rising_houses and rising_house_members, with GameState.house kept in step
// ---------------------------------------------------------------------------------------------

/** Members one house may have. */
const MAX_HOUSE_MEMBERS = 10;
/** The same alphabet and length as a match's invite code (no I, L, O, 0 or 1), so people read it alike. */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newHouseCode = () => Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');

/** This account's kept character, locked, or an Answer. */
async function lockMine(c: PoolClient, id: string, userId: string) {
  const { rows } = await c.query(
    `SELECT state, NOW() AS now FROM games WHERE id = $1 AND owner_id = $2 AND game = $3 FOR UPDATE`,
    [id, userId, GAME_KIND],
  );
  if (!rows[0]) throw new Answer(404, { message: 'Character not found' });
  return { state: migrateState(rows[0].state), now: new Date(rows[0].now).getTime(), raw: rows[0].state };
}

/**
 * Mends what deleting a character leaves behind (the database cannot, as a delete only cascades): a
 * house with no members left is closed, so its name is free again, and a house whose head was deleted
 * passes to the member there longest. Run before houses are read or founded.
 */
async function settleHouses(q: Pick<Db, 'query'> | PoolClient) {
  await q.query(`DELETE FROM rising_houses h WHERE NOT EXISTS (SELECT 1 FROM rising_house_members m WHERE m.house_id = h.id)`);
  await q.query(
    `UPDATE rising_houses h SET head_id = (SELECT m.game_id FROM rising_house_members m WHERE m.house_id = h.id ORDER BY m.joined_at LIMIT 1)
     WHERE h.head_id IS NULL`,
  );
}

/**
 * The houses, strongest first (a house's standing is its members' standing added together), with
 * this character's own house in full: its members, its head, and its invite code to pass on.
 */
async function houses(res: VercelResponse, db: Db, id: string, userId: string) {
  return send(res, 'houses', async () => {
    const { rows: me } = await db.query(
      `SELECT (state->>'keptByServer') = 'true' AS kept FROM games WHERE id = $1 AND owner_id = $2 AND game = $3`,
      [id, userId, GAME_KIND],
    );
    if (!me[0]) throw new Answer(404, { message: 'Character not found' });
    if (!me[0].kept) throw new Answer(409, { message: 'Only a character kept by the server can belong to a house.', code: 'not_kept' });
    await settleHouses(db);
    const { rows } = await db.query(
      `SELECT h.id, h.name, COUNT(m.game_id)::int AS members, COALESCE(SUM((g.state->>'standing')::int), 0)::int AS standing
       FROM rising_houses h JOIN rising_house_members m ON m.house_id = h.id JOIN games g ON g.id = m.game_id
       GROUP BY h.id ORDER BY standing DESC, h.name LIMIT 50`,
    );
    const { rows: mine } = await db.query(
      `SELECT h.id, h.name, h.invite_code, h.head_id FROM rising_house_members m JOIN rising_houses h ON h.id = m.house_id WHERE m.game_id = $1`,
      [id],
    );
    let house: Record<string, unknown> | null = null;
    if (mine[0]) {
      const { rows: members } = await db.query(
        `SELECT g.id, g.state->>'name' AS name, g.turn AS level, (g.state->>'standing')::int AS standing, u.username AS owner
         FROM rising_house_members m JOIN games g ON g.id = m.game_id JOIN users u ON u.id = g.owner_id
         WHERE m.house_id = $1 ORDER BY m.joined_at`,
        [mine[0].id],
      );
      house = {
        id: mine[0].id, name: mine[0].name, inviteCode: mine[0].invite_code, isHead: mine[0].head_id === id,
        members: members.map(m => ({ id: m.id, name: m.name, level: Number(m.level) || 1, standing: m.standing ?? 0, owner: m.owner, head: m.id === mine[0].head_id, you: m.id === id })),
      };
    }
    return { houses: rows, house };
  });
}

/** Founds a house: a free name, the cost paid (foundHouse), and the founder its first member and head. */
async function found(req: VercelRequest, res: VercelResponse, db: Db, id: string, userId: string) {
  const name = cleanName(req.body?.name, '').slice(0, 40);
  if (name.length < 3) return res.status(422).json({ message: 'A house needs a name of at least three letters.', code: 'illegal' });
  return send(res, 'found', () => inTx(db, async c => {
    const mine = await lockMine(c, id, userId);
    await settleHouses(c);
    const { rows: taken } = await c.query(`SELECT 1 FROM rising_houses WHERE LOWER(name) = LOWER($1)`, [name]);
    if (taken[0]) throw new Answer(409, { message: 'There is already a house of that name.', code: 'taken' });
    const { rows: made } = await c.query(
      `INSERT INTO rising_houses (name, invite_code, head_id) VALUES ($1, $2, $3) RETURNING id`, [name, newHouseCode(), id],
    );
    const r = foundHouse(mine.state, { id: made[0].id, name }, mine.now);
    if (r.refusal) throw new Answer(422, { message: r.refusal, code: 'illegal', state: mine.raw });
    await c.query(`INSERT INTO rising_house_members (game_id, house_id) VALUES ($1, $2)`, [id, made[0].id]);
    const up = await saveChar(c, id, r.state);
    return { state: r.state, version: up.rows[0].version };
  }));
}

/** Joins a house by its invite code, if it has room. */
async function join(req: VercelRequest, res: VercelResponse, db: Db, id: string, userId: string) {
  const code = String(req.body?.code ?? '').replace(/[\s-]/g, '').toUpperCase();
  if (!/^[A-Z2-9]{8}$/.test(code)) return res.status(422).json({ message: 'A house\'s code is eight letters and numbers.', code: 'illegal' });
  return send(res, 'join', () => inTx(db, async c => {
    const { rows: h } = await c.query(`SELECT id, name FROM rising_houses WHERE invite_code = $1 FOR UPDATE`, [code]);
    if (!h[0]) throw new Answer(404, { message: 'No house has that code.', code: 'not_found' });
    const { rows: n } = await c.query(`SELECT COUNT(*)::int AS n FROM rising_house_members WHERE house_id = $1`, [h[0].id]);
    if (n[0].n >= MAX_HOUSE_MEMBERS) throw new Answer(409, { message: `${h[0].name} has ${MAX_HOUSE_MEMBERS} members already.`, code: 'full' });
    const mine = await lockMine(c, id, userId);
    const r = joinHouse(mine.state, { id: h[0].id, name: h[0].name }, mine.now);
    if (r.refusal) throw new Answer(422, { message: r.refusal, code: 'illegal', state: mine.raw });
    await c.query(`INSERT INTO rising_house_members (game_id, house_id) VALUES ($1, $2)`, [id, h[0].id]);
    const up = await saveChar(c, id, r.state);
    return { state: r.state, version: up.rows[0].version };
  }));
}

/**
 * Leaves this character's house. If it was the head, the member there longest takes the house; if it
 * was the last, the house closes.
 */
async function quit(res: VercelResponse, db: Db, id: string, userId: string) {
  return send(res, 'quit', () => inTx(db, async c => {
    const { rows: m } = await c.query(
      `SELECT h.id, h.head_id FROM rising_house_members m JOIN rising_houses h ON h.id = m.house_id WHERE m.game_id = $1 FOR UPDATE OF h`,
      [id],
    );
    const mine = await lockMine(c, id, userId);
    const r = leaveHouse(mine.state, mine.now);
    if (r.refusal) throw new Answer(422, { message: r.refusal, code: 'illegal', state: mine.raw });
    if (m[0]) {
      await c.query(`DELETE FROM rising_house_members WHERE game_id = $1`, [id]);
      const { rows: next } = await c.query(
        `SELECT game_id FROM rising_house_members WHERE house_id = $1 ORDER BY joined_at LIMIT 1`, [m[0].id],
      );
      if (!next[0]) await c.query(`DELETE FROM rising_houses WHERE id = $1`, [m[0].id]);
      else if (m[0].head_id === id) await c.query(`UPDATE rising_houses SET head_id = $2 WHERE id = $1`, [m[0].id, next[0].game_id]);
    }
    const up = await saveChar(c, id, r.state);
    return { state: r.state, version: up.rows[0].version };
  }));
}

/** The head turns a member out of the house (never itself: it leaves with quit). */
async function expel(res: VercelResponse, db: Db, id: string, targetId: string, userId: string) {
  if (!isGameId(targetId)) return res.status(404).json({ message: 'No such member.' });
  return send(res, 'expel', () => inTx(db, async c => {
    const { rows: h } = await c.query(
      `SELECT h.id, h.head_id FROM rising_house_members m JOIN rising_houses h ON h.id = m.house_id
       JOIN games g ON g.id = m.game_id WHERE m.game_id = $1 AND g.owner_id = $2 FOR UPDATE OF h`,
      [id, userId],
    );
    if (!h[0] || h[0].head_id !== id) throw new Answer(403, { message: 'Only the head of a house can turn a member out.', code: 'not_head' });
    if (targetId === id) throw new Answer(422, { message: 'To leave your own house, leave it.', code: 'illegal' });
    const { rows: t } = await c.query(
      `SELECT g.state, NOW() AS now FROM rising_house_members m JOIN games g ON g.id = m.game_id
       WHERE m.game_id = $1 AND m.house_id = $2 FOR UPDATE OF g`,
      [targetId, h[0].id],
    );
    if (!t[0]) throw new Answer(404, { message: 'No such member.' });
    const r = leaveHouse(migrateState(t[0].state), new Date(t[0].now).getTime(), true);
    if (r.refusal) throw new Answer(422, { message: r.refusal, code: 'illegal' });
    await c.query(`DELETE FROM rising_house_members WHERE game_id = $1`, [targetId]);
    await saveChar(c, targetId, r.state);
    return { ok: true };
  }));
}
