import { useEffect, useRef } from 'react'
import { showSettings, useLive, useNest } from '../lib/store'
import { AppSettings } from './AppSettings'
import { GlobalSettings } from './GlobalSettings'
import { AppGlyph, Button, Icon, Segmented } from './ui'

const KIND = { github: 'GitHub', local: 'Local', web: 'Web page' }

/** The settings page: general settings first, and every app's settings under Apps. */
export function Settings({ mobile }: { mobile: boolean }) {
  const s = useNest()
  const { section, appId } = useLive().settings
  const app = section === 'apps' && appId ? s.apps[appId] : undefined
  const top = useRef<HTMLDivElement>(null)
  // block body: scrollIntoView may return a promise, and React would call it as a cleanup
  useEffect(() => {
    top.current?.scrollIntoView({ block: 'end' })
  }, [section, appId])

  const apps = Object.values(s.apps).sort((a, b) => a.name.localeCompare(b.name))
  const toList = () => showSettings('apps')
  return (
    <div className="flex flex-col gap-g-lg">
      <div ref={top} className={`w-full mx-auto flex flex-col ${mobile ? '' : 'max-w-[772px]'}`}>
        <Segmented
          mobile={mobile}
          value={section}
          onChange={(v) => showSettings(v)}
          options={[
            ['general', 'tune', 'General'],
            ['apps', 'apps', 'Apps'],
          ]}
        />
      </div>
      {section === 'general' ? (
        <GlobalSettings mobile={mobile} />
      ) : app ? (
        <>
          <div className={`w-full mx-auto ${mobile ? '' : 'max-w-[772px]'}`}>
            <Button size={mobile ? 'lg' : 'sm'} variant="ghost" icon="chevron_left" onClick={toList}>
              All Apps
            </Button>
          </div>
          <AppSettings appId={app.id} mobile={mobile} onDone={toList} />
        </>
      ) : (
        <div className={`w-full mx-auto rounded-lg border border-outline-variant bg-surface-low overflow-hidden ${mobile ? '' : 'max-w-[772px]'}`}>
          {apps.length === 0 && <p className="p-g-lg text-body-md text-on-surface-variant">No apps yet.</p>}
          {apps.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => showSettings('apps', a.id)}
              className="w-full flex items-center gap-g-md px-g-lg py-g-md text-left border-b border-outline-variant last:border-b-0 hover:bg-surface-mid transition-colors"
            >
              <AppGlyph app={a} size={36} className="shrink-0" />
              <span className="flex-1 min-w-0">
                <span className="block truncate text-title-sm text-on-surface">{a.name}</span>
                <span className="block text-body-sm text-on-surface-variant">{KIND[a.kind]}</span>
              </span>
              <Icon name="chevron_right" size={20} className="text-on-surface-variant" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
