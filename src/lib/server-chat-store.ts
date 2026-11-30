import fs from 'fs';
import os from 'os';
import path from 'path';

export interface StoredConversation {
  id: string;
  user1_id: string;
  user2_id: string;
  last_message_at: string;
  created_at: string;
  updated_at: string;
}

export interface StoredMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  reply_to_id?: string | null;
  status: 'sent' | 'delivered' | 'read';
  is_deleted: boolean;
  attachments?: any[];
  created_at: string;
  updated_at: string;
}

const DATA_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), '.zono_data')
  : path.join(process.cwd(), '.zono_data');
const CONV_FILE = path.join(DATA_DIR, 'conversations.json');
const MSG_FILE = path.join(DATA_DIR, 'messages.json');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(CONV_FILE)) {
    fs.writeFileSync(CONV_FILE, JSON.stringify([]), 'utf-8');
  }
  if (!fs.existsSync(MSG_FILE)) {
    fs.writeFileSync(MSG_FILE, JSON.stringify([]), 'utf-8');
  }
}

export function getLocalConversations(): StoredConversation[] {
  try {
    ensureDataDir();
    const raw = fs.readFileSync(CONV_FILE, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export function saveLocalConversations(convs: StoredConversation[]) {
  try {
    ensureDataDir();
    fs.writeFileSync(CONV_FILE, JSON.stringify(convs, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to save local conversations:', err);
  }
}

export function getLocalMessages(): StoredMessage[] {
  try {
    ensureDataDir();
    const raw = fs.readFileSync(MSG_FILE, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export function saveLocalMessages(msgs: StoredMessage[]) {
  try {
    ensureDataDir();
    fs.writeFileSync(MSG_FILE, JSON.stringify(msgs, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to save local messages:', err);
  }
}

export function findOrCreateLocalConversation(user1Id: string, user2Id: string): StoredConversation {
  const convs = getLocalConversations();
  const existing = convs.find(
    (c) =>
      (c.user1_id === user1Id && c.user2_id === user2Id) ||
      (c.user1_id === user2Id && c.user2_id === user1Id)
  );

  if (existing) {
    return existing;
  }

  const now = new Date().toISOString();
  // Deterministic ID based on user IDs to prevent race duplicates
  const sorted = [user1Id, user2Id].sort();
  const newConv: StoredConversation = {
    id: `conv_${sorted[0].slice(0, 8)}_${sorted[1].slice(0, 8)}`,
    user1_id: user1Id,
    user2_id: user2Id,
    last_message_at: now,
    created_at: now,
    updated_at: now,
  };

  convs.push(newConv);
  saveLocalConversations(convs);
  return newConv;
}

export function addLocalMessage(msg: {
  conversation_id: string;
  sender_id: string;
  content: string;
  attachments?: any[];
  reply_to_id?: string | null;
}): StoredMessage {
  const msgs = getLocalMessages();
  const now = new Date().toISOString();
  const newMsg: StoredMessage = {
    id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    conversation_id: msg.conversation_id,
    sender_id: msg.sender_id,
    content: msg.content,
    reply_to_id: msg.reply_to_id || null,
    status: 'sent',
    is_deleted: false,
    attachments: msg.attachments || [],
    created_at: now,
    updated_at: now,
  };

  msgs.push(newMsg);
  saveLocalMessages(msgs);

  // Update conversation last_message_at
  const convs = getLocalConversations();
  const conv = convs.find((c) => c.id === msg.conversation_id);
  if (conv) {
    conv.last_message_at = now;
    conv.updated_at = now;
    saveLocalConversations(convs);
  }

  return newMsg;
}
