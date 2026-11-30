import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { md5Hex } from '../lib/md5.mjs';

test('pure-JS md5Hex matches Node crypto md5 for ASCII, UTF-8, empty and WBI query strings', () => {
  const samples = [
    '',
    'a',
    'abc',
    'message digest',
    'abcdefghijklmnopqrstuvwxyz',
    'mid=3546636978489848&order=pubdate&pn=1&ps=30&wts=1764490000abcdef0123456789abcdef0123456789',
    '二游官方内容分析台 · Analysis of Anubis 2026',
    'x'.repeat(200),
  ];
  for (const s of samples) {
    const expected = crypto.createHash('md5').update(s, 'utf8').digest('hex');
    assert.equal(md5Hex(s), expected, `mismatch for sample: ${s.slice(0, 24)}`);
  }
});
