import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AirplaneTakeoff,
  AirplaneTilt,
  ArrowsClockwise,
  CircleNotch,
  Crosshair,
  Eye,
  EyeSlash,
  GlobeHemisphereWest,
  HardDrives,
  ListChecks,
  MagnifyingGlass,
  Medal,
  Package,
  PencilSimple,
  Plus,
  ShieldCheck,
  Trash,
  UploadSimple,
  Warning,
} from '@phosphor-icons/react';
import { FloatingModalWindow } from '../components/FloatingModalWindow';
import { SuperAdminAirbasesTab } from './SuperAdminAirbasesTab';
import { SuperAdminDcsUnitsTab } from './SuperAdminDcsUnitsTab';
import { PageHeader } from '../components/PageHeader';
import { MarkdownEditor } from '../components/MarkdownEditor';
import { htmlToSimpleMarkdown } from '../utils/markdown';
import { normalizePortalCdnUrl } from '../data/portalData';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import {
  AdminAirframe,
  AdminBotServerCandidate,
  AdminDcsServer,
  AdminRank,
  AdminResourceSlug,
  AdminSamSystem,
  AdminTasking,
  AdminTheatre,
  AdminWarehouseItem,
  createAdminRecord,
  deleteAdminRecord,
  fetchAdminList,
  updateAdminRecord,
} from '../services/superAdminService';
import { syncAllDcsUcids } from '../services/taskforceService';

interface SuperAdminManageViewProps {
  section: 'campaign_assets' | 'airframes' | 'ranks' | 'dcs_servers';
  subNav?: React.ReactNode;
}

type CampaignAssetSubTab =
  | 'sam-systems'
  | 'warehouse-items'
  | 'theatres'
  | 'airbases'
  | 'taskings'
  | 'dcs-units';

const SAM_GUIDANCE_FALLBACK = [
  'Radar Command Guidance',
  'Semi-Active Radar Homing',
  'Infrared',
  'Radar & Electro-Optical Guidance',
  'SACLOS Guidance',
  'Optical',
  'Track via Missile',
  'Radar Guided',
];

const SAM_TYPE_FALLBACK = [
  'Fixed Air Defence',
  'Mobile Air Defence',
  'Theatre Air Defence',
  'MANPAD',
  'Anti-Aircraft Artillery',
];

const SAM_EFFECTIVENESS_FALLBACK = ['Effective', 'Moderate', 'Resistant', 'No Effect'];

export const SuperAdminManageView: React.FC<SuperAdminManageViewProps> = ({ section, subNav }) => {
  const { settings, userSession, permissions, syncMemberPortal, refreshTaskforceData } = useApp();
  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;

  const [assetTab, setAssetTab] = useState<CampaignAssetSubTab>('sam-systems');
  const isDcsUnitsTab = section === 'campaign_assets' && assetTab === 'dcs-units';
  const isAirbasesTab = section === 'campaign_assets' && assetTab === 'airbases';
  const activeResource: AdminResourceSlug =
    section === 'campaign_assets'
      ? assetTab === 'dcs-units' || assetTab === 'airbases'
        ? 'sam-systems'
        : assetTab
      : section === 'airframes'
        ? 'airframes'
        : section === 'dcs_servers'
          ? 'dcs-servers'
          : 'ranks';

  const [items, setItems] = useState<Record<string, unknown>[]>([]);
  const [samOptions, setSamOptions] = useState({
    guidance: SAM_GUIDANCE_FALLBACK,
    type: SAM_TYPE_FALLBACK,
    effectiveness: SAM_EFFECTIVENESS_FALLBACK,
  });
  const [squadrons, setSquadrons] = useState<Array<{ id: number; name: string }>>([]);
  const [botServers, setBotServers] = useState<AdminBotServerCandidate[]>([]);
  const [showDcsPassword, setShowDcsPassword] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Form modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [formState, setFormState] = useState<Record<string, string>>({});
  const [perksList, setPerksList] = useState<string[]>([]);
  const [rankImagePreview, setRankImagePreview] = useState<string | null>(null);
  const [rankImageDataUrl, setRankImageDataUrl] = useState<string | null>(null);
  const [removeRankImage, setRemoveRankImage] = useState(false);
  const [airframeImagePreview, setAirframeImagePreview] = useState<string | null>(null);
  const [airframeImageDataUrl, setAirframeImageDataUrl] = useState<string | null>(null);
  const [removeAirframeImage, setRemoveAirframeImage] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [isUcidSyncing, setIsUcidSyncing] = useState(false);
  const [ucidSyncResult, setUcidSyncResult] = useState<{ ok: boolean; message: string } | null>(null);

  const handleUcidSync = async () => {
    setIsUcidSyncing(true);
    setUcidSyncResult(null);
    try {
      const res = await syncAllDcsUcids(baseUrl, userSession?.accessToken);
      if (!res.success) {
        throw new Error(res.error || res.message || 'DCS UCID sync failed.');
      }
      setUcidSyncResult({
        ok: true,
        message:
          res.message ||
          `Checked ${res.checked ?? 0} member(s); updated ${res.updated ?? 0}.`,
      });
    } catch (err) {
      setUcidSyncResult({
        ok: false,
        message: err instanceof Error ? err.message : 'DCS UCID sync failed.',
      });
    } finally {
      setIsUcidSyncing(false);
    }
  };

  const loadSeqRef = useRef(0);

  const loadRecords = useCallback(
    async (silent = false) => {
      const seq = ++loadSeqRef.current;
      if (silent) setIsRefreshing(true);
      else setIsLoading(true);
      setErrorMsg(null);

      try {
        const res = await fetchAdminList<
          Record<string, unknown>,
          {
            options?: { guidance?: string[]; type?: string[]; effectiveness?: string[] };
            squadrons?: Array<{ id: number; name: string }>;
            bot_servers?: AdminBotServerCandidate[];
          }
        >(baseUrl, activeResource, userSession?.accessToken);

        if (seq !== loadSeqRef.current) return;

        setItems(Array.isArray(res.items) ? res.items : []);
        if (res.options) {
          setSamOptions({
            guidance: res.options.guidance || SAM_GUIDANCE_FALLBACK,
            type: res.options.type || SAM_TYPE_FALLBACK,
            effectiveness: res.options.effectiveness || SAM_EFFECTIVENESS_FALLBACK,
          });
        }
        if (Array.isArray(res.squadrons)) {
          setSquadrons(res.squadrons);
        }
        if (Array.isArray(res.bot_servers)) {
          setBotServers(res.bot_servers);
        } else if (activeResource === 'dcs-servers') {
          setBotServers([]);
        }
      } catch (err) {
        if (seq !== loadSeqRef.current) return;
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load S5 Administration records.');
      } finally {
        if (seq === loadSeqRef.current) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [activeResource, baseUrl, userSession?.accessToken]
  );

  useEffect(() => {
    setSearchQuery('');
    void loadRecords(false);
  }, [loadRecords]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => JSON.stringify(item).toLowerCase().includes(q));
  }, [items, searchQuery]);

  const openCreateModal = () => {
    setEditingId(null);
    setFormError(null);
    setPerksList([]);
    setRankImagePreview(null);
    setRankImageDataUrl(null);
    setRemoveRankImage(false);
    setAirframeImagePreview(null);
    setAirframeImageDataUrl(null);
    setRemoveAirframeImage(false);
    if (activeResource === 'sam-systems') {
      setFormState({
        name: '',
        brevity: '',
        min_range: '0',
        max_range: '0',
        min_alt: '0',
        max_alt: '0',
        lock_time: '',
        guidance: samOptions.guidance[0] || 'Radar Guided',
        type: samOptions.type[0] || 'Fixed Air Defence',
        rwr_symbol: '',
        harm_track: '',
        harm_search: '',
        ecm: 'No Effect',
        chaff: 'No Effect',
        flare: 'No Effect',
        notes: '',
        countering_techniques: '',
      });
    } else if (activeResource === 'warehouse-items') {
      setFormState({
        name: '',
        dcs_entity: '',
        clsid: '',
        category: '',
        wsType: '',
        cost_usd: '',
        credit_cost: '',
        weight: '',
      });
    } else if (activeResource === 'theatres') {
      setFormState({
        name: '',
        metar_icao: '',
        magnetic_declination: '0',
        sort_order: '0',
        description: '',
        bounds_json: '',
      });
    } else if (activeResource === 'taskings') {
      setFormState({
        label: '',
        slug: '',
        color: '#f59e0b',
        icon: '',
        sort_order: '0',
        description: '',
      });
    } else if (activeResource === 'airframes') {
      setFormState({
        name: '',
        abbreviation: '',
        dcs_entity: '',
        squadron_id: '',
        discord_role: '',
        cost_usd: '',
        credit_cost: '',
        sort_order: '0',
        description: '',
      });
    } else if (activeResource === 'dcs-servers') {
      setShowDcsPassword(false);
      setFormState({
        server_name: '',
        display_name: '',
        host: '',
        port: '10308',
        password: '',
        srs_address: '',
        srs_eam_password: '',
        access_tier: 'community',
        category: 'training',
        max_players: '',
        sort_order: '0',
        is_enabled: 'true',
        description: '',
      });
    } else {
      setFormState({
        name: '',
        abbreviation: '',
        xp_required: '0',
        discord_role: '',
        description: '',
      });
    }
    setIsModalOpen(true);
  };

  const openEditModal = (raw: Record<string, unknown>) => {
    setEditingId(Number(raw.id));
    setFormError(null);
    const next: Record<string, string> = {};
    Object.entries(raw).forEach(([k, v]) => {
      if (k === 'bounds_json') {
        next[k] = v ? JSON.stringify(v, null, 2) : '';
      } else if (v === null || v === undefined) {
        next[k] = '';
      } else if (typeof v === 'object') {
        next[k] = '';
      } else if (k === 'description' || k === 'notes' || k === 'countering_techniques') {
        next[k] = htmlToSimpleMarkdown(String(v));
      } else {
        next[k] = String(v);
      }
    });
    setFormState(next);
    if (activeResource === 'ranks') {
      const rank = raw as unknown as AdminRank;
      setPerksList(Array.isArray(rank.perks) ? rank.perks : []);
      setRankImagePreview(rank.image_url || null);
      setRankImageDataUrl(null);
      setRemoveRankImage(false);
      setAirframeImagePreview(null);
      setAirframeImageDataUrl(null);
      setRemoveAirframeImage(false);
    } else if (activeResource === 'airframes') {
      const af = raw as unknown as AdminAirframe;
      setPerksList([]);
      setRankImagePreview(null);
      setRankImageDataUrl(null);
      setRemoveRankImage(false);
      setAirframeImagePreview(normalizePortalCdnUrl(af.image_url, '') || null);
      setAirframeImageDataUrl(null);
      setRemoveAirframeImage(false);
    } else {
      setPerksList([]);
      setRankImagePreview(null);
      setRankImageDataUrl(null);
      setRemoveRankImage(false);
      setAirframeImagePreview(null);
      setAirframeImageDataUrl(null);
      setRemoveAirframeImage(false);
    }
    setShowDcsPassword(false);
    setIsModalOpen(true);
  };

  const setField = (key: string, val: string) => {
    setFormState((prev) => ({ ...prev, [key]: val }));
  };

  const buildPayload = (): Record<string, unknown> => {
    const numOrNull = (val?: string) => (val !== undefined && val.trim() !== '' ? Number(val) : null);

    if (activeResource === 'sam-systems') {
      return {
        name: formState.name?.trim() || '',
        brevity: formState.brevity?.trim() || null,
        min_range: Number(formState.min_range || 0),
        max_range: Number(formState.max_range || 0),
        min_alt: Number(formState.min_alt || 0),
        max_alt: Number(formState.max_alt || 0),
        lock_time: formState.lock_time?.trim() || null,
        guidance: formState.guidance,
        type: formState.type,
        rwr_symbol: formState.rwr_symbol?.trim() || null,
        harm_track: numOrNull(formState.harm_track),
        harm_search: numOrNull(formState.harm_search),
        ecm: formState.ecm,
        chaff: formState.chaff,
        flare: formState.flare,
        notes: formState.notes?.trim() || null,
        countering_techniques: formState.countering_techniques?.trim() || null,
      };
    }

    if (activeResource === 'warehouse-items') {
      return {
        name: formState.name?.trim() || '',
        dcs_entity: formState.dcs_entity?.trim() || null,
        clsid: formState.clsid?.trim() || null,
        category: formState.category?.trim() || null,
        wsType: formState.wsType?.trim() || null,
        cost_usd: numOrNull(formState.cost_usd),
        credit_cost: numOrNull(formState.credit_cost),
        weight: numOrNull(formState.weight),
      };
    }

    if (activeResource === 'theatres') {
      return {
        name: formState.name?.trim() || '',
        metar_icao: formState.metar_icao?.trim() || null,
        magnetic_declination: Number(formState.magnetic_declination || 0),
        sort_order: Number(formState.sort_order || 0),
        description: formState.description?.trim() || null,
        bounds_json: formState.bounds_json?.trim() || null,
      };
    }

    if (activeResource === 'taskings') {
      return {
        label: formState.label?.trim() || '',
        slug: formState.slug?.trim() || null,
        color: formState.color?.trim() || null,
        icon: formState.icon?.trim() || null,
        sort_order: Number(formState.sort_order || 0),
        description: formState.description?.trim() || null,
      };
    }

    if (activeResource === 'airframes') {
      return {
        name: formState.name?.trim() || '',
        abbreviation: formState.abbreviation?.trim() || null,
        dcs_entity: formState.dcs_entity?.trim() || null,
        squadron_id: numOrNull(formState.squadron_id),
        discord_role: formState.discord_role?.trim() || null,
        cost_usd: numOrNull(formState.cost_usd),
        credit_cost: numOrNull(formState.credit_cost),
        sort_order: Number(formState.sort_order || 0),
        description: formState.description?.trim() || null,
        ...(airframeImageDataUrl ? { image_data_url: airframeImageDataUrl } : {}),
        ...(removeAirframeImage ? { remove_image: true } : {}),
      };
    }

    if (activeResource === 'dcs-servers') {
      return {
        server_name: formState.server_name?.trim() || '',
        display_name: formState.display_name?.trim() || null,
        host: formState.host?.trim() || null,
        port: Math.max(1, Math.min(65535, Number(formState.port || 10308))),
        password: formState.password?.trim() ? formState.password : null,
        srs_address: formState.srs_address?.trim() || null,
        srs_eam_password: formState.srs_eam_password?.trim() ? formState.srs_eam_password : null,
        access_tier: formState.access_tier === 'core' ? 'core' : 'community',
        category: formState.category?.trim() || null,
        max_players: numOrNull(formState.max_players),
        sort_order: Number(formState.sort_order || 0),
        is_enabled: formState.is_enabled !== 'false',
        description: formState.description?.trim() || null,
      };
    }

    return {
      name: formState.name?.trim() || '',
      abbreviation: formState.abbreviation?.trim() || null,
      xp_required: Math.max(0, Number(formState.xp_required || 0)),
      discord_role: formState.discord_role?.trim() || null,
      description: formState.description?.trim() || null,
      perks: perksList.map((p) => p.trim()).filter(Boolean),
      ...(rankImageDataUrl ? { image_data_url: rankImageDataUrl } : {}),
      ...(removeRankImage ? { remove_image: true } : {}),
    };
  };

  const handleRankImageSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      setFormError('Rank insignia image must be 8 MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setRankImageDataUrl(dataUrl);
      setRankImagePreview(dataUrl);
      setRemoveRankImage(false);
      setFormError(null);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const optimizeAirframeHeroFile = async (file: File): Promise<string> => {
    const rawDataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Unable to read selected image file.'));
      reader.readAsDataURL(file);
    });

    const mime = (file.type || '').toLowerCase();
    const isSvgOrGif =
      mime === 'image/svg+xml' ||
      mime === 'image/gif' ||
      rawDataUrl.startsWith('data:image/svg+xml') ||
      rawDataUrl.startsWith('data:image/gif');
    if (isSvgOrGif) {
      return rawDataUrl;
    }

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Unable to decode selected image.'));
      el.src = rawDataUrl;
    });

    const maxW = 1920;
    const maxH = 1080;
    const needsResize = img.naturalWidth > maxW || img.naturalHeight > maxH;
    const needsCompress = file.size > 1.5 * 1024 * 1024;
    if (!needsResize && !needsCompress) {
      return rawDataUrl;
    }

    const scale = Math.min(1, maxW / Math.max(1, img.naturalWidth), maxH / Math.max(1, img.naturalHeight));
    const targetW = Math.max(1, Math.round(img.naturalWidth * scale));
    const targetH = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return rawDataUrl;
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    let optimized = canvas.toDataURL('image/webp', 0.9);
    if (!optimized.startsWith('data:image/webp;base64,')) {
      optimized = canvas.toDataURL('image/jpeg', 0.9);
    }

    if (optimized.startsWith('data:image/') && optimized.length < rawDataUrl.length) {
      return optimized;
    }
    return rawDataUrl;
  };

  const handleAirframeImageSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
      setFormError('Airframe hero image must be 12 MB or smaller.');
      return;
    }
    try {
      const dataUrl = await optimizeAirframeHeroFile(file);
      setAirframeImageDataUrl(dataUrl);
      setAirframeImagePreview(dataUrl);
      setRemoveAirframeImage(false);
      setFormError(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to process selected image.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setFormError(null);
    try {
      const payload = buildPayload();
      const saved =
        editingId !== null
          ? await updateAdminRecord<Record<string, unknown>>(
              baseUrl,
              activeResource,
              editingId,
              payload,
              userSession?.accessToken
            )
          : await createAdminRecord<Record<string, unknown>>(
              baseUrl,
              activeResource,
              payload,
              userSession?.accessToken
            );
      if (
        activeResource === 'airframes' &&
        airframeImageDataUrl &&
        !saved?.item?.image_url
      ) {
        throw new Error(
          'Airframe details saved, but the server did not return a saved hero image URL. Verify the latest portal API is deployed.'
        );
      }
      setIsModalOpen(false);
      await loadRecords(true);
      if (activeResource === 'airframes') {
        void Promise.all([syncMemberPortal(), refreshTaskforceData()]);
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save record.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: number, label: string) => {
    if (!window.confirm(`Delete "${label}"? This action cannot be undone.`)) return;
    try {
      await deleteAdminRecord(baseUrl, activeResource, id, userSession?.accessToken);
      await loadRecords(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete record.');
    }
  };

  if (!permissions.is_super_admin) {
    return (
      <div className="p-10 rounded-2xl bg-stone-900/80 border border-red-500/30 text-center space-y-2 max-w-xl mx-auto mt-10">
        <Warning className="w-10 h-10 text-red-400 mx-auto" weight="duotone" />
        <h2 className="text-base font-bold text-stone-100">Super Admin Clearance Required</h2>
        <p className="text-xs text-stone-400">
          S5 Administration tools are restricted exclusively to Super Administrators.
        </p>
      </div>
    );
  }

  const sectionMeta =
    section === 'campaign_assets'
      ? {
          title: 'Campaign Assets',
          subtitle: 'Manage SAM Systems, Warehouse Items, Theatres, Airbases, Task Types, and DCS Units.',
          crumb: 'Campaign Assets',
        }
      : section === 'airframes'
        ? {
            title: 'Airframes Administration',
            subtitle: 'Manage DCS airframes, squadron assignments, DCS entities, and logistics costs.',
            crumb: 'Airframes',
          }
        : section === 'dcs_servers'
          ? {
              title: 'DCS Servers Administration',
              subtitle: 'Configure connection endpoints, passwords, SRS addresses, and access tiers for Task Force Servers.',
              crumb: 'DCS Servers',
            }
          : {
              title: 'Ranks Administration',
              subtitle: 'Manage Task Force service grades, XP thresholds, Discord roles, and rank perks.',
              crumb: 'Ranks',
            };

  const resourceLabelMap: Record<AdminResourceSlug, string> = {
    'sam-systems': 'SAM System',
    'warehouse-items': 'Warehouse Item',
    theatres: 'Theatre',
    airbases: 'Airbase',
    taskings: 'Task Type',
    airframes: 'Airframe',
    ranks: 'Rank',
    'dcs-servers': 'DCS Server',
    'notification-templates': 'Notification Template',
  };

  return (
    <div className="space-y-6 pb-10 w-full max-w-[2400px] mx-auto">
      <PageHeader
        ariaLabel="S5 Administration breadcrumb"
        breadcrumbs={[
          { label: 'S5 - Administration', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
          {
            label: sectionMeta.crumb,
            icon: <ShieldCheck className="w-3.5 h-3.5" />,
            badge: isAirbasesTab ? undefined : items.length || undefined,
          },
        ]}
        title={sectionMeta.title}
        subtitle={sectionMeta.subtitle}
        actions={
          isAirbasesTab ? undefined : (
            <>
              <button
                type="button"
                onClick={openCreateModal}
                className="h-10 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" weight="bold" />
                <span>New {resourceLabelMap[activeResource]}</span>
              </button>
              <button
                type="button"
                onClick={() => void loadRecords(true)}
                disabled={isRefreshing}
                className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-amber-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <ArrowsClockwise className={`w-3.5 h-3.5 text-amber-400 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
            </>
          )
        }
      />

      {subNav}

      {/* Sub-tabs for Campaign Assets */}
      {section === 'campaign_assets' && (
        <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl bg-stone-900/90 border border-stone-800">
          {(
            [
              { id: 'sam-systems', label: 'SAM Systems', icon: <Crosshair className="w-4 h-4" /> },
              { id: 'warehouse-items', label: 'Warehouse Items', icon: <Package className="w-4 h-4" /> },
              { id: 'theatres', label: 'Theatres', icon: <GlobeHemisphereWest className="w-4 h-4" /> },
              { id: 'airbases', label: 'Airbases', icon: <AirplaneTakeoff className="w-4 h-4" /> },
              { id: 'taskings', label: 'Task Types', icon: <ListChecks className="w-4 h-4" /> },
              { id: 'dcs-units', label: 'DCS Units', icon: <Crosshair className="w-4 h-4" /> },
            ] as const
          ).map((tab) => {
            const active = assetTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setAssetTab(tab.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-all cursor-pointer ${
                  active
                    ? 'bg-amber-500 text-stone-950 font-bold shadow'
                    : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800/80'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {section === 'dcs_servers' && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-stone-800 bg-stone-900/75 px-4 py-3">
          <div className="min-w-0">
            <div className="text-sm font-bold text-stone-100">DCS UCID Sync</div>
            <p className="text-xs text-stone-400">
              Force a full sync of DCS UCIDs for all members from the DCS server database.
            </p>
            {ucidSyncResult && (
              <p className={`text-xs mt-1.5 ${ucidSyncResult.ok ? 'text-emerald-300' : 'text-red-300'}`}>
                {ucidSyncResult.message}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => void handleUcidSync()}
            disabled={isUcidSyncing}
            className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-amber-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
          >
            <ArrowsClockwise className={`w-3.5 h-3.5 text-amber-400 ${isUcidSyncing ? 'animate-spin' : ''}`} />
            <span>{isUcidSyncing ? 'Syncing...' : 'Sync All UCIDs'}</span>
          </button>
        </div>
      )}

      {isAirbasesTab ? (
        <SuperAdminAirbasesTab portalBaseUrl={baseUrl} authToken={userSession?.accessToken} />
      ) : isDcsUnitsTab ? (
        <SuperAdminDcsUnitsTab portalBaseUrl={baseUrl} authToken={userSession?.accessToken} />
      ) : (
        <>
      {/* Search Bar */}
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-stone-800 bg-stone-900/75 px-4 py-3">
        <div className="relative flex-1 max-w-md">
          <MagnifyingGlass className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Search ${resourceLabelMap[activeResource].toLowerCase()}s...`}
            className="w-full h-9 pl-9 pr-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/50"
          />
        </div>
        <span className="text-xs text-stone-400 tabular-nums">
          {filteredItems.length} of {items.length} records
        </span>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      {/* Records List */}
      <div className="rounded-2xl border border-stone-800 bg-stone-900/80 overflow-hidden divide-y divide-stone-800/80">
        {isLoading ? (
          <div className="p-10 text-center text-stone-400 text-xs flex flex-col items-center gap-2">
            <CircleNotch className="w-6 h-6 text-amber-400 animate-spin" />
            <span>Loading {resourceLabelMap[activeResource].toLowerCase()}s...</span>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-10 text-center text-xs text-stone-400">
            No {resourceLabelMap[activeResource].toLowerCase()} records found.
          </div>
        ) : (
          filteredItems.map((raw) => {
            const id = Number(raw.id);
            const displayLabel = String(raw.display_name || raw.server_name || raw.name || raw.label || `#${id}`);

            return (
              <div
                key={id}
                className="p-4 hover:bg-stone-800/35 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  {activeResource === 'sam-systems' && (() => {
                    const s = raw as unknown as AdminSamSystem;
                    return (
                      <>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-stone-100">{s.name}</span>
                          {s.brevity && (
                            <span className="px-2 py-0.5 rounded bg-red-500/15 border border-red-500/30 text-red-300 text-[11px] font-mono">
                              {s.brevity}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded bg-stone-800 text-amber-300 text-[11px]">
                            {s.type}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-stone-950 border border-stone-800 text-stone-400 text-[11px]">
                            {s.guidance}
                          </span>
                        </div>
                        <p className="text-xs text-stone-400 tabular-nums">
                          Range: {s.min_range}–{s.max_range} NM &bull; Alt: {s.min_alt}–{s.max_alt} ft &bull; ECM: {s.ecm} &bull; Chaff: {s.chaff} &bull; Flare: {s.flare}
                        </p>
                      </>
                    );
                  })()}

                  {activeResource === 'warehouse-items' && (() => {
                    const w = raw as unknown as AdminWarehouseItem;
                    return (
                      <>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-stone-100">{w.name}</span>
                          {w.category && (
                            <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[11px]">
                              {w.category}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-stone-400 font-mono">
                          {w.dcs_entity || 'No DCS entity'}
                          {w.cost_usd !== null && w.cost_usd !== undefined ? ` • $${w.cost_usd.toLocaleString()}` : ''}
                          {w.credit_cost !== null && w.credit_cost !== undefined ? ` • ${w.credit_cost} cr` : ''}
                          {w.weight !== null && w.weight !== undefined ? ` • ${w.weight} kg` : ''}
                        </p>
                      </>
                    );
                  })()}

                  {activeResource === 'theatres' && (() => {
                    const t = raw as unknown as AdminTheatre;
                    return (
                      <>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-stone-100">{t.name}</span>
                          {t.metar_icao && (
                            <span className="px-2 py-0.5 rounded bg-stone-800 text-sky-300 text-[11px] font-mono">
                              ICAO: {t.metar_icao}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded bg-stone-950 border border-stone-800 text-stone-400 text-[11px] tabular-nums">
                            Mag Var: {t.magnetic_declination}°
                          </span>
                        </div>
                        <p className="text-xs text-stone-400">
                          Sort Order: {t.sort_order} &bull; {t.users_count ?? 0} member(s) own this theatre
                        </p>
                      </>
                    );
                  })()}

                  {activeResource === 'taskings' && (() => {
                    const tk = raw as unknown as AdminTasking;
                    return (
                      <>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-stone-100">{tk.label}</span>
                          <span className="px-2 py-0.5 rounded bg-stone-950 border border-stone-800 text-amber-300 text-[11px] font-mono">
                            {tk.slug}
                          </span>
                          {tk.color && (
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-stone-700 inline-block"
                              style={{ backgroundColor: tk.color }}
                              title={tk.color}
                            />
                          )}
                        </div>
                        {tk.description && <p className="text-xs text-stone-400">{tk.description}</p>}
                      </>
                    );
                  })()}

                  {activeResource === 'airframes' && (() => {
                    const af = raw as unknown as AdminAirframe;
                    const heroUrl = normalizePortalCdnUrl(af.image_url, '') || null;
                    return (
                      <div className="flex items-center gap-3">
                        <div className="w-20 h-12 rounded-xl bg-stone-950 border border-stone-800 flex items-center justify-center overflow-hidden shrink-0">
                          {heroUrl ? (
                            <img
                              src={heroUrl}
                              alt={af.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <AirplaneTilt className="w-5 h-5 text-amber-400/70" />
                          )}
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-stone-100">{af.name}</span>
                            {af.abbreviation && (
                              <span className="px-2 py-0.5 rounded bg-stone-800 text-amber-300 text-[11px] font-mono">
                                {af.abbreviation}
                              </span>
                            )}
                            {af.squadron_name && (
                              <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[11px]">
                                {af.squadron_name}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-stone-400">
                            {af.dcs_entity || 'No DCS entity'} &bull; {af.pilots_count ?? 0} pilots &bull; {af.instructors_count ?? 0} instructors
                          </p>
                        </div>
                      </div>
                    );
                  })()}

                  {activeResource === 'ranks' && (() => {
                    const r = raw as unknown as AdminRank;
                    return (
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-xl bg-stone-950 border border-stone-800 flex items-center justify-center overflow-hidden shrink-0">
                          {r.image_url ? (
                            <img
                              src={r.image_url}
                              alt={r.name}
                              className="w-9 h-9 object-contain"
                            />
                          ) : (
                            <Medal className="w-5 h-5 text-amber-400/70" />
                          )}
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-stone-100">{r.name}</span>
                            {r.abbreviation && (
                              <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-mono">
                                {r.abbreviation}
                              </span>
                            )}
                            <span className="px-2 py-0.5 rounded bg-stone-950 border border-stone-800 text-emerald-300 text-[11px] font-mono tabular-nums">
                              {r.xp_required.toLocaleString()} XP
                            </span>
                          </div>
                          <p className="text-xs text-stone-400">
                            {r.users_count ?? 0} member(s) &bull; {r.perks.length} perk(s)
                          </p>
                        </div>
                      </div>
                    );
                  })()}

                  {activeResource === 'dcs-servers' && (() => {
                    const srv = raw as unknown as AdminDcsServer;
                    return (
                      <>
                        <div className="flex flex-wrap items-center gap-2">
                          <HardDrives className="w-4 h-4 text-amber-400" />
                          <span className="text-sm font-bold text-stone-100">
                            {srv.display_name || srv.server_name}
                          </span>
                          <span className="px-2 py-0.5 rounded bg-stone-950 border border-stone-800 text-stone-300 text-[11px] font-mono">
                            {srv.server_name}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                              srv.access_tier === 'core'
                                ? 'bg-amber-500/15 border border-amber-500/30 text-amber-300'
                                : 'bg-sky-500/15 border border-sky-500/30 text-sky-300'
                            }`}
                          >
                            {srv.access_tier === 'core' ? 'CORE Only' : 'Community'}
                          </span>
                          {srv.category && (
                            <span className="px-2 py-0.5 rounded bg-stone-800 text-stone-300 text-[11px] capitalize">
                              {srv.category}
                            </span>
                          )}
                          {!srv.is_enabled && (
                            <span className="px-2 py-0.5 rounded bg-red-500/15 border border-red-500/30 text-red-300 text-[11px] font-semibold">
                              Disabled
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-stone-400 font-mono">
                          {srv.host ? `${srv.host}:${srv.port}` : 'No host configured'}
                          {srv.srs_address ? ` • SRS: ${srv.srs_address}` : ''}
                          {srv.max_players ? ` • Max ${srv.max_players} players` : ''}
                          {` • Order: ${srv.sort_order}`}
                        </p>
                      </>
                    );
                  })()}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditModal(raw)}
                    className="h-8 px-2.5 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-300 hover:text-amber-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <PencilSimple className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(id, displayLabel)}
                    className="h-8 px-2.5 rounded-lg bg-stone-950 hover:bg-red-500/20 border border-stone-800 hover:border-red-500/40 text-stone-400 hover:text-red-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Create / Edit Modal */}
      <FloatingModalWindow
        isOpen={isModalOpen}
        onClose={() => {
          if (!isSaving) setIsModalOpen(false);
        }}
        onSubmit={handleSubmit}
        closeDisabled={isSaving}
        defaultWidth={920}
        defaultHeight={780}
        minWidth={560}
        minHeight={420}
        title={`${editingId !== null ? 'Edit' : 'Create'} ${resourceLabelMap[activeResource]}`}
        subtitle="S5 Super Admin Resource Editor"
        icon={
          <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-400 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" weight="duotone" />
          </div>
        }
      >
        <div className="flex-1 overflow-y-auto p-5 space-y-3.5">
                {formError && (
                  <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
                    {formError}
                  </div>
                )}

                {activeResource === 'sam-systems' && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Name *</label>
                        <input required value={formState.name || ''} onChange={(e) => setField('name', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100" />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Brevity</label>
                        <input value={formState.brevity || ''} onChange={(e) => setField('brevity', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100" />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Min Range *</label><input type="number" step="any" required value={formState.min_range || '0'} onChange={(e) => setField('min_range', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100" /></div>
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Max Range *</label><input type="number" step="any" required value={formState.max_range || '0'} onChange={(e) => setField('max_range', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100" /></div>
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Min Alt *</label><input type="number" step="any" required value={formState.min_alt || '0'} onChange={(e) => setField('min_alt', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100" /></div>
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Max Alt *</label><input type="number" step="any" required value={formState.max_alt || '0'} onChange={(e) => setField('max_alt', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100" /></div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Guidance *</label>
                        <select required value={formState.guidance || ''} onChange={(e) => setField('guidance', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100">
                          {samOptions.guidance.map((g) => <option key={g} value={g}>{g}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Type *</label>
                        <select required value={formState.type || ''} onChange={(e) => setField('type', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100">
                          {samOptions.type.map((t) => <option key={t} value={t}>{t}</option>)}
                        </select>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">ECM *</label>
                        <select required value={formState.ecm || 'No Effect'} onChange={(e) => setField('ecm', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100">
                          {samOptions.effectiveness.map((v) => <option key={v} value={v}>{v}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Chaff *</label>
                        <select required value={formState.chaff || 'No Effect'} onChange={(e) => setField('chaff', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100">
                          {samOptions.effectiveness.map((v) => <option key={v} value={v}>{v}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Flare *</label>
                        <select required value={formState.flare || 'No Effect'} onChange={(e) => setField('flare', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100">
                          {samOptions.effectiveness.map((v) => <option key={v} value={v}>{v}</option>)}
                        </select>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">RWR Symbol</label><input value={formState.rwr_symbol || ''} onChange={(e) => setField('rwr_symbol', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100" /></div>
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Lock Time</label><input value={formState.lock_time || ''} onChange={(e) => setField('lock_time', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100" /></div>
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">HARM Track</label><input type="number" value={formState.harm_track || ''} onChange={(e) => setField('harm_track', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100" /></div>
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">HARM Search</label><input type="number" value={formState.harm_search || ''} onChange={(e) => setField('harm_search', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100" /></div>
                    </div>
                    <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Notes</label><MarkdownEditor value={formState.notes || ''} onChange={(val) => setField('notes', val)} placeholder="System notes and threat profile..." minHeightClass="min-h-[95px]" compactPreview /></div>
                    <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Countering Techniques</label><MarkdownEditor value={formState.countering_techniques || ''} onChange={(val) => setField('countering_techniques', val)} placeholder="SEAD/DEAD tactics, terrain masking, notch & decoy procedures..." minHeightClass="min-h-[95px]" compactPreview /></div>
                  </>
                )}

                {activeResource === 'warehouse-items' && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Name *</label><input required value={formState.name || ''} onChange={(e) => setField('name', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100" /></div>
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Category</label><input value={formState.category || ''} onChange={(e) => setField('category', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100" /></div>
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">DCS Entity</label><input value={formState.dcs_entity || ''} onChange={(e) => setField('dcs_entity', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono" /></div>
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">CLSID</label><input value={formState.clsid || ''} onChange={(e) => setField('clsid', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono" /></div>
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">wsType</label><input value={formState.wsType || ''} onChange={(e) => setField('wsType', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono" /></div>
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Weight (kg)</label><input type="number" step="0.01" value={formState.weight || ''} onChange={(e) => setField('weight', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100" /></div>
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Cost (USD)</label><input type="number" value={formState.cost_usd || ''} onChange={(e) => setField('cost_usd', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100" /></div>
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Credit Cost</label><input type="number" value={formState.credit_cost || ''} onChange={(e) => setField('credit_cost', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100" /></div>
                    </div>
                  </>
                )}

                {activeResource === 'theatres' && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2"><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Name *</label><input required value={formState.name || ''} onChange={(e) => setField('name', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100" /></div>
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">METAR ICAO</label><input value={formState.metar_icao || ''} onChange={(e) => setField('metar_icao', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono" /></div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Magnetic Declination (°)</label><input type="number" step="0.01" value={formState.magnetic_declination || '0'} onChange={(e) => setField('magnetic_declination', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100" /></div>
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Sort Order</label><input type="number" value={formState.sort_order || '0'} onChange={(e) => setField('sort_order', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100" /></div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-stone-950/80 border border-stone-800 space-y-2.5">
                      <label className="block text-[11px] font-semibold uppercase text-stone-400">
                        Grade / Rank Insignia Image
                      </label>
                      <div className="flex flex-wrap items-center gap-4">
                        <div className="w-16 h-16 rounded-xl bg-stone-900 border border-stone-700 flex items-center justify-center overflow-hidden shrink-0">
                          {rankImagePreview ? (
                            <img
                              src={rankImagePreview}
                              alt="Rank insignia preview"
                              className="w-14 h-14 object-contain"
                            />
                          ) : (
                            <Medal className="w-7 h-7 text-stone-600" />
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="h-8 px-3 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 hover:border-amber-500/40 text-stone-200 hover:text-amber-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors">
                            <UploadSimple className="w-3.5 h-3.5 text-amber-400" />
                            <span>{rankImagePreview ? 'Replace Image' : 'Upload Image'}</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                              onChange={handleRankImageSelected}
                              className="hidden"
                            />
                          </label>
                          {rankImagePreview && (
                            <button
                              type="button"
                              onClick={() => {
                                setRankImagePreview(null);
                                setRankImageDataUrl(null);
                                setRemoveRankImage(true);
                              }}
                              className="h-8 px-3 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                            >
                              <Trash className="w-3.5 h-3.5" />
                              <span>Remove</span>
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-[11px] text-stone-500">
                        PNG, WebP, SVG, JPG, or GIF (max 8 MB). Stored under <span className="font-mono">rank-insignia/</span>.
                      </p>
                    </div>
                    <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Description</label><MarkdownEditor value={formState.description || ''} onChange={(val) => setField('description', val)} placeholder="Description..." minHeightClass="min-h-[95px]" compactPreview /></div>
                    <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Map Bounds (JSON)</label><textarea rows={3} value={formState.bounds_json || ''} onChange={(e) => setField('bounds_json', e.target.value)} className="w-full p-2.5 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono" /></div>
                  </>
                )}

                {activeResource === 'taskings' && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Label *</label><input required value={formState.label || ''} onChange={(e) => setField('label', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100" /></div>
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Slug (auto if blank)</label><input value={formState.slug || ''} onChange={(e) => setField('slug', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono" /></div>
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Color</label><input value={formState.color || ''} onChange={(e) => setField('color', e.target.value)} placeholder="#f59e0b" className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono" /></div>
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Sort Order</label><input type="number" value={formState.sort_order || '0'} onChange={(e) => setField('sort_order', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100" /></div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-stone-950/80 border border-stone-800 space-y-2.5">
                      <label className="block text-[11px] font-semibold uppercase text-stone-400">
                        Grade / Rank Insignia Image
                      </label>
                      <div className="flex flex-wrap items-center gap-4">
                        <div className="w-16 h-16 rounded-xl bg-stone-900 border border-stone-700 flex items-center justify-center overflow-hidden shrink-0">
                          {rankImagePreview ? (
                            <img
                              src={rankImagePreview}
                              alt="Rank insignia preview"
                              className="w-14 h-14 object-contain"
                            />
                          ) : (
                            <Medal className="w-7 h-7 text-stone-600" />
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="h-8 px-3 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 hover:border-amber-500/40 text-stone-200 hover:text-amber-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors">
                            <UploadSimple className="w-3.5 h-3.5 text-amber-400" />
                            <span>{rankImagePreview ? 'Replace Image' : 'Upload Image'}</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                              onChange={handleRankImageSelected}
                              className="hidden"
                            />
                          </label>
                          {rankImagePreview && (
                            <button
                              type="button"
                              onClick={() => {
                                setRankImagePreview(null);
                                setRankImageDataUrl(null);
                                setRemoveRankImage(true);
                              }}
                              className="h-8 px-3 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                            >
                              <Trash className="w-3.5 h-3.5" />
                              <span>Remove</span>
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-[11px] text-stone-500">
                        PNG, WebP, SVG, JPG, or GIF (max 8 MB). Stored under <span className="font-mono">rank-insignia/</span>.
                      </p>
                    </div>
                    <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Description</label><MarkdownEditor value={formState.description || ''} onChange={(val) => setField('description', val)} placeholder="Description..." minHeightClass="min-h-[95px]" compactPreview /></div>
                  </>
                )}

                {activeResource === 'airframes' && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Name *</label><input required value={formState.name || ''} onChange={(e) => setField('name', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100" /></div>
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Abbreviation</label><input value={formState.abbreviation || ''} onChange={(e) => setField('abbreviation', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono" /></div>
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">DCS Entity</label><input value={formState.dcs_entity || ''} onChange={(e) => setField('dcs_entity', e.target.value)} placeholder="FA-18C_hornet" className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono" /></div>
                      <div>
                        <label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Squadron</label>
                        <select value={formState.squadron_id || ''} onChange={(e) => setField('squadron_id', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100">
                          <option value="">Unassigned</option>
                          {squadrons.map((sq) => <option key={sq.id} value={sq.id}>{sq.name}</option>)}
                        </select>
                      </div>
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Discord Role ID</label><input value={formState.discord_role || ''} onChange={(e) => setField('discord_role', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono" /></div>
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Sort Order</label><input type="number" value={formState.sort_order || '0'} onChange={(e) => setField('sort_order', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100" /></div>
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Cost (USD)</label><input type="number" value={formState.cost_usd || ''} onChange={(e) => setField('cost_usd', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100" /></div>
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Credit Cost</label><input type="number" value={formState.credit_cost || ''} onChange={(e) => setField('credit_cost', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100" /></div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-stone-950/80 border border-stone-800 space-y-2.5">
                      <label className="block text-[11px] font-semibold uppercase text-stone-400">
                        Airframe Hero Image
                      </label>
                      <div className="flex flex-wrap items-center gap-4">
                        <div className="w-36 h-20 rounded-xl bg-stone-900 border border-stone-700 flex items-center justify-center overflow-hidden shrink-0">
                          {airframeImagePreview ? (
                            <img
                              src={airframeImagePreview}
                              alt="Airframe hero preview"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <AirplaneTilt className="w-7 h-7 text-stone-600" />
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="h-8 px-3 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 hover:border-amber-500/40 text-stone-200 hover:text-amber-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors">
                            <UploadSimple className="w-3.5 h-3.5 text-amber-400" />
                            <span>{airframeImagePreview ? 'Replace Image' : 'Upload Hero Image'}</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                              onChange={handleAirframeImageSelected}
                              className="hidden"
                            />
                          </label>
                          {airframeImagePreview && (
                            <button
                              type="button"
                              onClick={() => {
                                setAirframeImagePreview(null);
                                setAirframeImageDataUrl(null);
                                setRemoveAirframeImage(true);
                              }}
                              className="h-8 px-3 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                            >
                              <Trash className="w-3.5 h-3.5" />
                              <span>Remove</span>
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-[11px] text-stone-500">
                        PNG, WebP, JPG, GIF, or SVG (max 12 MB). Stored under <span className="font-mono">airframes/</span> and used first across Dossier &amp; Fleet views before falling back to a matching livery preview.
                      </p>
                    </div>
                    <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Description</label><MarkdownEditor value={formState.description || ''} onChange={(val) => setField('description', val)} placeholder="Description..." minHeightClass="min-h-[95px]" compactPreview /></div>
                  </>
                )}

                {activeResource === 'ranks' && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2"><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Rank Name *</label><input required value={formState.name || ''} onChange={(e) => setField('name', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100" /></div>
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Abbreviation</label><input value={formState.abbreviation || ''} onChange={(e) => setField('abbreviation', e.target.value)} placeholder="G1" className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono" /></div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">XP Required *</label><input type="number" min={0} required value={formState.xp_required || '0'} onChange={(e) => setField('xp_required', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100" /></div>
                      <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Discord Role ID</label><input value={formState.discord_role || ''} onChange={(e) => setField('discord_role', e.target.value)} className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono" /></div>
                    </div>
                    <div className="p-3.5 rounded-xl bg-stone-950/80 border border-stone-800 space-y-2.5">
                      <label className="block text-[11px] font-semibold uppercase text-stone-400">
                        Grade / Rank Insignia Image
                      </label>
                      <div className="flex flex-wrap items-center gap-4">
                        <div className="w-16 h-16 rounded-xl bg-stone-900 border border-stone-700 flex items-center justify-center overflow-hidden shrink-0">
                          {rankImagePreview ? (
                            <img
                              src={rankImagePreview}
                              alt="Rank insignia preview"
                              className="w-14 h-14 object-contain"
                            />
                          ) : (
                            <Medal className="w-7 h-7 text-stone-600" />
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="h-8 px-3 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 hover:border-amber-500/40 text-stone-200 hover:text-amber-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors">
                            <UploadSimple className="w-3.5 h-3.5 text-amber-400" />
                            <span>{rankImagePreview ? 'Replace Image' : 'Upload Image'}</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                              onChange={handleRankImageSelected}
                              className="hidden"
                            />
                          </label>
                          {rankImagePreview && (
                            <button
                              type="button"
                              onClick={() => {
                                setRankImagePreview(null);
                                setRankImageDataUrl(null);
                                setRemoveRankImage(true);
                              }}
                              className="h-8 px-3 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/35 text-red-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                            >
                              <Trash className="w-3.5 h-3.5" />
                              <span>Remove</span>
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-[11px] text-stone-500">
                        PNG, WebP, SVG, JPG, or GIF (max 8 MB). Stored under <span className="font-mono">rank-insignia/</span>.
                      </p>
                    </div>
                    <div><label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">Description</label><MarkdownEditor value={formState.description || ''} onChange={(val) => setField('description', val)} placeholder="Description..." minHeightClass="min-h-[95px]" compactPreview /></div>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-semibold uppercase text-stone-400">Rank Perks</label>
                        <button type="button" onClick={() => setPerksList((prev) => [...prev, ''])} className="px-2 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-amber-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer">
                          <Plus className="w-3 h-3" /><span>Add Perk</span>
                        </button>
                      </div>
                      {perksList.map((perk, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <input value={perk} onChange={(e) => setPerksList((prev) => prev.map((p, i) => (i === idx ? e.target.value : p)))} placeholder={`Perk #${idx + 1}`} className="flex-1 h-8 px-2.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100" />
                          <button type="button" onClick={() => setPerksList((prev) => prev.filter((_, i) => i !== idx))} className="p-1.5 rounded-lg bg-stone-950 hover:bg-red-500/20 text-stone-400 hover:text-red-300 cursor-pointer"><Trash className="w-3.5 h-3.5" /></button>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {activeResource === 'dcs-servers' && (
                  <>
                    {botServers.length > 0 && (
                      <div className="p-3 rounded-xl bg-stone-950/80 border border-stone-800 space-y-1.5">
                        <label className="block text-[11px] font-semibold uppercase text-stone-400">
                          Quick-Fill from Live DCSServerBot
                        </label>
                        <select
                          value=""
                          onChange={(e) => {
                            if (e.target.value) {
                              setField('server_name', e.target.value);
                            }
                          }}
                          className="w-full h-9 px-3 rounded-xl bg-stone-900 border border-stone-700 text-xs text-stone-100"
                        >
                          <option value="">Select a live bot server name...</option>
                          {botServers.map((bs) => (
                            <option key={bs.name} value={bs.name}>
                              {bs.name} {bs.status ? `(${bs.status})` : ''} {bs.map ? `— ${bs.map}` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">
                          DCSServerBot Server Name *
                        </label>
                        <input
                          required
                          value={formState.server_name || ''}
                          onChange={(e) => setField('server_name', e.target.value)}
                          placeholder="GTFO | CN1"
                          className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">
                          Display Name
                        </label>
                        <input
                          value={formState.display_name || ''}
                          onChange={(e) => setField('display_name', e.target.value)}
                          placeholder="Campaign Node 1 (Persian Gulf)"
                          className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">
                          Host / IP Address
                        </label>
                        <input
                          value={formState.host || ''}
                          onChange={(e) => setField('host', e.target.value)}
                          placeholder="123.45.67.89 or dcs.globaltaskforceoverlord.org"
                          className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">
                          Port *
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={65535}
                          required
                          value={formState.port || '10308'}
                          onChange={(e) => setField('port', e.target.value)}
                          className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">
                          Server Password
                        </label>
                        <div className="relative">
                          <input
                            type={showDcsPassword ? 'text' : 'password'}
                            value={formState.password || ''}
                            onChange={(e) => setField('password', e.target.value)}
                            placeholder="Optional server password"
                            className="w-full h-9 pl-3 pr-9 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono"
                          />
                          <button
                            type="button"
                            onClick={() => setShowDcsPassword((p) => !p)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-amber-300 cursor-pointer"
                            title={showDcsPassword ? 'Hide password' : 'Show password'}
                          >
                            {showDcsPassword ? <EyeSlash className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">
                          SRS Address
                        </label>
                        <input
                          value={formState.srs_address || ''}
                          onChange={(e) => setField('srs_address', e.target.value)}
                          placeholder="srs.globaltaskforceoverlord.org:5002"
                          className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">
                          SRS EAM Password
                        </label>
                        <input
                          type={showDcsPassword ? 'text' : 'password'}
                          value={formState.srs_eam_password || ''}
                          onChange={(e) => setField('srs_eam_password', e.target.value)}
                          placeholder="External AWACS Mode coalition password"
                          className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">
                          Access Tier *
                        </label>
                        <select
                          required
                          value={formState.access_tier || 'community'}
                          onChange={(e) => setField('access_tier', e.target.value)}
                          className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100"
                        >
                          <option value="community">Community &amp; CORE</option>
                          <option value="core">CORE Only</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">
                          Category
                        </label>
                        <select
                          value={formState.category || ''}
                          onChange={(e) => setField('category', e.target.value)}
                          className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100"
                        >
                          <option value="">None</option>
                          <option value="campaign">Campaign</option>
                          <option value="training">Training</option>
                          <option value="community">Community</option>
                          <option value="event">Event</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">
                          Max Players
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={512}
                          value={formState.max_players || ''}
                          onChange={(e) => setField('max_players', e.target.value)}
                          placeholder="48"
                          className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">
                          Sort Order
                        </label>
                        <input
                          type="number"
                          value={formState.sort_order || '0'}
                          onChange={(e) => setField('sort_order', e.target.value)}
                          className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100"
                        />
                      </div>
                    </div>
                    <label className="flex items-center gap-2.5 p-3 rounded-xl bg-stone-950/70 border border-stone-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formState.is_enabled !== 'false'}
                        onChange={(e) => setField('is_enabled', e.target.checked ? 'true' : 'false')}
                        className="rounded border-stone-700 bg-stone-900 text-amber-500 focus:ring-amber-500"
                      />
                      <span className="text-xs font-medium text-stone-200">
                        Enabled in Task Force Server Browser
                      </span>
                    </label>
                    <div>
                      <label className="block text-[11px] font-semibold uppercase text-stone-400 mb-1">
                        Description / Notes
                      </label>
                      <textarea
                        rows={3}
                        value={formState.description || ''}
                        onChange={(e) => setField('description', e.target.value)}
                        placeholder="Optional server notes, mission briefing, or connection instructions..."
                        className="w-full p-2.5 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100"
                      />
                    </div>
                  </>
                )}

                <div className="pt-3 border-t border-stone-800 flex items-center justify-end gap-2">
                  <button type="button" onClick={() => setIsModalOpen(false)} className="h-9 px-4 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-medium cursor-pointer">
                    Cancel
                  </button>
                  <button type="submit" disabled={isSaving} className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                    {isSaving && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
                    <span>{editingId !== null ? 'Save Changes' : 'Create'}</span>
                  </button>
                </div>
        </div>
      </FloatingModalWindow>
        </>
      )}
    </div>
  );
};
