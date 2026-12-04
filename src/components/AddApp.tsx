import { useRef, useState } from 'react'
import { addGithub, addLocal, addWeb, normalizeUrl, previewGithub, type GithubPreview } from '../lib/actions'
import { filesFromDrop, fromFiles, type LocalBundle } from '../lib/importers'
import { isDesktopApp, isIOS } from '../lib/platform'
import { closeTab, openApp, toast } from '../lib/store'
import { blocksEmbedding, launch } from './AppFrames'
import { Button, Card, Icon, Label, PageTitle, Pill, Spinner, Tag, inputCls } from './ui'

type Source = 'github' | 'local' | 'web'

export function AddApp({ tabKey, mobile }: { tabKey: string; mobile: boolean }) {
  const [source, setSource] = useState<Source>('github')
  const [url, setUrl] = useState('')
  const [preview, setPreview] = useState<GithubPreview | null>(null)
  const [bundle, setBundle] = useState<LocalBundle | null>(null)
  const [webUrl, setWebUrl] = useState('')
  const [webName, setWebName] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [drag, setDrag] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const dirInput = useRef<HTMLInputElement>(null)
  const size = mobile ? 'lg' : 'md'

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label)
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  const fetchRepo = () => run('Checking repository…', async () => setPreview(await previewGithub(url)))
  const pickFiles = (list: File[]) => run('Reading files…', async () => setBundle(await fromFiles(list)))
  const canAdd = source === 'github' ? !!preview : source === 'local' ? !!bundle : !!webUrl.trim()

  const add = () =>
    run('Adding…', async () => {
      let id: string
      if (source === 'github') {
        if (!preview) return
        id = (await addGithub(preview, (d, t) => setBusy(`Downloading ${d}/${t} files…`))).id
      } else if (source === 'local') {
        if (!bundle) return
        id = (await addLocal(bundle)).id
      } else {
        const app = addWeb(normalizeUrl(webUrl), webName)
        id = app.id
        if (blocksEmbedding(app)) toast(`${app.name} doesn’t allow embedding, so it opens in your browser.`, 'info')
      }
      toast('Added to your nest', 'ok')
      closeTab(tabKey)
      if (source === 'web') launch(id)
      else openApp(id)
    })

  const tabs: [Source, string, string][] = [
    ['github', 'link', 'GitHub URL'],
    ['local', mobile ? 'upload_file' : 'folder_open', mobile ? 'Local File' : 'Local File / Folder'],
    ['web', 'public', 'Web Page'],
  ]

  const status = busy ? (
    <span className="flex items-center gap-g-xs text-label-md text-on-surface-variant">
      <Spinner size={14} /> {mobile ? '' : busy}
    </span>
  ) : (source === 'github' && preview) || (source === 'local' && bundle) ? (
    <Pill tone="ok" dot>
      {mobile ? 'Ready' : 'Ready to Install'}
    </Pill>
  ) : null

  return (
    <div className={`w-full mx-auto flex flex-col ${mobile ? 'gap-g-lg' : 'max-w-[672px] gap-g-lg'}`}>
      {!mobile && (
        <PageTitle
          title="Add App to Hub"
          sub="Import from a GitHub repository, pick a local file/folder, or add a web page. Updates and Data Cloud sync can be configured anytime in App Settings."
        />
      )}

      <div
        role="tablist"
        className={`p-g-xs rounded-md border border-outline-variant bg-surface-low ${mobile ? 'grid grid-cols-3 gap-g-xs' : 'inline-flex self-start gap-g-xs'}`}
      >
        {tabs.map(([id, icon, label]) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={source === id}
            onClick={() => (setSource(id), setError(null))}
            className={`flex items-center justify-center gap-g-xs rounded transition-colors ${mobile ? 'min-h-[40px] px-g-xs text-label-lg' : 'px-g-md h-9 text-label-md'} ${
              source === id ? 'bg-primary text-on-primary' : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Icon name={icon} size={16} />
            <span className="truncate">{label}</span>
          </button>
        ))}
      </div>

      {source === 'github' && (
        <Card title="Repository URL" aside={status} mobile={mobile}>
          <div className={mobile ? 'flex flex-col gap-g-sm' : 'flex gap-g-sm'}>
            <input
              className={`${inputCls} ${mobile ? 'min-h-[44px]' : ''}`}
              placeholder="https://github.com/owner/repo"
              value={url}
              autoFocus={!mobile}
              inputMode="url"
              autoCapitalize="off"
              autoCorrect="off"
              aria-label="Repository URL"
              onChange={(e) => (setUrl(e.target.value), setPreview(null))}
              onKeyDown={(e) => e.key === 'Enter' && url && fetchRepo()}
            />
            <Button size={size} full={mobile} icon="sync" onClick={fetchRepo} disabled={!url || !!busy}>
              {mobile ? 'Fetch Repo' : 'Fetch'}
            </Button>
          </div>
          {preview && (
            <div className="flex items-center gap-g-md p-g-md rounded border border-outline-variant bg-surface-lowest">
              <div className="w-10 h-10 shrink-0 rounded border border-outline-variant bg-surface-mid flex items-center justify-center text-primary">
                <Icon name="deployed_code" size={20} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-title text-title-md text-on-surface truncate">{preview.name}</div>
                <div className="font-mono text-mono-xs text-on-surface-variant truncate">
                  {preview.repo.owner}/{preview.repo.repo} • {preview.private ? 'Private' : 'Public'} • {preview.release ?? preview.defaultBranch}
                </div>
              </div>
              {!mobile && <Tag>{preview.release ? 'Latest Release' : `Branch ${preview.defaultBranch}`}</Tag>}
            </div>
          )}
          <p className="text-body-sm text-on-surface-variant">Public repos work right away. For private repos add a GitHub token in Global Settings.</p>
        </Card>
      )}

      {source === 'local' && (
        <Card title={mobile ? 'Choose Local File' : 'Choose Local File or Folder'} aside={status ?? <Tag>{mobile ? '.html • .zip' : '.html • .zip • folder'}</Tag>} mobile={mobile}>
          <div
            onDragOver={(e) => (e.preventDefault(), setDrag(true))}
            onDragLeave={() => setDrag(false)}
            onDrop={async (e) => {
              e.preventDefault()
              setDrag(false)
              pickFiles(await filesFromDrop(e.dataTransfer))
            }}
            onClick={() => (mobile || isIOS) && fileInput.current?.click()}
            className={`${mobile || isIOS ? 'cursor-pointer' : ''} flex flex-col items-center justify-center text-center gap-g-sm p-g-xl rounded border border-dashed transition-colors ${
              drag ? 'border-primary bg-primary/5' : 'border-outline-variant bg-surface-lowest'
            }`}
          >
            <Icon name="upload_file" size={28} className="text-primary" />
            <p className="font-title text-title-sm text-on-surface">{mobile ? 'Browse iPhone Files' : 'Drop an .html, .zip, or project folder here'}</p>
            {mobile || isIOS ? (
              <p className="text-body-sm text-on-surface-variant">Select a single .html or .zip bundle</p>
            ) : (
              <>
                <p className="text-body-sm text-on-surface-variant">Built app: choose its folder (e.g. dist). Single page: choose the .html or .zip.</p>
                <div className="flex gap-g-sm pt-g-xs">
                  <Button size="md" variant="primary" icon="folder" onClick={() => dirInput.current?.click()}>
                    Choose Folder
                  </Button>
                  <Button size="md" icon="upload_file" onClick={() => fileInput.current?.click()}>
                    Choose File
                  </Button>
                </div>
              </>
            )}
          </div>
          <input ref={fileInput} type="file" accept=".html,.htm,.zip,text/html,application/zip" className="hidden" onChange={(e) => e.target.files?.length && pickFiles(Array.from(e.target.files))} />
          <input
            ref={dirInput}
            type="file"
            className="hidden"
            {...({ webkitdirectory: '', directory: '' } as object)}
            onChange={(e) => e.target.files?.length && pickFiles(Array.from(e.target.files))}
          />
          {bundle && (
            <div className="flex items-center gap-g-md p-g-md rounded border border-outline-variant bg-surface-lowest">
              <div className="w-10 h-10 shrink-0 rounded border border-outline-variant bg-surface-mid flex items-center justify-center text-primary">
                <Icon name="inventory_2" size={20} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-title text-title-md text-on-surface truncate">{bundle.name}</div>
                <div className="font-mono text-mono-xs text-on-surface-variant">{bundle.files.size} files</div>
              </div>
              {!mobile && <Tag>{bundle.framework}</Tag>}
            </div>
          )}
        </Card>
      )}

      {source === 'web' && (
        <Card title="Page URL" mobile={mobile}>
          <input
            className={`${inputCls} ${mobile ? 'min-h-[44px]' : ''}`}
            placeholder="https://example.com or localhost:5173"
            value={webUrl}
            autoFocus={!mobile}
            inputMode="url"
            autoCapitalize="off"
            autoCorrect="off"
            aria-label="Page URL"
            onChange={(e) => setWebUrl(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && webUrl && add()}
          />
          <label className="flex flex-col gap-g-xs">
            <Label>Name (optional)</Label>
            <input className={`${inputCls} !font-body text-body-md ${mobile ? 'min-h-[44px]' : ''}`} placeholder="Taken from the address if empty" value={webName} onChange={(e) => setWebName(e.target.value)} />
          </label>
          <p className="text-body-sm text-on-surface-variant">
            {isDesktopApp
              ? 'Any site works. Logins are kept separately for each added page.'
              : 'Some sites (Google, GitHub, banks…) refuse to show inside NEST. Those open in your browser instead.'}
          </p>
        </Card>
      )}

      {error && (
        <div className="flex items-start gap-g-sm p-g-md rounded-md bg-error-container/60 text-body-md text-on-surface">
          <Icon name="error" className="text-error" /> <span>{error}</span>
        </div>
      )}
      {busy && mobile && (
        <div className="flex items-center gap-g-sm text-body-md text-on-surface-variant">
          <Spinner /> {busy}
        </div>
      )}

      <div className={mobile ? 'grid grid-cols-2 gap-g-sm' : 'flex justify-end gap-g-sm'}>
        <Button size={size} onClick={() => closeTab(tabKey)}>
          Cancel
        </Button>
        <Button size={size} variant="primary" icon="add" onClick={add} disabled={!canAdd || !!busy}>
          Add to Hub
        </Button>
      </div>
    </div>
  )
}
