import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

export function leggiConfig() {
  let locale = {};
  try { locale = JSON.parse(localStorage.getItem('paghetta_config') || '{}'); } catch (e) { locale = {}; }
  const base = window.PAGHETTA_CONFIG || {};
  const url = String(locale.SUPABASE_URL || base.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = String(locale.SUPABASE_ANON_KEY || base.SUPABASE_ANON_KEY || '').trim();
  return { url, key, pronta: Boolean(url && key) };
}

export const cfg = leggiConfig();
export const sb = cfg.pronta
  ? createClient(cfg.url, cfg.key, { db: { schema: 'paghetta' }, auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
  : null;

export const $ = (sel) => document.querySelector(sel);
export const $$ = (sel) => Array.from(document.querySelectorAll(sel));

export function esc(testo) {
  return String(testo == null ? '' : testo)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function avviso(messaggio, tipo = 'ok') {
  let box = document.getElementById('toast');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toast';
    box.className = 'toast';
    document.body.appendChild(box);
  }
  box.textContent = messaggio;
  box.dataset.tipo = tipo;
  box.classList.add('visibile');
  clearTimeout(box._t);
  box._t = setTimeout(() => box.classList.remove('visibile'), 3200);
}

export function festa() {
  const colori = ['🎉', '⭐', '🪙', '✨', '🎊', '💛'];
  const box = document.createElement('div');
  box.className = 'festa';
  for (let i = 0; i < 22; i++) {
    const s = document.createElement('span');
    s.textContent = colori[Math.floor(Math.random() * colori.length)];
    s.style.left = Math.random() * 100 + '%';
    s.style.animationDelay = (Math.random() * 0.5).toFixed(2) + 's';
    s.style.fontSize = (16 + Math.random() * 18).toFixed(0) + 'px';
    box.appendChild(s);
  }
  document.body.appendChild(box);
  setTimeout(() => box.remove(), 2200);
}

export function richiediConfig() {
  if (cfg.pronta) return true;
  location.replace('./setup.html');
  return false;
}

export function registraSW() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }
}

export const EMOJI_MISSIONI = ['🛏️','📚','🧸','🦷','🧺','🐕','🍽️','🧹','🎒','🚿','📖','🧦','🌱','🚲','🎹'];
export const EMOJI_PREMI = ['🎮','🍕','🍦','🎬','🚲','🧸','🍫','🏊','🎡','📱','⚽','🍿'];
export const AVATAR = ['🦊','🐼','🐯','🦁','🐸','🐧','🦄','🐨','🐙','🦖','🐝','🐳'];
