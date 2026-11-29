// ═══ タググループの一覧（段階1: 土台。画面はまだ変えない）═══
//
// タグ1〜4 に何が入っているか、と、しまってあるもの（未使用のタググループ）を持つ。
// 動画のタグは今の保存場所のまま読む（書き写さない）:
//   store:'tb'|'cat'|'pos'|'tags' … v.tb / v.cat / v.pos / v.tags。名前と選択肢は tagSettings から読む
//   store:'map'                   … v.tg[グループid]（新しいタググループ・マーク・習得。書くのは wkSetTagValue と js/tag-ops.js だけ）
//   （v52.875 までのマーク store:'mark'（v.fav/next/drill）と習得 store:'status'（v.status）は、
//     読み込み時に store:'map' へ直す（_demote）。動画の値は migrateMarkStatus で v.tg へ写す。古い欄は消さない）
//
// 同じものを2か所に持たない: 今の4つの名前と選択肢は、ここには保存しない（tagSettings が正）。
// ここに保存するのは「どの枠に何が入っているか」「検索の対象か」と、
// tagSettings に居場所の無いもの（マーク・習得の名前、旧テンプレートから来たグループ）だけ。
//
// 足すだけ: この一覧は、グループを消さない・動画に触らない・tagSettings とテンプレートを書かない。
// 保存先: localStorage 'wk_tagRegistry'（この端末の控え）＋ Firestore data/tagRegistry（firebase.js）。
(function () {
  'use strict';

  const LS_KEY = 'wk_tagRegistry';
  const VERSION = 1;
  const FIELD_STORES = ['tb', 'cat', 'pos', 'tags'];
  // 枠の数（v53.053・オーナー「最大4件を最大10件に」）。保存する slots は 4〜10 個の配列。
  // 5つ目より後ろは、使っている所までしか持たない（末尾の空きは切る）＝5つ目以降を使っていなければ
  // 今までと同じ4個の形のまま（前の版のアプリもそのまま読める）。
  // 前の版のアプリは5個以上の形を「形が合わない」として受け取らず、書きもしない（上書きされない）。
  const MIN_SLOTS = 4, MAX_SLOTS = 10;
  function _normSlots(a) {
    const b = (Array.isArray(a) ? a : []).slice(0, MAX_SLOTS).map(x => (x == null ? null : x));
    while (b.length < MIN_SLOTS) b.push(null);
    while (b.length > MIN_SLOTS && b[b.length - 1] === null) b.pop();
    return b;
  }
  // 動画のタグは v.tb / v.cat / v.pos / v.tags に入っている（保存場所の名前＝動画の項目名）。
  // 読み込みのたびの変換（tag-master.js migrateVideo）・タグ付けウィザード・取り込みもこの名前で書く。
  // tbNew / posNew はライブラリの絞り込み（window.filters）の呼び名で、動画の項目名ではない。
  // v52.861〜862 はこれを取り違え、動画パネルで付けたタグ1・ポジションを v.tbNew / v.posNew に書いていた
  // （その間、元から付いていた値はパネルで外せなかった）。その分も読むときに拾う（消さない・書き戻さない）。
  // 外すときは両方から外す（vpanel-v4.js）。
  const STRAY_FIELD = { tb: 'tbNew', pos: 'posNew' };
  const strayFieldOf = store => STRAY_FIELD[store] || null;
  function readField(v, store) {
    const out = [];
    const seen = new Set();
    for (const k of [store, strayFieldOf(store)]) {
      if (!k) continue;
      const a = v && v[k];
      if (!Array.isArray(a)) continue;
      for (const x of a) { if (x != null && x !== '' && !seen.has(x)) { seen.add(x); out.push(x); } }
    }
    return out;
  }
  // 初期のタググループ（「初期値に戻す」「初期設定に戻す」の基準。オーナー 2026-09-26 のモック）
  const DEFAULTS = {
    tb:  { ja: 'トップ/ボトム', en: 'Top/Bottom', vals: ['トップ', 'ボトム', 'スタンディング'] },
    pos: { ja: 'ポジション',    en: 'Position',   vals: ['クローズドガード', 'デラヒーバ', 'ハーフガード', 'スパイダー', 'ラッソー', 'バタフライ', 'Xガード', 'マウント', 'サイド', 'バック'] },
  };
  // マーク・習得を普通のタググループにしたとき（v52.876）の選択肢と、動画の値を写すときの対応。
  // 以前は専用の欄（v.fav / v.next / v.drill・v.status）に入っていて、選択肢は固定だった。
  // 「未着手」はタグにしない（習得のタグが付いていない＝未着手）。
  const MARK_VALUES = ['お気に入り', 'Next', 'ドリル'];
  const MARK_FROM = { fav: 'お気に入り', next: 'Next', drill: 'ドリル' };
  const STATUS_VALUES = ['理解', '練習中', 'マスター'];
  const OLD_STORE_VALUES = { mark: MARK_VALUES, status: STATUS_VALUES };
  const DEFAULT_NAMES = {
    mark:   { ja: 'マーク', en: 'Marks' },
    status: { ja: '習得',   en: 'Progress' },
  };
  const _en = () => { try { return window.WK_LANG && window.WK_LANG() === 'en'; } catch (e) { return false; } };

  let _reg = null;        // いまの一覧（保存する形）
  let _searchCache = null; // 検索の対象のグループ（一覧が変わったら捨てる）
  let _readOnly = false;  // 自分より新しい形の一覧を受け取ったら、書き換えない

  // ── 形の検査。合わないものは受け取らない（壊れた値で上書きしない）──
  function _valid(r) {
    if (!r || typeof r !== 'object') return false;
    if (!Array.isArray(r.slots) || r.slots.length < MIN_SLOTS || r.slots.length > MAX_SLOTS) return false;
    if (!Array.isArray(r.groups) || !r.groups.length) return false;
    const ids = new Set();
    for (const g of r.groups) {
      if (!g || typeof g !== 'object' || typeof g.id !== 'string' || !g.id) return false;
      if (ids.has(g.id)) return false;
      ids.add(g.id);
    }
    return r.slots.every(s => s === null || ids.has(s));
  }
  const _clone = o => JSON.parse(JSON.stringify(o));
  const _strs = a => {
    const out = [];
    (Array.isArray(a) ? a : []).forEach(v => { const s = String(v == null ? '' : v).trim(); if (s && out.indexOf(s) < 0) out.push(s); });
    return out;
  };

  // ── まっさらから作る。いまの画面と同じ並び（タグ1〜4 = tb/cat/pos/tags）──
  function _fresh() {
    return {
      v: VERSION,
      slots: ['f_tb', 'f_cat', 'f_pos', 'f_tags'],
      groups: [
        { id: 'f_tb',   store: 'tb',   search: true, def: 'tb' },
        { id: 'f_cat',  store: 'cat',  search: true },
        { id: 'f_pos',  store: 'pos',  search: true, def: 'pos' },
        { id: 'f_tags', store: 'tags', search: true },
        // マーク・習得は普通のタググループ（v52.876〜）。値は v.tg.mark / v.tg.status
        { id: 'mark',   store: 'map', name: _en() ? DEFAULT_NAMES.mark.en : DEFAULT_NAMES.mark.ja,     opts: MARK_VALUES.slice(),   search: false },
        { id: 'status', store: 'map', name: _en() ? DEFAULT_NAMES.status.en : DEFAULT_NAMES.status.ja, opts: STATUS_VALUES.slice(), search: false },
      ],
      migratedTemplates: [],
    };
  }

  // ── マーク・習得を普通のタググループにする（v52.876）──
  // 専用の保存場所（store:'mark'/'status'）のグループを、ID はそのままで store:'map' にする。
  // 付けた名前・枠・検索の対象はそのまま。選択肢は今までの固定のもの（以後は自由に変えられる）。
  // 返り値: 変えたら true
  function _demote(r) {
    let changed = false;
    (r.groups || []).forEach(g => {
      const vals = OLD_STORE_VALUES[g.store];   // 前の版の専用の保存場所（mark / status）だけ
      if (!vals) return;
      const dn = DEFAULT_NAMES[g.store];
      g.name = (g.name && String(g.name).trim()) || (_en() ? dn.en : dn.ja);
      g.opts = vals.slice();
      g.store = 'map';
      g.search = g.search === true;
      delete g.def;
      changed = true;
    });
    return changed;
  }

  // 動画のマーク・習得を、普通のタグの置き場所（v.tg.mark / v.tg.status）へ写す（v52.876）。
  //   ・足すだけ。元の欄（v.fav / v.next / v.drill / v.status）は消さない・書き換えない
  //   ・写すのは、そのグループの値がまだ無い（v.tg.mark が無い）動画だけ。一度入れば二度と写さない
  //     （新しい画面で外したタグが、元の欄から復活しないように）
  //   ・写すものが無い動画には何も書かない（古い版の端末が後から★を付けても、次の読み込みで拾える）
  // 返り値: 写した動画の本数（0 なら何も変えていない）
  function migrateMarkStatus(videos) {
    let n = 0;
    (Array.isArray(videos) ? videos : []).forEach(v => {
      if (!v || typeof v !== 'object') return;
      if (v.tg != null && (typeof v.tg !== 'object' || Array.isArray(v.tg))) return;   // 形の違う tg には触らない
      const has = k => !!(v.tg && Array.isArray(v.tg[k]));
      const marks = Object.keys(MARK_FROM).filter(k => v[k] === true).map(k => MARK_FROM[k]);
      const st = typeof window.normStatus === 'function' ? window.normStatus(v.status) : v.status;
      let touched = false;
      if (marks.length && !has('mark')) { v.tg = v.tg || {}; v.tg.mark = marks; touched = true; }
      if (STATUS_VALUES.includes(st) && !has('status')) { v.tg = v.tg || {}; v.tg.status = [st]; touched = true; }
      if (touched) n++;
    });
    if (n) _searchCache = null;
    return n;
  }

  // ── 足りないものを足す（何度呼んでも同じ結果。消す・変えるはしない）──
  // 返り値: 足したものがあれば true（＝保存が要る）
  function reconcile(templatesRaw) {
    _ensure();
    if (_readOnly) return false;
    const r = _reg;
    let changed = _demote(r);
    const has = id => r.groups.some(g => g.id === id);
    const hasStore = st => r.groups.some(g => g.store === st);
    // 今の4つ・マーク・習得が無ければ、未使用として足す（枠には入れない）
    _fresh().groups.forEach(g => {
      if (FIELD_STORES.includes(g.store) ? (!hasStore(g.store) && !has(g.id)) : ((g.id === 'mark' || g.id === 'status') && !has(g.id))) {
        r.groups.push(_clone(g)); changed = true;
      }
    });
    if (!Array.isArray(r.migratedTemplates)) { r.migratedTemplates = []; changed = true; }
    // マークをタグ4に入れる（オーナー決定 2026-09-28。1回だけ）。いたグループは未使用へ（動画のタグは残る）。
    // 印（markSlot4）を一覧に残すので、あとで自分でマークを外しても二度と入れ直さない。
    // すでにどこかの枠にマークがあれば枠は触らず、印だけ付ける。
    if (!r.markSlot4) {
      if (r.slots.indexOf('mark') < 0 && r.groups.some(g => g.id === 'mark')) r.slots[3] = 'mark';
      r.markSlot4 = true;
      changed = true;
    }
    // 編集したことのある旧テンプレートだけを、未使用のタググループにする（組み込みの見本は入れない）。
    // 一度移したものは印を付け、あとでテンプレートが消えても・グループを消しても二度と足さない。
    const list = templatesRaw && Array.isArray(templatesRaw.list) ? templatesRaw.list : [];
    list.forEach(t => {
      if (!t || typeof t !== 'object') return;
      const tid = String(t.id || '').replace(/[^A-Za-z0-9_-]/g, '');
      if (!tid || r.migratedTemplates.includes(tid)) return;
      let gid = 't_' + tid;
      while (has(gid)) gid += '_';
      const base = String(t.name || '').trim() || (_en() ? 'Template' : 'テンプレート');
      r.groups.push({
        id: gid, store: 'map',
        name: base + (_en() ? ' (old template)' : '（旧テンプレート）'),
        opts: _strs(t.values), search: true, from: 'template:' + tid,
      });
      r.migratedTemplates.push(tid);
      changed = true;
    });
    if (changed) { _searchCache = null; _cache(); }
    return changed;
  }

  // ── 読み込み ──
  function _loadCache() {
    try {
      const p = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
      if (_valid(p)) return p;
    } catch (e) {}
    return null;
  }
  function _cache() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(_reg)); } catch (e) {}
  }
  function _ensure() {
    if (_reg) return;
    const c = _loadCache();
    _reg = c || _fresh();
    _readOnly = !!(c && c.v > VERSION);
    if (!_readOnly && _demote(_reg)) _cache();   // 前の版の控えにマーク・習得の専用の形が残っていたら、普通のグループにする
    if (!c) _cache();
  }

  // クラウドの一覧を受け取る。形が合わなければ何もしない（false）。
  // null は「クラウドにまだ無い」: この端末の控えは別の人のものかもしれないので使わず、まっさらから作る。
  function applyRemote(r) {
    _searchCache = null;
    if (r == null) {
      _reg = _fresh();
      _readOnly = false;
      _cache();
      return true;
    }
    if (!_valid(r)) return false;
    _reg = _clone(r);
    _readOnly = r.v > VERSION;
    if (!_readOnly) _demote(_reg);   // 前の版の端末が専用の形で書いていても、ここでは普通のグループとして持つ（保存は次の書き込みで）
    _cache();
    try { window.dispatchEvent(new CustomEvent('wk-tagreg')); } catch (e) {}
    return true;
  }

  // ── 編集（段階3a）──
  // どれも一覧そのもの（どの枠に何が入っているか・名前・選択肢・検索の対象）だけを変える。
  // 動画には触らない（動画を書き換える操作は段階4で、先にバックアップと取り消しを付けてから）。
  // 今の4つ（tb/cat/pos/tags）の名前と選択肢は tagSettings が正なので、ここでは変えない（settings.js 側）。
  // 変えたら端末の控えに書き、クラウドへ送り（saveTagRegistry）、画面に知らせる（wk-tagreg）。
  function _commit() {
    _searchCache = null;
    _cache();
    try { window.saveTagRegistry?.(); } catch (e) {}
    try { window.dispatchEvent(new CustomEvent('wk-tagreg')); } catch (e) {}
    return true;
  }
  const _g = id => _reg.groups.find(g => g.id === id) || null;
  function _editable() { _ensure(); return !_readOnly; }

  // 好み（一覧と一緒にクラウドへ。無ければ既定）。
  //   unusedCondApply … 未使用のタググループの条件も、カスタムリストで効かせるか（既定 true＝今までどおり）
  // 既定のままの人には何も書かない（読み込みのたびに書き込みを起こさない）。前の版のアプリは知らない項目をそのまま持ち回る
  const PREF_DEFAULTS = { unusedCondApply: true };
  function pref(name) {
    _ensure();
    const p = _reg.prefs && typeof _reg.prefs === 'object' ? _reg.prefs : {};
    return Object.prototype.hasOwnProperty.call(p, name) ? p[name] : PREF_DEFAULTS[name];
  }
  function setPref(name, val) {
    if (!_editable() || !Object.prototype.hasOwnProperty.call(PREF_DEFAULTS, name)) return false;
    if (pref(name) === val) return false;
    if (!_reg.prefs || typeof _reg.prefs !== 'object' || Array.isArray(_reg.prefs)) _reg.prefs = {};
    _reg.prefs[name] = val;
    return _commit();
  }

  // 枠の並びを変える（ドラッグで並べ替え）。from の枠の中身を to の位置へ動かし、間の枠を1つずつずらす。
  // 空いた枠も一緒に動く。どのグループが使用中かは変わらない（未使用のものは未使用のまま）
  function moveSlot(from, to) {
    if (!_editable()) return false;
    if (![from, to].every(k => Number.isInteger(k) && k >= 0 && k < MAX_SLOTS) || from === to) return false;
    const b = _reg.slots.slice();
    while (b.length <= Math.max(from, to)) b.push(null);   // 画面の最後の「空き」の行との入れ替え
    const [x] = b.splice(from, 1);
    b.splice(to, 0, x);
    const next = _normSlots(b);
    if (JSON.stringify(next) === JSON.stringify(_reg.slots)) return false;
    _reg.slots = next;
    return _commit();
  }

  // 使う場所を変える。k = 0〜9（タグ1〜10）、-1 = 未使用。
  // 入れた枠に別のグループがいたら、入れ替える（元の枠へ。元が未使用なら、そちらが未使用になる）。
  function setSlot(id, k) {
    if (!_editable() || !_g(id)) return false;
    const b = _reg.slots.slice(), from = b.indexOf(id);
    if (!Number.isInteger(k) || k < 0 || k >= MAX_SLOTS) { if (from < 0) return false; b[from] = null; }
    else {
      if (from === k) return false;
      while (b.length <= k) b.push(null);
      const prev = b[k];
      b[k] = id;
      if (from >= 0) b[from] = (prev && prev !== id) ? prev : null;
    }
    _reg.slots = _normSlots(b);
    return _commit();
  }
  function setSearch(id, on) {
    const g = _editable() && _g(id); if (!g) return false;
    if ((g.search !== false) === !!on) return false;
    g.search = !!on;
    return _commit();
  }
  // 名前（今の4つは tagSettings、ここでは マーク・習得・新しいグループだけ）。空の名前にはしない
  function setName(id, name) {
    const g = _editable() && _g(id); if (!g || FIELD_STORES.includes(g.store)) return false;
    const v = String(name == null ? '' : name).trim(); if (!v || v === g.name) return false;
    g.name = v;
    return _commit();
  }
  // 選択肢（新しいグループ・マーク・習得。今の4つは tagSettings）
  function addOption(id, val) {
    const g = _editable() && _g(id); if (!g || g.store !== 'map') return false;
    const v = String(val == null ? '' : val).trim(); if (!v) return false;
    g.opts = _strs(g.opts); if (g.opts.includes(v)) return false;
    g.opts.push(v);
    return _commit();
  }
  function removeOption(id, val) {
    const g = _editable() && _g(id); if (!g || g.store !== 'map') return false;
    const before = _strs(g.opts), after = before.filter(x => x !== val);
    if (after.length === before.length) return false;
    g.opts = after;
    return _commit();
  }
  // 選択肢の表示順（v52.884）。並びだけを変える: 今の選択肢と同じ中身（足さない・消さない・重ならない）でなければ書かない
  function setOptionOrder(id, order) {
    const g = _editable() && _g(id); if (!g || g.store !== 'map' || !Array.isArray(order)) return false;
    const cur = _strs(g.opts), next = order.map(String);
    if (next.length !== cur.length || new Set(next).size !== next.length || !next.every(x => cur.includes(x))) return false;
    if (next.every((x, i) => x === cur[i])) return false;
    g.opts = next;
    return _commit();
  }
  // 選択肢に出さない（v52.878。オーナー「削除はしないけど選択肢には出てこないようにする」）。
  // 選択肢のまま残す（選択肢に無いタグ扱いにしない）が、タグを付ける画面・絞り込みの候補には出さない。
  // 動画に付いている値はそのまま見える・外せる。今の4つもここ（一覧）に持つ（tagSettings は書かない）。
  // 動画にも tagSettings の選択肢にも触らない。on=false で戻す。
  function setOptionHidden(id, val, on) {
    const g = _editable() && _g(id); if (!g) return false;
    const v = String(val == null ? '' : val).trim(); if (!v) return false;
    const before = _strs(g.hide);
    if (before.includes(v) === !!on) return false;
    g.hide = on ? before.concat([v]) : before.filter(x => x !== v);
    if (!g.hide.length) delete g.hide;
    return _commit();
  }
  // 新しいタググループを作る。k を渡せばその枠に入れる（いた方は未使用へ）。作った ID を返す
  function createGroup(name, k) {
    if (!_editable()) return null;
    const base = String(name == null ? '' : name).trim() || (_en() ? 'New tag' : '新しいタグ');
    let id; do { id = 'n_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); } while (_g(id));
    _reg.groups.push({ id, store: 'map', name: base, opts: [], search: true });
    if (Number.isInteger(k) && k >= 0 && k < MAX_SLOTS) { const b = _reg.slots.slice(); while (b.length <= k) b.push(null); b[k] = id; _reg.slots = _normSlots(b); }
    _commit();
    return id;
  }

  // ── タグの中のタググループ（v53.068・オーナー決定 mock-tag-sections.html）──
  // 1つのタグ（例: タグ4「テクニック」）の選択肢を、中のタググループ（ボトム／トップ…）に分けて見せる。
  // 持つのはこの一覧のグループ（g）だけ:
  //   g.sec     = [{ id, name, sort:'manual'|'name' }]  … 中のタググループ（並びは手で並べた順）
  //   g.secOf   = { タグの名前: 中のタググループの id }   … 1つのタグは1つのタググループだけ
  //   g.secSort = 'manual'|'name'                       … 中のタググループそのものの並び
  //   g.uncSort = 'manual'|'name'                       … どこにも入っていないタグ（グループなし）の並び
  // 手で並べた順は今までの選択肢の並び（今の4つは tagSettings、それ以外は g.opts）にそのまま入れる。
  // 名前順は表示するときに並べるだけ（手で並べた順を上書きしない）。動画には触らない。
  // 前の版のアプリは知らない欄をそのまま持ち回る（一覧を丸ごと書くが、グループの中身は消さない）ので、ここに置く。
  const SEC_COLORS = ['#c8831a', '#2b8a6e', '#2b6fd6', '#8e44ad', '#c0392b', '#16a085', '#d35400', '#7f8c8d', '#b5427a', '#4a6fa5'];
  let _coll = null;
  const _byName = (a, b) => { if (!_coll) { try { _coll = new Intl.Collator('ja', { numeric: true, sensitivity: 'base' }); } catch (e) { _coll = { compare: (x, y) => String(x).localeCompare(String(y), 'ja') }; } } return _coll.compare(String(a), String(b)); };
  const _secList = g => (Array.isArray(g.sec) ? g.sec : []).filter(x => x && typeof x === 'object' && typeof x.id === 'string' && x.id);
  const _secMap = g => (g.secOf && typeof g.secOf === 'object' && !Array.isArray(g.secOf)) ? g.secOf : {};
  function _layout(g, manual) {
    const secs = _secList(g), map = _secMap(g), ids = new Set(secs.map(x => x.id));
    const bucket = new Map(secs.map(x => [x.id, []])), unc = [];
    manual.forEach(v => { const id = map[v]; (id && ids.has(id) ? bucket.get(id) : unc).push(v); });
    const disp = secs.slice();
    if (g.secSort === 'name') disp.sort((a, b) => _byName(a.name, b.name));
    const sections = disp.map(x => {
      const vals = bucket.get(x.id);
      return { id: x.id, name: String(x.name || ''), sort: x.sort === 'name' ? 'name' : 'manual',
        color: SEC_COLORS[Math.max(0, secs.indexOf(x)) % SEC_COLORS.length], values: x.sort === 'name' ? vals.slice().sort(_byName) : vals };
    });
    const uncS = g.uncSort === 'name' ? 'name' : 'manual';
    sections.push({ id: null, name: '', sort: uncS, color: '', values: uncS === 'name' ? unc.slice().sort(_byName) : unc });
    return { has: secs.length > 0, sections, order: sections.flatMap(x => x.values) };
  }
  // 手で並べた順を書く（今の4つは tagSettings、それ以外は一覧）。中身が今と同じでなければ書かない
  function _writeManual(g, order) {
    if (FIELD_STORES.includes(g.store)) return !!(window.tagOptOrder && window.tagOptOrder(g.store, order));
    const cur = _strs(g.opts), next = order.map(String);
    if (next.length !== cur.length || new Set(next).size !== next.length || !next.every(x => cur.includes(x))) return false;
    if (next.every((x, i) => x === cur[i])) return false;
    g.opts = next;
    return true;
  }
  // 手で並べた順を「タググループの手の順 → その中の手の順 → グループなし」につなぎ直す（どこに入っているかが変わったとき）
  function _regroupManual(g) {
    const manual = groupOptions(g), map = _secMap(g), secs = _secList(g), ids = new Set(secs.map(x => x.id));
    const out = [];
    secs.forEach(x => manual.forEach(v => { if (map[v] === x.id) out.push(v); }));
    manual.forEach(v => { if (!(map[v] && ids.has(map[v]))) out.push(v); });
    return out;
  }
  function _secEditable(id) { const g = _editable() && _g(id); return g && (FIELD_STORES.includes(g.store) || g.store === 'map') ? g : null; }
  function _secId(g) { let id; do { id = 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); } while (_secList(g).some(x => x.id === id)); return id; }
  function addSection(id, name) {
    const g = _secEditable(id); if (!g) return null;
    const nm = String(name == null ? '' : name).trim() || (_en() ? 'New group' : '新しいタググループ');
    const sid = _secId(g);
    g.sec = _secList(g).concat([{ id: sid, name: nm, sort: 'manual' }]);
    _commit();
    return sid;
  }
  function renameSection(id, sid, name) {
    const g = _secEditable(id); if (!g) return false;
    const x = _secList(g).find(y => y.id === sid); const nm = String(name == null ? '' : name).trim();
    if (!x || !nm || nm === x.name) return false;
    x.name = nm;
    return _commit();
  }
  // タググループを消す。中のタグは「グループなし」に戻るだけ（タグも動画も消えない）
  function removeSection(id, sid) {
    const g = _secEditable(id); if (!g) return false;
    const secs = _secList(g); if (!secs.some(y => y.id === sid)) return false;
    g.sec = secs.filter(y => y.id !== sid);
    const map = _secMap(g); Object.keys(map).forEach(k => { if (map[k] === sid) delete map[k]; });
    if (!g.sec.length) delete g.sec;
    return _commit();
  }
  // タググループそのものの並び（手で並べた順）。中身が今と同じでなければ書かない
  function setSectionOrder(id, ids) {
    const g = _secEditable(id); if (!g || !Array.isArray(ids)) return false;
    const secs = _secList(g);
    if (ids.length !== secs.length || new Set(ids).size !== ids.length || !ids.every(x => secs.some(y => y.id === x))) return false;
    if (ids.every((x, i) => x === secs[i].id)) return false;
    g.sec = ids.map(x => secs.find(y => y.id === x));
    _writeManual(g, _regroupManual(g));
    return _commit();
  }
  // 並び方: sid = 中のタググループの id（null = グループなし）、mode = 'manual'|'name'
  function setSectionSort(id, sid, mode) {
    const g = _secEditable(id); if (!g) return false;
    const m = mode === 'name' ? 'name' : 'manual';
    if (sid == null) { if ((g.uncSort === 'name' ? 'name' : 'manual') === m) return false; if (m === 'manual') delete g.uncSort; else g.uncSort = m; return _commit(); }
    const x = _secList(g).find(y => y.id === sid); if (!x) return false;
    if ((x.sort === 'name' ? 'name' : 'manual') === m) return false;
    x.sort = m;
    return _commit();
  }
  function setSectionsSort(id, mode) {
    const g = _secEditable(id); if (!g) return false;
    const m = mode === 'name' ? 'name' : 'manual';
    if ((g.secSort === 'name' ? 'name' : 'manual') === m) return false;
    if (m === 'manual') delete g.secSort; else g.secSort = m;
    return _commit();
  }
  // タグを動かす: vals をタググループ sid（null = グループなし）へ入れ、手で並べた順で before の前（無ければその中の最後）に置く。
  // 選択肢に無い値は動かさない。動画には触らない
  function placeValues(id, vals, sid, before) {
    const g = _secEditable(id); if (!g) return false;
    const manual = groupOptions(g);
    const move = _strs(vals).filter(v => manual.includes(v)); if (!move.length) return false;
    if (sid != null && !_secList(g).some(y => y.id === sid)) return false;
    if (!g.secOf || typeof g.secOf !== 'object' || Array.isArray(g.secOf)) g.secOf = {};
    move.forEach(v => { if (sid == null) delete g.secOf[v]; else g.secOf[v] = sid; });
    if (!Object.keys(g.secOf).length) delete g.secOf;
    // まず「グループの順」につなぎ直し、動かすものを抜いてから入れる
    const base = _regroupManual(g).filter(v => !move.includes(v));
    const map = _secMap(g), ids = new Set(_secList(g).map(x => x.id));
    const inS = v => { const s2 = map[v]; return (s2 && ids.has(s2) ? s2 : null) === (sid == null ? null : sid); };
    let at = before != null && !move.includes(before) ? base.indexOf(before) : -1;
    if (at < 0 || !inS(before)) { let last = -1; base.forEach((v, i) => { if (inS(v)) last = i; }); at = last + 1; if (last < 0) { const ord = _secList(g).map(x => x.id).concat([null]); const k = ord.indexOf(sid == null ? null : sid); at = base.findIndex(v => { const s2 = map[v] && ids.has(map[v]) ? map[v] : null; return ord.indexOf(s2) > k; }); if (at < 0) at = base.length; } }
    base.splice(at, 0, ...move);
    _writeManual(g, base);
    return _commit();
  }
  // いまの名前順で、手で並べた順を1回だけ並べ直す（並び方は手動のまま）
  function sortSectionOnce(id, sid) {
    const g = _secEditable(id); if (!g) return false;
    const map = _secMap(g), ids = new Set(_secList(g).map(x => x.id));
    const inS = v => (map[v] && ids.has(map[v]) ? map[v] : null) === (sid == null ? null : sid);
    const base = _regroupManual(g), mine = base.filter(inS).sort(_byName);
    let k = 0;
    const ok = _writeManual(g, base.map(v => (inS(v) ? mine[k++] : v)));
    if (ok) _commit();
    return ok;
  }
  // 名前を変えた・まとめたとき（js/tag-ops.js）。to が新しく入った名前なら from の場所（グループ・手の順）を引き継ぐ
  function sectionRename(id, from, to, manualBefore) {
    const g = _secEditable(id); if (!g || !from || !to || from === to) return false;
    const map = _secMap(g);
    let changed = false;
    if (map[from] && !map[to]) { g.secOf[to] = map[from]; changed = true; }
    if (map[from]) { delete g.secOf[from]; changed = true; }
    if (Array.isArray(manualBefore) && manualBefore.includes(from) && !manualBefore.includes(to)) {
      const want = manualBefore.map(v => (v === from ? to : v)), cur = groupOptions(g);
      if (want.length === cur.length && want.every(v => cur.includes(v))) _writeManual(g, want);
    }
    return changed ? _commit() : false;
  }
  // 取り消しの控えと戻し（js/tag-ops.js）。戻すのは今もある値の振り分けだけ・ほかで変えた振り分けは上書きしない
  function sectionState(id) { _ensure(); const g = _g(id); return g ? { secOf: Object.assign({}, _secMap(g)), manual: groupOptions(g) } : null; }
  function sectionRestore(id, st, after) {
    const g = _secEditable(id); if (!g || !st) return false;
    const cur = groupOptions(g), map = _secMap(g), ids = new Set(_secList(g).map(x => x.id));
    let changed = false;
    Object.keys(st.secOf || {}).forEach(v => {
      const want = st.secOf[v];
      if (!cur.includes(v) || !ids.has(want) || map[v] === want) return;
      if (map[v] && !(after && after.secOf && after.secOf[v] === map[v])) return;
      if (!g.secOf || typeof g.secOf !== 'object' || Array.isArray(g.secOf)) g.secOf = {};
      g.secOf[v] = want; changed = true;
    });
    if (Array.isArray(st.manual) && st.manual.length === cur.length && st.manual.every(v => cur.includes(v)) && _writeManual(g, st.manual)) changed = true;
    return changed ? _commit() : false;
  }
  // 以前の「テクニックの見出し」（settings の tagGroups: [{id, name, techNames}]・v52.833 で廃止）を取り込む。
  // 足すだけ: 同じ名前のタググループがあればそこへ、無ければ作る。もうどこかに入っているタグは動かさない・選択肢に無いタグは入れない。
  // 以前の見出しのデータには触らない（読むだけ）。plan だけなら書かずに計画を返す
  function oldHeadingsPlan(id, old) {
    _ensure(); const g = _g(id); if (!g || !Array.isArray(old)) return [];
    const manual = groupOptions(g), map = _secMap(g), ids = new Set(_secList(g).map(x => x.id));
    const taken = new Set();
    return old.filter(o => o && typeof o === 'object' && String(o.name || '').trim()).map(o => {
      const name = String(o.name).trim();
      const same = _secList(g).find(x => x.name === name) || null;
      const add = [], already = [], missing = [];
      (Array.isArray(o.techNames) ? o.techNames : []).forEach(t => {
        t = String(t == null ? '' : t).trim(); if (!t) return;
        if (!manual.includes(t)) missing.push(t);
        else if ((map[t] && ids.has(map[t])) || taken.has(t)) already.push(t);
        else { add.push(t); taken.add(t); }
      });
      return { name, sameId: same ? same.id : null, add, already, missing };
    });
  }
  function importOldHeadings(id, old) {
    const g = _secEditable(id); if (!g) return 0;
    const plan = oldHeadingsPlan(id, old);
    let n = 0;
    plan.forEach(p => {
      if (!p.add.length && p.sameId) return;
      let sid = p.sameId;
      if (!sid) { sid = _secId(g); g.sec = _secList(g).concat([{ id: sid, name: p.name, sort: 'manual' }]); }
      if (!g.secOf || typeof g.secOf !== 'object' || Array.isArray(g.secOf)) g.secOf = {};
      p.add.forEach(t => { g.secOf[t] = sid; n++; });
    });
    g.oldHead = 'done';
    _writeManual(g, _regroupManual(g));
    _commit();
    return n;
  }
  // 以前の見出しを取り込まないと決めた（もう聞かない。以前の見出しのデータは消さない）
  function declineOldHeadings(id) { const g = _secEditable(id); if (!g || g.oldHead) return false; g.oldHead = 'no'; return _commit(); }
  function oldHeadingsState(id) { _ensure(); const g = _g(id); return g ? (g.oldHead || null) : null; }

  // 保存する中身（クラウド・バックアップ用）。自分より新しい形なら書かないよう null を返す。
  function raw() { _ensure(); return _readOnly ? null : _clone(_reg); }
  function isReadOnly() { _ensure(); return _readOnly; }

  // ── 読む側（段階2から使う）──
  function _tsEntry(field) {
    const ts = window.tagSettings || [];
    return (Array.isArray(ts) ? ts : []).find(t => t && t.key === field) || null;
  }
  function groupName(g) {
    if (!g) return '';
    if (FIELD_STORES.includes(g.store)) return window.tagLabel ? window.tagLabel(g.store) : (_tsEntry(g.store)?.label || g.store);
    if (g.name) return g.name;
    const d = DEFAULT_NAMES[g.store];
    return d ? (_en() ? d.en : d.ja) : g.id;
  }
  // 選択肢の値（動画に入る値）
  function groupOptions(g) {
    if (!g) return [];
    if (FIELD_STORES.includes(g.store)) return (window.tagPresets ? window.tagPresets(g.store) : (_tsEntry(g.store)?.presets || [])).slice();
    return _strs(g.opts);
  }
  // 値の表示名（値そのまま。v52.875 まではマークだけ値と表示が違った）
  function optionLabel(g, value) {
    return String(value);
  }
  // options    … 選択肢のうち「出す」もの（タグを付ける画面・絞り込みの候補はこれを使う）
  // allOptions … 出していないものも含めた全部（設定の画面・選択肢に無いタグの判定・取り消しの控えはこれを使う）
  // hidden     … 出していない選択肢（選択肢に今あるものだけ）
  function _resolve(g) {
    if (!g) return null;
    const slot = _reg.slots.indexOf(g.id);
    const manual = groupOptions(g), hide = _strs(g.hide);
    // 並びは「タググループの順 → その中の順（手動／名前順）」（v53.068）。中の分けが無ければ今までどおり手で並べた順
    const lay = _layout(g, manual);
    const all = lay.order;
    const hidden = all.filter(x => hide.includes(x));
    const isHid = x => hide.includes(x);
    return {
      id: g.id, store: g.store, def: g.def || null, search: g.search !== false,
      slot: slot >= 0 ? slot : -1,
      name: groupName(g), options: hidden.length ? all.filter(x => !isHid(x)) : all, allOptions: all, hidden,
      manualOptions: manual,
      // sections … 中のタググループ（無ければ空）。values は出しているものだけ、allValues は出していないものも含む
      sections: lay.has ? lay.sections.map(s => Object.assign({}, s, { allValues: s.values, values: s.values.filter(x => !isHid(x)) })) : [],
      secSort: g.secSort === 'name' ? 'name' : 'manual', uncSort: g.uncSort === 'name' ? 'name' : 'manual',
    };
  }
  function groups() { _ensure(); return _reg.groups.map(_resolve); }
  function group(id) { _ensure(); return _resolve(_reg.groups.find(g => g.id === id)); }
  function slots() { _ensure(); return _reg.slots.map(id => (id ? group(id) : null)); }
  // 動画がそのグループに持っている値。読むだけ（配列は毎回新しい）。
  function valuesOf(v, id) {
    _ensure();
    const g = _reg.groups.find(x => x.id === id);
    if (!g || !v) return [];
    if (FIELD_STORES.includes(g.store)) return readField(v, g.store);
    const m = v.tg && typeof v.tg === 'object' ? v.tg[g.id] : null;
    return Array.isArray(m) ? m.slice() : [];
  }

  // 枠（タグ1〜4）に入っているグループの ID と保存場所だけ（名前・選択肢は組み立てない）。
  // カードのように何千回も呼ぶ所で使う。空の枠は null。
  function slotInfo() {
    _ensure();
    return _reg.slots.map(id => { const g = id && _reg.groups.find(x => x.id === id); return g ? { id: g.id, store: g.store } : null; });
  }

  // ワード検索の対象にするグループのID（並びは一覧の順）。検索は動画1本×打鍵ごとに呼ぶので、
  // 名前や選択肢は組み立てずに、保存している形から直接読む（軽くしておく）。
  function searchIds() {
    _ensure();
    return _reg.groups.filter(g => g.search !== false).map(g => g.id);
  }
  // 検索用の文字
  function searchText(v, id) {
    const g = _reg.groups.find(x => x.id === id);
    return valuesOf(v, id).map(x => optionLabel(g, x));
  }
  // 動画1本の、検索の対象のタグをすべてつないだ文字。検索のたびに全動画で呼ばれるので、
  // 対象のグループは覚えておき（一覧が変わったときだけ作り直す）、値は保存場所から直接読む。
  function searchTagText(v) {
    if (!_searchCache) { _ensure(); _searchCache = _reg.groups.filter(g => g.search !== false); }
    const out = [];
    for (const g of _searchCache) {
      if (FIELD_STORES.includes(g.store)) { for (const x of readField(v, g.store)) out.push(x); }
      else { const m = v.tg && typeof v.tg === 'object' ? v.tg[g.id] : null; if (Array.isArray(m)) for (const x of m) out.push(x); }
    }
    return out.join(' / ');
  }

  // 動画1本に付いているタグの値すべて（今の4つ＋新しいタググループ。マーク・習得も普通のグループとして含む）。
  // 「その名前が付いた動画」を探す画面（Journal の候補・動画パネルの検索メニュー）が使う。重複は1つにする
  function allTagValues(v) {
    _ensure();
    const out = [], seen = new Set();
    const add = x => { if (x != null && x !== '' && !seen.has(x)) { seen.add(x); out.push(x); } };
    for (const g of _reg.groups) {
      if (FIELD_STORES.includes(g.store)) readField(v, g.store).forEach(add);
      else if (g.store === 'map') { const m = v && v.tg && typeof v.tg === 'object' ? v.tg[g.id] : null; if (Array.isArray(m)) m.forEach(add); }
    }
    return out;
  }

  // ── 中のタググループで分けて並べる（動画パネル・まとめて編集・追加の画面・ウィザード・フィルターの窓が使う）──
  // values（どの順でもよい）を、そのタグの中のタググループごとに分ける。並びは設定の画面と同じ
  // （タググループの順 → その中の順）。選択肢に無い値は最後（グループなし）に、渡された順のまま。
  // 中のタググループが無ければ null（今までどおり分けずに並べる）。
  function sectionize(gidOrGroup, values) {
    const r = typeof gidOrGroup === 'string' ? group(gidOrGroup) : gidOrGroup;
    if (!r || !Array.isArray(r.sections) || !r.sections.length) return null;
    const pos = new Map();
    r.sections.forEach((x, i) => (x.allValues || x.values).forEach((v, j) => pos.set(v, [i, j])));
    const out = r.sections.map(x => ({ id: x.id, name: x.name, color: x.color, values: [] }));
    (values || []).forEach(v => { const p = pos.get(v); out[p ? p[0] : out.length - 1].values.push(v); });
    out.forEach(o => o.values.sort((a, b) => { const pa = pos.get(a), pb = pos.get(b); if (!pa || !pb) return (!pa) - (!pb); return pa[1] - pb[1]; }));
    return out.filter(o => o.values.length);
  }
  const _hEsc = x => String(x == null ? '' : x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function _secCss() {
    if (typeof document === 'undefined' || document.getElementById('wk-tsec-style')) return;
    const st = document.createElement('style'); st.id = 'wk-tsec-style';
    st.textContent = `.wk-tsec{flex:0 0 100%;display:flex;align-items:center;gap:6px;font-size:10.5px;color:var(--text3);margin:5px 0 1px;line-height:1.3}
.wk-tsec:first-child{margin-top:0}
.wk-tsec i{width:3px;height:11px;border-radius:2px;background:var(--c,var(--text3));flex:none}
.wk-tsec::after{content:'';flex:1;border-top:1px solid var(--border2,var(--border))}
.wk-tsec-hd{display:flex;align-items:center;gap:7px;padding:7px 12px;font-size:11.5px;font-weight:700;color:var(--text2);background:var(--surface2);border-top:1px solid var(--border2,var(--border));cursor:pointer;user-select:none;position:sticky;top:0;z-index:1}
.wk-tsec-hd i{width:3px;height:12px;border-radius:2px;background:var(--c,var(--text3));flex:none}
.wk-tsec-hd b{font-weight:400;color:var(--text3);margin-left:auto}
.wk-tsec-hd .car{color:var(--text3);font-size:10px;width:9px}
.wk-tsec-bd.off{display:none}`;
    document.head.appendChild(st);
  }
  const _secLbl = x => (x.id == null ? '<span>グループなし</span>' : `<span data-user-text="1">${_hEsc(x.name)}</span>`);
  // 並べて押す形: タググループの名前の細い線で区切って並べる。中のタググループが無ければ今までと同じ
  function sectionChips(gidOrGroup, values, itemHTML) {
    const parts = sectionize(gidOrGroup, values);
    if (!parts) return (values || []).map(itemHTML).join('');
    _secCss();
    if (parts.length === 1 && parts[0].id == null) return parts[0].values.map(itemHTML).join('');
    return parts.map(x => `<span class="wk-tsec" style="--c:${x.color || 'transparent'}"><i></i>${_secLbl(x)}</span>` + x.values.map(itemHTML).join('')).join('');
  }
  // 一覧（プルダウン）の形: タググループごとに見出しを付け、見出しを押すと畳める。
  // 探しているとき（q）は全部開く。畳んだ状態は画面の中だけ（保存しない）
  const _fold = new Map();
  function sectionList(gidOrGroup, values, itemHTML, opts) {
    const parts = sectionize(gidOrGroup, values);
    if (!parts || (parts.length === 1 && parts[0].id == null)) return (values || []).map(itemHTML).join('');
    _secCss();
    const o = opts || {}, gid = typeof gidOrGroup === 'string' ? gidOrGroup : gidOrGroup.id;
    const many = (values || []).length > 24 && parts.length > 1;
    return parts.map(x => {
      const fk = gid + '|' + (x.id == null ? '' : x.id);
      const closed = !o.q && (_fold.has(fk) ? _fold.get(fk) : many);
      return `<div class="wk-tsec-hd" style="--c:${x.color || 'transparent'}" data-fk="${_hEsc(fk)}" onmousedown="event.preventDefault()" onclick="event.stopPropagation();tagRegistry._fold(this)"><span class="car">${closed ? '▶' : '▼'}</span><i></i>${_secLbl(x)}<b>${x.values.length}</b></div>`
        + `<div class="wk-tsec-bd${closed ? ' off' : ''}">${x.values.map(itemHTML).join('')}</div>`;
    }).join('');
  }
  function _foldEl(el) {
    const bd = el && el.nextElementSibling; if (!bd) return;
    const off = !bd.classList.contains('off');
    bd.classList.toggle('off', off);
    _fold.set(el.dataset.fk, off);
    const c = el.querySelector('.car'); if (c) c.textContent = off ? '▶' : '▼';
  }

  // 選択肢の見せ方（段階2c）: この数までは並べて押す。超えたらプルダウンから選ぶ。
  // 境目はここだけに置く（動画パネル・まとめて編集が同じ数を読む）。
  const CHIP_MAX = 8;
  function displayMode(optionCount) { return optionCount <= CHIP_MAX ? 'chips' : 'dropdown'; }

  window.tagRegistry = {
    groups, group, slots, slotInfo, valuesOf, allTagValues, optionLabel, searchIds, searchText, searchTagText, raw,
    strayFieldOf, readField,
    CHIP_MAX, MAX_SLOTS, displayMode, DEFAULTS, defaultName: store => { const d = DEFAULT_NAMES[store] || DEFAULTS[store]; return d ? (_en() ? d.en : d.ja) : ''; },
    migrateMarkStatus, MARK_VALUES, STATUS_VALUES,
    setSlot, moveSlot, setSearch, setName, addOption, removeOption, setOptionOrder, setOptionHidden, createGroup, isReadOnly, reconcile, applyRemote, pref, setPref,
    addSection, renameSection, removeSection, setSectionOrder, setSectionSort, setSectionsSort, placeValues, sortSectionOnce,
    sectionRename, sectionState, sectionRestore, oldHeadingsPlan, importOldHeadings, declineOldHeadings, oldHeadingsState, sectionize, sectionChips, sectionList, _fold: _foldEl, SEC_COLORS,
    _valid, _fresh, LS_KEY,
  };
})();
