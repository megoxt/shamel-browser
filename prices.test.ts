import test from 'node:test';
import assert from 'node:assert/strict';
import { EXTRACTION_RULES, mergeExtractionRuleUpdate, parseHarajSearchHtml, parseExtractionMessage, parseSitemapLocs, parseStoreProductHtml, ProductMatcher, ProductSearchService, SitemapJsonLdConnector, validateExtractionRules, type ProductOffer, type ProductSearchReport, type StoreConnector } from './prices';
import { restoreComparisons, serializeComparisons, upsertComparison } from './comparison';

const harajFixture = `<html><head><script type="application/ld+json">{
  "@context":"https://schema.org","@type":"SearchResultsPage","mainEntity":{"@type":"ItemList","itemListElement":[
    {"@type":"ListItem","item":{"@type":"Product","name":"ايفون 16 برو 256 جيجا","description":"مستعمل نظيف","image":["https://img.example/item.jpg"],"url":"https://haraj.com.sa/11111111111/item/","offers":{"@type":"Offer","price":2800,"priceCurrency":"SAR","seller":{"name":"البائع"}}}},
    {"@type":"ListItem","item":{"@type":"Product","name":"كفر ايفون 16 برو","url":"https://haraj.com.sa/11111111112/case/","offers":{"price":40,"priceCurrency":"SAR"}}},
    {"@type":"ListItem","item":{"@type":"Thing","name":"ايفون 16 بدون سعر","url":"https://haraj.com.sa/11111111113/no-price/"}}
  ]}}
</script></head></html>`;

test('Haraj connector reads official JSON-LD, excludes accessories and incomplete prices', () => {
  const offers = parseHarajSearchHtml(harajFixture, 'ايفون 16 برو', '2026-11-01T10:00:00.000Z');
  assert.equal(offers.length, 1);
  assert.equal(offers[0]!.price, 2800);
  assert.equal(offers[0]!.seller, 'البائع');
  assert.equal(offers[0]!.condition, 'used');
  assert.match(offers[0]!.model!, /16 برو/);
  assert.equal(offers[0]!.capacity, '256 جيجا');
});

test('product matching distinguishes an accessory from the requested device', () => {
  assert.equal(ProductMatcher.score('ايفون 16', 'كفر ايفون 16 شفاف'), 0);
  assert.equal(ProductMatcher.score('كفر ايفون 16', 'كفر ايفون 16 شفاف'), 1);
});

test('exact iPhone matching rejects Plus, Pro, Pro Max and another capacity', () => {
  const query = 'iPhone 15 128GB';
  assert.equal(ProductMatcher.exactVariant(query, 'Apple iPhone 15 128 GB Black'), true);
  assert.equal(ProductMatcher.exactVariant(query, 'Apple iPhone 15 Plus 128 GB'), false);
  assert.equal(ProductMatcher.exactVariant(query, 'Apple iPhone 15 Pro 128 GB'), false);
  assert.equal(ProductMatcher.exactVariant(query, 'Apple iPhone 15 Pro Max 128 GB'), false);
  assert.equal(ProductMatcher.exactVariant(query, 'Apple iPhone 15 256 GB Black'), false);
});

test('public product JSON-LD is normalized for Jarir and eXtra', () => {
  const jarir = `<script type="application/ld+json">{"@graph":[{"@type":"Product","name":"Apple iPhone 15 128 GB Black - Jarir Bookstore KSA","description":"Apple iPhone 15 128 GB Black 5G","offers":{"@type":"Offer","url":"https://www.jarir.com/sa-en/apple-iphone-15-smartphones-623504.html","priceCurrency":"SAR","price":"3279.00","availability":"https://schema.org/InStock","seller":{"name":"Jarir Bookstore"}}}]}</script>`;
  const extra = `<script type="application/ld+json">{"@type":"Product","name":"Apple iPhone 15, 5G, 6.1 inch, 128GB, Black","image":"https://cdn.example/iphone.jpg","offers":{"@type":"Offer","priceCurrency":"SAR","price":"2999","itemCondition":"https://schema.org/NewCondition","availability":"https://schema.org/InStock","url":"https://www.extra.com/en-sa/iphone-15-128gb/p/100345642","seller":{"name":"Extra Stores"},"shippingDetails":{"shippingRate":{"value":"25","currency":"SAR"}}}}</script>`;
  const jarirOffers = parseStoreProductHtml(jarir, 'iPhone 15 128GB', { id: 'jarir', name: 'جرير', domains: ['jarir.com'] }, 'https://www.jarir.com/sa-en/apple-iphone-15-smartphones-623504.html', '2026-11-03T16:50:00.000Z');
  const extraOffers = parseStoreProductHtml(extra, 'iPhone 15 128GB', { id: 'extra', name: 'إكسترا', domains: ['extra.com'] }, 'https://www.extra.com/en-sa/iphone-15-128gb/p/100345642', '2026-11-03T16:50:00.000Z');
  assert.equal(jarirOffers[0]?.price, 3279);
  assert.equal(jarirOffers[0]?.capacity, '128 GB');
  assert.equal(extraOffers[0]?.price, 2999);
  assert.equal(extraOffers[0]?.shippingCost, 25);
  assert.equal(extraOffers[0]?.condition, 'new');
});

test('sitemap connector discovers matching pages automatically and caches the index', async () => {
  const root = 'https://www.jarir.com/sa-en/sitemap_sa_en.xml';
  const child = 'https://www.jarir.com/sa-en/media/sitemap/sitemap_sa_en_product_1.xml';
  const product = 'https://www.jarir.com/sa-en/apple-iphone-15-smartphones-623504.html';
  const pro = 'https://www.jarir.com/sa-en/apple-iphone-15-pro-smartphones-999999.html';
  const responses = new Map([
    [root, `<sitemapindex><sitemap><loc>${child}</loc></sitemap></sitemapindex>`],
    [child, `<urlset><url><loc>${product}</loc></url><url><loc>${pro}</loc></url></urlset>`],
    [product, `<script type="application/ld+json">{"@type":"Product","name":"Apple iPhone 15 128 GB Black","offers":{"price":"3279","priceCurrency":"SAR","url":"${product}"}}</script>`],
  ]);
  const calls: string[] = [];
  const mockFetch = (async (input: string | URL | Request) => {
    const url = String(input);
    calls.push(url);
    const body = responses.get(url);
    return new Response(body || '', { status: body ? 200 : 404 });
  }) as typeof fetch;
  const connector = new SitemapJsonLdConnector({ id: 'jarir', name: 'جرير', domains: ['jarir.com'], sitemapUrl: root, childSitemapPattern: /product_\d+\.xml$/, fallbackUrl: 'https://www.jarir.com/sa-en/' }, mockFetch);
  const first = await connector.search('iPhone 15 128GB', '2026-11-03T16:50:00.000Z');
  const second = await connector.search('iPhone 15 128GB', '2026-11-03T16:51:00.000Z');
  assert.equal(first.length, 1);
  assert.equal(first[0]?.price, 3279);
  assert.equal(second.length, 1);
  assert.equal(calls.filter(url => url === root).length, 1);
  assert.equal(calls.filter(url => url === child).length, 1);
  assert.equal(calls.filter(url => url === product).length, 1);
  assert.equal(calls.includes(pro), false);
});

test('progressive search publishes each source independently and preserves results after another source fails', async () => {
  let resolveJarir!: (offers: ProductOffer[]) => void;
  let rejectExtra!: (error: Error) => void;
  const jarirResult = new Promise<ProductOffer[]>(resolve => { resolveJarir = resolve; });
  const extraResult = new Promise<ProductOffer[]>((_, reject) => { rejectExtra = reject; });
  const connectors: StoreConnector[] = [
    { id: 'jarir', name: 'جرير', automatic: true, domains: ['jarir.com'], searchUrl: () => 'https://www.jarir.com/sa-en/', search: async () => jarirResult },
    { id: 'extra', name: 'إكسترا', automatic: true, domains: ['extra.com'], searchUrl: () => 'https://www.extra.com/en-sa/', search: async () => extraResult },
  ];
  const offer: ProductOffer = {
    id: 'jarir:item', name: 'Apple iPhone 15 128 GB Black', model: 'iPhone 15', capacity: '128 GB', store: 'jarir', storeName: 'جرير',
    price: 3279, currency: 'SAR', checkedAt: '2026-11-03T16:54:03.973Z', url: 'https://www.jarir.com/sa-en/item.html', condition: 'new', source: 'sitemap-jsonld', confidence: 'high',
  };
  const updates: ProductSearchReport[] = [];
  const pending = ProductSearchService.searchProgressive('iPhone 15 128GB', report => updates.push(structuredClone(report)), connectors);
  assert.deepEqual(updates[0]?.sources.map(source => source.status), ['loading', 'loading']);
  resolveJarir([offer]);
  await new Promise(resolve => setTimeout(resolve, 0));
  const afterJarir = updates.at(-1)!;
  assert.equal(afterJarir.offers[0]?.price, 3279);
  assert.equal(afterJarir.sources[0]?.status, 'success');
  assert.equal(afterJarir.sources[1]?.status, 'loading');
  assert.equal(typeof afterJarir.sources[0]?.durationMs, 'number');
  rejectExtra(new Error('HTTP 503'));
  const final = await pending;
  assert.equal(final.offers[0]?.price, 3279);
  assert.equal(final.sources[1]?.status, 'error');
});

test('sitemap parser decodes URLs and removes duplicates', () => {
  assert.deepEqual(parseSitemapLocs('<urlset><url><loc>https://shop.example/a?x=1&amp;y=2</loc></url><url><loc>https://shop.example/a?x=1&amp;y=2</loc></url></urlset>'), ['https://shop.example/a?x=1&y=2']);
});

test('extraction rules reject selectors that could target personal form data', () => {
  const valid = { id: 'jarir', name: 'جرير', domains: ['jarir.com'], nameSelectors: ['h1'], priceSelectors: ['.price'], imageSelectors: ['main img'], currency: 'SAR', version: 1, updatedAt: '2026-11-01T00:00:00.000Z' };
  assert.equal(validateExtractionRules([valid]).length, 1);
  assert.equal(validateExtractionRules([{ ...valid, priceSelectors: ['input[type=password]'] }]).length, 0);
});

test('rule updates require a newer valid version and cannot expand trusted domains', () => {
  const jarir = EXTRACTION_RULES.find(rule => rule.id === 'jarir')!;
  const safe = mergeExtractionRuleUpdate(EXTRACTION_RULES, [{ ...jarir, version: 2, updatedAt: '2026-11-02T00:00:00.000Z', priceSelectors: ['.new-price'] }]);
  assert.equal(safe.applied, true);
  assert.deepEqual(safe.rules.find(rule => rule.id === 'jarir')?.priceSelectors, ['.new-price']);
  const unsafe = mergeExtractionRuleUpdate(EXTRACTION_RULES, [{ ...jarir, version: 2, updatedAt: '2026-11-02T00:00:00.000Z', domains: ['evil.example'] }]);
  assert.equal(unsafe.applied, false);
});

test('WebView extraction accepts only the pending request and matching store host', () => {
  const message = JSON.stringify({ type: 'SHAMEL_PRODUCT_EXTRACT_V1', requestId: 'req-1', pageUrl: 'https://www.jarir.com/sa-en/product.html', name: 'Apple iPhone 16', model: 'iPhone 16', prices: [3799], currency: 'SAR', image: 'https://www.jarir.com/image.jpg', source: 'page-jsonld', confidence: 'high' });
  const candidate = parseExtractionMessage(message, 'req-1', 'https://www.jarir.com/sa-en/product.html');
  assert.equal(candidate?.prices[0], 3799);
  assert.equal(candidate?.store, 'jarir');
  assert.equal(parseExtractionMessage(message, 'another-request', 'https://www.jarir.com/sa-en/product.html'), null);
  assert.equal(parseExtractionMessage(message, 'req-1', 'https://haraj.com.sa/111/item/'), null);
});

test('comparison storage survives restart, deduplicates URLs and rejects corrupt data', () => {
  const offer = parseHarajSearchHtml(harajFixture, 'ايفون 16 برو')[0]!;
  const updated = upsertComparison(upsertComparison([], offer), { ...offer, price: 2700 });
  assert.equal(updated.length, 1);
  assert.equal(updated[0]!.price, 2700);
  assert.deepEqual(restoreComparisons(serializeComparisons(updated)), updated);
  assert.deepEqual(restoreComparisons('{"version":1,"items":[{"price":"secret"}]}'), []);
});
