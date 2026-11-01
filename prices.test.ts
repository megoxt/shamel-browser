import test from 'node:test';
import assert from 'node:assert/strict';
import { EXTRACTION_RULES, mergeExtractionRuleUpdate, parseHarajSearchHtml, parseExtractionMessage, ProductMatcher, validateExtractionRules } from './prices';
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
