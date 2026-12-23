# Online demo

`/demo/` runs the real HyadeOS desktop in the browser, with a pretend kernel.

## How it works

- `demo/os/` is a copy of the desktop UI (`desktop/`, `lockscreen/`, `splash/`) from the HyadeOS stable repo (Apache-2.0, licence included). The version is in `demo/os/VERSION`. Rebuild it with `sh tools/build-demo.sh <path to a stable checkout>` after each stable release, so the demo shows the new desktop features (it has the holiday surprises since 2.1.60, all day since 2.1.61).
- `/demo-sw.js` is a service worker with scope `/`. It answers the desktop's `/api/*` calls from the browser, serves `/desktop/*`, `/lockscreen/*` and `/splash/*` from `demo/os/`, and injects `/demo/inject.js` into the desktop page.
- State lives in IndexedDB (`hyadeos-demo`, store `kv`: files, notes, calendar events, quick settings, language). One small cookie (`hyadeos_demo`, language and "seen") and the site language in localStorage complete it. Your data is not sent to any server.
- The Store catalogue is the real one; installing, removing and updating apps answers 501 "not available in the demo". Wi-Fi is a pretend "Demo network".
- `inject.js` hides the Browser and Messages dock icons: the first needs the kernel proxy, the second opens an external service.
- Reset clears IndexedDB, localStorage (except the site language) and sessionStorage, then restarts the desktop.

The Store loads app icons from `raw.githubusercontent.com`; no other external host is contacted.
