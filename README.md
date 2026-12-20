# Itha-website

## Large Asset Hosting (Cloudflare R2)

Large media files that exceed Cloudflare Pages' 25 MiB per-file limit are hosted on Cloudflare R2 and referenced by URL in the HTML. These files are listed in `.gitignore` and must **not** be committed to the repository.

| File | R2 URL |
|------|--------|
| `assets/harbringer_chapter_background.mp4` | `https://pub-c6114c4f6dd1446c9ec91a3b643960f6.r2.dev/harbringer_chapter_background.mp4` |
| `assets/character_select_animation.mp4` | `https://pub-c6114c4f6dd1446c9ec91a3b643960f6.r2.dev/character_select_animation.mp4` |
| `assets/Alaric_Cover.webm` | `https://pub-c6114c4f6dd1446c9ec91a3b643960f6.r2.dev/Alaric_Cover.webm` |
| `assets/Alaric_Cover_hevc.mov` | `https://pub-c6114c4f6dd1446c9ec91a3b643960f6.r2.dev/Alaric_Cover_hevc.mov` |
| `assets/Alaric_Cover.mp4` | `https://pub-c6114c4f6dd1446c9ec91a3b643960f6.r2.dev/Alaric_Cover.mp4` |

To add a new large asset: upload it to the `velldenar-assets` R2 bucket (Cloudflare Dashboard → R2), ensure the Public Development URL is enabled, add the file path to `.gitignore`, and reference it by its `https://pub-c6114c4f6dd1446c9ec91a3b643960f6.r2.dev/...` URL in the HTML.

## Local development

The site is still a no-build static site, but `functions/` now contains Cloudflare
Functions backed by a D1 database, and `python -m http.server` cannot run those.
To work on anything under `functions/`, `plushie/` or `privacy/`:

```bash
cp .dev.vars.example .dev.vars                                    # once
npx wrangler d1 execute velldenar-plushie --local --file=schema.sql  # once
npx wrangler pages dev .                                          # serves on :8788
```

With `.dev.vars` left blank, outgoing emails are printed to the terminal instead
of being sent, and the Turnstile bot check is skipped — so the whole flow can be
exercised with no external accounts. Pages that do not use Functions can still be
served with `python -m http.server 8000`.

Inspect the local database with:

```bash
npx wrangler d1 execute velldenar-plushie --local --command "SELECT * FROM plushie_signups"
```

Add `--remote` instead of `--local` to run against production (that is live data).

## Plushie interest list

`/plushie/` collects email addresses for the plushie launch. Flow:

1. `POST /api/plushie/subscribe` stores the row immediately, then emails a
   confirmation link. The row is written **before** the email is attempted, so a
   provider outage or an exhausted quota still captures the interest.
2. `/plushie/confirm?token=…` lands on a page with a button that POSTs to
   `/api/plushie/confirm`. The link is deliberately not a mutating GET — mail
   clients prefetch links, which would forge the opt-in.
3. `/plushie/unsubscribe?token=…` works the same way and hard-deletes the row.
   It also accepts a bare form POST with the token in the query string, so RFC
   8058 one-click unsubscribe from a mail client works.

`verified = 0` means the person consented but never proved the address. Count
everyone; email only `verified = 1`, or stale and mistyped addresses will bounce
and damage the sending domain's reputation.

Secrets live in the Pages dashboard, never in `wrangler.toml`:
`RESEND_API_KEY`, `TURNSTILE_SECRET_KEY`.
