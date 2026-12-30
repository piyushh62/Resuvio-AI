import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

// Include all initial JS, even when the bundler splits the entry into preloads.
const root = resolve(process.argv[2] ?? 'dist');
const html = readFileSync(resolve(root, 'index.html'), 'utf8');
const files = new Set(Array.from(html.matchAll(/(?:src|href)=["']\/?(assets\/[^"'?#]+\.js)["']/g), m => m[1]));
if (!files.size) throw new Error('No initial JS assets found in the production HTML');
let bytes = 0;
let compressed = 0;
for (const file of files) {
  const source = readFileSync(resolve(root, file));
  bytes += source.length;
  compressed += gzipSync(source, { level: 6 }).length;
}
console.log(`Initial JS: ${files.size} files, ${bytes} bytes, ${compressed} bytes gzipped`);
if (compressed > 200 * 1024) throw new Error('Initial JS exceeds the 200 KiB gzip budget');
