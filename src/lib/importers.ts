import { unzipSync } from 'fflate'
import type { FileMap } from './files'
import { pickRoot } from './github'

export interface LocalBundle {
  name: string
  files: FileMap
  framework: string
}

const enc = new TextEncoder()
const dec = new TextDecoder()

function titleOf(files: FileMap): string | undefined {
  const html = files.get('index.html') ?? files.get('index.htm')
  if (!html) return
  const m = dec.decode(html.slice(0, 64 * 1024)).match(/<title[^>]*>([^<]*)<\/title>/i)
  return m?.[1].trim() || undefined
}

const cleanName = (s: string) => s.replace(/\.(html?|zip)$/i, '').replace(/[-_]+/g, ' ').trim()

/** From a flat list of (path, bytes) choose the folder with index.html and re-base paths to it. */
export function rebase(entries: [string, Uint8Array][], fallbackName: string): LocalBundle {
  entries = entries.filter(([p]) => !/(^|\/)(__MACOSX|\.DS_Store|\.git)(\/|$)/.test(p) && !p.includes('node_modules/'))
  const paths = entries.map(([p]) => p)
  const textOf = (p: string) => {
    const e = entries.find(([q]) => q === p)
    return e ? dec.decode(e[1]) : undefined
  }
  // strip a single wrapping folder (common in zips)
  const tops = new Set(paths.map((p) => p.split('/')[0]))
  let wrap = ''
  if (tops.size === 1 && paths.every((p) => p.includes('/'))) wrap = [...tops][0] + '/'
  const inner = paths.map((p) => p.slice(wrap.length))

  let pick = pickRoot(inner, (p) => textOf(wrap + p))
  if (pick.needsBuild) {
    // a lone html file that isn't named index.html
    const htmls = inner.filter((p) => /\.html?$/i.test(p))
    if (htmls.length === 1) {
      const files: FileMap = new Map(entries.map(([p, b]) => [p.slice(wrap.length), b]))
      files.set('index.html', files.get(htmls[0])!)
      return { name: titleOf(files) ?? cleanName(htmls[0].split('/').pop()!), files, framework: 'Static HTML' }
    }
    throw new Error(
      htmls.length === 0
        ? 'No index.html found. Pick a built web app (.html, .zip or folder with index.html).'
        : `${pick.framework} source needs a build first. Add its built folder (e.g. dist) instead.`,
    )
  }
  const base = wrap + (pick.root ? pick.root + '/' : '')
  const files: FileMap = new Map()
  for (const [p, b] of entries) if (p.startsWith(base)) files.set(p.slice(base.length), b)
  return { name: titleOf(files) ?? cleanName(wrap ? wrap.slice(0, -1) : fallbackName), files, framework: pick.framework }
}

/** True when an html file loads local scripts or styles that a single-file import wouldn't include. */
function needsOwnFiles(html: string) {
  const local = (u: string) => !/^(https?:)?\/\/|^data:|^blob:/i.test(u)
  const scripts = [...html.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)].map((m) => m[1])
  const styles = [...html.matchAll(/<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi)].map((m) => m[0].match(/href=["']([^"']+)["']/i)?.[1] ?? '')
  return [...scripts, ...styles].some((u) => u && local(u))
}

export async function fromFiles(list: File[]): Promise<LocalBundle> {
  if (list.length === 1 && /\.zip$/i.test(list[0].name)) {
    const z = unzipSync(new Uint8Array(await list[0].arrayBuffer()))
    return rebase(
      Object.entries(z).filter(([p]) => !p.endsWith('/')),
      list[0].name,
    )
  }
  if (list.length === 1 && /\.html?$/i.test(list[0].name)) {
    const bytes = new Uint8Array(await list[0].arrayBuffer())
    if (needsOwnFiles(dec.decode(bytes)))
      throw new Error('This page loads its own script files, so it can’t run alone. Choose the whole folder it’s in (for a built app, the "dist" folder).')
    const files: FileMap = new Map([['index.html', bytes]])
    return { name: titleOf(files) ?? cleanName(list[0].name), files, framework: 'Static HTML' }
  }
  // a folder (webkitdirectory input or drag & drop)
  const entries: [string, Uint8Array][] = await Promise.all(
    list.map(async (f) => [
      ((f as File & { nestPath?: string }).nestPath ?? f.webkitRelativePath) || f.name,
      new Uint8Array(await f.arrayBuffer()),
    ]),
  )
  if (entries.length === 0) throw new Error('The folder is empty')
  return rebase(entries, entries[0][0].split('/')[0])
}

/** Collect files from a drop, including whole folders. */
export async function filesFromDrop(dt: DataTransfer): Promise<File[]> {
  const items = Array.from(dt.items ?? [])
  const roots = items.map((i) => i.webkitGetAsEntry?.()).filter((e): e is FileSystemEntry => !!e)
  if (roots.length === 0) return Array.from(dt.files)
  const out: File[] = []
  const walk = async (entry: FileSystemEntry, path: string): Promise<void> => {
    if (entry.isFile) {
      const f = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej))
      ;(f as File & { nestPath?: string }).nestPath = path + entry.name
      out.push(f)
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader()
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej))
        if (batch.length === 0) break
        for (const e of batch) await walk(e, path + entry.name + '/')
      }
    }
  }
  for (const r of roots) await walk(r, '')
  return out
}

/** A favicon from the app's files, as a data: URL (small files only). */
export function findIcon(files: FileMap): string | undefined {
  const html = files.get('index.html')
  const candidates: string[] = []
  if (html) {
    const text = dec.decode(html.slice(0, 64 * 1024))
    for (const m of text.matchAll(/<link[^>]+rel=["'][^"']*(apple-touch-icon|icon)[^"']*["'][^>]*>/gi)) {
      const href = m[0].match(/href=["']([^"']+)["']/i)?.[1]
      if (href && !/^(https?:|data:)/.test(href)) candidates.push(href.replace(/^\.?\//, ''))
    }
  }
  candidates.push('apple-touch-icon.png', 'favicon.svg', 'favicon.png', 'icon.svg', 'icon.png', 'logo.svg', 'logo.png', 'favicon.ico')
  const types: Record<string, string> = { svg: 'image/svg+xml', png: 'image/png', ico: 'image/x-icon', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' }
  for (const c of candidates) {
    const b = files.get(c)
    const type = types[c.split('.').pop()!.toLowerCase()]
    if (!b || !type || b.length > 150 * 1024) continue
    let s = ''
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000))
    return `data:${type};base64,${btoa(s)}`
  }
}

export const textFile = (s: string) => enc.encode(s)
