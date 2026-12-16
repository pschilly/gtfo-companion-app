import React, { useEffect, useState } from 'react';
import { Clock } from '@phosphor-icons/react';
import {
  DISCORD_TIMESTAMP_REGEX,
  DiscordTimestampStyle,
  formatDiscordTimestamp,
  formatDiscordTimestampTooltip,
  getRelativeTimestampRefreshMs,
  parseDiscordTimestampToken,
} from '../utils/discordTimestamps';

interface DiscordTimestampBadgeProps {
  unixSeconds: number;
  style?: DiscordTimestampStyle;
  compact?: boolean;
  variant?: 'badge' | 'inline';
}

export const DiscordTimestampBadge: React.FC<DiscordTimestampBadgeProps> = ({
  unixSeconds,
  style = 'f',
  compact = false,
  variant = 'badge',
}) => {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (style !== 'R') return;
    let timerId: number | undefined;

    const scheduleTick = () => {
      const currentNow = Date.now();
      const delay = getRelativeTimestampRefreshMs(unixSeconds, currentNow);
      timerId = window.setTimeout(() => {
        setNowMs(Date.now());
        scheduleTick();
      }, delay);
    };

    scheduleTick();
    return () => {
      if (timerId !== undefined) {
        window.clearTimeout(timerId);
      }
    };
  }, [unixSeconds, style]);

  const formatted = formatDiscordTimestamp(unixSeconds, style, nowMs);
  const tooltip = formatDiscordTimestampTooltip(unixSeconds);
  const dateObj = new Date(unixSeconds * 1000);
  const isoString = Number.isNaN(dateObj.getTime()) ? undefined : dateObj.toISOString();

  if (variant === 'inline') {
    return (
      <time
        dateTime={isoString}
        title={tooltip}
        className="text-amber-200/95 font-medium cursor-help"
      >
        {formatted}
      </time>
    );
  }

  return (
    <time
      dateTime={isoString}
      title={tooltip}
      className={`inline items-baseline px-1.5 py-0.5 rounded-md bg-stone-800/90 border border-stone-700/75 text-amber-200 font-medium cursor-help ${
        compact ? 'text-[11px]' : 'text-[0.92em]'
      }`}
    >
      <Clock className="w-3 h-3 inline-block align-[-0.12em] mr-1 text-amber-400/80" />
      <span>{formatted}</span>
    </time>
  );
};

interface DiscordTimestampTextProps {
  text: string;
  variant?: 'badge' | 'inline';
}

export const DiscordTimestampText: React.FC<DiscordTimestampTextProps> = ({
  text,
  variant = 'inline',
}) => {
  if (!text || !text.includes('<t:')) {
    return <>{text}</>;
  }

  const regex = new RegExp(DISCORD_TIMESTAMP_REGEX.source, 'g');
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    const parsed = parseDiscordTimestampToken(token);
    if (parsed) {
      nodes.push(
        <DiscordTimestampBadge
          key={`ts-${match.index}-${parsed.unixSeconds}-${parsed.style}`}
          unixSeconds={parsed.unixSeconds}
          style={parsed.style}
          variant={variant}
        />
      );
    } else {
      nodes.push(token);
    }

    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return <>{nodes}</>;
};
