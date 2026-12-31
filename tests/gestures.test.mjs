import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, createReader } from '../gestures/classifier.js';
import { example } from '../gestures/examples.js';
import { describeHand } from '../hands.js';

for (const name of ['张掌', '握拳', '单指', '双指', '捏合']) {
  test(name + ' is recognized on both hands at different video aspect ratios', () => {
    const points = example(name);
    assert.equal(points.length, 21);
    for (const ratio of [1, 4 / 3, 16 / 9, 9 / 16]) {
      for (const sign of [1, -1]) {
        const scene = points.map(({ x, y, z }) => ({
          x: 0.5 + (sign * (x - 0.5) * 0.52) / ratio,
          y: 0.1 + y * 0.52,
          z,
        }));
        const reading = classify(scene, ratio);
        assert.equal(reading.kind, name);
        assert.equal(reading.open.length, 4);
        assert(reading.open.every((v) => v >= 0 && v <= 1));
        assert.equal(reading.openness, describeHand(scene, ratio).openness);
      }
    }
  });
}
test('Stardust still maps open hands, closed fists and pointing to the correct controls', () => {
  assert(describeHand(example('张掌'), 1).spread > 0);
  assert(describeHand(example('握拳'), 1).pull > 0);
  assert(describeHand(example('单指'), 1).pointing);
});
test('Three consecutive matching results must span at least 100 ms', () => {
  const reader = createReader();
  const read = (time, name = '握拳') => reader.read(example(name), 1, time).stable;
  assert.equal(read(0), '');
  assert.equal(read(35), '');
  assert.equal(read(70), '');
  assert.equal(read(100), '握拳');
  assert.equal(read(160, '张掌'), '');
  assert.equal(read(220), '');
  assert.equal(read(330), '');
  assert.equal(read(380), '握拳');
  assert.equal(read(900), '');
  reader.clear();
  assert.equal(read(960), '');
  assert.equal(read(1020), '');
  assert.equal(read(1080), '握拳');
});
