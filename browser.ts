export const HARAJ = 'https://haraj.com.sa/';
export const STORAGE_KEY = 'shamel.browser.v1';

export type Tab = { id: string; url: string; loadUrl: string; title: string };
export type Favorite = { id: string; title: string; url: string };
export type SplitOrientation = 'stacked' | 'side-by-side';
export type SplitBox = { top: number; left: number; width: number; height: number };
export const MOBILE_LAYOUT_WIDTH = 390;
export type BrowserState = {
  version: 2;
  tabs: Tab[];
  activeId: string;
  home: boolean;
  favorites: Favorite[];
  split: {
    enabled: boolean;
    topId: string;
    bottomId: string;
    ratio: number;
    orientation: SplitOrientation;
    fitTop: boolean;
    fitBottom: boolean;
    expandedId: string | null;
  };
};

export const QUICK_SITES: Favorite[] = [
  { id: 'quick-haraj', title: 'حراج', url: HARAJ },
  { id: 'quick-google', title: 'Google', url: 'https://www.google.com/' },
  { id: 'quick-youtube', title: 'YouTube', url: 'https://www.youtube.com/' },
  { id: 'quick-maps', title: 'خرائط Google', url: 'https://www.google.com/maps' },
  { id: 'quick-wikipedia', title: 'ويكيبيديا', url: 'https://ar.wikipedia.org/' },
  { id: 'quick-noon', title: 'نون', url: 'https://www.noon.com/saudi-ar/' },
];

let sequence = 0;
export const newId = () => `${Date.now().toString(36)}-${(++sequence).toString(36)}`;
export const blankTab = (): Tab => ({ id: newId(), url: '', loadUrl: '', title: 'تبويب جديد' });

export function initialState(): BrowserState {
  const tab = blankTab();
  return {
    version: 2,
    tabs: [tab],
    activeId: tab.id,
    home: true,
    favorites: QUICK_SITES.map(site => ({ ...site })),
    split: {
      enabled: false,
      topId: tab.id,
      bottomId: '',
      ratio: 0.5,
      orientation: 'stacked',
      fitTop: true,
      fitBottom: true,
      expandedId: null,
    },
  };
}

export function webUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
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
  const safe = webUrl(raw);
  if (!safe) return '';
  const url = new URL(safe);
  for (const name of [...url.searchParams.keys()]) if (secretParameter.test(name)) url.searchParams.delete(name);
  if (/(?:^#|[?&])(?:code|access_token|id_token|token|password|otp)=/i.test(url.hash)) url.hash = '';
  return url.href;
}

export function ratio(value: number): number {
  return Math.max(0.2, Math.min(0.8, Number.isFinite(value) ? value : 0.5));
}

export function splitOrientation(value: unknown): SplitOrientation {
  return value === 'side-by-side' ? 'side-by-side' : 'stacked';
}

export function fitPageScale(viewportWidth: number, enabled: boolean, layoutWidth = MOBILE_LAYOUT_WIDTH): number {
  if (!enabled || !Number.isFinite(viewportWidth) || viewportWidth <= 0 || !Number.isFinite(layoutWidth) || layoutWidth <= 0) return 1;
  return Math.max(0.1, Math.min(1, viewportWidth / layoutWidth));
}

// In side-by-side mode the primary (topId) pane is intentionally on the right
// to match the Arabic RTL interface, while bottomId is on the left.
export function splitBoxes(
  orientation: SplitOrientation,
  value: number,
  sceneWidth: number,
  sceneHeight: number,
  dividerSize: number,
): { primary: SplitBox; secondary: SplitBox; divider: SplitBox } {
  const safeWidth = Math.max(0, sceneWidth);
  const safeHeight = Math.max(0, sceneHeight);
  const safeDivider = Math.min(Math.max(0, dividerSize), orientation === 'stacked' ? safeHeight : safeWidth);
  const share = ratio(value);

  if (orientation === 'side-by-side') {
    const available = Math.max(0, safeWidth - safeDivider);
    const primaryWidth = Math.round(available * share);
    const secondaryWidth = available - primaryWidth;
    return {
      primary: { top: 0, left: secondaryWidth + safeDivider, width: primaryWidth, height: safeHeight },
      secondary: { top: 0, left: 0, width: secondaryWidth, height: safeHeight },
      divider: { top: 0, left: secondaryWidth, width: safeDivider, height: safeHeight },
    };
  }

  const available = Math.max(0, safeHeight - safeDivider);
  const primaryHeight = Math.round(available * share);
  const secondaryHeight = available - primaryHeight;
  return {
    primary: { top: 0, left: 0, width: safeWidth, height: primaryHeight },
    secondary: { top: primaryHeight + safeDivider, left: 0, width: safeWidth, height: secondaryHeight },
    divider: { top: primaryHeight, left: 0, width: safeWidth, height: safeDivider },
  };
}

export type Action =
  | { type: 'home' | 'browser' | 'split' | 'unsplit' | 'new' | 'swapPanes' | 'toggleSplitOrientation' }
  | { type: 'open'; url: string; newTab?: boolean }
  | { type: 'select' | 'close' | 'expand'; id: string }
  | { type: 'assignPane'; pane: 'top' | 'bottom'; id: string }
  | { type: 'navigated'; id: string; url: string; title?: string }
  | { type: 'ratio'; value: number }
  | { type: 'splitOrientation'; orientation: SplitOrientation }
  | { type: 'togglePaneFit'; pane: 'top' | 'bottom' }
  | { type: 'favorite'; title: string; url: string }
  | { type: 'updateFavorite'; id: string; title: string; url: string }
  | { type: 'moveFavorite'; id: string; direction: -1 | 1 }
  | { type: 'removeFavorite'; id: string };

const parked = (tab: Tab): Tab => tab.loadUrl === tab.url ? tab : { ...tab, loadUrl: tab.url };

export function reducer(state: BrowserState, action: Action): BrowserState {
  switch (action.type) {
    case 'home':
      return { ...state, home: true };
    case 'browser':
      return { ...state, home: false };
    case 'new': {
      const tab = blankTab();
      return reducer({ ...state, tabs: [...state.tabs, tab] }, { type: 'select', id: tab.id });
    }
    case 'open': {
      const url = webUrl(action.url);
      if (!url) return state;
      if (action.newTab) {
        const tab = { ...blankTab(), url, loadUrl: url, title: new URL(url).hostname };
        return reducer({ ...state, tabs: [...state.tabs, tab] }, { type: 'select', id: tab.id });
      }
      return {
        ...state,
        home: false,
        tabs: state.tabs.map(tab => tab.id === state.activeId ? { ...tab, url, loadUrl: url } : tab),
      };
    }
    case 'select': {
      if (!state.tabs.some(tab => tab.id === action.id)) return state;
      if (state.activeId === action.id && !state.home) return state;
      let tabs = state.tabs;
      let split = state.split;
      if (split.enabled) {
        if (action.id !== split.topId && action.id !== split.bottomId) {
          const pane = state.activeId === split.bottomId ? 'bottom' : 'top';
          const replacedId = pane === 'top' ? split.topId : split.bottomId;
          tabs = tabs.map(tab => tab.id === replacedId ? parked(tab) : tab);
          split = pane === 'top' ? { ...split, topId: action.id } : { ...split, bottomId: action.id };
        }
        if (split.expandedId) split = { ...split, expandedId: action.id };
      } else if (state.activeId !== action.id) {
        tabs = tabs.map(tab => tab.id === state.activeId ? parked(tab) : tab);
      }
      return { ...state, tabs, home: false, activeId: action.id, split };
    }
    case 'assignPane': {
      if (!state.split.enabled || !state.tabs.some(tab => tab.id === action.id)) return state;
      const targetKey = action.pane === 'top' ? 'topId' : 'bottomId';
      const otherKey = action.pane === 'top' ? 'bottomId' : 'topId';
      const replacedId = state.split[targetKey];
      if (replacedId === action.id) return { ...state, activeId: action.id, home: false };
      if (state.split[otherKey] === action.id) return reducer(state, { type: 'swapPanes' });
      const split = {
        ...state.split,
        [targetKey]: action.id,
        expandedId: state.split.expandedId === replacedId ? action.id : state.split.expandedId,
      };
      return {
        ...state,
        tabs: state.tabs.map(tab => tab.id === replacedId ? parked(tab) : tab),
        activeId: action.id,
        home: false,
        split,
      };
    }
    case 'swapPanes':
      return state.split.enabled
        ? { ...state, split: { ...state.split, topId: state.split.bottomId, bottomId: state.split.topId } }
        : state;
    case 'toggleSplitOrientation':
      return {
        ...state,
        split: {
          ...state.split,
          orientation: state.split.orientation === 'stacked' ? 'side-by-side' : 'stacked',
        },
      };
    case 'splitOrientation':
      return { ...state, split: { ...state.split, orientation: action.orientation } };
    case 'togglePaneFit': {
      const key = action.pane === 'top' ? 'fitTop' : 'fitBottom';
      return { ...state, split: { ...state.split, [key]: !state.split[key] } };
    }
    case 'close': {
      let tabs = state.tabs.filter(tab => tab.id !== action.id);
      if (!tabs.length) tabs = [blankTab()];
      const activeId = tabs.some(tab => tab.id === state.activeId) ? state.activeId : tabs[0]!.id;
      const topId = tabs.some(tab => tab.id === state.split.topId) ? state.split.topId : activeId;
      const bottomId = tabs.some(tab => tab.id === state.split.bottomId && tab.id !== topId)
        ? state.split.bottomId
        : tabs.find(tab => tab.id !== topId)?.id || '';
      const enabled = state.split.enabled && !!bottomId;
      const expandedId = enabled && state.split.expandedId && [topId, bottomId].includes(state.split.expandedId)
        ? state.split.expandedId
        : null;
      return { ...state, tabs, activeId, split: { ...state.split, topId, bottomId, enabled, expandedId } };
    }
    case 'split': {
      const tabs = [...state.tabs];
      const topId = state.activeId;
      let bottomId = tabs.find(tab => tab.id !== topId)?.id;
      if (!bottomId) {
        const tab = blankTab();
        tabs.push(tab);
        bottomId = tab.id;
      }
      return {
        ...state,
        tabs,
        home: false,
        split: {
          enabled: true,
          topId,
          bottomId,
          ratio: state.split.ratio,
          orientation: state.split.orientation,
          fitTop: state.split.fitTop,
          fitBottom: state.split.fitBottom,
          expandedId: null,
        },
      };
    }
    case 'unsplit':
      return {
        ...state,
        tabs: state.tabs.map(tab => tab.id !== state.activeId && [state.split.topId, state.split.bottomId].includes(tab.id) ? parked(tab) : tab),
        split: { ...state.split, enabled: false, expandedId: null },
      };
    case 'expand':
      return { ...state, activeId: action.id, split: { ...state.split, expandedId: state.split.expandedId === action.id ? null : action.id } };
    case 'ratio':
      return { ...state, split: { ...state.split, ratio: ratio(action.value) } };
    case 'navigated': {
      const url = webUrl(action.url);
      if (!url) return state;
      return { ...state, tabs: state.tabs.map(tab => tab.id === action.id ? { ...tab, url, title: action.title || tab.title } : tab) };
    }
    case 'favorite': {
      const url = persistableUrl(action.url);
      if (!url || state.favorites.some(favorite => favorite.url === url)) return state;
      return { ...state, favorites: [...state.favorites, { id: newId(), title: action.title.trim().slice(0, 80) || new URL(url).hostname, url }] };
    }
    case 'updateFavorite': {
      const url = persistableUrl(action.url);
      if (!url || state.favorites.some(favorite => favorite.id !== action.id && favorite.url === url)) return state;
      return {
        ...state,
        favorites: state.favorites.map(favorite => favorite.id === action.id
          ? { ...favorite, title: action.title.trim().slice(0, 80) || new URL(url).hostname, url }
          : favorite),
      };
    }
    case 'moveFavorite': {
      const index = state.favorites.findIndex(favorite => favorite.id === action.id);
      const destination = index + action.direction;
      if (index < 0 || destination < 0 || destination >= state.favorites.length) return state;
      const favorites = [...state.favorites];
      const [favorite] = favorites.splice(index, 1);
      favorites.splice(destination, 0, favorite!);
      return { ...state, favorites };
    }
    case 'removeFavorite':
      return { ...state, favorites: state.favorites.filter(favorite => favorite.id !== action.id) };
  }
}

// Only navigation metadata is serialized; never cookies, form fields, passwords or page HTML.
export function serialize(state: BrowserState): string {
  return JSON.stringify({
    ...state,
    tabs: state.tabs.map(tab => ({ id: tab.id, url: persistableUrl(tab.url), title: tab.title.slice(0, 160) })),
    favorites: state.favorites.map(favorite => ({ ...favorite, url: persistableUrl(favorite.url) })),
  });
}

function restoredFavorites(data: any): Favorite[] {
  const usedIds = new Set<string>();
  const usedUrls = new Set<string>();
  const saved: Favorite[] = Array.isArray(data.favorites) ? data.favorites
    .filter((favorite: any) => favorite && typeof favorite.id === 'string' && typeof favorite.title === 'string' && typeof favorite.url === 'string')
    .map((favorite: any) => ({ id: favorite.id, title: favorite.title.slice(0, 80), url: persistableUrl(favorite.url) }))
    .filter((favorite: Favorite) => {
      if (!favorite.url || usedIds.has(favorite.id) || usedUrls.has(favorite.url)) return false;
      usedIds.add(favorite.id);
      usedUrls.add(favorite.url);
      return true;
    }) : [];

  if (data.version === 1) {
    for (const site of QUICK_SITES) if (!usedUrls.has(site.url)) saved.push({ ...site });
  }
  return data.version === 1 && !saved.length ? QUICK_SITES.map(site => ({ ...site })) : saved;
}

export function restore(raw: string | null): BrowserState {
  if (!raw) return initialState();
  try {
    const data = JSON.parse(raw);
    if (![1, 2].includes(data.version) || !Array.isArray(data.tabs)) return initialState();
    const used = new Set<string>();
    const tabs: Tab[] = data.tabs
      .filter((tab: any) => tab && typeof tab.id === 'string' && typeof tab.url === 'string')
      .filter((tab: any) => {
        if (used.has(tab.id)) return false;
        used.add(tab.id);
        return true;
      })
      .map((tab: any) => {
        const url = persistableUrl(tab.url);
        return { id: tab.id, url, loadUrl: url, title: typeof tab.title === 'string' ? tab.title.slice(0, 160) : 'تبويب' };
      });
    if (!tabs.length) return initialState();

    let activeId = tabs.some(tab => tab.id === data.activeId) ? data.activeId : tabs[0]!.id;
    const topId = tabs.some(tab => tab.id === data.split?.topId) ? data.split.topId : activeId;
    const bottomId = tabs.find(tab => tab.id === data.split?.bottomId && tab.id !== topId)?.id
      || tabs.find(tab => tab.id !== topId)?.id
      || '';
    const splitEnabled = !!data.split?.enabled && !!bottomId;
    if (splitEnabled && ![topId, bottomId].includes(activeId)) activeId = topId;

    return {
      version: 2,
      tabs,
      activeId,
      home: !!data.home,
      favorites: restoredFavorites(data),
      split: {
        enabled: splitEnabled,
        topId,
        bottomId,
        ratio: ratio(data.split?.ratio),
        orientation: splitOrientation(data.split?.orientation),
        fitTop: typeof data.split?.fitTop === 'boolean' ? data.split.fitTop : true,
        fitBottom: typeof data.split?.fitBottom === 'boolean' ? data.split.fitBottom : true,
        expandedId: splitEnabled && [topId, bottomId].includes(data.split?.expandedId) ? data.split.expandedId : null,
      },
    };
  } catch {
    return initialState();
  }
}
