import React, { useState } from 'react';
import { Eye, EyeOff, Lock, Mail, User, CheckCircle2, AlertCircle, ArrowRight } from 'lucide-react';

export interface AuthSession {
  token?: string;
  user: {
    id: string;
    email: string;
    name: string;
  };
}

interface AuthGateModalProps {
  onAuthenticated: (session: AuthSession) => void;
}

export const AuthGateModal: React.FC<AuthGateModalProps> = ({ onAuthenticated }) => {
  const [tab, setTab] = useState<'signup' | 'signin'>('signup');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !password) {
      setErrorMsg('Please fill in your email and password.');
      return;
    }

    if (tab === 'signup') {
      if (password.length < 6) {
        setErrorMsg('Password must be at least 6 characters.');
        return;
      }
      if (password.toLowerCase() !== confirmPassword.toLowerCase()) {
        setErrorMsg('Password and Confirm Password do not match.');
        return;
      }

      setLoading(true);
      try {
        const res = await fetch('/api/auth/signup', {
          method: 'POST',
          credentials: 'include',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: name.trim(),
            email: trimmedEmail,
            password,
            confirmPassword,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          message?: string;
          error?: string;
        };
        if (!res.ok) {
          setErrorMsg(data.error || 'Could not create account.');
          return;
        }

        // Switch cleanly to Sign In so the user signs in with their newly created account
        setPassword('');
        setConfirmPassword('');
        setTab('signin');
        setSuccessMsg(
          data.message || 'Account created! Now sign in with your email and password.',
        );
      } catch {
        setErrorMsg('Network error while creating account.');
      } finally {
        setLoading(false);
      }
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmedEmail, password }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        token?: string;
        user?: { id: string; email: string; name: string };
        error?: string;
      };
      if (!res.ok || !data.user) {
        setErrorMsg(data.error || 'Sign in failed. Please check your credentials.');
        return;
      }
      onAuthenticated({ token: data.token, user: data.user });
    } catch {
      setErrorMsg('Network error while signing in.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0b0d11] flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-md rounded-2xl bg-[#11141c] border border-white/12 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 pt-6 pb-4 border-b border-white/10 flex items-center gap-3">
          <img
            src="/pwa-192x192.png"
            alt="Forge3D Studio"
            className="w-10 h-10 rounded-xl border border-amber-500/30 object-cover"
          />
          <div>
            <h1
              className="text-lg font-bold text-white tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Forge3D Studio
            </h1>
            <p className="text-xs text-slate-400">
              {tab === 'signup'
                ? 'Create your account first before signing in'
                : 'Sign in with your registered email & password'}
            </p>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="px-6 pt-4">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0b0d11] border border-white/10">
            <button
              type="button"
              onClick={() => {
                setTab('signup');
                setErrorMsg(null);
              }}
              className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                tab === 'signup'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              1. Sign Up
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('signin');
                setErrorMsg(null);
              }}
              className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                tab === 'signin'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              2. Sign In
            </button>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-3.5">
          {errorMsg && (
            <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-red-500/15 border border-red-500/40 text-xs text-red-200">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {tab === 'signup' && (
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-slate-300">
                Full Name (optional)
              </span>
              <div className="flex items-center gap-2 px-3 h-10 rounded-xl bg-[#0b0d11] border border-white/12 focus-within:border-amber-400">
                <User className="w-4 h-4 text-slate-500 shrink-0" />
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Builder"
                  autoComplete="name"
                  className="flex-1 bg-transparent text-xs text-white placeholder:text-slate-600 focus:outline-none"
                />
              </div>
            </label>
          )}

          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-slate-300">Email Address</span>
            <div className="flex items-center gap-2 px-3 h-10 rounded-xl bg-[#0b0d11] border border-white/12 focus-within:border-amber-400">
              <Mail className="w-4 h-4 text-slate-500 shrink-0" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className="flex-1 bg-transparent text-xs text-white placeholder:text-slate-600 focus:outline-none"
              />
            </div>
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-slate-300">Password</span>
            <div className="flex items-center gap-2 px-3 h-10 rounded-xl bg-[#0b0d11] border border-white/12 focus-within:border-amber-400">
              <Lock className="w-4 h-4 text-slate-500 shrink-0" />
              <input
                type={showPass ? 'text' : 'password'}
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                autoComplete={tab === 'signup' ? 'new-password' : 'current-password'}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className="flex-1 bg-transparent text-xs text-white placeholder:text-slate-600 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                className="text-slate-400 hover:text-white cursor-pointer"
                aria-label="Toggle password visibility"
              >
                {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </label>

          {tab === 'signup' && (
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-slate-300">
                Confirm Password
              </span>
              <div className="flex items-center gap-2 px-3 h-10 rounded-xl bg-[#0b0d11] border border-white/12 focus-within:border-amber-400">
                <Lock className="w-4 h-4 text-slate-500 shrink-0" />
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  autoComplete="new-password"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  className="flex-1 bg-transparent text-xs text-white placeholder:text-slate-600 focus:outline-none"
                />
              </div>
            </label>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full h-10 mt-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold flex items-center justify-center gap-2 shadow-lg transition-colors cursor-pointer"
          >
            <span>
              {loading
                ? 'Please wait…'
                : tab === 'signup'
                  ? 'Create Account'
                  : 'Sign In to Studio'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
