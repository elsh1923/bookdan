import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { mapPinItems, parseMapMessage, type SearchItem } from '@bookdan/domain';
import { useTranslation } from '@bookdan/i18n';
import { EmptyState, T, colors, spacing } from '@bookdan/ui';
import { price } from './format';
import { useDisplay } from './display';

// The map is a small web page (Leaflet with OpenStreetMap tiles, so no map key is needed) shown in a WebView. The WebView is a native
// module: a phone running an older build of the app does not have it, so it is loaded carefully and the screen falls back to a message.
let WebViewImpl: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  WebViewImpl = require('react-native-webview').WebView;
} catch {
  WebViewImpl = null;
}

const SITE = 'https://bookdan.onrender.com'; // the page's address, so the map tiles are asked for with a proper Referer
/** How long the map may take to show its first tile before the guest is offered "Try again" (slow mobile data included). */
const LOAD_TIMEOUT_MS = 25_000;

interface Pin { id: string; name: string; lat: number; lng: number; label: string }

export type MapStatus = 'loading' | 'ready' | 'offline' | 'error';

/** The HTML of the map: one price label per hotel (tap to pick it; the picked one is terracotta), and the guest's own position when known.
 *  The page posts {type:'ready'} once a map tile has drawn, {type:'error'} when Leaflet or the tiles cannot load, and {id} on a tap. */
export function mapHtml(pins: Pin[], me: { lat: number; lng: number } | null, selected: string | null = null): string {
  const data = JSON.stringify({ pins, me, selected }).replace(/</g, '\\u003c');
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
<link rel="stylesheet" href="https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.css">
<style>html,body,#map{height:100%;margin:0;font-family:sans-serif;background:#eef2f6}
.pin{display:inline-block;width:max-content;background:#0B192C;color:#fff;font:700 12px sans-serif;padding:5px 9px;border-radius:14px;white-space:nowrap;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.45);transform:translate(-50%,-100%)}
.pin.sel{background:#E05A47;color:#fff;border-color:#fff;font-size:13px;box-shadow:0 2px 8px rgba(0,0,0,.5)}
.cl{width:38px;height:38px;border-radius:50%;background:#0B192C;color:#fff;font:700 14px sans-serif;display:flex;align-items:center;justify-content:center;border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.45)}
.me{width:14px;height:14px;border-radius:50%;background:#1d4ed8;border:3px solid #fff;box-shadow:0 0 0 2px #1d4ed8}</style>
<script>
var done = false;
function post(o) {
  var m = JSON.stringify(o);
  if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(m); else parent.postMessage(m, '*');
}
function fail(reason) { if (done) return; done = true; post({ type: 'error', reason: reason, online: navigator.onLine !== false }); }
function ready() { if (done) return; done = true; post({ type: 'ready' }); }
</script></head>
<body><div id="map"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js" onerror="fail('leaflet')"></script>
<script src="https://unpkg.com/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js" onerror="fail('leaflet')"></script>
<script>
(function () {
  if (!window.L || !L.markerClusterGroup) { fail('leaflet'); return; }
  var data = ${data};
  var map = L.map('map').setView([9.01, 38.76], 12);
  var loaded = 0, broken = 0;
  var tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' });
  tiles.on('tileload', function () { loaded++; ready(); });
  tiles.on('tileerror', function () { broken++; if (!loaded && broken >= 4) fail('tiles'); });
  tiles.addTo(map);
  var els = {}, markers = {};
  function select(id) {
    for (var k in els) {
      els[k].className = k === id ? 'pin sel' : 'pin';
      markers[k].setZIndexOffset(k === id ? 1000 : 0);
    }
  }
  window.bdSelect = select;
  window.addEventListener('message', function (e) {
    try { var m = JSON.parse(String(e.data)); if (m && 'select' in m) select(m.select); } catch (_) { /* not ours */ }
  });
  var pts = [];
  var group = L.markerClusterGroup({ showCoverageOnHover: false, maxClusterRadius: 48, iconCreateFunction: function (c) { return L.divIcon({ className: '', html: '<div class="cl">' + c.getChildCount() + '</div>', iconSize: [38, 38] }); } });
  map.addLayer(group);
  data.pins.forEach(function (p) {
    var d = document.createElement('div'); d.className = 'pin'; d.textContent = p.label;
    var mk = L.marker([p.lat, p.lng], { icon: L.divIcon({ className: '', html: d, iconSize: [0, 0] }) }).on('click', function () { select(p.id); post({ id: p.id }); });
    els[p.id] = d; markers[p.id] = mk;
    group.addLayer(mk);
    pts.push([p.lat, p.lng]);
  });
  select(data.selected);
  if (data.me) {
    var m = document.createElement('div'); m.className = 'me';
    L.marker([data.me.lat, data.me.lng], { icon: L.divIcon({ className: '', html: m, iconSize: [14, 14] }) }).addTo(map);
    pts.push([data.me.lat, data.me.lng]);
  }
  if (pts.length > 1) map.fitBounds(pts, { padding: [48, 48], maxZoom: 15 }); else if (pts.length === 1) map.setView(pts[0], 14);
})();
</script></body></html>`;
}

class Boundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** The hotels of a search as price labels on a map. Sold-out hotels and hotels without a price get no pin.
 *  onPick gets the id of the hotel the guest tapped; selectedId keeps that pin highlighted. onStatus follows the map's loading state. */
export function HotelMap({
  items,
  me,
  onPick,
  selectedId = null,
  onStatus,
}: {
  items: SearchItem[];
  me: { lat: number; lng: number } | null;
  onPick: (id: string) => void;
  selectedId?: string | null;
  onStatus?: (status: MapStatus) => void;
}) {
  const { t } = useTranslation();
  const shown = useDisplay((st) => st.version); // the price labels follow the display currency
  const pins = useMemo<Pin[]>(
    () => mapPinItems(items).map((i) => ({ id: i.id, name: i.name, lat: i.lat, lng: i.lng, label: price(i.from_price_santim, i.currency) })),
    [items, shown],
  );
  // The page is rebuilt only when the pins change; a new selection is sent to the page as it is, so the map keeps its zoom and position.
  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;
  const html = useMemo(() => mapHtml(pins, me, selectedRef.current), [pins, me]);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const web = useRef<any>(null);
  const [status, setStatus] = useState<MapStatus>('loading');
  const [attempt, setAttempt] = useState(0); // "Try again" builds the page afresh

  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const onStatusRef = useRef(onStatus);
  onStatusRef.current = onStatus;
  useEffect(() => { onStatusRef.current?.(status); }, [status]);

  // A map that never draws a tile (very slow or blocked network) turns into the error after a while rather than spinning forever.
  useEffect(() => {
    setStatus('loading');
    const timer = setTimeout(() => setStatus((s) => (s === 'loading' ? 'error' : s)), LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [attempt]);

  const handle = (raw: unknown) => {
    const msg = parseMapMessage(raw);
    if (!msg) return;
    if (msg.kind === 'pick') onPickRef.current(msg.id);
    else if (msg.kind === 'ready') setStatus('ready');
    else setStatus(msg.offline ? 'offline' : 'error');
  };

  // On the web (used for testing) the page runs in an iframe and tells us what happened with postMessage.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const listen = (e: MessageEvent) => {
      if (frame.current && e.source === frame.current.contentWindow) handle(e.data);
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, []);

  // Keep the highlighted pin in step with the hotel the screen shows.
  useEffect(() => {
    const id = selectedId ?? null;
    if (Platform.OS === 'web') frame.current?.contentWindow?.postMessage(JSON.stringify({ select: id }), '*');
    else web.current?.injectJavaScript(`window.bdSelect && window.bdSelect(${JSON.stringify(id)}); true;`);
  }, [selectedId, status]);

  const retry = () => setAttempt((a) => a + 1);
  const missing = <EmptyState icon="🗺️" title={t('results.map')} body={t('results.map_update')} />;
  if (status === 'offline' || status === 'error') {
    const offline = status === 'offline';
    return (
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <EmptyState
          icon={offline ? '📡' : '🗺️'}
          title={t(offline ? 'results.offline_title' : 'results.map_error_title')}
          body={t(offline ? 'results.offline_body' : 'results.map_error_body')}
          actionLabel={t('common.retry')}
          onAction={retry}
        />
      </View>
    );
  }
  if (Platform.OS !== 'web' && !WebViewImpl) return missing;

  const loading = status === 'loading' ? (
    <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, backgroundColor: colors.background }}>
      <ActivityIndicator size="large" color={colors.primary} />
      <T variant="small" color={colors.muted}>{t('results.map_loading')}</T>
    </View>
  ) : null;

  if (Platform.OS === 'web') {
    return (
      <View style={{ flex: 1 }}>
        <iframe key={attempt} ref={frame} srcDoc={html} title="map" style={{ border: 0, width: '100%', height: '100%' }} />
        {loading}
      </View>
    );
  }
  return (
    <View style={{ flex: 1 }}>
      <Boundary fallback={missing}>
        <WebViewImpl
          key={attempt}
          ref={web}
          originWhitelist={['*']}
          source={{ html, baseUrl: SITE }}
          javaScriptEnabled
          domStorageEnabled
          onMessage={(e: { nativeEvent: { data: string } }) => handle(e.nativeEvent.data)}
          onError={() => setStatus('error')}
          style={{ flex: 1 }}
        />
      </Boundary>
      {loading}
    </View>
  );
}
