import { useEffect } from 'react';
import { useSiteConfig, hexToRgb, darken } from '../hooks/useSiteConfig.js';

/** Applies shared theme, typography, radius, and global background from Supabase. */
const ThemeLayer = () => {
  const { config: site } = useSiteConfig();
  const theme = site.theme || {};
  const background = site.background || {};

  useEffect(() => {
    const root = document.documentElement;
    const body = document.body;
    const colors = theme.colors || {};
    const accent = colors.accent || theme.accent || '#29B878';
    const mainBg = colors.mainBackground || (theme.mode === 'light' ? '#F2F3F5' : '#0B1411');
    const sectionBg = colors.sectionBackground || (theme.mode === 'light' ? '#FFFFFF' : '#14231D');
    const cardBg = colors.productCard || (theme.mode === 'light' ? '#FFFFFF' : '#1C3027');
    const mainText = colors.mainText || (theme.mode === 'light' ? '#17191D' : '#F4FFF8');
    const secondaryText = colors.secondaryText || (theme.mode === 'light' ? '#626873' : '#B5C9BD');
    const border = colors.border || (theme.mode === 'light' ? '#DDE0E5' : '#345143');
    if (site.favicon) {
      let favicon = document.querySelector('link[rel="icon"]');
      if (!favicon) { favicon = document.createElement('link'); favicon.rel = 'icon'; document.head.appendChild(favicon); }
      favicon.href = site.favicon;
    }
    root.style.colorScheme = theme.mode === 'light' ? 'light' : 'dark';
    root.style.setProperty('--bg', mainBg);
    root.style.setProperty('--surface', sectionBg);
    root.style.setProperty('--surface-solid', sectionBg);
    root.style.setProperty('--surface-2', cardBg);
    root.style.setProperty('--line', `${border}99`);
    root.style.setProperty('--line-strong', border);
    root.style.setProperty('--text', mainText);
    root.style.setProperty('--muted', secondaryText);
    root.style.setProperty('--muted-2', secondaryText);
    root.style.setProperty('--accent', accent);
    root.style.setProperty('--accent-dark', theme.accentDark || darken(accent, 0.2));
    root.style.setProperty('--accent-soft', `rgba(${hexToRgb(accent)}, 0.14)`);
    root.style.setProperty('--radius', `${theme.radius ?? 18}px`);
    root.style.setProperty('--radius-sm', `${Math.max(6, Math.round((theme.radius ?? 18) * 0.66))}px`);
    root.style.fontSize = `${((Number(theme.fontScale) || 100) / 100) * 16}px`;

    if (background.type === 'image' && background.image) {
      const alpha = Math.min(1, Math.max(0, Number(background.overlay || 0) / 100));
      body.style.backgroundColor = mainBg;
      body.style.backgroundImage = `linear-gradient(rgba(0,0,0,${alpha}),rgba(0,0,0,${alpha})),url("${background.image.replace(/"/g, '\\"')}")`;
      body.style.backgroundSize = 'cover';
      body.style.backgroundPosition = 'center';
      body.style.backgroundAttachment = 'fixed';
    } else {
      body.style.backgroundImage = 'none';
      body.style.backgroundColor = mainBg;
      body.style.backgroundSize = '';
      body.style.backgroundPosition = '';
      body.style.backgroundAttachment = '';
    }
  }, [theme, background.type, background.color, background.image, background.overlay, site.favicon]);

  return null;
};

export default ThemeLayer;
