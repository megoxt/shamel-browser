import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Appearance,
  AppState,
  Keyboard,
  Linking,
  Modal,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { WebView } from 'react-native-webview';
import type { WebViewMessageEvent, WebViewNavigation } from 'react-native-webview';
import {
  Action,
  BrowserState,
  Favorite,
  fitPageScale,
  HARAJ,
  initialState,
  MOBILE_LAYOUT_WIDTH,
  reducer,
  resolveAddress,
  splitBoxes,
  SplitBox,
  SplitOrientation,
  Tab,
  webUrl,
} from './browser';
import { loadState, saveState } from './storage';
import PricesScreen from './PricesScreen';
import { loadComparisons, recordPriceFailure, saveComparisons } from './comparisonStorage';
import { upsertComparison } from './comparison';
import { nextChromeHidden } from './chrome';
import {
  buildProductExtractionScript,
  parseExtractionMessage,
  PriceNormalizer,
  ruleForUrl,
  type ExtractedProductCandidate,
  type ProductCondition,
  type ProductOffer,
} from './prices';

type Navigation = { back: boolean; forward: boolean; loading: boolean };
type IconName = React.ComponentProps<typeof Ionicons>['name'];
type PaneSlot = 'top' | 'bottom';
type ProductReview = { candidate: ExtractedProductCandidate; name: string; model: string; price: string; condition: ProductCondition };
const fitSmokeEnabled = process.env.EXPO_PUBLIC_SHAMEL_FIT_SMOKE === '1';
const priceSmokeEnabled = process.env.EXPO_PUBLIC_SHAMEL_PRICE_SMOKE === '1';
const FIT_METRICS_SCRIPT = `setTimeout(function () {
  window.ReactNativeWebView.postMessage('FIT_METRICS ' + JSON.stringify({
    url: location.href,
    innerWidth: window.innerWidth,
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
    bodyWidth: document.body ? document.body.getBoundingClientRect().width : 0,
    devicePixelRatio: window.devicePixelRatio
  }));
}, 1200); true;`;

const darkMode = Appearance.getColorScheme() === 'dark';
const colors = darkMode ? {
  ink: '#eef8f3',
  green: '#42b88d',
  greenDark: '#9de0c4',
  mint: '#183a30',
  mintStrong: '#245143',
  bg: '#0d1814',
  card: '#14231e',
  surface: '#1a2d26',
  muted: '#a4b9b0',
  line: '#2a443a',
  danger: '#ff9e87',
  errorBg: '#321f1a',
} : {
  ink: '#102b26',
  green: '#0b6b50',
  greenDark: '#07513d',
  mint: '#e7f5ee',
  mintStrong: '#d4eee2',
  bg: '#f5f8f6',
  card: '#ffffff',
  surface: '#f7f9f8',
  muted: '#64776f',
  line: '#dce7e1',
  danger: '#a13f2b',
  errorBg: '#fff8f5',
};

function IconButton({
  icon,
  label,
  onPress,
  disabled,
  active,
  testID,
  badge,
  size = 21,
  compact = false,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  active?: boolean;
  testID?: string;
  badge?: number;
  size?: number;
  compact?: boolean;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, selected: !!active }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.iconButton, compact && styles.iconButtonCompact, active && styles.iconButtonActive, disabled && styles.disabled, pressed && styles.pressed]}
    >
      <Ionicons name={icon} size={size} color={active ? '#fff' : colors.green} />
      {typeof badge === 'number' && (
        <View style={styles.badge}><Text style={styles.badgeText}>{Math.min(badge, 99)}</Text></View>
      )}
    </Pressable>
  );
}

function Sheet({ visible, title, onClose, children }: { visible: boolean; title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.modalRoot}>
        <Pressable accessibilityLabel="إغلاق" style={StyleSheet.absoluteFill} onPress={onClose} />
        <SafeAreaView edges={['bottom']} style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}>
            <IconButton icon="close" label="إغلاق" onPress={onClose} />
            <Text style={styles.sheetTitle}>{title}</Text>
          </View>
          {children}
        </SafeAreaView>
      </View>
    </Modal>
  );
}

function siteAppearance(site: Favorite): { icon: IconName; color: string; background: string } {
  const host = new URL(site.url).hostname.replace(/^www\./, '');
  if (host.includes('haraj.com')) return { icon: 'car-sport-outline', color: '#0878b9', background: '#e7f4fb' };
  if (host.includes('youtube.com')) return { icon: 'logo-youtube', color: '#e12222', background: '#fdecec' };
  if (host.includes('google.com') && site.url.includes('/maps')) return { icon: 'map-outline', color: '#2f7d4e', background: '#e9f5ec' };
  if (host.includes('google.com')) return { icon: 'search', color: '#3174d8', background: '#edf3fd' };
  if (host.includes('wikipedia.org')) return { icon: 'library-outline', color: '#37434b', background: '#eef1f2' };
  if (host.includes('noon.com')) return { icon: 'bag-handle-outline', color: '#806700', background: '#fff7c7' };
  return { icon: 'globe-outline', color: colors.green, background: colors.mint };
}

function TabPage({
  tab,
  visible,
  selected,
  split,
  expanded,
  orientation,
  fitFullPage,
  toolsVisible,
  slot,
  box,
  register,
  navigate,
  focus,
  expand,
  toggleFit,
  toggleTools,
  choose,
  swap,
  popup,
  diagnoseFit,
  onWebMessage,
  onWebScroll,
}: {
  tab: Tab;
  visible: boolean;
  selected: boolean;
  split: boolean;
  expanded: boolean;
  orientation: SplitOrientation;
  fitFullPage: boolean;
  toolsVisible: boolean;
  slot: PaneSlot | null;
  box: SplitBox;
  register: (id: string, ref: WebView | null) => void;
  navigate: (id: string, nav: WebViewNavigation) => void;
  focus: (id: string) => void;
  expand: (id: string) => void;
  toggleFit: (slot: PaneSlot) => void;
  toggleTools: () => void;
  choose: (slot: PaneSlot) => void;
  swap: () => void;
  popup: (url: string) => void;
  diagnoseFit: boolean;
  onWebMessage: (id: string, value: string) => void;
  onWebScroll: (id: string, y: number) => void;
}) {
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [webViewport, setWebViewport] = useState({ width: 0, height: 0 });
  const source = useMemo(() => ({ uri: tab.loadUrl }), [tab.loadUrl]);
  const sideBySide = orientation === 'side-by-side';
  const slotName = slot === 'top' ? (sideBySide ? 'اليمنى' : 'العلوية') : (sideBySide ? 'اليسرى' : 'السفلية');
  const fitScale = fitPageScale(webViewport.width, fitFullPage);
  const useFittedFrame = fitFullPage && webViewport.width > 0 && webViewport.height > 0 && fitScale < 1;

  const openExternal = useCallback(() => {
    if (!tab.url) return;
    Linking.openURL(tab.url).catch(() => Alert.alert('تعذر فتح الموقع', 'لا يوجد تطبيق متاح لفتح هذا الرابط.'));
  }, [tab.url]);

  return (
    <View
      testID={`pane-${tab.id}`}
      pointerEvents={visible ? 'auto' : 'none'}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
      onTouchStart={() => focus(tab.id)}
      style={[
        styles.pane,
        { ...box, opacity: visible ? 1 : 0, zIndex: visible ? 2 : 0 },
        selected && split && styles.focusedPane,
      ]}
    >
      {split && slot && toolsVisible && (
        <View style={[styles.paneHeader, sideBySide && styles.paneHeaderCompact, selected && styles.paneHeaderActive]}>
          <View style={styles.paneHeaderActions}>
            {slot === 'top' && !expanded && <IconButton compact={sideBySide} icon={sideBySide ? 'swap-horizontal' : 'swap-vertical'} label="تبديل موقعي النافذتين" onPress={swap} size={16} />}
            {sideBySide && <IconButton compact icon="resize-outline" label={`${fitFullPage ? 'إيقاف' : 'تشغيل'} Fit Full Mobile Page للنافذة ${slotName}`} active={fitFullPage} onPress={() => toggleFit(slot)} size={16} />}
            <IconButton compact={sideBySide} icon="albums-outline" label={`اختيار تبويب للنافذة ${slotName}`} onPress={() => choose(slot)} size={16} />
            <IconButton compact={sideBySide} icon={expanded ? 'contract-outline' : 'expand-outline'} label={expanded ? 'استعادة التقسيم' : 'تكبير النافذة'} onPress={() => expand(tab.id)} size={16} />
            <IconButton compact icon="chevron-up" label="إخفاء أدوات النافذتين" onPress={toggleTools} size={15} />
          </View>
          <View style={styles.paneTitleWrap}>
            {selected && <View style={styles.activeDot} />}
            {sideBySide && fitFullPage && <Text style={styles.fitBadge}>Fit 390</Text>}
            {!sideBySide && <Text numberOfLines={1} style={styles.paneTitle}>{tab.title}</Text>}
          </View>
        </View>
      )}

      {split && slot && !toolsVisible && (
        <Pressable accessibilityRole="button" accessibilityLabel="إظهار أدوات النافذتين" onPress={toggleTools} style={[styles.paneToolsReveal, slot === 'top' ? styles.paneToolsRevealRight : styles.paneToolsRevealLeft]}>
          <Ionicons name="ellipsis-horizontal" size={16} color={colors.green} />
        </Pressable>
      )}

      {!tab.loadUrl ? (
        <View style={styles.blank}>
          <View style={styles.blankIcon}><Ionicons name="globe-outline" size={30} color={colors.green} /></View>
          <Text style={styles.blankTitle}>تبويب جديد</Text>
          <Text style={styles.hint}>اكتب رابطًا أو عبارة بحث في شريط العنوان.</Text>
        </View>
      ) : (
        <View
          style={styles.webViewport}
          onLayout={event => {
            const { width, height } = event.nativeEvent.layout;
            setWebViewport(previous => previous.width === width && previous.height === height ? previous : { width, height });
          }}
        >
          <WebView
            ref={ref => register(tab.id, ref)}
            testID={`webview-${tab.id}`}
            style={useFittedFrame ? [
              styles.webFitted,
              {
                width: MOBILE_LAYOUT_WIDTH,
                height: Math.ceil(webViewport.height / fitScale),
                transform: [{ scale: fitScale }],
                transformOrigin: 'left top',
              },
            ] : styles.web}
            source={source}
            contentMode="mobile"
            javaScriptEnabled
            domStorageEnabled
            thirdPartyCookiesEnabled
            cacheEnabled
            incognito={false}
            allowsBackForwardNavigationGestures
            allowsInlineMediaPlayback
            allowsLinkPreview
            pullToRefreshEnabled
            showsHorizontalScrollIndicator={!fitFullPage}
            setSupportMultipleWindows
            originWhitelist={['*']}
            onShouldStartLoadWithRequest={request => {
              if (request.url === 'about:blank' || !!webUrl(request.url)) return true;
              if (/^(mailto|tel):/i.test(request.url)) void Linking.openURL(request.url).catch(() => {});
              return false;
            }}
            onNavigationStateChange={nav => navigate(tab.id, nav)}
            onLoadStart={() => { setError(''); setLoading(true); }}
            onLoadEnd={() => setLoading(false)}
            onError={() => { setLoading(false); setError('تعذر تحميل الصفحة. تحقق من الاتصال أو افتحها خارجيًا.'); }}
            onHttpError={event => {
              if (event.nativeEvent.statusCode >= 400) setError(`تعذر عرض الصفحة داخل التطبيق (HTTP ${event.nativeEvent.statusCode}).`);
            }}
            onOpenWindow={event => popup(event.nativeEvent.targetUrl)}
            {...(diagnoseFit ? { injectedJavaScript: FIT_METRICS_SCRIPT } : {})}
            onMessage={(event: WebViewMessageEvent) => onWebMessage(tab.id, event.nativeEvent.data)}
            onScroll={event => onWebScroll(tab.id, event.nativeEvent.contentOffset.y)}
            scrollEventThrottle={64}
            onContentProcessDidTerminate={() => setError('أوقف iOS عملية الصفحة لتوفير الذاكرة. أعد تحميلها للمتابعة.')}
          />
        </View>
      )}

      {loading && visible && <View pointerEvents="none" style={[styles.loadingTrack, split && toolsVisible && { top: 25 }]}><View style={styles.loadingLine} /></View>}
      {!!error && visible && (
        <View style={styles.errorCard}>
          <View style={styles.errorCopy}>
            <Ionicons name="cloud-offline-outline" size={18} color={colors.danger} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
          {!!tab.url && <Pressable accessibilityRole="button" onPress={openExternal} style={styles.externalButton}><Text style={styles.externalButtonText}>فتح خارجيًا</Text></Pressable>}
        </View>
      )}
    </View>
  );
}

export default function App() {
  return <SafeAreaProvider><Browser /></SafeAreaProvider>;
}

function createFitSmokeState(): BrowserState {
  let state = reducer(initialState(), { type: 'open', url: HARAJ });
  state = reducer(state, { type: 'open', url: 'https://www.google.com/', newTab: true });
  state = reducer(state, { type: 'splitOrientation', orientation: 'side-by-side' });
  return reducer(state, { type: 'split' });
}

function Browser() {
  const { width } = useWindowDimensions();
  const [state, setState] = useState<BrowserState>(initialState);
  const stateRef = useRef(state);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [address, setAddress] = useState('');
  const editing = useRef(false);
  const addressRef = useRef<TextInput>(null);
  const [navs, setNavs] = useState<Record<string, Navigation>>({});
  const webviews = useRef(new Map<string, WebView>());
  const [sceneHeight, setSceneHeight] = useState(400);
  const [sceneWidth, setSceneWidth] = useState(width);
  const [dragRatio, setDragRatio] = useState<number | null>(null);
  const [tabsVisible, setTabsVisible] = useState(false);
  const [pickerPane, setPickerPane] = useState<PaneSlot | null>(null);
  const [favoriteEditor, setFavoriteEditor] = useState<{ id?: string; title: string; url: string } | null>(null);
  const [fitMetrics, setFitMetrics] = useState<Record<string, string>>({});
  const [priceScreen, setPriceScreen] = useState(priceSmokeEnabled);
  const [comparisons, setComparisons] = useState<ProductOffer[]>([]);
  const [comparisonError, setComparisonError] = useState(false);
  const [productReview, setProductReview] = useState<ProductReview | null>(null);
  const [chromeHidden, setChromeHidden] = useState(false);
  const [immersive, setImmersive] = useState(false);
  const [paneToolsVisible, setPaneToolsVisible] = useState(true);
  const lastScrollY = useRef<Record<string, number>>({});
  const pendingExtraction = useRef<{ requestId: string; tabId: string; url: string } | null>(null);

  const dispatch = useCallback((action: Action) => {
    setState(previous => {
      const next = reducer(previous, action);
      stateRef.current = next;
      return next;
    });
  }, []);

  const persist = useCallback(() => saveState(stateRef.current)
    .then(() => setStorageError(false))
    .catch(() => setStorageError(true)), []);

  useEffect(() => {
    let alive = true;
    loadState()
      .then(value => {
        if (alive) {
          const restored = fitSmokeEnabled ? createFitSmokeState() : value;
          stateRef.current = restored;
          setState(restored);
        }
      })
      .catch(() => { if (alive) setStorageError(true); })
      .finally(() => { if (alive) setReady(true); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    loadComparisons()
      .then(items => { if (alive) setComparisons(items); })
      .catch(() => { if (alive) setComparisonError(true); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => {
      saveComparisons(comparisons).then(() => setComparisonError(false)).catch(() => setComparisonError(true));
    }, 220);
    return () => clearTimeout(timer);
  }, [comparisons, ready]);

  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => { void persist(); }, 200);
    return () => clearTimeout(timer);
  }, [state, ready, persist]);

  useEffect(() => {
    if (!ready || !fitSmokeEnabled) return;
    // Two offsets reproduce the direction samples emitted by a real finger
    // scroll; one isolated jump only establishes the initial scroll position.
    const scrollDownStart = setTimeout(() => webviews.current.get(stateRef.current.activeId)?.injectJavaScript('window.scrollTo(0, 280); true;'), 26000);
    const scrollDown = setTimeout(() => webviews.current.get(stateRef.current.activeId)?.injectJavaScript('window.scrollTo(0, 700); true;'), 28000);
    const scrollUp = setTimeout(() => webviews.current.get(stateRef.current.activeId)?.injectJavaScript('window.scrollTo(0, 0); true;'), 39000);
    const fullscreen = setTimeout(() => setImmersive(true), 50000);
    return () => { clearTimeout(scrollDownStart); clearTimeout(scrollDown); clearTimeout(scrollUp); clearTimeout(fullscreen); };
  }, [ready]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', value => {
      if (ready && value !== 'active') void persist();
    });
    return () => subscription.remove();
  }, [ready, persist]);

  const active = state.tabs.find(tab => tab.id === state.activeId) || state.tabs[0]!;
  useEffect(() => {
    if (!editing.current) setAddress(active?.url || '');
  }, [active?.id, active?.url]);

  const open = useCallback((raw: string, newTab = false) => {
    const url = resolveAddress(raw);
    if (!url) {
      Alert.alert('رابط غير مدعوم', 'أدخل رابط http أو https أو عبارة للبحث.');
      return;
    }
    editing.current = false;
    Keyboard.dismiss();
    setPriceScreen(false);
    setChromeHidden(false);
    setAddress(url);
    dispatch({ type: 'open', url, newTab });
  }, [dispatch]);

  const navigate = useCallback((id: string, nav: WebViewNavigation) => {
    setNavs(previous => ({ ...previous, [id]: { back: nav.canGoBack, forward: nav.canGoForward, loading: nav.loading } }));
    dispatch({ type: 'navigated', id, url: nav.url, title: nav.title });
  }, [dispatch]);

  const register = useCallback((id: string, ref: WebView | null) => {
    if (ref) webviews.current.set(id, ref);
    else webviews.current.delete(id);
  }, []);
  const focus = useCallback((id: string) => dispatch({ type: 'select', id }), [dispatch]);
  const expand = useCallback((id: string) => dispatch({ type: 'expand', id }), [dispatch]);
  const popup = useCallback((url: string) => {
    if (webUrl(url)) dispatch({ type: 'open', url, newTab: true });
    else Alert.alert('تعذر فتح النافذة', 'حاول الموقع فتح نافذة منبثقة لا يدعمها التطبيق بعد.');
  }, [dispatch]);
  const onWebMessage = useCallback((id: string, value: string) => {
    if (!fitSmokeEnabled || !value.startsWith('FIT_METRICS ')) return;
    try {
      const metric = JSON.parse(value.slice('FIT_METRICS '.length));
      const host = new URL(metric.url).hostname.replace(/^www\./, '');
      setFitMetrics(previous => ({
        ...previous,
        [id]: `${host}: viewport ${metric.innerWidth}/${metric.clientWidth}, body ${Math.round(metric.bodyWidth)}, content ${metric.scrollWidth}`,
      }));
    } catch {
      setFitMetrics(previous => ({ ...previous, [id]: value.slice(0, 120) }));
    }
  }, []);

  const requestProductExtraction = useCallback(() => {
    const current = stateRef.current.tabs.find(tab => tab.id === stateRef.current.activeId);
    if (!current?.url) { Alert.alert('لا توجد صفحة', 'افتح صفحة منتج أولًا.'); return; }
    const rule = ruleForUrl(current.url);
    if (!rule) { Alert.alert('المصدر غير مدعوم', 'لا توجد قاعدة استخراج موثوقة لهذا النطاق حاليًا.'); return; }
    const requestId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
    pendingExtraction.current = { requestId, tabId: current.id, url: current.url };
    const webview = webviews.current.get(current.id);
    if (!webview) {
      pendingExtraction.current = null;
      void recordPriceFailure(new URL(current.url).hostname, 'no-webview');
      Alert.alert('الصفحة غير جاهزة', 'انتظر اكتمال فتح الصفحة ثم أعد المحاولة.');
      return;
    }
    webview.injectJavaScript(buildProductExtractionScript(requestId, rule));
  }, []);

  const handleWebMessage = useCallback((id: string, value: string) => {
    if (value.startsWith('FIT_METRICS ')) { onWebMessage(id, value); return; }
    const pending = pendingExtraction.current;
    if (!pending || pending.tabId !== id || stateRef.current.activeId !== id) return;
    const candidate = parseExtractionMessage(value, pending.requestId, pending.url);
    if (!candidate) {
      if (value.includes('SHAMEL_PRODUCT_EXTRACT_V1')) {
        try { void recordPriceFailure(new URL(pending.url).hostname, 'invalid-message'); } catch { /* ignored */ }
      }
      return;
    }
    pendingExtraction.current = null;
    setProductReview({ candidate, name: candidate.name, model: candidate.model || '', price: candidate.prices[0]?.toString() || '', condition: candidate.condition });
  }, [onWebMessage]);

  const saveReviewedProduct = useCallback(() => {
    if (!productReview) return;
    const price = PriceNormalizer.price(productReview.price);
    const name = productReview.name.trim();
    if (!name || !price) { Alert.alert('بيانات ناقصة', 'راجع اسم المنتج وأدخل سعرًا صحيحًا قبل الحفظ.'); return; }
    const candidate = productReview.candidate;
    const offer: ProductOffer = {
      id: `page:${candidate.url}`,
      name: name.slice(0, 240), model: productReview.model.trim().slice(0, 120) || undefined,
      capacity: PriceNormalizer.capacity(`${name} ${productReview.model}`), color: PriceNormalizer.color(`${name} ${productReview.model}`),
      store: candidate.store, storeName: candidate.storeName, seller: candidate.seller, price, currency: 'SAR', shippingCost: candidate.shippingCost,
      checkedAt: new Date().toISOString(), image: candidate.image, url: candidate.url, condition: productReview.condition,
      source: candidate.source, confidence: candidate.confidence,
    };
    setComparisons(items => upsertComparison(items, offer));
    setProductReview(null);
    Alert.alert('تمت الإضافة', 'حُفظ المنتج محليًا في قائمة المقارنة.');
  }, [productReview]);

  const handleWebScroll = useCallback((id: string, y: number) => {
    const previous = lastScrollY.current[id] ?? y;
    lastScrollY.current[id] = y;
    if (immersive || stateRef.current.home || id !== stateRef.current.activeId) return;
    setChromeHidden(current => nextChromeHidden(previous, y, current));
  }, [immersive]);

  const dragBase = useRef(0.5);
  const dividerSize = 12;
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => { dragBase.current = stateRef.current.split.ratio; },
    onPanResponderMove: (_, gesture) => {
      const horizontal = stateRef.current.split.orientation === 'side-by-side';
      const delta = horizontal
        ? -gesture.dx / Math.max(1, sceneWidth - dividerSize)
        : gesture.dy / Math.max(1, sceneHeight - dividerSize);
      setDragRatio(Math.max(0.2, Math.min(0.8, dragBase.current + delta)));
    },
    onPanResponderRelease: (_, gesture) => {
      const horizontal = stateRef.current.split.orientation === 'side-by-side';
      const delta = horizontal
        ? -gesture.dx / Math.max(1, sceneWidth - dividerSize)
        : gesture.dy / Math.max(1, sceneHeight - dividerSize);
      dispatch({ type: 'ratio', value: dragBase.current + delta });
      setDragRatio(null);
    },
    onPanResponderTerminate: () => setDragRatio(null),
  }), [sceneHeight, sceneWidth, dispatch]);

  const split = state.split.enabled;
  const expanded = state.split.expandedId;
  const layout = splitBoxes(state.split.orientation, dragRatio ?? state.split.ratio, sceneWidth, sceneHeight, dividerSize);
  const fullBox: SplitBox = { top: 0, left: 0, width: sceneWidth, height: sceneHeight };
  const navigation = navs[state.activeId];
  const sideBySide = state.split.orientation === 'side-by-side';
  const activePaneLabel = state.activeId === state.split.bottomId
    ? (sideBySide ? 'اليسرى' : 'السفلية')
    : (sideBySide ? 'اليمنى' : 'العلوية');
  const residentIds = split ? [state.split.topId, state.split.bottomId] : [state.activeId];
  const residentTabs = state.tabs.filter(tab => residentIds.includes(tab.id));
  const quickCardWidth = Math.max(92, Math.floor((width - 60) / 3));

  const openNewTab = useCallback(() => {
    setTabsVisible(false);
    dispatch({ type: 'new' });
    setAddress('');
    requestAnimationFrame(() => addressRef.current?.focus());
  }, [dispatch]);

  const saveFavorite = useCallback(() => {
    if (!favoriteEditor) return;
    const url = resolveAddress(favoriteEditor.url);
    if (!url) {
      Alert.alert('رابط غير صالح', 'أدخل رابط http أو https صالحًا.');
      return;
    }
    const duplicate = stateRef.current.favorites.some(site => site.id !== favoriteEditor.id && site.url === url);
    if (duplicate) {
      Alert.alert('الموقع موجود', 'هذا الرابط موجود بالفعل ضمن المواقع السريعة.');
      return;
    }
    if (favoriteEditor.id) dispatch({ type: 'updateFavorite', id: favoriteEditor.id, title: favoriteEditor.title, url });
    else dispatch({ type: 'favorite', title: favoriteEditor.title, url });
    setFavoriteEditor(null);
  }, [dispatch, favoriteEditor]);

  const manageFavorite = useCallback((favorite: Favorite) => {
    const index = stateRef.current.favorites.findIndex(site => site.id === favorite.id);
    Alert.alert(favorite.title, 'يمكنك تعديل الموقع أو تغيير ترتيبه.', [
      { text: 'إلغاء', style: 'cancel' },
      { text: 'تعديل', onPress: () => setFavoriteEditor({ ...favorite }) },
      ...(index > 0 ? [{ text: 'تحريك للأمام', onPress: () => dispatch({ type: 'moveFavorite', id: favorite.id, direction: -1 as const }) }] : []),
      ...(index < stateRef.current.favorites.length - 1 ? [{ text: 'تحريك للخلف', onPress: () => dispatch({ type: 'moveFavorite', id: favorite.id, direction: 1 as const }) }] : []),
      { text: 'حذف', style: 'destructive', onPress: () => dispatch({ type: 'removeFavorite', id: favorite.id }) },
    ]);
  }, [dispatch]);

  const goHome = useCallback(() => {
    setImmersive(false);
    setChromeHidden(false);
    setPriceScreen(false);
    dispatch({ type: 'home' });
  }, [dispatch]);

  const openPrices = useCallback(() => {
    setImmersive(false);
    setChromeHidden(false);
    setPriceScreen(true);
  }, []);

  if (!ready) {
    return (
      <SafeAreaView style={styles.splash}>
        <View style={styles.splashMark}><Ionicons name="infinite" size={32} color="#fff" /></View>
        <Text style={styles.splashLogo}>شامل</Text>
        <ActivityIndicator color={colors.green} />
        <Text style={styles.hint}>استعادة جلسة التصفح…</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <StatusBar style={darkMode ? 'light' : 'dark'} hidden={immersive} />

      {!state.home && !immersive && !chromeHidden && (
        <View style={styles.browserTopBar}>
          <IconButton icon="home-outline" label="الرئيسية" onPress={goHome} size={19} />
          <View style={styles.addressBox}>
            <Ionicons name={active.url.startsWith('https://') ? 'lock-closed' : 'globe-outline'} size={13} color={colors.muted} />
            <TextInput
              ref={addressRef}
              testID="address"
              accessibilityLabel="ابحث أو أدخل رابط موقع"
              placeholder="ابحث أو أدخل رابطًا"
              placeholderTextColor={colors.muted}
              style={styles.address}
              value={address}
              onChangeText={setAddress}
              onFocus={() => { editing.current = true; }}
              onBlur={() => { editing.current = false; }}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="web-search"
              returnKeyType="go"
              onSubmitEditing={() => open(address)}
              selectTextOnFocus
              clearButtonMode="while-editing"
            />
            {split && <View style={styles.paneChip}><View style={styles.activeDot} /><Text style={styles.paneChipText}>{activePaneLabel}</Text></View>}
            {navigation?.loading && <ActivityIndicator size="small" color={colors.green} />}
          </View>
          <IconButton icon="arrow-forward" label="فتح الرابط" onPress={() => open(address || HARAJ)} testID="open-address" active size={19} />
          <IconButton icon="pricetag-outline" label="أضف الصفحة النشطة للمقارنة" disabled={!active.url} onPress={requestProductExtraction} size={18} />
          <IconButton icon="star-outline" label="حفظ الموقع" disabled={!active.url} onPress={() => dispatch({ type: 'favorite', title: active.title, url: active.url })} size={18} />
        </View>
      )}

      {storageError && <Text accessibilityRole="alert" style={styles.storageError}>تعذر حفظ الجلسة محليًا. تحقق من مساحة الجهاز.</Text>}
      {comparisonError && <Text accessibilityRole="alert" style={styles.storageError}>تعذر حفظ قائمة المقارنة محليًا.</Text>}

      <View
        style={styles.scene}
        testID="browser-scene"
        onLayout={event => {
          setSceneWidth(event.nativeEvent.layout.width);
          setSceneHeight(event.nativeEvent.layout.height);
        }}
      >
        {residentTabs.map(tab => {
          const slot: PaneSlot | null = split ? (tab.id === state.split.topId ? 'top' : 'bottom') : null;
          const visible = !state.home && !priceScreen && (split ? (expanded ? tab.id === expanded : true) : tab.id === state.activeId);
          const box = split && !expanded
            ? (slot === 'bottom' ? layout.secondary : layout.primary)
            : fullBox;
          const fitFullPage = sideBySide && (slot === 'bottom' ? state.split.fitBottom : state.split.fitTop);
          return (
            <TabPage
              key={tab.id}
              tab={tab}
              visible={visible}
              selected={tab.id === state.activeId}
              split={split}
              expanded={expanded === tab.id}
              orientation={state.split.orientation}
              fitFullPage={fitFullPage}
              toolsVisible={paneToolsVisible && !immersive}
              slot={slot}
              box={box}
              register={register}
              navigate={navigate}
              focus={focus}
              expand={expand}
              toggleFit={pane => dispatch({ type: 'togglePaneFit', pane })}
              toggleTools={() => setPaneToolsVisible(value => !value)}
              choose={setPickerPane}
              swap={() => dispatch({ type: 'swapPanes' })}
              popup={popup}
              diagnoseFit={fitSmokeEnabled}
              onWebMessage={handleWebMessage}
              onWebScroll={handleWebScroll}
            />
          );
        })}

        {!state.home && split && !expanded && (
          <View
            testID="split-divider"
            accessibilityRole="adjustable"
            accessibilityLabel={`حجم النافذة ${sideBySide ? 'اليمنى' : 'العلوية'}`}
            accessibilityValue={{ min: 20, max: 80, now: Math.round(state.split.ratio * 100) }}
            accessibilityActions={[
              { name: 'increment', label: `تكبير النافذة ${sideBySide ? 'اليمنى' : 'العلوية'}` },
              { name: 'decrement', label: `تصغير النافذة ${sideBySide ? 'اليمنى' : 'العلوية'}` },
            ]}
            onAccessibilityAction={event => dispatch({ type: 'ratio', value: state.split.ratio + (event.nativeEvent.actionName === 'increment' ? 0.05 : -0.05) })}
            {...pan.panHandlers}
            style={[styles.divider, sideBySide && styles.dividerVertical, layout.divider]}
          >
            <View style={[styles.handle, sideBySide && styles.handleVertical]} />
          </View>
        )}

        {fitSmokeEnabled && (
          <View pointerEvents="none" style={styles.fitMetricsOverlay}>
            {Object.values(fitMetrics).map(value => <Text key={value} style={styles.fitMetricsText}>{value}</Text>)}
          </View>
        )}

        {state.home && !priceScreen && (
          <ScrollView style={styles.home} contentContainerStyle={styles.homeContent} testID="home" keyboardShouldPersistTaps="handled">
            <View style={styles.homeHeader}>
              <Pressable accessibilityRole="button" accessibilityLabel="عرض التبويبات" onPress={() => setTabsVisible(true)} style={styles.tabsPill}>
                <Ionicons name="copy-outline" size={17} color={colors.green} />
                <Text style={styles.tabsPillText}>{state.tabs.length}</Text>
              </Pressable>
              <View style={styles.brand}>
                <View>
                  <Text style={styles.logo}>شامل</Text>
                  <Text style={styles.wordmark}>SHAMEL BROWSER</Text>
                </View>
                <View style={styles.brandMark}><Ionicons name="infinite" size={24} color="#fff" /></View>
              </View>
            </View>

            <View style={styles.hero}>
              <Text style={styles.eyebrow}>متصفحك العربي</Text>
              <Text style={styles.heroTitle}>مساحة أكبر للويب.</Text>
              <Text style={styles.heroHint}>تصفّح موقعًا واحدًا أو افتح موقعين معًا.</Text>
            </View>

            <View style={styles.homeSearch}>
              <IconButton icon="arrow-forward" label="فتح أو بحث" onPress={() => open(address || HARAJ)} active />
              <TextInput
                accessibilityLabel="ابحث أو أدخل رابط موقع"
                placeholder="ابحث أو أدخل رابطًا"
                placeholderTextColor={colors.muted}
                style={styles.homeSearchInput}
                value={address}
                onChangeText={setAddress}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="web-search"
                returnKeyType="go"
                onSubmitEditing={() => open(address)}
                selectTextOnFocus
              />
              <Ionicons name="search" size={20} color={colors.muted} />
            </View>

            <Pressable accessibilityRole="button" accessibilityLabel="فتح قسم الأسعار" onPress={openPrices} style={styles.pricesEntry}>
              <View style={styles.pricesEntryIcon}><Ionicons name="pricetags-outline" size={21} color={colors.green} /></View>
              <View style={styles.pricesEntryCopy}><Text style={styles.pricesEntryTitle}>الأسعار</Text><Text style={styles.pricesEntryText}>ابحث في المصادر المتاحة واحفظ العروض للمقارنة</Text></View>
              <Ionicons name="chevron-back" size={18} color={colors.green} />
            </Pressable>

            {!!active.url && (
              <Pressable accessibilityRole="button" onPress={() => dispatch({ type: 'browser' })} style={styles.resumeCard}>
                <Ionicons name="chevron-back" size={20} color={colors.green} />
                <View style={styles.resumeCopy}>
                  <Text style={styles.resumeLabel}>متابعة التصفح</Text>
                  <Text numberOfLines={1} style={styles.resumeTitle}>{active.title}</Text>
                </View>
                <View style={styles.resumeIcon}><Ionicons name="globe-outline" size={20} color={colors.green} /></View>
              </Pressable>
            )}

            <View style={styles.sectionHeading}>
              <Pressable accessibilityRole="button" accessibilityLabel="إضافة موقع سريع" onPress={() => setFavoriteEditor({ title: '', url: '' })} style={styles.addSiteButton}>
                <Ionicons name="add" size={18} color={colors.green} />
                <Text style={styles.addSiteText}>إضافة</Text>
              </Pressable>
              <View>
                <Text style={styles.sectionTitle}>مواقع سريعة</Text>
                <Text style={styles.sectionHint}>اضغط مطولًا للتعديل والترتيب</Text>
              </View>
            </View>

            <View style={styles.favorites}>
              {state.favorites.map(favorite => {
                const appearance = siteAppearance(favorite);
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`فتح ${favorite.title}`}
                    accessibilityHint="اضغط مطولًا لتعديل الموقع أو ترتيبه"
                    key={favorite.id}
                    onPress={() => open(favorite.url)}
                    onLongPress={() => manageFavorite(favorite)}
                    style={({ pressed }) => [styles.favorite, { width: quickCardWidth }, pressed && styles.favoritePressed]}
                  >
                    <View style={[styles.favoriteIcon, { backgroundColor: appearance.background }]}>
                      <Ionicons name={appearance.icon} size={25} color={appearance.color} />
                    </View>
                    <Text numberOfLines={1} style={styles.favoriteName}>{favorite.title}</Text>
                    <Text numberOfLines={1} style={styles.favoriteHost}>{new URL(favorite.url).hostname.replace(/^www\./, '')}</Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.splitFeature}>
              <View style={styles.splitFeatureCopy}>
                <Text style={styles.splitFeatureTitle}>تقسيم الشاشة</Text>
                <Text style={styles.splitFeatureText}>اختر التخطيط، ويمكن تغييره أثناء التصفح</Text>
                <View style={styles.splitOptions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="بدء تقسيم فوق وتحت"
                    onPress={() => {
                      dispatch({ type: 'splitOrientation', orientation: 'stacked' });
                      dispatch({ type: 'split' });
                    }}
                    style={({ pressed }) => [styles.splitOption, pressed && styles.pressed]}
                  >
                    <Ionicons name="swap-vertical" size={17} color={colors.green} />
                    <Text style={styles.splitOptionText}>فوق وتحت</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="بدء تقسيم جنبًا إلى جنب"
                    onPress={() => {
                      dispatch({ type: 'splitOrientation', orientation: 'side-by-side' });
                      dispatch({ type: 'split' });
                    }}
                    style={({ pressed }) => [styles.splitOption, pressed && styles.pressed]}
                  >
                    <Ionicons name="swap-horizontal" size={17} color={colors.green} />
                    <Text style={styles.splitOptionText}>جنبًا إلى جنب</Text>
                  </Pressable>
                </View>
              </View>
              <View style={styles.splitGlyph}>
                <View style={styles.splitGlyphColumn} />
                <View style={styles.splitGlyphVerticalLine} />
                <View style={styles.splitGlyphColumn} />
              </View>
            </View>

            <Text style={styles.privacyNote}>تُحفظ التبويبات والمواقع على جهازك. تسجيل الدخول يتم داخل المواقع الأصلية، ولا يحفظ شامل كلمات المرور أو رموز التحقق.</Text>
          </ScrollView>
        )}

        {priceScreen && (
          <PricesScreen
            palette={colors}
            saved={comparisons}
            onClose={() => setPriceScreen(false)}
            onOpenOffer={url => open(url)}
            onSave={offer => setComparisons(items => upsertComparison(items, offer))}
            onRemove={id => setComparisons(items => items.filter(item => item.id !== id))}
            initialQuery={priceSmokeEnabled ? 'ايفون 16' : ''}
            autoSearch={priceSmokeEnabled}
          />
        )}

        {immersive && !state.home && !priceScreen && (
          <Pressable accessibilityRole="button" accessibilityLabel="الخروج من ملء الشاشة" onPress={() => { setImmersive(false); setChromeHidden(false); }} style={styles.fullscreenExit}>
            <Ionicons name="contract-outline" size={18} color="#fff" />
          </Pressable>
        )}

        {chromeHidden && !immersive && !state.home && !priceScreen && (
          <Pressable accessibilityRole="button" accessibilityLabel="إظهار أدوات المتصفح" onPress={() => setChromeHidden(false)} style={styles.chromeReveal}>
            <Ionicons name="chevron-down" size={17} color="#fff" />
          </Pressable>
        )}
      </View>

      {!state.home && !immersive && !chromeHidden && (
        <View style={styles.toolbar}>
          <IconButton icon="chevron-back" label="رجوع" disabled={!navigation?.back} onPress={() => webviews.current.get(state.activeId)?.goBack()} />
          <IconButton icon="chevron-forward" label="تقدم" disabled={!navigation?.forward} onPress={() => webviews.current.get(state.activeId)?.goForward()} />
          <IconButton
            icon={navigation?.loading ? 'close' : 'reload'}
            label={navigation?.loading ? 'إيقاف التحميل' : 'تحديث'}
            onPress={() => navigation?.loading ? webviews.current.get(state.activeId)?.stopLoading() : webviews.current.get(state.activeId)?.reload()}
          />
          <IconButton icon="copy-outline" label="التبويبات" badge={state.tabs.length} onPress={() => setTabsVisible(true)} />
          {split && (
            <IconButton
              icon={sideBySide ? 'swap-vertical' : 'swap-horizontal'}
              label={sideBySide ? 'التبديل إلى فوق وتحت' : 'التبديل إلى جنبًا إلى جنب'}
              testID="toggle-split-orientation"
              active
              onPress={() => dispatch({ type: 'toggleSplitOrientation' })}
            />
          )}
          <IconButton icon={split ? 'remove-outline' : 'git-compare-outline'} label={split ? 'إنهاء التقسيم' : 'تقسيم الشاشة'} active={split} onPress={() => dispatch({ type: split ? 'unsplit' : 'split' })} />
          <IconButton icon="expand-outline" label="ملء الشاشة" onPress={() => { setImmersive(true); setChromeHidden(false); Keyboard.dismiss(); }} />
          <IconButton icon="home-outline" label="الرئيسية" onPress={goHome} />
        </View>
      )}

      <Sheet visible={tabsVisible} title={`التبويبات (${state.tabs.length})`} onClose={() => setTabsVisible(false)}>
        <View style={styles.sheetActions}>
          <Pressable testID="new-tab" accessibilityRole="button" onPress={openNewTab} style={styles.primarySheetButton}>
            <Ionicons name="add" size={20} color="#fff" />
            <Text style={styles.primarySheetButtonText}>تبويب جديد</Text>
          </Pressable>
        </View>
        <ScrollView style={styles.sheetList} contentContainerStyle={styles.sheetListContent}>
          {state.tabs.map(tab => (
            <Pressable
              key={tab.id}
              accessibilityRole="button"
              accessibilityLabel={`فتح تبويب ${tab.title}`}
              onPress={() => { dispatch({ type: 'select', id: tab.id }); setTabsVisible(false); }}
              style={[styles.tabRow, tab.id === state.activeId && styles.tabRowActive]}
            >
              <Pressable accessibilityRole="button" accessibilityLabel={`إغلاق ${tab.title}`} hitSlop={8} onPress={() => dispatch({ type: 'close', id: tab.id })} style={styles.closeTab}>
                <Ionicons name="close" size={19} color={colors.muted} />
              </Pressable>
              <View style={styles.tabRowCopy}>
                <Text numberOfLines={1} style={styles.tabRowTitle}>{tab.title}</Text>
                <Text numberOfLines={1} style={styles.tabRowUrl}>{tab.url || 'صفحة جديدة'}</Text>
              </View>
              <Ionicons name={tab.id === state.activeId ? 'radio-button-on' : 'radio-button-off'} size={20} color={colors.green} />
            </Pressable>
          ))}
        </ScrollView>
      </Sheet>

      <Sheet
        visible={!!pickerPane}
        title={`اختيار تبويب للنافذة ${pickerPane === 'top' ? (sideBySide ? 'اليمنى' : 'العلوية') : (sideBySide ? 'اليسرى' : 'السفلية')}`}
        onClose={() => setPickerPane(null)}
      >
        <ScrollView style={styles.sheetList} contentContainerStyle={styles.sheetListContent}>
          {state.tabs.map(tab => {
            const selected = pickerPane === 'top' ? tab.id === state.split.topId : tab.id === state.split.bottomId;
            return (
              <Pressable
                key={tab.id}
                accessibilityRole="button"
                onPress={() => {
                  if (pickerPane) dispatch({ type: 'assignPane', pane: pickerPane, id: tab.id });
                  setPickerPane(null);
                }}
                style={[styles.tabRow, selected && styles.tabRowActive]}
              >
                <View style={styles.tabRowCopy}>
                  <Text numberOfLines={1} style={styles.tabRowTitle}>{tab.title}</Text>
                  <Text numberOfLines={1} style={styles.tabRowUrl}>{tab.url || 'صفحة جديدة'}</Text>
                </View>
                <Ionicons name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={21} color={colors.green} />
              </Pressable>
            );
          })}
          <Pressable accessibilityRole="button" onPress={() => { setPickerPane(null); openNewTab(); }} style={styles.secondarySheetButton}>
            <Ionicons name="add" size={20} color={colors.green} />
            <Text style={styles.secondarySheetButtonText}>إنشاء تبويب جديد</Text>
          </Pressable>
        </ScrollView>
      </Sheet>

      <Sheet visible={!!productReview} title="مراجعة المنتج قبل الحفظ" onClose={() => setProductReview(null)}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.productReviewForm}>
          <Text style={styles.reviewNotice}>استُخرجت البيانات من الصفحة النشطة فقط. راجعها لأن المتجر قد يعرض أكثر من سعر أو يغيّر تنسيقه.</Text>
          {!!productReview && productReview.candidate.prices.length > 1 && <Text style={styles.reviewWarning}>عُثر على عدة أسعار: {productReview.candidate.prices.map(price => `${price} ر.س`).join('، ')}</Text>}
          <Text style={styles.fieldLabel}>اسم المنتج</Text>
          <TextInput accessibilityLabel="اسم المنتج المستخرج" value={productReview?.name || ''} onChangeText={name => setProductReview(current => current ? { ...current, name } : current)} style={styles.formInput} textAlign="right" />
          <Text style={styles.fieldLabel}>الموديل أو السعة</Text>
          <TextInput accessibilityLabel="موديل المنتج" value={productReview?.model || ''} onChangeText={model => setProductReview(current => current ? { ...current, model } : current)} style={styles.formInput} textAlign="right" />
          <Text style={styles.fieldLabel}>السعر بالريال السعودي</Text>
          <TextInput accessibilityLabel="سعر المنتج" value={productReview?.price || ''} onChangeText={price => setProductReview(current => current ? { ...current, price } : current)} style={styles.formInput} keyboardType="decimal-pad" textAlign="left" />
          <Text style={styles.fieldLabel}>الحالة</Text>
          <View style={styles.conditionRow}>
            {([['new', 'جديد'], ['used', 'مستعمل'], ['unknown', 'غير محدد']] as const).map(([value, label]) => (
              <Pressable key={value} accessibilityRole="button" onPress={() => setProductReview(current => current ? { ...current, condition: value } : current)} style={[styles.conditionButton, productReview?.condition === value && styles.conditionButtonActive]}>
                <Text style={[styles.conditionText, productReview?.condition === value && styles.conditionTextActive]}>{label}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable accessibilityRole="button" onPress={saveReviewedProduct} style={styles.saveSiteButton}><Text style={styles.saveSiteButtonText}>حفظ في قائمة المقارنة</Text></Pressable>
        </ScrollView>
      </Sheet>

      <Sheet visible={!!favoriteEditor} title={favoriteEditor?.id ? 'تعديل الموقع السريع' : 'إضافة موقع سريع'} onClose={() => setFavoriteEditor(null)}>
        <View style={styles.favoriteForm}>
          <Text style={styles.fieldLabel}>اسم الموقع</Text>
          <TextInput
            accessibilityLabel="اسم الموقع"
            placeholder="مثال: الأخبار"
            placeholderTextColor={colors.muted}
            value={favoriteEditor?.title || ''}
            onChangeText={title => setFavoriteEditor(current => current ? { ...current, title } : current)}
            style={styles.formInput}
            textAlign="right"
          />
          <Text style={styles.fieldLabel}>الرابط</Text>
          <TextInput
            accessibilityLabel="رابط الموقع"
            placeholder="https://example.com"
            placeholderTextColor={colors.muted}
            value={favoriteEditor?.url || ''}
            onChangeText={url => setFavoriteEditor(current => current ? { ...current, url } : current)}
            style={styles.formInput}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            textAlign="left"
          />
          <Pressable accessibilityRole="button" onPress={saveFavorite} style={styles.saveSiteButton}>
            <Text style={styles.saveSiteButtonText}>حفظ الموقع</Text>
          </Pressable>
        </View>
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  splash: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12, backgroundColor: colors.bg },
  splashMark: { width: 58, height: 58, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.green },
  splashLogo: { color: colors.ink, fontSize: 30, fontWeight: '800' },
  hint: { color: colors.muted, textAlign: 'center', lineHeight: 22, fontSize: 13 },

  iconButton: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  iconButtonCompact: { width: 26, height: 26, borderRadius: 8 },
  iconButtonActive: { backgroundColor: colors.green },
  disabled: { opacity: 0.28 },
  pressed: { opacity: 0.58, transform: [{ scale: 0.96 }] },
  badge: { position: 'absolute', top: 2, right: 1, minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 3, backgroundColor: colors.green, borderWidth: 2, borderColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#fff', fontSize: 8, fontWeight: '800' },

  browserTopBar: { height: 44, paddingHorizontal: 3, paddingVertical: 3, flexDirection: 'row', alignItems: 'center', gap: 1, backgroundColor: colors.bg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  addressBox: { flex: 1, minHeight: 34, paddingHorizontal: 8, borderRadius: 11, flexDirection: 'row-reverse', alignItems: 'center', gap: 5, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  address: { flex: 1, minWidth: 24, paddingVertical: 5, color: colors.ink, fontSize: 12, textAlign: 'right' },
  paneChip: { flexDirection: 'row-reverse', alignItems: 'center', gap: 4, paddingHorizontal: 6, height: 22, borderRadius: 7, backgroundColor: colors.mint },
  paneChipText: { color: colors.greenDark, fontSize: 9, fontWeight: '700' },
  activeDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.green },
  storageError: { paddingHorizontal: 12, paddingVertical: 5, textAlign: 'right', color: colors.danger, backgroundColor: colors.errorBg, fontSize: 10 },

  scene: { flex: 1, position: 'relative', overflow: 'hidden', backgroundColor: colors.card },
  pane: { position: 'absolute', backgroundColor: colors.card, overflow: 'hidden' },
  focusedPane: { borderColor: colors.green, borderWidth: 1.5 },
  paneHeader: { height: 26, paddingHorizontal: 3, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.surface, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  paneHeaderCompact: { paddingHorizontal: 1 },
  paneHeaderActive: { backgroundColor: colors.mint },
  paneHeaderActions: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  paneTitleWrap: { minWidth: 0, paddingHorizontal: 4, flexDirection: 'row-reverse', alignItems: 'center', gap: 4 },
  paneTitle: { flex: 1, textAlign: 'right', color: colors.muted, fontSize: 10, fontWeight: '600' },
  fitBadge: { color: colors.greenDark, fontSize: 8, fontWeight: '900' },
  paneToolsReveal: { position: 'absolute', top: 4, zIndex: 8, width: 28, height: 24, borderRadius: 9, backgroundColor: colors.mint, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  paneToolsRevealRight: { right: 4 },
  paneToolsRevealLeft: { left: 4 },
  fitMetricsOverlay: { position: 'absolute', left: 6, right: 6, bottom: 5, zIndex: 20, paddingHorizontal: 7, paddingVertical: 4, borderRadius: 7, backgroundColor: 'rgba(0,0,0,0.72)' },
  fitMetricsText: { color: '#fff', fontSize: 8, textAlign: 'left' },
  webViewport: { flex: 1, position: 'relative', overflow: 'hidden', backgroundColor: colors.card },
  web: { flex: 1, backgroundColor: colors.card },
  webFitted: { position: 'absolute', top: 0, left: 0, backgroundColor: colors.card },
  blank: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 9 },
  blankIcon: { width: 60, height: 60, borderRadius: 22, backgroundColor: colors.mint, alignItems: 'center', justifyContent: 'center' },
  blankTitle: { color: colors.ink, fontSize: 19, fontWeight: '800' },
  loadingTrack: { position: 'absolute', top: 0, left: 0, right: 0, height: 2, zIndex: 6, backgroundColor: colors.mint },
  loadingLine: { height: 2, width: '72%', backgroundColor: colors.green },
  errorCard: { position: 'absolute', bottom: 10, left: 10, right: 10, padding: 10, borderRadius: 14, backgroundColor: colors.errorBg, borderWidth: 1, borderColor: colors.line, flexDirection: 'row', alignItems: 'center', gap: 8, zIndex: 7 },
  errorCopy: { flex: 1, flexDirection: 'row-reverse', alignItems: 'center', gap: 7 },
  errorText: { flex: 1, textAlign: 'right', color: colors.danger, fontSize: 10, lineHeight: 16 },
  externalButton: { paddingHorizontal: 9, paddingVertical: 7, borderRadius: 9, backgroundColor: colors.mint },
  externalButtonText: { color: colors.danger, fontSize: 10, fontWeight: '700' },
  divider: { position: 'absolute', left: 0, right: 0, height: 12, backgroundColor: '#e1eee7', zIndex: 5, alignItems: 'center', justifyContent: 'center', borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#c9ded3' },
  handle: { width: 46, height: 3, borderRadius: 2, backgroundColor: '#78a692' },
  dividerVertical: { right: undefined, bottom: 0, height: undefined, borderTopWidth: 0, borderBottomWidth: 0, borderLeftWidth: StyleSheet.hairlineWidth, borderRightWidth: StyleSheet.hairlineWidth },
  handleVertical: { width: 4, height: 52 },

  home: { ...StyleSheet.absoluteFillObject, zIndex: 8, backgroundColor: colors.bg },
  homeContent: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 34 },
  homeHeader: { minHeight: 62, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brand: { flexDirection: 'row-reverse', alignItems: 'center', gap: 10 },
  brandMark: { width: 42, height: 42, borderRadius: 15, backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center' },
  logo: { color: colors.ink, fontSize: 27, lineHeight: 31, fontWeight: '900', textAlign: 'right' },
  wordmark: { color: colors.muted, fontSize: 7, letterSpacing: 2.1, textAlign: 'right' },
  tabsPill: { height: 38, minWidth: 58, paddingHorizontal: 11, borderRadius: 13, flexDirection: 'row', gap: 7, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.mint },
  tabsPillText: { color: colors.green, fontWeight: '800', fontSize: 13 },
  hero: { paddingTop: 20, paddingBottom: 19 },
  eyebrow: { color: colors.green, fontSize: 11, fontWeight: '800', textAlign: 'right', marginBottom: 8 },
  heroTitle: { color: colors.ink, fontSize: 31, lineHeight: 41, fontWeight: '900', textAlign: 'right' },
  heroHint: { color: colors.muted, fontSize: 12, textAlign: 'right', marginTop: 7 },
  homeSearch: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 8, borderRadius: 17, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, shadowColor: '#0d3429', shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
  homeSearchInput: { flex: 1, paddingVertical: 11, color: colors.ink, textAlign: 'right', fontSize: 14 },
  pricesEntry: { minHeight: 50, marginTop: 10, paddingHorizontal: 11, borderRadius: 15, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, flexDirection: 'row', alignItems: 'center', gap: 9 },
  pricesEntryIcon: { width: 34, height: 34, borderRadius: 11, backgroundColor: colors.mint, alignItems: 'center', justifyContent: 'center' },
  pricesEntryCopy: { flex: 1, alignItems: 'flex-end' },
  pricesEntryTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' },
  pricesEntryText: { color: colors.muted, fontSize: 9, marginTop: 2, textAlign: 'right' },
  resumeCard: { marginTop: 11, minHeight: 65, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 17, backgroundColor: colors.mint },
  resumeCopy: { flex: 1, alignItems: 'flex-end' },
  resumeLabel: { color: colors.green, fontSize: 10, fontWeight: '700' },
  resumeTitle: { maxWidth: '100%', color: colors.ink, fontSize: 13, fontWeight: '700', marginTop: 3 },
  resumeIcon: { width: 39, height: 39, borderRadius: 13, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  sectionHeading: { marginTop: 25, marginBottom: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  sectionTitle: { color: colors.ink, fontSize: 18, fontWeight: '900', textAlign: 'right' },
  sectionHint: { color: colors.muted, fontSize: 9, textAlign: 'right', marginTop: 4 },
  addSiteButton: { height: 36, paddingHorizontal: 11, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.mint },
  addSiteText: { color: colors.green, fontSize: 11, fontWeight: '800' },
  favorites: { flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'flex-start', gap: 12 },
  favorite: { minHeight: 112, padding: 11, borderRadius: 18, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, alignItems: 'flex-end' },
  favoritePressed: { opacity: 0.65, transform: [{ scale: 0.98 }] },
  favoriteIcon: { width: 43, height: 43, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 9 },
  favoriteName: { maxWidth: '100%', color: colors.ink, fontSize: 12, fontWeight: '800', textAlign: 'right' },
  favoriteHost: { maxWidth: '100%', color: colors.muted, fontSize: 8, textAlign: 'right', marginTop: 4 },
  splitFeature: { minHeight: 112, marginTop: 22, padding: 14, borderRadius: 21, backgroundColor: darkMode ? '#123f31' : colors.green, flexDirection: 'row', alignItems: 'center', gap: 12 },
  splitFeatureCopy: { flex: 1, alignItems: 'flex-end' },
  splitFeatureTitle: { color: '#fff', fontSize: 16, fontWeight: '900' },
  splitFeatureText: { color: '#cce8dc', fontSize: 10, marginTop: 5 },
  splitOptions: { marginTop: 11, flexDirection: 'row-reverse', alignItems: 'center', gap: 7 },
  splitOption: { minHeight: 34, paddingHorizontal: 9, borderRadius: 10, backgroundColor: colors.card, flexDirection: 'row-reverse', alignItems: 'center', justifyContent: 'center', gap: 4 },
  splitOptionText: { color: colors.green, fontSize: 10, fontWeight: '800' },
  splitGlyph: { width: 48, height: 56, borderRadius: 12, padding: 6, backgroundColor: colors.card, flexDirection: 'row', gap: 3 },
  splitGlyphColumn: { flex: 1, borderRadius: 4, backgroundColor: colors.mintStrong },
  splitGlyphVerticalLine: { width: 3, borderRadius: 2, backgroundColor: colors.green },
  privacyNote: { color: colors.muted, fontSize: 10, lineHeight: 18, textAlign: 'right', marginTop: 22 },

  toolbar: { height: 46, paddingHorizontal: 3, flexDirection: 'row', justifyContent: 'space-evenly', alignItems: 'center', backgroundColor: colors.bg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  fullscreenExit: { position: 'absolute', top: 7, right: 7, zIndex: 30, width: 34, height: 34, borderRadius: 12, backgroundColor: 'rgba(11,107,80,0.88)', alignItems: 'center', justifyContent: 'center' },
  chromeReveal: { position: 'absolute', top: 5, left: '50%', transform: [{ translateX: -21 }], zIndex: 30, width: 42, height: 24, borderRadius: 12, backgroundColor: 'rgba(11,107,80,0.88)', alignItems: 'center', justifyContent: 'center' },

  modalRoot: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(9, 26, 21, 0.32)' },
  sheet: { maxHeight: '82%', minHeight: 230, paddingTop: 7, borderTopLeftRadius: 26, borderTopRightRadius: 26, backgroundColor: colors.bg, overflow: 'hidden' },
  sheetHandle: { width: 42, height: 5, borderRadius: 3, alignSelf: 'center', backgroundColor: '#b9c9c1', marginBottom: 5 },
  sheetHeader: { minHeight: 52, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sheetTitle: { flex: 1, color: colors.ink, fontSize: 17, fontWeight: '900', textAlign: 'right', paddingRight: 8 },
  sheetActions: { paddingHorizontal: 14, paddingBottom: 7 },
  primarySheetButton: { height: 44, borderRadius: 14, backgroundColor: colors.green, flexDirection: 'row', gap: 7, alignItems: 'center', justifyContent: 'center' },
  primarySheetButtonText: { color: '#fff', fontSize: 13, fontWeight: '800' },
  secondarySheetButton: { height: 48, marginTop: 5, borderRadius: 15, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.mint, flexDirection: 'row', gap: 7, alignItems: 'center', justifyContent: 'center' },
  secondarySheetButtonText: { color: colors.green, fontSize: 12, fontWeight: '800' },
  sheetList: { flexGrow: 0 },
  sheetListContent: { paddingHorizontal: 14, paddingBottom: 22, gap: 8 },
  tabRow: { minHeight: 61, paddingHorizontal: 11, paddingVertical: 8, borderRadius: 16, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, flexDirection: 'row', alignItems: 'center', gap: 9 },
  tabRowActive: { borderColor: '#8bb8a5', backgroundColor: colors.mint },
  closeTab: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  tabRowCopy: { flex: 1, alignItems: 'flex-end' },
  tabRowTitle: { maxWidth: '100%', color: colors.ink, fontSize: 12, fontWeight: '800', textAlign: 'right' },
  tabRowUrl: { maxWidth: '100%', color: colors.muted, fontSize: 9, textAlign: 'right', marginTop: 4 },
  favoriteForm: { paddingHorizontal: 16, paddingBottom: 22 },
  productReviewForm: { paddingHorizontal: 16, paddingBottom: 24 },
  reviewNotice: { color: colors.muted, backgroundColor: colors.surface, borderRadius: 11, padding: 9, fontSize: 9, lineHeight: 15, textAlign: 'right' },
  reviewWarning: { color: colors.danger, backgroundColor: colors.errorBg, borderRadius: 10, padding: 8, marginTop: 7, fontSize: 9, textAlign: 'right' },
  conditionRow: { flexDirection: 'row-reverse', gap: 7 },
  conditionButton: { flex: 1, minHeight: 38, borderRadius: 11, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' },
  conditionButtonActive: { borderColor: colors.green, backgroundColor: colors.mint },
  conditionText: { color: colors.muted, fontSize: 10, fontWeight: '700' },
  conditionTextActive: { color: colors.greenDark },
  fieldLabel: { color: colors.ink, fontSize: 11, fontWeight: '800', textAlign: 'right', marginBottom: 6, marginTop: 9 },
  formInput: { minHeight: 47, paddingHorizontal: 13, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, color: colors.ink, fontSize: 13 },
  saveSiteButton: { height: 48, marginTop: 18, borderRadius: 15, backgroundColor: colors.green, alignItems: 'center', justifyContent: 'center' },
  saveSiteButtonText: { color: '#fff', fontSize: 13, fontWeight: '900' },
});
