// npm run backup                                    make today's backup again, now
// npm run backup:open -- <file.enc> <new.sqlite>    decrypt a second copy (optional third value: key file)
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { backupOptions, createBackups, decrypt, readKey } from './backup.js';

const [command, source, target, keyFile] = process.argv.slice(2);
const options = backupOptions();
try {
  if (command === 'open') {
    if (!source || !target) throw new Error('Give the encrypted file and a name for the new file.');
    writeFileSync(target, decrypt(readFileSync(source), readKey(keyFile ?? options.keyFile)), { flag: 'wx', mode: 0o600 });
    console.log('Decrypted to ' + target);
  } else {
    const db = new DatabaseSync(fileURLToPath(new URL('../data/pasa-buy.sqlite', import.meta.url)), { readOnly: true });
    const problem = createBackups({ db, ...options }).run({ fresh: true });
    db.close();
    if (problem) throw new Error(problem);
    console.log('Backup saved in ' + options.dir);
    console.log(options.copyDir ? 'Encrypted copy saved in ' + options.copyDir : 'No second copy: BACKUP_COPY_DIR is not set.');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
