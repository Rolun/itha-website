import {
  CONSENT_TEXT, RESEND_THROTTLE_MINUTES,
  json, opaqueOk, nowIso, minutesSince, newToken, normalizeEmail,
  verifyTurnstile, sendVerifyEmail,
  methodNotAllowed,
} from './_lib.js';

export async function onRequestPost(context) {
  const { request, env } = context;

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'bad_request' }, 400);
  }

  if (body.consent !== true) {
    return json({ ok: false, error: 'consent_required' }, 400);
  }

  const email = normalizeEmail(body.email);
  if (!email) {
    return json({ ok: false, error: 'invalid_email' }, 400);
  }

  const ip = request.headers.get('CF-Connecting-IP');
  if (!(await verifyTurnstile(env, body.turnstileToken, ip))) {
    return json({ ok: false, error: 'bot_check_failed' }, 403);
  }

  const origin = new URL(request.url).origin;
  const now = nowIso();

  try {
    const existing = await env.DB
      .prepare('SELECT id, verified, verify_token, verify_sent_at, unsub_token FROM plushie_signups WHERE email = ?')
      .bind(email)
      .first();

    // Already confirmed: nothing to do. Reply is identical to a fresh signup so
    // the form cannot be used to probe who is on the list.
    if (existing && existing.verified === 1) {
      return opaqueOk();
    }

    if (existing) {
      // Consented before but never clicked through. Reuse the row and resend,
      // unless we have just emailed them.
      if (minutesSince(existing.verify_sent_at) < RESEND_THROTTLE_MINUTES) {
        return opaqueOk();
      }
      const verifyToken = existing.verify_token || newToken();
      await env.DB
        .prepare('UPDATE plushie_signups SET verify_token = ?, verify_sent_at = ? WHERE id = ?')
        .bind(verifyToken, now, existing.id)
        .run();

      await sendVerifyEmail(env, {
        to: email,
        verifyUrl: `${origin}/plushie/confirm?token=${verifyToken}`,
        unsubUrl: `${origin}/plushie/unsubscribe?token=${existing.unsub_token}`,
      });
      return opaqueOk();
    }

    // New signup. The row is written before the email is attempted, so a
    // provider outage or a hit quota still captures the interest.
    const verifyToken = newToken();
    const unsubToken = newToken();

    await env.DB
      .prepare(
        `INSERT INTO plushie_signups
           (email, verified, verify_token, verify_sent_at, unsub_token, consent_text, created_at)
         VALUES (?, 0, ?, ?, ?, ?, ?)`
      )
      .bind(email, verifyToken, now, unsubToken, CONSENT_TEXT, now)
      .run();

    await sendVerifyEmail(env, {
      to: email,
      verifyUrl: `${origin}/plushie/confirm?token=${verifyToken}`,
      unsubUrl: `${origin}/plushie/unsubscribe?token=${unsubToken}`,
    });

    return opaqueOk();
  } catch (err) {
    console.error('[plushie] subscribe failed', err);
    return json({ ok: false, error: 'server_error' }, 500);
  }
}

export const onRequestGet = methodNotAllowed;
