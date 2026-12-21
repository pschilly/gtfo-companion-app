import React, { useMemo, useRef, useState } from 'react';
import {
  ChatText,
  CircleNotch,
  ListBullets,
  PaperPlaneRight,
  TextB,
  TextItalic,
  TextStrikethrough,
  TextUnderline,
  Trash,
} from '@phosphor-icons/react';
import { MarkdownViewer } from './MarkdownViewer';
import {
  createMemberNoteComment,
  deleteMemberNoteComment,
  MentionableStaffItem,
} from '../services/memberNotesService';
import { MemberNoteComment } from '../types';
import { formatShortDate } from '../utils/formatters';

interface MemberNoteCommentsSectionProps {
  noteId: number;
  comments: MemberNoteComment[];
  canComment: boolean;
  mentionableStaff: MentionableStaffItem[];
  baseUrl: string;
  token?: string;
  onChanged: () => Promise<void>;
}

export const MemberNoteCommentsSection: React.FC<MemberNoteCommentsSectionProps> = ({
  noteId,
  comments,
  canComment,
  mentionableStaff,
  baseUrl,
  token,
  onChanged,
}) => {
  const [expanded, setExpanded] = useState(comments.length > 0);
  const [draft, setDraft] = useState('');
  const [mentionedIds, setMentionedIds] = useState<number[]>([]);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const mentionMatches = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.trim().toLowerCase();
    return mentionableStaff
      .filter((s) => !q || s.callsign.toLowerCase().includes(q) || s.role_label.toLowerCase().includes(q))
      .slice(0, 8);
  }, [mentionQuery, mentionableStaff]);

  const handleDraftChange = (val: string) => {
    setDraft(val);
    const cursor = inputRef.current?.selectionStart ?? val.length;
    const before = val.slice(0, cursor);
    const atMatch = before.match(/(?:^|\s)@([^\s@]{0,30})$/);
    setMentionQuery(atMatch ? atMatch[1] : null);
  };

  const insertMention = (staff: MentionableStaffItem) => {
    const cursor = inputRef.current?.selectionStart ?? draft.length;
    const before = draft.slice(0, cursor);
    const after = draft.slice(cursor);
    const replacedBefore = before.replace(/@([^\s@]{0,30})$/, `@${staff.callsign} `);
    setDraft(`${replacedBefore}${after}`);
    setMentionedIds((prev) => (prev.includes(staff.id) ? prev : [...prev, staff.id]));
    setMentionQuery(null);
    window.requestAnimationFrame(() => inputRef.current?.focus());
  };

  const applyFormat = (prefix: string, suffix: string, placeholder: string) => {
    const el = inputRef.current;
    const start = el?.selectionStart ?? draft.length;
    const end = el?.selectionEnd ?? draft.length;
    const selected = draft.slice(start, end) || placeholder;
    const next = `${draft.slice(0, start)}${prefix}${selected}${suffix}${draft.slice(end)}`;
    setDraft(next);
    window.requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
    });
  };

  const applyList = () => {
    const el = inputRef.current;
    const start = el?.selectionStart ?? draft.length;
    const end = el?.selectionEnd ?? draft.length;
    const selected = draft.slice(start, end);
    const replacement = selected
      ? selected
          .split('\n')
          .map((line) => (line.trim().startsWith('- ') ? line : `- ${line}`))
          .join('\n')
      : `${start > 0 && draft[start - 1] !== '\n' ? '\n' : ''}- `;
    const next = `${draft.slice(0, start)}${replacement}${draft.slice(end)}`;
    setDraft(next);
    window.requestAnimationFrame(() => {
      el?.focus();
      const pos = start + replacement.length;
      el?.setSelectionRange(pos, pos);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    setIsSending(true);
    setErrorMsg(null);
    try {
      // Only send IDs that are still referenced in the comment text
      const activeIds = mentionedIds.filter((id) => {
        const staff = mentionableStaff.find((s) => s.id === id);
        return staff ? trimmed.toLowerCase().includes(`@${staff.callsign.toLowerCase()}`) : false;
      });
      await createMemberNoteComment(
        baseUrl,
        noteId,
        { body: trimmed, mentioned_user_ids: activeIds },
        token
      );
      setDraft('');
      setMentionedIds([]);
      setMentionQuery(null);
      setExpanded(true);
      await onChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to post comment.');
    } finally {
      setIsSending(false);
    }
  };

  const handleDelete = async (commentId: number) => {
    setDeletingId(commentId);
    setErrorMsg(null);
    try {
      await deleteMemberNoteComment(baseUrl, commentId, token);
      await onChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete comment.');
    } finally {
      setDeletingId(null);
    }
  };

  if (comments.length === 0 && !canComment) {
    return null;
  }

  return (
    <div className="pt-2.5 mt-2 border-t border-stone-800/80 space-y-2">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="text-[11px] font-semibold text-stone-400 hover:text-amber-300 inline-flex items-center gap-1.5 cursor-pointer transition-colors"
      >
        <ChatText className="w-3.5 h-3.5" />
        <span>
          Comments ({comments.length})
        </span>
      </button>

      {expanded && (
        <div className="space-y-2 pl-2 border-l-2 border-stone-800">
          {errorMsg && <div className="text-[11px] text-rose-300">{errorMsg}</div>}

          {comments.map((c) => (
            <div
              key={c.id}
              className="rounded-lg bg-stone-900/70 border border-stone-800/80 px-3 py-2 space-y-1"
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-semibold text-stone-200 truncate">
                    {c.author?.callsign || 'Staff'}
                  </span>
                  {c.created_at && (
                    <span className="text-stone-500 font-mono text-[10px]">
                      {formatShortDate(c.created_at)}
                    </span>
                  )}
                </div>
                {c.can_delete && (
                  <button
                    type="button"
                    disabled={deletingId === c.id}
                    onClick={() => void handleDelete(c.id)}
                    className="p-0.5 rounded text-stone-500 hover:text-rose-400 cursor-pointer disabled:opacity-50"
                    title="Delete comment"
                  >
                    <Trash className="w-3 h-3" />
                  </button>
                )}
              </div>
              <MarkdownViewer content={c.body} compact />
            </div>
          ))}

          {canComment && (
            <form onSubmit={handleSubmit} className="relative space-y-1.5 pt-1">
              <div className="rounded-lg border border-stone-800 bg-stone-950 focus-within:border-amber-500/50 overflow-hidden">
                <div className="flex items-center gap-0.5 px-1.5 py-1 border-b border-stone-800/80 bg-stone-900/60">
                  <button
                    type="button"
                    onClick={() => applyFormat('**', '**', 'bold')}
                    title="Bold"
                    className="p-1 rounded text-stone-400 hover:text-stone-100 hover:bg-stone-800 cursor-pointer"
                  >
                    <TextB className="w-3.5 h-3.5" weight="bold" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFormat('*', '*', 'italic')}
                    title="Italic"
                    className="p-1 rounded text-stone-400 hover:text-stone-100 hover:bg-stone-800 cursor-pointer"
                  >
                    <TextItalic className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFormat('__', '__', 'underline')}
                    title="Underline"
                    className="p-1 rounded text-stone-400 hover:text-stone-100 hover:bg-stone-800 cursor-pointer"
                  >
                    <TextUnderline className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFormat('~~', '~~', 'strikethrough')}
                    title="Strikethrough"
                    className="p-1 rounded text-stone-400 hover:text-stone-100 hover:bg-stone-800 cursor-pointer"
                  >
                    <TextStrikethrough className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-px h-3.5 bg-stone-700 mx-0.5" />
                  <button
                    type="button"
                    onClick={applyList}
                    title="Bullet List"
                    className="p-1 rounded text-stone-400 hover:text-stone-100 hover:bg-stone-800 cursor-pointer"
                  >
                    <ListBullets className="w-3.5 h-3.5" />
                  </button>
                </div>

                <textarea
                  ref={inputRef}
                  value={draft}
                  onChange={(e) => handleDraftChange(e.target.value)}
                  rows={2}
                  maxLength={2000}
                  placeholder="Add a staff comment... Type @ to mention Specialists or Leadership"
                  className="w-full px-2.5 py-2 bg-transparent focus:outline-none text-xs text-stone-100 placeholder:text-stone-500 resize-y"
                />
              </div>

              {mentionQuery !== null && mentionMatches.length > 0 && (
                <div className="absolute left-0 right-0 bottom-full mb-1 z-30 rounded-xl bg-stone-900 border border-stone-700 shadow-2xl max-h-48 overflow-y-auto p-1">
                  {mentionMatches.map((staff) => (
                    <button
                      key={staff.id}
                      type="button"
                      onClick={() => insertMention(staff)}
                      className="w-full px-2.5 py-1.5 rounded-lg text-left hover:bg-stone-800 flex items-center justify-between gap-2 text-xs cursor-pointer"
                    >
                      <span className="font-semibold text-stone-100 truncate">
                        @{staff.callsign}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 shrink-0">
                        {staff.role_label}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-end">
                <button
                  type="submit"
                  disabled={isSending || !draft.trim()}
                  className="h-7 px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  {isSending ? (
                    <CircleNotch className="w-3 h-3 animate-spin" />
                  ) : (
                    <PaperPlaneRight className="w-3 h-3" />
                  )}
                  <span>Post Comment</span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
};
