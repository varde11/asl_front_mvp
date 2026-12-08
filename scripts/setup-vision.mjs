import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, copyFile, writeFile, rename, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const visionRoot = path.join(root, 'public/vision');
const source = path.join(root, 'node_modules/@mediapipe/tasks-vision');
const pkg = JSON.parse(await readFile(path.join(source, 'package.json'), 'utf8'));
if (pkg.version !== '0.10.32') throw new Error('Expected @mediapipe/tasks-vision 0.10.32. Run npm install with the supplied lockfile.');
await mkdir(path.join(visionRoot, 'wasm'), { recursive: true });
await mkdir(path.join(visionRoot, 'models'), { recursive: true });
for (const name of await readdir(path.join(source, 'wasm'))) {
  if (name.endsWith('.js') || name.endsWith('.wasm')) await copyFile(path.join(source, 'wasm', name), path.join(visionRoot, 'wasm', name));
}
const models = [
  ['hand', 'hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task', 'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1'],
  ['pose', 'pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task', '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a'],
];
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
for (const [name, suffix, expected] of models) {
  const file = path.join(visionRoot, 'models', `${name}.task`);
  const existing = await readFile(file).catch(() => null);
  if (existing && hash(existing) === expected) continue;
  console.log(`Downloading the ${name} landmark model (first setup only)…`);
  const response = await fetch(`https://storage.googleapis.com/mediapipe-models/${suffix}`, { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`Model download failed: HTTP ${response.status}. Check your network and run npm run setup:vision again.`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (hash(bytes) !== expected) throw new Error(`The ${name} model checksum does not match. The file was not installed.`);
  const temporary = `${file}.${process.pid}.part`;
  try { await writeFile(temporary, bytes); await rename(temporary, file); }
  finally { await rm(temporary, { force: true }); }
}
console.log('Local MediaPipe models and WebAssembly files are ready.');
