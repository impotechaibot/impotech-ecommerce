import { Component } from 'react';

/**
 * ErrorBoundary.jsx
 * ------------------------------------------------------------
 * আগে কোনো পেজে ReferenceError / TypeError হলে React পুরো রুট
 * আনমাউন্ট করে দিত — ফল: একদম কালো/ফাঁকা স্ক্রিন, কোনো সূত্র নেই।
 *
 * এখন প্রতিটি রুট আলাদা ErrorBoundary-তে মোড়া, তাই:
 *   • শুধু ওই পেজটাই এরর দেখায়, হেডার/ফুটার ঠিক থাকে
 *   • কী ভুল হয়েছে (message + stack) স্ক্রিনেই পড়া যায়
 *   • "আবার চেষ্টা করুন" বাটনে পেজ রিলোড হয়
 *
 * স্টাইল inline রাখা হয়েছে — CSS লোড না হলেও এরর দেখা যাবে।
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null, info: null };
    this.reset = this.reset.bind(this);
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // eslint-disable-next-line no-console
    console.error('[ErrorBoundary]', error, info);
    this.setState({ info });
  }

  reset() {
    this.setState({ error: null, info: null });
    if (typeof window !== 'undefined') window.location.reload();
  }

  render() {
    const { error, info } = this.state;

    if (!error) return this.props.children;

    const message = (error && error.message) || String(error);
    const stack = String(
      (error && error.stack) || (info && info.componentStack) || ''
    ).trim();

    return (
      <div
        role="alert"
        style={{
          margin: '24px auto',
          maxWidth: 860,
          padding: '20px 22px',
          background: '#fff7f7',
          border: '1px solid #f3b4b4',
          borderLeft: '5px solid #d92d20',
          borderRadius: 12,
          color: '#3b0a0a',
          fontFamily:
            'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
          fontSize: 13,
          lineHeight: 1.6,
          textAlign: 'left',
        }}
      >
        <p
          style={{
            margin: 0,
            fontSize: 15,
            fontWeight: 700,
            color: '#b42318',
          }}
        >
          ⚠️ এই পেজটি লোড হতে পারেনি
        </p>

        <p style={{ margin: '8px 0 0', color: '#5b1a1a' }}>
          সাইটের বাকি অংশ ঠিক আছে — শুধু এই পেজে একটি সমস্যা হয়েছে।
          নিচের বার্তাটি ডেভেলপারকে পাঠালে দ্রুত ঠিক করা যাবে।
        </p>

        <p
          style={{
            margin: '14px 0 0',
            padding: '10px 12px',
            background: '#fff',
            border: '1px solid #f3b4b4',
            borderRadius: 8,
            fontWeight: 700,
            wordBreak: 'break-word',
          }}
        >
          {message}
        </p>

        {stack ? (
          <details style={{ marginTop: 12 }}>
            <summary
              style={{ cursor: 'pointer', fontWeight: 600, color: '#b42318' }}
            >
              বিস্তারিত (stack trace)
            </summary>
            <pre
              style={{
                margin: '10px 0 0',
                padding: 12,
                maxHeight: 320,
                overflow: 'auto',
                background: '#fff',
                border: '1px solid #f3b4b4',
                borderRadius: 8,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                fontSize: 12,
              }}
            >
              {stack}
            </pre>
          </details>
        ) : null}

        <div style={{ marginTop: 16, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={this.reset}
            style={{
              padding: '9px 16px',
              background: '#d92d20',
              color: '#fff',
              border: 0,
              borderRadius: 8,
              fontWeight: 600,
              cursor: 'pointer',
              fontFamily: 'inherit',
            }}
          >
            আবার চেষ্টা করুন
          </button>

          <a
            href="/"
            style={{
              padding: '9px 16px',
              background: '#fff',
              color: '#b42318',
              border: '1px solid #f3b4b4',
              borderRadius: 8,
              fontWeight: 600,
              textDecoration: 'none',
              fontFamily: 'inherit',
            }}
          >
            হোমে ফিরুন
          </a>
        </div>
      </div>
    );
  }
}
