import { useEffect, useState } from 'react';
import { ScanFace, Search, AlertCircle, CheckCircle2, ArrowRight, ShieldAlert } from 'lucide-react';
import { apiFetch, formatDateTime } from '../lib/api';
import type { BookingRecord } from '../types';
import { AuthImage } from '../components/AuthImage';
import { CameraCapture } from '../components/CameraCapture';

interface FaceIdentificationProps {
  activeBookingCode: string;
  onSelectBookingCode: (code: string) => void;
  onProceedToMobile: (code: string) => void;
}

interface FaceCheckResponse {
  verified: boolean;
  result?: {
    matched: boolean;
    confidence: number;
    livenessPassed: boolean;
    spoofRisk: string;
    reason: string;
  };
  attemptsRemaining?: number;
  lockedUntil?: string | null;
  error?: string;
}

export function FaceIdentification({
  activeBookingCode,
  onSelectBookingCode,
  onProceedToMobile,
}: FaceIdentificationProps) {
  const [searchCode, setSearchCode] = useState(activeBookingCode);
  const [booking, setBooking] = useState<BookingRecord | null>(null);
  const [loadingBooking, setLoadingBooking] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const [liveFrame, setLiveFrame] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [verifyFeedback, setVerifyFeedback] = useState<{ ok: boolean; title: string; detail: string } | null>(null);

  const lookupBooking = async (code: string) => {
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    setLoadingBooking(true);
    setLookupError(null);
    setVerifyFeedback(null);
    try {
      const res = await apiFetch<{ booking: BookingRecord }>(`/api/bookings/${encodeURIComponent(clean)}`);
      setBooking(res.booking);
      onSelectBookingCode(res.booking.booking_code);
    } catch (err) {
      setBooking(null);
      setLookupError(err instanceof Error ? err.message : 'Booking not found.');
    } finally {
      setLoadingBooking(false);
    }
  };

  useEffect(() => {
    if (activeBookingCode) {
      setSearchCode(activeBookingCode);
      lookupBooking(activeBookingCode);
    }
  }, [activeBookingCode]);

  const runFaceVerification = async () => {
    if (!booking || !liveFrame) return;
    setVerifying(true);
    setVerifyFeedback(null);
    const startedAt = performance.now();

    try {
      const res = await apiFetch<FaceCheckResponse>('/api/verify/face', {
        method: 'POST',
        body: JSON.stringify({
          bookingCode: booking.booking_code,
          liveImage: liveFrame,
        }),
      });
      const elapsedSec = ((performance.now() - startedAt) / 1000).toFixed(1);
      if (res.verified && res.result) {
        setBooking((prev) =>
          prev
            ? {
                ...prev,
                face_verified: 1,
                face_liveness_passed: 1,
                face_confidence: res.result!.confidence,
              }
            : prev
        );
        setVerifyFeedback({
          ok: true,
          title: `Identity & Liveness Verified (${Math.round(res.result.confidence * 100)}% match · ${elapsedSec}s)`,
          detail: `${res.result.reason} Spoof risk: ${res.result.spoofRisk}. Proceed to Step 2.`,
        });
      }
    } catch (err: unknown) {
      const elapsedSec = ((performance.now() - startedAt) / 1000).toFixed(1);
      const message = err instanceof Error ? err.message : 'Face verification failed. Release remains blocked.';
      setBooking((prev) =>
        prev
          ? {
              ...prev,
              face_verified: 0,
              failed_attempts: prev.failed_attempts + 1,
            }
          : prev
      );
      setVerifyFeedback({
        ok: false,
        title: `Verification Rejected — Release Blocked (${elapsedSec}s)`,
        detail: message,
      });
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="p-5 rounded-2xl bg-[#0B1325] border border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-blue-400">Step 1 of 2 · Biometric Security Gate</p>
            <h2 className="text-lg font-semibold text-white mt-0.5">Face Identification & Anti-Spoof Liveness</h2>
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
              disabled={loadingBooking}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors whitespace-nowrap"
            >
              {loadingBooking ? 'Loading...' : 'Lookup Booking'}
            </button>
          </form>
        </div>

        {lookupError && (
          <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{lookupError}</span>
          </div>
        )}
      </div>

      {!booking ? (
        <div className="py-16 px-6 rounded-2xl bg-[#0B1325] border border-slate-800 text-center space-y-2">
          <ScanFace className="w-9 h-9 text-slate-600 mx-auto" />
          <p className="text-sm font-medium text-slate-200">Enter a booking token to start face identification</p>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            You can also launch verification directly from Booking History or Locker Management by clicking an occupied locker.
          </p>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-5 p-6 rounded-2xl bg-[#0B1325] border border-slate-800 space-y-4">
            <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-4">
              <div>
                <p className="font-mono text-base font-semibold text-white tabular-nums">{booking.booking_code}</p>
                <p className="text-xs text-slate-400 mt-0.5">
                  Locker {booking.locker_number} · {booking.location_name}
                </p>
              </div>
              <span
                className={`text-xs font-medium capitalize ${
                  booking.face_verified ? 'text-emerald-400' : booking.status === 'retrieved' ? 'text-slate-400' : 'text-amber-400'
                }`}
              >
                {booking.face_verified ? 'Face Verified' : booking.status}
              </span>
            </div>

            <div>
              <p className="text-xs text-slate-400 mb-2">Registered Visitor Face (Deposit Record)</p>
              <AuthImage
                src={booking.face_image_url}
                alt={`Registered face for ${booking.booking_code}`}
                className="w-full aspect-[4/3] object-cover rounded-xl border border-slate-800"
                fallbackLabel="No face photo enrolled"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs pt-2">
              <div>
                <p className="text-slate-400">Visitor Name</p>
                <p className="text-slate-100 font-medium mt-0.5">{booking.visitor_name}</p>
              </div>
              <div>
                <p className="text-slate-400">Deposited</p>
                <p className="font-mono text-slate-200 tabular-nums mt-0.5">{formatDateTime(booking.deposit_at)}</p>
              </div>
              <div>
                <p className="text-slate-400">Failed Attempts</p>
                <p className="font-mono text-slate-200 tabular-nums mt-0.5">{booking.failed_attempts}</p>
              </div>
              <div>
                <p className="text-slate-400">Step 1 Status</p>
                <p className={booking.face_verified ? 'text-emerald-400 font-medium mt-0.5' : 'text-slate-400 mt-0.5'}>
                  {booking.face_verified
                    ? `Passed (${Math.round((booking.face_confidence || 0) * 100)}%)`
                    : 'Pending verification'}
                </p>
              </div>
            </div>

            {booking.locked_until && new Date(booking.locked_until).getTime() > Date.now() && (
              <div className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Booking locked until {new Date(booking.locked_until).toLocaleTimeString()} due to repeated failed attempts.
                </span>
              </div>
            )}

            {booking.rush_mode_active && booking.is_valuable === 1 && booking.face_verified !== 1 && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>Valuable item deposit — automated face &amp; liveness verification stays mandatory even in Rush Mode.</span>
              </div>
            )}

            {booking.rush_mode_active && !booking.is_valuable && booking.face_verified !== 1 && booking.status !== 'retrieved' && (
              <div className="space-y-2.5 rounded-lg border border-cyan-500/30 bg-cyan-500/10 p-3 text-xs text-cyan-100">
                <p>Rush Mode is active. For this non-valuable item, you may go straight to mobile/OTP verification and visually confirm the visitor portrait at release.</p>
                <button
                  type="button"
                  onClick={() => onProceedToMobile(booking.booking_code)}
                  className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 text-xs font-semibold rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white transition-colors"
                >
                  Continue to OTP (Rush Mode)
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {booking.face_verified === 1 && (
              <button
                type="button"
                onClick={() => onProceedToMobile(booking.booking_code)}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
              >
                Continue to Step 2: Mobile Verification
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </section>

          <section className="lg:col-span-7 p-6 rounded-2xl bg-[#0B1325] border border-slate-800 space-y-5">
            <CameraCapture
              label="Live Visitor Camera Frame"
              hint="Ensure even lighting and no glare. Screenshots or printed photos will be rejected by liveness detection."
              value={liveFrame}
              onCapture={(img) => {
                setLiveFrame(img);
                setVerifyFeedback(null);
              }}
              facingMode="user"
              allowFileUpload={true}
              uploadLabel="Upload Test Frame"
            />

            {verifyFeedback && (
              <div
                className={`flex items-start gap-2.5 rounded-xl border p-4 text-xs ${
                  verifyFeedback.ok
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                    : 'border-red-500/30 bg-red-500/10 text-red-200'
                }`}
              >
                {verifyFeedback.ok ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                )}
                <div className="space-y-1">
                  <p className="font-semibold">{verifyFeedback.title}</p>
                  <p className="opacity-90 leading-relaxed">{verifyFeedback.detail}</p>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
              <p className="text-xs text-slate-400">
                Verification runs strictly on the server. If unavailable, luggage release stays blocked.
              </p>
              <button
                type="button"
                disabled={!liveFrame || verifying || booking.status === 'retrieved'}
                onClick={runFaceVerification}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors disabled:opacity-50"
              >
                <ScanFace className="w-4 h-4" />
                {verifying ? 'Analyzing Face & Liveness...' : 'Verify Live Face'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
