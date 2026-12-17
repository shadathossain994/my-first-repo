# Flipbook Platform সেটআপ গাইড (একবার, ফ্রি)

Account system (সবাই account খুলে নিজের বই upload, public/private, share link)
চালু করতে শুধু এই একটা সেটআপ শাহাদাতকে করতে হবে। খরচ: **০ টাকা** (Supabase free tier)।

## ধাপ ১ — Supabase project তৈরি
1. https://supabase.com → **Start your project** → GitHub/Google দিয়ে sign up।
2. **New project** → নাম দিন `flipbook-platform`, একটা database password দিন
   (নিজের কাছে রাখুন), region: Singapore (সবচেয়ে কাছে) → Create।
3. Project তৈরি হতে ১–২ মিনিট লাগবে।

## ধাপ ২ — Database + Storage তৈরি
1. বাম পাশের মেনুতে **SQL Editor** → **New query**।
2. এই repo-র `supabase/schema.sql` ফাইলের পুরো লেখা copy করে paste করুন → **Run**।
   এতে `books` table, Row Level Security (private বই শুধু owner দেখবে),
   আর private `book-pages` storage bucket তৈরি হয়ে যাবে।

## ধাপ ৩ — Keys বসানো
1. **Project Settings → API** থেকে দুটো জিনিস copy করুন:
   - **Project URL** (যেমন `https://abcdefgh.supabase.co`)
   - **anon public** key
2. Muse-কে এই দুটো দিন, অথবা নিজে `supabase-config.js` ফাইলে বসান:
   ```js
   window.SUPABASE_URL = "https://abcdefgh.supabase.co";
   window.SUPABASE_ANON_KEY = "eyJ...";
   ```
   Anon key browser-এ থাকা নিরাপদ — private বই RLS দিয়ে আটকানো।
   **service_role key কখনোই দেবেন না / বসাবেন না।**
3. Push করলেই Vercel deploy হয়ে platform live।

## ধাপ ৪ — Google login (optional)
Email+password login এমনিতেই চলবে। Google login চাইলে:
**Authentication → Providers → Google** → Enable করে Google Cloud Console
থেকে OAuth client ID/secret বসাতে হবে। না করলেও সমস্যা নেই।

## ধাপ ৫ — Site URL ঠিক করা
**Authentication → URL Configuration**-এ Site URL দিন:
`https://computing-career-flipbook.vercel.app/platform.html`
আর Redirect URLs-এ একইটা যোগ করুন (email confirmation / Google login-এর জন্য)।

## কীভাবে কাজ করে
- যে কেউ `platform.html`-এ account খুলে PDF upload করতে পারবে।
- PDF-এর পৃষ্ঠা browser-এই ছবি হয়ে Storage-এ ওঠে — server খরচ নেই।
- প্রতিটা বই **public** (সবাই share link-এ পড়বে, বইয়ের তাকেও দেখাবে)
  অথবা **private** (শুধু owner login করে পড়বে) — dashboard থেকে toggle।
- Free tier সীমা: database 500 MB, storage 1 GB (প্রায় কয়েক হাজার পৃষ্ঠা)।
  বড় হলে পরে paid tier বা নিজের server-এ যাওয়া যাবে।
