import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowsClockwise,
  ArrowsOut,
  Camera,
  CameraPlus,
  CaretLeft,
  CaretRight,
  Check,
  CheckCircle,
  Clock,
  Crop,
  DotsSixVertical,
  Eye,
  EyeSlash,
  Funnel,
  Images,
  MagnifyingGlass,
  NotePencil,
  PencilSimple,
  ShieldCheck,
  Shuffle,
  Trash,
  UploadSimple,
  User as UserIcon,
  Warehouse,
  WarningCircle,
  X,
  XCircle,
} from '@phosphor-icons/react';
import { FloatingModalWindow } from '../components/FloatingModalWindow';
import { HeroImageCropper } from '../components/HeroImageCropper';
import { HeroImageSubmitModal } from '../components/HeroImageSubmitModal';
import { PageHeader } from '../components/PageHeader';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import {
  approveHeroImage,
  approveHeroImageAlteration,
  cancelHeroImageAlteration,
  deleteHeroImage,
  fetchHeroGallery,
  fetchManagedHeroImages,
  HeroImagesCounts,
  HeroImageStatus,
  ManagedHeroImageItem,
  rejectHeroImage,
  rejectHeroImageAlteration,
  reorderHeroImages,
  requestHeroImageAlteration,
  updateHeroImage,
} from '../services/heroService';
import { formatShortDate } from '../utils/formatters';
import {
  buildOptimizedFilename,
  DEFAULT_HERO_CROP_TRANSFORM,
  extractDroppedImageFile,
  formatFileSize,
  HERO_FILE_ACCEPT,
  HeroCropTransform,
  LoadedHeroSourceImage,
  loadHeroSourceFromFile,
  loadRemoteHeroSource,
  PreparedHeroImage,
  renderCroppedOptimizedHeroImage,
} from '../utils/heroImageProcessing';
import { shuffleArray } from '../utils/heroRandomizer';

type HeroGalleryTab = 'gallery' | 'mine' | 'vetting';
type MySubmissionFilter = 'all' | 'pending' | 'approved' | 'rejected';

type HeroStatusFilter =
  | 'all'
  | 'pending'
  | 'alteration_requests'
  | 'approved'
  | 'benched'
  | 'rejected';

const QUICK_REJECTION_REASONS = [
  'HUD, FPS counter, or overlay clutter visible',
  'Resolution or framing does not fit the widescreen hero banner',
  'OPSEC / unreleased campaign or OPFOR asset visible',
  'Duplicate or near-identical screenshot already in rotation',
];

const EMPTY_COUNTS: HeroImagesCounts = {
  all: 0,
  pending: 0,
  approved: 0,
  active: 0,
  benched: 0,
  rejected: 0,
  alteration_requests: 0,
};

export const HeroGalleryManageView: React.FC = () => {
  const {
    memberProfile,
    userSession,
    settings,
    permissions,
    addNotification,
    refreshPendingHeroImagesCount,
    openMyHeroSubmissionsRequested,
    setOpenMyHeroSubmissionsRequested,
  } = useApp();

  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
  const heroPerms = permissions.crud.hero_images;
  const canSubmit = Boolean(heroPerms?.can_submit);
  const canManage = Boolean(heroPerms?.can_manage);
  const canApprove = Boolean(heroPerms?.can_approve);
  const canUpdate = Boolean(heroPerms?.can_update);
  const canDelete = Boolean(heroPerms?.can_delete);

  const [activeViewTab, setActiveViewTab] = useState<HeroGalleryTab>(() =>
    openMyHeroSubmissionsRequested ? 'mine' : canManage ? 'vetting' : 'gallery'
  );

  const [communityImages, setCommunityImages] = useState<ManagedHeroImageItem[]>([]);
  const [mySubmissions, setMySubmissions] = useState<ManagedHeroImageItem[]>([]);
  const [gallerySearchQuery, setGallerySearchQuery] = useState('');
  const [galleryTheatreFilter, setGalleryTheatreFilter] = useState<string>('all');
  const [galleryOnlyMine, setGalleryOnlyMine] = useState(false);
  const [mineStatusFilter, setMineStatusFilter] = useState<MySubmissionFilter>('all');
  const [mineSearchQuery, setMineSearchQuery] = useState('');

  const [images, setImages] = useState<ManagedHeroImageItem[]>([]);
  const [counts, setCounts] = useState<HeroImagesCounts>(EMPTY_COUNTS);
  const [theatres, setTheatres] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<HeroStatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [mutatingId, setMutatingId] = useState<number | null>(null);

  // Modals
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [droppedUploadFile, setDroppedUploadFile] = useState<File | null>(null);
  const [isViewFileDragging, setIsViewFileDragging] = useState(false);
  const viewFileDragDepthRef = useRef(0);
  const [isCropModalDragging, setIsCropModalDragging] = useState(false);
  const cropModalDragDepthRef = useRef(0);
  const [isOwnerModalDragging, setIsOwnerModalDragging] = useState(false);
  const ownerModalDragDepthRef = useRef(0);
  const hasManuallySwitchedTabRef = useRef(false);
  const [inspectedImage, setInspectedImage] = useState<ManagedHeroImageItem | null>(null);

  const [editingImage, setEditingImage] = useState<ManagedHeroImageItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCredit, setEditCredit] = useState('');
  const [editTheatre, setEditTheatre] = useState('');
  const [editCaption, setEditCaption] = useState('');
  const [editSortOrder, setEditSortOrder] = useState<number>(0);
  const [editIsActive, setEditIsActive] = useState<boolean>(true);
  const [editStatus, setEditStatus] = useState<HeroImageStatus>('pending');
  const [editError, setEditError] = useState<string | null>(null);

  const [rejectingImage, setRejectingImage] = useState<ManagedHeroImageItem | null>(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);

  const [deletingImage, setDeletingImage] = useState<ManagedHeroImageItem | null>(null);

  const [reviewingAlterationImage, setReviewingAlterationImage] =
    useState<ManagedHeroImageItem | null>(null);
  const [alterationDeclineReason, setAlterationDeclineReason] = useState('');
  const [showDeclineAlterationForm, setShowDeclineAlterationForm] = useState(false);
  const [alterationReviewError, setAlterationReviewError] = useState<string | null>(null);

  // Owner Edit / Alteration Request modal state (for My Submissions & Community Gallery)
  const [ownerEditingImage, setOwnerEditingImage] = useState<ManagedHeroImageItem | null>(null);
  const [ownerEditMode, setOwnerEditMode] = useState<'direct' | 'alteration'>('direct');
  const [ownerEditTitle, setOwnerEditTitle] = useState('');
  const [ownerEditCredit, setOwnerEditCredit] = useState('');
  const [ownerEditTheatre, setOwnerEditTheatre] = useState('');
  const [ownerEditCaption, setOwnerEditCaption] = useState('');
  const [ownerEditNote, setOwnerEditNote] = useState('');
  const [ownerEditSource, setOwnerEditSource] = useState<LoadedHeroSourceImage | null>(null);
  const [ownerEditCropTransform, setOwnerEditCropTransform] = useState<HeroCropTransform>({
    ...DEFAULT_HERO_CROP_TRANSFORM,
  });
  const [isOwnerEditCropping, setIsOwnerEditCropping] = useState(false);
  const [ownerEditPrepared, setOwnerEditPrepared] = useState<
    (PreparedHeroImage & { filename: string }) | null
  >(null);
  const [ownerClearProposedImage, setOwnerClearProposedImage] = useState(false);
  const [isPreparingOwnerImage, setIsPreparingOwnerImage] = useState(false);
  const [ownerEditError, setOwnerEditError] = useState<string | null>(null);
  const ownerEditFileInputRef = useRef<HTMLInputElement | null>(null);

  // Crop & Optimize existing image modal state
  const [croppingImage, setCroppingImage] = useState<ManagedHeroImageItem | null>(null);
  const [cropSource, setCropSource] = useState<LoadedHeroSourceImage | null>(null);
  const [cropTransform, setCropTransform] = useState<HeroCropTransform>({
    ...DEFAULT_HERO_CROP_TRANSFORM,
  });
  const [isLoadingCropSource, setIsLoadingCropSource] = useState(false);
  const [cropError, setCropError] = useState<string | null>(null);
  const cropFileInputRef = useRef<HTMLInputElement | null>(null);

  // Drag-and-drop reordering state & refs
  const [isSavingOrder, setIsSavingOrder] = useState(false);
  const canReorder =
    activeViewTab === 'vetting' &&
    canManage &&
    canUpdate &&
    !searchQuery.trim() &&
    mutatingId === null &&
    !isSavingOrder;
  const [draggedImageId, setDraggedImageId] = useState<number | null>(null);
  const [dragOverImageId, setDragOverImageId] = useState<number | null>(null);
  const [dragBlockedReason, setDragBlockedReason] = useState<string | null>(null);
  const [dragPointer, setDragPointer] = useState<{ x: number; y: number } | null>(null);
  const [orderSavedAt, setOrderSavedAt] = useState<number | null>(null);

  const dragStartRef = useRef<{
    imageId: number;
    startX: number;
    startY: number;
    active: boolean;
  } | null>(null);
  const dragOverImageIdRef = useRef<number | null>(null);
  const suppressNextClickRef = useRef(false);
  const handleDropImageRef = useRef<(fromId: number, targetId: number) => void>(() => {});
  const imagesRef = useRef<ManagedHeroImageItem[]>(images);
  imagesRef.current = images;

  const loadGallery = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const [galleryRes, managedRes] = await Promise.all([
        fetchHeroGallery(baseUrl, userSession?.accessToken),
        canManage
          ? fetchManagedHeroImages(baseUrl, {}, userSession?.accessToken)
          : Promise.resolve(null),
      ]);

      setCommunityImages(Array.isArray(galleryRes.images) ? galleryRes.images : []);
      setMySubmissions(Array.isArray(galleryRes.my_submissions) ? galleryRes.my_submissions : []);

      if (managedRes) {
        setImages(Array.isArray(managedRes.images) ? managedRes.images : []);
        setCounts(managedRes.counts || EMPTY_COUNTS);
        setTheatres(
          Array.isArray(managedRes.theatres)
            ? managedRes.theatres
            : Array.isArray(galleryRes.theatres)
              ? galleryRes.theatres
              : []
        );
      } else {
        setImages([]);
        setCounts(EMPTY_COUNTS);
        setTheatres(Array.isArray(galleryRes.theatres) ? galleryRes.theatres : []);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load Hero Gallery records.');
    } finally {
      setIsLoading(false);
    }
  }, [baseUrl, canManage, userSession?.accessToken]);

  useEffect(() => {
    void loadGallery();
  }, [loadGallery]);

  useEffect(() => {
    if (openMyHeroSubmissionsRequested) {
      setActiveViewTab('mine');
      setOpenMyHeroSubmissionsRequested(false);
    }
  }, [openMyHeroSubmissionsRequested, setOpenMyHeroSubmissionsRequested]);

  useEffect(() => {
    if (!canManage && activeViewTab === 'vetting') {
      setActiveViewTab('gallery');
    } else if (
      canManage &&
      !hasManuallySwitchedTabRef.current &&
      !openMyHeroSubmissionsRequested &&
      activeViewTab === 'gallery'
    ) {
      setActiveViewTab('vetting');
    }
  }, [activeViewTab, canManage, openMyHeroSubmissionsRequested]);

  useEffect(() => {
    const isFileDrag = (e: DragEvent) =>
      Boolean(e.dataTransfer?.types && Array.from(e.dataTransfer.types).includes('Files'));

    const handleWindowDragOver = (e: DragEvent) => {
      if (isFileDrag(e)) {
        e.preventDefault();
      }
    };
    const handleWindowDrop = (e: DragEvent) => {
      if (isFileDrag(e)) {
        e.preventDefault();
        viewFileDragDepthRef.current = 0;
        cropModalDragDepthRef.current = 0;
        ownerModalDragDepthRef.current = 0;
        setIsViewFileDragging(false);
        setIsCropModalDragging(false);
        setIsOwnerModalDragging(false);
      }
    };
    const handleWindowDragEnd = () => {
      viewFileDragDepthRef.current = 0;
      cropModalDragDepthRef.current = 0;
      ownerModalDragDepthRef.current = 0;
      setIsViewFileDragging(false);
      setIsCropModalDragging(false);
      setIsOwnerModalDragging(false);
    };

    window.addEventListener('dragover', handleWindowDragOver);
    window.addEventListener('drop', handleWindowDrop);
    window.addEventListener('dragend', handleWindowDragEnd);
    return () => {
      window.removeEventListener('dragover', handleWindowDragOver);
      window.removeEventListener('drop', handleWindowDrop);
      window.removeEventListener('dragend', handleWindowDragEnd);
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (deletingImage && mutatingId === null) {
        setDeletingImage(null);
      } else if (ownerEditingImage && mutatingId === null) {
        setOwnerEditingImage(null);
      } else if (reviewingAlterationImage && mutatingId === null) {
        setReviewingAlterationImage(null);
      } else if (rejectingImage && mutatingId === null) {
        setRejectingImage(null);
      } else if (croppingImage && mutatingId === null) {
        setCroppingImage(null);
      } else if (editingImage && mutatingId === null) {
        setEditingImage(null);
      } else if (inspectedImage) {
        setInspectedImage(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    croppingImage,
    deletingImage,
    editingImage,
    inspectedImage,
    mutatingId,
    ownerEditingImage,
    rejectingImage,
    reviewingAlterationImage,
  ]);

  useEffect(() => {
    if (!orderSavedAt) return;
    const timer = setTimeout(() => {
      setOrderSavedAt(null);
    }, 2500);
    return () => clearTimeout(timer);
  }, [orderSavedAt]);

  const handleDropImage = useCallback(
    async (fromId: number, targetId: number) => {
      dragOverImageIdRef.current = null;
      setDraggedImageId(null);
      setDragOverImageId(null);
      setDragPointer(null);

      if (!fromId || fromId === targetId || !canUpdate) {
        return;
      }

      const previousImages = imagesRef.current;
      const draggedItem = previousImages.find((item) => item.id === fromId);
      const targetItem = previousImages.find((item) => item.id === targetId);
      if (!draggedItem || !targetItem || draggedItem.status !== targetItem.status) {
        return;
      }

      const targetStatus = draggedItem.status;
      const groupItems = previousImages.filter((item) => item.status === targetStatus);
      const fromGroupIdx = groupItems.findIndex((item) => item.id === fromId);
      const toGroupIdx = groupItems.findIndex((item) => item.id === targetId);
      if (fromGroupIdx === -1 || toGroupIdx === -1 || fromGroupIdx === toGroupIdx) {
        return;
      }

      const reorderedGroup = [...groupItems];
      const [moved] = reorderedGroup.splice(fromGroupIdx, 1);
      reorderedGroup.splice(toGroupIdx, 0, moved);

      const updatedGroup = reorderedGroup.map((item, idx) => ({
        ...item,
        sort_order: idx + 1,
      }));
      const reorderedQueue = [...updatedGroup];
      const nextImages = previousImages.map((item) =>
        item.status === targetStatus ? (reorderedQueue.shift() ?? item) : item
      );

      setImages(nextImages);
      setIsSavingOrder(true);
      setErrorMsg(null);

      try {
        await reorderHeroImages(
          baseUrl,
          updatedGroup.map((item) => item.id),
          userSession?.accessToken
        );
        const orderLookup = new Map<number, number>(
          updatedGroup.map((item) => [item.id, item.sort_order])
        );
        setCommunityImages((prev) =>
          prev
            .map((item) =>
              orderLookup.has(item.id)
                ? { ...item, sort_order: orderLookup.get(item.id)! }
                : item
            )
            .sort((a, b) => a.sort_order - b.sort_order)
        );
        setOrderSavedAt(Date.now());
      } catch (err) {
        setImages(previousImages);
        setErrorMsg(err instanceof Error ? err.message : 'Failed to save new gallery order.');
      } finally {
        setIsSavingOrder(false);
      }
    },
    [baseUrl, canUpdate, userSession?.accessToken]
  );

  handleDropImageRef.current = handleDropImage;

  const handleStepReorder = useCallback(
    (img: ManagedHeroImageItem, direction: -1 | 1) => {
      if (!canReorder) return;
      const groupItems = imagesRef.current.filter((item) => item.status === img.status);
      const currentIdx = groupItems.findIndex((item) => item.id === img.id);
      const targetIdx = currentIdx + direction;
      if (currentIdx === -1 || targetIdx < 0 || targetIdx >= groupItems.length) return;
      const targetItem = groupItems[targetIdx];
      if (!targetItem) return;
      void handleDropImageRef.current(img.id, targetItem.id);
    },
    [canReorder]
  );

  const randomizeTargetInfo = useMemo(() => {
    if (statusFilter === 'pending') {
      return {
        label: 'Pending Review',
        count: images.filter((item) => item.status === 'pending').length,
      };
    }
    if (statusFilter === 'rejected') {
      return {
        label: 'Rejected',
        count: images.filter((item) => item.status === 'rejected').length,
      };
    }
    if (statusFilter === 'benched') {
      return {
        label: 'Benched',
        count: images.filter((item) => item.status === 'approved' && !item.is_active).length,
      };
    }
    if (statusFilter === 'approved') {
      return {
        label: 'Live in Rotation',
        count: images.filter((item) => item.status === 'approved' && item.is_active).length,
      };
    }
    return {
      label: 'Approved',
      count: images.filter((item) => item.status === 'approved').length,
    };
  }, [images, statusFilter]);

  const handleRandomizeOrder = useCallback(async () => {
    if (!canReorder) return;

    const shuffleDistinct = (items: ManagedHeroImageItem[]): ManagedHeroImageItem[] => {
      const next = shuffleArray(items);
      if (
        next.length >= 2 &&
        next.every((item, idx) => item.id === items[idx].id)
      ) {
        const swapIdx = 1 + Math.floor(Math.random() * (next.length - 1));
        [next[0], next[swapIdx]] = [next[swapIdx], next[0]];
      }
      return next;
    };

    const previousImages = imagesRef.current;
    let targetStatus: 'pending' | 'approved' | 'rejected' = 'approved';
    let reorderedGroup: ManagedHeroImageItem[] = [];

    if (statusFilter === 'pending' || statusFilter === 'rejected') {
      targetStatus = statusFilter;
      const groupItems = previousImages.filter((item) => item.status === statusFilter);
      if (groupItems.length < 2) return;
      reorderedGroup = shuffleDistinct(groupItems);
    } else {
      targetStatus = 'approved';
      const approvedItems = previousImages.filter((item) => item.status === 'approved');
      const activeItems = approvedItems.filter((item) => item.is_active);
      const benchedItems = approvedItems.filter((item) => !item.is_active);

      if (statusFilter === 'approved') {
        if (activeItems.length < 2) return;
        reorderedGroup = [...shuffleDistinct(activeItems), ...benchedItems];
      } else if (statusFilter === 'benched') {
        if (benchedItems.length < 2) return;
        reorderedGroup = [...activeItems, ...shuffleDistinct(benchedItems)];
      } else {
        if (approvedItems.length < 2) return;
        if (activeItems.length < 2 && benchedItems.length < 2) {
          reorderedGroup = shuffleDistinct(approvedItems);
        } else {
          reorderedGroup = [
            ...(activeItems.length >= 2 ? shuffleDistinct(activeItems) : activeItems),
            ...(benchedItems.length >= 2 ? shuffleDistinct(benchedItems) : benchedItems),
          ];
        }
      }
    }

    const updatedGroup = reorderedGroup.map((item, idx) => ({
      ...item,
      sort_order: idx + 1,
    }));
    const reorderedQueue = [...updatedGroup];
    const nextImages = previousImages.map((item) =>
      item.status === targetStatus ? (reorderedQueue.shift() ?? item) : item
    );

    setImages(nextImages);
    setIsSavingOrder(true);
    setErrorMsg(null);

    try {
      await reorderHeroImages(
        baseUrl,
        updatedGroup.map((item) => item.id),
        userSession?.accessToken
      );
      const orderLookup = new Map<number, number>(
        updatedGroup.map((item) => [item.id, item.sort_order])
      );
      setCommunityImages((prev) =>
        prev
          .map((item) =>
            orderLookup.has(item.id)
              ? { ...item, sort_order: orderLookup.get(item.id)! }
              : item
          )
          .sort((a, b) => a.sort_order - b.sort_order)
      );
      setOrderSavedAt(Date.now());
    } catch (err) {
      setImages(previousImages);
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save randomized gallery order.');
    } finally {
      setIsSavingOrder(false);
    }
  }, [baseUrl, canReorder, statusFilter, userSession?.accessToken]);

  useEffect(() => {
    const clearDragState = () => {
      dragStartRef.current = null;
      dragOverImageIdRef.current = null;
      setDraggedImageId(null);
      setDragOverImageId(null);
      setDragBlockedReason(null);
      setDragPointer(null);
    };

    if (!canReorder) {
      clearDragState();
      return;
    }

    const resolveImageIdAtPoint = (clientX: number, clientY: number): number | null => {
      const target = document.elementFromPoint(clientX, clientY);
      const directCard = target?.closest('[data-hero-card-id]') as HTMLElement | null;
      if (directCard) {
        const parsed = Number(directCard.getAttribute('data-hero-card-id'));
        if (Number.isFinite(parsed) && parsed > 0) {
          return parsed;
        }
      }

      // Fallback for grid gutters: check card rects with a small padding margin
      const cards = Array.from(document.querySelectorAll<HTMLElement>('[data-hero-card-id]'));
      const margin = 16;
      let bestId: number | null = null;
      let bestDistSq = Infinity;

      for (const el of cards) {
        const rect = el.getBoundingClientRect();
        if (
          clientX >= rect.left - margin &&
          clientX <= rect.right + margin &&
          clientY >= rect.top - margin &&
          clientY <= rect.bottom + margin
        ) {
          const cx = (rect.left + rect.right) / 2;
          const cy = (rect.top + rect.bottom) / 2;
          const distSq = (clientX - cx) ** 2 + (clientY - cy) ** 2;
          if (distSq < bestDistSq) {
            const parsed = Number(el.getAttribute('data-hero-card-id'));
            if (Number.isFinite(parsed) && parsed > 0) {
              bestDistSq = distSq;
              bestId = parsed;
            }
          }
        }
      }

      return bestId;
    };

    const handlePointerMove = (e: PointerEvent) => {
      const state = dragStartRef.current;
      if (!state) return;

      if (!state.active) {
        if (Math.hypot(e.clientX - state.startX, e.clientY - state.startY) < 6) {
          return;
        }
        state.active = true;
        setDraggedImageId(state.imageId);
        window.getSelection()?.removeAllRanges();
      }

      setDragPointer({ x: e.clientX, y: e.clientY });

      const mainEl = document.querySelector('main');
      if (mainEl) {
        const rect = mainEl.getBoundingClientRect();
        const edgeThreshold = 72;
        if (e.clientY < rect.top + edgeThreshold) {
          mainEl.scrollTop -= 12;
        } else if (e.clientY > rect.bottom - edgeThreshold) {
          mainEl.scrollTop += 12;
        }
      }

      const hoveredId = resolveImageIdAtPoint(e.clientX, e.clientY);
      let nextOverId: number | null = null;
      let nextBlockedReason: string | null = null;

      if (hoveredId && hoveredId !== state.imageId) {
        const draggedItem = imagesRef.current.find((item) => item.id === state.imageId);
        const hoveredItem = imagesRef.current.find((item) => item.id === hoveredId);
        if (draggedItem && hoveredItem) {
          if (draggedItem.status === hoveredItem.status) {
            nextOverId = hoveredId;
          } else {
            nextBlockedReason = 'Can only reorder within same status group';
          }
        }
      } else if (!hoveredId && dragOverImageIdRef.current !== null) {
        const gridEl = document.querySelector('[data-hero-grid="true"]');
        if (gridEl) {
          const gridRect = gridEl.getBoundingClientRect();
          if (
            e.clientX >= gridRect.left &&
            e.clientX <= gridRect.right &&
            e.clientY >= gridRect.top &&
            e.clientY <= gridRect.bottom
          ) {
            nextOverId = dragOverImageIdRef.current;
          }
        }
      }

      setDragBlockedReason(nextBlockedReason);
      if (dragOverImageIdRef.current !== nextOverId) {
        dragOverImageIdRef.current = nextOverId;
        setDragOverImageId(nextOverId);
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      const state = dragStartRef.current;
      if (!state) return;

      if (state.active) {
        suppressNextClickRef.current = true;
        setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 0);

        const pointTargetId = resolveImageIdAtPoint(e.clientX, e.clientY);
        let targetId: number | null = null;
        if (pointTargetId && pointTargetId !== state.imageId) {
          const draggedItem = imagesRef.current.find((item) => item.id === state.imageId);
          const pointItem = imagesRef.current.find((item) => item.id === pointTargetId);
          if (draggedItem && pointItem && draggedItem.status === pointItem.status) {
            targetId = pointTargetId;
          }
        }
        if (targetId === null) {
          targetId = dragOverImageIdRef.current;
        }

        if (targetId && targetId !== state.imageId) {
          dragStartRef.current = null;
          void handleDropImageRef.current(state.imageId, targetId);
          return;
        }
        clearDragState();
        return;
      }

      dragStartRef.current = null;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        clearDragState();
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', clearDragState);
    window.addEventListener('blur', clearDragState);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', clearDragState);
      window.removeEventListener('blur', clearDragState);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [canReorder]);

  const handleCardPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    imageId: number
  ) => {
    if (!canReorder || e.button !== 0) return;

    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-hero-drag-handle]')) {
      e.preventDefault();
      window.getSelection()?.removeAllRanges();
      dragStartRef.current = {
        imageId,
        startX: e.clientX,
        startY: e.clientY,
        active: true,
      };
      setDraggedImageId(imageId);
      setDragPointer({ x: e.clientX, y: e.clientY });
      return;
    }

    if (target?.closest('button, a, input, select, textarea')) {
      return;
    }

    dragStartRef.current = {
      imageId,
      startX: e.clientX,
      startY: e.clientY,
      active: false,
    };
  };

  const filteredImages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return images.filter((img) => {
      if (statusFilter === 'pending' && img.status !== 'pending') return false;
      if (statusFilter === 'alteration_requests' && !img.pending_alteration_request) {
        return false;
      }
      if (statusFilter === 'approved' && !(img.status === 'approved' && img.is_active)) {
        return false;
      }
      if (statusFilter === 'benched' && !(img.status === 'approved' && !img.is_active)) {
        return false;
      }
      if (statusFilter === 'rejected' && img.status !== 'rejected') return false;

      if (q) {
        const haystack = [
          img.title,
          img.credit,
          img.callsign_credit,
          img.theatre,
          img.caption,
          img.submitted_by_name,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [images, searchQuery, statusFilter]);

  const openEditModal = (img: ManagedHeroImageItem) => {
    setEditingImage(img);
    setEditTitle(img.title || '');
    setEditCredit(img.callsign_credit || '');
    setEditTheatre(img.theatre || '');
    setEditCaption(img.caption || '');
    setEditSortOrder(Number(img.sort_order || 0));
    setEditIsActive(Boolean(img.is_active));
    setEditStatus(
      img.status === 'approved' || img.status === 'rejected' ? img.status : 'pending'
    );
    setEditError(null);
  };

  const openRejectModal = (img: ManagedHeroImageItem) => {
    setRejectingImage(img);
    setRejectionReason(img.rejection_reason || '');
    setRejectError(null);
  };

  const openCropModal = async (img: ManagedHeroImageItem) => {
    if (!canUpdate) return;
    setCroppingImage(img);
    setCropSource(null);
    setCropError(null);
    setIsLoadingCropSource(true);
    try {
      const loaded = await loadRemoteHeroSource(
        img.image_url,
        `${img.title || 'hero-image'}.webp`,
        userSession?.accessToken
      );
      setCropSource(loaded);
      setCropTransform({ ...DEFAULT_HERO_CROP_TRANSFORM });
    } catch (err) {
      setCropError(
        err instanceof Error ? err.message : 'Unable to load this screenshot for cropping.'
      );
    } finally {
      setIsLoadingCropSource(false);
    }
  };

  const handleCropReplacementFile = async (file: File | null | undefined) => {
    if (!file) return;
    setCropError(null);
    setIsLoadingCropSource(true);
    try {
      const loaded = await loadHeroSourceFromFile(file);
      setCropSource(loaded);
      setCropTransform({ ...DEFAULT_HERO_CROP_TRANSFORM });
    } catch (err) {
      setCropError(err instanceof Error ? err.message : 'Unable to load replacement image.');
    } finally {
      setIsLoadingCropSource(false);
    }
  };

  const handleSaveCrop = async () => {
    if (!croppingImage || !cropSource || !canUpdate || mutatingId !== null) return;
    setCropError(null);
    setMutatingId(croppingImage.id);
    try {
      const prepared = await renderCroppedOptimizedHeroImage(
        cropSource.src,
        cropTransform,
        cropSource.originalSizeBytes
      );
      const filename = buildOptimizedFilename(
        cropSource.filename || croppingImage.title || 'hero-screenshot',
        prepared.format
      );

      const res = await updateHeroImage(
        baseUrl,
        croppingImage.id,
        {
          image_data_url: prepared.dataUrl,
          filename,
        },
        userSession?.accessToken
      );

      if (inspectedImage?.id === croppingImage.id) {
        setInspectedImage(res.image);
      }
      if (editingImage?.id === croppingImage.id) {
        setEditingImage(res.image);
      }
      setCroppingImage(null);
      setCropSource(null);
      await loadGallery();
      addNotification({
        title: 'Hero Image Cropped & Optimized',
        message: `Saved ${prepared.width}×${prepared.height} (${formatFileSize(prepared.sizeBytes)} ${prepared.format.toUpperCase()}) for "${res.image.title}".`,
        category: 'app',
        actionTab: 'hero_images',
      });
    } catch (err) {
      setCropError(
        err instanceof Error ? err.message : 'Failed to save cropped hero screenshot.'
      );
    } finally {
      setMutatingId(null);
    }
  };

  const handleApprove = async (img: ManagedHeroImageItem) => {
    if (!canApprove || mutatingId !== null) return;
    setMutatingId(img.id);
    try {
      const res = await approveHeroImage(baseUrl, img.id, userSession?.accessToken);
      if (inspectedImage?.id === img.id) {
        setInspectedImage(res.image);
      }
      await loadGallery();
      await refreshPendingHeroImagesCount();
      addNotification({
        title: 'Screenshot Approved',
        message: `"${res.image.title}" is now approved and live on the Home banner.`,
        category: 'app',
        actionTab: 'hero_images',
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to approve screenshot.');
    } finally {
      setMutatingId(null);
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectingImage || !canApprove || mutatingId !== null) return;
    if (!rejectionReason.trim()) {
      setRejectError('Please provide a reason for rejecting this submission.');
      return;
    }

    setRejectError(null);
    setMutatingId(rejectingImage.id);
    try {
      const res = await rejectHeroImage(
        baseUrl,
        rejectingImage.id,
        rejectionReason.trim(),
        userSession?.accessToken
      );
      if (inspectedImage?.id === rejectingImage.id) {
        setInspectedImage(res.image);
      }
      setRejectingImage(null);
      await loadGallery();
      await refreshPendingHeroImagesCount();
      addNotification({
        title: 'Screenshot Rejected',
        message: `"${res.image.title}" was marked as rejected.`,
        category: 'app',
        actionTab: 'hero_images',
      });
    } catch (err) {
      setRejectError(err instanceof Error ? err.message : 'Failed to reject screenshot.');
    } finally {
      setMutatingId(null);
    }
  };

  const handleToggleActive = async (img: ManagedHeroImageItem) => {
    if (!canUpdate || mutatingId !== null) return;
    setMutatingId(img.id);
    try {
      const res = await updateHeroImage(
        baseUrl,
        img.id,
        { is_active: !img.is_active },
        userSession?.accessToken
      );
      if (inspectedImage?.id === img.id) {
        setInspectedImage(res.image);
      }
      await loadGallery();
      addNotification({
        title: res.image.is_active ? 'Screenshot Activated' : 'Screenshot Benched',
        message: res.image.is_active
          ? `"${res.image.title}" returned to the live Home rotation.`
          : `"${res.image.title}" has been temporarily benched from Home rotation.`,
        category: 'app',
        actionTab: 'hero_images',
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update rotation status.');
    } finally {
      setMutatingId(null);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingImage || !canUpdate || mutatingId !== null) return;
    if (!editTitle.trim()) {
      setEditError('Title is required.');
      return;
    }

    setEditError(null);
    setMutatingId(editingImage.id);
    try {
      const payload: Parameters<typeof updateHeroImage>[2] = {
        title: editTitle.trim(),
        callsign_credit: editCredit.trim() || null,
        theatre: editTheatre.trim() || null,
        caption: editCaption.trim() || null,
        sort_order: Number.isFinite(editSortOrder) ? Math.max(0, Math.round(editSortOrder)) : 0,
        is_active: editIsActive,
      };
      if (canApprove) {
        payload.status = editStatus;
      }

      const res = await updateHeroImage(
        baseUrl,
        editingImage.id,
        payload,
        userSession?.accessToken
      );
      if (inspectedImage?.id === editingImage.id) {
        setInspectedImage(res.image);
      }
      setEditingImage(null);
      await loadGallery();
      await refreshPendingHeroImagesCount();
      addNotification({
        title: 'Hero Image Updated',
        message: `Saved changes to "${res.image.title}".`,
        category: 'app',
        actionTab: 'hero_images',
      });
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Failed to save changes.');
    } finally {
      setMutatingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingImage || mutatingId !== null) return;
    const isOwnerDeletingUnapproved =
      deletingImage.status !== 'approved' &&
      mySubmissions.some((item) => item.id === deletingImage.id);
    if (!canDelete && !isOwnerDeletingUnapproved) return;

    setMutatingId(deletingImage.id);
    const targetTitle = deletingImage.title;
    const targetId = deletingImage.id;
    try {
      await deleteHeroImage(baseUrl, targetId, userSession?.accessToken);
      if (inspectedImage?.id === targetId) {
        setInspectedImage(null);
      }
      setDeletingImage(null);
      await loadGallery();
      if (canManage) {
        await refreshPendingHeroImagesCount();
      }
      addNotification({
        title: 'Screenshot Deleted',
        message: `"${targetTitle}" has been removed from the Hero Gallery.`,
        category: 'app',
        actionTab: 'hero_images',
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete screenshot.');
      setDeletingImage(null);
    } finally {
      setMutatingId(null);
    }
  };

  const openOwnerEditModal = (img: ManagedHeroImageItem) => {
    const mode: 'direct' | 'alteration' = img.status === 'approved' ? 'alteration' : 'direct';
    const pendingAlt = mode === 'alteration' ? img.pending_alteration_request : null;

    setOwnerEditingImage(img);
    setOwnerEditMode(mode);
    setOwnerEditTitle(pendingAlt?.title ?? img.title ?? '');
    setOwnerEditCredit(pendingAlt ? (pendingAlt.callsign_credit ?? '') : (img.callsign_credit ?? ''));
    setOwnerEditTheatre(pendingAlt ? (pendingAlt.theatre ?? '') : (img.theatre ?? ''));
    setOwnerEditCaption(pendingAlt ? (pendingAlt.caption ?? '') : (img.caption ?? ''));
    setOwnerEditNote(pendingAlt?.request_note ?? '');
    setOwnerEditSource(null);
    setOwnerEditPrepared(null);
    setOwnerEditCropTransform({ ...DEFAULT_HERO_CROP_TRANSFORM });
    setIsOwnerEditCropping(false);
    setOwnerClearProposedImage(false);
    setOwnerEditError(null);
  };

  const handleOwnerRecropCurrent = async () => {
    if (!ownerEditingImage || isPreparingOwnerImage || mutatingId !== null) return;
    setOwnerEditError(null);
    setIsPreparingOwnerImage(true);
    try {
      const targetUrl =
        ownerEditMode === 'alteration' &&
        !ownerClearProposedImage &&
        ownerEditingImage.pending_alteration_request?.image_url
          ? ownerEditingImage.pending_alteration_request.image_url
          : ownerEditingImage.image_url;
      const loaded = await loadRemoteHeroSource(
        targetUrl,
        `${ownerEditingImage.title || 'hero-image'}.webp`,
        userSession?.accessToken
      );
      setOwnerEditSource(loaded);
      setOwnerEditCropTransform({ ...DEFAULT_HERO_CROP_TRANSFORM });
      setOwnerEditPrepared(null);
      setOwnerClearProposedImage(false);
      setIsOwnerEditCropping(true);
    } catch (err) {
      setOwnerEditError(
        err instanceof Error ? err.message : 'Unable to load current screenshot for re-cropping.'
      );
    } finally {
      setIsPreparingOwnerImage(false);
    }
  };

  const handleOwnerReplacementFile = async (file: File | null | undefined) => {
    if (!file) return;
    setOwnerEditError(null);
    setIsPreparingOwnerImage(true);
    try {
      const loaded = await loadHeroSourceFromFile(file);
      setOwnerEditSource(loaded);
      setOwnerEditCropTransform({ ...DEFAULT_HERO_CROP_TRANSFORM });
      setOwnerEditPrepared(null);
      setOwnerClearProposedImage(false);
      setIsOwnerEditCropping(true);
    } catch (err) {
      setOwnerEditError(err instanceof Error ? err.message : 'Unable to load replacement image.');
    } finally {
      setIsPreparingOwnerImage(false);
    }
  };

  const handleApplyOwnerCrop = async () => {
    if (!ownerEditSource || isPreparingOwnerImage) return;
    setOwnerEditError(null);
    setIsPreparingOwnerImage(true);
    try {
      const prepared = await renderCroppedOptimizedHeroImage(
        ownerEditSource.src,
        ownerEditCropTransform,
        ownerEditSource.originalSizeBytes
      );
      setOwnerEditPrepared({
        ...prepared,
        filename: buildOptimizedFilename(ownerEditSource.filename, prepared.format),
      });
      setOwnerClearProposedImage(false);
      setIsOwnerEditCropping(false);
    } catch (err) {
      setOwnerEditError(err instanceof Error ? err.message : 'Unable to apply crop.');
    } finally {
      setIsPreparingOwnerImage(false);
    }
  };

  const handleSaveOwnerEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ownerEditingImage || mutatingId !== null || isPreparingOwnerImage) return;
    if (!ownerEditTitle.trim()) {
      setOwnerEditError('Title is required.');
      return;
    }

    setOwnerEditError(null);
    setMutatingId(ownerEditingImage.id);
    try {
      let prepared = ownerEditPrepared;
      if (isOwnerEditCropping && ownerEditSource) {
        const rendered = await renderCroppedOptimizedHeroImage(
          ownerEditSource.src,
          ownerEditCropTransform,
          ownerEditSource.originalSizeBytes
        );
        prepared = {
          ...rendered,
          filename: buildOptimizedFilename(ownerEditSource.filename, rendered.format),
        };
        setOwnerEditPrepared(prepared);
        setIsOwnerEditCropping(false);
      }

      if (ownerEditMode === 'direct') {
        const res = await updateHeroImage(
          baseUrl,
          ownerEditingImage.id,
          {
            title: ownerEditTitle.trim(),
            callsign_credit: ownerEditCredit.trim() || null,
            theatre: ownerEditTheatre.trim() || null,
            caption: ownerEditCaption.trim() || null,
            ...(prepared
              ? { image_data_url: prepared.dataUrl, filename: prepared.filename }
              : {}),
          },
          userSession?.accessToken
        );
        if (inspectedImage?.id === res.image.id) {
          setInspectedImage(res.image);
        }
        setOwnerEditingImage(null);
        await loadGallery();
        if (canManage) {
          await refreshPendingHeroImagesCount();
        }
        addNotification({
          title:
            ownerEditingImage.status === 'rejected'
              ? 'Submission Updated & Resubmitted'
              : 'Submission Updated',
          message: res.message || `Saved changes to "${res.image.title}".`,
          category: 'app',
          actionTab: 'hero_images',
          metadata: { openHeroSubmissions: true },
        });
      } else {
        const res = await requestHeroImageAlteration(
          baseUrl,
          ownerEditingImage.id,
          {
            title: ownerEditTitle.trim(),
            callsign_credit: ownerEditCredit.trim() || null,
            theatre: ownerEditTheatre.trim() || null,
            caption: ownerEditCaption.trim() || null,
            request_note: ownerEditNote.trim() || null,
            ...(prepared
              ? { image_data_url: prepared.dataUrl, filename: prepared.filename }
              : {}),
            ...(ownerClearProposedImage && !prepared ? { clear_proposed_image: true } : {}),
          },
          userSession?.accessToken
        );
        if (inspectedImage?.id === res.image.id) {
          setInspectedImage(res.image);
        }
        setOwnerEditingImage(null);
        await loadGallery();
        if (canManage) {
          await refreshPendingHeroImagesCount();
        }
        addNotification({
          title: 'Alteration Request Sent',
          message:
            res.message ||
            `Your alteration request for "${res.image.title}" has been queued for Council review.`,
          category: 'app',
          actionTab: 'hero_images',
          metadata: { openHeroSubmissions: true },
        });
      }
    } catch (err) {
      setOwnerEditError(err instanceof Error ? err.message : 'Unable to save changes.');
    } finally {
      setMutatingId(null);
    }
  };

  const handleWithdrawOwnAlteration = async (img: ManagedHeroImageItem) => {
    if (mutatingId !== null) return;
    setMutatingId(img.id);
    try {
      const res = await cancelHeroImageAlteration(baseUrl, img.id, userSession?.accessToken);
      if (inspectedImage?.id === img.id) {
        setInspectedImage(res.image);
      }
      await loadGallery();
      if (canManage) {
        await refreshPendingHeroImagesCount();
      }
      addNotification({
        title: 'Alteration Request Withdrawn',
        message: `Withdrew your pending alteration request for "${img.title}".`,
        category: 'app',
        actionTab: 'hero_images',
        metadata: { openHeroSubmissions: true },
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to withdraw alteration request.');
    } finally {
      setMutatingId(null);
    }
  };

  const openAlterationReviewModal = (img: ManagedHeroImageItem) => {
    setReviewingAlterationImage(img);
    setAlterationDeclineReason('');
    setShowDeclineAlterationForm(false);
    setAlterationReviewError(null);
  };

  const handleApproveAlteration = async () => {
    if (!reviewingAlterationImage || !canApprove || mutatingId !== null) return;
    setAlterationReviewError(null);
    setMutatingId(reviewingAlterationImage.id);
    try {
      const res = await approveHeroImageAlteration(
        baseUrl,
        reviewingAlterationImage.id,
        undefined,
        userSession?.accessToken
      );
      if (inspectedImage?.id === reviewingAlterationImage.id) {
        setInspectedImage(res.image);
      }
      setReviewingAlterationImage(null);
      await loadGallery();
      await refreshPendingHeroImagesCount();
      addNotification({
        title: 'Alteration Request Approved',
        message: `Applied requested changes to "${res.image.title}".`,
        category: 'app',
        actionTab: 'hero_images',
      });
    } catch (err) {
      setAlterationReviewError(
        err instanceof Error ? err.message : 'Failed to approve alteration request.'
      );
    } finally {
      setMutatingId(null);
    }
  };

  const handleDeclineAlteration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewingAlterationImage || !canApprove || mutatingId !== null) return;
    if (!alterationDeclineReason.trim()) {
      setAlterationReviewError('Please provide a reason for declining this alteration request.');
      return;
    }
    setAlterationReviewError(null);
    setMutatingId(reviewingAlterationImage.id);
    try {
      const res = await rejectHeroImageAlteration(
        baseUrl,
        reviewingAlterationImage.id,
        alterationDeclineReason.trim(),
        userSession?.accessToken
      );
      if (inspectedImage?.id === reviewingAlterationImage.id) {
        setInspectedImage(res.image);
      }
      setReviewingAlterationImage(null);
      await loadGallery();
      await refreshPendingHeroImagesCount();
      addNotification({
        title: 'Alteration Request Declined',
        message: `Declined requested changes for "${res.image.title}".`,
        category: 'app',
        actionTab: 'hero_images',
      });
    } catch (err) {
      setAlterationReviewError(
        err instanceof Error ? err.message : 'Failed to decline alteration request.'
      );
    } finally {
      setMutatingId(null);
    }
  };

  const toggleKpiFilter = (next: HeroStatusFilter) => {
    setStatusFilter((prev) => (prev === next ? 'all' : next));
  };

  const filterPills: Array<{ id: HeroStatusFilter; label: string; count: number }> = [
    { id: 'all', label: 'All Submissions', count: counts.all },
    { id: 'pending', label: 'Pending Review', count: counts.pending },
    {
      id: 'alteration_requests',
      label: 'Alteration Requests',
      count: Number(counts.alteration_requests || 0),
    },
    { id: 'approved', label: 'Live in Rotation', count: counts.active },
    { id: 'benched', label: 'Benched', count: counts.benched },
    { id: 'rejected', label: 'Rejected', count: counts.rejected },
  ];

  const mySubmissionIds = useMemo(
    () => new Set(mySubmissions.map((item) => item.id)),
    [mySubmissions]
  );

  const availableGalleryTheatres = useMemo(() => {
    const unique = new Set<string>();
    communityImages.forEach((img) => {
      if (img.theatre && img.theatre.trim()) {
        unique.add(img.theatre.trim());
      }
    });
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [communityImages]);

  const filteredCommunityImages = useMemo(() => {
    const q = gallerySearchQuery.trim().toLowerCase();
    return communityImages.filter((img) => {
      if (galleryOnlyMine && !mySubmissionIds.has(img.id)) return false;
      if (galleryTheatreFilter !== 'all' && (img.theatre || '').trim() !== galleryTheatreFilter) {
        return false;
      }
      if (q) {
        const haystack = [
          img.title,
          img.credit,
          img.callsign_credit,
          img.theatre,
          img.caption,
          img.submitted_by_name,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    communityImages,
    galleryOnlyMine,
    gallerySearchQuery,
    galleryTheatreFilter,
    mySubmissionIds,
  ]);

  const mySubmissionCounts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    let alterationPending = 0;
    mySubmissions.forEach((item) => {
      if (item.status === 'approved') approved += 1;
      else if (item.status === 'rejected') rejected += 1;
      else pending += 1;
      if (item.pending_alteration_request) alterationPending += 1;
    });
    return {
      all: mySubmissions.length,
      pending,
      approved,
      rejected,
      alterationPending,
    };
  }, [mySubmissions]);

  const filteredMySubmissions = useMemo(() => {
    const q = mineSearchQuery.trim().toLowerCase();
    return mySubmissions.filter((item) => {
      if (mineStatusFilter === 'pending' && item.status !== 'pending') return false;
      if (mineStatusFilter === 'approved' && item.status !== 'approved') return false;
      if (mineStatusFilter === 'rejected' && item.status !== 'rejected') return false;
      if (q) {
        const haystack = [item.title, item.credit, item.callsign_credit, item.theatre, item.caption]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [mineSearchQuery, mineStatusFilter, mySubmissions]);

  const vettingBadgeCount = Number(counts.pending || 0) + Number(counts.alteration_requests || 0);

  const hasOpenModal = Boolean(
    isUploadModalOpen ||
      inspectedImage ||
      editingImage ||
      rejectingImage ||
      deletingImage ||
      reviewingAlterationImage ||
      ownerEditingImage ||
      croppingImage
  );

  const handleViewDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (!canSubmit || hasOpenModal) return;
    if (!e.dataTransfer?.types || !Array.from(e.dataTransfer.types).includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    viewFileDragDepthRef.current += 1;
    setIsViewFileDragging(true);
  };

  const handleViewDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!canSubmit || hasOpenModal) return;
    if (!e.dataTransfer?.types || !Array.from(e.dataTransfer.types).includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleViewDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!canSubmit || hasOpenModal) return;
    e.preventDefault();
    e.stopPropagation();
    viewFileDragDepthRef.current = Math.max(0, viewFileDragDepthRef.current - 1);
    if (viewFileDragDepthRef.current === 0) {
      setIsViewFileDragging(false);
    }
  };

  const handleViewDrop = (e: React.DragEvent<HTMLDivElement>) => {
    viewFileDragDepthRef.current = 0;
    setIsViewFileDragging(false);
    if (!canSubmit || hasOpenModal) return;
    const file = extractDroppedImageFile(e.dataTransfer);
    if (!file) return;
    e.preventDefault();
    e.stopPropagation();
    setDroppedUploadFile(file);
    setIsUploadModalOpen(true);
  };

  return (
    <div
      onDragEnter={handleViewDragEnter}
      onDragOver={handleViewDragOver}
      onDragLeave={handleViewDragLeave}
      onDrop={handleViewDrop}
      className="relative space-y-6 pb-10 w-full max-w-[2400px] mx-auto"
    >
      {isViewFileDragging && canSubmit && !hasOpenModal && (
        <div className="fixed inset-0 z-[1440] pointer-events-none bg-stone-950/75 backdrop-blur-sm flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-3xl border-2 border-dashed border-amber-400 bg-stone-900/95 p-8 text-center space-y-3 shadow-2xl">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-400 flex items-center justify-center mx-auto">
              <UploadSimple className="w-7 h-7" />
            </div>
            <h3 className="font-display font-bold text-lg text-stone-100">
              Drop Screenshot to Upload
            </h3>
            <p className="text-xs text-stone-400">
              Release your JPG, PNG, or WEBP image to open the 16:9 Hero Spotlight cropper.
            </p>
          </div>
        </div>
      )}
      <PageHeader
        ariaLabel="Hero Gallery breadcrumb"
        breadcrumbs={[
          { label: 'S4 - Logistics', icon: <Warehouse className="w-3.5 h-3.5" /> },
          { label: 'Hero Gallery', icon: <Images className="w-3.5 h-3.5" /> },
        ]}
        title="Hero Gallery"
        subtitle={
          canManage
            ? 'Browse the full community spotlight gallery, manage your own screenshot submissions, and vet incoming submissions or alteration requests.'
            : 'Browse all approved community screenshots, submit new DCS captures for the Home spotlight, and manage your own submissions.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void loadGallery();
                if (canManage) {
                  void refreshPendingHeroImagesCount();
                }
              }}
              disabled={isLoading}
              className="px-3.5 py-2 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-xs font-semibold text-stone-200 flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              <ArrowsClockwise className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            {canSubmit && (
              <button
                type="button"
                onClick={() => setIsUploadModalOpen(true)}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold flex items-center gap-2 shadow-md shadow-amber-500/20 transition-all cursor-pointer"
              >
                <CameraPlus className="w-4 h-4" />
                <span>{canManage ? 'Upload Screenshot' : 'Submit Screenshot'}</span>
              </button>
            )}
          </div>
        }
      />

      {/* Multi-Purpose Mode Tabs */}
      <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-2xl border border-stone-800 bg-stone-950/75 w-fit">
        <button
          type="button"
          onClick={() => {
            hasManuallySwitchedTabRef.current = true;
            setActiveViewTab('gallery');
          }}
          className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer ${
            activeViewTab === 'gallery'
              ? 'bg-amber-500 text-stone-950 font-bold shadow-md shadow-amber-500/20'
              : 'text-stone-300 hover:text-stone-100 hover:bg-stone-900'
          }`}
        >
          <Images className="w-4 h-4" />
          <span>Community Gallery</span>
          <span
            className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono tabular-nums ${
              activeViewTab === 'gallery'
                ? 'bg-stone-950/20 text-stone-950'
                : 'bg-stone-900 text-stone-400'
            }`}
          >
            {communityImages.length}
          </span>
        </button>

        {(canSubmit || mySubmissions.length > 0) && (
          <button
            type="button"
            onClick={() => {
              hasManuallySwitchedTabRef.current = true;
              setActiveViewTab('mine');
            }}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer ${
              activeViewTab === 'mine'
                ? 'bg-amber-500 text-stone-950 font-bold shadow-md shadow-amber-500/20'
                : 'text-stone-300 hover:text-stone-100 hover:bg-stone-900'
            }`}
          >
            <UserIcon className="w-4 h-4" />
            <span>My Submissions</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono tabular-nums ${
                activeViewTab === 'mine'
                  ? 'bg-stone-950/20 text-stone-950'
                  : 'bg-stone-900 text-stone-400'
              }`}
            >
              {mySubmissions.length}
            </span>
          </button>
        )}

        {canManage && (
          <button
            type="button"
            onClick={() => {
              hasManuallySwitchedTabRef.current = true;
              setActiveViewTab('vetting');
            }}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer ${
              activeViewTab === 'vetting'
                ? 'bg-amber-500 text-stone-950 font-bold shadow-md shadow-amber-500/20'
                : 'text-stone-300 hover:text-stone-100 hover:bg-stone-900'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Vetting &amp; Management</span>
            {vettingBadgeCount > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono tabular-nums font-bold ${
                  activeViewTab === 'vetting'
                    ? 'bg-stone-950/25 text-stone-950'
                    : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                }`}
              >
                {vettingBadgeCount}
              </span>
            )}
          </button>
        )}
      </div>

      {errorMsg && activeViewTab !== 'vetting' && (
        <div className="p-4 rounded-2xl bg-rose-950/45 border border-rose-500/40 text-xs text-rose-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <WarningCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* TAB 1: Community Gallery */}
      {activeViewTab === 'gallery' && (
        <div className="space-y-5">
          <div className="p-3.5 rounded-2xl border border-stone-800 bg-stone-900/90 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 text-xs text-stone-400">
                <Funnel className="w-3.5 h-3.5 text-amber-400" />
                <span>Theatre:</span>
              </span>
              <select
                value={galleryTheatreFilter}
                onChange={(e) => setGalleryTheatreFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60"
              >
                <option value="all">All Theatres ({communityImages.length})</option>
                {availableGalleryTheatres.map((theatreName) => (
                  <option key={theatreName} value={theatreName}>
                    {theatreName}
                  </option>
                ))}
              </select>

              {mySubmissionCounts.approved > 0 && (
                <button
                  type="button"
                  onClick={() => setGalleryOnlyMine((prev) => !prev)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    galleryOnlyMine
                      ? 'bg-amber-500/20 border border-amber-400/60 text-amber-200'
                      : 'bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-300'
                  }`}
                >
                  My Live Shots ({mySubmissionCounts.approved})
                </button>
              )}
            </div>

            <div className="relative w-full lg:w-72">
              <MagnifyingGlass className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={gallerySearchQuery}
                onChange={(e) => setGallerySearchQuery(e.target.value)}
                placeholder="Search title, pilot, theatre..."
                className="w-full pl-9 pr-8 py-1.5 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
              />
              {gallerySearchQuery && (
                <button
                  type="button"
                  onClick={() => setGallerySearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-200 cursor-pointer"
                  aria-label="Clear gallery search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {isLoading && communityImages.length === 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {[1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="rounded-3xl border border-stone-800 bg-stone-900/70 overflow-hidden animate-pulse"
                >
                  <div className="aspect-video bg-stone-800/70" />
                  <div className="p-4 space-y-2.5">
                    <div className="h-4 w-2/3 rounded bg-stone-800" />
                    <div className="h-3 w-1/2 rounded bg-stone-800/80" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredCommunityImages.length === 0 ? (
            <div className="p-12 rounded-3xl border border-dashed border-stone-800 bg-stone-900/60 text-center space-y-3">
              <Camera className="w-10 h-10 text-stone-600 mx-auto" />
              <div className="space-y-1">
                <h3 className="font-display font-bold text-base text-stone-200">
                  No matching community screenshots
                </h3>
                <p className="text-xs text-stone-400 max-w-md mx-auto">
                  {communityImages.length === 0
                    ? 'No screenshots have been approved into the Hero Gallery yet.'
                    : 'Try clearing your search or selecting a different theatre filter.'}
                </p>
              </div>
              {galleryTheatreFilter !== 'all' || gallerySearchQuery || galleryOnlyMine ? (
                <button
                  type="button"
                  onClick={() => {
                    setGalleryTheatreFilter('all');
                    setGallerySearchQuery('');
                    setGalleryOnlyMine(false);
                  }}
                  className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-semibold text-stone-200 cursor-pointer"
                >
                  Clear Filters
                </button>
              ) : null}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {filteredCommunityImages.map((img) => {
                const isMine = mySubmissionIds.has(img.id);
                const pendingAlt = isMine ? (img.pending_alteration_request ?? null) : null;
                return (
                  <div
                    key={img.id}
                    className="rounded-3xl border border-stone-800 bg-stone-900/90 overflow-hidden shadow-xl flex flex-col justify-between transition-all hover:border-stone-700"
                  >
                    <div>
                      <div
                        onClick={() => setInspectedImage(img)}
                        className="relative aspect-video bg-stone-950 overflow-hidden group cursor-zoom-in"
                      >
                        <img
                          src={img.image_url}
                          alt={img.title}
                          className="w-full h-full object-cover object-center group-hover:scale-[1.02] transition-transform duration-300"
                        />
                        <div className="absolute inset-x-0 top-0 h-14 bg-gradient-to-b from-stone-950/75 to-transparent pointer-events-none" />
                        <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-stone-950/75 to-transparent pointer-events-none" />

                        <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
                          {isMine && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/25 text-amber-200 border border-amber-400/50 backdrop-blur-md">
                              Your Shot
                            </span>
                          )}
                          {pendingAlt && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-500/25 text-sky-200 border border-sky-400/50 backdrop-blur-md">
                              <NotePencil className="w-3 h-3" />
                              Alteration Pending
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setInspectedImage(img);
                          }}
                          className="absolute top-3 right-3 w-7 h-7 rounded-full bg-stone-950/80 hover:bg-stone-900 border border-stone-800 text-stone-300 hover:text-amber-300 flex items-center justify-center backdrop-blur-md transition-colors cursor-pointer"
                          title="Inspect full image"
                          aria-label="Inspect full image"
                        >
                          <ArrowsOut className="w-3.5 h-3.5" />
                        </button>

                        {img.theatre && (
                          <span className="absolute bottom-2.5 left-3 px-2.5 py-0.5 rounded-full bg-stone-950/80 border border-stone-800 text-[11px] font-medium text-stone-200 backdrop-blur-md">
                            {img.theatre}
                          </span>
                        )}
                      </div>

                      <div className="p-4 space-y-2">
                        <h3 className="font-display font-bold text-base text-stone-100 leading-snug">
                          {img.title}
                        </h3>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-400">
                          <span>
                            Shot by <strong className="text-amber-300">{img.credit}</strong>
                          </span>
                          {img.approved_at && (
                            <>
                              <span className="text-stone-600">&bull;</span>
                              <span>{formatShortDate(img.approved_at)}</span>
                            </>
                          )}
                        </div>
                        {img.caption && (
                          <p className="text-xs text-stone-300 leading-relaxed line-clamp-2">
                            {img.caption}
                          </p>
                        )}
                      </div>
                    </div>

                    {isMine && (
                      <div className="px-4 py-2.5 border-t border-stone-800/80 bg-stone-950/55 flex items-center justify-between gap-2">
                        <span className="text-[11px] text-stone-400">Live in spotlight</span>
                        <button
                          type="button"
                          onClick={() => openOwnerEditModal(img)}
                          className="px-2.5 py-1 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <NotePencil className="w-3.5 h-3.5" />
                          <span>{pendingAlt ? 'Edit Alteration Request' : 'Request Alteration'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: My Submissions */}
      {activeViewTab === 'mine' && (
        <div className="space-y-5">
          {/* Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <button
              type="button"
              onClick={() => setMineStatusFilter('all')}
              className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                mineStatusFilter === 'all'
                  ? 'bg-stone-800/90 border-amber-400/60 shadow-lg'
                  : 'bg-stone-900/90 border-stone-800 hover:border-stone-600'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-stone-400">
                  Total Submitted
                </span>
                <Images className="w-4 h-4 text-amber-400" />
              </div>
              <div className="mt-2 font-display text-2xl font-bold text-stone-100 tabular-nums">
                {mySubmissionCounts.all}
              </div>
              <div className="text-[11px] text-stone-400 mt-0.5">All of your captures</div>
            </button>

            <button
              type="button"
              onClick={() =>
                setMineStatusFilter((prev) => (prev === 'pending' ? 'all' : 'pending'))
              }
              className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                mineStatusFilter === 'pending'
                  ? 'bg-amber-500/15 border-amber-400/60 shadow-lg shadow-amber-500/10'
                  : 'bg-stone-900/90 border-stone-800 hover:border-amber-500/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-stone-400">
                  Pending Review
                </span>
                <Clock className="w-4 h-4 text-amber-400" />
              </div>
              <div className="mt-2 font-display text-2xl font-bold text-amber-300 tabular-nums">
                {mySubmissionCounts.pending}
              </div>
              <div className="text-[11px] text-stone-400 mt-0.5">Editable &amp; deletable</div>
            </button>

            <button
              type="button"
              onClick={() =>
                setMineStatusFilter((prev) => (prev === 'approved' ? 'all' : 'approved'))
              }
              className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                mineStatusFilter === 'approved'
                  ? 'bg-emerald-500/15 border-emerald-400/60 shadow-lg shadow-emerald-500/10'
                  : 'bg-stone-900/90 border-stone-800 hover:border-emerald-500/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-stone-400">
                  Approved
                </span>
                <CheckCircle className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="mt-2 font-display text-2xl font-bold text-emerald-300 tabular-nums">
                {mySubmissionCounts.approved}
              </div>
              <div className="text-[11px] text-stone-400 mt-0.5">
                {mySubmissionCounts.alterationPending > 0
                  ? `${mySubmissionCounts.alterationPending} alteration pending`
                  : 'Alterations via request'}
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                setMineStatusFilter((prev) => (prev === 'rejected' ? 'all' : 'rejected'))
              }
              className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
                mineStatusFilter === 'rejected'
                  ? 'bg-rose-500/15 border-rose-400/60 shadow-lg shadow-rose-500/10'
                  : 'bg-stone-900/90 border-stone-800 hover:border-rose-500/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-stone-400">
                  Needs Revision
                </span>
                <XCircle className="w-4 h-4 text-rose-400" />
              </div>
              <div className="mt-2 font-display text-2xl font-bold text-rose-300 tabular-nums">
                {mySubmissionCounts.rejected}
              </div>
              <div className="text-[11px] text-stone-400 mt-0.5">Edit to resubmit or delete</div>
            </button>
          </div>

          {/* Filter Toolbar */}
          <div className="p-3.5 rounded-2xl border border-stone-800 bg-stone-900/90 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <p className="text-xs text-stone-400">
              Unapproved submissions can be edited or deleted directly. Approved screenshots require
              a Council alteration request to update.
            </p>

            <div className="relative w-full lg:w-72">
              <MagnifyingGlass className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={mineSearchQuery}
                onChange={(e) => setMineSearchQuery(e.target.value)}
                placeholder="Search your submissions..."
                className="w-full pl-9 pr-8 py-1.5 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
              />
              {mineSearchQuery && (
                <button
                  type="button"
                  onClick={() => setMineSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-200 cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {filteredMySubmissions.length === 0 ? (
            <div className="p-12 rounded-3xl border border-dashed border-stone-800 bg-stone-900/60 text-center space-y-3">
              <Camera className="w-10 h-10 text-stone-600 mx-auto" />
              <div className="space-y-1">
                <h3 className="font-display font-bold text-base text-stone-200">
                  {mySubmissions.length === 0
                    ? 'You have not submitted any screenshots yet'
                    : 'No matching submissions'}
                </h3>
                <p className="text-xs text-stone-400 max-w-md mx-auto">
                  {mySubmissions.length === 0
                    ? 'Submit a clean widescreen screenshot from your latest sortie for a chance to be featured on the Home banner.'
                    : 'Try clearing your search or status filter.'}
                </p>
              </div>
              {mySubmissions.length === 0 && canSubmit ? (
                <button
                  type="button"
                  onClick={() => setIsUploadModalOpen(true)}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <CameraPlus className="w-4 h-4" />
                  <span>Submit Your First Screenshot</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMineStatusFilter('all');
                    setMineSearchQuery('');
                  }}
                  className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-semibold text-stone-200 cursor-pointer"
                >
                  Clear Filters
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {filteredMySubmissions.map((item) => {
                const isApproved = item.status === 'approved';
                const isBusy = mutatingId === item.id;
                const pendingAlt = item.pending_alteration_request ?? null;
                const latestAlt = item.latest_alteration_request ?? null;

                const statusBadge = isApproved ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 backdrop-blur-md">
                    <CheckCircle className="w-3 h-3" />
                    {item.is_active ? 'Approved & Live' : 'Approved (Benched)'}
                  </span>
                ) : item.status === 'rejected' ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40 backdrop-blur-md">
                    <XCircle className="w-3 h-3" />
                    Rejected
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/25 text-amber-200 border border-amber-400/50 backdrop-blur-md">
                    <Clock className="w-3 h-3" />
                    Pending Review
                  </span>
                );

                return (
                  <div
                    key={item.id}
                    className={`rounded-3xl border bg-stone-900/90 overflow-hidden shadow-xl flex flex-col justify-between ${
                      pendingAlt
                        ? 'border-sky-500/45 ring-1 ring-sky-500/15'
                        : item.status === 'rejected'
                          ? 'border-rose-500/35'
                          : 'border-stone-800'
                    }`}
                  >
                    <div>
                      <div
                        onClick={() => setInspectedImage(item)}
                        className="relative aspect-video bg-stone-950 overflow-hidden group cursor-zoom-in"
                      >
                        <img
                          src={item.image_url}
                          alt={item.title}
                          className="w-full h-full object-cover object-center group-hover:scale-[1.02] transition-transform duration-300"
                        />
                        <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-stone-950/75 to-transparent pointer-events-none" />
                        <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-stone-950/75 to-transparent pointer-events-none" />

                        <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
                          {statusBadge}
                          {pendingAlt && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-500/25 text-sky-200 border border-sky-400/50 backdrop-blur-md">
                              <NotePencil className="w-3 h-3" />
                              Alteration Pending
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setInspectedImage(item);
                          }}
                          className="absolute top-3 right-3 w-7 h-7 rounded-full bg-stone-950/80 hover:bg-stone-900 border border-stone-800 text-stone-300 hover:text-amber-300 flex items-center justify-center backdrop-blur-md transition-colors cursor-pointer"
                          title="Inspect full image"
                          aria-label="Inspect full image"
                        >
                          <ArrowsOut className="w-3.5 h-3.5" />
                        </button>

                        {item.theatre && (
                          <span className="absolute bottom-2.5 left-3 px-2.5 py-0.5 rounded-full bg-stone-950/80 border border-stone-800 text-[11px] font-medium text-stone-200 backdrop-blur-md">
                            {item.theatre}
                          </span>
                        )}
                      </div>

                      <div className="p-4 space-y-2.5">
                        <div>
                          <h3 className="font-display font-bold text-base text-stone-100 leading-snug">
                            {item.title}
                          </h3>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-400 mt-1">
                            <span>
                              Credit: <strong className="text-amber-300">{item.credit}</strong>
                            </span>
                            {item.created_at && (
                              <>
                                <span className="text-stone-600">&bull;</span>
                                <span>Submitted {formatShortDate(item.created_at)}</span>
                              </>
                            )}
                          </div>
                        </div>

                        {item.caption && (
                          <p className="text-xs text-stone-300 leading-relaxed line-clamp-2">
                            {item.caption}
                          </p>
                        )}

                        {item.status === 'rejected' && item.rejection_reason && (
                          <div className="p-2.5 rounded-xl bg-rose-950/40 border border-rose-500/30 text-xs text-rose-200">
                            <span className="font-semibold text-rose-300">Review Note: </span>
                            {item.rejection_reason}
                          </div>
                        )}

                        {pendingAlt && (
                          <div className="p-2.5 rounded-xl bg-sky-950/40 border border-sky-500/35 text-xs text-sky-200 space-y-1">
                            <div className="font-semibold text-sky-300 flex items-center gap-1.5">
                              <NotePencil className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                Alteration Pending Review
                                {pendingAlt.has_image_change ? ' (New Crop/Image)' : ''}
                              </span>
                            </div>
                            {pendingAlt.request_note && (
                              <p className="text-[11px] text-sky-200/90 line-clamp-2">
                                {pendingAlt.request_note}
                              </p>
                            )}
                          </div>
                        )}

                        {!pendingAlt &&
                          latestAlt?.status === 'rejected' &&
                          latestAlt.review_note && (
                            <div className="p-2.5 rounded-xl bg-rose-950/35 border border-rose-500/25 text-xs text-rose-200">
                              <span className="font-semibold text-rose-300">
                                Alteration Declined:{' '}
                              </span>
                              {latestAlt.review_note}
                            </div>
                          )}
                      </div>
                    </div>

                    <div className="px-4 py-3 border-t border-stone-800/80 bg-stone-950/55 flex flex-wrap items-center justify-between gap-2">
                      {!isApproved ? (
                        <>
                          <button
                            type="button"
                            onClick={() => openOwnerEditModal(item)}
                            disabled={isBusy}
                            className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <PencilSimple className="w-3.5 h-3.5" />
                            <span>
                              {item.status === 'rejected' ? 'Edit & Resubmit' : 'Edit / Re-crop'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setDeletingImage(item)}
                            disabled={isBusy}
                            className="px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/35 text-rose-300 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <Trash className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => openOwnerEditModal(item)}
                            disabled={isBusy}
                            className="px-3 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            <NotePencil className="w-3.5 h-3.5" />
                            <span>
                              {pendingAlt ? 'Edit Alteration Request' : 'Request Alteration'}
                            </span>
                          </button>

                          {pendingAlt && (
                            <button
                              type="button"
                              onClick={() => void handleWithdrawOwnAlteration(item)}
                              disabled={isBusy}
                              className="px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 hover:text-rose-300 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {isBusy ? 'Withdrawing...' : 'Withdraw'}
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Vetting & Management (Permission-Gated) */}
      {activeViewTab === 'vetting' && canManage && (
        <div className="space-y-6">
      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => toggleKpiFilter('pending')}
          className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
            statusFilter === 'pending'
              ? 'bg-amber-500/15 border-amber-400/60 shadow-lg shadow-amber-500/10'
              : 'bg-stone-900/90 border-stone-800 hover:border-amber-500/40'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-stone-400">
              Pending Vetting
            </span>
            <Clock className="w-4 h-4 text-amber-400" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-amber-300 tabular-nums">
            {counts.pending}
          </div>
          <div className="text-[11px] text-stone-400 mt-0.5">Awaiting Council review</div>
        </button>

        <button
          type="button"
          onClick={() => toggleKpiFilter('approved')}
          className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
            statusFilter === 'approved'
              ? 'bg-emerald-500/15 border-emerald-400/60 shadow-lg shadow-emerald-500/10'
              : 'bg-stone-900/90 border-stone-800 hover:border-emerald-500/40'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-stone-400">
              Approved &amp; Live
            </span>
            <CheckCircle className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-emerald-300 tabular-nums">
            {counts.active}
          </div>
          <div className="text-[11px] text-stone-400 mt-0.5">Active in Home spotlight</div>
        </button>

        <button
          type="button"
          onClick={() => toggleKpiFilter('benched')}
          className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
            statusFilter === 'benched'
              ? 'bg-stone-800/90 border-stone-500/60 shadow-lg'
              : 'bg-stone-900/90 border-stone-800 hover:border-stone-600'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-stone-400">
              Benched
            </span>
            <EyeSlash className="w-4 h-4 text-stone-400" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-stone-200 tabular-nums">
            {counts.benched}
          </div>
          <div className="text-[11px] text-stone-400 mt-0.5">Approved but paused</div>
        </button>

        <button
          type="button"
          onClick={() => toggleKpiFilter('rejected')}
          className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
            statusFilter === 'rejected'
              ? 'bg-rose-500/15 border-rose-400/60 shadow-lg shadow-rose-500/10'
              : 'bg-stone-900/90 border-stone-800 hover:border-rose-500/40'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-stone-400">
              Rejected
            </span>
            <XCircle className="w-4 h-4 text-rose-400" />
          </div>
          <div className="mt-2 font-display text-2xl font-bold text-rose-300 tabular-nums">
            {counts.rejected}
          </div>
          <div className="text-[11px] text-stone-400 mt-0.5">Declined with feedback</div>
        </button>
      </div>

      {/* Filter Toolbar */}
      <div className="p-3.5 rounded-2xl border border-stone-800 bg-stone-900/90 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="inline-flex items-center gap-1 text-xs text-stone-400 mr-1">
            <Funnel className="w-3.5 h-3.5 text-amber-400" />
            <span>Filter:</span>
          </span>
          {filterPills.map((pill) => {
            const active = statusFilter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setStatusFilter(pill.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-amber-500 text-stone-950 font-bold'
                    : 'bg-stone-950 hover:bg-stone-800 text-stone-300 border border-stone-800'
                }`}
              >
                <span>{pill.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono tabular-nums ${
                    active ? 'bg-stone-950/20 text-stone-950' : 'bg-stone-900 text-stone-400'
                  }`}
                >
                  {pill.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canUpdate && (
            <>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-stone-950/80 border border-stone-800 text-[11px] text-stone-400">
                {isSavingOrder ? (
                  <>
                    <ArrowsClockwise className="w-3.5 h-3.5 text-amber-400 animate-spin" />
                    <span className="text-amber-300 font-medium">Saving order...</span>
                  </>
                ) : orderSavedAt ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" weight="bold" />
                    <span className="text-emerald-300 font-medium">Order saved</span>
                  </>
                ) : searchQuery.trim() ? (
                  <>
                    <DotsSixVertical className="w-3.5 h-3.5 text-stone-500" />
                    <span>Clear search to drag-and-drop reorder</span>
                  </>
                ) : (
                  <>
                    <DotsSixVertical className="w-3.5 h-3.5 text-amber-400" />
                    <span>Drag cards to reorder</span>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => void handleRandomizeOrder()}
                disabled={!canReorder || randomizeTargetInfo.count < 2}
                title={
                  searchQuery.trim()
                    ? 'Clear search to randomize order'
                    : randomizeTargetInfo.count < 2
                    ? `Need at least 2 ${randomizeTargetInfo.label.toLowerCase()} photos to randomize`
                    : `Randomize the saved order of ${randomizeTargetInfo.label} photos`
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/50 text-xs font-semibold text-stone-200 hover:text-amber-300 transition-colors cursor-pointer disabled:opacity-45 disabled:pointer-events-none"
              >
                <Shuffle className="w-3.5 h-3.5 text-amber-400" />
                <span>Randomize Order</span>
              </button>
            </>
          )}

          <div className="relative w-full lg:w-72">
            <MagnifyingGlass className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, pilot, theatre..."
              className="w-full pl-9 pr-8 py-1.5 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-200 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-rose-950/45 border border-rose-500/40 text-xs text-rose-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <WarningCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Gallery Grid */}
      {isLoading && images.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="rounded-3xl border border-stone-800 bg-stone-900/70 overflow-hidden animate-pulse"
            >
              <div className="aspect-video bg-stone-800/70" />
              <div className="p-4 space-y-2.5">
                <div className="h-4 w-2/3 rounded bg-stone-800" />
                <div className="h-3 w-1/2 rounded bg-stone-800/80" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredImages.length === 0 ? (
        <div className="p-12 rounded-3xl border border-dashed border-stone-800 bg-stone-900/60 text-center space-y-3">
          <Images className="w-10 h-10 text-stone-600 mx-auto" />
          <div className="space-y-1">
            <h3 className="font-display font-bold text-base text-stone-200">
              No matching hero screenshots
            </h3>
            <p className="text-xs text-stone-400 max-w-md mx-auto">
              {images.length === 0
                ? 'No screenshots have been submitted to the Hero Gallery yet.'
                : 'Try clearing your search or selecting a different status filter.'}
            </p>
          </div>
          {statusFilter !== 'all' || searchQuery ? (
            <button
              type="button"
              onClick={() => {
                setStatusFilter('all');
                setSearchQuery('');
              }}
              className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-semibold text-stone-200 cursor-pointer"
            >
              Clear Filters
            </button>
          ) : null}
        </div>
      ) : (
        <div
          data-hero-grid="true"
          className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5"
        >
          {filteredImages.map((img) => {
            const isBusy = mutatingId === img.id;
            const statusBadge =
              img.status === 'approved' ? (
                img.is_active ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 backdrop-blur-md">
                    <CheckCircle className="w-3 h-3" />
                    Live in Rotation
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-stone-800/90 text-stone-300 border border-stone-600/60 backdrop-blur-md">
                    <EyeSlash className="w-3 h-3" />
                    Benched
                  </span>
                )
              ) : img.status === 'rejected' ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40 backdrop-blur-md">
                  <XCircle className="w-3 h-3" />
                  Rejected
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/25 text-amber-200 border border-amber-400/50 backdrop-blur-md">
                  <Clock className="w-3 h-3" />
                  Pending Review
                </span>
              );

            const isDragged = draggedImageId === img.id;
            const isDropTarget =
              draggedImageId !== null && dragOverImageId === img.id && draggedImageId !== img.id;

            return (
              <div
                key={img.id}
                data-hero-card-id={img.id}
                onDragStart={(e) => e.preventDefault()}
                onPointerDown={(e) => handleCardPointerDown(e, img.id)}
                className={`rounded-3xl border bg-stone-900/90 overflow-hidden shadow-xl flex flex-col justify-between transition-all ${
                  canReorder ? 'select-none' : ''
                } ${
                  isDropTarget
                    ? 'border-amber-400 ring-2 ring-amber-400/60 scale-[1.01]'
                    : isDragged
                    ? 'opacity-45 scale-[0.98] border-dashed border-amber-500/60'
                    : img.status === 'pending'
                    ? 'border-amber-500/40 ring-1 ring-amber-500/15'
                    : 'border-stone-800'
                }`}
              >
                <div>
                  {/* 16:9 Thumbnail */}
                  <div
                    onClick={() => {
                      if (suppressNextClickRef.current) return;
                      setInspectedImage(img);
                    }}
                    className={`relative aspect-video bg-stone-950 overflow-hidden group ${
                      draggedImageId === img.id ? 'cursor-grabbing' : 'cursor-zoom-in'
                    }`}
                  >
                    <img
                      src={img.image_url}
                      alt={img.title}
                      draggable={false}
                      className="w-full h-full object-cover object-center group-hover:scale-[1.02] transition-transform duration-300 select-none"
                    />
                    <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-stone-950/75 to-transparent pointer-events-none" />
                    <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-stone-950/75 to-transparent pointer-events-none" />

                    <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
                      {statusBadge}
                      {img.pending_alteration_request && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-500/25 text-sky-200 border border-sky-400/50 backdrop-blur-md">
                          <NotePencil className="w-3 h-3" />
                          Alteration Requested
                        </span>
                      )}
                      {canReorder ? (
                        <div className="inline-flex items-center gap-0.5 rounded-full bg-stone-950/85 border border-stone-700/90 backdrop-blur-md">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleStepReorder(img, -1);
                            }}
                            title="Move earlier in order"
                            aria-label="Move earlier in order"
                            className="pl-1.5 pr-0.5 py-0.5 text-stone-400 hover:text-amber-300 cursor-pointer"
                          >
                            <CaretLeft className="w-3 h-3" weight="bold" />
                          </button>
                          <span
                            data-hero-drag-handle="true"
                            title="Drag to reorder"
                            className="inline-flex items-center gap-0.5 px-1 py-0.5 hover:text-amber-300 text-[11px] font-mono text-stone-200 cursor-grab active:cursor-grabbing touch-none"
                          >
                            <DotsSixVertical className="w-3.5 h-3.5 text-amber-400" />
                            <span>#{img.sort_order}</span>
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleStepReorder(img, 1);
                            }}
                            title="Move later in order"
                            aria-label="Move later in order"
                            className="pr-1.5 pl-0.5 py-0.5 text-stone-400 hover:text-amber-300 cursor-pointer"
                          >
                            <CaretRight className="w-3 h-3" weight="bold" />
                          </button>
                        </div>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-stone-950/80 border border-stone-800 text-[11px] font-mono text-stone-300 backdrop-blur-md">
                          #{img.sort_order}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setInspectedImage(img);
                      }}
                      className="absolute top-3 right-3 w-7 h-7 rounded-full bg-stone-950/80 hover:bg-stone-900 border border-stone-800 text-stone-300 hover:text-amber-300 flex items-center justify-center backdrop-blur-md transition-colors cursor-pointer"
                      title="Inspect full image"
                      aria-label="Inspect full image"
                    >
                      <ArrowsOut className="w-3.5 h-3.5" />
                    </button>

                    {img.theatre && (
                      <span className="absolute bottom-2.5 left-3 px-2.5 py-0.5 rounded-full bg-stone-950/80 border border-stone-800 text-[11px] font-medium text-stone-200 backdrop-blur-md">
                        {img.theatre}
                      </span>
                    )}
                  </div>

                  {/* Metadata */}
                  <div className="p-4 space-y-2.5">
                    <div>
                      <h3 className="font-display font-bold text-base text-stone-100 leading-snug">
                        {img.title}
                      </h3>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-400 mt-1">
                        <span>
                          Credit: <strong className="text-amber-300">{img.credit}</strong>
                        </span>
                        {img.submitted_by_name && (
                          <>
                            <span className="text-stone-600">&bull;</span>
                            <span>By {img.submitted_by_name}</span>
                          </>
                        )}
                        {img.created_at && (
                          <>
                            <span className="text-stone-600">&bull;</span>
                            <span>{formatShortDate(img.created_at)}</span>
                          </>
                        )}
                      </div>
                    </div>

                    {img.caption && (
                      <p className="text-xs text-stone-300 leading-relaxed line-clamp-2">
                        {img.caption}
                      </p>
                    )}

                    {img.status === 'approved' && img.approved_by_name && (
                      <div className="text-[11px] text-emerald-300/90 flex items-center gap-1.5">
                        <CheckCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Approved by {img.approved_by_name}
                          {img.approved_at ? ` on ${formatShortDate(img.approved_at)}` : ''}
                        </span>
                      </div>
                    )}

                    {img.status === 'rejected' && img.rejection_reason && (
                      <div className="p-2.5 rounded-xl bg-rose-950/40 border border-rose-500/30 text-xs text-rose-200">
                        <span className="font-semibold text-rose-300">Reason: </span>
                        {img.rejection_reason}
                      </div>
                    )}

                    {img.pending_alteration_request && (
                      <div className="p-2.5 rounded-xl bg-sky-950/40 border border-sky-500/35 text-xs text-sky-200 space-y-1">
                        <div className="font-semibold text-sky-300 flex items-center gap-1.5">
                          <NotePencil className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Alteration Requested
                            {img.pending_alteration_request.has_image_change
                              ? ' (New Crop/Image)'
                              : ''}
                          </span>
                        </div>
                        {img.pending_alteration_request.request_note && (
                          <p className="text-[11px] text-sky-200/90 line-clamp-2">
                            {img.pending_alteration_request.request_note}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Permission-gated Card Actions */}
                {(canApprove || canUpdate || canDelete) && (
                  <div className="px-4 py-3 border-t border-stone-800/80 bg-stone-950/55 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {canApprove && img.pending_alteration_request && (
                        <button
                          type="button"
                          onClick={() => openAlterationReviewModal(img)}
                          disabled={isBusy}
                          className="px-2.5 py-1.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-sky-200 text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <NotePencil className="w-3.5 h-3.5" />
                          <span>Review Alteration</span>
                        </button>
                      )}

                      {canApprove && img.status !== 'approved' && (
                        <button
                          type="button"
                          onClick={() => void handleApprove(img)}
                          disabled={isBusy}
                          className="px-2.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle className="w-3.5 h-3.5" />
                          <span>Approve</span>
                        </button>
                      )}

                      {canApprove && img.status !== 'rejected' && (
                        <button
                          type="button"
                          onClick={() => openRejectModal(img)}
                          disabled={isBusy}
                          className="px-2.5 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/35 text-rose-300 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Reject</span>
                        </button>
                      )}

                      {canUpdate && img.status === 'approved' && (
                        <button
                          type="button"
                          onClick={() => void handleToggleActive(img)}
                          disabled={isBusy}
                          className="px-2.5 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {img.is_active ? (
                            <>
                              <EyeSlash className="w-3.5 h-3.5 text-stone-400" />
                              <span>Bench</span>
                            </>
                          ) : (
                            <>
                              <Eye className="w-3.5 h-3.5 text-emerald-400" />
                              <span>Activate</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 ml-auto">
                      {canUpdate && (
                        <button
                          type="button"
                          onClick={() => void openCropModal(img)}
                          disabled={isBusy}
                          className="p-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-300 hover:text-amber-300 transition-colors cursor-pointer disabled:opacity-50"
                          title="Crop & optimize image (16:9)"
                          aria-label={`Crop ${img.title}`}
                        >
                          <Crop className="w-4 h-4" />
                        </button>
                      )}

                      {canUpdate && (
                        <button
                          type="button"
                          onClick={() => openEditModal(img)}
                          disabled={isBusy}
                          className="p-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-300 hover:text-amber-300 transition-colors cursor-pointer disabled:opacity-50"
                          title="Edit details & sort order"
                          aria-label={`Edit ${img.title}`}
                        >
                          <PencilSimple className="w-4 h-4" />
                        </button>
                      )}

                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => setDeletingImage(img)}
                          disabled={isBusy}
                          className="p-1.5 rounded-xl bg-stone-900 hover:bg-rose-950/50 border border-stone-800 hover:border-rose-500/40 text-stone-400 hover:text-rose-300 transition-colors cursor-pointer disabled:opacity-50"
                          title="Delete screenshot"
                          aria-label={`Delete ${img.title}`}
                        >
                          <Trash className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
        </div>
      )}

      {/* Upload Modal */}
      <HeroImageSubmitModal
        isOpen={isUploadModalOpen}
        onClose={() => {
          setIsUploadModalOpen(false);
          setDroppedUploadFile(null);
        }}
        initialDroppedFile={droppedUploadFile}
        allowAutoApprove={canApprove}
        defaultAutoApprove={canApprove}
        onSubmitted={() => {
          void loadGallery();
          void refreshPendingHeroImagesCount();
        }}
      />

      {/* Fullscreen Lightbox Inspection Modal */}
      {inspectedImage &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            className="fixed inset-0 !m-0 w-screen h-screen z-[1450] bg-stone-950/92 backdrop-blur-md flex flex-col items-center justify-center p-4 sm:p-8 gap-4"
            role="dialog"
            aria-modal="true"
            aria-label={inspectedImage.title || 'Hero screenshot inspection'}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-6xl flex flex-wrap items-center justify-between gap-3 shrink-0"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-stone-900/90 border border-stone-800 text-amber-400 text-[11px] uppercase font-bold tracking-wider">
                  <Camera className="w-3.5 h-3.5" />
                  S4 Gallery Inspection
                </span>
                {inspectedImage.theatre && (
                  <span className="px-2.5 py-1 rounded-full bg-stone-900/90 border border-stone-800 text-stone-300 text-xs">
                    {inspectedImage.theatre}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {canUpdate && (
                  <button
                    type="button"
                    onClick={() => void openCropModal(inspectedImage)}
                    disabled={mutatingId === inspectedImage.id}
                    className="px-3.5 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 hover:border-amber-500/45 text-amber-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Crop className="w-4 h-4" />
                    <span>Crop / Reframe</span>
                  </button>
                )}
                {canApprove && inspectedImage.status !== 'approved' && (
                  <button
                    type="button"
                    onClick={() => void handleApprove(inspectedImage)}
                    disabled={mutatingId === inspectedImage.id}
                    className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle className="w-4 h-4" />
                    <span>Approve</span>
                  </button>
                )}
                {canApprove && inspectedImage.status !== 'rejected' && (
                  <button
                    type="button"
                    onClick={() => openRejectModal(inspectedImage)}
                    disabled={mutatingId === inspectedImage.id}
                    className="px-3.5 py-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/50 text-rose-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <XCircle className="w-4 h-4" />
                    <span>Reject</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setInspectedImage(null)}
                  className="w-9 h-9 rounded-full bg-stone-900/90 hover:bg-stone-800 text-stone-300 hover:text-stone-100 border border-stone-800 flex items-center justify-center cursor-pointer"
                  aria-label="Close inspection lightbox"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div
              onClick={(e) => e.stopPropagation()}
              className="relative flex-1 flex items-center justify-center max-w-6xl w-full min-h-0"
            >
              <img
                src={inspectedImage.image_url}
                alt={inspectedImage.title}
                className="max-w-full max-h-full w-auto h-auto object-contain rounded-2xl border border-stone-800 shadow-2xl"
              />
            </div>

            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-4xl bg-stone-900/90 border border-stone-800 rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shrink-0"
            >
              <div className="space-y-0.5 min-w-0">
                <div className="text-sm font-semibold text-stone-100">{inspectedImage.title}</div>
                {inspectedImage.caption && (
                  <p className="text-xs text-stone-300">{inspectedImage.caption}</p>
                )}
              </div>
              <div className="text-xs text-stone-400 shrink-0">
                Credit: <strong className="text-amber-300">{inspectedImage.credit}</strong>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Edit Metadata Modal */}
      <FloatingModalWindow
        isOpen={Boolean(editingImage)}
        onClose={() => {
          if (mutatingId === null) setEditingImage(null);
        }}
        onSubmit={handleSaveEdit}
        closeDisabled={mutatingId !== null}
        defaultWidth={760}
        defaultHeight={680}
        minWidth={520}
        minHeight={420}
        ariaLabel="Edit Hero Image Details"
        title="Edit Hero Screenshot"
        subtitle="Update title, callsign credit, theatre, or rotation status"
        icon={
          <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-400 flex items-center justify-center">
            <PencilSimple className="w-5 h-5" />
          </div>
        }
      >
        {editingImage && (
          <div className="flex-1 overflow-y-auto p-6 space-y-4">
                {editError && (
                  <div className="p-3 rounded-xl bg-rose-950/45 border border-rose-500/40 text-xs text-rose-200">
                    {editError}
                  </div>
                )}

                {/* Thumbnail + Quick Crop Trigger */}
                <div className="flex items-center gap-3.5 p-2.5 rounded-2xl border border-stone-800 bg-stone-950/70">
                  <div className="w-28 aspect-video rounded-xl overflow-hidden border border-stone-800 bg-stone-900 shrink-0">
                    <img
                      src={editingImage.image_url}
                      alt={editingImage.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="text-xs font-semibold text-stone-200">
                      16:9 Hero Framing &amp; Optimization
                    </div>
                    <p className="text-[11px] text-stone-400">
                      Adjust the crop box or replace the image file (JPG, PNG, WEBP only).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void openCropModal(editingImage)}
                    disabled={mutatingId !== null}
                    className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Crop className="w-3.5 h-3.5" />
                    <span>Crop Image</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5 sm:col-span-2">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-stone-300">
                      Title <span className="text-amber-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      maxLength={120}
                      required
                      className="w-full px-3.5 py-2 rounded-xl bg-stone-950 border border-stone-800 text-sm text-stone-100 focus:outline-none focus:border-amber-500/60"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-stone-300">
                      Credit (Callsign)
                    </label>
                    <input
                      type="text"
                      value={editCredit}
                      onChange={(e) => setEditCredit(e.target.value)}
                      maxLength={80}
                      placeholder={editingImage.submitted_by_name || 'Pilot Callsign'}
                      className="w-full px-3.5 py-2 rounded-xl bg-stone-950 border border-stone-800 text-sm text-stone-100 focus:outline-none focus:border-amber-500/60"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-stone-300">
                      Theatre / Map
                    </label>
                    <input
                      type="text"
                      list="gtfo-hero-edit-theatres"
                      value={editTheatre}
                      onChange={(e) => setEditTheatre(e.target.value)}
                      maxLength={80}
                      className="w-full px-3.5 py-2 rounded-xl bg-stone-950 border border-stone-800 text-sm text-stone-100 focus:outline-none focus:border-amber-500/60"
                    />
                    <datalist id="gtfo-hero-edit-theatres">
                      {theatres.map((t) => (
                        <option key={t} value={t} />
                      ))}
                    </datalist>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-stone-300">
                      Sort Order
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={9999}
                      value={editSortOrder}
                      onChange={(e) => setEditSortOrder(Number(e.target.value || 0))}
                      className="w-full px-3.5 py-2 rounded-xl bg-stone-950 border border-stone-800 text-sm text-stone-100 font-mono focus:outline-none focus:border-amber-500/60"
                    />
                  </div>

                  {canApprove && (
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold uppercase tracking-wider text-stone-300">
                        Approval Status
                      </label>
                      <select
                        value={editStatus}
                        onChange={(e) => setEditStatus(e.target.value as HeroImageStatus)}
                        className="w-full px-3.5 py-2 rounded-xl bg-stone-950 border border-stone-800 text-sm text-stone-100 focus:outline-none focus:border-amber-500/60"
                      >
                        <option value="pending">Pending Vetting</option>
                        <option value="approved">Approved</option>
                        <option value="rejected">Rejected</option>
                      </select>
                    </div>
                  )}

                  <div className="space-y-1.5 sm:col-span-2">
                    <label className="block text-xs font-semibold uppercase tracking-wider text-stone-300">
                      Caption / Story
                    </label>
                    <textarea
                      value={editCaption}
                      onChange={(e) => setEditCaption(e.target.value)}
                      maxLength={1000}
                      rows={3}
                      className="w-full px-3.5 py-2 rounded-xl bg-stone-950 border border-stone-800 text-sm text-stone-100 focus:outline-none focus:border-amber-500/60 resize-none"
                    />
                  </div>

                  <label className="sm:col-span-2 flex items-center gap-2.5 p-3 rounded-xl bg-stone-950 border border-stone-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editIsActive}
                      onChange={(e) => setEditIsActive(e.target.checked)}
                      className="rounded border-stone-700 bg-stone-900 text-amber-500"
                    />
                    <div>
                      <div className="text-xs font-semibold text-stone-200">
                        Active in Home Rotation
                      </div>
                      <div className="text-[11px] text-stone-400">
                        Uncheck to temporarily bench without deleting.
                      </div>
                    </div>
                  </label>
                </div>

                <div className="pt-2 border-t border-stone-800 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingImage(null)}
                    disabled={mutatingId !== null}
                    className="px-4 py-2 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-xs font-semibold text-stone-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={mutatingId !== null}
                    className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {mutatingId !== null ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
          </div>
        )}
      </FloatingModalWindow>

      {/* Reject Reason Modal */}
      {rejectingImage &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            className="fixed inset-0 !m-0 w-screen h-screen z-[1475] bg-stone-950/85 backdrop-blur-md flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Reject Hero Image Submission"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-3xl border border-stone-800 bg-stone-900/95 shadow-2xl overflow-hidden"
            >
              <div className="px-6 py-4 border-b border-stone-800 bg-stone-950/70 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <XCircle className="w-5 h-5 text-rose-400" />
                  <h2 className="font-display font-bold text-base text-stone-100">
                    Reject Submission
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (mutatingId === null) setRejectingImage(null);
                  }}
                  className="w-8 h-8 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-stone-100 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleConfirmReject} className="p-6 space-y-4">
                <p className="text-xs text-stone-300">
                  Provide feedback for{' '}
                  <strong className="text-stone-100">{rejectingImage.title}</strong>. This note
                  will be visible to the submitting pilot.
                </p>

                {rejectError && (
                  <div className="p-3 rounded-xl bg-rose-950/45 border border-rose-500/40 text-xs text-rose-200">
                    {rejectError}
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5">
                  {QUICK_REJECTION_REASONS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setRejectionReason(preset)}
                      className="px-2.5 py-1 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-800 text-[11px] text-stone-300 hover:text-amber-300 transition-colors cursor-pointer text-left"
                    >
                      {preset}
                    </button>
                  ))}
                </div>

                <textarea
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  maxLength={1000}
                  rows={3}
                  required
                  placeholder="Enter rejection reason..."
                  className="w-full px-3.5 py-2 rounded-xl bg-stone-950 border border-stone-800 text-sm text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-rose-500/60 resize-none"
                />

                <div className="pt-2 border-t border-stone-800 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setRejectingImage(null)}
                    disabled={mutatingId !== null}
                    className="px-4 py-2 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-xs font-semibold text-stone-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={mutatingId !== null || !rejectionReason.trim()}
                    className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {mutatingId !== null ? 'Rejecting...' : 'Confirm Rejection'}
                  </button>
                </div>
              </form>
            </div>
          </div>,
          document.body
        )}

      {/* Crop & Optimize Existing Image Modal */}
      <FloatingModalWindow
        isOpen={Boolean(croppingImage)}
        onClose={() => {
          if (mutatingId === null) setCroppingImage(null);
        }}
        closeDisabled={mutatingId !== null}
        defaultWidth={960}
        defaultHeight={820}
        minWidth={580}
        minHeight={480}
        ariaLabel="Crop and Optimize Hero Screenshot"
        title={croppingImage ? `Crop & Optimize: ${croppingImage.title}` : 'Crop & Optimize'}
        subtitle="Frame within the 16:9 reference box. Saved at up to 4K UHD (lossless PNG or max-quality WEBP) to R2."
        icon={
          <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-400 flex items-center justify-center">
            <Crop className="w-5 h-5" />
          </div>
        }
        headerActions={
          <>
            <input
              ref={cropFileInputRef}
              type="file"
              accept={HERO_FILE_ACCEPT}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                void handleCropReplacementFile(file);
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => cropFileInputRef.current?.click()}
              disabled={mutatingId !== null || isLoadingCropSource}
              className="px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-semibold text-stone-200 hover:text-amber-300 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              title="Replace with a local JPG, PNG, or WEBP file"
            >
              <UploadSimple className="w-3.5 h-3.5" />
              <span>Replace Image</span>
            </button>
          </>
        }
      >
        {croppingImage && (
          <>

              <div
                onDragEnter={(e) => {
                  if (!e.dataTransfer?.types || !Array.from(e.dataTransfer.types).includes('Files')) {
                    return;
                  }
                  e.preventDefault();
                  e.stopPropagation();
                  cropModalDragDepthRef.current += 1;
                  setIsCropModalDragging(true);
                }}
                onDragOver={(e) => {
                  if (!e.dataTransfer?.types || !Array.from(e.dataTransfer.types).includes('Files')) {
                    return;
                  }
                  e.preventDefault();
                  e.stopPropagation();
                  e.dataTransfer.dropEffect = 'copy';
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  cropModalDragDepthRef.current = Math.max(0, cropModalDragDepthRef.current - 1);
                  if (cropModalDragDepthRef.current === 0) setIsCropModalDragging(false);
                }}
                onDrop={(e) => {
                  cropModalDragDepthRef.current = 0;
                  setIsCropModalDragging(false);
                  const file = extractDroppedImageFile(e.dataTransfer);
                  if (!file) return;
                  e.preventDefault();
                  e.stopPropagation();
                  void handleCropReplacementFile(file);
                }}
                className={`flex-1 overflow-y-auto p-6 space-y-4 transition-colors ${
                  isCropModalDragging ? 'bg-amber-500/5 ring-2 ring-inset ring-amber-400/60' : ''
                }`}
              >
                {cropError && (
                  <div className="p-3 rounded-xl bg-rose-950/45 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2">
                    <WarningCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>{cropError}</span>
                  </div>
                )}

                {isLoadingCropSource ? (
                  <div className="py-16 text-center space-y-2.5">
                    <ArrowsClockwise className="w-8 h-8 text-amber-400 animate-spin mx-auto" />
                    <p className="text-xs font-medium text-stone-300">
                      Loading screenshot for 16:9 cropping...
                    </p>
                  </div>
                ) : cropSource ? (
                  <HeroImageCropper
                    src={cropSource.src}
                    naturalWidth={cropSource.naturalWidth}
                    naturalHeight={cropSource.naturalHeight}
                    transform={cropTransform}
                    onChange={setCropTransform}
                    stageHeightClass="h-[340px] sm:h-[390px]"
                    disabled={mutatingId !== null}
                  />
                ) : (
                  <div className="py-10 px-6 rounded-2xl border border-dashed border-stone-800 bg-stone-950/40 text-center space-y-3">
                    <p className="text-xs text-stone-400 max-w-md mx-auto">
                      Could not load the remote image directly. You can still upload a replacement
                      JPG, PNG, or WEBP screenshot from your computer and crop it here.
                    </p>
                    <button
                      type="button"
                      onClick={() => cropFileInputRef.current?.click()}
                      className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <UploadSimple className="w-3.5 h-3.5" />
                      <span>Choose Replacement Image</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="px-6 py-4 border-t border-stone-800 bg-stone-950/60 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <span className="text-[11px] text-stone-400">
                  Images only (JPG, PNG, WEBP) &bull; Preserved up to 3840&times;2160 (lossless PNG or max-quality WEBP) before
                  saving to R2.
                </span>
                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={() => setCroppingImage(null)}
                    disabled={mutatingId !== null}
                    className="px-4 py-2 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-xs font-semibold text-stone-300 cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleSaveCrop()}
                    disabled={mutatingId !== null || isLoadingCropSource || !cropSource}
                    className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 shadow-md shadow-amber-500/20 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {mutatingId === croppingImage.id ? (
                      <>
                        <ArrowsClockwise className="w-3.5 h-3.5 animate-spin" />
                        <span>Optimizing &amp; Saving...</span>
                      </>
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5" weight="bold" />
                        <span>Save Cropped Image</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
          </>
        )}
      </FloatingModalWindow>

      {/* Delete Confirm Modal */}
      {deletingImage &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            className="fixed inset-0 !m-0 w-screen h-screen z-[1475] bg-stone-950/85 backdrop-blur-md flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Delete Hero Image"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-3xl border border-rose-500/30 bg-stone-900/95 shadow-2xl p-6 space-y-4"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-400 flex items-center justify-center shrink-0">
                  <Trash className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-display font-bold text-base text-stone-100">
                    Delete Hero Screenshot?
                  </h3>
                  <p className="text-xs text-stone-400 leading-relaxed">
                    Permanently delete{' '}
                    <strong className="text-stone-200">{deletingImage.title}</strong>? This
                    removes the image from storage and cannot be undone.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDeletingImage(null)}
                  disabled={mutatingId !== null}
                  className="px-4 py-2 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-xs font-semibold text-stone-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleConfirmDelete()}
                  disabled={mutatingId !== null}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {mutatingId !== null ? 'Deleting...' : 'Delete Permanently'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Review Alteration Request Modal */}
      {reviewingAlterationImage &&
        reviewingAlterationImage.pending_alteration_request &&
        typeof document !== 'undefined' &&
        (() => {
          const alt = reviewingAlterationImage.pending_alteration_request;
          const fieldDiffs: Array<{
            label: string;
            current: string;
            proposed: string;
            changed: boolean;
          }> = [
            {
              label: 'Title',
              current: reviewingAlterationImage.title || '—',
              proposed: alt.title || '—',
              changed: (alt.title || '') !== (reviewingAlterationImage.title || ''),
            },
            {
              label: 'Pilot Credit',
              current: reviewingAlterationImage.callsign_credit || '—',
              proposed: alt.callsign_credit || '—',
              changed:
                (alt.callsign_credit || '') !==
                (reviewingAlterationImage.callsign_credit || ''),
            },
            {
              label: 'Theatre',
              current: reviewingAlterationImage.theatre || '—',
              proposed: alt.theatre || '—',
              changed: (alt.theatre || '') !== (reviewingAlterationImage.theatre || ''),
            },
            {
              label: 'Caption',
              current: reviewingAlterationImage.caption || '—',
              proposed: alt.caption || '—',
              changed: (alt.caption || '') !== (reviewingAlterationImage.caption || ''),
            },
          ];

          return createPortal(
            <div
              onClick={(e) => e.stopPropagation()}
              className="fixed inset-0 !m-0 w-screen h-screen z-[1475] bg-stone-950/85 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
              role="dialog"
              aria-modal="true"
              aria-label="Review Alteration Request"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-3xl rounded-3xl border border-sky-500/35 bg-stone-900/95 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
              >
                <div className="px-6 py-4 border-b border-stone-800 bg-stone-950/70 flex items-center justify-between gap-3 shrink-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/35 text-sky-400 flex items-center justify-center shrink-0">
                      <NotePencil className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display font-bold text-base text-stone-100 truncate">
                        Review Alteration Request
                      </h3>
                      <p className="text-xs text-stone-400 truncate">
                        Requested by {alt.requested_by_name || reviewingAlterationImage.credit}
                        {alt.created_at ? ` on ${formatShortDate(alt.created_at)}` : ''}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (mutatingId === null) setReviewingAlterationImage(null);
                    }}
                    className="w-8 h-8 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-stone-100 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-6 space-y-5">
                  {alterationReviewError && (
                    <div className="p-3 rounded-xl bg-rose-950/45 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
                      <WarningCircle className="w-4 h-4 text-rose-400 shrink-0" />
                      <span>{alterationReviewError}</span>
                    </div>
                  )}

                  {alt.request_note && (
                    <div className="p-3.5 rounded-2xl bg-sky-950/35 border border-sky-500/30 text-xs text-sky-100 space-y-1">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
                        Submitter Note
                      </div>
                      <p className="leading-relaxed">{alt.request_note}</p>
                    </div>
                  )}

                  {alt.has_image_change && alt.image_url && (
                    <div className="space-y-2">
                      <div className="text-xs font-semibold uppercase tracking-wider text-stone-300">
                        Screenshot / Crop Comparison
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="rounded-2xl overflow-hidden border border-stone-800 bg-stone-950">
                          <div className="px-3 py-1.5 text-[11px] font-semibold text-stone-400 border-b border-stone-800">
                            Current Live Image
                          </div>
                          <div className="aspect-video">
                            <img
                              src={reviewingAlterationImage.image_url}
                              alt="Current live"
                              className="w-full h-full object-cover"
                            />
                          </div>
                        </div>
                        <div className="rounded-2xl overflow-hidden border border-sky-500/50 bg-stone-950">
                          <div className="px-3 py-1.5 text-[11px] font-bold text-sky-300 border-b border-sky-500/30 bg-sky-950/30">
                            Proposed Replacement / Crop
                          </div>
                          <div className="aspect-video">
                            <img
                              src={alt.image_url}
                              alt="Proposed replacement"
                              className="w-full h-full object-cover"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="text-xs font-semibold uppercase tracking-wider text-stone-300">
                      Metadata Changes
                    </div>
                    <div className="space-y-2">
                      {fieldDiffs.map((diff) => (
                        <div
                          key={diff.label}
                          className={`p-3 rounded-xl border text-xs ${
                            diff.changed
                              ? 'bg-sky-950/25 border-sky-500/35'
                              : 'bg-stone-950/50 border-stone-800/80 opacity-70'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="font-semibold text-stone-300">{diff.label}</span>
                            {diff.changed ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/20 text-sky-300 border border-sky-500/35">
                                Modified
                              </span>
                            ) : (
                              <span className="text-[10px] text-stone-500">Unchanged</span>
                            )}
                          </div>
                          {diff.changed ? (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <div className="p-2 rounded-lg bg-stone-950/80 border border-stone-800 text-stone-400 line-through">
                                {diff.current}
                              </div>
                              <div className="p-2 rounded-lg bg-sky-950/40 border border-sky-500/30 text-sky-100 font-medium">
                                {diff.proposed}
                              </div>
                            </div>
                          ) : (
                            <div className="text-stone-400">{diff.current}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {showDeclineAlterationForm && (
                    <form
                      onSubmit={handleDeclineAlteration}
                      className="p-4 rounded-2xl bg-rose-950/30 border border-rose-500/35 space-y-3"
                    >
                      <label
                        htmlFor="hero-decline-alt-reason"
                        className="block text-xs font-semibold text-rose-200"
                      >
                        Reason for Declining Alterations <span className="text-rose-400">*</span>
                      </label>
                      <textarea
                        id="hero-decline-alt-reason"
                        value={alterationDeclineReason}
                        onChange={(e) => setAlterationDeclineReason(e.target.value)}
                        rows={2}
                        maxLength={1000}
                        required
                        placeholder="Explain why these requested changes were declined..."
                        className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-rose-500/40 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-rose-400 resize-none"
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowDeclineAlterationForm(false)}
                          disabled={mutatingId !== null}
                          className="px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-semibold text-stone-300 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={mutatingId !== null || !alterationDeclineReason.trim()}
                          className="px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          {mutatingId !== null ? 'Declining...' : 'Confirm Decline'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>

                <div className="px-6 py-4 border-t border-stone-800 bg-stone-950/70 flex flex-wrap items-center justify-between gap-2 shrink-0">
                  {!showDeclineAlterationForm ? (
                    <button
                      type="button"
                      onClick={() => setShowDeclineAlterationForm(true)}
                      disabled={mutatingId !== null}
                      className="px-4 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Decline Alterations</span>
                    </button>
                  ) : (
                    <span className="text-[11px] text-rose-300">
                      Provide a reason above to decline.
                    </span>
                  )}

                  <div className="flex items-center gap-2 ml-auto">
                    <button
                      type="button"
                      onClick={() => setReviewingAlterationImage(null)}
                      disabled={mutatingId !== null}
                      className="px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-semibold text-stone-300 cursor-pointer disabled:opacity-50"
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleApproveAlteration()}
                      disabled={mutatingId !== null}
                      className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle className="w-4 h-4" />
                      <span>
                        {mutatingId !== null ? 'Applying...' : 'Approve & Apply Changes'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </div>,
            document.body
          );
        })()}

      {/* Owner Edit / Alteration Request Modal */}
      <FloatingModalWindow
        isOpen={Boolean(ownerEditingImage)}
        onClose={() => {
          if (mutatingId === null) setOwnerEditingImage(null);
        }}
        onSubmit={handleSaveOwnerEdit}
        closeDisabled={mutatingId !== null}
        defaultWidth={960}
        defaultHeight={820}
        minWidth={580}
        minHeight={440}
        ariaLabel={
          ownerEditMode === 'alteration'
            ? 'Request Hero Image Alteration'
            : 'Edit Hero Submission'
        }
        title={
          ownerEditingImage
            ? ownerEditMode === 'alteration'
              ? ownerEditingImage.pending_alteration_request
                ? 'Edit Pending Alteration Request'
                : 'Request Alteration'
              : ownerEditingImage.status === 'rejected'
                ? 'Fix & Resubmit Screenshot'
                : 'Edit Pending Submission'
            : 'Edit Hero Submission'
        }
        subtitle={
          ownerEditMode === 'alteration'
            ? 'Propose text or crop/image changes for Council review before updating the live spotlight.'
            : 'Update your screenshot crop or metadata directly while awaiting approval.'
        }
        icon={
          <div
            className={`w-9 h-9 rounded-xl border flex items-center justify-center ${
              ownerEditMode === 'alteration'
                ? 'bg-sky-500/15 border-sky-500/35 text-sky-400'
                : 'bg-amber-500/15 border-amber-500/35 text-amber-400'
            }`}
          >
            {ownerEditMode === 'alteration' ? (
              <NotePencil className="w-5 h-5" />
            ) : (
              <PencilSimple className="w-5 h-5" />
            )}
          </div>
        }
      >
        {ownerEditingImage && (
          <div className="flex-1 overflow-y-auto p-6 space-y-5">
                {ownerEditError && (
                  <div className="p-3 rounded-xl bg-rose-950/45 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2">
                    <WarningCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <span>{ownerEditError}</span>
                  </div>
                )}

                {ownerEditMode === 'direct' && ownerEditingImage.status === 'rejected' && (
                  <div className="p-3 rounded-xl bg-amber-950/35 border border-amber-500/30 text-xs text-amber-200">
                    Saving changes will automatically resubmit this screenshot to the Pending Review
                    queue.
                    {ownerEditingImage.rejection_reason && (
                      <div className="mt-1 text-rose-200">
                        <span className="font-semibold text-rose-300">Previous Note: </span>
                        {ownerEditingImage.rejection_reason}
                      </div>
                    )}
                  </div>
                )}

                {/* Screenshot / Crop Section */}
                <div
                  onDragEnter={(e) => {
                    if (!e.dataTransfer?.types || !Array.from(e.dataTransfer.types).includes('Files')) {
                      return;
                    }
                    e.preventDefault();
                    e.stopPropagation();
                    ownerModalDragDepthRef.current += 1;
                    setIsOwnerModalDragging(true);
                  }}
                  onDragOver={(e) => {
                    if (!e.dataTransfer?.types || !Array.from(e.dataTransfer.types).includes('Files')) {
                      return;
                    }
                    e.preventDefault();
                    e.stopPropagation();
                    e.dataTransfer.dropEffect = 'copy';
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    ownerModalDragDepthRef.current = Math.max(0, ownerModalDragDepthRef.current - 1);
                    if (ownerModalDragDepthRef.current === 0) setIsOwnerModalDragging(false);
                  }}
                  onDrop={(e) => {
                    ownerModalDragDepthRef.current = 0;
                    setIsOwnerModalDragging(false);
                    const file = extractDroppedImageFile(e.dataTransfer);
                    if (!file) return;
                    e.preventDefault();
                    e.stopPropagation();
                    void handleOwnerReplacementFile(file);
                  }}
                  className={`space-y-2 rounded-2xl transition-all ${
                    isOwnerModalDragging ? 'ring-2 ring-amber-400 bg-amber-500/5 p-2' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-semibold uppercase tracking-wider text-stone-300">
                      Screenshot &amp; 16:9 Crop
                    </label>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleOwnerRecropCurrent()}
                        disabled={isPreparingOwnerImage || mutatingId !== null}
                        className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Crop className="w-3.5 h-3.5" />
                        <span>Re-crop Current</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => ownerEditFileInputRef.current?.click()}
                        disabled={isPreparingOwnerImage || mutatingId !== null}
                        className="px-2.5 py-1 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-700 text-stone-200 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <UploadSimple className="w-3.5 h-3.5" />
                        <span>Replace Image</span>
                      </button>
                      {(ownerEditPrepared ||
                        (ownerEditMode === 'alteration' &&
                          !ownerClearProposedImage &&
                          ownerEditingImage.pending_alteration_request?.has_image_change)) && (
                        <button
                          type="button"
                          onClick={() => {
                            setOwnerEditPrepared(null);
                            setOwnerEditSource(null);
                            setIsOwnerEditCropping(false);
                            setOwnerClearProposedImage(true);
                          }}
                          disabled={mutatingId !== null}
                          className="px-2.5 py-1 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-700 text-stone-400 hover:text-stone-200 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
                        >
                          Revert Image
                        </button>
                      )}
                    </div>
                  </div>

                  <input
                    ref={ownerEditFileInputRef}
                    type="file"
                    accept={HERO_FILE_ACCEPT}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      void handleOwnerReplacementFile(file);
                    }}
                    className="hidden"
                  />

                  {isPreparingOwnerImage ? (
                    <div className="p-8 rounded-2xl border border-stone-800 bg-stone-950/70 text-center space-y-2">
                      <ArrowsClockwise className="w-7 h-7 text-amber-400 animate-spin mx-auto" />
                      <p className="text-xs text-stone-300">Loading screenshot for cropping...</p>
                    </div>
                  ) : isOwnerEditCropping && ownerEditSource ? (
                    <div className="rounded-2xl border border-amber-500/35 bg-stone-950/70 p-3.5 space-y-3">
                      <HeroImageCropper
                        src={ownerEditSource.src}
                        naturalWidth={ownerEditSource.naturalWidth}
                        naturalHeight={ownerEditSource.naturalHeight}
                        transform={ownerEditCropTransform}
                        onChange={setOwnerEditCropTransform}
                        disabled={mutatingId !== null || isPreparingOwnerImage}
                      />
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setIsOwnerEditCropping(false)}
                          disabled={isPreparingOwnerImage}
                          className="px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-semibold text-stone-300 cursor-pointer"
                        >
                          Cancel Crop
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleApplyOwnerCrop()}
                          disabled={isPreparingOwnerImage || mutatingId !== null}
                          className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" weight="bold" />
                          <span>Apply Crop</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-2xl overflow-hidden border border-stone-800 bg-stone-950">
                      <div className="relative aspect-video">
                        <img
                          src={
                            ownerEditPrepared
                              ? ownerEditPrepared.dataUrl
                              : ownerEditMode === 'alteration' &&
                                  !ownerClearProposedImage &&
                                  ownerEditingImage.pending_alteration_request?.image_url
                                ? ownerEditingImage.pending_alteration_request.image_url
                                : ownerEditingImage.image_url
                          }
                          alt={ownerEditTitle || ownerEditingImage.title}
                          className="w-full h-full object-cover"
                        />
                        {(ownerEditPrepared ||
                          (ownerEditMode === 'alteration' &&
                            !ownerClearProposedImage &&
                            ownerEditingImage.pending_alteration_request?.has_image_change)) && (
                          <span className="absolute top-3 left-3 px-2.5 py-0.5 rounded-full bg-amber-500/90 text-stone-950 text-[11px] font-bold">
                            {ownerEditPrepared ? 'Updated Crop Ready' : 'Proposed Image Attached'}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Metadata Inputs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5 sm:col-span-2">
                    <label
                      htmlFor="hero-owner-edit-title"
                      className="block text-xs font-semibold uppercase tracking-wider text-stone-300"
                    >
                      Title <span className="text-amber-400">*</span>
                    </label>
                    <input
                      id="hero-owner-edit-title"
                      type="text"
                      value={ownerEditTitle}
                      onChange={(e) => setOwnerEditTitle(e.target.value)}
                      maxLength={120}
                      required
                      className="w-full px-3.5 py-2 rounded-xl bg-stone-950 border border-stone-800 text-sm text-stone-100 focus:outline-none focus:border-amber-500/60"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="hero-owner-edit-credit"
                      className="block text-xs font-semibold uppercase tracking-wider text-stone-300"
                    >
                      Pilot Credit / Callsign
                    </label>
                    <input
                      id="hero-owner-edit-credit"
                      type="text"
                      value={ownerEditCredit}
                      onChange={(e) => setOwnerEditCredit(e.target.value)}
                      maxLength={80}
                      placeholder={memberProfile.callsign || 'Leave blank for account callsign'}
                      className="w-full px-3.5 py-2 rounded-xl bg-stone-950 border border-stone-800 text-sm text-stone-100 focus:outline-none focus:border-amber-500/60"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="hero-owner-edit-theatre"
                      className="block text-xs font-semibold uppercase tracking-wider text-stone-300"
                    >
                      DCS Theatre / Map
                    </label>
                    <input
                      id="hero-owner-edit-theatre"
                      type="text"
                      list="gtfo-hero-owner-theatres"
                      value={ownerEditTheatre}
                      onChange={(e) => setOwnerEditTheatre(e.target.value)}
                      maxLength={80}
                      placeholder="e.g. Syria, Caucasus, Kola"
                      className="w-full px-3.5 py-2 rounded-xl bg-stone-950 border border-stone-800 text-sm text-stone-100 focus:outline-none focus:border-amber-500/60"
                    />
                    <datalist id="gtfo-hero-owner-theatres">
                      {theatres.map((t) => (
                        <option key={t} value={t} />
                      ))}
                    </datalist>
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <label
                      htmlFor="hero-owner-edit-caption"
                      className="block text-xs font-semibold uppercase tracking-wider text-stone-300"
                    >
                      Caption / Sortie Context
                    </label>
                    <textarea
                      id="hero-owner-edit-caption"
                      value={ownerEditCaption}
                      onChange={(e) => setOwnerEditCaption(e.target.value)}
                      maxLength={1000}
                      rows={3}
                      className="w-full px-3.5 py-2 rounded-xl bg-stone-950 border border-stone-800 text-sm text-stone-100 focus:outline-none focus:border-amber-500/60 resize-none"
                    />
                  </div>

                  {ownerEditMode === 'alteration' && (
                    <div className="space-y-1.5 sm:col-span-2">
                      <label
                        htmlFor="hero-owner-edit-note"
                        className="block text-xs font-semibold uppercase tracking-wider text-stone-300"
                      >
                        Alteration Note (Optional)
                      </label>
                      <textarea
                        id="hero-owner-edit-note"
                        value={ownerEditNote}
                        onChange={(e) => setOwnerEditNote(e.target.value)}
                        maxLength={1000}
                        rows={2}
                        placeholder="Briefly explain what you fixed (e.g. fixed spelling in title, tightened crop)..."
                        className="w-full px-3.5 py-2 rounded-xl bg-stone-950 border border-stone-800 text-sm text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-sky-500/60 resize-none"
                      />
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-stone-800 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setOwnerEditingImage(null)}
                    disabled={mutatingId !== null}
                    className="px-4 py-2 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-xs font-semibold text-stone-300 cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={mutatingId !== null || isPreparingOwnerImage || !ownerEditTitle.trim()}
                    className={`px-5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50 ${
                      ownerEditMode === 'alteration'
                        ? 'bg-sky-500 hover:bg-sky-400 text-stone-950 shadow-md shadow-sky-500/20'
                        : 'bg-amber-500 hover:bg-amber-400 text-stone-950 shadow-md shadow-amber-500/20'
                    }`}
                  >
                    {mutatingId !== null ? (
                      <>
                        <ArrowsClockwise className="w-3.5 h-3.5 animate-spin" />
                        <span>Saving...</span>
                      </>
                    ) : ownerEditMode === 'alteration' ? (
                      <>
                        <NotePencil className="w-3.5 h-3.5" />
                        <span>
                          {ownerEditingImage.pending_alteration_request
                            ? 'Update Alteration Request'
                            : 'Submit Alteration Request'}
                        </span>
                      </>
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5" weight="bold" />
                        <span>
                          {ownerEditingImage.status === 'rejected'
                            ? 'Save & Resubmit'
                            : 'Save Changes'}
                        </span>
                      </>
                    )}
                  </button>
                </div>
          </div>
        )}
      </FloatingModalWindow>

      {/* Floating Drag Preview Chip */}
      {draggedImageId !== null &&
        dragPointer &&
        typeof document !== 'undefined' &&
        (() => {
          const draggedItem = images.find((item) => item.id === draggedImageId);
          if (!draggedItem) return null;
          const targetItem =
            dragOverImageId !== null
              ? images.find((item) => item.id === dragOverImageId)
              : null;
          return createPortal(
            <div
              className="pointer-events-none fixed z-[1480] flex items-center gap-2.5 px-3 py-2 rounded-2xl bg-stone-950/95 border border-amber-400/75 shadow-2xl shadow-black/70 backdrop-blur-md text-xs text-stone-100 max-w-xs"
              style={{
                left: dragPointer.x + 14,
                top: dragPointer.y + 14,
              }}
            >
              <img
                src={draggedItem.image_url}
                alt={draggedItem.title}
                className="w-12 h-7 object-cover rounded-md border border-stone-800 shrink-0"
              />
              <div className="min-w-0">
                <div className="font-semibold text-amber-300 truncate">{draggedItem.title}</div>
                {targetItem && targetItem.id !== draggedItem.id ? (
                  <div className="text-[11px] text-stone-400 truncate">
                    &rarr; Move to #{targetItem.sort_order}
                  </div>
                ) : dragBlockedReason ? (
                  <div className="text-[11px] text-rose-300 truncate">{dragBlockedReason}</div>
                ) : null}
              </div>
            </div>,
            document.body
          );
        })()}
    </div>
  );
};
