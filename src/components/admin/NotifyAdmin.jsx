import { useEffect, useMemo, useState } from 'react';
import {
  FiBell,
  FiBellOff,
  FiCheckCircle,
  FiAlertTriangle,
  FiSend,
  FiRefreshCw,
  FiSmartphone,
  FiInfo,
  FiEye,
} from 'react-icons/fi';
import { useSiteConfig } from '../../hooks/useSiteConfig.js';
import { useOrders } from '../../hooks/useOrders.js';
import { AdCard, AdField, AdInput, AdToggle, AdNotice, AdSelect } from '../AdminKit.jsx';
import {
  NOTIFY_EVENT,
  readNotifyConfig,
  writeNotifyConfig,
  permissionState,
  requestPermission,
  testNotification,
  isNotificationSupported,
  isServiceWorkerSupported,
  isStandalone,
  registerServiceWorker,
  markAllSeen,
  orderNotification,
} from '../../lib/notify.js';

/* ==========================================================
   NotifyAdmin — পুশ নোটিফিকেশন চালু/বন্ধ, পারমিশন, টেস্ট।
   নতুন অর্ডার এলে কী দেখাবে তার প্রিভিউও এখানে।
   ========================================================== */

const PERM_LABEL = {
  granted: 'অনুমতি দেওয়া হয়েছে',
  denied: 'অনুমতি বন্ধ (ব্রাউজার সেটিংস থেকে চালু করুন)',
  default: 'এখনো অনুমতি চাওয়া হয়নি',
  unsupported: 'এই ব্রাউজারে নোটিফিকেশন নেই',
};

const NotifyAdmin = () => {
  const { config } = useSiteConfig();
  const { orders } = useOrders();
  const [cfg, setCfg] = useState(readNotifyConfig);
  const [perm, setPerm] = useState(permissionState);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [swReady, setSwReady] = useState(false);

  const flash = (type, text) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 3200);
  };

  useEffect(() => {
    const sync = (e) => setCfg(e.detail || readNotifyConfig());
    window.addEventListener(NOTIFY_EVENT, sync);
    return () => window.removeEventListener(NOTIFY_EVENT, sync);
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      const reg = await registerServiceWorker();
      if (alive) setSwReady(Boolean(reg));
    })();
    return () => {
      alive = false;
    };
  }, []);

  const update = (patch) => setCfg(writeNotifyConfig(patch));

  const askPermission = async () => {
    setBusy(true);
    const res = await requestPermission();
    setPerm(permissionState());
    setBusy(false);
    if (res === 'granted') {
      update({ enabled: true });
      flash('ok', 'অনুমতি পাওয়া গেছে — নোটিফিকেশন চালু হয়েছে');
    } else if (res === 'denied') {
      flash('warn', 'অনুমতি দেওয়া হয়নি। ব্রাউজারের সাইট সেটিংস থেকে নোটিফিকেশন চালু করুন।');
    } else {
      flash('warn', 'অনুমতি এখনো দেওয়া হয়নি');
    }
  };

  const sendTest = async () => {
    setBusy(true);
    const res = await testNotification();
    setPerm(permissionState());
    setBusy(false);
    if (res.ok) flash('ok', 'টেস্ট নোটিফিকেশন পাঠানো হয়েছে');
    else if (res.reason === 'denied')
      flash('warn', 'ব্রাউজারে নোটিফিকেশন ব্লক করা আছে');
    else flash('warn', 'নোটিফিকেশন পাঠানো যায়নি — অনুমতি দিন');
  };

  const resetSeen = async () => {
    setBusy(true);
    const n = await markAllSeen();
    setBusy(false);
    flash('ok', `বর্তমান ${n}টি অর্ডার "দেখা হয়েছে" হিসেবে চিহ্নিত হলো`);
  };

  const shopName = config?.siteName || 'ইম্পোটেক';

  /* প্রিভিউ — আসল ফরম্যাটেই, শেষ অর্ডার দিয়ে */
  const preview = useMemo(() => {
    const sample = orders[0] || {
      order_code: 'IMP-XXXXX-XXXXX',
      customer_name: 'কাস্টমার নাম',
      total: 1250,
      items: [{}, {}],
    };
    return orderNotification(sample);
  }, [orders]);

  const supported = isNotificationSupported();

  return (
    <div className="as-stack">
      {notice && <AdNotice type={notice.type}>{notice.text}</AdNotice>}

      {!supported && (
        <AdNotice type="warn">
          এই ব্রাউজারে নোটিফিকেশন সাপোর্ট নেই। Chrome বা Edge ব্যবহার করুন।
        </AdNotice>
      )}

      <div className="as-stats">
        <div className="as-stat">
          <span>অনুমতি</span>
          <b className={perm === 'granted' ? 'accent' : ''}>
            {perm === 'granted' ? 'চালু' : perm === 'denied' ? 'বন্ধ' : 'অপেক্ষমাণ'}
          </b>
        </div>
        <div className="as-stat">
          <span>নোটিফিকেশন</span>
          <b className={cfg.enabled ? 'accent' : ''}>{cfg.enabled ? 'অন' : 'অফ'}</b>
        </div>
        <div className="as-stat">
          <span>সার্ভিস ওয়ার্কার</span>
          <b>{swReady ? 'রেডি' : 'নেই'}</b>
        </div>
        <div className="as-stat">
          <span>ইনস্টল করা অ্যাপ</span>
          <b>{isStandalone() ? 'হ্যাঁ' : 'না'}</b>
        </div>
      </div>

      <AdCard title="পুশ নোটিফিকেশন" icon={FiBell}>
        <div className="as-stack" style={{ gap: 14 }}>
          <AdToggle
            checked={cfg.enabled}
            onChange={(v) => {
              update({ enabled: v });
              flash('ok', v ? 'নোটিফিকেশন চালু হয়েছে' : 'নোটিফিকেশন বন্ধ হয়েছে');
            }}
            label="নতুন অর্ডার এলে নোটিফিকেশন দেখান"
            hint="চালু থাকলে অ্যাডমিন প্যানেল খোলা বা ব্যাকগ্রাউন্ডে থাকা অবস্থায় নতুন অর্ডারের নোটিফিকেশন আসবে।"
          />

          <AdToggle
            checked={cfg.sound}
            onChange={(v) => update({ sound: v })}
            label="নোটিফিকেশনে শব্দ করুন"
            hint="বন্ধ করলে চুপচাপ নোটিফিকেশন আসবে।"
          />

          <AdField
            label="কত সেকেন্ড পর পর নতুন অর্ডার চেক করবে"
            hint="কম মানে দ্রুত নোটিফিকেশন, কিন্তু বেশি নেটওয়ার্ক ব্যবহার। ১০ সেকেন্ডের কম নয়।"
          >
            <AdSelect
              value={String(cfg.pollSeconds)}
              onChange={(e) => update({ pollSeconds: Number(e.target.value) })}
              options={[
                { value: '10', label: 'প্রতি ১০ সেকেন্ড' },
                { value: '20', label: 'প্রতি ২০ সেকেন্ড' },
                { value: '30', label: 'প্রতি ৩০ সেকেন্ড' },
                { value: '60', label: 'প্রতি ১ মিনিট' },
                { value: '120', label: 'প্রতি ২ মিনিট' },
              ]}
            />
          </AdField>

          <div className="as-toolbar" style={{ flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-primary"
              onClick={askPermission}
              disabled={busy || !supported || perm === 'granted'}
            >
              <FiBell size={15} /> পারমিশন চান
            </button>
            <button type="button" className="btn-ghost" onClick={sendTest} disabled={busy}>
              <FiSend size={14} /> টেস্ট নোটিফিকেশন
            </button>
            <button type="button" className="btn-ghost" onClick={resetSeen} disabled={busy}>
              <FiRefreshCw size={14} /> সব অর্ডার "দেখা" হিসেবে চিহ্নিত করুন
            </button>
          </div>

          <p className="as-hint">
            <b>অনুমতির অবস্থা:</b> {PERM_LABEL[perm] || perm}
            {perm === 'denied' && (
              <>
                {' '}
                — Chrome-এ ঠিকানা বারের 🔒 আইকন → Notifications → Allow।
              </>
            )}
          </p>
        </div>
      </AdCard>

      <AdCard title="নোটিফিকেশনে কী দেখাবে" icon={FiEye}>
        <p className="as-hint" style={{ marginBottom: 12 }}>
          নতুন অর্ডার এলে ঠিক এই ফরম্যাটে নোটিফিকেশন আসবে — অর্ডার নম্বর, কাস্টমারের নাম,
          মোট টাকা আর পণ্যের সংখ্যা।
        </p>
        <div className="nt-preview">
          <div className="nt-preview-head">
            <span className="nt-preview-ico">
              <FiBell size={15} />
            </span>
            <div>
              <b>{preview.title}</b>
              <small>{preview.body}</small>
            </div>
          </div>
          <div className="nt-preview-foot">
            <span>{shopName} · এখন</span>
            <span className="nt-preview-tag">অ্যাডমিন</span>
          </div>
        </div>
        <div className="as-list" style={{ marginTop: 14 }}>
          <div className="as-item">
            <div className="as-item-main">
              <b>শিরোনাম</b>
              <small>🛒 নতুন অর্ডার — IMP-XXXXX-XXXXX</small>
            </div>
          </div>
          <div className="as-item">
            <div className="as-item-main">
              <b>বডি</b>
              <small>কাস্টমারের নাম · ৳ মোট · Nটি পণ্য</small>
            </div>
          </div>
          <div className="as-item">
            <div className="as-item-main">
              <b>ট্যাপ করলে</b>
              <small>/admin খুলবে (ইনস্টল করা অ্যাপ হলে অ্যাপটাই ফোকাস হবে)</small>
            </div>
          </div>
        </div>
      </AdCard>

      <AdCard title="ইনস্টল করা অ্যাপে নোটিফিকেশন" icon={FiSmartphone}>
        <div className="as-list">
          <div className="as-item">
            <div className="as-item-main">
              <b>১. Chrome-এ সাইট খুলুন</b>
              <small>https://আপনার-ডোমেইন/admin</small>
            </div>
            {isStandalone() ? <FiCheckCircle size={16} color="var(--green)" /> : null}
          </div>
          <div className="as-item">
            <div className="as-item-main">
              <b>২. মেনু → "Add to Home screen" / "Install app"</b>
              <small>ইনস্টল করা অ্যাপে সার্ভিস ওয়ার্কার নোটিফিকেশন কাজ করে</small>
            </div>
          </div>
          <div className="as-item">
            <div className="as-item-main">
              <b>৩. অ্যাপ খুলে এখানে "পারমিশন চান" চাপুন</b>
              <small>একবার অনুমতি দিলে আর লাগবে না</small>
            </div>
          </div>
          <div className="as-item">
            <div className="as-item-main">
              <b>৪. ফোনের সেটিংসে অ্যাপের নোটিফিকেশন চালু আছে কি না দেখুন</b>
              <small>Settings → Apps → Chrome/ইম্পোটেক → Notifications</small>
            </div>
          </div>
        </div>
        {!isServiceWorkerSupported() && (
          <p className="as-hint" style={{ marginTop: 10 }}>
            ⚠️ এই ব্রাউজারে সার্ভিস ওয়ার্কার নেই — ইনস্টল করা অ্যাপে নোটিফিকেশন নাও আসতে পারে।
          </p>
        )}
      </AdCard>

      <AdCard title="সীমা — যা জানা দরকার" icon={FiInfo}>
        <p className="as-hint">
          এই নোটিফিকেশন <b>লোকাল</b> — অ্যাডমিন অ্যাপ/ট্যাব খোলা বা ব্যাকগ্রাউন্ডে থাকলে
          কাজ করে। ফোনে অ্যাপ পুরো বন্ধ থাকলে নোটিফিকেশন আসবে না, কারণ তখন চেক চলছে না।
          <br />
          <br />
          অ্যাপ বন্ধ থাকলেও নোটিফিকেশন চাইলে একটা <b>push সার্ভার</b> লাগবে
          (web-push + VAPID key + Supabase edge function)। কোডে জায়গা রাখা আছে —
          <code> public/sw.js</code>-এ <code>push</code> হ্যান্ডলার প্রস্তুত, শুধু
          সার্ভার থেকে সাবস্ক্রিপশনে পাঠাতে হবে।
        </p>
      </AdCard>
    </div>
  );
};

export default NotifyAdmin;
