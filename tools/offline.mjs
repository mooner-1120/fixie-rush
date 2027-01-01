// 오프라인용으로 받아 둘 파일 목록(offline.json)을 만든다. 파일을 고치면 다시 돌린다: node tools/offline.mjs
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const root = new URL('..', import.meta.url);
export function listFiles() {
  const inside = ['src', 'assets', 'vendor'].flatMap((d) => readdirSync(new URL(d, root), { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => `${f.parentPath ?? f.path}/${f.name}`.replaceAll('\\', '/').split(root.pathname)[1]));
  return Object.fromEntries(['index.html', 'style.css', 'manifest.json', ...inside].filter((f) => !/\.(md|txt|LICENSE)$/.test(f)).sort()
    .map((f) => [f, createHash('sha1').update(readFileSync(new URL(f, root))).digest('hex').slice(0, 8)]));
}
if (import.meta.url === `file://${process.argv[1]}`) writeFileSync(new URL('offline.json', root), `${JSON.stringify(listFiles(), null, 0).replaceAll(',', ',\n')}\n`);
