import type { ProductOffer } from './prices';

export const COMPARISON_STORAGE_KEY = 'shamel.comparisons.v1';

function cleanOffer(value: unknown): ProductOffer | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as Partial<ProductOffer>;
  if (typeof item.id !== 'string' || typeof item.name !== 'string' || typeof item.url !== 'string') return null;
  if (!['haraj', 'noon', 'jarir'].includes(String(item.store)) || item.currency !== 'SAR' || typeof item.price !== 'number' || !Number.isFinite(item.price) || item.price <= 0) return null;
  try {
    const url = new URL(item.url);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
  } catch { return null; }
  const checkedAt = typeof item.checkedAt === 'string' && !Number.isNaN(Date.parse(item.checkedAt)) ? item.checkedAt : new Date(0).toISOString();
  return {
    id: item.id.slice(0, 300), name: item.name.trim().slice(0, 240), model: item.model?.slice(0, 120), capacity: item.capacity?.slice(0, 40), color: item.color?.slice(0, 40),
    store: item.store!, storeName: typeof item.storeName === 'string' ? item.storeName.slice(0, 40) : item.store!, seller: item.seller?.slice(0, 100), price: Math.round(item.price * 100) / 100,
    currency: 'SAR', shippingCost: typeof item.shippingCost === 'number' && item.shippingCost >= 0 ? Math.round(item.shippingCost * 100) / 100 : undefined,
    checkedAt, image: typeof item.image === 'string' ? item.image : undefined, url: item.url,
    condition: ['new', 'used'].includes(String(item.condition)) ? item.condition! : 'unknown', source: ['search-jsonld', 'sitemap-jsonld', 'page-jsonld', 'page-metadata', 'page-dom'].includes(String(item.source)) ? item.source! : 'page-dom',
    confidence: item.confidence === 'high' ? 'high' : 'review',
  };
}

export function restoreComparisons(raw: string | null): ProductOffer[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.version !== 1 || !Array.isArray(parsed.items)) return [];
    const seen = new Set<string>();
    return parsed.items.flatMap((value: unknown) => {
      const item = cleanOffer(value);
      if (!item || seen.has(item.url)) return [];
      seen.add(item.url);
      return [item];
    }).slice(0, 100);
  } catch { return []; }
}

export const serializeComparisons = (items: ProductOffer[]) => JSON.stringify({ version: 1, items: items.map(cleanOffer).filter(Boolean) });

export function upsertComparison(items: ProductOffer[], offer: ProductOffer): ProductOffer[] {
  const clean = cleanOffer(offer);
  if (!clean) return items;
  const existing = items.findIndex(item => item.url === clean.url);
  if (existing < 0) return [clean, ...items].slice(0, 100);
  const next = [...items];
  next[existing] = clean;
  return next;
}
