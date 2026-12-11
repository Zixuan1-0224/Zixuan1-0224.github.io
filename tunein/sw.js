/* [P31] 素材快取：伺服器對所有檔案都回 no-store，玩家跳出去再回來（或頁面被系統收掉重載）會把模型、貼圖、草點全部重新下載。
   這支 Service Worker 把「很少變」的素材存在手機裡：有存的直接用（秒開），背景再更新一份給下次用。網頁本身（html／json）不快取，改版會立刻生效。 */
const V = 'tunein-assets-v253';   /* [S42] 山 glb 同名但內容變了，升版強制重抓；[S39] 升版會清掉舊素材快取 */
const PAGE = /\/tunein\/([^/]*\.(html|js|css|json)|)$|\/tunein\/js\/[^/]+\.js$|\/tunein\/css\/[^/]+\.css$/i;
/* [S39] 場景資料（Unity 一鍵同步輸出的路遮罩、草點）：不能先給舊的！原本走下面「有存就先用、背景才更新」，所以 Unity 改了場景，手機要多重開一次才看得到，?v= 也被 ignoreSearch 忽略 → 改成每次先向伺服器核對 */
const SCENE = /\/tunein\/(path_mask\.png|grass_points\.bin)$/i;
const ASSET = /\/tunein\/(models\/|fonts\/|vendor\/|[^/]+\.(webp|png|mp3|woff2|bin|glb))$/i;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== V && k.startsWith('tunein-assets-')) await caches.delete(k); await self.clients.claim(); })()));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method === 'GET' && u.origin === location.origin && PAGE.test(u.pathname)) {   /* [P133] 網頁本身（html／js／css／json）每次都向伺服器核對（ETag 沒變只回 304，很小），不再被瀏覽器快取卡住 → 手機同一個網址就能拿到最新版，不用再加 ?v= */
    e.respondWith(fetch(u.href, { cache: 'no-cache', credentials: 'same-origin' }).catch(() => fetch(r)));
    return;
  }
  if (r.method === 'GET' && u.origin === location.origin && SCENE.test(u.pathname)) {
    e.respondWith((async () => { try { const res = await fetch(u.href, { cache: 'no-cache', credentials: 'same-origin' }); if (res && res.ok) return res; } catch (x) {} const c = await caches.open(V); return (await c.match(r, { ignoreSearch: true })) || fetch(r); })());
    return;
  }
  if (r.method !== 'GET' || u.origin !== location.origin || !ASSET.test(u.pathname)) return;
  e.respondWith((async () => {
    const c = await caches.open(V), hit = await c.match(r, { ignoreSearch: true });
    const net = fetch(r).then(res => { if (res && res.ok) c.put(r, res.clone()).catch(() => {}); return res; }).catch(() => hit);
    return hit || net;
  })());
});
