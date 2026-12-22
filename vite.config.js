import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { brotliCompressSync, gzipSync } from 'node:zlib'

// Writes compressed copies of the built text files, which the server sends to save mobile data.
const compress = {
  name: 'compress',
  apply: 'build',
  closeBundle() {
    for (const file of readdirSync('dist', { recursive: true })) {
      if (!/\.(js|css|html|svg|webmanifest)$/.test(file)) continue
      const path = join('dist', file)
      const content = readFileSync(path)
      writeFileSync(path + '.br', brotliCompressSync(content))
      writeFileSync(path + '.gz', gzipSync(content))
    }
  },
}

export default { plugins: [compress] }
