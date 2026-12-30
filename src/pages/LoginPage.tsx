import { useEffect, useState } from 'react';
import { Shield, Lock, AlertCircle, ArrowLeft, CheckCircle2 } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api';
import type { AuthStatus, AuthUser } from '../types';

interface LoginPageProps {
  onSuccess: (user: AuthUser) => void;
  onBack: () => void;
}

export function LoginPage({ onSuccess, onBack }: LoginPageProps) {
  const [status, setStatus] = useState<AuthStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  useEffect(() => {
    apiFetch<AuthStatus>('/api/auth/status')
      .then((res) => setStatus(res))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to reach authentication server.'))
      .finally(() => setLoading(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      if (status?.needsAdminSetup) {
        const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/setup-admin', {
          method: 'POST',
          body: JSON.stringify({ fullName, email, password }),
        });
        setAuthToken(res.token);
        onSuccess(res.user);
      } else {
        const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setAuthToken(res.token);
        onSuccess(res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#060B16] text-slate-100 flex flex-col">
      <header className="h-16 px-6 flex items-center justify-between border-b border-slate-800/80">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm text-slate-300 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to overview
        </button>
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-blue-500" />
          <span className="font-display font-bold tracking-tight text-white">VaultFlow</span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md space-y-6">
          <div className="p-7 rounded-2xl bg-[#0B1325] border border-slate-800 space-y-6">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 text-xs font-medium text-blue-400">
                <Lock className="w-3.5 h-3.5" />
                <span>{status?.needsAdminSetup ? 'First-Run Security Setup' : 'Operator Authentication'}</span>
              </div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-white">
                {status?.needsAdminSetup ? 'Create Administrator Account' : 'Sign in to VaultFlow'}
              </h1>
              <p className="text-sm text-slate-400">
                {status?.needsAdminSetup
                  ? 'Initialize your protected administrator credentials to lock this setup route permanently.'
                  : 'Enter your assigned Administrator or Staff credentials to access locker operations.'}
              </p>
            </div>

            {loading ? (
              <div className="py-10 text-center text-sm text-slate-400">Checking server security state...</div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                {status?.needsAdminSetup && (
                  <div className="space-y-1.5">
                    <label htmlFor="fullName" className="block text-xs font-medium text-slate-300">
                      Full Name
                    </label>
                    <input
                      id="fullName"
                      type="text"
                      required
                      minLength={2}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="e.g. Priya Sharma"
                      className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#060B16] border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                    />
                  </div>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="email" className="block text-xs font-medium text-slate-300">
                    Work Email
                  </label>
                  <input
                    id="email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@vaultflow.org"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#060B16] border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="password" className="block text-xs font-medium text-slate-300">
                    Password {status?.needsAdminSetup && <span className="text-slate-500">(min 8 characters)</span>}
                  </label>
                  <input
                    id="password"
                    type="password"
                    required
                    minLength={status?.needsAdminSetup ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••"
                    className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#060B16] border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                {error && (
                  <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-xs text-red-300">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors disabled:opacity-60"
                >
                  {submitting
                    ? 'Verifying...'
                    : status?.needsAdminSetup
                      ? 'Claim Admin Account & Continue'
                      : 'Sign In'}
                </button>
              </form>
            )}
          </div>

          {status && (
            <div className="px-4 py-3 rounded-xl bg-[#0B1325]/60 border border-slate-800/80 text-xs text-slate-400 space-y-1.5">
              <div className="flex items-center justify-between">
                <span>Biometric Vision Service</span>
                <span className={status.geminiConfigured ? 'text-emerald-400 inline-flex items-center gap-1' : 'text-amber-400'}>
                  {status.geminiConfigured && <CheckCircle2 className="w-3.5 h-3.5" />}
                  {status.geminiConfigured ? 'Connected' : 'API key required'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span>External 6-digit SMS OTP Gateway</span>
                <span className={status.smsConfigured ? 'text-emerald-400' : 'text-slate-500'}>
                  {status.smsConfigured ? 'Configured' : 'Optional (Last-4 active)'}
                </span>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
