#!/usr/bin/env node
/**
 * The relay's address and the portal's Content-Security-Policy, kept in step.
 *
 * The real-time online games (Fireline, The House of Niccolò) open a WebSocket to the relay, which runs on
 * Render (render.yaml), not on the portal's own origin. The portal's policy (vercel.json, connect-src)
 * refuses any connection it does not name, so a relay the policy does not name fails in every browser,
 * silently, with the games saying only that they cannot connect.
 *
 *  - Always: the blueprint's service address (wss://<name>.onrender.com) is named in connect-src, so
 *    renaming the service in render.yaml without the policy fails `npm run check`.
 *  - When RELAY_URL is set (a deploy): it is a wss:// address whose host the policy names, or the build
 *    fails here with what to change, before anything is deployed.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const fail = msg => {
  console.error(`check-relay-csp: ${msg}`);
  process.exit(1);
};

const vercel = JSON.parse(readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
const policies = (vercel.headers ?? [])
  .flatMap(h => h.headers ?? [])
  .filter(h => h.key.toLowerCase() === 'content-security-policy')
  .map(h => h.value);
if (!policies.length) fail('vercel.json has no Content-Security-Policy header');
const connectSrc = policies.map(p => {
  const d = p.split(';').map(x => x.trim()).find(x => x.startsWith('connect-src '));
  return new Set(d ? d.split(/\s+/).slice(1) : []);
});

const blueprint = readFileSync(path.join(ROOT, 'render.yaml'), 'utf8');
const name = /^\s*-\s*type:\s*web[\s\S]*?^\s*name:\s*(\S+)/m.exec(blueprint)?.[1];
if (!name) fail('render.yaml names no web service');
const blueprintHost = `wss://${name}.onrender.com`;
connectSrc.forEach((set, i) => {
  if (!set.has(blueprintHost)) fail(`the Content-Security-Policy (${i + 1} of ${policies.length}) does not allow ${blueprintHost}, the relay render.yaml deploys. Add it to connect-src in vercel.json.`);
});

const url = process.env.RELAY_URL;
if (url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    fail(`RELAY_URL is not an address: ${url}`);
  }
  if (u.protocol !== 'wss:') fail(`RELAY_URL must start wss:// (a secure WebSocket); it is ${url}`);
  const origin = `wss://${u.host}`;
  connectSrc.forEach(set => {
    if (!set.has(origin)) fail(`RELAY_URL is ${url}, but the Content-Security-Policy in vercel.json does not allow ${origin}: every browser would refuse to connect to the relay. Add ${origin} to connect-src in vercel.json (and, if the relay moved, update render.yaml's name).`);
  });
  console.log(`check-relay-csp: RELAY_URL ${origin} is allowed by the Content-Security-Policy`);
} else {
  console.log(`check-relay-csp: the policy allows ${blueprintHost} (render.yaml); RELAY_URL not set`);
}
