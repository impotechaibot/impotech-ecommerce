import { useEffect, useState } from 'react';
import { Calendar, ArrowRight, X } from 'lucide-react';
import Seo from '../components/Seo.jsx';
import { supabase, isSupabaseConfigured } from '../lib/supabase.js';

const dateText = (value) => {
  if (!value) return '';
  return new Intl.DateTimeFormat('bn-BD', { year: 'numeric', month: 'long', day: 'numeric' })
    .format(new Date(value));
};

export default function Blog() {
  const [posts, setPosts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!isSupabaseConfigured || !supabase) {
        if (active) {
          setError('ব্লগ দেখাতে Supabase সংযোগ প্রয়োজন। Admin ও Storefront-এ একই Supabase URL এবং Anon Key সেট করুন।');
          setLoading(false);
        }
        return;
      }
      try {
        const { data, error: queryError } = await supabase
          .from('blog_posts')
          .select('id,title,slug,excerpt,content,category,cover_image,published_at,created_at')
          .eq('status', 'published')
          .order('published_at', { ascending: false });
        if (queryError) throw queryError;
        if (active) setPosts(data || []);
      } catch (err) {
        if (active) setError(err.message || 'ব্লগ লোড করা যায়নি।');
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, []);

  return (
    <div className="container-x py-10">
      <Seo title="ব্লগ ও নিউজ — ইম্পোটেক" description="বাইক অ্যাকসেসরিজ, রাইডিং টিপস ও গাইড।" />
      <div className="text-center mb-10">
        <h1 className="text-3xl font-semibold">ব্লগ ও নিউজ</h1>
        <p className="text-ink-muted mt-2">রাইডিং টিপস, গাইড ও নতুন পণ্যের খবর</p>
      </div>

      {loading ? <p className="text-center text-ink-muted py-12">ব্লগ লোড হচ্ছে…</p> :
        error ? <p className="text-center text-amber-400 py-12">{error}</p> :
        posts.length === 0 ? <p className="text-center text-ink-muted py-12">এখনো কোনো ব্লগ প্রকাশ করা হয়নি।</p> : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {posts.map(post => (
              <article key={post.id} className="card overflow-hidden hover:border-accent/50 transition-colors group">
                <div className="aspect-video bg-surface2 overflow-hidden">
                  {post.cover_image ? <img src={post.cover_image} alt={post.title} loading="lazy" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"/> :
                    <div className="w-full h-full grid place-items-center"><span className="text-4xl">📝</span></div>}
                </div>
                <div className="p-5">
                  <div className="flex items-center gap-3 text-xs text-ink-muted">
                    <span className="badge bg-accent/15 text-accent">{post.category || 'ব্লগ'}</span>
                    <span className="flex items-center gap-1"><Calendar size={12}/> {dateText(post.published_at || post.created_at)}</span>
                  </div>
                  <h2 className="font-semibold mt-3 clamp-2 group-hover:text-accent transition-colors">{post.title}</h2>
                  {post.excerpt && <p className="text-sm text-ink-muted mt-2 clamp-3">{post.excerpt}</p>}
                  <button type="button" onClick={() => setSelected(post)} className="text-sm text-accent flex items-center gap-1 mt-4">
                    পড়ুন <ArrowRight size={14}/>
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}

      {selected && (
        <div className="fixed inset-0 z-[100] bg-black/80 p-4 overflow-y-auto" onClick={() => setSelected(null)}>
          <div className="max-w-3xl mx-auto my-8 bg-surface border border-line rounded-card overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="flex justify-end p-3"><button className="btn-ghost" onClick={() => setSelected(null)} aria-label="বন্ধ"><X size={20}/></button></div>
            {selected.cover_image && <img src={selected.cover_image} alt={selected.title} className="w-full max-h-[420px] object-cover"/>}
            <div className="p-5 md:p-8">
              <p className="text-sm text-accent">{selected.category || 'ব্লগ'} · {dateText(selected.published_at || selected.created_at)}</p>
              <h2 className="text-2xl font-semibold mt-2">{selected.title}</h2>
              {selected.excerpt && <p className="text-ink-muted mt-3">{selected.excerpt}</p>}
              <div className="mt-6 whitespace-pre-wrap leading-8">{selected.content}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
