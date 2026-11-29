import React, { useEffect, useRef, useState } from 'react';
import { Check, ShareNetwork } from '@phosphor-icons/react';
import { useApp } from '../context/AppContext';
import { copyShareLinkToClipboard, ShareLinkTarget } from '../utils/deepLinks';

interface ShareLinkButtonProps {
  target: ShareLinkTarget;
  label?: string;
  title?: string;
  size?: 'sm' | 'md';
  iconOnly?: boolean;
  className?: string;
  onCopied?: (url: string) => void;
}

export const ShareLinkButton: React.FC<ShareLinkButtonProps> = ({
  target,
  label = 'Share',
  title = 'Copy clickable Discord/portal share link',
  size = 'md',
  iconOnly = false,
  className = '',
  onCopied,
}) => {
  const { settings } = useApp();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const url = await copyShareLinkToClipboard(target, settings.memberPortalApiUrl);
      setCopied(true);
      onCopied?.(url);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        setCopied(false);
      }, 2000);
    } catch {
      // Clipboard write may fail if document is unfocused
    }
  };

  const paddingClass = iconOnly
    ? size === 'sm'
      ? 'p-1.5'
      : 'p-2'
    : size === 'sm'
    ? 'px-2.5 py-1.5'
    : 'px-3 py-2';

  return (
    <button
      type="button"
      onClick={handleClick}
      title={copied ? 'Share link copied to clipboard' : title}
      aria-label={iconOnly ? title : undefined}
      className={`${paddingClass} rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors shrink-0 cursor-pointer ${
        copied
          ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
          : 'bg-stone-900/90 hover:bg-stone-800 border-stone-700/90 text-stone-300 hover:text-amber-300 hover:border-amber-500/40'
      } ${className}`}
    >
      {copied ? (
        <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" weight="bold" />
      ) : (
        <ShareNetwork className="w-3.5 h-3.5 text-amber-400 shrink-0" />
      )}
      {!iconOnly && <span>{copied ? 'Copied' : label}</span>}
    </button>
  );
};
