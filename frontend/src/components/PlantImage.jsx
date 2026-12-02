import { useEffect, useState } from 'react';
import { Sprout } from 'lucide-react';

export default function PlantImage({
  src,
  alt,
  className = '',
  imgClassName = '',
  fallbackLabel = 'No photo yet',
  lazy = true,
  children,
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setFailed(false);
    setLoaded(false);
  }, [src]);

  const hasValidSrc = Boolean(src) && !failed;

  return (
    <div
      className={`relative overflow-hidden bg-gradient-to-br from-[#EEF3EC] via-[#F3EDE1] to-[#E6EEDF] ${className}`}
    >
      {hasValidSrc ? (
        <img
          src={src}
          alt={alt}
          loading={lazy ? 'lazy' : 'eager'}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={`h-full w-full object-cover transition-all duration-500 ${
            loaded ? 'opacity-100' : 'opacity-0'
          } ${imgClassName}`}
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-center text-[#49614E]">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFFDF9]/85 text-[#275837] shadow-soft ring-1 ring-[#D8E2D3]">
            <Sprout className="h-6 w-6" />
          </div>
          {fallbackLabel && (
            <span className="text-xs font-medium text-[#627B67]">
              {fallbackLabel}
            </span>
          )}
        </div>
      )}
      {children}
    </div>
  );
}
