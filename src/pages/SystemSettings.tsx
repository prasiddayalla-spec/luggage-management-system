import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Save, CheckCircle2, AlertCircle, Lock, Cloud, RefreshCw, LogOut } from 'lucide-react';
import { apiFetch, formatDateTime } from '../lib/api';
import { auth, signInWithGoogle, signOutCloud } from '../lib/firebase';
import { fetchCloudCounts, syncSnapshotToFirestore } from '../lib/cloudSync';

interface AuditRow {
  id: number;
  actor_name: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: string;
  severity: 'info' | 'warning' | 'critical';
  created_at: string;
}

interface SystemSettingsProps {
  onSettingsChanged: () => void;
}

export function SystemSettings({ onSettingsChanged }: SystemSettingsProps) {
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [integrations, setIntegrations] = useState({
    geminiConfigured: false,
    smsConfigured: false,
    whatsappConfigured: false,
  });
  const [logs, setLogs] = useState<AuditRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cloudUser, setCloudUser] = useState<User | null>(auth.currentUser);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudMsg, setCloudMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [cloudCounts, setCloudCounts] = useState<{ locations: number; lockers: number; bookings: number } | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setCloudUser(u);
      if (u?.emailVerified) {
        fetchCloudCounts().then(setCloudCounts).catch(() => undefined);
      } else {
        setCloudCounts(null);
      }
    });
    return unsubscribe;
  }, []);

  const handleCloudSignIn = async () => {
    setCloudBusy(true);
    setCloudMsg(null);
    try {
      const signedIn = await signInWithGoogle();
      setCloudUser(signedIn);
      const counts = await fetchCloudCounts();
      setCloudCounts(counts);
      setCloudMsg({ ok: true, text: `Connected as ${signedIn.email}.` });
    } catch (err) {
      setCloudMsg({ ok: false, text: err instanceof Error ? err.message : 'Google sign-in failed.' });
    } finally {
      setCloudBusy(false);
    }
  };

  const handleCloudSync = async () => {
    setCloudBusy(true);
    setCloudMsg(null);
    try {
      const res = await syncSnapshotToFirestore();
      setCloudCounts({
        locations: res.locationsSynced,
        lockers: res.lockersSynced,
        bookings: res.bookingsSynced,
      });
      setCloudMsg({
        ok: true,
        text: `Synced ${res.locationsSynced} locations, ${res.lockersSynced} lockers, ${res.bookingsSynced} bookings, and ${res.settingsSynced} settings.`,
      });
    } catch (err) {
      setCloudMsg({ ok: false, text: err instanceof Error ? err.message : 'Cloud sync failed.' });
    } finally {
      setCloudBusy(false);
    }
  };

  const handleCloudSignOut = async () => {
    await signOutCloud();
    setCloudUser(null);
    setCloudCounts(null);
    setCloudMsg(null);
  };

  const loadAll = () => {
    Promise.all([
      apiFetch<{ settings: Record<string, string>; integrations: typeof integrations }>('/api/settings'),
      apiFetch<{ logs: AuditRow[] }>('/api/audit-logs'),
    ])
      .then(([sRes, aRes]) => {
        setSettings(sRes.settings);
        setIntegrations(sRes.integrations);
        setLogs(aRes.logs);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load settings.'));
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    setError(null);
    try {
      await apiFetch('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({ settings }),
      });
      setSavedMsg('System security and policy settings saved.');
      onSettingsChanged();
      loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const setField = (key: string, value: string) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  return (
    <div className="space-y-6">
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleSave} className="lg:col-span-7 p-6 rounded-2xl bg-[#0B1325] border border-slate-800 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-white">Operational & Security Policies</h2>
            <p className="text-xs text-slate-400">Changes apply immediately across all storage counters and verification gates.</p>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5 sm:col-span-2">
              <label className="block text-xs font-medium text-slate-300">Organization Name</label>
              <input
                type="text"
                value={settings.organization_name || ''}
                onChange={(e) => setField('organization_name', e.target.value)}
                className="w-full px-3.5 py-2 text-sm rounded-lg bg-[#060B16] border border-slate-700 text-white focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Overdue Threshold (hours)</label>
              <input
                type="number"
                min={1}
                max={72}
                value={settings.overdue_threshold_hours || '12'}
                onChange={(e) => setField('overdue_threshold_hours', e.target.value)}
                className="w-full px-3.5 py-2 text-sm font-mono tabular-nums rounded-lg bg-[#060B16] border border-slate-700 text-white focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Max Failed Attempts Before Lockout</label>
              <input
                type="number"
                min={2}
                max={10}
                value={settings.max_verification_attempts || '3'}
                onChange={(e) => setField('max_verification_attempts', e.target.value)}
                className="w-full px-3.5 py-2 text-sm font-mono tabular-nums rounded-lg bg-[#060B16] border border-slate-700 text-white focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Lockout Duration (minutes)</label>
              <input
                type="number"
                min={1}
                max={120}
                value={settings.lockout_minutes || '15'}
                onChange={(e) => setField('lockout_minutes', e.target.value)}
                className="w-full px-3.5 py-2 text-sm font-mono tabular-nums rounded-lg bg-[#060B16] border border-slate-700 text-white focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-300">Data Retention Policy (days)</label>
              <input
                type="number"
                min={7}
                max={365}
                value={settings.data_retention_days || '30'}
                onChange={(e) => setField('data_retention_days', e.target.value)}
                className="w-full px-3.5 py-2 text-sm font-mono tabular-nums rounded-lg bg-[#060B16] border border-slate-700 text-white focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-800">
            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-200">Peak-Day & Festival Mode</p>
                <p className="text-xs text-slate-400">Highlight high-throughput operations across all staff terminals.</p>
              </div>
              <input
                type="checkbox"
                checked={settings.festival_peak_mode === 'true'}
                onChange={(e) => setField('festival_peak_mode', e.target.checked ? 'true' : 'false')}
                className="w-4 h-4 accent-blue-600"
              />
            </label>

            <label className="flex items-center justify-between gap-4 cursor-pointer rounded-xl border border-cyan-500/20 bg-cyan-500/5 p-3">
              <div>
                <p className="text-sm font-medium text-cyan-200">Rush Mode (OTP-Only + Worker Visual Check)</p>
                <p className="text-xs text-slate-400">
                  Allows standard luggage release with mobile/OTP verification plus staff visual face confirmation. Valuable items (including Electronics &amp; Valuables) always require both automated face + OTP verification.
                </p>
              </div>
              <input
                type="checkbox"
                checked={settings.rush_mode === 'true'}
                onChange={(e) => setField('rush_mode', e.target.checked ? 'true' : 'false')}
                className="w-4 h-4 accent-cyan-500 shrink-0"
              />
            </label>

            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-200">SMS Deposit &amp; e-Receipt Notifications</p>
                <p className="text-xs text-slate-400">Dispatch outbound SMS e-receipts (uses Twilio env credentials when set).</p>
              </div>
              <input
                type="checkbox"
                checked={settings.sms_notifications_enabled === 'true'}
                onChange={(e) => setField('sms_notifications_enabled', e.target.checked ? 'true' : 'false')}
                className="w-4 h-4 accent-blue-600"
              />
            </label>

            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <p className="text-sm font-medium text-slate-200">WhatsApp e-Receipt Notifications</p>
                <p className="text-xs text-slate-400">Allow outbound WhatsApp e-receipt delivery (uses Twilio WhatsApp sender when set).</p>
              </div>
              <input
                type="checkbox"
                checked={settings.whatsapp_notifications_enabled === 'true'}
                onChange={(e) => setField('whatsapp_notifications_enabled', e.target.checked ? 'true' : 'false')}
                className="w-4 h-4 accent-blue-600"
              />
            </label>
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
              <AlertCircle className="w-4 h-4" />
              <span>{error}</span>
            </div>
          )}
          {savedMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
              <CheckCircle2 className="w-4 h-4" />
              <span>{savedMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Settings'}
          </button>
        </form>

        <div className="lg:col-span-5 space-y-6">
          <section className="p-6 rounded-2xl bg-[#0B1325] border border-slate-800 space-y-4">
            <h3 className="text-base font-semibold text-white">Connected Verification Services</h3>
            <div className="space-y-3 text-xs">
              <div className="p-3.5 rounded-xl bg-[#060B16] border border-slate-800 flex items-center justify-between">
                <span className="text-slate-200">Face & Liveness Engine</span>
                <span className={integrations.geminiConfigured ? 'text-emerald-400 font-medium' : 'text-amber-400'}>
                  {integrations.geminiConfigured ? 'Active' : 'Missing Key'}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-[#060B16] border border-slate-800 flex items-center justify-between">
                <span className="text-slate-200">SMS OTP Gateway</span>
                <span className={integrations.smsConfigured ? 'text-emerald-400 font-medium' : 'text-slate-400'}>
                  {integrations.smsConfigured ? 'Configured' : 'Unconfigured'}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-[#060B16] border border-slate-800 flex items-center justify-between">
                <span className="text-slate-200">WhatsApp Business Alerts</span>
                <span className={integrations.whatsappConfigured ? 'text-emerald-400 font-medium' : 'text-slate-400'}>
                  {integrations.whatsappConfigured ? 'Configured' : 'Unconfigured'}
                </span>
              </div>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Provider API keys are configured exclusively in server environment variables and are never entered or displayed in the browser.
            </p>
          </section>

          <section className="p-6 rounded-2xl bg-[#0B1325] border border-slate-800 space-y-4">
            <div className="flex items-center gap-2">
              <Cloud className="w-4 h-4 text-blue-400" />
              <h3 className="text-base font-semibold text-white">Cloud Database Sync</h3>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Back up locations, locker inventory, settings, and masked booking records to your hosted Firebase Firestore database. Raw phone numbers and photos remain strictly on the server.
            </p>

            {cloudUser ? (
              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-[#060B16] border border-slate-800 text-xs space-y-1">
                  <p className="text-slate-200 font-medium truncate">{cloudUser.displayName || cloudUser.email}</p>
                  <p className="text-slate-400 truncate">{cloudUser.email}</p>
                  {cloudCounts && (
                    <p className="text-slate-500 font-mono tabular-nums pt-1">
                      {cloudCounts.locations} locations · {cloudCounts.lockers} lockers · {cloudCounts.bookings} bookings
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={cloudBusy}
                    onClick={handleCloudSync}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors disabled:opacity-60 whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${cloudBusy ? 'animate-spin' : ''}`} />
                    {cloudBusy ? 'Syncing...' : 'Sync Data to Cloud'}
                  </button>
                  <button
                    type="button"
                    disabled={cloudBusy}
                    onClick={handleCloudSignOut}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Disconnect
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={cloudBusy}
                onClick={handleCloudSignIn}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors disabled:opacity-60"
              >
                <Cloud className="w-3.5 h-3.5" />
                {cloudBusy ? 'Connecting...' : 'Sign in with Google to Sync'}
              </button>
            )}

            {cloudMsg && (
              <div
                className={`rounded-lg border px-3 py-2 text-xs ${
                  cloudMsg.ok
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                    : 'border-red-500/30 bg-red-500/10 text-red-300'
                }`}
              >
                {cloudMsg.text}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Immutable Audit Log Viewer */}
      <section className="p-6 rounded-2xl bg-[#0B1325] border border-slate-800 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Lock className="w-4 h-4 text-blue-400" />
              Immutable Security Audit Log
            </h2>
            <p className="text-xs text-slate-400">Read-only ledger of every deposit, verification check, lockout, and release.</p>
          </div>
          <span className="font-mono text-xs text-slate-400 tabular-nums">{logs.length} events</span>
        </div>

        <div className="overflow-x-auto max-h-96 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-[#0B1325]">
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2.5 pr-4 font-medium">Timestamp</th>
                <th className="py-2.5 pr-4 font-medium">Action</th>
                <th className="py-2.5 pr-4 font-medium">Actor</th>
                <th className="py-2.5 pr-4 font-medium">Reference</th>
                <th className="py-2.5 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {logs.map((row) => (
                <tr key={row.id}>
                  <td className="py-2.5 pr-4 font-mono text-slate-400 tabular-nums whitespace-nowrap">
                    {formatDateTime(row.created_at)}
                  </td>
                  <td className="py-2.5 pr-4 font-mono whitespace-nowrap">
                    <span
                      className={
                        row.severity === 'critical'
                          ? 'text-red-400'
                          : row.severity === 'warning'
                            ? 'text-amber-400'
                            : 'text-blue-300'
                      }
                    >
                      {row.action}
                    </span>
                  </td>
                  <td className="py-2.5 pr-4 text-slate-200 whitespace-nowrap">
                    {row.actor_name} <span className="text-slate-500">({row.actor_role})</span>
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-slate-300 whitespace-nowrap">{row.entity_id || '—'}</td>
                  <td className="py-2.5 text-slate-400">{row.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
