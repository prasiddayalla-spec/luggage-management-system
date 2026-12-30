import { useEffect, useState } from 'react';
import { PackageCheck, Search, ShieldCheck, ShieldAlert, CheckCircle2, AlertCircle, ScanFace, Smartphone } from 'lucide-react';
import { apiFetch, formatDateTime } from '../lib/api';
import type { BookingRecord, ReceiptData } from '../types';
import { AuthImage } from '../components/AuthImage';

interface LuggageRetrievalProps {
  activeBookingCode: string;
  onSelectBookingCode: (code: string) => void;
  onNavigateVerifyFace: (code: string) => void;
  onNavigateVerifyMobile: (code: string) => void;
  onShowReceipt: (receipt: ReceiptData) => void;
}

export function LuggageRetrieval({
  activeBookingCode,
  onSelectBookingCode,
  onNavigateVerifyFace,
  onNavigateVerifyMobile,
  onShowReceipt,
}: LuggageRetrievalProps) {
  const [searchCode, setSearchCode] = useState(activeBookingCode);
  const [booking, setBooking] = useState<BookingRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [releasing, setReleasing] = useState(false);
  const [workerFaceConfirmed, setWorkerFaceConfirmed] = useState(false);

  const lookupBooking = async (code: string) => {
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    setError(null);
    setWorkerFaceConfirmed(false);
    try {
      const res = await apiFetch<{ booking: BookingRecord }>(`/api/bookings/${encodeURIComponent(clean)}`);
      setBooking(res.booking);
      onSelectBookingCode(res.booking.booking_code);
    } catch (err) {
      setBooking(null);
      setError(err instanceof Error ? err.message : 'Booking not found.');
    }
  };

  useEffect(() => {
    if (activeBookingCode) {
      setSearchCode(activeBookingCode);
      lookupBooking(activeBookingCode);
    }
  }, [activeBookingCode]);

  const handleRelease = async () => {
    if (!booking) return;
    setReleasing(true);
    setError(null);
    try {
      const res = await apiFetch<{
        receipt: {
          receiptCode: string;
          bookingCode: string;
          visitorName: string;
          mobileMasked: string;
          lockerNumber: string;
          lockerSize: string;
          locationName: string;
          luggageCategory: string;
          luggageDescription: string;
          depositAt: string;
          retrievedAt: string;
          faceConfidence: number | null;
          verificationMethod: string;
          releasedBy: string;
        };
      }>(`/api/bookings/${encodeURIComponent(booking.booking_code)}/retrieve`, {
        method: 'POST',
        body: JSON.stringify({ workerFaceConfirmed }),
      });

      const receipt: ReceiptData = {
        type: 'retrieval',
        ...res.receipt,
      };
      onShowReceipt(receipt);
      await lookupBooking(booking.booking_code);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Release blocked by security gate.');
    } finally {
      setReleasing(false);
    }
  };

  const gate1Passed = Boolean(booking?.face_verified && booking?.face_liveness_passed);
  const gate2Passed = Boolean(booking?.otp_verified);
  const isValuable = Boolean(booking?.is_valuable);
  const rushVisualAllowed = Boolean(booking?.rush_mode_active && !isValuable);
  const faceRequirementMet = gate1Passed || (rushVisualAllowed && workerFaceConfirmed);
  const readyToRelease = Boolean(booking && booking.status !== 'retrieved' && gate2Passed && faceRequirementMet);

  return (
    <div className="space-y-6">
      <div className="p-5 rounded-2xl bg-[#0B1325] border border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-blue-400">
            {rushVisualAllowed ? 'Rush Mode Release Console' : 'Dual-Gate Release Console'}
          </p>
          <h2 className="text-lg font-semibold text-white mt-0.5">Final Luggage Retrieval</h2>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            lookupBooking(searchCode);
          }}
          className="flex items-center gap-2"
        >
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchCode}
              onChange={(e) => setSearchCode(e.target.value.toUpperCase())}
              placeholder="Booking token (VF-...)"
              className="pl-8 pr-3 py-2 text-xs font-mono uppercase rounded-lg bg-[#060B16] border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 w-56"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors"
          >
            Lookup
          </button>
        </form>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {!booking ? (
        <div className="py-16 px-6 rounded-2xl bg-[#0B1325] border border-slate-800 text-center space-y-2">
          <PackageCheck className="w-9 h-9 text-slate-600 mx-auto" />
          <p className="text-sm font-medium text-slate-200">Lookup a booking token to verify release eligibility</p>
          <p className="text-xs text-slate-400">
            Luggage release is enforced server-side and remains blocked until both checks pass.
          </p>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-7 p-6 rounded-2xl bg-[#0B1325] border border-slate-800 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <p className="font-mono text-xl font-semibold text-white tabular-nums">{booking.booking_code}</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  {booking.visitor_name} · {booking.mobile_masked} · {booking.location_name}
                  {isValuable && <span className="text-amber-400 font-medium"> · Valuable Item</span>}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-400">Allocated Locker</p>
                <p className="font-mono text-xl font-bold text-blue-400 tabular-nums">{booking.locker_number}</p>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <p className="text-xs text-slate-400 mb-2">Registered Visitor Portrait</p>
                <AuthImage
                  src={booking.face_image_url}
                  alt="Registered visitor"
                  className="w-full aspect-[4/3] object-cover rounded-xl border border-slate-800"
                  fallbackLabel="No visitor photo enrolled"
                />
              </div>
              <div>
                <p className="text-xs text-slate-400 mb-2">Registered Luggage ({booking.luggage_category})</p>
                <AuthImage
                  src={booking.luggage_image_url}
                  alt="Registered luggage"
                  className="w-full aspect-[4/3] object-cover rounded-xl border border-slate-800"
                  fallbackLabel="No luggage photo enrolled"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 pt-3 border-t border-slate-800 text-xs">
              <div>
                <p className="text-slate-400">Description</p>
                <p className="text-slate-200 mt-0.5">{booking.luggage_description}</p>
              </div>
              <div>
                <p className="text-slate-400">Deposit Time</p>
                <p className="font-mono text-slate-200 tabular-nums mt-0.5">{formatDateTime(booking.deposit_at)}</p>
              </div>
              <div>
                <p className="text-slate-400">Status</p>
                <p className={`capitalize font-medium mt-0.5 ${booking.status === 'retrieved' ? 'text-emerald-400' : booking.status === 'overdue' ? 'text-red-400' : 'text-blue-400'}`}>
                  {booking.status}
                </p>
              </div>
            </div>
          </section>

          <section className="lg:col-span-5 p-6 rounded-2xl bg-[#0B1325] border border-slate-800 space-y-5">
            <div>
              <h3 className="text-base font-semibold text-white">Security Gate Status</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {isValuable
                  ? `Valuable item — both AI face verification and mobile/OTP are mandatory before releasing locker ${booking.locker_number}.`
                  : rushVisualAllowed
                    ? `Rush Mode active — OTP verification plus worker visual confirmation of the registered portrait unlocks locker ${booking.locker_number}.`
                    : `Both independent verification factors must pass before releasing locker ${booking.locker_number}.`}
              </p>
            </div>

            <div className="space-y-3">
              <div
                className={`p-4 rounded-xl border flex items-center justify-between gap-3 ${
                  gate1Passed
                    ? 'bg-emerald-500/10 border-emerald-500/30'
                    : rushVisualAllowed && workerFaceConfirmed
                      ? 'bg-cyan-500/10 border-cyan-500/30'
                      : 'bg-[#060B16] border-slate-800'
                }`}
              >
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-white flex items-center gap-1.5">
                    <ScanFace className="w-4 h-4 text-blue-400" />
                    Gate 1: Face &amp; Liveness
                  </p>
                  <p
                    className={`text-xs ${
                      gate1Passed
                        ? 'text-emerald-400'
                        : rushVisualAllowed && workerFaceConfirmed
                          ? 'text-cyan-300'
                          : 'text-slate-400'
                    }`}
                  >
                    {gate1Passed
                      ? `Passed (${Math.round((booking.face_confidence || 0) * 100)}% match)`
                      : rushVisualAllowed
                        ? workerFaceConfirmed
                          ? 'Confirmed visually by worker (Rush Mode)'
                          : 'Optional AI check or visual confirmation below'
                        : 'Verification required'}
                  </p>
                </div>
                {!gate1Passed && booking.status !== 'retrieved' ? (
                  <button
                    type="button"
                    onClick={() => onNavigateVerifyFace(booking.booking_code)}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 text-white transition-colors whitespace-nowrap"
                  >
                    {rushVisualAllowed ? 'Run AI Check' : 'Run Check'}
                  </button>
                ) : gate1Passed ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                ) : null}
              </div>

              {rushVisualAllowed && !gate1Passed && booking.status !== 'retrieved' && (
                <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-xs text-cyan-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={workerFaceConfirmed}
                    onChange={(e) => setWorkerFaceConfirmed(e.target.checked)}
                    className="w-4 h-4 mt-0.5 accent-cyan-500 shrink-0"
                  />
                  <span>
                    I have visually compared the visitor in front of me with the registered deposit portrait and confirm they match.
                  </span>
                </label>
              )}

              <div className={`p-4 rounded-xl border flex items-center justify-between gap-3 ${gate2Passed ? 'bg-emerald-500/10 border-emerald-500/30' : 'bg-[#060B16] border-slate-800'}`}>
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-white flex items-center gap-1.5">
                    <Smartphone className="w-4 h-4 text-blue-400" />
                    Gate 2: Mobile Verification
                  </p>
                  <p className={`text-xs ${gate2Passed ? 'text-emerald-400' : 'text-slate-400'}`}>
                    {gate2Passed
                      ? `Passed (${booking.otp_verified_type === 'sms_6digit' ? 'SMS OTP' : 'Last-4 Check'})`
                      : 'Verification required'}
                  </p>
                </div>
                {!gate2Passed && booking.status !== 'retrieved' ? (
                  <button
                    type="button"
                    onClick={() => onNavigateVerifyMobile(booking.booking_code)}
                    className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 text-white transition-colors whitespace-nowrap"
                  >
                    Run Check
                  </button>
                ) : gate2Passed ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                ) : null}
              </div>
            </div>

            {booking.status === 'retrieved' ? (
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 space-y-1">
                <p className="font-semibold flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  Luggage Released &amp; Locker Cleared
                </p>
                <p>Retrieved {formatDateTime(booking.retrieval_at)} · Receipt {booking.retrieval_receipt_code || 'Issued'}</p>
              </div>
            ) : !readyToRelease ? (
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  {rushVisualAllowed
                    ? `Release button locked. Complete mobile/OTP verification and check the worker visual confirmation box above to unlock locker ${booking.locker_number}.`
                    : `Release button locked. Complete both verification gates above to unlock locker ${booking.locker_number}.`}
                </span>
              </div>
            ) : null}

            <button
              type="button"
              disabled={!readyToRelease || releasing}
              onClick={handleRelease}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 text-sm font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <PackageCheck className="w-4 h-4" />
              {releasing ? 'Releasing Locker...' : `Confirm Release · Locker ${booking.locker_number}`}
            </button>
          </section>
        </div>
      )}
    </div>
  );
}
