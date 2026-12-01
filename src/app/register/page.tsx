'use client';

import React, { useState, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  User,
  AtSign,
  Lock,
  Eye,
  EyeOff,
  Camera,
  ArrowRight,
  Heart,
  CheckCircle2,
  XCircle,
  Loader2,
  Shield,
  Bell,
  Volume2,
  Sparkles,
} from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { InstallAppButton } from '@/components/pwa/InstallAppButton';
import { useAuth } from '@/lib/auth-context';
import { useTheme } from '@/lib/theme-context';
import { getWebPushSupport, subscribeToWebPush, syncGrantedPushSubscription } from '@/lib/push-client';
import { playIncomingMessageFeedback, unlockZonoAudio } from '@/lib/notification-sound';
import { Gender } from '@/types/database';
import { Sun, Moon } from 'lucide-react';

const NOTIF_PROMPTED_KEY = 'zono_notif_prompted_v1';

export default function RegisterPage() {
  const router = useRouter();
  const { registerWithPassword, updateSettings, checkUsernameAvailable, checkPhoneAvailable } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();

  // Exactly the 6 required fields
  const [fullName, setFullName] = useState('');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [gender, setGender] = useState<Gender>('Prefer not to say');
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);

  // UI States
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showNotifPrompt, setShowNotifPrompt] = useState(false);
  const [enablingNotifs, setEnablingNotifs] = useState(false);
  const [notifNotice, setNotifNotice] = useState('');

  // Live Validations
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'available' | 'taken'>('idle');
  const [phoneStatus, setPhoneStatus] = useState<'idle' | 'valid' | 'invalid' | 'taken'>('idle');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const usernameDebounceRef = useRef<NodeJS.Timeout | null>(null);

  // Restrict phone input to strictly 10 digits
  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const numeric = raw.replace(/\D/g, '').slice(0, 10);
    setPhoneDigits(numeric);

    if (numeric.length === 10) {
      checkPhoneAvailability(numeric);
    } else {
      setPhoneStatus('idle');
    }
  };

  const handlePhoneKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // Prevent entering an 11th digit
    if (
      phoneDigits.length >= 10 &&
      !['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.key) &&
      !e.ctrlKey &&
      !e.metaKey
    ) {
      e.preventDefault();
    }
  };

  const checkPhoneAvailability = async (digits: string) => {
    const isAvail = await checkPhoneAvailable(digits);
    setPhoneStatus(isAvail ? 'valid' : 'taken');
  };

  // Live username availability check with debounce
  const handleUsernameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '');
    setUsername(raw);

    if (usernameDebounceRef.current) clearTimeout(usernameDebounceRef.current);

    if (raw.length < 3) {
      setUsernameStatus('idle');
      return;
    }

    setUsernameStatus('checking');
    usernameDebounceRef.current = setTimeout(async () => {
      const isAvail = await checkUsernameAvailable(raw);
      setUsernameStatus(isAvail ? 'available' : 'taken');
    }, 250);
  };

  // Photo selection
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (!file.type.startsWith('image/')) {
        setError('Please select a valid image file');
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        setError('Image file must be under 5MB');
        return;
      }
      setAvatarFile(file);
      const reader = new FileReader();
      reader.onload = () => setAvatarPreview(reader.result as string);
      reader.readAsDataURL(file);
    }
  };

  // Calculate Password Strength
  const getPasswordStrength = (pass: string) => {
    if (!pass) return { score: 0, text: '' };
    let score = 0;
    if (pass.length >= 8) score++;
    if (/[A-Z]/.test(pass)) score++;
    if (/[0-9]/.test(pass)) score++;
    if (/[^A-Za-z0-9]/.test(pass)) score++;

    if (score <= 1) return { score: 1, text: 'Weak', color: 'bg-red-500' };
    if (score === 2) return { score: 2, text: 'Fair', color: 'bg-amber-500' };
    if (score === 3) return { score: 3, text: 'Good', color: 'bg-blue-500' };
    return { score: 4, text: 'Strong', color: 'bg-emerald-500' };
  };

  const passwordStrength = getPasswordStrength(password);

  // Form Submit
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    // Validations
    if (!fullName.trim()) {
      setError('Please enter your full name');
      return;
    }

    if (phoneDigits.length !== 10) {
      setError('Mobile number must be exactly 10 digits');
      return;
    }

    if (phoneStatus === 'taken') {
      setError('This mobile number is already registered. Please login.');
      return;
    }

    if (username.length < 3) {
      setError('Username must be at least 3 characters');
      return;
    }

    if (usernameStatus === 'taken') {
      setError('This username is already taken. Please choose another.');
      return;
    }

    if (password.length < 8) {
      setError('Password must be at least 8 characters long');
      return;
    }

    setLoading(true);

    const res = await registerWithPassword({
      fullName: fullName.trim(),
      phoneDigits,
      username: username.trim(),
      password,
      gender,
      avatarFile,
    });

    setLoading(false);

    if (res.success) {
      unlockZonoAudio();
      const support = getWebPushSupport();
      const permission =
        typeof window !== 'undefined' && 'Notification' in window
          ? Notification.permission
          : 'unsupported';
      const alreadyPrompted =
        typeof window !== 'undefined' && localStorage.getItem(NOTIF_PROMPTED_KEY) === '1';

      if (permission === 'granted') {
        syncGrantedPushSubscription().catch(() => {});
        await updateSettings({ notifications_enabled: true });
        router.push('/dashboard');
      } else if (
        !alreadyPrompted &&
        ((support === 'supported' && permission === 'default') || support === 'ios-needs-install')
      ) {
        setShowNotifPrompt(true);
      } else {
        router.push('/dashboard');
      }
    } else {
      setError(res.error || 'Failed to complete registration');
    }
  };

  const handleEnableNotifications = async () => {
    setEnablingNotifs(true);
    setNotifNotice('');
    unlockZonoAudio();
    if (typeof window !== 'undefined') {
      localStorage.setItem(NOTIF_PROMPTED_KEY, '1');
    }

    const pushRes = await subscribeToWebPush();
    setEnablingNotifs(false);

    if (pushRes.success) {
      await updateSettings({ notifications_enabled: true });
      playIncomingMessageFeedback({ soundEnabled: true, vibrationEnabled: true, forcePreview: true });
      router.push('/dashboard');
    } else {
      if (pushRes.permission === 'denied') {
        await updateSettings({ notifications_enabled: false });
      }
      setNotifNotice(
        pushRes.error || 'Notifications paused. You can turn them on anytime in Settings -> Notifications.'
      );
    }
  };

  const handleMaybeLater = () => {
    if (typeof window !== 'undefined') {
      localStorage.setItem(NOTIF_PROMPTED_KEY, '1');
    }
    router.push('/dashboard');
  };

  return (
    <div className="min-h-[100dvh] w-full max-w-full overflow-x-clip bg-zono-midnight text-zono-softWhite flex flex-col justify-center items-center p-3 sm:p-4 py-8 relative safe-top safe-bottom">
      <button
        type="button"
        onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
        className="fixed top-3.5 right-3.5 sm:top-4 sm:right-4 z-20 p-2.5 rounded-full bg-zono-card border border-zono-border text-zono-muted hover:text-zono-neonPink shadow-md"
        aria-label="Toggle theme"
      >
        {resolvedTheme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
      </button>
      {/* Background ambient lighting */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
        <div className="absolute top-1/4 -right-20 w-72 sm:w-80 h-72 sm:h-80 bg-zono-royalViolet/20 rounded-full blur-3xl" />
        <div className="absolute bottom-1/4 -left-20 w-72 sm:w-80 h-72 sm:h-80 bg-zono-neonPink/20 rounded-full blur-3xl" />
      </div>

      {/* Brand Header */}
      <div className="mb-4 text-center z-10 max-w-full px-2">
        <Logo size="lg" href="/" />
        <p className="mt-1.5 text-xs text-zono-muted tracking-widest uppercase">
          A little world, just for two.
        </p>
      </div>

      {/* Card Container */}
      {showNotifPrompt ? (
        <div className="w-full max-w-md rounded-3xl p-6 sm:p-8 bg-zono-surface/95 border border-zono-border backdrop-blur-xl shadow-2xl glow-card relative z-10 text-center space-y-5">
          <div className="mx-auto w-16 h-16 rounded-2xl neon-btn-primary flex items-center justify-center shadow-lg shadow-zono-neonPink/25">
            <Bell className="w-8 h-8 text-white" />
          </div>

          <div className="space-y-2">
            <h2 className="text-xl font-bold text-zono-ink flex items-center justify-center gap-1.5">
              <span>Stay Connected Instantly</span>
              <Sparkles className="w-4 h-4 text-zono-neonPink" />
            </h2>
            <p className="text-xs sm:text-sm text-zono-muted leading-relaxed">
              Enable ZONO notifications so new messages, love notes, and alerts reach you right away — even when the app is closed.
            </p>
          </div>

          <div className="rounded-2xl p-3.5 bg-zono-card/80 border border-zono-border text-left space-y-2.5 text-xs">
            <div className="flex items-center gap-2.5 text-zono-ink">
              <Bell className="w-4 h-4 text-zono-neonPink shrink-0" />
              <span>Instant lock-screen &amp; background alerts with ZONO branding</span>
            </div>
            <div className="flex items-center gap-2.5 text-zono-ink">
              <Volume2 className="w-4 h-4 text-zono-royalViolet shrink-0" />
              <span>Distinctive ZONO tone &amp; gentle vibration</span>
            </div>
            <div className="flex items-center gap-2.5 text-zono-ink">
              <Shield className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>Respects hide-preview privacy settings anytime</span>
            </div>
          </div>

          {notifNotice && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-500 text-xs leading-relaxed">
              {notifNotice}
            </div>
          )}

          {getWebPushSupport() === 'ios-needs-install' ? (
            <div className="space-y-3">
              <p className="text-xs text-zono-muted bg-zono-card p-3 rounded-xl border border-zono-border">
                On iPhone/iPad Safari, tap <strong className="text-zono-ink">Share → Add to Home Screen</strong> first to activate background push notifications.
              </p>
              <button
                type="button"
                onClick={handleMaybeLater}
                className="w-full neon-btn-primary py-3 rounded-2xl font-bold text-sm text-white flex items-center justify-center gap-2 shadow-lg"
              >
                <span>Continue to ZONO</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="space-y-2.5 pt-1">
              {!notifNotice ? (
                <button
                  type="button"
                  onClick={handleEnableNotifications}
                  disabled={enablingNotifs}
                  className="w-full neon-btn-primary py-3 rounded-2xl font-bold text-sm text-white flex items-center justify-center gap-2 shadow-lg disabled:opacity-60"
                >
                  {enablingNotifs ? <Loader2 className="w-4 h-4 animate-spin" /> : <Bell className="w-4 h-4" />}
                  <span>{enablingNotifs ? 'Activating Notifications...' : 'Enable Notifications'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => router.push('/dashboard')}
                  className="w-full neon-btn-primary py-3 rounded-2xl font-bold text-sm text-white flex items-center justify-center gap-2 shadow-lg"
                >
                  <span>Continue to ZONO</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}

              <button
                type="button"
                onClick={handleMaybeLater}
                disabled={enablingNotifs}
                className="w-full py-2.5 rounded-2xl text-xs font-semibold text-zono-muted hover:text-zono-ink hover:bg-zono-card transition-colors"
              >
                Maybe Later
              </button>
            </div>
          )}
        </div>
      ) : (
      <div className="w-full max-w-md rounded-3xl p-5 sm:p-7 bg-zono-surface/90 border border-zono-border backdrop-blur-xl shadow-2xl glow-card relative z-10">
        {/* Auth Mode Toggle Tabs */}
        <div className="flex rounded-2xl bg-zono-midnight p-1 mb-5 border border-zono-border/70">
          <Link
            href="/login"
            className="flex-1 py-2 text-sm font-semibold rounded-xl text-zono-muted hover:text-zono-ink text-center transition-colors"
          >
            Login
          </Link>
          <button
            type="button"
            className="flex-1 py-2 text-sm font-semibold rounded-xl neon-btn-primary text-white shadow-sm"
          >
            Sign Up
          </button>
        </div>

        <div className="text-center space-y-0.5 mb-5">
          <h2 className="text-xl font-bold text-zono-ink flex items-center justify-center gap-1.5">
            <span>Create Your Space</span>
            <Heart className="w-4 h-4 text-zono-neonPink fill-current" />
          </h2>
          <p className="text-xs text-zono-muted">Password-protected private messaging</p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs text-center">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {/* Profile Picture (Optional) */}
          <div className="flex flex-col items-center gap-1.5 pb-0.5">
            <div className="relative group cursor-pointer" onClick={() => fileInputRef.current?.click()}>
              <div className="w-18 h-18 sm:w-20 sm:h-20 rounded-full overflow-hidden border-2 border-zono-neonPink/60 shadow-lg shadow-zono-neonPink/20 bg-zono-card flex items-center justify-center">
                {avatarPreview ? (
                  <img src={avatarPreview} alt="Preview" className="w-full h-full object-cover" />
                ) : (
                  <User className="w-8 h-8 text-zono-muted" />
                )}
              </div>
              <div className="absolute inset-0 rounded-full bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                <Camera className="w-5 h-5 text-white" />
              </div>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="text-xs text-zono-neonPink font-medium hover:underline"
            >
              Upload Profile Picture (Optional)
            </button>
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              accept="image/*"
              className="hidden"
            />
          </div>

          {/* 1. Full Name */}
          <div>
            <label className="block text-xs font-medium text-zono-muted mb-1 ml-1">
              Full Name
            </label>
            <div className="relative flex items-center">
              <User className="absolute left-3.5 w-4 h-4 text-zono-muted" />
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g. Shiva"
                className="w-full pl-10 pr-4 py-2.5 bg-zono-card text-zono-softWhite text-sm rounded-2xl border border-zono-border/80 focus:outline-none focus:border-zono-neonPink transition-all"
                required
              />
            </div>
          </div>

          {/* 2. Mobile Number (Country code +91 separate, exactly 10 digits) */}
          <div>
            <label className="block text-xs font-medium text-zono-muted mb-1 ml-1">
              Mobile Number
            </label>
            <div className="flex gap-2">
              <div className="flex items-center justify-center px-3.5 bg-zono-surfaceLight border border-zono-border rounded-2xl text-xs font-bold text-zono-ink select-none">
                +91
              </div>
              <div className="relative flex-1 min-w-0 flex items-center">
                <input
                  type="tel"
                  inputMode="numeric"
                  value={phoneDigits}
                  onChange={handlePhoneChange}
                  onKeyDown={handlePhoneKeyDown}
                  placeholder="10-digit mobile number"
                  maxLength={10}
                  className="w-full min-w-0 px-3.5 sm:px-4 pr-14 py-2.5 bg-zono-card text-zono-softWhite text-sm rounded-2xl border border-zono-border/80 focus:outline-none focus:border-zono-neonPink tracking-wider transition-all"
                  required
                />
                <span className="absolute right-3.5 text-xs">
                  {phoneDigits.length === 10 ? (
                    phoneStatus === 'taken' ? (
                      <span className="text-red-400 font-semibold">Already registered</span>
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    )
                  ) : (
                    <span className="text-zono-muted text-[11px]">{phoneDigits.length}/10</span>
                  )}
                </span>
              </div>
            </div>
            <p className="mt-1 text-[11px] text-zono-muted/80 ml-1">
              Strictly private. Never displayed to other users or search.
            </p>
          </div>

          {/* 3. Unique Username with Live Availability Indicator */}
          <div>
            <div className="flex items-center justify-between mb-1 ml-1">
              <label className="text-xs font-medium text-zono-muted">
                Unique Username
              </label>
              {usernameStatus === 'checking' && (
                <span className="text-[11px] text-zono-muted flex items-center gap-1">
                  <Loader2 className="w-3 h-3 animate-spin text-zono-neonPink" />
                  <span>Checking...</span>
                </span>
              )}
              {usernameStatus === 'available' && (
                <span className="text-[11px] text-emerald-400 font-semibold flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Available</span>
                </span>
              )}
              {usernameStatus === 'taken' && (
                <span className="text-[11px] text-red-400 font-semibold flex items-center gap-1">
                  <XCircle className="w-3 h-3" />
                  <span>Already taken</span>
                </span>
              )}
            </div>
            <div className="relative flex items-center">
              <AtSign className="absolute left-3.5 w-4 h-4 text-zono-muted" />
              <input
                type="text"
                value={username}
                onChange={handleUsernameChange}
                placeholder="e.g. shiva007"
                className="w-full pl-10 pr-4 py-2.5 bg-zono-card text-zono-softWhite text-sm rounded-2xl border border-zono-border/80 focus:outline-none focus:border-zono-neonPink transition-all"
                required
              />
            </div>
          </div>

          {/* 4. Password (min 8 chars, with show/hide) */}
          <div>
            <label className="block text-xs font-medium text-zono-muted mb-1 ml-1">
              Password (min 8 characters)
            </label>
            <div className="relative flex items-center">
              <Lock className="absolute left-3.5 w-4 h-4 text-zono-muted" />
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-10 pr-9 py-2.5 bg-zono-card text-zono-softWhite text-sm rounded-2xl border border-zono-border/80 focus:outline-none focus:border-zono-neonPink transition-all"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 text-zono-muted hover:text-white"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Password Strength Meter */}
          {password && (
            <div className="space-y-1 px-1">
              <div className="flex items-center justify-between text-[11px] text-zono-muted">
                <span>Password Strength</span>
                <span className="font-semibold">{passwordStrength.text}</span>
              </div>
              <div className="h-1.5 w-full bg-zono-midnight rounded-full overflow-hidden flex gap-1">
                {[1, 2, 3, 4].map((step) => (
                  <div
                    key={step}
                    className={`flex-1 h-full rounded-full transition-colors ${
                      step <= passwordStrength.score ? passwordStrength.color : 'bg-zono-card'
                    }`}
                  />
                ))}
              </div>
            </div>
          )}

          {/* 5. Gender Selection (Optional) */}
          <div>
            <label className="block text-xs font-medium text-zono-muted mb-1 ml-1">
              Gender (Optional)
            </label>
            <select
              value={gender}
              onChange={(e) => setGender(e.target.value as Gender)}
              className="w-full px-3.5 py-2.5 bg-zono-card text-zono-softWhite text-xs rounded-2xl border border-zono-border/80 focus:outline-none focus:border-zono-neonPink cursor-pointer"
            >
              <option value="Male" className="bg-zono-surface text-zono-ink">Male</option>
              <option value="Female" className="bg-zono-surface text-zono-ink">Female</option>
              <option value="Non-binary" className="bg-zono-surface text-zono-ink">Non-binary</option>
              <option value="Other" className="bg-zono-surface text-zono-ink">Other</option>
              <option value="Prefer not to say" className="bg-zono-surface text-zono-ink">Prefer not to say</option>
            </select>
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={loading || phoneStatus === 'taken' || usernameStatus === 'taken'}
            className="w-full neon-btn-primary py-3 rounded-2xl font-bold text-sm text-white flex items-center justify-center gap-2 shadow-lg disabled:opacity-50 mt-1"
          >
            <span>{loading ? 'Creating Your Account...' : 'Complete Registration'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="mt-4 text-center text-xs text-zono-muted flex items-center justify-center gap-1">
          <Shield className="w-3.5 h-3.5 text-zono-neonPink" />
          <span>Your privacy is protected with Row Level Security</span>
        </div>
      </div>
      )}

      {/* Subtle Install App Option Before Registration */}
      <div className="mt-5 z-10 text-center space-y-1.5">
        <InstallAppButton variant="soft" label="Install App • Take Love With You" />
        <p className="text-[11px] text-zono-muted">Your private space, just one tap away.</p>
      </div>
    </div>
  );
}
