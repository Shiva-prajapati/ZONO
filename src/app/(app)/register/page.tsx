'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  User,
  Mail,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  CheckCircle2,
  XCircle,
  Shield,
  Bell,
  Volume2,
  Sun,
  Moon,
} from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { InstallAppButton } from '@/components/pwa/InstallAppButton';
import { OtpVerificationCard } from '@/components/auth/OtpVerificationCard';
import { useAuth } from '@/lib/auth-context';
import { useTheme } from '@/lib/theme-context';
import { validateEmailAddressFormat, validateUserPassword } from '@/lib/email-validation';
import {
  getWebPushSupport,
  subscribeToWebPush,
  syncGrantedPushSubscription,
} from '@/lib/push-client';
import { playIncomingMessageFeedback, unlockZonoAudio } from '@/lib/notification-sound';

const NOTIF_PROMPTED_KEY = 'zono_notif_prompted_v1';

export default function RegisterPage() {
  const router = useRouter();
  const { loginWithPassword, updateSettings, checkPhoneAvailable } = useAuth();
  const { resolvedTheme, setTheme } = useTheme();

  // Strictly the 4 required registration fields
  const [fullName, setFullName] = useState('');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // UI & Flow states
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [emailSuggestion, setEmailSuggestion] = useState<string | null>(null);
  const [phoneStatus, setPhoneStatus] = useState<'idle' | 'valid' | 'taken'>('idle');

  // Step transitions: form -> otp -> notif -> /dashboard
  const [step, setStep] = useState<'form' | 'otp' | 'notif'>('form');
  const [challengeId, setChallengeId] = useState('');
  const [maskedEmail, setMaskedEmail] = useState('');
  const [resendAvailableAt, setResendAvailableAt] = useState<string | undefined>(undefined);

  // Notification onboarding prompt state
  const [enablingNotifs, setEnablingNotifs] = useState(false);
  const [notifNotice, setNotifNotice] = useState('');

  const handlePhoneChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const numeric = e.target.value.replace(/\D/g, '').slice(0, 10);
    setPhoneDigits(numeric);
    if (numeric.length === 10) {
      const avail = await checkPhoneAvailable(numeric);
      setPhoneStatus(avail ? 'valid' : 'taken');
    } else {
      setPhoneStatus('idle');
    }
  };

  const handlePhoneKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (
      phoneDigits.length >= 10 &&
      !['Backspace', 'Delete', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.key) &&
      !e.ctrlKey &&
      !e.metaKey
    ) {
      e.preventDefault();
    }
  };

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
    return { score: 4, text: 'Strong', color: 'bg-[#21C063]' };
  };
  const passwordStrength = getPasswordStrength(password);

  const handleStartRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setEmailSuggestion(null);

    const trimmedName = fullName.trim().replace(/\s+/g, ' ');
    if (trimmedName.length < 2) {
      setError('Please enter your full name.');
      return;
    }

    if (phoneDigits.length !== 10) {
      setError('Mobile number must be exactly 10 digits.');
      return;
    }

    if (phoneStatus === 'taken') {
      setError('This mobile number is already registered. Please log in instead.');
      return;
    }

    const emailCheck = validateEmailAddressFormat(email);
    if (!emailCheck.valid) {
      setError(emailCheck.error || 'Please enter a valid email address.');
      if (emailCheck.suggestion) setEmailSuggestion(emailCheck.suggestion);
      return;
    }

    const pwErr = validateUserPassword(password);
    if (pwErr) {
      setError(pwErr);
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/register/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: trimmedName,
          phoneDigits,
          email: emailCheck.normalized,
          password,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not start verification.');
        if (json.suggestion) setEmailSuggestion(json.suggestion);
        return;
      }

      setChallengeId(json.challengeId);
      setMaskedEmail(json.maskedEmail);
      setResendAvailableAt(json.resendAvailableAt);
      setStep('otp');
    } catch {
      setError('Network error while starting registration. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handlePostVerifyLogin = async () => {
    const loginRes = await loginWithPassword(phoneDigits, password);
    if (!loginRes.success) {
      router.push('/login');
      return;
    }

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
      setStep('notif');
    } else {
      router.push('/dashboard');
    }
  };

  const handleEnableNotifications = async () => {
    setEnablingNotifs(true);
    setNotifNotice('');
    unlockZonoAudio();
    if (typeof window !== 'undefined') {
      localStorage.setItem(NOTIF_PROMPTED_KEY, '1');
    }
    const res = await subscribeToWebPush();
    if (res.success) {
      await updateSettings({
        notifications_enabled: true,
        sound_enabled: true,
        vibration_enabled: true,
      });
      playIncomingMessageFeedback({
        soundEnabled: true,
        vibrationEnabled: true,
        forcePreview: true,
      });
      setEnablingNotifs(false);
      router.push('/dashboard');
    } else {
      setEnablingNotifs(false);
      setNotifNotice(res.error || 'Notifications could not be enabled now. You can enable them anytime in Settings.');
      setTimeout(() => router.push('/dashboard'), 1600);
    }
  };

  const handleMaybeLater = async () => {
    if (typeof window !== 'undefined') {
      localStorage.setItem(NOTIF_PROMPTED_KEY, '1');
    }
    await updateSettings({ notifications_enabled: false });
    router.push('/dashboard');
  };

  return (
    <div className="min-h-[100dvh] w-full max-w-full overflow-x-clip bg-zono-midnight text-zono-softWhite flex flex-col justify-center items-center p-3 sm:p-4 py-8 relative safe-top safe-bottom">
      <button
        type="button"
        onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
        className="fixed top-3.5 right-3.5 sm:top-4 sm:right-4 z-20 p-2.5 rounded-full bg-zono-card border border-zono-border text-zono-muted hover:text-zono-royalViolet shadow-md"
        aria-label="Toggle theme"
      >
        {resolvedTheme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
      </button>

      <div className="mb-5 text-center z-10 max-w-full px-2">
        <Logo size="lg" href="/" />
        <p className="mt-2 text-xs text-zono-muted tracking-widest uppercase">
          A little world, just for two.
        </p>
      </div>

      {step === 'notif' ? (
        <div className="w-full max-w-md rounded-3xl p-6 sm:p-8 bg-zono-surface border border-zono-border shadow-xl glow-card relative z-10 text-center space-y-5">
          <div className="mx-auto w-16 h-16 rounded-2xl bg-zono-surfaceLight flex items-center justify-center">
            <Bell className="w-8 h-8 text-zono-royalViolet" />
          </div>

          <div className="space-y-1.5">
            <h2 className="text-xl font-bold text-zono-ink">Stay Connected Instantly</h2>
            <p className="text-xs text-zono-muted leading-relaxed">
              Enable ZONO alerts so new private messages and incoming calls reach you immediately.
            </p>
          </div>

          <div className="flex items-center justify-center gap-2 text-xs font-medium text-zono-muted bg-zono-card px-3.5 py-2.5 rounded-2xl border border-zono-border">
            <Volume2 className="w-4 h-4 text-zono-royalViolet shrink-0" />
            <span>Official ZONO alert tone &amp; sender badge enabled</span>
          </div>

          {notifNotice && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-500 text-xs">
              {notifNotice}
            </div>
          )}

          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={handleEnableNotifications}
              disabled={enablingNotifs}
              className="w-full neon-btn-primary py-3 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 shadow-sm disabled:opacity-50"
            >
              <Bell className="w-4 h-4" />
              <span>{enablingNotifs ? 'Activating Notifications...' : 'Enable Notifications'}</span>
            </button>

            <button
              type="button"
              onClick={handleMaybeLater}
              disabled={enablingNotifs}
              className="w-full py-2.5 rounded-2xl bg-zono-card border border-zono-border text-xs font-semibold text-zono-muted hover:text-zono-ink transition-colors"
            >
              Maybe Later
            </button>
          </div>
        </div>
      ) : step === 'otp' ? (
        <div className="relative z-10 w-full flex justify-center">
          <OtpVerificationCard
            title="Verify Your Email"
            maskedEmail={maskedEmail}
            resendAvailableAt={resendAvailableAt}
            allowChangeEmail={true}
            onVerifyOtp={async (otp) => {
              const res = await fetch('/api/auth/register/verify', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ challengeId, otp }),
              });
              const json = await res.json();
              if (!res.ok) {
                return { ok: false, error: json.error || 'Incorrect or expired verification code.' };
              }
              return { ok: true };
            }}
            onResendOtp={async (newEmail) => {
              const res = await fetch('/api/auth/register/resend', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  challengeId,
                  ...(newEmail ? { newEmail } : {}),
                }),
              });
              const json = await res.json();
              if (!res.ok) {
                return { ok: false, error: json.error, suggestion: json.suggestion };
              }
              if (newEmail) setEmail(newEmail);
              return {
                ok: true,
                maskedEmail: json.maskedEmail,
                resendAvailableAt: json.resendAvailableAt,
              };
            }}
            onVerifiedSuccess={handlePostVerifyLogin}
            onCancelOrBack={() => setStep('form')}
            backLabel="Edit registration details"
          />
        </div>
      ) : (
        <div className="w-full max-w-md rounded-3xl p-5 sm:p-8 bg-zono-surface border border-zono-border shadow-xl glow-card relative z-10">
          {/* Login / Register Toggle */}
          <div className="flex p-1 rounded-2xl bg-zono-card border border-zono-border mb-5">
            <Link
              href="/login"
              className="flex-1 text-center py-2 text-xs font-semibold rounded-xl text-zono-muted hover:text-zono-ink transition-all"
            >
              Log In
            </Link>
            <div className="flex-1 text-center py-2 text-xs font-bold rounded-xl neon-btn-primary shadow-sm">
              Create Account
            </div>
          </div>

          <div className="mb-4 text-center sm:hidden">
            <InstallAppButton variant="soft" label="Install ZONO App" />
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-500 text-xs text-center">
              {error}
            </div>
          )}

          <form onSubmit={handleStartRegistration} className="space-y-4">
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
                  placeholder="Enter your full name"
                  className="w-full pl-10 pr-4 py-2.5 bg-zono-card text-zono-ink text-sm rounded-2xl border border-zono-border focus:outline-none focus:border-[#743B50] dark:focus:border-[#B76E79] transition-all"
                  required
                />
              </div>
            </div>

            {/* 2. Mobile Number */}
            <div>
              <div className="flex items-center justify-between mb-1 ml-1">
                <label className="text-xs font-medium text-zono-muted">Mobile Number</label>
                {phoneStatus === 'valid' && (
                  <span className="text-[11px] font-semibold text-[#21C063] flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Available</span>
                  </span>
                )}
                {phoneStatus === 'taken' && (
                  <span className="text-[11px] font-semibold text-red-500 flex items-center gap-1">
                    <XCircle className="w-3 h-3" />
                    <span>Already registered</span>
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 w-full">
                <div className="px-3 py-2.5 rounded-2xl bg-zono-card border border-zono-border text-sm font-semibold text-zono-ink shrink-0">
                  +91
                </div>
                <input
                  type="tel"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={phoneDigits}
                  onChange={handlePhoneChange}
                  onKeyDown={handlePhoneKeyDown}
                  placeholder="10-digit mobile number"
                  maxLength={10}
                  className="flex-1 min-w-0 w-full px-3.5 py-2.5 bg-zono-card text-zono-ink text-sm rounded-2xl border border-zono-border focus:outline-none focus:border-[#743B50] dark:focus:border-[#B76E79] tracking-wider transition-all"
                  required
                />
              </div>
            </div>

            {/* 3. Email Address */}
            <div>
              <label className="block text-xs font-medium text-zono-muted mb-1 ml-1">
                Email Address
              </label>
              <div className="relative flex items-center">
                <Mail className="absolute left-3.5 w-4 h-4 text-zono-muted" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError('');
                    setEmailSuggestion(null);
                  }}
                  placeholder="name@example.com"
                  className="w-full pl-10 pr-4 py-2.5 bg-zono-card text-zono-ink text-sm rounded-2xl border border-zono-border focus:outline-none focus:border-[#743B50] dark:focus:border-[#B76E79] transition-all"
                  required
                />
              </div>
              {emailSuggestion && (
                <button
                  type="button"
                  onClick={() => {
                    setEmail(emailSuggestion);
                    setEmailSuggestion(null);
                    setError('');
                  }}
                  className="mt-1.5 text-xs font-semibold text-zono-royalViolet hover:underline ml-1"
                >
                  Did you mean {emailSuggestion}? Tap to fix
                </button>
              )}
            </div>

            {/* 4. Password */}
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
                  placeholder="Create a strong password"
                  className="w-full pl-10 pr-10 py-2.5 bg-zono-card text-zono-ink text-sm rounded-2xl border border-zono-border focus:outline-none focus:border-[#743B50] dark:focus:border-[#B76E79] transition-all"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 text-zono-muted hover:text-zono-ink"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {password && (
              <div className="space-y-1 px-1">
                <div className="flex items-center justify-between text-[11px] text-zono-muted">
                  <span>Password Strength</span>
                  <span className="font-semibold">{passwordStrength.text}</span>
                </div>
                <div className="h-1.5 w-full bg-zono-midnight rounded-full overflow-hidden flex gap-1">
                  {[1, 2, 3, 4].map((stepNum) => (
                    <div
                      key={stepNum}
                      className={`flex-1 h-full rounded-full transition-colors ${
                        stepNum <= passwordStrength.score ? passwordStrength.color : 'bg-zono-card'
                      }`}
                    />
                  ))}
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || phoneStatus === 'taken'}
              className="w-full neon-btn-primary py-3 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 shadow-sm disabled:opacity-50 mt-2"
            >
              <span>{loading ? 'Sending Verification Code...' : 'Register & Verify Email'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="mt-4 text-center text-xs text-zono-muted flex items-center justify-center gap-1">
            <Shield className="w-3.5 h-3.5 text-zono-royalViolet" />
            <span>Verified email protects your private account</span>
          </div>
        </div>
      )}
    </div>
  );
}
