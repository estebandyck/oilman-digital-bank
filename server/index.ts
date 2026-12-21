import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createApp } from './app.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const port = Number(process.env.PORT || 8787)
const dataDir = process.env.OILMAN_DATA_DIR ?? join(root, 'data', 'rooms')
const staticDir = process.env.OILMAN_STATIC_DIR ?? join(root, 'dist')

const { app } = createApp({ dataDir, staticDir })

app.listen(port, '0.0.0.0', () => {
  console.log(`Oilman bank listening on http://127.0.0.1:${port}`)
})
