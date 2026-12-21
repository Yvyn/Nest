# NEST — Specification

NEST is a personal launcher and workspace for your own web apps, local HTML/ZIP tools and GitHub projects. Two versions: **Desktop** (top tab bar) and **iPhone PWA** (iOS safe areas, bottom navigation bar).

Design mockups: folders in `design/`, design system: `design/nest_design_system.md`, icon: `design/nest_app_icon_favicon/screen.svg`.

## Screen map

| Screen | Desktop | iPhone PWA |
|---|---|---|
| Launcher (grid + folders) | `ios_folder_launcher_desktop` | `ios_folder_launcher_iphone_pwa` |
| Open apps / tabs | `open_apps_workspace_desktop` | `open_apps_switcher_iphone_pwa`, `open_tabs_overview_iphone_pwa` |
| Add App | `add_app_desktop` | `add_app_iphone_pwa` |
| App Settings | `app_settings_desktop` | `app_settings_iphone_pwa` |
| Global Settings | `global_settings_desktop` | `global_settings_iphone_pwa` |

## 1. Catalog and launch (Launcher)

- iOS-style grid of apps and folders: group apps into folders, open/close a folder right in the grid, launch in one click.
- App card: name, icon, status/version indicator.
- Instant search by name (Desktop: ⌘K shortcut). A link typed there opens as a page: in a new tab on Desktop, in the browser elsewhere.
- Desktop header: NEST logo, search, Global Settings, Add App.
- Mobile header: logo, Add; bottom bar: Home, Tabs (with a counter), Settings, Sync (an action sheet with Pull / Push, to avoid accidental taps).
- Each app runs in an isolated container (tab) without leaving NEST.

## 2. Tabs (Open Apps)

- Several apps can be open at once as tabs.
- Links from an app to other sites open in a new tab (⌘-click: in the background).
- Desktop app: browser shortcuts — ⌘T, ⌘W, ⇧⌘T, ⌘L, ⌘R, ⌘F, ⌘[ / ⌘], ⌃Tab, ⌘1–9, ⇧⌘H, ⌘,.
- Desktop: Back / Forward / Reload / Home, horizontal tabs with a close button; on the right: Pull, Push (with a counter of unsaved changes), Settings. The rest of the screen is the isolated container (iframe/webview) of the active app.
- Mobile: compact header of the current app + a switcher button; a separate Open Tabs Overview screen (cards/list, like Safari) to switch to or close tabs.

## 3. Add App (one step)

- **GitHub URL** + Fetch: checks access (with the global token for private repos), automatically reads the name, privacy, latest release tag (or `main` if there are no releases) and the web project type. Shows a card of the found project.
- **Local File / Folder**: drag and drop, or pick an `.html`, `.htm`, `.zip` file or a folder.
- **Web Page**: any website link (including `http://localhost:…`). Its icon is taken from the page when it is opened in the Desktop app.
  - Desktop (Electron): any site opens; account logins are stored separately for each such app.
  - iPhone PWA: sites that forbid embedding (Google, GitHub, banks, etc.) open in Safari; the rest open inside NEST.
  - Web Pages have no code updates and no Data Sync (their data lives on the site itself).
- The update source (Release / main) and the launch mode are detected automatically, with no second step.
- Buttons: Cancel, Add to Hub.

## 4. App Settings (for a single app)

- **GitHub Repository**: code URL, Fetch Repo, status, metadata (name, release, branch, privacy).
- **App Code Updates**: Latest Release channel (stable tag) or Test Branch (`main`); buttons Update Latest Release / Update Latest Version.
- **Build folder** (Desktop, local apps): choose the folder the app is built into once; when a new build appears there, an Update button shows in the header and in App Settings.
- **Core rule: a code update never changes or deletes user data.**
- **Data Sync (Private Repo)**:
  - sync toggle;
  - Create Private Repo: creates a new private repo via the GitHub API (global token);
  - Link: links an existing private repo by URL (e.g. on a second device);
  - if no repo is chosen or the toggle is off, data stays only on the device;
  - Pull Data and Push buttons (with a counter of unsent changes).
- Remove App, Cancel, Save Settings.

## 5. Settings

- The Settings button always opens **General**; the **Apps** section lists all apps and opens the settings of each.

- **GitHub Personal Access Token**: a single masked field, Verify Token, status indicator. The token is needed for: private code repos, checking releases/commits, creating data repos, Pull/Push.
- **App Data Sync**: a summary (how many apps sync, how many are local, how many changes are waiting to be sent) and bulk Pull All Synced / Push All Synced, only for apps with a linked repo.

## 6. Stack

- React + TypeScript + Vite + Tailwind: one codebase for both versions.
- iPhone: PWA (service worker, offline).
- Desktop: Electron (the same web code; `<webview>` with separate storage for sites).

## 7. Technical requirements

- Clear separation of app code (from its repo) and user data (local, or in each app's own private repo).
- Isolated launch of added modules, so they can't break NEST.
- Offline / local-first: an app without sync works fully on its own.
- Dark-first theme; colors, fonts and spacing come from `nest_design_system.md`.
