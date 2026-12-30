import { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { getAuthToken } from '../lib/api';

interface AuthImageProps {
  src: string | null | undefined;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export function AuthImage({ src, alt, className = 'w-full h-40 object-cover', fallbackLabel = 'No photo enrolled' }: AuthImageProps) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!src) {
      setBlobUrl(null);
      setFailed(true);
      return;
    }
    if (src.startsWith('data:') || !src.startsWith('/api/media/')) {
      setBlobUrl(src);
      setFailed(false);
      return;
    }

    let cancelled = false;
    let createdUrl: string | null = null;
    setFailed(false);

    const token = getAuthToken();
    fetch(src, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((res) => {
        if (!res.ok) throw new Error('Unable to fetch media');
        return res.blob();
      })
      .then((blob) => {
        if (cancelled) return;
        createdUrl = URL.createObjectURL(blob);
        setBlobUrl(createdUrl);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [src]);

  if (failed || !blobUrl) {
    return (
      <div className={`flex flex-col items-center justify-center gap-1.5 bg-[#0F1930] text-slate-500 border border-slate-800/80 ${className}`}>
        <ImageOff className="w-5 h-5" />
        <span className="text-xs">{fallbackLabel}</span>
      </div>
    );
  }

  return (
    <img
      src={blobUrl}
      alt={alt}
      referrerPolicy="no-referrer"
      className={className}
      onError={() => setFailed(true)}
    />
  );
}
