import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!, anon = Deno.env.get("SUPABASE_ANON_KEY")!, service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const userClient = createClient(url, anon, { global: { headers: { Authorization: req.headers.get("Authorization") || "" } } });
  const { data: { user }, error } = await userClient.auth.getUser();
  if (error || !user) return reply({ error: "Unauthorized" }, 401);
  const adminClient = createClient(url, service);
  const { data: admin } = await adminClient.from("admin_users").select("role").eq("id", user.id).maybeSingle();
  if (!admin || !["admin", "owner"].includes(admin.role)) return reply({ error: "Forbidden" }, 403);
  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) return reply({ error: "GEMINI_API_KEY secret is not configured" }, 503);
  const input = await req.json().catch(() => ({}));
  const name = String(input.name || "").slice(0, 180), category = String(input.category || "").slice(0, 100), details = String(input.details || "").slice(0, 2500);
  if (!name) return reply({ error: "Product name is required" }, 400);
  const prompt = `তুমি বাংলাদেশি বাইক অ্যাক্সেসরিজ ই-কমার্স SEO বিশেষজ্ঞ। পণ্যের তথ্যের বাইরে কোনো specification/claim বানাবে না। বাংলা ও প্রাসঙ্গিক ইংরেজি keyword ব্যবহার করে JSON ফেরত দাও: {seo_title (60 characters max), meta_description (155 characters max), focus_keywords (array of 5), product_description (2-4 sentences)}. Product: ${name}. Category: ${category}. Provided details: ${details}`;
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${key}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: "application/json", temperature: 0.35 } }) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) return reply({ error: result }, 502);
  const output = result?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
  try { return reply({ draft: JSON.parse(output) }); } catch { return reply({ draft_text: output }); }
});
