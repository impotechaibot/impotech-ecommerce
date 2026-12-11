/**
 * db.js — একটাই ডেটা লেয়ার (Supabase ⇄ localStorage)  [v2 — উন্নত সংস্করণ]
 * ------------------------------------------------------------
 * প্রোডাক্ট আপডেট/ডিলিট না হওয়ার সাধারণ কারণগুলো এখানে ঠিক করা হয়েছে:
 *
 *  ১. কলাম মিসিং: কোডে নতুন ফিল্ড (videos, video_autoplay…) আছে, কিন্তু
 *     Supabase টেবিলে নেই → আগে পুরো সেভ/লোড ফেল করত। এখন:
 *       • রিড: select('*') — কোনো কলাম না থাকলেও লোড হয়
 *       • রাইট: যে কলাম নেই সেটা বাদ দিয়ে নিজে থেকে আবার চেষ্টা করে এবং
 *         `warning` ফেরত দেয় (কোন ফিল্ড সেভ হয়নি জানা যায়)
 *  ২. RLS-এ ডিলিট/আপডেট চুপচাপ ব্যর্থ: Supabase এরর দেয় না, শুধু ০টা রো বদলায়।
 *     এখন ফলাফল যাচাই করে স্পষ্ট বাংলা বার্তা দেয়।
 *  ৩. বাসি/খালি লোকাল ক্যাশ দিয়ে ইভেন্ট emit করলে UI-তে প্রোডাক্ট উধাও হয়ে
 *     যেত। এখন রিমোটে লেখার পর সদ্য ফ্রেশ তালিকা নিয়ে emit করা হয়।
 *  ৪. বাল্ক সেভ ছোট ছোট ব্যাচে (বড় পেলোডে ফেল করত না)।
 *  ৫. সংস্করণ: ক্যাটাগরি/কুপন/রিভিউ ডিলিট রিমোটে যেত না — `{ prune: true }`
 *     দিলে এখন রিমোট থেকেও মোছে।
 *
 * প্রতিটা ফাংশন `{ ok, data, error, source, warning? }` ফেরত দেয়।
 */
import { supabase, isSupabaseConfigured } from './supabase.js';
import {
  toProduct,
  toRow,
  toCategory,
  toOrder,
  normalizeVideos,
} from './normalize.js';

/* ==========================================================
   ইভেন্ট + লোকাল স্টোরেজ
   ========================================================== */

export const EVENTS = {
  products: 'impotech-products-change',
  categories: 'impotech-categories-change',
  orders: 'impotech-orders-change',
  coupons: 'impotech-coupons-change',
  reviews: 'impotech-reviews-change',
  site: 'impotech-site-change',
};

export const KEYS = {
  products: 'impotech_products',
  categories: 'impotech_categories',
  orders: 'impotech_orders',
  coupons: 'impotech_coupons',
  reviews: 'impotech_reviews',
  site: 'impotech_site',
};

export const isRemote = () => Boolean(isSupabaseConfigured && supabase);

const emit = (name, detail) => {
  try {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  } catch {
    /* SSR / non-browser — কিছু করার নেই */
  }
};

export const readLocal = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
};

/** true = লেখা সত্যিই জমেছে (কোটা ভরে গেলে false)। */
export const writeLocal = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (err) {
    console.warn(`[db] ${key} লোকাল স্টোরেজে লেখা যায়নি`, err);
    return false;
  }
};

/* ==========================================================
   রেজাল্ট + এরর হেল্পার
   ========================================================== */

const STORAGE_FULL = 'ব্রাউজার স্টোরেজ পূর্ণ — ছবি/ভিডিওর সাইজ কমান';

const ok = (data, source, extra = {}) => ({
  ok: true,
  data,
  error: null,
  source,
  ...extra,
});

const fail = (error, source = 'local') => ({
  ok: false,
  data: null,
  error: error?.message || String(error || 'অজানা ত্রুটি'),
  source,
});

const asList = (v) => (Array.isArray(v) ? v : []);

/** Supabase এরর থেকে "যে কলাম নেই" তার নাম বের করে (না থাকলে null)। */
const missingColumnOf = (err) => {
  const msg = String(err?.message || '');
  const m =
    msg.match(/the '(\w+)' column/i) || // PGRST204
    msg.match(/column "?(?:\w+\.)?(\w+)"? (?:of relation "?\w+"? )?does not exist/i); // 42703
  return m ? m[1] : null;
};

/** Supabase এরর → বাংলা, বোধগম্য বার্তা। */
export const explainError = (err) => {
  const msg = String(err?.message || err || '');
  const code = String(err?.code || '');

  if (/Failed to fetch|NetworkError|Load failed/i.test(msg))
    return 'নেটওয়ার্ক সমস্যা — ইন্টারনেট চেক করে আবার চেষ্টা করুন।';
  if (code === '42P01' || /relation .* does not exist/i.test(msg))
    return 'ডেটাবেস টেবিল পাওয়া যায়নি — Supabase-এ supabase/schema.sql চালান।';

  const col = missingColumnOf(err);
  if (col)
    return (
      `ডেটাবেসে '${col}' কলাম নেই — supabase/schema.sql চালান, তারপর SQL Editor-এ ` +
      `এটা চালান: NOTIFY pgrst, 'reload schema';`
    );

  if (code === '42501' || /row-level security|permission denied/i.test(msg))
    return 'অনুমতি নেই (RLS) — Supabase-এ supabase/schema.sql-এর পলিসি চালান।';
  if (code === '23505' || /duplicate key/i.test(msg))
    return 'এই আইডি/স্লাগ আগেই আছে — অন্য নাম দিন।';
  if (code === '23502' || /null value in column/i.test(msg))
    return `আবশ্যক ঘর ফাঁকা আছে${err?.column ? ` (${err.column})` : ''} — পূরণ করে আবার চেষ্টা করুন।`;
  if (code === '22P02' || /invalid input syntax/i.test(msg))
    return 'কোনো ঘরে ভুল ফরম্যাটের মান আছে (যেমন সংখ্যার জায়গায় লেখা)।';
  if (/JWT|apikey|Invalid API key/i.test(msg))
    return 'Supabase key ভুল — Vercel-এ VITE_SUPABASE_URL / ANON_KEY ঠিক করুন।';
  if (/Bucket not found/i.test(msg))
    return 'Storage bucket নেই — Supabase-এ supabase/storage.sql চালান।';
  if (/exceeded the maximum allowed size|Payload too large/i.test(msg))
    return 'ফাইল সাইজ Supabase-এর সীমার বেশি — ছোট ভিডিও দিন বা সীমা বাড়ান।';
  return msg || 'অজানা ত্রুটি';
};

/** বাদ পড়া কলামের তালিকা থেকে `{ warning }` বানায়। */
const warnFor = (cols) => {
  const list = [...new Set(cols)];
  return list.length
    ? {
        warning:
          `ডেটাবেসে এই কলাম নেই, তাই এগুলো সেভ হয়নি: ${list.join(', ')} — ` +
          `supabase/schema.sql চালান।`,
      }
    : {};
};

/* ==========================================================
   Supabase কোর হেল্পার
   ========================================================== */

const omit = (obj, key) => {
  const { [key]: _removed, ...rest } = obj;
  return rest;
};

const chunk = (arr, size) => {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
};

/**
 * সব কলাম পড়ে। `orders` = [[কলাম, ascending], …]; কোনো অর্ডার-কলাম
 * টেবিলে না থাকলে শুধু সেটা বাদ দিয়ে আবার চেষ্টা করে।
 */
const selectAll = async (table, orders = []) => {
  let ord = [...orders];
  for (let i = 0; i <= orders.length; i++) {
    let q = supabase.from(table).select('*');
    for (const [col, asc] of ord) q = q.order(col, { ascending: asc });
    const { data, error } = await q;
    if (!error) return data || [];
    const col = missingColumnOf(error);
    if (!col || !ord.some(([c]) => c === col)) throw error;
    ord = ord.filter(([c]) => c !== col);
  }
  return [];
};

/**
 * upsert — যে কলাম টেবিলে নেই সেটা বাদ দিয়ে নিজে থেকে আবার চেষ্টা করে।
 * @returns {{ data, dropped: string[] }}
 */
const upsertRetry = async (table, payload, onConflict, { returning = false } = {}) => {
  const dropped = [];
  let body = payload;

  for (let attempt = 0; attempt < 12; attempt++) {
    let req = supabase.from(table).upsert(body, { onConflict });
    if (returning) req = req.select().maybeSingle();
    const { data, error } = await req;
    if (!error) return { data, dropped };

    const col = missingColumnOf(error);
    const rows = Array.isArray(body) ? body : [body];
    if (!col || col === onConflict || !rows.some((r) => col in r)) throw error;

    dropped.push(col);
    body = Array.isArray(body) ? body.map((r) => omit(r, col)) : omit(body, col);
  }
  throw new Error('অনেকগুলো কলাম ডেটাবেসে নেই — supabase/schema.sql চালান।');
};

/**
 * বিদ্যমান প্রোডাক্ট UPDATE করে।
 * কোনো ঐচ্ছিক কলাম ডেটাবেসে না থাকলে শুধু সেই কলাম বাদ দিয়ে retry করে।
 * SELECT-এ আপডেট হওয়া row না এলে নীরবে success দেখায় না।
 */
const updateProductRetry = async (id, payload) => {
  const dropped = [];
  let body = payload;

  for (let attempt = 0; attempt < 12; attempt++) {
    const { data, error } = await supabase
      .from('products')
      .update(body)
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (!error) {
      if (!data) {
        const { data: existing, error: readError } = await supabase
          .from('products')
          .select('id, stock')
          .eq('id', id)
          .maybeSingle();

        if (readError) throw readError;
        if (!existing) throw new Error('প্রোডাক্টটি ডেটাবেসে পাওয়া যায়নি।');
        throw new Error(
          'প্রোডাক্ট আপডেট হয়নি। Supabase-এর products টেবিলের UPDATE RLS policy যাচাই করুন।'
        );
      }
      return { data, dropped };
    }

    const col = missingColumnOf(error);
    if (!col || !(col in body)) throw error;

    dropped.push(col);
    body = omit(body, col);
  }

  throw new Error('অনেকগুলো কলাম ডেটাবেসে নেই — supabase/schema.sql যাচাই করুন।');
};

/** তালিকা-টাইপ টেবিল পড়ার সাধারণ ফাংশন (রিমোট → ক্যাশ, ব্যর্থ হলে লোকাল)। */
const fetchList = async ({ table, key, map = (x) => x, keep = () => true, orders = [] }) => {
  const shape = (rows) => asList(rows).map((r, i) => map(r, i)).filter(keep);

  if (isRemote()) {
    try {
      const list = shape(await selectAll(table, orders));
      writeLocal(key, list);
      return ok(list, 'supabase');
    } catch (err) {
      console.warn(`[db] ${table} রিমোট থেকে পড়া যায়নি`, err);
      return {
        ok: false,
        data: shape(readLocal(key, [])),
        error: explainError(err),
        source: 'local',
      };
    }
  }
  return ok(shape(readLocal(key, [])), 'local');
};

/**
 * তালিকা-টাইপ টেবিল সেভ (ক্যাটাগরি/কুপন/রিভিউ)।
 * prune: true দিলে তালিকায় নেই এমন রো রিমোট থেকেও মুছে যায়।
 */
const saveList = async ({ table, key, event, list, prepare = (x) => x, prune = false }) => {
  const clean = prepare(asList(list));
  const remote = isRemote();
  let dropped = [];

  if (remote) {
    try {
      if (clean.length) {
        ({ dropped } = await upsertRetry(table, clean, 'id'));
      }
      if (prune) {
        const { data, error } = await supabase.from(table).select('id');
        if (error) throw error;
        const keepIds = new Set(clean.map((r) => String(r.id)));
        const stale = asList(data)
          .map((r) => r.id)
          .filter((id) => !keepIds.has(String(id)));
        if (stale.length) {
          const { error: delErr } = await supabase.from(table).delete().in('id', stale);
          if (delErr) throw delErr;
        }
      }
    } catch (err) {
      return fail(explainError(err), 'supabase');
    }
  }

  const cached = writeLocal(key, clean);
  if (!cached && !remote) return fail(STORAGE_FULL);
  emit(event, clean);
  return ok(clean, remote ? 'supabase' : 'local', warnFor(dropped));
};

/* ==========================================================
   PRODUCTS
   ========================================================== */

const upsertById = (list, item) =>
  list.some((x) => x.id === item.id)
    ? list.map((x) => (x.id === item.id ? item : x))
    : [item, ...list];

/** সব প্রোডাক্ট — Supabase থাকলে সেখান থেকে, নাহলে লোকাল। */
export const fetchProducts = () =>
  fetchList({
    table: 'products',
    key: KEYS.products,
    map: toProduct,
    keep: (p) => p.id,
    orders: [
      ['sort_order', true],
      ['created_at', false],
    ],
  });

/** ফ্রেশ (বা ব্যর্থ হলে ক্যাশ করা) তালিকা — emit করার আগে ভিত্তি হিসেবে। */
const currentProducts = async () => asList((await fetchProducts()).data);

/** ক্যাটাগরির UUID/slug — দুটো ইনপুটকেই ডেটাবেসের আসল UUID-তে রূপান্তর করে। */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const categoryKey = (value) => String(value || '')
  .toLowerCase()
  .trim()
  .replace(/[^a-z0-9\u0980-\u09ff]+/g, '-')
  .replace(/^-+|-+$/g, '');

const resolveCategoryId = async (value) => {
  const input = String(value || '').trim();
  if (!input) return null;
  if (UUID_RE.test(input)) return input;

  const { data, error } = await supabase.from('categories').select('*');
  if (error) throw error;

  const wanted = categoryKey(input);
  const match = (data || []).find((category) => {
    const candidates = [
      category.id,
      category.slug,
      category.category_slug,
      category.handle,
      category.name,
      category.name_en,
      category.name_bn,
    ];
    return candidates.some((candidate) =>
      String(candidate || '').trim().toLowerCase() === input.toLowerCase() ||
      categoryKey(candidate) === wanted
    );
  });

  if (!match?.id || !UUID_RE.test(String(match.id))) {
    throw new Error(`ক্যাটাগরি "${input}"-এর UUID পাওয়া যায়নি। Supabase-এর categories টেবিলে ক্যাটাগরিটি আছে কি না এবং slug কলাম ঠিক আছে কি না যাচাই করুন।`);
  }
  return String(match.id);
};

/** এক প্রোডাক্ট সেভ (নতুন হলে insert, পুরনো হলে update)। */
export const saveProduct = async (product) => {
  const clean = toProduct(product);
  if (!clean.id) return fail('প্রোডাক্ট আইডি নেই');

  if (isRemote()) {
    try {
      clean.category_id = await resolveCategoryId(clean.category_id);
      const row = toRow(clean);

      // ID আগে থেকে থাকলে UPDATE, না থাকলে INSERT — existing row-এ
      // upsert-এর নীরব no-op যেন success হিসেবে গণ্য না হয়।
      const { data: existing, error: lookupError } = await supabase
        .from('products')
        .select('id')
        .eq('id', clean.id)
        .maybeSingle();

      if (lookupError) throw lookupError;

      let data;
      let dropped = [];

      if (existing) {
        ({ data, dropped } = await updateProductRetry(clean.id, row));
      } else {
        ({ data, dropped } = await upsertRetry('products', row, 'id', {
          returning: true,
        }));

        if (!data) {
          const { data: inserted, error: verifyInsertError } = await supabase
            .from('products')
            .select('*')
            .eq('id', clean.id)
            .maybeSingle();

          if (verifyInsertError) throw verifyInsertError;
          if (!inserted) {
            throw new Error(
              'নতুন প্রোডাক্ট ডেটাবেসে সেভ হয়নি। Supabase-এর INSERT RLS policy যাচাই করুন।'
            );
          }
          data = inserted;
        }
      }

      const saved = toProduct(data);

      // স্টকসহ গুরুত্বপূর্ণ মান ডেটাবেস থেকে আবার পড়ে নিশ্চিত করি।
      const { data: verified, error: verifyError } = await supabase
        .from('products')
        .select('id, stock, price, updated_at')
        .eq('id', clean.id)
        .maybeSingle();

      if (verifyError) throw verifyError;
      if (!verified) {
        throw new Error('সেভের পর প্রোডাক্টটি ডেটাবেসে পাওয়া যায়নি।');
      }
      if (Number(verified.stock) !== Number(clean.stock)) {
        throw new Error(
          `স্টক আপডেট যাচাই ব্যর্থ: পাঠানো স্টক ${clean.stock}, ডেটাবেসে আছে ${verified.stock}। UPDATE RLS policy যাচাই করুন।`
        );
      }

      // সদ্য ফ্রেশ তালিকা + এই প্রোডাক্ট → বাসি ক্যাশে UI ভাঙবে না
      const next = upsertById(await currentProducts(), saved);
      writeLocal(KEYS.products, next);
      emit(EVENTS.products, next);
      return ok(saved, 'supabase', warnFor(dropped));
    } catch (err) {
      return fail(explainError(err), 'supabase');
    }
  }

  const next = upsertById(asList(readLocal(KEYS.products, [])), clean);
  if (!writeLocal(KEYS.products, next)) return fail(STORAGE_FULL);
  emit(EVENTS.products, next);
  return ok(clean, 'local');
};

export const deleteProduct = async (id) => {
  if (!id) return fail('প্রোডাক্ট আইডি নেই');

  if (isRemote()) {
    try {
      const { data, error } = await supabase
        .from('products')
        .delete()
        .eq('id', id)
        .select('id');
      if (error) throw error;

      // ০টা রো মুছলে: আগেই নেই, নাকি RLS আটকে দিয়েছে? — যাচাই করি
      if (!asList(data).length) {
        const { data: still } = await supabase
          .from('products')
          .select('id')
          .eq('id', id)
          .maybeSingle();
        if (still) {
          return fail(
            'মুছতে পারেনি — Supabase-এ DELETE পলিসি (RLS) নেই। supabase/schema.sql চালান।',
            'supabase'
          );
        }
      }
      const next = (await currentProducts()).filter((p) => p.id !== id);
      writeLocal(KEYS.products, next);
      emit(EVENTS.products, next);
      return ok(next, 'supabase');
    } catch (err) {
      return fail(explainError(err), 'supabase');
    }
  }

  const next = asList(readLocal(KEYS.products, [])).filter((p) => p.id !== id);
  writeLocal(KEYS.products, next);
  emit(EVENTS.products, next);
  return ok(next, 'local');
};

/** পুরো তালিকা একবারে সেভ (রিসেট / বাল্ক ইমপোর্ট) — রিমোটে ৫০টা করে ব্যাচে। */
export const replaceProducts = async (list) => {
  const clean = asList(list).map(toProduct).filter((p) => p.id);
  const remote = isRemote();
  const dropped = [];

  if (remote) {
    try {
      for (const product of clean) {
        product.category_id = await resolveCategoryId(product.category_id);
      }
      for (const part of chunk(clean.map(toRow), 50)) {
        const res = await upsertRetry('products', part, 'id');
        dropped.push(...res.dropped);
      }
    } catch (err) {
      return fail(explainError(err), 'supabase');
    }
  }
  const cached = writeLocal(KEYS.products, clean);
  if (!cached && !remote) return fail('ব্রাউজার স্টোরেজ পূর্ণ');
  emit(EVENTS.products, clean);
  return ok(clean, remote ? 'supabase' : 'local', warnFor(dropped));
};

/* ==========================================================
   CATEGORIES
   ========================================================== */

export const fetchCategories = () =>
  fetchList({
    table: 'categories',
    key: KEYS.categories,
    map: (c, i) => toCategory(c, i),
    keep: (c) => c.id,
    orders: [['sort_order', true]],
  });

/** `{ prune: true }` দিলে তালিকায় নেই এমন ক্যাটাগরি রিমোট থেকেও মুছে যায়। */
export const saveCategories = (list, { prune = false } = {}) =>
  saveList({
    table: 'categories',
    key: KEYS.categories,
    event: EVENTS.categories,
    list,
    prune,
    prepare: (l) => l.map((c, i) => toCategory(c, i)).filter((c) => c.id),
  });

/* ==========================================================
   ORDERS
   ========================================================== */

export const fetchOrders = () =>
  fetchList({
    table: 'orders',
    key: KEYS.orders,
    map: toOrder,
    orders: [['created_at', false]],
  });

const currentOrders = async () => asList((await fetchOrders()).data);

export const updateOrderStatus = async (id, status) => {
  if (isRemote()) {
    try {
      const { data, error } = await supabase
        .from('orders')
        .update({ status })
        .eq('id', id)
        .select('id');
      if (error) throw error;
      if (!asList(data).length) {
        return fail(
          'স্ট্যাটাস বদলায়নি — অর্ডার পাওয়া যায়নি বা UPDATE পলিসি (RLS) নেই।',
          'supabase'
        );
      }
      const next = (await currentOrders()).map((o) =>
        o.id === id ? { ...o, status } : o
      );
      writeLocal(KEYS.orders, next);
      emit(EVENTS.orders, next);
      return ok(next, 'supabase');
    } catch (err) {
      return fail(explainError(err), 'supabase');
    }
  }

  const next = asList(readLocal(KEYS.orders, [])).map((o) =>
    o.id === id ? { ...o, status } : o
  );
  writeLocal(KEYS.orders, next);
  emit(EVENTS.orders, next);
  return ok(next, 'local');
};

export const deleteOrder = async (id) => {
  if (isRemote()) {
    try {
      const { data, error } = await supabase
        .from('orders')
        .delete()
        .eq('id', id)
        .select('id');
      if (error) throw error;
      if (!asList(data).length) {
        const { data: still } = await supabase
          .from('orders')
          .select('id')
          .eq('id', id)
          .maybeSingle();
        if (still) {
          return fail(
            'মুছতে পারেনি — Supabase-এ DELETE পলিসি (RLS) নেই।',
            'supabase'
          );
        }
      }
      const next = (await currentOrders()).filter((o) => o.id !== id);
      writeLocal(KEYS.orders, next);
      emit(EVENTS.orders, next);
      return ok(next, 'supabase');
    } catch (err) {
      return fail(explainError(err), 'supabase');
    }
  }

  const next = asList(readLocal(KEYS.orders, [])).filter((o) => o.id !== id);
  writeLocal(KEYS.orders, next);
  emit(EVENTS.orders, next);
  return ok(next, 'local');
};

/* ==========================================================
   COUPONS / REVIEWS (লোকাল-ফার্স্ট, রিমোট থাকলে সিঙ্ক)
   ========================================================== */

export const fetchCoupons = () =>
  fetchList({ table: 'coupons', key: KEYS.coupons });

export const saveCoupons = (list, { prune = false } = {}) =>
  saveList({
    table: 'coupons',
    key: KEYS.coupons,
    event: EVENTS.coupons,
    list,
    prune,
  });

export const fetchReviews = () =>
  fetchList({
    table: 'reviews',
    key: KEYS.reviews,
    orders: [['created_at', false]],
  });

export const saveReviews = (list, { prune = false } = {}) =>
  saveList({
    table: 'reviews',
    key: KEYS.reviews,
    event: EVENTS.reviews,
    list,
    prune,
  });

/* ==========================================================
   SITE SETTINGS
   ========================================================== */

export const SITE_TABLE = 'site_settings';
export const SITE_ROW_KEY = 'site';

export const fetchSiteSettings = async () => {
  if (isRemote()) {
    try {
      const { data, error } = await supabase
        .from(SITE_TABLE)
        .select('value')
        .eq('key', SITE_ROW_KEY)
        .maybeSingle();
      if (error) throw error;
      const value = data?.value;
      if (!value || typeof value !== 'object' || !Object.keys(value).length) {
        return ok(null, 'supabase');
      }
      writeLocal(KEYS.site, value);
      return ok(value, 'supabase');
    } catch (err) {
      return {
        ok: false,
        data: readLocal(KEYS.site, null),
        error: explainError(err),
        source: 'local',
      };
    }
  }
  return ok(readLocal(KEYS.site, null), 'local');
};

export const pushSiteSettings = async (config) => {
  if (isRemote()) {
    try {
      const { dropped } = await upsertRetry(
        SITE_TABLE,
        { key: SITE_ROW_KEY, value: config, updated_at: new Date().toISOString() },
        'key'
      );
      return ok(config, 'supabase', warnFor(dropped));
    } catch (err) {
      return fail(explainError(err), 'supabase');
    }
  }
  return ok(config, 'local');
};

/* ==========================================================
   MEDIA — ভিডিও/ছবি Supabase Storage-এ
   ========================================================== */

export const MEDIA_BUCKET = 'product-media';

/** Storage-এ আপলোড করা যায় কি না (কনফিগার + bucket)। */
export const canUploadMedia = () => isRemote();

/**
 * ফাইল আপলোড করে পাবলিক URL ফেরত দেয়।
 * @param {File} file
 * @param {{kind?:'video'|'image', folder?:string, onProgress?:(pct:number)=>void}} opts
 */
export const uploadMedia = async (file, opts = {}) => {
  const { kind = 'video', folder = 'products', onProgress } = opts;

  if (!file) return fail('ফাইল পাওয়া যায়নি');
  if (!isRemote()) {
    return fail(
      'Supabase কনফিগার নেই — ভিডিও আপলোড করা যাবে না। ' +
        'Vercel-এ VITE_SUPABASE_URL ও VITE_SUPABASE_ANON_KEY দিন, ' +
        'অথবা হোস্ট করা ভিডিওর লিঙ্ক পেস্ট করুন।'
    );
  }

  const ext = (String(file.name || '').split('.').pop() || '').toLowerCase();
  const safeExt = /^[a-z0-9]{2,5}$/.test(ext)
    ? ext
    : kind === 'video'
    ? 'mp4'
    : 'jpg';
  const base =
    String(file.name || 'file')
      .replace(/\.[^.]+$/, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'file';
  const path = `${folder}/${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}-${base}.${safeExt}`;

  try {
    onProgress?.(5);
    const { error } = await supabase.storage
      .from(MEDIA_BUCKET)
      .upload(path, file, {
        cacheControl: '31536000',
        upsert: false,
        contentType: file.type || undefined,
      });
    if (error) throw error;
    onProgress?.(90);

    const { data } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(path);
    if (!data?.publicUrl) throw new Error('পাবলিক URL পাওয়া যায়নি');
    onProgress?.(100);

    return ok({ url: data.publicUrl, path }, 'supabase');
  } catch (err) {
    return fail(explainError(err), 'supabase');
  }
};

/** Storage থেকে ফাইল মুছে ফেলে (প্রোডাক্ট ডিলিটে ব্যবহার)। */
export const removeMedia = async (url) => {
  if (!isRemote() || !url) return ok(null, 'local');
  const marker = `/object/public/${MEDIA_BUCKET}/`;
  const idx = String(url).indexOf(marker);
  if (idx < 0) return ok(null, 'local'); // বাইরের লিঙ্ক — ছোঁব না
  const path = decodeURIComponent(String(url).slice(idx + marker.length));
  try {
    const { error } = await supabase.storage.from(MEDIA_BUCKET).remove([path]);
    if (error) throw error;
    return ok(path, 'supabase');
  } catch (err) {
    return fail(explainError(err), 'supabase');
  }
};

/* ==========================================================
   হেল্পার
   ========================================================== */

/** ভিডিও লিস্ট নরমালাইজ (পুরনো `{url}` ফরম্যাটসহ)। */
export const cleanVideos = normalizeVideos;

/** ডেটা সোর্সের নাম — UI-তে ব্যাজ দেখানোর জন্য। */
export const dataSourceLabel = () =>
  isRemote() ? 'Supabase (লাইভ)' : 'লোকাল (ডেমো)';
