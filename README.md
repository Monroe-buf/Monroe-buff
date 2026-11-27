# Monroe Buff

Full source code for the Monroe Buff web app (Cloudflare Worker + D1 + R2 progressive web app).

## Structure

- `site/_worker.js` — Cloudflare Worker backend API, Web Push (VAPID), D1 schema, R2 media/audio range serving, geocoding & drive times
- `site/app.js` — Frontend client application
- `site/index.html` — Main app shell
- `site/styles.css` — App styles
- `site/streets.js` — Local Monroe / Kiryas Joel / Orange County street data for autocomplete
- `site/sw.js` — Service worker for PWA caching and Web Push notifications
- `site/manifest.webmanifest` — PWA manifest
- `site/tab-site.json` — Worker + D1 (`DB`) + R2 (`FILES`) binding configuration
- `site/icons/`, `site/pin.png`, `site/bg-vehicles.svg` — App icons, agency vehicle icons, stickers, and graphics
- `site/CREDITS.md` — Asset attribution notes
- `test/site.test.mjs` — Automated Node test suite (`node --test test/site.test.mjs`)

## Notes

No plaintext secrets, admin PINs, ingest tokens, or VAPID private keys are stored in this repository. Runtime secrets are stored in D1 / checked by hash.
