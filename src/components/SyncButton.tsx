import { syncedApps } from '../lib/actions'
import { useLive, useNest } from '../lib/store'
import { syncNow } from '../lib/sync'
import { Button, Spinner } from './ui'

/** One button for device sync: shows what is waiting to go up, spins while syncing. Hidden when sync is off. */
export function SyncButton({ size = 'sm', full, label = 'Sync' }: { size?: 'sm' | 'md' | 'lg'; full?: boolean; label?: string }) {
  const s = useNest()
  const live = useLive()
  if (!s.cloud) return null
  const pending = syncedApps().reduce((n, a) => n + (live.pending[a.id] ?? 0), 0)
  const syncing = !!live.cloud?.syncing
  return (
    <Button
      size={size}
      full={full}
      icon={syncing ? undefined : live.cloud?.error ? 'sync_problem' : 'sync'}
      variant={pending || live.cloud?.error ? 'warn' : 'secondary'}
      title={live.cloud?.error}
      onClick={() => syncNow(true)}
      disabled={syncing}
    >
      {syncing && <Spinner />}
      {label}
      {pending ? ` (${pending})` : ''}
    </Button>
  )
}
