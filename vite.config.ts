import { execSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/** Writes version.json into the build: the desktop app compares it with the published one to offer updates. */
function versionFile(): Plugin {
  let version = process.env.GITHUB_SHA?.slice(0, 7)
  if (!version) {
    try {
      version = execSync('git rev-parse --short HEAD').toString().trim()
    } catch {
      version = 'dev'
    }
  }
  // commit time, not build time: the web update and the Mac app built from one commit must match
  let built = new Date().toISOString()
  try {
    built = new Date(execSync('git log -1 --format=%cI').toString().trim()).toISOString()
  } catch {}
  const { shellHash } = createRequire(import.meta.url)('./scripts/shell-hash.cjs')
  const shell = shellHash()
  return {
    name: 'nest-version',
    config: () => ({ define: { __NEST_VERSION__: JSON.stringify(version) } }),
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version, built, shell }) })
    },
  }
}

export default defineConfig({
  plugins: [react(), versionFile()],
  server: { port: 5173 },
})
