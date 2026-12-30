import { useEffect, useState } from 'react';
import { ArrowRight, AlertTriangle, ShieldAlert } from 'lucide-react';
import { apiFetch, formatDateTime, formatDurationSince } from '../lib/api';
import type { DashboardSummary, PageId } from '../types';

interface AdminDashboardProps {
  onNavigate: (page: PageId) => void;
  onStartRetrieval: (code: string) => void;
}

export function AdminDashboard({ onNavigate, onStartRetrieval }: AdminDashboardProps) {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<DashboardSummary>('/api/dashboard/summary')
      .then((res) => setData(res))
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load dashboard summary.'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-24 rounded-xl bg-[#0B1325] border border-slate-800 animate-pulse" />
          ))}
        </div>
        <div className="h-72 rounded-2xl bg-[#0B1325] border border-slate-800 animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 rounded-2xl bg-red-500/10 border border-red-500/30 text-sm text-red-200">
        {error || 'Dashboard metrics unavailable.'}
      </div>
    );
  }

  const kpis = [
    { label: 'Total Lockers', value: data.kpis.totalLockers, tone: 'text-white' },
    { label: 'Available', value: data.kpis.availableLockers, tone: 'text-emerald-400' },
    { label: 'Occupied', value: data.kpis.occupiedLockers, tone: 'text-blue-400' },
    { label: 'Active Bookings', value: data.kpis.activeBookings, tone: 'text-white' },
    { label: "Today's Deposits", value: data.kpis.todayDeposits, tone: 'text-white' },
    { label: "Today's Retrievals", value: data.kpis.todayRetrievals, tone: 'text-emerald-400' },
  ];

  return (
    <div className="space-y-6">
      {/* 6 KPI Stat Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {kpis.map((item) => (
          <div key={item.label} className="p-4 rounded-xl bg-[#0B1325] border border-slate-800">
            <p className="text-xs text-slate-400">{item.label}</p>
            <p className={`font-mono text-2xl font-semibold tabular-nums mt-1.5 ${item.tone}`}>
              {item.value}
            </p>
          </div>
        ))}
      </div>

      {/* Location Occupancy & Size Breakdown */}
      <div className="grid lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 p-6 rounded-2xl bg-[#0B1325] border border-slate-800 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-white">Counter Occupancy Overview</h2>
              <p className="text-xs text-slate-400">Live allocation across centralized storage wings</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('lockers')}
              className="text-xs font-medium text-blue-400 hover:text-blue-300 inline-flex items-center gap-1 whitespace-nowrap"
            >
              Inspect 100 lockers <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-4 pt-1">
            {data.locationBreakdown.map((loc) => {
              const pct = loc.total > 0 ? Math.round((loc.occupied / loc.total) * 100) : 0;
              return (
                <div key={loc.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-200">
                      {loc.name} <span className="text-slate-500">· {loc.venue_type}</span>
                    </span>
                    <span className="font-mono text-slate-300 tabular-nums">
                      {loc.occupied}/{loc.total} occupied ({loc.available} free)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-blue-500 rounded-full transition-all duration-300"
                      style={{ width: `${Math.max(pct, loc.occupied > 0 ? 4 : 0)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-5 p-6 rounded-2xl bg-[#0B1325] border border-slate-800 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-white">Capacity by Locker Size</h2>
            <p className="text-xs text-slate-400">Automated allocation inventory balance</p>
          </div>
          <div className="space-y-3">
            {data.sizeBreakdown.map((sz) => (
              <div key={sz.size} className="p-3.5 rounded-xl bg-[#060B16] border border-slate-800/80 flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-white">{sz.size} Bays</p>
                  <p className="text-xs text-slate-400 tabular-nums">
                    {sz.occupied} occupied · {sz.maintenance} maintenance
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-mono text-lg font-semibold text-emerald-400 tabular-nums">{sz.available}</p>
                  <p className="text-[11px] text-slate-500">available of {sz.total}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Overdue Luggage & Failed Verification Feed */}
      <div className="grid lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 p-6 rounded-2xl bg-[#0B1325] border border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400" />
              <h2 className="text-base font-semibold text-white">
                Overdue Luggage ({data.kpis.overdueBookings})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs font-medium text-slate-400 hover:text-white"
            >
              View all bookings
            </button>
          </div>

          {data.overdueList.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">No overdue luggage items currently flagged.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400">
                    <th className="py-2 pr-3 font-medium">Token</th>
                    <th className="py-2 pr-3 font-medium">Visitor</th>
                    <th className="py-2 pr-3 font-medium">Locker</th>
                    <th className="py-2 pr-3 font-medium text-right">Duration</th>
                    <th className="py-2 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {data.overdueList.map((row) => (
                    <tr key={row.booking_code} className="hover:bg-slate-800/30">
                      <td className="py-2.5 pr-3 font-mono text-white tabular-nums">{row.booking_code}</td>
                      <td className="py-2.5 pr-3 text-slate-200">{row.visitor_name}</td>
                      <td className="py-2.5 pr-3 font-mono text-amber-400 tabular-nums">{row.locker_number}</td>
                      <td className="py-2.5 pr-3 text-right font-mono text-red-400 tabular-nums">
                        {formatDurationSince(row.deposit_at)}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => onStartRetrieval(row.booking_code)}
                          className="text-blue-400 hover:text-blue-300 font-medium whitespace-nowrap"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="lg:col-span-5 p-6 rounded-2xl bg-[#0B1325] border border-slate-800 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-red-400" />
              <h2 className="text-base font-semibold text-white">Failed Verification Events</h2>
            </div>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              {data.kpis.failedVerifications} total
            </span>
          </div>

          {data.failedEvents.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">No failed security checks logged.</p>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {data.failedEvents.map((ev) => (
                <div key={ev.id} className="py-3 first:pt-0 last:pb-0 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-medium text-red-300">{ev.entity_id || ev.action}</span>
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {formatDateTime(ev.created_at)}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">{ev.details}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Recent Activity */}
      <section className="p-6 rounded-2xl bg-[#0B1325] border border-slate-800 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">Recent Booking Activity</h2>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="text-xs font-medium text-blue-400 hover:text-blue-300"
          >
            Reports & CSV Export
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Token</th>
                <th className="py-2.5 pr-4 font-medium">Visitor</th>
                <th className="py-2.5 pr-4 font-medium">Locker</th>
                <th className="py-2.5 pr-4 font-medium">Category</th>
                <th className="py-2.5 pr-4 font-medium">Status</th>
                <th className="py-2.5 font-medium text-right">Deposited</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {data.recentBookings.map((b) => (
                <tr key={b.booking_code} className="hover:bg-slate-800/30 transition-colors">
                  <td className="py-3 pr-4 font-mono text-white tabular-nums">{b.booking_code}</td>
                  <td className="py-3 pr-4 text-slate-200">{b.visitor_name}</td>
                  <td className="py-3 pr-4 font-mono text-slate-300 tabular-nums">
                    {b.locker_number} · {b.size}
                  </td>
                  <td className="py-3 pr-4 text-slate-300">
                    {b.luggage_category}
                    {b.is_valuable === 1 && <span className="ml-1.5 text-[11px] text-amber-400">· Valuable</span>}
                  </td>
                  <td className="py-3 pr-4 capitalize">
                    <span
                      className={
                        b.status === 'retrieved'
                          ? 'text-emerald-400'
                          : b.status === 'overdue'
                            ? 'text-red-400 font-medium'
                            : 'text-blue-400'
                      }
                    >
                      {b.status}
                    </span>
                  </td>
                  <td className="py-3 text-right font-mono text-slate-400 tabular-nums">
                    {formatDateTime(b.deposit_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
