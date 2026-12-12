import type { VercelRequest, VercelResponse } from '@vercel/node';
import { timingSafeEqual } from 'crypto';
import { getDb } from './_lib/db';
import { ensureSchema } from './_lib/schema';
import { portalUrl } from './_lib/outreach';
import { runMonthly } from './_lib/outreachMonthly';

// GET /api/outreach-monthly — the monthly letter's daily check, called by Vercel Cron (vercel.json,
// 09:00 UTC every day). It sends only on the first run on or after the day chosen on the Admin page,
// and only once a month; every other day it does nothing (_lib/outreachMonthly.ts).
//
// Vercel sends `Authorization: Bearer <CRON_SECRET>` when CRON_SECRET is set on the project. Without
// that setting this refuses every call: an endpoint that emails people must not be callable by anyone
// who finds the address.
export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  const secret = process.env.CRON_SECRET;
  const given = Buffer.from(String(req.headers?.authorization ?? ''));
  const want = Buffer.from(`Bearer ${secret ?? ''}`);
  if (!secret || given.length !== want.length || !timingSafeEqual(given, want)) {
    return res.status(401).json({ message: 'Unauthorised' });
  }
  try {
    const db = getDb();
    await ensureSchema(db);
    const outcome = await runMonthly(db, new Date(), portalUrl(req));
    if (outcome.status === 'failed') console.error('monthly letter failed part-way; the next run finishes it', outcome);
    else console.log('monthly letter', outcome);
    return res.status(outcome.status === 'failed' ? 502 : 200).json(outcome);
  } catch (err) {
    console.error('monthly letter error', err);
    return res.status(500).json({ message: 'Server error' });
  }
}
