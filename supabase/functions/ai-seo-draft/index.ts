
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

    const userClient = createClient(url, anon, {
      global: {
        headers: {
          Authorization: req.headers.get("Authorization") || "",
        },
      },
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

    const name = String(input.name || "").slice(0, 180);
    const category = String(input.category || "").slice(0, 100);
    const details = String(input.details || "").slice(0, 2500);

    if (!name.trim()) {
      return reply({ error: "Product name is required" }, 400);
    }

    const prompt = `
তুমি বাংলাদেশের বাইক অ্যাক্সেসরিজ ই-কমার্স SEO বিশেষজ্ঞ।

পণ্যের দেওয়া তথ্যের বাইরে কোনো specification, warranty,
performance বা marketing claim বানাবে না।

বাংলা ও প্রাসঙ্গিক ইংরেজি keyword ব্যবহার করবে।

শুধুমাত্র valid JSON ফেরত দেবে। JSON structure:

{
  "seo_title": "60 characters maximum",
  "meta_description": "155 characters maximum",
  "focus_keywords": ["keyword1", "keyword2", "keyword3", "keyword4", "keyword5"],
  "product_description": "2-4 sentences"
}

Product: ${name}
Category: ${category}
Provided details: ${details}
`;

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
                "তুমি একজন নির্ভুল বাংলা SEO বিশেষজ্ঞ। শুধু valid JSON দেবে। কোনো অজানা তথ্য বা পণ্যের বৈশিষ্ট্য বানাবে না।",
            },
            {
              role: "user",
              content: prompt,
            },
          ],
          response_format: {
            type: "json_object",
          },
          temperature: 0.35,
          max_completion_tokens: 1500,
        }),
      },
    );

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      console.error("Groq SEO API error:", result);
      return reply(
        { error: result?.error?.message || "Groq SEO API request failed" },
        502,
      );
    }

    const output =
      result?.choices?.[0]?.message?.content || "{}";

    try {
      const draft = JSON.parse(output);
      return reply({ draft });
    } catch {
      console.error("Invalid SEO JSON:", output);
      return reply({ error: "AI returned invalid SEO JSON" }, 502);
    }
  } catch (error) {
    console.error("SEO Draft error:", error);
    return reply({ error: "SEO Draft request failed" }, 500);
  }
});
