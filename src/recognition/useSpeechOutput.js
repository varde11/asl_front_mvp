import { useCallback, useEffect, useRef, useState } from 'react';
import { createSpeaker } from './speech.js';

const PREFERENCE_KEY = 'asl-speak-matches-v1';

export function useSpeechOutput() {
  const [automatic, setAutomatic] = useState(() => {
    try { return localStorage.getItem(PREFERENCE_KEY) !== 'false'; } catch { return true; }
  });
  const [available, setAvailable] = useState(false);
  const [state, setState] = useState({ status: 'idle', message: '' });
  const speaker = useRef(null);
  const automaticRef = useRef(automatic);

  useEffect(() => {
    const instance = createSpeaker({ synth: window.speechSynthesis, Utterance: window.SpeechSynthesisUtterance, onState: setState });
    speaker.current = instance;
    setAvailable(instance.available);
    return () => { instance.dispose(); speaker.current = null; };
  }, []);

  const stop = useCallback(() => speaker.current?.stop(), []);
  const play = useCallback((word) => speaker.current?.speak(word), []);
  const speakMatch = useCallback((word) => { if (automaticRef.current) speaker.current?.speak(word); }, []);
  const changeAutomatic = useCallback((enabled) => {
    automaticRef.current = enabled;
    setAutomatic(enabled);
    if (!enabled) speaker.current?.stop();
    try { localStorage.setItem(PREFERENCE_KEY, String(enabled)); } catch { /* Keep this preference for the session. */ }
  }, []);

  return { automatic, changeAutomatic, available, state, stop, play, speakMatch };
}
