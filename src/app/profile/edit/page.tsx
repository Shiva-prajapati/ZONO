'use client';

import React, { useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  Camera,
  ArrowLeft,
  User,
  AtSign,
  FileText,
  Save,
  CheckCircle,
} from 'lucide-react';
import { DashboardLayout } from '@/components/layout/DashboardLayout';
import { useAuth } from '@/lib/auth-context';
import { uploadMediaFile } from '@/lib/storage';
import { Gender } from '@/types/database';

export default function EditProfilePage() {
  const router = useRouter();
  const { currentUser, updateProfile } = useAuth();

  const [displayName, setDisplayName] = useState(currentUser?.display_name || '');
  const [username, setUsername] = useState(currentUser?.username || '');
  const [gender, setGender] = useState<Gender>((currentUser?.gender as Gender) || 'Prefer not to say');
  const [bio, setBio] = useState(currentUser?.bio || '');
  const [avatarUrl, setAvatarUrl] = useState(currentUser?.avatar_url || '');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setLoading(true);
      const res = await uploadMediaFile(file, 'avatars');
      if (res.url) {
        setAvatarUrl(res.url);
      }
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess(false);

    if (!displayName.trim()) {
      setError('Display name is required');
      return;
    }

    if (!username.trim() || username.length < 3) {
      setError('Username must be at least 3 characters');
      return;
    }

    setLoading(true);
    const res = await updateProfile({
      display_name: displayName.trim(),
      username: username.trim().toLowerCase().replace(/[^a-z0-9_]/g, ''),
      gender,
      bio: bio.trim(),
      avatar_url: avatarUrl || null,
    });
    setLoading(false);

    if (res.success) {
      setSuccess(true);
      setTimeout(() => {
        router.push('/profile');
      }, 1200);
    } else {
      setError(res.error || 'Failed to update profile');
    }
  };

  return (
    <DashboardLayout>
      <div className="max-w-xl mx-auto space-y-6">
        <button
          type="button"
          onClick={() => router.back()}
          className="inline-flex items-center gap-1.5 text-xs text-zono-muted hover:text-zono-ink transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to profile</span>
        </button>

        <div className="rounded-3xl p-6 sm:p-8 bg-zono-surface border border-zono-border backdrop-blur-xl shadow-2xl space-y-6">
          <div className="text-center space-y-1">
            <h1 className="text-xl font-bold text-zono-ink">Edit Profile</h1>
            <p className="text-xs text-zono-muted">Update your display information and photo</p>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs text-center">
              {error}
            </div>
          )}

          {success && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs text-center flex items-center justify-center gap-2">
              <CheckCircle className="w-4 h-4 text-emerald-400" />
              <span>Profile updated successfully! Redirecting...</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Avatar upload */}
            <div className="flex flex-col items-center gap-3 pb-2">
              <div className="relative group cursor-pointer" onClick={() => fileInputRef.current?.click()}>
                <div className="w-24 h-24 rounded-full overflow-hidden border-2 border-zono-neonPink/60 shadow-lg shadow-zono-neonPink/20 bg-zono-card flex items-center justify-center">
                  {avatarUrl ? (
                    <img
                      src={avatarUrl}
                      alt="Avatar preview"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <User className="w-10 h-10 text-zono-muted" />
                  )}
                </div>
                <div className="absolute inset-0 rounded-full bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                  <Camera className="w-6 h-6 text-white" />
                </div>
              </div>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-xs font-semibold text-zono-neonPink hover:underline"
              >
                Change Profile Photo
              </button>
              <input
                type="file"
                ref={fileInputRef}
                accept="image/*"
                onChange={handleFileUpload}
                className="hidden"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zono-muted mb-1 ml-1">
                Display Name
              </label>
              <div className="relative flex items-center">
                <User className="absolute left-3.5 w-4 h-4 text-zono-muted" />
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-zono-card text-zono-softWhite text-sm rounded-2xl border border-zono-border/80 focus:outline-none focus:border-zono-neonPink"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zono-muted mb-1 ml-1">
                Unique Username
              </label>
              <div className="relative flex items-center">
                <AtSign className="absolute left-3.5 w-4 h-4 text-zono-muted" />
                <input
                  type="text"
                  value={username}
                  onChange={(e) =>
                    setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))
                  }
                  className="w-full pl-10 pr-4 py-2.5 bg-zono-card text-zono-softWhite text-sm rounded-2xl border border-zono-border/80 focus:outline-none focus:border-zono-neonPink"
                  required
                />
              </div>
            </div>

            {/* Gender Selection */}
            <div>
              <label className="block text-xs font-medium text-zono-muted mb-1 ml-1">
                Gender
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

            <div>
              <label className="block text-xs font-medium text-zono-muted mb-1 ml-1">Bio</label>
              <div className="relative flex items-center">
                <FileText className="absolute left-3.5 top-3.5 w-4 h-4 text-zono-muted" />
                <textarea
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  rows={3}
                  className="w-full pl-10 pr-4 py-2.5 bg-zono-card text-zono-softWhite text-sm rounded-2xl border border-zono-border/80 focus:outline-none focus:border-zono-neonPink resize-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full neon-btn-primary py-3 rounded-2xl font-bold text-sm text-white flex items-center justify-center gap-2 shadow-lg disabled:opacity-50 mt-2"
            >
              <Save className="w-4 h-4" />
              <span>{loading ? 'Saving...' : 'Save Changes'}</span>
            </button>
          </form>
        </div>
      </div>
    </DashboardLayout>
  );
}
