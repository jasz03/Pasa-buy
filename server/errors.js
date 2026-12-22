import { appendFileSync, mkdirSync, readFileSync, renameSync, statSync } from 'node:fs';
import { dirname } from 'node:path';

const maxSize = 1_000_000;

// Error text can quote what someone typed, so quoted text, email addresses and long numbers are removed.
const redact = text => String(text)
  .replace(/".*"/gs, '"[hidden]"')
  .replace(/[^\s@"']+@[^\s@"']+/g, '[hidden]')
  .replace(/\+?\d[\d ()-]{5,}\d/g, '[hidden]')
  .slice(0, 500);

// One JSON object a line. Only the route pattern is kept: never the address, body, cookies or user.
export function createErrorLog(path, { now = Date.now } = {}) {
  return {
    write(error, { route = '', booking } = {}) {
      const entry = {
        at: now(), route, booking,
        name: error?.name, code: error?.code, message: redact(error?.message ?? error),
        stack: String(error?.stack ?? '').split('\n').filter(line => /^\s+at /.test(line)).slice(0, 8).map(s => s.trim()),
      };
      try {
        mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
        if ((statSync(path, { throwIfNoEntry: false })?.size ?? 0) > maxSize) renameSync(path, path + '.old');
        appendFileSync(path, JSON.stringify(entry) + '\n', { mode: 0o600 });
      } catch (problem) {
        // A full disk must not stop the app from answering.
        console.error('Could not write the error log:', problem.message, entry);
      }
    },
    recent(since) {
      let text;
      try { text = readFileSync(path, 'utf8'); } catch { return []; }
      return text.split('\n').flatMap(line => {
        try { return [JSON.parse(line)]; } catch { return []; }
      }).filter(entry => entry.at >= since).slice(-20).reverse();
    },
  };
}
