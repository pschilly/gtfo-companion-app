import React, { useEffect, useMemo, useState } from 'react';

export interface AvatarImageProps {
  src?: string | null;
  fallbackSrc?: string | null;
  alt: string;
  className?: string;
  loading?: 'eager' | 'lazy';
  fallback: React.ReactNode;
}

/**
 * Renders an avatar image with ordered fallback URLs and automatic onError degradation
 * to a React fallback node so broken CDN hashes never show broken-image icons.
 */
export const AvatarImage: React.FC<AvatarImageProps> = ({
  src,
  fallbackSrc,
  alt,
  className,
  loading,
  fallback,
}) => {
  const candidates = useMemo(() => {
    const list: string[] = [];
    for (const candidate of [src, fallbackSrc]) {
      if (typeof candidate === 'string') {
        const trimmed = candidate.trim();
        if (trimmed && !list.includes(trimmed)) {
          list.push(trimmed);
        }
      }
    }
    return list;
  }, [src, fallbackSrc]);

  const [candidateIndex, setCandidateIndex] = useState(0);

  useEffect(() => {
    setCandidateIndex(0);
  }, [src, fallbackSrc]);

  if (candidateIndex >= candidates.length) {
    return <>{fallback}</>;
  }

  return (
    <img
      src={candidates[candidateIndex]}
      alt={alt}
      className={className}
      loading={loading}
      onError={() => setCandidateIndex((idx) => idx + 1)}
    />
  );
};
