import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const secret = Deno.env.get("ORDER_WEBHOOK_SECRET");
  if (!secret || req.headers.get("x-order-webhook-secret") !== secret) return new Response("Unauthorized", { status: 401 });
  const token = Deno.env.get("WHATSAPP_ACCESS_TOKEN");
  const phoneId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");
  const templateName = Deno.env.get("WHATSAPP_TEMPLATE_NAME") || "impotech_new_order";
  const templateLanguage = Deno.env.get("WHATSAPP_TEMPLATE_LANGUAGE") || "en_US";
  if (!token || !phoneId) return new Response("WhatsApp API secrets are not configured", { status: 503 });
  const adminClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: settingsRow } = await adminClient.from("site_settings").select("value").eq("key", "checkout").maybeSingle();
  const checkout = settingsRow?.value || {};
  if (checkout.whatsappNotificationsEnabled !== true) return Response.json({ ok: true, skipped: "disabled_in_admin" });
  const recipient = String(checkout.whatsappAdminNumber || Deno.env.get("WHATSAPP_ADMIN_NUMBER") || "").replace(/\D/g, "");
  if (!recipient) return new Response("Admin WhatsApp number is not configured", { status: 503 });
  const body = await req.json().catch(() => null);
  const order = body?.record || body?.order || body;
  if (!order?.order_code) return new Response("Invalid order payload", { status: 400 });
  const lines = Array.isArray(order.items) ? order.items.map((item: any) => `• ${item.name || 'পণ্য'} × ${item.qty || 1}`).join("\n") : "";
  const message = `নতুন অর্ডার — ${order.order_code}\nনাম: ${order.customer_name || '-'}\nফোন: ${order.customer_phone || '-'}\nঠিকানা: ${order.customer_address || '-'}\n${lines}\nসাবটোটাল: ৳${order.subtotal || 0}\nডেলিভারি: ৳${order.shipping || 0}\nমোট: ৳${order.total || 0}\nপেমেন্ট: ${order.payment_method || '-'}`;
  const response = await fetch(`https://graph.facebook.com/v27.0/${phoneId}/messages`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp", recipient_type: "individual", to: recipient, type: "template",
      template: { name: templateName, language: { code: templateLanguage }, components: [{ type: "body", parameters: [
        { type: "text", text: String(order.order_code || "-").slice(0, 100) },
        { type: "text", text: String(order.customer_name || "-").slice(0, 100) },
        { type: "text", text: String(order.customer_phone || "-").slice(0, 50) },
        { type: "text", text: String(order.customer_address || "-").slice(0, 200) },
        { type: "text", text: String(lines || "-").slice(0, 500) },
        { type: "text", text: `৳${order.total || 0}`.slice(0, 50) },
      ] }] },
    }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) return Response.json({ error: result }, { status: response.status });
  return Response.json({ ok: true, message_id: result?.messages?.[0]?.id || null });
});
