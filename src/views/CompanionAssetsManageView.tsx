import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowsClockwise,
  Check,
  CheckCircle,
  CircleNotch,
  CloudArrowUp,
  Code,
  Copy,
  Eye,
  EyeSlash,
  GearSix,
  MagnifyingGlass,
  Package,
  PencilSimple,
  Plus,
  ShieldCheck,
  Trash,
  Warning,
} from '@phosphor-icons/react';
import { FloatingModalWindow } from '../components/FloatingModalWindow';
import { PageHeader } from '../components/PageHeader';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import {
  AdminCompanionAsset,
  AdminCompanionAssetOptions,
  AdminCompanionSettings,
  CompanionAnnouncementType,
  CompanionAssetCategory,
  CompanionAssetPayload,
  CompanionAssetRequirement,
  CompanionAssetSourceType,
  CompanionAssetTier,
  createAdminCompanionAsset,
  deleteAdminCompanionAsset,
  fetchAdminCompanionAssets,
  fetchGitHubTreePreview,
  previewCompanionManifest,
  publishCompanionManifest,
  syncAdminCompanionAssetGitHub,
  syncAllAdminCompanionAssetsGitHub,
  updateAdminCompanionAsset,
  updateAdminCompanionSettings,
} from '../services/companionAssetAdminService';

interface CompanionAssetsManageViewProps {
  subNav?: React.ReactNode;
}

interface AssetFormState {
  name: string;
  slug: string;
  short_description: string;
  description: string;
  category: CompanionAssetCategory;
  is_external: boolean;
  external_url: string;
  detection_path: string;
  aircraft: string;
  squadron: string;
  version: string;
  required_tier: CompanionAssetTier;
  requirement_level: CompanionAssetRequirement;
  target_folder: string;
  install_folder_name: string;
  source_type: CompanionAssetSourceType;
  github_repo: string;
  github_branch: string;
  github_path_prefixes_text: string;
  download_url: string;
  sha256: string;
  file_size_bytes: string;
  file_count: string;
  thumbnail_url: string;
  author: string;
  tags_text: string;
  changelog_text: string;
  featured: boolean;
  is_published: boolean;
  sort_order: string;
}

type FormTab = 'general' | 'delivery' | 'compliance' | 'media';

const DEFAULT_OPTIONS: AdminCompanionAssetOptions = {
  categories: [
    { value: 'livery', label: 'Aircraft Livery' },
    { value: 'mod', label: 'DCS Mod / Tech Pack' },
    { value: 'kneeboard', label: 'Kneeboard Pack' },
    { value: 'sound', label: 'Sound Mod' },
    { value: 'preset', label: 'Preset' },
    { value: 'tool', label: 'External Tool' },
  ],
  tiers: [
    { value: 'community', label: 'Community & CORE Members' },
    { value: 'core', label: 'CORE Members Only' },
  ],
  requirement_levels: [
    { value: 'required_all', label: 'Mandatory for All Members' },
    { value: 'required_core', label: 'Mandatory for CORE Only' },
    { value: 'optional', label: 'Optional Package' },
  ],
  source_types: [
    { value: 'github', label: 'GitHub Repository Sync' },
    { value: 'zip', label: 'Direct ZIP URL' },
    { value: 'external', label: 'External Tool' },
  ],
  announcement_types: [
    { value: 'info', label: 'Information (Blue)' },
    { value: 'warning', label: 'Warning (Yellow)' },
    { value: 'critical', label: 'Critical / Mandatory (Red)' },
  ],
  airframes: [],
  squadrons: [],
};

const EMPTY_SETTINGS: AdminCompanionSettings = {
  manifest_version: '2026.04.1',
  announcement_id: 'announcement-1',
  announcement_title: '',
  announcement_message: '',
  announcement_type: 'info',
  announcement_enabled: false,
};

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function emptyForm(): AssetFormState {
  return {
    name: '',
    slug: '',
    short_description: '',
    description: '',
    category: 'livery',
    is_external: false,
    external_url: '',
    detection_path: '',
    aircraft: '',
    squadron: '',
    version: '1.0.0',
    required_tier: 'community',
    requirement_level: 'optional',
    target_folder: '',
    install_folder_name: '',
    source_type: 'github',
    github_repo: 'pschilly/gtfo-liveries',
    github_branch: 'main',
    github_path_prefixes_text: '',
    download_url: '',
    sha256: '',
    file_size_bytes: '0',
    file_count: '0',
    thumbnail_url: '',
    author: 'GTFO S-4 Logistics',
    tags_text: '',
    changelog_text: '',
    featured: false,
    is_published: true,
    sort_order: '0',
  };
}

function assetToForm(asset: AdminCompanionAsset): AssetFormState {
  return {
    name: asset.name,
    slug: asset.slug,
    short_description: asset.short_description,
    description: asset.description,
    category: asset.category,
    is_external: asset.is_external,
    external_url: asset.external_url || '',
    detection_path: asset.detection_path || '',
    aircraft: asset.aircraft || '',
    squadron: asset.squadron || '',
    version: asset.version,
    required_tier: asset.required_tier,
    requirement_level: asset.requirement_level,
    target_folder: asset.target_folder || '',
    install_folder_name: asset.install_folder_name || '',
    source_type: asset.is_external ? 'external' : asset.source_type || 'github',
    github_repo: asset.github_repo || '',
    github_branch: asset.github_branch || 'main',
    github_path_prefixes_text: (asset.github_path_prefixes || []).join('\n'),
    download_url: asset.download_url || '',
    sha256: asset.sha256 || '',
    file_size_bytes: String(asset.file_size_bytes || 0),
    file_count: String(asset.file_count || 0),
    thumbnail_url: asset.thumbnail_url || '',
    author: asset.author || 'GTFO S-4 Logistics',
    tags_text: (asset.tags || []).join(', '),
    changelog_text: (asset.changelog || []).join('\n'),
    featured: Boolean(asset.featured),
    is_published: Boolean(asset.is_published),
    sort_order: String(asset.sort_order ?? 0),
  };
}

function requirementBadgeClass(level: CompanionAssetRequirement): string {
  switch (level) {
    case 'required_all':
      return 'bg-rose-500/15 text-rose-300 border-rose-500/35';
    case 'required_core':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/35';
    default:
      return 'bg-stone-800/80 text-stone-300 border-stone-700';
  }
}

function categoryBadgeClass(category: CompanionAssetCategory): string {
  switch (category) {
    case 'livery':
      return 'bg-sky-500/15 text-sky-300 border-sky-500/30';
    case 'mod':
      return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
    case 'kneeboard':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
    case 'tool':
      return 'bg-violet-500/15 text-violet-300 border-violet-500/30';
    default:
      return 'bg-stone-800 text-stone-300 border-stone-700';
  }
}

export const CompanionAssetsManageView: React.FC<CompanionAssetsManageViewProps> = ({ subNav }) => {
  const { settings, userSession, syncManifest } = useApp();
  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
  const portalToken = userSession?.accessToken;

  const [items, setItems] = useState<AdminCompanionAsset[]>([]);
  const [manifestSettings, setManifestSettings] = useState<AdminCompanionSettings>(EMPTY_SETTINGS);
  const [options, setOptions] = useState<AdminCompanionAssetOptions>(DEFAULT_OPTIONS);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [requirementFilter, setRequirementFilter] = useState<string>('all');
  const [publishedFilter, setPublishedFilter] = useState<'all' | 'published' | 'hidden'>('all');

  // Row-level busy states
  const [busyRowId, setBusyRowId] = useState<number | null>(null);
  const [isSyncingAll, setIsSyncingAll] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);

  // Create/Edit Modal
  const [editingAsset, setEditingAsset] = useState<AdminCompanionAsset | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formTab, setFormTab] = useState<FormTab>('general');
  const [form, setForm] = useState<AssetFormState>(emptyForm());
  const [slugTouched, setSlugTouched] = useState(false);
  const [isSavingForm, setIsSavingForm] = useState(false);
  const [isFetchingGitHub, setIsFetchingGitHub] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Settings Modal
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [settingsForm, setSettingsForm] = useState<AdminCompanionSettings>(EMPTY_SETTINGS);
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  // JSON Preview Modal
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [previewJson, setPreviewJson] = useState('');
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);

  // Delete Confirm Modal
  const [deleteTarget, setDeleteTarget] = useState<AdminCompanionAsset | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const loadData = useCallback(
    async (silent = false) => {
      if (silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setErrorMsg(null);
      try {
        const res = await fetchAdminCompanionAssets(baseUrl, portalToken);
        setItems(res.items || []);
        setManifestSettings(res.settings || EMPTY_SETTINGS);
        if (res.options) {
          setOptions(res.options);
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to load companion assets.');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [baseUrl, portalToken]
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const showSuccess = (msg: string) => {
    setStatusMsg(msg);
    setErrorMsg(null);
    window.setTimeout(() => {
      setStatusMsg((curr) => (curr === msg ? null : curr));
    }, 5000);
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) {
        return false;
      }
      if (requirementFilter !== 'all' && item.requirement_level !== requirementFilter) {
        return false;
      }
      if (publishedFilter === 'published' && !item.is_published) {
        return false;
      }
      if (publishedFilter === 'hidden' && item.is_published) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.slug.toLowerCase().includes(q) ||
        (item.aircraft || '').toLowerCase().includes(q) ||
        (item.squadron || '').toLowerCase().includes(q) ||
        (item.github_repo || '').toLowerCase().includes(q)
      );
    });
  }, [items, searchQuery, categoryFilter, requirementFilter, publishedFilter]);

  const stats = useMemo(() => {
    return {
      total: items.length,
      requiredAll: items.filter((i) => i.requirement_level === 'required_all').length,
      requiredCore: items.filter((i) => i.requirement_level === 'required_core').length,
      published: items.filter((i) => i.is_published).length,
    };
  }, [items]);

  const openCreateModal = () => {
    setEditingAsset(null);
    setForm(emptyForm());
    setFormTab('general');
    setSlugTouched(false);
    setFormError(null);
    setIsFormOpen(true);
  };

  const openEditModal = (asset: AdminCompanionAsset) => {
    setEditingAsset(asset);
    setForm(assetToForm(asset));
    setFormTab('general');
    setSlugTouched(true);
    setFormError(null);
    setIsFormOpen(true);
  };

  const handleQuickRequirementChange = async (
    asset: AdminCompanionAsset,
    nextReq: CompanionAssetRequirement
  ) => {
    if (asset.requirement_level === nextReq) return;
    setBusyRowId(asset.id);
    try {
      const updated = await updateAdminCompanionAsset(
        baseUrl,
        asset.id,
        { requirement_level: nextReq },
        portalToken
      );
      setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
      void syncManifest();
      showSuccess(`Updated requirement for "${updated.name}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update requirement level.');
    } finally {
      setBusyRowId(null);
    }
  };

  const handleTogglePublished = async (asset: AdminCompanionAsset) => {
    setBusyRowId(asset.id);
    try {
      const updated = await updateAdminCompanionAsset(
        baseUrl,
        asset.id,
        { is_published: !asset.is_published },
        portalToken
      );
      setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
      void syncManifest();
      showSuccess(
        updated.is_published
          ? `Published "${updated.name}" to manifest.`
          : `Unpublished "${updated.name}" from manifest.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to toggle publish state.');
    } finally {
      setBusyRowId(null);
    }
  };

  const handleSyncSingleGitHub = async (asset: AdminCompanionAsset) => {
    setBusyRowId(asset.id);
    try {
      const updated = await syncAdminCompanionAssetGitHub(baseUrl, asset.id, portalToken);
      setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
      void syncManifest();
      showSuccess(
        `Synced "${updated.name}" (${updated.file_count} files, ${updated.formatted_file_size}).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'GitHub sync failed.');
    } finally {
      setBusyRowId(null);
    }
  };

  const handleSyncAllGitHub = async () => {
    setIsSyncingAll(true);
    setErrorMsg(null);
    try {
      const result = await syncAllAdminCompanionAssetsGitHub(baseUrl, portalToken);
      await loadData(true);
      void syncManifest();
      showSuccess(
        `GitHub batch sync complete: ${result.synced} synced${result.failed > 0 ? `, ${result.failed} failed` : ''}.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Batch GitHub sync failed.');
    } finally {
      setIsSyncingAll(false);
    }
  };

  const handlePublishManifest = async () => {
    setIsPublishing(true);
    setErrorMsg(null);
    try {
      const res = await publishCompanionManifest(baseUrl, portalToken);
      void syncManifest();
      showSuccess(`Manifest published (${res.asset_count} assets) to ${res.disk} disk.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to publish manifest.');
    } finally {
      setIsPublishing(false);
    }
  };

  const handleOpenPreview = async () => {
    setIsPreviewOpen(true);
    setIsLoadingPreview(true);
    setCopiedJson(false);
    try {
      const manifest = await previewCompanionManifest(baseUrl, portalToken);
      setPreviewJson(JSON.stringify(manifest, null, 2));
    } catch (err) {
      setPreviewJson(
        `// Error loading manifest preview:\n// ${err instanceof Error ? err.message : 'Unknown error'}`
      );
    } finally {
      setIsLoadingPreview(false);
    }
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(previewJson);
      setCopiedJson(true);
      window.setTimeout(() => setCopiedJson(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleFetchGitHubPreview = async () => {
    if (!form.github_repo.trim()) {
      setFormError('Enter a GitHub repository (owner/repo) first.');
      return;
    }
    setIsFetchingGitHub(true);
    setFormError(null);
    try {
      const prefixes = form.github_path_prefixes_text
        .split('\n')
        .map((p) => p.trim())
        .filter(Boolean);
      const data = await fetchGitHubTreePreview(
        baseUrl,
        {
          github_repo: form.github_repo.trim(),
          github_branch: form.github_branch.trim() || 'main',
          github_path_prefixes: prefixes,
        },
        portalToken
      );
      setForm((prev) => ({
        ...prev,
        sha256: data.sha256,
        file_count: String(data.file_count),
        file_size_bytes: String(data.file_size_bytes),
        download_url: data.download_url,
      }));
      showSuccess(
        `Fetched GitHub tree: ${data.file_count} files (${(data.file_size_bytes / (1024 * 1024)).toFixed(2)} MB).`
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to fetch from GitHub.');
    } finally {
      setIsFetchingGitHub(false);
    }
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!form.name.trim() || !form.slug.trim()) {
      setFormError('Name and Slug are required.');
      setFormTab('general');
      return;
    }
    if (!form.short_description.trim() || !form.description.trim()) {
      setFormError('Short description and full description are required.');
      setFormTab('general');
      return;
    }

    const prefixes = form.github_path_prefixes_text
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const tags = form.tags_text
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const changelog = form.changelog_text
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    const payload: CompanionAssetPayload = {
      name: form.name.trim(),
      slug: form.slug.trim(),
      short_description: form.short_description.trim(),
      description: form.description.trim(),
      category: form.category,
      is_external: form.is_external,
      external_url: form.is_external ? form.external_url.trim() || null : null,
      detection_path: form.is_external ? form.detection_path.trim() || null : null,
      aircraft: form.aircraft.trim() || null,
      squadron: form.squadron.trim() || null,
      version: form.version.trim() || '1.0.0',
      required_tier: form.required_tier,
      requirement_level: form.requirement_level,
      target_folder: form.is_external ? null : form.target_folder.trim() || null,
      install_folder_name: form.is_external ? null : form.install_folder_name.trim() || null,
      source_type: form.is_external ? 'external' : form.source_type,
      github_repo:
        !form.is_external && form.source_type === 'github' ? form.github_repo.trim() || null : null,
      github_branch:
        !form.is_external && form.source_type === 'github'
          ? form.github_branch.trim() || 'main'
          : null,
      github_path_prefixes: !form.is_external && form.source_type === 'github' ? prefixes : [],
      download_url: form.download_url.trim() || null,
      sha256: form.sha256.trim(),
      file_size_bytes: Math.max(0, Number.parseInt(form.file_size_bytes, 10) || 0),
      file_count: Math.max(0, Number.parseInt(form.file_count, 10) || 0),
      thumbnail_url: form.thumbnail_url.trim() || null,
      author: form.author.trim() || 'GTFO S-4 Logistics',
      tags,
      changelog,
      featured: form.featured,
      is_published: form.is_published,
      sort_order: Math.max(0, Number.parseInt(form.sort_order, 10) || 0),
    };

    setIsSavingForm(true);
    try {
      if (editingAsset) {
        const updated = await updateAdminCompanionAsset(
          baseUrl,
          editingAsset.id,
          payload,
          portalToken
        );
        setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
        showSuccess(`Saved changes to "${updated.name}".`);
      } else {
        const created = await createAdminCompanionAsset(baseUrl, payload, portalToken);
        setItems((prev) => [...prev, created]);
        showSuccess(`Created "${created.name}".`);
      }
      setIsFormOpen(false);
      void syncManifest();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save companion asset.');
    } finally {
      setIsSavingForm(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingSettings(true);
    setErrorMsg(null);
    try {
      const updated = await updateAdminCompanionSettings(baseUrl, settingsForm, portalToken);
      setManifestSettings(updated);
      setIsSettingsOpen(false);
      void syncManifest();
      showSuccess('Manifest settings & announcement updated.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await deleteAdminCompanionAsset(baseUrl, deleteTarget.id, portalToken);
      setItems((prev) => prev.filter((it) => it.id !== deleteTarget.id));
      showSuccess(`Deleted "${deleteTarget.name}".`);
      setDeleteTarget(null);
      void syncManifest();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete asset.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-4 w-full">
      <PageHeader
        breadcrumbs={[
          { label: 'S5 - Administration' },
          { label: 'Super Admin Dashboard' },
          { label: 'Companion Assets' },
        ]}
        title="Companion Assets"
        subtitle="Manage Mods, Liveries, requirement levels, GitHub sync, and manifest publishing."
        badges={
          <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
            Manifest {manifestSettings.manifest_version}
          </span>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void loadData(true)}
              disabled={isRefreshing}
              className="px-3 py-1.5 rounded-lg border border-stone-700 bg-stone-900 hover:bg-stone-800 text-stone-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <ArrowsClockwise className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={() => {
                setSettingsForm(manifestSettings);
                setIsSettingsOpen(true);
              }}
              className="px-3 py-1.5 rounded-lg border border-stone-700 bg-stone-900 hover:bg-stone-800 text-stone-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <GearSix className="w-3.5 h-3.5" />
              Settings
            </button>
            <button
              type="button"
              onClick={() => void handleOpenPreview()}
              className="px-3 py-1.5 rounded-lg border border-stone-700 bg-stone-900 hover:bg-stone-800 text-stone-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <Code className="w-3.5 h-3.5" />
              Preview JSON
            </button>
            <button
              type="button"
              onClick={() => void handleSyncAllGitHub()}
              disabled={isSyncingAll}
              className="px-3 py-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isSyncingAll ? (
                <CircleNotch className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ArrowsClockwise className="w-3.5 h-3.5" />
              )}
              Sync All GitHub
            </button>
            <button
              type="button"
              onClick={() => void handlePublishManifest()}
              disabled={isPublishing}
              className="px-3 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isPublishing ? (
                <CircleNotch className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <CloudArrowUp className="w-3.5 h-3.5" />
              )}
              Publish Manifest
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" weight="bold" />
              New Asset
            </button>
          </div>
        }
      />

      {subNav}

      {/* Feedback Banners */}
      {statusMsg && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" weight="fill" />
          <span>{statusMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-950/30 px-4 py-2.5 text-xs text-rose-200 flex items-center gap-2">
          <Warning className="w-4 h-4 text-rose-400 shrink-0" weight="fill" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Summary Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-stone-800 bg-stone-900/70 p-3.5">
          <div className="text-[10px] uppercase tracking-wider text-stone-400 font-semibold">
            Total Packages
          </div>
          <div className="text-xl font-bold text-stone-100 mt-1">{stats.total}</div>
        </div>
        <div className="rounded-xl border border-rose-500/25 bg-rose-950/15 p-3.5">
          <div className="text-[10px] uppercase tracking-wider text-rose-300 font-semibold">
            Required (All)
          </div>
          <div className="text-xl font-bold text-rose-200 mt-1">{stats.requiredAll}</div>
        </div>
        <div className="rounded-xl border border-amber-500/25 bg-amber-950/15 p-3.5">
          <div className="text-[10px] uppercase tracking-wider text-amber-300 font-semibold">
            Required (CORE)
          </div>
          <div className="text-xl font-bold text-amber-200 mt-1">{stats.requiredCore}</div>
        </div>
        <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/15 p-3.5">
          <div className="text-[10px] uppercase tracking-wider text-emerald-300 font-semibold">
            Published Live
          </div>
          <div className="text-xl font-bold text-emerald-200 mt-1">{stats.published}</div>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-stone-800 bg-stone-900/70 p-3 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <MagnifyingGlass className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search name, slug, airframe, squadron, or repo..."
            className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60"
        >
          <option value="all">All Categories</option>
          {options.categories.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <select
          value={requirementFilter}
          onChange={(e) => setRequirementFilter(e.target.value)}
          className="px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60"
        >
          <option value="all">All Requirements</option>
          <option value="required_all">Mandatory (All)</option>
          <option value="required_core">Mandatory (CORE)</option>
          <option value="optional">Optional</option>
        </select>

        <select
          value={publishedFilter}
          onChange={(e) => setPublishedFilter(e.target.value as 'all' | 'published' | 'hidden')}
          className="px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60"
        >
          <option value="all">All States</option>
          <option value="published">Published Only</option>
          <option value="hidden">Unpublished Only</option>
        </select>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-stone-800 bg-stone-900/70 overflow-hidden">
        {isLoading ? (
          <div className="p-12 flex items-center justify-center gap-2 text-stone-400 text-sm">
            <CircleNotch className="w-5 h-5 animate-spin text-amber-400" />
            Loading companion assets...
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Package className="w-8 h-8 text-stone-600 mx-auto" />
            <p className="text-sm text-stone-300 font-medium">No companion assets found</p>
            <p className="text-xs text-stone-500">
              Adjust your filters or add a new mod or livery package.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-stone-800 bg-stone-950/60 text-[10px] uppercase tracking-wider text-stone-400">
                  <th className="py-2.5 px-4">Package</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Airframe / Squadron</th>
                  <th className="py-2.5 px-3">Version</th>
                  <th className="py-2.5 px-3">Requirement Level</th>
                  <th className="py-2.5 px-3">Source & Size</th>
                  <th className="py-2.5 px-3 text-center">Published</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-800/70 text-xs">
                {filteredItems.map((asset) => {
                  const isBusy = busyRowId === asset.id;
                  return (
                    <tr key={asset.id} className="hover:bg-stone-800/35 transition-colors">
                      <td className="py-2.5 px-4 min-w-[220px]">
                        <div className="flex items-center gap-2.5">
                          {asset.thumbnail_cdn_url ? (
                            <img
                              src={asset.thumbnail_cdn_url}
                              alt=""
                              className="w-8 h-8 rounded-lg object-cover border border-stone-700 shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-lg bg-stone-800 border border-stone-700 flex items-center justify-center shrink-0">
                              <Package className="w-4 h-4 text-stone-400" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="font-semibold text-stone-100 truncate">
                              {asset.name}
                            </div>
                            <div className="text-[11px] font-mono text-stone-500 truncate">
                              {asset.slug}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold border capitalize ${categoryBadgeClass(asset.category)}`}
                        >
                          {asset.is_external ? 'Tool' : asset.category}
                        </span>
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="space-y-0.5">
                          <div className="text-stone-200">{asset.aircraft || '—'}</div>
                          {asset.squadron && (
                            <div className="text-[10px] text-amber-300/90">{asset.squadron}</div>
                          )}
                        </div>
                      </td>

                      <td className="py-2.5 px-3 font-mono text-stone-300 whitespace-nowrap">
                        {asset.version}
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <select
                          aria-label={`Requirement level for ${asset.name}`}
                          value={asset.requirement_level}
                          disabled={isBusy}
                          onChange={(e) =>
                            void handleQuickRequirementChange(
                              asset,
                              e.target.value as CompanionAssetRequirement
                            )
                          }
                          className={`px-2 py-1 rounded-lg text-[11px] font-semibold border focus:outline-none cursor-pointer disabled:opacity-50 ${requirementBadgeClass(asset.requirement_level)}`}
                        >
                          <option value="required_all" className="bg-stone-950 text-rose-300">
                            Required (All)
                          </option>
                          <option value="required_core" className="bg-stone-950 text-amber-300">
                            Required (CORE)
                          </option>
                          <option value="optional" className="bg-stone-950 text-stone-300">
                            Optional
                          </option>
                        </select>
                      </td>

                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {asset.is_external ? (
                          <span className="text-violet-300 text-[11px]">External Installer</span>
                        ) : (
                          <div>
                            <div className="text-stone-200 capitalize">
                              {asset.source_type === 'github' ? 'GitHub Tree' : 'ZIP Archive'}
                            </div>
                            <div className="text-[10px] text-stone-500">
                              {asset.file_count} files · {asset.formatted_file_size}
                            </div>
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleTogglePublished(asset)}
                          title={asset.is_published ? 'Unpublish asset' : 'Publish asset'}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer disabled:opacity-50 ${
                            asset.is_published
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25'
                              : 'bg-stone-800 text-stone-400 border-stone-700 hover:bg-stone-700'
                          }`}
                        >
                          {asset.is_published ? (
                            <>
                              <Eye className="w-3.5 h-3.5" /> Live
                            </>
                          ) : (
                            <>
                              <EyeSlash className="w-3.5 h-3.5" /> Hidden
                            </>
                          )}
                        </button>
                      </td>

                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {!asset.is_external && asset.source_type === 'github' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleSyncSingleGitHub(asset)}
                              title="Sync metadata from GitHub"
                              className="p-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 cursor-pointer disabled:opacity-50"
                            >
                              <ArrowsClockwise
                                className={`w-3.5 h-3.5 ${isBusy ? 'animate-spin' : ''}`}
                              />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditModal(asset)}
                            title="Edit asset"
                            className="p-1.5 rounded-lg border border-stone-700 bg-stone-800 hover:bg-stone-700 text-stone-200 cursor-pointer"
                          >
                            <PencilSimple className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(asset)}
                            title="Delete asset"
                            className="p-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 cursor-pointer"
                          >
                            <Trash className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit Asset Modal */}
      {isFormOpen && (
        <FloatingModalWindow
          isOpen={isFormOpen}
          title={editingAsset ? `Edit Asset: ${editingAsset.name}` : 'New Companion Asset'}
          subtitle="Configure package metadata, DCS target paths, delivery source, and requirement level."
          icon={<Package className="w-4 h-4 text-amber-400" />}
          onClose={() => setIsFormOpen(false)}
          defaultWidth={760}
          defaultHeight={680}
        >
          <form onSubmit={(e) => void handleSaveForm(e)} className="flex flex-col h-full">
            {/* Modal Tabs */}
            <div className="flex items-center gap-1 border-b border-stone-800 px-4 pt-3 pb-2 shrink-0">
              {(
                [
                  ['general', 'General'],
                  ['delivery', 'Delivery & Paths'],
                  ['compliance', 'Requirements & Tier'],
                  ['media', 'Media & Changelog'],
                ] as Array<[FormTab, string]>
              ).map(([tabId, label]) => (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => setFormTab(tabId)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    formTab === tabId
                      ? 'bg-amber-500 text-stone-950'
                      : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {formError && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
                  {formError}
                </div>
              )}

              {formTab === 'general' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                      Package Name *
                    </label>
                    <input
                      type="text"
                      value={form.name}
                      onChange={(e) => {
                        const val = e.target.value;
                        setForm((prev) => ({
                          ...prev,
                          name: val,
                          slug: slugTouched ? prev.slug : slugify(val),
                        }));
                      }}
                      className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                      Slug / Package ID *
                    </label>
                    <input
                      type="text"
                      value={form.slug}
                      onChange={(e) => {
                        setSlugTouched(true);
                        setForm((prev) => ({ ...prev, slug: e.target.value }));
                      }}
                      className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs font-mono text-stone-100"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                      Category
                    </label>
                    <select
                      value={form.category}
                      onChange={(e) => {
                        const cat = e.target.value as CompanionAssetCategory;
                        setForm((prev) => ({
                          ...prev,
                          category: cat,
                          is_external: cat === 'tool' ? true : prev.is_external,
                          source_type: cat === 'tool' ? 'external' : prev.source_type,
                        }));
                      }}
                      className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
                    >
                      {options.categories.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                      Version *
                    </label>
                    <input
                      type="text"
                      value={form.version}
                      onChange={(e) => setForm((prev) => ({ ...prev, version: e.target.value }))}
                      className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs font-mono text-stone-100"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                      Aircraft Airframe
                    </label>
                    <select
                      value={form.aircraft}
                      onChange={(e) => {
                        const val = e.target.value;
                        setForm((prev) => ({
                          ...prev,
                          aircraft: val,
                          target_folder:
                            prev.category === 'livery' && val && !prev.target_folder
                              ? `Liveries/${val}`
                              : prev.target_folder,
                        }));
                      }}
                      className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
                    >
                      <option value="">— None / Agnostic —</option>
                      {options.airframes.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                      Squadron
                    </label>
                    <select
                      value={form.squadron}
                      onChange={(e) => setForm((prev) => ({ ...prev, squadron: e.target.value }))}
                      className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
                    >
                      <option value="">— None / Task Force Wide —</option>
                      {options.squadrons.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                      Author *
                    </label>
                    <input
                      type="text"
                      value={form.author}
                      onChange={(e) => setForm((prev) => ({ ...prev, author: e.target.value }))}
                      className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
                      required
                    />
                  </div>

                  <label className="flex items-center gap-2 pt-5 text-xs text-stone-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.is_external}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          is_external: e.target.checked,
                          source_type: e.target.checked ? 'external' : 'github',
                        }))
                      }
                      className="rounded border-stone-600 accent-amber-500"
                    />
                    External Tool / Standalone Installer
                  </label>

                  {form.is_external && (
                    <>
                      <div>
                        <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                          External Download URL
                        </label>
                        <input
                          type="url"
                          value={form.external_url}
                          onChange={(e) =>
                            setForm((prev) => ({ ...prev, external_url: e.target.value }))
                          }
                          placeholder="https://github.com/..."
                          className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                          Detection Path (in Saved Games\DCS)
                        </label>
                        <input
                          type="text"
                          value={form.detection_path}
                          onChange={(e) =>
                            setForm((prev) => ({ ...prev, detection_path: e.target.value }))
                          }
                          placeholder="Scripts\Hooks\DCS-SRS-Hook.lua"
                          className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs font-mono text-stone-100"
                        />
                      </div>
                    </>
                  )}

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                      Short Description *
                    </label>
                    <input
                      type="text"
                      maxLength={255}
                      value={form.short_description}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, short_description: e.target.value }))
                      }
                      className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
                      required
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                      Full Description / Readme (Markdown) *
                    </label>
                    <textarea
                      rows={5}
                      value={form.description}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, description: e.target.value }))
                      }
                      className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100 font-mono"
                      required
                    />
                  </div>
                </div>
              )}

              {formTab === 'delivery' && (
                <div className="space-y-4">
                  {form.is_external ? (
                    <div className="rounded-lg border border-stone-800 bg-stone-950/60 p-4 text-xs text-stone-400">
                      This asset is marked as an External Tool. Configure its download URL and
                      detection path in the General tab.
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                            Target Folder (relative to Saved Games\DCS)
                          </label>
                          <input
                            type="text"
                            value={form.target_folder}
                            onChange={(e) =>
                              setForm((prev) => ({ ...prev, target_folder: e.target.value }))
                            }
                            placeholder="Liveries/F-16C_50 or Mods/tech"
                            className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs font-mono text-stone-100"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                            Install Folder Name
                          </label>
                          <input
                            type="text"
                            value={form.install_folder_name}
                            onChange={(e) =>
                              setForm((prev) => ({ ...prev, install_folder_name: e.target.value }))
                            }
                            placeholder="507thFS"
                            className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs font-mono text-stone-100"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                          Source Engine
                        </label>
                        <select
                          value={form.source_type}
                          onChange={(e) =>
                            setForm((prev) => ({
                              ...prev,
                              source_type: e.target.value as CompanionAssetSourceType,
                            }))
                          }
                          className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
                        >
                          <option value="github">GitHub Repository Differential Sync</option>
                          <option value="zip">Direct ZIP URL</option>
                        </select>
                      </div>

                      {form.source_type === 'github' ? (
                        <div className="space-y-3 rounded-xl border border-stone-800 bg-stone-950/50 p-3.5">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div className="sm:col-span-2">
                              <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                                GitHub Repository
                              </label>
                              <input
                                type="text"
                                value={form.github_repo}
                                onChange={(e) =>
                                  setForm((prev) => ({ ...prev, github_repo: e.target.value }))
                                }
                                placeholder="pschilly/gtfo-liveries"
                                className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs font-mono text-stone-100"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                                Branch
                              </label>
                              <input
                                type="text"
                                value={form.github_branch}
                                onChange={(e) =>
                                  setForm((prev) => ({ ...prev, github_branch: e.target.value }))
                                }
                                placeholder="main"
                                className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs font-mono text-stone-100"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                              GitHub Path Prefixes (one per line)
                            </label>
                            <textarea
                              rows={3}
                              value={form.github_path_prefixes_text}
                              onChange={(e) =>
                                setForm((prev) => ({
                                  ...prev,
                                  github_path_prefixes_text: e.target.value,
                                }))
                              }
                              placeholder="Liveries/F-16C_50/507thFS/"
                              className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs font-mono text-stone-100"
                            />
                          </div>

                          <button
                            type="button"
                            disabled={isFetchingGitHub}
                            onClick={() => void handleFetchGitHubPreview()}
                            className="px-3 py-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            {isFetchingGitHub ? (
                              <CircleNotch className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <ArrowsClockwise className="w-3.5 h-3.5" />
                            )}
                            Fetch Telemetry from GitHub
                          </button>
                        </div>
                      ) : (
                        <div>
                          <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                            Direct Download URL
                          </label>
                          <input
                            type="url"
                            value={form.download_url}
                            onChange={(e) =>
                              setForm((prev) => ({ ...prev, download_url: e.target.value }))
                            }
                            placeholder="https://cdn.globaltaskforceoverlord.org/packages/..."
                            className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs font-mono text-stone-100"
                          />
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="sm:col-span-3">
                          <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                            SHA-256 / Git Tree SHA
                          </label>
                          <input
                            type="text"
                            value={form.sha256}
                            onChange={(e) => setForm((prev) => ({ ...prev, sha256: e.target.value }))}
                            className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs font-mono text-stone-100"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                            File Count
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={form.file_count}
                            onChange={(e) =>
                              setForm((prev) => ({ ...prev, file_count: e.target.value }))
                            }
                            className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                            Size (Bytes)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={form.file_size_bytes}
                            onChange={(e) =>
                              setForm((prev) => ({ ...prev, file_size_bytes: e.target.value }))
                            }
                            className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
                          />
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}

              {formTab === 'compliance' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                      Requirement Level *
                    </label>
                    <select
                      value={form.requirement_level}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          requirement_level: e.target.value as CompanionAssetRequirement,
                        }))
                      }
                      className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
                    >
                      {options.requirement_levels.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                      Eligible Membership Tier *
                    </label>
                    <select
                      value={form.required_tier}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          required_tier: e.target.value as CompanionAssetTier,
                        }))
                      }
                      className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
                    >
                      {options.tiers.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                      Sort Order
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={form.sort_order}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, sort_order: e.target.value }))
                      }
                      className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
                    />
                  </div>

                  <div className="space-y-3 pt-1">
                    <label className="flex items-center gap-2 text-xs text-stone-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.is_published}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, is_published: e.target.checked }))
                        }
                        className="rounded border-stone-600 accent-emerald-500"
                      />
                      Published in Live Manifest
                    </label>
                    <label className="flex items-center gap-2 text-xs text-stone-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.featured}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, featured: e.target.checked }))
                        }
                        className="rounded border-stone-600 accent-amber-500"
                      />
                      Feature on Companion Dashboard
                    </label>
                  </div>
                </div>
              )}

              {formTab === 'media' && (
                <div className="space-y-3.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                      Thumbnail Image URL
                    </label>
                    <input
                      type="text"
                      value={form.thumbnail_url}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, thumbnail_url: e.target.value }))
                      }
                      placeholder="https://cdn.globaltaskforceoverlord.org/..."
                      className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                      Tags (comma-separated)
                    </label>
                    <input
                      type="text"
                      value={form.tags_text}
                      onChange={(e) => setForm((prev) => ({ ...prev, tags_text: e.target.value }))}
                      placeholder="F-16C, 507th FS, SEAD"
                      className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                      Changelog Entries (one per line)
                    </label>
                    <textarea
                      rows={5}
                      value={form.changelog_text}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, changelog_text: e.target.value }))
                      }
                      placeholder="Added new low-vis tail markings"
                      className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="border-t border-stone-800 px-4 py-3 flex items-center justify-end gap-2 shrink-0 bg-stone-950/60">
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-stone-700 text-xs text-stone-300 hover:bg-stone-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingForm}
                className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isSavingForm && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
                {editingAsset ? 'Save Changes' : 'Create Asset'}
              </button>
            </div>
          </form>
        </FloatingModalWindow>
      )}

      {/* Manifest Settings Modal */}
      {isSettingsOpen && (
        <FloatingModalWindow
          isOpen={isSettingsOpen}
          title="Manifest Settings & Announcement"
          subtitle="Control manifest version and companion client alert banners."
          icon={<ShieldCheck className="w-4 h-4 text-amber-400" />}
          onClose={() => setIsSettingsOpen(false)}
          defaultWidth={520}
          defaultHeight={500}
        >
          <form onSubmit={(e) => void handleSaveSettings(e)} className="p-4 space-y-3.5">
            <div>
              <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                Manifest Version *
              </label>
              <input
                type="text"
                value={settingsForm.manifest_version}
                onChange={(e) =>
                  setSettingsForm((prev) => ({ ...prev, manifest_version: e.target.value }))
                }
                className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs font-mono text-stone-100"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                  Announcement ID *
                </label>
                <input
                  type="text"
                  value={settingsForm.announcement_id}
                  onChange={(e) =>
                    setSettingsForm((prev) => ({ ...prev, announcement_id: e.target.value }))
                  }
                  className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs font-mono text-stone-100"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                  Severity
                </label>
                <select
                  value={settingsForm.announcement_type}
                  onChange={(e) =>
                    setSettingsForm((prev) => ({
                      ...prev,
                      announcement_type: e.target.value as CompanionAnnouncementType,
                    }))
                  }
                  className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
                >
                  {options.announcement_types.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                Announcement Title
              </label>
              <input
                type="text"
                value={settingsForm.announcement_title || ''}
                onChange={(e) =>
                  setSettingsForm((prev) => ({ ...prev, announcement_title: e.target.value }))
                }
                placeholder="Spring Campaign Mandatory Liveries"
                className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-stone-300 mb-1">
                Announcement Message
              </label>
              <textarea
                rows={3}
                value={settingsForm.announcement_message || ''}
                onChange={(e) =>
                  setSettingsForm((prev) => ({ ...prev, announcement_message: e.target.value }))
                }
                className="w-full px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-stone-200 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={settingsForm.announcement_enabled}
                onChange={(e) =>
                  setSettingsForm((prev) => ({ ...prev, announcement_enabled: e.target.checked }))
                }
                className="rounded border-stone-600 accent-amber-500"
              />
              Show Announcement in Companion Desktop Client
            </label>

            <div className="pt-3 border-t border-stone-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsSettingsOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-stone-700 text-xs text-stone-300 hover:bg-stone-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingSettings}
                className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isSavingSettings && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
                Save Settings
              </button>
            </div>
          </form>
        </FloatingModalWindow>
      )}

      {/* JSON Preview Modal */}
      {isPreviewOpen && (
        <FloatingModalWindow
          isOpen={isPreviewOpen}
          title="Live Manifest JSON Preview"
          subtitle="Payload returned by GET /api/v1/companion/manifest"
          icon={<Code className="w-4 h-4 text-amber-400" />}
          onClose={() => setIsPreviewOpen(false)}
          defaultWidth={700}
          defaultHeight={560}
        >
          <div className="flex flex-col h-full p-4 gap-3">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => void handleCopyJson()}
                className="px-3 py-1.5 rounded-lg border border-stone-700 bg-stone-800 hover:bg-stone-700 text-xs text-stone-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedJson ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" /> Copy JSON
                  </>
                )}
              </button>
            </div>
            {isLoadingPreview ? (
              <div className="flex-1 flex items-center justify-center text-stone-400 text-xs gap-2">
                <CircleNotch className="w-4 h-4 animate-spin text-amber-400" />
                Loading manifest preview...
              </div>
            ) : (
              <pre className="flex-1 overflow-auto rounded-lg bg-stone-950 border border-stone-800 p-3 text-[11px] font-mono text-stone-200">
                {previewJson}
              </pre>
            )}
          </div>
        </FloatingModalWindow>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <FloatingModalWindow
          isOpen={Boolean(deleteTarget)}
          title="Delete Companion Asset"
          icon={<Trash className="w-4 h-4 text-rose-400" />}
          onClose={() => setDeleteTarget(null)}
          defaultWidth={440}
          defaultHeight={220}
        >
          <div className="p-4 space-y-4">
            <p className="text-xs text-stone-300">
              Are you sure you want to delete{' '}
              <span className="font-semibold text-stone-100">{deleteTarget.name}</span> (
              <span className="font-mono text-stone-400">{deleteTarget.slug}</span>)? This removes
              it from the live manifest.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3 py-1.5 rounded-lg border border-stone-700 text-xs text-stone-300 hover:bg-stone-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isDeleting && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
                Delete Asset
              </button>
            </div>
          </div>
        </FloatingModalWindow>
      )}
    </div>
  );
};
