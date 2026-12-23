import type { VercelRequest, VercelResponse } from '@vercel/node';
import type { getDb } from '../_lib/db';
import { queryParam } from '../_lib/query';
import { isGameId } from '../_lib/saves';
import {
  COHORT_DECKS,
  COHORT_MAX_MEMBERS,
  COHORT_MAX_OWNED,
  COHORT_MIN_ANSWERS,
  COHORT_NAME_MAX,
  isCohortDeck,
  type CohortDeckKey,
} from '../../src/ledger/cohortDecks';

/**
 * Cohorts: a group (a leadership team, a training group) plays the same set of judgement calls and,
 * once each person has answered a call, sees how the group decided. Not a contest: there is no score
 * between people, only the spread of choices and what each choice costs on the four practice meters.
 *
 * Reached as /api/play/founders-ledger?cohort=<op>, behind sign-in and this game's access (403 before
 * this runs; the game is opt-in). The rules, every one enforced here:
 *
 * - Every query names the caller as a member (`ledger_cohort_members`). There is no path to a cohort,
 *   its people or its answers by its id alone.
 * - Only the owner adds or removes people or deletes the cohort. A member may leave. Leaving or being
 *   removed deletes that person's answers with them (the answers table cascades from membership).
 * - An answer is final: the first one for a call stands, so nobody can look at the group and then
 *   change their mind.
 * - A call's results are shown only to someone who has answered it, and only once COHORT_MIN_ANSWERS
 *   people have; with fewer, a person's choice could be worked out from the count.
 * - Names appear beside a choice only for people who turned "show my name" on. Everyone else is a
 *   count. Only the owner sees the list of who is in the cohort (they added them).
 *
 *   GET  ?cohort=list                         the caller's cohorts
 *   POST ?cohort=create  {name, deck}         a new cohort, the caller its owner and first member
 *   GET  ?cohort=view&id=                     the cohort, the caller's answers, results they may see
 *   POST ?cohort=answer&id=  {card, pick}     one answer, final
 *   POST ?cohort=name&id=    {show}           show or hide the caller's name beside their choices
 *   POST ?cohort=add&id=     {username}       owner only
 *   POST ?cohort=remove&id=  {username}       owner only, never the owner
 *   POST ?cohort=leave&id=                    a member, never the owner
 *   POST ?cohort=delete&id=                   owner only
 */
type Db = ReturnType<typeof getDb>;

const GAME_KEY = 'founders_ledger';
const HAS_ACCESS = `(u.game_access IS NOT NULL AND u.game_access ? '${GAME_KEY}')`;

interface CohortRow {
  id: string;
  owner_id: string;
  name: string;
  deck: CohortDeckKey;
  show_name: boolean;
}

/** The cohort, only if the caller is in it. */
async function memberOf(db: Db, id: string, me: string): Promise<CohortRow | undefined> {
  const { rows } = await db.query(
    `SELECT c.id, c.owner_id, c.name, c.deck, m.show_name
     FROM ledger_cohorts c JOIN ledger_cohort_members m ON m.cohort_id = c.id AND m.user_id = $2
     WHERE c.id = $1`,
    [id, me],
  );
  return rows[0];
}

function cleanName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.replace(/\s+/g, ' ').trim();
  return name && name.length <= COHORT_NAME_MAX ? name : null;
}

/** What the caller may see of one cohort. */
async function view(db: Db, row: CohortRow, me: string) {
  const deck = COHORT_DECKS[row.deck];
  const owner = row.owner_id === me;

  const { rows: answers } = await db.query(
    `SELECT a.user_id, a.card_id, a.pick, m.show_name, u.username
     FROM ledger_cohort_answers a
     JOIN ledger_cohort_members m ON m.cohort_id = a.cohort_id AND m.user_id = a.user_id
     JOIN users u ON u.id = a.user_id
     WHERE a.cohort_id = $1`,
    [row.id],
  );
  const mine: Record<string, number> = {};
  for (const a of answers) if (a.user_id === me) mine[a.card_id] = Number(a.pick);

  // Results only for calls the caller has answered, and only once enough people have.
  const results: Record<string, { answered: number; waiting?: number; counts?: number[]; names?: string[][] }> = {};
  for (const card of deck.cards) {
    if (mine[card.id] === undefined) continue;
    const these = answers.filter(a => a.card_id === card.id);
    if (these.length < COHORT_MIN_ANSWERS) {
      results[card.id] = { answered: these.length, waiting: COHORT_MIN_ANSWERS - these.length };
      continue;
    }
    const counts = Array.from({ length: card.options }, () => 0);
    const names: string[][] = Array.from({ length: card.options }, () => []);
    for (const a of these) {
      const p = Number(a.pick);
      if (p < 0 || p >= card.options) continue;
      counts[p]++;
      if (a.show_name) names[p].push(a.user_id === me ? 'You' : String(a.username));
    }
    names.forEach(n => n.sort());
    results[card.id] = { answered: these.length, counts, names };
  }

  const { rows: people } = await db.query(
    `SELECT m.user_id, m.show_name, u.username, ${HAS_ACCESS} AS has_access,
            (SELECT COUNT(*)::int FROM ledger_cohort_answers a WHERE a.cohort_id = m.cohort_id AND a.user_id = m.user_id) AS answered
     FROM ledger_cohort_members m JOIN users u ON u.id = m.user_id
     WHERE m.cohort_id = $1
     ORDER BY m.joined_at`,
    [row.id],
  );
  const { rows: [ownerRow] } = await db.query('SELECT username FROM users WHERE id = $1', [row.owner_id]);

  return {
    cohort: {
      id: row.id,
      name: row.name,
      deck: row.deck,
      role: owner ? 'owner' : 'member',
      ownerName: ownerRow?.username ?? null,
      showName: row.show_name,
      size: people.length,
      minAnswers: COHORT_MIN_ANSWERS,
      answers: mine,
      results,
      // Who is in it: the owner added them, so the owner sees the list; a member sees only the count.
      people: owner
        ? people.map(p => ({
            username: String(p.username),
            you: p.user_id === me,
            owner: p.user_id === row.owner_id,
            hasAccess: p.has_access === true,
            showName: p.show_name === true,
            answered: Number(p.answered),
          }))
        : undefined,
    },
  };
}

export async function handleCohort(req: VercelRequest, res: VercelResponse, db: Db, me: string, op: string) {
  try {
    if (op === 'list') {
      if (req.method !== 'GET') return res.status(405).end();
      const { rows } = await db.query(
        `SELECT c.id, c.name, c.deck, c.owner_id, u.username AS owner_name,
                (SELECT COUNT(*)::int FROM ledger_cohort_members x WHERE x.cohort_id = c.id) AS size,
                (SELECT COUNT(*)::int FROM ledger_cohort_answers a WHERE a.cohort_id = c.id AND a.user_id = $1) AS answered
         FROM ledger_cohorts c
         JOIN ledger_cohort_members m ON m.cohort_id = c.id AND m.user_id = $1
         JOIN users u ON u.id = c.owner_id
         ORDER BY c.created_at DESC`,
        [me],
      );
      return res.json({
        cohorts: rows.map(r => {
          const key: unknown = r.deck;
          const deck = isCohortDeck(key) ? COHORT_DECKS[key] : null;
          return {
            id: r.id,
            name: r.name,
            deck: r.deck,
            deckName: deck ? deck.name : String(r.deck),
            calls: deck ? deck.cards.length : 0,
            role: r.owner_id === me ? 'owner' : 'member',
            ownerName: r.owner_name,
            size: Number(r.size),
            answered: Number(r.answered),
          };
        }),
        decks: Object.entries(COHORT_DECKS).map(([key, d]) => ({ key, name: d.name, blurb: d.blurb, calls: d.cards.length })),
      });
    }

    if (op === 'create') {
      if (req.method !== 'POST') return res.status(405).end();
      const name = cleanName(req.body?.name);
      if (!name) return res.status(400).json({ message: `A cohort needs a name of up to ${COHORT_NAME_MAX} characters.` });
      const deck = req.body?.deck;
      if (!isCohortDeck(deck)) return res.status(400).json({ message: 'Choose a set of calls.' });
      const c = await db.connect();
      try {
        await c.query('BEGIN');
        // Serialises one account's creates, so two at once cannot both slip under the limit.
        await c.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [me]);
        const { rows: [{ n }] } = await c.query('SELECT COUNT(*)::int AS n FROM ledger_cohorts WHERE owner_id = $1', [me]);
        if (n >= COHORT_MAX_OWNED) {
          await c.query('ROLLBACK');
          return res.status(409).json({ message: `You can run at most ${COHORT_MAX_OWNED} cohorts at once. Delete one first.` });
        }
        const { rows: [made] } = await c.query('INSERT INTO ledger_cohorts (owner_id, name, deck) VALUES ($1, $2, $3) RETURNING id', [me, name, deck]);
        await c.query('INSERT INTO ledger_cohort_members (cohort_id, user_id) VALUES ($1, $2)', [made.id, me]);
        await c.query('COMMIT');
        return res.status(201).json({ id: made.id });
      } catch (err) {
        await c.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        c.release();
      }
    }

    const id = queryParam(req, 'id');
    if (!id || !isGameId(id)) return res.status(404).json({ message: 'Cohort not found' });
    const row = await memberOf(db, id, me);
    // Not a member reads exactly as no such cohort: an id alone reveals nothing.
    if (!row) return res.status(404).json({ message: 'Cohort not found' });
    const owner = row.owner_id === me;

    if (op === 'view') {
      if (req.method !== 'GET') return res.status(405).end();
      return res.json(await view(db, row, me));
    }

    if (req.method !== 'POST') return res.status(405).end();

    if (op === 'answer') {
      const card = COHORT_DECKS[row.deck]?.cards.find(c => c.id === req.body?.card);
      if (!card) return res.status(400).json({ message: 'That call is not in this cohort.' });
      const pick = req.body?.pick;
      if (!Number.isInteger(pick) || pick < 0 || pick >= card.options) return res.status(400).json({ message: 'Choose one of the options.' });
      const { rowCount } = await db.query(
        `INSERT INTO ledger_cohort_answers (cohort_id, user_id, card_id, pick) VALUES ($1, $2, $3, $4)
         ON CONFLICT (cohort_id, user_id, card_id) DO NOTHING`,
        [row.id, me, card.id, pick],
      );
      if (!rowCount) return res.status(409).json({ message: 'You have already answered this call. Answers are final.', ...(await view(db, row, me)) });
      return res.json(await view(db, row, me));
    }

    if (op === 'name') {
      const show = req.body?.show;
      if (typeof show !== 'boolean') return res.status(400).json({ message: 'show must be true or false' });
      await db.query('UPDATE ledger_cohort_members SET show_name = $3 WHERE cohort_id = $1 AND user_id = $2', [row.id, me, show]);
      return res.json(await view(db, { ...row, show_name: show }, me));
    }

    if (op === 'leave') {
      if (owner) return res.status(409).json({ message: 'You run this cohort. Delete it instead of leaving.' });
      await db.query('DELETE FROM ledger_cohort_members WHERE cohort_id = $1 AND user_id = $2', [row.id, me]);
      return res.json({ success: true });
    }

    if (!owner) return res.status(403).json({ message: 'Only the person who runs this cohort can do that.' });

    if (op === 'delete') {
      await db.query('DELETE FROM ledger_cohorts WHERE id = $1 AND owner_id = $2', [row.id, me]);
      return res.json({ success: true });
    }

    if (op === 'add' || op === 'remove') {
      const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
      if (!username || username.length > 32) return res.status(400).json({ message: 'A username is required' });
      const { rows: [target] } = await db.query(
        "SELECT id FROM users WHERE LOWER(username) = LOWER($1) AND status = 'active'",
        [username],
      );
      if (op === 'add') {
        if (!target) return res.status(404).json({ message: 'No active account has that username.' });
        const c = await db.connect();
        try {
          await c.query('BEGIN');
          // The cohort row locked, so two adds at once cannot pass the size limit together.
          await c.query('SELECT 1 FROM ledger_cohorts WHERE id = $1 FOR UPDATE', [row.id]);
          const { rows: [{ n }] } = await c.query('SELECT COUNT(*)::int AS n FROM ledger_cohort_members WHERE cohort_id = $1', [row.id]);
          if (n >= COHORT_MAX_MEMBERS) {
            await c.query('ROLLBACK');
            return res.status(409).json({ message: `A cohort holds at most ${COHORT_MAX_MEMBERS} people.` });
          }
          const { rowCount } = await c.query(
            'INSERT INTO ledger_cohort_members (cohort_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
            [row.id, target.id],
          );
          await c.query('COMMIT');
          if (!rowCount) return res.status(409).json({ message: 'That account is already in this cohort.' });
        } catch (err) {
          await c.query('ROLLBACK').catch(() => {});
          throw err;
        } finally {
          c.release();
        }
        return res.json(await view(db, row, me));
      }
      if (!target || target.id === row.owner_id) {
        return res.status(target ? 409 : 404).json({ message: target ? 'You run this cohort. Delete it instead.' : 'That account is not in this cohort.' });
      }
      const { rowCount } = await db.query('DELETE FROM ledger_cohort_members WHERE cohort_id = $1 AND user_id = $2', [row.id, target.id]);
      if (!rowCount) return res.status(404).json({ message: 'That account is not in this cohort.' });
      return res.json(await view(db, row, me));
    }

    return res.status(404).json({ message: 'Unknown cohort request' });
  } catch (err) {
    console.error('founders-ledger cohort error', err);
    return res.status(500).json({ message: 'Server error' });
  }
}
