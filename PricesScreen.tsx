import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ProductSearchService, type ProductOffer, type ProductSearchReport, type SourceSearchStatus } from './prices';

export type PricePalette = { ink: string; green: string; greenDark: string; mint: string; bg: string; card: string; surface: string; muted: string; line: string; danger: string; errorBg: string };

type Props = {
  palette: PricePalette;
  saved: ProductOffer[];
  onClose: () => void;
  onOpenOffer: (url: string) => void;
  onSave: (offer: ProductOffer) => void;
  onRemove: (id: string) => void;
  initialQuery?: string;
  autoSearch?: boolean;
};

const when = (value: string) => {
  try { return new Date(value).toLocaleString('ar-SA', { dateStyle: 'short', timeStyle: 'short' }); } catch { return value; }
};

function OfferCard({ offer, palette, saved, onOpen, onSave, onRemove }: {
  offer: ProductOffer; palette: PricePalette; saved: boolean; onOpen: () => void; onSave: () => void; onRemove: () => void;
}) {
  return (
    <View style={[styles.offerCard, { backgroundColor: palette.card, borderColor: palette.line }]}>
      <View style={styles.offerMain}>
        {offer.image ? <Image source={{ uri: offer.image }} resizeMode="cover" style={[styles.productImage, { backgroundColor: palette.surface }]} /> : (
          <View style={[styles.productImage, styles.imageFallback, { backgroundColor: palette.mint }]}><Ionicons name="image-outline" size={24} color={palette.green} /></View>
        )}
        <View style={styles.offerCopy}>
          <Text numberOfLines={2} style={[styles.offerName, { color: palette.ink }]}>{offer.name}</Text>
          {!!offer.model && <Text numberOfLines={1} style={[styles.offerMeta, { color: palette.muted }]}>{offer.model}{offer.capacity ? ` • ${offer.capacity}` : ''}{offer.color ? ` • ${offer.color}` : ''}</Text>}
          <Text style={[styles.offerMeta, { color: palette.muted }]}>{offer.storeName}{offer.seller ? ` • ${offer.seller}` : ''} • {offer.condition === 'used' ? 'مستعمل' : offer.condition === 'new' ? 'جديد' : 'الحالة غير محددة'}</Text>
          <Text style={[styles.price, { color: palette.greenDark }]}>{offer.price.toLocaleString('ar-SA')} ر.س</Text>
          <Text style={[styles.offerMeta, { color: palette.muted }]}>الشحن: {typeof offer.shippingCost === 'number' ? `${offer.shippingCost.toLocaleString('ar-SA')} ر.س` : 'غير معروف'} • آخر تحقق {when(offer.checkedAt)}</Text>
        </View>
      </View>
      <View style={styles.offerActions}>
        <Pressable accessibilityRole="button" onPress={onOpen} style={[styles.actionButton, { borderColor: palette.line, backgroundColor: palette.surface }]}>
          <Ionicons name="open-outline" size={16} color={palette.green} /><Text style={[styles.actionText, { color: palette.green }]}>فتح العرض</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={saved ? onRemove : onSave} style={[styles.actionButton, { borderColor: palette.line, backgroundColor: saved ? palette.errorBg : palette.mint }]}>
          <Ionicons name={saved ? 'trash-outline' : 'add-circle-outline'} size={16} color={saved ? palette.danger : palette.green} />
          <Text style={[styles.actionText, { color: saved ? palette.danger : palette.green }]}>{saved ? 'حذف' : 'أضف للمقارنة'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function SourceRow({ source, palette, onOpen }: { source: SourceSearchStatus; palette: PricePalette; onOpen: () => void }) {
  const success = source.status === 'success';
  const loading = source.status === 'loading';
  const timing = loading ? 'الحالة: جارٍ الاتصال'
    : typeof source.durationMs === 'number' ? `الحالة: ${success || source.status === 'empty' ? 'متصل' : source.status === 'blocked' ? 'محجوب' : 'فشل'} • ${source.durationMs < 1000 ? `${source.durationMs} مللي ثانية` : `${(source.durationMs / 1000).toFixed(1)} ثانية`}`
      : source.status === 'manual' ? 'الحالة: يدوي' : `الحالة: ${source.status}`;
  return (
    <View style={[styles.sourceRow, { borderColor: palette.line, backgroundColor: palette.card }]}>
      {loading ? <ActivityIndicator size="small" color={palette.green} /> : <View style={[styles.sourceDot, { backgroundColor: success || source.status === 'empty' ? palette.green : source.status === 'manual' ? '#c78d22' : palette.danger }]} />}
      <View style={styles.sourceCopy}><Text style={[styles.sourceName, { color: palette.ink }]}>{source.name}</Text><Text style={[styles.sourceMessage, { color: palette.muted }]}>{source.message}{'\n'}{timing}</Text></View>
      {!loading && source.status !== 'success' && <Pressable accessibilityRole="button" onPress={onOpen} style={[styles.sourceOpen, { backgroundColor: palette.mint }]}><Text style={[styles.sourceOpenText, { color: palette.green }]}>فتح</Text></Pressable>}
    </View>
  );
}

export default function PricesScreen({ palette, saved, onClose, onOpenOffer, onSave, onRemove, initialQuery = '', autoSearch = false }: Props) {
  const [query, setQuery] = useState(initialQuery);
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<ProductSearchReport | null>(null);
  const [error, setError] = useState('');
  const searchSequence = useRef(0);

  const search = useCallback(async () => {
    const sequence = ++searchSequence.current;
    setLoading(true); setError('');
    try {
      const finalReport = await ProductSearchService.searchProgressive(query, update => {
        if (searchSequence.current === sequence) setReport(update);
      });
      if (searchSequence.current === sequence) setReport(finalReport);
    } catch (reason) {
      if (searchSequence.current === sequence) { setReport(null); setError(reason instanceof Error ? reason.message : 'تعذر البحث الآن.'); }
    } finally {
      if (searchSequence.current === sequence) setLoading(false);
    }
  }, [query]);

  useEffect(() => { if (autoSearch && initialQuery.trim()) void search(); }, [autoSearch, initialQuery, search]);
  useEffect(() => () => { searchSequence.current += 1; }, []);

  return (
    <View style={[styles.root, { backgroundColor: palette.bg }]} testID="prices-screen">
      <View style={[styles.header, { borderBottomColor: palette.line }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="إغلاق الأسعار" onPress={onClose} hitSlop={8} style={styles.headerButton}><Ionicons name="close" size={22} color={palette.green} /></Pressable>
        <View style={styles.headerCopy}><Text style={[styles.title, { color: palette.ink }]}>الأسعار</Text><Text style={[styles.subtitle, { color: palette.muted }]}>نتائج أصلية ووقت تحقق واضح</Text></View>
        <Ionicons name="pricetags-outline" size={24} color={palette.green} />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <View style={[styles.searchBox, { backgroundColor: palette.card, borderColor: palette.line }]}>
          <Pressable accessibilityRole="button" onPress={() => void search()} disabled={loading} style={[styles.searchButton, { backgroundColor: palette.green }]}>
            {loading ? <ActivityIndicator color="#fff" size="small" /> : <Ionicons name="search" size={18} color="#fff" />}
            <Text style={styles.searchButtonText}>بحث</Text>
          </Pressable>
          <TextInput testID="price-search" accessibilityLabel="ابحث عن منتج" placeholder="ابحث عن منتج" placeholderTextColor={palette.muted} value={query} onChangeText={setQuery} onSubmitEditing={() => void search()} returnKeyType="search" style={[styles.input, { color: palette.ink }]} textAlign="right" />
        </View>
        <Text style={[styles.notice, { color: palette.muted, backgroundColor: palette.surface }]}>الأسعار لحظة التحقق وليست ضمانًا لسعر الشراء. افتح العرض الأصلي للتأكد من المخزون والشحن.</Text>
        {!!error && <Text accessibilityRole="alert" style={[styles.error, { color: palette.danger, backgroundColor: palette.errorBg }]}>{error}</Text>}

        {report && <>
          <View style={styles.sectionHeader}><Text style={[styles.sectionHint, { color: palette.muted }]}>آخر بحث {when(report.checkedAt)}</Text><Text style={[styles.sectionTitle, { color: palette.ink }]}>حالة المصادر</Text></View>
          {report.sources.map(source => <SourceRow key={source.id} source={source} palette={palette} onOpen={() => onOpenOffer(source.searchUrl)} />)}
          <View style={styles.sectionHeader}><Text style={[styles.sectionHint, { color: palette.muted }]}>{report.offers.length} عرض مؤكد السعر</Text><Text style={[styles.sectionTitle, { color: palette.ink }]}>النتائج</Text></View>
          {!report.offers.length && report.sources.some(source => source.status === 'loading') && <Text style={[styles.empty, { color: palette.muted, borderColor: palette.line }]}>تظهر النتائج هنا فور وصولها من كل متجر…</Text>}
          {!report.offers.length && !report.sources.some(source => source.status === 'loading') && <Text style={[styles.empty, { color: palette.muted, borderColor: palette.line }]}>لا توجد نتائج مطابقة بأسعار مؤكدة. يمكنك فتح بحث المتجر وإضافة المنتج من صفحته.</Text>}
          {report.offers.map(offer => <OfferCard key={offer.id} offer={offer} palette={palette} saved={saved.some(item => item.url === offer.url)} onOpen={() => onOpenOffer(offer.url)} onSave={() => onSave(offer)} onRemove={() => onRemove(saved.find(item => item.url === offer.url)?.id || offer.id)} />)}
        </>}

        <View style={styles.sectionHeader}><Text style={[styles.sectionHint, { color: palette.muted }]}>{saved.length} محفوظ</Text><Text style={[styles.sectionTitle, { color: palette.ink }]}>قائمة المقارنة</Text></View>
        {!saved.length && <Text style={[styles.empty, { color: palette.muted, borderColor: palette.line }]}>لم تضف منتجات بعد. ابحث هنا أو افتح صفحة منتج واضغط زر الإضافة للمقارنة.</Text>}
        {saved.map(offer => <OfferCard key={offer.id} offer={offer} palette={palette} saved onOpen={() => onOpenOffer(offer.url)} onSave={() => onSave(offer)} onRemove={() => onRemove(offer.id)} />)}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, zIndex: 12 },
  header: { height: 52, paddingHorizontal: 13, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  headerCopy: { flex: 1, alignItems: 'flex-end' }, title: { fontSize: 18, fontWeight: '900' }, subtitle: { fontSize: 9, marginTop: 2 },
  content: { padding: 12, paddingBottom: 32, gap: 8 },
  searchBox: { height: 47, borderWidth: 1, borderRadius: 14, padding: 4, flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1, paddingHorizontal: 10, fontSize: 14 }, searchButton: { height: 37, minWidth: 78, paddingHorizontal: 11, borderRadius: 11, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center' }, searchButtonText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  notice: { padding: 9, borderRadius: 10, fontSize: 9, lineHeight: 15, textAlign: 'right' }, error: { padding: 10, borderRadius: 10, fontSize: 11, textAlign: 'right' },
  sectionHeader: { marginTop: 11, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, sectionTitle: { fontSize: 15, fontWeight: '900' }, sectionHint: { fontSize: 9 },
  sourceRow: { minHeight: 57, borderWidth: 1, borderRadius: 13, padding: 9, flexDirection: 'row', alignItems: 'center', gap: 8 }, sourceDot: { width: 8, height: 8, borderRadius: 4 }, sourceCopy: { flex: 1, alignItems: 'flex-end' }, sourceName: { fontSize: 11, fontWeight: '800' }, sourceMessage: { fontSize: 9, lineHeight: 14, textAlign: 'right', marginTop: 2 }, sourceOpen: { minWidth: 42, minHeight: 32, paddingHorizontal: 8, borderRadius: 9, alignItems: 'center', justifyContent: 'center' }, sourceOpenText: { fontSize: 10, fontWeight: '800' },
  offerCard: { borderWidth: 1, borderRadius: 15, padding: 10 }, offerMain: { flexDirection: 'row', gap: 10 }, productImage: { width: 76, height: 82, borderRadius: 11 }, imageFallback: { alignItems: 'center', justifyContent: 'center' }, offerCopy: { flex: 1, alignItems: 'flex-end' }, offerName: { fontSize: 12, lineHeight: 18, fontWeight: '800', textAlign: 'right' }, offerMeta: { fontSize: 8.5, lineHeight: 14, textAlign: 'right', marginTop: 2 }, price: { fontSize: 16, fontWeight: '900', marginTop: 4 },
  offerActions: { marginTop: 9, flexDirection: 'row', gap: 7 }, actionButton: { flex: 1, minHeight: 36, borderWidth: 1, borderRadius: 10, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center' }, actionText: { fontSize: 10, fontWeight: '800' },
  empty: { borderWidth: 1, borderStyle: 'dashed', borderRadius: 13, padding: 14, fontSize: 11, lineHeight: 18, textAlign: 'center' },
});
