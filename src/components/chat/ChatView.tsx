'use client';

import React, { useState, useEffect, useRef, useCallback } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Send,
  Paperclip,
  Image as ImageIcon,
  Smile,
  MoreVertical,
  Phone,
  Video,
  ArrowLeft,
  Check,
  CheckCheck,
  Trash2,
  Reply,
  X,
  Heart,
  Ban,
  Shield,
  MessageCircle,
  Search,
  User as UserIcon,
  BellOff,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import { useAuth } from '@/lib/auth-context';
import { chatService } from '@/lib/chat-service';
import { useConversations, useMessages, useSendMessage } from '@/lib/use-chat-queries';
import { uploadMediaFile } from '@/lib/storage';
import { Conversation, Message, Profile } from '@/types/database';
import { ProfileAvatar } from '@/components/ui/ProfileAvatar';

// Code splitting & lazy loading: Only load ImageViewerModal when photo preview is opened
const ImageViewerModal = dynamic(
  () => import('@/components/ui/ImageViewerModal').then((mod) => mod.ImageViewerModal),
  { ssr: false }
);

interface ChatViewProps {
  conversationId?: string;
}

export function ChatView({ conversationId }: ChatViewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const withUserId = searchParams ? searchParams.get('with') : null;
  const { currentUser, blockedUserIds, blockUser, reportUser } = useAuth();

  // TanStack Query for caching, automatic invalidation & real-time WebSocket sync
  const { data: conversations = [] } = useConversations(currentUser?.id);
  const [activeConv, setActiveConv] = useState<Conversation | null>(null);

  const [inputMessage, setInputMessage] = useState('');
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [partnerIsTyping, setPartnerIsTyping] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [selectedPhoto, setSelectedPhoto] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  // Staged photo preview before sending
  const [stagedPhoto, setStagedPhoto] = useState<{ file: File; previewUrl: string } | null>(null);

  // In-conversation message search
  const [isSearchingInChat, setIsSearchingInChat] = useState(false);
  const [chatSearchQuery, setChatSearchQuery] = useState('');

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const quickEmojis = ['❤️', '💕', '😍', '😘', '✨', '🥰', '🌹', '💖', '💍', '🌸', '🥺', '🙈', '🔥', '👍', '😊'];

  // Handle active conversation selection, direct URL param or deep link
  useEffect(() => {
    if (!currentUser) return;

    if (conversationId) {
      const found = conversations.find((c) => c.id === conversationId);
      if (found) {
        setActiveConv(found);
      } else {
        chatService.getConversationById(conversationId, currentUser.id).then((direct) => {
          if (direct) setActiveConv(direct);
        });
      }
    } else if (withUserId) {
      chatService.getOrCreateConversation(currentUser.id, withUserId).then((direct) => {
        if (direct) setActiveConv(direct);
      });
    } else if (conversations.length > 0 && typeof window !== 'undefined' && window.innerWidth >= 768 && !activeConv) {
      setActiveConv(conversations[0]);
    }
  }, [currentUser, conversationId, withUserId, conversations, activeConv]);

  // Real-time messages hook powered by TanStack Query + Supabase WebSocket channels
  const { data: messages = [] } = useMessages(activeConv?.id, currentUser?.id);
  const sendMessageMutation = useSendMessage();

  // Typing status & read receipts subscription on active conversation
  useEffect(() => {
    if (!activeConv?.id || !currentUser?.id) return;

    const unsubscribe = chatService.subscribeToConversation(
      activeConv.id,
      () => {},
      ({ userId, isTyping }) => {
        if (userId !== currentUser.id) {
          setPartnerIsTyping(isTyping);
        }
      }
    );

    chatService.markConversationAsRead(activeConv.id, currentUser.id);

    return () => {
      unsubscribe();
    };
  }, [activeConv?.id, currentUser?.id]);

  // Auto scroll to bottom
  const scrollToBottom = useCallback((smooth = true) => {
    messagesEndRef.current?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
  }, []);

  useEffect(() => {
    scrollToBottom(true);
  }, [messages.length, partnerIsTyping, scrollToBottom]);

  // Handle typing broadcast over WebSockets
  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInputMessage(e.target.value);
    if (!activeConv || !currentUser) return;

    chatService.sendTypingStatus(activeConv.id, currentUser.id, true);

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      if (activeConv && currentUser) {
        chatService.sendTypingStatus(activeConv.id, currentUser.id, false);
      }
    }, 2000);
  };

  // Keyboard shortcut: Enter to send, Shift+Enter for new line
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  // Send message with TanStack Query Optimistic UI, auto-rollback & WebSocket broadcast
  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const content = inputMessage.trim();
    const hasPhoto = !!stagedPhoto;

    if ((!content && !hasPhoto) || !activeConv || !currentUser) return;

    setInputMessage('');
    const replyId = replyingTo?.id;
    setReplyingTo(null);
    setShowEmojiPicker(false);

    // Save staged photo reference for upload
    const photoToUpload = stagedPhoto;
    setStagedPhoto(null);

    try {
      let uploadedAttachments: any[] | undefined = undefined;

      if (photoToUpload) {
        setUploading(true);
        const uploadRes = await uploadMediaFile(photoToUpload.file, 'chat-attachments');
        setUploading(false);
        if (photoToUpload.previewUrl) {
          URL.revokeObjectURL(photoToUpload.previewUrl);
        }
        if (uploadRes.url) {
          uploadedAttachments = [
            { url: uploadRes.url, name: photoToUpload.file.name, type: 'image' },
          ];
        }
      }

      await sendMessageMutation.mutateAsync({
        conversationId: activeConv.id,
        senderId: currentUser.id,
        content: content || '📷 Photo',
        attachments: uploadedAttachments,
        replyToId: replyId,
      });
    } catch (err) {
      console.error('Failed to send message:', err);
    }
  };

  // Photo selection & staging with preview
  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      alert('Please select an image file');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      alert('Image must be under 10MB');
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    setStagedPhoto({ file, previewUrl });
    // Clear input
    if (fileInputRef.current) fileInputRef.current.value = '';
    // Focus composer textarea
    textareaRef.current?.focus();
  };

  const partner = activeConv?.other_user;
  const isPartnerBlocked = partner ? blockedUserIds.includes(partner.id) : false;

  const filteredConversations = conversations.filter((c) => {
    const name = c.other_user?.display_name || '';
    const user = c.other_user?.username || '';
    return (
      name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      user.toLowerCase().includes(searchTerm.toLowerCase())
    );
  });

  const displayedMessages = isSearchingInChat && chatSearchQuery.trim()
    ? messages.filter((m) => m.content.toLowerCase().includes(chatSearchQuery.toLowerCase()))
    : messages;

  return (
    <div className="flex h-full w-full bg-zono-midnight overflow-hidden select-none">
      {/* ============================================================== */}
      {/* LEFT PANE: WhatsApp-Style Conversations List (Desktop or Mobile) */}
      {/* ============================================================== */}
      <div
        className={`w-full md:w-80 lg:w-96 flex flex-col bg-zono-midnight border-r border-zono-border/50 h-full shrink-0 ${
          activeConv ? 'hidden md:flex' : 'flex'
        }`}
      >
        {/* Conversations Header */}
        <div className="p-3.5 px-4 bg-zono-surface/60 border-b border-zono-border/40 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <ProfileAvatar
              avatarUrl={currentUser?.avatar_url}
              name={currentUser?.display_name}
              size="sm"
            />
            <h1 className="text-base font-bold text-white tracking-wide">Chats</h1>
          </div>

          <div className="flex items-center gap-1.5">
            <Link
              href="/search"
              className="p-2 rounded-full hover:bg-zono-card text-zono-muted hover:text-white transition-colors"
              title="Search People"
            >
              <Search className="w-4 h-4" />
            </Link>
          </div>
        </div>

        {/* Filter input */}
        <div className="p-2.5 px-3 bg-zono-midnight border-b border-zono-border/30">
          <div className="relative flex items-center">
            <Search className="absolute left-3 w-3.5 h-3.5 text-zono-muted pointer-events-none" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search or start new chat"
              className="w-full pl-9 pr-4 py-1.5 text-xs bg-zono-surface/80 text-zono-softWhite placeholder-zono-muted/60 rounded-xl border border-zono-border/50 focus:outline-none focus:border-zono-neonPink transition-all"
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 text-zono-muted hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Conversations Scroll Area */}
        <div className="flex-1 overflow-y-auto divide-y divide-zono-border/20">
          {filteredConversations.length > 0 ? (
            filteredConversations.map((conv) => {
              const isSelected = activeConv?.id === conv.id;
              const other = conv.other_user;
              const name = other?.display_name || 'Private Chat';
              const lastMsg = conv.last_message?.content || 'Tap to chat';
              const time = conv.last_message_at
                ? new Date(conv.last_message_at).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : '';

              return (
                <div
                  key={conv.id}
                  onClick={() => {
                    setActiveConv(conv);
                    router.push(`/chat/${conv.id}`);
                  }}
                  className={`flex items-center gap-3 p-3 px-3.5 cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-zono-surface border-l-4 border-l-zono-neonPink'
                      : 'hover:bg-zono-surface/40'
                  }`}
                >
                  <ProfileAvatar
                    avatarUrl={other?.avatar_url}
                    name={name}
                    size="md"
                    isOnline={other?.is_online}
                    showOnlineBadge={true}
                  />

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between mb-0.5">
                      <span className="text-sm font-semibold text-white truncate">{name}</span>
                      <span className="text-[11px] text-zono-muted/80 shrink-0">{time}</span>
                    </div>

                    <div className="flex items-center justify-between gap-1">
                      <p className="text-xs text-zono-muted truncate flex-1">{lastMsg}</p>
                      {conv.unread_count && conv.unread_count > 0 ? (
                        <span className="w-4 h-4 flex items-center justify-center text-[10px] font-bold text-white bg-zono-neonPink rounded-full shrink-0">
                          {conv.unread_count}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="text-center py-12 p-4 space-y-3">
              <div className="w-12 h-12 rounded-full bg-zono-card mx-auto flex items-center justify-center text-zono-muted">
                <MessageCircle className="w-6 h-6" />
              </div>
              <p className="text-xs font-semibold text-white">No chats found</p>
              <Link
                href="/search"
                className="inline-block text-xs font-bold text-zono-neonPink hover:underline"
              >
                Find people to message
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* ============================================================== */}
      {/* RIGHT PANE: Full-Screen Active Chat (WhatsApp Layout)           */}
      {/* ============================================================== */}
      {activeConv ? (
        <div className="flex-1 flex flex-col h-full bg-[#0D0A18] relative min-w-0">
          {/* 1. WHATSAPP-STYLE FIXED CHAT HEADER */}
          <div className="h-16 px-3 sm:px-5 bg-zono-surface/90 backdrop-blur-md border-b border-zono-border/50 flex items-center justify-between shrink-0 z-20">
            <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
              {/* Mobile Back Button: Closes chat, returns to list, unhides bottom nav */}
              <button
                type="button"
                onClick={() => {
                  setActiveConv(null);
                  router.push('/chat');
                }}
                className="md:hidden p-1.5 -ml-1 text-zono-muted hover:text-white rounded-full hover:bg-zono-card transition-colors"
                title="Back to Chats"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>

              {/* Other User Avatar & Info */}
              <Link
                href={`/profile/${partner?.id}`}
                className="flex items-center gap-2.5 sm:gap-3 min-w-0 hover:opacity-90 transition-opacity"
              >
                <ProfileAvatar
                  avatarUrl={partner?.avatar_url}
                  name={partner?.display_name}
                  size="md"
                  isOnline={partner?.is_online}
                  showOnlineBadge={true}
                />

                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-bold text-white truncate leading-tight">
                    {partner?.display_name || 'ZONO User'}
                  </h2>
                  <div className="text-[11px] truncate flex items-center gap-1.5">
                    {partnerIsTyping ? (
                      <span className="text-zono-neonPink font-medium animate-pulse">
                        typing...
                      </span>
                    ) : partner?.is_online ? (
                      <span className="text-emerald-400 font-medium">online</span>
                    ) : (
                      <span className="text-zono-muted">@{partner?.username || 'user'}</span>
                    )}
                  </div>
                </div>
              </Link>
            </div>

            {/* Header Right Actions */}
            <div className="flex items-center gap-1 sm:gap-2">
              <button
                type="button"
                onClick={() => setIsSearchingInChat(!isSearchingInChat)}
                className={`p-2 rounded-full transition-colors ${
                  isSearchingInChat ? 'bg-zono-card text-zono-neonPink' : 'text-zono-muted hover:text-white'
                }`}
                title="Search in conversation"
              >
                <Search className="w-4 h-4" />
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowMoreMenu(!showMoreMenu)}
                  className="p-2 rounded-full text-zono-muted hover:text-white hover:bg-zono-card transition-colors"
                  title="More options"
                >
                  <MoreVertical className="w-4 h-4" />
                </button>

                {showMoreMenu && (
                  <div className="absolute right-0 mt-1 w-48 rounded-2xl bg-zono-card/95 border border-zono-border shadow-2xl p-1.5 z-50 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        if (partner?.id) router.push(`/profile/${partner.id}`);
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl text-white hover:bg-zono-surface flex items-center gap-2"
                    >
                      <UserIcon className="w-3.5 h-3.5 text-zono-neonPink" />
                      <span>View Profile</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowMoreMenu(false);
                        setIsSearchingInChat(true);
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl text-white hover:bg-zono-surface flex items-center gap-2"
                    >
                      <Search className="w-3.5 h-3.5 text-zono-neonPink" />
                      <span>Search Messages</span>
                    </button>
                    {partner?.id && (
                      <button
                        type="button"
                        onClick={async () => {
                          setShowMoreMenu(false);
                          await blockUser(partner.id);
                        }}
                        className="w-full text-left px-3 py-2 rounded-xl text-red-400 hover:bg-red-500/10 flex items-center gap-2"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>{isPartnerBlocked ? 'Unblock Contact' : 'Block Contact'}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Inline Message Search Bar */}
          {isSearchingInChat && (
            <div className="p-2.5 px-4 bg-zono-surface border-b border-zono-border/40 flex items-center gap-2 z-10 animate-in slide-in-from-top-2">
              <Search className="w-3.5 h-3.5 text-zono-muted shrink-0" />
              <input
                type="text"
                value={chatSearchQuery}
                onChange={(e) => setChatSearchQuery(e.target.value)}
                placeholder="Search messages..."
                className="flex-1 bg-transparent text-xs text-white placeholder-zono-muted focus:outline-none"
                autoFocus
              />
              <button
                type="button"
                onClick={() => {
                  setChatSearchQuery('');
                  setIsSearchingInChat(false);
                }}
                className="p-1 text-zono-muted hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* 2. CHAT MESSAGE AREA (Natural Full-Screen Scrolling) */}
          <div className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-3 z-0">
            {/* End-to-End Privacy Notice */}
            <div className="flex justify-center my-2">
              <div className="px-3.5 py-1.5 rounded-full bg-zono-surface/60 border border-zono-border/40 text-[11px] text-zono-muted flex items-center gap-1.5 shadow-sm">
                <Shield className="w-3 h-3 text-zono-neonPink" />
                <span>Messages are private and protected with Row Level Security</span>
              </div>
            </div>

            {/* Message Stream */}
            {displayedMessages.map((msg) => {
              const isMine = msg.sender_id === currentUser?.id;
              const time = new Date(msg.created_at).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              });

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isMine ? 'items-end' : 'items-start'} group`}
                >
                  <div
                    className={`relative max-w-[85%] sm:max-w-[70%] rounded-2xl p-2.5 sm:p-3 shadow-md break-words ${
                      isMine
                        ? 'bg-gradient-to-r from-zono-royalViolet to-zono-deepPurple text-white rounded-tr-sm border border-zono-royalViolet/40'
                        : 'bg-zono-surface/90 text-zono-softWhite rounded-tl-sm border border-zono-border/70'
                    }`}
                  >
                    {/* Reply to reference snippet */}
                    {msg.reply_to_id && (
                      <div className="mb-1.5 p-1.5 px-2 rounded-lg bg-black/25 border-l-2 border-zono-neonPink text-[11px] opacity-80 truncate">
                        <span>Replied to a message</span>
                      </div>
                    )}

                    {/* Photo Attachment if present */}
                    {msg.attachments && msg.attachments.length > 0 && (
                      <div className="mb-2 space-y-1.5">
                        {msg.attachments.map((att: any, idx: number) => (
                          <div
                            key={idx}
                            onClick={() => setSelectedPhoto(att.file_url || att.url)}
                            className="rounded-xl overflow-hidden cursor-pointer max-h-72 max-w-sm hover:opacity-95 transition-opacity bg-black/20"
                          >
                            <img
                              src={att.file_url || att.url}
                              alt="Attachment"
                              className="w-full h-full object-cover"
                              loading="lazy"
                              decoding="async"
                            />
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Text Content */}
                    <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.content}</p>

                    {/* Timestamp & Status Checkmarks */}
                    <div className="flex items-center justify-end gap-1 mt-1 text-[10px] text-zono-muted/80 select-none">
                      <span>{time}</span>
                      {isMine && (
                        <span>
                          {msg.status === 'read' ? (
                            <CheckCheck className="w-3.5 h-3.5 text-zono-neonPink inline" />
                          ) : msg.status === 'delivered' ? (
                            <CheckCheck className="w-3.5 h-3.5 text-zono-muted inline" />
                          ) : (
                            <Check className="w-3 h-3 text-zono-muted inline" />
                          )}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Quick message reply button on hover */}
                  <div className="opacity-0 group-hover:opacity-100 transition-opacity mt-0.5 px-1">
                    <button
                      type="button"
                      onClick={() => setReplyingTo(msg)}
                      className="text-[10px] text-zono-muted hover:text-white flex items-center gap-1"
                    >
                      <Reply className="w-3 h-3" />
                      <span>Reply</span>
                    </button>
                  </div>
                </div>
              );
            })}

            {/* Partner Typing Indicator */}
            {partnerIsTyping && (
              <div className="flex items-center gap-2 p-2 px-3 rounded-2xl bg-zono-surface/70 w-fit text-xs text-zono-muted">
                <span>{partner?.display_name || 'Friend'} is typing</span>
                <span className="flex items-center gap-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-zono-neonPink animate-bounce [animation-delay:0s]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-zono-neonPink animate-bounce [animation-delay:0.2s]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-zono-neonPink animate-bounce [animation-delay:0.4s]" />
                </span>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* 3. STAGED PHOTO PREVIEW BANNER */}
          {stagedPhoto && (
            <div className="p-3 bg-zono-card border-t border-zono-border/60 flex items-center justify-between z-10 animate-in slide-in-from-bottom-2">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl overflow-hidden border border-zono-royalViolet/50 bg-black/40">
                  <img src={stagedPhoto.previewUrl} alt="Staged" className="w-full h-full object-cover" />
                </div>
                <div className="text-xs">
                  <span className="font-semibold text-white block truncate max-w-xs">{stagedPhoto.file.name}</span>
                  <span className="text-zono-muted text-[11px]">Ready to send (Press Enter or Send)</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (stagedPhoto?.previewUrl) URL.revokeObjectURL(stagedPhoto.previewUrl);
                  setStagedPhoto(null);
                }}
                className="p-1.5 rounded-full bg-zono-surface hover:bg-zono-card text-zono-muted hover:text-white"
                title="Cancel photo"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* 4. REPLY BANNER */}
          {replyingTo && (
            <div className="px-4 py-2 bg-zono-deepPurple/70 border-t border-zono-border/60 flex items-center justify-between text-xs text-zono-softWhite z-10">
              <div className="flex items-center gap-2 truncate">
                <Reply className="w-3.5 h-3.5 text-zono-neonPink shrink-0" />
                <span className="truncate">
                  Replying to: <span className="text-zono-muted italic">&ldquo;{replyingTo.content}&rdquo;</span>
                </span>
              </div>
              <button type="button" onClick={() => setReplyingTo(null)} className="p-1 text-zono-muted hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* 5. EMOJI DRAWER */}
          {showEmojiPicker && (
            <div className="px-4 py-2.5 bg-zono-surface border-t border-zono-border/60 flex items-center gap-2 overflow-x-auto z-10">
              {quickEmojis.map((emoji) => (
                <button
                  type="button"
                  key={emoji}
                  onClick={() => setInputMessage((prev) => prev + emoji)}
                  className="p-1.5 text-xl hover:scale-125 transition-transform"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}

          {/* 6. WHATSAPP-STYLE FIXED BOTTOM COMPOSER */}
          <form
            onSubmit={handleSendMessage}
            className="p-2 sm:p-3 px-3 sm:px-4 bg-zono-surface/95 backdrop-blur-md border-t border-zono-border/50 flex items-end gap-2 sm:gap-3 shrink-0 z-20 safe-bottom"
          >
            {/* Emoji toggle */}
            <button
              type="button"
              onClick={() => setShowEmojiPicker(!showEmojiPicker)}
              className="p-2.5 text-zono-muted hover:text-zono-neonPink transition-colors mb-0.5 rounded-full hover:bg-zono-card"
              title="Add Emoji"
            >
              <Smile className="w-5 h-5" />
            </button>

            {/* Hidden file input for photos */}
            <input
              type="file"
              ref={fileInputRef}
              onChange={handlePhotoSelect}
              accept="image/*"
              className="hidden"
            />

            {/* Attachment Button */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading || isPartnerBlocked}
              className="p-2.5 text-zono-muted hover:text-zono-neonPink transition-colors mb-0.5 rounded-full hover:bg-zono-card disabled:opacity-40"
              title="Attach Photo"
            >
              <Paperclip className="w-5 h-5" />
            </button>

            {/* Auto-expanding Multiline Textarea */}
            <div className="flex-1 min-w-0 bg-zono-card/90 rounded-2xl border border-zono-border/70 focus-within:border-zono-neonPink transition-colors px-3 py-1.5">
              <textarea
                ref={textareaRef}
                value={inputMessage}
                onChange={handleInputChange}
                onKeyDown={handleKeyDown}
                rows={1}
                disabled={isPartnerBlocked}
                placeholder={
                  isPartnerBlocked
                    ? 'You have blocked this contact'
                    : 'Type a message... (Enter to send)'
                }
                className="w-full bg-transparent text-sm text-zono-softWhite placeholder-zono-muted/70 focus:outline-none resize-none max-h-32 leading-relaxed"
              />
            </div>

            {/* Send Button */}
            <button
              type="submit"
              disabled={(!inputMessage.trim() && !stagedPhoto) || isPartnerBlocked || uploading}
              className="p-3 rounded-full neon-btn-primary text-white shadow-lg shadow-zono-neonPink/40 disabled:opacity-40 disabled:cursor-not-allowed hover:scale-105 transition-transform shrink-0 mb-0.5"
              title="Send Message"
            >
              {uploading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
            </button>
          </form>
        </div>
      ) : (
        // Desktop Empty State when no conversation is selected
        <div className="hidden md:flex flex-1 flex-col items-center justify-center p-8 text-center space-y-4 bg-[#0D0A18]">
          <div className="w-16 h-16 rounded-full bg-zono-card flex items-center justify-center text-zono-neonPink border border-zono-neonPink/30 heart-glow">
            <Heart className="w-8 h-8 fill-zono-neonPink/20" />
          </div>
          <h2 className="text-xl font-bold text-white">Select a chat or start a new one</h2>
          <p className="text-xs text-zono-muted max-w-sm">
            End-to-end private messaging on ZONO. Search for your people to begin.
          </p>
          <Link
            href="/search"
            className="neon-btn-primary px-6 py-2.5 rounded-full text-xs font-bold text-white inline-flex items-center gap-2 shadow-lg"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Search People</span>
          </Link>
        </div>
      )}

      {/* Full-Screen Image Lightbox Viewer Modal */}
      <ImageViewerModal
        isOpen={!!selectedPhoto}
        imageUrl={selectedPhoto || ''}
        caption="Shared Photo"
        onClose={() => setSelectedPhoto(null)}
      />
    </div>
  );
}
