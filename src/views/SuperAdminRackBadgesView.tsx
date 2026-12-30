import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowsClockwise,
  CircleNotch,
  MagnifyingGlass,
  Medal,
  PencilSimple,
  Plus,
  ShieldCheck,
  Trash,
  UploadSimple,
  Warning,
} from '@phosphor-icons/react';
import { FloatingModalWindow } from '../components/FloatingModalWindow';
import { PageHeader } from '../components/PageHeader';
import { RIBBON_RACK_FELT_STYLE } from '../components/RibbonRack';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import { normalizePortalCdnUrl } from '../data/portalData';
import {
  AdminRackBadge,
  AdminRackBadgeOptions,
  AdminRackBadgePayload,
  createAdminRackBadge,
  deleteAdminRackBadge,
  fetchAdminRackBadges,
  RackBadgeCategory,
  RackBadgeRuleType,
  syncAdminRackBadges,
  syncAdminServiceStripes,
  updateAdminRackBadge,
} from '../services/superAdminService';

interface SuperAdminRackBadgesViewProps {
  subNav?: React.ReactNode;
}

const CATEGORY_LABELS: Record<RackBadgeCategory, string> = {
  service_stripe: 'Service Stripe',
  council: 'Council',
  special: 'Special / Other',
};

const CATEGORY_COLORS: Record<RackBadgeCategory, string> = {
  service_stripe: 'bg-amber-500/15 border-amber-500/35 text-amber-300',
  council: 'bg-sky-500/15 border-sky-500/35 text-sky-300',
  special: 'bg-purple-500/15 border-purple-500/35 text-purple-300',
};

const RULE_LABELS: Record<RackBadgeRuleType, string> = {
  time_served: 'Time Served (Months)',
  council: 'Council Member (Auto)',
  position_tag: 'Admin Position Tag',
  role: 'Role Match',
  manual: 'Manual Assignment',
};

function describeRule(badge: AdminRackBadge): string {
  switch (badge.rule_type) {
    case 'time_served': {
      const m = badge.min_months ?? 0;
      if (m >= 12 && m % 12 === 0) {
        const yrs = m / 12;
        return `>= ${yrs} ${yrs === 1 ? 'year' : 'years'} (${m} mo)`;
      }
      return `>= ${m} ${m === 1 ? 'month' : 'months'}`;
    }
    case 'council':
      return 'Automatic: Council Member';
    case 'position_tag':
      return badge.rule_value ? `Tag: ${badge.rule_value}` : 'Position tag (unset)';
    case 'role':
      return badge.rule_value ? `Role: ${badge.rule_value}` : 'Role (unset)';
    case 'manual':
      return `Manual (${badge.assigned_users_count} ${badge.assigned_users_count === 1 ? 'member' : 'members'})`;
    default:
      return badge.rule_type;
  }
}

export const SuperAdminRackBadgesView: React.FC<SuperAdminRackBadgesViewProps> = ({ subNav }) => {
  const { settings, userSession, syncMemberPortal, refreshTaskforceData } = useApp();
  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;

  const [items, setItems] = useState<AdminRackBadge[]>([]);
  const [options, setOptions] = useState<AdminRackBadgeOptions>({
    categories: ['service_stripe', 'council', 'special'],
    rule_types: ['time_served', 'council', 'position_tag', 'role', 'manual'],
    position_tags: [],
    roles: [],
    members: [],
  });
  const [categoryFilter, setCategoryFilter] = useState<'all' | RackBadgeCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isSyncingRackBadges, setIsSyncingRackBadges] = useState(false);
  const [syncMessage, setSyncMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBadge, setEditingBadge] = useState<AdminRackBadge | null>(null);
  const [formName, setFormName] = useState('');
  const [formSlug, setFormSlug] = useState('');
  const [formCategory, setFormCategory] = useState<RackBadgeCategory>('council');
  const [formRuleType, setFormRuleType] = useState<RackBadgeRuleType>('council');
  const [formMinMonths, setFormMinMonths] = useState('6');
  const [formRuleValue, setFormRuleValue] = useState('');
  const [formSortOrder, setFormSortOrder] = useState('20');
  const [formIsActive, setFormIsActive] = useState(true);
  const [formAssignedUserIds, setFormAssignedUserIds] = useState<number[]>([]);
  const [memberSearch, setMemberSearch] = useState('');
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const loadBadges = useCallback(
    async (silent = false) => {
      if (silent) setIsRefreshing(true);
      else setIsLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetchAdminRackBadges(baseUrl, userSession?.accessToken);
        setItems(res.items || []);
        if (res.options) {
          setOptions(res.options);
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load rack badges.');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [baseUrl, userSession?.accessToken]
  );

  useEffect(() => {
    void loadBadges();
  }, [loadBadges]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.slug.toLowerCase().includes(q) ||
        describeRule(item).toLowerCase().includes(q)
      );
    });
  }, [items, categoryFilter, searchQuery]);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return options.members;
    return options.members.filter((m) => m.name.toLowerCase().includes(q));
  }, [options.members, memberSearch]);

  const openCreateModal = () => {
    setEditingBadge(null);
    setFormName('');
    setFormSlug('');
    setFormCategory('council');
    setFormRuleType('council');
    setFormMinMonths('6');
    setFormRuleValue('');
    setFormSortOrder('20');
    setFormIsActive(true);
    setFormAssignedUserIds([]);
    setMemberSearch('');
    setImagePreviewUrl(null);
    setImageDataUrl(null);
    setRemoveImage(false);
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (badge: AdminRackBadge) => {
    setEditingBadge(badge);
    setFormName(badge.name);
    setFormSlug(badge.slug);
    setFormCategory(badge.category);
    setFormRuleType(badge.rule_type);
    setFormMinMonths(badge.min_months !== null ? String(badge.min_months) : '6');
    setFormRuleValue(badge.rule_value || '');
    setFormSortOrder(String(badge.sort_order ?? 0));
    setFormIsActive(Boolean(badge.is_active));
    setFormAssignedUserIds(badge.assigned_user_ids || []);
    setMemberSearch('');
    setImagePreviewUrl(badge.image_url ? normalizePortalCdnUrl(badge.image_url, '') : null);
    setImageDataUrl(null);
    setRemoveImage(false);
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleImagePick = (file: File | undefined) => {
    if (!file) return;
    setFormError(null);
    if (file.size > 8 * 1024 * 1024) {
      setFormError('Badge image must be 8 MB or smaller.');
      return;
    }
    const allowed = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    if (file.type && !allowed.includes(file.type.toLowerCase())) {
      setFormError('Badge image must be a PNG, JPG, or WEBP image.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : null;
      if (result) {
        setImageDataUrl(result);
        setImagePreviewUrl(result);
        setRemoveImage(false);
      }
    };
    reader.onerror = () => setFormError('Unable to read selected image file.');
    reader.readAsDataURL(file);
  };

  const toggleMember = (userId: number) => {
    setFormAssignedUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    if (!formName.trim()) {
      setFormError('Badge name is required.');
      return;
    }

    const payload: AdminRackBadgePayload = {
      name: formName.trim(),
      slug: formSlug.trim() || null,
      category: formCategory,
      rule_type: formRuleType,
      min_months: formRuleType === 'time_served' ? Math.max(0, Number(formMinMonths) || 0) : null,
      rule_value:
        formRuleType === 'position_tag' || formRuleType === 'role'
          ? formRuleValue.trim() || null
          : null,
      sort_order: Math.max(0, Math.floor(Number(formSortOrder) || 0)),
      is_active: formIsActive,
      ...(formRuleType === 'manual' ? { assigned_user_ids: formAssignedUserIds } : {}),
      ...(imageDataUrl ? { image_data_url: imageDataUrl } : {}),
      ...(editingBadge && removeImage && !imageDataUrl ? { remove_image: true } : {}),
    };

    setIsSaving(true);
    setFormError(null);
    try {
      if (editingBadge) {
        await updateAdminRackBadge(baseUrl, editingBadge.id, payload, userSession?.accessToken);
      } else {
        await createAdminRackBadge(baseUrl, payload, userSession?.accessToken);
      }
      setIsModalOpen(false);
      await loadBadges(true);
      void syncMemberPortal();
      void refreshTaskforceData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save rack badge.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (badge: AdminRackBadge) => {
    if (!window.confirm(`Delete rack badge "${badge.name}"? This cannot be undone.`)) {
      return;
    }
    try {
      await deleteAdminRackBadge(baseUrl, badge.id, userSession?.accessToken);
      await loadBadges(true);
      void syncMemberPortal();
      void refreshTaskforceData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete rack badge.');
    }
  };

  const handleSyncServiceStripes = async () => {
    if (isSyncing || isSyncingRackBadges) return;
    setIsSyncing(true);
    setSyncMessage(null);
    try {
      const res = await syncAdminServiceStripes(baseUrl, false, userSession?.accessToken);
      setItems(res.items || []);
      setSyncMessage({
        ok: Boolean(res.success),
        text: res.success
          ? 'Service stripes synced from storage/app/public/service-stripes.'
          : res.output || 'Service stripe sync returned an error.',
      });
      void syncMemberPortal();
      void refreshTaskforceData();
    } catch (err) {
      setSyncMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Service stripe sync failed.',
      });
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSyncRackBadges = async () => {
    if (isSyncing || isSyncingRackBadges) return;
    setIsSyncingRackBadges(true);
    setSyncMessage(null);
    try {
      const res = await syncAdminRackBadges(baseUrl, false, userSession?.accessToken);
      setItems(res.items || []);
      setSyncMessage({
        ok: Boolean(res.success),
        text: res.success
          ? 'Rack badges synced from storage/app/public/rack-badges.'
          : res.output || 'Rack badge sync returned an error.',
      });
      void syncMemberPortal();
      void refreshTaskforceData();
    } catch (err) {
      setSyncMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Rack badge sync failed.',
      });
    } finally {
      setIsSyncingRackBadges(false);
    }
  };

  const counts = useMemo(
    () => ({
      all: items.length,
      service_stripe: items.filter((i) => i.category === 'service_stripe').length,
      council: items.filter((i) => i.category === 'council').length,
      special: items.filter((i) => i.category === 'special').length,
    }),
    [items]
  );

  return (
    <div className="space-y-6 pb-8 w-full max-w-[2400px] mx-auto">
      <PageHeader
        ariaLabel="Rack Badges breadcrumb"
        breadcrumbs={[
          { label: 'S5 - Administration', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
          { label: 'Rack Badges', icon: <Medal className="w-3.5 h-3.5" />, badge: items.length },
        ]}
        title="Rack Badges & Service Stripes"
        subtitle="Manage time-served service stripes, Council insignia, Founder badges, and custom ribbon rack badges (Council/Founder appear beside support badges with Founder taking precedence; service stripes appear centered at the bottom)."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleSyncServiceStripes()}
              disabled={isSyncing || isSyncingRackBadges}
              className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <ArrowsClockwise className={`w-3.5 h-3.5 text-amber-400 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>Sync Service Stripes</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSyncRackBadges()}
              disabled={isSyncing || isSyncingRackBadges}
              className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <ArrowsClockwise className={`w-3.5 h-3.5 text-amber-400 ${isSyncingRackBadges ? 'animate-spin' : ''}`} />
              <span>Sync Rack Badges</span>
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="h-10 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shadow-lg shadow-amber-500/15"
            >
              <Plus className="w-3.5 h-3.5" weight="bold" />
              <span>New Badge</span>
            </button>
          </div>
        }
      />

      {subNav}

      {syncMessage && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            syncMessage.ok
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              : 'bg-red-500/10 border-red-500/30 text-red-200'
          }`}
        >
          <span>{syncMessage.text}</span>
          <button
            type="button"
            onClick={() => setSyncMessage(null)}
            className="text-[11px] opacity-75 hover:opacity-100 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200 flex items-center gap-2">
          <Warning className="w-4 h-4 text-red-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-stone-950 border border-stone-800 text-xs">
          {(
            [
              { id: 'all', label: `All (${counts.all})` },
              { id: 'service_stripe', label: `Service Stripes (${counts.service_stripe})` },
              { id: 'council', label: `Council (${counts.council})` },
              { id: 'special', label: `Special / Other (${counts.special})` },
            ] as const
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setCategoryFilter(pill.id)}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                categoryFilter === pill.id
                  ? 'bg-amber-500 text-stone-950 font-bold'
                  : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <MagnifyingGlass className="w-3.5 h-3.5 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search badges..."
              className="h-9 pl-8 pr-3 w-56 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/50"
            />
          </div>
          <button
            type="button"
            onClick={() => void loadBadges(true)}
            disabled={isRefreshing}
            className="h-9 px-3 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-300 text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            title="Refresh"
          >
            <ArrowsClockwise className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Badge Grid */}
      {isLoading ? (
        <div className="p-12 rounded-2xl bg-stone-900/80 border border-stone-800 flex items-center justify-center gap-2 text-xs text-stone-400">
          <CircleNotch className="w-4 h-4 animate-spin text-amber-400" />
          <span>Loading rack badges...</span>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="p-12 rounded-2xl bg-stone-900/80 border border-dashed border-stone-800 text-center space-y-2">
          <Medal className="w-8 h-8 text-stone-600 mx-auto" />
          <p className="text-sm font-semibold text-stone-300">No rack badges found</p>
          <p className="text-xs text-stone-500">
            Click &ldquo;Sync Service Stripes&rdquo; to import the enlistment stripes or &ldquo;New Badge&rdquo; to add a Council, Founder, or custom badge.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredItems.map((badge) => {
            const imgUrl = badge.image_url ? normalizePortalCdnUrl(badge.image_url, '') : null;
            return (
              <div
                key={badge.id}
                className="rounded-2xl bg-stone-900/90 border border-stone-800 overflow-hidden flex flex-col shadow-lg"
              >
                <div
                  className="h-28 p-4 border-b border-stone-800/90 shadow-[inset_0_2px_16px_rgba(0,0,0,0.65)] flex items-center justify-center"
                  style={RIBBON_RACK_FELT_STYLE}
                >
                  {imgUrl ? (
                    <img
                      src={imgUrl}
                      alt={badge.name}
                      className="max-h-20 max-w-full object-contain filter drop-shadow"
                    />
                  ) : (
                    <span className="text-xs text-stone-500">No Artwork</span>
                  )}
                </div>

                <div className="p-4 flex-1 flex flex-col gap-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-stone-100 truncate">{badge.name}</h3>
                      <p className="text-[11px] font-mono text-stone-500 truncate">{badge.slug}</p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase tracking-wider shrink-0 ${
                        CATEGORY_COLORS[badge.category] || CATEGORY_COLORS.special
                      }`}
                    >
                      {CATEGORY_LABELS[badge.category] || badge.category}
                    </span>
                  </div>

                  <div className="text-xs text-stone-300 bg-stone-950/70 border border-stone-800/80 rounded-lg px-2.5 py-1.5">
                    {describeRule(badge)}
                  </div>

                  <div className="mt-auto pt-2 border-t border-stone-800/60 flex items-center justify-between text-[11px]">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-1.5 py-0.5 rounded font-semibold ${
                          badge.is_active
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-stone-800 text-stone-400'
                        }`}
                      >
                        {badge.is_active ? 'Active' : 'Disabled'}
                      </span>
                      <span className="text-stone-500 font-mono">Order: {badge.sort_order}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(badge)}
                        className="p-1.5 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-amber-300 cursor-pointer"
                        title="Edit badge"
                      >
                        <PencilSimple className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(badge)}
                        className="p-1.5 rounded-lg bg-stone-950 hover:bg-red-500/20 border border-stone-800 text-stone-400 hover:text-red-300 cursor-pointer"
                        title="Delete badge"
                      >
                        <Trash className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      <FloatingModalWindow
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleSubmit}
        closeDisabled={isSaving}
        defaultWidth={700}
        defaultHeight={680}
        minWidth={480}
        minHeight={420}
        title={editingBadge ? `Edit Rack Badge — ${editingBadge.name}` : 'Create Rack Badge'}
        subtitle="Configure artwork, category, and automatic or manual award rule"
        icon={
          <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400">
            <Medal className="w-5 h-5" weight="duotone" />
          </div>
        }
      >
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {formError && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
              {formError}
            </div>
          )}

          {/* Artwork */}
          <div className="p-3.5 rounded-2xl bg-stone-950/80 border border-stone-800 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-stone-200">Badge Artwork (PNG / JPG / WEBP)</span>
              <div className="flex items-center gap-1.5">
                <input
                  ref={imageInputRef}
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp"
                  onChange={(e) => {
                    handleImagePick(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-[11px] font-semibold text-amber-300 inline-flex items-center gap-1 cursor-pointer"
                >
                  <UploadSimple className="w-3 h-3" />
                  <span>{imagePreviewUrl ? 'Replace' : 'Upload'}</span>
                </button>
                {imagePreviewUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setImagePreviewUrl(null);
                      setImageDataUrl(null);
                      setRemoveImage(true);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-[11px] font-semibold text-red-300 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash className="w-3 h-3" />
                    <span>Remove</span>
                  </button>
                )}
              </div>
            </div>
            <div
              className="h-24 rounded-xl border border-stone-800/90 shadow-[inset_0_2px_16px_rgba(0,0,0,0.65)] flex items-center justify-center p-3"
              style={RIBBON_RACK_FELT_STYLE}
            >
              {imagePreviewUrl ? (
                <img
                  src={imagePreviewUrl}
                  alt="Badge preview"
                  className="max-h-full max-w-full object-contain filter drop-shadow"
                />
              ) : (
                <span className="text-xs text-stone-500">No artwork selected</span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                Name *
              </label>
              <input
                type="text"
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="e.g. Council Member"
                className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/50"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                Slug (optional)
              </label>
              <input
                type="text"
                value={formSlug}
                onChange={(e) => setFormSlug(e.target.value)}
                placeholder="auto-generated from name"
                className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono focus:outline-none focus:border-amber-500/50"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                Category *
              </label>
              <select
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value as RackBadgeCategory)}
                className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/50"
              >
                <option value="service_stripe">Service Stripe</option>
                <option value="council">Council</option>
                <option value="special">Special / Other</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                Award Rule *
              </label>
              <select
                value={formRuleType}
                onChange={(e) => setFormRuleType(e.target.value as RackBadgeRuleType)}
                className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/50"
              >
                {(Object.keys(RULE_LABELS) as RackBadgeRuleType[]).map((rt) => (
                  <option key={rt} value={rt}>
                    {RULE_LABELS[rt]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                Sort Order
              </label>
              <input
                type="number"
                min={0}
                value={formSortOrder}
                onChange={(e) => setFormSortOrder(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono focus:outline-none focus:border-amber-500/50"
              />
            </div>
          </div>

          {formRuleType === 'time_served' && (
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                Minimum Months Since Enlistment *
              </label>
              <input
                type="number"
                min={0}
                value={formMinMonths}
                onChange={(e) => setFormMinMonths(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono focus:outline-none focus:border-amber-500/50"
              />
              <p className="text-[11px] text-stone-500 mt-1">
                Only the single highest qualifying time-served stripe is shown on a member&apos;s rack (e.g. 6 = 6mo, 12 = 1yr, 24 = 2yr).
              </p>
            </div>
          )}

          {formRuleType === 'position_tag' && (
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                Admin Position Tag *
              </label>
              <select
                value={formRuleValue}
                onChange={(e) => setFormRuleValue(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/50"
              >
                <option value="">Select position tag...</option>
                {options.position_tags.map((tag) => (
                  <option key={tag} value={tag}>
                    {tag}
                  </option>
                ))}
              </select>
            </div>
          )}

          {formRuleType === 'role' && (
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                Role Name *
              </label>
              <select
                value={formRuleValue}
                onChange={(e) => setFormRuleValue(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/50"
              >
                <option value="">Select role...</option>
                {options.roles.map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
              </select>
            </div>
          )}

          {formRuleType === 'manual' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Assigned Members ({formAssignedUserIds.length})
                </label>
                <input
                  type="text"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Filter members..."
                  className="h-8 px-2.5 w-44 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/50"
                />
              </div>
              <div className="p-2.5 rounded-xl bg-stone-950/80 border border-stone-800 max-h-44 overflow-y-auto flex flex-wrap gap-1.5">
                {filteredMembers.map((m) => {
                  const selected = formAssignedUserIds.includes(m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => toggleMember(m.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                          : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200'
                      }`}
                    >
                      {m.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <label className="flex items-center gap-2 text-xs text-stone-200 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={formIsActive}
              onChange={(e) => setFormIsActive(e.target.checked)}
              className="rounded border-stone-700 bg-stone-900 text-amber-500"
            />
            <span>Active (visible on member ribbon racks)</span>
          </label>

          <div className="pt-3 border-t border-stone-800 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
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
              <span>{editingBadge ? 'Save Changes' : 'Create Badge'}</span>
            </button>
          </div>
        </div>
      </FloatingModalWindow>
    </div>
  );
};
