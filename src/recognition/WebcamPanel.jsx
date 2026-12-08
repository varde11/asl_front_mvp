import { useEffect, useMemo, useRef, useState } from 'react';
import { SIGNS, MIN_EXAMPLES, MAX_EXAMPLES, CAPTURE_MS, COUNTDOWN_MS, STORAGE_KEY } from './config.js';
import { prepareClip } from './features.js';
import { buildModel, checkExample, emptyBank, parseBank, recognize, serializeBank } from './recognizer.js';
import { cameraError, createTracker } from './tracker.js';
import { useSpeechOutput } from './useSpeechOutput.js';
import './WebcamPanel.scss';

function loadSaved() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return { bank: saved ? parseBank(saved) : emptyBank(), warning: '' };
  } catch {
    return { bank: emptyBank(), warning: 'Saved examples could not be loaded. Set up a new calibration or import your backup.' };
  }
}

const connections = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12], [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [0, 17]];

export default function WebcamPanel() {
  const speech = useSpeechOutput();
  const [initial] = useState(loadSaved);
  const [bank, setBank] = useState(initial.bank);
  const [warning, setWarning] = useState(initial.warning);
  const [mode, setMode] = useState(() => buildModel(initial.bank) ? 'recognize' : 'setup');
  const [selectedId, setSelectedId] = useState('hello');
  const [camera, setCamera] = useState('off');
  const [tracking, setTracking] = useState('Keep your face, shoulders and hand visible.');
  const [capture, setCapture] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const videoRef = useRef(null), canvasRef = useRef(null), exampleRef = useRef(null), importRef = useRef(null);
  const runtime = useRef({ generation: 0, frameId: 0, stream: null, tracker: null, controller: null, capture: null });
  const latest = useRef({ bank, mode, selectedId });
  latest.current = { bank, mode, selectedId };
  const model = useMemo(() => buildModel(bank), [bank]);
  const selected = SIGNS.find((s) => s.id === selectedId);
  const total = SIGNS.reduce((sum, s) => sum + bank[s.id].length, 0);
  const busy = Boolean(capture);

  function release() {
    speech.stop();
    const r = runtime.current;
    r.generation++;
    cancelAnimationFrame(r.frameId);
    r.controller?.abort();
    r.stream?.getTracks().forEach((track) => { track.onended = null; track.stop(); });
    r.tracker?.close();
    r.stream = null; r.tracker = null; r.capture = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    const canvas = canvasRef.current;
    canvas?.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
  }

  function stopCamera() {
    release(); setCamera('off'); setCapture(null);
    setTracking('Camera is off.');
  }

  useEffect(() => {
    const hide = () => { if (document.hidden) stopCamera(); };
    document.addEventListener('visibilitychange', hide);
    return () => { document.removeEventListener('visibilitychange', hide); release(); };
  }, []);

  function saveBank(next) {
    setBank(next);
    try { localStorage.setItem(STORAGE_KEY, serializeBank(next)); setWarning(''); }
    catch { setWarning('These examples are available for this session only. Export them before closing the page.'); }
  }

  function finishCapture(recording) {
    runtime.current.capture = null;
    setCapture(null);
    const clip = prepareClip(recording.frames);
    if (clip.error) { setResult({ kind: 'unknown', message: clip.error }); return; }
    const currentBank = latest.current.bank;
    if (recording.mode === 'setup') {
      const problem = checkExample(clip.sequence, recording.id, currentBank);
      if (problem) { setResult({ kind: 'unknown', message: problem }); return; }
      const next = { ...currentBank, [recording.id]: [...currentBank[recording.id], clip.sequence] };
      saveBank(next);
      const word = SIGNS.find((s) => s.id === recording.id);
      setResult({ kind: 'saved', message: `Example ${next[recording.id].length} saved for “${word.label}”.` });
      if (next[recording.id].length === MIN_EXAMPLES) {
        const remaining = SIGNS.find((s) => next[s.id].length < MIN_EXAMPLES);
        if (remaining) setSelectedId(remaining.id);
        else { setMode('recognize'); setResult({ kind: 'saved', message: 'Calibration saved. Now try a new repetition of any of the three signs.' }); }
      }
    } else {
      // The selected setup word is deliberately NOT passed to recognition.
      const prediction = recognize(clip.sequence, buildModel(currentBank));
      if (prediction.accepted) {
        const word = SIGNS.find((s) => s.id === prediction.id);
        setResult({ kind: 'match', word: word.label, message: 'Matched to your saved examples.' });
        speech.speakMatch(word.label);
      } else {
        setResult({ kind: 'unknown', message: prediction.reason === 'ambiguous'
          ? 'The movement is too similar to more than one word. Try one clear sign.'
          : 'No close match. Try Hello, Please or Thank you, or add better examples in calibration.' });
      }
    }
  }

  async function startCamera() {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setError('Open this app on localhost or an HTTPS address to use the webcam.'); return;
    }
    release();
    const r = runtime.current, generation = r.generation;
    r.controller = new AbortController();
    const signal = r.controller.signal;
    setCamera('starting'); setError(''); setResult(null);
    setTracking('Allow camera access to continue.');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 } } });
      if (r.generation !== generation) { stream.getTracks().forEach((t) => t.stop()); return; }
      r.stream = stream;
      stream.getVideoTracks().forEach((track) => { track.onended = stopCamera; });
      const video = videoRef.current;
      video.srcObject = stream;
      await video.play();
      if (r.generation !== generation) return;
      setTracking('Loading hand and body tracking…');
      const tracker = await createTracker(import.meta.env.BASE_URL, signal);
      if (r.generation !== generation) { tracker.close(); return; }
      r.tracker = tracker; setCamera('ready');
      let previous = -Infinity, lastVideoTime = -1, lastStatusAt = 0;
      const tick = (now) => {
        if (r.generation !== generation) return;
        try {
          if (video.readyState >= 2 && now - previous >= 75 && video.currentTime !== lastVideoTime) {
            previous = now; lastVideoTime = video.currentTime;
            const { frame, landmarks } = tracker.detect(video, now);
            const canvas = canvasRef.current;
            canvas.width = video.videoWidth; canvas.height = video.videoHeight;
            const ctx = canvas.getContext('2d');
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.strokeStyle = '#ffcb85'; ctx.lineWidth = Math.max(1.5, canvas.width / 360);
            for (const hand of landmarks) {
              for (const line of connections) {
                ctx.beginPath();
                line.forEach((index, i) => { const p = hand[index]; ctx[i ? 'lineTo' : 'moveTo'](p.x * canvas.width, p.y * canvas.height); });
                ctx.stroke();
              }
            }
            const rec = r.capture;
            if (rec) {
              const elapsed = now - rec.started;
              if (elapsed >= COUNTDOWN_MS + CAPTURE_MS) finishCapture(rec);
              else {
                if (elapsed >= COUNTDOWN_MS) rec.frames.push(frame);
                const stage = elapsed < COUNTDOWN_MS ? 'countdown' : 'recording';
                const remaining = Math.ceil((stage === 'countdown' ? COUNTDOWN_MS - elapsed : COUNTDOWN_MS + CAPTURE_MS - elapsed) / 1000);
                setCapture((old) => old?.stage === stage && old?.remaining === remaining ? old : { stage, remaining });
              }
            }
            if (now - lastStatusAt > 450) {
              setTracking(!frame.body ? 'Move back until your face and shoulders are visible.'
                : frame.hands.some(Boolean) ? 'Hand visible · Ready for one sign' : 'Raise your signing hand into the frame.');
              lastStatusAt = now;
            }
          }
          // Also finish a timed capture if the video stops delivering frames.
          if (r.capture && now - r.capture.started > COUNTDOWN_MS + CAPTURE_MS + 800) finishCapture(r.capture);
          r.frameId = requestAnimationFrame(tick);
        } catch {
          stopCamera(); setError('Tracking stopped unexpectedly. Restart the camera and try again.');
        }
      };
      r.frameId = requestAnimationFrame(tick);
    } catch (reason) {
      if (r.generation !== generation) return;
      stopCamera();
      if (reason.name !== 'AbortError') setError(cameraError(reason));
    }
  }

  function startCapture() {
    if (camera !== 'ready' || runtime.current.capture || (mode === 'recognize' && !model)) return;
    speech.stop();
    exampleRef.current?.pause();
    runtime.current.capture = { mode, id: selectedId, started: performance.now(), frames: [] };
    setCapture({ stage: 'countdown', remaining: 2 }); setResult(null); setError('');
  }

  function cancelCapture() { runtime.current.capture = null; setCapture(null); }

  function clearResult() { speech.stop(); setResult(null); }

  function exportExamples() {
    const url = URL.createObjectURL(new Blob([serializeBank(bank)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'asl-personal-calibration.json';
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function importExamples(event) {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file) return;
    speech.stop();
    try {
      if (file.size > 1500000) throw new Error('Calibration file is too large.');
      const next = parseBank(await file.text());
      saveBank(next); setMode(buildModel(next) ? 'recognize' : 'setup');
      setResult({ kind: 'saved', message: 'Calibration imported. Use examples from the person in front of this camera.' });
      setError('');
    } catch (reason) { setError(reason.message || 'This file could not be imported.'); }
  }

  return (
    <div className="recognition">
      <div className="recognition__intro">
        <p>One sign at a time. <strong>Hello · Please · Thank you</strong></p>
        <span className="recognition__badge">Personal calibration</span>
      </div>
      <div className="recognition__layout">
        <section className="camera-panel" aria-label="Webcam recognition">
          <div className="camera-panel__top"><span><i className={`camera-dot ${camera === 'ready' ? 'camera-dot--on' : ''}`} />{camera === 'ready' ? 'Camera on' : camera === 'starting' ? 'Starting…' : 'Camera off'}</span><span>No video uploaded</span></div>
          <div className="camera-view">
            <video ref={videoRef} muted playsInline aria-label="Your mirrored webcam preview" />
            <canvas ref={canvasRef} aria-hidden="true" />
            {camera === 'off' && <div className="camera-placeholder"><svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><rect x="3" y="6" width="13" height="12" rx="3" /><path d="m16 10 5-3v10l-5-3" /></svg><p>Your turn to sign</p><span>Face, shoulders and hands in view</span></div>}
            {capture && <div className={`capture-overlay capture-overlay--${capture.stage}`} aria-live="polite"><strong>{capture.stage === 'countdown' ? capture.remaining : 'Sign now'}</strong><span>{capture.stage === 'countdown' ? 'Get ready' : `${capture.remaining}s remaining`}</span></div>}
          </div>
          <p className="tracking-message" aria-live="polite">{tracking}</p>
          <div className="camera-actions">
            {camera === 'off' ? <button className="play-button" type="button" onClick={startCamera}>Enable camera</button>
              : <><button className="secondary-button" type="button" onClick={stopCamera}>{camera === 'starting' ? 'Cancel' : 'Stop camera'}</button>
                <button className="play-button" type="button" onClick={busy ? cancelCapture : startCapture}
                  disabled={camera !== 'ready' || (!busy && (mode === 'recognize' ? !model : bank[selectedId].length >= MAX_EXAMPLES))}>
                  {busy ? 'Cancel recording' : mode === 'setup' ? `Record “${selected.label}”` : 'Recognize a sign'}
                </button></>}
          </div>
          {error && <p className="recognition-error" role="alert">{error}</p>}
          {mode === 'recognize' && <div className="speech-setting">
            <label><input type="checkbox" checked={speech.automatic} disabled={!speech.available} onChange={(event) => speech.changeAutomatic(event.target.checked)} />Speak matches</label>
            <span>{speech.available ? 'English audio · one playback per match' : 'Audio unavailable in this browser'}</span>
          </div>}
          <div className={`recognition-result recognition-result--${result?.kind ?? 'idle'}`} role="status" aria-live="polite">
            <span className="recognition-result__label">{result?.kind === 'match' ? 'Possible match' : result?.kind === 'saved' ? 'Calibration' : result?.kind === 'unknown' ? 'Sign not recognized' : 'Result'}</span>
            {result?.word && <strong>{result.word}</strong>}
            <p>{result?.message ?? (mode === 'setup' ? 'Save five examples of each sign to get started.' : 'Record a new sign to see the word here.')}</p>
            {result?.kind === 'match' && <div className="speech-result">
              <button type="button" className="secondary-button" disabled={!speech.available}
                onClick={() => ['pending', 'speaking'].includes(speech.state.status) ? speech.stop() : speech.play(result.word)}>
                {['pending', 'speaking'].includes(speech.state.status) ? 'Stop audio' : 'Play audio'}
              </button>
              {speech.state.message && <span className={speech.state.status === 'error' ? 'speech-result__error' : ''}>{speech.state.message}</span>}
            </div>}
          </div>
        </section>
        <aside className="calibration-panel" aria-label="Calibration and examples">
          <div className="recognition-switch" aria-label="Recognition mode">
            <button type="button" aria-pressed={mode === 'setup'} disabled={busy} onClick={() => { setMode('setup'); clearResult(); }}>1. Calibrate</button>
            <button type="button" aria-pressed={mode === 'recognize'} disabled={busy || !model} onClick={() => { setMode('recognize'); clearResult(); }}>2. Try a sign</button>
          </div>
          {mode === 'setup' ? <>
            <h2>Teach it your movements</h2>
            <p className="calibration-help">Watch the example, then record five separate repetitions. Use the same hand and a natural pace.</p>
            <div className="sign-choices">
              {SIGNS.map((sign) => <button key={sign.id} type="button" disabled={busy} aria-pressed={selectedId === sign.id} onClick={() => { setSelectedId(sign.id); clearResult(); }}>
                <span>{sign.label}</span><span>{bank[sign.id].length >= MIN_EXAMPLES ? `${bank[sign.id].length} saved ✓` : `${bank[sign.id].length}/${MIN_EXAMPLES}`}</span>
              </button>)}
            </div>
            <div className="reference-example">
              <video key={selected.id} ref={exampleRef} src={`${import.meta.env.BASE_URL}${selected.video}`} poster={`${import.meta.env.BASE_URL}recognition-examples/${selected.id}.webp`} controls playsInline preload="metadata" aria-label={`Animation example: ${selected.label}`} />
              <span>{selected.label} · Current mascot example</span>
            </div>
            <p className="capture-tip">After the countdown, sign once, then relax. Keep your hand visible throughout the movement.</p>
            <button type="button" className="text-button" disabled={busy || bank[selectedId].length === 0} onClick={() => { saveBank({ ...bank, [selectedId]: bank[selectedId].slice(0, -1) }); setResult(null); }}>Undo last “{selected.label}” example</button>
          </> : <>
            <h2>Try one of your three signs</h2>
            <p className="calibration-help">Use a new repetition. You do not need to select the word before signing.</p>
            <ul className="ready-signs">{SIGNS.map((s) => <li key={s.id}><span>{s.label}</span><span>{bank[s.id].length} examples</span></li>)}</ul>
            <div className="practice-tip"><strong>New person at the camera?</strong><p>Export your calibration, then create their own examples. Recognition is adapted to the person who recorded them.</p></div>
          </>}
          <details className="calibration-files">
            <summary>Manage saved examples</summary>
            <p>Movement coordinates are saved in this browser. Camera video is neither saved nor uploaded.</p>
            <div className="file-actions"><button className="secondary-button" type="button" disabled={busy || !total} onClick={exportExamples}>Export</button><button className="secondary-button" type="button" disabled={busy} onClick={() => importRef.current?.click()}>Import</button></div>
            <input ref={importRef} className="visually-hidden" tabIndex={-1} aria-label="Import calibration JSON" type="file" accept=".json,application/json" onChange={importExamples} />
            {confirmClear ? <div className="clear-confirm"><p>Remove all {total} saved examples from this browser?</p><button className="text-button" type="button" disabled={busy} onClick={() => { saveBank(emptyBank()); setMode('setup'); setSelectedId('hello'); clearResult(); setConfirmClear(false); }}>Yes, clear examples</button><button className="text-button" type="button" onClick={() => setConfirmClear(false)}>Keep them</button></div>
              : <button className="text-button" type="button" disabled={busy || !total} onClick={() => setConfirmClear(true)}>Clear calibration</button>}
          </details>
          {warning && <p className="recognition-warning" role="status">{warning}</p>}
        </aside>
      </div>
      <p className="recognition-limit">Experimental recognition of three isolated ASL signs. A match does not certify that the sign was performed correctly.</p>
    </div>
  );
}
