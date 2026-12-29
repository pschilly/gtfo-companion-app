import React, { useMemo, useRef, useState } from 'react';
import {
  ChatText,
  Check,
  CircleNotch,
  ListBullets,
  PaperPlaneRight,
  PencilSimple,
  TextB,
  TextItalic,
  TextStrikethrough,
  TextUnderline,
  Trash,
  X,
} from '@phosphor-icons/react';
import { MarkdownViewer } from './MarkdownViewer';
import {
  createMemberNoteComment,
  deleteMemberNoteComment,
  MentionableStaffItem,
  updateMemberNoteComment,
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

  const [editingCommentId, setEditingCommentId] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [editMentionedIds, setEditMentionedIds] = useState<number[]>([]);
  const [editMentionQuery, setEditMentionQuery] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const editInputRef = useRef<HTMLTextAreaElement | null>(null);

  const filterMentions = (query: string | null): MentionableStaffItem[] => {
    if (query === null) return [];
    const q = query.trim().toLowerCase();
    return mentionableStaff
      .filter((s) => !q || s.callsign.toLowerCase().includes(q) || s.role_label.toLowerCase().includes(q))
      .slice(0, 8);
  };

  const mentionMatches = useMemo(
    () => filterMentions(mentionQuery),
    [mentionQuery, mentionableStaff]
  );

  const editMentionMatches = useMemo(
    () => filterMentions(editMentionQuery),
    [editMentionQuery, mentionableStaff]
  );

  const extractMentionQuery = (val: string, el: HTMLTextAreaElement | null): string | null => {
    const cursor = el?.selectionStart ?? val.length;
    const before = val.slice(0, cursor);
    const atMatch = before.match(/(?:^|\s)@([^\s@]{0,30})$/);
    return atMatch ? atMatch[1] : null;
  };

  const handleDraftChange = (val: string) => {
    setDraft(val);
    setMentionQuery(extractMentionQuery(val, inputRef.current));
  };

  const handleEditDraftChange = (val: string) => {
    setEditDraft(val);
    setEditMentionQuery(extractMentionQuery(val, editInputRef.current));
  };

  const insertMentionFor = (
    staff: MentionableStaffItem,
    currentVal: string,
    el: HTMLTextAreaElement | null,
    setVal: React.Dispatch<React.SetStateAction<string>>,
    setIds: React.Dispatch<React.SetStateAction<number[]>>,
    setQuery: React.Dispatch<React.SetStateAction<string | null>>
  ) => {
    const cursor = el?.selectionStart ?? currentVal.length;
    const before = currentVal.slice(0, cursor);
    const after = currentVal.slice(cursor);
    const replacedBefore = before.replace(/@([^\s@]{0,30})$/, `@${staff.callsign} `);
    setVal(`${replacedBefore}${after}`);
    setIds((prev) => (prev.includes(staff.id) ? prev : [...prev, staff.id]));
    setQuery(null);
    window.requestAnimationFrame(() => el?.focus());
  };

  const applyFormatFor = (
    currentVal: string,
    el: HTMLTextAreaElement | null,
    setVal: React.Dispatch<React.SetStateAction<string>>,
    prefix: string,
    suffix: string,
    placeholder: string
  ) => {
    const start = el?.selectionStart ?? currentVal.length;
    const end = el?.selectionEnd ?? currentVal.length;
    const selected = currentVal.slice(start, end) || placeholder;
    const next = `${currentVal.slice(0, start)}${prefix}${selected}${suffix}${currentVal.slice(end)}`;
    setVal(next);
    window.requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
    });
  };

  const applyListFor = (
    currentVal: string,
    el: HTMLTextAreaElement | null,
    setVal: React.Dispatch<React.SetStateAction<string>>
  ) => {
    const start = el?.selectionStart ?? currentVal.length;
    const end = el?.selectionEnd ?? currentVal.length;
    const selected = currentVal.slice(start, end);
    const replacement = selected
      ? selected
          .split('\n')
          .map((line) => (line.trim().startsWith('- ') ? line : `- ${line}`))
          .join('\n')
      : `${start > 0 && currentVal[start - 1] !== '\n' ? '\n' : ''}- `;
    const next = `${currentVal.slice(0, start)}${replacement}${currentVal.slice(end)}`;
    setVal(next);
    window.requestAnimationFrame(() => {
      el?.focus();
      const pos = start + replacement.length;
      el?.setSelectionRange(pos, pos);
    });
  };

  const collectActiveMentionIds = (text: string, trackedIds: number[]): number[] => {
    const lowerText = text.toLowerCase();
    const activeSet = new Set<number>();
    for (const id of trackedIds) {
      const staff = mentionableStaff.find((s) => s.id === id);
      if (staff && lowerText.includes(`@${staff.callsign.toLowerCase()}`)) {
        activeSet.add(id);
      }
    }
    for (const staff of mentionableStaff) {
      if (lowerText.includes(`@${staff.callsign.toLowerCase()}`)) {
        activeSet.add(staff.id);
      }
    }
    return Array.from(activeSet);
  };

  const openEditComment = (comment: MemberNoteComment) => {
    setErrorMsg(null);
    setEditingCommentId(comment.id);
    setEditDraft(comment.body);
    setEditMentionedIds(comment.mentioned_user_ids || []);
    setEditMentionQuery(null);
    window.requestAnimationFrame(() => {
      editInputRef.current?.focus();
    });
  };

  const cancelEditComment = () => {
    setEditingCommentId(null);
    setEditDraft('');
    setEditMentionedIds([]);
    setEditMentionQuery(null);
  };

  const handleSaveEdit = async (e: React.FormEvent, commentId: number) => {
    e.preventDefault();
    const trimmed = editDraft.trim();
    if (!trimmed) return;
    setIsSavingEdit(true);
    setErrorMsg(null);
    try {
      const activeIds = collectActiveMentionIds(trimmed, editMentionedIds);
      await updateMemberNoteComment(
        baseUrl,
        commentId,
        { body: trimmed, mentioned_user_ids: activeIds },
        token
      );
      cancelEditComment();
      await onChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update comment.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    setIsSending(true);
    setErrorMsg(null);
    try {
      const activeIds = collectActiveMentionIds(trimmed, mentionedIds);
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
      if (editingCommentId === commentId) {
        cancelEditComment();
      }
      await onChanged();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete comment.');
    } finally {
      setDeletingId(null);
    }
  };

  const renderFormatToolbar = (
    currentVal: string,
    elRef: React.RefObject<HTMLTextAreaElement | null>,
    setVal: React.Dispatch<React.SetStateAction<string>>
  ) => (
    <div className="flex items-center gap-0.5 px-1.5 py-1 border-b border-stone-800/80 bg-stone-900/60">
      <button
        type="button"
        onClick={() => applyFormatFor(currentVal, elRef.current, setVal, '**', '**', 'bold')}
        title="Bold"
        className="p-1 rounded text-stone-400 hover:text-stone-100 hover:bg-stone-800 cursor-pointer"
      >
        <TextB className="w-3.5 h-3.5" weight="bold" />
      </button>
      <button
        type="button"
        onClick={() => applyFormatFor(currentVal, elRef.current, setVal, '*', '*', 'italic')}
        title="Italic"
        className="p-1 rounded text-stone-400 hover:text-stone-100 hover:bg-stone-800 cursor-pointer"
      >
        <TextItalic className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => applyFormatFor(currentVal, elRef.current, setVal, '__', '__', 'underline')}
        title="Underline"
        className="p-1 rounded text-stone-400 hover:text-stone-100 hover:bg-stone-800 cursor-pointer"
      >
        <TextUnderline className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => applyFormatFor(currentVal, elRef.current, setVal, '~~', '~~', 'strikethrough')}
        title="Strikethrough"
        className="p-1 rounded text-stone-400 hover:text-stone-100 hover:bg-stone-800 cursor-pointer"
      >
        <TextStrikethrough className="w-3.5 h-3.5" />
      </button>
      <span className="w-px h-3.5 bg-stone-700 mx-0.5" />
      <button
        type="button"
        onClick={() => applyListFor(currentVal, elRef.current, setVal)}
        title="Bullet List"
        className="p-1 rounded text-stone-400 hover:text-stone-100 hover:bg-stone-800 cursor-pointer"
      >
        <ListBullets className="w-3.5 h-3.5" />
      </button>
    </div>
  );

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
        <span>Comments ({comments.length})</span>
      </button>

      {expanded && (
        <div className="space-y-2 pl-2 border-l-2 border-stone-800">
          {errorMsg && <div className="text-[11px] text-rose-300">{errorMsg}</div>}

          {comments.map((c) => {
            const isEditing = editingCommentId === c.id;
            const editedTitle = c.edited_at
              ? `Edited ${formatShortDate(c.edited_at)}${c.editor && c.editor.id !== c.author_id ? ` by ${c.editor.callsign}` : ''}`
              : 'Edited';

            return (
              <div
                key={c.id}
                className="rounded-lg bg-stone-900/70 border border-stone-800/80 px-3 py-2 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="font-semibold text-stone-200 truncate">
                      {c.author?.callsign || 'Staff'}
                    </span>
                    {c.created_at && (
                      <span className="text-stone-500 font-mono text-[10px]">
                        {formatShortDate(c.created_at)}
                      </span>
                    )}
                    {(c.is_edited || c.edited_at) && (
                      <span
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-300/90 text-[10px] font-medium"
                        title={editedTitle}
                      >
                        <PencilSimple className="w-2.5 h-2.5" />
                        <span>Edited</span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {c.can_edit && !isEditing && (
                      <button
                        type="button"
                        onClick={() => openEditComment(c)}
                        className="p-0.5 rounded text-stone-500 hover:text-amber-300 cursor-pointer"
                        title="Edit comment"
                      >
                        <PencilSimple className="w-3 h-3" />
                      </button>
                    )}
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
                </div>

                {isEditing ? (
                  <form
                    onSubmit={(e) => void handleSaveEdit(e, c.id)}
                    className="relative space-y-1.5 pt-1"
                  >
                    <div className="rounded-lg border border-amber-500/40 bg-stone-950 overflow-hidden">
                      {renderFormatToolbar(editDraft, editInputRef, setEditDraft)}
                      <textarea
                        ref={editInputRef}
                        value={editDraft}
                        onChange={(e) => handleEditDraftChange(e.target.value)}
                        rows={2}
                        maxLength={2000}
                        disabled={isSavingEdit}
                        placeholder="Edit comment..."
                        className="w-full px-2.5 py-2 bg-transparent focus:outline-none text-xs text-stone-100 placeholder:text-stone-500 resize-y"
                      />
                    </div>

                    {editMentionQuery !== null && editMentionMatches.length > 0 && (
                      <div className="absolute left-0 right-0 bottom-full mb-1 z-30 rounded-xl bg-stone-900 border border-stone-700 shadow-2xl max-h-48 overflow-y-auto p-1">
                        {editMentionMatches.map((staff) => (
                          <button
                            key={staff.id}
                            type="button"
                            onClick={() =>
                              insertMentionFor(
                                staff,
                                editDraft,
                                editInputRef.current,
                                setEditDraft,
                                setEditMentionedIds,
                                setEditMentionQuery
                              )
                            }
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

                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        disabled={isSavingEdit}
                        onClick={cancelEditComment}
                        className="h-7 px-2.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        <X className="w-3 h-3" />
                        <span>Cancel</span>
                      </button>
                      <button
                        type="submit"
                        disabled={isSavingEdit || !editDraft.trim()}
                        className="h-7 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        {isSavingEdit ? (
                          <CircleNotch className="w-3 h-3 animate-spin" />
                        ) : (
                          <Check weight="bold" className="w-3 h-3" />
                        )}
                        <span>Save</span>
                      </button>
                    </div>
                  </form>
                ) : (
                  <MarkdownViewer content={c.body} compact />
                )}
              </div>
            );
          })}

          {canComment && (
            <form onSubmit={handleSubmit} className="relative space-y-1.5 pt-1">
              <div className="rounded-lg border border-stone-800 bg-stone-950 focus-within:border-amber-500/50 overflow-hidden">
                {renderFormatToolbar(draft, inputRef, setDraft)}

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
                      onClick={() =>
                        insertMentionFor(
                          staff,
                          draft,
                          inputRef.current,
                          setDraft,
                          setMentionedIds,
                          setMentionQuery
                        )
                      }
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
