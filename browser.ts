export const HARAJ = 'https://haraj.com.sa/';
export const STORAGE_KEY = 'shamel.browser.v1';
export type Tab = { id: string; url: string; loadUrl: string; title: string };
export type Favorite = { id: string; title: string; url: string };
export type BrowserState = {
  version: 1; tabs: Tab[]; activeId: string; home: boolean; favorites: Favorite[];
  split: { enabled: boolean; topId: string; bottomId: string; ratio: number; expandedId: string | null };
};
let sequence = 0;
export const newId = () => `${Date.now().toString(36)}-${(++sequence).toString(36)}`;
export const blankTab = (): Tab => ({ id: newId(), url: '', loadUrl: '', title: 'تبويب جديد' });
export function initialState(): BrowserState {
  const tab = blankTab();
  return { version: 1, tabs: [tab], activeId: tab.id, home: true,
    favorites: [{ id: 'haraj', title: 'حراج', url: HARAJ }],
    split: { enabled: false, topId: tab.id, bottomId: '', ratio: 0.5, expandedId: null } };
}
export function webUrl(raw: string): string | null {
  try { const u = new URL(raw); return ['https:', 'http:'].includes(u.protocol) && !u.username && !u.password ? u.href : null; }
  catch { return null; }
}
export function resolveAddress(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  if (/^[a-z][a-z\d+.-]*:/i.test(value) && !/^https?:/i.test(value)) return null;
  if (/^https?:\/\//i.test(value)) return webUrl(value);
  if (!/\s/.test(value) && (value.includes('.') || /^localhost(?::\d+)?(?:\/|$)/i.test(value))) return webUrl(`https://${value}`);
  return `https://www.google.com/search?q=${encodeURIComponent(value)}`;
}
const secretParameter = /^(?:code|access_token|refresh_token|id_token|token|password|passwd|otp|verification_code|authorization|auth_token|session_token)$/i;
export function persistableUrl(raw: string): string {
  const safe = webUrl(raw); if (!safe) return '';
  const url = new URL(safe);
  for (const name of [...url.searchParams.keys()]) if (secretParameter.test(name)) url.searchParams.delete(name);
  if (/(?:^#|[?&])(?:code|access_token|id_token|token|password|otp)=/i.test(url.hash)) url.hash = '';
  return url.href;
}
export function ratio(value: number): number { return Math.max(0.2, Math.min(0.8, Number.isFinite(value) ? value : 0.5)); }
export type Action =
  | { type: 'home' | 'browser' | 'split' | 'unsplit' | 'new' }
  | { type: 'open'; url: string; newTab?: boolean }
  | { type: 'select' | 'close' | 'expand'; id: string }
  | { type: 'navigated'; id: string; url: string; title?: string }
  | { type: 'ratio'; value: number }
  | { type: 'favorite'; title: string; url: string }
  | { type: 'removeFavorite'; id: string };
export function reducer(state: BrowserState, action: Action): BrowserState {
  switch (action.type) {
    case 'home': return { ...state, home: true };
    case 'browser': return { ...state, home: false };
    case 'new': {
      const tab = blankTab();
      return reducer({ ...state, tabs: [...state.tabs, tab] }, { type: 'select', id: tab.id });
    }
    case 'open': {
      const url = webUrl(action.url); if (!url) return state;
      if (action.newTab) {
        const tab = { ...blankTab(), url, loadUrl: url, title: new URL(url).hostname };
        return reducer({ ...state, tabs: [...state.tabs, tab] }, { type: 'select', id: tab.id });
      }
      return { ...state, home: false, tabs: state.tabs.map(t => t.id === state.activeId ? { ...t, url, loadUrl: url } : t) };
    }
    case 'select': {
      if (!state.tabs.some(t => t.id === action.id)) return state;
      if (state.activeId === action.id && !state.home) return state;
      let split = state.split;
      if (split.enabled && action.id !== split.topId && action.id !== split.bottomId) {
        split = state.activeId === split.bottomId ? { ...split, bottomId: action.id } : { ...split, topId: action.id };
      }
      if (split.expandedId) split = { ...split, expandedId: action.id };
      return { ...state, home: false, activeId: action.id, split };
    }
    case 'close': {
      let tabs = state.tabs.filter(t => t.id !== action.id); if (!tabs.length) tabs = [blankTab()];
      const activeId = tabs.some(t => t.id === state.activeId) ? state.activeId : tabs[0]!.id;
      const topId = tabs.some(t => t.id === state.split.topId) ? state.split.topId : activeId;
      const bottomId = tabs.some(t => t.id === state.split.bottomId && t.id !== topId) ? state.split.bottomId : tabs.find(t => t.id !== topId)?.id || '';
      return { ...state, tabs, activeId, split: { ...state.split, topId, bottomId, enabled: state.split.enabled && !!bottomId, expandedId: state.split.expandedId === action.id ? null : state.split.expandedId } };
    }
    case 'split': {
      const tabs = [...state.tabs];
      const topId = state.activeId;
      let bottomId = tabs.find(t => t.id !== topId)?.id;
      if (!bottomId) { const t = blankTab(); tabs.push(t); bottomId = t.id; }
      return { ...state, tabs, home: false, split: { enabled: true, topId, bottomId, ratio: state.split.ratio, expandedId: null } };
    }
    case 'unsplit': return { ...state, split: { ...state.split, enabled: false, expandedId: null } };
    case 'expand': return { ...state, activeId: action.id, split: { ...state.split, expandedId: state.split.expandedId === action.id ? null : action.id } };
    case 'ratio': return { ...state, split: { ...state.split, ratio: ratio(action.value) } };
    case 'navigated': {
      const url = webUrl(action.url); if (!url) return state;
      return { ...state, tabs: state.tabs.map(t => t.id === action.id ? { ...t, url, title: action.title || t.title } : t) };
    }
    case 'favorite': {
      const url = persistableUrl(action.url); if (!url || state.favorites.some(f => f.url === url)) return state;
      return { ...state, favorites: [...state.favorites, { id: newId(), title: action.title.trim().slice(0, 80) || new URL(url).hostname, url }] };
    }
    case 'removeFavorite': return { ...state, favorites: state.favorites.filter(f => f.id !== action.id) };
  }
}
// Only navigation metadata is serialized; never cookies, form fields, passwords or page HTML.
export function serialize(state: BrowserState): string {
  return JSON.stringify({ ...state, tabs: state.tabs.map(t => ({ id: t.id, url: persistableUrl(t.url), title: t.title.slice(0, 160) })), favorites: state.favorites.map(f => ({ ...f, url: persistableUrl(f.url) })) });
}
export function restore(raw: string | null): BrowserState {
  if (!raw) return initialState();
  try {
    const data = JSON.parse(raw);
    if (data.version !== 1 || !Array.isArray(data.tabs)) return initialState();
    const used = new Set<string>();
    const tabs: Tab[] = data.tabs.filter((t: any) => t && typeof t.id === 'string' && typeof t.url === 'string')
      .filter((t: any) => { if (used.has(t.id)) return false; used.add(t.id); return true; })
      .map((t: any) => { const url = persistableUrl(t.url); return { id: t.id, url, loadUrl: url, title: typeof t.title === 'string' ? t.title.slice(0, 160) : 'تبويب' }; });
    if (!tabs.length) return initialState();
    const activeId = tabs.some(t => t.id === data.activeId) ? data.activeId : tabs[0]!.id;
    const topId = tabs.some(t => t.id === data.split?.topId) ? data.split.topId : activeId;
    const bottomId = tabs.find(t => t.id === data.split?.bottomId && t.id !== topId)?.id || tabs.find(t => t.id !== topId)?.id || '';
    const favorites: Favorite[] = Array.isArray(data.favorites) ? data.favorites.filter((f: any) => f && typeof f.id === 'string' && typeof f.title === 'string' && typeof f.url === 'string' && webUrl(f.url))
      .map((f: any) => ({ id: f.id, title: f.title.slice(0, 80), url: persistableUrl(f.url) })) : initialState().favorites;
    return { version: 1, tabs, activeId, home: !!data.home, favorites,
      split: { enabled: !!data.split?.enabled && !!bottomId, topId, bottomId, ratio: ratio(data.split?.ratio), expandedId: [topId, bottomId].includes(data.split?.expandedId) ? data.split.expandedId : null } };
  } catch { return initialState(); }
}
