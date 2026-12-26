import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowsClockwise,
  CheckCircle,
  CircleNotch,
  FloppyDisk,
  Key,
  Link as LinkIcon,
  LockKey,
  MagnifyingGlass,
  Plus,
  ShieldCheck,
  ShieldWarning,
  Trash,
  Users,
  Warning,
  X,
} from '@phosphor-icons/react';
import { AvatarImage } from '../components/AvatarImage';
import { FloatingModalWindow } from '../components/FloatingModalWindow';
import { PageHeader } from '../components/PageHeader';
import { PaginationBar } from '../components/PaginationBar';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import {
  AdminRoleRecord,
  PermissionCatalog,
  RoleAdminUserRecord,
  createAdminPermission,
  createAdminRole,
  deleteAdminRole,
  fetchRoleAdminUsers,
  fetchRolesAdminOverview,
  syncAdminRoleMembers,
  syncAdminUserRoles,
  updateAdminRole,
} from '../services/rolesAdminService';

type PrimaryTab = 'roles' | 'users';
type PermCategoryTab = 'custom' | 'resources' | 'pages' | 'other';
type PermSelectionFilter = 'all' | 'selected' | 'unselected';

const USERS_PAGE_SIZE = 25;

const EMPTY_CATALOG: PermissionCatalog = {
  custom: [],
  resources: [],
  pages: [],
  other: [],
  total: 0,
};

function sameStringSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  return b.every((item) => setA.has(item));
}

function getRoleBadgeClasses(roleName: string): string {
  const lower = roleName.toLowerCase();
  if (lower === 'super_admin') {
    return 'bg-red-500/15 border-red-500/40 text-red-300';
  }
  if (lower === 'council member') {
    return 'bg-amber-500/15 border-amber-500/40 text-amber-300';
  }
  if (lower === 'squadron leadership') {
    return 'bg-sky-500/15 border-sky-500/40 text-sky-300';
  }
  if (lower === 'specialist') {
    return 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300';
  }
  return 'bg-stone-800/80 border-stone-700 text-stone-300';
}

export const RolesManageView: React.FC<{ subNav?: React.ReactNode }> = ({ subNav }) => {
  const { settings, userSession, permissions, syncMemberPortal, addLog } = useApp();
  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;

  const isAuthorized = Boolean(permissions?.is_super_admin);

  const [primaryTab, setPrimaryTab] = useState<PrimaryTab>('roles');
  const [roles, setRoles] = useState<AdminRoleRecord[]>([]);
  const [catalog, setCatalog] = useState<PermissionCatalog>(EMPTY_CATALOG);
  const [guards, setGuards] = useState<string[]>(['web']);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Roles editor state
  const [roleListSearch, setRoleListSearch] = useState('');
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftGuard, setDraftGuard] = useState('web');
  const [draftDiscordRole, setDraftDiscordRole] = useState('');
  const [draftPermissions, setDraftPermissions] = useState<string[]>([]);
  const [isSavingRole, setIsSavingRole] = useState(false);
  const [saveRoleError, setSaveRoleError] = useState<string | null>(null);

  // Permission matrix filters
  const [permCategory, setPermCategory] = useState<PermCategoryTab>('custom');
  const [permSearch, setPermSearch] = useState('');
  const [permFilter, setPermFilter] = useState<PermSelectionFilter>('all');

  // Create Role modal
  const [isCreateRoleOpen, setIsCreateRoleOpen] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleGuard, setNewRoleGuard] = useState('web');
  const [newRoleDiscordId, setNewRoleDiscordId] = useState('');
  const [newRoleCopyFromId, setNewRoleCopyFromId] = useState<string>('');
  const [isCreatingRole, setIsCreatingRole] = useState(false);
  const [createRoleError, setCreateRoleError] = useState<string | null>(null);

  // Create Permission modal
  const [isCreatePermOpen, setIsCreatePermOpen] = useState(false);
  const [newPermName, setNewPermName] = useState('');
  const [newPermGuard, setNewPermGuard] = useState('web');
  const [isCreatingPerm, setIsCreatingPerm] = useState(false);
  const [createPermError, setCreatePermError] = useState<string | null>(null);

  // Users data (shared between Role Members modal and User Roles tab)
  const [users, setUsers] = useState<RoleAdminUserRecord[]>([]);
  const [usersLoaded, setUsersLoaded] = useState(false);
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);
  const [usersError, setUsersError] = useState<string | null>(null);

  // Role Members modal
  const [isRoleMembersOpen, setIsRoleMembersOpen] = useState(false);
  const [roleMembersDraftIds, setRoleMembersDraftIds] = useState<number[]>([]);
  const [roleMembersSearch, setRoleMembersSearch] = useState('');
  const [roleMembersAssignedOnly, setRoleMembersAssignedOnly] = useState(false);
  const [isSavingRoleMembers, setIsSavingRoleMembers] = useState(false);
  const [roleMembersError, setRoleMembersError] = useState<string | null>(null);

  // User Roles tab filters & modal
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('all');
  const [userTierFilter, setUserTierFilter] = useState<'all' | 'core' | 'community'>('all');
  const [userStatusFilter, setUserStatusFilter] = useState<'all' | 'active'>('all');
  const [userPage, setUserPage] = useState(1);

  const [editingUser, setEditingUser] = useState<RoleAdminUserRecord | null>(null);
  const [editingUserRolesDraft, setEditingUserRolesDraft] = useState<string[]>([]);
  const [editingUserRoleSearch, setEditingUserRoleSearch] = useState('');
  const [isSavingUserRoles, setIsSavingUserRoles] = useState(false);
  const [editUserRolesError, setEditUserRolesError] = useState<string | null>(null);

  const loadSeqRef = useRef(0);

  const hydrateDraftFromRole = useCallback((role: AdminRoleRecord | null) => {
    if (!role) {
      setDraftName('');
      setDraftGuard('web');
      setDraftDiscordRole('');
      setDraftPermissions([]);
      setSaveRoleError(null);
      return;
    }
    setDraftName(role.name);
    setDraftGuard(role.guard_name || 'web');
    setDraftDiscordRole(role.discord_role || '');
    setDraftPermissions([...role.permissions]);
    setSaveRoleError(null);
  }, []);

  const loadOverview = useCallback(
    async (silent = false, selectRoleId?: number | null) => {
      if (!isAuthorized) {
        setIsLoading(false);
        return;
      }
      const seq = ++loadSeqRef.current;
      if (silent) setIsRefreshing(true);
      else setIsLoading(true);
      setErrorMsg(null);

      try {
        const res = await fetchRolesAdminOverview(baseUrl, userSession?.accessToken);
        if (seq !== loadSeqRef.current) return;

        const nextRoles = Array.isArray(res.roles) ? res.roles : [];
        setRoles(nextRoles);
        setCatalog(res.permission_catalog || EMPTY_CATALOG);
        setGuards(Array.isArray(res.guards) && res.guards.length > 0 ? res.guards : ['web']);

        const targetId =
          selectRoleId !== undefined
            ? selectRoleId
            : selectedRoleId !== null && nextRoles.some((r) => r.id === selectedRoleId)
              ? selectedRoleId
              : nextRoles[0]?.id ?? null;

        setSelectedRoleId(targetId);
        const targetRole = nextRoles.find((r) => r.id === targetId) ?? null;
        hydrateDraftFromRole(targetRole);
      } catch (err) {
        if (seq !== loadSeqRef.current) return;
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load roles and permissions.');
      } finally {
        if (seq === loadSeqRef.current) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [baseUrl, hydrateDraftFromRole, isAuthorized, selectedRoleId, userSession?.accessToken]
  );

  const loadUsers = useCallback(
    async (force = false) => {
      if (!isAuthorized) return [];
      if (usersLoaded && !force) return users;
      setIsLoadingUsers(true);
      setUsersError(null);
      try {
        const res = await fetchRoleAdminUsers(baseUrl, userSession?.accessToken);
        const list = Array.isArray(res.users) ? res.users : [];
        setUsers(list);
        setUsersLoaded(true);
        return list;
      } catch (err) {
        setUsersError(err instanceof Error ? err.message : 'Unable to load Task Force members.');
        return [];
      } finally {
        setIsLoadingUsers(false);
      }
    },
    [baseUrl, isAuthorized, userSession?.accessToken, users, usersLoaded]
  );

  useEffect(() => {
    void loadOverview(false);
  }, [baseUrl, isAuthorized, userSession?.accessToken]);

  useEffect(() => {
    if (primaryTab === 'users' && !usersLoaded && isAuthorized) {
      void loadUsers(false);
    }
  }, [primaryTab, usersLoaded, isAuthorized, loadUsers]);

  useEffect(() => {
    setUserPage(1);
  }, [userSearch, userRoleFilter, userTierFilter, userStatusFilter]);

  const selectedRole = useMemo(
    () => roles.find((r) => r.id === selectedRoleId) ?? null,
    [roles, selectedRoleId]
  );

  const isDirty = useMemo(() => {
    if (!selectedRole) return false;
    return (
      draftName.trim() !== selectedRole.name ||
      draftGuard.trim() !== selectedRole.guard_name ||
      draftDiscordRole.trim() !== (selectedRole.discord_role || '') ||
      !sameStringSet(draftPermissions, selectedRole.permissions)
    );
  }, [selectedRole, draftName, draftGuard, draftDiscordRole, draftPermissions]);

  const handleSelectRole = (role: AdminRoleRecord) => {
    if (role.id === selectedRoleId) return;
    if (isDirty && !window.confirm('You have unsaved changes to this role. Discard them and switch?')) {
      return;
    }
    setSelectedRoleId(role.id);
    hydrateDraftFromRole(role);
    setStatusBanner(null);
  };

  const draftPermSet = useMemo(() => new Set(draftPermissions), [draftPermissions]);

  const filteredRoles = useMemo(() => {
    const q = roleListSearch.trim().toLowerCase();
    if (!q) return roles;
    return roles.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        (r.discord_role && r.discord_role.toLowerCase().includes(q))
    );
  }, [roles, roleListSearch]);

  const togglePermission = (permName: string) => {
    setDraftPermissions((prev) =>
      prev.includes(permName) ? prev.filter((p) => p !== permName) : [...prev, permName]
    );
  };

  const applyBulkPermissions = (names: string[], checked: boolean) => {
    if (names.length === 0) return;
    setDraftPermissions((prev) => {
      const next = new Set(prev);
      names.forEach((n) => {
        if (checked) next.add(n);
        else next.delete(n);
      });
      return Array.from(next);
    });
  };

  const filteredCustomPerms = useMemo(() => {
    const q = permSearch.trim().toLowerCase();
    return catalog.custom.filter((item) => {
      const isChecked = draftPermSet.has(item.name);
      if (permFilter === 'selected' && !isChecked) return false;
      if (permFilter === 'unselected' && isChecked) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [catalog.custom, draftPermSet, permFilter, permSearch]);

  const filteredResourceGroups = useMemo(() => {
    const q = permSearch.trim().toLowerCase();
    return catalog.resources
      .map((group) => {
        const subjectMatches =
          !q ||
          group.subject.toLowerCase().includes(q) ||
          group.label.toLowerCase().includes(q);
        const matchingPerms = group.permissions.filter((p) => {
          const isChecked = draftPermSet.has(p.name);
          if (permFilter === 'selected' && !isChecked) return false;
          if (permFilter === 'unselected' && isChecked) return false;
          if (!q) return true;
          return subjectMatches || p.name.toLowerCase().includes(q) || p.action.toLowerCase().includes(q);
        });
        return { ...group, permissions: matchingPerms };
      })
      .filter((group) => group.permissions.length > 0);
  }, [catalog.resources, draftPermSet, permFilter, permSearch]);

  const filteredPagePerms = useMemo(() => {
    const q = permSearch.trim().toLowerCase();
    return catalog.pages.filter((item) => {
      const isChecked = draftPermSet.has(item.name);
      if (permFilter === 'selected' && !isChecked) return false;
      if (permFilter === 'unselected' && isChecked) return false;
      if (!q) return true;
      return item.name.toLowerCase().includes(q) || item.label.toLowerCase().includes(q);
    });
  }, [catalog.pages, draftPermSet, permFilter, permSearch]);

  const filteredOtherPerms = useMemo(() => {
    const q = permSearch.trim().toLowerCase();
    return catalog.other.filter((item) => {
      const isChecked = draftPermSet.has(item.name);
      if (permFilter === 'selected' && !isChecked) return false;
      if (permFilter === 'unselected' && isChecked) return false;
      if (!q) return true;
      return item.name.toLowerCase().includes(q) || item.label.toLowerCase().includes(q);
    });
  }, [catalog.other, draftPermSet, permFilter, permSearch]);

  const visiblePermissionNames = useMemo(() => {
    if (permCategory === 'custom') return filteredCustomPerms.map((p) => p.name);
    if (permCategory === 'resources') {
      return filteredResourceGroups.flatMap((g) => g.permissions.map((p) => p.name));
    }
    if (permCategory === 'pages') return filteredPagePerms.map((p) => p.name);
    return filteredOtherPerms.map((p) => p.name);
  }, [permCategory, filteredCustomPerms, filteredResourceGroups, filteredPagePerms, filteredOtherPerms]);

  const categoryCounts = useMemo(() => {
    const allResourceNames = catalog.resources.flatMap((g) => g.permissions.map((p) => p.name));
    return {
      custom: {
        selected: catalog.custom.filter((p) => draftPermSet.has(p.name)).length,
        total: catalog.custom.length,
      },
      resources: {
        selected: allResourceNames.filter((n) => draftPermSet.has(n)).length,
        total: allResourceNames.length,
      },
      pages: {
        selected: catalog.pages.filter((p) => draftPermSet.has(p.name)).length,
        total: catalog.pages.length,
      },
      other: {
        selected: catalog.other.filter((p) => draftPermSet.has(p.name)).length,
        total: catalog.other.length,
      },
    };
  }, [catalog, draftPermSet]);

  const handleSaveRole = async () => {
    if (!selectedRole) return;
    setIsSavingRole(true);
    setSaveRoleError(null);
    setStatusBanner(null);

    try {
      const payload: {
        name?: string;
        guard_name?: string;
        discord_role?: string | null;
        permissions?: string[];
      } = {
        discord_role: draftDiscordRole.trim() || null,
        permissions: draftPermissions,
      };
      if (!selectedRole.is_protected) {
        payload.name = draftName.trim();
        payload.guard_name = draftGuard.trim() || 'web';
      }

      const res = await updateAdminRole(baseUrl, selectedRole.id, payload, userSession?.accessToken);
      if (!res.success) {
        throw new Error(res.error || 'Failed to update role.');
      }

      const updated = res.role;
      setRoles((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      hydrateDraftFromRole(updated);
      const msg = res.message || `Role "${updated.name}" updated.`;
      setStatusBanner(msg);
      addLog('success', 'PORTAL', msg);
      if (selectedRole.name !== updated.name && usersLoaded) {
        void loadUsers(true);
      }
      if (permissions.roles.includes(selectedRole.name)) {
        void syncMemberPortal();
      }
    } catch (err) {
      setSaveRoleError(err instanceof Error ? err.message : 'Failed to save role.');
    } finally {
      setIsSavingRole(false);
    }
  };

  const handleDeleteRole = async () => {
    if (!selectedRole || selectedRole.is_protected) return;
    const confirmed = window.confirm(
      `Delete role "${selectedRole.name}"?\n\nThis will remove it from ${selectedRole.users_count} assigned member(s) and cannot be undone.`
    );
    if (!confirmed) return;

    setIsSavingRole(true);
    setSaveRoleError(null);
    setStatusBanner(null);
    try {
      const res = await deleteAdminRole(baseUrl, selectedRole.id, userSession?.accessToken);
      if (!res.success) {
        throw new Error(res.error || 'Failed to delete role.');
      }
      const deletedName = selectedRole.name;
      const nextRoles = roles.filter((r) => r.id !== selectedRole.id);
      setRoles(nextRoles);
      const nextId = nextRoles[0]?.id ?? null;
      setSelectedRoleId(nextId);
      hydrateDraftFromRole(nextRoles.find((r) => r.id === nextId) ?? null);
      const msg = res.message || `Role "${deletedName}" deleted.`;
      setStatusBanner(msg);
      addLog('success', 'PORTAL', msg);
      if (usersLoaded) {
        setUsers((prev) =>
          prev.map((u) => ({
            ...u,
            roles: u.roles.filter((r) => r !== deletedName),
          }))
        );
      }
    } catch (err) {
      setSaveRoleError(err instanceof Error ? err.message : 'Failed to delete role.');
    } finally {
      setIsSavingRole(false);
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsCreatingRole(true);
    setCreateRoleError(null);

    try {
      const sourceRole = newRoleCopyFromId
        ? roles.find((r) => String(r.id) === newRoleCopyFromId)
        : null;

      const res = await createAdminRole(
        baseUrl,
        {
          name: newRoleName.trim(),
          guard_name: newRoleGuard.trim() || 'web',
          discord_role: newRoleDiscordId.trim() || null,
          permissions: sourceRole ? [...sourceRole.permissions] : [],
        },
        userSession?.accessToken
      );
      if (!res.success) {
        throw new Error(res.error || 'Failed to create role.');
      }
      setIsCreateRoleOpen(false);
      setNewRoleName('');
      setNewRoleGuard('web');
      setNewRoleDiscordId('');
      setNewRoleCopyFromId('');
      const msg = res.message || `Role "${res.role.name}" created.`;
      setStatusBanner(msg);
      addLog('success', 'PORTAL', msg);
      await loadOverview(true, res.role.id);
    } catch (err) {
      setCreateRoleError(err instanceof Error ? err.message : 'Failed to create role.');
    } finally {
      setIsCreatingRole(false);
    }
  };

  const handleCreatePermission = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsCreatingPerm(true);
    setCreatePermError(null);

    try {
      const res = await createAdminPermission(
        baseUrl,
        {
          name: newPermName.trim(),
          guard_name: newPermGuard.trim() || 'web',
        },
        userSession?.accessToken
      );
      if (!res.success) {
        throw new Error(res.error || 'Failed to create permission.');
      }
      setIsCreatePermOpen(false);
      setNewPermName('');
      setNewPermGuard('web');
      const msg = res.message || `Permission "${res.permission.name}" created.`;
      setStatusBanner(msg);
      addLog('success', 'PORTAL', msg);
      await loadOverview(true, selectedRoleId);
    } catch (err) {
      setCreatePermError(err instanceof Error ? err.message : 'Failed to create permission.');
    } finally {
      setIsCreatingPerm(false);
    }
  };

  const openRoleMembersModal = async () => {
    if (!selectedRole) return;
    setRoleMembersError(null);
    setRoleMembersSearch('');
    setRoleMembersAssignedOnly(false);
    setIsRoleMembersOpen(true);

    const list = await loadUsers(false);
    const assigned = list
      .filter((u) => u.roles.includes(selectedRole.name))
      .map((u) => u.id);
    setRoleMembersDraftIds(assigned);
  };

  const handleSaveRoleMembers = async () => {
    if (!selectedRole) return;
    setIsSavingRoleMembers(true);
    setRoleMembersError(null);

    try {
      const res = await syncAdminRoleMembers(
        baseUrl,
        selectedRole.id,
        roleMembersDraftIds,
        userSession?.accessToken
      );
      if (!res.success) {
        throw new Error(res.error || 'Failed to update role members.');
      }
      const targetSet = new Set(res.member_ids || roleMembersDraftIds);
      setRoles((prev) => prev.map((r) => (r.id === res.role.id ? res.role : r)));
      setUsers((prev) =>
        prev.map((u) => {
          const has = u.roles.includes(selectedRole.name);
          const shouldHave = targetSet.has(u.id);
          if (has === shouldHave) return u;
          const nextRoles = shouldHave
            ? [...u.roles, selectedRole.name].sort((a, b) => a.localeCompare(b))
            : u.roles.filter((r) => r !== selectedRole.name);
          return { ...u, roles: nextRoles };
        })
      );
      setIsRoleMembersOpen(false);
      const msg = res.message || `Updated members for role "${selectedRole.name}".`;
      setStatusBanner(msg);
      addLog('success', 'PORTAL', msg);
      if (users.some((u) => u.discord_id && u.discord_id === userSession?.id)) {
        void syncMemberPortal();
      }
    } catch (err) {
      setRoleMembersError(err instanceof Error ? err.message : 'Failed to update role members.');
    } finally {
      setIsSavingRoleMembers(false);
    }
  };

  const filteredRoleModalUsers = useMemo(() => {
    const q = roleMembersSearch.trim().toLowerCase();
    const draftSet = new Set(roleMembersDraftIds);
    return users.filter((u) => {
      if (roleMembersAssignedOnly && !draftSet.has(u.id)) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        (u.discord_id && u.discord_id.toLowerCase().includes(q)) ||
        u.squadrons.some((s) => s.toLowerCase().includes(q))
      );
    });
  }, [users, roleMembersDraftIds, roleMembersAssignedOnly, roleMembersSearch]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (userTierFilter === 'core' && u.group !== 'core') return false;
      if (userTierFilter === 'community' && u.group !== 'community') return false;
      if (userStatusFilter === 'active' && u.status !== 'active') return false;
      if (userRoleFilter === 'none' && u.roles.length > 0) return false;
      if (
        userRoleFilter !== 'all' &&
        userRoleFilter !== 'none' &&
        !u.roles.includes(userRoleFilter)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        (u.discord_id && u.discord_id.toLowerCase().includes(q)) ||
        u.squadrons.some((s) => s.toLowerCase().includes(q)) ||
        u.positions.some((p) => p.toLowerCase().includes(q)) ||
        u.roles.some((r) => r.toLowerCase().includes(q))
      );
    });
  }, [users, userSearch, userTierFilter, userStatusFilter, userRoleFilter]);

  const pagedUsers = useMemo(() => {
    const start = (userPage - 1) * USERS_PAGE_SIZE;
    return filteredUsers.slice(start, start + USERS_PAGE_SIZE);
  }, [filteredUsers, userPage]);

  const openEditUserRoles = (user: RoleAdminUserRecord) => {
    setEditingUser(user);
    setEditingUserRolesDraft([...user.roles]);
    setEditingUserRoleSearch('');
    setEditUserRolesError(null);
  };

  const handleSaveUserRoles = async () => {
    if (!editingUser) return;
    setIsSavingUserRoles(true);
    setEditUserRolesError(null);

    try {
      const res = await syncAdminUserRoles(
        baseUrl,
        editingUser.id,
        editingUserRolesDraft,
        userSession?.accessToken
      );
      if (!res.success) {
        throw new Error(res.error || 'Failed to update user roles.');
      }

      const prevRoles = new Set(editingUser.roles);
      const nextRoles = new Set(res.user.roles);

      setUsers((prev) => prev.map((u) => (u.id === res.user.id ? res.user : u)));
      setRoles((prev) =>
        prev.map((r) => {
          const had = prevRoles.has(r.name);
          const has = nextRoles.has(r.name);
          if (had === has) return r;
          return {
            ...r,
            users_count: Math.max(0, r.users_count + (has ? 1 : -1)),
          };
        })
      );

      setEditingUser(null);
      const msg = res.message || `Updated roles for ${res.user.name}.`;
      setStatusBanner(msg);
      addLog('success', 'PORTAL', msg);
      if (res.user.discord_id && res.user.discord_id === userSession?.id) {
        void syncMemberPortal();
      }
    } catch (err) {
      setEditUserRolesError(err instanceof Error ? err.message : 'Failed to update user roles.');
    } finally {
      setIsSavingUserRoles(false);
    }
  };

  const editingUserIsSelf = Boolean(
    editingUser?.discord_id && editingUser.discord_id === userSession?.id
  );

  if (!isAuthorized) {
    return (
      <div className="p-10 rounded-2xl bg-stone-900/80 border border-red-500/30 text-center space-y-2 max-w-xl mx-auto mt-10">
        <Warning className="w-10 h-10 text-red-400 mx-auto" weight="duotone" />
        <h2 className="text-base font-bold text-stone-100">Super Admin Clearance Required</h2>
        <p className="text-xs text-stone-400">
          Roles &amp; Permissions management is restricted exclusively to Super Administrators.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-10 w-full max-w-[2400px] mx-auto">
      <PageHeader
        ariaLabel="Roles and Permissions breadcrumb"
        breadcrumbs={[
          { label: 'S5 - Administration', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
          {
            label: 'Roles & Permissions',
            icon: <LockKey className="w-3.5 h-3.5" />,
            badge: roles.length || undefined,
          },
        ]}
        title="Roles & Permissions"
        subtitle="Manage Task Force access roles, Discord role sync IDs, permission matrices, and user role assignments."
        actions={
          <>
            <button
              type="button"
              onClick={() => {
                setCreateRoleError(null);
                setNewRoleName('');
                setNewRoleGuard(guards[0] || 'web');
                setNewRoleDiscordId('');
                setNewRoleCopyFromId('');
                setIsCreateRoleOpen(true);
              }}
              className="h-10 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" weight="bold" />
              <span>New Role</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setCreatePermError(null);
                setNewPermName('');
                setNewPermGuard(guards[0] || 'web');
                setIsCreatePermOpen(true);
              }}
              className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-200 hover:text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Key className="w-3.5 h-3.5 text-amber-400" />
              <span>New Permission</span>
            </button>
            <button
              type="button"
              onClick={() => {
                void loadOverview(true, selectedRoleId);
                if (usersLoaded) void loadUsers(true);
              }}
              disabled={isRefreshing || isLoadingUsers}
              className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-amber-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <ArrowsClockwise
                className={`w-3.5 h-3.5 text-amber-400 ${isRefreshing || isLoadingUsers ? 'animate-spin' : ''}`}
              />
              <span>Refresh</span>
            </button>
          </>
        }
      />

      {subNav}

      {/* Primary Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl bg-stone-900/90 border border-stone-800">
        {(
          [
            {
              id: 'roles' as PrimaryTab,
              label: 'Roles & Permissions',
              icon: <LockKey className="w-4 h-4" />,
              count: roles.length,
            },
            {
              id: 'users' as PrimaryTab,
              label: 'User Roles',
              icon: <Users className="w-4 h-4" />,
              count: usersLoaded ? users.length : undefined,
            },
          ]
        ).map((tab) => {
          const active = primaryTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setPrimaryTab(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-all cursor-pointer ${
                active
                  ? 'bg-amber-500 text-stone-950 font-bold shadow'
                  : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800/80'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                    active ? 'bg-stone-950/20 text-stone-950' : 'bg-stone-800 text-stone-300'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {statusBanner && (
        <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" weight="fill" />
            <span>{statusBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-emerald-300/70 hover:text-emerald-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      {/* TAB 1: Roles & Permissions */}
      {primaryTab === 'roles' && (
        isLoading ? (
          <div className="p-14 rounded-2xl border border-stone-800 bg-stone-900/80 text-center text-stone-400 text-xs flex flex-col items-center gap-2">
            <CircleNotch className="w-7 h-7 text-amber-400 animate-spin" />
            <span>Loading roles and permission catalog...</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-5 items-start">
            {/* Left Pane: Roles List */}
            <div className="rounded-2xl border border-stone-800 bg-stone-900/80 overflow-hidden flex flex-col">
              <div className="p-3 border-b border-stone-800">
                <div className="relative">
                  <MagnifyingGlass className="w-3.5 h-3.5 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={roleListSearch}
                    onChange={(e) => setRoleListSearch(e.target.value)}
                    placeholder="Filter roles..."
                    className="w-full h-9 pl-8 pr-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/50"
                  />
                </div>
              </div>

              <div className="divide-y divide-stone-800/70 max-h-[68vh] overflow-y-auto">
                {filteredRoles.length === 0 ? (
                  <div className="p-6 text-center text-xs text-stone-500">No matching roles.</div>
                ) : (
                  filteredRoles.map((role) => {
                    const active = role.id === selectedRoleId;
                    return (
                      <button
                        key={role.id}
                        type="button"
                        onClick={() => handleSelectRole(role)}
                        className={`w-full text-left p-3.5 transition-colors cursor-pointer space-y-1.5 ${
                          active
                            ? 'bg-amber-500/12 border-l-2 border-l-amber-400'
                            : 'hover:bg-stone-800/40 border-l-2 border-l-transparent'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-sm font-bold truncate ${
                              active ? 'text-amber-300' : 'text-stone-100'
                            }`}
                          >
                            {role.name}
                          </span>
                          {role.is_protected && (
                            <span className="px-1.5 py-0.5 rounded bg-red-500/15 border border-red-500/35 text-[10px] font-bold uppercase tracking-wider text-red-300 shrink-0">
                              Protected
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-stone-400">
                          <span className="px-1.5 py-0.5 rounded bg-stone-950 border border-stone-800 tabular-nums">
                            {role.permissions_count} perms
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-stone-950 border border-stone-800 tabular-nums">
                            {role.users_count} users
                          </span>
                          {role.discord_role && (
                            <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 inline-flex items-center gap-1">
                              <LinkIcon className="w-2.5 h-2.5" />
                              Discord
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right Pane: Role Editor */}
            {!selectedRole ? (
              <div className="rounded-2xl border border-stone-800 bg-stone-900/80 p-12 text-center text-xs text-stone-400">
                Select a role on the left to inspect and edit its details and permissions.
              </div>
            ) : (
              <div className="rounded-2xl border border-stone-800 bg-stone-900/80 overflow-hidden flex flex-col">
                {/* Action Header */}
                <div className="p-4 border-b border-stone-800 bg-stone-950/60 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <h2 className="text-base font-display font-bold text-stone-100 truncate">
                      {selectedRole.name}
                    </h2>
                    <span className="px-2 py-0.5 rounded-full bg-stone-800 border border-stone-700 text-[11px] font-semibold text-stone-300">
                      {selectedRole.guard_name}
                    </span>
                    {isDirty && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-[11px] font-bold text-amber-300">
                        Unsaved changes
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void openRoleMembersModal()}
                      className="h-9 px-3 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-semibold text-stone-200 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Users className="w-3.5 h-3.5 text-sky-400" />
                      <span>Members ({selectedRole.users_count})</span>
                    </button>
                    {isDirty && (
                      <button
                        type="button"
                        onClick={() => hydrateDraftFromRole(selectedRole)}
                        disabled={isSavingRole}
                        className="h-9 px-3 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-semibold text-stone-300 cursor-pointer disabled:opacity-50"
                      >
                        Discard
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleSaveRole()}
                      disabled={!isDirty || isSavingRole || !draftName.trim()}
                      className="h-9 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      {isSavingRole ? (
                        <CircleNotch className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <FloppyDisk className="w-3.5 h-3.5" weight="bold" />
                      )}
                      <span>Save Changes</span>
                    </button>
                    {!selectedRole.is_protected && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteRole()}
                        disabled={isSavingRole}
                        title={`Delete role "${selectedRole.name}"`}
                        className="h-9 px-3 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Trash className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-5 space-y-5">
                  {saveRoleError && (
                    <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
                      {saveRoleError}
                    </div>
                  )}

                  {selectedRole.is_protected && (
                    <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200 flex items-start gap-2">
                      <ShieldWarning className="w-4 h-4 text-red-400 shrink-0 mt-0.5" weight="duotone" />
                      <span>
                        <strong>super_admin</strong> bypasses all Laravel Gate and Companion permission checks automatically. Its name and guard are protected and it cannot be deleted.
                      </span>
                    </div>
                  )}

                  {/* Role Details */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400">
                        Role Name
                      </label>
                      <input
                        type="text"
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                        disabled={selectedRole.is_protected}
                        className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/50 disabled:opacity-50 disabled:cursor-not-allowed"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400">
                        Guard Name
                      </label>
                      <input
                        type="text"
                        value={draftGuard}
                        onChange={(e) => setDraftGuard(e.target.value)}
                        disabled={selectedRole.is_protected}
                        className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/50 disabled:opacity-50 disabled:cursor-not-allowed"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-stone-400">
                        Discord Role ID (Optional)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={draftDiscordRole}
                        onChange={(e) => setDraftDiscordRole(e.target.value)}
                        placeholder="e.g. 1307581870606651392"
                        className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono focus:outline-none focus:border-amber-500/50"
                      />
                    </div>
                  </div>
                  <p className="-mt-3 text-[11px] text-stone-500">
                    When a Discord Role ID is configured, assigning or removing this role automatically syncs that role in Discord via the bot observer.
                  </p>

                  {/* Permissions Matrix */}
                  <div className="pt-4 border-t border-stone-800 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-display font-bold text-stone-100">
                          Permissions Matrix
                        </h3>
                        <p className="text-[11px] text-stone-400">
                          {draftPermissions.length} of {catalog.total} permissions assigned to this role.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => applyBulkPermissions(visiblePermissionNames, true)}
                          disabled={visiblePermissionNames.length === 0}
                          className="h-8 px-2.5 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-800 text-[11px] font-semibold text-emerald-300 cursor-pointer disabled:opacity-40"
                        >
                          Select All Visible ({visiblePermissionNames.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => applyBulkPermissions(visiblePermissionNames, false)}
                          disabled={visiblePermissionNames.length === 0}
                          className="h-8 px-2.5 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-800 text-[11px] font-semibold text-stone-300 cursor-pointer disabled:opacity-40"
                        >
                          Clear Visible
                        </button>
                      </div>
                    </div>

                    {/* Category Tabs */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'custom' as PermCategoryTab, label: 'Custom Permissions', count: categoryCounts.custom },
                          { id: 'resources' as PermCategoryTab, label: 'Resources (CRUD)', count: categoryCounts.resources },
                          { id: 'pages' as PermCategoryTab, label: 'Pages & Views', count: categoryCounts.pages },
                          ...(catalog.other.length > 0
                            ? [{ id: 'other' as PermCategoryTab, label: 'Other', count: categoryCounts.other }]
                            : []),
                        ]
                      ).map((tab) => {
                        const active = permCategory === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setPermCategory(tab.id)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
                              active
                                ? 'bg-amber-500/15 border-amber-500/50 text-amber-300'
                                : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200 hover:border-stone-700'
                            }`}
                          >
                            <span>{tab.label}</span>
                            <span className="text-[10px] font-bold tabular-nums opacity-80">
                              {tab.count.selected}/{tab.count.total}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Search + Selection Filter */}
                    <div className="flex flex-wrap items-center gap-2.5">
                      <div className="relative flex-1 min-w-[200px] max-w-md">
                        <MagnifyingGlass className="w-3.5 h-3.5 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={permSearch}
                          onChange={(e) => setPermSearch(e.target.value)}
                          placeholder="Search permission name or description..."
                          className="w-full h-9 pl-8 pr-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/50"
                        />
                      </div>

                      <div className="flex items-center gap-1 p-1 rounded-xl bg-stone-950 border border-stone-800">
                        {(
                          [
                            { id: 'all' as PermSelectionFilter, label: 'All' },
                            { id: 'selected' as PermSelectionFilter, label: `Selected (${draftPermissions.length})` },
                            { id: 'unselected' as PermSelectionFilter, label: 'Unselected' },
                          ]
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setPermFilter(opt.id)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                              permFilter === opt.id
                                ? 'bg-stone-800 text-amber-300'
                                : 'text-stone-400 hover:text-stone-200'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Custom Permissions */}
                    {permCategory === 'custom' && (
                      filteredCustomPerms.length === 0 ? (
                        <div className="p-8 rounded-xl bg-stone-950/60 border border-stone-800 text-center text-xs text-stone-500">
                          No custom permissions match the current filter.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                          {filteredCustomPerms.map((perm) => {
                            const checked = draftPermSet.has(perm.name);
                            return (
                              <label
                                key={perm.id}
                                className={`flex items-start gap-2.5 p-3 rounded-xl border transition-colors cursor-pointer ${
                                  checked
                                    ? 'bg-amber-500/10 border-amber-500/40'
                                    : 'bg-stone-950/70 border-stone-800 hover:border-stone-700'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => togglePermission(perm.name)}
                                  className="accent-amber-500 mt-0.5 shrink-0"
                                />
                                <div className="min-w-0">
                                  <div className="text-xs font-mono font-semibold text-stone-100 break-all">
                                    {perm.name}
                                  </div>
                                  <div className="text-[11px] text-stone-400 mt-0.5 leading-snug">
                                    {perm.description}
                                  </div>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      )
                    )}

                    {/* Resource CRUD Permissions */}
                    {permCategory === 'resources' && (
                      filteredResourceGroups.length === 0 ? (
                        <div className="p-8 rounded-xl bg-stone-950/60 border border-stone-800 text-center text-xs text-stone-500">
                          No resource permissions match the current filter.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                          {filteredResourceGroups.map((group) => {
                            const groupNames = group.permissions.map((p) => p.name);
                            const checkedCount = groupNames.filter((n) => draftPermSet.has(n)).length;
                            const allChecked = checkedCount === groupNames.length && groupNames.length > 0;
                            return (
                              <div
                                key={group.subject}
                                className="rounded-xl bg-stone-950/70 border border-stone-800 p-3.5 space-y-2.5"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <span className="text-xs font-bold text-stone-100">
                                      {group.label}
                                    </span>
                                    <span className="ml-2 text-[10px] font-mono text-stone-500">
                                      {checkedCount}/{groupNames.length}
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => applyBulkPermissions(groupNames, !allChecked)}
                                    className="text-[11px] font-semibold text-amber-400 hover:text-amber-300 cursor-pointer shrink-0"
                                  >
                                    {allChecked ? 'Clear' : 'Select All'}
                                  </button>
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  {group.permissions.map((perm) => {
                                    const checked = draftPermSet.has(perm.name);
                                    return (
                                      <label
                                        key={perm.id}
                                        className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[11px] cursor-pointer transition-colors ${
                                          checked
                                            ? 'bg-amber-500/15 border-amber-500/50 text-amber-200 font-semibold'
                                            : 'bg-stone-900 border-stone-800 text-stone-400 hover:text-stone-200 hover:border-stone-700'
                                        }`}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={checked}
                                          onChange={() => togglePermission(perm.name)}
                                          className="accent-amber-500"
                                        />
                                        <span>{perm.action}</span>
                                      </label>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )
                    )}

                    {/* Page / View Permissions */}
                    {permCategory === 'pages' && (
                      filteredPagePerms.length === 0 ? (
                        <div className="p-8 rounded-xl bg-stone-950/60 border border-stone-800 text-center text-xs text-stone-500">
                          No page permissions match the current filter.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {filteredPagePerms.map((perm) => {
                            const checked = draftPermSet.has(perm.name);
                            return (
                              <label
                                key={perm.id}
                                className={`flex items-start gap-2.5 p-2.5 rounded-xl border transition-colors cursor-pointer ${
                                  checked
                                    ? 'bg-amber-500/10 border-amber-500/40'
                                    : 'bg-stone-950/70 border-stone-800 hover:border-stone-700'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => togglePermission(perm.name)}
                                  className="accent-amber-500 mt-0.5 shrink-0"
                                />
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-stone-100 truncate">
                                    {perm.label}
                                  </div>
                                  <div className="text-[10px] font-mono text-stone-500 truncate">
                                    {perm.name}
                                  </div>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      )
                    )}

                    {/* Other / Legacy Permissions */}
                    {permCategory === 'other' && (
                      filteredOtherPerms.length === 0 ? (
                        <div className="p-8 rounded-xl bg-stone-950/60 border border-stone-800 text-center text-xs text-stone-500">
                          No other permissions match the current filter.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {filteredOtherPerms.map((perm) => {
                            const checked = draftPermSet.has(perm.name);
                            return (
                              <label
                                key={perm.id}
                                className={`flex items-start gap-2.5 p-2.5 rounded-xl border transition-colors cursor-pointer ${
                                  checked
                                    ? 'bg-amber-500/10 border-amber-500/40'
                                    : 'bg-stone-950/70 border-stone-800 hover:border-stone-700'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => togglePermission(perm.name)}
                                  className="accent-amber-500 mt-0.5 shrink-0"
                                />
                                <div className="min-w-0">
                                  <div className="text-xs font-mono font-semibold text-stone-100 break-all">
                                    {perm.name}
                                  </div>
                                  <div className="text-[10px] text-stone-500 truncate">
                                    {perm.label}
                                  </div>
                                </div>
                              </label>
                            );
                          })}
                        </div>
                      )
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )
      )}

      {/* TAB 2: User Roles */}
      {primaryTab === 'users' && (
        <div className="space-y-4">
          {/* Filter Toolbar */}
          <div className="rounded-2xl border border-stone-800 bg-stone-900/75 p-4 flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <MagnifyingGlass className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Search callsign, Discord ID, squadron, role..."
                className="w-full h-9 pl-9 pr-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/50"
              />
            </div>

            <select
              value={userRoleFilter}
              onChange={(e) => setUserRoleFilter(e.target.value)}
              className="h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/50"
            >
              <option value="all">All Roles</option>
              <option value="none">No Roles Assigned</option>
              {roles.map((r) => (
                <option key={r.id} value={r.name}>
                  {r.name} ({r.users_count})
                </option>
              ))}
            </select>

            <select
              value={userTierFilter}
              onChange={(e) => setUserTierFilter(e.target.value as 'all' | 'core' | 'community')}
              className="h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/50"
            >
              <option value="all">All Tiers</option>
              <option value="core">CORE</option>
              <option value="community">Community</option>
            </select>

            <select
              value={userStatusFilter}
              onChange={(e) => setUserStatusFilter(e.target.value as 'all' | 'active')}
              className="h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/50"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
            </select>

            <span className="ml-auto text-xs text-stone-400 tabular-nums">
              {filteredUsers.length} of {users.length} members
            </span>
          </div>

          {usersError && (
            <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
              {usersError}
            </div>
          )}

          <div className="rounded-2xl border border-stone-800 bg-stone-900/80 overflow-hidden divide-y divide-stone-800/80">
            {isLoadingUsers && !usersLoaded ? (
              <div className="p-12 text-center text-stone-400 text-xs flex flex-col items-center gap-2">
                <CircleNotch className="w-6 h-6 text-amber-400 animate-spin" />
                <span>Loading Task Force members...</span>
              </div>
            ) : pagedUsers.length === 0 ? (
              <div className="p-12 text-center text-xs text-stone-400">
                No members match the current filters.
              </div>
            ) : (
              pagedUsers.map((user) => (
                <div
                  key={user.id}
                  className="p-4 hover:bg-stone-800/35 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <AvatarImage
                      src={user.avatar_url}
                      alt={user.name}
                      className="w-10 h-10 rounded-xl shrink-0 border border-stone-800 object-cover"
                      fallback={
                        <div className="w-10 h-10 rounded-xl shrink-0 border border-stone-800 bg-stone-950 flex items-center justify-center text-xs font-bold text-amber-400">
                          {user.name.slice(0, 2).toUpperCase()}
                        </div>
                      }
                    />
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-stone-100 truncate">
                          {user.name}
                        </span>
                        {user.rank_abbr && (
                          <span className="px-1.5 py-0.5 rounded bg-stone-800 border border-stone-700 text-[10px] font-bold text-stone-300">
                            {user.rank_abbr}
                          </span>
                        )}
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border ${
                            user.group === 'core'
                              ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                              : 'bg-stone-800/80 border-stone-700 text-stone-400'
                          }`}
                        >
                          {user.group === 'core' ? 'CORE' : 'Community'}
                        </span>
                        {user.status && user.status !== 'active' && (
                          <span className="px-1.5 py-0.5 rounded bg-stone-950 border border-stone-700 text-[10px] font-semibold uppercase text-stone-400">
                            {user.status}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-stone-400">
                        {user.squadrons.length > 0 && (
                          <span className="text-stone-300">{user.squadrons.join(', ')}</span>
                        )}
                        {user.discord_id && (
                          <span className="font-mono text-stone-500">{user.discord_id}</span>
                        )}
                        {user.positions.map((pos) => (
                          <span
                            key={pos}
                            className="px-1.5 py-0.5 rounded bg-stone-950 border border-stone-800 text-[10px] text-stone-400"
                          >
                            {pos}
                          </span>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {user.roles.length === 0 ? (
                          <span className="text-[11px] text-stone-500 italic">No roles assigned</span>
                        ) : (
                          user.roles.map((r) => (
                            <span
                              key={r}
                              className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${getRoleBadgeClasses(r)}`}
                            >
                              {r}
                            </span>
                          ))
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => openEditUserRoles(user)}
                    className="h-9 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-700 hover:border-amber-500/50 text-xs font-semibold text-stone-200 hover:text-amber-300 inline-flex items-center gap-1.5 shrink-0 cursor-pointer self-start md:self-center"
                  >
                    <LockKey className="w-3.5 h-3.5 text-amber-400" />
                    <span>Manage Roles</span>
                  </button>
                </div>
              ))
            )}
          </div>

          {filteredUsers.length > USERS_PAGE_SIZE && (
            <PaginationBar
              currentPage={userPage}
              totalItems={filteredUsers.length}
              pageSize={USERS_PAGE_SIZE}
              itemLabel="members"
              onPageChange={setUserPage}
            />
          )}
        </div>
      )}

      {/* Modal: Create Role */}
      <FloatingModalWindow
        isOpen={isCreateRoleOpen}
        onClose={() => !isCreatingRole && setIsCreateRoleOpen(false)}
        closeDisabled={isCreatingRole}
        defaultWidth={480}
        defaultHeight={420}
        minWidth={380}
        minHeight={320}
        title="Create New Role"
      >
        <form onSubmit={(e) => void handleCreateRole(e)} className="p-5 space-y-4">
          {createRoleError && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
              {createRoleError}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-stone-200">Role Name *</label>
            <input
              type="text"
              required
              value={newRoleName}
              onChange={(e) => setNewRoleName(e.target.value)}
              placeholder="e.g. Logistics Officer"
              className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/50"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-stone-200">Guard</label>
              <input
                type="text"
                value={newRoleGuard}
                onChange={(e) => setNewRoleGuard(e.target.value)}
                className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/50"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-stone-200">
                Discord Role ID (optional)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={newRoleDiscordId}
                onChange={(e) => setNewRoleDiscordId(e.target.value)}
                placeholder="1307581870606651392"
                className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono focus:outline-none focus:border-amber-500/50"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-stone-200">
              Copy Permissions From (optional)
            </label>
            <select
              value={newRoleCopyFromId}
              onChange={(e) => setNewRoleCopyFromId(e.target.value)}
              className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/50"
            >
              <option value="">Start with no permissions</option>
              {roles.map((r) => (
                <option key={r.id} value={String(r.id)}>
                  {r.name} ({r.permissions_count} permissions)
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-800">
            <button
              type="button"
              onClick={() => setIsCreateRoleOpen(false)}
              disabled={isCreatingRole}
              className="h-9 px-3.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-semibold text-stone-300 cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isCreatingRole || !newRoleName.trim()}
              className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              {isCreatingRole && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
              <span>Create Role</span>
            </button>
          </div>
        </form>
      </FloatingModalWindow>

      {/* Modal: Create Permission */}
      <FloatingModalWindow
        isOpen={isCreatePermOpen}
        onClose={() => !isCreatingPerm && setIsCreatePermOpen(false)}
        closeDisabled={isCreatingPerm}
        defaultWidth={460}
        defaultHeight={300}
        minWidth={360}
        minHeight={260}
        title="Create New Permission"
      >
        <form onSubmit={(e) => void handleCreatePermission(e)} className="p-5 space-y-4">
          {createPermError && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
              {createPermError}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-stone-200">Permission Key *</label>
            <input
              type="text"
              required
              value={newPermName}
              onChange={(e) => setNewPermName(e.target.value)}
              placeholder="e.g. Manage:CustomFeature"
              className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono focus:outline-none focus:border-amber-500/50"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-stone-200">Guard</label>
            <input
              type="text"
              value={newPermGuard}
              onChange={(e) => setNewPermGuard(e.target.value)}
              className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/50"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-800">
            <button
              type="button"
              onClick={() => setIsCreatePermOpen(false)}
              disabled={isCreatingPerm}
              className="h-9 px-3.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-semibold text-stone-300 cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isCreatingPerm || newPermName.trim().length < 2}
              className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              {isCreatingPerm && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
              <span>Create Permission</span>
            </button>
          </div>
        </form>
      </FloatingModalWindow>

      {/* Modal: Role Members */}
      <FloatingModalWindow
        isOpen={isRoleMembersOpen}
        onClose={() => !isSavingRoleMembers && setIsRoleMembersOpen(false)}
        closeDisabled={isSavingRoleMembers}
        defaultWidth={620}
        defaultHeight={600}
        minWidth={440}
        minHeight={360}
        title={selectedRole ? `Members with Role: ${selectedRole.name}` : 'Role Members'}
      >
        <div className="p-5 flex flex-col gap-3 h-full overflow-hidden">
          {roleMembersError && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
              {roleMembersError}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <MagnifyingGlass className="w-3.5 h-3.5 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={roleMembersSearch}
                onChange={(e) => setRoleMembersSearch(e.target.value)}
                placeholder="Search members..."
                className="w-full h-9 pl-8 pr-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/50"
              />
            </div>
            <label className="inline-flex items-center gap-1.5 text-xs text-stone-300 cursor-pointer">
              <input
                type="checkbox"
                checked={roleMembersAssignedOnly}
                onChange={(e) => setRoleMembersAssignedOnly(e.target.checked)}
                className="accent-amber-500"
              />
              <span>Assigned only ({roleMembersDraftIds.length})</span>
            </label>
          </div>

          <div className="flex-1 overflow-y-auto rounded-xl border border-stone-800 bg-stone-950 divide-y divide-stone-800/70">
            {isLoadingUsers ? (
              <div className="p-10 text-center text-xs text-stone-400 flex flex-col items-center gap-2">
                <CircleNotch className="w-5 h-5 text-amber-400 animate-spin" />
                <span>Loading members...</span>
              </div>
            ) : filteredRoleModalUsers.length === 0 ? (
              <div className="p-8 text-center text-xs text-stone-500">No matching members.</div>
            ) : (
              filteredRoleModalUsers.map((u) => {
                const checked = roleMembersDraftIds.includes(u.id);
                const lockSelf = Boolean(
                  selectedRole?.is_protected &&
                    u.discord_id &&
                    u.discord_id === userSession?.id &&
                    checked
                );
                return (
                  <label
                    key={u.id}
                    className={`flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors ${
                      lockSelf ? 'cursor-not-allowed opacity-75' : 'cursor-pointer hover:bg-stone-900'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={lockSelf}
                        onChange={(e) =>
                          setRoleMembersDraftIds((prev) =>
                            e.target.checked ? [...prev, u.id] : prev.filter((id) => id !== u.id)
                          )
                        }
                        className="accent-amber-500 shrink-0"
                      />
                      <AvatarImage
                        src={u.avatar_url}
                        alt={u.name}
                        className="w-7 h-7 rounded-lg shrink-0 border border-stone-800 object-cover"
                        fallback={
                          <div className="w-7 h-7 rounded-lg shrink-0 border border-stone-800 bg-stone-900 flex items-center justify-center text-[10px] font-bold text-amber-400">
                            {u.name.slice(0, 2).toUpperCase()}
                          </div>
                        }
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-stone-100 truncate">
                          {u.name}
                          {u.rank_abbr && (
                            <span className="ml-1.5 text-[10px] font-semibold text-stone-400">
                              {u.rank_abbr}
                            </span>
                          )}
                          {lockSelf && (
                            <span className="ml-1.5 text-[10px] text-amber-300">(You)</span>
                          )}
                        </div>
                        <div className="text-[11px] text-stone-500 truncate">
                          {u.squadrons.length > 0 ? u.squadrons.join(', ') : u.group === 'core' ? 'CORE' : 'Community'}
                        </div>
                      </div>
                    </div>
                  </label>
                );
              })
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-800">
            <button
              type="button"
              onClick={() => setIsRoleMembersOpen(false)}
              disabled={isSavingRoleMembers}
              className="h-9 px-3.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-semibold text-stone-300 cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleSaveRoleMembers()}
              disabled={isSavingRoleMembers || isLoadingUsers}
              className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              {isSavingRoleMembers && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
              <span>Save Members</span>
            </button>
          </div>
        </div>
      </FloatingModalWindow>

      {/* Modal: Edit User Roles */}
      <FloatingModalWindow
        isOpen={Boolean(editingUser)}
        onClose={() => !isSavingUserRoles && setEditingUser(null)}
        closeDisabled={isSavingUserRoles}
        defaultWidth={520}
        defaultHeight={560}
        minWidth={400}
        minHeight={360}
        title={editingUser ? `Manage Roles — ${editingUser.name}` : 'Manage Roles'}
      >
        {editingUser && (
          <div className="p-5 flex flex-col gap-3 h-full overflow-hidden">
            {editUserRolesError && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
                {editUserRolesError}
              </div>
            )}

            <div className="p-3 rounded-xl bg-stone-950 border border-stone-800 flex items-center gap-3">
              <AvatarImage
                src={editingUser.avatar_url}
                alt={editingUser.name}
                className="w-10 h-10 rounded-xl shrink-0 border border-stone-800 object-cover"
                fallback={
                  <div className="w-10 h-10 rounded-xl shrink-0 border border-stone-800 bg-stone-900 flex items-center justify-center text-xs font-bold text-amber-400">
                    {editingUser.name.slice(0, 2).toUpperCase()}
                  </div>
                }
              />
              <div className="min-w-0">
                <div className="text-sm font-bold text-stone-100 truncate">{editingUser.name}</div>
                <div className="text-[11px] text-stone-400 truncate">
                  {editingUser.group === 'core' ? 'CORE' : 'Community'}
                  {editingUser.discord_id ? ` · ${editingUser.discord_id}` : ''}
                </div>
              </div>
            </div>

            <div className="relative">
              <MagnifyingGlass className="w-3.5 h-3.5 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={editingUserRoleSearch}
                onChange={(e) => setEditingUserRoleSearch(e.target.value)}
                placeholder="Filter roles..."
                className="w-full h-9 pl-8 pr-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/50"
              />
            </div>

            <div className="flex-1 overflow-y-auto rounded-xl border border-stone-800 bg-stone-950 divide-y divide-stone-800/70">
              {roles
                .filter((r) => {
                  const q = editingUserRoleSearch.trim().toLowerCase();
                  if (!q) return true;
                  return r.name.toLowerCase().includes(q);
                })
                .map((role) => {
                  const checked = editingUserRolesDraft.includes(role.name);
                  const lockSelf = editingUserIsSelf && role.name === 'super_admin' && checked;
                  return (
                    <label
                      key={role.id}
                      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 transition-colors ${
                        lockSelf ? 'cursor-not-allowed opacity-75' : 'cursor-pointer hover:bg-stone-900'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={lockSelf}
                          onChange={(e) =>
                            setEditingUserRolesDraft((prev) =>
                              e.target.checked
                                ? [...prev, role.name]
                                : prev.filter((name) => name !== role.name)
                            )
                          }
                          className="accent-amber-500 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-stone-100 truncate">
                            {role.name}
                            {lockSelf && (
                              <span className="ml-1.5 text-[10px] text-amber-300">(Locked)</span>
                            )}
                          </div>
                          <div className="text-[11px] text-stone-500">
                            {role.permissions_count} permissions
                          </div>
                        </div>
                      </div>
                      {role.discord_role && (
                        <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 border border-indigo-500/30 text-[10px] text-indigo-300 inline-flex items-center gap-1 shrink-0">
                          <LinkIcon className="w-2.5 h-2.5" />
                          Discord Sync
                        </span>
                      )}
                    </label>
                  );
                })}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-800">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                disabled={isSavingUserRoles}
                className="h-9 px-3.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-semibold text-stone-300 cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSaveUserRoles()}
                disabled={isSavingUserRoles}
                className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                {isSavingUserRoles && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
                <span>Save Roles</span>
              </button>
            </div>
          </div>
        )}
      </FloatingModalWindow>
    </div>
  );
};
