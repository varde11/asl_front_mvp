import { extractFrame } from './features.js';

export async function createTracker(baseUrl, signal) {
  const { FilesetResolver, HandLandmarker, PoseLandmarker } = await import('@mediapipe/tasks-vision');
  const base = new URL(baseUrl, window.location.href).href;
  const bytes = async (name) => {
    const response = await fetch(`${base}vision/models/${name}.task`, { signal });
    if (!response.ok) throw new Error('Model files are missing. Run npm run setup:vision, then restart the app.');
    return new Uint8Array(await response.arrayBuffer());
  };
  const [files, handBytes, poseBytes] = await Promise.all([
    FilesetResolver.forVisionTasks(`${base}vision/wasm`), bytes('hand'), bytes('pose'),
  ]);
  let hands, pose;
  try {
    signal.throwIfAborted();
    hands = await HandLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetBuffer: handBytes, delegate: 'CPU' }, runningMode: 'VIDEO', numHands: 2,
      minHandDetectionConfidence: 0.5, minHandPresenceConfidence: 0.5, minTrackingConfidence: 0.5,
    });
    signal.throwIfAborted();
    pose = await PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetBuffer: poseBytes, delegate: 'CPU' }, runningMode: 'VIDEO', numPoses: 1,
      minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
    });
    signal.throwIfAborted();
  } catch (error) {
    hands?.close(); pose?.close(); throw error;
  }
  return {
    detect(video, timestamp) {
      const hr = hands.detectForVideo(video, timestamp);
      const pr = pose.detectForVideo(video, timestamp);
      return { frame: extractFrame(hr, pr, video.videoWidth, video.videoHeight, timestamp), landmarks: hr.landmarks };
    },
    close() { hands.close(); pose.close(); },
  };
}

export function cameraError(error) {
  if (['NotAllowedError', 'PermissionDeniedError'].includes(error.name)) return 'Camera access was denied. Allow it in your browser settings, then try again.';
  if (error.name === 'NotFoundError') return 'No camera was found. Connect a webcam and try again.';
  if (error.name === 'NotReadableError') return 'The camera is busy. Close other camera apps and try again.';
  return error.message?.includes('Model files') ? error.message : 'Camera or tracking could not start. Check your connection, then try again in Chrome or Edge.';
}
