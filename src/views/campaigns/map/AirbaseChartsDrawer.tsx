import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AirplaneLanding,
  AirplaneTakeoff,
  ArrowLeft,
  Check,
  CircleNotch,
  FilePdf,
  Images,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  RoadHorizon,
  Trash,
  UploadSimple,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import {
  createAirbaseChart,
  deleteAirbaseChart,
  updateAirbaseChart,
} from '../../../services/airbaseProcedureService';
import {
  loadPdfPreviewPages,
  PdfPreviewPageThumbnail,
  renderPdfPagesToPngBase64,
} from '../../../services/pdfKneeboardService';
import { AirbaseChartItem, AirbaseChartType, CampaignMapAirbase } from '../../../types';
import { FloatingToolWindow } from './FloatingToolWindow';

const CHART_TYPE_META: Record<
  AirbaseChartType,
  { label: string; shortLabel: string; badgeClass: string; activeClass: string }
> = {
  ground: {
    label: 'Ground / Airport Diagram',
    shortLabel: 'Ground',
    badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    activeClass: 'bg-amber-500/20 border-amber-400 text-amber-200',
  },
  departure: {
    label: 'Departure Chart (SID)',
    shortLabel: 'Departure',
    badgeClass: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
    activeClass: 'bg-sky-500/20 border-sky-400 text-sky-200',
  },
  arrival: {
    label: 'Arrival / Approach (STAR/IAP)',
    shortLabel: 'Arrival',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    activeClass: 'bg-emerald-500/20 border-emerald-400 text-emerald-200',
  },
};

const CHART_TYPE_ORDER: AirbaseChartType[] = ['ground', 'departure', 'arrival'];

function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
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

function parseRunwaysList(runways?: string[] | null, runway?: string | null): string[] {
  const source =
    Array.isArray(runways) && runways.length > 0
      ? runways
      : runway
        ? runway.split(',')
        : [];
  const result: string[] = [];
  source.forEach((item) => {
    item
      .split(',')
      .map((part) => part.trim().toUpperCase())
      .filter(Boolean)
      .forEach((clean) => {
        if (!result.includes(clean)) {
          result.push(clean);
        }
      });
  });
  return result;
}

function formatRunwayBadgeLabel(chart: AirbaseChartItem): string | null {
  const list = parseRunwaysList(chart.runways, chart.runway);
  if (list.length === 0) return null;
  return `${list.length > 1 ? 'RWYS' : 'RWY'} ${list.join(', ')}`;
}

interface AirbaseChartsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  zIndex?: number;
  onFocus?: () => void;
  apiBaseUrl: string;
  discordId?: string | null;
  token?: string | null;
  airbases: CampaignMapAirbase[];
  initialAirbaseId?: number | null;
  onPanToPoint: (lat: number, lng: number, zoom?: number) => void;
  onSaved: (chart: AirbaseChartItem, isNew: boolean) => void;
  onDeleted: (chartId: number, airbaseId: number) => void;
  onNotify: (level: 'info' | 'success' | 'warning' | 'error', msg: string) => void;
}

interface PendingPdfState {
  fileName: string;
  bytes: Uint8Array;
  numPages: number;
  thumbnails: PdfPreviewPageThumbnail[];
  selectedPages: Set<number>;
}

export const AirbaseChartsDrawer: React.FC<AirbaseChartsDrawerProps> = ({
  isOpen,
  onClose,
  zIndex = 1145,
  onFocus,
  apiBaseUrl,
  discordId,
  token,
  airbases,
  initialAirbaseId = null,
  onPanToPoint,
  onSaved,
  onDeleted,
  onNotify,
}) => {
  // Library filters
  const [airbaseFilter, setAirbaseFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | AirbaseChartType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showInactive, setShowInactive] = useState(true);

  // Mode: library | create | edit
  const [mode, setMode] = useState<'library' | 'create' | 'edit'>('library');
  const [editingChart, setEditingChart] = useState<AirbaseChartItem | null>(null);

  // Form fields
  const [formAirbaseId, setFormAirbaseId] = useState<string>('');
  const [formType, setFormType] = useState<AirbaseChartType>('ground');
  const [formTitle, setFormTitle] = useState('');
  const [formRunways, setFormRunways] = useState<string[]>([]);
  const [customRunwayInput, setCustomRunwayInput] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formSortOrder, setFormSortOrder] = useState('0');
  const [formIsActive, setFormIsActive] = useState(true);

  // Upload state
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [originalFilename, setOriginalFilename] = useState<string | null>(null);
  const [pendingPdf, setPendingPdf] = useState<PendingPdfState | null>(null);
  const [isProcessingFile, setIsProcessingFile] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Busy & delete confirmation
  const [isSaving, setIsSaving] = useState(false);
  const [saveProgress, setSaveProgress] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  // Lightbox preview
  const [lightboxChart, setLightboxChart] = useState<AirbaseChartItem | null>(null);

  // Sync external initialAirbaseId when opened from map popup/context menu
  useEffect(() => {
    if (isOpen && initialAirbaseId && initialAirbaseId > 0) {
      setAirbaseFilter(String(initialAirbaseId));
      setMode('library');
    }
  }, [isOpen, initialAirbaseId]);

  useEffect(() => {
    if (!lightboxChart) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxChart(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxChart]);

  const manageableAirbases = useMemo(
    () =>
      [...airbases]
        .filter((ab) => typeof ab.id === 'number' && ab.id > 0)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [airbases]
  );

  const selectedFormAirbase = useMemo(() => {
    const idNum = Number(formAirbaseId);
    if (!idNum) return null;
    return manageableAirbases.find((ab) => ab.id === idNum) || null;
  }, [formAirbaseId, manageableAirbases]);

  const runwaySuggestions = useMemo(() => {
    const raw = selectedFormAirbase?.runways;
    if (!Array.isArray(raw)) return [] as string[];
    return Array.from(
      new Set(
        raw
          .map((r) => (typeof r === 'string' ? r.trim() : String(r?.name ?? r?.id ?? '').trim()))
          .filter(Boolean)
      )
    );
  }, [selectedFormAirbase]);

  const allCharts = useMemo(() => {
    const rows: Array<{ chart: AirbaseChartItem; airbase: CampaignMapAirbase }> = [];
    airbases.forEach((ab) => {
      (ab.charts || []).forEach((chart) => {
        if (!showInactive && !chart.is_active) return;
        rows.push({ chart, airbase: ab });
      });
    });
    return rows.sort((a, b) => {
      const abCmp = a.airbase.name.localeCompare(b.airbase.name);
      if (abCmp !== 0) return abCmp;
      const typeCmp = CHART_TYPE_ORDER.indexOf(a.chart.type) - CHART_TYPE_ORDER.indexOf(b.chart.type);
      if (typeCmp !== 0) return typeCmp;
      const orderCmp = (a.chart.sort_order ?? 0) - (b.chart.sort_order ?? 0);
      if (orderCmp !== 0) return orderCmp;
      return a.chart.title.localeCompare(b.chart.title);
    });
  }, [airbases, showInactive]);

  const airbaseScopedCharts = useMemo(() => {
    if (airbaseFilter === 'all') return allCharts;
    return allCharts.filter(
      ({ airbase }) => String(airbase.id) === airbaseFilter || airbase.name === airbaseFilter
    );
  }, [allCharts, airbaseFilter]);

  const countsByType = useMemo(() => {
    const counts: Record<'all' | AirbaseChartType, number> = {
      all: airbaseScopedCharts.length,
      ground: 0,
      departure: 0,
      arrival: 0,
    };
    airbaseScopedCharts.forEach(({ chart }) => {
      if (chart.type in counts) {
        counts[chart.type]++;
      }
    });
    return counts;
  }, [airbaseScopedCharts]);

  const filteredCharts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return airbaseScopedCharts.filter(({ chart, airbase }) => {
      if (typeFilter !== 'all' && chart.type !== typeFilter) return false;
      if (q) {
        const hay = [
          chart.title,
          chart.runway || '',
          chart.notes || '',
          chart.type_label,
          airbase.name,
          airbase.icao || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [airbaseScopedCharts, typeFilter, searchQuery]);

  const resetUploadState = () => {
    setImageBase64(null);
    setOriginalFilename(null);
    setPendingPdf(null);
    setFormError(null);
    setSaveProgress(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleToggleRunway = (rw: string) => {
    const clean = rw.trim().toUpperCase();
    if (!clean) return;
    setFormRunways((prev) =>
      prev.includes(clean) ? prev.filter((item) => item !== clean) : [...prev, clean]
    );
  };

  const handleAddCustomRunways = () => {
    const parsed = parseRunwaysList(null, customRunwayInput);
    if (parsed.length === 0) return;
    setFormRunways((prev) => {
      const next = [...prev];
      parsed.forEach((rw) => {
        if (!next.includes(rw)) {
          next.push(rw);
        }
      });
      return next;
    });
    setCustomRunwayInput('');
  };

  const handleOpenCreate = () => {
    const defaultAbId =
      airbaseFilter !== 'all'
        ? airbaseFilter
        : manageableAirbases[0]?.id
          ? String(manageableAirbases[0].id)
          : '';
    setEditingChart(null);
    setFormAirbaseId(defaultAbId);
    setFormType(typeFilter === 'all' ? 'ground' : typeFilter);
    setFormTitle('');
    setFormRunways([]);
    setCustomRunwayInput('');
    setFormNotes('');
    setFormSortOrder('0');
    setFormIsActive(true);
    resetUploadState();
    setMode('create');
  };

  const handleOpenEdit = (chart: AirbaseChartItem) => {
    setEditingChart(chart);
    setFormAirbaseId(String(chart.airbase_id));
    setFormType(chart.type);
    setFormTitle(chart.title);
    setFormRunways(parseRunwaysList(chart.runways, chart.runway));
    setCustomRunwayInput('');
    setFormNotes(chart.notes || '');
    setFormSortOrder(String(chart.sort_order ?? 0));
    setFormIsActive(chart.is_active);
    resetUploadState();
    setMode('edit');
  };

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
        setFormError('Unsupported file type. Upload a PNG, JPG, WEBP image or a PDF chart.');
        return;
      }

      if (isImage) {
        if (file.size > 12 * 1024 * 1024) {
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

      // PDF handling via pdfjs-dist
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
          setFormError('Failed to rasterize PDF chart page.');
          return;
        }
        setPendingPdf(null);
        setImageBase64(`data:image/png;base64,${rendered[0].base64}`);
      } else {
        setImageBase64(null);
        const allPages = new Set<number>(
          Array.from({ length: preview.numPages }, (_, idx) => idx + 1)
        );
        setPendingPdf({
          fileName: file.name,
          bytes,
          numPages: preview.numPages,
          thumbnails: preview.thumbnails,
          selectedPages: allPages,
        });
      }
    } catch (err: any) {
      setFormError(err?.message || 'Unable to process selected chart file.');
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

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const airbaseIdNum = Number(formAirbaseId);
    if (!airbaseIdNum) {
      setFormError('Please select an airbase.');
      return;
    }

    const baseTitle = formTitle.trim();
    if (!baseTitle) {
      setFormError('Please enter a chart title.');
      return;
    }

    const sortOrderNum = Math.max(0, Math.min(9999, Number(formSortOrder) || 0));
    const authOpts = { discordId, token };
    const committedRunways = parseRunwaysList([
      ...formRunways,
      ...parseRunwaysList(null, customRunwayInput),
    ]);
    const formattedRunways = committedRunways.length > 0 ? committedRunways.join(', ') : null;

    if (mode === 'edit' && editingChart) {
      setIsSaving(true);
      setSaveProgress('Updating chart...');
      try {
        let replacementBase64 = imageBase64 || undefined;
        if (pendingPdf) {
          const picked = Array.from(pendingPdf.selectedPages).sort((a, b) => a - b);
          if (picked.length === 0) {
            setFormError('Select at least one PDF page.');
            setIsSaving(false);
            setSaveProgress(null);
            return;
          }
          setSaveProgress(`Rendering page ${picked[0]}...`);
          const rendered = await renderPdfPagesToPngBase64(pendingPdf.bytes, {
            scale: 2.0,
            selectedPages: [picked[0]],
            theme: 'light',
          });
          if (rendered[0]?.base64) {
            replacementBase64 = `data:image/png;base64,${rendered[0].base64}`;
          }
        }

        const updated = await updateAirbaseChart(
          apiBaseUrl,
          editingChart.id,
          {
            airbase_id: airbaseIdNum,
            type: formType,
            title: baseTitle,
            runway: formattedRunways,
            runways: committedRunways,
            notes: formNotes.trim() || null,
            sort_order: sortOrderNum,
            is_active: formIsActive,
            ...(originalFilename ? { original_filename: originalFilename } : {}),
            ...(replacementBase64 ? { image_base64: replacementBase64 } : {}),
          },
          authOpts
        );

        onSaved(updated, false);
        onNotify('success', `Updated chart "${updated.title}".`);
        setMode('library');
        setEditingChart(null);
        resetUploadState();
      } catch (err: any) {
        setFormError(err?.message || 'Failed to update chart.');
      } finally {
        setIsSaving(false);
        setSaveProgress(null);
      }
      return;
    }

    // Create mode
    if (!imageBase64 && !pendingPdf) {
      setFormError('Please select a chart image (PNG, JPG, WEBP) or PDF file.');
      return;
    }

    setIsSaving(true);
    try {
      if (pendingPdf) {
        const picked = Array.from(pendingPdf.selectedPages).sort((a, b) => a - b);
        if (picked.length === 0) {
          setFormError('Select at least one page from the PDF to upload.');
          setIsSaving(false);
          setSaveProgress(null);
          return;
        }

        const rendered = await renderPdfPagesToPngBase64(pendingPdf.bytes, {
          scale: 2.0,
          selectedPages: picked,
          theme: 'light',
          onProgress: (curr, total, pageNum) => {
            setSaveProgress(`Rendering PDF page ${pageNum} (${curr}/${total})...`);
          },
        });

        let createdCount = 0;
        for (let i = 0; i < rendered.length; i++) {
          const item = rendered[i];
          setSaveProgress(`Uploading chart ${i + 1} of ${rendered.length}...`);
          const pageTitle =
            rendered.length > 1 ? `${baseTitle} (Page ${item.pageNum})` : baseTitle;
          const created = await createAirbaseChart(
            apiBaseUrl,
            {
              airbase_id: airbaseIdNum,
              type: formType,
              title: pageTitle,
              runway: formattedRunways,
              runways: committedRunways,
              notes: formNotes.trim() || null,
              sort_order: sortOrderNum + i,
              is_active: formIsActive,
              original_filename: originalFilename,
              image_base64: `data:image/png;base64,${item.base64}`,
            },
            authOpts
          );
          onSaved(created, true);
          createdCount++;
        }

        onNotify(
          'success',
          `Uploaded ${createdCount} chart${createdCount === 1 ? '' : 's'} from ${pendingPdf.fileName}.`
        );
      } else if (imageBase64) {
        setSaveProgress('Uploading chart...');
        const created = await createAirbaseChart(
          apiBaseUrl,
          {
            airbase_id: airbaseIdNum,
            type: formType,
            title: baseTitle,
            runway: formattedRunways,
            runways: committedRunways,
            notes: formNotes.trim() || null,
            sort_order: sortOrderNum,
            is_active: formIsActive,
            original_filename: originalFilename,
            image_base64: imageBase64,
          },
          authOpts
        );
        onSaved(created, true);
        onNotify('success', `Uploaded chart "${created.title}".`);
      }

      setMode('library');
      resetUploadState();
    } catch (err: any) {
      setFormError(err?.message || 'Failed to upload chart.');
    } finally {
      setIsSaving(false);
      setSaveProgress(null);
    }
  };

  const handleDelete = async (chart: AirbaseChartItem) => {
    setBusyId(chart.id);
    try {
      await deleteAirbaseChart(apiBaseUrl, chart.id, { discordId, token });
      onDeleted(chart.id, chart.airbase_id);
      setConfirmDeleteId(null);
      onNotify('success', `Deleted chart "${chart.title}".`);
    } catch (err: any) {
      onNotify('error', err?.message || 'Failed to delete chart.');
    } finally {
      setBusyId(null);
    }
  };

  const renderTypeIcon = (type: AirbaseChartType, className = 'w-3.5 h-3.5') => {
    if (type === 'ground') return <RoadHorizon className={className} weight="duotone" />;
    if (type === 'departure') return <AirplaneTakeoff className={className} weight="duotone" />;
    return <AirplaneLanding className={className} weight="duotone" />;
  };

  return (
    <>
      <FloatingToolWindow
        title={
          mode === 'create'
            ? 'Add Airbase Chart'
            : mode === 'edit'
              ? 'Edit Airbase Chart'
              : 'Airbase Charts'
        }
        subtitle={
          mode === 'library'
            ? 'Ground, Departure & Arrival plates linked to airfields for PDF briefs'
            : 'Upload PNG, JPG, WEBP, or PDF chart plates'
        }
        icon={<Images className="w-4 h-4 text-emerald-400" weight="duotone" />}
        badge={
          mode === 'library' ? (
            <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-mono font-bold">
              {filteredCharts.length}
            </span>
          ) : undefined
        }
        headerActions={
          mode === 'library' ? (
            <button
              type="button"
              onClick={handleOpenCreate}
              disabled={manageableAirbases.length === 0}
              className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" weight="bold" />
              <span>Add</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMode('library');
                setEditingChart(null);
                resetUploadState();
              }}
              className="px-2 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
            >
              <ArrowLeft className="w-3 h-3" />
              <span>Back</span>
            </button>
          )
        }
        isOpen={isOpen}
        onClose={onClose}
        initialPos={{ x: 56, y: 92 }}
        widthClass="w-[450px] max-w-[94vw]"
        maxHeightClass="max-h-[calc(100vh-110px)]"
        minWidth={340}
        minHeight={300}
        zIndex={zIndex}
        onFocus={onFocus}
      >
        <div className="p-3 space-y-3 overflow-y-auto max-h-[calc(100vh-180px)] text-xs">
          {mode === 'library' ? (
            <>
              {/* Airbase & Search Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={airbaseFilter}
                  onChange={(e) => setAirbaseFilter(e.target.value)}
                  className="h-8 px-2.5 rounded-lg bg-stone-950 border border-stone-700 text-stone-100 text-xs focus:outline-none focus:border-emerald-500/70"
                >
                  <option value="all">All Airbases ({allCharts.length})</option>
                  {manageableAirbases.map((ab) => {
                    const count = (ab.charts || []).length;
                    return (
                      <option key={ab.id} value={String(ab.id)}>
                        {ab.name}
                        {ab.icao ? ` (${ab.icao})` : ''}
                        {count > 0 ? ` — ${count}` : ''}
                      </option>
                    );
                  })}
                </select>

                <div className="relative">
                  <MagnifyingGlass className="w-3.5 h-3.5 text-stone-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter title, runway, ICAO..."
                    className="w-full h-8 pl-8 pr-2.5 rounded-lg bg-stone-950 border border-stone-700 text-stone-100 placeholder:text-stone-500 text-xs focus:outline-none focus:border-emerald-500/70"
                  />
                </div>
              </div>

              {/* Category Filter Pills & Inactive Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setTypeFilter('all')}
                    className={`px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${
                      typeFilter === 'all'
                        ? 'bg-stone-700/80 border-stone-500 text-white'
                        : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    All ({countsByType.all})
                  </button>
                  {CHART_TYPE_ORDER.map((typeKey) => {
                    const meta = CHART_TYPE_META[typeKey];
                    const active = typeFilter === typeKey;
                    return (
                      <button
                        key={typeKey}
                        type="button"
                        onClick={() => setTypeFilter(typeKey)}
                        className={`px-2 py-1 rounded-md border text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${
                          active
                            ? meta.activeClass
                            : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
                        }`}
                      >
                        {renderTypeIcon(typeKey, 'w-3 h-3')}
                        <span>
                          {meta.shortLabel} ({countsByType[typeKey]})
                        </span>
                      </button>
                    );
                  })}
                </div>

                <label className="inline-flex items-center gap-1.5 text-[11px] text-stone-400 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showInactive}
                    onChange={(e) => setShowInactive(e.target.checked)}
                    className="accent-emerald-500"
                  />
                  <span>Inactive</span>
                </label>
              </div>

              {/* Chart List */}
              {filteredCharts.length === 0 ? (
                <div className="rounded-xl border border-dashed border-stone-700/80 bg-stone-950/60 p-6 text-center space-y-2">
                  <Images className="w-8 h-8 text-stone-600 mx-auto" weight="duotone" />
                  <p className="text-xs font-semibold text-stone-300">No charts found</p>
                  <p className="text-[11px] text-stone-500">
                    Upload ground, departure, or arrival charts linked to an airbase to pull them
                    into Flight Plan PDFs.
                  </p>
                  <button
                    type="button"
                    onClick={handleOpenCreate}
                    disabled={manageableAirbases.length === 0}
                    className="mt-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" weight="bold" />
                    <span>Add Chart</span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredCharts.map(({ chart, airbase }) => {
                    const meta = CHART_TYPE_META[chart.type] || CHART_TYPE_META.ground;
                    const isDeleting = busyId === chart.id;
                    const isConfirming = confirmDeleteId === chart.id;
                    return (
                      <div
                        key={chart.id}
                        className={`rounded-xl border p-2 flex gap-2.5 transition ${
                          chart.is_active
                            ? 'bg-stone-950/80 border-stone-800 hover:border-stone-700'
                            : 'bg-stone-950/40 border-stone-800/70 opacity-75'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setLightboxChart(chart)}
                          title="Preview chart full-screen"
                          className="w-16 h-20 rounded-lg border border-stone-700 bg-white overflow-hidden shrink-0 cursor-pointer hover:ring-2 hover:ring-emerald-400/60"
                        >
                          {chart.url ? (
                            <img
                              src={chart.url}
                              alt={chart.title}
                              className="w-full h-full object-contain"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center bg-stone-900 text-stone-500">
                              <Images className="w-5 h-5" />
                            </div>
                          )}
                        </button>

                        <div className="flex-1 min-w-0 flex flex-col justify-between gap-1.5">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`px-1.5 py-0.5 rounded border text-[10px] font-bold uppercase inline-flex items-center gap-1 ${meta.badgeClass}`}
                              >
                                {renderTypeIcon(chart.type, 'w-2.5 h-2.5')}
                                {meta.shortLabel}
                              </span>
                              {formatRunwayBadgeLabel(chart) && (
                                <span className="px-1.5 py-0.5 rounded bg-stone-800 border border-stone-700 text-[10px] font-mono font-bold text-stone-200">
                                  {formatRunwayBadgeLabel(chart)}
                                </span>
                              )}
                              {!chart.is_active && (
                                <span className="px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/35 text-[10px] font-bold text-rose-300">
                                  Inactive
                                </span>
                              )}
                            </div>

                            <div className="font-bold text-stone-100 leading-tight truncate">
                              {chart.title}
                            </div>

                            <button
                              type="button"
                              onClick={() => onPanToPoint(airbase.lat, airbase.lng, 10)}
                              className="text-[11px] text-cyan-300/90 hover:text-cyan-200 font-medium truncate block text-left cursor-pointer"
                            >
                              {airbase.name}
                              {airbase.icao ? ` (${airbase.icao})` : ''}
                            </button>

                            {chart.notes && (
                              <p className="text-[10px] text-stone-400 line-clamp-1">
                                {chart.notes}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-mono text-stone-500">
                              {formatFileSize(chart.file_size)}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(chart)}
                                className="px-2 py-1 rounded-md bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-200 text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <PencilSimple className="w-3 h-3" />
                                <span>Edit</span>
                              </button>

                              {isConfirming ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={isDeleting}
                                    onClick={() => void handleDelete(chart)}
                                    className="px-2 py-1 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                  >
                                    {isDeleting ? (
                                      <CircleNotch className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <Trash className="w-3 h-3" />
                                    )}
                                    <span>Confirm</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="px-1.5 py-1 rounded-md bg-stone-800 hover:bg-stone-700 text-stone-300 text-[10px] cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(chart.id)}
                                  title="Delete chart"
                                  className="px-1.5 py-1 rounded-md bg-stone-900 hover:bg-rose-950/70 border border-stone-800 hover:border-rose-500/40 text-stone-400 hover:text-rose-300 cursor-pointer"
                                >
                                  <Trash className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
              {/* Airbase */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                  Airbase
                </label>
                <select
                  value={formAirbaseId}
                  onChange={(e) => setFormAirbaseId(e.target.value)}
                  required
                  className="w-full h-9 px-2.5 rounded-lg bg-stone-950 border border-stone-700 text-stone-100 text-xs focus:outline-none focus:border-emerald-500/70"
                >
                  <option value="">Select airbase...</option>
                  {manageableAirbases.map((ab) => (
                    <option key={ab.id} value={String(ab.id)}>
                      {ab.name}
                      {ab.icao ? ` (${ab.icao})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Category selector */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                  Chart Category
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {CHART_TYPE_ORDER.map((typeKey) => {
                    const meta = CHART_TYPE_META[typeKey];
                    const selected = formType === typeKey;
                    return (
                      <button
                        key={typeKey}
                        type="button"
                        onClick={() => setFormType(typeKey)}
                        className={`px-2 py-2 rounded-lg border text-[11px] font-bold flex flex-col items-center gap-1 cursor-pointer transition ${
                          selected
                            ? meta.activeClass
                            : 'bg-stone-950 border-stone-800 text-stone-400 hover:border-stone-700 hover:text-stone-200'
                        }`}
                      >
                        {renderTypeIcon(typeKey, 'w-4 h-4')}
                        <span>{meta.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Title */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                  Chart Title
                </label>
                <input
                  type="text"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g. LTAG Airport Diagram / KOBLE 1A SID"
                  required
                  maxLength={255}
                  className="w-full h-9 px-2.5 rounded-lg bg-stone-950 border border-stone-700 text-stone-100 placeholder:text-stone-500 text-xs focus:outline-none focus:border-emerald-500/70"
                />
              </div>

              {/* Runways (Multi-select) + Sort Order */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                    Runways (Optional · Select Multiple)
                  </label>
                  {runwaySuggestions.length > 0 && (
                    <div className="flex items-center gap-1.5 text-[10px]">
                      <button
                        type="button"
                        onClick={() =>
                          setFormRunways(parseRunwaysList(runwaySuggestions))
                        }
                        className="px-1.5 py-0.5 rounded bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-300 cursor-pointer"
                      >
                        All
                      </button>
                      {formRunways.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setFormRunways([])}
                          className="px-1.5 py-0.5 rounded bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-stone-200 cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {runwaySuggestions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {runwaySuggestions.map((rw) => {
                      const upperRw = rw.toUpperCase();
                      const isSelected = formRunways.includes(upperRw);
                      return (
                        <button
                          key={rw}
                          type="button"
                          onClick={() => handleToggleRunway(upperRw)}
                          className={`px-2 py-1 rounded-md border text-[11px] font-mono font-bold inline-flex items-center gap-1 cursor-pointer transition ${
                            isSelected
                              ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                              : 'bg-stone-950 border-stone-800 text-stone-400 hover:border-stone-600 hover:text-stone-200'
                          }`}
                        >
                          {isSelected && <Check className="w-2.5 h-2.5" weight="bold" />}
                          <span>{upperRw}</span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {formRunways.some(
                  (rw) => !runwaySuggestions.some((s) => s.toUpperCase() === rw)
                ) && (
                  <div className="flex flex-wrap gap-1">
                    {formRunways
                      .filter((rw) => !runwaySuggestions.some((s) => s.toUpperCase() === rw))
                      .map((rw) => (
                        <span
                          key={rw}
                          className="px-2 py-0.5 rounded-md border bg-sky-500/15 border-sky-400/50 text-sky-200 text-[10px] font-mono font-bold inline-flex items-center gap-1"
                        >
                          <span>{rw}</span>
                          <button
                            type="button"
                            onClick={() => handleToggleRunway(rw)}
                            className="hover:text-white cursor-pointer"
                            aria-label={`Remove runway ${rw}`}
                          >
                            <X className="w-2.5 h-2.5" />
                          </button>
                        </span>
                      ))}
                  </div>
                )}

                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2 flex gap-1.5">
                    <input
                      type="text"
                      value={customRunwayInput}
                      onChange={(e) => setCustomRunwayInput(e.target.value.toUpperCase())}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCustomRunways();
                        }
                      }}
                      placeholder="Add runway (e.g. 05, 23 or ALL)"
                      className="flex-1 min-w-0 h-9 px-2.5 rounded-lg bg-stone-950 border border-stone-700 text-stone-100 placeholder:text-stone-500 text-xs font-mono focus:outline-none focus:border-emerald-500/70"
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomRunways}
                      disabled={!customRunwayInput.trim()}
                      className="h-9 px-2.5 rounded-lg bg-stone-800 hover:bg-stone-700 disabled:opacity-40 border border-stone-700 text-stone-200 text-[11px] font-bold shrink-0 cursor-pointer"
                    >
                      Add
                    </button>
                  </div>

                  <input
                    type="number"
                    min={0}
                    max={9999}
                    value={formSortOrder}
                    onChange={(e) => setFormSortOrder(e.target.value)}
                    title="Sort order (lower shows first)"
                    aria-label="Sort order"
                    className="w-full h-9 px-2.5 rounded-lg bg-stone-950 border border-stone-700 text-stone-100 text-xs font-mono focus:outline-none focus:border-emerald-500/70"
                  />
                </div>
              </div>

              {/* File Upload Dropzone */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                  {mode === 'edit' ? 'Replace Chart File (Optional)' : 'Chart File (PNG, JPG, WEBP, or PDF)'}
                </label>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,application/pdf,.png,.jpg,.jpeg,.webp,.pdf"
                  onChange={(e) => void handleIncomingFile(e.target.files?.[0])}
                  className="hidden"
                />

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
                  className={`rounded-xl border-2 border-dashed p-3.5 text-center cursor-pointer transition ${
                    isDraggingOver
                      ? 'border-emerald-400 bg-emerald-500/10'
                      : 'border-stone-700 bg-stone-950/70 hover:border-stone-500'
                  }`}
                >
                  {isProcessingFile ? (
                    <div className="py-2 space-y-1">
                      <CircleNotch className="w-6 h-6 text-emerald-400 animate-spin mx-auto" />
                      <p className="text-[11px] text-stone-300">Processing chart file...</p>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <UploadSimple className="w-6 h-6 text-emerald-400 mx-auto" weight="duotone" />
                      <p className="text-xs font-semibold text-stone-200">
                        Drop chart here or click to browse
                      </p>
                      <p className="text-[10px] text-stone-500">
                        Supports PNG, JPG, WEBP (up to 12 MB) and single/multi-page PDFs
                      </p>
                    </div>
                  )}
                </div>

                {/* Single Image Preview */}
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
                    <div className="max-h-48 overflow-hidden rounded-lg bg-white flex items-center justify-center p-1">
                      <img
                        src={imageBase64}
                        alt="Chart preview"
                        className="max-h-44 w-auto object-contain"
                      />
                    </div>
                  </div>
                )}

                {/* Existing Image Preview in Edit Mode */}
                {mode === 'edit' && !imageBase64 && !pendingPdf && editingChart?.url && (
                  <div className="rounded-xl border border-stone-800 bg-stone-950 p-2 space-y-1.5">
                    <span className="text-[10px] text-stone-400 block">Current chart image</span>
                    <div className="max-h-40 overflow-hidden rounded-lg bg-white flex items-center justify-center p-1">
                      <img
                        src={editingChart.url}
                        alt={editingChart.title}
                        className="max-h-36 w-auto object-contain"
                      />
                    </div>
                  </div>
                )}

                {/* Multi-Page PDF Picker */}
                {pendingPdf && (
                  <div className="rounded-xl border border-stone-700 bg-stone-950 p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-stone-200 flex items-center gap-1.5 truncate">
                        <FilePdf className="w-4 h-4 text-rose-400 shrink-0" weight="duotone" />
                        <span className="truncate">
                          {pendingPdf.fileName} ({pendingPdf.selectedPages.size}/
                          {pendingPdf.numPages} selected)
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
                          onClick={resetUploadState}
                          className="px-1.5 py-0.5 rounded bg-stone-800 text-rose-300 cursor-pointer"
                        >
                          Clear
                        </button>
                      </div>
                    </div>

                    {mode === 'edit' && pendingPdf.selectedPages.size > 1 && (
                      <p className="text-[10px] text-amber-300">
                        Edit mode replaces this chart with the first selected page.
                      </p>
                    )}

                    <div className="grid grid-cols-3 gap-2 max-h-52 overflow-y-auto pr-1">
                      {pendingPdf.thumbnails.map((thumb) => {
                        const selected = pendingPdf.selectedPages.has(thumb.pageNum);
                        return (
                          <button
                            key={thumb.pageNum}
                            type="button"
                            onClick={() => handleTogglePdfPage(thumb.pageNum)}
                            className={`rounded-lg border overflow-hidden text-left cursor-pointer transition ${
                              selected
                                ? 'border-emerald-400 ring-2 ring-emerald-400/35'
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
                                <span className="w-3.5 h-3.5 rounded-full bg-emerald-500 text-stone-950 flex items-center justify-center">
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

              {/* Notes */}
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                  Notes (Optional)
                </label>
                <textarea
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  rows={2}
                  maxLength={1000}
                  placeholder="Optional briefing note printed under chart in PDF..."
                  className="w-full px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-stone-100 placeholder:text-stone-500 text-xs focus:outline-none focus:border-emerald-500/70 resize-none"
                />
              </div>

              {/* Active Checkbox */}
              <label className="inline-flex items-center gap-2 text-xs text-stone-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={formIsActive}
                  onChange={(e) => setFormIsActive(e.target.checked)}
                  className="accent-emerald-500"
                />
                <span>Active (available to pull into Flight Plan PDFs)</span>
              </label>

              {formError && (
                <div className="p-2.5 rounded-lg bg-rose-950/50 border border-rose-500/40 text-rose-200 text-[11px] flex items-start gap-2">
                  <WarningCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1 border-t border-stone-800">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => {
                    setMode('library');
                    setEditingChart(null);
                    resetUploadState();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving || isProcessingFile}
                  className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isSaving && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {isSaving
                      ? saveProgress || 'Saving...'
                      : mode === 'edit'
                        ? 'Save Changes'
                        : pendingPdf && pendingPdf.selectedPages.size > 1
                          ? `Upload ${pendingPdf.selectedPages.size} Charts`
                          : 'Upload Chart'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      </FloatingToolWindow>

      {/* Lightbox Full-Screen Chart Preview */}
      {lightboxChart &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setLightboxChart(null)}
            className="fixed inset-0 !m-0 z-[1550] bg-stone-950/92 backdrop-blur-md flex flex-col p-4 sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-label={lightboxChart.title}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex items-center justify-between gap-3 pb-3 border-b border-stone-800 shrink-0"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${
                      (CHART_TYPE_META[lightboxChart.type] || CHART_TYPE_META.ground).badgeClass
                    }`}
                  >
                    {lightboxChart.type_short}
                  </span>
                  <h3 className="font-display font-bold text-base text-stone-100 truncate">
                    {lightboxChart.title}
                  </h3>
                </div>
                <p className="text-xs text-stone-400 truncate mt-0.5">
                  {lightboxChart.airbase_name || 'Airbase'}
                  {lightboxChart.airbase_icao ? ` (${lightboxChart.airbase_icao})` : ''}
                  {formatRunwayBadgeLabel(lightboxChart)
                    ? ` • ${formatRunwayBadgeLabel(lightboxChart)}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxChart(null)}
                className="w-9 h-9 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 hover:text-white flex items-center justify-center cursor-pointer"
                aria-label="Close chart preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 flex items-center justify-center overflow-auto pt-4">
              {lightboxChart.url && (
                <img
                  src={lightboxChart.url}
                  alt={lightboxChart.title}
                  onClick={(e) => e.stopPropagation()}
                  className="max-w-full max-h-full object-contain rounded-lg bg-white shadow-2xl"
                />
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
