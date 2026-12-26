// Pamięć na drogie wyniki: nic nie może zginąć przy pakowaniu, a błąd nie może zostać zapamiętany.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { pack, remember, unpack } from '../api/_pamiec.js';

describe('pamięć na drogie wyniki', () => {
  test('po rozpakowaniu jest to samo', () => {
    const data = { changes: [{ art: '5', before: 'Zażółć „gęślą” jaźń 98¹', after: '', notes: [{ date: null }] }] };
    assert.deepEqual(unpack(pack(data)), data);
    assert.equal(unpack(pack('')), '');
  });
  test('błąd idzie dalej i nie zostaje w pamięci', async () => {
    const key = `proba-${Date.now()}`;
    await assert.rejects(remember('test', key, 60, async () => { throw new Error('Sejm nie odpowiada'); }), /Sejm/);
    assert.equal(await remember('test', key, 60, async () => 'tekst'), 'tekst');
    assert.equal(await remember('test', key, 60, async () => 'inny'), 'tekst');
  });
});
