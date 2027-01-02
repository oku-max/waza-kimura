// ═══ ドリル（v52.989・オーナー決定 mock-drill.html: 区間の合わせ方 A「±ボタン」／回す画面は A「道場モード」と B「一覧のまま」の両方） ═══
// 動画の中の1区間を「ドリル」として保存し、あとで一覧から回す（ループ・回数で次へ・反転・スロー）。
//
// 作る（動画パネルの中）:
//   ・ブックマークの行の DRILL … その時刻〜次のブックマーク（終わりの時刻があればそこ）がそのまま区間
//   ・見出しの「DRILL ここから」→「■ ここまで」… 再生しながら2回押す。押す遅れを見込んで開始は2秒前
//   どちらも同じカードが出て、ループしたまま ±1秒・今の位置 で端を合わせる。反転・速度もドリルが覚える。
// 一覧（Drill タブ #drillsTab）: しばらくやっていない順／作った順／動画ごと。メニュー（ドリルの束）。
// 回す（全画面）: A 道場モード（大きい3つのボタン）／B 一覧のまま。自前の小さなプレーヤー（YouTube・Drive）。
//
// 【データ】書くのはドリルの文書だけ（localStorage `wk_drills` と Firestore `users/{uid}/data/drills`）。
//   動画（v.bookmarks 等）には1文字も書かない。ブックマークを直してもドリルの区間は動かない（時刻を写して持つ）。
//   1件ずつ {.., at} で持ち、端末どうしは at の新しい方を採る（足し合わせ）。消すのも {id, del:true, at}（欄を消さない）。
//   空の一覧でクラウドを上書きする経路は無い（書くのは変えた1件だけ）。
//   ほかのアカウントの控えは、そのアカウントのクラウドへ送らない（控えに uid を持つ）。
//   回す画面の好み（A/B・次へ の決め方）と一覧の並べ方はこの端末だけ（wk_drillPrefs）。
(() => {
  const LS = 'wk_drills', PREF = 'wk_drillPrefs', LOG_MAX = 300;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = s => { s = Math.max(0, Math.floor(Number(s) || 0)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), r = s % 60;
    return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`; };
  const toSec = t => { if (typeof t === 'number') return t; const p = String(t ?? '').split(':').map(Number); return p.some(isNaN) ? (Number(t) || 0) : p.reduce((a, b) => a * 60 + b, 0); };
  const toast = m => window.toast?.(m);
  // 確認・入力のダイアログは画面の自動翻訳が届かないので、英語表示ならここで訳す
  const tr = t => (window.WK_LANG?.() === 'en' && window._wkAutoI18n?.tryTranslate?.(t)) || t;
  const KIT = () => window._vpDrillKit;
  const newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const videoOf = vid => (window.videos || []).find(v => v.id === vid) || null;
  // ドリルの印（v52.991・オーナー決定 mock-drill2.html の③D「文字だけ DRILL」。絵文字はやめた）
  const PILL = '<span class="drl-pill">LOOP</span>';
  window.WK_DRILL_PILL = PILL;

  // ───────── 保存 ─────────
  let S = { uid: null, items: {}, menus: {}, conf: {}, hstars: {} };   // hstars: メモ・ノートの見出しの★（v53.350・オーナーだけ）   // conf: 表示の設定（テーブルの列 cols）。端末をまたいで同じにする
  (function load() {
    try {
      const o = JSON.parse(localStorage.getItem(LS) || 'null');
      if (o && typeof o === 'object') {
        S.uid = typeof o.uid === 'string' ? o.uid : null;
        S.items = o.items && typeof o.items === 'object' ? o.items : {};
        S.menus = o.menus && typeof o.menus === 'object' ? o.menus : {};
        S.conf = o.conf && typeof o.conf === 'object' ? o.conf : {};
        S.hstars = o.hstars && typeof o.hstars === 'object' ? o.hstars : {};
      }
    } catch (e) {}
  })();
  function persist() { try { localStorage.setItem(LS, JSON.stringify(S)); } catch (e) { console.warn('[drills] 端末に保存できません', e); } }
  const okDrill = (e, id) => e && typeof e === 'object' && e.id === id && (e.del === true ||
    (typeof e.vid === 'string' && isFinite(e.a) && isFinite(e.b) && Number(e.b) > Number(e.a)));
  const okMenu = (e, id) => e && typeof e === 'object' && e.id === id && (e.del === true || Array.isArray(e.ids));
  // conf: 'cols' = テーブルの列の表示と並び／'dc_…' = v52.997〜998 にあったドリル専用の列の定義。
  // 列は v52.999 でやめた（オーナー「ドリルに対して情報が多すぎる」）が、作られた定義と各ドリルの値（d.cf）は消さずに受け取り・同期し続ける
  const DC_TYPES = ['checkbox', 'select', 'multiselect', 'text', 'number', 'stars', 'progress', 'date'];
  const okConf = (e, id) => e && typeof e === 'object' && e.id === id && (
    (id === 'cols' && Array.isArray(e.order) && Array.isArray(e.hide)) ||
    (/^dc_[a-z0-9]+$/.test(id) && (e.del === true || (DC_TYPES.includes(e.type) && typeof e.label === 'string'))));
  // 見出しの★（v53.350・オーナー「メモ内要約の各見出しに★をつけれるように。あとから見返しやすいように」・決定 ★1〜3・メモと Picks の両方で見返す）。
  // メモ・ノートの中身には書かない（メモの文字を変えると作り直し・手で直したかの判定に響くため）。見出しの名前と時刻から作った id で、ここにだけ持つ
  const okHs = (e, id) => e && typeof e === 'object' && e.id === id && /^hs_[a-z0-9_]{4,60}$/.test(id) && (e.del === true ||
    (typeof e.vid === 'string' && isFinite(e.a) && isFinite(e.b) && Number(e.star) >= 1 && Number(e.star) <= 3));
  const okOf = kind => kind === 'items' ? okDrill : kind === 'menus' ? okMenu : kind === 'hstars' ? okHs : okConf;
  const KINDS = ['items', 'menus', 'conf', 'hstars'];
  function stamp(kind, entry) {
    entry.at = Math.max(Date.now(), (Number(S[kind][entry.id]?.at) || 0) + 1);
    S[kind][entry.id] = entry;
    if (!S.uid) S.uid = window._currentUserUid?.() || null;
    persist();
  }
  function put(kind, entry) {
    stamp(kind, entry);
    window._drillPush?.(kind, entry.id, entry);
    refreshAll();
  }
  // クラウドから受け取る（firebase.js）。新しい方を採る。first=true のときは、手元の方が新しい分を送る候補として返す
  window._drillApplyRemote = function (cloud, uid, first) {
    const toPush = [];
    // 別のアカウントの控えなら、そのアカウントの分はこのアカウントへ送らない（クラウドの方で置き換える）
    const foreign = first && S.uid && uid && S.uid !== uid;
    if (foreign) { S.items = {}; S.menus = {}; S.conf = {}; S.hstars = {}; }
    for (const kind of KINDS) {
      const c = (cloud && cloud[kind]) || {};
      for (const id of Object.keys(c)) {
        if (!okOf(kind)(c[id], id)) continue;
        const l = S[kind][id];
        if (!l || Number(c[id].at) > Number(l.at)) S[kind][id] = c[id];
      }
      if (first) for (const id of Object.keys(S[kind])) {
        const l = S[kind][id];
        if (!okOf(kind)(l, id)) continue;
        if (!c[id] || Number(l.at) > Number(c[id].at)) toPush.push({ kind, id, entry: l });
      }
    }
    if (uid) S.uid = uid;
    persist();
    refreshAll();
    return toPush;
  };
  const drills = () => Object.values(S.items).filter(d => d && !d.del);
  const menus = () => Object.values(S.menus).filter(m => m && !m.del).sort((a, b) => (a.created || 0) - (b.created || 0));
  const drill = id => { const d = S.items[id]; return d && !d.del ? d : null; };
  // ── ★ を付けたブックマークの区間（v53.168・オーナー「ループと、星をつけたブックマーク。その部分だけを抽出して閲覧できる」）──
  // 一覧に並べるために、動画のブックマークからその場で作る（読むだけ・動画にもループの保存にも書かない）。
  // id は「bm|動画id|開始の秒」。カスタムのリスト（menus[id].ids）にはこの id で入る。
  // ブックマークの時刻を変えた・★を外した・動画を消したときは、その id は出なくなるだけ（リストの中身は書き換えない）
  const SID = 'bm|';
  const HSID = 'hs_';
  const isStarId = id => typeof id === 'string' && (id.startsWith(SID) || id.startsWith(HSID));
  const starN = b => !b ? 0 : b.star === true ? 1 : Math.max(0, Math.min(3, Math.floor(Number(b.star) || 0)));
  function starItem(v, i) {
    const bm = v.bookmarks[i], a = toSec(bm.time), e = bmEnd(v.id, i);
    return { id: SID + v.id + '|' + Math.round(a), kind: 'star', vid: v.id, title: String(bm.label || bm.title || '').trim() || fmt(a), a, b: e > a ? e : a + 30, star: starN(bm) };
  }
  // 見出しの★（メモ・ノート）: 付けたときの名前と区間で並べる（元の見出しを直しても・消しても、ここには残る）
  const hsItem = h => { if (!h || h.del) return null; const v = videoOf(h.vid); if (!v || v.archived) return null;
    const a = Number(h.a), b = Number(h.b); return { id: h.id, kind: 'star', hs: true, src: h.src, vid: h.vid, title: String(h.title || '').trim() || fmt(a), a, b: b > a ? b : a + 30, star: Math.max(1, Math.min(3, Math.floor(Number(h.star) || 1))) }; };
  function stars() {
    const out = [];
    for (const v of (window.videos || [])) {
      if (!v || v.archived || !Array.isArray(v.bookmarks)) continue;
      v.bookmarks.forEach((bm, i) => { if (starN(bm)) out.push(starItem(v, i)); });
    }
    Object.values(S.hstars).forEach(h => { const x = hsItem(h); if (x) out.push(x); });
    return out;
  }
  // ループでも★でも、id から一覧の1件を引く
  function item(id) {
    if (!isStarId(id)) return drill(id);
    if (id.startsWith(HSID)) return hsItem(S.hstars[id]);
    const r = id.slice(SID.length), p = r.lastIndexOf('|'); if (p < 0) return null;
    const v = videoOf(r.slice(0, p)), sec = Number(r.slice(p + 1));
    if (!v || v.archived || !Array.isArray(v.bookmarks)) return null;
    const i = v.bookmarks.findIndex(bm => starN(bm) && Math.round(toSec(bm.time)) === sec);
    return i < 0 ? null : starItem(v, i);
  }
  const isStar = d => !!d && d.kind === 'star';

  // バックアップ（index.html の書き出し・復元）。復元は足し合わせ（新しい方を採る・今あるドリルは消さない）
  window.wkDrills = {
    raw: () => ({ items: S.items, menus: S.menus, conf: S.conf, hstars: S.hstars }),
    importMerge(data) {
      if (!data || typeof data !== 'object') return;
      for (const kind of KINDS) {
        const c = data[kind] || {};
        for (const id of Object.keys(c)) {
          if (!okOf(kind)(c[id], id)) continue;
          const l = S[kind][id];
          if (!l || Number(c[id].at) > Number(l.at)) { S[kind][id] = c[id]; window._drillPush?.(kind, id, c[id]); }
        }
      }
      persist(); refreshAll();
    },
    list: drills,
    // ループと ★ のブックマーク（Picks と同じ並び。読むだけ・v53.175 マインドマップの動画の一覧）
    picks: () => [...drills(), ...stars()],
    item,
  };
  // 見出しの★の窓口（メモ・ノート）。id は見出しを見分ける文字（key）から作る＝同じ見出しはどの端末でも同じ id
  const fnv = (t, h) => { for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36); };
  window.wkHsId = key => HSID + fnv(String(key), 2166136261) + '_' + fnv(String(key), 3735928559);
  window.wkHsGet = id => { const h = S.hstars[id]; return h && !h.del ? Math.max(1, Math.min(3, Math.floor(Number(h.star) || 1))) : 0; };
  // o: {key, src, vid, a, b, title, fid?}。n=0 で外す（消した印 del を残す＝ほかの端末から戻らない）
  window.wkHsSet = function (o, n) {
    const id = window.wkHsId(o.key); n = Math.max(0, Math.min(3, Math.floor(Number(n) || 0)));
    if (!n) { if (S.hstars[id] && !S.hstars[id].del) put('hstars', { id, del: true }); return 0; }
    const a = Math.max(0, Number(o.a) || 0), b = Number(o.b) > a ? Number(o.b) : a + 30;
    put('hstars', { id, key: String(o.key).slice(0, 300), src: o.src || 'memo', vid: String(o.vid), a, b, title: String(o.title || '').trim().slice(0, 120), star: n, ...(o.fid ? { fid: String(o.fid) } : {}) });
    return n;
  };
  window.wkHsCycle = o => window.wkHsSet(o, (window.wkHsGet(window.wkHsId(o.key)) + 1) % 4);
  // この動画のこの時刻から始まるドリルがあるか（前の版の呼び方。今はブックマークの区間で数える wkDrillBmCount）
  window.wkDrillHas = (vid, t) => drills().some(d => d.vid === vid && Math.abs(d.a - t) < 2.5);

  let prefs = { mode: 'A', adv: 'loops', n: 5, secs: 60, sort: 'old' };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem(PREF) || '{}')); } catch (e) {}
  const savePrefs = () => { try { localStorage.setItem(PREF, JSON.stringify(prefs)); } catch (e) {} };

  // ═════════ 作る（動画パネル） ═════════
  let MK = null;    // {vid, id?, title, a, b, mir, sp, from, prevRate, prevMir, loops}
  let TAP = null;   // {vid, t}
  let timer = null;
  const slot = () => document.getElementById('vp-drill-slot');

  function bmEnd(vid, i) {
    const v = videoOf(vid), bms = v?.bookmarks || [], bm = bms[i];
    const t = toSec(bm.time);
    if (bm.endTime != null && toSec(bm.endTime) > t) return toSec(bm.endTime);
    const nx = bms.map(b => toSec(b.time)).filter(x => x > t).sort((x, y) => x - y)[0];
    if (nx != null) return nx;
    const dur = KIT()?.duration(vid) || 0;
    return dur > t + 1 ? dur : t + 30;
  }
  function guard(vid) {
    if (window._srVpOpen || !videoOf(vid)) { toast('ライブラリに追加した動画でループを作れます'); return false; }
    if (!KIT()) { toast('動画パネルを開き直してください'); return false; }
    return true;
  }
  // ブックマークの区間に入っているドリル（開始がその区間の中）
  function bmDrills(vid, i) {
    const bm = videoOf(vid)?.bookmarks?.[i]; if (!bm) return [];
    const a = toSec(bm.time), b = bmEnd(vid, i);
    return drills().filter(d => d.vid === vid && d.a >= a - 0.5 && d.a < b).sort((x, y) => x.a - y.a || (x.created || 0) - (y.created || 0));
  }
  window.wkDrillBmCount = (vid, i) => bmDrills(vid, i).length;
  window.wkDrillBmLabel = (vid, i) => { const n = bmDrills(vid, i).length; return PILL + (n ? `<b class="drl-bm-n">${n}</b>` : ''); };
  // 同じブックマーク区間から何本でも作れる（v52.991・オーナー決定 mock-drill2.html の②A「押すと小さなメニュー」）。
  // ドリルが無い区間は今までどおり押せばすぐ作る。ある区間は「その区間のドリル（▶ 回す・直す）」と「＋ この区間でもう1本」。
  // 2本目からの名前は2回押しと同じ決まり（ブックマークの名前 2、3 …）。
  window.wkDrillFromBm = function (vid, i, btn) {
    if (!guard(vid)) return;
    const bm = videoOf(vid).bookmarks?.[i]; if (!bm) return;
    const a = toSec(bm.time), base = bm.label || `${fmt(a)}〜`;
    const mk = () => openCard({ vid, title: numberedName(vid, base), a, b: bmEnd(vid, i), from: 'ブックマーク' });
    const ks = bmDrills(vid, i);
    if (!ks.length || !btn) return mk();
    document.getElementById('drl-bm-pop')?.remove();
    const pop = document.createElement('div'); pop.id = 'drl-bm-pop'; pop.className = 'drl-bm-pop';
    pop.innerHTML = `<div class="drl-bm-pop-h">この区間のループ</div>${ks.map(d => `<div class="drl-bm-pop-r"><b data-user-text="1">${esc(d.title)}</b><small>${fmt(d.a)}–${fmt(d.b)}</small>
      <button data-run="${esc(d.id)}" title="回す">▶</button><button data-edit="${esc(d.id)}">直す</button></div>`).join('')}
      <button class="drl-bm-pop-new" data-new="1">＋ この区間でもう1本</button>`;
    document.body.appendChild(pop);
    const k = window.wkZoomK?.() || 1, r0 = btn.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;   // 表示の大きさで割り戻す（v53.034）
    const r = { top: r0.top / k, bottom: r0.bottom / k, right: r0.right / k }, vw = window.innerWidth / k, vh = window.innerHeight / k;
    pop.style.left = Math.max(8, Math.min(r.right - w, vw - w - 8)) + 'px';
    pop.style.top = (r.bottom + 4 + h > vh - 8 ? Math.max(8, r.top - 4 - h) : r.bottom + 4) + 'px';
    const close = () => { pop.remove(); document.removeEventListener('pointerdown', off, true); };
    const off = e => { if (!e.target.closest('#drl-bm-pop')) close(); };
    setTimeout(() => document.addEventListener('pointerdown', off, true), 0);
    pop.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return; close();
      if (b.dataset.new) mk();
      else if (b.dataset.run) window.wkLoopPlay(b.dataset.run);
      else if (b.dataset.edit) { const d = drill(b.dataset.edit); if (d) openCard({ vid: d.vid, id: d.id, title: d.title, a: d.a, b: d.b, mir: !!d.mir, sp: d.sp || 1, from: '一覧' }); }
    });
  };
  // メモの要約の行から（v53.001・mock-memo-actions.html）。範囲はメモの行の時刻〜次の行の時刻。
  // 作るカードは2回押し・ブックマークと同じ（openCard）。名前も2回押しと同じ決まり（トラック名・番号）。
  // name を渡したとき（メモの仕切りの帯から）は その名前（同じ名前があれば番号）。
  window.wkDrillFromRange = function (vid, a, b, name) {
    if (!guard(vid)) return;
    a = Math.max(0, Number(a) || 0); b = Number(b) || 0;
    if (!(b > a + 1)) b = a + 30;
    openCard({ vid, title: String(name || '').trim() ? numberedName(vid, name) : trackName(vid, a), a, b, from: 'メモ' });
  };
  // 解説メモ（解説ノート（Opus））のループのリンクから（v53.334・オーナー決定 mock-opus-loop-edit.html の A／A）。
  // 追加: 今のループを作るカードで作る。元のリンクの区間を src に残す（メモの印「LOOP」はこれで見る）。
  // 直す: 同じカードを開き、保存の代わりに onSave（メモのそのリンクだけを書き換える・vpanel.js）を呼ぶ。ループには何も書かない
  window.wkDrillFromOpus = function (vid, a, b, name) {
    if (!guard(vid)) return;
    a = Math.max(0, Number(a) || 0); b = Number(b) || 0;
    if (!(b > a + 1)) b = a + 30;
    openCard({ vid, title: String(name || '').trim() ? numberedName(vid, name) : trackName(vid, a), a, b, from: '解説', src: { a, b } });
  };
  window.wkDrillCardFor = function (o) {
    if (!o || !guard(o.vid) || typeof o.onSave !== 'function') return;
    openCard({ vid: o.vid, title: String(o.title || ''), a: Number(o.a) || 0, b: Number(o.b) || 0, from: '解説', head: o.head, onSave: o.onSave });
  };
  // 2回押しの1回目を押した後か（⚙ の引き出し・ショートカットの「ループを作る」が「終わりで押す」と出す。v53.118）
  window.wkDrillTapArmed = vid => !!(TAP && TAP.vid === vid);
  window.wkDrillTap = function (vid) {
    if (!guard(vid)) return;
    if (MK && MK.vid === vid) { slot()?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return; }
    const t = KIT().now();
    if (t == null) { toast('動画を再生してから押してください'); return; }
    if (TAP && TAP.vid === vid) return tapEnd();
    TAP = { vid, t };
    renderSlot(); startTimer();
  };
  function tapEnd() {
    const t = KIT().now();
    if (t == null || !TAP) return;
    const a = Math.max(0, TAP.t - 2), b = Math.max(t, a + 3), vid = TAP.vid;
    TAP = null;
    openCard({ vid, title: trackName(vid, a), a, b, from: '2回押し', hold: true });
  }
  // 2回押しで作ったドリルの名前（v52.990・オーナー「デフォルトはトラック名。同じトラックからつくった場合は番号をふってく」）。
  // トラック＝開始の時刻が入っているブックマーク（チャプター）。無ければ動画の名前。
  // 同じ動画に同じ名前（または「名前 N」）のドリルがあれば、いちばん大きい番号の次を付ける（最初の1本は番号なし）。
  // 名前を付けるだけ。今あるドリルの名前は書き換えない。
  function trackName(vid, a) {
    const v = videoOf(vid);
    const bm = (v?.bookmarks || []).filter(x => toSec(x.time) <= a + 1).sort((x, y) => toSec(x.time) - toSec(y.time)).pop();
    return numberedName(vid, String(bm?.label || v?.title || '').trim() || `${fmt(a)}〜`);
  }
  function numberedName(vid, base0) {
    const base = String(base0).trim().slice(0, 110);
    const re = new RegExp('^' + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?: (\\d+))?$');
    let max = 0;
    for (const d of drills()) { if (d.vid !== vid) continue; const m = String(d.title).match(re); if (m) max = Math.max(max, m[1] ? Number(m[1]) : 1); }
    return max ? `${base} ${max + 1}` : base;
  }
  window.wkDrillTapEnd = tapEnd;
  window.wkDrillTapCancel = () => { TAP = null; renderSlot(); };

  function openCard(m) {
    closeCard(true);
    const k = KIT();
    MK = { mir: false, sp: 1, ...m, prevRate: k.getRate(), prevMir: k.mirrored(), loops: 0 };
    k.setRate(MK.sp); k.setMirror(MK.mir);
    // 2回押しの「ここまで」から開いたときは頭へ飛ばさず、そのまま続きを再生する（v53.115・オーナー「終了ボタンおすとループの先頭にジャンプするのやめて」）。
    // 再生位置が区間に入ったら（頭から・端を動かした・手で戻した）ふつうのループになる
    // カードを開いても・端を決めても、再生位置は動かさない（v53.166・オーナー「ループを作成しようとするとなんでいちいちループの頭にプレイバックされるのか」）。
    // 区間をくり返して確かめたいときだけ、見出しの「↻ ループで確認」を押す（MK.prev）
    MK.prev = false;
    renderSlot(); startTimer();
    slot()?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    document.getElementById('drl-bm-pop')?.remove();
  }
  // restore: 開いている動画パネルの速度・反転を元に戻す（パネルが閉じた後なら何もしない）
  function closeCard(restore) {
    if (!MK) return;
    const k = KIT(), m = MK; MK = null;
    if (restore && k && window.openVPanelId === m.vid) { k.setRate(m.prevRate || 1); k.setMirror(m.prevMir); }
    renderSlot();
  }
  window.wkDrillCancel = () => closeCard(true);
  function startTimer() {
    if (timer) return;
    timer = setInterval(() => {
      if (!MK && !TAP) { clearInterval(timer); timer = null; return; }
      const open = window.openVPanelId;
      if ((MK && MK.vid !== open) || (TAP && TAP.vid !== open)) {   // パネルを閉じた・別の動画にした
        if (MK) { KIT()?.setRate(MK.prevRate || 1); MK = null; }
        TAP = null; renderSlot(); return;
      }
      if (TAP) { const el = document.getElementById('vp-drill-tapnow'); if (el) el.textContent = fmt(KIT().now() ?? 0); return; }
      if (!MK.prev) return;   // 「ループで確認」を押していなければ、再生位置に触らない
      const t = KIT().now(); if (t == null) return;
      // 手で動かしたか（スキップ・シークバー）: 前の見回りからの進みが、ふつうの再生より大きい
      const pt = MK.pt, pAt = MK.pAt, nowMs = Date.now(); MK.pt = t; MK.pAt = nowMs;
      const jumped = pt != null && Math.abs(t - pt) > (nowMs - pAt) / 1000 * 2.5 + 0.6;
      if (MK.seekAt && nowMs - MK.seekAt < 900) return;   // 自分で移動した直後は、プレイヤーがまだ前の時刻を返すことがある（それを見て頭へ飛ばさない）
      const lab = x => { const el = document.getElementById('vp-drill-loops'); if (el) el.textContent = x; };
      if (MK.hold) {
        if (!(t >= MK.a && t < MK.b - 0.3)) return;
        MK.hold = false; lab(`🔁 ${MK.loops + 1}回目`);
      }
      // 区間の外へ手で動かしたら、引き戻さない（v53.165・オーナー「終わりをもっと先に伸ばしたいのにそれ以上先を再生できない」）。
      // そのまま再生し、「今の位置」で端を決められる。再生位置が区間に入ったらふつうのループに戻る
      if (t < MK.a - 1.5 || (t >= MK.b && (pt == null ? t - MK.b > 1.5 : jumped))) {
        MK.hold = true; lab('▶ 区間の外を再生中');
        return;
      }
      if (t >= MK.b) {
        MK.loops++; MK.seekAt = nowMs - 500; MK.pt = null;
        KIT().seek(MK.a);
        lab(`🔁 ${MK.loops + 1}回目`);
      }
    }, 200);
  }
  function renderSlot() {
    const el = slot(); if (!el) return;
    if (TAP && TAP.vid === window.openVPanelId) {
      el.innerHTML = `<div class="dr-tap"><span>${PILL} 開始 <b>${fmt(Math.max(0, TAP.t - 2))}</b>（押した2秒前）→ いま <b id="vp-drill-tapnow">${fmt(TAP.t)}</b></span>
        <button class="dr-tap-end" onclick="wkDrillTapEnd()">■ ここまで</button><button class="dr-x" onclick="wkDrillTapCancel()">やめる</button></div>`;
      const b = document.getElementById('vp-drill-tap-' + TAP.vid); if (b) b.innerHTML = '■ ここまで';
      // プレイヤーの上の DRILL（v53.025）も2回目の待ちを見せる
      const h = document.getElementById('vp-drill-hd-' + TAP.vid); if (h) { h.classList.add('on'); h.innerHTML = '■'; h.title = 'ここまで（もう一度押すとループの区間が決まる）'; }
      return;
    }
    document.querySelectorAll('[id^="vp-drill-tap-"]').forEach(b => { b.innerHTML = PILL + ' ここから'; });
    document.querySelectorAll('.vp-drill-hd.on').forEach(b => { b.classList.remove('on'); b.innerHTML = PILL; b.title = 'ループを作る: 始まりで1回・終わりでもう1回押す（ブックマークの見出しの「LOOP ここから」と同じ）'; });
    if (!MK || MK.vid !== window.openVPanelId) { el.innerHTML = ''; return; }
    // 端の調整（v52.994・オーナー「1・3・10・30秒、1分。動画のスキップとおなじ」）: スキップの列と同じ部品（.ab-skip-bar / .ab-skip-btn）・同じ並び
    const STEPS = [[60, '1m'], [30, '30s'], [10, '10s'], [3, '3s'], [1, '1s']];
    const skipRow = k => `<div class="ab-skip-bar dr-skip">${STEPS.map(([n, l]) => `<button onclick="wkDrillNudge('${k}',-${n})" class="ab-skip-btn ab-skip-minus"><span class="ab-skip-arrow">◀</span>${l}</button>`).join('')}<div class="ab-skip-sep"></div>${STEPS.slice().reverse().map(([n, l]) => `<button onclick="wkDrillNudge('${k}',${n})" class="ab-skip-btn ab-skip-plus">${l}<span class="ab-skip-arrow">▶</span></button>`).join('')}</div>`;
    const edge = (k, lab) => `<div class="dr-edge2"><div class="dr-edge-hd"><span class="dr-k">${lab}</span><span class="dr-v" id="vp-drill-${k}">${fmt(MK[k])}</span>
        <button class="dr-now" onclick="wkDrillSetNow('${k}')">今の位置</button></div>${skipRow(k)}</div>`;
    el.innerHTML = `<div class="dr-card">
      <div class="dr-card-hd">${PILL} ${MK.head ? esc(MK.head) : MK.id ? 'ループの区間を直す' : 'ループを作る'}<button class="dr-prev${MK.prev ? ' on' : ''}" id="vp-drill-prev" onclick="wkDrillPrev()" title="区間をくり返し再生して確かめる（もう一度押すと止める）">↻ <span id="vp-drill-loops">${!MK.prev ? 'ループで確認' : MK.hold ? '▶ 続きを再生中' : `🔁 ${MK.loops + 1}回目`}</span></button></div>
      <input class="dr-name" id="vp-drill-name" value="${esc(MK.title)}" maxlength="120" placeholder="ループの名前" oninput="wkDrillName(this.value)">
      ${edge('a', '開始')}${edge('b', '終了')}
      <div class="dr-row">
        <button class="dr-mir${MK.mir ? ' on' : ''}" onclick="wkDrillMir()">⇋ 反転</button>
        ${[0.5, 0.75, 1].map(s => `<button class="dr-chip${MK.sp === s ? ' on' : ''}" onclick="wkDrillSp(${s})">×${s}</button>`).join('')}
      </div>
      <div class="dr-row">
        <button class="dr-x" onclick="wkDrillCancel()">やめる</button>
        <span class="dr-len" id="vp-drill-len">長さ ${fmt(MK.b - MK.a)}</span>
        <button class="dr-save" onclick="wkDrillSave()">${MK.id || MK.onSave ? '保存' : 'ループに保存'}</button>
      </div>
    </div>`;
  }
  function syncEdge(k, now) {
    const ea = document.getElementById('vp-drill-a'), eb = document.getElementById('vp-drill-b'), ln = document.getElementById('vp-drill-len');
    if (ea) ea.textContent = fmt(MK.a); if (eb) eb.textContent = fmt(MK.b); if (ln) ln.textContent = '長さ ' + fmt(MK.b - MK.a);
    // 「今の位置」で決めたときは動かさない（v53.157・オーナー「おしりを確定した瞬間に頭にいきなりジャンプするのやめて」）。
    // 終了を今の位置にしたら、そのまま続きを再生し、再生位置が区間に入ったらふつうのループに戻る（2回押しの「ここまで」と同じ）
    if (!MK.prev) return;
    if (now) {
      MK.hold = k === 'b';
      MK.pt = null;
      const el = document.getElementById('vp-drill-loops'); if (el) el.textContent = MK.hold ? '▶ 続きを再生中' : `🔁 ${MK.loops + 1}回目`;
      return;
    }
    MK.hold = false; MK.seekAt = Date.now(); MK.pt = null;
    KIT().seek(k === 'a' ? MK.a : Math.max(MK.a, MK.b - 3));   // ± で終わりを動かしたら、終わりの3秒前から見せる
  }
  window.wkDrillNudge = function (k, d) {
    if (!MK) return;
    const dur = KIT().duration(MK.vid) || Infinity;
    MK[k] = Math.max(0, Math.min(dur, Math.round(MK[k]) + d));
    if (MK.b - MK.a < 1) { if (k === 'a') MK.a = MK.b - 1; else MK.b = MK.a + 1; }
    syncEdge(k);
  };
  window.wkDrillSetNow = function (k) {
    if (!MK) return;
    const t = KIT().now(); if (t == null) return;
    const v = Math.floor(t);
    if (k === 'a' ? v > MK.b - 1 : v < MK.a + 1) { toast('開始は終了より前にしてください'); return; }
    MK[k] = v; syncEdge(k, true);
  };
  // ループで確認: 押すと区間の頭からくり返す。もう一度押すと止める（再生はそのまま続く）
  window.wkDrillPrev = function (on) {
    if (!MK) return;
    MK.prev = on == null ? !MK.prev : !!on;
    if (MK.prev) { MK.hold = false; MK.loops = 0; MK.pt = null; MK.seekAt = Date.now(); KIT().seek(MK.a); }
    renderSlot(); startTimer();
  };
  window.wkDrillName = v => { if (MK) MK.title = v; };
  window.wkDrillMir = () => { if (!MK) return; MK.mir = !MK.mir; KIT().setMirror(MK.mir); renderSlot(); };
  window.wkDrillSp = s => { if (!MK) return; MK.sp = s; KIT().setRate(s); renderSlot(); };
  window.wkDrillSave = function () {
    if (!MK) return;
    const title = String(document.getElementById('vp-drill-name')?.value ?? MK.title).trim() || `${fmt(MK.a)}〜`;
    if (MK.onSave) {   // 解説メモのリンクを直す（ループには書かない）
      const f = MK.onSave, r = { title: title.slice(0, 120), a: Math.round(MK.a * 10) / 10, b: Math.round(MK.b * 10) / 10 };
      closeCard(true); f(r); return;
    }
    const old = MK.id ? drill(MK.id) : null;
    const d = old ? { ...old } : { id: newId('dr'), created: Date.now(), log: [], n: 0 };
    Object.assign(d, { vid: MK.vid, title: title.slice(0, 120), a: Math.round(MK.a * 10) / 10, b: Math.round(MK.b * 10) / 10, mir: !!MK.mir, sp: MK.sp });
    const onDone = MK.onDone;
    if (!old && MK.src) { d.srcA = MK.src.a; d.srcB = MK.src.b; }   // 解説メモのどのリンクから作ったか（印のため）
    put('items', d);
    toast(old ? 'ループを直しました' : 'ループに保存しました（Loop タブで一覧）');
    closeCard(true);
    refreshBmButtons();
    if (onDone) { try { onDone({ ...d }); } catch (e) { console.warn('[drills] onDone', e); } }
  };
  // ほかの画面から、いつものループを作るカードで1件作る（v53.360・つぶやきの「ループにする」）。動画パネルを開いてからカードを出し、
  // 保存したときだけ onDone に作ったループを渡す（やめたら何も起きない）。bm = ブックマークの番号（その区間）
  window.wkDrillNewFor = function (o) {
    const v = videoOf(o.vid); if (!v) { toast('元の動画がライブラリにありません'); return; }
    const a = Math.max(0, Number(o.a) || 0);
    if (window.openVPanelId !== o.vid) (window.vpOpenAt || window.openVPanel)?.(o.vid, a);
    let n = 0;
    const iv = setInterval(() => {
      if (++n > 40) { clearInterval(iv); return; }
      if (window.openVPanelId !== o.vid || !KIT()) return;
      clearInterval(iv);
      setTimeout(() => { if (window.openVPanelId !== o.vid) return;
        const b = o.bm != null && v.bookmarks?.[o.bm] ? bmEnd(o.vid, o.bm) : a + 30;
        openCard({ vid: o.vid, title: numberedName(o.vid, o.title || trackName(o.vid, a)), a, b: b > a + 1 ? b : a + 30, from: 'つぶやき', onDone: o.onDone }); }, 600);
    }, 150);
  };
  function refreshBmButtons() {
    const vid = window.openVPanelId; if (!vid) return;
    const bms = videoOf(vid)?.bookmarks || [];
    document.querySelectorAll(`#vp-bm-list-${CSS.escape(vid)} [data-bm-idx]`).forEach(row => {
      const b = row.querySelector('.vp-bm-drill'), i = Number(row.dataset.bmIdx);
      if (b && bms[i]) { b.classList.toggle('on', bmDrills(vid, i).length > 0); b.innerHTML = window.wkDrillBmLabel(vid, i); }
    });
  }
  // 一覧の「区間を直す」: 動画パネルを開いて、同じカードで直す
  window.wkDrillEdit = function (id) {
    const d = drill(id); if (!d) return;
    if (!videoOf(d.vid)) { toast('元の動画がライブラリにありません'); return; }
    (window.vpOpenAt || window.openVPanel)?.(d.vid, d.a);
    let n = 0;
    const iv = setInterval(() => {
      if (++n > 40) { clearInterval(iv); return; }
      if (window.openVPanelId !== d.vid || !KIT()) return;
      clearInterval(iv);
      setTimeout(() => openCard({ vid: d.vid, id: d.id, title: d.title, a: d.a, b: d.b, mir: !!d.mir, sp: d.sp || 1, from: '一覧' }), 600);
    }, 150);
  };

  // ═════════ 一覧（Drill タブ）— ライブラリと同じ作り（v52.991・オーナー「ライブラリ機能と同じフィルタUI」「マスタードリルとカスタムドリル」） ═════════
  // 左の欄（≡ で開く .lib-sidebar）・上のバー（.results-header）・カード（.card-list）・テーブル（.org-table）・
  // リストの窓（.cv-picker-modal）・フィルターの窓（unified-filter.js の uniOpen(…,'drill')）を、ライブラリと同じ部品で使う。
  // マスタードリル＝全部のドリル。カスタムドリル＝メニュー（S.menus）。
  // 絞り込みの状態はドリル用に別に持つ（F・ST）。ライブラリの window.filters / orgFilters には触らない。画面の中だけ（保存しない）。
  const L = { list: 'master', q: '', sb: false, bulk: false, actId: null };
  // 何を並べるか（すべて／★／ループ）と★の数。この端末だけ（wk_drillPrefs.kind / starMin）
  const kindOf = () => ['all', 'star', 'loop'].includes(prefs.kind) ? prefs.kind : 'all';
  const starMinOf = () => [1, 2, 3].includes(prefs.starMin) ? prefs.starMin : 1;
  // ほかの画面がループを1つ選ぶ・絞るために窓を開いている間（マインドマップ）は、今までどおりループだけ
  const loopsOnly = () => !!((shelfHook && !shelfHook.picks) || window._drillUni?.pick); // マインドマップの一覧の Picks から開いたときは ★ も（v53.175）
  let sel = new Set();
  // テーブル表示の再生の段（下の dockOpen）の状態。画面の中だけ
  const tabOn = () => !!document.getElementById('drillsTab')?.classList.contains('active');
  const P = { kind: null, vid: null, yt: null, ytReady: false, video: null };
  let DOCK = null, dockTimer = null, dockSig = '';
  const F = { platform: new Set(), channel: new Set(), playlist: new Set(), videoIds: new Set() };   // タグの集合は tagFilter が足す
  const FILT = F;
  const ST = { mir: false };
  if (!['card', 'table'].includes(prefs.view)) prefs.view = 'card';
  const SORTS = [['menu', 'このリストの順'], ['video', '元の動画'], ['title', '名前'], ['star', '★の数'], ['len', '長さ'], ['created', '作った日'], ['channel', 'チャンネル'], ['playlist', 'プレイリスト']];
  const sortOf = () => { const k = L.list === 'master' ? (prefs.msort || 'video') : (prefs.csort || 'menu'); return SORTS.some(x => x[0] === k) && !(k === 'menu' && L.list === 'master') ? k : 'video'; };
  const ascOf = () => L.list === 'master' ? (prefs.masc ?? true) : (prefs.casc ?? true);
  const curMenu = () => (L.list !== 'master' && S.menus[L.list] && !S.menus[L.list].del) ? S.menus[L.list] : null;
  function scope() {
    const m = curMenu();
    if (!m) { if (L.list !== 'master') L.list = 'master'; return loopsOnly() ? drills() : [...drills(), ...stars()]; }
    const arr = listItems(m);
    return loopsOnly() ? arr.filter(d => !isStar(d)) : arr;
  }
  // リストの中身。手で選んだリスト＝ids の順。条件のリスト（m.cond・v53.176）＝全部のループと★のうち、保存した絞り込みに当たるもの
  const isCond = m => !!(m && m.cond && typeof m.cond === 'object');
  function listItems(m) {
    if (!isCond(m)) return m.ids.filter((id, i, a) => a.indexOf(id) === i).map(id => item(id)).filter(Boolean);
    const FX = { platform: new Set(), channel: new Set(), playlist: new Set(), videoIds: new Set() };
    Object.entries(m.cond.F || {}).forEach(([k, a]) => { if (Array.isArray(a)) FX[k] = new Set(a); });
    const on = ['platform', 'channel', 'playlist'].some(k => FX[k].size) || (TF() ? TF().hasAny(FX, 'lib') : false);
    const vp = videoPass(FX), mir = !!(m.cond.ST && m.cond.ST.mir);
    return [...drills(), ...stars()].filter(d => (!on || vp(videoOf(d.vid))) && (!mir || !!d.mir));
  }
  const kindOk = d => { if (loopsOnly()) return true; const k = kindOf();
    return isStar(d) ? (k !== 'loop' && d.star >= starMinOf()) : k !== 'star'; };
  function thumbOf(v) {
    if (!v) return '';
    const yt = window._wkVYtId?.(v);
    if (yt) return v.thumb || `https://img.youtube.com/vi/${yt}/mqdefault.jpg`;
    if (v.pt === 'gdrive') return `https://drive.google.com/thumbnail?id=${encodeURIComponent(String(v.id).replace(/^gd-/, ''))}&sz=w320`;
    return v.thumb && !String(v.thumb).includes('vumbnail.com') ? v.thumb : '';
  }
  const lenOf = ids => ids.reduce((s, id) => { const d = item(id); return s + (d ? d.b - d.a : 0); }, 0);
  const TF = () => window.tagFilter;
  const videoFiltersOn = () => ['platform', 'channel', 'playlist'].some(k => F[k].size) || (TF() ? TF().hasAny(F, 'lib') : false);
  function videoPass(FX) {   // 元の動画の絞り込み（フィルターの窓と同じ判定）。FX: 条件のリストの保存した絞り込み
    const F = FX || FILT;
    const tagOk = TF() ? TF().compile(F, 'lib') : () => true;
    return v => !!v && window.wkSetHit(F.platform, v.pt || v.src || 'youtube') && window.wkSetHit(F.channel, v.channel || v.ch)
      && window.wkSetHit(F.playlist, v.pl) && tagOk(v);
  }
  const stateOk = d => !ST.mir || !!d.mir;
  function queryOk() {
    const q = L.q.trim(); if (!q) return () => true;
    const parse = window._parseQuery, match = window._matchQuery;
    if (parse && match) { const pq = parse(q); return (d, v) => match({ ...(v || {}), title: d.title + ' / ' + (v?.title || '') }, pq, null); }
    const ws = q.toLowerCase().split(/\s+/);
    return (d, v) => { const h = (d.title + ' ' + (v?.title || '')).toLowerCase(); return ws.every(w => h.includes(w)); };
  }
  function shown() {
    const vp = videoPass(), vf = videoFiltersOn(), qo = queryOk();
    let arr = scope().filter(d => { const v = videoOf(d.vid); return kindOk(d) && (vf ? vp(v) : true) && stateOk(d) && qo(d, v); });
    const k = sortOf(), asc = ascOf();
    if (k === 'menu') return asc ? arr : arr.reverse();
    const val = d => k === 'created' ? (d.created || 0) : k === 'star' ? (d.star || 0)
      : k === 'len' ? d.b - d.a : k === 'title' ? String(d.title)
      : k === 'channel' ? String(videoOf(d.vid)?.ch || videoOf(d.vid)?.channel || '') : k === 'playlist' ? String(videoOf(d.vid)?.pl || '')
      : (videoOf(d.vid)?.title || '') + '\u0000' + String(d.a).padStart(8, '0');
    arr = arr.slice().sort((x, y) => { const a = val(x), b = val(y); const c = typeof a === 'string' ? a.localeCompare(b, 'ja') : a - b; return asc ? c : -c; });
    return arr;
  }
  const stateCount = () => (ST.mir ? 1 : 0);

  // フィルターの窓（unified-filter.js）が読む窓口。_ctx === 'drill' のときだけ使われる
  window._drillUni = {
    get f() { return F; },
    base() { const ids = new Set(scope().map(d => d.vid)); return (window.videos || []).filter(v => ids.has(v.id) && !v.archived); },
    refresh() { renderMain(); window.uniSyncBadges?.(); },
    clear() { resetFilters(); },
    stateCount,
    stateItems(ctxVideos) {
      const ok = new Set(ctxVideos(null).map(v => v.id)), qo = queryOk();
      const base = scope().filter(d => kindOk(d) && (videoFiltersOn() ? ok.has(d.vid) : true) && qo(d, videoOf(d.vid)));
      return [{ name: '⇋ 反転', cnt: base.filter(d => d.mir).length, sel: ST.mir, key: '@d-mir' }];
    },
    toggleState(k) { if (k === '@d-mir') ST.mir = !ST.mir; },
    statePills() { return [ST.mir && ['@d-mir', '⇋ 反転']].filter(Boolean); },
    hitLabel() { return shown().length + ' 本'; },
    colHtml() {
      const arr = shown();
      if (shelfHook) shelfHook.change(arr); // マインドマップの動画の一覧: 窓で絞るたびに一覧も合わせる（v53.162）
      const rows = arr.slice(0, 50).map(d => { const v = videoOf(d.vid), th = thumbOf(v);
        const act = EDIT ? (EDIT.cond ? '' : `wkDrillAddTog('${esc(d.id)}')`) : shelfHook ? 'uniClose()' : window._drillUni.pick ? `wkDrillPicked('${esc(d.id)}')` : `uniClose();wkDrillOpen('${esc(d.id)}')`;
        const inL = EDIT && !EDIT.cond && (S.menus[EDIT.id]?.ids || []).includes(d.id);
        return `<div class="uni-vc-row${inL ? ' drl-in' : ''}" onclick="${act}">${EDIT && !EDIT.cond ? `<span class="drl-addck">${inL ? '✓' : '＋'}</span>` : ''}
          <div class="uni-vc-thumb">${th ? `<img src="${esc(th)}" loading="lazy" style="width:100%;height:100%;object-fit:cover;border-radius:3px" onerror="this.remove()">` : ''}</div>
          <div class="uni-vc-info"><div class="uni-vc-title">${isStar(d) ? '★'.repeat(d.star) + ' ' : ''}${esc(d.title)}</div><div class="uni-vc-meta">${v ? esc(v.title) : '元の動画がありません'} · ${fmt(d.a)}–${fmt(d.b)}</div></div></div>`; }).join('');
      const notice = arr.length ? `<div class="uni-vc-notice uni-vc-notice-sm"><span>${arr.length}本</span></div>` : '<div class="uni-vc-notice">条件に一致するループがありません</div>';
      return `<div class="uni-col uni-col-vc"><div class="uni-col-hdr"><span>${EDIT ? (EDIT.cond ? `このリストに入るもの <button class="drl-cond-save${condDirty() ? ' on' : ''}" ${condDirty() ? '' : 'disabled'} onclick="event.stopPropagation();wkDrillCondSave()">上書き保存</button>` : '押して入れる／外す') : window._drillUni.pick ? '押したループを付けます' : loopsOnly() ? '該当ループ' : '該当'}</span></div><div class="uni-col-body">${notice}${rows}</div></div>`;
    },
  };
  // ほかの画面から「ドリルを1つ選ぶ」（v53.114・マインドマップの「ドリル」）: 同じフィルターの窓を開き、押したドリルを fn に渡すだけ。
  // ドリルのデータには書かない。窓を閉じると選ぶ状態は消える（unified-filter.js の uniClose）
  window.wkDrillPickFor = fn => { window._drillUni.pick = typeof fn === 'function' ? fn : null; window.uniOpen?.('src', 'drill'); };
  // マインドマップの動画の一覧の「絞り込み」（v53.162・オーナー「ループでも絞り込みできるようにするべき」）: Loop タブと同じフィルターの窓。
  // 絞り込みの状態（F・ST・検索語・開いているカスタムループ）は Loop タブと共有なので、開く前に控えて、閉じたら必ず元に戻す（Loop タブの絞り込みを変えない）。
  // 窓の中はマスターループ全部から・前に選んだ条件（preset）から始める。ループのデータには書かない
  let shelfHook = null;
  const _fSnap = () => ({ F: Object.fromEntries(Object.keys(F).map(k => [k, [...F[k]]])), ST: { ...ST } });
  const _fPut = s => { Object.keys(F).forEach(k => F[k].clear()); Object.entries((s && s.F) || {}).forEach(([k, a]) => { if (!F[k]) F[k] = new Set(); (a || []).forEach(x => F[k].add(x)); });
    ST.mir = !!(s && s.ST && s.ST.mir); };
  window.wkDrillFilterFor = (opt = {}) => {
    const bk = { ..._fSnap(), q: L.q, list: L.list };
    _fPut(opt.preset); L.q = ''; L.list = 'master';
    const on = () => videoFiltersOn() || stateCount() > 0;
    shelfHook = { picks: !!opt.picks, change: arr => { try { opt.onChange?.(arr.map(d => d.id), on()); } catch (e) {} } };
    window._drillUni.closeHook = () => {
      const ids = shown().map(d => d.id), snap = _fSnap(), act = on();
      shelfHook = null; _fPut(bk); L.q = bk.q; L.list = bk.list;
      try { renderMain(); window.uniSyncBadges?.(); } catch (e) {}
      try { opt.onClose?.(ids, snap, act); } catch (e) {}
    };
    window._drillUni.pick = null;
    window.uniOpen?.('src', 'drill');
  };
  // ── リストの中身を決める窓（v53.176・オーナー「Picks上でのリスト作成は、Libraryと同じ方式にして」）──
  // ライブラリと同じく、フィルターの窓で絞りながら決める。手で選んだリスト＝右の列を押して入れる／外す。条件のリスト＝絞り込みそのものを保存。
  // 窓の絞り込みは Picks の絞り込みと共有なので、開く前に控えて閉じたら必ず戻す（wkDrillFilterFor と同じ）。
  let EDIT = null;
  window.wkDrillListEdit = function (mid) {
    const m = S.menus[mid]; if (!m || m.del) return;
    const bk = { ..._fSnap(), q: L.q };
    EDIT = { id: mid, cond: isCond(m) };
    _fPut(EDIT.cond ? m.cond : null); L.q = ''; L.list = 'master';
    window._drillUni.closeHook = () => {
      const dirty = condDirty(), cur = S.menus[mid];
      EDIT = null; _fPut(bk); L.q = bk.q; L.list = (cur && !cur.del) ? mid : 'master';
      if (dirty) toast('条件は保存していません（保存するには「上書き保存」）');
      try { window.renderDrills(); window.uniSyncBadges?.(); } catch (e) {}
    };
    window._drillUni.pick = null;
    window.uniOpen?.('src', 'drill');
  };
  // 条件のリスト: 書くのは「上書き保存」を押したときだけ（v53.177・オーナー決定 B＝ライブラリと同じ）。触っただけ・閉じただけでは書かない
  const condOf = () => { const snap = _fSnap(); return { F: Object.fromEntries(Object.entries(snap.F).filter(([, a]) => a.length)), ST: snap.ST.mir ? { mir: true } : {} }; };
  function condDirty() {
    const cur = EDIT && EDIT.cond && S.menus[EDIT.id]; if (!cur || cur.del || !isCond(cur)) return false;
    return JSON.stringify(condOf()) !== JSON.stringify({ F: Object.fromEntries(Object.entries(cur.cond.F || {}).filter(([, a]) => Array.isArray(a) && a.length)), ST: cur.cond.ST && cur.cond.ST.mir ? { mir: true } : {} });
  }
  window.wkDrillCondSave = function () {
    const cur = EDIT && EDIT.cond && S.menus[EDIT.id]; if (!cur || cur.del || !condDirty()) return;
    put('menus', { ...cur, cond: condOf() }); toast('リストの条件を保存しました'); window.uniRerender?.();
  };
  window.wkDrillAddTog = function (id) {
    const m = EDIT && S.menus[EDIT.id]; if (!m || m.del || isCond(m) || !item(id)) return;
    put('menus', { ...m, ids: m.ids.includes(id) ? m.ids.filter(x => x !== id) : [...m.ids, id] });   // 押した1件だけ足す／外す
    window.uniRerender?.();
  };
  window.wkDrillPicked = id => { const fn = window._drillUni.pick, d = drill(id); window.uniClose?.(); if (fn && d) fn({ ...d }); };
  function resetFilters() {
    Object.keys(F).forEach(k => F[k].clear?.()); ST.mir = false; L.q = '';
    const inp = document.getElementById('drl-si'); if (inp) inp.value = '';
    renderMain(); window.uniSyncBadges?.();
  }
  window.wkDrillResetFilters = resetFilters;

  const SEG = (on) => `<button class="wk-seg-btn${on === 'card' ? ' lvt-active' : ''}" onclick="wkDrillView('card')" title="カード"><svg class="wk-ic" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="1.5" y="1.5" width="4.5" height="4.5" rx="1"/><rect x="8" y="1.5" width="4.5" height="4.5" rx="1"/><rect x="1.5" y="8" width="4.5" height="4.5" rx="1"/><rect x="8" y="8" width="4.5" height="4.5" rx="1"/></svg><span class="hdr-lbl">カード</span></button><button class="wk-seg-btn${on === 'table' ? ' lvt-active' : ''}" onclick="wkDrillView('table')" title="テーブル"><svg class="wk-ic" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="1.5" y="1.5" width="11" height="11" rx="1.5"/><path d="M1.5 5.2h11M1.5 8.8h11M5.2 5.2v7.3"/></svg><span class="hdr-lbl">テーブル</span></button>`;
  const BULK_IC = `<svg class="wk-ic" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="1.5" y="1.5" width="11" height="11" rx="2.5"/><path d="M4.3 7.2l1.9 1.9 3.6-3.9" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const BADGE = id => `<span id="${id}" style="display:none;background:rgba(107,63,212,.1);color:var(--accent);font-size:10px;padding:1px 8px;border-radius:10px;margin-left:4px;font-weight:700">0</span>`;

  // ── テーブルの列（v52.992・オーナー「列設定」）: 表示する列と並び。S.conf.cols に1件で持つ（端末をまたいで同じ） ──
  // v53.168: 「最後にやった日」「回数」の列はやめた（回す画面と一緒に）。保存済みの列の並び（conf.cols）に残る last / n は消さない（putCols が持ち回る）
  const COLS = [['video', '元の動画'], ['range', '区間'], ['len', '長さ'], ['mir', '反転'], ['sp', '速度'], ['created', '作った日']];
  const COL_DEF_HIDE = ['created'];
  // v52.997: 元の動画のチャンネル・プレイリスト（読むだけ）。後から出てきた列は隠れた状態で並びの最後に入る（勝手に表が広がらない）
  // v52.999（オーナー「ドリルに対して情報が多すぎる」）: タグ1〜4・カスタム列・ドリル専用の列はやめた。チャンネル・プレイリスト・サムネイルは残す
  function allCols() { return [...COLS, ['channel', 'チャンネル'], ['playlist', 'プレイリスト']]; }
  function colsConf() {
    const c = S.conf.cols, known = allCols().map(x => x[0]);
    const saved = c && Array.isArray(c.order) ? c.order : null;
    const order = (saved ? saved.filter(k => known.includes(k)) : []).filter((k, i, a) => a.indexOf(k) === i);
    const fresh = known.filter(k => !order.includes(k));
    order.push(...fresh);   // 知らない・欠けた列は足す（列が消えることはない）
    const hide = c && Array.isArray(c.hide) ? c.hide.filter(k => known.includes(k)) : COL_DEF_HIDE.slice();
    // 保存した並びに無かった列（新しく出てきた列）は隠す。前の版の基本の列だけは今までどおり出す
    fresh.forEach(k => { if (!hide.includes(k) && (saved ? true : !COLS.some(x => x[0] === k))) hide.push(k); });
    return { order, hide, saved: c };
  }
  const colLabel = k => (allCols().find(x => x[0] === k) || [k, k])[1];
  // 今は見えていない列（定義がまだ届いていない等）の位置と隠す印は消さずに残す（届いたときに元の位置で出る）
  function putCols(order, hide) {
    const prev = S.conf.cols, known = new Set(allCols().map(x => x[0]));
    const keepO = prev && Array.isArray(prev.order) ? prev.order.filter(k => typeof k === 'string' && !known.has(k)) : [];
    const keepH = prev && Array.isArray(prev.hide) ? prev.hide.filter(k => typeof k === 'string' && !known.has(k)) : [];
    put('conf', { id: 'cols', order: [...order, ...keepO], hide: [...hide, ...keepH] });
  }
  const thumbOn = () => prefs.thumb !== false;   // サムネイルの列（この端末だけ・ライブラリの wk_orgThumbVis と同じ扱い）
  // 列の種類の印（v52.998・オーナー「ドリル専用列、カスタム列、など区別してわかるように」）。全部の行に付ける
  function colMenuHTML() {
    const { order, hide } = colsConf();
    return `<label class="drl-thumb-row"><input type="checkbox" ${thumbOn() ? 'checked' : ''} onchange="wkDrillThumb(this.checked)" style="accent-color:var(--accent);width:14px;height:14px"><span>サムネイルを表示</span></label>`
      + '<div style="font-size:10px;font-weight:800;color:var(--text3);margin-bottom:8px;letter-spacing:.5px">表示する列（⠿ をつかんで並べ替え）</div>'
      + order.map(k => `<div class="cv-colmenu-row" data-cv-sort="drillcols" data-cv-id="${esc(k)}">
        <div class="cv-drag-handle" title="つかんで並べ替え"></div>
        <label style="display:flex;align-items:center;gap:6px;font-size:12px;cursor:pointer;flex:1;min-width:0">
          <input type="checkbox" ${hide.includes(k) ? '' : 'checked'} onchange="wkDrillColVis('${esc(k)}',this.checked)" style="accent-color:var(--accent);width:14px;height:14px">
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(colLabel(k))}</span></label></div>`).join('');
  }
  window.wkDrillThumb = on => { prefs.thumb = !!on; savePrefs(); renderMain(); };
  // 下から出る窓（ライブラリの列設定 toggleOrgColMenu と同じ作り）
  function sheet(id, html) {
    let ov = document.getElementById(id);
    if (ov) { ov.remove(); return null; }
    ov = document.createElement('div'); ov.id = id;
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:290;display:flex;align-items:flex-end;justify-content:center';
    ov.addEventListener('click', e => { if (e.target === ov) ov.remove(); });
    ov.innerHTML = `<div style="background:var(--surface);border-radius:14px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,.5);margin-bottom:12px;width:calc(100% - 24px);max-width:480px" onclick="event.stopPropagation()">
      <div id="${id}-panel" style="padding:16px 14px 20px;max-height:70dvh;overflow-y:auto">${html}</div></div>`;
    document.body.appendChild(ov);
    return ov;
  }
  window.wkDrillColMenu = () => sheet('drl-col-menu', colMenuHTML());
  window.wkDrillColVis = (k, on) => {
    const { order, hide } = colsConf();
    const h = on ? hide.filter(x => x !== k) : [...new Set([...hide, k])];
    if (h.length >= order.length) { toast('列を全部隠すことはできません'); const p = document.getElementById('drl-col-menu-panel'); if (p) p.innerHTML = colMenuHTML(); return; }
    putCols(order, h);
  };
  // ドラッグの並べ替えは、ライブラリと同じエンジン（custom-view.js の _wkSortGroups）を使う。
  // エンジンは「同じ集合の並べ替え」のときだけ commit を呼ぶ。ここでも並びの入れ替えだけを書く（列もドリルも消さない）
  window._wkSortGroups = window._wkSortGroups || {};
  window._wkSortGroups.drillcols = {
    ids: () => colsConf().order,
    commit: (newIds) => { const { order, hide } = colsConf(); if (newIds.length === order.length && newIds.every(k => order.includes(k))) putCols(newIds, hide); },
    render: () => { const p = document.getElementById('drl-col-menu-panel'); if (p) p.innerHTML = colMenuHTML(); },
  };
  // ── カスタムドリルの中の手動の並べ替え（v52.992・オーナー「手動並び変え」）──
  // 並べ替えるのは menus[id].ids の並びだけ。ids() に出していない id（消したドリル等）は元の位置のまま（_cvFillVisibleSlots と同じ考え方）
  function menuReorder(m, curVis, newVis) {
    const order = m.ids.slice();
    if (curVis.length !== newVis.length || [...curVis].sort().join() !== [...newVis].sort().join() || new Set(newVis).size !== newVis.length) return;
    const want = new Set(newVis), slots = [];
    order.forEach((id, i) => { if (want.has(id)) slots.push(i); });
    if (slots.length !== newVis.length) return;
    slots.forEach((pos, k) => { order[pos] = newVis[k]; });
    if (order.join() === m.ids.join()) return;
    put('menus', { ...m, ids: order });
  }
  const menuIdsAlive = m => m.ids.filter((id, i, a) => item(id) && a.indexOf(id) === i);
  function orderHTML() {
    const m = curMenu(); if (!m) return '';
    const ids = menuIdsAlive(m);
    return `<div style="font-size:10px;font-weight:800;color:var(--text3);margin-bottom:8px;letter-spacing:.5px"><span data-user-text="1">${esc(m.name)}</span> の順（⠿ をつかんで並べ替え）</div>`
      + (ids.length ? ids.map((id, i) => { const d = item(id), v = videoOf(d.vid);
        return `<div class="cv-colmenu-row" data-cv-sort="drillorder" data-cv-id="${esc(id)}">
          <div class="cv-drag-handle" title="つかんで並べ替え"></div>
          <span class="drl-ord-no">${i + 1}</span>
          <span class="drl-ord-bd"><b data-user-text="1">${isStar(d) ? '★'.repeat(d.star) + ' ' : ''}${esc(d.title)}</b><small data-user-text="1">${v ? esc(v.title) : '元の動画がありません'} · ${fmt(d.a)}–${fmt(d.b)}</small></span></div>`; }).join('')
        : '<div style="padding:10px 0;font-size:12px;color:var(--text3)">このリストは空です</div>');
  }
  window.wkDrillOrderMenu = () => { if (curMenu()) sheet('drl-order-menu', orderHTML()); };
  window._wkSortGroups.drillorder = {
    ids: () => { const m = curMenu(); return m ? menuIdsAlive(m) : []; },
    commit: (newIds) => { const m = curMenu(); if (!m) return; menuReorder(m, menuIdsAlive(m), newIds);
      if (L.list !== 'master') { prefs.csort = 'menu'; prefs.casc = true; savePrefs(); } },
    render: () => { const p = document.getElementById('drl-order-menu-panel'); if (p) p.innerHTML = orderHTML(); },
  };
  // テーブルの行でも、カスタムドリルの順（昇順）で出しているときは ⠿ で並べ替えられる。出している行だけを入れ替える
  window._wkSortGroups.drillrows = {
    ids: () => manualOn() ? shown().map(d => d.id) : [],
    commit: (newIds) => { const m = curMenu(); if (m && manualOn()) menuReorder(m, shown().map(d => d.id), newIds); },
    render: () => renderMain(),
  };
  const manualOn = () => !!curMenu() && !isCond(curMenu()) && sortOf() === 'menu' && ascOf();

  const KSEG = () => [['all', 'すべて'], ['star', '★'], ['loop', 'ループ']].map(([k, l]) => `<button class="wk-seg-btn${kindOf() === k ? ' lvt-active' : ''}" onclick="wkDrillKind('${k}')">${l}</button>`).join('');
  window.wkDrillKind = k => { prefs.kind = k; savePrefs(); window.renderDrills(); };
  window.wkDrillStarMin = n => { prefs.starMin = n; savePrefs(); window.renderDrills(); };
  window.wkDrillStarLoop = on => { prefs.starLoop = !!on; savePrefs(); window.renderDrills(); };
  window.renderDrills = function () {
    const el = document.getElementById('drillsTab'); if (!el) return;
    scope();   // 消えたカスタムドリルを開いていたらマスターへ
    const m = curMenu();
    el.innerHTML = `
    <div id="drlSbOverlay" class="${L.sb ? 'vis' : ''}" onclick="wkDrillSb(false)"></div>
    <div class="lib-sidebar${L.sb ? ' open' : ''}" id="drlSidebar">
      <div class="lib-sb-hdr" style="display:flex;align-items:center;gap:8px">
        <span class="lib-sb-hdr-title">★ Picks</span>
        <button onclick="wkDrillNewMenu()" style="display:block;margin-left:auto;padding:4px 10px;border-radius:7px;border:1px solid var(--border);background:var(--surface2);color:var(--text);font-size:11px;font-weight:700;cursor:pointer;font-family:inherit;white-space:nowrap">＋ リスト</button>
      </div>
      <div class="lib-sb-body">
        <div class="lib-sb-section">
          <span class="lib-sb-sec-title">リスト</span>
          <div class="lib-sb-cv-box" style="display:flex;gap:4px;align-items:stretch">
            <button class="lvt-inner-btn" onclick="wkDrillPicker()" style="flex:1;min-width:0;display:flex;align-items:center;gap:6px">
              <span style="flex-shrink:0">${m ? '📌' : '🏠'}</span>
              <span style="flex:1;min-width:0;overflow:hidden"><span style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;line-height:1.3;word-break:break-all;text-align:left;white-space:normal"${m ? ' data-user-text="1"' : ''}>${m ? esc(m.name) : 'すべて'}</span></span>
              <span style="font-size:9px;opacity:.55;flex-shrink:0">▾</span>
            </button>
          </div>
          <span class="lib-sb-sec-title">ビュー</span>
          <div class="lib-sb-master-box"><div class="wk-seg wk-seg-full">${SEG(prefs.view)}</div></div>
          <span class="lib-sb-sec-title">表示するもの</span>
          <div class="lib-sb-master-box"><div class="wk-seg wk-seg-full">${KSEG()}</div>
            ${kindOf() !== 'loop' ? `<div class="wk-seg wk-seg-full drl-starmin" style="margin-top:6px">${[1, 2, 3].map(n => `<button class="wk-seg-btn${starMinOf() === n ? ' lvt-active' : ''}" onclick="wkDrillStarMin(${n})">${n === 3 ? '★3' : `★${n}以上`}</button>`).join('')}</div>` : ''}</div>
          <span class="lib-sb-sec-title">★ を開いたとき</span>
          <div class="lib-sb-master-box"><div class="wk-seg wk-seg-full"><button class="wk-seg-btn${prefs.starLoop ? '' : ' lvt-active'}" onclick="wkDrillStarLoop(false)">そこから再生</button><button class="wk-seg-btn${prefs.starLoop ? ' lvt-active' : ''}" onclick="wkDrillStarLoop(true)">区間をくり返す</button></div></div>
        </div>
        <div class="fs-scroll" style="flex:1">
          <div style="padding:0 12px 8px">
            <span style="font-size:9px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--text3);display:block;padding:10px 2px 7px">フィルター</span>
            <div class="lib-sb-filter-box">
              <div style="padding:8px 10px 6px;border-bottom:1px solid var(--border2)">
                <div class="lib-sb-search"><span style="color:var(--text3)">🔍</span>
                  <input id="drl-si" type="text" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="Search..." value="${esc(L.q)}" oninput="wkDrillQ(this.value)" style="flex:1"></div>
              </div>
              <div class="fs-acc-sec"><div class="fs-acc-hdr" onclick="uniOpen('src','drill')"><span><span>チャンネル・プレイリスト</span> ${BADGE('drl-uni-src-badge')}</span></div></div>
              <div class="fs-acc-sec"><div class="fs-acc-hdr" onclick="uniOpen('tag','drill')"><span><span>タグ</span> ${BADGE('drl-uni-tag-badge')}</span></div></div>
              <div class="fs-acc-sec" style="border-bottom:none"><div class="fs-acc-hdr" onclick="uniOpen('state','drill')"><span><span>その他</span> ${BADGE('drl-uni-state-badge')}</span></div></div>
            </div>
          </div>
          <div style="border-top:1px solid var(--border2);padding:10px 22px 0">
            <button class="wk-bulk-btn" onclick="wkDrillBulk(!${L.bulk})" style="width:100%;justify-content:center">${BULK_IC}<span>一括編集</span></button>
          </div>
          <div style="padding:8px 22px 12px">
            <button onclick="wkDrillResetFilters()" class="tab-bar-btn" style="width:100%;font-family:inherit;font-size:11px;text-align:center;border-radius:20px">フィルターをリセット</button>
          </div>
        </div>
      </div>
    </div>
    <div class="lib-main" id="drlMain">
      <div class="results-header${L.bulk ? ' bulk-transform' : ''}" id="drl-results-header">
        <div class="toolbar-normal">
          <div style="display:flex;align-items:center;gap:6px;flex:1;min-width:0">
            <button class="lib-sb-toggle${L.sb ? ' sb-open' : ''}" onclick="wkDrillSb(!${L.sb})">≡</button>
            <span class="results-count" id="drl-rc" style="white-space:nowrap"></span>
            <div class="wk-seg hdr-lvt" style="margin-left:6px">${SEG(prefs.view)}</div>
            <div class="wk-seg drl-kseg" style="margin-left:6px">${KSEG()}</div>
            <span class="wk-vsep"></span><button class="wk-bulk-btn" onclick="wkDrillBulk(true)">${BULK_IC}<span class="hdr-full">一括編集</span><span class="hdr-short">一括</span></button>
          </div>
          <div style="display:flex;align-items:center;gap:4px">
            ${m && !isCond(m) ? `<button class="bulk-btn drl-tool-btn" onclick="wkDrillOrderMenu()" title="このリストの順を、つかんで並べ替える">⇅<span class="drl-tl"> 並べ替え</span></button>` : ''}
            ${prefs.view === 'table' ? `<button class="bulk-btn org-col-vis-btn org-settings-btn drl-tool-btn" onclick="wkDrillColMenu()" title="表示する列"><svg width="13" height="13" viewBox="0 0 13 13" fill="none" style="vertical-align:-1px;margin-right:3px"><rect x="0" y="1" width="3" height="11" rx="1" fill="currentColor"/><rect x="5" y="1" width="3" height="11" rx="1" fill="currentColor"/><rect x="10" y="1" width="3" height="11" rx="1" fill="currentColor"/></svg><span class="drl-tl">列設定</span></button>` : ''}
            <select onchange="wkDrillSortKey(this.value)" style="font-size:11px;padding:4px 6px;border-radius:8px;border:1.5px solid var(--border);background:var(--surface2);color:var(--text);font-family:inherit;cursor:pointer">
              ${SORTS.filter(x => x[0] !== 'menu' || m).map(([k, l]) => `<option value="${k}"${sortOf() === k ? ' selected' : ''}>${l}</option>`).join('')}
            </select>
            <button class="sort-dir-btn" onclick="wkDrillSortDir()" style="font-size:12px;padding:4px 7px;border-radius:8px;border:1.5px solid var(--border);background:var(--surface2);color:var(--text);cursor:pointer" title="昇降順切替">${ascOf() ? '↑' : '↓'}</button>
          </div>
        </div>
        <div class="bulk-inline${L.bulk ? ' active' : ''}">
          <span class="bulk-inline-count" id="drl-bulk-count">${sel.size}本選択</span>
          <button class="bbt" onclick="wkDrillSelAll(true)">全選択</button>
          <button class="bbt" onclick="wkDrillSelAll(false)">解除</button>
          <button class="bbt bulk-inline-edit${sel.size ? ' has-sel' : ''}" onclick="wkDrillToMenuPick()">リストに入れる</button>
          ${m ? `<button class="bbt bulk-inline-edit${sel.size ? ' has-sel' : ''}" onclick="wkDrillOutOfMenu()">このリストから外す</button>` : ''}
          <button class="bbt bulk-inline-edit${sel.size ? ' has-sel' : ''}" onclick="wkDrillDeleteSel()" title="選んだループを削除（★のブックマークは消しません）">ループを削除</button>
          <button class="bbt bulk-inline-close" onclick="wkDrillBulk(false)">✕</button>
        </div>
      </div>
      <div id="drl-body" class="drl-body"></div>
    </div>`;
    renderMain();
    window.uniSyncBadges?.();
  };
  // 種類の印: ★ はブックマークと同じ金の星・ループは LOOP の札
  const KMARK = d => isStar(d) ? `<span class="drl-k-star">${'★'.repeat(d.star)}</span>` : `<span class="drl-k-loop">${PILL}</span>`;
  function renderMain() {
    const body = document.getElementById('drl-body'); if (!body) return;
    if (DOCK) { if (prefs.view !== 'table') dockClose(); else setTimeout(dockPlace, 0); }
    const arr = shown(), all = scope().filter(kindOk);   // 本数は、いま並べている種類（すべて／★／ループ）の中で数える
    const rc = document.getElementById('drl-rc');
    if (rc) rc.textContent = arr.length === all.length ? `${all.length}本` : `${arr.length} / ${all.length}本`;
    const bc = document.getElementById('drl-bulk-count'); if (bc) bc.textContent = `${sel.size}本選択`;
    document.querySelectorAll('#drillsTab .bulk-inline-edit').forEach(b => b.classList.toggle('has-sel', sel.size > 0));
    if (!arr.length) {
      body.innerHTML = !curMenu() && !all.length ? `<div class="drl-empty"><b>まだ何もありません</b>
          動画パネルでブックマークに ★ を付けるか、⚙ の「残す」の「ループを作る」で区間を残すと、ここに並びます。</div>`
        : curMenu() && !all.length ? `<div class="drl-empty"><b>このリストは空です</b>「すべて」で「一括編集」から選んで「リストに入れる」、またはカードの ⋯ から入れます。</div>`
        : `<div class="org-empty" style="display:block"><div style="font-size:28px;margin-bottom:8px">🔍</div><div>見つかりませんでした</div></div>`;
      return;
    }
    if (prefs.view === 'table') {
      const { order, hide } = colsConf(), vis = order.filter(k => !hide.includes(k));
      const sk = sortOf(), asc = ascOf(), man = manualOn();
      const sortable = { title: 'title', video: 'video', len: 'len', created: 'created', channel: 'channel', playlist: 'playlist' };
      const tn0 = thumbOn();
      // 列幅（v52.993・オーナー「列幅変えれるように」）: 見出しの右端をドラッグ。ライブラリと同じ addResizeHandle を使い、
      // 幅はライブラリの列幅と同じくこの端末だけに覚える（prefs.colW。スマホと PC で画面の幅が違うため）
      const cw = prefs.colW && typeof prefs.colW === 'object' ? prefs.colW : {};
      // 表は列ごとに幅を決める（table-layout:fixed・ライブラリの表と同じ）。決めていない列は既定の幅
      const DEFW = { title: 200, video: 200, range: 100, len: 64, mir: 56, sp: 60, created: 100, channel: 140, playlist: 150 };
      const wOf = k => { const w = Number(cw[k]); return w >= 40 && w <= 800 ? w : DEFW[k] || 100; };
      const ws = k => `width:${wOf(k)}px;overflow:hidden;text-overflow:ellipsis;`;
      const th = (k, l) => `<th class="org-th" data-col="${k}" style="${ws(k)}${sortable[k] ? 'cursor:pointer' : ''}"${sortable[k] ? ` onclick="if(event.target.closest('.rh')||Date.now()-(window._drlResizedAt||0)<400)return;wkDrillSortKey('${sortable[k]}',true)"` : ''}><span>${l}</span>${sortable[k] ? `<span class="org-sort-ind" style="margin-left:3px;font-size:9px;opacity:${sk === sortable[k] ? 1 : .4}">${sk === sortable[k] ? (asc ? '▲' : '▼') : '⇅'}</span>` : ''}</th>`;
      const cell0 = (k, d, v) => k === 'video' ? `<td class="org-td" data-col="video" style="font-size:11px;color:var(--text2)" data-user-text="1">${v ? esc(v.title) : '<span style="color:var(--danger)">元の動画がありません</span>'}</td>`
        : k === 'range' ? `<td class="org-td" data-col="range" style="font-size:11px;white-space:nowrap">${fmt(d.a)}–${fmt(d.b)}</td>`
        : k === 'len' ? `<td class="org-td" data-col="len" style="font-size:11px;white-space:nowrap;text-align:right">${fmt(d.b - d.a)}</td>`
        : k === 'mir' ? `<td class="org-td" data-col="mir" style="font-size:11px">${d.mir ? '<span class="drl-mir-b">⇋</span>' : '—'}</td>`
        : k === 'sp' ? `<td class="org-td" data-col="sp" style="font-size:11px">${isStar(d) ? '—' : '×' + (d.sp || 1)}</td>`
        : k === 'created' ? `<td class="org-td" data-col="created" style="font-size:11px;white-space:nowrap;color:var(--text3)">${d.created ? new Date(d.created).toISOString().slice(0, 10) : '—'}</td>`
        : k === 'channel' || k === 'playlist' ? `<td class="org-td" data-col="${k}" style="font-size:11px;white-space:nowrap" data-user-text="1">${esc((v && (k === 'channel' ? (v.ch || v.channel) : v.pl)) || '—')}</td>` : '';
      const cell = (k, d, v) => cell0(k, d, v).replace('style="', `style="${ws(k)}`);
      const fixedW = (man ? 28 : 0) + (L.bulk ? 40 : 0) + (tn0 ? 76 : 0) + 44;
      const tableW = fixedW + wOf('title') + vis.reduce((n, k) => n + wOf(k), 0);
      body.innerHTML = `<div class="org-table-wrap drl-table-wrap"><table class="org-table" style="table-layout:fixed;width:${tableW}px"><thead><tr>
        ${man ? '<th class="org-th" style="width:28px"></th>' : ''}${L.bulk ? '<th class="org-th" style="width:40px"></th>' : ''}${tn0 ? '<th class="org-th" style="width:76px"></th>' : ''}
        ${th('title', '名前')}${vis.map(k => th(k, colLabel(k))).join('')}<th class="org-th" style="width:44px"></th></tr></thead><tbody>
        ${arr.map(d => { const v = videoOf(d.vid), tn = thumbOf(v);
          return `<tr class="org-tr${DOCK && DOCK.id === d.id ? ' drl-dk-on' : ''}" data-id="${esc(d.id)}"${man ? ` data-cv-sort="drillrows" data-cv-id="${esc(d.id)}"` : ''}>
            ${man ? '<td class="org-td" style="padding:0 2px"><div class="cv-drag-handle" title="つかんで並べ替え"></div></td>' : ''}
            ${L.bulk ? `<td class="org-td" style="padding:6px"><input type="checkbox" ${sel.has(d.id) ? 'checked' : ''} onchange="wkDrillSel('${esc(d.id)}',this.checked)" style="accent-color:var(--accent);width:16px;height:16px"></td>` : ''}
            ${tn0 ? `<td class="org-td" style="padding:6px 8px">${tn ? `<img class="org-thumb" src="${esc(tn)}" onclick="wkDrillOpen('${esc(d.id)}')" onerror="this.style.background='var(--surface3)'">` : ''}</td>` : ''}
            <td class="org-td" data-col="title" onclick="wkDrillOpen('${esc(d.id)}')" style="${ws('title')}cursor:pointer"><div class="org-title-text">${KMARK(d)}<span data-user-text="1">${esc(d.title)}</span></div></td>
            ${vis.map(k => cell(k, d, v)).join('')}
            <td class="org-td"><button class="ca-btn" onclick="wkDrillAct('${esc(d.id)}',this)">⋯</button></td>
          </tr>`; }).join('')}</tbody></table></div>`;
      const tbl = body.querySelector('.org-table');
      // ドラッグ中は表の幅を列幅の合計に合わせ直す（ほかの列が押されて縮まないように）
      const fitTable = () => { tbl.style.width = [...tbl.querySelectorAll('thead th')].reduce((n, x) => n + (parseFloat(x.style.width) || x.offsetWidth), 0) + 'px'; };
      if (window.addResizeHandle) body.querySelectorAll('.org-table th[data-col]').forEach(h => window.addResizeHandle(h, fitTable, () => {
        window._drlResizedAt = Date.now();   // 離した直後のクリックで並べ替えが動かないように
        const w = Math.round(h.offsetWidth), k = h.dataset.col;
        if (!(w >= 40)) return;
        prefs.colW = { ...(prefs.colW && typeof prefs.colW === 'object' ? prefs.colW : {}), [k]: Math.min(800, w) };
        savePrefs(); setTimeout(renderMain, 0);
      }));
      return;
    }
    body.innerHTML = `<div class="card-list">${arr.map(d => { const v = videoOf(d.vid), th = thumbOf(v);
      const E = v && window.wkCardEmb ? window.wkCardEmb(v) : null, K = 'pk-' + d.id;
      return `<div class="card-wrap"><div class="card" id="card-${esc(K)}" data-id="${esc(d.id)}"${E && E.emb ? ` data-emb="${esc(E.emb)}" data-plat="${E.plat}"` : ''}>
        <div class="card-sel-ov ${L.bulk ? 'vis' : ''}"><div class="sel-circle ${sel.has(d.id) ? 'chk' : ''}" onclick="event.stopPropagation();wkDrillSel('${esc(d.id)}',${!sel.has(d.id)})">${sel.has(d.id) ? '✓' : ''}</div></div>
        <div class="card-main"><div class="card-tcol"><div class="card-thumb" id="thumb-${esc(K)}" onclick="${L.bulk ? `wkDrillSel('${esc(d.id)}',${!sel.has(d.id)})` : `wkDrillOpen('${esc(d.id)}')`}">
          ${th ? `<img src="${esc(th)}" onerror="this.style.display='none'">` : ''}
          <div class="play-ov"><div class="play-btn">▶</div></div>
          ${d.mir ? '<span class="drl-mir-badge">⇋ 反転</span>' : ''}
          <div class="dur-badge">${fmt(d.a)}–${fmt(d.b)} · ${fmt(d.b - d.a)}</div></div>
          ${E && E.emb ? `<button class="card-pv-btn" id="pvb-${esc(K)}" onclick="event.stopPropagation();wkDrillPreview('${esc(d.id)}')" title="プレビュー">プレビュー</button>` : ''}</div>
          <div class="card-body"><div class="card-title">${KMARK(d)}<span data-user-text="1">${esc(d.title)}</span></div>
            <div class="drl-card-meta" data-user-text="1">${v ? esc(v.title) : '<span style="color:var(--danger)">元の動画がありません</span>'}</div>
            ${d.sp && d.sp !== 1 ? `<div class="drl-card-meta">×${d.sp}</div>` : ''}</div></div>
        <div class="card-actions">${isStar(d) ? '' : `<button class="ca-btn" onclick="event.stopPropagation();wkDrillEdit('${esc(d.id)}')">区間を直す</button>`}<button class="ca-btn" onclick="event.stopPropagation();wkDrillAct('${esc(d.id)}',this)">⋯</button></div>
      </div></div>`; }).join('')}</div>`;
    window.loadGdriveCardThumbs?.();
  }
  function refreshAll() {
    window.wkLoopsRefresh?.();
    window.wkMemoSumRepaint?.(); window.wkHsNoteSync?.();   // 見出しの★（ほかの端末から届いたときも）
    window.wkOpLoopMark?.();
    if (document.getElementById('drillsTab')?.classList.contains('active')) {
      if (document.getElementById('drl-body')) renderMain(); else window.renderDrills();
    }
    if (document.getElementById('drl-picker-overlay')?.style.display === 'flex') window.wkDrillPicker();
    { const p = document.getElementById('drl-col-menu-panel'); if (p && !document.body.classList.contains('cv-sorting')) p.innerHTML = colMenuHTML(); }
    { const p = document.getElementById('drl-order-menu-panel'); if (p && !document.body.classList.contains('cv-sorting')) p.innerHTML = orderHTML(); }
  }
  window.wkDrillSb = on => { L.sb = !!on; window.renderDrills(); };
  window.wkDrillView = k => { prefs.view = k; savePrefs(); window.renderDrills(); };
  window.wkDrillQ = q => { L.q = q; renderMain(); };
  window.wkDrillSortKey = (k, fromHead) => {
    const master = L.list === 'master';
    if (fromHead && sortOf() === k) { if (master) prefs.masc = !ascOf(); else prefs.casc = !ascOf(); }
    else if (master) prefs.msort = k; else prefs.csort = k;
    savePrefs(); window.renderDrills();
  };
  window.wkDrillSortDir = () => { if (L.list === 'master') prefs.masc = !ascOf(); else prefs.casc = !ascOf(); savePrefs(); window.renderDrills(); };
  window.wkDrillBulk = on => { L.bulk = !!on; if (!on) sel.clear(); window.renderDrills(); };
  window.wkDrillSel = (id, on) => { on ? sel.add(id) : sel.delete(id); renderMain(); };
  window.wkDrillSelAll = on => { if (on) shown().forEach(d => sel.add(d.id)); else sel.clear(); renderMain(); };
  window.wkDrillSelIds = () => shown().map(d => d.id).filter(id => sel.has(id));
  // ── 押したら、いつもの動画パネルで開く（v53.168・オーナー「いろんな画面があると面倒くさい。元々の画面を使えばいい」）──
  // ループ: その区間をくり返した状態で開く。★: その位置から開く（設定で「区間をくり返す」も選べる）。
  // ⏮ ⏭ は、開いたときに並んでいた順で前後の1件へ（vpanel.js の _vpNavHook。パネルを閉じたら外れる）
  let NAV = null;
  function openItem(d) {
    if (!videoOf(d.vid)) { toast('元の動画がライブラリにありません'); return; }
    const loop = !(NAV && seqOn()) && (!isStar(d) || !!prefs.starLoop);   // 順に流している間（⚙ のリピートが「リスト全体」）は、くり返さずに次へ進む
    if (NAV) { NAV.in = false; NAV.pt = null; NAV.at = Date.now(); NAV.seen = window.openVPanelId === d.vid; NAV.done = 0; }
    const same = window.openVPanelId === d.vid && KIT();
    if (same) KIT().seek(d.a); else (window.vpOpenAt || window.openVPanel)?.(d.vid, d.a);
    let n = 0;
    const go = () => { const k = KIT(); if (!k?.loop) return; if (loop) k.loop(d.a, d.b); else k.loopStop?.(); window.wkLoopsRefresh?.(); };
    if (same) return go();
    const iv = setInterval(() => {
      if (++n > 40) { clearInterval(iv); return; }
      if (window.openVPanelId !== d.vid || !KIT()) return;
      clearInterval(iv); setTimeout(() => { if (window.openVPanelId === d.vid) go(); }, 600);
    }, 150);
  }
  // カードの「プレビュー」（v53.169・オーナー「カードビューでは通常リストと同じようにプレビューボタン」）: ライブラリのカードと同じ部品。
  // その区間の頭から流し（v53.170 から音あり）、「開く」で見ていた位置から動画パネル
  window.wkDrillPreview = function (id) {
    const d = item(id); if (!d || !window.wkCardPreview) return;
    window.wkCardPreview('pk-' + id, { vid: d.vid, start: d.a, go: t => { navEnd(); (window.vpOpenAt || window.openVPanel)?.(d.vid, t >= 1 ? t : d.a); } });
  };
  window.wkDrillOpen = function (id) {
    const d = item(id); if (!d) return;
    // テーブル表示では、右に小さな再生の段を出す（一覧は見えたまま）
    if (prefs.view === 'table' && tabOn() && document.getElementById('drl-body')) return dockOpen(d);
    const ids = shown().map(x => x.id), i = ids.indexOf(id);
    navStart(i >= 0 ? ids : [id], Math.max(0, i));
  };
  // ── 動画パネルの上の「Picks の帯」と連続再生（v53.176）──
  // 帯: Picks から開いた間、題名の上に いま見ているループ／★ の名前・区間・何件目か を出す（オーナー「ループ名・★のブックマーク名がどこにも表示されない」）。
  // 順に流すしくみは下（seqOn）。v53.176〜178 の Picks 専用の「連続再生」ボタンは v53.179 で無くした。
  //   区間の終わりに自然に着いたら次へ。手で区間の外へ動かした・止めた ときは進めない（帯の ⏭ で進む）。最後まで行ったら止まる。
  // 状態は画面の中だけ（NAV）。動画・ループ・リストには何も書かない。パネルを閉じる・ほかの動画を開くと消える。
  // 順に流す（v53.179・オーナー決定「専用ボタンは無くして、⚙ のリピートを『リスト全体』にすると順に流れる」）:
  // Picks 専用の「連続再生」ボタンは無い。⚙ の「再生」のリピートが「リスト全体」の間、区間の終わりで次の区間へ進む。
  // ループは決めた回数（×1〜×5）くり返してから次へ・★ は区間を1回流して次へ。最後まで行ったら最初へ戻る（リスト全体のリピート）。
  // リピートがオフ・1本のときは今までどおり（ループはその区間をくり返す・★ はその位置から再生）。
  const seqOn = () => KIT()?.repeat?.() === 'list';
  let navTimer = null;
  function navStart(ids, i) {
    if (DOCK) dockClose();
    NAV = { ids, i, in: false, pt: null, at: Date.now(), seq: seqOn() };
    window._vpNavHook = navHook;
    const d = item(ids[i]); if (!d) { navEnd(); return; }
    openItem(d);
    if (!navTimer) navTimer = setInterval(navTick, 250);
    navBar();
  }
  function navEnd() { NAV = null; window._vpNavHook = null; clearInterval(navTimer); navTimer = null; document.getElementById('drl-vpbar')?.remove(); document.getElementById('vpanel-title-area')?.classList.remove('drl-has-bar'); }
  function navStep(dir, auto) {
    if (!NAV) return false;
    for (let step = 1; step < NAV.ids.length + 1; step++) {
      const j = NAV.i + dir * step;
      const jj = ((j % NAV.ids.length) + NAV.ids.length) % NAV.ids.length, d = item(NAV.ids[jj]);
      if (NAV.ids.length < 2) return false;
      if (d && videoOf(d.vid)) { NAV.i = jj; openItem(d); navBar(); return true; }
    }
    return false;
  }
  function navTick() {
    if (!NAV) return navEnd();
    const d = item(NAV.ids[NAV.i]);
    if (!d || window.openVPanelId !== d.vid) { if (NAV.seen || Date.now() - NAV.at > 4000) navEnd(); return; }   // 開いた後で閉じた・ほかの動画にした → 終わり
    NAV.seen = true; navBar();
    const on = seqOn();
    if (on !== NAV.seq) {   // ⚙ のリピートを切り替えた
      NAV.seq = on; NAV.in = false; NAV.done = 0;
      if (on) { KIT()?.loopStop?.(); window.wkLoopsRefresh?.(); }   // 順に流すので、いまのくり返しは止める（再生位置は動かさない）
      navBar();
    }
    if (!NAV.seq || KIT()?.loopState?.().on) return;   // 動画パネルの ↻ を自分で入れている間は、そちらに任せる
    const t = KIT()?.now?.(); if (t == null) return;
    const dur = KIT().duration?.(d.vid) || 0, end = dur > 0 && d.b > dur - 0.8 ? dur - 0.8 : d.b - 0.15;
    if (!NAV.in) { if (t >= d.a - 1 && t < end - 0.3) { NAV.in = true; NAV.pt = t; } return; }
    const adv = t - (NAV.pt ?? t); NAV.pt = t;
    if (t >= end && adv >= 0 && adv < 3) {
      // 各区間を決めた回数だけ流してから次へ（v53.177・オーナー決定 B「回数を選べるように」）
      if ((NAV.done || 0) + 1 < (isStar(d) ? 1 : seqRep()) || NAV.ids.length < 2) { NAV.done = (NAV.done || 0) + 1; NAV.in = false; NAV.pt = null; KIT().seek(d.a); navBar(); }
      else navStep(1, true);
    }
    else if (t < d.a - 2 || t > d.b + 3) NAV.in = false;   // 手で外へ動かした: 戻ってくるまで待つ
  }
  function navBar() {
    const area = document.getElementById('vpanel-title-area'), d = NAV && item(NAV.ids[NAV.i]);
    let el = document.getElementById('drl-vpbar');
    if (!area || !d || window.openVPanelId !== d.vid) { el?.remove(); return; }
    if (NAV.editing && el && el.parentElement === area) return;   // 名前を打っている間は描き直さない
    const many = NAV.ids.length > 1;
    const vt = videoOf(d.vid)?.title || '';
    const sig = [d.id, d.title, d.a, d.b, d.star || 0, NAV.i, NAV.ids.length, NAV.seq, seqRep(), NAV.done || 0, vt].join('|');
    if (el && el.parentElement === area && el.dataset.sig === sig) return;
    if (!el) { el = document.createElement('div'); el.id = 'drl-vpbar'; }
    el.dataset.sig = sig;
    // 並びは見本 mock-picks-bar.html の A（オーナー決定）: 名前の後ろに動画名を薄く小さく。下の題名は隠す（同じ名前なら1回だけ）
    el.innerHTML = `<span class="drl-vb-k ${isStar(d) ? 'star' : 'loop'}">${isStar(d) ? '★'.repeat(d.star) : '↻'}</span>
      <span class="drl-vb-names"><span class="drl-vb-nm${isStar(d) ? '' : ' ed'}" data-user-text="1"${isStar(d) ? '' : ' onclick="wkDrillBarRename()" title="押して名前を変える"'}>${esc(d.title)}</span>${vt && vt !== d.title ? `<span class="drl-vb-vt" data-user-text="1">${esc(vt)}</span>` : ''}</span>
      <span class="drl-vb-r">${fmt(d.a)}–${fmt(d.b)}</span>
      ${many ? `<span class="drl-vb-n">${NAV.i + 1}/${NAV.ids.length}</span><button onclick="wkDrillNavGo(-1)" title="前の区間">⏮</button><button onclick="wkDrillNavGo(1)" title="次の区間">⏭</button>` : ''}
      ${NAV.seq ? `<span class="drl-vb-seqon" title="⚙ のリピートが「リスト全体」なので、区間の終わりで次の区間へ進みます">🔁 順に再生中</span>${isStar(d) ? '' : `<button class="drl-vb-rep" onclick="wkDrillSeqRep()" title="ループを何回くり返してから次へ進むか（押すたびに 1→2→3→5 回）">×${seqRep()}${seqRep() > 1 ? `<small> ${(NAV.done || 0) + 1}/${seqRep()}</small>` : ''}</button>`}` : ''}
      <button onclick="wkDrillNavEnd()" title="この帯を消す（ふつうの再生に戻る）">✕</button>`;
    area.classList.add('drl-has-bar');
    if (el.parentElement !== area || area.firstChild !== el) area.insertBefore(el, area.firstChild);
  }
  // 帯の名前を押して、その場でループの名前を変える（v53.178・オーナー「ループの名前は再生中でも編集できるようにしたい」）。
  // 再生は止めない。書くのは名前だけ（wkDrillRename と同じ1件）。空・同じ名前・Esc では書かない。★ のブックマークの名前はここでは変えない（動画のデータなので動画パネルのブックマークで）
  window.wkDrillBarRename = function () {
    const d = NAV && item(NAV.ids[NAV.i]), sp = document.querySelector('#drl-vpbar .drl-vb-names'); if (!d || isStar(d) || !sp || NAV.editing) return;
    NAV.editing = true;
    const inp = document.createElement('input'); inp.className = 'drl-vb-inp'; inp.value = d.title; inp.maxLength = 120; inp.setAttribute('data-user-text', '1');
    sp.replaceWith(inp); inp.focus(); inp.select();
    let done = false;
    const end = save => { if (done) return; done = true; const t = inp.value.trim(), cur = drill(d.id);
      if (save && cur && t && t !== cur.title) put('items', { ...cur, title: t.slice(0, 120) });
      if (NAV) NAV.editing = false; const el = document.getElementById('drl-vpbar'); if (el) el.dataset.sig = ''; navBar(); window.wkLoopsRefresh?.(); };
    inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.isComposing || e.keyCode === 229) return; if (e.key === 'Enter') { e.preventDefault(); end(true); } else if (e.key === 'Escape') { e.preventDefault(); end(false); } });
    ['keyup', 'keypress', 'click', 'pointerdown'].forEach(ev => inp.addEventListener(ev, e => e.stopPropagation()));
    inp.addEventListener('blur', () => end(true));
  };
  const REPS = [1, 2, 3, 5];
  const seqRep = () => REPS.includes(prefs.seqRep) ? prefs.seqRep : 1;   // この端末だけ（wk_drillPrefs.seqRep）
  window.wkDrillSeqRep = () => { prefs.seqRep = REPS[(REPS.indexOf(seqRep()) + 1) % REPS.length]; savePrefs(); navBar(); };
  window.wkDrillNavGo = dir => { navStep(dir, false); };
  window.wkDrillNavEnd = () => navEnd();
  window.wkDrillNavState = () => NAV ? { id: NAV.ids[NAV.i], i: NAV.i, n: NAV.ids.length, seq: seqOn() } : null;
  // ── テーブル表示の「再生の段」（v53.169・オーナー「リストビューではマインドマップでつくったプレビューを右に」）──
  // 行を押すと、一覧は見えたまま右（狭い画面は下）に動画が出る。下にその動画のブックマークとループ（読むだけ・書かない）。
  // ループの行は区間をくり返す・★は設定どおり。別の行で替わる・同じ行でもう一度押すと閉じる。
  function destroyPlayer() {
    try { P.yt?.destroy(); } catch (e) {}
    try { P.video?.pause(); P.video?.removeAttribute('src'); P.video?.load(); } catch (e) {}
    Object.assign(P, { kind: null, vid: null, yt: null, ytReady: false, video: null });
  }
  const pnow = () => { try { if (P.kind === 'yt' && P.ytReady) return P.yt.getCurrentTime(); if (P.kind === 'gd' && P.video && P.video.readyState > 0) return P.video.currentTime; } catch (e) {} return null; };
  const pseek = t => { try { if (P.kind === 'yt' && P.ytReady) { P.yt.seekTo(t, true); P.yt.playVideo(); } if (P.kind === 'gd' && P.video) { P.video.currentTime = t; P.video.play().catch(() => {}); } } catch (e) {} };
  const pbox = () => document.getElementById('drl-dk-player');
  function withYtApi(fn) {
    if (window.YT && window.YT.Player) return fn();
    if (!document.getElementById('yt-iframe-api-script')) {
      const tag = document.createElement('script'); tag.id = 'yt-iframe-api-script'; tag.src = 'https://www.youtube.com/iframe_api'; tag.async = true;
      document.head.appendChild(tag);
    }
    let n = 0; const iv = setInterval(() => { if (window.YT && window.YT.Player) { clearInterval(iv); fn(); } else if (++n > 75) { clearInterval(iv); const b = pbox(); if (b) b.innerHTML = '<div class="drl-dk-msg">YouTube を読み込めませんでした</div>'; } }, 200);
  }
  function mountPlayer(d) {
    const v = videoOf(d.vid), b = pbox(); if (!b) return;
    if (P.vid === d.vid && ((P.kind === 'yt' && P.ytReady) || (P.kind === 'gd' && P.video))) { pseek(d.a); return; }   // 同じ動画ならその位置へ移るだけ
    destroyPlayer(); P.vid = d.vid;
    const ytId = v ? window._wkVYtId?.(v) : '';
    if (ytId) {
      P.kind = 'yt'; b.innerHTML = '<div id="drl-dk-yt"></div>';
      const vid = d.vid, a = d.a;
      withYtApi(() => {
        if (!DOCK || P.vid !== vid || !document.getElementById('drl-dk-yt')) return;
        P.yt = new window.YT.Player('drl-dk-yt', { videoId: ytId, width: '100%', height: '100%',
          playerVars: { start: Math.floor(a), autoplay: 1, playsinline: 1, rel: 0, modestbranding: 1 },
          events: { onReady: e => { P.ytReady = true; try { const c = DOCK; if (c) e.target.seekTo(c.a, true); e.target.playVideo(); } catch (er) {} } } });
      });
      return;
    }
    if (v && v.pt === 'gdrive') {
      P.kind = 'gd'; const fileId = String(v.id).replace(/^gd-/, ''), token = window.getDriveTokenIfAvailable?.();
      if (!token) {
        b.innerHTML = '<div class="drl-dk-auth"></div>';
        if (window._showGDriveAuthUI) window._showGDriveAuthUI(b.querySelector('.drl-dk-auth'), fileId, () => { if (DOCK && P.vid === d.vid) { P.vid = null; mountPlayer(DOCK); dockSubLoad(DOCK.vid); } });
        else b.innerHTML = '<div class="drl-dk-msg">Googleにログインしてください</div>';
        return;
      }
      const el = document.createElement('video');
      el.src = `/api/drive?fileId=${encodeURIComponent(fileId)}&token=${encodeURIComponent(token)}#t=${Math.floor(d.a)}`;
      el.autoplay = true; el.controls = true; el.setAttribute('playsinline', ''); el.setAttribute('webkit-playsinline', '');
      el.addEventListener('loadedmetadata', () => { const c = DOCK; if (c && Math.abs(el.currentTime - c.a) > 1.5) el.currentTime = c.a; });
      b.innerHTML = ''; b.appendChild(el); P.video = el; el.play().catch(() => {});
      return;
    }
    P.kind = 'none';
    b.innerHTML = `<div class="drl-dk-msg">${v ? 'この動画はここでは再生できません。' : '元の動画がライブラリにありません。'}</div>`;
  }
  function dockEl() {
    let el = document.getElementById('drl-dock');
    if (!el) {
      el = document.createElement('div'); el.id = 'drl-dock';
      el.innerHTML = `<div class="drl-dk-hd"><span class="drl-dk-ttl" id="drl-dk-ttl" data-user-text="1"></span>
        <button id="drl-dk-vp" title="いつもの動画パネルで開く（見ていた位置から）">⛶ <span>動画パネルで開く</span></button><button id="drl-dk-x" title="閉じる">✕</button></div>
        <div class="drl-dk-video"><div id="drl-dk-player"></div><span id="drl-dk-sub" data-user-text="1"></span></div><div class="drl-dk-tools" id="drl-dk-tools"></div><div class="mm-dlist drl-dk-list" id="drl-dk-list"></div>`;
      el.insertAdjacentHTML('afterbegin', '<div class="drl-dk-grip" title="ドラッグで大きさを変える"></div>');
      document.body.appendChild(el);
      dockGrip(el);
      el.querySelector('#drl-dk-tools').addEventListener('click', e => { const b = e.target.closest('[data-dk]'); if (b) dockTool(b.dataset.dk, b.dataset.rate); });
      el.querySelector('#drl-dk-x').onclick = () => dockClose();
      el.querySelector('#drl-dk-vp').onclick = () => { const c = DOCK; if (!c) return; const t = pnow(); dockClose(); navEnd(); (window.vpOpenAt || window.openVPanel)?.(c.vid, t != null && t >= 1 ? t : c.a); };
      el.querySelector('#drl-dk-list').addEventListener('click', e => {
        const c = DOCK; if (!c) return;
        const tb = e.target.closest('[data-t]'), lb = e.target.closest('[data-la]');
        if (lb) { const a = Number(lb.dataset.la), b = Number(lb.dataset.lb);
          if (c.loop && Math.abs(c.a - a) < 0.6 && Math.abs(c.b - b) < 0.6) c.loop = false; else { c.a = a; c.b = b; c.loop = true; pseek(a); }
          dockList(true); }
        else if (tb) { c.loop = false; pseek(Number(tb.dataset.t)); dockList(true); }
      });
    }
    return el;
  }
  // 段の置き場所: Picks の表は #drl-body、ライブラリの表（v53.170）は #libMain、Notes のテーマの解説ノート（v53.313）は #notesContent
  const dockHost = () => document.getElementById(DOCK && DOCK.note ? 'notesContent' : DOCK && DOCK.lib ? 'libMain' : 'drl-body');
  const libTableOn = () => { const w = document.getElementById('org-table-wrap'); return !!w && w.offsetParent !== null && window._libViewMode === 'org'; };
  const noteOn = () => { const el = document.getElementById('drl-dock');
    return !!document.getElementById('notesTab')?.classList.contains('active') && !!document.querySelector('#notesContent .op-theme') && !!el && el.isConnected; };
  const dockAlive = c => c.note ? noteOn() : c.lib ? libTableOn() : (tabOn() && prefs.view === 'table');
  function dockPlace() {
    const el = document.getElementById('drl-dock'), body = dockHost(); if (!el || !body) return;
    const k = window.wkZoomK?.() || 1;
    const nav = document.getElementById('mnav-drills')?.parentElement, navH = nav && nav.offsetParent ? nav.getBoundingClientRect().height / k : 0;
    const place = DOCK && DOCK.note ? DOCK.place : 'side';
    el.classList.toggle('inl', place === 'inline'); el.classList.toggle('flt', place === 'float');
    if (place !== 'side') {   // ノートの中に開く（B）・右下に小さく浮かせる（C）は、ノートの幅を空けない
      body.classList.remove('drl-docked', 'drl-docked-side'); el.classList.remove('side');
      ['top', 'bottom', 'left', 'right', 'width', 'height'].forEach(x => el.style[x] = '');
      if (place === 'float') {   // C: 画面からはみ出さないように、見える所の大きさから幅を決める（表示の大きさ zoom も割り戻す）
        const vv = window.visualViewport, vw = (vv ? vv.width : innerWidth) / k, vh = (vv ? vv.height : innerHeight) / k;
        const top = Math.max(0, body.getBoundingClientRect().top / k), m = 12, hd = 40;
        const availH = Math.max(120, vh - navH - top - m * 2);
        let w = Math.min(360, vw - m * 2);
        if (w * 9 / 16 + hd > availH) w = Math.max(160, (availH - hd) * 16 / 9);
        el.style.width = Math.round(w) + 'px'; el.style.right = m + 'px'; el.style.bottom = (navH + m) + 'px';
      }
      return;
    }
    const side = window.matchMedia('(min-width:900px)').matches;
    el.classList.toggle('side', side);
    if (side) { el.style.top = Math.max(0, body.getBoundingClientRect().top / k) + 'px'; el.style.bottom = '0px'; }
    else { el.style.top = ''; el.style.bottom = navH + 'px'; }
    body.classList.add('drl-docked'); body.classList.toggle('drl-docked-side', side);
  }
  function dockList(force) {
    const box = document.getElementById('drl-dk-list'), c = DOCK; if (!box || !c) return;
    const v = videoOf(c.vid), t = pnow() || 0;
    const bms = v ? (v.bookmarks || []).map((b, i) => ({ t: toSec(b.time), label: String(b.label || ''), star: starN(b), i })).sort((x, y) => x.t - y.t || x.i - y.i) : [];
    const loops = vidLoops(c.vid);
    let cur = null; bms.forEach(b => { if (b.t <= t + 0.25) cur = b; });
    const sig = JSON.stringify([bms.map(b => [b.t, b.label, b.star]), loops.map(d => [d.a, d.b, d.title]), cur ? cur.i : null, c.loop, c.a, c.b]);
    if (!force && sig === dockSig) return; dockSig = sig;
    const top = box.scrollTop;
    const rows = bms.map(b => `<div class="vp-bm-rowwrap mm-dbm${cur && cur.i === b.i ? ' now' : ''}"><div class="vp-bm-line"><button class="vp-bm-tbtn drl-dk-t" data-t="${b.t}" title="ここから再生">${fmt(b.t)}</button><span class="vp-bm-ttl" data-user-text="1">${esc(b.label) || '<i class="mm-dnone">名前なし</i>'}</span>${b.star ? `<span class="mm-dstar">${'★'.repeat(b.star)}</span>` : ''}</div></div>`).join('');
    const lp = loops.map(d => { const on = c.loop && Math.abs(c.a - d.a) < 0.6 && Math.abs(c.b - d.b) < 0.6;
      return `<div class="vp-loop-row"><button class="vp-loop-t${on ? ' on' : ''}" data-la="${d.a}" data-lb="${d.b}" title="${on ? 'ループを止める' : 'この区間をくり返し再生'}">${fmt(d.a)}–${fmt(d.b)}</button><span class="vp-loop-nm"><b data-user-text="1">${esc(d.title)}</b><small>${fmt(d.b - d.a)}</small></span></div>`; }).join('');
    box.innerHTML = `<div class="mm-dsec"><div class="mm-dhd"><span class="mm-dlbl">🔖 ブックマーク</span><span class="mm-dn">${bms.length}件</span></div>${rows || '<div class="mm-dempty">ブックマークはまだありません</div>'}</div>
      <div class="mm-dsec"><div class="mm-dhd"><span class="mm-dlbl mm-dlbl-lp">↻ ループ</span><span class="mm-dn">${loops.length}本${c.loop ? ` <span class="mm-dcur">↻ ${fmt(c.a)}–${fmt(c.b)}</span>` : ''}</span></div>${lp || '<div class="mm-dempty">この動画のループはまだありません。</div>'}</div>`;
    box.scrollTop = top;
  }
  // ── 再生の段の操作（v53.192・オーナー決定 2B「速度・リピート・ブックマーク・ループを作る」）──
  // 見た目は動画パネルのショートカット（.vp-sc-btn）・速度は ⚙ の速度（.vp-rate-chip）と同じ部品。
  // 速度・リピートは画面の中だけ（動画・ループには書かない）。ブックマークは v.bookmarks に1件足すだけ（マインドマップの段の「＋ 今の位置」と同じ）。
  // ループを作るは2回押し（1回目＝始まり・2回目＝終わり。動画パネルの2回押しと同じく始まりは押した2秒前・名前はトラック名）で、ループの保存に1件足すだけ。
  const DK_IC = {
    rep: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>',
    bm: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12v18l-6-4-6 4z"/></svg>',
  };
  const DK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];
  const dkRateLbl = r => (r === 1 ? '1' : String(r)) + '×';
  const DK = { rate: 1, rep: false, tap: null, spd: false };   // 画面の中だけ
  // 字幕・反転・スキップ（v53.322・オーナー「このプレビューのプレーヤーで通常のvパネルと同じ機能を…字幕とか反転とか」・決定 字幕・反転・スキップの3つ・反転で再生バーが逆になるのはそのままでよい）。
  // 字幕は動画パネルと同じ所から同じ整形で読む（_vpDrillKit.subCues・読むだけ）。反転は動画の枠（#drl-dk-player）だけ左右を返し、字幕はその外に重ねる＝鏡文字にしない。
  // 字幕のオン／オフと反転はこの端末だけ（localStorage wk_drlDockView）。どの字幕を出しているかは画面の中だけ。動画・ループには何も書かない
  const DKV = 'wk_drlDockView';
  const dkView = () => { try { return JSON.parse(localStorage.getItem(DKV) || '{}') || {}; } catch (e) { return {}; } };
  const dkViewSet = (k, v) => { const z = dkView(); z[k] = v; try { localStorage.setItem(DKV, JSON.stringify(z)); } catch (e) {} };
  const SUB = { vid: null, tracks: [], idx: 0, why: '', loading: false, req: 0 };
  const DK_SKIPS = [-60, -30, -10, -3, -1, 1, 3, 10, 30, 60];
  const skLbl = n => { const a = Math.abs(n), t = a >= 60 ? (a / 60) + 'm' : a + 's'; return n < 0 ? '◀' + t : t + '▶'; };
  async function dockSubLoad(vid) {
    const req = ++SUB.req; SUB.vid = vid; SUB.tracks = []; SUB.idx = 0; SUB.why = ''; SUB.loading = true; dockTools(); dockSubDraw(null);
    let r = null; try { r = await window._vpDrillKit?.subCues?.(videoOf(vid)); } catch (e) { r = null; }
    if (req !== SUB.req) return;
    SUB.loading = false; SUB.tracks = (r && r.tracks) || []; SUB.idx = Math.max(0, Math.min(SUB.tracks.length - 1, (r && r.pick) || 0)); SUB.why = (r && r.why) || (r ? '' : 'fetch');
    dockTools(); dockSubDraw(pnow());
  }
  function dockSubDraw(t) {
    const el = document.getElementById('drl-dk-sub'); if (!el) return;
    const tr = dkView().sub && SUB.tracks[SUB.idx];
    const cue = tr && t != null ? tr.cues.find(c => t >= c.start && t < c.end) : null;
    const txt = cue ? cue.text : '';
    if (el.dataset.t !== txt) { el.dataset.t = txt; el.textContent = txt; }
    el.style.display = txt ? '' : 'none';
  }
  function dockMirror() { const b = pbox(); if (b) b.classList.toggle('drl-mir', !!dkView().mir); }
  function dockTools() {
    const box = document.getElementById('drl-dk-tools'); if (!box) return;
    const c = DOCK;
    const tapOn = !!(DK.tap && c && DK.tap.vid === c.vid);
    box.innerHTML = `<div class="drl-dk-trow">
        <button type="button" data-dk="spd" class="vp-sc-btn drl-dk-spd${DK.spd || DK.rate !== 1 ? ' on' : ''}" title="速度">${dkRateLbl(DK.rate)}</button>
        <button type="button" data-dk="rep" class="vp-sc-btn${DK.rep ? ' on' : ''}" title="リピート（最後まで行ったら頭から）">${DK_IC.rep}</button>
        <button type="button" data-dk="bm" class="vp-sc-btn" title="今の位置でブックマーク">${DK_IC.bm}</button>
        <button type="button" data-dk="loop" class="vp-sc-btn drl-dk-loopbtn${tapOn ? ' on' : ''}" title="${tapOn ? '終わりで押すとループに保存' : 'ループを作る（始まりで1回・終わりでもう1回）'}"><span class="drl-pill">LOOP</span></button>
        <button type="button" data-dk="mir" class="vp-sc-btn${dkView().mir ? ' on' : ''}" title="反転（左右を入れ替える）">⇋</button>
        <button type="button" data-dk="sub" class="vp-sc-btn drl-dk-subbtn${dkView().sub && SUB.tracks.length ? ' on' : ''}" title="${subTitle()}">${subLbl()}</button>
        ${tapOn ? `<span class="drl-dk-tapmsg">${fmt(DK.tap.t)} から · 終わりでもう一度 LOOP</span>` : ''}
      </div><div class="drl-dk-skips">${DK_SKIPS.map(n => `<button type="button" data-dk="skip" data-rate="${n}" class="drl-dk-sk">${skLbl(n)}</button>`).join('')}</div>${DK.spd ? `<div class="vpd-speed drl-dk-rates">${DK_RATES.map(r => `<button type="button" class="vp-rate-chip${Math.abs(r - DK.rate) < 0.001 ? ' on' : ''}" data-dk="rate" data-rate="${r}">${dkRateLbl(r)}</button>`).join('')}</div>` : ''}`;
  }
  // 字幕のボタン: 押すたびに オフ → 1つ目 → 2つ目 → … → オフ（字幕が1つならオン／オフ）
  function subLbl() {
    if (SUB.loading) return '字幕…';
    if (!SUB.tracks.length) return '字幕なし';
    if (!dkView().sub) return '字幕';
    return SUB.tracks.length > 1 ? '字幕 ' + esc(String(SUB.tracks[SUB.idx].label || (SUB.idx + 1))) : '字幕';
  }
  function subTitle() {
    if (SUB.loading) return '字幕を読んでいます';
    if (!SUB.tracks.length) return SUB.why === 'auth' ? '字幕を読むには Google ドライブの認証が要ります' : 'この動画の字幕はありません';
    return dkView().sub ? '字幕を切り替える／消す' : '字幕を出す';
  }
  function dockRate() { try { if (P.kind === 'yt' && P.ytReady) P.yt.setPlaybackRate(DK.rate); if (P.kind === 'gd' && P.video) P.video.playbackRate = DK.rate; } catch (e) {} }
  function dockTool(k, rate) {
    const c = DOCK; if (!c) return;
    if (k === 'spd') DK.spd = !DK.spd;
    else if (k === 'rate') { DK.rate = Number(rate) || 1; DK.spd = false; dockRate(); }
    else if (k === 'rep') DK.rep = !DK.rep;
    else if (k === 'mir') { dkViewSet('mir', !dkView().mir); dockMirror(); }
    else if (k === 'skip') { const t = pnow(); if (t == null) { toast('動画を再生してから押してください'); return; } pseek(Math.max(0, t + Number(rate))); }
    else if (k === 'sub') {
      if (!SUB.tracks.length) { if (!SUB.loading) toast(subTitle()); return; }
      const on = !!dkView().sub;
      if (!on) { dkViewSet('sub', true); }
      else if (SUB.idx < SUB.tracks.length - 1) SUB.idx++;
      else { SUB.idx = 0; dkViewSet('sub', false); }
      dockSubDraw(pnow());
    }
    else if (k === 'bm') {
      const v = videoOf(c.vid), t = pnow();
      if (!v) return; if (t == null) { toast('動画を再生してから押してください'); return; }
      if (!Array.isArray(v.bookmarks)) v.bookmarks = [];
      const tt = Math.max(0, Math.floor(t * 10) / 10);
      v.bookmarks.push({ time: tt, endTime: null, label: '', note: '' }); v.bookmarks.sort((x, y) => toSec(x.time) - toSec(y.time));
      window.debounceSave?.();
      toast(`🔖 ${fmt(tt)} にブックマークを追加しました`); dockList(true);
    } else if (k === 'loop') {
      const t = pnow();
      if (t == null) { toast('動画を再生してから押してください'); return; }
      if (!(DK.tap && DK.tap.vid === c.vid)) DK.tap = { vid: c.vid, t };
      else {
        const a = Math.max(0, DK.tap.t - 2), b = Math.max(t, a + 3), vid = c.vid; DK.tap = null;
        const d = { id: newId('dr'), created: Date.now(), log: [], n: 0, vid, title: trackName(vid, a).slice(0, 120), a: Math.round(a * 10) / 10, b: Math.round(b * 10) / 10, mir: false, sp: 1 };
        put('items', d);
        toast(`ループに保存しました（${fmt(d.a)}–${fmt(d.b)}）`); dockList(true);
      }
    }
    dockTools();
  }
  // 端のつまみで大きさを変える（v53.192・オーナー決定 1A）。PC（右に出る）は左の縁で幅・狭い画面（下に出る）は上の縁で高さ。
  // マインドマップの再生の段のつまみと同じ作り。決めた大きさはこの端末だけ（localStorage wk_drlDock）
  const DKSZ = 'wk_drlDock';
  const dkSize = () => { try { return JSON.parse(localStorage.getItem(DKSZ) || '{}') || {}; } catch (e) { return {}; } };
  const dkLim = () => { const k = window.wkZoomK?.() || 1, vw = innerWidth / k, vh = innerHeight / k;
    return { wMin: 300, wMax: Math.max(300, Math.min(1100, vw * 0.8)), hMin: 180, hMax: Math.max(180, vh * 0.85) }; };
  function dockSizeApply() {
    const z = dkSize(), L = dkLim(), r = document.documentElement.style;
    if (z.w) r.setProperty('--drl-dk-w', Math.min(L.wMax, Math.max(L.wMin, z.w)) + 'px'); else r.removeProperty('--drl-dk-w');
    if (z.h) r.setProperty('--drl-dk-h', Math.min(L.hMax, Math.max(L.hMin, z.h)) + 'px'); else r.removeProperty('--drl-dk-h');
  }
  function dockGrip(el) {
    const g = el.querySelector('.drl-dk-grip');
    g.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      const k = window.wkZoomK?.() || 1, side = el.classList.contains('side'), L = dkLim();
      const s0 = side ? e.clientX : e.clientY, v0 = (side ? el.offsetWidth : el.offsetHeight); let v = v0;
      el.classList.add('drl-resizing');
      const mv = ev => { const dlt = ((side ? ev.clientX : ev.clientY) - s0) / k;   // 左（下に出るときは上）へ動かすと大きくなる
        v = Math.round(side ? Math.min(L.wMax, Math.max(L.wMin, v0 - dlt)) : Math.min(L.hMax, Math.max(L.hMin, v0 - dlt)));
        document.documentElement.style.setProperty(side ? '--drl-dk-w' : '--drl-dk-h', v + 'px'); };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
        el.classList.remove('drl-resizing');
        if (v !== v0) { const z = dkSize(); z[side ? 'w' : 'h'] = v; try { localStorage.setItem(DKSZ, JSON.stringify(z)); } catch (er) {} } };
      addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    });
  }
  dockSizeApply();
  window.addEventListener('resize', dockSizeApply);
  function dockOpen(d) {
    if (DOCK && DOCK.id === d.id) return dockClose();
    if (!videoOf(d.vid)) { toast('元の動画がライブラリにありません'); return; }
    if (window.openVPanelId) window.closeVPanel?.();
    window.wkCardPreviewStop?.();
    const kind = x => x.note ? 'note' : x.lib ? 'lib' : 'pick';
    if (DOCK && (kind(DOCK) !== kind(d) || DOCK.place !== (d.note ? d.place : 'side'))) dockClose();
    DOCK = { id: d.id, vid: d.vid, a: d.a, b: d.b, loop: d.note ? !!d.loop : d.lib ? false : (!isStar(d) || !!prefs.starLoop), title: d.title, lib: !!d.lib, note: !!d.note, place: d.note ? d.place : 'side' };
    const el = dockEl(); el.classList.add('open');
    // B（札の下に開く）: 押した札の段のすぐ後ろへ移す。動画の枠は動かすと読み直しになるので、場所が変わったら作り直す
    const want = d.note && d.place === 'inline' && d.anchor ? (d.anchor.closest('.op-chips,.op-ngl,.op-tblw,.op-who') || d.anchor) : null;
    if (want ? el.previousElementSibling !== want : el.parentNode !== document.body) {
      destroyPlayer(); const b0 = pbox(); if (b0) b0.innerHTML = '';
      if (want) want.after(el); else document.body.appendChild(el);
    }
    document.getElementById('drl-dk-ttl').textContent = (isStar(d) ? '★'.repeat(d.star) + ' ' : '') + d.title;
    if (DK.tap && DK.tap.vid !== d.vid) DK.tap = null;
    dockPlace(); mountPlayer(d); dockMirror(); if (SUB.vid !== d.vid) dockSubLoad(d.vid); dockList(true); dockTools(); markRow();
    if (!dockTimer) dockTimer = setInterval(() => {
      const c = DOCK; if (!c) return;
      if (!dockAlive(c) || window.openVPanelId) return dockClose();
      if (c.lib) markRow();   // ライブラリの表は描き直しで印が消えるので付け直す
      const t = pnow();
      if (t != null && c.loop && (t >= c.b || t < c.a - 1.5)) pseek(c.a);
      else if (DK.rep && !c.loop && dockEnded()) pseek(Number.isFinite(c.a) ? c.a : 0);   // リピート: 最後まで行ったら頭から
      if (t != null && DK.rate !== 1 && dockRateNow() !== DK.rate) dockRate();          // 新しく作ったプレーヤーにも速度を当てる
      dockSubDraw(t);
      dockList(false);
    }, 250);
  }
  function dockEnded() { try { if (P.kind === 'yt' && P.ytReady) return P.yt.getPlayerState() === 0; if (P.kind === 'gd' && P.video) return P.video.ended; } catch (e) {} return false; }
  function dockRateNow() { try { if (P.kind === 'yt' && P.ytReady) return P.yt.getPlaybackRate(); if (P.kind === 'gd' && P.video) return P.video.playbackRate; } catch (e) {} return DK.rate; }
  function dockClose() {
    clearInterval(dockTimer); dockTimer = null; DOCK = null; dockSig = ''; DK.tap = null; DK.spd = false; SUB.req++; SUB.vid = null; SUB.tracks = []; dockSubDraw(null);
    destroyPlayer();
    const el = document.getElementById('drl-dock'); if (el) { el.classList.remove('open'); const b = pbox(); if (b) b.innerHTML = ''; }
    ['drl-body', 'libMain', 'notesContent'].forEach(i => document.getElementById(i)?.classList.remove('drl-docked', 'drl-docked-side'));
    if (el) { el.classList.remove('inl', 'flt'); ['top', 'bottom', 'left', 'right', 'width', 'height'].forEach(x => el.style[x] = ''); if (el.parentNode !== document.body) document.body.appendChild(el); }
    markRow();
  }
  function markRow() {
    document.querySelectorAll('#drillsTab tr.org-tr[data-id]').forEach(tr => tr.classList.toggle('drl-dk-on', !!DOCK && tr.dataset.id === DOCK.id));
    const on = DOCK && DOCK.lib ? 'org-row-' + DOCK.vid : '';
    document.querySelectorAll('#orgList tr.drl-dk-on').forEach(tr => { if (tr.id !== on) tr.classList.remove('drl-dk-on'); });
    if (on) document.getElementById(on)?.classList.add('drl-dk-on');
  }
  // ライブラリのテーブル表示でも同じ再生の段（v53.170・オーナー「リストビューでのプレビューはとてもいいから、通常のライブラリのリストビューでも採用して」）。
  // 行（サムネ・タイトル）を押すと右に出る。ここで再生できない動画（Vimeo・X）とまとめて選択中は今までどおり動画パネル。読むだけ（動画に書かない）
  window.wkRowDock = function (vid) {
    const v = videoOf(vid);
    const can = v && (window._wkVYtId?.(v) || v.pt === 'gdrive');
    if (!can || !libTableOn() || document.body.classList.contains('bulk-mode')) return window.openVPanel?.(vid);
    dockOpen({ id: 'lib|' + vid, vid, a: 0, b: Infinity, title: v.title || '', lib: true });
  };
  window.addEventListener('resize', () => { if (DOCK) dockPlace(); });
  window.visualViewport?.addEventListener('resize', () => { if (DOCK && DOCK.place === 'float') dockPlace(); });
  // ── テーマの解説ノート（Notes）の札を押したときの見せ方（v53.313・オーナー決定「A〜C を設定で選べるようにする」mock-theme-video.html）──
  // side＝A 右に再生の段（狭い画面は下）／inline＝B 押した札の下に開く／float＝C 右下に小さく浮かせる（画面からはみ出さない）。
  // どれもこの再生の段の部品をそのまま使い、置き場所だけ変える。選んだものはこの端末だけ（localStorage wk_noteVideoView・既定 side）。
  // 読むだけ: 段の「＋ブックマーク」「LOOP」を押したときだけ、今までどおり動画・ループに1件足す。ノートには何も書かない
  const NV = 'wk_noteVideoView', NV_OK = ['side', 'inline', 'float'];
  window.wkNoteViewGet = () => { try { const v = localStorage.getItem(NV); return NV_OK.includes(v) ? v : 'side'; } catch (e) { return 'side'; } };
  window.wkNoteViewSet = v => { if (!NV_OK.includes(v)) return; try { localStorage.setItem(NV, v); } catch (e) {} if (DOCK && DOCK.note) dockClose(); window.wkNoteViewDraw?.(); };
  window.wkNoteDock = function (vid, a, b, anchor) {
    const v = videoOf(vid);
    if (!(v && (window._wkVYtId?.(v) || v.pt === 'gdrive'))) return false;   // ここで再生できない動画は今までどおり動画パネル
    const loop = b != null && Number(b) > Number(a);
    dockOpen({ id: 'note|' + vid + '|' + a + '|' + (loop ? b : ''), vid, a: Number(a) || 0, b: loop ? Number(b) : Infinity, title: v.title || '', note: true, loop, place: window.wkNoteViewGet(), anchor });
    return true;
  };
  const NV_OPTS = [['side', '右に再生の段', 'ノートは左に出たまま、右で再生します。動画の下にブックマークとループ。スマホは画面の下'], ['inline', '札の下に開く', '押した札のすぐ下に開きます。読んでいる所から目を動かしません'], ['float', '右下に小さく', '右下の小さな窓で再生します。スクロールしてもついてきます']];
  // Notes の上の帯の「▶ 動画の見せ方」（v53.317・オーナー「ヘッダーって言っただろう」）。設定の画面と同じ値（wkNoteViewSet）。メニューはブックマークの ⚙ と同じ形（.memo-fol-pop）
  window.wkNoteViewMenu = function (btn) {
    let pop = document.getElementById('note-view-pop');
    if (pop) { pop.remove(); return; }
    const cur = window.wkNoteViewGet();
    pop = document.createElement('div'); pop.id = 'note-view-pop'; pop.className = 'memo-fol-pop';
    pop.innerHTML = `<div class="mfp-q">動画の見せ方</div><div class="mfp-list">${NV_OPTS.map(([k, n, d]) => `<button type="button" data-nv-k="${k}" class="${k === cur ? 'on' : ''}">${n}<small>${d}</small></button>`).join('')}</div>`;
    pop.addEventListener('click', e => { const b = e.target.closest('[data-nv-k]'); if (!b) return; window.wkNoteViewSet(b.dataset.nvK); pop.remove(); });
    document.body.appendChild(pop);
    const k = window.wkZoomK ? window.wkZoomK() : 1, r = btn.getBoundingClientRect();
    const vw = innerWidth / k, vh = innerHeight / k, w = pop.offsetWidth, h = pop.offsetHeight;
    let left = r.right / k - w, top = r.bottom / k + 6;
    left = Math.max(8, Math.min(left, vw - w - 8));
    if (top + h > vh - 8) top = Math.max(8, r.top / k - h - 6);
    pop.style.left = left + 'px'; pop.style.top = top + 'px'; pop.style.maxHeight = (vh - top - 8) + 'px'; pop.style.overflowY = 'auto';
    setTimeout(() => document.addEventListener('pointerdown', function off(e) { if (!pop.contains(e.target) && !btn.contains(e.target)) { pop.remove(); document.removeEventListener('pointerdown', off, true); } }, true), 0);
  };
  // 設定の画面（Settings ＞ 再生設定 ＞ ノートの動画の見せ方）
  window.wkNoteViewDraw = function () {
    const cur = window.wkNoteViewGet();
    const opts = NV_OPTS;
    const vb = document.getElementById('nVideoViewBtn'); if (vb) vb.title = '動画の見せ方: ' + { side: '右に再生の段', inline: '札の下に開く', float: '右下に小さく' }[cur];   // Notes の上の帯（v53.317）
    const pop = document.getElementById('note-view-pop');
    if (pop) pop.querySelectorAll('[data-nv-k]').forEach(b => b.classList.toggle('on', b.dataset.nvK === cur));
    const box = document.getElementById('note-view-settings'); if (!box) return;
    box.innerHTML = opts.map(([k, n, d]) => `<button type="button" class="vp-sub-pick${k === cur ? ' on' : ''}" onclick="wkNoteViewSet('${k}')" style="display:block;width:100%;text-align:left;margin:0 0 6px;padding:8px 10px;cursor:pointer;font-family:inherit"><b style="font-size:12px">${n}</b><div style="font-size:11px;color:var(--text3)">${d}</div></button>`).join('');
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => window.wkNoteViewDraw()); else setTimeout(() => window.wkNoteViewDraw(), 0);
  window.wkDrillDockState = () => DOCK ? { id: DOCK.id, vid: DOCK.vid, a: DOCK.a, b: DOCK.b, loop: DOCK.loop, lib: !!DOCK.lib, t: pnow() } : null;
  window.wkDrillDockClose = dockClose;
  function navHook(dir) {
    if (!NAV) return false;
    const curIt = item(NAV.ids[NAV.i]);
    if (!curIt || window.openVPanelId !== curIt.vid) { navEnd(); return false; }   // ほかの動画を開いていたら、ふだんの前後へ
    return navStep(dir, false);
  }

  // ── リストの窓（ライブラリの cv-picker-modal と同じ作り） ──
  let PKF = null;   // 選ぶだけの使い方（Dashboard のリンク・v53.361）。すべて・新しく作る・編集は出さない
  window.wkDrillPickerFor = fn => { PKF = fn; window.wkDrillPicker(); };
  window.wkDrillPicker = function () {
    let ov = document.getElementById('drl-picker-overlay');
    if (!ov) {
      ov = document.createElement('div'); ov.id = 'drl-picker-overlay';
      ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9100;display:flex;align-items:center;justify-content:center';
      ov.addEventListener('click', e => { if (e.target === ov) window.wkDrillPickerClose(); });
      document.body.appendChild(ov);
    }
    const isM = L.list === 'master';
    const items = menus().map(m => { const ids = isCond(m) ? listItems(m).map(d => d.id) : menuIdsAlive(m), on = !PKF && L.list === m.id;
      return `<div class="cv-picker-item${on ? ' active' : ''}" onclick="wkDrillPick('${esc(m.id)}')">
        <span class="cv-picker-icon">${isCond(m) ? '🔄' : '📌'}</span>
        <span class="cv-picker-info"><span class="cv-picker-name" data-user-text="1">${esc(m.name)}</span><span class="cv-picker-meta">${ids.length}本 · ${fmt(lenOf(ids))}</span></span>
        <span class="cv-picker-check">${on ? '✓' : ''}</span>
        ${PKF ? '' : `<button class="cv-picker-edit-btn" onclick="event.stopPropagation();wkDrillMenuEdit('${esc(m.id)}',this)">編集</button>`}</div>`; }).join('');
    ov.innerHTML = `<div class="cv-picker-modal">
      <div class="cv-picker-header"><span style="font-size:14px;font-weight:700">リスト</span>
        <button onclick="wkDrillPickerClose()" style="border:none;background:var(--surface2);color:var(--text3);border-radius:50%;width:28px;height:28px;cursor:pointer;font-size:14px">✕</button></div>
      <div class="cv-picker-body">
        ${PKF ? '' : `<div class="cv-picker-item${isM ? ' active' : ''}" onclick="wkDrillPick('master')"><span class="cv-picker-icon">🏠</span>
          <span class="cv-picker-info"><span class="cv-picker-name">すべて</span><span class="cv-picker-meta">ループ ${drills().length}本 · ★ ${stars().length}本</span></span>
          <span class="cv-picker-check">${isM ? '✓' : ''}</span></div>
        <div class="cv-picker-divider"></div>`}
        <div style="display:flex;align-items:center;gap:6px;padding:8px 16px 4px"><span style="font-size:10px;font-weight:800;color:var(--text3);letter-spacing:.04em;flex:1">自分のリスト</span></div>
        ${items || '<div style="padding:10px 16px;font-size:12px;color:var(--text3)">リストがありません</div>'}
        ${PKF ? '' : `<div class="cv-picker-item cv-picker-new" onclick="wkDrillPickerClose();wkDrillNewMenu()">
          <span class="cv-picker-icon" style="color:var(--accent);font-size:18px">＋</span>
          <span class="cv-picker-info"><span class="cv-picker-name" style="color:var(--accent)">新しいリストを作成</span><span class="cv-picker-meta">手動で選ぶ／条件で自動</span></span></div>`}
      </div></div>`;
    ov.style.display = 'flex';
  };
  window.wkDrillPickerClose = () => { PKF = null; const ov = document.getElementById('drl-picker-overlay'); if (ov) ov.style.display = 'none'; document.getElementById('drl-pop')?.remove(); };
  window.wkDrillPick = id => { if (PKF) { const fn = PKF; window.wkDrillPickerClose(); fn(id); return; } L.list = id; sel.clear(); L.sb = false; window.wkDrillPickerClose(); window.renderDrills(); };
  // 小さなメニュー（リストの窓の「編集」と同じ cv-picker-edit-menu の形）
  function popMenu(btn, items, host) {
    document.getElementById('drl-pop')?.remove();
    const m = document.createElement('div'); m.id = 'drl-pop'; m.className = 'cv-picker-edit-menu';
    m.innerHTML = items.map(([k, l]) => `<button data-act="${k}">${l}</button>`).join('');
    (host || document.body).appendChild(m);
    // 重なりは CSS の #drl-pop（z-index 10045）に任せる。前はここで 9200 を書いて CSS を上書きし、
    // マインドマップ／マップから開いた動画パネル（z-index 10000）の裏に出て、⋯ を押しても何も出ないように見えた（v53.156）
    if (!host) m.style.position = 'fixed';
    const k = host ? 1 : (window.wkZoomK?.() || 1), r0 = btn.getBoundingClientRect(), mw = m.offsetWidth, mh = m.offsetHeight;   // 表示の大きさで割り戻す（v53.034）
    const r = { top: r0.top / k, bottom: r0.bottom / k, right: r0.right / k }, vw = window.innerWidth / k, vh = window.innerHeight / k;
    m.style.left = Math.max(8, Math.min(r.right - mw, vw - mw - 8)) + 'px';
    m.style.top = (r.bottom + 4 + mh > vh - 8 ? Math.max(8, r.top - 4 - mh) : r.bottom + 4) + 'px';
    setTimeout(() => document.addEventListener('pointerdown', function off(e) { if (!e.target.closest('#drl-pop')) { m.remove(); document.removeEventListener('pointerdown', off, true); } }, true), 0);
    return new Promise(res => m.addEventListener('click', e => { const b = e.target.closest('button[data-act]'); if (!b) return; e.stopPropagation(); m.remove(); res(b.dataset.act); }));
  }
  window.wkDrillMenuEdit = async function (mid, btn) {
    const m0 = S.menus[mid];
    const act = await popMenu(btn, [['rename', '✏️ <span>名前を変える</span>'], ['pick', `⚙ <span>${isCond(m0) ? '条件を編集' : '中身を選び直す'}</span>`], ['del', '🗑 <span>削除</span>']], document.getElementById('drl-picker-overlay'));
    const m = S.menus[mid]; if (!m || m.del) return;
    if (act === 'pick') { window.wkDrillPickerClose(); L.list = mid; window.renderDrills(); window.wkDrillListEdit(mid); }
    else if (act === 'rename') {
      const name = prompt(tr('リストの名前'), m.name); if (name == null) return;
      const t = name.trim(); if (t && t !== m.name) put('menus', { ...m, name: t.slice(0, 80) });
    } else if (act === 'del') {
      if (!confirm(tr(`リスト「${m.name}」を削除しますか？`) + '\n' + tr('（中のループと★は消えません）'))) return;
      if (L.list === mid) L.list = 'master';
      put('menus', { id: mid, del: true }); toast('リストを削除しました'); window.renderDrills();
    }
  };
  // ── 動画パネルの「ループ」の枠（v53.115・オーナー決定 mock-vp-loops.html の A）──
  // ブックマークの見出しの上に、この動画から作ったループだけを並べる。読むだけ（ループのデータも動画も書かない）。
  // ↻ 時刻を押すと動画パネルの区間ループ（_vpDrillKit.loop＝ループ再生のバーと同じ _ab）でその区間をくり返す。もう一度押すと止める。
  // 0本の動画でも枠を出す。
  const vidLoops = vid => drills().filter(d => d.vid === vid).sort((x, y) => x.a - y.a || (x.created || 0) - (y.created || 0));
  const loopOn = d => { const st = KIT()?.loopState?.(); return !!(st && st.on && Math.abs(st.a - d.a) < 0.6 && Math.abs(st.b - d.b) < 0.6); };
  window.wkLoopsBoxHTML = function (vid) {
    if (window._srVpOpen || !videoOf(vid)) return '';
    // v53.349: 動画パネルはタブになったので、開閉（＋／−）は無くしていつも出す。0本でも枠を出し、作り方を一言だけ書く。
    const ls = vidLoops(vid), cur = ls.find(loopOn);
    const sum = `<span class="vp-fold-n">${ls.length}本</span>${cur ? `<span class="vp-fold-now" data-user-text="1">↻ ${esc(cur.title)}</span>` : ''}`;
    return `<div class="vp-loops">
      <div class="vp-sec-hd vp-loops-hd" style="display:flex;align-items:center;width:100%">
        <span class="vp-lbl vp-loops-lbl">↻ ループ</span><span class="vp-fold-sum vp-loops-n">${sum}</span></div>
      <div class="vp-loops-body">${ls.length ? ls.map(d => { const on = loopOn(d);
        return `<div class="vp-loop-row">
          <button class="vp-loop-t${on ? ' on' : ''}" onclick="wkLoopPlay('${esc(d.id)}')" title="${on ? 'ループを止める' : 'この区間をくり返し再生'}">${fmt(d.a)}–${fmt(d.b)}</button>
          <span class="vp-loop-nm"><b data-user-text="1">${esc(d.title)}</b><small>${fmt(d.b - d.a)}${d.mir ? '<span class="vp-loop-mir">⇋ 反転</span>' : ''}${d.sp && d.sp !== 1 ? ` · ×${d.sp}` : ''}</small></span>
          <button class="vp-loop-more" onclick="wkLoopAct('${esc(d.id)}',this)" title="直す・名前・削除">⋯</button></div>`; }).join('')
        : '<div class="vp-loops-empty">まだありません。⚙ の「残す」の「ループを作る」で、この動画の区間をくり返し再生できます。</div>'}</div>
    </div>`;
  };
  window.wkLoopsRefresh = function () {
    const vid = window.openVPanelId; if (!vid) return;
    const el = document.getElementById('vp-loops-' + vid); if (el) el.innerHTML = window.wkLoopsBoxHTML(vid);
  };
  window.wkLoopPlay = function (id) {
    const d = drill(id), k = KIT(); if (!d || !k?.loop) return;
    if (window.openVPanelId !== d.vid) return;
    if (loopOn(d)) k.loopStop(); else k.loop(d.a, d.b);
    window.wkLoopsRefresh();
  };
  window.wkLoopAct = async function (id, btn) {
    const ms = menus();
    const act = await popMenu(btn, [['edit', '✂️ <span>区間を直す</span>'], ['rename', '✏️ <span>名前を変える</span>'],
      ['menu', '📌 <span>リストに入れる</span>'], ['del', '🗑 <span>削除</span>']]);
    if (act === 'edit') window.wkDrillEdit(id);
    else if (act === 'rename') window.wkDrillRename(id);
    else if (act === 'menu') window.wkDrillToMenuPick(btn, [id]);
    else if (act === 'del') window.wkDrillDelete(id);
  };
  window.wkDrillAct = async function (id, btn) {
    const st = isStarId(id);   // ★ のブックマークは、ここでは直さない・消さない（動画パネルで）
    const act = await popMenu(btn, [...(st ? [] : [['edit', '✂️ <span>区間を直す</span>'], ['rename', '✏️ <span>名前を変える</span>']]),
      ['menu', '📌 <span>リストに入れる</span>'], ...(curMenu() && !isCond(curMenu()) ? [['out', '↩ <span>このリストから外す</span>']] : []), ...(st ? [] : [['del', '🗑 <span>削除</span>']])]);
    if (act === 'edit') window.wkDrillEdit(id);
    else if (act === 'rename') window.wkDrillRename(id);
    else if (act === 'menu') window.wkDrillToMenuPick(btn, [id]);   // 一括の選択（sel）は使わない・変えない
    else if (act === 'out') window.wkDrillOutOfMenu([id]);
    else if (act === 'del') window.wkDrillDelete(id);
  };
  window.wkDrillRename = function (id) {
    const d = drill(id); if (!d) return;
    const name = prompt(tr('ループの名前'), d.title); if (name == null) return;
    const t = name.trim(); if (!t || t === d.title) return;
    put('items', { ...d, title: t.slice(0, 120) });
  };
  window.wkDrillDelete = function (id) {
    const d = drill(id); if (!d) return;
    if (!confirm(tr(`ループ「${d.title}」を削除しますか？`) + '\n' + tr('（動画とブックマークはそのまま残ります）'))) return;
    sel.delete(id);
    put('items', { id, del: true });
    toast('ループを削除しました');
  };
  window.wkDrillDeleteSel = function () {
    const ids = window.wkDrillSelIds().filter(id => drill(id));   // ★ のブックマークは消さない
    if (!ids.length) { toast('削除できるループが選ばれていません（★ は動画パネルで外します）'); return; }
    if (!confirm(tr(`${ids.length}本のループを削除しますか？`) + '\n' + tr('（動画とブックマークはそのまま残ります）'))) return;
    ids.forEach(id => put('items', { id, del: true })); sel.clear(); toast(`${ids.length}本のループを削除しました`); renderMain();
  };
  // 選んだドリルをカスタムドリルに入れる（足すだけ・同じものは入れない）
  window.wkDrillToMenuPick = async function (btn, only) {
    const fromSel = !Array.isArray(only);
    const ids = (fromSel ? window.wkDrillSelIds() : only).filter(id => item(id));
    if (!ids.length) { toast('先に選んでください'); return; }
    const ms = menus().filter(m => m.id !== L.list && !isCond(m));   // 条件のリストには手で入れない
    const anchor = btn || document.querySelector('#drillsTab .bulk-inline-edit') || document.body;
    const act = await popMenu(anchor, [...ms.map(m => ['m:' + m.id, `📌 <span data-user-text="1">${esc(m.name)}</span>`]), ['new', '＋ <span>新しいリストを作って入れる</span>']]);
    if (act === 'new') return window.wkDrillNewMenu(ids);
    if (!act) return;
    const m = S.menus[act.slice(2)]; if (!m || m.del) return;
    const add = ids.filter(id => !m.ids.includes(id));
    if (!add.length) { toast('もう入っています'); return; }
    put('menus', { ...m, ids: [...m.ids, ...add] });
    toast(`「${m.name}」に${add.length}本入れました`); if (fromSel) { sel.clear(); renderMain(); }
  };
  window.wkDrillToMenu = function (id, mid) {   // 1本だけ入れる（前の版の呼び方）
    const m = S.menus[mid]; if (!m || m.del || !mid || isCond(m)) return;
    if (m.ids.includes(id)) { toast('もう入っています'); return; }
    put('menus', { ...m, ids: [...m.ids, id] });
    toast(`「${m.name}」に入れました`);
  };
  window.wkDrillOutOfMenu = function (only) {
    const m = curMenu(); if (!m || isCond(m)) return;
    const ids = new Set(Array.isArray(only) ? only : window.wkDrillSelIds()); if (!ids.size) return;
    put('menus', { ...m, ids: m.ids.filter(id => !ids.has(id)) });   // ドリル自体は消さない
    toast(`${ids.size}本をこのリストから外しました（ループと★は残ります）`); sel.clear(); renderMain();
  };
  // 新しいリスト（v53.176・オーナー「Picks上でのリスト作成は、Libraryと同じ方式にして」）: ライブラリの「新しいビューを作成」と同じ窓で
  // 名前と「手動で選択／条件で自動選択」を聞き、作ったらそのリストを開いて、フィルターの窓で中身を決める。
  // 選んだものから作るとき（preIds）は追加方法を聞かず、それを入れた手動のリスト。
  window.wkDrillNewMenu = function (preIds) {
    const ids = Array.isArray(preIds) ? preIds : [];
    const make = (name, mode) => {
      const id = newId('dm'), nm = (String(name || '').trim() || `${tr('リスト')} ${menus().length + 1}`).slice(0, 80);
      const dyn = mode === 'dynamic' && !ids.length;
      put('menus', { id, name: nm, ids, created: Date.now(), ...(dyn ? { cond: { F: {}, ST: {} } } : {}) });
      sel.clear(); L.bulk = false;
      const here = !!document.getElementById('drillsTab')?.classList.contains('active');
      if (here) L.list = id; window.renderDrills();
      if (ids.length) { toast('リストを作りました'); return; }
      if (here) window.wkDrillListEdit(id);
    };
    if (L.sb) { L.sb = false; window.renderDrills(); }   // 左の欄の幕が窓に重ならないように閉じる
    if (window.cvOpenNewModalFor) return window.cvOpenNewModalFor(make, { noMode: !!ids.length });
    const name = prompt(tr('リストの名前'), `${tr('リスト')} ${menus().length + 1}`); if (name != null) make(name, 'static');
  };
})();
