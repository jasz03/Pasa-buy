import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { execFile } from 'node:child_process';
import {
  existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';

const local = file => fileURLToPath(new URL('../' + file, import.meta.url));
const daily = /^pasa-buy-\d{4}-\d{2}-\d{2}\.sqlite(\.enc)?$/;
const magic = Buffer.from('PASABUY1');

// BACKUP_COPY_DIR: folder for the encrypted second copy. Without it only the local copy is made.
export const backupOptions = () => ({
  dir: local('backups/daily'),
  copyDir: process.env.BACKUP_COPY_DIR || '',
  keyFile: local('data/backup-key.txt'),
});

export function encrypt(data, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([magic, iv, cipher.getAuthTag(), body]);
}

export function decrypt(data, key) {
  if (!data.subarray(0, 8).equals(magic)) throw new Error('This is not a PASA-BUY encrypted backup.');
  const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(8, 20), { authTagLength: 16 });
  decipher.setAuthTag(data.subarray(20, 36));
  try {
    return Buffer.concat([decipher.update(data.subarray(36)), decipher.final()]);
  } catch {
    throw new Error('Wrong backup key, or the file is damaged.');
  }
}

export function readKey(file) {
  const text = readFileSync(file, 'utf8').trim();
  if (!/^[0-9a-f]{64}$/i.test(text)) throw new Error('The backup key file is damaged: ' + file);
  return Buffer.from(text, 'hex');
}

const files = folder => existsSync(folder) ? readdirSync(folder).filter(name => daily.test(name)).sort() : [];

export function createBackups({ db, dir, copyDir, keyFile, now = Date.now, keep = 14, onError = () => {} }) {
  let problem = '';
  let timer;
  // Business days are counted in Asia/Manila time.
  const today = () => 'pasa-buy-' + new Date(now() + 8 * 3600000).toISOString().slice(0, 10) + '.sqlite';
  // Only files this module names itself are ever removed.
  const prune = folder => files(folder).slice(0, -keep).forEach(name => rmSync(join(folder, name)));

  function saveLocal() {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const target = join(dir, today());
    const part = target + '.' + process.pid + '.part';
    rmSync(part, { force: true });
    try {
      // shortcut: this blocks the server while it runs, move it to a worker when the database passes about 500 MB.
      db.prepare('VACUUM INTO ?').run(part);
      const copy = new DatabaseSync(part, { readOnly: true });
      try {
        const { integrity_check: result } = copy.prepare('PRAGMA integrity_check').get();
        if (result !== 'ok') throw new Error('The copy is damaged: ' + result);
      } finally { copy.close(); }
      renameSync(part, target);
    } finally { rmSync(part, { force: true }); }
    prune(dir);
  }

  function copyKey() {
    if (!existsSync(keyFile)) {
      // A new key could not open the older copies, so the owner must put the saved key back.
      if (files(copyDir).length) throw new Error('The backup key is missing. Put your saved key back in ' + keyFile);
      writeFileSync(keyFile, randomBytes(32).toString('hex') + '\n', { flag: 'wx', mode: 0o600 });
    }
    return readKey(keyFile);
  }

  function saveCopy() {
    // Not recursive: a missing drive or cloud folder must be reported, not created.
    if (!existsSync(dirname(copyDir))) throw new Error('The folder ' + dirname(copyDir) + ' was not found. Is the drive connected?');
    if (!existsSync(copyDir)) mkdirSync(copyDir);
    const key = copyKey();
    const data = readFileSync(join(dir, today()));
    const target = join(copyDir, today() + '.enc');
    const part = target + '.' + process.pid + '.part';
    try {
      writeFileSync(part, encrypt(data, key), { mode: 0o600 });
      if (!decrypt(readFileSync(part), key).equals(data)) throw new Error('The copy does not match.');
      renameSync(part, target);
    } finally { rmSync(part, { force: true }); }
    prune(copyDir);
  }

  function attempt(label, work) {
    try { work(); return true; }
    catch (error) {
      problem = label + ' failed: ' + error.message;
      onError(error);
      return false;
    }
  }

  // `fresh` replaces today's backup; otherwise only what is still missing today is made.
  function run({ fresh = false } = {}) {
    problem = '';
    const newLocal = fresh || !existsSync(join(dir, today()));
    if (newLocal && !attempt('The backup on this computer', saveLocal)) return problem;
    if (copyDir && (newLocal || !existsSync(join(copyDir, today() + '.enc')))) attempt('The second backup copy', saveCopy);
    return problem;
  }

  const latest = folder => {
    const name = files(folder).at(-1);
    return name ? Math.round(statSync(join(folder, name)).mtimeMs) : null;
  };

  return {
    run,
    start() {
      run();
      // Hourly, so a failed backup is tried again and a new day is noticed.
      timer = setInterval(run, 3600000).unref();
    },
    stop: () => clearInterval(timer),
    async status() {
      try {
        return {
          at: latest(dir), copyAt: copyDir ? latest(copyDir) : null,
          problem: problem || (copyDir ? await cloudProblem(copyDir) : 'No second backup copy is set up.'),
        };
      } catch (error) {
        return { at: null, copyAt: null, problem: 'The backup folders cannot be read: ' + error.message };
      }
    },
  };
}

// A file in the OneDrive folder leaves this computer only while OneDrive is running.
async function cloudProblem(folder) {
  const cloud = process.env.OneDrive;
  if (process.platform !== 'win32' || !cloud) return '';
  if (!resolve(folder).toLowerCase().startsWith(resolve(cloud).toLowerCase() + sep)) return '';
  try {
    const { stdout } = await promisify(execFile)('tasklist', ['/FI', 'IMAGENAME eq OneDrive.exe', '/NH'], { timeout: 5000 });
    return /OneDrive\.exe/i.test(stdout) ? '' : 'OneDrive is not running, so the second copy is not leaving this computer.';
  } catch {
    return 'Could not check whether OneDrive is running.';
  }
}
