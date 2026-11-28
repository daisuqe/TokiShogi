// ランキングの窓口。サーバー（Cloudflare）につなぐか、つなげない・まだ用意していないときは、この端末の中だけで動く。
// どちらも同じ形で使える：
//   ranking()                          順位表（1〜100位）
//   me()                               自分の登録の状態 { registered, name, rank, rating, ... }
//   opponent()                         次の相手 { name, rank, rating, isCom, params, nonce, first }
//   preview(opp, result, margin)       登録したらどうなるか { registered, rank }
//   register(name, opp, result, margin) 名前を登録する { ok, error, registered, rank }
//   submit(nonce, result, params)      結果を送る { oldRank, newRank, rating, delta }
//   setAvatar(avatar)                  自分の顔を登録しなおす（キャラクターエディット）{ ok }
// サーバーを用意したら、ここに URL を入れる（例：'https://toki-rank.<あなたのアカウント>.workers.dev'）。空なら端末の中だけ。
const RANK_API = 'https://toki-rank.haradadaisuke.workers.dev';

const RankClient = (() => {
  const RC = RankCore;
  const KEY_ME = 'toki-rank-me';     // { name, token }（この端末の名前の持ち主の印）
  const KEY_LOCAL = 'toki-rank-local-v1';
  const load = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 保存できなくても動く */ } };
  // 名前の持ち主の印 { name, token } は、消えても戻せるように3か所にしまう（localStorage・Cookie・IndexedDB）。
  // iPhone のホーム画面アプリなどで、アプリを閉じると localStorage が消えることがあるため
  const COOKIE_ME = 'toki-rank-me';
  const cookiePath = () => location.pathname.replace(/[^/]*$/, '') || '/';
  function cookieGet() {
    const m = document.cookie.split('; ').find(c => c.startsWith(COOKIE_ME + '='));
    try { return m ? JSON.parse(decodeURIComponent(m.slice(COOKIE_ME.length + 1))) : null; } catch (e) { return null; }
  }
  function cookieSet(v) {
    try {
      document.cookie = `${COOKIE_ME}=${encodeURIComponent(JSON.stringify(v))}; max-age=${400 * 86400}; path=${cookiePath()}; SameSite=Lax` + (location.protocol === 'https:' ? '; Secure' : '');
    } catch (e) { /* 保存できなくても動く */ }
  }
  function idb(mode, fn) {
    return new Promise(resolve => {
      try {
        const rq = indexedDB.open('toki-rank', 1);
        rq.onupgradeneeded = () => rq.result.createObjectStore('kv');
        rq.onerror = () => resolve(null);
        rq.onsuccess = () => {
          try {
            const tx = rq.result.transaction('kv', mode), r = fn(tx.objectStore('kv'));
            tx.oncomplete = () => { resolve(r && 'result' in r ? r.result : null); rq.result.close(); };
            tx.onerror = tx.onabort = () => { resolve(null); rq.result.close(); };
          } catch (e) { resolve(null); }
        };
      } catch (e) { resolve(null); }
    });
  }
  const okMe = v => v && typeof v.name === 'string' && typeof v.token === 'string' && v.token.length >= 16;
  function saveMe(v) {
    save(KEY_ME, v); cookieSet(v);
    idb('readwrite', st => st.put(v, KEY_ME));
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* 頼めなくても動く */ }   // 消さないでとブラウザに頼む
  }
  // しまった場所のどれかに残っていれば、それを使い、ほかの場所にもしまいなおす
  async function loadMe() {
    const a = load(KEY_ME);
    if (okMe(a)) { if (!okMe(cookieGet())) cookieSet(a); return a; }
    const b = cookieGet();
    const c = okMe(b) ? b : await idb('readonly', st => st.get(KEY_ME));
    if (okMe(c)) { saveMe(c); return c; }
    return null;
  }
  // 引き継ぎコード：印（token）を、人が書き写せる形にする（4文字ずつ区切った英数字）
  const codeOf = token => token.toUpperCase().match(/.{1,4}/g).join('-');
  const tokenOf = code => String(code || '').toLowerCase().replace(/[^0-9a-f]/g, '');
  const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
  const pubRow = r => ({ name: r.name, rank: r.rank, rating: Math.round(r.rating), isCom: !!r.isCom, params: r.params || RC.neutralStyle(), avatar: r.avatar || null });
  // 登録のときに送る顔：この端末で決めた顔（まだなら、名前から決まる顔）
  const myAvatar = name => (typeof FACE !== 'undefined' ? RC.cleanAvatar(FACE.mine(name)) : null);

  // ===== この端末の中だけのランキング（サーバーがないとき）=====
  function localBackend() {
    let st = load(KEY_LOCAL);
    if (!st || !Array.isArray(st.coms)) st = { coms: RC.makeComs(), user: null, lastDaily: '', pending: null };
    const persist = () => save(KEY_LOCAL, st);
    const today = () => new Date().toISOString().slice(0, 10);
    if (st.lastDaily !== today()) { RC.dailyUpdate(st.coms, RC.mulberry32(RC.hash(today()))); st.lastDaily = today(); persist(); }
    const users = () => st.user ? [st.user] : [];
    const rows = () => RC.standings(users(), st.coms);
    return {
      async ranking() { return rows().map(pubRow); },
      async me() {
        if (!st.user) return { registered: false };
        const r = rows().find(x => x.name === st.user.name);
        return { registered: true, name: st.user.name, rank: r ? r.rank : 101, rating: Math.round(st.user.rating), inRanking: !!r, avatar: st.user.avatar || null };
      },
      async opponent() {
        const all = rows();
        const first = !st.user;
        const o = first ? RC.firstOpponent(all) : RC.pickOpponent(all, st.user.name);
        st.pending = { name: o.name, t: Date.now(), nonce: newToken() };
        persist();
        return { ...pubRow(o), nonce: st.pending.nonce, first };
      },
      async preview(opp, result, margin) {
        const rating = RC.initialRating(opp.rating, result, margin);
        return RC.previewEntry(users(), st.coms, rating);
      },
      async register(name, opp, result, margin) {
        name = RC.cleanName(name);
        if (!RC.validName(name)) return { ok: false, error: '英大文字（A〜Z）1〜4文字で入力してください' };
        if (RC.rudeName(name)) return { ok: false, error: 'その名前は使えません' };
        if (st.coms.some(c => c.name === name)) return { ok: false, error: 'その名前は使われています' };
        const rating = RC.initialRating(opp.rating, result, margin);
        const pv = RC.previewEntry(users(), st.coms, rating);
        const token = newToken();
        st.user = { name, rating, games: 1, wins: result >= 1 ? 1 : 0, losses: result >= 1 ? 0 : 1, params: null, avatar: myAvatar(name) };
        saveMe({ name, token });
        persist();
        return { ok: true, registered: pv.registered, rank: pv.rank };
      },
      async submit(nonce, result, params) {
        if (!st.user || !st.pending || st.pending.nonce !== nonce) return { error: 'no-match' };
        const before = rows().find(x => x.name === st.user.name);
        const oldRank = before ? before.rank : 101, oldRating = st.user.rating;
        const opp = st.coms.find(c => c.name === st.pending.name);
        const dummy = opp || { rating: 1500, games: 0 };
        RC.applyResult(st.user, dummy, result);
        st.user.params = RC.mergeStyle(st.user.params, RC.cleanStyle(params));
        st.pending = null;
        persist();
        const after = rows().find(x => x.name === st.user.name);
        return { oldRank, newRank: after ? after.rank : 101, rating: Math.round(st.user.rating), delta: Math.round(st.user.rating - oldRating) };
      },
      async setAvatar(avatar) {
        if (!st.user) return { ok: false, error: 'not-registered' };
        st.user.avatar = RC.cleanAvatar(avatar);
        persist();
        return { ok: !!st.user.avatar };
      },
      async myCode() { return null; },
      async useCode() { return { ok: false, error: 'サーバーにつながっていません' }; },
    };
  }

  // ===== サーバー（Cloudflare Workers）のランキング =====
  function remoteBackend(base) {
    const api = async (path, body) => {
      const mine = await loadMe();
      const res = await fetch(base + path, {
        method: body ? 'POST' : 'GET',
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify({ ...body, name: body.name || (mine && mine.name), token: mine && mine.token }) : undefined,
      });
      return res.json();
    };
    return {
      async ranking() { return (await api('/api/ranking')).rows || []; },
      async me() {
        const mine = await loadMe();
        if (!mine) return { registered: false };
        const r = await api('/api/me', {});
        return r.registered ? r : { registered: false };
      },
      async opponent() { return api('/api/opponent', {}); },
      async preview(opp, result, margin) { return api('/api/preview', { opp: opp.name, result, margin }); },
      async register(name, opp, result, margin) {
        const token = newToken();
        const mine = await loadMe();
        const r = await fetch(base + '/api/register', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, token, opp: opp.name, nonce: opp.nonce, result, margin, avatar: myAvatar(name) }),
        }).then(x => x.json());
        if (r.ok && r.registered) saveMe({ name, token });   // ランキングに入ったときだけ、印をしまう
        else if (mine) saveMe(mine);
        return r;
      },
      async submit(nonce, result, params) { return api('/api/result', { nonce, result, params }); },
      async setAvatar(avatar) { return api('/api/avatar', { avatar: RC.cleanAvatar(avatar) }); },
      // 引き継ぎコード：自分のコードを見る／ほかの端末のコードで、その名前を引き継ぐ
      async myCode() { const m = await loadMe(); return m ? { name: m.name, code: codeOf(m.token) } : null; },
      async useCode(name, code) {
        name = RC.cleanName(name);
        const token = tokenOf(code);
        if (!RC.validName(name) || token.length < 16) return { ok: false, error: '名前とコードを確かめてください' };
        const r = await fetch(base + '/api/me', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, token }) }).then(x => x.json());
        if (!r.registered) return { ok: false, error: '名前かコードがちがいます' };
        saveMe({ name, token });
        return { ok: true, name };
      },
    };
  }

  const backend = RANK_API ? remoteBackend(RANK_API.replace(/\/$/, '')) : localBackend();
  return { ...backend, remote: !!RANK_API };
})();
