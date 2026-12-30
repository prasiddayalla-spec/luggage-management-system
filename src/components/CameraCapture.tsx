import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, Upload, AlertCircle, CheckCircle2 } from 'lucide-react';

interface CameraCaptureProps {
  label: string;
  hint: string;
  value: string | null;
  onCapture: (dataUrl: string) => void;
  facingMode?: 'user' | 'environment';
  allowFileUpload?: boolean;
  uploadLabel?: string;
  aspectClass?: string;
}

export function CameraCapture({
  label,
  hint,
  value,
  onCapture,
  facingMode: initialFacing = 'user',
  allowFileUpload = true,
  uploadLabel = 'Upload photo instead',
  aspectClass = 'aspect-[4/3]',
}: CameraCaptureProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [facing, setFacing] = useState<'user' | 'environment'>(initialFacing);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const startCamera = async (mode: 'user' | 'environment' = facing) => {
    setError(null);
    setStarting(true);
    stopCamera();

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError('Camera API is unavailable in this browser context. Please upload a clear photo or use HTTPS.');
      setStarting(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: mode,
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Camera access denied.';
      setError(`Unable to activate webcam: ${msg}. Grant camera permission${allowFileUpload ? ' or upload a photo' : ''}.`);
      stopCamera();
    } finally {
      setStarting(false);
    }
  };

  useEffect(() => {
    if (cameraActive && videoRef.current && streamRef.current && !videoRef.current.srcObject) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => undefined);
    }
  }, [cameraActive]);

  const captureSnapshot = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || !cameraActive) return;

    const srcW = video.videoWidth || 640;
    const srcH = video.videoHeight || 480;
    const maxDim = 512;
    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    const width = Math.round(srcW * scale);
    const height = Math.round(srcH * scale);

    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (facing === 'user') {
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    onCapture(dataUrl);
    stopCamera();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Unsupported file format. Please choose a JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Image must be smaller than 5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const img = new Image();
      img.onload = () => {
        const maxDim = 512;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const outCanvas = document.createElement('canvas');
        outCanvas.width = Math.max(1, Math.round(img.width * scale));
        outCanvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = outCanvas.getContext('2d');
        if (!ctx) {
          onCapture(reader.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, outCanvas.width, outCanvas.height);
        setError(null);
        stopCamera();
        onCapture(outCanvas.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = () => setError('Unable to decode the selected image.');
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-sm font-medium text-slate-100">{label}</p>
          <p className="text-xs text-slate-400">{hint}</p>
        </div>
        {value && (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 whitespace-nowrap shrink-0">
            <CheckCircle2 className="w-3.5 h-3.5" /> Captured
          </span>
        )}
      </div>

      <div className={`relative w-full ${aspectClass} rounded-xl overflow-hidden bg-[#060B16] border border-slate-800`}>
        {cameraActive ? (
          <>
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className={`w-full h-full object-cover ${facing === 'user' ? 'scale-x-[-1]' : ''}`}
            />
            {facing === 'user' && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="w-44 h-56 rounded-[50%] border border-blue-400/60" />
              </div>
            )}
          </>
        ) : value ? (
          <img src={value} alt={label} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-slate-500 p-4 text-center">
            <Camera className="w-8 h-8 text-slate-600" />
            <p className="text-xs max-w-xs">
              Activate webcam to capture a live frame{allowFileUpload ? ' or select an image file' : ''}.
            </p>
          </div>
        )}
        <canvas ref={canvasRef} className="hidden" />
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {!cameraActive ? (
          <button
            type="button"
            disabled={starting}
            onClick={() => startCamera(facing)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            <Camera className="w-3.5 h-3.5" />
            {starting ? 'Starting camera...' : value ? 'Retake with Webcam' : 'Start Webcam'}
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={captureSnapshot}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Camera className="w-3.5 h-3.5" />
              Capture Frame
            </button>
            <button
              type="button"
              onClick={() => {
                const next = facing === 'user' ? 'environment' : 'user';
                setFacing(next);
                startCamera(next);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Switch Camera
            </button>
            <button
              type="button"
              onClick={stopCamera}
              className="px-3 py-2 text-xs font-medium rounded-lg text-slate-400 hover:text-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
          </>
        )}

        {allowFileUpload && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={handleFileChange}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800/80 transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5" />
              {uploadLabel}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
