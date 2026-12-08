import { FEATURE_VERSION, MIN_EXAMPLES, MAX_EXAMPLES, SIGNS } from './config.js';
import { isSequence } from './features.js';

export function emptyBank() { return Object.fromEntries(SIGNS.map(({ id }) => [id, []])); }
const quantile = (values, q) => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) * q)];
const curls = new WeakMap();
const models = new WeakMap();

function extensions(frame) {
  if (curls.has(frame)) return curls.get(frame);
  const p = (i) => i === 0 ? [0, 0, 0] : frame.slice(2 + (i - 1) * 3, 5 + (i - 1) * 3);
  const length = (u, v) => Math.hypot(u[0] - v[0], u[1] - v[1], u[2] - v[2]);
  const values = [1, 5, 9, 13, 17].map((root) => {
    const points = [root, root + 1, root + 2, root + 3].map(p);
    const chain = points.slice(1).reduce((sum, point, i) => sum + length(point, points[i]), 0);
    return length(points[0], points[3]) / Math.max(chain, 1e-5);
  });
  curls.set(frame, values);
  return values;
}

function frameDistance(a, b) {
  const location = Math.hypot(a[0] - b[0], a[1] - b[1]);
  let shape = 0;
  for (let k = 2; k < a.length; k++) {
    const w = (k - 2) % 3 === 2 ? 0.5 : 1; // relative depth is noisier than x/y
    shape += w * (a[k] - b[k]) ** 2;
  }
  // Finger extension is rotation-invariant and prevents a closed fist near
  // the head from matching an open hand solely because of its location.
  const ea = extensions(a), eb = extensions(b);
  const fingers = Math.sqrt(ea.reduce((sum, v, i) => sum + (v - eb[i]) ** 2, 0) / 5);
  return 0.50 * location + 0.30 * Math.sqrt(shape / 50) + 0.65 * fingers;
}

// Banded dynamic time warping compares the complete ordered movement.
// A distance is a similarity measure, NOT a calibrated probability.
export function sequenceDistance(a, b) {
  const m = a.length, n = b.length;
  let previous = new Float64Array(n + 1).fill(Infinity);
  previous[0] = 0;
  const band = Math.max(8, Math.abs(m - n));
  for (let i = 1; i <= m; i++) {
    const current = new Float64Array(n + 1).fill(Infinity);
    for (let j = Math.max(1, i - band); j <= Math.min(n, i + band); j++) {
      current[j] = frameDistance(a[i - 1], b[j - 1]) + Math.min(previous[j], current[j - 1], previous[j - 1]);
    }
    previous = current;
  }
  return previous[n] / Math.max(m, n);
}

export function buildModel(bank) {
  if (models.has(bank)) return models.get(bank);
  if (!SIGNS.every(({ id }) => (bank[id]?.length ?? 0) >= MIN_EXAMPLES)) return null;
  const classes = SIGNS.map(({ id }) => {
    const examples = bank[id];
    const intra = examples.map((a, i) => Math.min(...examples.filter((_, j) => i !== j).map((b) => sequenceDistance(a, b))));
    const radius = Math.max(0.10, Math.min(0.32, quantile(intra, 0.8) * 1.65 + 0.025));
    return { id, examples, radius };
  });
  const model = { classes };
  models.set(bank, model);
  return model;
}

export function recognize(sequence, model) {
  if (!model || !isSequence(sequence)) return { accepted: false, reason: 'setup' };
  const ranked = model.classes.map(({ id, examples, radius }) => {
    const distances = examples.map((e) => sequenceDistance(sequence, e)).sort((a, b) => a - b);
    return { id, distance: distances[0] * 0.75 + distances[1] * 0.25, radius };
  }).sort((a, b) => a.distance - b.distance);
  const [best, second] = ranked;
  const margin = (second.distance - best.distance) / Math.max(second.distance, 1e-6);
  if (best.distance > best.radius) return { accepted: false, reason: 'unfamiliar', ranked };
  if (margin < 0.18) return { accepted: false, reason: 'ambiguous', ranked };
  return { accepted: true, id: best.id, distance: best.distance, margin, ranked };
}

export function checkExample(sequence, id, bank) {
  if (!SIGNS.some((s) => s.id === id) || !isSequence(sequence)) return 'Invalid example.';
  if (bank[id].length >= MAX_EXAMPLES) return 'This sign already has eight examples. Remove one to replace it.';
  const own = bank[id].map((s) => sequenceDistance(s, sequence));
  if (own.some((d) => d < 0.0001)) return 'This exact example is already saved. Record a new repetition.';
  const other = SIGNS.filter((s) => s.id !== id).flatMap((s) => bank[s.id].map((e) => sequenceDistance(e, sequence)));
  if (own.length >= 2 && other.length && Math.min(...other) + 0.04 < Math.min(...own)) {
    return 'This recording resembles another saved word more closely. Check the selected word and repeat.';
  }
  if (own.length >= 2 && Math.min(...own) > 0.55) return 'This example differs a lot from the previous ones. Check your framing and repeat.';
  return null;
}

export function serializeBank(bank) {
  return JSON.stringify({ schemaVersion: 1, featureVersion: FEATURE_VERSION, signs: bank });
}

export function parseBank(text) {
  if (typeof text !== 'string' || text.length > 1500000) throw new Error('Calibration file is too large.');
  const data = JSON.parse(text);
  if (data.schemaVersion !== 1 || data.featureVersion !== FEATURE_VERSION || !data.signs
    || Object.keys(data.signs).sort().join(',') !== SIGNS.map((s) => s.id).sort().join(',')) {
    throw new Error('This is not a compatible calibration file.');
  }
  const bank = emptyBank();
  for (const { id } of SIGNS) {
    const examples = data.signs[id];
    if (!Array.isArray(examples) || examples.length > MAX_EXAMPLES || !examples.every(isSequence)) {
      throw new Error('Invalid examples in calibration file.');
    }
    // Use known keys only, never merge arbitrary imported objects into state.
    bank[id] = examples;
  }
  return bank;
}
