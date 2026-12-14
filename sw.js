/* 刻将棋 — © 2026 daisuqe. All rights reserved.
   オフラインでも遊べるようにするための Service Worker。
   ・最初に開いたとき、ゲームのファイル（HTML・JS・CSS・絵・音・アイコン・マニフェスト）を保存する
   ・どのファイルも「ネット優先」：つながれば毎回最新を取って保存し直し、取れないときだけ保存した版を返す
   ・?v= などが付いていても、保存した版を見つけられるようにする
   ・ランキングのサーバー（別のドメイン）には手を出さない
   ファイルを足したら ASSETS にも足す（足し忘れても、一度読み込めば保存される） */
const CACHE = 'tokishogi-v1';
const ASSETS = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "audio/bgm.ogg",
  "face.js",
  "face/lose.png",
  "face/parts/eye1.png",
  "face/parts/eye10.png",
  "face/parts/eye11.png",
  "face/parts/eye12.png",
  "face/parts/eye13.png",
  "face/parts/eye14.png",
  "face/parts/eye15.png",
  "face/parts/eye16.png",
  "face/parts/eye17.png",
  "face/parts/eye18.png",
  "face/parts/eye2.png",
  "face/parts/eye3.png",
  "face/parts/eye4.png",
  "face/parts/eye5.png",
  "face/parts/eye6.png",
  "face/parts/eye7.png",
  "face/parts/eye8.png",
  "face/parts/eye9.png",
  "face/parts/mouth1.png",
  "face/parts/mouth10.png",
  "face/parts/mouth2.png",
  "face/parts/mouth3.png",
  "face/parts/mouth4.png",
  "face/parts/mouth5.png",
  "face/parts/mouth7.png",
  "face/parts/mouth8.png",
  "face/parts/mouth9.png",
  "face/win.png",
  "font-misaki.css",
  "font-yodaka.css",
  "font.css",
  "game.js",
  "icons/apple-touch-icon.png",
  "icons/icon16.png",
  "icons/icon32.png",
  "image/fu-attack-1.png",
  "image/fu-attack-2.png",
  "image/fu-defense-1.png",
  "image/fu-defense-2.png",
  "image/fu-idle.png",
  "image/fu-ko.png",
  "image/ginsho-attack-1.png",
  "image/ginsho-attack-2.png",
  "image/ginsho-defense-1.png",
  "image/ginsho-defense-2.png",
  "image/ginsho-idle.png",
  "image/ginsho-ko.png",
  "image/gyokusho-attack-1.png",
  "image/gyokusho-attack-2.png",
  "image/gyokusho-defense-1.png",
  "image/gyokusho-defense-2.png",
  "image/gyokusho-idle.png",
  "image/gyokusho-ko.png",
  "image/hisha-attack-1.png",
  "image/hisha-attack-2.png",
  "image/hisha-defense-1.png",
  "image/hisha-defense-2.png",
  "image/hisha-idle.png",
  "image/hisha-ko.png",
  "image/kakugyo-attack-1.png",
  "image/kakugyo-attack-2.png",
  "image/kakugyo-defense-1.png",
  "image/kakugyo-defense-2.png",
  "image/kakugyo-idle.png",
  "image/kakugyo-ko.png",
  "image/keima-attack-1.png",
  "image/keima-attack-2.png",
  "image/keima-defense-1.png",
  "image/keima-defense-2.png",
  "image/keima-idle.png",
  "image/keima-ko.png",
  "image/kinsho-attack-1.png",
  "image/kinsho-attack-2.png",
  "image/kinsho-defense-1.png",
  "image/kinsho-defense-2.png",
  "image/kinsho-idle.png",
  "image/kinsho-ko.png",
  "image/kyosha-attack-1.png",
  "image/kyosha-attack-2.png",
  "image/kyosha-defense-1.png",
  "image/kyosha-defense-2.png",
  "image/kyosha-idle.png",
  "image/kyosha-ko.png",
  "image/narigin-attack-1.png",
  "image/narigin-attack-2.png",
  "image/narigin-defense-1.png",
  "image/narigin-defense-2.png",
  "image/narigin-idle.png",
  "image/narigin-ko.png",
  "image/narikei-attack-1.png",
  "image/narikei-attack-2.png",
  "image/narikei-defense-1.png",
  "image/narikei-defense-2.png",
  "image/narikei-idle.png",
  "image/narikei-ko.png",
  "image/narikyo-attack-1.png",
  "image/narikyo-attack-2.png",
  "image/narikyo-defense-1.png",
  "image/narikyo-defense-2.png",
  "image/narikyo-idle.png",
  "image/narikyo-ko.png",
  "image/osho-attack-1.png",
  "image/osho-attack-2.png",
  "image/osho-defense-1.png",
  "image/osho-defense-2.png",
  "image/osho-idle.png",
  "image/osho-ko.png",
  "image/ryuma-attack-1.png",
  "image/ryuma-attack-2.png",
  "image/ryuma-defense-1.png",
  "image/ryuma-defense-2.png",
  "image/ryuma-idle.png",
  "image/ryuma-ko.png",
  "image/ryuo-attack-1.png",
  "image/ryuo-attack-2.png",
  "image/ryuo-defense-1.png",
  "image/ryuo-defense-2.png",
  "image/ryuo-idle.png",
  "image/ryuo-ko.png",
  "image/tokin-attack-1.png",
  "image/tokin-attack-2.png",
  "image/tokin-defense-1.png",
  "image/tokin-defense-2.png",
  "image/tokin-idle.png",
  "image/tokin-ko.png",
  "live.js",
  "rank-client.js",
  "rank-core.js",
  "rank-ui.js",
  "sound.js",
  "style.css"
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// ネットが遅いときは、この時間で保存した版に切り替える
const timeout = (p, ms) => new Promise((ok, ng) => { const t = setTimeout(() => ng(new Error('timeout')), ms); p.then(r => { clearTimeout(t); ok(r); }, e => { clearTimeout(t); ng(e); }); });

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;   // ランキングなど別のサーバーは、そのまま
  if (req.headers.has('range')) return;                                       // 音の部分読み込みは、そのまま
  const page = req.mode === 'navigate';
  const key = page ? new URL('index.html', self.registration.scope).href : url.origin + url.pathname;   // ?v= を外して保存
  e.respondWith(timeout(fetch(req), page ? 4000 : 8000).then(res => {
    if (res && res.ok && res.type === 'basic') {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(key, copy));
    }
    return res;
  }).catch(() => caches.match(key, { ignoreSearch: true })
    .then(r => r || caches.match(req, { ignoreSearch: true }))
    .then(r => r || (page ? caches.match(new URL('./', self.registration.scope).href) : undefined))
    .then(r => r || Response.error())));
});
