import { useRef, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, finishAdminLogin } from '../api';
import { getOverviewSummary } from '../data/mock';
import { useAdminStore } from '../store/useAdminStore';
import { Eye, EyeOff, Mail } from 'lucide-react';

export function AdminLogin() {
  const [email, setEmail] = useState(''), [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showEmail, setShowEmail] = useState(true);
  const [emailCode, setEmailCode] = useState(false);
  const [otp, setOtp] = useState(''), [challenge, setChallenge] = useState('');
  const otpInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const client = useQueryClient();
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const result = challenge
        ? await api('/auth/otp/verify', { method: 'POST', body: JSON.stringify({ challengeId: challenge, otp }) })
        : emailCode ? await api('/auth/otp/request', {method:'POST',body:JSON.stringify({email:email.trim(),role:'customer'})}) : await api('/auth/login', { method: 'POST', body: JSON.stringify({ email: email.trim(), password, role: 'customer' }) });
      if (result.otpRequired) { setChallenge(result.challengeId); setOtp(''); setNotice(`A verification code has been requested for ${email.trim()}. Check your inbox and spam folder. You can resend after 60 seconds.`); return; }
      client.clear();
      const user = await finishAdminLogin(result.token, result.profile?.profilePhoto);
      void client.prefetchQuery({ queryKey: ['admin-overview-summary'], queryFn: getOverviewSummary, staleTime: 10000, gcTime: 30 * 60 * 1000 });
      void client.prefetchQuery({ queryKey: ['seller-application-summary'], queryFn: () => api('/admin/seller-applications/summary'), staleTime: 10000, gcTime: 30 * 60 * 1000 });
      useAdminStore.getState().savePreferences({ name: user.name, email: user.email, timeZone: 'Atlantic/Reykjavik' });
    } catch (exc) { setError(exc instanceof Error ? exc.message : 'Unable to sign in.'); }
    finally { setBusy(false); }
  }
  async function resend() {
    setBusy(true); setError(''); setNotice('');
    try {
      await api('/auth/otp/resend', { method: 'POST', body: JSON.stringify({ challengeId: challenge }) });
      setOtp('');
      setNotice('A new code has been requested. Check your inbox and spam folder and use the latest code.');
    } catch (exc) { setError(exc instanceof Error ? exc.message : 'Unable to resend the code.'); }
    finally { setBusy(false); }
  }
  return <main className="admin-login"><form className={`admin-login-card${emailCode && !challenge ? ' admin-login-email-mode' : ''}`} onSubmit={submit} aria-labelledby="admin-login-title">
    <div className="admin-login-brand"><strong>ONLINE AUCTION</strong><span>ADMIN PORTAL</span></div>
    <h1 id="admin-login-title">{challenge ? 'Check your email' : 'Welcome back'}</h1><p className="form-description">{challenge ? 'Enter the six-digit code to continue to your dashboard.' : 'Sign in to manage your marketplace.'}</p>
    <div className="form-grid"><label>Email address<span className="admin-password-field"><input type={showEmail ? 'email' : 'password'} inputMode="email" pattern="[^\s@]+@[^\s@]+\.[^\s@]+" placeholder="you@example.com" autoComplete="username" required value={email} disabled={busy || !!challenge} onChange={e => setEmail(e.target.value)} /><button type="button" className="admin-password-toggle" aria-label={showEmail ? 'Hide email address' : 'Show email address'} aria-pressed={showEmail} disabled={busy} onClick={() => setShowEmail(value => !value)}>{showEmail ? <EyeOff size={19} aria-hidden="true"/> : <Eye size={19} aria-hidden="true"/>}</button></span></label>
    {!challenge && !emailCode ? <label>Password<span className="admin-password-field"><input type={showPassword ? 'text' : 'password'} placeholder="Enter your password" autoComplete="current-password" minLength={8} required value={password} disabled={busy} onChange={e => setPassword(e.target.value)} /><button type="button" className="admin-password-toggle" aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} onClick={() => setShowPassword(value => !value)}><span className="sr-only">{showPassword ? 'Hide password' : 'Show password'}</span>{showPassword ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}</button></span></label> : challenge ? <label>Email verification code<span className="admin-otp" role="group" aria-label="Email verification code" onClick={() => otpInput.current?.focus()}>{Array.from({length:6},(_,i)=><span className={`admin-otp-box${i === otp.length && !busy ? ' is-active' : ''}`} key={i}>{otp[i] || ''}</span>)}<input ref={otpInput} className="admin-otp-input" disabled={busy} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={otp} onChange={e => setOtp(e.target.value.replace(/\D/g,'').slice(0,6))} /></span></label> : null}</div>
    {error && <p className="field-error" role="alert">{error}</p>}
    {notice && <p className="admin-login-notice" role="status">{notice}</p>}
    <div className="admin-login-actions"><button className="primary-button" type="submit" disabled={busy}>{emailCode && !challenge && <Mail size={20} aria-hidden="true" />}{busy ? 'Please wait...' : challenge ? 'Verify code' : emailCode ? 'Send email code' : 'Sign in'}</button>
    {!challenge && <button type="button" className="text-button" disabled={busy} onClick={() => {setEmailCode(!emailCode);setError('');}}>{emailCode ? 'Use password instead' : 'Use an email code instead'}</button>}
    {challenge && <button type="button" className="text-button" disabled={busy} onClick={resend}>Resend code</button>}
    {challenge && <button type="button" className="text-button" disabled={busy} onClick={() => { setChallenge(''); setOtp(''); setNotice(''); setError(''); }}>Back to sign in</button>}
    </div>
  </form></main>;
}
