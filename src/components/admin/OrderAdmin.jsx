import { useMemo, useState } from 'react';
import {
  FiShoppingBag,
  FiTrash2,
  FiEye,
  FiX,
  FiPrinter,
  FiChevronDown,
} from 'react-icons/fi';
import { useOrders, ORDER_STATUSES, statusLabel, statusTone } from '../../hooks/useOrders.js';
import { useSiteConfig } from '../../hooks/useSiteConfig.js';
import { AdCard, AdInput, AdSelect, AdConfirm, AdEmpty, AdNotice } from '../AdminKit.jsx';
import { formatMoney } from '../../utils/format.js';
import { printInvoice } from '../../lib/invoice.js';

/* ==========================================================
   OrderAdmin — orders that came in through the checkout.
   Status can be changed inline; the detail drawer shows the full
   basket, customer and payment info.

   🖨️ থার্মাল ইনভয়েস: প্রতিটি অর্ডারের পাশে প্রিন্ট বাটন, আর
   ডিটেইলস ড্রয়ারেও। প্রিন্ট প্রিভিউতে শুধু ইনভয়েসটাই যায়
   (লুকানো iframe + @page size) — সাইডবার/বাটন কিছুই না।
   ========================================================== */

const PAPER_KEY = 'impotech_invoice_paper';

const readPaper = () => {
  try {
    const v = localStorage.getItem(PAPER_KEY);
    return v === '58' || v === '80' ? v : '80';
  } catch {
    return '80';
  }
};

const OrderAdmin = () => {
  const { orders, updateStatus, deleteOrder, reset } = useOrders();
  const { config } = useSiteConfig();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [detail, setDetail] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [notice, setNotice] = useState(null);
  const [paper, setPaper] = useState(readPaper);
  const [printing, setPrinting] = useState(null);

  const flash = (type, text) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 2400);
  };

  const changePaper = (v) => {
    setPaper(v);
    try {
      localStorage.setItem(PAPER_KEY, v);
    } catch {
      /* ignore */
    }
  };

  /* ইনভয়েসের হেডারে দোকানের তথ্য */
  const shop = useMemo(
    () => ({
      name: config?.siteName || 'ইম্পোটেক',
      phone: config?.contact?.phone || '',
      address: config?.contact?.address || '',
      footer: 'ধন্যবাদ! আবার আসবেন।',
    }),
    [config]
  );

  const doPrint = async (order) => {
    if (!order) return;
    setPrinting(order.id || order.order_code);
    const ok = await printInvoice(order, { paper, shop });
    setPrinting(null);
    if (!ok) flash('warn', 'প্রিন্টার খোলা যায়নি — আবার চেষ্টা করুন');
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        String(o.id).toLowerCase().includes(q) ||
        String(o.order_code || '').toLowerCase().includes(q) ||
        (o.customer_name || o.customer?.name || '').toLowerCase().includes(q) ||
        (o.customer_phone || o.customer?.phone || '').toLowerCase().includes(q)
      );
    });
  }, [orders, query, statusFilter]);

  const stats = useMemo(() => {
    const revenue = orders
      .filter((o) => o.status !== 'cancelled')
      .reduce((sum, o) => sum + Number(o.total || 0), 0);
    return {
      total: orders.length,
      pending: orders.filter((o) => o.status === 'new').length,
      delivered: orders.filter((o) => o.status === 'delivered').length,
      revenue,
    };
  }, [orders]);

  const nameOf = (o) => o.customer_name || o.customer?.name || '—';
  const phoneOf = (o) => o.customer_phone || o.customer?.phone || '';
  const addrOf = (o) => o.customer_address || o.customer?.address || '';
  const dateOf = (o) => o.created_at || o.createdAt;

  return (
    <div className="as-stack">
      {notice && <AdNotice type={notice.type}>{notice.text}</AdNotice>}

      <div className="as-stats">
        <div className="as-stat">
          <span>মোট অর্ডার</span>
          <b>{stats.total}</b>
        </div>
        <div className="as-stat">
          <span>নতুন</span>
          <b className="accent">{stats.pending}</b>
        </div>
        <div className="as-stat">
          <span>ডেলিভারড</span>
          <b>{stats.delivered}</b>
        </div>
        <div className="as-stat">
          <span>মোট আয়</span>
          <b>{formatMoney(stats.revenue)}</b>
        </div>
      </div>

      <AdCard title="অর্ডার তালিকা" icon={FiShoppingBag}>
        <div className="as-toolbar">
          <AdInput
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="অর্ডার আইডি, নাম বা ফোন"
          />
          <AdSelect
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            options={[
              { value: 'all', label: 'সব স্ট্যাটাস' },
              ...ORDER_STATUSES.map((s) => ({ value: s.id, label: s.label })),
            ]}
          />
          <span className="spacer" />
          <label className="inv-paper">
            <span>ইনভয়েস</span>
            <select
              value={paper}
              onChange={(e) => changePaper(e.target.value)}
              aria-label="ইনভয়েস পেপার সাইজ"
            >
              <option value="58">৫৮mm</option>
              <option value="80">৮০mm</option>
            </select>
            <FiChevronDown size={13} />
          </label>
          {orders.length > 0 ? (
            <button type="button" className="btn-ghost" onClick={() => setConfirm({ all: true })}>
              <FiTrash2 size={14} /> সব মুছুন
            </button>
          ) : null}
        </div>

        {filtered.length === 0 ? (
          <AdEmpty
            icon={FiShoppingBag}
            text={
              orders.length === 0
                ? 'এখনো কোনো অর্ডার আসেনি। চেকআউট থেকে অর্ডার করলে এখানে দেখা যাবে।'
                : 'এই ফিল্টারে কোনো অর্ডার নেই।'
            }
          />
        ) : (
          <div className="as-table-wrap">
            <table className="as-table">
              <thead>
                <tr>
                  <th>অর্ডার</th>
                  <th>কাস্টমার</th>
                  <th>পণ্য</th>
                  <th>মোট</th>
                  <th>স্ট্যাটাস</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filtered.map((o) => (
                  <tr key={o.id}>
                    <td data-label="অর্ডার">
                      <b>{o.order_code || o.id}</b>
                      <br />
                      <small style={{ color: 'var(--muted-2)' }}>
                        {dateOf(o) ? new Date(dateOf(o)).toLocaleDateString('bn-BD') : '—'}
                      </small>
                    </td>
                    <td data-label="কাস্টমার">
                      {nameOf(o)}
                      <br />
                      <small style={{ color: 'var(--muted-2)' }}>{phoneOf(o)}</small>
                    </td>
                    <td data-label="পণ্য">{(o.items || []).length}টি</td>
                    <td data-label="মোট">
                      <b>{formatMoney(o.total)}</b>
                    </td>
                    <td data-label="স্ট্যাটাস">
                      <AdSelect
                        value={o.status}
                        onChange={(e) => {
                          updateStatus(o.id, e.target.value);
                          flash('ok', 'স্ট্যাটাস আপডেট হয়েছে');
                        }}
                        options={ORDER_STATUSES.map((s) => ({
                          value: s.id,
                          label: s.label,
                        }))}
                        style={{ minWidth: 130 }}
                      />
                    </td>
                    <td data-label="অ্যাকশন" className="ord-actions">
                      <div className="as-item-actions">
                        <button
                          type="button"
                          className="print"
                          onClick={() => doPrint(o)}
                          disabled={printing === (o.id || o.order_code)}
                          title="ইনভয়েস প্রিন্ট"
                          aria-label="ইনভয়েস প্রিন্ট"
                        >
                          <FiPrinter size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDetail(o)}
                          title="বিস্তারিত"
                          aria-label="বিস্তারিত"
                        >
                          <FiEye size={15} />
                        </button>
                        <button
                          type="button"
                          className="del"
                          onClick={() => setConfirm({ order: o })}
                          title="ডিলিট"
                          aria-label="ডিলিট"
                        >
                          <FiTrash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </AdCard>

      {detail && (
        <>
          <div className="pa-scrim" onClick={() => setDetail(null)} aria-hidden="true" />
          <aside className="pa-drawer" aria-label="অর্ডার বিস্তারিত">
            <div className="pa-drawer-head">
              <h3>
                <FiShoppingBag size={17} /> অর্ডার {detail.order_code || detail.id}
              </h3>
              <button type="button" onClick={() => setDetail(null)} aria-label="বন্ধ">
                <FiX size={19} />
              </button>
            </div>
            <div className="pa-drawer-body">
              <span className={`as-badge ${statusTone(detail.status)}`}>
                {statusLabel(detail.status)}
              </span>

              <div className="as-toolbar" style={{ marginTop: 12 }}>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => doPrint(detail)}
                  disabled={printing === (detail.id || detail.order_code)}
                >
                  <FiPrinter size={15} /> ইনভয়েস প্রিন্ট ({paper}mm)
                </button>
              </div>

              <AdCard title="কাস্টমার">
                <p style={{ fontSize: 13, lineHeight: 1.9 }}>
                  <b>{nameOf(detail)}</b>
                  <br />
                  {phoneOf(detail)}
                  <br />
                  {addrOf(detail)}
                  {detail.note ? (
                    <>
                      <br />
                      <em style={{ color: 'var(--muted-2)' }}>নোট: {detail.note}</em>
                    </>
                  ) : null}
                </p>
              </AdCard>

              <AdCard title="পণ্য">
                <div className="as-list">
                  {(detail.items || []).map((it, i) => (
                    <div key={`${it.id || it.name}-${i}`} className="as-item">
                      {it.image ? <img className="as-thumb" src={it.image} alt="" /> : null}
                      <div className="as-item-main">
                        <b>{it.name}</b>
                        <small>
                          {formatMoney(it.price)} × {it.qty ?? it.quantity ?? 1}
                        </small>
                      </div>
                      <b>
                        {formatMoney(
                          Number(it.price || 0) * Number(it.qty ?? it.quantity ?? 1)
                        )}
                      </b>
                    </div>
                  ))}
                </div>
              </AdCard>

              <AdCard title="হিসাব">
                <div className="as-list">
                  <div className="as-item">
                    <div className="as-item-main">
                      <b>সাবটোটাল</b>
                    </div>
                    <b>{formatMoney(detail.subtotal)}</b>
                  </div>
                  <div className="as-item">
                    <div className="as-item-main">
                      <b>ডেলিভারি</b>
                    </div>
                    <b>{formatMoney(detail.shipping)}</b>
                  </div>
                  {Number(detail.discount) > 0 ? (
                    <div className="as-item">
                      <div className="as-item-main">
                        <b>ছাড় {detail.coupon ? `(${detail.coupon})` : ''}</b>
                      </div>
                      <b style={{ color: 'var(--green)' }}>-{formatMoney(detail.discount)}</b>
                    </div>
                  ) : null}
                  <div className="as-item">
                    <div className="as-item-main">
                      <b>সর্বমোট</b>
                    </div>
                    <b style={{ color: 'var(--accent)' }}>{formatMoney(detail.total)}</b>
                  </div>
                </div>
                <p className="as-hint" style={{ marginTop: 10 }}>
                  পেমেন্ট:{' '}
                  {detail.payment === 'cod' ? 'ক্যাশ অন ডেলিভারি' : detail.payment}
                </p>
              </AdCard>
            </div>
          </aside>
        </>
      )}

      <AdConfirm
        open={Boolean(confirm)}
        title={confirm?.all ? 'সব অর্ডার মুছবেন?' : 'অর্ডার ডিলিট করবেন?'}
        text={
          confirm?.all
            ? `সব ${orders.length}টি অর্ডার স্থায়ীভাবে মুছে যাবে।`
            : confirm
            ? `অর্ডার ${confirm.order.order_code || confirm.order.id} স্থায়ীভাবে মুছে যাবে।`
            : ''
        }
        confirmLabel="হ্যাঁ, মুছুন"
        onConfirm={() => {
          if (confirm?.all) {
            reset();
            flash('ok', 'সব অর্ডার মুছে ফেলা হয়েছে');
          } else if (confirm?.order) {
            deleteOrder(confirm.order.id);
            flash('ok', 'অর্ডার ডিলিট হয়েছে');
          }
          setConfirm(null);
        }}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
};

export default OrderAdmin;
