/**
 * useProducts.js — Central Product Store + Supabase Realtime
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  EVENTS,
  fetchProducts,
  saveProduct,
  deleteProduct,
  replaceProducts,
  isRemote,
} from '../lib/db.js';
import { supabase } from '../lib/supabase.js';
import { toProduct, uniqueSlug } from '../lib/normalize.js';

export const PRODUCTS_KEY = 'impotech_products';
export const PRODUCTS_EVENT = EVENTS.products;

const createProductId = () => {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }

  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
};

const sortList = (list) =>
  [...list].sort((a, b) => {
    const so = Number(a.sort_order || 0) - Number(b.sort_order || 0);
    if (so !== 0) return so;
    return new Date(b.created_at || 0) - new Date(a.created_at || 0);
  });

export const useProducts = () => {
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);

  const [status, setStatus] = useState({
    source: isRemote() ? 'supabase' : 'local',
    error: null,
  });

  const load = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);

    try {
      const res = await fetchProducts();

      setList(sortList(res.data || []));
      setStatus({
        source: res.source,
        error: res.error || null,
      });

      return res;
    } catch (error) {
      const message = error?.message || 'প্রোডাক্ট লোড করা যায়নি';

      setStatus((current) => ({
        ...current,
        error: message,
      }));

      return {
        ok: false,
        data: [],
        error: message,
        source: isRemote() ? 'supabase' : 'local',
      };
    } finally {
      if (showLoading) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let alive = true;

    const initialLoad = async () => {
      const res = await fetchProducts();

      if (!alive) return;

      setList(sortList(res.data || []));
      setStatus({
        source: res.source,
        error: res.error || null,
      });

      setLoading(false);
    };

    initialLoad().catch((error) => {
      if (!alive) return;

      setStatus((current) => ({
        ...current,
        error: error?.message || 'প্রোডাক্ট লোড করা যায়নি',
      }));

      setLoading(false);
    });

    // Local product synchronization
    const sync = (e) => {
      if (Array.isArray(e.detail)) {
        setList(sortList(e.detail.map(toProduct)));
      }
    };

    // Other browser tabs synchronization
    const onStorage = (e) => {
      if (e.key === PRODUCTS_KEY) {
        load(false);
      }
    };

    window.addEventListener(PRODUCTS_EVENT, sync);
    window.addEventListener('storage', onStorage);

    // Supabase cross-device / cross-deployment synchronization
    let channel = null;

    if (isRemote() && supabase) {
      channel = supabase
        .channel('impotech-products-live-sync')
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'products',
          },
          () => {
            if (alive) {
              load(false);
            }
          }
        )
        .subscribe((subscriptionStatus) => {
          if (subscriptionStatus === 'CHANNEL_ERROR') {
            setStatus((current) => ({
              ...current,
              error: 'Product Realtime connection failed',
            }));
          }
        });
    }

    return () => {
      alive = false;

      window.removeEventListener(PRODUCTS_EVENT, sync);
      window.removeEventListener('storage', onStorage);

      if (channel && supabase) {
        supabase.removeChannel(channel);
      }
    };
  }, [load]);

  // Add product
  const add = useCallback(async (draft) => {
    const base = draft.slug || draft.name_bn || draft.name;

    const product = toProduct({
      ...draft,
      id: draft.id || createProductId(),
      slug: uniqueSlug(base, list.map((p) => p.slug)),
    });

    const res = await saveProduct(product);

    if (res.ok) {
      setList((prev) =>
        sortList([
          res.data,
          ...prev.filter((p) => p.id !== res.data.id),
        ])
      );

      setStatus({ source: res.source, error: null });
    } else {
      setStatus((s) => ({ ...s, error: res.error }));
    }

    return res;
  }, [list]);

  // Update product
  const update = useCallback(async (id, draft) => {
    const product = toProduct({ ...draft, id });
    const res = await saveProduct(product);

    if (res.ok) {
      setList((prev) =>
        sortList(
          prev.map((p) => p.id === id ? res.data : p)
        )
      );

      setStatus({ source: res.source, error: null });
    } else {
      setStatus((s) => ({ ...s, error: res.error }));
    }

    return res;
  }, []);

  // Delete product
  const remove = useCallback(async (id) => {
    const res = await deleteProduct(id);

    if (res.ok) {
      setList((prev) => prev.filter((p) => p.id !== id));
      setStatus((s) => ({ ...s, error: null }));
    } else {
      setStatus((s) => ({ ...s, error: res.error }));
    }

    return res;
  }, []);

  // Replace all products
  const replaceAll = useCallback(async (next) => {
    const res = await replaceProducts(next);

    if (res.ok) {
      setList(sortList(res.data));
      setStatus({ source: res.source, error: null });
    } else {
      setStatus((s) => ({ ...s, error: res.error }));
    }

    return res;
  }, []);

  const byId = useMemo(() => {
    const map = new Map();
    list.forEach((p) => map.set(p.id, p));
    return map;
  }, [list]);

  const bySlug = useMemo(() => {
    const map = new Map();

    list.forEach((p) => {
      if (p.slug) map.set(p.slug, p);
      map.set(p.id, p);
    });

    return map;
  }, [list]);

  return {
    products: list,
    loading,
    status,
    isRemote: isRemote(),
    reload: load,
    add,
    update,
    remove,
    replaceAll,
    byId,
    bySlug,
  };
};

export default useProducts;
