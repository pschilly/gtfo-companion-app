import React from 'react';
import {
  Medal,
  PencilSimple,
  PushPin,
  Sparkle,
  User,
} from '@phosphor-icons/react';
import { AvatarImage } from '../../components/AvatarImage';
import { MarkdownViewer } from '../../components/MarkdownViewer';
import { MemberNoteItem } from '../../types';
import { formatShortDate } from '../../utils/formatters';

interface BravoZuluSectionProps {
  items: MemberNoteItem[];
  memberCallsign: string;
  isOwnProfile?: boolean;
  canNominate?: boolean;
  canDirectPublish?: boolean;
  isLoading?: boolean;
  onNominateClick?: () => void;
}

export const BravoZuluSection: React.FC<BravoZuluSectionProps> = ({
  items,
  memberCallsign,
  isOwnProfile = false,
  canNominate = false,
  canDirectPublish = false,
  isLoading = false,
  onNominateClick,
}) => {
  const sortedItems = React.useMemo(() => {
    return [...items].sort((a, b) => {
      if (a.is_pinned !== b.is_pinned) {
        return a.is_pinned ? -1 : 1;
      }
      const ta = a.created_at ? Date.parse(a.created_at) : 0;
      const tb = b.created_at ? Date.parse(b.created_at) : 0;
      return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
    });
  }, [items]);

  return (
    <div className="rounded-2xl border border-stone-800 bg-stone-900/90 p-5 space-y-4 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-stone-800/80">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400 shrink-0">
            <Medal weight="duotone" className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-display font-semibold uppercase tracking-wider text-amber-400">
              Commendations
            </h3>
            <p className="text-xs text-stone-400">
              {isOwnProfile
                ? 'Approved peer and leadership commendations on your public record.'
                : `Commendations recognizing ${memberCallsign}'s commitment to the community.`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-2.5 py-0.5 rounded-full bg-stone-950 border border-stone-800 text-xs font-mono font-bold text-amber-300 tabular-nums">
            {sortedItems.length}
          </span>

          {!isOwnProfile && canNominate && onNominateClick && (
            <button
              type="button"
              onClick={onNominateClick}
              className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-display font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow"
            >
              <Sparkle weight="fill" className="w-3.5 h-3.5" />
              <span>{canDirectPublish ? 'Give Bravo Zulu' : 'Nominate Bravo Zulu'}</span>
            </button>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="py-6 text-center text-xs text-stone-400">
          Loading Bravo Zulu commendations...
        </div>
      ) : sortedItems.length === 0 ? (
        <div className="rounded-xl border border-dashed border-stone-800 bg-stone-950/60 p-6 text-center space-y-1.5">
          <div className="text-xs font-semibold text-stone-300">
            No Bravo Zulu commendations published yet.
          </div>
          <div className="text-xs text-stone-500">
            {!isOwnProfile && canNominate
              ? `Recognize ${memberCallsign} for teamwork, airmanship, or mentorship.`
              : 'Peer and staff commendations appear here once approved.'}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {sortedItems.map((item) => (
            <div
              key={item.id}
              className={`rounded-xl border p-4 space-y-2.5 transition-colors ${
                item.is_pinned
                  ? 'bg-gradient-to-br from-amber-950/35 via-stone-950/90 to-stone-950 border-amber-500/45 shadow-md'
                  : 'bg-stone-950/80 border-stone-800/90'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[11px] font-bold uppercase tracking-wider">
                    <Sparkle weight="fill" className="w-3 h-3" />
                    <span>Bravo Zulu</span>
                  </span>
                  {item.is_pinned && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/25 border border-amber-400/50 text-amber-200 text-[11px] font-bold uppercase tracking-wider">
                      <PushPin weight="fill" className="w-3 h-3" />
                      <span>Pinned</span>
                    </span>
                  )}

                  {(item.is_edited || item.edited_at) && (
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/35 text-amber-300 text-[11px] font-semibold"
                      title={
                        item.edited_at
                          ? `Edited ${formatShortDate(item.edited_at)}${item.editor && item.editor.id !== item.author_id ? ` by ${item.editor.callsign}` : ''}`
                          : 'Edited'
                      }
                    >
                      <PencilSimple className="w-3 h-3" />
                      <span>Edited</span>
                    </span>
                  )}
                </div>

                {item.created_at && (
                  <span className="text-[11px] font-mono text-stone-500 shrink-0">
                    {formatShortDate(item.created_at)}
                  </span>
                )}
              </div>

              {item.title && (
                <div className="font-display font-bold text-sm text-stone-100 leading-snug">
                  {item.title}
                </div>
              )}

              <MarkdownViewer content={item.body} compact />

              <div className="pt-2 border-t border-stone-800/70 flex items-center justify-between gap-2 text-xs text-stone-400">
                <div className="flex items-center gap-2 min-w-0">
                  <AvatarImage
                    src={item.author?.avatar_url}
                    alt={item.author?.callsign || 'Pilot'}
                    className="w-5 h-5 rounded-full object-cover border border-stone-700 shrink-0"
                    fallback={
                      <span className="w-5 h-5 rounded-full bg-stone-900 border border-stone-700 flex items-center justify-center shrink-0">
                        <User className="w-3 h-3 text-stone-500" />
                      </span>
                    }
                  />
                  <span className="truncate">
                    Recognized by{' '}
                    <strong className="text-stone-200">
                      {item.author?.callsign || item.author?.name || 'Taskforce Member'}
                    </strong>
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
