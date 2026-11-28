import React, { useState } from 'react';

interface LoginScreenProps {
  initialUsername?: string;
  onLogin: (username: string) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  initialUsername = '',
  onLogin,
}) => {
  const [username, setUsername] = useState(initialUsername);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [showForgotHint, setShowForgotHint] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = username.trim();
    if (!trimmed) {
      setError('Please enter your trainee username or employee ID.');
      return;
    }
    setError(null);
    onLogin(trimmed);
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
      <main className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-[400px] bg-white rounded-[4px] border border-slate-200 shadow-md px-8 py-9">
          <h1 className="font-display text-[17px] font-semibold text-slate-800 text-center mb-7">
            Flipkart Catalog Quality Management
          </h1>

          <form onSubmit={handleSubmit} className="space-y-6" noValidate>
            <div>
              <label
                htmlFor="nemo-login-username"
                className="block text-[11.5px] font-medium text-slate-500 mb-1"
              >
                Username
              </label>
              <input
                id="nemo-login-username"
                type="text"
                autoFocus
                autoComplete="username"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="e.g. mayank.semwal"
                className="w-full pb-1.5 pt-1 text-[13.5px] text-slate-900 bg-transparent border-b border-slate-300 focus:border-[#2b4593] focus:outline-none transition-colors placeholder:text-slate-300"
              />
              {error && (
                <p className="mt-1.5 text-[11.5px] text-rose-600 font-medium">
                  {error}
                </p>
              )}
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
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pb-1.5 pt-1 text-[13.5px] text-slate-900 bg-transparent border-b border-slate-300 focus:border-[#2b4593] focus:outline-none transition-colors placeholder:text-slate-300"
              />
            </div>

            <button
              type="submit"
              className="w-full h-[38px] rounded-[3px] bg-[#2b4593] hover:bg-[#233a7d] active:bg-[#1d3069] text-white text-[13px] font-semibold uppercase tracking-wider shadow-sm transition-colors cursor-pointer"
            >
              LOGIN
            </button>
          </form>

          <div className="mt-5 text-center">
            <button
              type="button"
              onClick={() => setShowForgotHint((v) => !v)}
              className="text-[12px] text-[#2b4593] hover:underline font-medium cursor-pointer"
            >
              Forgot Password?
            </button>

            {showForgotHint && (
              <div className="mt-3 p-2.5 rounded bg-slate-50 border border-slate-200 text-[11.5px] text-slate-600 text-left leading-relaxed">
                Training sandbox mode: enter any trainee username or ID above (password is optional) to enter the INBOX queue.
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
