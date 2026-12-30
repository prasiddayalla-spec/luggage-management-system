import { useEffect, useState } from 'react';
import { Search, Printer, ScanFace } from 'lucide-react';
import { apiFetch, formatDateTime } from '../lib/api';
import type { BookingRecord, ReceiptData } from '../types';

interface BookingHistoryProps {
  onShowReceipt: (receipt: ReceiptData) => void;
  onStartRetrieval: (code: string) => void;
}

export function BookingHistory({ onShowReceipt, onStartRetrieval }: BookingHistoryProps) {
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  const loadBookings = (q = query, st = statusFilter) => {
    setLoading(true);
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (st !== 'all') params.set('status', st);
    apiFetch<{ bookings: BookingRecord[] }>(`/api/bookings?${params.toString()}`)
      .then((res) => setBookings(res.bookings))
      .catch(() => undefined)
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadBookings('', statusFilter);
  }, [statusFilter]);

  const openReceipt = (b: BookingRecord) => {
    onShowReceipt({
      type: b.status === 'retrieved' ? 'retrieval' : 'deposit',
      bookingCode: b.booking_code,
      receiptCode: b.retrieval_receipt_code || undefined,
      visitorName: b.visitor_name,
      mobileMasked: b.mobile_masked,
      lockerNumber: b.locker_number,
      lockerSize: b.locker_size,
      locationName: b.location_name,
      luggageCategory: b.luggage_category,
      luggageDescription: b.luggage_description,
      depositAt: b.deposit_at,
      retrievedAt: b.retrieval_at || undefined,
      faceConfidence: b.face_confidence,
      verificationMethod:
        b.release_mode === 'rush_otp_visual'
          ? `Rush Mode: ${b.otp_verified_type === 'sms_6digit' ? '6-digit SMS OTP' : 'Last-4 Mobile Check'} + Worker Visual Face Check`
          : b.otp_verified_type === 'sms_6digit'
            ? 'Dual Gate: AI Face + 6-digit SMS OTP'
            : 'Dual Gate: AI Face + Last-4 Mobile Check',
      luggageImageUrl: b.luggage_image_url,
    });
  };

  return (
    <div className="space-y-5">
      <div className="p-4 rounded-xl bg-[#0B1325] border border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadBookings(query, statusFilter);
          }}
          className="flex items-center gap-2 flex-1 min-w-[260px] max-w-md"
        >
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search booking token, visitor, locker, or mobile..."
              className="w-full pl-8 pr-3 py-2 text-xs rounded-lg bg-[#060B16] border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
            />
          </div>
          <button
            type="submit"
            className="px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors"
          >
            Search
          </button>
        </form>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#060B16] border border-slate-800">
          {(['all', 'active', 'overdue', 'retrieved'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors ${
                statusFilter === st ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-white'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-2xl bg-[#0B1325] border border-slate-800 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-slate-400">
              <th className="py-3 px-4 font-medium">Token</th>
              <th className="py-3 px-4 font-medium">Visitor & Mobile</th>
              <th className="py-3 px-4 font-medium">Locker</th>
              <th className="py-3 px-4 font-medium">Luggage</th>
              <th className="py-3 px-4 font-medium">Verification</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-4 font-medium">Deposited</th>
              <th className="py-3 px-4 font-medium text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {loading ? (
              <tr>
                <td colSpan={8} className="py-10 text-center text-slate-500">Loading booking records...</td>
              </tr>
            ) : bookings.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-10 text-center text-slate-500">No bookings match your search.</td>
              </tr>
            ) : (
              bookings.map((b) => (
                <tr key={b.booking_code} className="hover:bg-slate-800/30 transition-colors">
                  <td className="py-3 px-4 font-mono font-medium text-white tabular-nums whitespace-nowrap">
                    {b.booking_code}
                  </td>
                  <td className="py-3 px-4">
                    <p className="text-slate-100 font-medium">{b.visitor_name}</p>
                    <p className="font-mono text-[11px] text-slate-400 tabular-nums">{b.mobile_masked}</p>
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-200 tabular-nums whitespace-nowrap">
                    {b.locker_number} · {b.locker_size}
                  </td>
                  <td className="py-3 px-4 text-slate-300 max-w-[200px] truncate">
                    {b.luggage_category}
                    {b.is_valuable === 1 && <span className="ml-1.5 text-[11px] text-amber-400">· Valuable</span>}
                  </td>
                  <td className="py-3 px-4 text-slate-400 whitespace-nowrap">
                    {b.face_verified ? 'Face ✓' : b.manual_face_check ? 'Visual ✓' : 'Face —'} · {b.otp_verified ? 'Mobile ✓' : 'Mobile —'}
                  </td>
                  <td className="py-3 px-4 capitalize whitespace-nowrap">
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
                  <td className="py-3 px-4 font-mono text-slate-400 tabular-nums whitespace-nowrap">
                    {formatDateTime(b.deposit_at)}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                    <button
                      type="button"
                      onClick={() => openReceipt(b)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-700 text-slate-200 hover:bg-slate-800 transition-colors"
                    >
                      <Printer className="w-3 h-3" /> Receipt
                    </button>
                    {b.status !== 'retrieved' && (
                      <button
                        type="button"
                        onClick={() => onStartRetrieval(b.booking_code)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-600/20 border border-blue-500/40 text-blue-300 hover:bg-blue-600/30 transition-colors"
                      >
                        <ScanFace className="w-3 h-3" /> Retrieve
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
