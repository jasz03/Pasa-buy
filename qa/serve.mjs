import { buildApp } from '../server/app.js'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
const directory = path.resolve('.superpowers/sdd/pilot/qa-db')
mkdirSync(directory, { recursive: true })
const app = await buildApp({ dbPath: path.join(directory, 'pilot.sqlite') })
console.log(await app.listen({ host: '127.0.0.1', port: 3100 }))
