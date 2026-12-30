import { useEffect, useState } from 'react';
import { Printer, X, ShieldCheck, Send, Copy, Check, Download, AlertCircle } from 'lucide-react';
import { ReceiptData } from '../types';
import { apiFetch, formatDateTime } from '../lib/api';
import { QrCodeView } from './QrCodeView';
import { AuthImage } from './AuthImage';

interface ReceiptModalProps {
  receipt: ReceiptData | null;
  onClose: () => void;
}

export function ReceiptModal({ receipt, onClose }: ReceiptModalProps) {
  const [channel, setChannel] = useState<'sms' | 'whatsapp'>('sms');
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [sendFeedback, setSendFeedback] = useState<{
    tone: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!receipt) return;
    setChannel(receipt.eReceiptChannel || 'sms');
    setCopied(false);
    if (receipt.eReceiptNote) {
      setSendFeedback({
        tone: receipt.eReceiptStatus === 'sent' ? 'success' : receipt.eReceiptStatus === 'failed' ? 'error' : 'info',
        text: receipt.eReceiptNote,
      });
    } else {
      setSendFeedback(null);
    }
  }, [receipt]);

  if (!receipt) return null;

  const isRetrieval = receipt.type === 'retrieval';

  const buildPlainTextReceipt = () => {
    const lines = [
      `VaultFlow — ${isRetrieval ? 'Luggage Retrieval e-Receipt' : 'Luggage Deposit e-Receipt'}`,
      `Location: ${receipt.locationName}`,
      `Token: ${receipt.bookingCode}`,
      ...(receipt.receiptCode ? [`Receipt Ref: ${receipt.receiptCode}`] : []),
      `Visitor: ${receipt.visitorName}`,
      `Mobile (Masked): ${receipt.mobileMasked}`,
      `Locker: ${receipt.lockerNumber} (${receipt.lockerSize})`,
      `Category: ${receipt.luggageCategory}`,
      `Description: ${receipt.luggageDescription}`,
      `Deposited: ${formatDateTime(receipt.depositAt)}`,
      ...(isRetrieval && receipt.retrievedAt ? [`Retrieved: ${formatDateTime(receipt.retrievedAt)}`] : []),
      isRetrieval
        ? 'Status: Released and locker cleared.'
        : 'Note: Retrieval requires live face verification and registered mobile verification.',
    ];
    return lines.join('\n');
  };

  const handleSendEReceipt = async () => {
    setSending(true);
    setSendFeedback(null);
    try {
      const res = await apiFetch<{
        dispatched: boolean;
        status: 'sent' | 'queued_unconfigured' | 'failed';
        note: string;
      }>(`/api/bookings/${encodeURIComponent(receipt.bookingCode)}/send-receipt`, {
        method: 'POST',
        body: JSON.stringify({
          channel,
          receiptType: receipt.type,
        }),
      });
      setSendFeedback({
        tone: res.dispatched ? 'success' : res.status === 'failed' ? 'error' : 'info',
        text: res.note,
      });
    } catch (err) {
      setSendFeedback({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to send e-receipt.',
      });
    } finally {
      setSending(false);
    }
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(buildPlainTextReceipt());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setSendFeedback({ tone: 'error', text: 'Clipboard unavailable in this browser.' });
    }
  };

  const handleDownloadText = () => {
    const blob = new Blob([buildPlainTextReceipt()], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vaultflow-${receipt.type}-receipt-${receipt.bookingCode}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-xl bg-[#0B1325] border border-slate-700/80 rounded-2xl overflow-hidden shadow-2xl print-only-card my-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 no-print">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              {isRetrieval ? 'Luggage Retrieval Receipt' : 'Luggage Deposit Receipt'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            aria-label="Close receipt"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          <div className="flex items-start justify-between gap-4 border-b border-slate-800/80 pb-5">
            <div className="space-y-1">
              <p className="text-lg font-bold tracking-tight text-white">VaultFlow</p>
              <p className="text-xs text-slate-400">{receipt.locationName}</p>
              <p className="text-xs font-medium text-blue-400">
                {isRetrieval ? 'Official Retrieval Confirmation' : 'Official Luggage Deposit Token'}
              </p>
              <p className="font-mono text-base font-semibold text-slate-100 tabular-nums pt-1">
                {receipt.bookingCode}
              </p>
              {receipt.receiptCode && (
                <p className="font-mono text-xs text-slate-400 tabular-nums">
                  Receipt Ref: {receipt.receiptCode}
                </p>
              )}
            </div>
            <div className="shrink-0">
              <QrCodeView value={receipt.bookingCode} size={108} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm">
            <div>
              <p className="text-xs text-slate-400">Visitor Name</p>
              <p className="font-medium text-slate-100 mt-0.5">{receipt.visitorName}</p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Mobile (Masked)</p>
              <p className="font-mono text-slate-100 tabular-nums mt-0.5">{receipt.mobileMasked}</p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Allocated Locker</p>
              <p className="font-mono font-semibold text-white tabular-nums mt-0.5">
                {receipt.lockerNumber} · {receipt.lockerSize}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Luggage Category</p>
              <p className="font-medium text-slate-100 mt-0.5">{receipt.luggageCategory}</p>
            </div>
            <div className="col-span-2">
              <p className="text-xs text-slate-400">Luggage Description</p>
              <p className="text-slate-200 mt-0.5">{receipt.luggageDescription}</p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Deposit Timestamp</p>
              <p className="font-mono text-xs text-slate-200 tabular-nums mt-0.5">
                {formatDateTime(receipt.depositAt)}
              </p>
            </div>
            {isRetrieval ? (
              <div>
                <p className="text-xs text-slate-400">Retrieval Timestamp</p>
                <p className="font-mono text-xs text-slate-200 tabular-nums mt-0.5">
                  {formatDateTime(receipt.retrievedAt)}
                </p>
              </div>
            ) : (
              <div>
                <p className="text-xs text-slate-400">Verification Required</p>
                <p className="text-xs text-slate-200 mt-0.5">Live Face + Mobile Check</p>
              </div>
            )}
          </div>

          {isRetrieval && (
            <div className="grid grid-cols-2 gap-4 pt-3 border-t border-slate-800/80 text-xs">
              <div>
                <p className="text-slate-400">Biometric Verification</p>
                <p className="text-emerald-400 font-medium mt-0.5">
                  Verified ({Math.round((receipt.faceConfidence || 0) * 100)}% match · Liveness passed)
                </p>
              </div>
              <div>
                <p className="text-slate-400">Second Factor & Staff</p>
                <p className="text-slate-200 mt-0.5">
                  {receipt.verificationMethod || 'Last-4 Mobile Check'} · {receipt.releasedBy || 'Staff'}
                </p>
              </div>
            </div>
          )}

          {!isRetrieval && receipt.luggageImageUrl && (
            <div className="pt-3 border-t border-slate-800/80">
              <p className="text-xs text-slate-400 mb-2">Registered Luggage Photograph</p>
              <AuthImage
                src={receipt.luggageImageUrl}
                alt={`Luggage for ${receipt.bookingCode}`}
                className="w-full h-36 object-cover rounded-lg border border-slate-800"
                fallbackLabel="Luggage photo unavailable"
              />
            </div>
          )}

          <p className="text-xs text-slate-400 border-t border-slate-800/80 pt-4 leading-relaxed">
            {isRetrieval
              ? 'This locker has been cleared and returned to available inventory. Retain this receipt for your records.'
              : 'Present this booking token or QR code at the storage counter. Release requires both live face verification and registered mobile verification.'}
          </p>

          {/* Send e-Receipt Panel (hidden when printing) */}
          <div className="p-4 rounded-xl bg-[#060B16] border border-slate-800 space-y-3 no-print">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-white">Send e-Receipt to Depositor</p>
                <p className="text-[11px] text-slate-400 font-mono tabular-nums">{receipt.mobileMasked}</p>
              </div>
              <div className="inline-flex items-center p-0.5 rounded-lg bg-[#0B1325] border border-slate-800">
                {(['sms', 'whatsapp'] as const).map((ch) => (
                  <button
                    key={ch}
                    type="button"
                    onClick={() => setChannel(ch)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                      channel === ch ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {ch === 'sms' ? 'SMS' : 'WhatsApp'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={sending}
                onClick={handleSendEReceipt}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                <Send className="w-3.5 h-3.5" />
                {sending ? 'Sending...' : `Send via ${channel === 'sms' ? 'SMS' : 'WhatsApp'}`}
              </button>
              <button
                type="button"
                onClick={handleCopyText}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy Text'}
              </button>
              <button
                type="button"
                onClick={handleDownloadText}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Download e-Receipt
              </button>
            </div>

            {sendFeedback && (
              <div
                className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
                  sendFeedback.tone === 'success'
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                    : sendFeedback.tone === 'error'
                      ? 'border-red-500/30 bg-red-500/10 text-red-200'
                      : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                }`}
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{sendFeedback.text}</span>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-slate-800 bg-[#080F1E] no-print">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 text-white transition-colors whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            Print Receipt
          </button>
        </div>
      </div>
    </div>
  );
}
