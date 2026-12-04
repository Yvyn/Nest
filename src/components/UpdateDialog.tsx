import { useState } from 'react'
import { dismissUpdate, installSelfUpdate, updateDismissed, versionLabel } from '../lib/selfUpdate'
import { useLive } from '../lib/store'
import { Button, Icon, Spinner } from './ui'

/** Desktop app: offers a new NEST version. Update installs it; Close hides it until the next version. */
export function UpdateDialog() {
  const live = useLive()
  const [closed, setClosed] = useState(false)
  const self = live.self
  if (!self?.available || closed || (updateDismissed(self.latest) && !self.installing)) return null
  const close = () => (dismissUpdate(self.latest), setClosed(true))
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-g-lg" onClick={self.installing ? undefined : close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="nest-update-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[420px] rounded-lg border border-outline-variant bg-surface-low p-g-lg flex flex-col gap-g-md shadow-2xl"
      >
        <div className="flex items-start gap-g-md">
          <div className="w-10 h-10 shrink-0 rounded border border-outline-variant bg-surface-mid flex items-center justify-center text-primary">
            <Icon name="system_update" size={22} />
          </div>
          <div className="min-w-0">
            <h2 id="nest-update-title" className="font-headline text-[20px] leading-[26px] font-semibold text-on-surface">
              New version of NEST
            </h2>
            <p className="text-body-md text-on-surface-variant mt-g-xs">Your apps and their data stay as they are.</p>
          </div>
        </div>
        <div className="font-mono text-mono-xs text-on-surface-variant">
          Installed: {versionLabel(self.current)} • New: {versionLabel(self.latest)}
        </div>
        <div className="flex justify-end gap-g-sm">
          <Button size="md" onClick={close} disabled={self.installing}>
            Close
          </Button>
          <Button size="md" variant="primary" icon={self.installing ? undefined : 'system_update'} onClick={installSelfUpdate} disabled={self.installing}>
            {self.installing && <Spinner />} {self.installing ? 'Updating…' : 'Update'}
          </Button>
        </div>
      </div>
    </div>
  )
}
