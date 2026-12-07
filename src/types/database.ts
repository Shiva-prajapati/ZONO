export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Gender =
  | 'Male'
  | 'Female'
  | 'Non-binary'
  | 'Other'
  | 'Prefer not to say';

export type ThemePreference = 'light' | 'dark' | 'system';

export type ChatWallpaperPresetId =
  | 'romantic-default'
  | 'twilight-sunset-lake'
  | 'romantic-pink-hearts'
  | 'soft-rose-gradient'
  | 'lavender-love'
  | 'midnight-dark'
  | 'moon-stars'
  | 'beautiful-sunset'
  | 'minimal-pastel'
  | 'cute-couple'
  | 'aesthetic-floral'
  | 'dreamy-clouds'
  | 'elegant-dark-hearts'
  // Legacy aliases preserved seamlessly
  | 'rose-petals'
  | 'starlit-night'
  | 'soft-lavender'
  | 'warm-sunset'
  | 'velvet-hearts';

export type ChatWallpaperId = ChatWallpaperPresetId | string;

export interface Profile {
  id: string;
  phone: string;
  username: string;
  display_name: string;
  gender?: Gender | string;
  avatar_url?: string | null;
  bio?: string | null;
  recovery_email?: string | null;
  is_online?: boolean;
  last_seen_at?: string;
  activity_status?: 'idle' | 'typing' | 'recording_audio';
  discoverable?: boolean;
  show_online_status?: boolean;
  show_last_seen?: boolean;
  show_read_receipts?: boolean;
  created_at: string;
  updated_at: string;
}

export interface Conversation {
  id: string;
  user1_id: string;
  user2_id: string;
  last_message_at: string;
  created_at: string;
  updated_at: string;
  other_user?: Profile;
  last_message?: Message;
  unread_count?: number;
  wallpaper?: ChatWallpaperId;
  partner_nickname?: string | null;
  is_muted?: boolean;
  is_favorite?: boolean;
  is_chat_locked?: boolean;
}

export interface ConversationMember {
  id: string;
  conversation_id: string;
  user_id: string;
  joined_at: string;
  last_read_at: string;
  is_favorite: boolean;
  is_muted: boolean;
  wallpaper?: ChatWallpaperId | null;
  partner_nickname?: string | null;
}

export interface MessageAttachment {
  id: string;
  message_id: string;
  file_url: string;
  file_type: 'image' | 'video' | 'audio' | 'document';
  file_name: string;
  file_size: number;
  duration_seconds?: number;
  created_at: string;
}

export interface Message {
  id: string;
  client_id?: string | null;
  conversation_id: string;
  sender_id: string;
  content: string;
  reply_to_id?: string | null;
  reply_to?: { id: string; content: string; sender_id: string; is_deleted?: boolean } | null;
  status: 'sending' | 'sent' | 'delivered' | 'read' | 'failed';
  delivered_at?: string | null;
  read_at?: string | null;
  edited_at?: string | null;
  is_deleted?: boolean;
  deleted_for_user_ids?: string[];
  is_pinned?: boolean;
  starred_by?: string[];
  reactions?: Record<string, string[]>;
  created_at: string;
  updated_at: string;
  attachments?: MessageAttachment[];
  uploadProgress?: number;
}

export interface Moment {
  id: string;
  user_id: string;
  conversation_id?: string | null;
  image_url: string;
  caption?: string | null;
  is_favorite: boolean;
  taken_at: string;
  created_at: string;
  author?: Profile;
}

export type CallType = 'voice' | 'video';

export type CallOutcome = 'completed' | 'missed' | 'rejected' | 'busy' | 'cancelled';

export interface CallLogPayload {
  callId: string;
  callType: CallType;
  outcome: CallOutcome;
  durationSeconds?: number;
  callerId: string;
}

export type CallSignalType =
  | 'invite'
  | 'ringing'
  | 'accept'
  | 'offer'
  | 'answer'
  | 'ice'
  | 'media_toggle'
  | 'upgrade_request'
  | 'upgrade_accept'
  | 'reject'
  | 'busy'
  | 'hangup'
  | 'missed';

export interface CallSignalPayload {
  type: CallSignalType;
  callId: string;
  conversationId: string;
  callType: CallType;
  fromUserId: string;
  toUserId: string;
  callerName?: string;
  callerAvatar?: string | null;
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  audioMuted?: boolean;
  videoEnabled?: boolean;
  durationSeconds?: number;
  timestamp: string;
}

export interface CoupleSpace {
  id: string;
  user1_id: string;
  user2_id: string;
  conversation_id?: string | null;
  couple_title: string;
  anniversary_date?: string | null;
  nickname_for_user1?: string | null;
  nickname_for_user2?: string | null;
  welcome_note?: string | null;
  theme_accent?: string;
  created_at: string;
  updated_at: string;
  partner?: Profile;
}

export interface LoveNote {
  id: string;
  couple_id: string;
  author_id: string;
  title?: string | null;
  content: string;
  mood: string;
  is_pinned: boolean;
  created_at: string;
}

export interface SpecialDate {
  id: string;
  couple_id: string;
  created_by: string;
  title: string;
  event_date: string;
  category: 'anniversary' | 'birthday' | 'first_date' | 'trip' | 'milestone';
  is_yearly: boolean;
  notes?: string | null;
  created_at: string;
}

export interface UserBlock {
  id: string;
  blocker_id: string;
  blocked_id: string;
  created_at: string;
  blocked_user?: Profile;
}

export interface UserReport {
  id: string;
  reporter_id: string;
  reported_id: string;
  reason: string;
  details?: string | null;
  status: 'pending' | 'reviewed' | 'resolved';
  created_at: string;
}

export interface UserSettings {
  user_id: string;
  theme: ThemePreference;
  notifications_enabled: boolean;
  preview_notifications: boolean;
  sound_enabled: boolean;
  vibration_enabled: boolean;
  chat_wallpaper: ChatWallpaperId;
  created_at: string;
  updated_at: string;
}

export interface PushSubscriptionRecord {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  device_name?: string | null;
  created_at: string;
}

export interface DeviceSession {
  id: string;
  user_id: string;
  device_name: string;
  browser?: string | null;
  ip_address?: string | null;
  is_current: boolean;
  last_active_at: string;
  created_at: string;
}
