import { json, methodNotAllowed } from './_lib.js';

// Accepts the token from the query string (so RFC 8058 one-click unsubscribe
// from a mail client works, which sends a bare form POST with no JSON body) or
// from a JSON body (the button on the landing page).
export async function onRequestPost(context) {
  const { request, env } = context;

  let token = new URL(request.url).searchParams.get('token');
  if (!token) {
    try {
      token = (await request.json()).token;
    } catch {
      /* fall through */
    }
  }
  if (!token) return json({ ok: false, error: 'invalid_token' }, 400);

  try {
    // Hard delete — this is the GDPR erasure path, not a soft flag.
    // Idempotent on purpose: a second click reports success rather than an error.
    await env.DB
      .prepare('DELETE FROM plushie_signups WHERE unsub_token = ?')
      .bind(token)
      .run();

    return json({ ok: true });
  } catch (err) {
    console.error('[plushie] unsubscribe failed', err);
    return json({ ok: false, error: 'server_error' }, 500);
  }
}

export const onRequestGet = methodNotAllowed;
