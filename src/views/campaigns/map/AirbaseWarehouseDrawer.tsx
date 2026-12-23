import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AirplaneTilt,
  ArrowsClockwise,
  Asterisk,
  Bomb,
  Check,
  Copy,
  Crosshair,
  GasPump,
  Infinity as InfinityIcon,
  Lock,
  MagnifyingGlass,
  Package,
  Plus,
  RocketLaunch,
  Target,
  Trash,
  Warehouse,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import {
  fetchAirbaseWarehouse,
  updateAirbaseWarehouseItem,
} from '../../../services/campaignMapService';
import {
  CampaignMapAirbase,
  CampaignMapAirframeCatalogItem,
  CampaignMapWarehouseAirframe,
  CampaignMapWarehouseInventory,
  CampaignMapWarehouseItem,
} from '../../../types';
import { FloatingToolWindow } from './FloatingToolWindow';
import { PaginationBar } from '../../../components/PaginationBar';
import { SearchableSelect } from '../../../components/SearchableSelect';

interface AirbaseWarehouseDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  zIndex?: number;
  onFocus?: () => void;
  apiBaseUrl: string;
  campaignIdOrSlug: string | number;
  airbase: CampaignMapAirbase | null;
  airbases: CampaignMapAirbase[];
  onSelectAirbase: (airbase: CampaignMapAirbase) => void;
  warehouseCatalog?: Array<{ id: number; name: string; dcs_entity?: string | null }>;
  airframesCatalog?: CampaignMapAirframeCatalogItem[];
  canManageWarehouse?: boolean;
  discordId?: string | null;
  token?: string | null;
}

type WarehousePrimaryTab = 'airframes' | 'munitions';
type AirframeFilterKey = 'all' | 'unassigned' | `sq:${number}`;
type CategoryFilterKey = 'all' | 'missiles' | 'bombs' | 'nurs' | 'containers' | 'droptanks';
type SortMode = 'name_asc' | 'qty_desc' | 'qty_asc';

const CATEGORY_TABS: Array<{ key: CategoryFilterKey; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'missiles', label: 'Missiles' },
  { key: 'bombs', label: 'Bombs' },
  { key: 'nurs', label: 'Rockets' },
  { key: 'containers', label: 'Pods & Other' },
  { key: 'droptanks', label: 'Drop Tanks' },
];

const CATEGORY_LABELS: Record<string, string> = {
  missiles: 'Missiles',
  bombs: 'Bombs',
  nurs: 'Rockets',
  containers: 'Pods & Other',
  droptanks: 'Drop Tanks',
};

function renderCategoryIcon(category: string, className = 'w-4 h-4'): React.ReactNode {
  switch (category) {
    case 'missiles':
      return <RocketLaunch className={`${className} text-amber-400`} weight="duotone" />;
    case 'bombs':
      return <Bomb className={`${className} text-rose-400`} weight="duotone" />;
    case 'nurs':
      return <Crosshair className={`${className} text-orange-400`} weight="duotone" />;
    case 'containers':
      return <Target className={`${className} text-sky-400`} weight="duotone" />;
    case 'droptanks':
      return <GasPump className={`${className} text-emerald-400`} weight="duotone" />;
    default:
      return <Package className={`${className} text-stone-400`} weight="duotone" />;
  }
}

function deriveItemsFromRawWeapons(
  weapons: Record<string, number> | Array<any> | undefined,
  catalogMap: Map<string, string>
): CampaignMapWarehouseItem[] {
  if (!weapons || Array.isArray(weapons) || typeof weapons !== 'object') {
    return [];
  }

  const derived: CampaignMapWarehouseItem[] = [];
  for (const [key, rawQty] of Object.entries(weapons)) {
    const qty = Number(rawQty);
    if (!Number.isFinite(qty) || qty <= 0) continue;

    const parts = key.split('.');
    if (parts.length >= 3 && parts[0] === 'weapons') {
      const cat = parts[1];
      if (!CATEGORY_LABELS[cat]) continue;
      const friendly = catalogMap.get(key) || parts.slice(2).join('.').replace(/_/g, ' ');
      derived.push({
        dcs_entity: key,
        name: friendly,
        category: cat,
        category_label: CATEGORY_LABELS[cat],
        quantity: Math.floor(qty),
      });
    }
  }

  derived.sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  );

  return derived;
}

function deriveAirframesFromRawAircraft(
  aircraft: Record<string, number> | Array<any> | undefined,
  airframesCatalogMap: Map<string, CampaignMapAirframeCatalogItem>
): CampaignMapWarehouseAirframe[] {
  if (!aircraft || Array.isArray(aircraft) || typeof aircraft !== 'object') {
    return [];
  }

  const derived: CampaignMapWarehouseAirframe[] = [];
  for (const [key, rawQty] of Object.entries(aircraft)) {
    const qty = Number(rawQty);
    if (!Number.isFinite(qty) || qty <= 0) continue;

    const known = airframesCatalogMap.get(key);
    derived.push({
      dcs_entity: key,
      name: known?.name || key,
      abbreviation: known?.abbreviation || null,
      squadron_id: known?.squadron_id ?? null,
      squadron_name: known?.squadron_name ?? null,
      squadron_abbreviation: known?.squadron_abbreviation ?? null,
      squadron_sort_order: known?.squadron_sort_order ?? null,
      squadron_logo: known?.squadron_logo ?? null,
      is_known: Boolean(known),
      quantity: Math.floor(qty),
    });
  }

  derived.sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  );

  return derived;
}

export const AirbaseWarehouseDrawer: React.FC<AirbaseWarehouseDrawerProps> = ({
  isOpen,
  onClose,
  zIndex = 1190,
  onFocus,
  apiBaseUrl,
  campaignIdOrSlug,
  airbase,
  airbases,
  onSelectAirbase,
  warehouseCatalog,
  airframesCatalog,
  canManageWarehouse = false,
  discordId,
  token,
}) => {
  const [report, setReport] = useState<CampaignMapWarehouseInventory | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<WarehousePrimaryTab>('airframes');
  const [airframeFilter, setAirframeFilter] = useState<AirframeFilterKey>('all');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilterKey>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState<SortMode>('name_asc');
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [editingEntity, setEditingEntity] = useState<string | null>(null);
  const [editQty, setEditQty] = useState('');
  const [isSavingItem, setIsSavingItem] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [addEntity, setAddEntity] = useState('');
  const [addQty, setAddQty] = useState('1');
  const [manageNotice, setManageNotice] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [failedLogos, setFailedLogos] = useState<Record<string, boolean>>({});
  const copyTimerRef = useRef<number | null>(null);
  const listScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const loadWarehouse = useCallback(
    async (forceRefresh = false, signal?: { cancelled: boolean }) => {
      if (!airbase?.name) return;
      setIsLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetchAirbaseWarehouse(
          apiBaseUrl,
          campaignIdOrSlug,
          airbase.name,
          {
            discordId,
            token,
            refresh: forceRefresh,
          }
        );
        if (signal?.cancelled) return;
        setReport(res);
      } catch (err: unknown) {
        if (signal?.cancelled) return;
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to fetch airbase warehouse inventory.';
        setErrorMsg(msg);
      } finally {
        if (!signal?.cancelled) {
          setIsLoading(false);
        }
      }
    },
    [apiBaseUrl, campaignIdOrSlug, airbase?.name, discordId, token]
  );

  const handleSelectMainTab = useCallback((nextTab: WarehousePrimaryTab) => {
    setActiveTab(nextTab);
    setEditingEntity(null);
    setShowAddForm(false);
    setAddEntity('');
    setAddQty(nextTab === 'airframes' ? '1' : '10');
    setSearchQuery('');
    setManageNotice(null);
  }, []);

  const handleSaveItemQuantity = async (
    dcsEntity: string,
    quantity: number,
    displayName?: string
  ) => {
    if (!airbase?.name || !dcsEntity.trim()) return;
    const safeQty = Math.max(0, Math.floor(quantity));
    const trimmedEntity = dcsEntity.trim();
    const label = displayName || trimmedEntity;
    setIsSavingItem(true);
    setErrorMsg(null);
    setManageNotice(null);
    try {
      const updated = await updateAirbaseWarehouseItem(
        apiBaseUrl,
        campaignIdOrSlug,
        {
          airbase: report?.airbase || airbase.name,
          dcs_entity: trimmedEntity,
          quantity: safeQty,
        },
        { discordId, token }
      );
      setReport(updated);
      setEditingEntity(null);
      setShowAddForm(false);
      setAddEntity('');
      setManageNotice(
        safeQty === 0
          ? `Removed ${label} (set to 0).`
          : `Updated ${label} to ${safeQty.toLocaleString()}.`
      );
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update warehouse quantity.');
    } finally {
      setIsSavingItem(false);
    }
  };

  useEffect(() => {
    if (!isOpen || !airbase?.name) return;
    const signal = { cancelled: false };
    setReport(null);
    setErrorMsg(null);
    setCopiedSummary(false);
    setEditingEntity(null);
    setShowAddForm(false);
    setAddEntity('');
    setManageNotice(null);
    void loadWarehouse(false, signal);
    return () => {
      signal.cancelled = true;
    };
  }, [isOpen, airbase?.name, loadWarehouse]);

  useEffect(() => {
    setCurrentPage(1);
  }, [airbase?.name, activeTab, airframeFilter, categoryFilter, searchQuery, sortMode, pageSize]);

  const sortedAirbases = useMemo(
    () => [...airbases].sort((a, b) => a.name.localeCompare(b.name)),
    [airbases]
  );

  const catalogNameMap = useMemo(() => {
    const map = new Map<string, string>();
    (warehouseCatalog || []).forEach((item) => {
      if (item.dcs_entity && item.name) {
        map.set(item.dcs_entity, item.name);
      }
    });
    return map;
  }, [warehouseCatalog]);

  const airframesCatalogMap = useMemo(() => {
    const map = new Map<string, CampaignMapAirframeCatalogItem>();
    (airframesCatalog || []).forEach((af) => {
      if (af.dcs_entity && !map.has(af.dcs_entity)) {
        map.set(af.dcs_entity, af);
      }
    });
    return map;
  }, [airframesCatalog]);

  const airframeSelectOptions = useMemo(() => {
    const seen = new Set<string>();
    const options: Array<{
      value: string;
      label: string;
      sublabel?: string;
      searchText?: string;
    }> = [];
    (airframesCatalog || []).forEach((af) => {
      const entity = (af.dcs_entity || '').trim();
      if (!entity || seen.has(entity)) return;
      seen.add(entity);
      options.push({
        value: entity,
        label: af.name,
        sublabel: af.squadron_name ? `${af.squadron_name} · ${entity}` : entity,
        searchText: [
          af.abbreviation,
          af.squadron_name,
          af.squadron_abbreviation,
          entity,
        ]
          .filter(Boolean)
          .join(' '),
      });
    });
    options.sort((a, b) =>
      a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' })
    );
    return options;
  }, [airframesCatalog]);

  const munitionSelectOptions = useMemo(() => {
    const seen = new Set<string>();
    const options: Array<{
      value: string;
      label: string;
      sublabel?: string;
    }> = [];
    (warehouseCatalog || []).forEach((c) => {
      const entity = (c.dcs_entity || '').trim();
      if (!entity || seen.has(entity)) return;
      seen.add(entity);
      options.push({
        value: entity,
        label: c.name,
        sublabel: entity,
      });
    });
    options.sort((a, b) =>
      a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' })
    );
    return options;
  }, [warehouseCatalog]);

  const allAirframes = useMemo<CampaignMapWarehouseAirframe[]>(() => {
    if (!report) return [];
    if (Array.isArray(report.airframes)) {
      return report.airframes;
    }
    return deriveAirframesFromRawAircraft(report.aircraft, airframesCatalogMap);
  }, [report, airframesCatalogMap]);

  const airframeSubtabs = useMemo(() => {
    const squadronMap = new Map<
      number,
      {
        id: number;
        label: string;
        fullName: string;
        sortOrder: number | null;
        logoUrl: string | null;
      }
    >();

    const register = (entry: {
      squadron_id?: number | null;
      squadron_name?: string | null;
      squadron_abbreviation?: string | null;
      squadron_sort_order?: number | null;
      squadron_logo?: string | null;
    }) => {
      const id = entry.squadron_id;
      if (!id) return;
      const existing = squadronMap.get(id);
      const abbr = entry.squadron_abbreviation?.trim();
      const fullName = entry.squadron_name?.trim();
      const sortOrder =
        typeof entry.squadron_sort_order === 'number'
          ? entry.squadron_sort_order
          : existing?.sortOrder ?? null;
      const logoUrl = entry.squadron_logo?.trim() || existing?.logoUrl || null;
      const label = abbr || fullName || existing?.label || `Squadron ${id}`;
      squadronMap.set(id, {
        id,
        label,
        fullName: fullName || existing?.fullName || label,
        sortOrder,
        logoUrl,
      });
    };

    (airframesCatalog || []).forEach(register);
    allAirframes.forEach(register);

    const sortedSquadrons = Array.from(squadronMap.values()).sort((a, b) => {
      const aOrder = a.sortOrder ?? Number.MAX_SAFE_INTEGER;
      const bOrder = b.sortOrder ?? Number.MAX_SAFE_INTEGER;
      if (aOrder !== bOrder) return aOrder - bOrder;
      return a.label.localeCompare(b.label, undefined, {
        numeric: true,
        sensitivity: 'base',
      });
    });

    return [
      {
        key: 'all' as AirframeFilterKey,
        kind: 'all' as const,
        label: 'All',
        title: 'All airframes',
        logoUrl: null as string | null,
      },
      ...sortedSquadrons.map((sq) => ({
        key: `sq:${sq.id}` as AirframeFilterKey,
        kind: 'squadron' as const,
        label: sq.label,
        title: sq.fullName,
        logoUrl: sq.logoUrl,
      })),
      {
        key: 'unassigned' as AirframeFilterKey,
        kind: 'unassigned' as const,
        label: 'Unassigned',
        title: 'Unassigned Airframes',
        logoUrl: null as string | null,
      },
    ];
  }, [airframesCatalog, allAirframes]);

  const airframeTabCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: allAirframes.length,
      unassigned: 0,
    };
    allAirframes.forEach((af) => {
      if (af.squadron_id) {
        const key = `sq:${af.squadron_id}`;
        counts[key] = (counts[key] || 0) + 1;
      } else {
        counts.unassigned += 1;
      }
    });
    return counts;
  }, [allAirframes]);

  const filteredAirframes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = allAirframes.filter((af) => {
      if (airframeFilter === 'unassigned') {
        if (af.squadron_id) return false;
      } else if (airframeFilter.startsWith('sq:')) {
        const targetSqId = Number(airframeFilter.slice(3));
        if (af.squadron_id !== targetSqId) return false;
      }
      if (!q) return true;
      return (
        af.name.toLowerCase().includes(q) ||
        af.dcs_entity.toLowerCase().includes(q) ||
        (af.abbreviation || '').toLowerCase().includes(q) ||
        (af.squadron_name || '').toLowerCase().includes(q) ||
        (af.squadron_abbreviation || '').toLowerCase().includes(q)
      );
    });

    const sorted = [...list];
    if (sortMode === 'qty_desc') {
      sorted.sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name));
    } else if (sortMode === 'qty_asc') {
      sorted.sort((a, b) => a.quantity - b.quantity || a.name.localeCompare(b.name));
    } else {
      sorted.sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
      );
    }

    return sorted;
  }, [allAirframes, airframeFilter, searchQuery, sortMode]);

  const totalVisibleAirframeQty = useMemo(
    () => filteredAirframes.reduce((sum, af) => sum + af.quantity, 0),
    [filteredAirframes]
  );

  const allItems = useMemo<CampaignMapWarehouseItem[]>(() => {
    if (!report) return [];
    if (Array.isArray(report.items)) {
      return report.items;
    }
    return deriveItemsFromRawWeapons(report.weapons, catalogNameMap);
  }, [report, catalogNameMap]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: allItems.length,
      missiles: 0,
      bombs: 0,
      nurs: 0,
      containers: 0,
      droptanks: 0,
    };

    if (Array.isArray(report?.categories) && report.categories.length > 0) {
      report.categories.forEach((cat) => {
        counts[cat.value] = cat.count;
      });
    } else {
      allItems.forEach((item) => {
        counts[item.category] = (counts[item.category] || 0) + 1;
      });
    }

    return counts;
  }, [allItems, report?.categories]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = allItems.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.dcs_entity.toLowerCase().includes(q)
      );
    });

    const sorted = [...list];
    if (sortMode === 'qty_desc') {
      sorted.sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name));
    } else if (sortMode === 'qty_asc') {
      sorted.sort((a, b) => a.quantity - b.quantity || a.name.localeCompare(b.name));
    } else {
      sorted.sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
      );
    }

    return sorted;
  }, [allItems, categoryFilter, searchQuery, sortMode]);

  const totalVisibleQty = useMemo(
    () => filteredItems.reduce((sum, item) => sum + item.quantity, 0),
    [filteredItems]
  );

  const isActiveTabUnlimited =
    activeTab === 'airframes'
      ? Boolean(report?.is_aircraft_unlimited)
      : Boolean(report?.is_unlimited);

  const handleCopySummary = useCallback(() => {
    if (!report || !airbase) return;
    const abLabel = `${airbase.name}${airbase.icao ? ` (${airbase.icao})` : ''}`;
    const lines: string[] = [
      `${abLabel} Warehouse — ${activeTab === 'airframes' ? 'Airframes' : 'Munitions'}`,
    ];

    if (activeTab === 'airframes') {
      if (report.is_aircraft_unlimited) {
        lines.push('Status: Unlimited Aircraft Stock');
      } else if (filteredAirframes.length === 0) {
        lines.push('No matching airframes in stock.');
      } else {
        filteredAirframes.forEach((af) => {
          lines.push(`- ${af.name}: ${af.quantity}`);
        });
      }
    } else if (report.is_unlimited) {
      lines.push('Status: Unlimited Weapon Stock');
    } else if (filteredItems.length === 0) {
      lines.push('No matching munitions in stock.');
    } else {
      filteredItems.forEach((item) => {
        lines.push(`- ${item.name}: ${item.quantity}`);
      });
    }

    navigator.clipboard
      .writeText(lines.join('\n'))
      .then(() => {
        setCopiedSummary(true);
        if (copyTimerRef.current) {
          window.clearTimeout(copyTimerRef.current);
        }
        copyTimerRef.current = window.setTimeout(() => {
          setCopiedSummary(false);
        }, 1800);
      })
      .catch(() => {});
  }, [report, airbase, activeTab, filteredAirframes, filteredItems]);

  const visibleCount =
    activeTab === 'airframes' ? filteredAirframes.length : filteredItems.length;
  const visibleTotalQty =
    activeTab === 'airframes' ? totalVisibleAirframeQty : totalVisibleQty;
  const totalPages = Math.max(1, Math.ceil(visibleCount / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);

  const paginatedAirframes = useMemo(
    () =>
      filteredAirframes.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredAirframes, safePage, pageSize]
  );

  const paginatedItems = useMemo(
    () => filteredItems.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredItems, safePage, pageSize]
  );

  if (!isOpen) return null;

  const isAvailable = report ? report.available !== false : false;
  const isRestricted = Boolean(report?.restricted);

  const statusPill = (() => {
    if (!report || isLoading) return null;
    if (isRestricted) {
      return (
        <span className="px-2.5 py-1 rounded-lg border text-[11px] font-mono shrink-0 bg-rose-950/50 border-rose-500/40 text-rose-300">
          Restricted
        </span>
      );
    }
    if (!isAvailable) {
      return (
        <span className="px-2.5 py-1 rounded-lg border text-[11px] font-mono shrink-0 bg-stone-900 border-stone-800 text-stone-400">
          Unavailable
        </span>
      );
    }
    if (isActiveTabUnlimited) {
      return (
        <span className="px-2.5 py-1 rounded-lg border text-[11px] font-mono shrink-0 bg-sky-500/15 border-sky-500/35 text-sky-300">
          Unlimited
        </span>
      );
    }
    return (
      <span className="px-2.5 py-1 rounded-lg border text-[11px] font-mono shrink-0 bg-amber-500/10 border-amber-500/30 text-amber-300">
        {report.cached ? 'Cached' : 'Live'}
      </span>
    );
  })();

  const subtitle = report?.server
    ? `Server: ${report.server}`
    : 'Airbase Airframes & Munitions';

  const activeAddOptions =
    activeTab === 'airframes' ? airframeSelectOptions : munitionSelectOptions;

  return (
    <FloatingToolWindow
      title={`${airbase?.name || 'Airbase'} Warehouse`}
      titleClassName="text-amber-300"
      subtitle={subtitle}
      icon={<Warehouse className="w-4 h-4 text-amber-400" weight="duotone" />}
      badge={
        airbase?.icao ? (
          <span className="px-2 py-0.5 rounded-md bg-stone-900 border border-stone-700 text-[10px] font-mono font-bold tracking-wider text-stone-200">
            {airbase.icao}
          </span>
        ) : undefined
      }
      headerActions={
        <button
          type="button"
          disabled={isLoading || !airbase?.name}
          onClick={() => void loadWarehouse(true)}
          title="Refresh live warehouse inventory"
          className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs text-amber-300 flex items-center gap-1 disabled:opacity-50 cursor-pointer"
        >
          <ArrowsClockwise
            className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
          />
          <span>Refresh</span>
        </button>
      }
      isOpen={isOpen}
      onClose={onClose}
      initialPos={{ x: 380, y: 95 }}
      widthClass="w-[620px] max-w-[94vw]"
      zIndex={zIndex}
      onFocus={onFocus}
    >
      {/* Pinned Top Airbase Switcher */}
      {sortedAirbases.length > 0 && (
        <div className="shrink-0 px-4 py-3 bg-stone-950/60 border-b border-stone-800/80 flex items-center gap-2.5">
          <select
            value={airbase?.name || ''}
            onChange={(e) => {
              const nextAb = sortedAirbases.find(
                (ab) => ab.name === e.target.value
              );
              if (nextAb) onSelectAirbase(nextAb);
            }}
            aria-label="Select airbase for warehouse inventory"
            className="flex-1 px-3 py-1.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/60"
          >
            {sortedAirbases.map((ab) => (
              <option key={`${ab.name}-${ab.icao || ''}`} value={ab.name}>
                {ab.icao ? `${ab.icao} — ${ab.name}` : ab.name}
              </option>
            ))}
          </select>
          {statusPill}
        </div>
      )}

      {/* Primary Two-Tab Bar + Contextual Sub-Tabs & Search/Sort Bar */}
      {!isLoading && !errorMsg && isAvailable && (
        <div className="shrink-0 bg-stone-950/40 border-b border-stone-800/80">
          {/* Top-level Tabs: AIRFRAMES | MUNITIONS */}
          <div className="grid grid-cols-2 gap-1.5 px-4 pt-2.5 pb-2 border-b border-stone-800/60">
            <button
              type="button"
              onClick={() => handleSelectMainTab('airframes')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold tracking-wider uppercase flex items-center justify-center gap-2 border transition-colors cursor-pointer ${
                activeTab === 'airframes'
                  ? 'bg-amber-500 text-stone-950 border-amber-400'
                  : 'bg-stone-900/90 hover:bg-stone-800 text-stone-300 border-stone-800'
              }`}
            >
              <AirplaneTilt className="w-3.5 h-3.5" weight="duotone" />
              <span>AIRFRAMES</span>
              <span
                className={`px-1.5 py-0.2 rounded text-[10px] font-mono tabular-nums ${
                  activeTab === 'airframes'
                    ? 'bg-stone-950/20 text-stone-950'
                    : 'bg-stone-950 text-stone-400'
                }`}
              >
                {allAirframes.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectMainTab('munitions')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold tracking-wider uppercase flex items-center justify-center gap-2 border transition-colors cursor-pointer ${
                activeTab === 'munitions'
                  ? 'bg-amber-500 text-stone-950 border-amber-400'
                  : 'bg-stone-900/90 hover:bg-stone-800 text-stone-300 border-stone-800'
              }`}
            >
              <Package className="w-3.5 h-3.5" weight="duotone" />
              <span>MUNITIONS</span>
              <span
                className={`px-1.5 py-0.2 rounded text-[10px] font-mono tabular-nums ${
                  activeTab === 'munitions'
                    ? 'bg-stone-950/20 text-stone-950'
                    : 'bg-stone-950 text-stone-400'
                }`}
              >
                {allItems.length}
              </span>
            </button>
          </div>

          <div className="px-4 py-2.5 space-y-2.5">
            {/* Sub-Tabs */}
            <div className="flex flex-wrap items-center gap-1.5">
              {activeTab === 'airframes'
                ? airframeSubtabs.map((tab) => {
                    const isActive = airframeFilter === tab.key;
                    const count = airframeTabCounts[tab.key] ?? 0;
                    const showPatch =
                      tab.kind === 'squadron' &&
                      Boolean(tab.logoUrl) &&
                      !failedLogos[tab.logoUrl!];
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        title={tab.title}
                        aria-label={tab.title}
                        onClick={() => setAirframeFilter(tab.key)}
                        className={`px-2 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-amber-500 text-stone-950 border-amber-400'
                            : 'bg-stone-900/90 hover:bg-stone-800 text-stone-300 border-stone-800'
                        }`}
                      >
                        {tab.kind === 'squadron' ? (
                          showPatch ? (
                            <img
                              src={tab.logoUrl!}
                              alt={tab.title}
                              onError={() =>
                                setFailedLogos((prev) => ({
                                  ...prev,
                                  [tab.logoUrl!]: true,
                                }))
                              }
                              className="w-6 h-6 object-contain rounded-sm"
                            />
                          ) : (
                            <span>{tab.label}</span>
                          )
                        ) : tab.kind === 'unassigned' ? (
                          <span
                            className={`w-6 h-6 rounded-full border border-dashed flex items-center justify-center ${
                              isActive
                                ? 'border-stone-950/60 bg-stone-950/15 text-stone-950'
                                : 'border-stone-600 bg-stone-950 text-stone-300'
                            }`}
                          >
                            <Asterisk className="w-3.5 h-3.5" weight="bold" />
                          </span>
                        ) : (
                          <span>{tab.label}</span>
                        )}
                        <span
                          className={`px-1.5 py-0.2 rounded text-[10px] font-mono tabular-nums ${
                            isActive
                              ? 'bg-stone-950/20 text-stone-950'
                              : 'bg-stone-950 text-stone-400'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })
                : CATEGORY_TABS.map((tab) => {
                    const isActive = categoryFilter === tab.key;
                    const count = categoryCounts[tab.key] ?? 0;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setCategoryFilter(tab.key)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-amber-500 text-stone-950 border-amber-400'
                            : 'bg-stone-900/90 hover:bg-stone-800 text-stone-300 border-stone-800'
                        }`}
                      >
                        <span>{tab.label}</span>
                        <span
                          className={`px-1.5 py-0.2 rounded text-[10px] font-mono tabular-nums ${
                            isActive
                              ? 'bg-stone-950/20 text-stone-950'
                              : 'bg-stone-950 text-stone-400'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
            </div>

            {/* Search & Sort */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <MagnifyingGlass className="w-3.5 h-3.5 text-stone-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    activeTab === 'airframes'
                      ? 'Search airframes, squadron, or DCS entity...'
                      : 'Search munitions or DCS entity...'
                  }
                  className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear warehouse search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-300 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                aria-label="Sort warehouse items"
                className="px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60"
              >
                <option value="name_asc">Name A–Z</option>
                <option value="qty_desc">Qty: High → Low</option>
                <option value="qty_asc">Qty: Low → High</option>
              </select>

              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                aria-label="Items per page"
                className="px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60"
              >
                <option value={10}>10 / page</option>
                <option value={25}>25 / page</option>
                <option value={50}>50 / page</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* Scrollable Main Content Body */}
      <div
        ref={listScrollRef}
        className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3"
      >
        {/* Loading State */}
        {isLoading && (
          <div className="p-8 rounded-xl bg-stone-900/70 border border-stone-800 flex flex-col items-center justify-center gap-2.5 text-xs text-stone-300">
            <ArrowsClockwise className="w-6 h-6 text-amber-400 animate-spin" />
            <span>Pulling warehouse inventory for {airbase?.name}…</span>
          </div>
        )}

        {/* Request Error */}
        {!isLoading && errorMsg && (
          <div className="p-4 rounded-xl bg-rose-950/30 border border-rose-500/40 space-y-2.5">
            <div className="flex items-start gap-2 text-xs text-rose-200">
              <WarningCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadWarehouse(true)}
              className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-xs font-semibold text-rose-200 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* Restricted Coalition Access */}
        {!isLoading && !errorMsg && report && isRestricted && (
          <div className="p-5 rounded-xl bg-rose-950/25 border border-rose-500/35 flex items-start gap-3 text-xs">
            <div className="w-9 h-9 rounded-lg bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4 text-rose-400" weight="duotone" />
            </div>
            <div>
              <div className="font-semibold text-rose-200">Access Restricted</div>
              <div className="text-stone-300 mt-0.5">
                {report.reason ||
                  'You do not have clearance to view this airbase warehouse.'}
              </div>
            </div>
          </div>
        )}

        {/* Unavailable State */}
        {!isLoading && !errorMsg && report && !isRestricted && !isAvailable && (
          <div className="p-4 rounded-xl bg-stone-900/80 border border-stone-800 space-y-3">
            <div className="flex items-start gap-2 text-xs text-stone-300">
              <WarningCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-stone-100">
                  Warehouse inventory unavailable
                </div>
                <div className="text-stone-400 mt-0.5">
                  {report.reason ||
                    'Warehouse inventory data is currently unavailable for this airbase.'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void loadWarehouse(true)}
              className="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-semibold text-stone-200 cursor-pointer"
            >
              Retry Warehouse Sync
            </button>
          </div>
        )}

        {/* Available Inventory */}
        {!isLoading && !errorMsg && report && isAvailable && (
          <>
            {activeTab === 'airframes' && report.is_aircraft_unlimited && (
              <div className="p-3.5 rounded-xl bg-sky-950/40 border border-sky-500/35 flex items-start gap-2.5 text-xs text-sky-200">
                <InfinityIcon className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" weight="bold" />
                <div>
                  <div className="font-bold text-sky-200">Unlimited Airframes</div>
                  <div className="text-sky-300/80 mt-0.5">
                    This airbase is configured with unlimited aircraft stock on the server.
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'munitions' && report.is_unlimited && (
              <div className="p-3.5 rounded-xl bg-sky-950/40 border border-sky-500/35 flex items-start gap-2.5 text-xs text-sky-200">
                <InfinityIcon className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" weight="bold" />
                <div>
                  <div className="font-bold text-sky-200">Unlimited Munitions &amp; Stores</div>
                  <div className="text-sky-300/80 mt-0.5">
                    This airbase is configured with unlimited weapon stock on the server.
                  </div>
                </div>
              </div>
            )}

            {canManageWarehouse && (
              <div className="rounded-xl bg-stone-900/80 border border-amber-500/30 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    Council Warehouse Controls
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddForm((v) => !v);
                      setAddEntity('');
                      setAddQty(activeTab === 'airframes' ? '1' : '10');
                    }}
                    className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" weight="bold" />
                    <span>
                      {showAddForm
                        ? 'Cancel'
                        : activeTab === 'airframes'
                          ? 'Add Airframe'
                          : 'Add Munition'}
                    </span>
                  </button>
                </div>

                {manageNotice && (
                  <div className="text-[11px] text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-2.5 py-1.5">
                    {manageNotice}
                  </div>
                )}

                {showAddForm && (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <SearchableSelect
                      className="flex-1 min-w-0"
                      value={addEntity}
                      onChange={setAddEntity}
                      placeholder={
                        activeTab === 'airframes'
                          ? 'Select airframe from catalog...'
                          : 'Select munition from catalog...'
                      }
                      searchPlaceholder={
                        activeTab === 'airframes'
                          ? 'Search airframe name, squadron, or DCS entity...'
                          : 'Search munition name or DCS entity...'
                      }
                      options={activeAddOptions}
                    />
                    <input
                      type="number"
                      min={0}
                      max={1000000}
                      value={addQty}
                      onChange={(e) => setAddQty(e.target.value)}
                      placeholder="Qty"
                      className="w-24 h-8 px-2 rounded-lg bg-stone-950 border border-stone-700 text-xs font-mono text-stone-100 focus:outline-none focus:border-amber-500/60"
                    />
                    <button
                      type="button"
                      disabled={isSavingItem || !addEntity}
                      onClick={() => {
                        const selectedLabel = activeAddOptions.find(
                          (opt) => opt.value === addEntity
                        )?.label;
                        void handleSaveItemQuantity(
                          addEntity,
                          Number(addQty) || 0,
                          selectedLabel
                        );
                      }}
                      className="h-8 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      {isSavingItem ? 'Saving...' : 'Set'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'airframes' ? (
              filteredAirframes.length === 0 ? (
                <div className="p-8 rounded-xl bg-stone-900/60 border border-stone-800 text-center space-y-1.5">
                  <AirplaneTilt className="w-7 h-7 text-stone-500 mx-auto" />
                  <div className="text-xs font-semibold text-stone-200">
                    {allAirframes.length === 0
                      ? report.is_aircraft_unlimited
                        ? 'No tracked limited airframe entries'
                        : 'No airframes currently in stock'
                      : 'No airframes matched your filter'}
                  </div>
                  <div className="text-[11px] text-stone-400">
                    {allAirframes.length === 0
                      ? 'Airframes with quantity greater than 0 will appear here.'
                      : 'Try clearing your search query or switching filter tabs.'}
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  {paginatedAirframes.map((af) => {
                    const isLowStock = af.quantity <= 2;
                    const squadronBadge =
                      af.squadron_abbreviation || af.squadron_name || 'Unassigned';
                    const iconColor = af.squadron_id ? 'text-sky-400' : 'text-stone-400';

                    return (
                      <div
                        key={af.dcs_entity}
                        className="px-3.5 py-2.5 rounded-xl bg-stone-900/75 border border-stone-800/90 hover:border-stone-700 transition-colors flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-stone-950 border border-stone-800 flex items-center justify-center shrink-0">
                            {af.squadron_logo && !failedLogos[af.squadron_logo] ? (
                              <img
                                src={af.squadron_logo}
                                alt={af.squadron_name || 'Squadron patch'}
                                onError={() =>
                                  setFailedLogos((prev) => ({
                                    ...prev,
                                    [af.squadron_logo!]: true,
                                  }))
                                }
                                className="w-6 h-6 object-contain"
                              />
                            ) : (
                              <AirplaneTilt className={`w-4 h-4 ${iconColor}`} weight="duotone" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-xs font-semibold text-stone-100 truncate">
                                {af.name}
                              </span>
                              <span
                                title={af.squadron_name || undefined}
                                className="px-1.5 py-0.2 rounded bg-stone-950 border border-stone-800 text-[10px] font-medium text-stone-400 shrink-0"
                              >
                                {squadronBadge}
                              </span>
                            </div>
                            <div className="text-[11px] font-mono text-stone-500 truncate mt-0.5">
                              {af.abbreviation && af.abbreviation !== af.name
                                ? `${af.abbreviation} · ${af.dcs_entity}`
                                : af.dcs_entity}
                            </div>
                          </div>
                        </div>

                        {canManageWarehouse && editingEntity === af.dcs_entity ? (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <input
                              type="number"
                              min={0}
                              max={1000000}
                              value={editQty}
                              onChange={(e) => setEditQty(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  void handleSaveItemQuantity(
                                    af.dcs_entity,
                                    Number(editQty) || 0,
                                    af.name
                                  );
                                } else if (e.key === 'Escape') {
                                  setEditingEntity(null);
                                }
                              }}
                              className="w-20 h-7 px-2 rounded-lg bg-stone-950 border border-amber-500/60 font-mono text-xs text-stone-100 focus:outline-none"
                              autoFocus
                            />
                            <button
                              type="button"
                              disabled={isSavingItem}
                              onClick={() =>
                                void handleSaveItemQuantity(
                                  af.dcs_entity,
                                  Number(editQty) || 0,
                                  af.name
                                )
                              }
                              className="h-7 px-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingEntity(null)}
                              className="p-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 cursor-pointer"
                              title="Cancel"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={!canManageWarehouse}
                              onClick={() => {
                                if (!canManageWarehouse) return;
                                setEditingEntity(af.dcs_entity);
                                setEditQty(String(af.quantity));
                              }}
                              title={canManageWarehouse ? 'Click to edit quantity' : undefined}
                              className={`px-2.5 py-1 rounded-lg border font-mono font-bold text-xs tabular-nums shrink-0 ${
                                isLowStock
                                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                                  : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                              } ${canManageWarehouse ? 'cursor-pointer hover:border-amber-400' : 'cursor-default'}`}
                            >
                              {af.quantity.toLocaleString()}
                            </button>
                            {canManageWarehouse && (
                              <button
                                type="button"
                                disabled={isSavingItem}
                                onClick={() =>
                                  void handleSaveItemQuantity(af.dcs_entity, 0, af.name)
                                }
                                title="Set quantity to 0 (remove)"
                                className="p-1.5 rounded-lg bg-stone-950 hover:bg-rose-500/20 border border-stone-800 hover:border-rose-500/40 text-stone-500 hover:text-rose-300 cursor-pointer disabled:opacity-50"
                              >
                                <Trash className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )
            ) : filteredItems.length === 0 ? (
              <div className="p-8 rounded-xl bg-stone-900/60 border border-stone-800 text-center space-y-1.5">
                <Package className="w-7 h-7 text-stone-500 mx-auto" />
                <div className="text-xs font-semibold text-stone-200">
                  {allItems.length === 0
                    ? report.is_unlimited
                      ? 'No tracked limited weapon entries'
                      : 'No munitions currently in stock'
                    : 'No munitions matched your filter'}
                </div>
                <div className="text-[11px] text-stone-400">
                  {allItems.length === 0
                    ? 'Stock items with quantity greater than 0 will appear here.'
                    : 'Try clearing your search query or switching category tabs.'}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {paginatedItems.map((item) => {
                  const isLowStock = item.quantity <= 5;
                  return (
                    <div
                      key={item.dcs_entity}
                      className="px-3.5 py-2.5 rounded-xl bg-stone-900/75 border border-stone-800/90 hover:border-stone-700 transition-colors flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-stone-950 border border-stone-800 flex items-center justify-center shrink-0">
                          {renderCategoryIcon(item.category)}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-xs font-semibold text-stone-100 truncate">
                              {item.name}
                            </span>
                            <span className="px-1.5 py-0.2 rounded bg-stone-950 border border-stone-800 text-[10px] font-medium text-stone-400 shrink-0">
                              {item.category_label}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-stone-500 truncate mt-0.5">
                            {item.dcs_entity}
                          </div>
                        </div>
                      </div>

                      {canManageWarehouse && editingEntity === item.dcs_entity ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <input
                            type="number"
                            min={0}
                            max={1000000}
                            value={editQty}
                            onChange={(e) => setEditQty(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                void handleSaveItemQuantity(
                                  item.dcs_entity,
                                  Number(editQty) || 0,
                                  item.name
                                );
                              } else if (e.key === 'Escape') {
                                setEditingEntity(null);
                              }
                            }}
                            className="w-20 h-7 px-2 rounded-lg bg-stone-950 border border-amber-500/60 font-mono text-xs text-stone-100 focus:outline-none"
                            autoFocus
                          />
                          <button
                            type="button"
                            disabled={isSavingItem}
                            onClick={() =>
                              void handleSaveItemQuantity(
                                item.dcs_entity,
                                Number(editQty) || 0,
                                item.name
                              )
                            }
                            className="h-7 px-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingEntity(null)}
                            className="p-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 cursor-pointer"
                            title="Cancel"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={!canManageWarehouse}
                            onClick={() => {
                              if (!canManageWarehouse) return;
                              setEditingEntity(item.dcs_entity);
                              setEditQty(String(item.quantity));
                            }}
                            title={canManageWarehouse ? 'Click to edit quantity' : undefined}
                            className={`px-2.5 py-1 rounded-lg border font-mono font-bold text-xs tabular-nums shrink-0 ${
                              isLowStock
                                ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                                : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                            } ${canManageWarehouse ? 'cursor-pointer hover:border-amber-400' : 'cursor-default'}`}
                          >
                            {item.quantity.toLocaleString()}
                          </button>
                          {canManageWarehouse && (
                            <button
                              type="button"
                              disabled={isSavingItem}
                              onClick={() =>
                                void handleSaveItemQuantity(item.dcs_entity, 0, item.name)
                              }
                              title="Set quantity to 0 (remove)"
                              className="p-1.5 rounded-lg bg-stone-950 hover:bg-rose-500/20 border border-stone-800 hover:border-rose-500/40 text-stone-500 hover:text-rose-300 cursor-pointer disabled:opacity-50"
                            >
                              <Trash className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {/* Pinned Pagination Bar */}
      {!isLoading && !errorMsg && report && isAvailable && visibleCount > pageSize && (
        <div className="shrink-0 px-4 pb-2.5 bg-stone-950/50">
          <PaginationBar
            currentPage={safePage}
            totalItems={visibleCount}
            pageSize={pageSize}
            itemLabel={activeTab === 'airframes' ? 'airframes' : 'munitions'}
            onPageChange={(page) => {
              setCurrentPage(page);
              listScrollRef.current?.scrollTo({ top: 0 });
            }}
          />
        </div>
      )}

      {/* Pinned Bottom Footer */}
      {!isLoading && !errorMsg && report && isAvailable && (
        <div className="shrink-0 px-4 py-3 bg-stone-950/70 border-t border-stone-800/80 flex items-center justify-between gap-3">
          <div className="text-[11px] font-mono text-stone-400 flex items-center gap-2">
            {report.fetched_at && (
              <span className="text-stone-500">
                Updated{' '}
                {new Date(report.fetched_at).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
                {' · '}
              </span>
            )}
            <span>
              {visibleCount} {visibleCount === 1 ? 'type' : 'types'} ·{' '}
              {visibleTotalQty.toLocaleString()} total
            </span>
          </div>

          <button
            type="button"
            onClick={handleCopySummary}
            className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-xs font-semibold text-amber-200 flex items-center gap-1.5 cursor-pointer"
          >
            {copiedSummary ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-300">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Summary</span>
              </>
            )}
          </button>
        </div>
      )}
    </FloatingToolWindow>
  );
};
