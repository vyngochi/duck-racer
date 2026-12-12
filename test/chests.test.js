const { test } = require('node:test');
const assert = require('node:assert/strict');
const { REWARDS, PENALTIES, chestChoices, targetList, runEvent } = require('../chests');
const player = (name, score) => ({ name, score, scoredAt: 0, skin: 1, stolen: 0 });
const room = (...players) => ({ players: new Map(players.map(p => [p.name, p])) });

test('double and bonus use current score, including zero and integer rounding', () => {
  for (const [kind, initial, expected] of [['double', 125, 250], ['double', 0, 0], ['bonus', 125, 138], ['bonus', 124, 136], ['bonus', 0, 0]]) {
    const p = player('A', initial);
    p.shield = true;
    const event = runEvent(room(p), p, kind);
    assert.equal(p.score, expected);
    assert.equal(event.amt, expected - initial);
    assert.equal(event.kind, kind);
    assert.equal(p.shield, true);
  }
});
test('attack can target above or below; deducts rounded 10% without transferring points', () => {
  for (const score of [125, 2000, 0]) {
    const p = player('A', 500), v = player('B', score);
    const event = runEvent(room(p, v), p, 'attack', v);
    assert.equal(v.score, score - Math.round(score * .1));
    assert.equal(p.score, 500);
    assert.equal(p.stolen, 0);
    assert.equal(event.victim, 'B');
    assert.equal(event.kind, 'attack');
  }
});
test('shield blocks one attack, then next attack applies', () => {
  const p = player('A', 100), v = player('B', 1000), r = room(p, v);
  v.shield = true;
  assert.equal(runEvent(r, p, 'attack', v).item, 'attack');
  assert.equal(v.score, 1000);
  assert.equal(v.shield, false);
  assert.equal(runEvent(r, p, 'attack', v).amt, 100);
  assert.equal(v.score, 900);
});
test('target lists exclude self, retain actual ranks, and keep swap restricted to above', () => {
  const a = player('A', 900), b = player('B', 500), c = player('C', 100), r = room(a, b, c);
  assert.deepEqual(targetList(r, b, 'attack').map(v => [v.name, v.rank]), [['A', 1], ['C', 3]]);
  assert.deepEqual(targetList(r, b, 'swap').map(v => v.name), ['A']);
  assert.deepEqual(targetList(r, a, 'attack').map(v => v.name), ['B', 'C']);
  assert.deepEqual(targetList(r, a, 'swap'), []);
});
test('existing steal, swap, lose, and non-stacking shield keep their behavior', () => {
  const a = player('A', 1000), b = player('B', 500), c = player('C', 100), r = room(a, b, c);
  assert.equal(runEvent(r, c, 'steal').victim, 'B');
  assert.equal(c.score, 150);
  assert.equal(b.score, 450);
  assert.equal(c.stolen, 50);
  runEvent(r, c, 'swap', a);
  assert.equal(c.score, 1000);
  assert.equal(a.score, 150);
  runEvent(r, c, 'shield'); runEvent(r, c, 'shield');
  assert.equal(c.shield, true);
  assert.equal(runEvent(r, a, 'swap', c).kind, 'blocked');
  assert.equal(c.shield, false);
  c.shield = true;
  runEvent(r, c, 'lose');
  assert.equal(c.score, 900);
  assert.equal(c.shield, true);
});
test('attack without opponents grants a shield; leader still receives score rewards', () => {
  const p = player('A', 100);
  assert.equal(runEvent(room(p), p, 'attack').kind, 'shield');
  assert.equal(runEvent(room(p), p, 'double').kind, 'double');
  assert.equal(p.score, 200);
});
test('half removes rounded 50% of current score, bypasses and preserves shield', () => {
  for (const [initial, expected] of [[1000, 500], [125, 62], [124, 62], [1, 0], [0, 0]]) {
    for (const shield of [false, true]) {
      const p = player('A', initial), opponent = player('B', 2000);
      p.shield = shield;
      const event = runEvent(room(p, opponent), p, 'half');
      assert.equal(p.score, expected);
      assert.equal(event.amt, initial - expected);
      assert.equal(event.kind, 'half');
      assert.match(event.text, /50%/);
      assert.equal(p.shield, shield);
      assert.equal(opponent.score, 2000);
    }
  }
});
test('each chest draw contains one of two penalties and two distinct rewards from all six', () => {
  const seen = new Set(), penalties = new Set();
  for (let i = 0; i < 300; i++) {
    const choices = chestChoices();
    assert.equal(choices.length, 3);
    assert.equal(new Set(choices).size, 3);
    const bad = choices.filter(v => PENALTIES.includes(v));
    assert.equal(bad.length, 1);
    penalties.add(bad[0]);
    choices.filter(v => !PENALTIES.includes(v)).forEach(v => { assert.ok(REWARDS.includes(v)); seen.add(v); });
  }
  assert.deepEqual([...seen].sort(), [...REWARDS].sort());
  assert.deepEqual([...penalties].sort(), [...PENALTIES].sort());
});
