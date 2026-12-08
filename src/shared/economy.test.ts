import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NOTE_MAX, REWARD_TABLE, SPECIES, cleanNote, fitCredit, lockedSpecies, rewardFor, PRINT_SIZE, cleanArtName, isArtId, validPx } from './economy.ts';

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

test('the optional fit note is one clean line', () => {
  assert.equal(cleanNote('  the volcano\n is   formal, right? '), 'the volcano is formal, right?');
  assert.equal(cleanNote(undefined), '');
  assert.equal(cleanNote(42), '');
  assert.equal(cleanNote('x'.repeat(500)).length, NOTE_MAX);
});

test('every fit comment names the player', () => {
  assert.equal(fitCredit(3, 'Gym crush', 'ann', 95), 'Fit Check #3 · “Gym crush” · styled by u/ann in 1:35');
});

test('a print must be exactly 12x12, in the palette, and not empty', () => {
  const n = PRINT_SIZE * PRINT_SIZE;
  assert.equal(validPx('.'.repeat(n)), false, 'blank');
  assert.equal(validPx('0' + '.'.repeat(n - 1)), true);
  assert.equal(validPx('0'.repeat(n - 1)), false, 'too short');
  assert.equal(validPx('#' + '.'.repeat(n - 1)), false, 'not a palette char');
  assert.equal(validPx('j' + '.'.repeat(n - 1), 19), false, 'past the palette');
  assert.equal(validPx(123), false);
});

test('print names are trimmed, stripped of markup and length-limited', () => {
  assert.equal(cleanArtName('  Tiny   pigeons  '), 'Tiny pigeons');
  assert.equal(cleanArtName('<b>hi</b>'), 'bhib');
  assert.equal(cleanArtName('x'), null);
  assert.equal(cleanArtName('a'.repeat(60))?.length, 24);
  assert.equal(cleanArtName(null), null);
});

test('print ids', () => {
  assert.equal(isArtId('pabc123'), true);
  assert.equal(isArtId('abc'), false);
  assert.equal(isArtId('p../etc'), false);
});
