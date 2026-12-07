export type OfficialEmailTemplateId =
  | 'welcome'
  | 'new_version'
  | 'explore_universe'
  | 'new_feature'
  | 'email_verification_reminder'
  | 'security_notice'
  | 'maintenance'
  | 'general_announcement'
  | 'personalized'
  | 'thank_you'
  | 'account_update'
  | 'feedback';

export interface OfficialEmailTemplate {
  id: OfficialEmailTemplateId;
  name: string;
  category: 'transactional_reminder' | 'announcement' | 'security' | 'engagement';
  subject: string;
  bodyHtml: string;
  ctaText: string;
  ctaPath: string;
  isPromotional: boolean;
}

export const OFFICIAL_EMAIL_TEMPLATES: OfficialEmailTemplate[] = [
  {
    id: 'welcome',
    name: '1. Welcome to ZONO',
    category: 'engagement',
    subject: 'Welcome to ZONO — Your Little World for Two ♡',
    bodyHtml: `<p>Hi {{first_name}},</p>
<p>Welcome to ZONO! ♡</p>
<p>We&apos;re so happy to have you here.</p>
<p>ZONO is your little world for meaningful conversations, beautiful connections and unforgettable moments with someone special.</p>
<p><strong>Discover everything waiting for you:</strong></p>
<p><strong>Our Universe</strong><br/>Create your own special space together and make beautiful memories.</p>
<p><strong>Private Conversations</strong><br/>Stay connected with the person who matters most.</p>
<p><strong>Voice &amp; Video Calls</strong><br/>Feel closer, even when you&apos;re miles apart.</p>
<p><strong>Beautiful Chat Themes</strong><br/>Personalize your conversations with beautiful romantic themes.</p>
<p><strong>Chat Lock</strong><br/>Add an extra layer of privacy to your conversations.</p>
<p><strong>Instant Messaging</strong><br/>Share your thoughts, feelings and everyday moments in real time.</p>
<p>Your little world is waiting for you.</p>`,
    ctaText: 'Explore ZONO',
    ctaPath: '/dashboard',
    isPromotional: true,
  },
  {
    id: 'new_version',
    name: '2. New Version Available',
    category: 'announcement',
    subject: 'A Beautiful New ZONO Experience Is Waiting for You ♡',
    bodyHtml: `<p>Hi {{first_name}},</p>
<p>We&apos;ve been working on something special for you.</p>
<p>ZONO has received a beautiful new update with improvements designed to make your experience even better.</p>
<p>Explore the latest features, discover Our Universe and enjoy your little world together.</p>
<p>We hope you love the new ZONO experience.</p>
<p>Thank you for being part of our journey.</p>`,
    ctaText: "Explore What's New",
    ctaPath: '/dashboard',
    isPromotional: true,
  },
  {
    id: 'explore_universe',
    name: '3. Explore Our Universe',
    category: 'announcement',
    subject: 'Discover Our Universe — Just You Two ♡',
    bodyHtml: `<p>Hi {{first_name}},</p>
<p>Have you visited <strong>Our Universe</strong> on ZONO yet?</p>
<p>Connect with your partner to unlock shared Memories, Time Capsules, Daily Connection prompts, Feel You mood check-ins, Special Days countdowns, and a PIN-locked Secret Vault.</p>
<p>Everything stays strictly private between just the two of you.</p>`,
    ctaText: 'Open Our Universe',
    ctaPath: '/couple',
    isPromotional: true,
  },
  {
    id: 'new_feature',
    name: '4. New Feature Announcement',
    category: 'announcement',
    subject: 'Something New Just Arrived on ZONO ✨',
    bodyHtml: `<p>Hi {{first_name}},</p>
<p>We&apos;ve introduced thoughtful enhancements across ZONO to keep your conversations faster, more private, and closer than ever.</p>
<p>Open ZONO today to experience the refined Rosewood design, smooth voice &amp; video calling, and enhanced chat privacy.</p>`,
    ctaText: 'Try It Now',
    ctaPath: '/dashboard',
    isPromotional: true,
  },
  {
    id: 'email_verification_reminder',
    name: '5. Email Verification Reminder',
    category: 'transactional_reminder',
    subject: 'Verify Your Email to Protect Your ZONO Account ♡',
    bodyHtml: `<p>Hi {{first_name}},</p>
<p>Your little world on ZONO is waiting for you! ♡</p>
<p>Please verify your email address to keep your account up to date and enjoy the complete ZONO experience, including instant password recovery and security notifications.</p>`,
    ctaText: 'Verify Email',
    ctaPath: '/settings/account',
    isPromotional: false,
  },
  {
    id: 'security_notice',
    name: '6. Important Security Notice',
    category: 'security',
    subject: 'ZONO Security Notice — Keep Your Account Protected',
    bodyHtml: `<p>Hi {{first_name}},</p>
<p>Your privacy and account security are our highest priority at ZONO.</p>
<p>As a quick safety reminder: never share your password, email verification codes, or Chat Lock PIN with anyone. You can manage active lock settings and account recovery options anytime inside Settings.</p>`,
    ctaText: 'Review Security Settings',
    ctaPath: '/settings/privacy',
    isPromotional: false,
  },
  {
    id: 'maintenance',
    name: '7. Scheduled Maintenance',
    category: 'security',
    subject: 'Scheduled ZONO Maintenance Notice',
    bodyHtml: `<p>Hi {{first_name}},</p>
<p>We will be performing a brief scheduled maintenance upgrade to keep ZONO fast, reliable, and secure.</p>
<p>During this short window, message delivery may pause momentarily and resume automatically as soon as the update finishes. Your conversations and data remain completely safe.</p>`,
    ctaText: 'Open ZONO',
    ctaPath: '/dashboard',
    isPromotional: false,
  },
  {
    id: 'general_announcement',
    name: '8. General Announcement',
    category: 'announcement',
    subject: 'An Official Update from Team ZONO ♡',
    bodyHtml: `<p>Hi {{first_name}},</p>
<p>We wanted to share an important update with everyone in the ZONO community.</p>
<p>Thank you for trusting ZONO as your private space for meaningful connection.</p>`,
    ctaText: 'Visit ZONO',
    ctaPath: '/dashboard',
    isPromotional: true,
  },
  {
    id: 'personalized',
    name: '9. Personalized User Message',
    category: 'engagement',
    subject: 'A Personal Note from Team ZONO ♡',
    bodyHtml: `<p>Hi {{first_name}},</p>
<p>Thank you for being a valued part of ZONO. We&apos;re reaching out personally to make sure your experience is smooth and enjoyable.</p>
<p>Feel free to open ZONO anytime to connect with your special person.</p>`,
    ctaText: 'Open ZONO',
    ctaPath: '/dashboard',
    isPromotional: false,
  },
  {
    id: 'thank_you',
    name: '10. Thank You for Using ZONO',
    category: 'engagement',
    subject: 'Thank You for Being Part of ZONO ♡',
    bodyHtml: `<p>Hi {{first_name}},</p>
<p>Every conversation and shared moment makes ZONO meaningful. Thank you for choosing ZONO as your private world for two.</p>
<p>We&apos;re grateful to have you with us and excited for everything ahead.</p>`,
    ctaText: 'Continue to ZONO',
    ctaPath: '/dashboard',
    isPromotional: true,
  },
  {
    id: 'account_update',
    name: '11. Important Account Update',
    category: 'security',
    subject: 'Important Information About Your ZONO Account',
    bodyHtml: `<p>Hi {{first_name}},</p>
<p>There is an important update regarding your ZONO account settings or recovery preferences.</p>
<p>Please sign in to review your account details and keep your recovery information current.</p>`,
    ctaText: 'View Account Settings',
    ctaPath: '/settings/account',
    isPromotional: false,
  },
  {
    id: 'feedback',
    name: '12. ZONO Experience Feedback',
    category: 'engagement',
    subject: 'How Has Your ZONO Experience Been? ♡',
    bodyHtml: `<p>Hi {{first_name}},</p>
<p>We&apos;re continually refining ZONO to feel warmer, faster, and more thoughtful for couples.</p>
<p>We hope you&apos;re loving the new Rosewood experience, Our Universe, and real-time voice &amp; video calls.</p>`,
    ctaText: 'Open ZONO',
    ctaPath: '/dashboard',
    isPromotional: true,
  },
];

export function sanitizeEmailHtml(rawHtml: string): string {
  let html = String(rawHtml || '').trim();
  // Strip dangerous container elements cleanly
  html = html.replace(/<\s*(script|style|iframe|object|embed|form|input|button|meta|link|base)[^>]*>[\s\S]*?<\/\s*\1\s*>/gi, '');
  html = html.replace(/<\s*(script|style|iframe|object|embed|form|input|meta|link|base)[^>]*\/?\s*>/gi, '');
  // Strip inline event handlers (on*) and javascript:/data:/vbscript: attributes
  html = html.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  html = html.replace(/(href|src)\s*=\s*(['"])\s*(javascript:|data:|vbscript:)[^'"]*\2/gi, '$1="#"');
  // Restrict tags to safe formatting subset
  const allowedTags = new Set(['p', 'br', 'strong', 'b', 'em', 'i', 'u', 'ul', 'ol', 'li', 'a', 'h1', 'h2', 'h3', 'blockquote', 'hr', 'div', 'span']);
  html = html.replace(/<\/?([a-z0-9-]+)([^>]*)>/gi, (full, tagName, attrs) => {
    const tag = String(tagName).toLowerCase();
    if (!allowedTags.has(tag)) return '';
    if (full.startsWith('</')) return `</${tag}>`;
    if (tag === 'a') {
      const hrefMatch = attrs.match(/href\s*=\s*(['"])(.*?)\1/i);
      const safeHref = validateSafeCtaUrl(hrefMatch ? hrefMatch[2] : '') || '#';
      return `<a href="${safeHref.replace(/"/g, '&quot;')}" style="color:#8E2C4D;font-weight:600;text-decoration:underline;">`;
    }
    return `<${tag}>`;
  });
  return html;
}

export function validateSafeCtaUrl(rawUrl?: string | null, siteUrl = 'https://zono-eight.vercel.app'): string | null {
  const val = String(rawUrl || '').trim();
  if (!val) return null;
  if (val.startsWith('/')) {
    if (val.startsWith('//')) return null;
    return `${siteUrl.replace(/\/+$/, '')}${val}`;
  }
  try {
    const parsed = new URL(val);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function applyTemplateTokens(text: string, vars: { firstName?: string; fullName?: string }): string {
  const first = (vars.firstName || vars.fullName || 'there').trim().split(/\s+/)[0] || 'there';
  const full = (vars.fullName || first).trim();
  return String(text || '')
    .replace(/\{\{\s*first_name\s*\}\}/gi, first)
    .replace(/\{\{\s*full_name\s*\}\}/gi, full);
}

export function htmlToPlainText(html: string): string {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|blockquote)>/gi, '\n\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
