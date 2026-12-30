import { useEffect, useState } from 'react';
import { Smartphone, Search, AlertCircle, CheckCircle2, ArrowRight, ShieldAlert, Send } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { BookingRecord } from '../types';

interface MobileVerificationProps {
  activeBookingCode: string;
  onSelectBookingCode: (code: string) => void;
  onProceedToRetrieval: (code: string) => void;
}

export function MobileVerification({
  activeBookingCode,
  onSelectBookingCode,
  onProceedToRetrieval,
}: MobileVerificationProps) {
  const [searchCode, setSearchCode] = useState(activeBookingCode);
  const [booking, setBooking] = useState<BookingRecord | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [last4, setLast4] = useState('');
  const [smsOtp, setSmsOtp] = useState('');
  const [mode, setMode] = useState<'last4' | 'sms'>('last4');
  const [busy, setBusy] = useState(false);
  const [smsSending, setSmsSending] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [webOtpSupported, setWebOtpSupported] = useState(false);

  useEffect(() => {
    setWebOtpSupported('OTPCredential' in window);
  }, []);

  const lookupBooking = async (code: string) => {
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    setLookupError(null);
    try {
      const res = await apiFetch<{ booking: BookingRecord }>(`/api/bookings/${encodeURIComponent(clean)}`);
      setBooking(res.booking);
      onSelectBookingCode(res.booking.booking_code);
    } catch (err) {
      setBooking(null);
      setLookupError(err instanceof Error ? err.message : 'Booking not found.');
    }
  };

  useEffect(() => {
    if (activeBookingCode) {
      setSearchCode(activeBookingCode);
      lookupBooking(activeBookingCode);
    }
  }, [activeBookingCode]);

  // Progressive enhancement: WebOTP API autofill when SMS mode is selected on supported browsers
  useEffect(() => {
    if (mode !== 'sms' || !('OTPCredential' in window)) return;
    const ac = new AbortController();
    const creds = navigator.credentials as unknown as {
      get: (opts: { otp: { transport: string[] }; signal: AbortSignal }) => Promise<{ code?: string } | null>;
    };
    creds
      .get({ otp: { transport: ['sms'] }, signal: ac.signal })
      .then((otp) => {
        if (otp?.code) {
          setSmsOtp(otp.code.replace(/\D/g, '').slice(0, 6));
        }
      })
      .catch(() => undefined);
    return () => ac.abort();
  }, [mode]);

  const verifyLast4 = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!booking) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ verified: boolean; message: string }>('/api/verify/mobile/last4', {
        method: 'POST',
        body: JSON.stringify({ bookingCode: booking.booking_code, last4 }),
      });
      if (res.verified) {
        setFeedback({ ok: true, text: 'Last 4 mobile digits verified successfully.' });
        await lookupBooking(booking.booking_code);
      }
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Verification failed.' });
      await lookupBooking(booking.booking_code);
    } finally {
      setBusy(false);
    }
  };

  const requestSmsOtp = async () => {
    if (!booking) return;
    setSmsSending(true);
    setFeedback(null);
    try {
      await apiFetch('/api/verify/mobile/send-sms-otp', {
        method: 'POST',
        body: JSON.stringify({ bookingCode: booking.booking_code }),
      });
      setFeedback({ ok: true, text: '6-digit SMS OTP dispatched to registered mobile number.' });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'SMS gateway unavailable.' });
    } finally {
      setSmsSending(false);
    }
  };

  const verifySmsOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!booking) return;
    setBusy(true);
    setFeedback(null);
    try {
      await apiFetch('/api/verify/mobile/verify-sms-otp', {
        method: 'POST',
        body: JSON.stringify({ bookingCode: booking.booking_code, otp: smsOtp }),
      });
      setFeedback({ ok: true, text: '6-digit SMS OTP verified successfully.' });
      await lookupBooking(booking.booking_code);
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Invalid OTP.' });
      await lookupBooking(booking.booking_code);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="p-5 rounded-2xl bg-[#0B1325] border border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-blue-400">Step 2 of 2 · Second Verification Factor</p>
          <h2 className="text-lg font-semibold text-white mt-0.5">Mobile Number & OTP Verification</h2>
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

      {lookupError && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
          {lookupError}
        </div>
      )}

      {!booking ? (
        <div className="py-16 px-6 rounded-2xl bg-[#0B1325] border border-slate-800 text-center space-y-2">
          <Smartphone className="w-9 h-9 text-slate-600 mx-auto" />
          <p className="text-sm font-medium text-slate-200">Select an active booking token to verify mobile digits</p>
          <p className="text-xs text-slate-400">
            The registered mobile number is never displayed to visitors or staff during verification.
          </p>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-5 p-6 rounded-2xl bg-[#0B1325] border border-slate-800 space-y-4">
            <div className="border-b border-slate-800 pb-4">
              <p className="font-mono text-base font-semibold text-white tabular-nums">{booking.booking_code}</p>
              <p className="text-xs text-slate-400 mt-0.5">
                {booking.visitor_name} · Locker {booking.locker_number}
              </p>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Step 1: Face &amp; Liveness</span>
                <span
                  className={
                    booking.face_verified
                      ? 'text-emerald-400 font-medium'
                      : booking.rush_mode_active && !booking.is_valuable
                        ? 'text-cyan-300 font-medium'
                        : 'text-amber-400'
                  }
                >
                  {booking.face_verified
                    ? 'Verified'
                    : booking.rush_mode_active && !booking.is_valuable
                      ? 'Visual check at release'
                      : booking.is_valuable
                        ? 'Mandatory (valuable item)'
                        : 'Required before release'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Step 2: Mobile Check</span>
                <span className={booking.otp_verified ? 'text-emerald-400 font-medium' : 'text-slate-300'}>
                  {booking.otp_verified ? 'Verified' : 'Pending'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400">Failed Attempts Recorded</span>
                <span className="font-mono text-slate-200 tabular-nums">{booking.failed_attempts}</span>
              </div>
            </div>

            {booking.locked_until && new Date(booking.locked_until).getTime() > Date.now() && (
              <div className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <span>Booking locked until {new Date(booking.locked_until).toLocaleTimeString()}.</span>
              </div>
            )}

            {booking.otp_verified === 1 && (
              <button
                type="button"
                onClick={() => onProceedToRetrieval(booking.booking_code)}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
              >
                Proceed to Final Release Gate
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </section>

          <section className="lg:col-span-7 p-6 rounded-2xl bg-[#0B1325] border border-slate-800 space-y-5">
            <div className="inline-flex items-center p-1 rounded-lg bg-[#060B16] border border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setMode('last4');
                  setFeedback(null);
                }}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  mode === 'last4' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Last 4 Digits Check
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('sms');
                  setFeedback(null);
                }}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors ${
                  mode === 'sms' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                6-Digit SMS OTP
              </button>
            </div>

            {mode === 'last4' ? (
              <form onSubmit={verifyLast4} className="space-y-4">
                <p className="text-xs text-slate-400 leading-relaxed">
                  Ask the visitor for the last four digits of their registered mobile number. This serves as an additional identity check alongside live face verification (not a true SMS OTP).
                </p>
                <div className="space-y-1.5 max-w-xs">
                  <label htmlFor="last4Input" className="block text-xs font-medium text-slate-300">
                    Last 4 Mobile Digits
                  </label>
                  <input
                    id="last4Input"
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    pattern="\d{4}"
                    required
                    value={last4}
                    onChange={(e) => setLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="••••"
                    className="w-full px-4 py-3 text-center text-lg font-mono tracking-[0.5em] rounded-lg bg-[#060B16] border border-slate-700 text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || last4.length !== 4 || booking.status === 'retrieved'}
                  className="px-5 py-2.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors disabled:opacity-50"
                >
                  {busy ? 'Checking...' : 'Verify Last 4 Digits'}
                </button>
              </form>
            ) : (
              <form onSubmit={verifySmsOtp} className="space-y-4">
                <div className="space-y-2">
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Send a real 6-digit one-time passcode via your configured SMS provider.
                    {webOtpSupported ? ' WebOTP autofill is supported in this browser.' : ''}
                  </p>
                  <button
                    type="button"
                    disabled={smsSending || booking.status === 'retrieved'}
                    onClick={requestSmsOtp}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 transition-colors"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {smsSending ? 'Sending OTP...' : 'Send 6-Digit SMS OTP'}
                  </button>
                </div>

                <div className="space-y-1.5 max-w-xs">
                  <label htmlFor="smsOtpInput" className="block text-xs font-medium text-slate-300">
                    6-Digit OTP Code
                  </label>
                  <input
                    id="smsOtpInput"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    required
                    value={smsOtp}
                    onChange={(e) => setSmsOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="123456"
                    className="w-full px-4 py-3 text-center text-lg font-mono tracking-[0.4em] rounded-lg bg-[#060B16] border border-slate-700 text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || smsOtp.length !== 6 || booking.status === 'retrieved'}
                  className="px-5 py-2.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors disabled:opacity-50"
                >
                  {busy ? 'Verifying...' : 'Verify SMS OTP'}
                </button>
              </form>
            )}

            {feedback && (
              <div
                className={`flex items-start gap-2 rounded-lg border p-3 text-xs ${
                  feedback.ok
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                    : 'border-red-500/30 bg-red-500/10 text-red-200'
                }`}
              >
                {feedback.ok ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                )}
                <span>{feedback.text}</span>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
