import { useEffect, useState } from 'react';
import { UserPlus, Search, ArrowRight, CheckCircle2, AlertCircle } from 'lucide-react';
import { apiFetch, formatDateTime } from '../lib/api';

interface VisitorRow {
  id: number;
  full_name: string;
  mobile_masked: string;
  created_at: string;
  total_bookings: number;
  active_bookings: number;
}

interface VisitorRegistrationProps {
  onStartDeposit: (prefill: { fullName: string; mobile: string }) => void;
}

export function VisitorRegistration({ onStartDeposit }: VisitorRegistrationProps) {
  const [visitors, setVisitors] = useState<VisitorRow[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedVisitor, setSavedVisitor] = useState<VisitorRow | null>(null);

  const loadVisitors = (q = '') => {
    setLoading(true);
    apiFetch<{ visitors: VisitorRow[] }>(`/api/visitors?q=${encodeURIComponent(q)}`)
      .then((res) => setVisitors(res.visitors))
      .catch(() => undefined)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadVisitors();
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    loadVisitors(query);
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedVisitor(null);
    setSaving(true);
    try {
      const res = await apiFetch<{ visitor: VisitorRow; existing: boolean }>('/api/visitors', {
        method: 'POST',
        body: JSON.stringify({ fullName, mobile }),
      });
      setSavedVisitor(res.visitor);
      loadVisitors(query);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register visitor.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 p-6 rounded-2xl bg-[#0B1325] border border-slate-800 space-y-5">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-white">Pre-Register Visitor</h2>
            <p className="text-xs text-slate-400">
              Record visitor contact details securely. Mobile numbers are encrypted at rest and masked on receipts.
            </p>
          </div>

          <form onSubmit={handleRegister} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="vName" className="block text-xs font-medium text-slate-300">
                Visitor Full Name
              </label>
              <input
                id="vName"
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Aarav Patel"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#060B16] border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="vMobile" className="block text-xs font-medium text-slate-300">
                Mobile Number
              </label>
              <input
                id="vMobile"
                type="tel"
                required
                value={mobile}
                onChange={(e) => setMobile(e.target.value.replace(/[^\d+\s-]/g, ''))}
                placeholder="10-digit mobile number"
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums rounded-lg bg-[#060B16] border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
              <p className="text-xs text-slate-500">
                Last four digits are hashed separately for secondary retrieval verification.
              </p>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {savedVisitor && (
              <div className="p-3.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 space-y-2">
                <div className="flex items-center gap-2 text-xs font-medium text-emerald-300">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{savedVisitor.full_name} ready ({savedVisitor.mobile_masked})</span>
                </div>
                <button
                  type="button"
                  onClick={() => onStartDeposit({ fullName, mobile })}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 rounded-md transition-colors"
                >
                  Proceed to Luggage Deposit <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors disabled:opacity-60"
              >
                <UserPlus className="w-3.5 h-3.5" />
                {saving ? 'Saving...' : 'Register Visitor'}
              </button>
              <button
                type="button"
                disabled={!fullName.trim() || mobile.replace(/\D/g, '').length < 10}
                onClick={() => onStartDeposit({ fullName, mobile })}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 transition-colors disabled:opacity-40"
              >
                Direct to Deposit <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        </section>

        <section className="lg:col-span-7 p-6 rounded-2xl bg-[#0B1325] border border-slate-800 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white">Visitor Directory</h2>
              <p className="text-xs text-slate-400">
                {visitors.length} visitor record(s) · Full numbers remain masked
              </p>
            </div>
            <form onSubmit={handleSearch} className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search name or full mobile..."
                  className="pl-8 pr-3 py-1.5 text-xs rounded-lg bg-[#060B16] border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 w-52"
                />
              </div>
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
              >
                Filter
              </button>
            </form>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-xs text-slate-400">
                  <th className="py-2.5 pr-4 font-medium">Visitor</th>
                  <th className="py-2.5 pr-4 font-medium">Mobile (Masked)</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Active</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Total</th>
                  <th className="py-2.5 font-medium text-right">Registered</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                      Loading visitor records...
                    </td>
                  </tr>
                ) : visitors.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-xs text-slate-500">
                      No matching visitors found.
                    </td>
                  </tr>
                ) : (
                  visitors.map((v) => (
                    <tr key={v.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="py-3 pr-4 font-medium text-slate-100">{v.full_name}</td>
                      <td className="py-3 pr-4 font-mono text-xs text-slate-300 tabular-nums">{v.mobile_masked}</td>
                      <td className="py-3 pr-4 text-right font-mono text-xs tabular-nums text-blue-400">
                        {v.active_bookings || 0}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono text-xs tabular-nums text-slate-300">
                        {v.total_bookings || 0}
                      </td>
                      <td className="py-3 text-right font-mono text-xs tabular-nums text-slate-400">
                        {formatDateTime(v.created_at)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
