export function chooseEnglishVoice(voices) {
  const english = voices.filter((voice) => /^en(?:[-_]|$)/i.test(voice.lang ?? ''));
  return english.find((voice) => voice.localService && /^en[-_]US$/i.test(voice.lang))
    ?? english.find((voice) => voice.localService)
    ?? english.find((voice) => /^en[-_]US$/i.test(voice.lang))
    ?? english[0]
    ?? null;
}

export function speechErrorMessage(code) {
  if (code === 'not-allowed') return 'Automatic audio was blocked. Press Play audio to hear the word.';
  if (['voice-unavailable', 'language-unavailable'].includes(code)) return 'An English voice is unavailable. Check your device speech settings.';
  return 'Audio could not play. Check your volume and device voices, then press Play audio.';
}

// Keep one utterance alive and cancel it before starting another. A cancelled
// utterance must never overwrite the state of a newer result with a late event.
export function createSpeaker({ synth, Utterance, onState = () => {}, setTimer = setTimeout, clearTimer = clearTimeout }) {
  const available = Boolean(synth && typeof synth.speak === 'function' && typeof synth.cancel === 'function' && typeof Utterance === 'function');
  let current = null, timer = null, disposed = false;
  function clearWatchdog() { if (timer !== null) clearTimer(timer); timer = null; }
  function stop(notify = true) {
    const hadUtterance = Boolean(current);
    if (current) { current.onstart = null; current.onend = null; current.onerror = null; }
    current = null;
    clearWatchdog();
    if (available && hadUtterance) { try { synth.cancel(); } catch { /* Device service may already have stopped. */ } }
    if (notify && !disposed) onState({ status: 'idle', message: '' });
  }
  if (available) { try { synth.getVoices?.(); } catch { /* Voices may be loaded asynchronously. */ } }
  return {
    available,
    stop,
    speak(text) {
      if (disposed || typeof text !== 'string' || !text.trim()) return false;
      stop(false);
      if (!available) { onState({ status: 'error', message: 'Audio is not supported in this browser. The recognized word remains visible.' }); return false; }
      let utterance;
      try {
        utterance = new Utterance(text.trim());
        const voice = chooseEnglishVoice(synth.getVoices?.() ?? []);
        utterance.lang = voice?.lang || 'en-US';
        if (voice) utterance.voice = voice;
        utterance.rate = 0.9;
        utterance.pitch = 1;
        utterance.volume = 1;
        current = utterance;
        const fail = (message) => {
          if (current !== utterance || disposed) return;
          stop(false);
          onState({ status: 'error', message });
        };
        utterance.onstart = () => {
          if (current !== utterance || disposed) return;
          clearWatchdog();
          onState({ status: 'speaking', message: 'Speaking…' });
          timer = setTimer(() => fail('Audio stopped responding. Press Play audio to try again.'), 12000);
        };
        utterance.onend = () => {
          if (current !== utterance || disposed) return;
          stop(false);
          onState({ status: 'idle', message: '' });
        };
        utterance.onerror = (event) => fail(speechErrorMessage(event.error));
        onState({ status: 'pending', message: 'Starting audio…' });
        timer = setTimer(() => fail('Audio did not start. Press Play audio to try again.'), 6000);
        synth.resume?.();
        synth.speak(utterance);
        return true;
      } catch {
        stop(false);
        onState({ status: 'error', message: speechErrorMessage('synthesis-failed') });
        return false;
      }
    },
    dispose() { stop(false); disposed = true; },
  };
}
