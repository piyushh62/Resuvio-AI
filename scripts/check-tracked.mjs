import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const paths = readFileSync(0, 'utf8').split('\0').filter(Boolean);
const blocked = paths.filter(path =>
  /^frontend\/dist\//.test(path) ||
  /(^|\/)\.env($|\.(?!example$).+)/i.test(path) ||
  /(^|\/)(serviceAccountKey[^/]*|[^/]*firebase-adminsdk[^/]*)\.json$/i.test(path)
);
if (blocked.length) {
  console.error('Remove tracked environment files, Firebase credentials or frontend builds from Git.');
  process.exitCode = 1;
}

// Check the Git index, including files with unexpected names. Never print matches.
const scan = spawnSync('git', ['grep', '--cached', '-IqE', '-e',
  '-----BEGIN ([A-Z0-9]+ )*PRIVATE KEY-----|AIza[[:alnum:]_-]{35}']);
if (scan.status !== 1) {
  console.error(scan.status === 0 ? 'Possible private key or Google API key in tracked files.' : 'Tracked file scan failed.');
  process.exitCode = 1;
}
