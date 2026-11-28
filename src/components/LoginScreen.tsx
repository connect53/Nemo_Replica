import React, { useState } from 'react';
import type { AuthUser } from '../types/nemo';
import { loginWithEmailPassword } from '../services/authService';

interface LoginScreenProps {
  initialEmail?: string;
  onLoginSuccess: (user: AuthUser, token: string) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  initialEmail = '',
  onLoginSuccess,
}) => {
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showForgotHint, setShowForgotHint] = useState(false);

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
      const { user, token } = await loginWithEmailPassword(cleanEmail, password);
      onLoginSuccess(user, token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid Email ID or Password.');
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
            Sign in with your Employee Directory Email ID &amp; Password
          </p>

          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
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
                Password
              </label>
              <input
                id="nemo-login-password"
                type="password"
                autoComplete="current-password"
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
              {busy ? 'Signing In...' : 'LOGIN'}
            </button>
          </form>

          <div className="mt-5 flex items-center justify-start text-[12px]">
            <button
              type="button"
              onClick={() => setShowForgotHint((v) => !v)}
              className="text-[#2b4593] hover:underline font-medium cursor-pointer"
            >
              Forgot Password?
            </button>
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
