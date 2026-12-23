If you take anything from here please give credits, thanks.

# Links
[Website](https://hyadeoss.github.io)

[Landpages and network resources](https://github.com/mariowstech/mariowOS-landpages)

[Discord](https://discord.gg/QxjDUeQGMu)

# Working on the site

Plain static files, no build step. Preview with `python3 -m http.server` and open `http://localhost:8000`.

```bash
node tools/check-site.js                        # links, metadata, sitemap, secrets, size budget
npm i --no-save playwright && npx playwright install chromium
node tools/smoke.js                             # browser checks: desktop, phone, slow network, demo
```

- Pull requests are checked by `.github/workflows/check.yml`; nothing is merged without a green run.
- `uptime.yml` watches the live site every six hours and opens an issue if it breaks.
- The online demo is described in [`demo/README.md`](demo/README.md).
- The state of the launch checklist (tests, SEO, privacy, accessibility, rollback) is in [`docs/CHECKLIST.md`](docs/CHECKLIST.md).

# Holiday surprises

On a holiday the site plays a short greeting and a shower of flat shapes, once per holiday and year (21 holidays: the Italian calendar plus a few international days; list in `theme/holidays.js`). Click "HyadeOS is free and open source." in the footer five times to see one on any day, or open `/?holiday=christmas`. `theme/holidays.js` is a copy of `desktop/assets/holidays.js` in hyadeOSS/stable, so the desktop and the site celebrate the same days: change both together.

# Security bulletins

Every security fix shipped in HyadeOS gets an entry on [/security/](https://hyadeoss.github.io/security/): what was found, how severe it was and what changed. Report a problem through a private [GitHub security advisory](https://github.com/hyadeOSS/stable/security/advisories/new); `/.well-known/security.txt` says the same.
