'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { Profile, UserSettings, Gender } from '@/types/database';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';

interface RegisterData {
  fullName: string;
  phoneDigits: string; // 10 numeric digits
  username: string;
  password: string;
  gender?: Gender | string;
  avatarFile?: File | null;
  avatarUrl?: string | null;
  recoveryEmail?: string;
}

interface AuthContextType {
  currentUser: Profile | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  settings: UserSettings;
  blockedUserIds: string[];
  registerWithPassword: (data: RegisterData) => Promise<{ success: boolean; error?: string }>;
  loginWithPassword: (phoneDigits: string, password: string) => Promise<{ success: boolean; error?: string }>;
  checkUsernameAvailable: (username: string) => Promise<boolean>;
  checkPhoneAvailable: (phoneDigits: string) => Promise<boolean>;
  updateProfile: (profileData: Partial<Profile>) => Promise<{ success: boolean; error?: string }>;
  updateSettings: (newSettings: Partial<UserSettings>) => Promise<void>;
  blockUser: (userId: string) => Promise<void>;
  unblockUser: (userId: string) => Promise<void>;
  reportUser: (userId: string, reason: string, details?: string) => Promise<void>;
  sendPasswordReset: (recoveryEmail: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  deleteAccount: () => Promise<void>;
}

const defaultSettings: UserSettings = {
  user_id: '',
  notifications_enabled: true,
  preview_notifications: false,
  sound_enabled: true,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Helper to normalize Indian mobile number
export function normalizePhone(digits: string): string {
  const clean = digits.replace(/\D/g, '');
  return `+91${clean}`;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [currentUser, setCurrentUser] = useState<Profile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [settings, setSettings] = useState<UserSettings>(defaultSettings);
  const [blockedUserIds, setBlockedUserIds] = useState<string[]>([]);

  // Fetch user profile from Supabase profiles table or fallback metadata
  const fetchProfile = useCallback(async (userId: string, authUser?: any): Promise<Profile | null> => {
    try {
      // 1. Try profiles table
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (!error && data) {
        return data;
      }

      // 2. Try server route
      try {
        const res = await fetch(`/api/users/${userId}`);
        if (res.ok) {
          const json = await res.json();
          if (json.profile) return json.profile;
        }
      } catch {}

      // 3. Fallback from auth session user metadata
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
          bio: '',
          is_online: true,
          last_seen_at: new Date().toISOString(),
          discoverable: true,
          show_online_status: true,
          show_read_receipts: true,
          created_at: authUser.created_at || new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
      }

      return null;
    } catch (err) {
      console.warn('Network error fetching profile:', err);
      return null;
    }
  }, []);

  // Fetch settings & blocked users for active user
  const fetchUserData = useCallback(async (userId: string) => {
    try {
      const [settingsRes, blocksRes] = await Promise.all([
        supabase.from('user_settings').select('*').eq('user_id', userId).maybeSingle(),
        supabase.from('user_blocks').select('blocked_id').eq('blocker_id', userId),
      ]);

      if (settingsRes.data) {
        setSettings(settingsRes.data);
      }
      if (blocksRes.data) {
        setBlockedUserIds(blocksRes.data.map((b: any) => b.blocked_id));
      }
    } catch (err) {
      console.warn('Error fetching user preferences:', err);
    }
  }, []);

  // Initial session check & subscription
  useEffect(() => {
    let mounted = true;

    const initSession = async () => {
      setIsLoading(true);
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user && mounted) {
          const profile = await fetchProfile(session.user.id, session.user);
          if (profile && mounted) {
            setCurrentUser(profile);
            await fetchUserData(profile.id);
          }
        }
      } catch (err) {
        console.warn('Session initialization error:', err);
      } finally {
        if (mounted) setIsLoading(false);
      }
    };

    initSession();

    // Listen to Supabase auth state change
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if (session?.user) {
          const profile = await fetchProfile(session.user.id, session.user);
          if (mounted && profile) {
            setCurrentUser(profile);
            await fetchUserData(profile.id);
          }
        } else if (mounted) {
          setCurrentUser(null);
        }
      }
    );

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [fetchProfile, fetchUserData]);

  // Check username availability using real database
  const checkUsernameAvailable = async (username: string): Promise<boolean> => {
    const clean = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (!clean || clean.length < 3) return false;

    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('id')
        .eq('username', clean)
        .maybeSingle();

      if (error) {
        console.warn('Username check error:', error);
        return true;
      }
      return !data;
    } catch {
      return true;
    }
  };

  // Check mobile number availability using real database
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

      if (error) {
        console.warn('Phone check error:', error);
        return true;
      }
      return !data;
    } catch {
      return true;
    }
  };

  // Registration without OTP: Password-based signup
  const registerWithPassword = async (data: RegisterData): Promise<{ success: boolean; error?: string }> => {
    const cleanDigits = data.phoneDigits.replace(/\D/g, '');
    if (cleanDigits.length !== 10) {
      return { success: false, error: 'Mobile number must be exactly 10 digits' };
    }
    const normalizedPhone = normalizePhone(cleanDigits);

    const cleanUsername = data.username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (!cleanUsername || cleanUsername.length < 3) {
      return { success: false, error: 'Username must be at least 3 characters and contain only letters, numbers, or underscores' };
    }

    if (!data.password || data.password.length < 8) {
      return { success: false, error: 'Password must be at least 8 characters long' };
    }

    // Check availability in real database
    const isUserAvail = await checkUsernameAvailable(cleanUsername);
    if (!isUserAvail) {
      return { success: false, error: 'Username is already taken. Please choose another.' };
    }

    const isPhoneAvail = await checkPhoneAvailable(cleanDigits);
    if (!isPhoneAvail) {
      return { success: false, error: 'An account with this mobile number already exists.' };
    }

    // Use deterministic internal phone email format to ensure 100% compatibility with any Supabase Auth configuration
    const internalAuthEmail = `phone_${cleanDigits}@zono.internal`;

    try {
      // 1. First attempt registration via secure server route (uses Supabase Admin API - auto-confirms email and bypasses all provider disabled states)
      const apiRes = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: data.fullName,
          phoneDigits: cleanDigits,
          username: cleanUsername,
          password: data.password,
          gender: data.gender,
          avatarUrl: data.avatarUrl,
          recoveryEmail: data.recoveryEmail,
        }),
      });

      const resJson = await apiRes.json();
      if (!apiRes.ok || resJson.error) {
        return { success: false, error: resJson.error || 'Registration failed' };
      }

      // 2. Immediately sign in with the newly created and verified account
      const { data: signInData, error: signInError } = await supabase.auth.signInWithPassword({
        email: internalAuthEmail,
        password: data.password,
      });

      if (signInError) {
        return { success: false, error: 'Registration succeeded, but automatic login failed. Please go to Login.' };
      }

      const userId = signInData.user?.id;
      if (userId) {
        const profile = await fetchProfile(userId);
        if (profile) {
          setCurrentUser(profile);
          await fetchUserData(profile.id);
        }
      }

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Registration failed' };
    }
  };

  // Login without OTP: Phone + Password
  const loginWithPassword = async (phoneDigits: string, password: string): Promise<{ success: boolean; error?: string }> => {
    const cleanDigits = phoneDigits.replace(/\D/g, '');
    if (cleanDigits.length !== 10) {
      return { success: false, error: 'Please enter a valid 10-digit mobile number' };
    }
    const normalizedPhone = normalizePhone(cleanDigits);
    const internalAuthEmail = `phone_${cleanDigits}@zono.internal`;

    try {
      // Login with internal phone email format only (no phone provider needed)
      const loginRes = await supabase.auth.signInWithPassword({
        email: internalAuthEmail,
        password,
      });

      if (loginRes.error) {
        // Unified error message to not reveal account existence
        return { success: false, error: 'Invalid mobile number or password. Please check your credentials.' };
      }

      if (loginRes.data.user) {
        const profile = await fetchProfile(loginRes.data.user.id, loginRes.data.user);
        if (profile) {
          setCurrentUser(profile);
          await fetchUserData(profile.id);
        }
      }

      return { success: true };
    } catch (err: any) {
      return { success: false, error: 'Invalid mobile number or password.' };
    }
  };

  // Password Recovery via Verified Recovery Email
  const sendPasswordReset = async (recoveryEmail: string): Promise<{ success: boolean; error?: string }> => {
    const cleanEmail = recoveryEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { success: false, error: 'Please provide a valid recovery email address.' };
    }

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: `${typeof window !== 'undefined' ? window.location.origin : ''}/reset-password`,
      });

      if (error) {
        return { success: false, error: error.message };
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to initiate password reset' };
    }
  };

  // Profile update in real database
  const updateProfile = async (profileData: Partial<Profile>): Promise<{ success: boolean; error?: string }> => {
    if (!currentUser) return { success: false, error: 'Not authenticated' };

    // If username is changing, verify uniqueness
    if (profileData.username && profileData.username.toLowerCase() !== currentUser.username.toLowerCase()) {
      const cleanUsername = profileData.username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
      const isAvail = await checkUsernameAvailable(cleanUsername);
      if (!isAvail) {
        return { success: false, error: 'This username is already taken' };
      }
      profileData.username = cleanUsername;
    }

    try {
      const updatedProfile: Profile = {
        ...currentUser,
        ...profileData,
        updated_at: new Date().toISOString(),
      };

      // 1. Optimistic UI update
      setCurrentUser(updatedProfile);

      // 2. Call API route to update profile in database and broadcast realtime WebSocket update
      const res = await fetch(`/api/users/${currentUser.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(profileData),
      });

      if (!res.ok) {
        // Fallback to direct supabase update
        await supabase
          .from('profiles')
          .update(profileData)
          .eq('id', currentUser.id);
      }

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message || 'Failed to update profile' };
    }
  };

  // Update Settings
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
      await supabase
        .from('user_settings')
        .upsert(updated);
    } catch (err) {
      console.warn('Error updating settings in database:', err);
    }
  };

  // Block user in real database
  const blockUser = async (targetUserId: string) => {
    if (!currentUser || targetUserId === currentUser.id) return;
    try {
      const { error } = await supabase
        .from('user_blocks')
        .insert({ blocker_id: currentUser.id, blocked_id: targetUserId });

      if (!error) {
        setBlockedUserIds((prev) => [...prev, targetUserId]);
      }
    } catch (err) {
      console.warn('Error blocking user in database:', err);
    }
  };

  // Unblock user in real database
  const unblockUser = async (targetUserId: string) => {
    if (!currentUser) return;
    try {
      const { error } = await supabase
        .from('user_blocks')
        .delete()
        .eq('blocker_id', currentUser.id)
        .eq('blocked_id', targetUserId);

      if (!error) {
        setBlockedUserIds((prev) => prev.filter((id) => id !== targetUserId));
      }
    } catch (err) {
      console.warn('Error unblocking user:', err);
    }
  };

  // Report user in real database
  const reportUser = async (targetUserId: string, reason: string, details?: string) => {
    if (!currentUser) return;
    try {
      await supabase.from('user_reports').insert({
        reporter_id: currentUser.id,
        reported_id: targetUserId,
        reason,
        details: details || null,
      });
    } catch (err) {
      console.warn('Error reporting user:', err);
    }
  };

  // Logout
  const logout = async () => {
    try {
      await supabase.auth.signOut();
    } catch (err) {
      console.warn('SignOut error:', err);
    } finally {
      setCurrentUser(null);
    }
  };

  // Permanent account deletion
  const deleteAccount = async () => {
    if (!currentUser) return;
    try {
      await supabase.from('profiles').delete().eq('id', currentUser.id);
      await supabase.auth.signOut();
    } catch (err) {
      console.warn('Delete account error:', err);
    } finally {
      setCurrentUser(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        isAuthenticated: !!currentUser,
        isLoading,
        settings,
        blockedUserIds,
        registerWithPassword,
        loginWithPassword,
        checkUsernameAvailable,
        checkPhoneAvailable,
        updateProfile,
        updateSettings,
        blockUser,
        unblockUser,
        reportUser,
        sendPasswordReset,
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
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
