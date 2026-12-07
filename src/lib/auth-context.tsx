'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Profile, UserSettings, Gender } from '@/types/database';
import { supabase } from '@/lib/supabase';
import { authFetch, setCachedAccessToken } from '@/lib/api-fetch';
import { queryKeys } from '@/lib/query-provider';
import { ensureCacheScope, clearAllLocalCache, idbGet } from '@/lib/local-cache';
import { uploadMediaFile } from '@/lib/storage';
import { useTheme } from '@/lib/theme-context';
import { chatService } from '@/lib/chat-service';
import { clearAllUniverseMemoryLocks } from '@/lib/universe-lock-client';

interface RegisterData {
  fullName: string;
  phoneDigits: string;
  password: string;
  gender?: Gender | string;
  avatarFile?: File | null;
  avatarUrl?: string | null;
  recoveryEmail?: string;
}

interface AuthContextType {
  currentUser: Profile | null;
  userRole: 'user' | 'super_admin' | null;
  userEmail: string | null;
  emailVerified: boolean;
  emailPromptDismissed: boolean;
  isAuthenticated: boolean;
  isLoading: boolean;
  settings: UserSettings;
  blockedUserIds: string[];
  registerWithPassword: (data: RegisterData) => Promise<{ success: boolean; error?: string }>;
  loginWithPassword: (
    phoneDigits: string,
    password: string
  ) => Promise<{ success: boolean; redirectTo?: string; error?: string }>;
  checkPhoneAvailable: (phoneDigits: string) => Promise<boolean>;
  updateProfile: (profileData: Partial<Profile>) => Promise<{ success: boolean; error?: string }>;
  updateSettings: (newSettings: Partial<UserSettings>) => Promise<void>;
  markEmailVerified: (email: string) => void;
  dismissEmailPrompt: () => Promise<void>;
  blockUser: (userId: string) => Promise<void>;
  unblockUser: (userId: string) => Promise<void>;
  reportUser: (userId: string, reason: string, details?: string) => Promise<void>;
  sendPasswordReset: (recoveryEmail: string) => Promise<{ success: boolean; error?: string }>;
  changePassword: (newPassword: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  deleteAccount: () => Promise<void>;
}

const defaultSettings: UserSettings = {
  user_id: '',
  theme: 'light',
  notifications_enabled: true,
  preview_notifications: false,
  sound_enabled: true,
  vibration_enabled: true,
  chat_wallpaper: 'romantic-default',
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function normalizePhone(digits: string): string {
  const clean = digits.replace(/\D/g, '');
  return `+91${clean}`;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const { syncThemeFromServer } = useTheme();
  const [currentUser, setCurrentUser] = useState<Profile | null>(null);
  const [userRole, setUserRole] = useState<'user' | 'super_admin' | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [emailVerified, setEmailVerified] = useState<boolean>(false);
  const [emailPromptDismissed, setEmailPromptDismissed] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState(true);
  const [settings, setSettings] = useState<UserSettings>(defaultSettings);
  const [blockedUserIds, setBlockedUserIds] = useState<string[]>([]);
  const activeBootUserIdRef = useRef<string | null>(null);
  const bootPromiseRef = useRef<Promise<void> | null>(null);

  const buildFallbackProfileFromAuth = useCallback((userId: string, authUser?: any): Profile | null => {
    if (!authUser?.user_metadata) return null;
    const meta = authUser.user_metadata;
    return {
      id: userId,
      phone: meta.phone || '',
      username: meta.username || 'user',
      display_name: meta.display_name || meta.username || 'User',
      gender: meta.gender || 'Prefer not to say',
      avatar_url: meta.avatar_url || null,
      recovery_email: meta.recovery_email || null,
      bio: meta.bio || '',
      is_online: true,
      last_seen_at: new Date().toISOString(),
      discoverable: meta.discoverable ?? true,
      show_online_status: meta.show_online_status ?? true,
      show_last_seen: meta.show_last_seen ?? true,
      show_read_receipts: meta.show_read_receipts ?? true,
      created_at: authUser.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
  }, []);

  const resolveSessionRole = useCallback(async (method: 'GET' | 'POST' = 'GET', includeBoot = false) => {
    try {
      const url = includeBoot ? '/api/auth/session-info?includeBoot=1' : '/api/auth/session-info';
      const res = await authFetch(url, { method });
      if (res.status === 401 || res.status === 403) {
        await supabase.auth.signOut().catch(() => {});
        setCachedAccessToken(null, null);
        clearAllLocalCache().catch(() => {});
        setCurrentUser(null);
        setUserRole(null);
        setUserEmail(null);
        setEmailVerified(false);
        setEmailPromptDismissed(false);
        return {
          role: null as 'user' | 'super_admin' | null,
          redirectTo: '/login',
          rejected: true,
          status: res.status,
          profile: null as Profile | null,
          settings: null as UserSettings | null,
          blockedUserIds: [] as string[],
        };
      }
      if (res.ok) {
        const info = await res.json();
        const role = info.role === 'super_admin' ? 'super_admin' : 'user';
        setUserRole(role);
        setUserEmail(info.email || null);
        setEmailVerified(Boolean(info.emailVerified));
        setEmailPromptDismissed(Boolean(info.emailPromptDismissed));
        return {
          role,
          redirectTo: info.redirectTo || '/dashboard',
          rejected: false,
          profile: (info.profile as Profile) || null,
          settings: (info.settings as UserSettings) || null,
          blockedUserIds: Array.isArray(info.blockedUserIds) ? (info.blockedUserIds as string[]) : null,
        };
      }
    } catch {}
    return {
      role: 'user' as const,
      redirectTo: '/dashboard',
      rejected: false,
      profile: null as Profile | null,
      settings: null as UserSettings | null,
      blockedUserIds: null as string[] | null,
    };
  }, []);

  const markEmailVerified = useCallback((email: string) => {
    setUserEmail(email);
    setEmailVerified(true);
    setEmailPromptDismissed(false);
    setCurrentUser((prev) => (prev ? { ...prev, recovery_email: email } : prev));
  }, []);

  const dismissEmailPrompt = useCallback(async () => {
    setEmailPromptDismissed(true);
    await authFetch('/api/account/email', { method: 'POST' }).catch(() => {});
  }, []);

  const fetchProfile = useCallback(async (userId: string, authUser?: any): Promise<Profile | null> => {
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (!error && data) return data as Profile;

      try {
        const res = await authFetch(`/api/users/${userId}`);
        if (res.ok) {
          const json = await res.json();
          if (json.profile) return json.profile;
        }
      } catch {}

      if (authUser?.user_metadata) {
        const meta = authUser.user_metadata;
        return {
          id: userId,
          phone: meta.phone || '',
          username: meta.username || 'user',
          display_name: meta.display_name || meta.username || 'User',
          gender: meta.gender || 'Prefer not to say',
          avatar_url: meta.avatar_url || null,
          recovery_email: meta.recovery_email || null,
          bio: meta.bio || '',
          is_online: true,
          last_seen_at: new Date().toISOString(),
          discoverable: meta.discoverable ?? true,
          show_online_status: meta.show_online_status ?? true,
          show_last_seen: meta.show_last_seen ?? true,
          show_read_receipts: meta.show_read_receipts ?? true,
          created_at: authUser.created_at || new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
      }

      return null;
    } catch {
      return null;
    }
  }, []);

  const fetchUserData = useCallback(
    async (userId: string) => {
      try {
        const [settingsRes, blocksRes] = await Promise.all([
          supabase.from('user_settings').select('*').eq('user_id', userId).maybeSingle(),
          supabase.from('user_blocks').select('blocked_id').eq('blocker_id', userId),
        ]);

        if (settingsRes.data) {
          const merged = { ...defaultSettings, ...settingsRes.data } as UserSettings;
          setSettings(merged);
          syncThemeFromServer(merged.theme);
        }
        if (blocksRes.data) {
          setBlockedUserIds(blocksRes.data.map((b: any) => b.blocked_id));
        }
      } catch {}
    },
    [syncThemeFromServer]
  );

  const hydrateAuthenticatedSession = useCallback(
    async (sessionUser: any, method: 'GET' | 'POST' = 'GET') => {
      await ensureCacheScope(sessionUser.id);

      const roleRes = await resolveSessionRole(method, true);
      if (roleRes.rejected) {
        activeBootUserIdRef.current = null;
        return roleRes;
      }

      const profile =
        roleRes.profile ||
        (roleRes.role !== 'super_admin' ? await fetchProfile(sessionUser.id, sessionUser) : null) ||
        buildFallbackProfileFromAuth(sessionUser.id, sessionUser);

      if (profile) {
        setCurrentUser(profile);
        if (roleRes.role !== 'super_admin') {
          if (roleRes.settings) {
            const merged = { ...defaultSettings, ...roleRes.settings } as UserSettings;
            setSettings(merged);
            syncThemeFromServer(merged.theme);
          } else {
            fetchUserData(profile.id).catch(() => {});
          }
          if (Array.isArray(roleRes.blockedUserIds)) {
            setBlockedUserIds(roleRes.blockedUserIds);
          }

          // Seed React Query from user-isolated IndexedDB cache & begin prefetching conversations immediately
          if (!queryClient.getQueryData(queryKeys.conversations(profile.id))) {
            idbGet<any[]>(profile.id, 'conversations').then((cachedConvs) => {
              if (cachedConvs && !queryClient.getQueryData(queryKeys.conversations(profile.id))) {
                queryClient.setQueryData(queryKeys.conversations(profile.id), cachedConvs);
              }
            });
          }
          queryClient.prefetchQuery({
            queryKey: queryKeys.conversations(profile.id),
            queryFn: () => chatService.getConversations(profile.id),
          }).catch(() => {});
        }
      }
      activeBootUserIdRef.current = sessionUser.id;
      return roleRes;
    },
    [buildFallbackProfileFromAuth, fetchProfile, fetchUserData, queryClient, resolveSessionRole, syncThemeFromServer]
  );

  useEffect(() => {
    let mounted = true;

    const initSession = async () => {
      setIsLoading(true);
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (session?.access_token) {
          setCachedAccessToken(session.access_token, session.expires_at ?? null);
        }
        if (session?.user && mounted) {
          if (activeBootUserIdRef.current === session.user.id) return;
          const p: Promise<void> = hydrateAuthenticatedSession(session.user, 'GET')
            .then(() => undefined)
            .finally(() => {
              if (bootPromiseRef.current === p) bootPromiseRef.current = null;
            });
          bootPromiseRef.current = p;
          await p;
        }
      } catch {} finally {
        if (mounted) setIsLoading(false);
      }
    };

    initSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      setCachedAccessToken(session?.access_token || null, session?.expires_at ?? null);

      if (event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION') {
        return;
      }

      if (session?.user) {
        if (activeBootUserIdRef.current === session.user.id) return;
        if (bootPromiseRef.current) {
          await bootPromiseRef.current;
          if (activeBootUserIdRef.current === session.user.id) return;
        }
        if (mounted) {
          await hydrateAuthenticatedSession(session.user, 'GET');
        }
      } else if (mounted) {
        activeBootUserIdRef.current = null;
        clearAllLocalCache().catch(() => {});
        queryClient.clear();
        setCurrentUser(null);
        setUserRole(null);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [hydrateAuthenticatedSession, queryClient]);

  // Listen for administrator Force Logout / Suspension revocations in real time
  useEffect(() => {
    if (!currentUser?.id) return;
    const unsub = chatService.subscribeToUserEvents(currentUser.id, (evt) => {
      if (evt === 'session_revoked') {
        clearAllUniverseMemoryLocks();
        setCachedAccessToken(null, null);
        clearAllLocalCache().catch(() => {});
        queryClient.clear();
        supabase.auth
          .signOut()
          .catch(() => {})
          .finally(() => {
            activeBootUserIdRef.current = null;
            setCurrentUser(null);
            setUserRole(null);
            if (typeof window !== 'undefined') {
              window.location.href = '/login';
            }
          });
      }
    });
    return () => unsub();
  }, [currentUser?.id, queryClient]);

  const checkPhoneAvailable = async (phoneDigits: string): Promise<boolean> => {
    const clean = phoneDigits.replace(/\D/g, '');
    if (clean.length !== 10) return false;
    const normalized = normalizePhone(clean);
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id')
        .eq('phone', normalized)
        .maybeSingle();
      if (error) return true;
      return !data;
    } catch {
      return true;
    }
  };

  const registerWithPassword = async (): Promise<{ success: boolean; error?: string }> => {
    return { success: false, error: 'Email OTP verification is required to register.' };
  };

  const loginWithPassword = async (
    phoneDigits: string,
    password: string
  ): Promise<{ success: boolean; redirectTo?: string; error?: string }> => {
    const cleanDigits = phoneDigits.replace(/\D/g, '');
    if (cleanDigits.length !== 10) {
      return { success: false, error: 'Please enter a valid 10-digit mobile number' };
    }
    const internalAuthEmail = `phone_${cleanDigits}@zono.internal`;

    try {
      const loginRes = await supabase.auth.signInWithPassword({
        email: internalAuthEmail,
        password,
      });

      if (loginRes.error) {
        const msg = (loginRes.error.message || '').toLowerCase();
        if (msg.includes('ban') || msg.includes('suspend')) {
          return {
            success: false,
            error: 'Your account has been suspended. Please contact support.',
          };
        }
        fetch('/api/auth/login-audit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phoneDigits: cleanDigits }),
        }).catch(() => {});
        return {
          success: false,
          error: 'Invalid mobile number or password. Please check your credentials.',
        };
      }

      if (loginRes.data.session?.access_token) {
        setCachedAccessToken(loginRes.data.session.access_token, loginRes.data.session.expires_at ?? null);
      }
      if (!loginRes.data.user) {
        return { success: false, error: 'Invalid session. Please log in again.' };
      }

      const roleRes = await hydrateAuthenticatedSession(loginRes.data.user, 'POST');
      if (roleRes.rejected) {
        return {
          success: false,
          error:
            roleRes.status === 403
              ? 'Your account has been suspended. Please contact support.'
              : 'Invalid session. Please log in again.',
        };
      }

      return { success: true, redirectTo: roleRes.redirectTo };
    } catch {
      return { success: false, error: 'Invalid mobile number or password.' };
    }
  };

  const sendPasswordReset = async (recoveryEmail: string): Promise<{ success: boolean; error?: string }> => {
    const cleanEmail = recoveryEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { success: false, error: 'Please provide a valid recovery email address.' };
    }
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: `${typeof window !== 'undefined' ? window.location.origin : ''}/reset-password`,
      });
      if (error) return { success: false, error: error.message };
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to initiate password reset' };
    }
  };

  const changePassword = async (newPassword: string): Promise<{ success: boolean; error?: string }> => {
    if (!newPassword || newPassword.length < 8) {
      return { success: false, error: 'Password must be at least 8 characters long' };
    }
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) return { success: false, error: error.message };
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Password update failed' };
    }
  };

  const updateProfile = async (profileData: Partial<Profile>): Promise<{ success: boolean; error?: string }> => {
    if (!currentUser) return { success: false, error: 'Not authenticated' };

    const safePayload = { ...profileData };
    delete (safePayload as any).username;

    try {
      const updatedProfile: Profile = {
        ...currentUser,
        ...safePayload,
        updated_at: new Date().toISOString(),
      };
      setCurrentUser(updatedProfile);

      const res = await authFetch(`/api/users/${currentUser.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(safePayload),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        return { success: false, error: err.error || 'Failed to save profile' };
      }

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to update profile' };
    }
  };

  const updateSettings = async (newSettings: Partial<UserSettings>) => {
    if (!currentUser) return;
    try {
      const updated: UserSettings = {
        ...settings,
        ...newSettings,
        user_id: currentUser.id,
        updated_at: new Date().toISOString(),
      };
      setSettings(updated);
      const { error } = await supabase.from('user_settings').upsert(updated);
      if (error && (error.code === '42703' || error.code === 'PGRST204')) {
        // Fallback if schema_v2 columns aren't migrated yet
        await supabase.from('user_settings').upsert({
          user_id: currentUser.id,
          notifications_enabled: updated.notifications_enabled,
          preview_notifications: updated.preview_notifications,
          sound_enabled: updated.sound_enabled,
          updated_at: updated.updated_at,
        });
      }
    } catch {}
  };

  const blockUser = async (targetUserId: string) => {
    if (!currentUser || targetUserId === currentUser.id) return;
    try {
      const { error } = await supabase
        .from('user_blocks')
        .insert({ blocker_id: currentUser.id, blocked_id: targetUserId });
      if (!error) setBlockedUserIds((prev) => [...prev, targetUserId]);
    } catch {}
  };

  const unblockUser = async (targetUserId: string) => {
    if (!currentUser) return;
    try {
      const { error } = await supabase
        .from('user_blocks')
        .delete()
        .eq('blocker_id', currentUser.id)
        .eq('blocked_id', targetUserId);
      if (!error) setBlockedUserIds((prev) => prev.filter((id) => id !== targetUserId));
    } catch {}
  };

  const reportUser = async (targetUserId: string, reason: string, details?: string) => {
    if (!currentUser) return;
    try {
      await supabase.from('user_reports').insert({
        reporter_id: currentUser.id,
        reported_id: targetUserId,
        reason,
        details: details || null,
      });
    } catch {}
  };

  const logout = async () => {
    try {
      await authFetch('/api/presence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isOnline: false }),
      }).catch(() => {});
      await supabase.auth.signOut();
    } catch {} finally {
      activeBootUserIdRef.current = null;
      setCachedAccessToken(null, null);
      clearAllUniverseMemoryLocks();
      clearAllLocalCache().catch(() => {});
      queryClient.clear();
      setCurrentUser(null);
      setUserRole(null);
    }
  };

  const deleteAccount = async () => {
    if (!currentUser) return;
    try {
      await authFetch('/api/account/delete', { method: 'POST' });
      await supabase.auth.signOut();
    } catch {} finally {
      activeBootUserIdRef.current = null;
      setCachedAccessToken(null, null);
      clearAllUniverseMemoryLocks();
      clearAllLocalCache().catch(() => {});
      queryClient.clear();
      setCurrentUser(null);
      setUserRole(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        userRole,
        userEmail,
        emailVerified,
        emailPromptDismissed,
        isAuthenticated: !!currentUser,
        isLoading,
        settings,
        blockedUserIds,
        registerWithPassword,
        loginWithPassword,
        checkPhoneAvailable,
        updateProfile,
        updateSettings,
        markEmailVerified,
        dismissEmailPrompt,
        blockUser,
        unblockUser,
        reportUser,
        sendPasswordReset,
        changePassword,
        logout,
        deleteAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
}
