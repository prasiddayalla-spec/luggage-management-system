import { useEffect, useState } from 'react';
import { UserPlus, AlertCircle, CheckCircle2 } from 'lucide-react';
import { apiFetch, formatDateTime } from '../lib/api';
import type { LocationItem } from '../types';

interface UserRow {
  id: number;
  full_name: string;
  email: string;
  role: 'admin' | 'staff';
  location_name: string | null;
  is_active: number;
  created_at: string;
}

export function UserManagement() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<'staff' | 'admin'>('staff');
  const [locationId, setLocationId] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadData = () => {
    Promise.all([
      apiFetch<{ users: UserRow[] }>('/api/users'),
      apiFetch<{ locations: LocationItem[] }>('/api/locations'),
    ])
      .then(([uRes, lRes]) => {
        setUsers(uRes.users);
        setLocations(lRes.locations);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load users.'));
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSaving(true);
    try {
      await apiFetch('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          email,
          password,
          role,
          locationId: locationId ? Number(locationId) : null,
        }),
      });
      setFullName('');
      setEmail('');
      setPassword('');
      setSuccess('Account created with scrypt-hashed credentials.');
      loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create user.');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (u: UserRow) => {
    setError(null);
    try {
      await apiFetch(`/api/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: u.is_active === 0 }),
      });
      loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update user status.');
    }
  };

  return (
    <div className="grid lg:grid-cols-12 gap-6 items-start">
      <section className="lg:col-span-5 p-6 rounded-2xl bg-[#0B1325] border border-slate-800 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-white">Create Staff or Admin Account</h2>
          <p className="text-xs text-slate-400">Assign least-privilege roles across storage counters.</p>
        </div>

        <form onSubmit={handleCreate} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">Full Name</label>
            <input
              type="text"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Suresh Verma"
              className="w-full px-3.5 py-2 text-sm rounded-lg bg-[#060B16] border border-slate-700 text-white focus:outline-none focus:border-blue-500"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">Email Address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="staff@vaultflow.org"
              className="w-full px-3.5 py-2 text-sm rounded-lg bg-[#060B16] border border-slate-700 text-white focus:outline-none focus:border-blue-500"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">Temporary Password (min 8 chars)</label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-3.5 py-2 text-sm rounded-lg bg-[#060B16] border border-slate-700 text-white focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as 'staff' | 'admin')}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#060B16] border border-slate-700 text-white focus:outline-none focus:border-blue-500"
              >
                <option value="staff">Counter Staff</option>
                <option value="admin">Administrator</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Assigned Counter</label>
              <select
                value={locationId}
                onChange={(e) => setLocationId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-[#060B16] border border-slate-700 text-white focus:outline-none focus:border-blue-500"
              >
                <option value="">All Counters</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={String(loc.id)}>
                    {loc.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
          {success && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors"
          >
            <UserPlus className="w-3.5 h-3.5" />
            {saving ? 'Creating...' : 'Create Account'}
          </button>
        </form>
      </section>

      <section className="lg:col-span-7 p-6 rounded-2xl bg-[#0B1325] border border-slate-800 space-y-4">
        <h2 className="text-base font-semibold text-white">Operator Directory ({users.length})</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Name / Email</th>
                <th className="py-2.5 pr-4 font-medium">Role</th>
                <th className="py-2.5 pr-4 font-medium">Status</th>
                <th className="py-2.5 pr-4 font-medium">Created</th>
                <th className="py-2.5 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="py-3 pr-4">
                    <p className="text-slate-100 font-medium">{u.full_name}</p>
                    <p className="text-slate-400">{u.email}</p>
                  </td>
                  <td className="py-3 pr-4 capitalize text-slate-200">{u.role}</td>
                  <td className="py-3 pr-4">
                    <span className={u.is_active ? 'text-emerald-400' : 'text-red-400'}>
                      {u.is_active ? 'Active' : 'Suspended'}
                    </span>
                  </td>
                  <td className="py-3 pr-4 font-mono text-slate-400 tabular-nums">{formatDateTime(u.created_at)}</td>
                  <td className="py-3 text-right">
                    <button
                      type="button"
                      onClick={() => toggleActive(u)}
                      className="px-2.5 py-1 rounded-md border border-slate-700 text-slate-200 hover:bg-slate-800 transition-colors"
                    >
                      {u.is_active ? 'Deactivate' : 'Reactivate'}
                    </button>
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
