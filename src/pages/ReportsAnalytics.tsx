import { useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { apiFetch, downloadProtectedCsv, formatDateTime } from '../lib/api';

interface AnalyticsData {
  byCategory: Array<{ category: string; count: number }>;
  bySize: Array<{ size: string; count: number }>;
  byStatus: Array<{ status: string; count: number }>;
  byLocation: Array<{ name: string; code: string; capacity: number; occupied: number; total_bookings: number }>;
  recentNotifications: Array<{
    id: number;
    channel: string;
    recipient_masked: string;
    status: string;
    message_preview: string;
    created_at: string;
  }>;
}

export function ReportsAnalytics() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    apiFetch<AnalyticsData>('/api/reports/analytics')
      .then((res) => setData(res))
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      await downloadProtectedCsv(
        '/api/reports/export?format=csv',
        `vaultflow-report-${new Date().toISOString().slice(0, 10)}.csv`
      );
    } finally {
      setExporting(false);
    }
  };

  if (loading || !data) {
    return <div className="py-16 text-center text-sm text-slate-400">Aggregating operational analytics...</div>;
  }

  const maxCat = Math.max(1, ...data.byCategory.map((c) => c.count));
  const maxSize = Math.max(1, ...data.bySize.map((s) => s.count));

  return (
    <div className="space-y-6">
      <div className="p-5 rounded-2xl bg-[#0B1325] border border-slate-800 flex flex-wrap items-center justify-between gap-4 no-print">
        <div>
          <h2 className="text-lg font-semibold text-white">Operational & Security Reports</h2>
          <p className="text-xs text-slate-400">Export anonymized booking records as CSV or print directly as PDF.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            {exporting ? 'Exporting...' : 'Export CSV'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / Save PDF
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-6 print-only-card">
        <section className="p-6 rounded-2xl bg-[#0B1325] border border-slate-800 space-y-4">
          <h3 className="text-base font-semibold text-white">Luggage Volume by Category</h3>
          <div className="space-y-3">
            {data.byCategory.map((item) => (
              <div key={item.category} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-200">{item.category}</span>
                  <span className="font-mono text-slate-300 tabular-nums">{item.count}</span>
                </div>
                <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-blue-500 rounded-full"
                    style={{ width: `${Math.round((item.count / maxCat) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="p-6 rounded-2xl bg-[#0B1325] border border-slate-800 space-y-4">
          <h3 className="text-base font-semibold text-white">Demand by Locker Size</h3>
          <div className="space-y-3">
            {data.bySize.map((item) => (
              <div key={item.size} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-200">{item.size}</span>
                  <span className="font-mono text-slate-300 tabular-nums">{item.count}</span>
                </div>
                <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 rounded-full"
                    style={{ width: `${Math.round((item.count / maxSize) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-3 pt-4 border-t border-slate-800">
            {data.byStatus.map((st) => (
              <div key={st.status} className="p-3 rounded-lg bg-[#060B16] border border-slate-800/80">
                <p className="text-xs text-slate-400 capitalize">{st.status}</p>
                <p className="font-mono text-xl font-semibold text-white tabular-nums mt-0.5">{st.count}</p>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="p-6 rounded-2xl bg-[#0B1325] border border-slate-800 space-y-4 print-only-card">
        <h3 className="text-base font-semibold text-white">Performance by Storage Counter</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Counter</th>
                <th className="py-2.5 pr-4 font-medium">Code</th>
                <th className="py-2.5 pr-4 font-medium text-right">Capacity</th>
                <th className="py-2.5 pr-4 font-medium text-right">Occupied</th>
                <th className="py-2.5 pr-4 font-medium text-right">Utilization</th>
                <th className="py-2.5 font-medium text-right">Cumulative Bookings</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {data.byLocation.map((loc) => (
                <tr key={loc.code}>
                  <td className="py-3 pr-4 font-medium text-slate-100">{loc.name}</td>
                  <td className="py-3 pr-4 font-mono text-slate-400">{loc.code}</td>
                  <td className="py-3 pr-4 text-right font-mono tabular-nums text-slate-300">{loc.capacity}</td>
                  <td className="py-3 pr-4 text-right font-mono tabular-nums text-blue-400">{loc.occupied}</td>
                  <td className="py-3 pr-4 text-right font-mono tabular-nums text-slate-200">
                    {loc.capacity > 0 ? `${Math.round((loc.occupied / loc.capacity) * 100)}%` : '0%'}
                  </td>
                  <td className="py-3 text-right font-mono tabular-nums text-white">{loc.total_bookings}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="p-6 rounded-2xl bg-[#0B1325] border border-slate-800 space-y-4 no-print">
        <div>
          <h3 className="text-base font-semibold text-white">Notification Dispatch Log</h3>
          <p className="text-xs text-slate-400">SMS and WhatsApp deposit alerts recorded against bookings</p>
        </div>
        {data.recentNotifications.length === 0 ? (
          <p className="text-xs text-slate-500 py-4">No outbound notifications logged yet. New deposits append entries here automatically.</p>
        ) : (
          <div className="divide-y divide-slate-800/70 text-xs">
            {data.recentNotifications.map((n) => (
              <div key={n.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono uppercase text-blue-400 mr-2">{n.channel}</span>
                  <span className="text-slate-200">{n.message_preview}</span>
                </div>
                <span className="font-mono text-slate-400 tabular-nums">
                  {n.status === 'queued_unconfigured' ? 'Pending gateway key' : n.status} · {formatDateTime(n.created_at)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
