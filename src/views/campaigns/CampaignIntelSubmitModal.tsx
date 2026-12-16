import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Binoculars, CircleNotch, Trash, UploadSimple, X } from '@phosphor-icons/react';
import { MarkdownEditor } from '../../components/MarkdownEditor';
import {
  IntelAttachmentInput,
  IntelMutationPayload,
} from '../../services/campaignCrudService';
import { CampaignIntelReportItem, CampaignMissionItem } from '../../types';

interface CampaignIntelSubmitModalProps {
  isOpen: boolean;
  editingReport?: CampaignIntelReportItem | null;
  missions: CampaignMissionItem[];
  isSaving: boolean;
  errorMsg: string | null;
  onClose: () => void;
  onSubmit: (payload: IntelMutationPayload) => Promise<void>;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Unable to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export const CampaignIntelSubmitModal: React.FC<CampaignIntelSubmitModalProps> = ({
  isOpen,
  editingReport = null,
  missions,
  isSaving,
  errorMsg,
  onClose,
  onSubmit,
}) => {
  const [title, setTitle] = useState('');
  const [missionId, setMissionId] = useState('');
  const [notes, setNotes] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [attachments, setAttachments] = useState<IntelAttachmentInput[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (editingReport) {
      setTitle(editingReport.title || '');
      setMissionId(editingReport.missionId ? String(editingReport.missionId) : '');
      setNotes(editingReport.notes || '');
      setVideoUrl(editingReport.videoUrl || '');
      setAttachments([]);
    } else {
      setTitle('');
      setMissionId('');
      setNotes('');
      setVideoUrl('');
      setAttachments([]);
    }
    setFileError(null);
  }, [isOpen, editingReport]);

  if (!isOpen) return null;

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    setFileError(null);

    const added: IntelAttachmentInput[] = [];
    for (const file of files.slice(0, Math.max(0, 6 - attachments.length))) {
      if (file.size > 10 * 1024 * 1024) {
        setFileError(`"${file.name}" exceeds the 10 MB limit.`);
        continue;
      }
      try {
        const data_url = await readFileAsDataUrl(file);
        added.push({ filename: file.name, data_url });
      } catch (err) {
        setFileError(err instanceof Error ? err.message : 'Unable to read attachment.');
      }
    }

    if (added.length > 0) {
      setAttachments((prev) => [...prev, ...added]);
    }
    e.target.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSubmit({
      title: title.trim(),
      notes: notes.trim() || null,
      mission_id: missionId ? Number(missionId) : null,
      video_url: videoUrl.trim() || null,
      attachments: attachments.length > 0 ? attachments : undefined,
    });
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={(e) => e.stopPropagation()}
    >
      <div
        className="w-full max-w-xl max-h-[90vh] rounded-2xl bg-stone-900 border border-stone-700 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-stone-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Binoculars className="w-5 h-5 text-emerald-400" weight="duotone" />
            <h2 className="text-base font-display font-bold text-stone-100">
              {editingReport ? `Edit Intel Report — ${editingReport.title}` : 'Submit Campaign Intel Report'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-400 hover:text-stone-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {(errorMsg || fileError) && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
              {errorMsg || fileError}
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
              Report Title *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. SA-6 Radar Track North of Palmyra"
              className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-emerald-500/50"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
              Linked Mission (Optional)
            </label>
            <select
              value={missionId}
              onChange={(e) => setMissionId(e.target.value)}
              className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100"
            >
              <option value="">General Campaign Intel</option>
              {missions.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.statusLabel})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
              Intelligence Notes &amp; Observations (Markdown — posted to Discord)
            </label>
            <MarkdownEditor
              value={notes}
              onChange={setNotes}
              placeholder="Coordinates, threat composition, BDA, target behavior, recommended tactics (Markdown supported)..."
              minHeightClass="min-h-[130px]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
              Video / Gun-Cam URL (Optional)
            </label>
            <input
              type="url"
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
              placeholder="https://youtube.com/watch?v=..."
              className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100"
            />
          </div>

          {!editingReport && (
            <div className="space-y-2">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                Imagery / File Attachments (Up to 6 files, max 10 MB each)
              </label>
              <label className="flex items-center justify-center gap-2 p-3 rounded-xl bg-stone-950 border border-dashed border-stone-700 hover:border-emerald-500/50 text-xs text-stone-300 cursor-pointer transition-colors">
                <UploadSimple className="w-4 h-4 text-emerald-400" />
                <span>Click to attach screenshots, TGP imagery, or PDFs</span>
                <input
                  type="file"
                  multiple
                  accept="image/*,.pdf,.txt,.mp3,.wav,.mp4"
                  onChange={handleFilesSelected}
                  className="hidden"
                />
              </label>

              {attachments.length > 0 && (
                <div className="space-y-1.5">
                  {attachments.map((att, idx) => (
                    <div
                      key={`${att.filename}-${idx}`}
                      className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-300"
                    >
                      <span className="truncate">{att.filename}</span>
                      <button
                        type="button"
                        onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-stone-400 hover:text-red-300 cursor-pointer"
                      >
                        <Trash className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="pt-3 border-t border-stone-800 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="h-9 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isSaving && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
              <span>{editingReport ? 'Save Intel Report' : 'Submit Intel Report'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
