import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import phraseCatalog from './data/phrases.json';
import { AccountProvider, useAccount } from './account/AccountProvider.jsx';
import { AccountBar, AccountGate } from './account/AccountUI.jsx';
const WebcamPanel = lazy(() => import('./recognition/WebcamPanel.jsx'));

// Keep the full catalogue and its videos; hide reading activities in this demo.
const phrases = phraseCatalog.filter((phrase) => !phrase.sequence.includes('read'));

const categories = [...new Set(phrases.map((phrase) => phrase.category))];
const assetUrl = (path) => `${import.meta.env.BASE_URL}${path}`;

function PlayIcon() {
  return (
    <svg viewBox="0 0 20 20" width="19" height="19" aria-hidden="true">
      <path d="M6 3.5 16 10 6 16.5Z" fill="currentColor" />
    </svg>
  );
}

export default function App() {
  return <AccountProvider><AccountGate><Classroom /></AccountGate></AccountProvider>;
}

function Classroom() {
  const { account } = useAccount();
  const [page, setPage] = useState('watch');
  const [selectedId, setSelectedId] = useState(phrases[0].id);
  const [speed, setSpeed] = useState(1);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const videoRef = useRef(null);
  const selected = phrases.find((phrase) => phrase.id === selectedId) ?? phrases[0];

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = speed;
  }, [selectedId, speed]);

  function choosePhrase(event) {
    const next = phrases.find((phrase) => phrase.id === event.target.value);
    if (!next) return;
    videoRef.current?.pause();
    setError('');
    setStatus('loading');
    setSelectedId(next.id);
  }

  async function playPhrase() {
    const video = videoRef.current;
    if (!video) return;
    setError('');
    if (video.error) video.load();
    video.currentTime = 0;
    video.playbackRate = speed;
    try {
      await video.play();
    } catch (reason) {
      // Changing the selected phrase can cancel an earlier play request.
      if (video !== videoRef.current || reason.name === 'AbortError') return;
      setStatus('error');
      setError(reason.name === 'NotAllowedError'
        ? 'Press play in the video player to start the animation.'
        : 'This animation could not be played. Try again or choose another phrase.');
    }
  }

  const isPlaying = status === 'playing';
  const buttonLabel = status === 'ended' ? 'Replay animation' : 'Play animation';

  return (
    <main className="classroom">
      <AccountBar />
      <header className="classroom__header">
        <h1>{page === 'watch' ? 'Choose a short message' : 'Your turn to sign'}</h1>
        <span className="language-tag">ASL</span>
      </header>

      <nav className="page-modes" aria-label="Choose an activity">
        <button type="button" aria-pressed={page === 'watch'} onClick={() => setPage('watch')}>Watch animations</button>
        <button type="button" aria-pressed={page === 'recognize'} onClick={() => { videoRef.current?.pause(); setPage('recognize'); }}>Recognize a sign</button>
      </nav>

      {page === 'recognize' ? <Suspense fallback={<p role="status">Loading recognition…</p>}><WebcamPanel key={`${account.user.id}:${account.epoch}`} /></Suspense> : <div className="workspace">
        <section className="message-panel" aria-labelledby="message-label">
          <div className="message-panel__top">
            <label id="message-label" htmlFor="phrase-select">Message</label>
            <span className="message-count">{phrases.length} examples</span>
          </div>

          <div className="select-wrap">
            <select id="phrase-select" value={selected.id} onChange={choosePhrase}>
              {categories.map((category) => (
                <optgroup key={category} label={category}>
                  {phrases.filter((phrase) => phrase.category === category).map((phrase) => (
                    <option key={phrase.id} value={phrase.id}>{phrase.text}</option>
                  ))}
                </optgroup>
              ))}
            </select>
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m6 8 4 4 4-4" /></svg>
          </div>

          <div className="message-card">
            <span className="message-card__category">{selected.category}</span>
            <p className="message-card__text">{selected.text}</p>
            <p className="message-card__context">{selected.context}</p>
          </div>

          <button type="button" className="play-button" onClick={playPhrase}>
            <PlayIcon />
            {buttonLabel}
          </button>

          <div className="speed-setting">
            <label htmlFor="speed-select">Playback speed</label>
            <select id="speed-select" value={speed} onChange={(event) => {
              const next = Number(event.target.value);
              if ([0.75, 1].includes(next)) setSpeed(next);
            }}>
              <option value={0.75}>Slow · 0.75×</option>
              <option value={1}>Normal · 1×</option>
            </select>
          </div>
        </section>

        <section className="video-panel" aria-label="Sign language animation">
          <div className="video-panel__top">
            <span className="video-status" aria-live="polite">
              <span className={`status-dot${isPlaying ? ' status-dot--playing' : ''}`} aria-hidden="true" />
              {isPlaying ? 'Playing' : status === 'loading' ? 'Loading' : status === 'error' ? 'Playback unavailable' : 'Ready to play'}
            </span>
            <span className="video-duration">{Math.round(selected.duration)} sec</span>
          </div>

          <video
            key={selected.id}
            ref={videoRef}
            src={assetUrl(selected.video)}
            poster={assetUrl('poster.png')}
            aria-label={`ASL animation: ${selected.text}`}
            controls
            playsInline
            preload="metadata"
            onLoadedMetadata={() => {
              if (videoRef.current) videoRef.current.playbackRate = speed;
              setStatus('ready');
            }}
            onPlay={() => setStatus('playing')}
            onPlaying={() => setStatus('playing')}
            onPause={() => setStatus((current) => current === 'ended' || current === 'error' ? current : 'paused')}
            onEnded={() => setStatus('ended')}
            onError={() => {
              setStatus('error');
              setError('This animation is unavailable. Try again or choose another phrase.');
            }}
          >
            Your browser does not support video playback.
          </video>

          {error && <p className="playback-error" role="alert">{error}</p>}
          <p className="video-caption">{selected.text}</p>
        </section>
      </div>}

      <p className="prototype-note">American Sign Language · Classroom prototype</p>
    </main>
  );
}
