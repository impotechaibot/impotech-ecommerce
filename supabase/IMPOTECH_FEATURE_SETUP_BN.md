# ImpoTech — নতুন ফিচার সেটআপ

## ১) ডেলিভারি এলাকা
Admin → ডেলিভারি ও Checkout → জেলা/শহরভিত্তিক ডেলিভারি চার্জ থেকে এলাকা, চার্জ ও চালু/বন্ধ সেট করুন। সেটিং `site_settings`-এর `checkout` JSON-এ সেভ হয়। পুরোনো `deliveryCharge` ও `outsideDeliveryCharge` fallback হিসেবে রাখা হয়েছে।

## ২) থিম ও Checkout
Admin → থিম-এর `theme.colors` টোকেন storefront-এর `ThemeLayer` CSS variables-এ প্রয়োগ হয়। Checkout প্যানেল, ইনপুট, বর্ডার, টেক্সট ও বাটন একই টোকেন ব্যবহার করে।

## ৩) Admin browser notification
Admin-এ Notification permission Allow করতে হবে। অ্যাডমিন ট্যাব খোলা থাকলে প্রতি ২৫ সেকেন্ডে অর্ডার পরীক্ষা করে নতুন অর্ডারের browser notification দেখায়। এটি এখনো পূর্ণ Web Push নয়: ব্রাউজার/অ্যাপ বন্ধ থাকলে notification নিশ্চিত নয়। অ্যাপ বন্ধ থাকলেও push পাঠাতে VAPID subscription store + push sender server সেটআপ প্রয়োজন।

## ৪) WhatsApp Cloud API — নিরাপদ সার্ভার সেটআপ
Admin → ডেলিভারি ও Checkout থেকে WhatsApp notification চালু করে `8801...` ফরম্যাটে অ্যাডমিন নম্বর দিন। কোনো WhatsApp access token বা phone number ID frontend `.env` / `VITE_` variable-এ রাখবেন না। `supabase/functions/whatsapp-order-notification/index.ts` Edge Function deploy করুন। Supabase Edge Function secrets-এ `ORDER_WEBHOOK_SECRET`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` সেট করুন। তারপর Supabase Dashboard → Database → Webhooks থেকে `public.orders`-এ INSERT webhook তৈরি করে Function URL-এ POST পাঠান এবং `x-order-webhook-secret` header যোগ করুন। Cloud API-তে আপনার ব্যবসার নম্বর/recipient অনুমোদিত থাকতে হবে। WhatsApp policy ও template/session rules প্রযোজ্য।

## ৫) AI SEO API key
AI provider key কখনো `VITE_GEMINI_API_KEY` হিসেবে production frontend-এ রাখা নিরাপদ নয়—এটি browser bundle-এ প্রকাশ পায়। AI SEO automation চালু করতে Supabase Edge Function-এর server-side secret (যেমন `GEMINI_API_KEY`) এবং Admin JWT/`admin_users` role validation-সহ endpoint ব্যবহার করতে হবে। API key সরাসরি `site_settings`-এ রাখা যাবে না, কারণ storefront-ও ওই সেটিং পড়ে। বর্তমান Admin-এ SEO/AI tools রয়েছে; API key নিরাপদভাবে server-এ configure না করা পর্যন্ত স্বয়ংক্রিয়ভাবে publish করবে না।

## ৬) Gmail OTP password reset
Admin → পাসওয়ার্ড ও নিরাপত্তা থেকে recovery code পাঠানো হয়। Supabase Authentication → Email Templates → Reset Password-এ OTP format `{{ .Token }}` ব্যবহার নিশ্চিত করুন; magic-link template থাকলে ছয় সংখ্যার কোড UI-তে কাজ করবে না। SMTP/Gmail provider ও redirect URL Supabase-এ ঠিকভাবে configure থাকতে হবে।

## ৭) রিভিউ
Admin-created sample reviews-কে UI-তে “নমুনা রিভিউ” হিসেবে চিহ্নিত করা হয়। বাস্তব ক্রেতার অভিজ্ঞতা বলে মিথ্যা রিভিউ প্রকাশ করা উচিত নয়। কেবল প্রকৃত customer feedback-কে verified/বাস্তব রিভিউ হিসেবে দেখান।


## ৮) Product SEO fields
প্রথমে `supabase/005_product_seo.sql` Supabase SQL Editor-এ একবার রান করুন। এতে products টেবিলে meta_title, meta_description ও seo_keywords যুক্ত হবে। Admin → Products → Product SEO থেকে AI draft তৈরি করে যাচাই করে সেভ করুন; storefront product detail পেজ এই metadata ব্যবহার করবে।

## ৯) AI SEO draft endpoint
`supabase/functions/ai-assistant/index.ts` এবং `supabase/functions/ai-seo-draft/index.ts` Admin JWT ও `admin_users` role যাচাই করে Gemini API ব্যবহার করে। `GEMINI_API_KEY` এবং প্রয়োজনীয় Supabase Edge Function secrets server-side configure করে function deploy করতে হবে। SEO endpoint draft ফেরত দেয়; Admin যাচাই করে Save করবে—AI-কে নিজে থেকে যাচাই ছাড়া publish করার অনুমতি দেওয়া হয়নি। Frontend থেকে API key পাঠাবেন না।


## Deploy commands
```bash
supabase secrets set GEMINI_API_KEY=YOUR_GEMINI_KEY
supabase secrets set WHATSAPP_ACCESS_TOKEN=YOUR_META_TOKEN WHATSAPP_PHONE_NUMBER_ID=YOUR_PHONE_NUMBER_ID ORDER_WEBHOOK_SECRET=YOUR_LONG_RANDOM_SECRET WHATSAPP_TEMPLATE_NAME=impotech_new_order WHATSAPP_TEMPLATE_LANGUAGE=en_US
supabase functions deploy ai-assistant
supabase functions deploy ai-seo-draft
supabase functions deploy whatsapp-order-notification
```
`SUPABASE_URL` এবং `SUPABASE_SERVICE_ROLE_KEY` Supabase runtime-এর injected environment variables; এগুলো frontend-এ দেবেন না। Secrets কখনো GitHub-এ commit করবেন না।
