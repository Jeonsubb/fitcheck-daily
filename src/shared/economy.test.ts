import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REWARD_TABLE, SPECIES, lockedSpecies, rewardFor } from './economy.ts';

test('payout by final rank', () => {
  assert.deepEqual([1, 2, 3, 4, 10, 11, 50].map(rewardFor), [300, 200, 150, 80, 80, 30, 30]);
  assert.equal(REWARD_TABLE[0]![1], rewardFor(1));
});

test('humans are free, animals must be bought', () => {
  assert.equal(lockedSpecies({}, []), null);
  assert.equal(lockedSpecies({ species: 'human' }, []), null);
  assert.equal(lockedSpecies({ species: 'fox' }, [])?.id, 'fox');
  assert.equal(lockedSpecies({ species: 'fox' }, ['fox']), null);
  assert.equal(lockedSpecies({ species: 'fox' }, ['cat'])?.cost, 250);
});

test('every animal has a price and fur colors', () => {
  for (const sp of SPECIES.filter((s) => s.id !== 'human')) {
    assert.ok(sp.cost > 0, sp.id);
    assert.ok(sp.furs.length > 0, sp.id);
  }
});
