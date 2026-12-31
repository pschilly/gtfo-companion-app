import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AirplaneTilt,
  ArrowsClockwise,
  BookOpen,
  Check,
  CircleNotch,
  DeviceTablet,
  FilePdf,
  FloppyDisk,
  Globe,
  Images,
  MagnifyingGlass,
  Plus,
  Shield,
  ShieldWarning,
  Trash,
  UploadSimple,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import {
  createEfbStandardPage,
  deleteEfbStandardPage,
  EfbStandardPageAirframeOption,
  EfbStandardPagePayload,
  EfbStandardPagePermissions,
  EfbStandardPageSavePayload,
  EfbStandardPageScope,
  EfbStandardPageSquadronOption,
  EfbStandardPageType,
  fetchManageEfbStandardPages,
  updateEfbStandardPage,
} from '../services/efbStandardPageService';
import { uploadCompanionMedia } from '../services/lessonPlanService';
import {
  loadPdfPreviewPages,
  PdfPreviewPageThumbnail,
  renderPdfPagesToPngBase64,
} from '../services/pdfKneeboardService';

const BlokMarkdownEditor = React.lazy(() =>
  import('./BlokMarkdownEditor').then((mod) => ({ default: mod.BlokMarkdownEditor }))
);

const EDITOR_FALLBACK = (
  <div className="min-h-[200px] rounded-xl border border-stone-800 bg-stone-950/60 flex items-center justify-center text-xs text-stone-400">
    Loading editor...
  </div>
);

const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const MAX_TITLE_LENGTH = 255;

type ScopeFilter = 'all' | EfbStandardPageScope;

interface PendingPdfState {
  fileName: string;
  bytes: Uint8Array;
  numPages: number;
  thumbnails: PdfPreviewPageThumbnail[];
  selectedPages: Set<number>;
}

const SCOPE_META: Record<
  EfbStandardPageScope,
  { label: string; badgeClass: string; activeClass: string; iconClass: string }
> = {
  taskforce: {
    label: 'Task Force',
    badgeClass: 'bg-amber-500/15 border-amber-500/40 text-amber-300',
    activeClass: 'bg-amber-500 text-stone-950 border-amber-400',
    iconClass: 'text-amber-400',
  },
  squadron: {
    label: 'Squadron',
    badgeClass: 'bg-purple-500/15 border-purple-500/40 text-purple-300',
    activeClass: 'bg-purple-500 text-stone-950 border-purple-400',
    iconClass: 'text-purple-400',
  },
  airframe: {
    label: 'Airframe',
    badgeClass: 'bg-teal-500/15 border-teal-500/40 text-teal-300',
    activeClass: 'bg-teal-500 text-stone-950 border-teal-400',
    iconClass: 'text-teal-400',
  },
};

function normalizeScope(value: string | null | undefined): EfbStandardPageScope {
  if (value === 'taskforce' || value === 'squadron' || value === 'airframe') {
    return value;
  }
  return 'airframe';
}

function renderScopeIcon(scope: EfbStandardPageScope, className: string): React.ReactNode {
  if (scope === 'taskforce') return <Globe className={className} weight="duotone" />;
  if (scope === 'squadron') return <Shield className={className} weight="duotone" />;
  return <AirplaneTilt className={className} weight="duotone" />;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}.`));
    reader.readAsDataURL(file);
  });
}

function deriveTitleFromFilename(name: string): string {
  return name
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

function isForbiddenError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /\b403\b|forbidden|not authori[sz]ed|do not have permission|cannot manage/i.test(msg);
}

function optionLabel(option: { name: string; abbreviation?: string | null }): string {
  return option.abbreviation && option.abbreviation !== option.name
    ? `${option.abbreviation} — ${option.name}`
    : option.name;
}

export const InstructorEfbPagesTab: React.FC = () => {
  const { settings, userSession } = useApp();
  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
  const token = userSession?.accessToken;

  // List state
  const [pages, setPages] = useState<EfbStandardPagePayload[]>([]);
  const [perms, setPerms] = useState<EfbStandardPagePermissions | null>(null);
  const [squadronOptions, setSquadronOptions] = useState<EfbStandardPageSquadronOption[]>([]);
  const [airframeOptions, setAirframeOptions] = useState<EfbStandardPageAirframeOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [accessDenied, setAccessDenied] = useState(false);

  // Filters (client-side for instant feedback)
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>('all');
  const [targetFilter, setTargetFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showInactive, setShowInactive] = useState(true);

  // Editor state
  const [editingPage, setEditingPage] = useState<EfbStandardPagePayload | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [editorSession, setEditorSession] = useState(0);
  const [formScope, setFormScope] = useState<EfbStandardPageScope>('airframe');
  const [formSquadronId, setFormSquadronId] = useState<string>('');
  const [formAirframeId, setFormAirframeId] = useState<string>('');
  const [formTitle, setFormTitle] = useState('');
  const [formSortOrder, setFormSortOrder] = useState('0');
  const [formIsActive, setFormIsActive] = useState(true);
  const [formPageType, setFormPageType] = useState<EfbStandardPageType>('content');
  const [contentMarkdown, setContentMarkdown] = useState('');
  const [contentJson, setContentJson] = useState<Record<string, unknown> | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [originalFilename, setOriginalFilename] = useState<string | null>(null);
  const [pendingPdf, setPendingPdf] = useState<PendingPdfState | null>(null);
  const [isProcessingFile, setIsProcessingFile] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveProgress, setSaveProgress] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [titleTouched, setTitleTouched] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const flashNotice = (msg: string) => {
    setNoticeMsg(msg);
    window.setTimeout(() => setNoticeMsg((prev) => (prev === msg ? null : prev)), 3500);
  };

  const loadList = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await fetchManageEfbStandardPages(baseUrl, token, { include_inactive: true });
      setPages(res.pages || []);
      setPerms(res.permissions || null);
      setSquadronOptions(res.squadron_options || []);
      setAirframeOptions(res.airframe_options || []);
      setAccessDenied(res.permissions ? !res.permissions.can_manage : false);
    } catch (err) {
      if (isForbiddenError(err)) {
        setAccessDenied(true);
      } else {
        setLoadError(errorMessage(err, 'Unable to load EFB standard pages.'));
      }
    } finally {
      setIsLoading(false);
    }
  }, [baseUrl, token]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const canManageTaskforce = Boolean(perms?.can_manage_taskforce);

  const allowedScopes = useMemo<EfbStandardPageScope[]>(() => {
    const list: EfbStandardPageScope[] = [];
    if (canManageTaskforce) list.push('taskforce');
    if (squadronOptions.length > 0) list.push('squadron');
    if (airframeOptions.length > 0) list.push('airframe');
    return list;
  }, [airframeOptions.length, canManageTaskforce, squadronOptions.length]);

  const hasTaskforcePages = useMemo(
    () => pages.some((p) => p.scope_type === 'taskforce'),
    [pages]
  );

  const scopePills = useMemo<ScopeFilter[]>(() => {
    const pills: ScopeFilter[] = ['all'];
    if (canManageTaskforce || hasTaskforcePages) pills.push('taskforce');
    pills.push('squadron', 'airframe');
    return pills;
  }, [canManageTaskforce, hasTaskforcePages]);

  const scopeCounts = useMemo(() => {
    const counts: Record<ScopeFilter, number> = { all: 0, taskforce: 0, squadron: 0, airframe: 0 };
    pages.forEach((p) => {
      if (!showInactive && !p.is_active) return;
      counts.all += 1;
      counts[normalizeScope(p.scope_type)] += 1;
    });
    return counts;
  }, [pages, showInactive]);

  const targetOptions = useMemo(() => {
    if (scopeFilter === 'squadron') {
      const map = new Map<number, string>();
      squadronOptions.forEach((o) => map.set(o.id, optionLabel(o)));
      pages.forEach((p) => {
        if (p.scope_type === 'squadron' && p.squadron_id && !map.has(p.squadron_id)) {
          map.set(p.squadron_id, p.scope_label);
        }
      });
      return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
    }
    if (scopeFilter === 'airframe') {
      const map = new Map<number, string>();
      airframeOptions.forEach((o) => map.set(o.id, optionLabel(o)));
      pages.forEach((p) => {
        if (p.scope_type === 'airframe' && p.airframe_id && !map.has(p.airframe_id)) {
          map.set(p.airframe_id, p.scope_label);
        }
      });
      return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
    }
    return [];
  }, [airframeOptions, pages, scopeFilter, squadronOptions]);

  const filteredPages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return pages.filter((p) => {
      if (!showInactive && !p.is_active) return false;
      if (scopeFilter !== 'all' && p.scope_type !== scopeFilter) return false;
      if (targetFilter !== 'all') {
        const targetId = Number(targetFilter);
        if (scopeFilter === 'squadron' && p.squadron_id !== targetId) return false;
        if (scopeFilter === 'airframe' && p.airframe_id !== targetId) return false;
      }
      if (!q) return true;
      return (
        (p.title || '').toLowerCase().includes(q) ||
        (p.scope_label || '').toLowerCase().includes(q) ||
        (p.scope_short_label || '').toLowerCase().includes(q) ||
        (p.original_filename || '').toLowerCase().includes(q)
      );
    });
  }, [pages, scopeFilter, searchQuery, showInactive, targetFilter]);

  const groupedPages = useMemo(() => {
    const groups = new Map<
      string,
      { key: string; scope: EfbStandardPageScope; label: string; pages: EfbStandardPagePayload[] }
    >();
    filteredPages.forEach((p) => {
      const scope = normalizeScope(p.scope_type);
      const key = `${scope}:${p.squadron_id ?? p.airframe_id ?? 0}`;
      if (!groups.has(key)) {
        groups.set(key, {
          key,
          scope,
          label: scope === 'taskforce' ? 'Task Force Standard Pages' : p.scope_label,
          pages: [],
        });
      }
      groups.get(key)!.pages.push(p);
    });
    return Array.from(groups.values());
  }, [filteredPages]);

  const resetUploadState = () => {
    setImageBase64(null);
    setOriginalFilename(null);
    setPendingPdf(null);
    setIsDraggingOver(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const openNewPage = () => {
    const preferredScope: EfbStandardPageScope | null =
      scopeFilter !== 'all' && allowedScopes.includes(scopeFilter)
        ? scopeFilter
        : (['squadron', 'airframe', 'taskforce'] as EfbStandardPageScope[]).find((s) =>
            allowedScopes.includes(s)
          ) || null;
    const scope = preferredScope || 'airframe';
    const presetTarget =
      targetFilter !== 'all' && scopeFilter === scope ? targetFilter : '';

    setEditingPage(null);
    setIsCreating(true);
    setEditorSession((n) => n + 1);
    setFormScope(scope);
    setFormSquadronId(
      scope === 'squadron'
        ? presetTarget || (squadronOptions.length === 1 ? String(squadronOptions[0].id) : '')
        : ''
    );
    setFormAirframeId(
      scope === 'airframe'
        ? presetTarget || (airframeOptions.length === 1 ? String(airframeOptions[0].id) : '')
        : ''
    );
    setFormTitle('');
    setFormSortOrder('0');
    setFormIsActive(true);
    setFormPageType('content');
    setContentMarkdown('');
    setContentJson(null);
    resetUploadState();
    setFormError(null);
    setTitleTouched(false);
  };

  const openPage = (page: EfbStandardPagePayload) => {
    setEditingPage(page);
    setIsCreating(false);
    setEditorSession((n) => n + 1);
    setFormScope(normalizeScope(page.scope_type));
    setFormSquadronId(page.squadron_id ? String(page.squadron_id) : '');
    setFormAirframeId(page.airframe_id ? String(page.airframe_id) : '');
    setFormTitle(page.title || '');
    setFormSortOrder(String(page.sort_order ?? 0));
    setFormIsActive(Boolean(page.is_active));
    setFormPageType(page.page_type === 'image' ? 'image' : 'content');
    setContentMarkdown(page.content_markdown || '');
    setContentJson(page.content_json ?? null);
    resetUploadState();
    setFormError(null);
    setTitleTouched(false);
  };

  const closeEditor = () => {
    setEditingPage(null);
    setIsCreating(false);
    resetUploadState();
    setFormError(null);
  };

  const mediaConfig = useMemo(
    () => ({
      onUploadImage: (file: File) => uploadCompanionMedia(baseUrl, file, 'efb_pages', token),
      allowYouTubeEmbed: false,
    }),
    [baseUrl, token]
  );

  const handleIncomingFile = async (file: File | null | undefined) => {
    if (!file) return;
    setFormError(null);
    setIsProcessingFile(true);

    try {
      const lowerName = file.name.toLowerCase();
      const isPdf = file.type === 'application/pdf' || lowerName.endsWith('.pdf');
      const isImage =
        ['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
        /\.(png|jpe?g|webp)$/i.test(lowerName);

      if (!isPdf && !isImage) {
        setFormError('Unsupported file type. Upload a PNG, JPG, WEBP image or a PDF.');
        return;
      }

      if (isImage) {
        if (file.size > MAX_IMAGE_BYTES) {
          setFormError('Image file must be 12 MB or smaller.');
          return;
        }
        const dataUrl = await readFileAsDataUrl(file);
        setPendingPdf(null);
        setImageBase64(dataUrl);
        setOriginalFilename(file.name);
        if (!formTitle.trim()) {
          setFormTitle(deriveTitleFromFilename(file.name));
        }
        return;
      }

      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      const preview = await loadPdfPreviewPages(bytes, 'light', 0.42);
      if (preview.numPages <= 0) {
        setFormError('The selected PDF contains no readable pages.');
        return;
      }

      setOriginalFilename(file.name);
      if (!formTitle.trim()) {
        setFormTitle(deriveTitleFromFilename(file.name));
      }

      if (preview.numPages === 1) {
        const rendered = await renderPdfPagesToPngBase64(bytes, {
          scale: 2.0,
          selectedPages: [1],
          theme: 'light',
        });
        if (!rendered[0]?.base64) {
          setFormError('Failed to rasterize the PDF page.');
          return;
        }
        setPendingPdf(null);
        setImageBase64(`data:image/png;base64,${rendered[0].base64}`);
      } else {
        setImageBase64(null);
        setPendingPdf({
          fileName: file.name,
          bytes,
          numPages: preview.numPages,
          thumbnails: preview.thumbnails,
          selectedPages: new Set(Array.from({ length: preview.numPages }, (_, idx) => idx + 1)),
        });
      }
    } catch (err) {
      setFormError(errorMessage(err, 'Unable to process the selected file.'));
    } finally {
      setIsProcessingFile(false);
    }
  };

  const handleTogglePdfPage = (pageNum: number) => {
    setPendingPdf((prev) => {
      if (!prev) return prev;
      const next = new Set(prev.selectedPages);
      if (next.has(pageNum)) {
        next.delete(pageNum);
      } else {
        next.add(pageNum);
      }
      return { ...prev, selectedPages: next };
    });
  };

  const trimmedTitle = formTitle.trim();
  const titleError = !trimmedTitle
    ? 'Title is required.'
    : trimmedTitle.length > MAX_TITLE_LENGTH
      ? `Title must be ${MAX_TITLE_LENGTH} characters or fewer.`
      : null;
  const targetError =
    formScope === 'squadron' && !formSquadronId
      ? 'Select a squadron.'
      : formScope === 'airframe' && !formAirframeId
        ? 'Select an airframe.'
        : null;
  const sortOrderNum = Math.max(0, Math.min(9999, Math.round(Number(formSortOrder) || 0)));

  const buildBasePayload = (): Omit<EfbStandardPageSavePayload, 'title'> => ({
    scope_type: formScope,
    squadron_id: formScope === 'squadron' ? Number(formSquadronId) : null,
    airframe_id: formScope === 'airframe' ? Number(formAirframeId) : null,
    page_type: formPageType,
    sort_order: sortOrderNum,
    is_active: formIsActive,
  });

  const handleSave = async () => {
    setTitleTouched(true);
    setFormError(null);

    if (!allowedScopes.includes(formScope) && isCreating) {
      setFormError('You do not have permission to create pages for this scope.');
      return;
    }
    if (targetError) {
      setFormError(targetError);
      return;
    }
    if (titleError) {
      setFormError(titleError);
      return;
    }
    if (formPageType === 'content' && !contentMarkdown.trim()) {
      setFormError('Content pages need some content.');
      return;
    }

    const isImageType = formPageType === 'image';
    const hasExistingImage = Boolean(editingPage && editingPage.page_type === 'image');
    if (isImageType && !imageBase64 && !pendingPdf && !hasExistingImage) {
      setFormError('Select an image (PNG, JPG, WEBP) or a PDF.');
      return;
    }
    if (pendingPdf && pendingPdf.selectedPages.size === 0) {
      setFormError('Select at least one PDF page.');
      return;
    }

    const base = buildBasePayload();
    const contentFields = isImageType
      ? {}
      : { content_markdown: contentMarkdown, content_json: contentJson ?? null };

    setIsSaving(true);
    try {
      if (editingPage) {
        let replacementBase64 = isImageType ? imageBase64 : null;
        if (isImageType && pendingPdf) {
          const picked = Array.from(pendingPdf.selectedPages).sort((a, b) => a - b);
          setSaveProgress(`Rendering PDF page ${picked[0]}...`);
          const rendered = await renderPdfPagesToPngBase64(pendingPdf.bytes, {
            scale: 2.0,
            selectedPages: [picked[0]],
            theme: 'light',
          });
          if (!rendered[0]?.base64) {
            throw new Error('Failed to rasterize the selected PDF page.');
          }
          replacementBase64 = `data:image/png;base64,${rendered[0].base64}`;
        }

        setSaveProgress('Saving page...');
        const updated = await updateEfbStandardPage(
          baseUrl,
          editingPage.id,
          {
            ...base,
            title: trimmedTitle,
            ...contentFields,
            ...(replacementBase64 ? { image_base64: replacementBase64 } : {}),
            ...(replacementBase64 && originalFilename
              ? { original_filename: originalFilename }
              : {}),
          },
          token
        );
        openPage(updated);
        flashNotice(`Saved "${updated.title}".`);
      } else if (isImageType && pendingPdf) {
        const picked = Array.from(pendingPdf.selectedPages).sort((a, b) => a - b);
        const rendered = await renderPdfPagesToPngBase64(pendingPdf.bytes, {
          scale: 2.0,
          selectedPages: picked,
          theme: 'light',
          onProgress: (curr, total, pageNum) => {
            setSaveProgress(`Rendering PDF page ${pageNum} (${curr}/${total})...`);
          },
        });

        let lastCreated: EfbStandardPagePayload | null = null;
        for (let i = 0; i < rendered.length; i++) {
          const item = rendered[i];
          setSaveProgress(`Uploading page ${i + 1} of ${rendered.length}...`);
          const pageTitle =
            rendered.length > 1 ? `${trimmedTitle} (Page ${item.pageNum})` : trimmedTitle;
          lastCreated = await createEfbStandardPage(
            baseUrl,
            {
              ...base,
              title: pageTitle.slice(0, MAX_TITLE_LENGTH),
              sort_order: sortOrderNum + i,
              original_filename: originalFilename,
              image_base64: `data:image/png;base64,${item.base64}`,
            },
            token
          );
        }
        if (lastCreated) {
          openPage(lastCreated);
        }
        flashNotice(
          `Created ${rendered.length} page${rendered.length === 1 ? '' : 's'} from ${pendingPdf.fileName}.`
        );
      } else {
        setSaveProgress('Creating page...');
        const created = await createEfbStandardPage(
          baseUrl,
          {
            ...base,
            title: trimmedTitle,
            ...contentFields,
            ...(isImageType && imageBase64
              ? { image_base64: imageBase64, original_filename: originalFilename }
              : {}),
          },
          token
        );
        openPage(created);
        flashNotice(`Created "${created.title}".`);
      }
      void loadList();
    } catch (err) {
      setFormError(
        isForbiddenError(err)
          ? 'You do not have permission to manage pages for this scope.'
          : errorMessage(err, 'Failed to save page.')
      );
    } finally {
      setIsSaving(false);
      setSaveProgress(null);
    }
  };

  const handleDelete = async () => {
    if (!editingPage) return;
    if (!window.confirm(`Delete "${editingPage.title}"? This removes it from every EFB and kneeboard.`)) {
      return;
    }
    setIsSaving(true);
    setFormError(null);
    try {
      await deleteEfbStandardPage(baseUrl, editingPage.id, token);
      flashNotice(`Deleted "${editingPage.title}".`);
      closeEditor();
      void loadList();
    } catch (err) {
      setFormError(errorMessage(err, 'Failed to delete page.'));
    } finally {
      setIsSaving(false);
    }
  };

  const isEditorOpen = isCreating || Boolean(editingPage);
  const existingImageSrc =
    editingPage && editingPage.page_type === 'image'
      ? editingPage.image_base64 || editingPage.url || ''
      : '';

  if (isLoading && pages.length === 0 && !perms) {
    return (
      <div className="py-16 flex flex-col items-center justify-center gap-3 text-sm text-stone-400 rounded-2xl bg-stone-900/75 border border-stone-800">
        <ArrowsClockwise className="w-6 h-6 text-amber-400 animate-spin" />
        <span>Loading EFB standard pages...</span>
      </div>
    );
  }

  if (accessDenied) {
    return (
      <div className="p-10 rounded-2xl bg-stone-900/75 border border-dashed border-stone-800 text-center space-y-3">
        <ShieldWarning className="w-9 h-9 text-amber-400/70 mx-auto" weight="duotone" />
        <div className="space-y-1">
          <h3 className="font-display font-bold text-sm text-stone-200">
            EFB Pages Are Managed by Leadership &amp; Specialists
          </h3>
          <p className="text-xs text-stone-400 max-w-md mx-auto">
            Squadron SOPs and airframe reference pages can be authored by Squadron Leadership,
            airframe Specialists/Instructors and Council. Ask your squadron leadership if you
            have content to contribute.
          </p>
        </div>
      </div>
    );
  }

  if (loadError && pages.length === 0) {
    return (
      <div className="p-8 rounded-2xl bg-stone-900/75 border border-rose-500/30 text-center space-y-3">
        <WarningCircle className="w-8 h-8 text-rose-400 mx-auto" />
        <p className="text-xs text-rose-200">{loadError}</p>
        <button
          type="button"
          onClick={() => void loadList()}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-semibold text-stone-100 cursor-pointer"
        >
          <ArrowsClockwise className="w-3.5 h-3.5 text-amber-400" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {noticeMsg && (
        <div className="px-4 py-2 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-xs text-emerald-200 flex items-center gap-2">
          <Check className="w-4 h-4" />
          <span>{noticeMsg}</span>
        </div>
      )}
      {loadError && (
        <div className="px-4 py-2 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
          <WarningCircle className="w-4 h-4" />
          <span>{loadError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[380px_1fr] gap-4 items-start">
        {/* LEFT: Filters + grouped list */}
        <div className="p-4 rounded-2xl bg-stone-900/85 border border-stone-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display font-bold text-sm text-stone-100 flex items-center gap-2">
              <DeviceTablet className="w-4 h-4 text-amber-400" weight="duotone" />
              <span>EFB Standard Pages</span>
            </h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void loadList()}
                disabled={isLoading}
                title="Refresh"
                className="p-1.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-300 cursor-pointer disabled:opacity-50"
              >
                <ArrowsClockwise className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={openNewPage}
                disabled={allowedScopes.length === 0}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" weight="bold" />
                <span>New Page</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {scopePills.map((pill) => {
              const isActive = scopeFilter === pill;
              const label = pill === 'all' ? 'All' : SCOPE_META[pill].label;
              return (
                <button
                  key={pill}
                  type="button"
                  onClick={() => {
                    setScopeFilter(pill);
                    setTargetFilter('all');
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                    isActive
                      ? pill === 'all'
                        ? 'bg-amber-500 text-stone-950 border-amber-400'
                        : SCOPE_META[pill].activeClass
                      : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
                  }`}
                >
                  {label} ({scopeCounts[pill]})
                </button>
              );
            })}
          </div>

          {(scopeFilter === 'squadron' || scopeFilter === 'airframe') && targetOptions.length > 0 && (
            <select
              value={targetFilter}
              onChange={(e) => setTargetFilter(e.target.value)}
              aria-label={scopeFilter === 'squadron' ? 'Filter by squadron' : 'Filter by airframe'}
              className="w-full h-9 px-2.5 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/60"
            >
              <option value="all">
                {scopeFilter === 'squadron' ? 'All squadrons' : 'All airframes'}
              </option>
              {targetOptions.map((opt) => (
                <option key={opt.id} value={String(opt.id)}>
                  {opt.label}
                </option>
              ))}
            </select>
          )}

          <div className="relative">
            <MagnifyingGlass className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, squadron or airframe..."
              className="w-full pl-9 pr-8 py-2 rounded-xl bg-stone-950 border border-stone-800 text-stone-200 text-xs placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-300 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <label className="inline-flex items-center gap-2 text-[11px] text-stone-400 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(e) => setShowInactive(e.target.checked)}
              className="accent-amber-500 rounded"
            />
            <span>Show inactive pages</span>
          </label>

          <div className="space-y-3 max-h-[640px] overflow-y-auto pr-1">
            {groupedPages.length === 0 ? (
              <div className="p-6 rounded-xl border border-dashed border-stone-800 text-center space-y-2">
                <BookOpen className="w-7 h-7 text-stone-600 mx-auto" />
                <p className="text-xs text-stone-400">
                  {pages.length === 0
                    ? 'No standard pages yet. Create a squadron SOP or airframe reference page to show it in every matching EFB.'
                    : 'No pages match the current filters.'}
                </p>
              </div>
            ) : (
              groupedPages.map((group) => (
                <div key={group.key} className="space-y-1.5">
                  <div
                    className={`flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-wider ${SCOPE_META[group.scope].iconClass}`}
                  >
                    {renderScopeIcon(group.scope, 'w-3.5 h-3.5')}
                    <span className="truncate">{group.label}</span>
                    <span className="text-stone-500">({group.pages.length})</span>
                  </div>
                  {group.pages.map((p) => {
                    const isSelected = editingPage?.id === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => openPage(p)}
                        className={`w-full p-2.5 rounded-xl border text-left flex items-center gap-2.5 transition cursor-pointer ${
                          isSelected
                            ? 'bg-amber-500/15 border-amber-500/50'
                            : 'bg-stone-950/60 border-stone-800 hover:border-stone-700'
                        } ${p.is_active ? '' : 'opacity-60'}`}
                      >
                        <span className="w-8 h-8 rounded-lg bg-stone-900 border border-stone-800 flex items-center justify-center shrink-0 text-stone-300">
                          {p.page_type === 'image' ? (
                            <Images className="w-4 h-4" weight="duotone" />
                          ) : (
                            <BookOpen className="w-4 h-4" weight="duotone" />
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-semibold text-stone-100 truncate">
                            {p.title}
                          </span>
                          <span className="block text-[10px] text-stone-500 font-mono">
                            #{p.sort_order} · {p.page_type === 'image' ? 'Image' : 'Content'}
                          </span>
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded-full border text-[9px] font-bold uppercase shrink-0 ${
                            p.is_active
                              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                              : 'bg-stone-800 border-stone-700 text-stone-400'
                          }`}
                        >
                          {p.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>
        </div>

        {/* RIGHT: Editor */}
        {!isEditorOpen ? (
          <div className="p-10 rounded-2xl bg-stone-900/75 border border-dashed border-stone-800 text-center space-y-3">
            <DeviceTablet className="w-9 h-9 text-amber-400/70 mx-auto" weight="duotone" />
            <div className="space-y-1">
              <h3 className="font-display font-bold text-sm text-stone-200">
                Select a page or create a new one
              </h3>
              <p className="text-xs text-stone-400 max-w-md mx-auto">
                Active pages appear in the EFB after the Airfield Charts, and in kneeboard exports
                and OpenKneeboard, for every filed flight plan matching their squadron or airframe.
              </p>
            </div>
            {allowedScopes.length > 0 && (
              <button
                type="button"
                onClick={openNewPage}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-display font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" weight="bold" />
                <span>New Page</span>
              </button>
            )}
          </div>
        ) : (
          <div className="p-5 rounded-2xl bg-stone-900/85 border border-stone-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold uppercase tracking-wider shrink-0 ${SCOPE_META[formScope].badgeClass}`}
                >
                  {isCreating ? 'New Page' : editingPage?.scope_short_label || SCOPE_META[formScope].label}
                </span>
                <span className="font-display font-bold text-sm text-stone-100 truncate">
                  {formTitle.trim() || 'Untitled page'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isSaving || isProcessingFile}
                  onClick={() => void handleSave()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-bold text-stone-950 cursor-pointer disabled:opacity-50"
                >
                  {isSaving ? (
                    <CircleNotch className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FloppyDisk className="w-3.5 h-3.5" />
                  )}
                  <span>{isSaving ? saveProgress || 'Saving...' : isCreating ? 'Create Page' : 'Save Changes'}</span>
                </button>
                {editingPage && (
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void handleDelete()}
                    className="p-1.5 rounded-xl bg-stone-900 hover:bg-rose-950/50 border border-stone-800 text-rose-300 cursor-pointer disabled:opacity-50"
                    title="Delete page"
                  >
                    <Trash className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={closeEditor}
                  className="p-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 cursor-pointer disabled:opacity-50"
                  title="Close editor"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {formError && (
              <div className="px-4 py-2 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
                <WarningCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {/* Scope */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400">
                Scope
              </label>
              <div className="flex flex-wrap gap-1.5">
                {(['taskforce', 'squadron', 'airframe'] as EfbStandardPageScope[])
                  .filter((s) => allowedScopes.includes(s) || s === formScope)
                  .map((s) => {
                    const isActive = formScope === s;
                    const isAllowed = allowedScopes.includes(s);
                    return (
                      <button
                        key={s}
                        type="button"
                        disabled={!isAllowed}
                        onClick={() => {
                          setFormScope(s);
                          if (s === 'squadron' && !formSquadronId && squadronOptions.length === 1) {
                            setFormSquadronId(String(squadronOptions[0].id));
                          }
                          if (s === 'airframe' && !formAirframeId && airframeOptions.length === 1) {
                            setFormAirframeId(String(airframeOptions[0].id));
                          }
                        }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 cursor-pointer transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                          isActive
                            ? SCOPE_META[s].activeClass
                            : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
                        }`}
                      >
                        {renderScopeIcon(s, 'w-3.5 h-3.5')}
                        <span>{s === 'taskforce' ? 'Task Force (all EFBs)' : SCOPE_META[s].label}</span>
                      </button>
                    );
                  })}
              </div>
              {formScope === 'taskforce' && (
                <p className="text-[11px] text-amber-300/80">
                  Task Force pages appear first in every filed flight plan&apos;s EFB and kneeboard.
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-[1fr_120px] gap-3">
              {formScope === 'squadron' && (
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400 mb-1">
                    Squadron
                  </label>
                  <select
                    value={formSquadronId}
                    onChange={(e) => setFormSquadronId(e.target.value)}
                    className={`w-full h-9 px-2.5 rounded-xl bg-stone-950 border text-sm text-stone-100 focus:outline-none focus:border-amber-500/60 ${
                      titleTouched && targetError ? 'border-rose-500/60' : 'border-stone-800'
                    }`}
                  >
                    <option value="">Select squadron...</option>
                    {squadronOptions.map((o) => (
                      <option key={o.id} value={String(o.id)}>
                        {optionLabel(o)}
                      </option>
                    ))}
                    {editingPage?.squadron_id &&
                      !squadronOptions.some((o) => o.id === editingPage.squadron_id) && (
                        <option value={String(editingPage.squadron_id)}>{editingPage.scope_label}</option>
                      )}
                  </select>
                </div>
              )}
              {formScope === 'airframe' && (
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400 mb-1">
                    Airframe
                  </label>
                  <select
                    value={formAirframeId}
                    onChange={(e) => setFormAirframeId(e.target.value)}
                    className={`w-full h-9 px-2.5 rounded-xl bg-stone-950 border text-sm text-stone-100 focus:outline-none focus:border-amber-500/60 ${
                      titleTouched && targetError ? 'border-rose-500/60' : 'border-stone-800'
                    }`}
                  >
                    <option value="">Select airframe...</option>
                    {airframeOptions.map((o) => (
                      <option key={o.id} value={String(o.id)}>
                        {optionLabel(o)}
                      </option>
                    ))}
                    {editingPage?.airframe_id &&
                      !airframeOptions.some((o) => o.id === editingPage.airframe_id) && (
                        <option value={String(editingPage.airframe_id)}>{editingPage.scope_label}</option>
                      )}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400 mb-1">
                  Title
                </label>
                <input
                  type="text"
                  value={formTitle}
                  maxLength={MAX_TITLE_LENGTH}
                  onChange={(e) => setFormTitle(e.target.value)}
                  onBlur={() => setTitleTouched(true)}
                  placeholder="e.g. Case I Recovery SOP"
                  className={`w-full px-3 py-2 rounded-xl bg-stone-950 border text-sm text-stone-100 focus:outline-none focus:border-amber-500/60 ${
                    titleTouched && titleError ? 'border-rose-500/60' : 'border-stone-800'
                  }`}
                />
                {titleTouched && titleError && (
                  <p className="mt-1 text-[11px] text-rose-300">{titleError}</p>
                )}
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400 mb-1">
                  Sort Order
                </label>
                <input
                  type="number"
                  min={0}
                  max={9999}
                  value={formSortOrder}
                  onChange={(e) => setFormSortOrder(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-sm font-mono text-stone-100 focus:outline-none focus:border-amber-500/60"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 rounded-xl bg-stone-950 border border-stone-800">
                {(['content', 'image'] as EfbStandardPageType[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setFormPageType(t);
                      setFormError(null);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                      formPageType === t
                        ? 'bg-amber-500 text-stone-950'
                        : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    {t === 'content' ? (
                      <BookOpen className="w-3.5 h-3.5" />
                    ) : (
                      <Images className="w-3.5 h-3.5" />
                    )}
                    <span>{t === 'content' ? 'Content' : 'Image / PDF'}</span>
                  </button>
                ))}
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-stone-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={formIsActive}
                  onChange={(e) => setFormIsActive(e.target.checked)}
                  className="accent-emerald-500 rounded"
                />
                <span>
                  Active{' '}
                  <span className="text-stone-500">(live in EFB &amp; kneeboards immediately)</span>
                </span>
              </label>
            </div>

            {formPageType === 'content' ? (
              <div className="space-y-1.5">
                <div className="px-3 py-2 rounded-xl bg-amber-950/30 border border-amber-500/30 text-[11px] text-amber-200 flex items-center gap-2">
                  <WarningCircle className="w-4 h-4 shrink-0 text-amber-400" />
                  <span>
                    Kneeboard exports render one sheet per page — keep content concise; the EFB
                    shows the full page.
                  </span>
                </div>
                <React.Suspense fallback={EDITOR_FALLBACK}>
                  <BlokMarkdownEditor
                    documentKey={`efb-page-${editingPage?.id ?? 'new'}-${editorSession}`}
                    value={contentMarkdown}
                    jsonValue={contentJson}
                    onChange={(val) => setContentMarkdown(val)}
                    onChangeJson={(json) => setContentJson(json)}
                    minHeightClass="min-h-[340px]"
                    media={mediaConfig}
                    placeholder='Type "/" for blocks (Headings, Lists, Tables, Images, Callouts)...'
                  />
                </React.Suspense>
              </div>
            ) : (
              <div className="space-y-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf,.png,.jpg,.jpeg,.webp,.pdf"
                  onChange={(e) => void handleIncomingFile(e.target.files?.[0])}
                  className="hidden"
                />

                {editingPage && existingImageSrc && !imageBase64 && !pendingPdf && (
                  <div className="rounded-xl border border-stone-800 bg-stone-950 p-2 space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] text-stone-400">
                      <span className="truncate font-mono">
                        {editingPage.original_filename || 'Current page image'}
                      </span>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 font-semibold cursor-pointer"
                      >
                        <UploadSimple className="w-3 h-3" />
                        <span>Replace Image</span>
                      </button>
                    </div>
                    <div className="max-h-80 overflow-hidden rounded-lg bg-white flex items-center justify-center p-1">
                      <img
                        src={existingImageSrc}
                        alt={editingPage.title}
                        className="max-h-76 w-auto object-contain"
                      />
                    </div>
                  </div>
                )}

                {(!editingPage || !existingImageSrc || imageBase64 || pendingPdf) && (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDraggingOver(true);
                    }}
                    onDragLeave={() => setIsDraggingOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDraggingOver(false);
                      void handleIncomingFile(e.dataTransfer.files?.[0]);
                    }}
                    onClick={() => fileInputRef.current?.click()}
                    className={`rounded-xl border-2 border-dashed p-4 text-center cursor-pointer transition ${
                      isDraggingOver
                        ? 'border-amber-400 bg-amber-500/10'
                        : 'border-stone-700 bg-stone-950/70 hover:border-stone-500'
                    }`}
                  >
                    {isProcessingFile ? (
                      <div className="py-2 space-y-1">
                        <CircleNotch className="w-6 h-6 text-amber-400 animate-spin mx-auto" />
                        <p className="text-[11px] text-stone-300">Processing file...</p>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <UploadSimple className="w-6 h-6 text-amber-400 mx-auto" weight="duotone" />
                        <p className="text-xs font-semibold text-stone-200">
                          {editingPage ? 'Drop a replacement here or click to browse' : 'Drop image or PDF here or click to browse'}
                        </p>
                        <p className="text-[10px] text-stone-500">
                          PNG, JPG, WEBP (up to 12 MB) or PDF —{' '}
                          {editingPage
                            ? 'the first selected PDF page replaces this image'
                            : 'each selected PDF page becomes its own EFB page'}
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {imageBase64 && (
                  <div className="rounded-xl border border-stone-700 bg-stone-950 p-2 space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] text-stone-400">
                      <span className="truncate font-mono">{originalFilename || 'Selected image'}</span>
                      <button
                        type="button"
                        onClick={resetUploadState}
                        className="text-rose-300 hover:text-rose-200 font-semibold cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                    <div className="max-h-80 overflow-hidden rounded-lg bg-white flex items-center justify-center p-1">
                      <img
                        src={imageBase64}
                        alt="Page preview"
                        className="max-h-76 w-auto object-contain"
                      />
                    </div>
                  </div>
                )}

                {pendingPdf && (
                  <div className="rounded-xl border border-stone-700 bg-stone-950 p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-stone-200 flex items-center gap-1.5 truncate">
                        <FilePdf className="w-4 h-4 text-rose-400 shrink-0" weight="duotone" />
                        <span className="truncate">
                          {pendingPdf.fileName} ({pendingPdf.selectedPages.size}/{pendingPdf.numPages}{' '}
                          selected)
                        </span>
                      </span>
                      <div className="flex items-center gap-1 shrink-0 text-[10px]">
                        <button
                          type="button"
                          onClick={() =>
                            setPendingPdf((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    selectedPages: new Set(
                                      Array.from({ length: prev.numPages }, (_, i) => i + 1)
                                    ),
                                  }
                                : prev
                            )
                          }
                          className="px-1.5 py-0.5 rounded bg-stone-800 text-stone-300 cursor-pointer"
                        >
                          All
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingPdf((prev) => (prev ? { ...prev, selectedPages: new Set() } : prev))
                          }
                          className="px-1.5 py-0.5 rounded bg-stone-800 text-stone-300 cursor-pointer"
                        >
                          None
                        </button>
                        <button
                          type="button"
                          onClick={resetUploadState}
                          className="px-1.5 py-0.5 rounded bg-stone-800 text-rose-300 cursor-pointer"
                        >
                          Clear
                        </button>
                      </div>
                    </div>

                    {editingPage && pendingPdf.selectedPages.size > 1 && (
                      <p className="text-[10px] text-amber-300">
                        Editing replaces this page&apos;s image with the first selected PDF page.
                      </p>
                    )}
                    {!editingPage && pendingPdf.selectedPages.size > 1 && (
                      <p className="text-[10px] text-stone-400">
                        Creates {pendingPdf.selectedPages.size} pages titled &ldquo;
                        {trimmedTitle || 'Title'} (Page n)&rdquo; with sequential sort order.
                      </p>
                    )}

                    <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 gap-2 max-h-72 overflow-y-auto pr-1">
                      {pendingPdf.thumbnails.map((thumb) => {
                        const selected = pendingPdf.selectedPages.has(thumb.pageNum);
                        return (
                          <button
                            key={thumb.pageNum}
                            type="button"
                            onClick={() => handleTogglePdfPage(thumb.pageNum)}
                            className={`rounded-lg border overflow-hidden text-left cursor-pointer transition ${
                              selected
                                ? 'border-amber-400 ring-2 ring-amber-400/35'
                                : 'border-stone-800 opacity-50 hover:opacity-90'
                            }`}
                          >
                            <div className="aspect-[3/4] bg-white overflow-hidden">
                              <img
                                src={thumb.dataUrl}
                                alt={`Page ${thumb.pageNum}`}
                                className="w-full h-full object-contain"
                              />
                            </div>
                            <div className="px-1.5 py-1 bg-stone-900 flex items-center justify-between text-[10px] font-mono">
                              <span className="text-stone-200">P{thumb.pageNum}</span>
                              {selected && (
                                <span className="w-3.5 h-3.5 rounded-full bg-amber-500 text-stone-950 flex items-center justify-center">
                                  <Check className="w-2.5 h-2.5" weight="bold" />
                                </span>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
