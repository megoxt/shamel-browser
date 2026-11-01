import embeddedRules from './price-rules.json';

export type StoreId = 'haraj' | 'noon' | 'jarir';
export type ProductCondition = 'new' | 'used' | 'unknown';
export type PriceSource = 'search-jsonld' | 'page-jsonld' | 'page-metadata' | 'page-dom';

export type ProductOffer = {
  id: string;
  name: string;
  model?: string;
  capacity?: string;
  color?: string;
  store: StoreId;
  storeName: string;
  seller?: string;
  price: number;
  currency: 'SAR';
  shippingCost?: number;
  checkedAt: string;
  image?: string;
  url: string;
  condition: ProductCondition;
  source: PriceSource;
  confidence: 'high' | 'review';
};

export type SourceSearchStatus = {
  id: StoreId;
  name: string;
  status: 'success' | 'empty' | 'manual' | 'blocked' | 'error';
  message: string;
  searchUrl: string;
  resultCount: number;
};

export type ProductSearchReport = {
  query: string;
  checkedAt: string;
  offers: ProductOffer[];
  sources: SourceSearchStatus[];
};

export type ExtractionRule = {
  id: StoreId;
  name: string;
  domains: string[];
  nameSelectors: string[];
  priceSelectors: string[];
  imageSelectors: string[];
  currency: 'SAR';
  version: number;
  updatedAt: string;
};

export type ExtractedProductCandidate = {
  requestId: string;
  name: string;
  model?: string;
  seller?: string;
  prices: number[];
  currency: 'SAR';
  shippingCost?: number;
  image?: string;
  url: string;
  condition: ProductCondition;
  source: Exclude<PriceSource, 'search-jsonld'>;
  confidence: 'high' | 'review';
  store: StoreId;
  storeName: string;
};

type JsonRecord = Record<string, unknown>;

const selectorIsSafe = (selector: string) => selector.length > 0
  && selector.length <= 160
  && !/(?:script|iframe|form|input|textarea|password|otp|cookie|storage)/i.test(selector);

export function validateExtractionRules(raw: unknown): ExtractionRule[] {
  if (!Array.isArray(raw)) return [];
  const validIds = new Set<StoreId>(['haraj', 'noon', 'jarir']);
  return raw.flatMap(value => {
    if (!value || typeof value !== 'object') return [];
    const rule = value as Partial<ExtractionRule>;
    if (!rule.id || !validIds.has(rule.id) || typeof rule.name !== 'string' || rule.currency !== 'SAR') return [];
    if (!Number.isInteger(rule.version) || (rule.version || 0) < 1 || !rule.updatedAt || Number.isNaN(Date.parse(rule.updatedAt))) return [];
    const domains = Array.isArray(rule.domains) ? rule.domains.filter(domain => typeof domain === 'string' && /^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(domain)) : [];
    const selectors = (items: unknown) => Array.isArray(items) ? items.filter((item): item is string => typeof item === 'string' && selectorIsSafe(item)) : [];
    const nameSelectors = selectors(rule.nameSelectors);
    const priceSelectors = selectors(rule.priceSelectors);
    const imageSelectors = selectors(rule.imageSelectors);
    if (!domains.length || !nameSelectors.length || !priceSelectors.length || !imageSelectors.length) return [];
    return [{ id: rule.id, name: rule.name.slice(0, 40), domains, nameSelectors, priceSelectors, imageSelectors, currency: 'SAR', version: rule.version!, updatedAt: rule.updatedAt }];
  });
}

export const EXTRACTION_RULES = validateExtractionRules(embeddedRules);

export function mergeExtractionRuleUpdate(current: ExtractionRule[], rawUpdate: unknown): { rules: ExtractionRule[]; applied: boolean } {
  const updates = validateExtractionRules(rawUpdate);
  if (!updates.length) return { rules: current, applied: false };
  let applied = false;
  const rules = current.map(existing => {
    const update = updates.find(item => item.id === existing.id);
    if (!update || update.version <= existing.version || Date.parse(update.updatedAt) <= Date.parse(existing.updatedAt)) return existing;
    if (update.domains.some(domain => !existing.domains.includes(domain))) return existing;
    applied = true;
    return update;
  });
  return { rules, applied };
}

const normalizeArabic = (value: string) => value
  .toLowerCase()
  .normalize('NFKD')
  .replace(/[\u064b-\u065f\u0670]/g, '')
  .replace(/[إأآٱ]/g, 'ا')
  .replace(/ى/g, 'ي')
  .replace(/ة/g, 'ه')
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .trim();

const tokens = (value: string) => normalizeArabic(value).split(/\s+/).filter(token => token.length > 1 || /^\d+$/.test(token));
const accessoryWords = new Set(['كفر', 'جراب', 'شاحن', 'وصله', 'واقي', 'حمايه', 'استيكر', 'غطاء', 'case', 'charger', 'cable']);

export class ProductMatcher {
  static score(query: string, name: string, description = ''): number {
    const queryTokens = tokens(query);
    if (!queryTokens.length) return 0;
    const titleTokens = new Set(tokens(`${name} ${description.slice(0, 240)}`));
    if ([...titleTokens].some(token => accessoryWords.has(token)) && !queryTokens.some(token => accessoryWords.has(token))) return 0;
    const matched = queryTokens.filter(token => titleTokens.has(token)).length;
    return matched / queryTokens.length;
  }
}

export class PriceNormalizer {
  static price(value: unknown): number | null {
    if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? Math.round(value * 100) / 100 : null;
    if (typeof value !== 'string') return null;
    const normalized = value.replace(/[٬,\s]/g, '').replace(/[٫]/g, '.').replace(/[^\d.]/g, '');
    const parsed = Number.parseFloat(normalized);
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 100) / 100 : null;
  }

  static condition(value: string): ProductCondition {
    if (/(?:مستعمل|استخدام|مستخدم|بطاريه|battery|used|pre.?owned)/i.test(value)) return 'used';
    if (/(?:جديد|بالكرتون|لم يستخدم|new|sealed)/i.test(value)) return 'new';
    return 'unknown';
  }

  static capacity(value: string): string | undefined {
    return value.match(/(128|256|512)\s*(?:GB|جيجا|جيجابايت|قيقا)/i)?.[0]
      || value.match(/(1)\s*(?:TB|تيرا|تيرابايت)/i)?.[0];
  }

  static model(value: string): string | undefined {
    return value.match(/(?:iPhone|ايفون|آيفون)\s*\d+(?:\s*(?:Pro\s*Max|Pro|Plus|برو\s*ماكس|برو|بلس))?/i)?.[0];
  }

  static color(value: string): string | undefined {
    return value.match(/(?:اسود|أسود|ابيض|أبيض|وردي|ذهبي|ازرق|أزرق|اخضر|أخضر|تيتانيوم|Black|White|Pink|Blue|Green|Titanium)/i)?.[0];
  }
}

export function extractJsonLd(html: string): unknown[] {
  const values: unknown[] = [];
  const pattern = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html))) {
    try { values.push(JSON.parse(match[1]!.trim())); } catch { /* Ignore malformed blocks from the source page. */ }
  }
  return values;
}

const asRecord = (value: unknown): JsonRecord | null => value && typeof value === 'object' ? value as JsonRecord : null;
const firstString = (value: unknown): string | undefined => typeof value === 'string' ? value : Array.isArray(value) ? value.find(item => typeof item === 'string') : undefined;

function searchItemLists(value: unknown, output: JsonRecord[]): void {
  if (Array.isArray(value)) { value.forEach(item => searchItemLists(item, output)); return; }
  const record = asRecord(value);
  if (!record) return;
  const type = record['@type'];
  if (type === 'ItemList' && Array.isArray(record.itemListElement)) output.push(record);
  Object.values(record).forEach(child => searchItemLists(child, output));
}

function safeHttpUrl(value: unknown, domains?: string[]): string | undefined {
  if (typeof value !== 'string') return undefined;
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return undefined;
    if (domains && !domains.some(domain => url.hostname === domain || url.hostname.endsWith(`.${domain}`))) return undefined;
    return url.href;
  } catch { return undefined; }
}

export function parseHarajSearchHtml(html: string, query: string, checkedAt = new Date().toISOString()): ProductOffer[] {
  const lists: JsonRecord[] = [];
  extractJsonLd(html).forEach(value => searchItemLists(value, lists));
  const seen = new Set<string>();
  const offers: ProductOffer[] = [];
  for (const list of lists) {
    for (const entry of Array.isArray(list.itemListElement) ? list.itemListElement : []) {
      const item = asRecord(asRecord(entry)?.item);
      if (!item) continue;
      const url = safeHttpUrl(item.url, ['haraj.com.sa']);
      const name = typeof item.name === 'string' ? item.name.trim().slice(0, 240) : '';
      const description = typeof item.description === 'string' ? item.description : '';
      const offer = asRecord(Array.isArray(item.offers) ? item.offers[0] : item.offers);
      const price = PriceNormalizer.price(offer?.price);
      if (!url || !name || !price || seen.has(url) || ProductMatcher.score(query, name, description) < 0.65) continue;
      const seller = asRecord(offer?.seller)?.name;
      const image = safeHttpUrl(firstString(item.image));
      const combined = `${name} ${description}`;
      seen.add(url);
      offers.push({
        id: `haraj:${url}`,
        name,
        model: PriceNormalizer.model(combined),
        capacity: PriceNormalizer.capacity(combined),
        color: PriceNormalizer.color(combined),
        store: 'haraj',
        storeName: 'حراج',
        seller: typeof seller === 'string' ? seller.slice(0, 100) : undefined,
        price,
        currency: 'SAR',
        checkedAt,
        image,
        url,
        condition: PriceNormalizer.condition(combined),
        source: 'search-jsonld',
        confidence: 'high',
      });
    }
  }
  return offers.sort((a, b) => a.price - b.price).slice(0, 20);
}

export interface StoreConnector {
  id: StoreId;
  name: string;
  automatic: boolean;
  domains: string[];
  searchUrl(query: string): string;
  search(query: string, checkedAt: string): Promise<ProductOffer[]>;
}

export const STORE_CONNECTORS: StoreConnector[] = [
  {
    id: 'haraj', name: 'حراج', automatic: true, domains: ['haraj.com.sa'],
    searchUrl: query => `https://haraj.com.sa/search/${encodeURIComponent(query)}/`,
    async search(query, checkedAt) {
      const response = await fetch(this.searchUrl(query), { headers: { Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'ar-SA,ar;q=0.9' } });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return parseHarajSearchHtml(await response.text(), query, checkedAt);
    },
  },
  {
    id: 'noon', name: 'نون', automatic: false, domains: ['noon.com', 'supermall.noon.com'],
    searchUrl: query => `https://www.noon.com/saudi-ar/search?q=${encodeURIComponent(query)}`,
    async search() { return []; },
  },
  {
    id: 'jarir', name: 'جرير', automatic: false, domains: ['jarir.com'],
    searchUrl: query => `https://www.jarir.com/sa-en/catalogsearch/result/?q=${encodeURIComponent(query)}`,
    async search() { return []; },
  },
];

export class ProductSearchService {
  static async search(query: string): Promise<ProductSearchReport> {
    const normalized = query.trim().slice(0, 120);
    if (normalized.length < 2) throw new Error('اكتب حرفين على الأقل للبحث.');
    const checkedAt = new Date().toISOString();
    const sources: SourceSearchStatus[] = [];
    const offers: ProductOffer[] = [];
    for (const connector of STORE_CONNECTORS) {
      const searchUrl = connector.searchUrl(normalized);
      if (!connector.automatic) {
        sources.push({ id: connector.id, name: connector.name, status: 'manual', message: 'البحث التلقائي غير متاح بصورة موثوقة؛ افتح البحث الرسمي ثم أضف المنتج من صفحته.', searchUrl, resultCount: 0 });
        continue;
      }
      try {
        const found = await connector.search(normalized, checkedAt);
        offers.push(...found);
        sources.push({ id: connector.id, name: connector.name, status: found.length ? 'success' : 'empty', message: found.length ? `تم جلب ${found.length} عرضًا من JSON‑LD الرسمي.` : 'لم تُرجع الصفحة عروضًا مطابقة بأسعار مؤكدة.', searchUrl, resultCount: found.length });
      } catch (error) {
        const message = error instanceof Error ? error.message : 'فشل غير معروف';
        sources.push({ id: connector.id, name: connector.name, status: /403|429/.test(message) ? 'blocked' : 'error', message: `تعذر البحث التلقائي: ${message}`, searchUrl, resultCount: 0 });
      }
    }
    return { query: normalized, checkedAt, offers: offers.sort((a, b) => a.price - b.price), sources };
  }
}

export function ruleForUrl(rawUrl: string): ExtractionRule | null {
  try {
    const host = new URL(rawUrl).hostname;
    return EXTRACTION_RULES.find(rule => rule.domains.some(domain => host === domain || host.endsWith(`.${domain}`))) || null;
  } catch { return null; }
}

export function buildProductExtractionScript(requestId: string, rule: ExtractionRule): string {
  const config = JSON.stringify({ requestId, rule });
  return `(function(){
    var cfg=${config};
    function txt(v){return typeof v==='string'?v.replace(/\\s+/g,' ').trim().slice(0,300):'';}
    function num(v){var n=parseFloat(String(v==null?'':v).replace(/[٬,\\s]/g,'').replace('٫','.').replace(/[^0-9.]/g,''));return isFinite(n)&&n>0?Math.round(n*100)/100:null;}
    function meta(key){var el=document.querySelector('meta[property="'+key+'"],meta[name="'+key+'"]');return el?(el.content||''):'';}
    function first(selectors,attr){for(var i=0;i<selectors.length;i++){try{var el=document.querySelector(selectors[i]);if(el){var v=attr?(el.getAttribute(attr)||el[attr]):el.textContent;if(txt(v))return txt(v);}}catch(_){}}return '';}
    function allPrices(v,out){if(Array.isArray(v)){v.forEach(function(x){allPrices(x,out);});return;}if(!v||typeof v!=='object')return;if(v.price!=null){var p=num(v.price);if(p)out.push(p);}if(v.lowPrice!=null){var l=num(v.lowPrice);if(l)out.push(l);}if(v.highPrice!=null){var h=num(v.highPrice);if(h)out.push(h);}}
    function findProduct(v){if(Array.isArray(v)){for(var i=0;i<v.length;i++){var p=findProduct(v[i]);if(p)return p;}return null;}if(!v||typeof v!=='object')return null;var t=v['@type'];if(t==='Product'||(Array.isArray(t)&&t.indexOf('Product')>=0))return v;for(var k in v){if(Object.prototype.hasOwnProperty.call(v,k)){var child=findProduct(v[k]);if(child)return child;}}return null;}
    var product=null;
    var blocks=document.querySelectorAll('script[type="application/ld+json"]');
    for(var i=0;i<blocks.length&&!product;i++){try{product=findProduct(JSON.parse(blocks[i].textContent||''));}catch(_){}}
    var prices=[];if(product)allPrices(product.offers,prices);
    var domPrice=first(cfg.rule.priceSelectors,'content')||first(cfg.rule.priceSelectors,null)||meta('product:price:amount');
    var parsedDom=num(domPrice);if(parsedDom)prices.push(parsedDom);
    prices=prices.filter(function(v,i,a){return a.indexOf(v)===i;}).sort(function(a,b){return a-b;});
    var offer=product&&Array.isArray(product.offers)?product.offers[0]:(product&&product.offers)||null;
    var seller=offer&&offer.seller?(typeof offer.seller==='string'?offer.seller:offer.seller.name):'';
    var image=product&&product.image?(Array.isArray(product.image)?product.image[0]:product.image):'';
    image=txt(image)||meta('og:image')||first(cfg.rule.imageSelectors,'content')||first(cfg.rule.imageSelectors,'src');
    var name=txt(product&&product.name)||meta('og:title')||first(cfg.rule.nameSelectors,'content')||first(cfg.rule.nameSelectors,null)||txt(document.title);
    var model=txt(product&&(product.model||product.mpn||product.sku));
    var currency=txt(offer&&offer.priceCurrency)||meta('product:price:currency')||cfg.rule.currency;
    var shipping=offer&&offer.shippingDetails&&offer.shippingDetails.shippingRate?num(offer.shippingDetails.shippingRate.value):null;
    var itemCondition=txt(product&&product.itemCondition);
    var condition=/UsedCondition/i.test(itemCondition)?'used':/NewCondition/i.test(itemCondition)?'new':'unknown';
    var source=product?'page-jsonld':(meta('og:title')||meta('product:price:amount')?'page-metadata':'page-dom');
    var payload={type:'SHAMEL_PRODUCT_EXTRACT_V1',requestId:cfg.requestId,pageUrl:location.href,name:name,model:model,seller:txt(seller),prices:prices,currency:currency,shippingCost:shipping,image:image,condition:condition,source:source,confidence:product&&name&&prices.length===1?'high':'review'};
    window.ReactNativeWebView.postMessage(JSON.stringify(payload));
  })();true;`;
}

export function parseExtractionMessage(data: string, expectedRequestId: string, expectedTabUrl: string): ExtractedProductCandidate | null {
  try {
    const value = JSON.parse(data) as JsonRecord;
    if (value.type !== 'SHAMEL_PRODUCT_EXTRACT_V1' || value.requestId !== expectedRequestId || typeof value.pageUrl !== 'string') return null;
    const rule = ruleForUrl(value.pageUrl);
    const expectedRule = ruleForUrl(expectedTabUrl);
    if (!rule || !expectedRule || rule.id !== expectedRule.id) return null;
    const page = new URL(value.pageUrl);
    const expected = new URL(expectedTabUrl);
    if (page.hostname !== expected.hostname && !rule.domains.some(domain => page.hostname.endsWith(`.${domain}`) && expected.hostname.endsWith(`.${domain}`))) return null;
    const name = typeof value.name === 'string' ? value.name.trim().slice(0, 240) : '';
    const prices = Array.isArray(value.prices) ? value.prices.map(PriceNormalizer.price).filter((price): price is number => price !== null).slice(0, 8) : [];
    const currency = typeof value.currency === 'string' ? value.currency.replace(/\s+/g, '').toUpperCase() : 'SAR';
    if (!['SAR', 'SR', 'ر.س', 'ريال'].includes(currency)) return null;
    const image = safeHttpUrl(value.image);
    const url = safeHttpUrl(value.pageUrl, rule.domains);
    if (!name || !url) return null;
    const source = ['page-jsonld', 'page-metadata', 'page-dom'].includes(String(value.source)) ? value.source as ExtractedProductCandidate['source'] : 'page-dom';
    const condition = ['new', 'used'].includes(String(value.condition)) ? value.condition as ProductCondition : PriceNormalizer.condition(name);
    return {
      requestId: expectedRequestId,
      name,
      model: typeof value.model === 'string' ? value.model.trim().slice(0, 120) || undefined : undefined,
      seller: typeof value.seller === 'string' ? value.seller.trim().slice(0, 100) || undefined : undefined,
      prices,
      currency: 'SAR',
      shippingCost: PriceNormalizer.price(value.shippingCost) || undefined,
      image,
      url,
      condition,
      source,
      confidence: value.confidence === 'high' && prices.length === 1 ? 'high' : 'review',
      store: rule.id,
      storeName: rule.name,
    };
  } catch { return null; }
}
