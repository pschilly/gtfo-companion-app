import React, { useEffect, useRef, useState } from 'react';
import { Binoculars, CircleNotch, Trash, UploadSimple } from '@phosphor-icons/react';
import { FloatingModalWindow } from '../../components/FloatingModalWindow';
import { MarkdownEditor } from '../../components/MarkdownEditor';
import { STATIC_CONFIG } from '../../config/constants';
import { useApp } from '../../context/AppContext';
import {
  fetchCampaignUnitCatalog,
  IntelAttachmentInput,
  IntelMutationPayload,
} from '../../services/campaignCrudService';
import {
  CampaignIntelReportItem,
  CampaignMissionItem,
  DcsUnitCatalogItem,
  IntelObservationInput,
} from '../../types';
import {
  IntelObservationEditor,
  IntelObservationEditorHandle,
} from './components/IntelObservationEditor';

interface CampaignIntelSubmitModalProps {
  isOpen: boolean;
  campaignId: number;
  editingReport?: CampaignIntelReportItem | null;
  missions: CampaignMissionItem[];
  isSaving: boolean;
  errorMsg: string | null;
  focusSignal?: number;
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
  campaignId,
  editingReport = null,
  missions,
  isSaving,
  errorMsg,
  focusSignal,
  onClose,
  onSubmit,
}) => {
  const { settings, userSession } = useApp();
  const [title, setTitle] = useState('');
  const [missionId, setMissionId] = useState('');
  const [notes, setNotes] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [attachments, setAttachments] = useState<IntelAttachmentInput[]>([]);
  const [observations, setObservations] = useState<IntelObservationInput[]>([]);
  const [unitCatalog, setUnitCatalog] = useState<DcsUnitCatalogItem[]>([]);
  const obsEditorRef = useRef<IntelObservationEditorHandle | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const initializedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isOpen || !campaignId) return;
    let active = true;
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    fetchCampaignUnitCatalog(baseUrl, campaignId, undefined, userSession?.accessToken)
      .then((res) => {
        if (active && res.units) setUnitCatalog(res.units);
      })
      .catch(() => {
        // Non-fatal: users can still type free-text unit names
      });
    return () => {
      active = false;
    };
  }, [isOpen, campaignId, settings.memberPortalApiUrl, userSession?.accessToken]);

  useEffect(() => {
    if (!isOpen) {
      initializedKeyRef.current = null;
      return;
    }
    const initKey = editingReport ? `edit:${editingReport.id}` : 'create';
    if (initializedKeyRef.current === initKey) {
      return;
    }
    initializedKeyRef.current = initKey;
    if (editingReport) {
      setTitle(editingReport.title || '');
      setMissionId(editingReport.missionId ? String(editingReport.missionId) : '');
      setNotes(editingReport.notes || '');
      setVideoUrl(editingReport.videoUrl || '');
      setAttachments([]);
      setObservations(
        (editingReport.observations || []).map((o) => ({
          id: o.id,
          unit_name: o.unitName,
          dcs_entity: o.dcsEntity ?? null,
          affiliation: o.affiliation,
          category: o.category,
          status: o.status,
          quantity: o.quantity,
          quantity_qualifier: o.quantityQualifier || 'exact',
          confidence: o.confidence,
          weapon: o.weapon ?? null,
          sector_label: o.sectorLabel ?? null,
          lat: o.lat ?? null,
          lng: o.lng ?? null,
          source: (o.source === 'dcs_bot' || o.source === 'ai_draft' ? o.source : 'manual'),
          external_event_id: o.externalEventId ?? null,
          notes: o.notes ?? null,
        }))
      );
    } else {
      setTitle('');
      setMissionId('');
      setNotes('');
      setVideoUrl('');
      setAttachments([]);
      setObservations([]);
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
    const finalObservations = obsEditorRef.current
      ? obsEditorRef.current.flushDraft()
      : observations;
    await onSubmit({
      title: title.trim(),
      notes: notes.trim() || null,
      mission_id: missionId ? Number(missionId) : null,
      video_url: videoUrl.trim() || null,
      attachments: attachments.length > 0 ? attachments : undefined,
      observations: finalObservations,
    });
  };

  return (
    <FloatingModalWindow
      isOpen={isOpen}
      onClose={onClose}
      onSubmit={handleSubmit}
      closeDisabled={isSaving}
      focusSignal={focusSignal}
      defaultWidth={840}
      defaultHeight={740}
      minWidth={540}
      minHeight={420}
      title={editingReport ? `Edit Intel Report — ${editingReport.title}` : 'Submit Campaign Intel Report'}
      subtitle="Field observations, target composition, BDA, and gun-cam attachments"
      icon={
        <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400">
          <Binoculars className="w-5 h-5" weight="duotone" />
        </div>
      }
    >
      <div className="flex-1 overflow-y-auto p-5 space-y-4">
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

          <IntelObservationEditor
            ref={obsEditorRef}
            rows={observations}
            onChange={setObservations}
            unitCatalog={unitCatalog}
            datalistId="intel-modal-unit-catalog"
          />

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
      </div>
    </FloatingModalWindow>
  );
};
