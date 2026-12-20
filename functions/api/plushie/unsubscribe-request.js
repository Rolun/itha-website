import {
  RESEND_THROTTLE_MINUTES,
  json, opaqueOk, nowIso, minutesSince, normalizeEmail,
  verifyTurnstile, sendUnsubLinkEmail,
  methodNotAllowed,
} from './_lib.js';

// For people who no longer have the original email. Emails them a removal link
// rather than deleting on the spot, so the form can't be used to remove someone
// else's address — or to discover whether an address is on the list.
export async function onRequestPost(context) {
  const { request, env } = context;

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'bad_request' }, 400);
  }

  const email = normalizeEmail(body.email);
  if (!email) return json({ ok: false, error: 'invalid_email' }, 400);

  const ip = request.headers.get('CF-Connecting-IP');
  if (!(await verifyTurnstile(env, body.turnstileToken, ip))) {
    return json({ ok: false, error: 'bot_check_failed' }, 403);
  }

  const origin = new URL(request.url).origin;

  try {
    const row = await env.DB
      .prepare('SELECT id, unsub_token, unsub_sent_at FROM plushie_signups WHERE email = ?')
      .bind(email)
      .first();

    // Throttled on its own timestamp, NOT on verify_sent_at: sharing one column
    // meant that asking for removal just after signing up was silently dropped.
    if (row && minutesSince(row.unsub_sent_at) >= RESEND_THROTTLE_MINUTES) {
      await env.DB
        .prepare('UPDATE plushie_signups SET unsub_sent_at = ? WHERE id = ?')
        .bind(nowIso(), row.id)
        .run();

      await sendUnsubLinkEmail(env, {
        to: email,
        unsubUrl: `${origin}/plushie/unsubscribe?token=${row.unsub_token}`,
      });
    }

    // Same reply whether or not the address was found.
    return opaqueOk();
  } catch (err) {
    console.error('[plushie] unsubscribe-request failed', err);
    return json({ ok: false, error: 'server_error' }, 500);
  }
}

export const onRequestGet = methodNotAllowed;
