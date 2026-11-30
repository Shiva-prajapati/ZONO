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
  discoverable?: boolean;
  show_online_status?: boolean;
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
}

export interface ConversationMember {
  id: string;
  conversation_id: string;
  user_id: string;
  joined_at: string;
  last_read_at: string;
  is_favorite: boolean;
  is_muted: boolean;
}

export interface MessageAttachment {
  id: string;
  message_id: string;
  file_url: string;
  file_type: 'image' | 'video' | 'audio' | 'document';
  file_name: string;
  file_size: number;
  created_at: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  reply_to_id?: string | null;
  reply_to?: Message | null;
  status: 'sent' | 'delivered' | 'read';
  is_deleted?: boolean;
  created_at: string;
  updated_at: string;
  attachments?: MessageAttachment[];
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
  notifications_enabled: boolean;
  preview_notifications: boolean;
  sound_enabled: boolean;
  created_at: string;
  updated_at: string;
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
