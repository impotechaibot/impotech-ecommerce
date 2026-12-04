-- Product-level SEO fields for AI-assisted, admin-reviewed metadata. Safe to re-run.
alter table public.products add column if not exists meta_title text not null default '';
alter table public.products add column if not exists meta_description text not null default '';
alter table public.products add column if not exists seo_keywords text[] not null default '{}';
