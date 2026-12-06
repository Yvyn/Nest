// Fingerprint of the desktop shell: everything that ships inside NEST.app but not in the web update
// (main process code, Electron version, app config, icon). If it changes, an update must replace the whole app.
const crypto = require('crypto')
const fs = require('fs')
const path = require('path')

function shellHash() {
  const root = path.join(__dirname, '..')
  const h = crypto.createHash('sha256')
  const dir = path.join(root, 'electron')
  for (const f of fs.readdirSync(dir).filter((f) => f !== 'shell.json').sort()) h.update(f).update(fs.readFileSync(path.join(dir, f)))
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
  const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'))
  h.update(JSON.stringify(pkg.build)).update(JSON.stringify(pkg.dependencies))
  h.update(lock.packages?.['node_modules/electron']?.version ?? '')
  h.update(fs.readFileSync(path.join(root, pkg.build.mac.icon)))
  return h.digest('hex').slice(0, 12)
}

module.exports = { shellHash }
// `node scripts/shell-hash.cjs` writes electron/shell.json, which is bundled into the app
if (require.main === module) fs.writeFileSync(path.join(__dirname, '..', 'electron', 'shell.json'), JSON.stringify({ shell: shellHash() }))
