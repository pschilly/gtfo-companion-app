import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, CircleNotch, GraduationCap, Plus, Trash, UploadSimple } from '@phosphor-icons/react';
import { FloatingModalWindow } from './FloatingModalWindow';
import { MarkdownEditor } from './MarkdownEditor';
import { htmlToSimpleMarkdown } from '../utils/markdown';
import { QualificationAirframeOption, QualificationCourse } from '../types';
import { QualificationMutationPayload } from '../services/qualificationService';

interface QualificationCrudModalProps {
  isOpen: boolean;
  editingCourse: QualificationCourse | null;
  airframeOptions: QualificationAirframeOption[];
  isSaving: boolean;
  errorMsg: string | null;
  focusSignal?: number;
  onClose: () => void;
  onSubmit: (payload: QualificationMutationPayload) => Promise<void>;
}

export const QualificationCrudModal: React.FC<QualificationCrudModalProps> = ({
  isOpen,
  editingCourse,
  airframeOptions,
  isSaving,
  errorMsg,
  focusSignal,
  onClose,
  onSubmit,
}) => {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [xpValue, setXpValue] = useState('100');
  const [trackKind, setTrackKind] = useState<'airframe' | 'support'>('airframe');
  const [supportSpecialty, setSupportSpecialty] = useState<'ATC' | 'JTAC' | 'GCI'>('ATC');
  const [airframeId, setAirframeId] = useState<string>('');
  const [airframeIds, setAirframeIds] = useState<number[]>([]);
  const [awardsCampaignAirframe, setAwardsCampaignAirframe] = useState(false);
  const [awardedRole, setAwardedRole] = useState<'pilot' | 'crew' | 'both'>('pilot');
  const [inTrainingDiscordRole, setInTrainingDiscordRole] = useState('');
  const [badgePreviewUrl, setBadgePreviewUrl] = useState<string | null>(null);
  const [badgeDataUrl, setBadgeDataUrl] = useState<string | null>(null);
  const [removeBadge, setRemoveBadge] = useState(false);
  const [instructorBadgePreviewUrl, setInstructorBadgePreviewUrl] = useState<string | null>(null);
  const [instructorBadgeDataUrl, setInstructorBadgeDataUrl] = useState<string | null>(null);
  const [removeInstructorBadge, setRemoveInstructorBadge] = useState(false);
  const [xoBadgePreviewUrl, setXoBadgePreviewUrl] = useState<string | null>(null);
  const [xoBadgeDataUrl, setXoBadgeDataUrl] = useState<string | null>(null);
  const [removeXoBadge, setRemoveXoBadge] = useState(false);
  const [coBadgePreviewUrl, setCoBadgePreviewUrl] = useState<string | null>(null);
  const [coBadgeDataUrl, setCoBadgeDataUrl] = useState<string | null>(null);
  const [removeCoBadge, setRemoveCoBadge] = useState(false);
  const [badgeLocation, setBadgeLocation] = useState<'above' | 'below'>('above');
  const [badgeAlignment, setBadgeAlignment] = useState<'left' | 'center' | 'right'>('center');
  const [badgePrecedence, setBadgePrecedence] = useState('0');
  const badgeInputRef = useRef<HTMLInputElement | null>(null);
  const instructorBadgeInputRef = useRef<HTMLInputElement | null>(null);
  const xoBadgeInputRef = useRef<HTMLInputElement | null>(null);
  const coBadgeInputRef = useRef<HTMLInputElement | null>(null);
  const [localValidationError, setLocalValidationError] = useState<string | null>(null);
  const [description, setDescription] = useState('');
  const [requirements, setRequirements] = useState<Array<{ skill: string; benchmarks: string }>>([
    { skill: '', benchmarks: '' },
  ]);
  const [evaluationTemplate, setEvaluationTemplate] = useState<
    Array<{ id: string; category: string; metric: string; required: boolean }>
  >([]);
  const initializedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      initializedKeyRef.current = null;
      return;
    }
    const initKey = editingCourse ? `edit:${editingCourse.id}` : 'create';
    if (initializedKeyRef.current === initKey) {
      return;
    }
    initializedKeyRef.current = initKey;
    if (editingCourse) {
      setCode(editingCourse.code || '');
      setName(editingCourse.name || '');
      setXpValue(String(editingCourse.xpValue ?? 0));
      const existingSpec = editingCourse.supportSpecialty;
      if (existingSpec === 'ATC' || existingSpec === 'JTAC' || existingSpec === 'GCI') {
        setTrackKind('support');
        setSupportSpecialty(existingSpec);
      } else {
        setTrackKind('airframe');
        setSupportSpecialty('ATC');
      }
      setAirframeId(editingCourse.airframeId ? String(editingCourse.airframeId) : String(airframeOptions[0]?.id ?? ''));
      setAirframeIds(
        editingCourse.airframeIds && editingCourse.airframeIds.length > 0
          ? editingCourse.airframeIds
          : editingCourse.airframeId
            ? [editingCourse.airframeId]
            : []
      );
      setAwardsCampaignAirframe(Boolean(editingCourse.awardsCampaignAirframe));
      setAwardedRole(
        editingCourse.awardedRole === 'crew' || editingCourse.awardedRole === 'both'
          ? editingCourse.awardedRole
          : 'pilot'
      );
      setInTrainingDiscordRole(
        editingCourse.inTrainingDiscordRole || editingCourse.in_training_discord_role || ''
      );
      setBadgePreviewUrl(editingCourse.badgeUrl || null);
      setBadgeDataUrl(null);
      setRemoveBadge(false);
      setInstructorBadgePreviewUrl(editingCourse.instructorBadgeUrl || null);
      setInstructorBadgeDataUrl(null);
      setRemoveInstructorBadge(false);
      setXoBadgePreviewUrl(editingCourse.xoBadgeUrl || null);
      setXoBadgeDataUrl(null);
      setRemoveXoBadge(false);
      setCoBadgePreviewUrl(editingCourse.coBadgeUrl || null);
      setCoBadgeDataUrl(null);
      setRemoveCoBadge(false);
      setBadgeLocation(editingCourse.badgeLocation === 'below' ? 'below' : 'above');
      setBadgeAlignment(
        editingCourse.badgeAlignment === 'left' || editingCourse.badgeAlignment === 'right'
          ? editingCourse.badgeAlignment
          : 'center'
      );
      setBadgePrecedence(String(editingCourse.badgePrecedence ?? 0));
      setLocalValidationError(null);
      setDescription(htmlToSimpleMarkdown(editingCourse.description));
      setRequirements(
        editingCourse.requirements && editingCourse.requirements.length > 0
          ? editingCourse.requirements.map((r) => ({
              skill: r.skill || '',
              benchmarks: htmlToSimpleMarkdown(r.benchmarks),
            }))
          : [{ skill: '', benchmarks: '' }]
      );
      setEvaluationTemplate(
        (editingCourse.evaluationTemplate || []).map((m, idx) => ({
          id: m.id || `metric_${idx + 1}`,
          category: m.category || '',
          metric: m.metric || '',
          required: m.required !== false,
        }))
      );
    } else {
      setCode('');
      setName('');
      setXpValue('100');
      setTrackKind('airframe');
      setSupportSpecialty('ATC');
      const firstId = airframeOptions[0]?.id;
      setAirframeId(firstId ? String(firstId) : '');
      setAirframeIds(firstId ? [firstId] : []);
      setAwardsCampaignAirframe(false);
      setAwardedRole('pilot');
      setInTrainingDiscordRole('');
      setBadgePreviewUrl(null);
      setBadgeDataUrl(null);
      setRemoveBadge(false);
      setInstructorBadgePreviewUrl(null);
      setInstructorBadgeDataUrl(null);
      setRemoveInstructorBadge(false);
      setXoBadgePreviewUrl(null);
      setXoBadgeDataUrl(null);
      setRemoveXoBadge(false);
      setCoBadgePreviewUrl(null);
      setCoBadgeDataUrl(null);
      setRemoveCoBadge(false);
      setBadgeLocation('above');
      setBadgeAlignment('center');
      setBadgePrecedence('0');
      setLocalValidationError(null);
      setDescription('');
      setRequirements([{ skill: '', benchmarks: '' }]);
      setEvaluationTemplate([]);
    }
  }, [isOpen, editingCourse]);

  useEffect(() => {
    if (!isOpen || editingCourse || airframeOptions.length === 0) return;
    if (!airframeId && airframeIds.length === 0) {
      const firstId = airframeOptions[0]?.id;
      if (firstId) {
        setAirframeId(String(firstId));
        setAirframeIds([firstId]);
      }
    }
  }, [isOpen, editingCourse, airframeOptions, airframeId, airframeIds.length]);

  if (!isOpen) return null;

  const toggleVariant = (id: number) => {
    setAirframeIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBadgePick = (
    file: File | undefined,
    slot: 'standard' | 'instructor' | 'xo' | 'co'
  ) => {
    if (!file) return;
    setLocalValidationError(null);
    if (file.size > 8 * 1024 * 1024) {
      setLocalValidationError('Badge artwork must be 8 MB or smaller.');
      return;
    }
    const allowed = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    if (file.type && !allowed.includes(file.type.toLowerCase())) {
      setLocalValidationError('Badge artwork must be a PNG, JPG, or WEBP image.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : null;
      if (result) {
        if (slot === 'instructor') {
          setInstructorBadgeDataUrl(result);
          setInstructorBadgePreviewUrl(result);
          setRemoveInstructorBadge(false);
        } else if (slot === 'xo') {
          setXoBadgeDataUrl(result);
          setXoBadgePreviewUrl(result);
          setRemoveXoBadge(false);
        } else if (slot === 'co') {
          setCoBadgeDataUrl(result);
          setCoBadgePreviewUrl(result);
          setRemoveCoBadge(false);
        } else {
          setBadgeDataUrl(result);
          setBadgePreviewUrl(result);
          setRemoveBadge(false);
        }
      }
    };
    reader.onerror = () => {
      setLocalValidationError('Unable to read selected badge image.');
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedReqs = requirements
      .map((r) => ({ skill: r.skill.trim(), benchmarks: r.benchmarks.trim() }))
      .filter((r) => r.skill.length > 0 && r.benchmarks.length > 0);

    const parsedPrimary = trackKind === 'airframe' ? Number(airframeId) : null;
    if (trackKind === 'airframe' && !parsedPrimary) return;

    const trimmedRole = inTrainingDiscordRole.trim();
    if (trimmedRole && !/^\d+$/.test(trimmedRole)) {
      setLocalValidationError('In Training Discord Role ID must be a numeric Discord snowflake ID.');
      return;
    }
    setLocalValidationError(null);

    await onSubmit({
      code: code.trim(),
      name: name.trim(),
      description: description.trim() || null,
      xp_value: Math.max(0, Number(xpValue) || 0),
      support_specialty: trackKind === 'support' ? supportSpecialty : null,
      airframe_id: parsedPrimary,
      airframe_ids:
        trackKind === 'airframe'
          ? airframeIds.length > 0
            ? airframeIds
            : parsedPrimary
              ? [parsedPrimary]
              : []
          : [],
      awards_campaign_airframe: trackKind === 'airframe' && awardsCampaignAirframe,
      awarded_role: trackKind === 'airframe' && awardsCampaignAirframe ? awardedRole : null,
      in_training_discord_role: trimmedRole || null,
      badge_location: badgeLocation,
      badge_alignment: badgeAlignment,
      badge_precedence: Math.max(0, Math.floor(Number(badgePrecedence) || 0)),
      ...(badgeDataUrl ? { badge_data_url: badgeDataUrl } : {}),
      ...(editingCourse && removeBadge && !badgeDataUrl ? { remove_badge: true } : {}),
      ...(instructorBadgeDataUrl ? { instructor_badge_data_url: instructorBadgeDataUrl } : {}),
      ...(editingCourse && removeInstructorBadge && !instructorBadgeDataUrl
        ? { remove_instructor_badge: true }
        : {}),
      ...(xoBadgeDataUrl ? { xo_badge_data_url: xoBadgeDataUrl } : {}),
      ...(editingCourse && removeXoBadge && !xoBadgeDataUrl ? { remove_xo_badge: true } : {}),
      ...(coBadgeDataUrl ? { co_badge_data_url: coBadgeDataUrl } : {}),
      ...(editingCourse && removeCoBadge && !coBadgeDataUrl ? { remove_co_badge: true } : {}),
      requirements: cleanedReqs,
      evaluation_template: evaluationTemplate
        .map((m, idx) => ({
          id: m.id || `metric_${idx + 1}`,
          category: m.category.trim() || null,
          metric: m.metric.trim(),
          required: m.required,
        }))
        .filter((m) => m.metric.length > 0),
    });
  };

  return (
    <FloatingModalWindow
      isOpen={isOpen}
      onClose={onClose}
      onSubmit={handleSubmit}
      closeDisabled={isSaving}
      focusSignal={focusSignal}
      defaultWidth={960}
      defaultHeight={800}
      minWidth={560}
      minHeight={420}
      title={editingCourse ? `Edit Qualification — ${editingCourse.code}` : 'Create Qualification'}
      subtitle="Define airframe / specialty track, XP reward, and required skills"
      icon={
        <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400">
          <GraduationCap className="w-5 h-5" weight="duotone" />
        </div>
      }
    >
      <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {(localValidationError || errorMsg) && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
              {localValidationError || errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                Code *
              </label>
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="e.g. FA18-WM"
                className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/50"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                Qualification Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. F/A-18C Combat Wingman"
                className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/50"
              />
            </div>
          </div>

          {/* Track Type: DCS Airframe vs Support Specialty (ATC / JTAC / GCI) */}
          <div className="flex items-center gap-1.5 p-1 rounded-xl bg-stone-950 border border-stone-800 w-fit text-xs">
            <button
              type="button"
              onClick={() => setTrackKind('airframe')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                trackKind === 'airframe'
                  ? 'bg-amber-500 text-stone-950 font-bold'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              DCS Airframe
            </button>
            <button
              type="button"
              onClick={() => setTrackKind('support')}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                trackKind === 'support'
                  ? 'bg-sky-500 text-stone-950 font-bold'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              Support Specialty (ATC / JTAC / GCI)
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {trackKind === 'airframe' ? (
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                  Primary Airframe *
                </label>
                <select
                  required
                  value={airframeId}
                  onChange={(e) => {
                    setAirframeId(e.target.value);
                    const idNum = Number(e.target.value);
                    if (idNum && !airframeIds.includes(idNum)) {
                      setAirframeIds((prev) => [...prev, idNum]);
                    }
                  }}
                  className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/50"
                >
                  <option value="">Select Airframe</option>
                  {airframeOptions.map((af) => (
                    <option key={af.id} value={af.id}>
                      {af.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                  Support Specialty *
                </label>
                <select
                  required
                  value={supportSpecialty}
                  onChange={(e) => setSupportSpecialty(e.target.value as 'ATC' | 'JTAC' | 'GCI')}
                  className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-sky-500/50"
                >
                  <option value="ATC">ATC — Air Traffic Control (SUP-ATC)</option>
                  <option value="JTAC">JTAC — Joint Terminal Attack Controller (SUP-JTAC)</option>
                  <option value="GCI">GCI — Ground Controlled Intercept (SUP-GCI)</option>
                </select>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                XP Value *
              </label>
              <input
                type="number"
                required
                min={0}
                value={xpValue}
                onChange={(e) => setXpValue(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/50"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
              In Training Discord Role ID (Optional)
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={inTrainingDiscordRole}
              onChange={(e) => {
                setInTrainingDiscordRole(e.target.value);
                if (localValidationError) setLocalValidationError(null);
              }}
              placeholder="e.g. 1336434289134276708"
              className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono focus:outline-none focus:border-sky-500/50"
            />
            <p className="text-[11px] text-stone-400">
              Added on Discord when a user signs up for training, and removed once they leave training or earn this qualification.
              {/^\d+$/.test(inTrainingDiscordRole.trim()) && (
                <span className="ml-2 font-mono text-sky-300">
                  Mention token: &lt;@&amp;{inTrainingDiscordRole.trim()}&gt;
                </span>
              )}
            </p>
          </div>

          {/* Ribbon Rack Badge */}
          <div className="p-3.5 rounded-2xl bg-stone-950/80 border border-stone-800 space-y-3">
            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                Ribbon Rack Badges (Optional)
              </h3>
              <p className="text-[11px] text-stone-400">
                Flight wings or support insignia displayed with the member&apos;s ribbon rack. Priority: CO &rarr; XO &rarr; Instructor &rarr; Standard.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {[
                {
                  slot: 'standard' as const,
                  label: 'Standard Badge',
                  previewUrl: badgePreviewUrl,
                  inputRef: badgeInputRef,
                  onClear: () => {
                    setBadgePreviewUrl(null);
                    setBadgeDataUrl(null);
                    setRemoveBadge(true);
                  },
                },
                {
                  slot: 'instructor' as const,
                  label: 'Instructor Badge',
                  previewUrl: instructorBadgePreviewUrl,
                  inputRef: instructorBadgeInputRef,
                  onClear: () => {
                    setInstructorBadgePreviewUrl(null);
                    setInstructorBadgeDataUrl(null);
                    setRemoveInstructorBadge(true);
                  },
                },
                {
                  slot: 'xo' as const,
                  label: 'XO Badge',
                  previewUrl: xoBadgePreviewUrl,
                  inputRef: xoBadgeInputRef,
                  onClear: () => {
                    setXoBadgePreviewUrl(null);
                    setXoBadgeDataUrl(null);
                    setRemoveXoBadge(true);
                  },
                },
                {
                  slot: 'co' as const,
                  label: 'CO Badge',
                  previewUrl: coBadgePreviewUrl,
                  inputRef: coBadgeInputRef,
                  onClear: () => {
                    setCoBadgePreviewUrl(null);
                    setCoBadgeDataUrl(null);
                    setRemoveCoBadge(true);
                  },
                },
              ].map((item) => (
                <div
                  key={item.slot}
                  className="p-2.5 rounded-xl bg-stone-900/60 border border-stone-800 space-y-2"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[11px] font-semibold text-stone-200 truncate">
                      {item.label}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <input
                        ref={item.inputRef}
                        type="file"
                        accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                        onChange={(e) => {
                          handleBadgePick(e.target.files?.[0], item.slot);
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => item.inputRef.current?.click()}
                        className="px-2 py-0.5 rounded-md bg-stone-900 hover:bg-stone-800 border border-stone-700 text-[10px] font-semibold text-amber-300 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <UploadSimple className="w-3 h-3" />
                        <span>{item.previewUrl ? 'Replace' : 'Upload'}</span>
                      </button>
                      {item.previewUrl && (
                        <button
                          type="button"
                          onClick={item.onClear}
                          className="p-1 rounded-md bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-300 cursor-pointer"
                          title={`Remove ${item.label}`}
                        >
                          <Trash className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="h-14 rounded-lg bg-stone-950/80 border border-stone-800/80 flex items-center justify-center p-1.5 overflow-hidden">
                    {item.previewUrl ? (
                      <img
                        src={item.previewUrl}
                        alt={`${item.label} preview`}
                        className="max-h-full max-w-full object-contain filter drop-shadow"
                      />
                    ) : (
                      <span className="text-[10px] text-stone-500">Not set</span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                  Location
                </label>
                <select
                  value={badgeLocation}
                  onChange={(e) => setBadgeLocation(e.target.value as 'above' | 'below')}
                  className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/50"
                >
                  <option value="above">Above Ribbon Stack</option>
                  <option value="below">Below Ribbon Stack</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                  Alignment
                </label>
                <select
                  value={badgeAlignment}
                  onChange={(e) =>
                    setBadgeAlignment(e.target.value as 'left' | 'center' | 'right')
                  }
                  className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/50"
                >
                  <option value="left">Left</option>
                  <option value="center">Center</option>
                  <option value="right">Right</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                  Precedence
                </label>
                <input
                  type="number"
                  min={0}
                  value={badgePrecedence}
                  onChange={(e) => setBadgePrecedence(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono focus:outline-none focus:border-amber-500/50"
                />
              </div>
            </div>
            <p className="text-[11px] text-stone-500">
              Higher precedence overrides lower badges for the same airframe or support specialty (e.g. FL = 20 overrides WM = 10). Only the member&apos;s primary airframe flight badge is displayed alongside support badges.
            </p>
          </div>

          {trackKind === 'airframe' && airframeOptions.length > 0 && (
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1.5">
                Applicable Airframe Variants
              </label>
              <div className="flex flex-wrap gap-1.5 p-2.5 rounded-xl bg-stone-950/70 border border-stone-800 max-h-28 overflow-y-auto">
                {airframeOptions.map((af) => {
                  const selected = airframeIds.includes(af.id);
                  return (
                    <button
                      key={af.id}
                      type="button"
                      onClick={() => toggleVariant(af.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                          : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
                      }`}
                    >
                      {af.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {trackKind === 'airframe' && (
            <div className="p-3 rounded-xl bg-stone-950/70 border border-stone-800 flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs text-stone-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={awardsCampaignAirframe}
                  onChange={(e) => setAwardsCampaignAirframe(e.target.checked)}
                  className="rounded border-stone-700 bg-stone-900 text-amber-500"
                />
                <span>Awards campaign airframe qualification</span>
              </label>

              {awardsCampaignAirframe && (
                <select
                  value={awardedRole}
                  onChange={(e) => setAwardedRole(e.target.value as 'pilot' | 'crew' | 'both')}
                  className="h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-700 text-xs text-stone-200"
                >
                  <option value="pilot">Pilot Qualified</option>
                  <option value="crew">Crew Qualified (RIO / WSO / Gunner)</option>
                  <option value="both">Both (Pilot &amp; Crew)</option>
                </select>
              )}
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
              Description (Markdown)
            </label>
            <MarkdownEditor
              value={description}
              onChange={setDescription}
              placeholder="Overview of what this qualification certifies..."
              minHeightClass="min-h-[95px]"
              compactPreview
            />
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                Required Skills &amp; Benchmarks *
              </label>
              <button
                type="button"
                onClick={() => setRequirements((prev) => [...prev, { skill: '', benchmarks: '' }])}
                className="px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-amber-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Add Skill Requirement</span>
              </button>
            </div>

            {requirements.map((req, idx) => (
              <div
                key={idx}
                className="p-3 rounded-xl bg-stone-950/70 border border-stone-800 space-y-2"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    required
                    value={req.skill}
                    onChange={(e) =>
                      setRequirements((prev) =>
                        prev.map((item, i) => (i === idx ? { ...item, skill: e.target.value } : item))
                      )
                    }
                    placeholder={`Required skill #${idx + 1} title`}
                    className="flex-1 h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/50"
                  />
                  {requirements.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setRequirements((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="p-1.5 rounded-lg bg-stone-900 hover:bg-red-500/20 text-stone-400 hover:text-red-300 cursor-pointer"
                    >
                      <Trash className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <MarkdownEditor
                  value={req.benchmarks}
                  onChange={(md) =>
                    setRequirements((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, benchmarks: md } : item
                      )
                    )
                  }
                  placeholder="Benchmarks the pilot must demonstrate..."
                  minHeightClass="min-h-[95px]"
                  compactPreview
                />
              </div>
            ))}
          </div>

          {/* Evaluation Template Metrics (Per Qualification) */}
          <div className="space-y-2.5 pt-2 border-t border-stone-800/80">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-sky-300">
                  Evaluation Template Metrics
                </h3>
                <p className="text-[11px] text-stone-400">
                  Each metric renders with [N/A, 1, 2 | 3, 4] ratings and a remarks line when filing
                  an Instructor Evaluation.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setEvaluationTemplate((prev) => [
                    ...prev,
                    {
                      id: `metric_${Date.now()}_${prev.length + 1}`,
                      category: '',
                      metric: '',
                      required: true,
                    },
                  ])
                }
                className="h-8 px-2.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Metric</span>
              </button>
            </div>

            {evaluationTemplate.length === 0 ? (
              <div className="p-3 rounded-xl border border-dashed border-stone-800 bg-stone-950/40 text-[11px] text-stone-500">
                No custom evaluation metrics yet. When empty, evaluations fall back to this
                qualification&apos;s required skills.
              </div>
            ) : (
              <div className="space-y-2">
                <datalist id="qual-eval-template-categories">
                  {Array.from(
                    new Set(evaluationTemplate.map((m) => m.category.trim()).filter(Boolean))
                  ).map((cat) => (
                    <option key={cat} value={cat} />
                  ))}
                </datalist>
                {evaluationTemplate.map((item, idx) => (
                  <div
                    key={item.id || idx}
                    className="p-2.5 rounded-xl bg-stone-950/70 border border-stone-800 flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                  >
                    <span className="text-[11px] font-mono font-bold text-stone-400 tabular-nums sm:w-7 sm:text-right shrink-0 select-none">
                      #{idx + 1}
                    </span>
                    <input
                      type="text"
                      list="qual-eval-template-categories"
                      value={item.category}
                      onChange={(e) =>
                        setEvaluationTemplate((prev) =>
                          prev.map((m, i) => (i === idx ? { ...m, category: e.target.value } : m))
                        )
                      }
                      placeholder="Category (e.g. Pre-Flight)"
                      className="sm:w-44 h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-sky-500/50"
                    />
                    <input
                      type="text"
                      value={item.metric}
                      onChange={(e) =>
                        setEvaluationTemplate((prev) =>
                          prev.map((m, i) => (i === idx ? { ...m, metric: e.target.value } : m))
                        )
                      }
                      placeholder={`Metric #${idx + 1} description`}
                      className="flex-1 h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-sky-500/50"
                    />
                    <div className="flex items-center gap-1 shrink-0 self-end sm:self-center">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() =>
                          setEvaluationTemplate((prev) => {
                            if (idx <= 0) return prev;
                            const next = [...prev];
                            const [moved] = next.splice(idx, 1);
                            next.splice(idx - 1, 0, moved);
                            return next;
                          })
                        }
                        className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-stone-400 hover:text-stone-100 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                        title="Move up"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === evaluationTemplate.length - 1}
                        onClick={() =>
                          setEvaluationTemplate((prev) => {
                            if (idx >= prev.length - 1) return prev;
                            const next = [...prev];
                            const [moved] = next.splice(idx, 1);
                            next.splice(idx + 1, 0, moved);
                            return next;
                          })
                        }
                        className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-stone-400 hover:text-stone-100 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                        title="Move down"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEvaluationTemplate((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="p-1.5 rounded-lg bg-stone-900 hover:bg-red-500/20 text-stone-400 hover:text-red-300 cursor-pointer"
                        title="Remove metric"
                      >
                        <Trash className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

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
              className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isSaving && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
              <span>{editingCourse ? 'Save Changes' : 'Create Qualification'}</span>
            </button>
          </div>
      </div>
    </FloatingModalWindow>
  );
};
