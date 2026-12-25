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
// Email HTML is its own dialect: tables for layout, inline styles only, and
// bgcolor attributes alongside CSS because Outlook renders through Word. Web
// fonts do not survive most clients, so the site's Cinzel/Raleway pairing is
// approximated with a serif/sans split from system stacks.

const GOLD = '#c9a84c';
const CREAM = '#e8d5a3';
const INK = '#0d0b14';
const CARD = '#16131d';
const EDGE = '#302815';
const MUTED = '#9a8d70';
const SERIF = "Georgia,'Times New Roman',Times,serif";
const SANS = "'Helvetica Neue',Helvetica,Arial,sans-serif";

function wrap({ preheader, body }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="supported-color-schemes" content="dark">
<title>The Velldenar Project</title>
</head>
<body style="margin:0;padding:0;background-color:${INK};" bgcolor="${INK}">

  <!-- preview line shown in the inbox list, hidden in the message itself -->
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;height:0;width:0;">
    ${preheader}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"
         style="background-color:${INK};" bgcolor="${INK}">
    <tr>
      <td align="center" style="padding:36px 14px;">

        <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0"
               style="width:100%;max-width:560px;background-color:${CARD};border:1px solid ${EDGE};border-radius:10px;"
               bgcolor="${CARD}">
          <tr>
            <td align="center" style="padding:40px 38px 42px;">
              <div style="font-family:${SERIF};font-size:11px;line-height:16px;letter-spacing:4px;text-transform:uppercase;color:${GOLD};">
                The Velldenar Project
              </div>

              <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:20px auto 26px;">
                <tr><td height="2" width="56" style="height:2px;width:56px;background-color:${GOLD};font-size:0;line-height:0;" bgcolor="${GOLD}">&nbsp;</td></tr>
              </table>

              ${body}
            </td>
          </tr>
        </table>

        <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;">
          <tr>
            <td align="center" style="padding:22px 24px 0;font-family:${SANS};font-size:11px;line-height:19px;color:#6b6250;">
              &copy; 2026 The Velldenar Project
            </td>
          </tr>
        </table>

      </td>
    </tr>
  </table>
</body>
</html>`;
}

function heading(text) {
  return `<h1 style="margin:0 0 18px;font-family:${SERIF};font-size:25px;line-height:34px;font-weight:normal;color:${CREAM};letter-spacing:0.5px;">${text}</h1>`;
}

function para(text) {
  return `<p style="margin:0 0 16px;font-family:${SANS};font-size:15px;line-height:26px;color:${MUTED};">${text}</p>`;
}

// Table-based so Outlook renders the fill; padding on the <a> keeps the whole
// block clickable rather than just the text.
function button(href, label) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="margin:32px auto 26px;">
    <tr>
      <td align="center" bgcolor="#d2ae51"
          style="background-color:#d2ae51;background-image:linear-gradient(180deg,#e3c468 0%,#c49c3f 100%);border:1px solid #efd996;border-radius:7px;">
        <a href="${href}"
           style="display:block;padding:17px 44px;font-family:${SANS};font-size:15px;font-weight:bold;letter-spacing:0.6px;color:#1b1608;text-decoration:none;white-space:nowrap;">${label}</a>
      </td>
    </tr>
  </table>`;
}

// Some clients strip the button; always give the raw URL as a way through.
function fallbackLink(href) {
  return `<p style="margin:0;font-family:${SANS};font-size:11px;line-height:19px;color:#6b6250;">
    Button not working? Paste this into your browser:<br>
    <a href="${href}" style="color:#8a7a52;text-decoration:underline;word-break:break-all;">${href}</a>
  </p>`;
}

function rule() {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:30px 0 20px;">
    <tr><td height="1" style="height:1px;background-color:${EDGE};font-size:0;line-height:0;" bgcolor="${EDGE}">&nbsp;</td></tr>
  </table>`;
}

function finePrint(html) {
  return `<p style="margin:0;font-family:${SANS};font-size:11px;line-height:19px;color:#6b6250;">${html}</p>`;
}

export async function sendVerifyEmail(env, { to, verifyUrl, unsubUrl }) {
  const html = wrap({
    preheader: 'One click confirms your place on the plushie list.',
    body:
      heading('Confirm your interest') +
      para('Thank you. Your interest has been noted.') +
      para('Press the button below to confirm this address is yours. You will hear from us once, when the plushie is ready to order.') +
      button(verifyUrl, 'Yes, confirm my interest') +
      fallbackLink(verifyUrl) +
      rule() +
      finePrint(
        `You are receiving this because this address was entered on the Velldenar plushie interest page. ` +
        `If that was not you, you can <a href="${unsubUrl}" style="color:#8a7a52;text-decoration:underline;">remove this address</a>.`
      ),
  });

  const text = `THE VELLDENAR PROJECT

Confirm your interest

Thank you. Your interest has been noted.

Press the link below to confirm this address is yours. You will hear from us
once, when the plushie is ready to order.

  ${verifyUrl}

---
You are receiving this because this address was entered on the Velldenar
plushie interest page. If that was not you, remove this address here:
${unsubUrl}
`;

  return sendEmail(env, {
    to,
    subject: 'Confirm your interest in the Velldenar plushie',
    html,
    text,
    listUnsubscribeUrl: unsubUrl,
  });
}

export async function sendUnsubLinkEmail(env, { to, unsubUrl }) {
  const html = wrap({
    preheader: 'Confirm removal from the Velldenar plushie list.',
    body:
      heading('Remove your address') +
      para('Someone asked for this address to be removed from the Velldenar plushie interest list.') +
      para('Press the button below to confirm. Your record is deleted immediately and permanently.') +
      button(unsubUrl, 'Yes, remove my address') +
      fallbackLink(unsubUrl) +
      rule() +
      finePrint('If you did not ask for this, ignore this email and nothing will change.'),
  });

  const text = `THE VELLDENAR PROJECT

Remove your address

Someone asked for this address to be removed from the Velldenar plushie
interest list. Press the link below to confirm. Your record is deleted
immediately and permanently.

  ${unsubUrl}

If you did not ask for this, ignore this email and nothing will change.
`;

  return sendEmail(env, {
    to,
    subject: 'Remove your address from the Velldenar plushie list',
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
