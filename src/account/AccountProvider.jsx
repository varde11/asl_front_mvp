import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { checkedData, clearPending, dismissLegacy, finishLegacy, legacyExamples, readPending, sameData, writePending } from './storage.js';

const Context = createContext(null);
export const useAccount = () => useContext(Context);

export function AccountProvider({ children }) {
  const current = useRef(null);
  const [phase, setPhase] = useState('loading');
  const [account, setAccount] = useState(null);
  const [notice, setNotice] = useState('');
  const mounted = useRef(true);

  function publish(c) {
    if (mounted.current && current.current === c) setAccount({ ...c });
  }

  function pending(c) {
    c.localWarning = !writePending(c.user.id, c.revision, c.data, c.legacySource);
  }

  function expire(c, message) {
    if (current.current !== c) return;
    current.current = null;
    setAccount(null); setNotice(message); setPhase('anonymous');
  }

  async function flush(c) {
    if (current.current !== c || c.inFlight || c.blocked || c.serial === c.savedSerial) return;
    const data = c.data, serial = c.serial;
    c.inFlight = true; c.sync = 'saving'; c.error = ''; publish(c);
    c.promise = (async () => {
      try {
        const saved = await api('/me/state', { method: 'PUT', userId: c.user.id,
          body: { expectedRevision: c.revision, ...data } });
        if (current.current !== c) return;
        c.revision = saved.revision; c.savedSerial = serial;
        if (c.legacySource && sameData(data, c.legacyData)) {
          finishLegacy(c.legacySource); c.legacySource = null; c.legacyData = null;
        }
        if (c.serial === serial) { clearPending(c.user.id); c.sync = 'saved'; c.localWarning = false; }
        else { pending(c); c.sync = 'saving'; }
      } catch (error) {
        if (current.current !== c) return;
        c.blocked = true; c.sync = 'error'; c.error = error.message;
        if (error.status === 401 || error.code === 'account_changed') {
          expire(c, 'Your session ended or the account changed in another tab. Sign in to continue.'); return;
        }
        if (error.code === 'state_conflict') {
          c.conflict = error.payload.current; c.sync = 'conflict';
        }
      } finally {
        c.inFlight = false;
        publish(c);
        if (current.current === c && !c.blocked && c.serial !== c.savedSerial) void flush(c);
      }
    })();
    await c.promise;
  }

  function acceptSession(payload) {
    const data = checkedData(payload.state);
    const c = { user: payload.user, data, revision: payload.state.revision,
      serial: 0, savedSerial: 0, sync: 'saved', inFlight: false, blocked: false,
      error: '', conflict: null, epoch: 0, legacy: null, legacySource: null, legacyData: null, localWarning: false };
    const draft = readPending(c.user.id);
    if (draft && !sameData(draft.data, data)) {
      c.data = draft.data; c.serial = 1; c.legacySource = draft.legacySource;
      c.legacyData = draft.legacySource ? draft.data : null;
      if (draft.baseRevision !== c.revision) {
        c.blocked = true; c.sync = 'conflict'; c.conflict = payload.state;
      }
    } else {
      if (draft) { finishLegacy(draft.legacySource); clearPending(c.user.id); }
      if (data.calibration === null) c.legacy = legacyExamples(c.user.id);
    }
    current.current = c;
    setAccount({ ...c }); setNotice(''); setPhase('ready');
    void flush(c);
  }

  const loadSession = useCallback(async () => {
    setPhase('loading');
    try {
      const payload = await api('/auth/me');
      if (mounted.current) acceptSession(payload);
    } catch (error) {
      if (!mounted.current) return;
      current.current = null; setAccount(null);
      setPhase(error.status === 401 ? 'anonymous' : 'offline');
      setNotice(error.status === 401 ? '' : error.message);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    // Ignore the first StrictMode effect's response after its cleanup.
    let active = true;
    api('/auth/me').then((payload) => { if (active) acceptSession(payload); }).catch((error) => {
      if (!active) return;
      setPhase(error.status === 401 ? 'anonymous' : 'offline');
      setNotice(error.status === 401 ? '' : error.message);
    });
    const online = () => {
      const c = current.current;
      if (c && c.sync === 'error') { c.blocked = false; void flush(c); }
    };
    window.addEventListener('online', online);
    return () => { active = false; mounted.current = false; window.removeEventListener('online', online); };
  }, []);

  async function authenticate(mode, fields) {
    const payload = await api(`/auth/${mode}`, { method: 'POST', body: fields });
    acceptSession(payload);
  }

  function updateData(patch) {
    const c = current.current;
    if (!c) return;
    const data = checkedData({ ...c.data, ...patch });
    if (sameData(data, c.data)) return;
    c.data = data; c.serial++; c.legacy = null;
    pending(c); publish(c); void flush(c);
  }

  function retry() {
    const c = current.current;
    if (!c || c.conflict) return;
    c.blocked = false; void flush(c);
  }

  function resolveConflict(keepMine) {
    const c = current.current;
    if (!c?.conflict) return;
    const server = c.conflict;
    c.revision = server.revision; c.conflict = null; c.blocked = false; c.error = '';
    if (keepMine) { c.serial++; pending(c); void flush(c); }
    else {
      c.data = checkedData(server); c.serial = 0; c.savedSerial = 0; c.sync = 'saved'; c.epoch++;
      c.legacySource = null; c.legacyData = null; c.localWarning = false; clearPending(c.user.id);
    }
    publish(c);
  }

  function importLegacy() {
    const c = current.current;
    if (!c?.legacy) return;
    const legacy = c.legacy;
    c.legacySource = legacy.source; c.legacyData = legacy.data; c.epoch++;
    updateData(legacy.data);
  }

  function skipLegacy() {
    const c = current.current;
    if (!c) return;
    dismissLegacy(c.user.id); c.legacy = null; publish(c);
  }

  async function signOut() {
    const c = current.current;
    if (!c) return;
    setPhase('signing-out'); // Unmount the camera and stop audio immediately.
    while (c.inFlight) await c.promise;
    if (current.current !== c) return;
    try {
      await api('/auth/logout', { method: 'POST', userId: c.user.id, body: {} });
      expire(c, c.serial !== c.savedSerial ? 'Signed out. Unsaved changes remain on this browser for your account only.' : '');
    } catch (error) {
      if (error.status === 401 || error.code === 'account_changed') expire(c, 'Your session has ended.');
      else { c.error = 'Could not sign out. Reconnect and try again.'; publish(c); setPhase('ready'); }
    }
  }

  return <Context.Provider value={{ phase, account, notice, loadSession, authenticate, signOut,
    updateData, retry, resolveConflict, importLegacy, skipLegacy }}>{children}</Context.Provider>;
}
