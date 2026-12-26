# Launch checklist

Where each item stands for this site (`hyadeoss.github.io`). The kernel (`hyadeOSS/stable`) is listed where it differs. "N/A" means the site has nothing of that kind, with the reason.

| Item | Status | Where |
|---|---|---|
| CI/CD | Done | `.github/workflows/check.yml` on every PR and push; GitHub Pages deploys `main`. Kernel: `tests.yml`, `check-version.yml`, `check-locales.yml` |
| Unit tests | Done | `node tools/check-site.js` (links, metadata, sitemap, secrets, size budget), `node tools/test-compat.js`. Kernel: `npm test` |
| Smoke tests | Done | `node tools/smoke.js` loads every page of the sitemap, checks both languages, a sideways phone, no JavaScript, and boots the demo. Kernel: `test/kernel.smoke.test.js` |
| Regression tests | Done | the smoke run keeps the demo's persistence and Reset working; the kernel has one test file per fixed bug |
| SEO and AEO | Done | `sitemap.xml`, `robots.txt`, canonical, description and Open Graph on every page, JSON-LD `SoftwareApplication` on the home page |
| Alerting | Done | `.github/workflows/uptime.yml` opens an issue "Site check failed" and closes it when the site recovers (needs Issues enabled on the repo) |
| Performance monitoring | Done | the same workflow flags slow (over 4 s) or heavy pages and a release or Store catalog behind the source; `check-site.js` enforces a page and image size budget |
| Analytics | Not added | needs a choice of service; the site sets no tracking today (see `privacy/`) |
| Auth on every endpoint | N/A for the site | static files, no endpoints. Kernel: audited in bulletin 100926 |
| Dependency audit | Done | the site has no npm dependencies; Dependabot watches the GitHub Actions. Kernel: `npm audit` |
| Multiple devices | Done | the smoke run covers a 1366 px desktop and an iPhone 13 profile; real devices are checked by hand |
| Slow networks | Done | the smoke run loads the home page at about 400 kbit/s with 400 ms latency |
| Spend caps and billing alerts | N/A | no paid service |
| Database backup and restore test | N/A | no database. The site's history is git; demo data lives in the visitor's browser |
| Rollback plan | Done | see "Rollback" below. Kernel: `test/rollback.test.js` |
| Secrets out of the repo | Done | `check-site.js` fails on key-shaped strings |
| Rotate leaked keys | N/A today | no keys are used; if one leaks, revoke it first, then remove it in a new commit |
| Rate limiting | N/A for the site | static hosting. Kernel: password lockout and network request limiter |
| Error tracking and logging | N/A for the site | no server code; the smoke run fails on console errors. Kernel: `hyadeos.log` |
| Uptime monitoring | Done | `uptime.yml` |
| Staging environment | N/A | every PR is checked by CI, and `python3 -m http.server` serves the branch locally |
| Custom domain and SSL | Partly | HTTPS comes from GitHub Pages; no custom domain is set, which is the owners' choice |
| Email auth (SPF/DKIM/DMARC) | N/A | the site sends no email |
| 404, 500, empty and loading states | Done | `404.html`; the demo has a loading screen and a "browser can't run the demo" card; there is no 500 on static hosting |
| Evals, prompt injection, model fallback, token limits | N/A | no AI model runs in the site or the kernel |
| Accessible | Partly | page language, skip link, alt text, focus outlines, reduced motion; smoke test checks the basics. A screen reader pass by hand is still open |
| Privacy policy and terms | Done | `privacy/` |
| Cookie consent | N/A | the only cookie is the demo's functional one and is disclosed in `privacy/`; there is no tracking to consent to |
| Let users delete their data | Done | no accounts; the demo's Reset clears its data |
| Password reset and email verification | N/A for the site | no accounts. Kernel: one-time codes come from the mail relay |
| OG images and favicon | Done | every indexed page |
| Optimise images | Partly | screenshots are WebP. `images/` holds old PNGs (3.3 MB) that no page uses; they stay in case other sites link them |
| Caching | N/A | GitHub Pages sets the cache headers and they cannot be changed |
| README | Done | `README.md` |

## Rollback

A bad change on `main` is undone by reverting its merge commit (`git revert -m 1 <merge sha>`) in a new pull request; Pages redeploys in about a minute. If the page is broken right now, re-run the last good "pages build and deployment" run from the Actions tab.
