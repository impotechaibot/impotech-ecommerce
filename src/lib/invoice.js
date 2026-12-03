/**
 * invoice.js — থার্মাল প্রিন্টার ইনভয়েস (৪৪ / ৫৭ / ৫৮ / ৭৬ / ৮০mm / A4 / কাস্টম)
 * --------------------------------------------------------------------------
 * কীভাবে কাজ করে:
 *   ১. অর্ডার থেকে একটা আলাদা HTML ডকুমেন্ট বানায়
 *   ২. লুকানো iframe-এ ঢুকিয়ে শুধু ওই iframe-টাই প্রিন্ট করে
 *      → সাইডবার/বাটন/মেনু কিছুই প্রিন্টে আসে না
 *   ৩. @page size দিয়ে থার্মাল রোলের প্রস্থ ঠিক করা হয়
 *   ৪. প্রস্থ অনুযায়ী ফন্ট, লাইন-স্পেসিং, মার্জিন আর কলামের প্রস্থ
 *      নিজে নিজে স্কেল হয় — ছোট রোলে লেখা কাটে না, বড় রোলে ফাঁকা থাকে না
 *
 * ⚠️ ব্রাউজারের প্রিন্ট ডায়ালগে "Margins: None" আর
 *    "Background graphics" চালু রাখলে সবচেয়ে ভালো আসে।
 */

/* ==========================================================
   পেপার প্রিসেট
   ========================================================== */

export const PAPER_PRESETS = [
  { id: '44', label: '44mm', mm: 44, hint: '৪৪mm — খুব ছোট রোল (মিনি প্রিন্টার)' },
  { id: '57', label: '57mm', mm: 57, hint: '৫৭mm — ছোট রোল (পুরনো POS)' },
  { id: '58', label: '58mm', mm: 58, hint: '৫৮mm — সবচেয়ে প্রচলিত থার্মাল রোল' },
  { id: '76', label: '76mm', mm: 76, hint: '৭৬mm — মাঝারি রোল (৩ ইঞ্চি)' },
  { id: '80', label: '80mm', mm: 80, hint: '৮০mm — বড় রোল (সবচেয়ে বেশি জায়গা)' },
  { id: 'a4', label: 'A4', mm: 210, height: 297, hint: 'A4 — সাধারণ কাগজ / লেজার প্রিন্টার' },
  { id: 'custom', label: 'কাস্টম', mm: null, hint: 'কাস্টম — নিজে mm লিখুন (৩০–৩০০)' },
];

export const DEFAULT_PAPER = { id: '80', custom: 80 };

const MIN_MM = 30;
const MAX_MM = 300;

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/**
 * প্রস্থ (mm) থেকে ফন্ট/মার্জিন/লাইন-স্পেসিং বের করে।
 * সব মান em-ভিত্তিক কলামের সাথে মিলে যায়, তাই কোনো সাইজে কাটে না।
 */
const typography = (mm) => {
  const font = clamp(mm * 0.15, 7, 13.5);
  const pad = clamp(mm * 0.045, 1.6, 10);
  const title = clamp(font * 1.35, 9.5, 19);
  const lh = mm <= 50 ? 1.38 : mm <= 62 ? 1.42 : mm <= 90 ? 1.46 : 1.55;
  return { font, pad, title, lh };
};

/**
 * ব্যবহারকারীর বাছাই করা সাইজ → আসল প্রিন্ট সেটিং।
 * @param {{id?:string, custom?:number|string}|string} paper
 * @returns {{id:string,label:string,mm:number,heightMm:number|null,pad:number,font:number,title:number,lh:number,hint:string,isA4:boolean,isCustom:boolean}}
 */
export const resolvePaper = (paper) => {
  // পুরনো ফরম্যাট: শুধু '58' / '80' স্ট্রিং
  const raw = typeof paper === 'string' ? { id: paper } : paper || {};
  const id = String(raw.id || DEFAULT_PAPER.id);

  let preset = PAPER_PRESETS.find((p) => p.id === id);
  if (!preset) preset = PAPER_PRESETS.find((p) => p.id === DEFAULT_PAPER.id);

  const isCustom = preset.id === 'custom';
  const customNum = Number(raw.custom);
  const mm = isCustom
    ? clamp(Number.isFinite(customNum) && customNum > 0 ? customNum : DEFAULT_PAPER.custom, MIN_MM, MAX_MM)
    : preset.mm;

  const t = typography(mm);

  return {
    id: preset.id,
    label: isCustom ? `${Math.round(mm)}mm` : preset.label,
    mm,
    heightMm: preset.height || null,
    hint: isCustom ? `কাস্টম — ${Math.round(mm)}mm প্রস্থ` : preset.hint,
    isA4: preset.id === 'a4',
    isCustom,
    ...t,
  };
};

/** পুরনো কোডের জন্য alias — কেউ PAPER['58'] ব্যবহার করলে ভাঙবে না। */
export const PAPER = PAPER_PRESETS.reduce((acc, p) => {
  if (p.mm) {
    const t = typography(p.mm);
    acc[p.id] = { width: `${p.mm}mm`, pad: `${t.pad}mm`, font: `${t.font}px`, title: `${t.title}px` };
  }
  return acc;
}, {});

/* ==========================================================
   হেল্পার
   ========================================================== */

const esc = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const money = (n) => '৳' + Number(n || 0).toLocaleString('en-US');

const bnDate = (iso) => {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (x) => String(x).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
};

const PAYMENT_LABEL = {
  cod: 'ক্যাশ অন ডেলিভারি',
  bkash: 'বিকাশ',
  nagad: 'নগদ',
  rocket: 'রকেট',
  card: 'কার্ড',
};

const paymentText = (o) => {
  const raw = String(o?.payment_method || o?.payment || 'cod').toLowerCase();
  return PAYMENT_LABEL[raw] || raw.toUpperCase();
};

/** অর্ডারের পণ্য তালিকা — qty/quantity আর price/unit_price দুটোই সামলায়। */
const orderItems = (o) =>
  (Array.isArray(o?.items) ? o.items : []).map((it) => ({
    name: it?.name || it?.title || 'পণ্য',
    qty: Number(it?.qty ?? it?.quantity ?? 1) || 1,
    price: Number(it?.price ?? it?.unit_price ?? 0) || 0,
    variant: it?.variant || '',
  }));

/* ==========================================================
   ইনভয়েস HTML
   ========================================================== */

/**
 * ইনভয়েসের সম্পূর্ণ HTML।
 * @param {object} order  toOrder() করা অর্ডার
 * @param {object} opts   { paper: '58'|'80'|'44'|'57'|'76'|'a4'|'custom'|{id,custom},
 *                          customMm: number,
 *                          shop: {name, phone, address, footer} }
 */
export const buildInvoiceHtml = (order, opts = {}) => {
  const p = resolvePaper(
    opts.paper && typeof opts.paper === 'object'
      ? opts.paper
      : { id: opts.paper || DEFAULT_PAPER.id, custom: opts.customMm ?? opts.custom }
  );

  const shop = opts.shop || {};
  const items = orderItems(order);

  const subtotal = Number(order?.subtotal ?? 0);
  const shipping = Number(order?.shipping ?? 0);
  const discount = Number(order?.discount ?? 0);
  const total = Number(order?.total ?? subtotal + shipping - discount);

  /* A4-এ কাগজ বড়, তাই কনটেন্ট ১৯০mm-এ সীমিত রাখা হয় — নাহলে লাইন খুব লম্বা হয় */
  const sheetWidth = p.isA4 ? '190mm' : `${p.mm}mm`;
  const pageSize = p.isA4 ? 'A4' : `${p.mm}mm auto`;

  const rows = items
    .map(
      (it, i) => `
      <tr>
        <td class="n">${i + 1}</td>
        <td class="nm">
          ${esc(it.name)}${it.variant ? `<span class="vr">${esc(it.variant)}</span>` : ''}
        </td>
        <td class="q">${it.qty}</td>
        <td class="p">${money(it.price * it.qty)}</td>
      </tr>`
    )
    .join('');

  return `<!doctype html>
<html lang="bn">
<head>
<meta charset="utf-8" />
<title>ইনভয়েস ${esc(order?.order_code || order?.id || '')}</title>
<style>
  @page { size: ${pageSize}; margin: 0; }
  * { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0;
    background: #fff; color: #000;
    font-family: "Hind Siliguri", "Noto Sans Bengali", Arial, sans-serif;
    font-size: ${p.font}px;
    line-height: ${p.lh};
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
    -webkit-text-size-adjust: 100%;
  }
  .sheet {
    width: ${sheetWidth};
    max-width: 100%;
    margin: 0 auto;
    padding: ${p.pad}mm;
    overflow-wrap: anywhere;
    word-break: break-word;
  }
  .shop { text-align: center; }
  .shop h1 {
    margin: 0 0 2px;
    font-size: ${p.title}px;
    line-height: 1.25;
    letter-spacing: .2px;
    overflow-wrap: anywhere;
  }
  .shop p { margin: 0; font-size: .92em; overflow-wrap: anywhere; }
  .rule { border: 0; border-top: 1px dashed #000; margin: .5em 0; }
  .meta {
    display: flex; justify-content: space-between; gap: .5em;
    font-size: .95em;
  }
  .meta div { min-width: 0; overflow-wrap: anywhere; }
  .meta b { font-weight: 700; }
  .cust { margin: .3em 0 0; font-size: .95em; overflow-wrap: anywhere; }
  .cust span { display: block; }
  table {
    width: 100%;
    border-collapse: collapse;
    margin-top: .3em;
    table-layout: fixed;
  }
  thead th {
    font-size: .88em; text-align: left; font-weight: 700;
    border-bottom: 1px solid #000; padding: .18em 0;
  }
  thead th.q, thead th.p { text-align: right; }
  tbody td {
    padding: .26em 0;
    vertical-align: top;
    border-bottom: 1px dotted #999;
    overflow-wrap: anywhere;
  }
  /* সব প্রস্থ em-এ — ফন্টের সাথে নিজে নিজে স্কেল হয় */
  td.n { width: 1.2em; color: #444; }
  td.nm { width: auto; }
  td.q { width: 2.4em; text-align: right; white-space: nowrap; }
  td.p { width: 5.6em; text-align: right; white-space: nowrap; }
  .vr { display: block; font-size: .85em; color: #444; }
  .sum { margin-top: .4em; }
  .sum div {
    display: flex; justify-content: space-between; gap: .6em;
    padding: .08em 0;
  }
  .sum div > span:first-child { min-width: 0; overflow-wrap: anywhere; }
  .sum div > span:last-child { white-space: nowrap; }
  .sum .tot {
    border-top: 1px solid #000; margin-top: .25em; padding-top: .25em;
    font-weight: 700; font-size: 1.12em;
  }
  .pay { margin-top: .4em; font-size: .95em; overflow-wrap: anywhere; }
  .note { margin-top: .3em; font-size: .9em; overflow-wrap: anywhere; }
  .foot { margin-top: .6em; text-align: center; font-size: .9em; }
  .foot .thx { font-weight: 700; margin-bottom: 2px; }
  .foot div { overflow-wrap: anywhere; }
</style>
</head>
<body>
  <div class="sheet">
    <div class="shop">
      <h1>${esc(shop.name || 'ইম্পোটেক')}</h1>
      ${shop.address ? `<p>${esc(shop.address)}</p>` : ''}
      ${shop.phone ? `<p>ফোন: ${esc(shop.phone)}</p>` : ''}
    </div>

    <hr class="rule" />

    <div class="meta">
      <div><b>ইনভয়েস:</b> ${esc(order?.order_code || order?.id || '—')}</div>
      <div style="text-align:right"><b>তারিখ:</b> ${esc(bnDate(order?.created_at || order?.createdAt))}</div>
    </div>

    <div class="cust">
      <span><b>${esc(order?.customer_name || '—')}</b></span>
      ${order?.customer_phone ? `<span>${esc(order.customer_phone)}</span>` : ''}
      ${order?.customer_address ? `<span>${esc(order.customer_address)}</span>` : ''}
    </div>

    <hr class="rule" />

    <table>
      <thead>
        <tr>
          <th>#</th>
          <th>পণ্য</th>
          <th class="q">Qty</th>
          <th class="p">দাম</th>
        </tr>
      </thead>
      <tbody>${rows || '<tr><td colspan="4">কোনো পণ্য নেই</td></tr>'}</tbody>
    </table>

    <div class="sum">
      <div><span>সাবটোটাল</span><span>${money(subtotal)}</span></div>
      <div><span>ডেলিভারি চার্জ</span><span>${money(shipping)}</span></div>
      ${discount > 0 ? `<div><span>ডিসকাউন্ট</span><span>-${money(discount)}</span></div>` : ''}
      <div class="tot"><span>মোট</span><span>${money(total)}</span></div>
    </div>

    <div class="pay"><b>পেমেন্ট:</b> ${esc(paymentText(order))}</div>
    ${order?.note ? `<div class="note"><b>নোট:</b> ${esc(order.note)}</div>` : ''}

    <hr class="rule" />
    <div class="foot">
      <div class="thx">${esc(shop.footer || 'ধন্যবাদ! আবার আসবেন।')}</div>
      <div>${esc(shop.name || 'ইম্পোটেক')}</div>
    </div>
  </div>
</body>
</html>`;
};

/* ==========================================================
   প্রিন্ট
   ========================================================== */

/**
 * ইনভয়েস প্রিন্ট করে — শুধু ইনভয়েসটাই, প্যানেলের কিছুই না।
 * @returns {Promise<boolean>}
 */
export const printInvoice = (order, opts = {}) =>
  new Promise((resolve) => {
    if (!order) {
      resolve(false);
      return;
    }

    const html = buildInvoiceHtml(order, opts);
    const frame = document.createElement('iframe');

    frame.setAttribute('aria-hidden', 'true');
    frame.setAttribute('title', 'ইনভয়েস প্রিন্ট');
    frame.style.cssText =
      'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none;';

    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      setTimeout(() => {
        try {
          frame.remove();
        } catch {
          /* ignore */
        }
      }, 1200);
      resolve(ok);
    };

    frame.onload = () => {
      try {
        const win = frame.contentWindow;
        const doc = frame.contentDocument;
        if (!win || !doc) {
          finish(false);
          return;
        }
        // ফন্ট লোড হওয়ার জন্য একটু সময়
        const go = () => {
          try {
            win.focus();
            win.print();
            finish(true);
          } catch (err) {
            console.warn('[invoice] প্রিন্ট ব্যর্থ', err);
            finish(false);
          }
        };
        if (doc.fonts && doc.fonts.ready) {
          doc.fonts.ready.then(() => setTimeout(go, 60)).catch(() => setTimeout(go, 120));
        } else {
          setTimeout(go, 120);
        }
      } catch (err) {
        console.warn('[invoice] iframe প্রস্তুত হয়নি', err);
        finish(false);
      }
    };

    document.body.appendChild(frame);
    frame.srcdoc = html;
  });

export default printInvoice;
