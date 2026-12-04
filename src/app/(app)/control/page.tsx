'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import './admin.css';
import {
  Home,
  Users,
  UserCheck,
  UserMinus,
  ShieldOff,
  History,
  Activity,
  Settings,
  LogOut,
  Bell,
  Sun,
  Moon,
  Search,
  Trash2,
  Eye,
  Ban,
  CheckCircle2,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  Lock,
  CalendarPlus,
  UserPlus,
  Sparkles,
  ShieldCheck,
  MailCheck,
  MailWarning,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { usePresence } from '@/lib/presence-context';
import { authFetch } from '@/lib/api-fetch';
import { supabase } from '@/lib/supabase';
import { ProfileAvatar } from '@/components/ui/ProfileAvatar';
import { HighlightText } from '@/components/ui/HighlightText';
import { AdminThemeProvider, useAdminTheme, AdminThemePref } from '@/components/admin/AdminThemeContext';
import {
  AdminUserItem,
  ViewAccountModal,
  SuspendAccountModal,
  DeleteAccountModal,
  FirstLoginPasswordModal,
  AdminLockOverlay,
  formatAdminDate,
  formatPhoneDisplay,
} from '@/components/admin/AdminModals';
import {
  DeletedAccountsView,
  ActivityLogsView,
  AdminSettingsView,
  DeletedAccountItem,
  AuditLogItem,
  AdminAccountSummary,
} from '@/components/admin/AdminViews';

type NavSection =
  | 'dashboard'
  | 'all_users'
  | 'online_users'
  | 'offline_users'
  | 'verified_email_users'
  | 'unverified_email_users'
  | 'suspended_users'
  | 'deleted_history'
  | 'activity_logs'
  | 'settings';

type UserFilterMode =
  | 'all'
  | 'online'
  | 'offline'
  | 'suspended'
  | 'verified_email'
  | 'unverified_email'
  | 'recent';

interface StatsState {
  totalUsers: number;
  onlineUsers: number;
  offlineUsers: number;
  newToday: number;
  newThisWeek: number;
  newThisMonth: number;
  suspendedUsers: number;
  deletedUsers: number;
  verifiedEmailUsers?: number;
  unverifiedEmailUsers?: number;
}

interface AlertItem {
  id: string;
  type: string;
  title: string;
  message: string;
  created_at: string;
  read?: boolean;
}

function ControlPortalInner() {
  const router = useRouter();
  const { currentUser, userRole, isLoading, logout } = useAuth();
  const { onlineUsers: realtimeOnlineMap, presenceSynced } = usePresence();
  const { resolvedTheme, setAdminTheme, hydrateAdminTheme } = useAdminTheme();

  // Security gates
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [mfaRequiredFactorId, setMfaRequiredFactorId] = useState<string | null>(null);
  const [mfaCodeInput, setMfaCodeInput] = useState('');
  const [mfaVerifyError, setMfaVerifyError] = useState('');
  const [isLocked, setIsLocked] = useState(false);
  const [autoLockMinutes, setAutoLockMinutes] = useState(15);
  const lastActivityRef = useRef<number>(Date.now());

  // Navigation & chrome
  const [section, setSection] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  // Dashboard & user query state
  const [stats, setStats] = useState<StatsState>({
    totalUsers: 0,
    onlineUsers: 0,
    offlineUsers: 0,
    newToday: 0,
    newThisWeek: 0,
    newThisMonth: 0,
    suspendedUsers: 0,
    deletedUsers: 0,
  });
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [totalMatched, setTotalMatched] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(10);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [filterMode, setFilterMode] = useState<UserFilterMode>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'name' | 'last_active'>('newest');
  const [usersLoading, setUsersLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Admin account, alerts, logs, deleted history
  const [adminAccount, setAdminAccount] = useState<AdminAccountSummary | null>(null);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [unreadAlerts, setUnreadAlerts] = useState(0);
  const [deletedRecords, setDeletedRecords] = useState<DeletedAccountItem[]>([]);
  const [deletedLoading, setDeletedLoading] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [logsLoading, setLogsLoading] = useState(false);

  // Action modals & feedback
  const [viewUser, setViewUser] = useState<AdminUserItem | null>(null);
  const [suspendUser, setSuspendUser] = useState<AdminUserItem | null>(null);
  const [deleteUser, setDeleteUser] = useState<AdminUserItem | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [modalLoading, setModalLoading] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const usersAbortRef = useRef<AbortController | null>(null);

  const showToast = useCallback((type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast(null), 3500);
  }, []);

  // Strict route guard: never show admin UI to non-admins
  useEffect(() => {
    if (isLoading) return;
    if (!currentUser) {
      router.replace('/login');
      return;
    }
    if (userRole === 'user') {
      router.replace('/dashboard');
      return;
    }
    if (userRole !== 'super_admin') return;

    let cancelled = false;
    (async () => {
      try {
        const res = await authFetch('/api/admin/settings');
        if (!res.ok) {
          router.replace('/dashboard');
          return;
        }
        const json = await res.json();
        if (cancelled) return;

        // Enforce TOTP 2FA challenge if factor verified on admin account
        try {
          const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
          if (aalData && aalData.nextLevel === 'aal2' && aalData.currentLevel !== 'aal2') {
            const { data: factors } = await supabase.auth.mfa.listFactors();
            const totp = (factors?.totp || []).find((f) => f.status === 'verified');
            if (totp && !cancelled) {
              setMfaRequiredFactorId(totp.id);
            }
          }
        } catch {}

        setAuthorized(true);
        setMustChangePassword(Boolean(json.mustChangePassword));
        if (json.account) setAdminAccount(json.account);
        if (json.preferences?.theme) hydrateAdminTheme(json.preferences.theme);
        if (json.preferences?.auto_lock_minutes) {
          setAutoLockMinutes(json.preferences.auto_lock_minutes);
        }
      } catch {
        if (!cancelled) router.replace('/dashboard');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isLoading, currentUser, userRole, router, hydrateAdminTheme]);

  // Debounce search query smoothly
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQuery(searchInput);
      setPage(1);
    }, 220);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Inactivity auto-lock tracker
  useEffect(() => {
    if (!authorized || isLocked || mustChangePassword) return;

    const bump = () => {
      lastActivityRef.current = Date.now();
    };
    const events = ['mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((evt) => window.addEventListener(evt, bump, { passive: true }));

    const interval = setInterval(() => {
      const idleMs = Date.now() - lastActivityRef.current;
      if (idleMs >= autoLockMinutes * 60 * 1000) {
        setIsLocked(true);
      }
    }, 15_000);

    return () => {
      events.forEach((evt) => window.removeEventListener(evt, bump));
      clearInterval(interval);
    };
  }, [authorized, isLocked, mustChangePassword, autoLockMinutes]);

  const fetchAlerts = useCallback(async () => {
    try {
      const res = await authFetch('/api/admin/alerts');
      if (res.ok) {
        const json = await res.json();
        setAlerts(json.alerts || []);
        setUnreadAlerts(json.unreadCount || 0);
      }
    } catch {}
  }, []);

  const fetchUsersAndStats = useCallback(
    async (silent = false) => {
      if (!authorized || mfaRequiredFactorId) return;
      if (usersAbortRef.current) {
        usersAbortRef.current.abort();
      }
      const ctrl = new AbortController();
      usersAbortRef.current = ctrl;

      if (!silent) setUsersLoading(true);
      else setRefreshing(true);

      try {
        const qs = new URLSearchParams({
          q: debouncedQuery,
          filter: filterMode,
          sort: sortBy,
          page: String(page),
          pageSize: String(pageSize),
        });
        const res = await authFetch(`/api/admin/users?${qs.toString()}`, {
          signal: ctrl.signal,
          cache: 'no-store',
        });
        if (res.status === 401 || res.status === 403) {
          router.replace('/dashboard');
          return;
        }
        if (res.ok) {
          const json = await res.json();
          setUsers(json.users || []);
          setTotalMatched(json.total || 0);
          setTotalPages(json.totalPages || 1);
          if (json.stats) setStats(json.stats);
        }
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          showToast('err', 'Failed to refresh user directory.');
        }
      } finally {
        setUsersLoading(false);
        setRefreshing(false);
      }
    },
    [authorized, mfaRequiredFactorId, debouncedQuery, filterMode, sortBy, page, pageSize, router, showToast]
  );

  const fetchDeletedHistory = useCallback(async () => {
    if (!authorized) return;
    setDeletedLoading(true);
    try {
      const res = await authFetch('/api/admin/deleted', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        setDeletedRecords(json.records || []);
      }
    } finally {
      setDeletedLoading(false);
    }
  }, [authorized]);

  const fetchActivityLogs = useCallback(async () => {
    if (!authorized) return;
    setLogsLoading(true);
    try {
      const res = await authFetch('/api/admin/logs', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        setAuditLogs(json.logs || []);
      }
    } finally {
      setLogsLoading(false);
    }
  }, [authorized]);

  useEffect(() => {
    if (!authorized || mfaRequiredFactorId) return;
    fetchUsersAndStats(false);
    fetchAlerts();
  }, [authorized, mfaRequiredFactorId, fetchUsersAndStats, fetchAlerts]);

  useEffect(() => {
    if (!authorized || mfaRequiredFactorId) return;
    if (section === 'deleted_history') fetchDeletedHistory();
    if (section === 'activity_logs') fetchActivityLogs();
  }, [section, authorized, mfaRequiredFactorId, fetchDeletedHistory, fetchActivityLogs]);

  // Real-time Admin Dashboard sync (broadcast + profiles CDC + reconnect reconciliation)
  const sectionRef = useRef(section);
  sectionRef.current = section;
  const adminSyncRefs = useRef({
    fetchUsersAndStats,
    fetchAlerts,
    fetchDeletedHistory,
    fetchActivityLogs,
  });
  adminSyncRefs.current = {
    fetchUsersAndStats,
    fetchAlerts,
    fetchDeletedHistory,
    fetchActivityLogs,
  };

  useEffect(() => {
    if (!authorized || mfaRequiredFactorId || isLocked) return;

    let syncTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleFullSync = (includeHistory = false) => {
      if (syncTimer) clearTimeout(syncTimer);
      syncTimer = setTimeout(() => {
        adminSyncRefs.current.fetchUsersAndStats(true);
        adminSyncRefs.current.fetchAlerts();
        if (includeHistory || sectionRef.current === 'deleted_history') {
          adminSyncRefs.current.fetchDeletedHistory();
        }
        if (sectionRef.current === 'activity_logs') {
          adminSyncRefs.current.fetchActivityLogs();
        }
      }, 220);
    };

    const channel = supabase
      .channel('admin_control_live')
      .on('broadcast', { event: 'user_registered' }, () => scheduleFullSync(false))
      .on('broadcast', { event: 'user_deleted' }, () => scheduleFullSync(true))
      .on('broadcast', { event: 'user_updated' }, () => scheduleFullSync(false))
      .on('broadcast', { event: 'alerts_updated' }, () => adminSyncRefs.current.fetchAlerts())
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'profiles' },
        () => scheduleFullSync(sectionRef.current === 'deleted_history')
      )
      .subscribe();

    const onReconnectOrFocus = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        scheduleFullSync(true);
      }
    };
    window.addEventListener('online', onReconnectOrFocus);
    document.addEventListener('visibilitychange', onReconnectOrFocus);

    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        adminSyncRefs.current.fetchUsersAndStats(true);
        adminSyncRefs.current.fetchAlerts();
      }
    }, 30_000);

    return () => {
      if (syncTimer) clearTimeout(syncTimer);
      clearInterval(timer);
      window.removeEventListener('online', onReconnectOrFocus);
      document.removeEventListener('visibilitychange', onReconnectOrFocus);
      supabase.removeChannel(channel);
    };
  }, [authorized, mfaRequiredFactorId, isLocked]);

  // Merge real-time WebSocket presence over DB state for instant status updates
  const liveUsers = useMemo(() => {
    return users.map((u) => {
      if (u.status === 'suspended') return { ...u, is_online: false };
      const wsEntries = realtimeOnlineMap.get(u.id);
      const wsOnline = Boolean(wsEntries && wsEntries.length > 0);
      if (presenceSynced) {
        return { ...u, is_online: wsOnline };
      }
      return { ...u, is_online: u.is_online || wsOnline };
    });
  }, [users, realtimeOnlineMap, presenceSynced]);

  const liveStats = useMemo(() => {
    if (!presenceSynced) return stats;
    // Count active non-admin managed IDs present in WebSocket map (exclude current admin ID)
    let wsManagedOnline = 0;
    realtimeOnlineMap.forEach((entries, uid) => {
      if (uid !== currentUser?.id && entries && entries.length > 0) {
        wsManagedOnline += 1;
      }
    });
    const onlineCount = Math.min(stats.totalUsers - stats.suspendedUsers, Math.max(wsManagedOnline, 0));
    return {
      ...stats,
      onlineUsers: onlineCount,
      offlineUsers: Math.max(0, stats.totalUsers - onlineCount - stats.suspendedUsers),
    };
  }, [stats, realtimeOnlineMap, presenceSynced, currentUser?.id]);

  // Section switch helper keeps filter synchronized cleanly
  const navigateSection = (target: NavSection) => {
    setSection(target);
    setMobileMenuOpen(false);
    setPage(1);
    if (target === 'all_users' || target === 'dashboard') setFilterMode('all');
    if (target === 'online_users') setFilterMode('online');
    if (target === 'offline_users') setFilterMode('offline');
    if (target === 'verified_email_users') setFilterMode('verified_email');
    if (target === 'unverified_email_users') setFilterMode('unverified_email');
    if (target === 'suspended_users') setFilterMode('suspended');
  };

  const handleToggleQuickTheme = async () => {
    const next: AdminThemePref = resolvedTheme === 'dark' ? 'light' : 'dark';
    setAdminTheme(next);
    await authFetch('/api/admin/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ theme: next }),
    }).catch(() => {});
  };

  const handleOpenAlerts = async () => {
    const nextOpen = !alertsOpen;
    setAlertsOpen(nextOpen);
    setProfileMenuOpen(false);
    if (nextOpen && unreadAlerts > 0) {
      setUnreadAlerts(0);
      await authFetch('/api/admin/alerts', { method: 'PATCH' }).catch(() => {});
    }
  };

  const handleViewUser = async (userItem: AdminUserItem) => {
    setViewUser(userItem);
    try {
      const res = await authFetch(`/api/admin/users/${userItem.id}`);
      if (res.ok) {
        const json = await res.json();
        if (json.user) setViewUser(json.user);
      }
    } catch {}
  };

  const handleForceLogout = async (userItem: AdminUserItem) => {
    setActionBusyId(userItem.id);
    try {
      const res = await authFetch(`/api/admin/users/${userItem.id}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'force_logout' }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast('err', json.error || 'Force logout failed.');
      } else {
        showToast('ok', `Signed out ${userItem.display_name} on all active devices.`);
        fetchUsersAndStats(true);
      }
    } finally {
      setActionBusyId(null);
    }
  };

  const handleReactivate = async (userItem: AdminUserItem) => {
    setActionBusyId(userItem.id);
    try {
      const res = await authFetch(`/api/admin/users/${userItem.id}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reactivate' }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast('err', json.error || 'Could not reactivate user.');
      } else {
        showToast('ok', `Reactivated ${userItem.display_name}.`);
        setViewUser(null);
        fetchUsersAndStats(true);
      }
    } finally {
      setActionBusyId(null);
    }
  };

  const handleConfirmSuspend = async (reason: string) => {
    if (!suspendUser) return;
    setModalLoading(true);
    try {
      const res = await authFetch(`/api/admin/users/${suspendUser.id}/action`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'suspend', reason }),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast('err', json.error || 'Suspension failed.');
      } else {
        showToast('ok', `Suspended ${suspendUser.display_name}.`);
        setSuspendUser(null);
        setViewUser(null);
        fetchUsersAndStats(true);
      }
    } finally {
      setModalLoading(false);
    }
  };

  const handleConfirmDelete = async (password: string, reason: string) => {
    if (!deleteUser) return;
    setDeleteError('');
    setModalLoading(true);
    try {
      const res = await authFetch(`/api/admin/users/${deleteUser.id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password, reason }),
      });
      const json = await res.json();
      if (!res.ok) {
        setDeleteError(json.error || 'Permanent deletion failed.');
      } else {
        const deletedTarget = deleteUser;
        setUsers((prev) => prev.filter((u) => u.id !== deletedTarget.id));
        setTotalMatched((prev) => Math.max(0, prev - 1));
        setStats((prev) => ({
          ...prev,
          totalUsers: Math.max(0, prev.totalUsers - 1),
          deletedUsers: prev.deletedUsers + 1,
          onlineUsers: deletedTarget.is_online ? Math.max(0, prev.onlineUsers - 1) : prev.onlineUsers,
          offlineUsers:
            !deletedTarget.is_online && deletedTarget.status !== 'suspended'
              ? Math.max(0, prev.offlineUsers - 1)
              : prev.offlineUsers,
          suspendedUsers:
            deletedTarget.status === 'suspended' ? Math.max(0, prev.suspendedUsers - 1) : prev.suspendedUsers,
        }));
        setDeletedRecords((prev) => [
          {
            id: `del_${Date.now()}`,
            original_user_id: deletedTarget.id,
            username: deletedTarget.username,
            display_name: deletedTarget.display_name,
            phone: deletedTarget.phone,
            action_type: 'admin_permanent_delete',
            status: 'permanently_deleted',
            reason,
            deleted_at: new Date().toISOString(),
          },
          ...prev.filter((r) => r.original_user_id !== deletedTarget.id),
        ]);
        showToast('ok', `Permanently removed ${deletedTarget.display_name}.`);
        setDeleteUser(null);
        setViewUser(null);
        fetchUsersAndStats(true);
        fetchDeletedHistory();
      }
    } finally {
      setModalLoading(false);
    }
  };

  const handleChangePasswordApi = async (currentPassword: string, newPassword: string) => {
    const res = await authFetch('/api/admin/security/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const json = await res.json();
    if (!res.ok) {
      return { ok: false, error: json.error || 'Password update failed.' };
    }
    return { ok: true };
  };

  const handleVerifyUnlockPassword = async (password: string) => {
    if (!adminAccount) return { ok: false, error: 'Account missing.' };
    const cleanDigits = adminAccount.phone.replace(/\D/g, '').slice(-10);
    const { error } = await supabase.auth.signInWithPassword({
      email: `phone_${cleanDigits}@zono.internal`,
      password,
    });
    if (error) return { ok: false, error: 'Invalid administrator password.' };
    lastActivityRef.current = Date.now();
    return { ok: true };
  };

  const handleVerifyMfaSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaRequiredFactorId || !mfaCodeInput.trim()) return;
    setMfaVerifyError('');
    const { data: challenge, error: chErr } = await supabase.auth.mfa.challenge({
      factorId: mfaRequiredFactorId,
    });
    if (chErr || !challenge) {
      setMfaVerifyError(chErr?.message || 'Unable to start verification.');
      return;
    }
    const { error: verErr } = await supabase.auth.mfa.verify({
      factorId: mfaRequiredFactorId,
      challengeId: challenge.id,
      code: mfaCodeInput.trim(),
    });
    if (verErr) {
      setMfaVerifyError('Invalid 6-digit authenticator code.');
      return;
    }
    setMfaRequiredFactorId(null);
    setMfaCodeInput('');
  };

  const handleLogout = async () => {
    await logout();
    router.replace('/login');
  };

  if (isLoading || authorized === null) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-emerald-500 border-t-transparent animate-spin" />
      </div>
    );
  }

  if (mfaRequiredFactorId) {
    return (
      <div className="min-h-[100dvh] flex items-center justify-center p-4">
        <form
          onSubmit={handleVerifyMfaSignIn}
          className="w-full max-w-sm rounded-2xl border p-6 shadow-2xl"
          style={{ backgroundColor: 'var(--adm-card)', borderColor: 'var(--adm-border)' }}
        >
          <div className="flex items-center gap-3 mb-3">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center"
              style={{ backgroundColor: 'var(--adm-nav-active)', color: 'var(--adm-accent)' }}
            >
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold">Two-Factor Verification</h2>
              <p className="text-xs" style={{ color: 'var(--adm-muted)' }}>
                Enter the 6-digit code from your authenticator app
              </p>
            </div>
          </div>
          <input
            type="text"
            inputMode="numeric"
            value={mfaCodeInput}
            onChange={(e) => setMfaCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="000000"
            className="w-full rounded-xl border px-3 py-2.5 text-center tracking-widest font-mono text-lg outline-none mb-3"
            style={{
              backgroundColor: 'var(--adm-input)',
              borderColor: 'var(--adm-border)',
              color: 'var(--adm-text)',
            }}
          />
          {mfaVerifyError && <p className="text-xs text-red-400 mb-3">{mfaVerifyError}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleLogout}
              className="flex-1 py-2.5 rounded-xl border text-xs font-semibold"
              style={{ borderColor: 'var(--adm-border)', color: 'var(--adm-muted)' }}
            >
              Sign Out
            </button>
            <button
              type="submit"
              disabled={mfaCodeInput.length !== 6}
              className="flex-1 py-2.5 rounded-xl text-xs font-bold text-slate-950 disabled:opacity-50"
              style={{ backgroundColor: 'var(--adm-accent)' }}
            >
              Verify
            </button>
          </div>
        </form>
      </div>
    );
  }

  const navItems: { id: NavSection; label: string; icon: React.ComponentType<any> }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: Home },
    { id: 'all_users', label: 'All Users', icon: Users },
    { id: 'online_users', label: 'Online Users', icon: UserCheck },
    { id: 'offline_users', label: 'Offline Users', icon: UserMinus },
    { id: 'verified_email_users', label: 'Verified Email Users', icon: MailCheck },
    { id: 'unverified_email_users', label: 'Unverified Email Users', icon: MailWarning },
    { id: 'suspended_users', label: 'Suspended Accounts', icon: ShieldOff },
    { id: 'deleted_history', label: 'Deleted Accounts History', icon: History },
    { id: 'activity_logs', label: 'Activity Logs', icon: Activity },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const sectionHeading: Record<NavSection, string> = {
    dashboard: 'Dashboard',
    all_users: 'All Users',
    online_users: 'Online Users',
    offline_users: 'Offline Users',
    verified_email_users: 'Verified Email Users',
    unverified_email_users: 'Unverified Email Users',
    suspended_users: 'Suspended Accounts',
    deleted_history: 'Deleted Accounts History',
    activity_logs: 'Activity Logs',
    settings: 'Settings',
  };

  const userTableHeading: Record<UserFilterMode, string> = {
    all: 'All Users',
    online: 'Online Users',
    offline: 'Offline Users',
    verified_email: 'Verified Email Users',
    unverified_email: 'Unverified Email Users',
    suspended: 'Suspended Accounts',
    recent: 'Recent Signups (7d)',
  };

  const showUserDirectory =
    section === 'dashboard' ||
    section === 'all_users' ||
    section === 'online_users' ||
    section === 'offline_users' ||
    section === 'verified_email_users' ||
    section === 'unverified_email_users' ||
    section === 'suspended_users';

  const showingFrom = totalMatched === 0 ? 0 : (page - 1) * pageSize + 1;
  const showingTo = Math.min(totalMatched, page * pageSize);

  const pageNumbers: (number | 'dots')[] = [];
  if (totalPages <= 5) {
    for (let i = 1; i <= totalPages; i++) pageNumbers.push(i);
  } else {
    pageNumbers.push(1);
    if (page > 3) pageNumbers.push('dots');
    for (let i = Math.max(2, page - 1); i <= Math.min(totalPages - 1, page + 1); i++) {
      pageNumbers.push(i);
    }
    if (page < totalPages - 2) pageNumbers.push('dots');
    pageNumbers.push(totalPages);
  }

  return (
    <div className="min-h-[100dvh] flex w-full max-w-full overflow-x-clip">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Navigation Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-[100dvh] w-[248px] shrink-0 border-r flex flex-col justify-between transition-transform duration-200 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
        style={{
          backgroundColor: 'var(--adm-sidebar)',
          borderColor: 'var(--adm-border)',
        }}
      >
        {/* Subtle bottom emerald glow matching dark reference image */}
        {resolvedTheme === 'dark' && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-44 opacity-35"
            style={{
              background:
                'radial-gradient(circle at 20% 95%, rgba(33, 192, 99, 0.28), transparent 70%)',
            }}
          />
        )}

        <div className="relative z-10 flex flex-col min-h-0 flex-1">
          {/* ZONO Official Logo Header */}
          <div className="h-16 px-4 flex items-center justify-between border-b" style={{ borderColor: 'var(--adm-border)' }}>
            <div className="flex items-center gap-2.5 select-none">
              <img
                src="/images/zono-logo-64.webp"
                alt="ZONO"
                width={32}
                height={32}
                className="w-8 h-8 rounded-lg object-contain shrink-0"
              />
              <span className="text-xl font-black tracking-wide">ZONO</span>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1.5 rounded-lg"
              style={{ color: 'var(--adm-muted)' }}
              aria-label="Close sidebar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Menu Items */}
          <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateSection(item.id)}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all text-left"
                  style={{
                    backgroundColor: active ? 'var(--adm-nav-active)' : 'transparent',
                    color: active ? 'var(--adm-accent)' : 'var(--adm-muted)',
                    border: active ? '1px solid rgba(33, 192, 99, 0.28)' : '1px solid transparent',
                  }}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate font-semibold">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Divider + Logout */}
          <div className="p-3 border-t" style={{ borderColor: 'var(--adm-border)' }}>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition-colors hover:bg-red-500/10 hover:text-red-400"
              style={{ color: 'var(--adm-muted)' }}
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Compact Header */}
        <header
          className="sticky top-0 z-30 h-16 px-4 sm:px-6 border-b flex items-center justify-between gap-3"
          style={{
            backgroundColor: 'var(--adm-header)',
            borderColor: 'var(--adm-border)',
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-xl border"
              style={{
                backgroundColor: 'var(--adm-card)',
                borderColor: 'var(--adm-border)',
              }}
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <h1 className="text-lg sm:text-xl font-bold truncate">
              {sectionHeading[section]}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0 relative">
            <button
              type="button"
              onClick={() => fetchUsersAndStats(true)}
              title="Refresh live data"
              className="p-2 rounded-xl border transition-opacity hover:opacity-80"
              style={{
                backgroundColor: 'var(--adm-card)',
                borderColor: 'var(--adm-border)',
                color: 'var(--adm-muted)',
              }}
              aria-label="Refresh statistics"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={handleToggleQuickTheme}
              title="Toggle theme"
              className="p-2 rounded-xl border transition-opacity hover:opacity-80"
              style={{
                backgroundColor: 'var(--adm-card)',
                borderColor: 'var(--adm-border)',
                color: 'var(--adm-muted)',
              }}
              aria-label="Toggle dashboard theme"
            >
              {resolvedTheme === 'dark' ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>

            {/* Notifications Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={handleOpenAlerts}
                className="relative p-2 rounded-xl border transition-opacity hover:opacity-80"
                style={{
                  backgroundColor: 'var(--adm-card)',
                  borderColor: 'var(--adm-border)',
                  color: 'var(--adm-muted)',
                }}
                aria-label="System notifications"
              >
                <Bell className="w-4 h-4" />
                {unreadAlerts > 0 && (
                  <span
                    className="absolute -top-1 -right-1 w-4 h-4 rounded-full text-[10px] font-bold text-slate-950 flex items-center justify-center"
                    style={{ backgroundColor: 'var(--adm-accent)' }}
                  >
                    {unreadAlerts > 9 ? '9+' : unreadAlerts}
                  </span>
                )}
              </button>

              {alertsOpen && (
                <div
                  className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-2xl border p-3 shadow-2xl z-40"
                  style={{
                    backgroundColor: 'var(--adm-card)',
                    borderColor: 'var(--adm-border)',
                  }}
                >
                  <div className="flex items-center justify-between pb-2 mb-2 border-b" style={{ borderColor: 'var(--adm-border)' }}>
                    <span className="text-xs font-bold">System Alerts</span>
                    <button
                      type="button"
                      onClick={() => setAlertsOpen(false)}
                      className="text-xs"
                      style={{ color: 'var(--adm-muted)' }}
                    >
                      Close
                    </button>
                  </div>
                  {alerts.length === 0 ? (
                    <p className="text-xs py-4 text-center" style={{ color: 'var(--adm-muted)' }}>
                      No recent system notifications.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-64 overflow-y-auto">
                      {alerts.map((al) => (
                        <div
                          key={al.id}
                          className="rounded-xl p-2.5 border text-xs"
                          style={{
                            backgroundColor: 'var(--adm-input)',
                            borderColor: 'var(--adm-border)',
                          }}
                        >
                          <p className="font-bold">{al.title}</p>
                          <p className="mt-0.5 text-[11px]" style={{ color: 'var(--adm-muted)' }}>
                            {al.message}
                          </p>
                          <p className="mt-1 text-[10px]" style={{ color: 'var(--adm-muted)' }}>
                            {formatAdminDate(al.created_at)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Admin Profile Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileMenuOpen((v) => !v);
                  setAlertsOpen(false);
                }}
                className="flex items-center gap-2 p-1 pr-2 rounded-full border transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: 'var(--adm-card)',
                  borderColor: 'var(--adm-border)',
                }}
                aria-label="Administrator profile menu"
              >
                <ProfileAvatar
                  avatarUrl={null}
                  name={adminAccount?.displayName || 'ZONO Admin'}
                  size="sm"
                />
                <span className="hidden sm:inline text-xs font-semibold">Super Admin</span>
              </button>

              {profileMenuOpen && (
                <div
                  className="absolute right-0 mt-2 w-56 rounded-2xl border p-2 shadow-2xl z-40"
                  style={{
                    backgroundColor: 'var(--adm-card)',
                    borderColor: 'var(--adm-border)',
                  }}
                >
                  <div className="px-2.5 py-2 border-b mb-1" style={{ borderColor: 'var(--adm-border)' }}>
                    <p className="text-xs font-bold truncate">
                      {adminAccount?.displayName || 'ZONO Super Admin'}
                    </p>
                    <p className="text-[11px] truncate" style={{ color: 'var(--adm-muted)' }}>
                      {formatPhoneDisplay(adminAccount?.phone)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      navigateSection('settings');
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold hover:opacity-80 text-left"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    Settings & Security
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setIsLocked(true);
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold hover:opacity-80 text-left"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Lock Screen
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-semibold text-red-400 hover:bg-red-500/10 text-left"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Logout
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Workspace Container */}
        <main className="flex-1 p-4 sm:p-6 space-y-5 max-w-[1440px] w-full mx-auto">
          {/* Primary KPI Stat Cards (Shown on Dashboard & User Tabs) */}
          {section === 'dashboard' && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <StatCard
                  label="Total Users"
                  value={liveStats.totalUsers}
                  icon={<Users className="w-5 h-5" />}
                  accentBg="var(--adm-nav-active)"
                  accentColor="var(--adm-accent)"
                  onClick={() => navigateSection('all_users')}
                />
                <StatCard
                  label="Online Users"
                  value={liveStats.onlineUsers}
                  icon={<UserCheck className="w-5 h-5" />}
                  accentBg="var(--adm-nav-active)"
                  accentColor="var(--adm-accent)"
                  liveDot
                  onClick={() => navigateSection('online_users')}
                />
                <StatCard
                  label="Offline Users"
                  value={liveStats.offlineUsers}
                  icon={<UserMinus className="w-5 h-5" />}
                  accentBg="var(--adm-input)"
                  accentColor="var(--adm-muted)"
                  onClick={() => navigateSection('offline_users')}
                />
                <StatCard
                  label="Deleted Accounts"
                  value={liveStats.deletedUsers}
                  icon={<Trash2 className="w-5 h-5" />}
                  accentBg="rgba(220, 53, 69, 0.14)"
                  accentColor="var(--adm-danger)"
                  onClick={() => navigateSection('deleted_history')}
                />
              </div>

              {/* Secondary KPI Strip (Registrations + Suspended) */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <MiniStatCard
                  label="New Today"
                  value={liveStats.newToday}
                  icon={<UserPlus className="w-4 h-4" />}
                  onClick={() => {
                    setFilterMode('recent');
                    setPage(1);
                  }}
                />
                <MiniStatCard
                  label="New This Week"
                  value={liveStats.newThisWeek}
                  icon={<CalendarPlus className="w-4 h-4" />}
                  onClick={() => {
                    setFilterMode('recent');
                    setPage(1);
                  }}
                />
                <MiniStatCard
                  label="New This Month"
                  value={liveStats.newThisMonth}
                  icon={<Sparkles className="w-4 h-4" />}
                />
                <MiniStatCard
                  label="Suspended Users"
                  value={liveStats.suspendedUsers}
                  icon={<ShieldOff className="w-4 h-4" />}
                  danger={liveStats.suspendedUsers > 0}
                  onClick={() => navigateSection('suspended_users')}
                />
              </div>
            </>
          )}

          {/* User Management Table Card */}
          {showUserDirectory && (
            <section
              className="rounded-2xl border overflow-hidden"
              style={{
                backgroundColor: 'var(--adm-card)',
                borderColor: 'var(--adm-border)',
              }}
            >
              {/* Toolbar */}
              <div
                className="p-4 sm:p-5 border-b flex flex-col xl:flex-row xl:items-center justify-between gap-3"
                style={{ borderColor: 'var(--adm-border)' }}
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <Users className="w-5 h-5" style={{ color: 'var(--adm-accent)' }} />
                  <h2 className="text-base sm:text-lg font-bold">
                    {userTableHeading[filterMode]}
                  </h2>
                  <span
                    className="px-2.5 py-0.5 rounded-full text-xs font-bold tabular-nums"
                    style={{
                      backgroundColor: 'var(--adm-nav-active)',
                      color: 'var(--adm-accent)',
                    }}
                  >
                    {totalMatched.toLocaleString()}
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  {/* Search Input */}
                  <div className="relative flex-1 sm:w-64">
                    <Search
                      className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      style={{ color: 'var(--adm-muted)' }}
                    />
                    <input
                      type="text"
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      placeholder="Search name, email, number, or ID..."
                      className="w-full rounded-xl border pl-9 pr-8 py-2 text-xs sm:text-sm outline-none"
                      style={{
                        backgroundColor: 'var(--adm-input)',
                        borderColor: 'var(--adm-border)',
                        color: 'var(--adm-text)',
                      }}
                    />
                    {searchInput && (
                      <button
                        type="button"
                        onClick={() => setSearchInput('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2"
                        style={{ color: 'var(--adm-muted)' }}
                        aria-label="Clear search"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Filter Chips & Sort */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'online', label: 'Online' },
                        { id: 'offline', label: 'Offline' },
                        { id: 'verified_email', label: 'Verified Email' },
                        { id: 'unverified_email', label: 'Unverified Email' },
                        { id: 'suspended', label: 'Suspended' },
                        { id: 'recent', label: 'Recent' },
                      ] as const
                    ).map((f) => {
                      const active = filterMode === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => {
                            setFilterMode(f.id);
                            setPage(1);
                          }}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors"
                          style={{
                            backgroundColor: active ? 'var(--adm-nav-active)' : 'var(--adm-input)',
                            borderColor: active ? 'var(--adm-accent)' : 'var(--adm-border)',
                            color: active ? 'var(--adm-accent)' : 'var(--adm-muted)',
                          }}
                        >
                          {f.label}
                        </button>
                      );
                    })}

                    <select
                      value={sortBy}
                      onChange={(e) => {
                        setSortBy(e.target.value as any);
                        setPage(1);
                      }}
                      className="rounded-lg border px-2.5 py-1.5 text-xs font-semibold outline-none"
                      style={{
                        backgroundColor: 'var(--adm-input)',
                        borderColor: 'var(--adm-border)',
                        color: 'var(--adm-text)',
                      }}
                    >
                      <option value="newest">Newest</option>
                      <option value="oldest">Oldest</option>
                      <option value="name">Name A–Z</option>
                      <option value="last_active">Last Active</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Loading / Empty / Table States */}
              {usersLoading ? (
                <div className="p-10 text-center text-sm" style={{ color: 'var(--adm-muted)' }}>
                  Loading accounts...
                </div>
              ) : liveUsers.length === 0 ? (
                <div className="p-10 text-center text-sm" style={{ color: 'var(--adm-muted)' }}>
                  No user accounts match your current search or filter.
                </div>
              ) : (
                <>
                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr
                          className="text-xs uppercase tracking-wider border-b"
                          style={{
                            color: 'var(--adm-muted)',
                            borderColor: 'var(--adm-border)',
                          }}
                        >
                          <th className="py-3 px-3 font-semibold">#</th>
                          <th className="py-3 px-3 font-semibold">Profile</th>
                          <th className="py-3 px-3 font-semibold">Full Name</th>
                          <th className="py-3 px-3 font-semibold">Mobile Number</th>
                          <th className="py-3 px-3 font-semibold">Email Address</th>
                          <th className="py-3 px-3 font-semibold">Email Status</th>
                          <th className="py-3 px-3 font-semibold">Joined On</th>
                          <th className="py-3 px-3 font-semibold">Presence</th>
                          <th className="py-3 px-3 font-semibold">Account</th>
                          <th className="py-3 px-3 font-semibold">User ID</th>
                          <th className="py-3 px-3 font-semibold text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {liveUsers.map((u, idx) => {
                          const rowNumber = (page - 1) * pageSize + idx + 1;
                          const isBusy = actionBusyId === u.id;
                          return (
                            <tr
                              key={u.id}
                              className="border-b last:border-b-0 transition-colors"
                              style={{ borderColor: 'var(--adm-border)' }}
                              onMouseEnter={(e) =>
                                (e.currentTarget.style.backgroundColor = 'var(--adm-row-hover)')
                              }
                              onMouseLeave={(e) =>
                                (e.currentTarget.style.backgroundColor = 'transparent')
                              }
                            >
                              <td
                                className="py-3.5 px-3 text-xs font-semibold tabular-nums"
                                style={{ color: 'var(--adm-muted)' }}
                              >
                                {rowNumber}
                              </td>
                              <td className="py-3.5 px-3">
                                <ProfileAvatar
                                  avatarUrl={u.avatar_url}
                                  name={u.display_name}
                                  size="md"
                                  showOnlineBadge={u.status === 'active'}
                                  isOnline={u.is_online}
                                />
                              </td>
                              <td className="py-3.5 px-3">
                                <p className="text-sm font-semibold whitespace-nowrap">
                                  <HighlightText text={u.display_name} query={debouncedQuery} />
                                </p>
                              </td>
                              <td className="py-3.5 px-3 text-xs font-medium tabular-nums whitespace-nowrap">
                                <HighlightText
                                  text={formatPhoneDisplay(u.phone)}
                                  query={debouncedQuery}
                                />
                              </td>
                              <td className="py-3.5 px-3 text-xs max-w-[200px] truncate">
                                {u.email ? (
                                  <HighlightText text={u.email} query={debouncedQuery} />
                                ) : (
                                  <span style={{ color: 'var(--adm-muted)' }}>—</span>
                                )}
                              </td>
                              <td className="py-3.5 px-3 whitespace-nowrap">
                                {u.email_verified ? (
                                  <span
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold"
                                    style={{ backgroundColor: 'var(--adm-nav-active)', color: 'var(--adm-accent)' }}
                                  >
                                    Verified
                                  </span>
                                ) : (
                                  <span
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold"
                                    style={{ backgroundColor: 'rgba(245, 158, 11, 0.14)', color: '#FBBF24' }}
                                  >
                                    Unverified
                                  </span>
                                )}
                              </td>
                              <td
                                className="py-3.5 px-3 text-xs whitespace-nowrap tabular-nums"
                                style={{ color: 'var(--adm-muted)' }}
                              >
                                {formatAdminDate(u.created_at)}
                              </td>
                              <td className="py-3.5 px-3 whitespace-nowrap">
                                {u.is_online && u.status === 'active' ? (
                                  <span
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold"
                                    style={{ backgroundColor: 'var(--adm-nav-active)', color: 'var(--adm-accent)' }}
                                  >
                                    <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--adm-accent)' }} />
                                    Online
                                  </span>
                                ) : (
                                  <span
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold"
                                    style={{ backgroundColor: 'var(--adm-input)', color: 'var(--adm-muted)' }}
                                  >
                                    Offline
                                  </span>
                                )}
                              </td>
                              <td className="py-3.5 px-3 whitespace-nowrap">
                                <StatusBadge user={u} />
                              </td>
                              <td
                                className="py-3.5 px-3 text-[11px] font-mono whitespace-nowrap"
                                style={{ color: 'var(--adm-muted)' }}
                                title={u.id}
                              >
                                {u.id.slice(0, 8)}…
                              </td>
                              <td className="py-3.5 px-3">
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleViewUser(u)}
                                    title="View Account"
                                    className="p-2 rounded-lg border transition-opacity hover:opacity-80"
                                    style={{
                                      backgroundColor: 'var(--adm-input)',
                                      borderColor: 'var(--adm-border)',
                                    }}
                                    aria-label={`View ${u.display_name}`}
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </button>

                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleForceLogout(u)}
                                    title="Force Logout"
                                    className="p-2 rounded-lg border transition-opacity hover:opacity-80"
                                    style={{
                                      backgroundColor: 'var(--adm-input)',
                                      borderColor: 'var(--adm-border)',
                                    }}
                                    aria-label={`Force logout ${u.display_name}`}
                                  >
                                    <LogOut className="w-3.5 h-3.5" />
                                  </button>

                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      u.status === 'suspended'
                                        ? handleReactivate(u)
                                        : setSuspendUser(u)
                                    }
                                    title={u.status === 'suspended' ? 'Reactivate User' : 'Suspend User'}
                                    className="p-2 rounded-lg border transition-opacity hover:opacity-80"
                                    style={{
                                      backgroundColor:
                                        u.status === 'suspended'
                                          ? 'var(--adm-nav-active)'
                                          : 'var(--adm-input)',
                                      borderColor:
                                        u.status === 'suspended'
                                          ? 'var(--adm-accent)'
                                          : 'var(--adm-border)',
                                      color:
                                        u.status === 'suspended'
                                          ? 'var(--adm-accent)'
                                          : 'var(--adm-text)',
                                    }}
                                    aria-label={
                                      u.status === 'suspended'
                                        ? `Reactivate ${u.display_name}`
                                        : `Suspend ${u.display_name}`
                                    }
                                  >
                                    {u.status === 'suspended' ? (
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                    ) : (
                                      <Ban className="w-3.5 h-3.5" />
                                    )}
                                  </button>

                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => {
                                      setDeleteError('');
                                      setDeleteUser(u);
                                    }}
                                    title="Delete User"
                                    className="p-2 rounded-lg text-white transition-opacity hover:opacity-90"
                                    style={{ backgroundColor: 'var(--adm-danger)' }}
                                    aria-label={`Delete ${u.display_name}`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Compact List Cards (< md) */}
                  <div className="md:hidden divide-y" style={{ borderColor: 'var(--adm-border)' }}>
                    {liveUsers.map((u) => {
                      const isBusy = actionBusyId === u.id;
                      return (
                        <div key={u.id} className="p-4 space-y-3">
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="flex items-center gap-3 min-w-0">
                              <ProfileAvatar
                                avatarUrl={u.avatar_url}
                                name={u.display_name}
                                size="md"
                                showOnlineBadge={u.status === 'active'}
                                isOnline={u.is_online}
                              />
                              <div className="min-w-0">
                                <p className="text-sm font-bold truncate">
                                  <HighlightText text={u.display_name} query={debouncedQuery} />
                                </p>
                                <p className="text-xs truncate" style={{ color: 'var(--adm-muted)' }}>
                                  {formatPhoneDisplay(u.phone)} · ID {u.id.slice(0, 8)}
                                </p>
                                <p className="text-xs truncate mt-0.5" style={{ color: 'var(--adm-muted)' }}>
                                  {u.email ? (
                                    <>
                                      <HighlightText text={u.email} query={debouncedQuery} />{' '}
                                      <span style={{ color: u.email_verified ? 'var(--adm-accent)' : '#FBBF24' }}>
                                        ({u.email_verified ? 'Verified' : 'Unverified'})
                                      </span>
                                    </>
                                  ) : (
                                    'No email linked'
                                  )}
                                </p>
                              </div>
                            </div>
                            <StatusBadge user={u} />
                          </div>

                          <div className="flex items-center justify-between gap-2 text-[11px]" style={{ color: 'var(--adm-muted)' }}>
                            <span>Joined: {formatAdminDate(u.created_at)}</span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleViewUser(u)}
                              className="px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1"
                              style={{
                                backgroundColor: 'var(--adm-input)',
                                borderColor: 'var(--adm-border)',
                              }}
                            >
                              <Eye className="w-3.5 h-3.5" />
                              View
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleForceLogout(u)}
                              className="px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1"
                              style={{
                                backgroundColor: 'var(--adm-input)',
                                borderColor: 'var(--adm-border)',
                              }}
                            >
                              <LogOut className="w-3.5 h-3.5" />
                              Logout
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                u.status === 'suspended'
                                  ? handleReactivate(u)
                                  : setSuspendUser(u)
                              }
                              className="px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1"
                              style={{
                                backgroundColor:
                                  u.status === 'suspended'
                                    ? 'var(--adm-nav-active)'
                                    : 'var(--adm-input)',
                                borderColor:
                                  u.status === 'suspended'
                                    ? 'var(--adm-accent)'
                                    : 'var(--adm-border)',
                              }}
                            >
                              {u.status === 'suspended' ? 'Reactivate' : 'Suspend'}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setDeleteError('');
                                setDeleteUser(u);
                              }}
                              className="ml-auto px-2.5 py-1.5 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-1"
                              style={{ backgroundColor: 'var(--adm-danger)' }}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Pagination Footer */}
                  <div
                    className="px-4 sm:px-5 py-3.5 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    style={{ borderColor: 'var(--adm-border)' }}
                  >
                    <p className="text-xs tabular-nums" style={{ color: 'var(--adm-muted)' }}>
                      Showing {showingFrom} – {showingTo} of {totalMatched.toLocaleString()} users
                    </p>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="w-8 h-8 rounded-lg border flex items-center justify-center disabled:opacity-40"
                        style={{
                          backgroundColor: 'var(--adm-input)',
                          borderColor: 'var(--adm-border)',
                        }}
                        aria-label="Previous page"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>

                      {pageNumbers.map((num, idx) =>
                        num === 'dots' ? (
                          <span key={`d-${idx}`} className="px-1.5 text-xs" style={{ color: 'var(--adm-muted)' }}>
                            …
                          </span>
                        ) : (
                          <button
                            key={num}
                            type="button"
                            onClick={() => setPage(num)}
                            className="w-8 h-8 rounded-lg border text-xs font-bold tabular-nums transition-colors"
                            style={{
                              backgroundColor: page === num ? 'var(--adm-accent)' : 'var(--adm-input)',
                              borderColor: page === num ? 'var(--adm-accent)' : 'var(--adm-border)',
                              color: page === num ? '#062B22' : 'var(--adm-text)',
                            }}
                          >
                            {num}
                          </button>
                        )
                      )}

                      <button
                        type="button"
                        disabled={page >= totalPages}
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        className="w-8 h-8 rounded-lg border flex items-center justify-center disabled:opacity-40"
                        style={{
                          backgroundColor: 'var(--adm-input)',
                          borderColor: 'var(--adm-border)',
                        }}
                        aria-label="Next page"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </>
              )}
            </section>
          )}

          {section === 'deleted_history' && (
            <DeletedAccountsView records={deletedRecords} loading={deletedLoading} />
          )}

          {section === 'activity_logs' && (
            <ActivityLogsView logs={auditLogs} loading={logsLoading} />
          )}

          {section === 'settings' && (
            <AdminSettingsView
              account={adminAccount}
              autoLockMinutes={autoLockMinutes}
              onSavePreferences={async (updates) => {
                if (typeof updates.auto_lock_minutes === 'number') {
                  setAutoLockMinutes(updates.auto_lock_minutes);
                }
                if (typeof updates.displayName === 'string' && adminAccount) {
                  setAdminAccount({ ...adminAccount, displayName: updates.displayName });
                }
                await authFetch('/api/admin/settings', {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(updates),
                });
                showToast('ok', 'Administrator settings saved.');
              }}
              onChangePassword={handleChangePasswordApi}
              onLockConsole={() => setIsLocked(true)}
              onRevokeOtherSessions={async () => {
                const res = await authFetch('/api/admin/security/sessions', { method: 'POST' });
                if (res.ok) {
                  showToast('ok', 'Previous admin sessions revoked.');
                } else {
                  showToast('err', 'Failed to revoke sessions.');
                }
              }}
            />
          )}
        </main>
      </div>

      {/* Action Feedback Toast */}
      {toast && (
        <div
          className="fixed bottom-4 right-4 z-[80] px-4 py-2.5 rounded-xl border text-xs font-bold shadow-xl"
          style={{
            backgroundColor: toast.type === 'ok' ? 'var(--adm-nav-active)' : 'rgba(220, 53, 69, 0.92)',
            borderColor: toast.type === 'ok' ? 'var(--adm-accent)' : 'var(--adm-danger)',
            color: toast.type === 'ok' ? 'var(--adm-accent)' : '#FFFFFF',
          }}
        >
          {toast.text}
        </div>
      )}

      {/* Modals */}
      <ViewAccountModal
        user={viewUser}
        onClose={() => setViewUser(null)}
        onSuspendToggle={(u) => (u.status === 'suspended' ? handleReactivate(u) : setSuspendUser(u))}
        onForceLogout={handleForceLogout}
        onDeleteRequest={(u) => {
          setDeleteError('');
          setDeleteUser(u);
        }}
        busyId={actionBusyId}
      />

      <SuspendAccountModal
        user={suspendUser}
        onClose={() => setSuspendUser(null)}
        onConfirm={handleConfirmSuspend}
        loading={modalLoading}
      />

      <DeleteAccountModal
        user={deleteUser}
        onClose={() => {
          setDeleteError('');
          setDeleteUser(null);
        }}
        onConfirm={handleConfirmDelete}
        loading={modalLoading}
        error={deleteError}
      />

      <FirstLoginPasswordModal
        open={mustChangePassword}
        changePasswordApi={handleChangePasswordApi}
        onSuccess={() => {
          setMustChangePassword(false);
          showToast('ok', 'Super Admin password updated.');
        }}
        onLogout={handleLogout}
      />

      <AdminLockOverlay
        locked={isLocked}
        onUnlock={() => setIsLocked(false)}
        onLogout={handleLogout}
        verifyUnlockPassword={handleVerifyUnlockPassword}
      />
    </div>
  );
}

function StatCard({
  label,
  value,
  icon,
  accentBg,
  accentColor,
  liveDot,
  onClick,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
  accentBg: string;
  accentColor: string;
  liveDot?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-2xl border p-4 sm:p-5 flex items-center gap-3.5 text-left transition-transform hover:-translate-y-0.5"
      style={{
        backgroundColor: 'var(--adm-card)',
        borderColor: 'var(--adm-border)',
      }}
    >
      <div
        className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 relative"
        style={{ backgroundColor: accentBg, color: accentColor }}
      >
        {icon}
        {liveDot && value > 0 && (
          <span
            className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full animate-pulse"
            style={{ backgroundColor: 'var(--adm-accent)' }}
          />
        )}
      </div>
      <div className="min-w-0">
        <p className="text-xl sm:text-2xl font-extrabold tabular-nums tracking-tight">
          {value.toLocaleString()}
        </p>
        <p className="text-xs font-medium truncate" style={{ color: 'var(--adm-muted)' }}>
          {label}
        </p>
      </div>
    </button>
  );
}

function MiniStatCard({
  label,
  value,
  icon,
  danger,
  onClick,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
  danger?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-2 text-left transition-opacity hover:opacity-90"
      style={{
        backgroundColor: 'var(--adm-card)',
        borderColor: 'var(--adm-border)',
      }}
    >
      <span className="flex items-center gap-2 text-xs font-semibold truncate" style={{ color: 'var(--adm-muted)' }}>
        <span style={{ color: danger ? 'var(--adm-danger)' : 'var(--adm-accent)' }}>{icon}</span>
        {label}
      </span>
      <span className="text-sm font-extrabold tabular-nums">{value.toLocaleString()}</span>
    </button>
  );
}

function StatusBadge({ user }: { user: AdminUserItem }) {
  if (user.status === 'suspended') {
    return (
      <span
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold"
        style={{ backgroundColor: 'rgba(220, 53, 69, 0.14)', color: '#F87171' }}
      >
        <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
        Suspended
      </span>
    );
  }
  if (user.is_online) {
    return (
      <span
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold"
        style={{ backgroundColor: 'var(--adm-nav-active)', color: 'var(--adm-accent)' }}
      >
        <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--adm-accent)' }} />
        Online
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold"
      style={{ backgroundColor: 'var(--adm-input)', color: 'var(--adm-muted)' }}
    >
      <span className="w-1.5 h-1.5 rounded-full opacity-60" style={{ backgroundColor: 'var(--adm-muted)' }} />
      Offline
    </span>
  );
}

export default function ControlPortalPage() {
  return (
    <AdminThemeProvider>
      <ControlPortalInner />
    </AdminThemeProvider>
  );
}
