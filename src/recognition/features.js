import { FEATURE_SIZE, FRAME_COUNT } from './config.js';

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const point = (p, width, height) => [p.x * width, p.y * height, (p.z ?? 0) * width];
const finite = (values) => values.every(Number.isFinite);

// Analyze the original, unmirrored image. CSS mirrors the preview only.
// Pose wrists associate hands with anatomical sides, independently of array order.
export function extractFrame(handsResult, poseResult, width, height, t) {
  const pose = poseResult.landmarks?.[0];
  const result = { t, body: false, hands: [null, null] };
  if (!pose || ![0, 11, 12].every((i) => (pose[i].visibility ?? 1) >= 0.45)) return result;
  const left = point(pose[11], width, height);
  const right = point(pose[12], width, height);
  const nose = point(pose[0], width, height);
  const span = distance(left, right);
  if (!finite([...left, ...right, ...nose]) || span < width * 0.09) return result;
  result.body = true;
  const wrists = [point(pose[15], width, height), point(pose[16], width, height)];
  const hands = (handsResult.landmarks ?? []).slice(0, 2).map((hs) => hs.map((p) => point(p, width, height)));
  let sides = [];
  if (hands.length === 1) sides = [distance(hands[0][0], wrists[0]) < distance(hands[0][0], wrists[1]) ? 0 : 1];
  if (hands.length === 2) {
    sides = distance(hands[0][0], wrists[0]) + distance(hands[1][0], wrists[1])
      <= distance(hands[0][0], wrists[1]) + distance(hands[1][0], wrists[0]) ? [0, 1] : [1, 0];
  }
  hands.forEach((hand, h) => {
    const side = sides[h];
    if (hand.length !== 21 || !hand.every(finite) || distance(hand[0], wrists[side]) > span * 0.7) return;
    // Ignore resting hands below the upper torso. These three signs use one active hand.
    if (hand[0][1] > (left[1] + right[1]) / 2 + span * 0.85) return;
    const palm = [5, 9, 13, 17].reduce((sum, i) => sum + Math.hypot(...hand[i].map((v, k) => v - hand[0][k])), 0) / 4;
    if (palm < width * 0.012) return;
    // Canonical dominant side: reflect x for anatomical left, never reverse time.
    const mirror = side === 0 ? -1 : 1;
    const features = [(hand[0][0] - nose[0]) / span * mirror, (hand[0][1] - nose[1]) / span];
    for (let i = 1; i < 21; i++) {
      features.push((hand[i][0] - hand[0][0]) / palm * mirror,
        (hand[i][1] - hand[0][1]) / palm, (hand[i][2] - hand[0][2]) / palm);
    }
    if (features.every((v) => Number.isFinite(v) && Math.abs(v) <= 6)) result.hands[side] = features;
  });
  return result;
}

export function prepareClip(frames) {
  if (frames.length < 12) return { error: 'Too few frames. Try again with more light or close other camera apps.' };
  if (frames.filter((f) => f.body).length / frames.length < 0.65) {
    return { error: 'Keep your face, shoulders and signing hand in the frame.' };
  }
  const counts = [0, 1].map((side) => frames.filter((f) => f.hands[side]).length);
  const side = counts[0] > counts[1] ? 0 : 1;
  const good = frames.filter((f) => f.hands[side]);
  if (good.length < 6) return { error: 'Your signing hand was not visible long enough. Try again.' };
  const first = good[0].t;
  const last = good.at(-1).t;
  if (last - first < 400) return { error: 'The movement was too short to capture clearly. Repeat it slightly more slowly.' };
  const active = frames.filter((f) => f.t >= first && f.t <= last);
  const longestGap = Math.max(...good.slice(1).map((f, i) => f.t - good[i].t));
  if (good.length / active.length < 0.72 || longestGap > 450) {
    return { error: 'Tracking was interrupted. Keep the whole hand visible and try again.' };
  }
  const values = good.map((f) => f.hands[side]);
  const motion = Math.max(...values.map((v) => Math.hypot(v[0] - values[0][0], v[1] - values[0][1])));
  if (motion < 0.09) return { error: 'No clear movement detected. Perform the complete sign, not just a hand shape.' };
  const sequence = [];
  let j = 0;
  for (let i = 0; i < FRAME_COUNT; i++) {
    const t = first + i * (last - first) / (FRAME_COUNT - 1);
    while (j < good.length - 2 && good[j + 1].t < t) j++;
    const weight = Math.max(0, Math.min(1, (t - good[j].t) / Math.max(1, good[j + 1].t - good[j].t)));
    sequence.push(values[j].map((v, k) => Number((v * (1 - weight) + values[j + 1][k] * weight).toFixed(4))));
  }
  if (!isSequence(sequence)) return { error: 'Invalid tracking data. Please try again.' };
  return { sequence, duration: (last - first) / 1000, trackedFrames: good.length, side };
}

export function isSequence(sequence) {
  return Array.isArray(sequence) && sequence.length === FRAME_COUNT
    && sequence.every((f) => Array.isArray(f) && f.length === FEATURE_SIZE
      && f.every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 6));
}
