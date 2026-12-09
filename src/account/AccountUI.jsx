import { useState } from 'react';
import { useAccount } from './AccountProvider.jsx';
import './Account.scss';

function Brand({ compact = false }) {
  return <div className={`brand${compact ? ' brand--compact' : ''}`}>
    <img src={`${import.meta.env.BASE_URL}signami-logo.png`} alt="" width={compact ? 34 : 46} height={compact ? 34 : 46} />
    <span>Signami</span>
  </div>;
}

function AuthForm() {
  const { authenticate, notice } = useAccount();
  const [mode, setMode] = useState('register');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const fields = { username: values.get('username').trim(), password: values.get('password') };
    if (mode === 'register') fields.name = values.get('name').trim();
    setBusy(true); setError('');
    try { await authenticate(mode, fields); form.reset(); }
    catch (reason) { setError(reason.payload?.errors?.[0]?.message ?? reason.message); }
    finally { setBusy(false); }
  }

  return <main className="auth-page">
    <div className="auth-card">
      <Brand />
      <span className="language-tag">ASL · Classroom prototype</span>
      <h1>{mode === 'register' ? 'Make it your own' : 'Welcome back'}</h1>
      <p className="auth-intro">Save your signing examples and pick up where you left off.</p>
      <div className="auth-tabs" aria-label="Account access">
        <button type="button" aria-pressed={mode === 'register'} disabled={busy} onClick={() => { setMode('register'); setError(''); }}>Create account</button>
        <button type="button" aria-pressed={mode === 'login'} disabled={busy} onClick={() => { setMode('login'); setError(''); }}>Sign in</button>
      </div>
      <form onSubmit={submit} key={mode}>
        <fieldset disabled={busy}>
          {mode === 'register' && <label>Your name<input name="name" autoComplete="name" maxLength={80} required placeholder="Your preferred name" /></label>}
          <label>Username<input name="username" autoComplete="username" autoCapitalize="none" spellCheck="false" pattern={'[A-Za-z0-9._\\-]{3,32}'} minLength={3} maxLength={32} required aria-describedby="username-hint" placeholder="Choose your ID" /></label>
          <small id="username-hint">3–32 letters or numbers. Dots, hyphens and underscores are allowed.</small>
          <label>Password<input name="password" type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} minLength={12} maxLength={128} required aria-describedby="password-hint" /></label>
          <small id="password-hint">At least 12 characters. A few words are easy to remember.</small>
          {(error || notice) && <p className="account-error" role="alert">{error || notice}</p>}
          <button type="submit" className="play-button">{busy ? 'Please wait…' : mode === 'register' ? 'Create my account' : 'Sign in to my account'}</button>
        </fieldset>
      </form>
      <p className="auth-footnote">Your movement examples belong to your account. Camera video is not uploaded.</p>
    </div>
  </main>;
}

export function AccountGate({ children }) {
  const { phase, notice, loadSession } = useAccount();
  if (phase === 'anonymous') return <AuthForm />;
  if (phase === 'ready') return children;
  return <main className="auth-page"><div className="auth-card" role="status">
    <Brand />
    <h1>{phase === 'offline' ? 'Account service unavailable' : phase === 'signing-out' ? 'Signing out…' : 'Opening your account…'}</h1>
    {phase === 'offline' && <><p>{notice}</p><button className="play-button" type="button" onClick={loadSession}>Retry connection</button></>}
  </div></main>;
}

export function AccountBar() {
  const { account: c, signOut, retry, resolveConflict, importLegacy, skipLegacy } = useAccount();
  return <>
    <div className="account-bar">
      <div className="account-profile">
        <Brand compact />
        <div className="account-identity"><span className="account-avatar" aria-hidden="true">{c.user.name.slice(0, 1).toUpperCase()}</span><div><strong>{c.user.name}</strong><span>@{c.user.username}</span></div></div>
      </div>
      <div className="account-actions"><span className={`save-status save-status--${c.sync}`} role="status">{c.sync === 'saving' ? 'Saving…' : c.sync === 'saved' ? 'Saved to your account' : c.sync === 'conflict' ? 'Choose a saved version' : 'Changes not saved'}</span><button type="button" className="secondary-button" onClick={signOut}>Sign out</button></div>
    </div>
    {c.sync === 'conflict' ? <div className="account-notice" role="alert"><strong>Your account has another saved version.</strong><p>Keep this device’s changes, or load the version already on the server. Loading the server version replaces the examples currently on this screen.</p><div className="account-notice__actions"><button className="secondary-button" type="button" onClick={() => resolveConflict(false)}>Load server version</button><button className="secondary-button" type="button" onClick={() => resolveConflict(true)}>Save this version</button></div></div>
      : c.error && <div className="account-notice" role="alert"><p>{c.error}</p>{c.sync === 'error' && <button className="secondary-button" type="button" onClick={retry}>Retry save</button>}</div>}
    {c.localWarning && c.sync !== 'saved' && <p className="account-error" role="alert">This browser cannot keep a backup of pending changes. Keep this page open until “Saved to your account” appears, or export your examples.</p>}
    {c.legacy && <div className="account-notice account-notice--migration"><strong>Keep your earlier examples</strong><p>This browser has calibration from the earlier version. Are these your movements?</p><div className="account-notice__actions"><button type="button" className="secondary-button" onClick={importLegacy}>Save these examples to my account</button><button type="button" className="text-button" onClick={skipLegacy}>Not mine</button></div></div>}
  </>;
}
