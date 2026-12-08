import { useCallback, useEffect, useRef, useState } from 'react';
import { createSpeaker } from './speech.js';

export function useSpeechOutput(automatic, onAutomaticChange) {
  const [available, setAvailable] = useState(false);
  const [state, setState] = useState({ status: 'idle', message: '' });
  const speaker = useRef(null);
  const automaticRef = useRef(automatic);
  automaticRef.current = automatic;
  const changeRef = useRef(onAutomaticChange);
  changeRef.current = onAutomaticChange;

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
    changeRef.current(enabled);
    if (!enabled) speaker.current?.stop();
  }, []);

  return { automatic, changeAutomatic, available, state, stop, play, speakMatch };
}
