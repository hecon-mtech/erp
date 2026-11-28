import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import catalog from '../src/lib/pc/menu.json' with {type:'json'};

test('every PC menu has one specification row with its current number and title', () => {
  const status = readFileSync(new URL('../../docs/implementation-status.md', import.meta.url), 'utf8');
  for (const group of catalog) {
    const section = status.split(/^## /m).find(s => s.startsWith('원본 PC 메뉴 · '+group.code+' '));
    assert.ok(section, group.code);
    for (const menu of group.menus) {
      const key = '| '+group.code+' · '+menu.code+' |';
      /** @type {string[]} */
      const rows = section.split('\n').filter(line => line.startsWith(key));
      assert.equal(rows.length, 1, key);
      assert.ok(rows[0].split('|')[2].includes(menu.title), menu.title);
    }
  }
});
