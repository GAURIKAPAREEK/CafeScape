import { useEffect, useState } from 'react';
import { Coffee } from 'lucide-react';
import { cn } from '@/utils/format';

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export function SafeImage({ src, alt, className, fallbackLabel }: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed || !src) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={cn(
          'flex flex-col items-center justify-center gap-2 bg-warm-cream text-text-muted px-4 text-center',
          className
        )}
      >
        <Coffee className="h-6 w-6 text-deep-espresso/70" aria-hidden="true" />
        <span className="text-xs font-medium text-deep-espresso/80">
          {fallbackLabel || alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
