// Shared helpers for the plushie interest list.
// Filename is underscore-prefixed and exports no onRequest* handler, so Pages
// never turns it into a route.

// Must stay in sync with the checkbox label in /plushie/index.html — it is
// stored per row as the record of what each person actually agreed to.
export const CONSENT_TEXT =
  'I want to get notified when the Velldenar plushie is available. By registering my interest I approve my data being handled according to the Privacy notice.';

const FROM = 'The Velldenar Project <noreply@mail.velldenar.com>';
const REPLY_TO = 'ithaqua.asmr@gmail.com';

// How long a verification link stays good. The unsubscribe token never expires.
export const VERIFY_TOKEN_TTL_DAYS = 30;

// Minimum gap between verification emails to the same address.
export const RESEND_THROTTLE_MINUTES = 5;

export function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

// Deliberately uniform reply for anything that touches list membership, so the
// endpoints can't be used to test whether an address is on the list.
export function opaqueOk() {
  return json({ ok: true });
}

export function nowIso() {
  return new Date().toISOString();
}

export function minutesSince(iso) {
  if (!iso) return Infinity;
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return Infinity;
  return (Date.now() - then) / 60000;
}

export function daysSince(iso) {
  return minutesSince(iso) / 1440;
}

export function newToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Intentionally permissive: a single @, no spaces, a dot in the domain. Strict
// regexes reject valid addresses, and the verification email is the real check.
export function normalizeEmail(raw) {
  if (typeof raw !== 'string') return null;
  const email = raw.trim().toLowerCase();
  if (email.length < 6 || email.length > 254) return null;
  if (!/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email)) return null;
  return email;
}

export async function verifyTurnstile(env, token, ip) {
  // No secret configured (local dev) -> skip rather than hard-fail.
  if (!env.TURNSTILE_SECRET_KEY) {
    console.warn('[plushie] TURNSTILE_SECRET_KEY unset — skipping bot check');
    return true;
  }
  if (!token) return false;

  const form = new FormData();
  form.append('secret', env.TURNSTILE_SECRET_KEY);
  form.append('response', token);
  if (ip) form.append('remoteip', ip);

  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: form,
    });
    const data = await res.json();
    return data.success === true;
  } catch (err) {
    console.error('[plushie] turnstile verify failed', err);
    return false;
  }
}

// The only place that talks to an email provider. Swapping Resend out is a
// change to this function and nothing else.
async function sendEmail(env, { to, subject, html, text, listUnsubscribeUrl }) {
  if (!env.RESEND_API_KEY) {
    console.log(
      `\n[plushie] RESEND_API_KEY unset — email NOT sent.\n` +
      `  to:      ${to}\n  subject: ${subject}\n\n${text}\n`
    );
    return { ok: true, skipped: true };
  }

  const headers = {};
  if (listUnsubscribeUrl) {
    // RFC 8058: lets the mail client show its own one-click unsubscribe, which
    // both helps deliverability and keeps complaints out of the spam button.
    headers['List-Unsubscribe'] = `<${listUnsubscribeUrl}>`;
    headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: FROM,
        to: [to],
        reply_to: REPLY_TO,
        subject,
        html,
        text,
        ...(Object.keys(headers).length ? { headers } : {}),
      }),
    });

    if (!res.ok) {
      console.error('[plushie] resend error', res.status, await res.text());
      return { ok: false };
    }
    return { ok: true };
  } catch (err) {
    console.error('[plushie] resend request failed', err);
    return { ok: false };
  }
}

// ── Templates ───────────────────────────────────────────────────────────────
// Light background on purpose: dark-themed email bodies get mangled or inverted
// by a number of clients. The gold rule is the only brand flourish that travels.

function wrap(innerHtml) {
  return `<!doctype html>
<html><body style="margin:0;padding:0;background:#f4f1ea;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f1ea;padding:32px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #e3ddcd;border-radius:8px;padding:32px 28px;font-family:Georgia,'Times New Roman',serif;color:#2b2823;">
        <tr><td>
          <div style="font-size:12px;letter-spacing:3px;text-transform:uppercase;color:#a8894a;margin-bottom:6px;">The Velldenar Project</div>
          <div style="height:2px;width:56px;background:#c9a84c;margin:14px 0 22px;"></div>
          ${innerHtml}
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

function button(href, label) {
  return `<p style="margin:26px 0;">
    <a href="${href}" style="display:inline-block;background:#2b2823;color:#f4e3b0;text-decoration:none;font-family:Helvetica,Arial,sans-serif;font-size:15px;padding:13px 26px;border-radius:5px;">${label}</a>
  </p>`;
}

function footer(unsubUrl) {
  return `<hr style="border:none;border-top:1px solid #e3ddcd;margin:28px 0 16px;">
  <p style="font-family:Helvetica,Arial,sans-serif;font-size:12px;line-height:1.7;color:#8a8275;margin:0;">
    You are receiving this because someone entered this address on the Velldenar
    plushie interest page. If that was not you, you can
    <a href="${unsubUrl}" style="color:#8a7550;">remove this address</a> — no account needed.
  </p>`;
}

export async function sendVerifyEmail(env, { to, verifyUrl, unsubUrl }) {
  const html = wrap(`
    <h1 style="font-size:21px;line-height:1.35;margin:0 0 14px;color:#2b2823;font-weight:normal;">Confirm your interest in the plushie</h1>
    <p style="font-size:15px;line-height:1.75;margin:0 0 4px;">Thank you — your interest has been noted.</p>
    <p style="font-size:15px;line-height:1.75;margin:14px 0 0;">Please confirm this address so we know it is really yours. You will hear from us once, when the plushie is available to order. Nothing is being bought or committed to here.</p>
    ${button(verifyUrl, 'Confirm my interest')}
    <p style="font-family:Helvetica,Arial,sans-serif;font-size:12px;line-height:1.7;color:#8a8275;margin:0;">
      Or paste this into your browser:<br>
      <span style="word-break:break-all;">${verifyUrl}</span>
    </p>
    ${footer(unsubUrl)}
  `);

  const text = `The Velldenar Project

Confirm your interest in the plushie

Thank you - your interest has been noted.

Please confirm this address so we know it is really yours. You will hear from
us once, when the plushie is available to order. Nothing is being bought or
committed to here.

Confirm:  ${verifyUrl}

---
You are receiving this because someone entered this address on the Velldenar
plushie interest page. If that was not you, remove this address here:
${unsubUrl}
`;

  return sendEmail(env, {
    to,
    subject: 'Confirm your interest — Velldenar plushie',
    html,
    text,
    listUnsubscribeUrl: unsubUrl,
  });
}

export async function sendUnsubLinkEmail(env, { to, unsubUrl }) {
  const html = wrap(`
    <h1 style="font-size:21px;line-height:1.35;margin:0 0 14px;color:#2b2823;font-weight:normal;">Remove your address</h1>
    <p style="font-size:15px;line-height:1.75;margin:0;">Someone asked for this address to be removed from the Velldenar plushie interest list. Use the link below to confirm — it takes effect immediately and deletes the record.</p>
    ${button(unsubUrl, 'Remove my address')}
    <p style="font-family:Helvetica,Arial,sans-serif;font-size:12px;line-height:1.7;color:#8a8275;margin:0;">
      Or paste this into your browser:<br>
      <span style="word-break:break-all;">${unsubUrl}</span><br><br>
      If you did not ask for this, you can ignore this email and nothing will change.
    </p>
  `);

  const text = `The Velldenar Project

Remove your address

Someone asked for this address to be removed from the Velldenar plushie
interest list. Use the link below to confirm - it takes effect immediately and
deletes the record.

${unsubUrl}

If you did not ask for this, ignore this email and nothing will change.
`;

  return sendEmail(env, {
    to,
    subject: 'Remove your address — Velldenar plushie list',
    html,
    text,
  });
}

// Pages falls back to the static asset handler for methods a function does not
// export, which would answer a stray GET with the homepage and a 200. Exporting
// this keeps the API honest.
export function methodNotAllowed() {
  return json({ ok: false, error: 'method_not_allowed' }, 405);
}
