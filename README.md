If you take anything from here please give credits, thanks.

# Links
[Website](https://hyadeoss.github.io)

[Landpages and network resources](https://github.com/mariowstech/mariowOS-landpages)

[Discord](https://discord.gg/QxjDUeQGMu)

# Working on the site

Plain static files, no build step. Preview with `python3 -m http.server` and open `http://localhost:8000`.

```bash
node tools/check-site.js                        # links, metadata, sitemap, secrets, size budget
node tools/test-compat.js                       # which systems the compatibility check approves
npm i --no-save playwright && npx playwright install chromium
node tools/smoke.js                             # browser checks: desktop, phone, slow network, demo
```

- Pull requests are checked by `.github/workflows/check.yml`; nothing is merged without a green run.
- `uptime.yml` watches the live site every six hours and opens an issue if it breaks, or if the latest release or the Store catalog stays behind the source.
- Pages are in English and Italian: the English text is in the HTML, the Italian one in `data-it` next to it (`theme/lang.js`). Security bulletins and the developer docs are in English only.
- The online demo is described in [`demo/README.md`](demo/README.md).
- The state of the launch checklist (tests, SEO, privacy, accessibility, rollback) is in [`docs/CHECKLIST.md`](docs/CHECKLIST.md).

# Holiday surprises

On a holiday flat shapes fall over the pages all day (all but `/reveal/`; the demo has the desktop's own version), from midnight to midnight on the visitor's own clock; a page left open starts and stops by itself. A label in the corner says the greeting and has a button that stops the animation for the rest of the day; with reduced motion only the label shows. 22 holidays: the Italian calendar plus a few international days (list in `theme/holidays.js`). Open `/?holiday=christmas` to see a holiday as on its day, or click "HyadeOS is free and open source." in the footer five times for a short shower. `theme/holidays.js` is a copy of `desktop/assets/holidays.js` in hyadeOSS/stable, so the desktop and the site celebrate the same days: change both together.

# Security bulletins

Every security fix shipped in HyadeOS gets an entry on [/security/](https://hyadeoss.github.io/security/): what was found, how severe it was and what changed. Report a problem through a private [GitHub security advisory](https://github.com/hyadeOSS/stable/security/advisories/new); `/.well-known/security.txt` says the same.
