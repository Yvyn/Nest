import { focusFrame, navigate } from '../components/AppFrames'
import { activate, closeTab, getState, goHome, newTab, openSettings, reopenTab, setLive } from './store'

/** Search field of the home screen (desktop and mobile layouts). */
export const SEARCH_ID = 'nest-search'

function focusSearch() {
  // after the home screen has rendered
  setTimeout(() => {
    const el = document.getElementById(SEARCH_ID) as HTMLInputElement | null
    el?.focus()
    el?.select()
  })
}

function switchTo(key?: string) {
  if (!key) return
  activate(key)
  setTimeout(() => focusFrame(key))
}

/** Desktop app: keyboard shortcuts live in the app menu (electron/main.cjs), so they work while a page has the focus too. */
export function runCommand(cmd: string) {
  const { tabs, active } = getState()
  const cur = tabs.find((t) => t.key === active)
  const framed = cur?.type === 'app' || cur?.type === 'web'

  if (cmd.startsWith('tab-')) {
    const n = Number(cmd.slice(4))
    return switchTo((n === 9 ? tabs[tabs.length - 1] : tabs[n - 1])?.key)
  }
  switch (cmd) {
    case 'new-tab':
      newTab()
      return focusSearch()
    case 'close-tab':
      if (cur) closeTab(cur.key)
      return switchTo(getState().active ?? undefined)
    case 'reopen-tab':
      return switchTo(reopenTab())
    case 'next-tab':
    case 'prev-tab': {
      const step = cmd === 'next-tab' ? 1 : -1
      const i = cur ? tabs.indexOf(cur) + step : step === 1 ? 0 : -1
      return switchTo(tabs[(i + tabs.length) % tabs.length]?.key)
    }
    case 'home':
      return goHome()
    case 'search':
      if (cur && cur.type !== 'home') newTab()
      return focusSearch()
    case 'settings':
      return openSettings()
    case 'find':
      return framed && setLive((l) => ({ ...l, find: Date.now() }))
    case 'back':
    case 'forward':
    case 'reload':
    case 'hard-reload':
      return framed && navigate(cur.key, cmd)
  }
}
