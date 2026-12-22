import { buildApp } from '../server/app.js'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
const directory = path.resolve('.superpowers/sdd/pilot/qa-db')
mkdirSync(directory, { recursive: true })
// Set TRUST_PROXY=127.0.0.1 when an HTTPS tunnel on this computer forwards to it.
const app = await buildApp({
  dbPath: path.join(directory, 'pilot.sqlite'),
  trustProxy: process.env.TRUST_PROXY || false,
})
console.log(await app.listen({ host: '127.0.0.1', port: Number(process.env.PORT || 3100) }))
