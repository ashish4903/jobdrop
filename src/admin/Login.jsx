import { useState } from 'react';
import { supabase } from './supabase.js';

export default function Login() {
  const [email, setEmail] = useState('');
  const [state, setState] = useState('idle'); // idle | sending | sent | error
  const [message, setMessage] = useState('');

  const submit = async e => {
    e.preventDefault();
    setState('sending');
    const { error } = await supabase().auth.signInWithOtp({
      email: email.trim(),
      options: { shouldCreateUser: false, emailRedirectTo: `${window.location.origin}/admin` },
    });
    // Don't reveal whether an address has an account: only rate limits are shown.
    if (error && /rate|seconds|too many/i.test(error.message)) {
      setState('error');
      setMessage('Too many emails were sent. Wait a few minutes and try again.');
    } else {
      setState('sent');
    }
  };

  if (state === 'sent') {
    return (
      <section className="card narrow">
        <h1>Check your email</h1>
        <p>If <strong>{email}</strong> is an admin address, a sign-in link is on its way. Open it on this device.</p>
        <p className="muted small">Nothing after a few minutes? Check spam, then try again.</p>
        <button type="button" className="link-button" onClick={() => setState('idle')}>Use a different email</button>
      </section>
    );
  }

  return (
    <section className="card narrow">
      <h1>Admin sign-in</h1>
      <p className="muted">Only for the JobDrop admin. We'll email you a sign-in link.</p>
      <form onSubmit={submit} className="form">
        <label className="field">
          <span>Email</span>
          <input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} />
        </label>
        {state === 'error' && <p className="form-error" role="alert">{message}</p>}
        <button className="button" disabled={state === 'sending'}>{state === 'sending' ? 'Sending…' : 'Email me a link'}</button>
      </form>
    </section>
  );
}
