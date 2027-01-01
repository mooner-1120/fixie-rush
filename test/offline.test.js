import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { listFiles } from '../tools/offline.mjs';

test('오프라인 저장 목록이 지금 파일과 같다. 다르면 node tools/offline.mjs', () => {
  assert.deepEqual(JSON.parse(readFileSync(new URL('../offline.json', import.meta.url))), listFiles());
});
