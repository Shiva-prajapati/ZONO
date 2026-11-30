# ZONO — Premium Private Messaging Web Application

> **"Your Space. Your People. Your Moments."**  
> *"A little world, just for two."*

ZONO is a production-ready, one-to-one private messaging and shared photo memories web application built with **Next.js 14**, **TypeScript**, **Tailwind CSS**, and **Supabase (PostgreSQL, Realtime, Storage, and Auth)**.

Designed with an ultra-premium aesthetic featuring midnight obsidian tones, deep purple layers, royal violet highlights, and neon pink glows matching the original visual reference design.

---

## 🎨 Brand Identity & Design Tokens

- **Midnight**: `#100D1D`
- **Deep Purple**: `#25143F`
- **Royal Violet**: `#8B2BE2`
- **Neon Pink**: `#F02C9B`
- **Soft White**: `#F4EAF5`

### Design System Highlights:
- **Custom ZONO Logo**: Stylized letter **Z** with angular geometric cuts and purple-to-pink gradient.
- **Glassmorphism Panels**: `backdrop-blur-xl` with soft glowing neon borders (`rgba(240, 44, 155, 0.35)`).
- **Romantic Hero Visual**: Atmospheric dusk moonlit scenery with floating animated neon heart ribbon.
- **Message Bubbles**: Vibrant purple-to-pink gradient for sent messages (`#8B2BE2` to `#F02C9B`) with sent/delivered/read status checkmarks (`✔✔`), and dark obsidian received message bubbles.
- **Full-Screen Lightbox**: High-resolution image previewer for photos in chats and memories.

---

## 🔐 Authentication & Security (Password-Based • No OTP)

- **Strict 10-Digit Indian Mobile Number (+91)**:
  - Country code `+91` displayed separately.
  - Accepts numeric digits only.
  - Maximum length of 10 digits; input prevents entering an 11th digit.
  - Rejects fewer than 10 digits on frontend and backend.
  - Normalized to `+91XXXXXXXXXX`.
  - Enforces mobile number uniqueness in the database.
- **Live Database Username Availability**:
  - Validates letters, numbers, and underscores.
  - Real-time debounced database query against `profiles` table.
  - Live availability indicators (Checking... / ✓ Available / ✗ Username is already taken).
- **Password Security**:
  - Minimum 8 characters.
  - Real-time password strength meter (Weak, Fair, Good, Strong).
  - Show/Hide password toggle on password and confirm password inputs.
  - Passwords hashed and managed securely via Supabase Auth.
- **Gender Selection**:
  - Options: `Male`, `Female`, `Non-binary`, `Other`, `Prefer not to say`.
  - Optional during signup and editable at any time in Edit Profile.
- **Password Recovery**:
  - Verified recovery email flow via Supabase Auth (`sendPasswordReset`).
  - No insecure unverified mobile number password resets.
- **Zero Mobile Number Exposure**:
  - Mobile numbers are private account credentials and are never exposed in search results, profile previews, or chat payloads.

---

## 🗺 Application Routes

| Route | Page | Description |
|---|---|---|
| `/` | **Landing Page** | Hero section, couples visual, Z logo, features, romantic banner, footer |
| `/register` | **Registration Page** | 10-digit mobile number, unique username check, password, gender, avatar upload |
| `/login` | **Login Page** | Phone + password login, remember me, forgot password link |
| `/forgot-password` | **Forgot Password** | Password recovery via verified recovery email |
| `/reset-password` | **Reset Password** | Set new secure password after opening recovery link |
| `/dashboard` | **Main Dashboard** | Welcome banner, recent conversations, search shortcut, moments preview, profile widget |
| `/search` | **Search People** | Live search by username for real registered users, respecting discoverability |
| `/profile/[id]` | **Profile Preview** | View public profile, Send Message button, block & report user options |
| `/chat` | **Private Chat** | Real-time one-to-one messaging, conversations list, search chats |
| `/chat/[id]` | **Direct Chat Room** | Direct chat room with photo sharing, emojis, read receipts, typing indicator |
| `/moments` | **Our Moments** | Private photo memory album, lightbox modal, favorite toggling, memory upload |
| `/profile` | **My Profile** | View profile, gender, phone (private), joined date, privacy settings snapshot |
| `/profile/edit` | **Edit Profile** | Change display name, unique username, gender, bio, and upload profile photo |
| `/settings` | **Settings Overview** | Hub for privacy, blocked users, account security, and logout |
| `/settings/privacy` | **Privacy Settings** | Discoverability toggle, hide online status, disable read receipts, private notifications |
| `/settings/blocked` | **Blocked Users** | List of blocked contacts with unblock actions |
| `/settings/account` | **Account Management** | Current session details, permanent account deletion modal |
| `/_not-found` | **Not Found** | Custom neon 404 error page with return to dashboard action |

---

## ⚙️ Supabase Configuration Guide

### 1. Create a Supabase Project
1. Log in to [Supabase](https://supabase.com) and click **New project**.
2. Give your project a name (e.g. `zono-app`) and set a strong database password.

### 2. Run Database Migrations
1. In your Supabase Dashboard, go to the **SQL Editor** tab on the left sidebar.
2. Open the file `supabase/schema.sql` from this repository.
3. Copy its entire content, paste it into the Supabase SQL Editor, and click **Run**.
4. The migration will create:
   - `profiles` table with unique username, normalized phone, gender, and recovery email
   - `conversations` table (one-to-one rooms)
   - `conversation_members` table
   - `messages` table with read status and reply references
   - `message_attachments` table
   - `moments` table for private photo albums
   - `user_blocks` & `user_reports` tables
   - `user_settings` & `device_sessions` tables
   - Row Level Security (RLS) policies on every table
   - `handle_new_user` trigger for automated profile creation upon signup
   - Supabase Realtime publication for `messages`, `conversations`, and `profiles`

### 3. Create Storage Buckets
In the Supabase Dashboard, go to **Storage -> New Bucket**:
1. `avatars` — Set to **Public bucket** (so user avatars are readable by authenticated clients).
2. `chat-attachments` — Set to **Private bucket** (images in chats are accessed via secure signed URLs).
3. `moments` — Set to **Private bucket** (moments photos are accessed via secure signed URLs).

### 4. Supabase Authentication Settings
In the Supabase Dashboard, go to **Authentication -> Providers -> Phone**:
- Enable **Phone** provider.
- In **Authentication -> URL Configuration**, set your site URL (e.g. `http://localhost:3000` or your Vercel domain).
- In **Authentication -> Email Templates / Phone Settings**, ensure email/phone confirmation is disabled if you want instant login upon password registration without waiting for confirmation.

### 5. Configure Environment Variables
Copy `.env.example` to `.env.local`:
```bash
cp .env.example .env.local
```
Fill in your credentials from **Supabase Dashboard -> Project Settings -> API**:
```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-publishable-key
```

---

## 🧪 Comprehensive Testing Checklist (All 18 Verifications)

To verify the complete user journey with two real accounts (e.g., Account A: `9876543210` / `@alex_99` and Account B: `9876543211` / `@sam_01`):

1. **Registration**: Open `/register`. Fill in Full Name, 10-digit mobile number, username, password, confirm password, gender, and optional photo. Tap **Complete Registration**.
2. **Ten-Digit Mobile Validation**: Try entering 9 digits; observe the form requires exactly 10 digits before submission.
3. **Rejection of an 11th Digit**: Type more than 10 digits; observe the input prevents entering an 11th digit.
4. **Duplicate Mobile Rejection**: Register an account with a mobile number. Try registering again with the same number; observe the real-time "Already registered" indicator and submission error.
5. **Unique Username Validation**: Type a taken username; observe the live database availability indicator showing "Username is already taken" and submission is blocked until a unique username is chosen.
6. **Password Login**: Log out and go to `/login`. Enter the 10-digit mobile number and password; observe successful login and redirect to `/dashboard`.
7. **Incorrect Password Rejection**: Enter the correct mobile number with an incorrect password; observe the security-preserving error message ("Invalid mobile number or password").
8. **Gender Saving**: Select gender during registration or in Edit Profile; observe it is saved in PostgreSQL `profiles.gender` and displayed on `/profile`.
9. **Profile Editing**: Go to `/profile/edit`. Update display name, bio, and gender; tap **Save Changes**. Verify the updated information appears on `/profile` and the dashboard.
10. **Real Username Search**: Go to `/search`. Search for the second real registered user's username; observe the real database result card with avatar, name, and username.
11. **Profile Preview**: Click on the user's search result to open `/profile/[id]`. View their bio, account joined date, and privacy badges.
12. **Conversation Creation**: Tap **Send Message** on the profile preview; observe the real conversation is created in the database and opens in `/chat/[id]`.
13. **Real-Time Messaging**: Open Account A in one browser window and Account B in an incognito window. Send messages in both directions; observe instant real-time delivery via Supabase Realtime without page refreshes!
14. **Photo Sharing**: Click the attachment/photo icon in the chat composer, select an image, and send it. Click the sent photo to open the high-res Lightbox modal.
15. **Message History After Refresh**: Refresh the browser page (`F5`); observe all previous messages persist in order from PostgreSQL.
16. **Privacy Settings**: Go to `/settings/privacy`. Toggle Discoverability, Online Status, and Read Receipts; observe instant saving to the database.
17. **Block Functionality**: Block a user from their profile or the chat menu. Go to `/settings/blocked` to see them listed, then tap **Unblock**.
18. **Logout & Relogin**: Tap **Logout** in the sidebar. Verify the session is terminated and you can log back in with your mobile number and password.

---

## 🚢 Deployment to Vercel

1. Push your repository to GitHub:
   ```bash
   git init
   git add .
   git commit -m "feat: complete production-ready ZONO private messaging web app"
   git branch -M main
   git remote add origin <your-github-repo-url>
   git push -u origin main
   ```
2. Log in to [Vercel](https://vercel.com) and click **Add New Project**.
3. Import your GitHub repository.
4. Under **Environment Variables**, add:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
5. Click **Deploy**. Vercel will build and deploy the Next.js application with global edge caching.
