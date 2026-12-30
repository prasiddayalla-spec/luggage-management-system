import { useEffect, useState } from 'react';
import { PackagePlus, AlertCircle, CheckCircle2, Printer, ArrowRight } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { LocationItem, ReceiptData } from '../types';
import { CameraCapture } from '../components/CameraCapture';

interface LuggageDepositProps {
  prefill?: { fullName: string; mobile: string } | null;
  onShowReceipt: (receipt: ReceiptData) => void;
  onOpenRetrieval: (bookingCode: string) => void;
}

const CATEGORIES = ['Backpack', 'Suitcase', 'Carry-on', 'Duffle Bag', 'Pilgrim Bag', 'Handbag', 'Electronics', 'Valuables', 'Other'];

export function LuggageDeposit({ prefill, onShowReceipt, onOpenRetrieval }: LuggageDepositProps) {
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [fullName, setFullName] = useState(prefill?.fullName || '');
  const [mobile, setMobile] = useState(prefill?.mobile || '');
  const [locationId, setLocationId] = useState<number>(1);
  const [sizeRequested, setSizeRequested] = useState<'Small' | 'Medium' | 'Large'>('Medium');
  const [luggageCategory, setLuggageCategory] = useState('Backpack');
  const [luggageDescription, setLuggageDescription] = useState('');
  const [faceImage, setFaceImage] = useState<string | null>(null);
  const [luggageImage, setLuggageImage] = useState<string | null>(null);
  const [isValuable, setIsValuable] = useState(false);
  const [sendEReceipt, setSendEReceipt] = useState(true);
  const [receiptChannel, setReceiptChannel] = useState<'sms' | 'whatsapp'>('sms');

  const categoryForcesValuable = luggageCategory === 'Electronics' || luggageCategory === 'Valuables';
  const effectiveValuable = categoryForcesValuable || isValuable;

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdReceipt, setCreatedReceipt] = useState<ReceiptData | null>(null);

  useEffect(() => {
    apiFetch<{ locations: LocationItem[] }>('/api/locations')
      .then((res) => {
        setLocations(res.locations);
        if (res.locations.length > 0) setLocationId(res.locations[0].id);
      })
      .catch(() => undefined);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!faceImage) {
      setError('Capture or upload the visitor face portrait before allocating a locker.');
      return;
    }
    if (!luggageImage) {
      setError('Capture or upload a clear photograph of the luggage item.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{
        booking: {
          bookingCode: string;
          visitorName: string;
          mobileMasked: string;
          lockerNumber: string;
          lockerSize: string;
          locationName: string;
          luggageCategory: string;
          luggageDescription: string;
          depositAt: string;
          luggageImageUrl: string;
          smsStatus?: 'sent' | 'queued_unconfigured' | 'failed' | 'skipped';
          eReceiptChannel?: 'sms' | 'whatsapp';
          eReceiptNote?: string;
        };
      }>('/api/bookings/deposit', {
        method: 'POST',
        body: JSON.stringify({
          fullName,
          mobile,
          locationId,
          sizeRequested,
          luggageCategory,
          luggageDescription,
          faceImage,
          luggageImage,
          isValuable: effectiveValuable,
          sendEReceipt,
          receiptChannel,
        }),
      });

      const receipt: ReceiptData = {
        type: 'deposit',
        bookingCode: res.booking.bookingCode,
        visitorName: res.booking.visitorName,
        mobileMasked: res.booking.mobileMasked,
        lockerNumber: res.booking.lockerNumber,
        lockerSize: res.booking.lockerSize,
        locationName: res.booking.locationName,
        luggageCategory: res.booking.luggageCategory,
        luggageDescription: res.booking.luggageDescription,
        depositAt: res.booking.depositAt,
        luggageImageUrl: res.booking.luggageImageUrl,
        eReceiptStatus: res.booking.smsStatus && res.booking.smsStatus !== 'skipped' ? res.booking.smsStatus : undefined,
        eReceiptChannel: res.booking.eReceiptChannel,
        eReceiptNote: res.booking.eReceiptNote,
      };
      setCreatedReceipt(receipt);
      onShowReceipt(receipt);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete luggage deposit.');
    } finally {
      setSubmitting(false);
    }
  };

  const resetForm = () => {
    setFullName('');
    setMobile('');
    setLuggageDescription('');
    setFaceImage(null);
    setLuggageImage(null);
    setIsValuable(false);
    setCreatedReceipt(null);
    setError(null);
  };

  return (
    <div className="space-y-6">
      {createdReceipt && (
        <div className="p-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-emerald-300 text-sm font-semibold">
              <CheckCircle2 className="w-4 h-4" />
              <span>Locker {createdReceipt.lockerNumber} allocated · Token {createdReceipt.bookingCode}</span>
            </div>
            <p className="text-xs text-slate-300">
              Face portrait, luggage image, and hashed mobile verification record saved securely.
              {createdReceipt.eReceiptChannel && (
                <span className="block mt-1 text-emerald-200/90">
                  {createdReceipt.eReceiptNote ||
                    `e-Receipt (${createdReceipt.eReceiptChannel.toUpperCase()}): ${createdReceipt.eReceiptStatus}`}
                </span>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onShowReceipt(createdReceipt)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 text-white transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              View / Print Receipt
            </button>
            <button
              type="button"
              onClick={() => onOpenRetrieval(createdReceipt.bookingCode)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors"
            >
              Test Retrieval <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={resetForm}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 transition-colors"
            >
              New Deposit
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 p-6 rounded-2xl bg-[#0B1325] border border-slate-800 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-white">1. Visitor & Luggage Details</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              An available size-matched locker is allocated atomically upon submission.
            </p>
          </div>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="depName" className="block text-xs font-medium text-slate-300">
                Visitor Full Name
              </label>
              <input
                id="depName"
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Full name as on ID"
                className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#060B16] border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="depMobile" className="block text-xs font-medium text-slate-300">
                Registered Mobile Number
              </label>
              <input
                id="depMobile"
                type="tel"
                required
                value={mobile}
                onChange={(e) => setMobile(e.target.value.replace(/[^\d+\s-]/g, ''))}
                placeholder="10–15 digits"
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums rounded-lg bg-[#060B16] border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="depLoc" className="block text-xs font-medium text-slate-300">
                  Storage Counter
                </label>
                <select
                  id="depLoc"
                  value={locationId}
                  onChange={(e) => setLocationId(Number(e.target.value))}
                  className="w-full px-3 py-2.5 text-sm rounded-lg bg-[#060B16] border border-slate-700 text-white focus:outline-none focus:border-blue-500"
                >
                  {locations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.name} ({loc.available_count ?? 0} free)
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="depCat" className="block text-xs font-medium text-slate-300">
                  Luggage Category
                </label>
                <select
                  id="depCat"
                  value={luggageCategory}
                  onChange={(e) => setLuggageCategory(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm rounded-lg bg-[#060B16] border border-slate-700 text-white focus:outline-none focus:border-blue-500"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-slate-300">Required Locker Size</span>
              <div className="grid grid-cols-3 gap-2">
                {(['Small', 'Medium', 'Large'] as const).map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setSizeRequested(sz)}
                    className={`py-2 px-3 text-xs font-medium rounded-lg border transition-colors ${
                      sizeRequested === sz
                        ? 'bg-blue-600/20 border-blue-500 text-blue-300'
                        : 'bg-[#060B16] border-slate-700 text-slate-400 hover:text-white'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="depDesc" className="block text-xs font-medium text-slate-300">
                Luggage Description
              </label>
              <textarea
                id="depDesc"
                required
                minLength={4}
                rows={3}
                value={luggageDescription}
                onChange={(e) => setLuggageDescription(e.target.value)}
                placeholder="Color, brand, locks, visible tags or attachments..."
                className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-[#060B16] border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 resize-none"
              />
            </div>

            <div className="p-3.5 rounded-xl bg-[#060B16] border border-amber-500/25 space-y-1">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <p className="text-xs font-medium text-amber-200">Contains valuable items</p>
                  <p className="text-[11px] text-slate-400">
                    {categoryForcesValuable
                      ? `Required for ${luggageCategory}. Both AI face + OTP remain mandatory even in Rush Mode.`
                      : 'Laptop, jewelry, cash, or documents. Enforces both AI face + OTP even during Rush Mode.'}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={effectiveValuable}
                  disabled={categoryForcesValuable}
                  onChange={(e) => setIsValuable(e.target.checked)}
                  className="w-4 h-4 accent-amber-500 shrink-0 disabled:opacity-80"
                />
              </label>
            </div>

            <div className="p-3.5 rounded-xl bg-[#060B16] border border-slate-800 space-y-3">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <p className="text-xs font-medium text-slate-200">Send e-receipt to depositor&apos;s number</p>
                  <p className="text-[11px] text-slate-500">Uses encrypted registered mobile strictly on the server.</p>
                </div>
                <input
                  type="checkbox"
                  checked={sendEReceipt}
                  onChange={(e) => setSendEReceipt(e.target.checked)}
                  className="w-4 h-4 accent-blue-600 shrink-0"
                />
              </label>

              {sendEReceipt && (
                <div className="grid grid-cols-2 gap-2">
                  {(['sms', 'whatsapp'] as const).map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => setReceiptChannel(ch)}
                      className={`py-1.5 px-3 text-xs font-medium rounded-lg border transition-colors ${
                        receiptChannel === ch
                          ? 'bg-blue-600/20 border-blue-500 text-blue-300'
                          : 'bg-[#0B1325] border-slate-700 text-slate-400 hover:text-white'
                      }`}
                    >
                      {ch === 'sms' ? 'SMS e-Receipt' : 'WhatsApp e-Receipt'}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-xs text-red-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 text-sm font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors disabled:opacity-60"
            >
              <PackagePlus className="w-4 h-4" />
              {submitting ? 'Allocating Locker & Saving...' : 'Allocate Locker & Generate Receipt'}
            </button>
          </div>
        </section>

        <section className="lg:col-span-7 grid sm:grid-cols-2 gap-6">
          <div className="p-5 rounded-2xl bg-[#0B1325] border border-slate-800">
            <CameraCapture
              label="2. Visitor Face Portrait"
              hint="Align face evenly inside the oval for reliable retrieval verification."
              value={faceImage}
              onCapture={setFaceImage}
              facingMode="user"
              uploadLabel="Upload Face Photo"
            />
          </div>

          <div className="p-5 rounded-2xl bg-[#0B1325] border border-slate-800">
            <CameraCapture
              label="3. Luggage Photograph"
              hint="Capture the entire bag clearly showing color, straps, and tags."
              value={luggageImage}
              onCapture={setLuggageImage}
              facingMode="environment"
              uploadLabel="Upload Bag Photo"
            />
          </div>
        </section>
      </form>
    </div>
  );
}
