import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Keyboard, PanResponder, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { WebView } from 'react-native-webview';
import type { WebViewNavigation } from 'react-native-webview';
import { Action, BrowserState, HARAJ, initialState, reducer, resolveAddress, Tab, webUrl } from './browser';
import { loadState, saveState } from './storage';

type Navigation = { back: boolean; forward: boolean; loading: boolean };
const colors = { ink: '#132f2b', green: '#11634e', mint: '#e5f4ec', bg: '#f4f7f5', muted: '#657b73', line: '#d9e4de' };

function Button({ label, onPress, disabled, primary, testID }: { label: string; onPress: () => void; disabled?: boolean; primary?: boolean; testID?: string }) {
  return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.button, primary && styles.primary, disabled && styles.disabled, pressed && { opacity: 0.65 }]}>
    <Text style={[styles.buttonText, primary && { color: '#fff' }]}>{label}</Text>
  </Pressable>;
}

function TabPage({ tab, visible, selected, split, expanded, box, register, navigate, focus, expand, popup, changed }: {
  tab: Tab; visible: boolean; selected: boolean; split: boolean; expanded: boolean;
  box: { top: number; height: number }; register: (id: string, ref: WebView | null) => void;
  navigate: (id: string, nav: WebViewNavigation) => void; focus: (id: string) => void; expand: (id: string) => void;
  popup: (url: string) => void; changed: number;
}) {
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const source = useMemo(() => ({ uri: tab.loadUrl }), [tab.loadUrl]);
  useEffect(() => { setError(''); }, [tab.loadUrl, changed]);
  return <View testID={`pane-${tab.id}`} pointerEvents={visible ? 'auto' : 'none'} accessibilityElementsHidden={!visible}
    importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
    onTouchStart={() => focus(tab.id)}
    style={[styles.pane, { top: box.top, height: box.height, opacity: visible ? 1 : 0, zIndex: visible ? 2 : 0 }, selected && split && styles.focusedPane]}>
    <View style={styles.paneHeader}>
      {split && <Button label={expanded ? 'إعادة التقسيم' : 'تكبير'} onPress={() => expand(tab.id)} />}
      {selected && split && <Text style={styles.activeTag}>نشط</Text>}
      <Text numberOfLines={1} style={styles.paneTitle}>{tab.title}</Text>
    </View>
    {!tab.loadUrl ? <View style={styles.blank}><Text style={styles.blankTitle}>صفحة جديدة</Text><Text style={styles.hint}>المس هذا القسم ثم أدخل رابطًا في الشريط العلوي.</Text></View> :
      <WebView ref={ref => register(tab.id, ref)} testID={`webview-${tab.id}`} style={styles.web} source={source}
        javaScriptEnabled domStorageEnabled sharedCookiesEnabled thirdPartyCookiesEnabled cacheEnabled incognito={false}
        allowsBackForwardNavigationGestures allowsInlineMediaPlayback
        originWhitelist={['*']}
        onShouldStartLoadWithRequest={request => request.url === 'about:blank' || !!webUrl(request.url)}
        onNavigationStateChange={nav => navigate(tab.id, nav)}
        onLoadStart={() => { setError(''); setLoading(true); }} onLoadEnd={() => setLoading(false)}
        onError={() => { setLoading(false); setError('تعذر تحميل الصفحة. تحقق من الاتصال ثم اضغط تحديث.'); }}
        onHttpError={event => { if (event.nativeEvent.statusCode >= 500) setError(`الموقع أعاد خطأ ${event.nativeEvent.statusCode}.`); }}
        onOpenWindow={event => popup(event.nativeEvent.targetUrl)}
        onContentProcessDidTerminate={() => setError('أوقف iOS عملية هذه الصفحة. اضغط تحديث لإعادة تحميلها.')}
      />}
    {loading && visible && <View pointerEvents="none" style={styles.loadingLine} />}
    {!!error && visible && <View style={styles.error}><Text style={styles.errorText}>{error}</Text></View>}
  </View>;
}

export default function App() { return <SafeAreaProvider><Browser /></SafeAreaProvider>; }
function Browser() {
  const [state, setState] = useState<BrowserState>(initialState);
  const stateRef = useRef(state);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const [address, setAddress] = useState('');
  const editing = useRef(false);
  const addressRef = useRef<TextInput>(null);
  const [navs, setNavs] = useState<Record<string, Navigation>>({});
  const webviews = useRef(new Map<string, WebView>());
  const [height, setHeight] = useState(400);
  const [dragRatio, setDragRatio] = useState<number | null>(null);
  const [reloadCount, setReloadCount] = useState(0);
  const [addingFavorite, setAddingFavorite] = useState(false);
  const [favoriteTitle, setFavoriteTitle] = useState('');
  const [favoriteUrl, setFavoriteUrl] = useState('');
  const dispatch = useCallback((action: Action) => setState(previous => { const next = reducer(previous, action); stateRef.current = next; return next; }), []);
  const persist = useCallback(() => saveState(stateRef.current).then(() => setStorageError(false)).catch(() => setStorageError(true)), []);
  useEffect(() => { let alive = true; loadState().then(value => { if (alive) { stateRef.current = value; setState(value); } }).catch(() => { if (alive) setStorageError(true); }).finally(() => { if (alive) setReady(true); }); return () => { alive = false; }; }, []);
  useEffect(() => { if (!ready) return; const timer = setTimeout(() => { void persist(); }, 200); return () => clearTimeout(timer); }, [state, ready, persist]);
  useEffect(() => { const subscription = AppState.addEventListener('change', value => { if (ready && value !== 'active') void persist(); }); return () => subscription.remove(); }, [ready, persist]);
  const active = state.tabs.find(t => t.id === state.activeId)!;
  useEffect(() => { if (!editing.current) setAddress(active?.url || ''); }, [active?.id, active?.url]);
  const open = (raw: string, newTab = false) => {
    const url = resolveAddress(raw);
    if (!url) { Alert.alert('رابط غير مدعوم', 'أدخل رابط http أو https أو عبارة للبحث.'); return; }
    editing.current = false; Keyboard.dismiss(); setAddress(url); dispatch({ type: 'open', url, newTab });
  };
  const navigate = useCallback((id: string, nav: WebViewNavigation) => {
    setNavs(old => ({ ...old, [id]: { back: nav.canGoBack, forward: nav.canGoForward, loading: nav.loading } }));
    dispatch({ type: 'navigated', id, url: nav.url, title: nav.title });
  }, [dispatch]);
  const register = useCallback((id: string, ref: WebView | null) => { if (ref) webviews.current.set(id, ref); else webviews.current.delete(id); }, []);
  const focus = useCallback((id: string) => dispatch({ type: 'select', id }), [dispatch]);
  const expand = useCallback((id: string) => dispatch({ type: 'expand', id }), [dispatch]);
  const popup = useCallback((url: string) => { if (webUrl(url)) dispatch({ type: 'open', url, newTab: true }); }, [dispatch]);
  const dragBase = useRef(0.5);
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => { dragBase.current = stateRef.current.split.ratio; },
    onPanResponderMove: (_, gesture) => setDragRatio(Math.max(0.2, Math.min(0.8, dragBase.current + gesture.dy / Math.max(1, height - 28)))),
    onPanResponderRelease: (_, gesture) => { dispatch({ type: 'ratio', value: dragBase.current + gesture.dy / Math.max(1, height - 28) }); setDragRatio(null); },
    onPanResponderTerminate: () => setDragRatio(null),
  }), [height, dispatch]);
  const split = state.split.enabled;
  const expanded = state.split.expandedId;
  const topHeight = Math.round((height - 28) * (dragRatio ?? state.split.ratio));
  const navigation = navs[state.activeId];
  if (!ready) return <SafeAreaView style={styles.splash}><ActivityIndicator color={colors.green} /><Text style={styles.hint}>استعادة جلسة شامل…</Text></SafeAreaView>;
  return <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
    <StatusBar style="dark" />
    <View style={styles.heading}><Button label="الرئيسية" onPress={() => dispatch({ type: 'home' })} /><View><Text style={styles.logo}>شامل</Text><Text style={styles.wordmark}>SHAMEL BROWSER</Text></View></View>
    <View style={styles.addressRow}>
      <Button label="فتح" primary onPress={() => open(address || HARAJ)} testID="open-address" />
      <TextInput ref={addressRef} testID="address" accessibilityLabel="ابحث أو أدخل رابط موقع" placeholder="ابحث أو أدخل رابط موقع" placeholderTextColor={colors.muted}
        style={styles.address} value={address} onChangeText={setAddress} onFocus={() => { editing.current = true; }}
        onBlur={() => { editing.current = false; }} autoCapitalize="none" autoCorrect={false} keyboardType="web-search" returnKeyType="go"
        onSubmitEditing={() => open(address)} selectTextOnFocus />
    </View>
    {storageError && <Text accessibilityRole="alert" style={styles.storageError}>تعذر حفظ الحالة محليًا. لا تغلق التطبيق قبل معالجة مساحة التخزين.</Text>}
    <View style={styles.scene} testID="browser-scene" onLayout={event => setHeight(event.nativeEvent.layout.height)}>
      {state.tabs.map(tab => {
        const visible = !state.home && (split ? (expanded ? tab.id === expanded : tab.id === state.split.topId || tab.id === state.split.bottomId) : tab.id === state.activeId);
        const isBottom = tab.id === state.split.bottomId;
        const box = split && !expanded ? { top: isBottom ? topHeight + 28 : 0, height: isBottom ? height - topHeight - 28 : topHeight } : { top: 0, height };
        return <TabPage key={tab.id} tab={tab} visible={visible} selected={tab.id === state.activeId} split={split} expanded={!!expanded} box={box}
          register={register} navigate={navigate} focus={focus} expand={expand} popup={popup} changed={reloadCount} />;
      })}
      {!state.home && split && !expanded && <View testID="split-divider" accessibilityRole="adjustable" accessibilityLabel="حجم القسم العلوي" accessibilityValue={{ min: 20, max: 80, now: Math.round(state.split.ratio * 100) }}
        accessibilityActions={[{ name: 'increment', label: 'تكبير القسم العلوي' }, { name: 'decrement', label: 'تصغير القسم العلوي' }]}
        onAccessibilityAction={event => dispatch({ type: 'ratio', value: state.split.ratio + (event.nativeEvent.actionName === 'increment' ? 0.05 : -0.05) })}
        {...pan.panHandlers} style={[styles.divider, { top: topHeight }]}><View style={styles.handle} /></View>}
      {state.home && <ScrollView style={styles.home} contentContainerStyle={styles.homeContent} testID="home">
        <View style={styles.hero}><Text style={styles.eyebrow}>مساحتك على الويب</Text><Text style={styles.heroTitle}>تصفّح بوضوح.{ '\n' }وافتح نافذتين معًا.</Text><Text style={styles.heroHint}>مواقعك وتبويباتك، في مكان واحد.</Text></View>
        <View style={styles.actions}><Button label="فتح المتصفح" primary onPress={() => active.url ? dispatch({ type: 'browser' }) : open(address || HARAJ)} /><Button label="تقسيم الشاشة" onPress={() => dispatch({ type: 'split' })} /></View>
        <View style={styles.sectionHeading}><Button label="إضافة موقع" onPress={() => { setFavoriteTitle(''); setFavoriteUrl(''); setAddingFavorite(true); }} /><Text style={styles.sectionTitle}>مواقع سريعة</Text></View>
        {addingFavorite && <View style={styles.favoriteForm}>
          <TextInput accessibilityLabel="اسم الموقع" placeholder="اسم الموقع" value={favoriteTitle} onChangeText={setFavoriteTitle} style={styles.formInput} />
          <TextInput accessibilityLabel="رابط الموقع" placeholder="https://example.com" value={favoriteUrl} onChangeText={setFavoriteUrl} style={styles.formInput} autoCapitalize="none" autoCorrect={false} />
          <View style={styles.actions}><Button label="حفظ الموقع" primary onPress={() => { const url = resolveAddress(favoriteUrl); if (!url) { Alert.alert('أدخل رابطًا صالحًا'); return; } dispatch({ type: 'favorite', title: favoriteTitle, url }); setAddingFavorite(false); }} /><Button label="إلغاء" onPress={() => setAddingFavorite(false)} /></View>
        </View>}
        <View style={styles.favorites}>{state.favorites.map(favorite => <Pressable accessibilityRole="button" accessibilityLabel={`فتح ${favorite.title}`} key={favorite.id} onPress={() => open(favorite.url)}
          onLongPress={() => Alert.alert(favorite.title, 'إزالة الموقع من المفضلة؟', [{ text: 'إلغاء', style: 'cancel' }, { text: 'إزالة', style: 'destructive', onPress: () => dispatch({ type: 'removeFavorite', id: favorite.id }) }])} style={styles.favorite}>
          <View style={styles.favoriteIcon}><Text style={styles.favoriteInitial}>{favorite.title[0]}</Text></View><Text numberOfLines={1} style={styles.favoriteName}>{favorite.title}</Text><Text numberOfLines={1} style={styles.favoriteHost}>{new URL(favorite.url).hostname}</Text>
        </Pressable>)}</View>
        <Text style={styles.privacyNote}>تُحفظ التبويبات والمفضلة على جهازك. تسجيل الدخول يتم داخل الموقع نفسه.</Text>
      </ScrollView>}
    </View>
    {!state.home && <View style={styles.toolbar}>
      <Button label="رجوع" disabled={!navigation?.back} onPress={() => webviews.current.get(state.activeId)?.goBack()} />
      <Button label="تقدم" disabled={!navigation?.forward} onPress={() => webviews.current.get(state.activeId)?.goForward()} />
      <Button label={navigation?.loading ? 'إيقاف' : 'تحديث'} onPress={() => { if (navigation?.loading) webviews.current.get(state.activeId)?.stopLoading(); else { setReloadCount(value => value + 1); webviews.current.get(state.activeId)?.reload(); } }} />
      <Button label={split ? 'إنهاء التقسيم' : 'تقسيم'} onPress={() => dispatch({ type: split ? 'unsplit' : 'split' })} />
      <Button label="حفظ" disabled={!active.url} onPress={() => dispatch({ type: 'favorite', title: active.title, url: active.url })} />
    </View>}
    <View style={styles.tabBar}>
      <Button label="＋" testID="new-tab" onPress={() => { dispatch({ type: 'new' }); setAddress(''); addressRef.current?.focus(); }} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabList}>
        {state.tabs.map(tab => <View key={tab.id} style={[styles.tab, tab.id === state.activeId && styles.activeTab]}>
          <Pressable accessibilityRole="button" accessibilityLabel={`إغلاق ${tab.title}`} onPress={() => dispatch({ type: 'close', id: tab.id })} style={styles.closeTab}><Text style={styles.closeText}>×</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={`تبويب ${tab.title}`} onPress={() => dispatch({ type: 'select', id: tab.id })} style={styles.selectTab}><Text numberOfLines={1} style={styles.tabTitle}>{tab.title}</Text></Pressable>
        </View>)}
      </ScrollView>
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg }, splash: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 18 },
  heading: { paddingHorizontal: 18, paddingVertical: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  logo: { color: colors.ink, fontSize: 30, fontWeight: '800', textAlign: 'right' }, wordmark: { color: colors.muted, fontSize: 8, letterSpacing: 2 },
  button: { minHeight: 40, minWidth: 40, paddingHorizontal: 10, paddingVertical: 10, borderRadius: 12, backgroundColor: colors.mint, justifyContent: 'center', alignItems: 'center' },
  primary: { backgroundColor: colors.green }, buttonText: { color: colors.green, fontSize: 12, fontWeight: '700' }, disabled: { opacity: 0.3 },
  addressRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingBottom: 10 }, address: { flex: 1, borderRadius: 14, backgroundColor: '#fff', paddingHorizontal: 14, borderWidth: 1, borderColor: colors.line, color: colors.ink, fontSize: 14, textAlign: 'right', minHeight: 44 },
  scene: { flex: 1, position: 'relative', overflow: 'hidden', backgroundColor: '#fff' },
  pane: { position: 'absolute', left: 0, right: 0, backgroundColor: '#fff', overflow: 'hidden' }, focusedPane: { borderColor: colors.green, borderWidth: 2 },
  paneHeader: { height: 42, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#f4f7f5', borderBottomWidth: 1, borderBottomColor: colors.line },
  paneTitle: { flex: 1, textAlign: 'right', color: colors.muted, fontSize: 11 }, activeTag: { fontSize: 10, color: colors.green },
  web: { flex: 1 }, blank: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 }, blankTitle: { color: colors.ink, fontSize: 22, fontWeight: '700' }, hint: { color: colors.muted, textAlign: 'center', lineHeight: 24 },
  loadingLine: { position: 'absolute', top: 40, height: 2, width: '100%', backgroundColor: colors.green },
  error: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: 12, backgroundColor: '#fff3e4' }, errorText: { textAlign: 'right', color: '#86531a', fontSize: 12 },
  divider: { position: 'absolute', left: 0, right: 0, height: 28, backgroundColor: '#d9e8df', zIndex: 4, alignItems: 'center', justifyContent: 'center' }, handle: { width: 60, height: 5, borderRadius: 3, backgroundColor: '#729b87' },
  home: { ...StyleSheet.absoluteFillObject, zIndex: 5, backgroundColor: colors.bg }, homeContent: { padding: 20, paddingBottom: 40 }, hero: { paddingTop: 25, paddingBottom: 28 },
  eyebrow: { fontSize: 12, color: colors.green, fontWeight: '700', textAlign: 'right', marginBottom: 16 }, heroTitle: { color: colors.ink, fontSize: 32, fontWeight: '800', lineHeight: 47, textAlign: 'right' }, heroHint: { color: colors.muted, textAlign: 'right', fontSize: 13, marginTop: 12 },
  actions: { flexDirection: 'row-reverse', gap: 10, marginBottom: 20 }, sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 15, marginBottom: 16 }, sectionTitle: { fontSize: 18, fontWeight: '700', color: colors.ink },
  favorites: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: 12 }, favorite: { width: '46%', padding: 16, borderRadius: 20, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.line, alignItems: 'flex-end' }, favoriteIcon: { width: 45, height: 45, borderRadius: 15, backgroundColor: colors.mint, alignItems: 'center', justifyContent: 'center', marginBottom: 14 }, favoriteInitial: { color: colors.green, fontWeight: '700', fontSize: 24 }, favoriteName: { color: colors.ink, fontSize: 16, fontWeight: '700' }, favoriteHost: { color: colors.muted, fontSize: 10, marginTop: 6 },
  privacyNote: { color: colors.muted, fontSize: 11, lineHeight: 20, textAlign: 'right', marginTop: 28 }, favoriteForm: { padding: 14, borderRadius: 18, backgroundColor: '#fff', marginBottom: 14 }, formInput: { minHeight: 44, borderBottomWidth: 1, borderBottomColor: colors.line, textAlign: 'right', marginBottom: 14, color: colors.ink },
  toolbar: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 8, gap: 3, borderTopWidth: 1, borderTopColor: colors.line },
  tabBar: { flexDirection: 'row', gap: 6, padding: 8, borderTopWidth: 1, borderTopColor: colors.line }, tabList: { gap: 7, alignItems: 'center' }, tab: { flexDirection: 'row', borderWidth: 1, borderColor: colors.line, borderRadius: 12, backgroundColor: '#fff', maxWidth: 175 }, activeTab: { borderColor: colors.green, backgroundColor: colors.mint }, closeTab: { width: 32, minHeight: 40, alignItems: 'center', justifyContent: 'center' }, closeText: { fontSize: 20, color: colors.muted }, selectTab: { paddingVertical: 11, paddingRight: 12, maxWidth: 140 }, tabTitle: { color: colors.ink, fontSize: 11 }, storageError: { paddingHorizontal: 12, paddingBottom: 8, textAlign: 'right', color: '#9b3d21', fontSize: 11 },
});
