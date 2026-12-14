import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dist = path.join(root, 'dist')
const assetsDir = path.join(dist, 'assets')
const assetMap = {}

const html = await readFile(path.join(dist, 'index.html'), 'utf8')
assetMap['/'] = { body: Buffer.from(html).toString('base64'), type: 'text/html; charset=utf-8' }
for (const filename of await readdir(assetsDir)) {
  const extension = path.extname(filename)
  const type = extension === '.js' ? 'text/javascript; charset=utf-8' : extension === '.css' ? 'text/css; charset=utf-8' : 'application/octet-stream'
  assetMap[`/assets/${filename}`] = { body: (await readFile(path.join(assetsDir, filename))).toString('base64'), type }
}

const worker = await readFile(path.join(root, 'worker', 'runtime.js'), 'utf8')
const marker = '/*__ENCORE_STATIC_ASSETS__*/'
if (!worker.includes(marker)) throw new Error('Static asset injection point is missing from the Worker source.')
await mkdir(path.join(dist, 'server'), { recursive: true })
await mkdir(path.join(dist, '.openai'), { recursive: true })
await writeFile(path.join(dist, 'server', 'index.js'), worker.replace(marker, JSON.stringify(assetMap)))
await writeFile(path.join(dist, '.openai', 'hosting.json'), await readFile(path.join(root, '.openai', 'hosting.json')))
console.log(`Prepared Worker with ${Object.keys(assetMap).length} static assets and the D1 binding.`)
