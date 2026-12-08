import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NOTE_MAX, PRINT_SIZE, REWARD_TABLE, cleanArtName, cleanNote, isArtId, rewardFor, validPx } from './economy.ts';

test('runway pays by final rank and everyone who posts gets something', () => {
  assert.equal(rewardFor(1), 300);
  assert.equal(rewardFor(2), 200);
  assert.equal(rewardFor(3), 150);
  assert.equal(rewardFor(4), 80);
  assert.equal(rewardFor(10), 80);
  assert.equal(rewardFor(11), 30);
  assert.equal(rewardFor(500), 30);
  for (let r = 1; r < 50; r++) assert.ok(rewardFor(r) >= rewardFor(r + 1), `rank ${r} never pays less than rank ${r + 1}`);
  assert.equal(REWARD_TABLE[0]?.[1], rewardFor(1));
});

test('a print must be exactly 12x12, in the palette, and not empty', () => {
  const n = PRINT_SIZE * PRINT_SIZE;
  assert.equal(validPx('.'.repeat(n)), false, 'blank');
  assert.equal(validPx('0' + '.'.repeat(n - 1)), true);
  assert.equal(validPx('0'.repeat(n - 1)), false, 'too short');
  assert.equal(validPx('z' + '.'.repeat(n - 1)), false, 'not a palette char');
  assert.equal(validPx(123), false);
});

test('print names are trimmed, stripped of markup and length-limited', () => {
  assert.equal(cleanArtName('  Tiny   pigeons  '), 'Tiny pigeons');
  assert.equal(cleanArtName('<b>hi</b>'), 'bhib');
  assert.equal(cleanArtName('x'), null);
  assert.equal(cleanArtName('a'.repeat(60))?.length, 24);
  assert.equal(cleanArtName(null), null);
});

test('the optional fit note is one clean line', () => {
  assert.equal(cleanNote('  the volcano\n is   formal, right? '), 'the volcano is formal, right?');
  assert.equal(cleanNote(undefined), '');
  assert.equal(cleanNote(42), '');
  assert.equal(cleanNote('x'.repeat(500)).length, NOTE_MAX);
});

test('print ids', () => {
  assert.equal(isArtId('pabc123'), true);
  assert.equal(isArtId('abc'), false);
  assert.equal(isArtId('p../etc'), false);
});
