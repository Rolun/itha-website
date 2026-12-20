import { VERIFY_TOKEN_TTL_DAYS, json, nowIso, daysSince, methodNotAllowed } from './_lib.js';

// POST, never GET: mail clients and security scanners prefetch links, and a
// GET that mutated would forge the opt-in this whole flow exists to prove.
export async function onRequestPost(context) {
  const { request, env } = context;

  let token = new URL(request.url).searchParams.get('token');
  if (!token) {
    try {
      token = (await request.json()).token;
    } catch {
      /* fall through to the invalid-token reply */
    }
  }
  if (!token) return json({ ok: false, error: 'invalid_token' }, 400);

  try {
    const row = await env.DB
      .prepare('SELECT id, verified, verify_sent_at FROM plushie_signups WHERE verify_token = ?')
      .bind(token)
      .first();

    if (!row) return json({ ok: false, error: 'invalid_token' }, 404);

    if (daysSince(row.verify_sent_at) > VERIFY_TOKEN_TTL_DAYS) {
      return json({ ok: false, error: 'expired_token' }, 410);
    }

    // Clearing verify_token makes the link single-use.
    await env.DB
      .prepare('UPDATE plushie_signups SET verified = 1, verified_at = ?, verify_token = NULL WHERE id = ?')
      .bind(nowIso(), row.id)
      .run();

    return json({ ok: true });
  } catch (err) {
    console.error('[plushie] confirm failed', err);
    return json({ ok: false, error: 'server_error' }, 500);
  }
}

export const onRequestGet = methodNotAllowed;
