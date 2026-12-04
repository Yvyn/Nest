NEST
====

A personal launcher for your own web apps: from GitHub, from local `.html` / `.zip` files or folders, and any website. Runs as a PWA on iPhone and as an Electron app on the computer.

Spec: [design/SPEC.md](design/SPEC.md). Mockups: [design/](design/).

Running
-------

```
npm install
npm run dev          # in the browser: http://localhost:5173
npm run desktop      # desktop app (Electron)
npm run dist:mac     # build a .dmg into release/
npm run build        # build the PWA into dist/ (deploy to any HTTPS host)

```

How it works
------------

*   The code of added apps lives in IndexedDB and is served by the service worker at `/run/<appId>/` ([public/sw.js](public/sw.js)).
*   [public/nest-shim.js](public/nest-shim.js) is injected into every app: it gives the app its own localStorage and IndexedDB, so apps can't see each other's data.
*   Data Sync saves an app's data (localStorage + IndexedDB) to a `nest-data.json` file in a separate private repo ([src/lib/appdata.ts](src/lib/appdata.ts), [src/lib/actions.ts](src/lib/actions.ts)).
*   A code update replaces only the code files and never touches the data.
*   In the desktop app, websites open in a `<webview>` with separate storage for each site.

Limitations
-----------

*   Apps from GitHub must already be built: `index.html` in the root, `dist/`, `docs/` etc., or a `gh-pages` branch. Raw Vite/React source without a build won't run.
*   Apps run on the same origin as NEST, so only add ones you trust.
*   On iPhone, sites that forbid embedding (Google, GitHub, etc.) open in Safari.
