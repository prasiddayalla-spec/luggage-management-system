import { useEffect, useState } from 'react';
import { PackagePlus, ScanFace, Grid3X3, Shield, ArrowRight } from 'lucide-react';
import { apiFetch, formatDateTime } from '../lib/api';
import type { DashboardSummary, PageId } from '../types';

interface StaffDashboardProps {
  onNavigate: (page: PageId) => void;
  onStartRetrieval: (code: string) => void;
}

export function StaffDashboard({ onNavigate, onStartRetrieval }: StaffDashboardProps) {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<DashboardSummary>('/api/dashboard/summary')
      .then((res) => setData(res))
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div className="grid md:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('deposit')}
          className="p-5 rounded-2xl bg-[#0B1325] border border-slate-800 hover:border-blue-500/60 text-left transition-colors space-y-2"
        >
          <PackagePlus className="w-5 h-5 text-blue-400" />
          <p className="text-base font-semibold text-white">Deposit New Luggage</p>
          <p className="text-xs text-slate-400">Capture visitor face, luggage photo, allocate locker & print QR receipt.</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate(data?.rushMode ? 'verify-mobile' : 'verify-face')}
          className="p-5 rounded-2xl bg-[#0B1325] border border-slate-800 hover:border-emerald-500/60 text-left transition-colors space-y-2"
        >
          <ScanFace className="w-5 h-5 text-emerald-400" />
          <p className="text-base font-semibold text-white">Start Retrieval Verification</p>
          <p className="text-xs text-slate-400">
            {data?.rushMode
              ? 'Rush Mode active: OTP + visual face check for standard bags. Both AI face + OTP mandatory for valuables.'
              : 'Run live face check + mobile verification before releasing any locker.'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('lockers')}
          className="p-5 rounded-2xl bg-[#0B1325] border border-slate-800 hover:border-slate-600 text-left transition-colors space-y-2"
        >
          <Grid3X3 className="w-5 h-5 text-slate-300" />
          <p className="text-base font-semibold text-white">Check Available Lockers</p>
          <p className="text-xs text-slate-400">
            {loading || !data ? 'Checking inventory...' : `${data.kpis.availableLockers} vacant bays ready across counters.`}
          </p>
        </button>
      </div>

      {data && (
        <div className="grid sm:grid-cols-3 gap-4">
          {data.sizeBreakdown.map((sz) => (
            <div key={sz.size} className="p-4 rounded-xl bg-[#0B1325] border border-slate-800 flex items-center justify-between">
              <span className="text-sm font-medium text-slate-200">{sz.size} Lockers</span>
              <span className="font-mono text-lg font-semibold text-emerald-400 tabular-nums">
                {sz.available} <span className="text-xs font-normal text-slate-500">/ {sz.total}</span>
              </span>
            </div>
          ))}
        </div>
      )}

      <section className="p-6 rounded-2xl bg-[#0B1325] border border-slate-800 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-white">Active Counter Queue</h2>
            <p className="text-xs text-slate-400">Recent bookings available for status lookup or dual verification</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="text-xs font-medium text-blue-400 hover:text-blue-300 inline-flex items-center gap-1"
          >
            All bookings <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Token</th>
                <th className="py-2.5 pr-4 font-medium">Visitor</th>
                <th className="py-2.5 pr-4 font-medium">Locker</th>
                <th className="py-2.5 pr-4 font-medium">Status</th>
                <th className="py-2.5 pr-4 font-medium">Deposited</th>
                <th className="py-2.5 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {loading || !data ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">Loading active queue...</td>
                </tr>
              ) : (
                data.recentBookings.map((b) => (
                  <tr key={b.booking_code} className="hover:bg-slate-800/30">
                    <td className="py-3 pr-4 font-mono text-white tabular-nums">{b.booking_code}</td>
                    <td className="py-3 pr-4 text-slate-200">{b.visitor_name}</td>
                    <td className="py-3 pr-4 font-mono text-slate-300 tabular-nums">{b.locker_number}</td>
                    <td className="py-3 pr-4 capitalize">
                      <span className={b.status === 'overdue' ? 'text-red-400' : b.status === 'retrieved' ? 'text-emerald-400' : 'text-blue-400'}>
                        {b.status}
                      </span>
                    </td>
                    <td className="py-3 pr-4 font-mono text-slate-400 tabular-nums">{formatDateTime(b.deposit_at)}</td>
                    <td className="py-3 text-right">
                      {b.status !== 'retrieved' ? (
                        <button
                          type="button"
                          onClick={() => onStartRetrieval(b.booking_code)}
                          className="text-blue-400 hover:text-blue-300 font-medium"
                        >
                          Verify & Release
                        </button>
                      ) : (
                        <span className="text-slate-500">Released</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="p-4 rounded-xl bg-[#0B1325]/60 border border-slate-800/80 flex items-center gap-3 text-xs text-slate-400">
        <Shield className="w-4 h-4 text-slate-500 shrink-0" />
        <span>
          Staff role policy: System security settings, audit logs, verification overrides, and manual blind releases are restricted to protect custody integrity.
        </span>
      </div>
    </div>
  );
}
