import React, { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import type { AuthBootstrapStatus, AuthUser } from '../types/nemo';
import {
  bootstrapAdminAccount,
  fetchAuthStatus,
  loginWithEmailPassword,
} from '../services/authService';

interface LoginScreenProps {
  initialEmail?: string;
  onLoginSuccess: (user: AuthUser, token: string) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  initialEmail = '',
  onLoginSuccess,
}) => {
  const [status, setStatus] = useState<AuthBootstrapStatus | null>(null);
  const [setupMode, setSetupMode] = useState(false);

  const [email, setEmail] = useState(initialEmail);
  const [fullName, setFullName] = useState('Nemo Admin');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showForgotHint, setShowForgotHint] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchAuthStatus()
      .then((s) => {
        if (cancelled) return;
        setStatus(s);
        if (s.bootstrapRequired) {
          setSetupMode(true);
          if (!email) setEmail('admin@nemo.local');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setStatus({
            bootstrapRequired: false,
            supabaseConfigured: false,
            envAdminConfigured: false,
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setError('Please enter a valid Email ID.');
      return;
    }
    if (!password) {
      setError('Please enter your Password.');
      return;
    }

    setError(null);
    setBusy(true);
    try {
      if (setupMode) {
        const cleanName = fullName.trim();
        if (!cleanName) {
          setError('Please enter the Admin full name.');
          setBusy(false);
          return;
        }
        if (password.length < 6) {
          setError('Password must be at least 6 characters.');
          setBusy(false);
          return;
        }
        const { user, token } = await bootstrapAdminAccount({
          email: cleanEmail,
          fullName: cleanName,
          password,
        });
        onLoginSuccess(user, token);
      } else {
        const { user, token } = await loginWithEmailPassword(cleanEmail, password);
        onLoginSuccess(user, token);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen w-screen flex flex-col bg-[#f5f6f8] text-slate-900">
      {/* Royal Blue Header */}
      <header className="bg-[#2b4593] text-white h-[56px] px-6 flex items-center justify-center shrink-0 shadow-sm">
        <span className="font-display text-[20px] font-medium tracking-tight text-white">
          Nemo
        </span>
      </header>

      {/* Centered Login Card */}
      <main className="flex-1 flex items-center justify-center p-4 pb-16">
        <div className="w-full max-w-[420px] bg-white rounded-[4px] border border-slate-200 shadow-md px-8 py-9">
          <h1 className="font-display text-[17px] font-semibold text-slate-800 text-center mb-2">
            Flipkart Catalog Quality Management
          </h1>
          <p className="text-[12px] text-slate-500 text-center mb-6">
            {setupMode
              ? 'First-Run Admin Setup — Initialize your Admin account to manage Employee Directory and QC tasks.'
              : 'Sign in with your Employee Directory Email ID & Password'}
          </p>

          {setupMode && (
            <div className="mb-5 px-3 py-2.5 rounded bg-blue-50 border border-blue-200 text-[11.5px] text-blue-900 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-[#2b4593] shrink-0 mt-0.5" />
              <span>
                No Admin account is configured yet. Choose a password below to create the initial Admin login and access the Employee Directory.
              </span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            {setupMode && (
              <div>
                <label
                  htmlFor="nemo-login-fullname"
                  className="block text-[11.5px] font-medium text-slate-500 mb-1"
                >
                  Admin Full Name
                </label>
                <input
                  id="nemo-login-fullname"
                  type="text"
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="e.g. Nemo Admin"
                  className="w-full pb-1.5 pt-1 text-[13.5px] text-slate-900 bg-transparent border-b border-slate-300 focus:border-[#2b4593] focus:outline-none transition-colors placeholder:text-slate-300"
                />
              </div>
            )}

            <div>
              <label
                htmlFor="nemo-login-email"
                className="block text-[11.5px] font-medium text-slate-500 mb-1"
              >
                Email ID
              </label>
              <input
                id="nemo-login-email"
                type="email"
                autoFocus
                autoComplete="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="name@company.com"
                className="w-full pb-1.5 pt-1 text-[13.5px] text-slate-900 bg-transparent border-b border-slate-300 focus:border-[#2b4593] focus:outline-none transition-colors placeholder:text-slate-300"
              />
            </div>

            <div>
              <label
                htmlFor="nemo-login-password"
                className="block text-[11.5px] font-medium text-slate-500 mb-1"
              >
                {setupMode ? 'Create Admin Password (min 6 chars)' : 'Password'}
              </label>
              <input
                id="nemo-login-password"
                type="password"
                autoComplete={setupMode ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="••••••••"
                className="w-full pb-1.5 pt-1 text-[13.5px] text-slate-900 bg-transparent border-b border-slate-300 focus:border-[#2b4593] focus:outline-none transition-colors placeholder:text-slate-300"
              />
            </div>

            {error && (
              <div className="px-3 py-2 rounded bg-rose-50 border border-rose-200 text-[12px] text-rose-700 font-medium">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full h-[38px] rounded-[3px] bg-[#2b4593] hover:bg-[#233a7d] active:bg-[#1d3069] disabled:opacity-60 text-white text-[13px] font-semibold uppercase tracking-wider shadow-sm transition-colors cursor-pointer"
            >
              {busy
                ? setupMode
                  ? 'Initializing...'
                  : 'Signing In...'
                : setupMode
                  ? 'Create Admin & Login'
                  : 'LOGIN'}
            </button>
          </form>

          <div className="mt-5 flex items-center justify-between text-[12px]">
            <button
              type="button"
              onClick={() => setShowForgotHint((v) => !v)}
              className="text-[#2b4593] hover:underline font-medium cursor-pointer"
            >
              Forgot Password?
            </button>

            {status?.bootstrapRequired && (
              <button
                type="button"
                onClick={() => {
                  setSetupMode((v) => !v);
                  setError(null);
                }}
                className="text-slate-600 hover:text-[#2b4593] hover:underline font-medium cursor-pointer"
              >
                {setupMode ? 'Use Existing Login' : 'First-Run Admin Setup'}
              </button>
            )}
          </div>

          {showForgotHint && (
            <div className="mt-3 p-2.5 rounded bg-slate-50 border border-slate-200 text-[11.5px] text-slate-600 text-left leading-relaxed">
              Ask your Nemo <strong>Admin</strong> or <strong>Trainer</strong> to reset your password or reactivate your account in the <strong>Employee Directory</strong>.
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
