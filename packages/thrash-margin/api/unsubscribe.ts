import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getDb } from './_lib/db';
import { ensureSchema } from './_lib/schema';
import { queryParam } from './_lib/query';
import { checkUnsubscribeToken } from './_lib/outreach';
import { checkTurnEmailToken } from './_lib/turnNudges';

// /api/unsubscribe?c=<contact id>&t=<token> — the link at the foot of every email sent from the Admin
// page's Email friends tab (_lib/outreach.ts). Public, because the friend has no account; the token is
// an HMAC of the contact id under JWT_SECRET, so a link works only for the person it was sent to.
//
// GET shows a page with one button, and only POST unsubscribes: mail scanners open links in emails,
// and a GET that unsubscribed would take friends off the list without their knowing. POST is also
// what mail apps send for the List-Unsubscribe-Post one-click header (RFC 8058).
//
// ?preview=1 is the stand-in link in an admin's test email: it changes nothing.
//
// ?u=<account id>&t=<token> is the link in an online match's turn reminder (_lib/turnNudges.ts): the
// same GET-shows, POST-acts rule, turning off that account's reminders (users.turn_emails). Its token
// is an HMAC over a different message, so a friend's token never works as an account's, or the reverse.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function page(res: VercelResponse, status: number, title: string, inner: string) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  return res.status(status).send(`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title></head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f6f4ef;color:#222;font-family:system-ui,sans-serif">
<main style="max-width:440px;margin:24px;padding:28px;background:#fff;border:1px solid #ddd6c8;border-radius:10px;line-height:1.55">
<h1 style="font-size:20px;margin:0 0 12px">${esc(title)}</h1>
${inner}
</main></body></html>`);
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).end();
  if (queryParam(req, 'preview') === '1') {
    return page(res, 200, 'Unsubscribe link', '<p style="margin:0">This is where a friend lands from the unsubscribe link in their copy. In a test email it does nothing.</p>');
  }
  const accountId = queryParam(req, 'u');
  if (accountId !== undefined) return turnEmails(req, res, accountId, queryParam(req, 't') ?? '');
  const id = queryParam(req, 'c') ?? '';
  const token = queryParam(req, 't') ?? '';
  if (!UUID_RE.test(id) || !token || !checkUnsubscribeToken(id, token)) {
    return page(res, 400, 'This link does not work', '<p style="margin:0">The unsubscribe link is incomplete or has been changed. Reply to the email instead and Tom will take you off the list.</p>');
  }
  try {
    const db = getDb();
    await ensureSchema(db);
    if (req.method === 'POST') {
      await db.query(
        `UPDATE outreach_contacts SET status = 'unsubscribed', unsubscribed_at = COALESCE(unsubscribed_at, NOW()) WHERE id = $1`,
        [id],
      );
      return page(res, 200, 'You are unsubscribed', '<p style="margin:0">You will not get any more emails about the games. Sorry to have bothered you, and thank you for letting Tom know.</p>');
    }
    const { rows } = await db.query('SELECT email, status FROM outreach_contacts WHERE id = $1', [id]);
    if (!rows[0]) return page(res, 200, 'You are not on the list', '<p style="margin:0">This address is no longer on the list, so there is nothing to do.</p>');
    if (rows[0].status === 'unsubscribed') return page(res, 200, 'You are already unsubscribed', '<p style="margin:0">You will not get any more emails about the games.</p>');
    const action = `/api/unsubscribe?c=${encodeURIComponent(id)}&t=${encodeURIComponent(token)}`;
    return page(res, 200, 'Unsubscribe from the games emails?', `<p style="margin:0 0 18px">Stop emails about Tom's games to <strong>${esc(rows[0].email)}</strong>.</p>
<form method="post" action="${esc(action)}"><button type="submit" style="min-height:44px;padding:0 20px;font-size:15px;font-weight:600;border:0;border-radius:6px;background:#1a5f8a;color:#fff;cursor:pointer">Unsubscribe</button></form>`);
  } catch (err) {
    console.error('unsubscribe error', err);
    return page(res, 503, 'Something went wrong', '<p style="margin:0">Please try the link again in a minute, or reply to the email instead.</p>');
  }
}

async function turnEmails(req: VercelRequest, res: VercelResponse, id: string, token: string) {
  if (!UUID_RE.test(id) || !token || !checkTurnEmailToken(id, token)) {
    return page(res, 400, 'This link does not work', '<p style="margin:0">The link is incomplete or has been changed. You can turn turn reminders off on your Profile page instead.</p>');
  }
  try {
    const db = getDb();
    await ensureSchema(db);
    if (req.method === 'POST') {
      await db.query('UPDATE users SET turn_emails = FALSE WHERE id = $1', [id]);
      return page(res, 200, 'Turn reminders are off', '<p style="margin:0">You will not get any more emails when it is your turn in an online match. You can turn them back on from your Profile page.</p>');
    }
    const { rows } = await db.query('SELECT turn_emails FROM users WHERE id = $1', [id]);
    if (!rows[0]) return page(res, 200, 'No such account', '<p style="margin:0">This account no longer exists, so there is nothing to do.</p>');
    if (!rows[0].turn_emails) return page(res, 200, 'Turn reminders are already off', '<p style="margin:0">You will not get any more emails when it is your turn.</p>');
    const action = `/api/unsubscribe?u=${encodeURIComponent(id)}&t=${encodeURIComponent(token)}`;
    return page(res, 200, 'Turn off turn reminders?', `<p style="margin:0 0 18px">Stop the emails that say it is your turn in an online match. The games and your matches are not affected.</p>
<form method="post" action="${esc(action)}"><button type="submit" style="min-height:44px;padding:0 20px;font-size:15px;font-weight:600;border:0;border-radius:6px;background:#1a5f8a;color:#fff;cursor:pointer">Turn them off</button></form>`);
  } catch (err) {
    console.error('turn reminders unsubscribe error', err);
    return page(res, 503, 'Something went wrong', '<p style="margin:0">Please try the link again in a minute, or turn reminders off on your Profile page.</p>');
  }
}
