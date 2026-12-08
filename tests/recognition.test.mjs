import test from 'node:test';
import assert from 'node:assert/strict';
import { SIGNS, FEATURE_VERSION } from '../src/recognition/config.js';
import { prepareClip, extractFrame } from '../src/recognition/features.js';
import { emptyBank, buildModel, checkExample, recognize, sequenceDistance, serializeBank, parseBank } from '../src/recognition/recognizer.js';

// Synthetic geometry for code invariants only. These fixtures are NOT ASL examples.
function sequence(group = 0, offset = 0, warp = 1) {
  return Array.from({ length: 32 }, (_, i) => {
    const t = (i / 31) ** warp;
    const features = [group * 0.9 + t * 0.3 + offset, 0.4 + Math.sin(t * Math.PI) * 0.16];
    for (let joint = 1; joint < 21; joint++) features.push((joint % 4) * .12, Math.floor(joint / 4) * .15, .02 * joint);
    return features;
  });
}
function bank() { return Object.fromEntries(SIGNS.map((s, i) => [s.id, Array.from({ length: 5 }, (_, j) => sequence(i, j * .008))])); }

test('requires examples for every supported word before recognition', () => {
  const b = emptyBank(); b.hello = bank().hello;
  assert.equal(buildModel(b), null);
  assert.equal(recognize(sequence(), null).accepted, false);
});

test('recognizes each cluster without receiving the selected setup word', () => {
  const model = buildModel(bank());
  SIGNS.forEach((s, i) => assert.equal(recognize(sequence(i, .013, 1.2), model).id, s.id));
});

test('rejects unfamiliar movements and overlapping labels', () => {
  assert.equal(recognize(sequence(5), buildModel(bank())).reason, 'unfamiliar');
  const b = bank(); b.please = b.hello;
  assert.equal(recognize(sequence(), buildModel(b)).reason, 'ambiguous');
});

test('time alignment tolerates moderate variation in pace', () => {
  assert.ok(sequenceDistance(sequence(), sequence(0, 0, 1.3)) < 0.04);
});

test('refuses an identical replay as another calibration example', () => {
  const b = bank();
  assert.match(checkExample(b.hello[0], 'hello', b), /already saved/);
});

test('rejects empty captures, missing body, lost tracking and still poses', () => {
  assert.ok(prepareClip([]).error);
  const frames = sequence().map((f, i) => ({ t: i * 75, body: true, hands: [null, f] }));
  assert.ok(prepareClip(frames).sequence);
  assert.match(prepareClip(frames.map((f) => ({ ...f, body: false }))).error, /face/);
  assert.match(prepareClip(frames.map((f, i) => ({ ...f, hands: i > 8 && i < 20 ? [null, null] : f.hands }))).error, /interrupted/);
  assert.match(prepareClip(frames.map((f) => ({ ...f, hands: [null, frames[0].hands[1]] }))).error, /No clear movement/);
});

test('normalizes image scale and translation before classification', () => {
  const pose = Array.from({ length: 33 }, () => ({ x: .5, y: .5, z: 0, visibility: 1 }));
  pose[0] = { x: .5, y: .2, z: 0, visibility: 1 };
  pose[11].x = .65; pose[12].x = .35;
  pose[15] = { x: .7, y: .35, z: 0, visibility: 1 };
  const hand = Array.from({ length: 21 }, (_, i) => ({ x: .7 + (i % 4) * .01, y: .35 - Math.floor(i / 4) * .018, z: .001 * i }));
  const frame = extractFrame({ landmarks: [hand] }, { landmarks: [pose] }, 640, 480, 0);
  const shifted = (p) => ({ ...p, x: p.x * .8 + .1, y: p.y * .8 + .05, z: p.z * .8 });
  const another = extractFrame({ landmarks: [hand.map(shifted)] }, { landmarks: [pose.map(shifted)] }, 640, 480, 0);
  assert.ok(frame.hands[0] && another.hands[0]);
  frame.hands[0].forEach((value, i) => assert.ok(Math.abs(value - another.hands[0][i]) < 1e-8));
});

test('calibration round trip preserves data and rejects malformed files', () => {
  const b = bank(); assert.deepEqual(parseBank(serializeBank(b)), b);
  assert.throws(() => parseBank('not json'));
  assert.throws(() => parseBank(JSON.stringify({ schemaVersion: 2, featureVersion: FEATURE_VERSION, signs: b })));
  assert.throws(() => parseBank(JSON.stringify({ schemaVersion: 1, featureVersion: FEATURE_VERSION, signs: { ...b, arbitrary: [] } })));
  b.hello[0][0][0] = Infinity;
  assert.throws(() => parseBank(serializeBank(b)));
  assert.throws(() => parseBank(' '.repeat(1500001)));
});
