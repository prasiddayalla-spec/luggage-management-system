import { useEffect, useState } from 'react';
import { Wrench, X, ScanFace, Grid3X3, List } from 'lucide-react';
import { apiFetch, formatDateTime, formatDurationSince } from '../lib/api';
import type { AuthUser, LocationItem, LockerItem } from '../types';

interface LockerManagementProps {
  user: AuthUser;
  onStartRetrieval: (bookingCode: string) => void;
}

export function LockerManagement({ user, onStartRetrieval }: LockerManagementProps) {
  const [lockers, setLockers] = useState<LockerItem[]>([]);
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [locFilter, setLocFilter] = useState<string>('all');
  const [sizeFilter, setSizeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selected, setSelected] = useState<LockerItem | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (locFilter !== 'all') params.set('locationId', locFilter);
    if (sizeFilter !== 'all') params.set('size', sizeFilter);
    if (statusFilter !== 'all') params.set('status', statusFilter);

    Promise.all([
      apiFetch<{ lockers: LockerItem[] }>(`/api/lockers?${params.toString()}`),
      apiFetch<{ locations: LocationItem[] }>('/api/locations'),
    ])
      .then(([lRes, locRes]) => {
        setLockers(lRes.lockers);
        setLocations(locRes.locations);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load lockers.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, [locFilter, sizeFilter, statusFilter]);

  const toggleMaintenance = async (locker: LockerItem) => {
    setBusyId(locker.id);
    setError(null);
    const nextStatus = locker.status === 'maintenance' ? 'available' : 'maintenance';
    try {
      await apiFetch(`/api/lockers/${locker.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setSelected(null);
      loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update locker status.');
    } finally {
      setBusyId(null);
    }
  };

  const counts = {
    total: lockers.length,
    available: lockers.filter((l) => l.status === 'available').length,
    occupied: lockers.filter((l) => l.status === 'occupied').length,
    maintenance: lockers.filter((l) => l.status === 'maintenance').length,
  };

  const statusStyles = (status: string) => {
    if (status === 'available') return 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300 hover:border-emerald-400';
    if (status === 'occupied') return 'bg-blue-600/15 border-blue-500/40 text-blue-200 hover:border-blue-400';
    return 'bg-amber-500/10 border-amber-500/30 text-amber-300 hover:border-amber-400';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl bg-[#0B1325] border border-slate-800">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={locFilter}
            onChange={(e) => setLocFilter(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-lg bg-[#060B16] border border-slate-700 text-slate-200 focus:outline-none focus:border-blue-500"
          >
            <option value="all">All Counters</option>
            {locations.map((loc) => (
              <option key={loc.id} value={String(loc.id)}>
                {loc.name}
              </option>
            ))}
          </select>

          <select
            value={sizeFilter}
            onChange={(e) => setSizeFilter(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-lg bg-[#060B16] border border-slate-700 text-slate-200 focus:outline-none focus:border-blue-500"
          >
            <option value="all">All Sizes</option>
            <option value="Small">Small</option>
            <option value="Medium">Medium</option>
            <option value="Large">Large</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-lg bg-[#060B16] border border-slate-700 text-slate-200 focus:outline-none focus:border-blue-500"
          >
            <option value="all">All Statuses</option>
            <option value="available">Available</option>
            <option value="occupied">Occupied</option>
            <option value="maintenance">Maintenance</option>
          </select>
        </div>

        <div className="flex items-center gap-4">
          <div className="hidden md:flex items-center gap-3 text-xs text-slate-400 tabular-nums">
            <span>Showing {counts.total}</span>
            <span>·</span>
            <span className="text-emerald-400">{counts.available} Vacant</span>
            <span>·</span>
            <span className="text-blue-400">{counts.occupied} Occupied</span>
            <span>·</span>
            <span className="text-amber-400">{counts.maintenance} Maint.</span>
          </div>
          <div className="flex items-center p-0.5 rounded-lg bg-[#060B16] border border-slate-800">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded-md transition-colors ${viewMode === 'grid' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'}`}
              aria-label="Grid view"
            >
              <Grid3X3 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`p-1.5 rounded-md transition-colors ${viewMode === 'table' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'}`}
              aria-label="Table view"
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-16 text-center text-sm text-slate-400">Loading 100-locker inventory...</div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-10 gap-2.5">
          {lockers.map((locker) => (
            <button
              key={locker.id}
              type="button"
              onClick={() => setSelected(locker)}
              className={`p-3 rounded-xl border text-left transition-colors ${statusStyles(locker.status)}`}
            >
              <p className="font-mono text-xs font-semibold tabular-nums">{locker.locker_number}</p>
              <p className="text-[11px] opacity-80 mt-1">{locker.size}</p>
              <p className="text-[11px] font-medium capitalize mt-1.5 truncate">
                {locker.booking_status === 'overdue' ? 'Overdue' : locker.status}
              </p>
            </button>
          ))}
        </div>
      ) : (
        <div className="rounded-2xl bg-[#0B1325] border border-slate-800 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-3 px-4 font-medium">Locker</th>
                <th className="py-3 px-4 font-medium">Counter</th>
                <th className="py-3 px-4 font-medium">Size</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium">Visitor / Token</th>
                <th className="py-3 px-4 font-medium text-right">Deposited</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {lockers.map((lk) => (
                <tr
                  key={lk.id}
                  onClick={() => setSelected(lk)}
                  className="hover:bg-slate-800/35 cursor-pointer transition-colors"
                >
                  <td className="py-2.5 px-4 font-mono font-semibold text-white tabular-nums">{lk.locker_number}</td>
                  <td className="py-2.5 px-4 text-slate-300">{lk.location_name}</td>
                  <td className="py-2.5 px-4 text-slate-300">{lk.size}</td>
                  <td className="py-2.5 px-4 capitalize">
                    <span
                      className={
                        lk.booking_status === 'overdue'
                          ? 'text-red-400 font-medium'
                          : lk.status === 'available'
                            ? 'text-emerald-400'
                            : lk.status === 'occupied'
                              ? 'text-blue-400'
                              : 'text-amber-400'
                      }
                    >
                      {lk.booking_status === 'overdue' ? 'Overdue' : lk.status}
                    </span>
                  </td>
                  <td className="py-2.5 px-4 text-slate-300">
                    {lk.visitor_name ? `${lk.visitor_name} · ${lk.booking_code}` : '—'}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono text-slate-400 tabular-nums">
                    {lk.deposit_at ? formatDateTime(lk.deposit_at) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#0B1325] border border-slate-700 overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-mono text-lg font-semibold text-white tabular-nums">
                  Locker {selected.locker_number}
                </h3>
                <p className="text-xs text-slate-400">
                  {selected.location_name} · {selected.size} bay
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">Current Status</span>
                <span
                  className={`text-xs font-medium capitalize ${
                    selected.booking_status === 'overdue'
                      ? 'text-red-400'
                      : selected.status === 'available'
                        ? 'text-emerald-400'
                        : selected.status === 'occupied'
                          ? 'text-blue-400'
                          : 'text-amber-400'
                  }`}
                >
                  {selected.booking_status === 'overdue' ? 'Occupied · Overdue' : selected.status}
                </span>
              </div>

              {selected.status === 'occupied' && selected.booking_code ? (
                <div className="space-y-3 pt-2 border-t border-slate-800">
                  <div>
                    <p className="text-xs text-slate-400">Booking Token</p>
                    <p className="font-mono font-medium text-white tabular-nums">{selected.booking_code}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <p className="text-xs text-slate-400">Visitor</p>
                      <p className="text-slate-100">{selected.visitor_name}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Mobile (Masked)</p>
                      <p className="font-mono text-xs text-slate-200 tabular-nums">{selected.mobile_masked}</p>
                    </div>
                  </div>
                  <div>
                    <p className="text-xs text-slate-400">Luggage ({selected.luggage_category})</p>
                    <p className="text-xs text-slate-200 mt-0.5">{selected.luggage_description}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <p className="text-xs text-slate-400">Deposited</p>
                      <p className="font-mono text-xs text-slate-300 tabular-nums">
                        {formatDateTime(selected.deposit_at)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-400">Duration</p>
                      <p className="font-mono text-xs text-slate-300 tabular-nums">
                        {formatDurationSince(selected.deposit_at)}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const code = selected.booking_code!;
                      setSelected(null);
                      onStartRetrieval(code);
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors"
                  >
                    <ScanFace className="w-4 h-4" />
                    Start Dual Verification Retrieval
                  </button>
                </div>
              ) : (
                <div className="space-y-3 pt-2 border-t border-slate-800">
                  <p className="text-xs text-slate-400">
                    {selected.status === 'available'
                      ? 'This locker is empty and ready for automated allocation.'
                      : 'This locker is offline for inspection or maintenance.'}
                  </p>
                  {user.role === 'admin' && (
                    <button
                      type="button"
                      disabled={busyId === selected.id}
                      onClick={() => toggleMaintenance(selected)}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 transition-colors"
                    >
                      <Wrench className="w-3.5 h-3.5" />
                      {selected.status === 'maintenance' ? 'Return to Available Inventory' : 'Mark as Maintenance'}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
