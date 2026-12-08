import { parseBank, serializeBank } from '../recognition/recognizer.js';
import { STORAGE_KEY } from '../recognition/config.js';

export const LEGACY_AUDIO_KEY = 'asl-speak-matches-v1';
const pendingKey = (id) => `asl-account-draft-v1:${id}`;

export function checkedData(value) {
  if (!value || typeof value.speakMatches !== 'boolean') throw new Error('Invalid saved account settings.');
  const calibration = value.calibration === null ? null
    : JSON.parse(serializeBank(parseBank(JSON.stringify(value.calibration))));
  return { calibration, speakMatches: value.speakMatches };
}

export function sameData(left, right) { return JSON.stringify(left) === JSON.stringify(right); }

export function readPending(id) {
  try {
    const value = JSON.parse(localStorage.getItem(pendingKey(id)));
    if (!value || !Number.isSafeInteger(value.baseRevision) || value.baseRevision < 0) return null;
    return { ...value, data: checkedData(value.data) };
  } catch { return null; }
}

export function writePending(id, revision, data, legacySource = null) {
  try {
    localStorage.setItem(pendingKey(id), JSON.stringify({ baseRevision: revision, data, legacySource }));
    return true;
  } catch { return false; }
}

export function clearPending(id) {
  try { localStorage.removeItem(pendingKey(id)); } catch { /* The server copy remains authoritative. */ }
}

export function legacyExamples(userId) {
  try {
    if (localStorage.getItem(`asl-legacy-dismissed:${userId}`)) return null;
    const source = localStorage.getItem(STORAGE_KEY);
    if (!source) return null;
    const bank = parseBank(source);
    if (!Object.values(bank).some((samples) => samples.length)) return null;
    return { source, data: checkedData({ calibration: JSON.parse(source), speakMatches: localStorage.getItem(LEGACY_AUDIO_KEY) !== 'false' }) };
  } catch { return null; }
}

export function dismissLegacy(userId) {
  try { localStorage.setItem(`asl-legacy-dismissed:${userId}`, '1'); } catch { /* Dismissed in memory. */ }
}

export function finishLegacy(source) {
  try {
    if (source && localStorage.getItem(STORAGE_KEY) === source) {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(LEGACY_AUDIO_KEY);
    }
  } catch { /* Never delete the old copy before a successful server save. */ }
}
