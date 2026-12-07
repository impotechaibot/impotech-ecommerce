/**
 * StoreContext.jsx — সাইটের কেন্দ্রীয় ডেটা লেয়ার  [v2 — উন্নত সংস্করণ]
 * ------------------------------------------------------------
 * - Supabase কনফিগার থাকলে আসল ডেটাবেস থেকে পড়ে
 * - না থাকলে localdb (localStorage) ডেমো মোড
 * - কার্ট, উইশলিস্ট, কাস্টমার অ্যাকাউন্ট — সব এক জায়গায়
 * - অর্ডার Supabase-এ INSERT করবে SELECT ছাড়াই
 *
 * v2-তে যা ঠিক/উন্নত হয়েছে:
 *  ১. অ্যাডমিন আলাদা প্রজেক্ট হলে `window` ইভেন্ট পাবলিক সাইটে পৌঁছায় না,
 *     তাই প্রোডাক্ট/ক্যাটাগরি বদলালে সাইট আপডেট হতো না (শুধু site_settings হতো)।
 *     এখন products, categories, services, faqs, policies, site_settings —
 *     সব টেবিলে রিয়েলটাইম (প্রতি টেবিলে আলাদা চ্যানেল, একটা ফেল করলে
 *     বাকিগুলো চলে) + ট্যাবে ফিরে এলে অটো রিফ্রেশ।
 *  ২. রিফ্রেশে আর পুরো পেজ লোডিং-স্পিনারে যায় না (silent refresh)।
 *  ৩. রিফ্রেশ ফেল করলে ডেমো ডেটায় নামে না — আগের ভালো ডেটা থাকে।
 *  ৪. `sort_order` বা অন্য অর্ডার-কলাম টেবিলে না থাকলেও টেবিল লোড হয়
 *     (আগে এরর দিয়ে ডেমো ডেটায় নেমে যেত)।
 *  ৫. কার্ট/উইশলিস্ট প্রথম রেন্ডারেই লোড (নেটওয়ার্কের জন্য অপেক্ষা নেই) এবং
 *     অন্য ট্যাবে বদলালে সিঙ্ক হয়।
 *  ৬. পুরনো রেসপন্স নতুন ডেটা ওভাররাইট করে না (race condition ঠিক)।
 *  ৭. অর্ডার ফেল হলে বাংলা, বোধগম্য এরর বার্তা; ফোন নম্বর বাংলা অঙ্কে
 *     লিখলেও (০১৭…) অর্ডার খুঁজে পায়।
 *  ৮. context value memoized — অকারণে সব কম্পোনেন্ট রি-রেন্ডার হয় না।
 *  ৯. নতুন: `loadErrors` (কোন টেবিল লোড হয়নি), `refresh()` (silent রিলোড),
 *     `wishlistCount`। আগের সব ফিল্ড/ফাংশন আগের মতোই আছে।
 *
 * রিয়েলটাইম চালু করতে Supabase SQL Editor-এ (একবার) চালান:
 *   alter publication supabase_realtime add table
 *     products, categories, services, faqs, policies, site_settings;
 */

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
} from 'react';

import {
  supabase,
  isSupabaseConfigured,
} from '../lib/supabase.js';

import { localdb } from '../lib/localdb.js';
import { EVENTS, explainError } from '../lib/db.js';
import { toProduct, toCategory } from '../lib/normalize.js';
import * as cartLib from '../lib/cart.js';

const StoreContext = createContext(null);

const AUTH_KEY = 'impotech_customer_v1';

/** ট্যাবে ফিরে এলে এর চেয়ে পুরনো ডেটা হলে রিফ্রেশ করবে। */
const REFRESH_AFTER_MS = 30000;
/** রিয়েলটাইমে একসাথে অনেক ইভেন্ট এলে (বাল্ক সেভ) একবারই রিফ্রেশ। */
const REALTIME_DEBOUNCE_MS = 400;

/* ==========================================================
   ছোট হেল্পার
   ========================================================== */

const isRemote = () => Boolean(isSupabaseConfigured && supabase);

const asList = (v) => (Array.isArray(v) ? v : []);

const sameJson = (a, b) => {
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
};

/* ---------- কাস্টমার লগইন ডেটা ---------- */

function readAuth() {
  try {
    const raw = localStorage.getItem(AUTH_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/* ---------- কার্ট / উইশলিস্ট (নিরাপদ রিড) ---------- */

function readCart() {
  try {
    return [...asList(cartLib.getCart())];
  } catch {
    return [];
  }
}

function readWishlist() {
  try {
    return [...asList(cartLib.getWishlist())];
  } catch {
    return [];
  }
}

/* ---------- ফোন নম্বর (বাংলা অঙ্ক/স্পেস/হাইফেন সামলায়) ---------- */

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

const normalizePhone = (v) =>
  String(v ?? '')
    .trim()
    .replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)))
    .replace(/[\s\-()]/g, '');

/** যা লিখেছে + পরিষ্কার করা রূপ — দুটোর যেকোনোটা ম্যাচ করলেই চলবে। */
const phoneVariants = (v) =>
  [...new Set([String(v ?? '').trim(), normalizePhone(v)])].filter(Boolean);

/* ---------- Supabase এরর → বোধগম্য এরর অবজেক্ট ---------- */

function wrapError(label, error, overrides = {}) {
  console.error(`[store] ${label}:`, error);
  const message =
    overrides[String(error?.code || '')] || explainError(error);
  const err = new Error(message);
  err.code = error?.code;
  err.details = error?.details;
  err.hint = error?.hint;
  err.original = error;
  return err;
}

/* ---------- "যে কলাম নেই" ধরা + অর্ডার ছাড়াই পড়া ---------- */

const missingColumnOf = (err) => {
  const msg = String(err?.message || '');
  const m =
    msg.match(/the '(\w+)' column/i) || // PGRST204
    msg.match(/column "?(?:\w+\.)?(\w+)"? (?:of relation "?\w+"? )?does not exist/i); // 42703
  return m ? m[1] : null;
};

/**
 * সব কলাম পড়ে। `orders` = [[কলাম, ascending], …]।
 * কোনো অর্ডার-কলাম টেবিলে না থাকলে শুধু সেটা বাদ দিয়ে আবার চেষ্টা করে।
 */
async function selectOrdered(table, orders = []) {
  let ord = [...orders];
  for (let i = 0; i <= orders.length; i++) {
    let q = supabase.from(table).select('*');
    for (const [col, asc] of ord) q = q.order(col, { ascending: asc });
    const { data, error } = await q;
    if (!error) return asList(data);
    const col = missingColumnOf(error);
    if (!col || !ord.some(([c]) => c === col)) throw error;
    ord = ord.filter(([c]) => c !== col);
  }
  return [];
}

/* ==========================================================
   টেবিল কনফিগ — একটা জায়গায়, তাই যোগ/বদলানো সহজ
   ----------------------------------------------------------
   table    : Supabase টেবিলের নাম
   orders   : অর্ডারিং
   fallback : টেবিল না পাওয়া গেলে (প্রথম লোডে) ব্যবহৃত ডেটা
   shape    : রো-এর তালিকা → স্টেটের মান
   demo     : ডেমো মোডে সরাসরি মান (ঐচ্ছিক)
   ========================================================== */

const rowsToMap = (rows) => {
  const map = {};
  asList(rows).forEach((row) => {
    if (row && row.key != null) map[row.key] = row.value;
  });
  return map;
};

const TABLES = {
  products: {
    table: 'products',
    orders: [
      ['sort_order', true],
      ['created_at', false],
    ],
    fallback: () => localdb.listProducts(),
    // প্রোডাক্ট ক্যানোনিকাল শেপে (snake_case) — পাবলিক পেজ এটাই পড়ে
    shape: (rows) => asList(rows).map(toProduct).filter((p) => p.id),
  },
  categories: {
    table: 'categories',
    orders: [['sort_order', true]],
    fallback: () => localdb.listCategories(),
    shape: (rows) => asList(rows).map((x, i) => toCategory(x, i)),
  },
  services: {
    table: 'services',
    orders: [['sort_order', true]],
    fallback: () => localdb.listServices(),
    shape: asList,
  },
  faqs: {
    table: 'faqs',
    orders: [['sort_order', true]],
    fallback: () => localdb.listFaqs(),
    shape: asList,
  },
  policies: {
    table: 'policies',
    orders: [],
    fallback: () => localdb.listPolicies(),
    shape: asList,
  },
  settings: {
    table: 'site_settings',
    orders: [],
    fallback: () => [],
    shape: rowsToMap,
    demo: () => localdb.getAllSettings(),
  },
};

const TABLE_NAMES = Object.keys(TABLES);

const demoValue = (def) =>
  def.demo ? def.demo() || {} : def.shape(asList(def.fallback()));

const EMPTY = {
  products: [],
  categories: [],
  services: [],
  faqs: [],
  policies: [],
  settings: {},
};

/* ==========================================================
   Store Provider
   ========================================================== */

export function StoreProvider({ children }) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(EMPTY);
  const [loadErrors, setLoadErrors] = useState({});

  // কার্ট/উইশলিস্ট সাথে সাথে — নেটওয়ার্ক লোডের জন্য অপেক্ষা নেই
  const [cart, setCart] = useState(readCart);
  const [wishlist, setWishlist] = useState(readWishlist);

  const [customer, setCustomer] = useState(readAuth);

  const aliveRef = useRef(true);
  const seqRef = useRef({}); // টেবিল → সর্বশেষ রিকোয়েস্ট নম্বর
  const loadedRef = useRef({}); // টেবিল → একবার ভালোভাবে লোড হয়েছে কি না
  const lastLoadRef = useRef(0);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  /* ---------- স্টেট হেল্পার ---------- */

  const apply = useCallback((name, value) => {
    if (!aliveRef.current) return;
    setData((d) => ({ ...d, [name]: value }));
  }, []);

  const bump = useCallback((name) => {
    seqRef.current[name] = (seqRef.current[name] || 0) + 1;
    return seqRef.current[name];
  }, []);

  const markError = useCallback((name, message) => {
    if (!aliveRef.current) return;
    setLoadErrors((prev) => {
      if (message == null) {
        if (!(name in prev)) return prev;
        const { [name]: _removed, ...rest } = prev;
        return rest;
      }
      return prev[name] === message ? prev : { ...prev, [name]: message };
    });
  }, []);

  /* ---------- ডেটা লোড ---------- */

  /**
   * এক টেবিল আনে। ফেল করলে:
   *  - আগে ভালো ডেটা এলে সেটাই থাকে (ডেমোতে নামে না)
   *  - প্রথমবারেই ফেল করলে শুধু সেই টেবিলের ফলব্যাক
   */
  const loadTable = useCallback(
    async (name) => {
      const def = TABLES[name];
      if (!def) return;

      if (!isRemote()) {
        apply(name, demoValue(def));
        loadedRef.current[name] = true;
        return;
      }

      const seq = bump(name);
      try {
        const rows = await selectOrdered(def.table, def.orders);
        if (seqRef.current[name] !== seq) return; // আরও নতুন রিকোয়েস্ট আছে
        apply(name, def.shape(rows));
        loadedRef.current[name] = true;
        markError(name, null);
      } catch (err) {
        if (seqRef.current[name] !== seq) return;
        console.warn(`[store] ${name} লোড হয়নি:`, err?.message || err);
        markError(name, explainError(err));
        if (!loadedRef.current[name]) {
          try {
            apply(name, def.shape(asList(def.fallback())));
          } catch {
            /* ফলব্যাকও না থাকলে খালিই থাকুক */
          }
        }
      }
    },
    [apply, bump, markError]
  );

  /**
   * সব টেবিল একসাথে — প্রতিটা আলাদা, একটা ফেল করলে বাকিগুলো দেখায়।
   * silent = true হলে লোডিং-স্পিনার দেখায় না (ব্যাকগ্রাউন্ড রিফ্রেশ)।
   */
  const loadAll = useCallback(
    async ({ silent = false } = {}) => {
      lastLoadRef.current = Date.now();
      if (!silent && aliveRef.current) setLoading(true);
      await Promise.all(TABLE_NAMES.map((name) => loadTable(name)));
      lastLoadRef.current = Date.now();
      if (aliveRef.current) setLoading(false);
    },
    [loadTable]
  );

  const reload = useCallback(() => loadAll(), [loadAll]);
  const refresh = useCallback(() => loadAll({ silent: true }), [loadAll]);

  /* প্রথম লোড */
  useEffect(() => {
    loadAll();
  }, [loadAll]);

  /* ---------- একই ব্রাউজারে অ্যাডমিনের ইভেন্ট ---------- */

  useEffect(() => {
    const onProducts = (e) => {
      if (!Array.isArray(e.detail)) return;
      bump('products'); // চলমান পুরনো রিকোয়েস্ট বাতিল
      apply('products', e.detail.map(toProduct).filter((p) => p.id));
    };
    const onCategories = (e) => {
      if (!Array.isArray(e.detail)) return;
      bump('categories');
      apply(
        'categories',
        e.detail.map((c, i) => toCategory(c, i))
      );
    };
    const onSite = () => {
      loadTable('settings');
    };

    window.addEventListener(EVENTS.products, onProducts);
    window.addEventListener(EVENTS.categories, onCategories);
    window.addEventListener(EVENTS.site, onSite);
    return () => {
      window.removeEventListener(EVENTS.products, onProducts);
      window.removeEventListener(EVENTS.categories, onCategories);
      window.removeEventListener(EVENTS.site, onSite);
    };
  }, [apply, bump, loadTable]);

  /* ---------- রিয়েলটাইম: আলাদা অ্যাডমিন প্রজেক্ট থেকে আসা বদল ---------- */

  useEffect(() => {
    if (!isRemote()) return undefined;

    const timers = {};
    const channels = [];

    const schedule = (name) => {
      clearTimeout(timers[name]);
      timers[name] = setTimeout(() => loadTable(name), REALTIME_DEBOUNCE_MS);
    };

    // প্রতি টেবিলে আলাদা চ্যানেল — একটা টেবিল না থাকলে বাকিগুলো থামে না
    TABLE_NAMES.forEach((name) => {
      const channel = supabase
        .channel(`impotech-store-live-${name}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: TABLES[name].table },
          () => schedule(name)
        )
        .subscribe((status) => {
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            console.warn(`[store] ${name} রিয়েলটাইম চালু হয়নি (${status})`);
          }
        });
      channels.push(channel);
    });

    return () => {
      Object.values(timers).forEach(clearTimeout);
      channels.forEach((ch) => supabase.removeChannel(ch));
    };
  }, [loadTable]);

  /* ---------- রিয়েলটাইম বন্ধ থাকলেও: ট্যাবে ফিরে এলে রিফ্রেশ ---------- */

  useEffect(() => {
    if (!isRemote()) return undefined;

    const onBack = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastLoadRef.current < REFRESH_AFTER_MS) return;
      loadAll({ silent: true });
    };

    document.addEventListener('visibilitychange', onBack);
    window.addEventListener('focus', onBack);
    window.addEventListener('online', onBack);
    return () => {
      document.removeEventListener('visibilitychange', onBack);
      window.removeEventListener('focus', onBack);
      window.removeEventListener('online', onBack);
    };
  }, [loadAll]);

  /* ---------- অন্য ট্যাবে কার্ট/উইশলিস্ট/লগইন বদলালে সিঙ্ক ---------- */

  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === null || e.key === AUTH_KEY) {
        setCustomer(readAuth());
      }
      const nextCart = readCart();
      const nextWish = readWishlist();
      setCart((prev) => (sameJson(prev, nextCart) ? prev : nextCart));
      setWishlist((prev) => (sameJson(prev, nextWish) ? prev : nextWish));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  /* ---------- কার্ট ---------- */

  const addToCart = useCallback((product, qty = 1, variant = '') => {
    const next = cartLib.addToCart(product, qty, variant);
    setCart([...next]);
    return next;
  }, []);

  const updateQty = useCallback((key, qty) => {
    const next = cartLib.updateQty(key, qty);
    setCart([...next]);
  }, []);

  const removeFromCart = useCallback((key) => {
    const next = cartLib.removeFromCart(key);
    setCart([...next]);
  }, []);

  const clearCart = useCallback(() => {
    const next = cartLib.clearCart();
    setCart([...next]);
  }, []);

  /* ---------- উইশলিস্ট ---------- */

  const toggleWishlist = useCallback((product) => {
    const next = cartLib.toggleWishlist(product);
    setWishlist([...next]);
    return next;
  }, []);

  const removeFromWishlist = useCallback((id) => {
    const next = cartLib.removeFromWishlist(id);
    setWishlist([...next]);
  }, []);

  /* ---------- কাস্টমার অ্যাকাউন্ট ---------- */

  const login = useCallback((info) => {
    const rec = {
      name: info?.name || '',
      phone: info?.phone || '',
      email: info?.email || '',
      at: new Date().toISOString(),
    };

    try {
      localStorage.setItem(AUTH_KEY, JSON.stringify(rec));
    } catch (err) {
      // প্রাইভেট মোড/কোটা ভরা — সেশনে লগইন থাকবে, রিলোডে থাকবে না
      console.warn('[store] লগইন লোকাল স্টোরেজে রাখা যায়নি', err);
    }
    setCustomer(rec);

    return rec;
  }, []);

  const logout = useCallback(() => {
    try {
      localStorage.removeItem(AUTH_KEY);
    } catch {
      /* কিছু করার নেই */
    }
    setCustomer(null);
  }, []);

  /* ---------- অর্ডার ---------- */

  const placeOrder = useCallback(async (order) => {
    if (isRemote()) {
      // Supabase-এ শুধু INSERT করা হচ্ছে।
      // SELECT permission লাগবে না।
      const { error } = await supabase.from('orders').insert(order);

      if (error) {
        throw wrapError('অর্ডার জমা হয়নি', error, {
          '23505': 'এই অর্ডার আগেই জমা হয়েছে — "অর্ডার ট্র্যাক" থেকে দেখে নিন।',
          '42501':
            'অর্ডার জমা নেওয়ার অনুমতি নেই (RLS) — Supabase-এ orders টেবিলের INSERT পলিসি চালান।',
        });
      }

      // INSERT সফল হলে Checkout-কে order data ফেরত দেবে।
      return order;
    }

    // Demo mode
    return localdb.placeOrder(order);
  }, []);

  /* ---------- অর্ডার খোঁজা ---------- */

  const findOrder = useCallback(async (code, phone) => {
    if (isRemote()) {
      const cleanCode = String(code ?? '').trim();
      const phones = phoneVariants(phone);
      if (!cleanCode || !phones.length) return null;

      const { data: row, error } = await supabase
        .from('orders')
        .select('*')
        .eq('order_code', cleanCode)
        .in('customer_phone', phones)
        .limit(1)
        .maybeSingle();

      if (error) {
        throw wrapError('অর্ডার খোঁজা যায়নি', error);
      }

      return row || null;
    }

    return localdb.findOrder(code, phone);
  }, []);

  /* ---------- ফোন নম্বর দিয়ে অর্ডার লিস্ট ---------- */

  const listOrdersByPhone = useCallback(async (phone) => {
    if (isRemote()) {
      const phones = phoneVariants(phone);
      if (!phones.length) return [];

      const { data: rows, error } = await supabase
        .from('orders')
        .select('*')
        .in('customer_phone', phones)
        .order('created_at', { ascending: false });

      if (error) {
        throw wrapError('অর্ডার তালিকা লোড হয়নি', error);
      }

      return rows || [];
    }

    return localdb.listOrdersByPhone(phone);
  }, []);

  /* ---------- ডেরাইভড ডেটা ---------- */

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + Number(item.qty || 0), 0),
    [cart]
  );

  const cartSubtotal = useMemo(
    () =>
      cart.reduce(
        (sum, item) => sum + Number(item.price || 0) * Number(item.qty || 0),
        0
      ),
    [cart]
  );

  const wishlistCount = wishlist.length;

  /* ---------- Provider Value (memoized) ---------- */

  const value = useMemo(
    () => ({
      loading,
      loadErrors,

      products: data.products,
      categories: data.categories,
      services: data.services,
      faqs: data.faqs,
      policies: data.policies,
      settings: data.settings,

      cart,
      cartCount,
      cartSubtotal,

      wishlist,
      wishlistCount,
      customer,

      isSupabaseConfigured,

      reload,
      refresh,

      addToCart,
      updateQty,
      removeFromCart,
      clearCart,

      toggleWishlist,
      removeFromWishlist,

      login,
      logout,

      placeOrder,
      findOrder,
      listOrdersByPhone,
    }),
    [
      loading,
      loadErrors,
      data,
      cart,
      cartCount,
      cartSubtotal,
      wishlist,
      wishlistCount,
      customer,
      reload,
      refresh,
      addToCart,
      updateQty,
      removeFromCart,
      clearCart,
      toggleWishlist,
      removeFromWishlist,
      login,
      logout,
      placeOrder,
      findOrder,
      listOrdersByPhone,
    ]
  );

  return (
    <StoreContext.Provider value={value}>
      {children}
    </StoreContext.Provider>
  );
}

/* ---------- useStore Hook ---------- */

export function useStore() {
  const ctx = useContext(StoreContext);

  if (!ctx) {
    throw new Error('useStore must be used within StoreProvider');
  }

  return ctx;
}
