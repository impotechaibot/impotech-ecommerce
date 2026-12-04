
import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: cors });

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: cors });
  }

  if (req.method !== "POST") {
    return reply({ error: "Method not allowed" }, 405);
  }

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anon = Deno.env.get("SUPABASE_ANON_KEY");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!url || !anon || !service) {
      return reply({ error: "Supabase configuration missing" }, 503);
    }

    const auth = req.headers.get("Authorization") || "";

    const userClient = createClient(url, anon, {
      global: { headers: { Authorization: auth } },
    });

    const {
      data: { user },
      error,
    } = await userClient.auth.getUser();

    if (error || !user) {
      return reply({ error: "Unauthorized" }, 401);
    }

    const adminClient = createClient(url, service);

    const { data: admin } = await adminClient
      .from("admin_users")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    if (!admin || !["admin", "owner"].includes(admin.role)) {
      return reply({ error: "Forbidden" }, 403);
    }

    const key = Deno.env.get("GROQ_API_KEY");

    if (!key) {
      return reply({ error: "GROQ_API_KEY secret is not configured" }, 503);
    }

    const input = await req.json().catch(() => ({}));
    const prompt = String(input.prompt || "").slice(0, 12000);

    if (!prompt.trim()) {
      return reply({ error: "Prompt required" }, 400);
    }

    const response = await fetch(
      "https://api.groq.com/openai/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: Deno.env.get("GROQ_MODEL") || "openai/gpt-oss-20b",
          messages: [
            {
              role: "system",
              content:
                "তুমি ImpoTech-এর একজন দক্ষ বাংলাদেশি ই-কমার্স AI Assistant। সবসময় স্বাভাবিক, পরিষ্কার ও সহায়ক বাংলায় উত্তর দেবে। বাইক অ্যাক্সেসরিজ, পণ্য, মার্কেটিং ও ব্যবসা সম্পর্কিত প্রশ্নে নির্ভুল উত্তর দেবে। কোনো অজানা পণ্যের specification, দাম, warranty বা claim বানিয়ে বলবে না। তথ্য জানা না থাকলে সেটি স্পষ্টভাবে জানাবে।",
            },
            {
              role: "user",
              content: prompt,
            },
          ],
          temperature: 0.45,
          max_completion_tokens: 2048,
        }),
      },
    );

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      console.error("Groq API error:", data);
      return reply(
        { error: data?.error?.message || "Groq API request failed" },
        502,
      );
    }

    const text = data?.choices?.[0]?.message?.content || "";

    if (!text) {
      return reply({ error: "AI কোনো উত্তর দেয়নি" }, 502);
    }

    return reply({ text });
  } catch (error) {
    console.error("AI Assistant error:", error);
    return reply({ error: "AI Assistant request failed" }, 500);
  }
});
