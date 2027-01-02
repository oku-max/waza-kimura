// ═══ WAZA KIMURA — Journal（Murmurs）v52.697 ═══
//
// 気になったことをその場でメモする。あとから読み返せる。
// 「⑂ ここから育てる」は v53.198 で廃止（オーナー「そもそも廃止でいいや」）。保存済みの記録の from は消さない（読まないだけ）。
//
// ── データ経路（CLAUDE.md ルール1のため明記）──
//  書き込み: Firestore users/{uid}/data/murmurs（新規doc・このファイルのみが触る）
//            localStorage 'wk_murmurs' / 'wk_murmur_tpls' / 'wk_murmur_pos'（新規キー）
//  読み取り: window.videos（サジェスト用・読むだけ）
//            window.POSITIONS / CATEGORIES / TECHNIQUE_BUILTIN（語彙・読むだけ）
//  既存の videos / notes / settings / カスタムビュー / タグマスターには一切書き込まない。
//  種類（v53.196）: 記録に kinds: [種類のid…]（付けたときだけ）。種類の一覧は Firestore users/{uid}/data/murmurKinds
//            と localStorage 'wk_murmur_kinds'。一覧を変えても記録は書き換えない（外した種類の id も記録に残る）。
//  行き先（v53.360・オーナー決定 mock-murmur-flow.html）: 記録に dest: {k, at, …}（選んだときだけ・無い＝未整理）。下の「行き先」の節。
//  動画パネルから書いた記録には ref: { vid, t, title }（どの動画の何秒を見ながら書いたか・v53.025）を足す。読むだけで動画には書かない。

// ─────────────────────────────── state
let _data  = [];     // 記録の配列（新しい順）
let _tpls  = [];     // 自作テンプレート
let _ready = false;  // クラウドの状態を確実に把握できたか（把握前は保存しない）
let _allowEmptySave = false; // ユーザーが明示的に全部消したときだけ空保存を許す
let _editingId = null;
let _editTags = new Set();   // 編集中のタグ（保存するとこれがそのまま入る）
let _editDropped = new Set(); // 編集中に手で外したタグ（本文から再検出しても戻さない）
let _rmTags = new Set();   // 検出されたが手で外したタグ
let _addTags = new Set();  // 手で足したタグ
let _resurfId = null;
let _cKinds = new Set();     // 書く窓で選んだ種類
let _iKinds = new Set();     // 上の書く欄で選んだ種類
let _editKinds = new Set();  // 編集中の種類
let _vref = null;     // 動画パネルから書くとき、その動画と押した瞬間の再生位置 { vid, t, title }（v53.025）

const LS_DATA = 'wk_murmurs';
const LS_TPLS = 'wk_murmur_tpls';
const LS_POS  = 'wk_murmur_pos';   // 端末ごとの見た目設定（クラウド同期しない）
const LS_REM  = 'wk_murmur_remind'; // 端末ごとのリマインド設定（クラウド同期しない）
const LS_VIEW = 'wk_murmur_view';  // 端末ごとの一覧の見せ方（クラウド同期しない）

// 一覧の見せ方。端末ローカルのみ。_data には一切触れない。
const _view = { mode: 'list', sort: 'desc' };
try {
  const v = JSON.parse(localStorage.getItem(LS_VIEW) || '{}');
  if (v.mode === 'list' || v.mode === 'sheet') _view.mode = v.mode;
  if (v.sort === 'asc' || v.sort === 'desc') _view.sort = v.sort;
} catch (e) {}
function _saveView() { try { localStorage.setItem(LS_VIEW, JSON.stringify(_view)); } catch (e) {} }

// 絞り込み。画面だけの状態で、保存もクラウド同期もしない（開くたびに全件から始まる）。
const _flt = { q: '', tag: '', from: '', to: '', star: false, kind: '' };
let _tab = 'todo';   // 未整理（todo）／追っている課題（issue）／すべて（all）。画面だけの状態（保存しない）
let _fltOpen = false;
const _fltNarrow = () => !!(_flt.q || _flt.tag || _flt.from || _flt.to);   // ★のみ を除いた絞り込み数
const _fltCount = () => [_flt.q, _flt.tag, _flt.from, _flt.to].filter(Boolean).length;
const _fltActive = () => _fltNarrow() || _flt.star || !!_flt.kind;

// 上の入力欄（つぶやく）の状態
let _draft = '';
const _iAdd = new Set();   // 手で足したタグ
const _iRm  = new Set();   // 検出されたが手で外したタグ

const PRESET_TPLS = [
  { k:'p_practice', nm:'今日の練習したこと', preset:true, pinned:true,
    body:'やったこと：\n効いた：\n効かなかった：\n次に試す：' },
  { k:'p_daily',    nm:'今日の記録', preset:true, pinned:true,
    body:'今日どうだった：\n覚えておきたいこと：' },
  { k:'p_video',    nm:'動画を見て', preset:true, pinned:true,
    body:'気になったところ：\n次の練習で試すこと：' },
  { k:'p_problem',  nm:'課題', preset:true, pinned:false,
    body:'うまくいかないこと：\n原因かもしれないこと：' },
  { k:'p_try',      nm:'試したい', preset:true, pinned:false,
    body:'試したいこと：\nどの場面で：' },
  { k:'p_win',      nm:'うまくいった', preset:true, pinned:false,
    body:'うまくいったこと：\nなぜ効いたと思うか：' }
];
const PIN_MAX = 3;

const _esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const _uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const _t   = (k, fb) => (window.t ? window.t(k, fb) : fb);
const $m   = s => document.querySelector(s);
const $$m  = s => [...document.querySelectorAll(s)];

// ─────────────────────────────── 種類（v53.196・オーナー決定）
// つぶやきを後で見返すための仕分け。タグ（技の名前）とは別。1件にいくつでも付けられ、付けなくてもよい。
// 一覧はユーザーが足す・名前を変える・外すことができる。何も変えていなければ既定の4つ（クラウドにも書かない）。
// 記録には id を入れる（名前を変えても記録は書き換えない）。外した種類は del:true で一覧に残す（同じ名前を足すと戻る）。
const LS_KINDS = 'wk_murmur_kinds';
const DEFAULT_KINDS = [
  { id: 'k_problem', name: '課題' },
  { id: 'k_good',    name: 'よかったこと' },
  { id: 'k_tip',     name: 'コツ・発見' },
  { id: 'k_todo',    name: 'やること' }
];
const _KIND_ID_OK = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(id);
let _kinds = null;        // { list, at, uid } … null なら既定
let _kindsUid = null;     // いまログインしているアカウント（クラウドを読んだとき分かる）
function _kindsClean(list) {
  if (!Array.isArray(list)) return null;
  const seen = new Set();
  const out = [];
  list.forEach(k => {
    if (!k || !_KIND_ID_OK(k.id) || seen.has(k.id)) return;
    const name = String(k.name || '').trim().slice(0, 30);
    if (!name) return;
    seen.add(k.id);
    out.push(k.del ? { id: k.id, name, del: true } : { id: k.id, name });
  });
  return out;
}
try {
  const o = JSON.parse(localStorage.getItem(LS_KINDS) || 'null');
  const list = o && _kindsClean(o.list);
  if (list) _kinds = { list, at: Number(o.at) || 0, uid: o.uid || null };
} catch (e) {}
const _kindList  = () => (_kinds ? _kinds.list : DEFAULT_KINDS);
const _liveKinds = () => _kindList().filter(k => !k.del);
const _kindOf    = id => _liveKinds().find(k => k.id === id) || null;
// 既定の名前のままのものだけ英語表示で訳す。ユーザーが付けた名前は訳さない
const _kindTxt = k => {
  const d = DEFAULT_KINDS.find(x => x.id === k.id);
  return (d && d.name === k.name) ? _esc(k.name) : `<span data-user-text>${_esc(k.name)}</span>`;
};
function _kindsSaveLocal() { try { localStorage.setItem(LS_KINDS, JSON.stringify(_kinds)); } catch (e) {} }
function _kindsSet(list) {
  _kinds = { list: _kindsClean(list) || [], at: Date.now(), uid: _kindsUid || (_kinds && _kinds.uid) || null };
  _kindsSaveLocal();
  window._murmurKindsPush?.({ list: _kinds.list, at: _kinds.at });
}
// firebase.js から。新しい方（at）を採る。手元の方が新しければ（同じアカウントの分だけ）送る分を返す
window._murmursKindsApplyRemote = function (cloud, uid, initial) {
  _kindsUid = uid;
  const cl = cloud && _kindsClean(cloud.list);
  const cAt = cl ? (Number(cloud.at) || 0) : 0;
  const mine = (_kinds && (!_kinds.uid || _kinds.uid === uid)) ? _kinds : null;   // ほかのアカウントの控えは使わない
  let push = null;
  if (cl && (!mine || cAt >= (mine.at || 0))) {
    _kinds = { list: cl, at: cAt, uid };
  } else if (mine) {
    _kinds = { ...mine, uid };
    if (initial && mine.at > cAt) push = { list: mine.list, at: mine.at };
  } else {
    _kinds = null;
  }
  if (_kinds) _kindsSaveLocal(); else { try { localStorage.removeItem(LS_KINDS); } catch (e) {} }
  if (!_liveKinds().some(k => k.id === _flt.kind)) _flt.kind = '';
  if (document.getElementById('murmursTab')) renderMurmurs();
  return push;
};
window._murmursGetKinds = () => (_kinds ? { list: _kinds.list, at: _kinds.at } : null);   // バックアップ用
// 復元: 足し合わせるだけ（今の一覧に無い id だけ足す・今ある種類の名前や外した印は変えない）
window._murmursKindsRestore = function (entry) {
  const add = entry && _kindsClean(entry.list);
  if (!add || !add.length) return;
  const have = new Set(_kindList().map(k => k.id));
  const more = add.filter(k => !have.has(k.id));
  if (more.length) _kindsSet([..._kindList(), ...more]);
};

// 種類を選ぶ行（書く欄・書く窓・編集で同じ部品）
function _kindRowHTML(set, key) {
  const ks = _liveKinds();
  if (!ks.length) return '';
  return `<div class="mm-kinds" data-mm-kset="${key}"><span class="mm-kinds-lbl">種類</span>${ks.map(k =>
    `<button type="button" class="mm-kchip" data-mm-kind="${_esc(k.id)}" aria-pressed="${set.has(k.id)}">${_kindTxt(k)}</button>`).join('')}</div>`;
}
function _bindKindRow(set, key) {
  $$m(`[data-mm-kset="${key}"] [data-mm-kind]`).forEach(b => b.onclick = () => {
    const id = b.dataset.mmKind;
    if (set.has(id)) set.delete(id); else set.add(id);
    b.setAttribute('aria-pressed', String(set.has(id)));
  });
}
// 記録に付いている種類（一覧から外したものは出さない＝記録には残っている）
const _kindsOfRec = m => (Array.isArray(m.kinds) ? m.kinds : []).map(_kindOf).filter(Boolean);
const _kindBadgesHTML = m => _kindsOfRec(m).map(k => `<span class="mm-kind-b">${_kindTxt(k)}</span>`).join('');
// 選んだ種類を記録の形にする（一覧の順・知らない id は入れない）
const _kindsArr = set => _liveKinds().filter(k => set.has(k.id)).map(k => k.id);

// ─────────────────────────────── 保存
let _saveTimer = null;

function _saveLocal() {
  try {
    localStorage.setItem(LS_DATA, JSON.stringify(_data));
    localStorage.setItem(LS_TPLS, JSON.stringify(_tpls));
  } catch (e) { console.warn('[murmurs] local save failed:', e); }
}

function _save() {
  _saveLocal();                       // ローカルは即時（オフラインでも消えないように）
  clearTimeout(_saveTimer);
  _saveTimer = setTimeout(_flushNow, 500);
}

function _flushNow() {
  clearTimeout(_saveTimer);
  _saveTimer = null;
  // クラウドの状態を把握できていないうちは絶対に書かない（空上書き事故の防止）
  if (!_ready) { console.warn('[murmurs] save skipped: cloud state unknown'); return; }
  // 非空 → 空 の上書きは、ユーザーが明示的に消したときだけ許す
  if (!_data.length && !_allowEmptySave) {
    console.warn('[murmurs] empty save skipped');
    return;
  }
  _allowEmptySave = false;
  window._firebaseSaveMurmurs?.({ data: _data, tpls: _tpls });
}

const _flush = () => { if (_saveTimer) _flushNow(); };
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') _flush(); });
window.addEventListener('pagehide', _flush);
window.addEventListener('beforeunload', _flush);

window._murmursHasPendingSave = () => !!_saveTimer;
window._murmursGetData = () => _data;   // バックアップ用に公開
window._murmursIsReady = () => _ready;  // クラウドの状態を把握できたか（Dashboard の AI のまとめは把握してから作る）
// Dashboard（v53.328）から: 種類の一覧（読むだけ）と、1行だけ書き足す（ふだんの「書く」と同じ _commit を通る＝足すだけ）
window.wkMurmurKinds = () => _liveKinds().map(k => ({ id: k.id, name: k.name }));
window.wkMurmurQuickAdd = function(body) {
  body = String(body || '').trim(); if (!body) return null;
  const rec = _commit(body, detectTags(body).map(v => v.label), null, null, []);   // v53.359 までは辞書の行そのものを入れていて、タグが [object Object] になっていた
  try { renderMurmurs(); } catch (e) {}
  return rec;
};
window.wkMurmurMatch = tags => matchVideos(tags);
window._murmursGetTpls = () => _tpls;

// ── ライフサイクル（firebase.js から呼ばれる）──
window._murmursInitForUser = function () {
  clearTimeout(_saveTimer); _saveTimer = null;
  _ready = false; _allowEmptySave = false;
  _loadLocal();            // クラウドが来るまではローカルキャッシュを見せる
  renderMurmurs();
};

// ログアウト時。ここで保存を起こしてはいけない（v52.541 の教訓）
window._murmursClear = function () {
  clearTimeout(_saveTimer); _saveTimer = null;   // 残留タイマーを先に殺す
  _kindsUid = null;
  _ready = false; _allowEmptySave = false;
  _data = []; _tpls = [];
  _editingId = null;
  renderMurmurs();
};

window._murmursLoadFromRemote = function (payload) {
  if (_saveTimer) return;   // ローカルに未送信の変更があるなら上書きしない
  const data = Array.isArray(payload?.data) ? payload.data : [];
  const tpls = Array.isArray(payload?.tpls) ? payload.tpls : [];
  // リモートが空でローカルに中身があるときは採用しない（消失防止）
  if (!data.length && _data.length) { _ready = true; return; }
  _data = _fixTags(data);
  _tpls = tpls;
  _ready = true;
  _saveLocal();
  renderMurmurs();
  setTimeout(() => window._murmursMaybeRemind?.(), 1200);
};

// クラウドにまだ doc が無い（初回利用）と確定したときに呼ばれる
window._murmursMarkReady = function () {
  _ready = true;
  setTimeout(() => window._murmursMaybeRemind?.(), 1200);
  // ローカルにだけ中身があるなら、それをクラウドへ上げる
  if (_data.length) _save();
};

// v53.328〜359 に Dashboard から書いた記録は、タグが名前ではなく辞書の行（{label,…}）で入っている。名前に直して読む（次に保存したときに直る・タグは減らさない）
function _fixTags(list) {
  list.forEach(m => { if (m && Array.isArray(m.tags) && m.tags.some(t => t && typeof t === 'object')) m.tags = m.tags.map(t => (t && typeof t === 'object') ? t.label : t).filter(Boolean); });
  return list;
}

function _loadLocal() {
  try {
    const d = localStorage.getItem(LS_DATA);
    _data = d ? JSON.parse(d) : [];
    const t = localStorage.getItem(LS_TPLS);
    _tpls = t ? JSON.parse(t) : [];
  } catch (e) { _data = []; _tpls = []; }
  if (!Array.isArray(_data)) _data = [];
  _fixTags(_data);
  if (!Array.isArray(_tpls)) _tpls = [];
}

// ─────────────────────────────── 語彙（tag-master.js から組み立てる）
let _vocab = null;
function _buildVocab() {
  const out = [];
  const push = (label, kind, terms) => {
    const set = new Set([label, ...(terms || [])].filter(Boolean).map(s => String(s).toLowerCase()));
    if (label) out.push({ label, kind, terms: [...set] });
  };
  // 語彙も検索辞書（SEARCH_DICT）の1枚から作る（v52.824。表を増やさない）
  (window.SEARCH_DICT || []).forEach(row => push(row[0], 'tech', row.slice(1)));
  // ユーザーが動画に付けた #タグも語彙に入れる
  const seen = new Set(out.map(v => v.label));
  (window.videos || []).forEach(v => {
    (v.tags || []).forEach(tg => {
      if (tg && !seen.has(tg)) { seen.add(tg); push(tg, 'tag', []); }
    });
  });
  return out;
}
const _getVocab = () => (_vocab ||= _buildVocab());

// 画面に出すタグ一覧。層（ポジション/カテゴリ/技/#タグ）で分けず、
// 「実際に動画に付いている語」を件数つきの1本のリストにする。
// 手持ちが0本の語は出さない（辞書を見せても選ぶ意味がないため）。
let _tagIdx = null;
function _tagIndex() {
  if (_tagIdx) return _tagIdx;
  const count = new Map();
  (window.videos || []).forEach(v => {
    if (v.archived) return;
    new Set(_videoTags(v)).forEach(t => { if (t) count.set(t, (count.get(t) || 0) + 1); });
  });
  _tagIdx = [...count.entries()]
    .map(([label, n]) => ({ label, n }))
    .sort((a, b) => b.n - a.n || a.label.localeCompare(b.label, 'ja'));
  return _tagIdx;
}
const _tagCount = l => _tagIndex().find(x => x.label === l)?.n ?? 0;
window._murmursResetVocab = () => { _vocab = null; _tagIdx = null; };  // 動画やタグが増えたら呼ぶ

// 本文から語彙を検出。長い語を優先し、それに含まれる短い語は落とす
// （「シザースイープ」を拾ったら「スイープ」は出さない）
export function detectTags(text) {
  if (!text) return [];
  const low = String(text).toLowerCase();
  const hits = _getVocab().filter(v => v.terms.some(term => term.length >= 2 && low.includes(term)));
  return hits.filter(h => !hits.some(o =>
    o !== h && o.label.length > h.label.length && o.label.includes(h.label)));
}

// ─────────────────────────────── サジェスト
// その名前がついた動画を全部出す。攻め／守りといった中身での選り分けはしない。
// タグは今の4つ＋新しいタググループ（tag-registry.js の allTagValues。読む場所を1つにする）
function _videoTags(v) {
  if (window.tagRegistry && window.tagRegistry.allTagValues) return window.tagRegistry.allTagValues(v);
  return [...(v.pos || []), ...(v.cat || []), ...(v.tb || []), ...(v.tags || [])];
}
// 埋もれ度 — 再生していない × 追加が古い ほど高い
function _buried(v) {
  const pc = v.playCount || 0;
  const base = pc === 0 ? 1000 : pc <= 1 ? 400 : 0;
  const t = Date.parse(v.addedAt || '') || Date.now();
  const days = Math.max(0, (Date.now() - t) / 86400000);
  return base + Math.min(days, 1095);
}
export function matchVideos(tags) {
  if (!tags || !tags.length) return [];
  const vocab = _getVocab();
  const terms = tags.flatMap(t => {
    const v = vocab.find(x => x.label === t);
    return v ? v.terms : [String(t).toLowerCase()];
  }).filter(s => s.length >= 2);

  return (window.videos || [])
    .filter(v => !v.archived)
    .filter(v => {
      const vt = _videoTags(v);
      if (tags.some(t => vt.includes(t))) return true;
      const title = String(v.title || '').toLowerCase();
      return terms.some(s => title.includes(s));
    })
    .sort((a, b) => _buried(b) - _buried(a));
}

// どこから来た動画か。連番タイトルだけでは何の教則か分からないため。
function _srcLine(v) {
  const ch = v.channel || v.ch || '';
  const pl = v.pl || '';
  if (!ch && !pl) return '';
  return `<span class="mm-rel-src">${
    ch ? `<span class="mm-rel-ch">${_esc(ch)}</span>` : ''}${
    ch && pl ? '<span class="mm-rel-sep">·</span>' : ''}${
    pl ? `<span class="mm-rel-pl">${_esc(pl)}</span>` : ''}</span>`;
}

function _buriedLabel(v) {
  const pc = v.playCount || 0;
  const t = Date.parse(v.addedAt || '');
  let when = '';
  if (t) {
    const mo = Math.floor((Date.now() - t) / 2592000000);
    when = mo >= 12 ? `${Math.floor(mo / 12)}年${mo % 12 ? (mo % 12) + 'ヶ月' : ''}前に追加`
         : mo >= 1  ? `${mo}ヶ月前に追加` : '今月追加';
  }
  return (pc === 0 ? '◇ 未再生' : `▷ ${pc}回`) + (when ? ' · ' + when : '');
}

// ─────────────────────────────── テンプレート
function _allTpls() { return [...PRESET_TPLS, ..._tpls]; }
function _pinned() {
  const pinKeys = _tpls.filter(t => t.pinned).map(t => t.k);
  const presetPins = PRESET_TPLS.filter(t => t.pinned && !_tpls.some(u => u.k === t.k));
  const overrides = _tpls.filter(t => t.pinned);
  // 自作の★を優先し、残り枠をプリセットの★で埋める
  return [...overrides, ...presetPins].slice(0, PIN_MAX);
}

// ─────────────────────────────── 日付
function _fmtDate(ts) {
  const d = new Date(ts);
  if (isNaN(d)) return '';
  const now = new Date();
  const sameYear = d.getFullYear() === now.getFullYear();
  const md = `${d.getMonth() + 1}/${d.getDate()}`;
  return sameYear ? md : `${String(d.getFullYear()).slice(2)}/${md}`;
}

// シート表示用。何年の何時だったかまで出す。
function _fmtDateTime(ts) {
  const d = new Date(ts);
  if (isNaN(d)) return '';
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

// ─────────────────────────────── リマインド（アプリ内のみ）
// 通知APIは使わない。アプリを開いたときに、条件が揃っていれば上部に1本出すだけ。
//   ・設定がON
//   ・指定した時刻を過ぎている
//   ・今日まだ書いていない
//   ・今日まだ出していない（「今はいい」を押したらその日は出さない）
const REM_DEFAULT = { on: true, hour: 19, everyDays: 1, lastShown: '', lastSnoozed: '' };
const _rem = { ...REM_DEFAULT };
try { Object.assign(_rem, JSON.parse(localStorage.getItem(LS_REM) || '{}')); } catch (e) {}
function _saveRem() { try { localStorage.setItem(LS_REM, JSON.stringify(_rem)); } catch (e) {} }
window._murmursGetRemind = () => ({ ..._rem });
// 他のタブで設定を変えた場合や、外から設定したい場合の入口。
// localStorage を直接書いても読み込み済みの _rem には届かないため。
window._murmursSetRemind = function (o) {
  Object.assign(_rem, o || {});
  _saveRem();
  return { ..._rem };
};
window.addEventListener('storage', e => {
  if (e.key !== LS_REM || !e.newValue) return;
  try { Object.assign(_rem, JSON.parse(e.newValue)); } catch (err) {}
});

const _today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};
const _wroteToday = () => _data.some(m => {
  const t = new Date(m.ts);
  const n = new Date();
  return t.getFullYear() === n.getFullYear() && t.getMonth() === n.getMonth() && t.getDate() === n.getDate();
});

function _remDue() {
  if (!_rem.on) return false;
  const today = _today();
  if (_rem.lastShown === today || _rem.lastSnoozed === today) return false;
  if (new Date().getHours() < (_rem.hour ?? 19)) return false;
  if (_wroteToday()) return false;
  // 「◯日おき」: 前回出した日から間隔が空いているか
  const every = Math.max(1, _rem.everyDays || 1);
  if (every > 1 && _rem.lastShown) {
    const prev = new Date(_rem.lastShown);
    if (!isNaN(prev) && (Date.now() - prev.getTime()) / 86400000 < every) return false;
  }
  return true;
}

window._murmursMaybeRemind = function () {
  if (!_remDue()) return;
  const el = document.getElementById('mm-remind');
  if (el) return;                       // すでに出ている
  _rem.lastShown = _today(); _saveRem();

  const past = _data.length ? _data[Math.floor(Math.random() * _data.length)] : null;
  const bar = document.createElement('div');
  bar.id = 'mm-remind';
  bar.innerHTML = `
    <div class="mm-rm-main">
      <p class="mm-rm-q">今日、気になったことはありますか</p>
      ${past ? `<button class="mm-rm-past" id="mm-rm-past">
          <span class="mm-rm-past-l">${_esc(_agoLabel(past.ts))}のあなた</span>
          <span class="mm-rm-past-b">${_esc(String(past.body).split('\n')[0])}</span>
        </button>` : ''}
    </div>
    <div class="mm-rm-acts">
      <button class="mm-rm-ghost" id="mm-rm-later">今はいい</button>
      <button class="mm-rm-go" id="mm-rm-write">書く</button>
    </div>
    <button class="mm-rm-x" id="mm-rm-close" aria-label="閉じる">✕</button>`;
  const host = document.querySelector('.topbar');
  if (host && host.parentElement) host.parentElement.insertBefore(bar, host.nextSibling);
  else document.body.appendChild(bar);

  const close = () => bar.remove();
  document.getElementById('mm-rm-close').onclick = close;
  document.getElementById('mm-rm-later').onclick = () => {
    _rem.lastSnoozed = _today(); _saveRem(); close();
  };
  document.getElementById('mm-rm-write').onclick = () => { close(); openComposer(); };
  const pb = document.getElementById('mm-rm-past');
  if (pb && past) pb.onclick = () => {
    close();
    _resurfId = past.id;
    window.switchTab?.('murmurs');
    setTimeout(() => _flashRow(past.id, true), 200);
  };
};

function _agoLabel(ts) {
  const days = Math.floor((Date.now() - Date.parse(ts)) / 86400000);
  if (days >= 365) return `${Math.floor(days / 365)}年前`;
  if (days >= 30)  return `${Math.floor(days / 30)}ヶ月前`;
  if (days >= 1)   return `${days}日前`;
  return '今日';
}

// ─────────────────────────────── UI: 常駐ボタン
// 書くボタンの記号。絵文字だと環境で色付きになって他のUIから浮くため、
// 単色の SVG にする。currentColor なので周りの文字色にそのまま従う。
const ICON_JOURNAL =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" ' +
  'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
  '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5Z"/>' +
  '<path d="M8 7h8M8 11h6"/></svg>';
window._murmursIcon = ICON_JOURNAL;   // 動画パネル側からも同じ記号を使う

// 書くボタンの置き場所
//   off    … 出さない（N キーだけ）
//   header … ヘッダー右端（アカウントボタンの隣）
//   br/bl/tr/tl … 画面の四隅に浮かせる
const POS_OPTS = [
  ['header','ヘッダー右端'],['br','右下'],['bl','左下'],
  ['tr','右上'],['tl','左上'],['off','出さない']
];
function _ensureFab() {
  let b = document.getElementById('mm-fab');
  if (!b) {
    b = document.createElement('button');
    b.id = 'mm-fab';
    b.type = 'button';
    b.title = 'Journal に書く（N）';
    b.setAttribute('aria-label', 'Journal に書く');
    b.innerHTML = ICON_JOURNAL;
    b.onclick = () => openComposer();
  }
  _placeFab(window._murmursGetPos(), b);
}
function _placeFab(pos, b) {
  b = b || document.getElementById('mm-fab');
  if (!b) return;
  document.body.dataset.mmPos = pos;
  const slot = document.querySelector('.tb-row-logo');
  const parent = (pos === 'header' && slot) ? slot : document.body;
  if (b.parentElement !== parent) parent.appendChild(b);
  // ヘッダーではアカウントボタンの手前に置く
  if (parent === slot) {
    const acct = document.getElementById('acct-btn');
    if (acct && acct.previousElementSibling !== b) slot.insertBefore(b, acct);
  }
  window._rndEnsureBtn?.();   // ランダムボタンを Journal ボタンの左に並べ直す
}
window._murmursSetPos = function (pos) {
  try { localStorage.setItem(LS_POS, pos); } catch (e) {}
  _placeFab(pos);
  $$m('[data-mm-pos-btn]').forEach(x =>
    x.setAttribute('aria-pressed', String(x.dataset.mmPosBtn === pos)));
};
window._murmursGetPos = () => localStorage.getItem(LS_POS) || 'header';

// ─────────────────────────────── UI: コンポーザ
function _ensureComposer() {
  if (document.getElementById('mm-composer')) return;
  const wrap = document.createElement('div');
  wrap.innerHTML = `
    <div id="mm-scrim"></div>
    <div id="mm-composer" role="dialog" aria-label="Journal に書く">
      <div class="mm-cp-hd">
        <h2 id="mm-cp-title">Journal</h2>
        <span class="mm-cp-sub" id="mm-cp-sub"></span>
        <button class="mm-x" id="mm-cp-close" aria-label="閉じる">✕</button>
      </div>
      <div id="mm-cp-vref"></div>
      <textarea id="mm-cp-text" placeholder="気になることをメモ"></textarea>
      <div id="mm-cp-kinds"></div>
      <div class="mm-cp-tpl" id="mm-cp-tpl"></div>
      <div class="mm-cp-det" id="mm-cp-det"></div>
      <div class="mm-cp-ft">
        <span class="mm-hint">⌘ + Enter</span>
        <button class="mm-lnk" id="mm-cp-all">すべて見る</button>
        <button class="mm-btn-go" id="mm-cp-post" disabled>書く</button>
      </div>
    </div>`;
  while (wrap.firstElementChild) document.body.appendChild(wrap.firstElementChild);

  const txt = $m('#mm-cp-text');
  txt.addEventListener('input', () => {
    $m('#mm-cp-post').disabled = !txt.value.trim();
    _renderDetect();
  });
  txt.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); _post(); }
  });
  $m('#mm-cp-close').onclick = closeComposer;
  $m('#mm-scrim').onclick = closeComposer;
  $m('#mm-cp-post').onclick = _post;
  $m('#mm-cp-all').onclick = () => { closeComposer(); window.switchTab?.('murmurs'); };
}

export function openComposer(_unused, opts) {   // 1つ目の引数（前は育てる元の id）は使わない
  _ensureFab(); _ensureComposer();
  _resetComposer();
  // 動画パネルから開いたとき: その動画と、押した瞬間の再生位置を記録に付ける（✕ で外せる）
  if (opts && opts.ref && opts.ref.vid) _vref = { vid: String(opts.ref.vid), t: Number.isFinite(opts.ref.t) ? opts.ref.t : null, title: String(opts.ref.title || '') };
  _renderVref();
  _renderQuickTpl();
  _renderDetect();
  const ck = $m('#mm-cp-kinds');
  if (ck) { ck.innerHTML = _kindRowHTML(_cKinds, 'cp'); _bindKindRow(_cKinds, 'cp'); }
  $m('#mm-composer').classList.add('open');
  $m('#mm-scrim').classList.add('open');
  setTimeout(() => $m('#mm-cp-text')?.focus(), 30);
}

export function closeComposer() {
  $m('#mm-composer')?.classList.remove('open');
  $m('#mm-scrim')?.classList.remove('open');
  const t = $m('#mm-cp-title'); if (t) t.textContent = 'Journal';
  const s = $m('#mm-cp-sub');   if (s) s.textContent = '';
}

function _resetComposer() {
  const txt = $m('#mm-cp-text');
  if (txt) txt.value = '';
  _rmTags.clear(); _addTags.clear(); _cKinds.clear(); _vref = null;
  const p = $m('#mm-cp-post'); if (p) p.disabled = true;
  _renderVref();
}
function _fmtSec(t) { t = Math.max(0, Math.floor(t)); const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`; }
// 記録に付いている動画（m.ref）の見出し。今の動画の名前を優先し、消えていれば書いたときの名前
function _vrefLabel(ref) {
  const v = (window.videos || []).find(x => x.id === ref.vid);
  const name = (v && v.title) || ref.title || '動画';
  return { name, at: Number.isFinite(ref.t) ? _fmtSec(ref.t) : '', gone: !v };
}
function _renderVref() {
  const el = $m('#mm-cp-vref'); if (!el) return;
  if (!_vref) { el.innerHTML = ''; el.classList.remove('on'); return; }
  const L = _vrefLabel(_vref);
  el.classList.add('on');
  el.innerHTML = `<span class="mm-vref-ic">🎬</span><span class="mm-vref-nm">${_esc(L.name)}</span>${L.at ? `<span class="mm-vref-at">${L.at}</span>` : ''}<button class="mm-vref-x" title="動画のリンクを付けない">✕</button>`;
  el.querySelector('.mm-vref-x').onclick = () => { _vref = null; _renderVref(); };
}

function _liveTags() {
  const txt = $m('#mm-cp-text');
  const auto = detectTags(txt ? txt.value : '').map(v => v.label).filter(l => !_rmTags.has(l));
  return [...new Set([...auto, ..._addTags])];
}

function _renderQuickTpl() {
  const el = $m('#mm-cp-tpl'); if (!el) return;
  el.innerHTML = _pinned().map(t =>
      `<button class="mm-tplbtn" data-mm-tpl="${_esc(t.k)}">${_esc(t.nm)}</button>`).join('') +
    `<button class="mm-tplbtn more" id="mm-tpl-more">…テンプレ一覧</button>`;
  $$m('[data-mm-tpl]').forEach(b => b.onclick = () => _applyTpl(b.dataset.mmTpl));
  $m('#mm-tpl-more').onclick = () => window._murmursOpenTplList();
}

function _applyTpl(k) {
  const t = _allTpls().find(x => x.k === k); if (!t) return;
  const txt = $m('#mm-cp-text');
  txt.value = t.body;
  txt.focus();
  txt.setSelectionRange(txt.value.length, txt.value.length);
  $m('#mm-cp-post').disabled = !txt.value.trim();
  _renderDetect();
}

// 検出チップ。本数を添えて「広い言葉かどうか」をその場で見せる
function _detChip(label, manual, pfx) {
  const n = _tagCount(label);
  const broad = n > 200;
  return `<span class="mm-det-chip${manual ? ' manual' : ''}${broad ? ' broad' : ''}"${
    broad ? ' title="広い言葉です。外すか、もっと具体的な言葉に替えられます"' : ''}>#${_esc(label)}<span class="mm-chip-n">${n}</span><button class="mm-det-x" data-mm-${pfx || ''}${manual ? 'unadd' : 'drop'}="${_esc(label)}" aria-label="外す">×</button></span>`;
}

function _renderDetect() {
  const el = $m('#mm-cp-det'); if (!el) return;
  const txt = $m('#mm-cp-text');
  const auto = detectTags(txt ? txt.value : '').filter(v => !_rmTags.has(v.label));
  const tags = _liveTags();
  const vids = matchVideos(tags);

  if (!tags.length) {
    el.innerHTML = (txt && txt.value.trim())
      ? `<span class="mm-det-idle">技やポジションの名前を書くと、関連動画が出ます</span>
         <button class="mm-det-add" id="mm-det-add">＋ タグ</button>`
      : '';
  } else {
    el.innerHTML =
      `<span class="mm-det-lbl">検出</span>` +
      auto.map(v => _detChip(v.label, false)).join('') +
      [..._addTags].map(l => _detChip(l, true)).join('') +
      `<button class="mm-det-add" id="mm-det-add">＋</button>` +
      (vids.length ? `<button class="mm-det-vids" id="mm-det-vids">▸ 関連動画 ${vids.length}本</button>` : '');
  }
  $$m('#mm-cp-det [data-mm-drop]').forEach(b => b.onclick = () => { _rmTags.add(b.dataset.mmDrop); _renderDetect(); });
  $$m('#mm-cp-det [data-mm-unadd]').forEach(b => b.onclick = () => { _addTags.delete(b.dataset.mmUnadd); _renderDetect(); });
  const add = $m('#mm-det-add'); if (add) add.onclick = () => window._murmursOpenTagPicker();
  const dv = $m('#mm-det-vids'); if (dv) dv.onclick = () => window._murmursShowRelated(_liveTags());
}

// ─────────────────────────────── 行き先（v53.360・オーナー「つぶやきがつぶやきでおわってる」→ 見本 mock-murmur-flow.html「この形で進めましょう」）
// 書いたものは「未整理」に入り、あとで行き先を1つ選ぶ。記録に dest を足すだけ（本文・タグ・種類は変えない）。無い＝未整理。
//   issue … 課題として追う（done = 解決した時刻）   close … 済み
//   vid   … 動画の場面に結びつける {vid, t?, title, label?}（動画には書かない・動画パネルが読んで出す）
//   loop  … ループにする {did, vid, title}（いつものループを作るカードで1件作る。作らずに閉じたら行き先は付かない）
//   goal  … Dashboard の自由なパーツに1項目足す {cid, iid, name}（Dashboard が出るオーナーだけ）
// 「元に戻す」は dest を消すだけ。作ったループ・足した項目はそのまま残る。
const DESTS = [
  { k: 'issue', ic: '🎯', n: '課題として追う', s: '「解決した」を押すまで、追っている課題に残り続ける' },
  { k: 'vid',   ic: '🎬', n: '動画・ブックマークに結びつける', s: 'その動画を開くと、ブックマークの下にこのつぶやきが出る' },
  { k: 'loop',  ic: '↻', n: 'ループにする', s: '練習する区間として Picks に入る' },
  { k: 'goal',  ic: '⭐', n: '目標・覚えたいことに入れる', s: 'Dashboard の自由なパーツに1項目として足す', own: true },
  { k: 'close', ic: '✓', n: '済み', s: '書いて気が済んだもの。行き先なしで閉じる（消さない）' },
];
const _own = () => !!window.wkIsOwner?.();
const _dk = m => (m && m.dest && DESTS.some(d => d.k === m.dest.k)) ? m.dest.k : '';
const _inTab = m => _tab === 'all' ? true : _tab === 'issue' ? _dk(m) === 'issue' : !_dk(m);
const _md = t => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };
const _libV = id => (window.videos || []).find(v => v.id === id) || null;

function _destHTML(m) {
  const k = _dk(m), id = _esc(m.id), b = (act, txt, dim) => `<button class="mm-dc${dim ? ' dim' : ''}" data-mm-d="${act}" data-id="${id}">${txt}</button>`;
  if (!k) return `<div class="mm-dest">${b('open', '行き先を選ぶ ▸')}${(m.kinds || []).includes('k_problem') ? b('issue', '🎯 <span>課題として追う</span>', 1) : ''}${m.ref && m.ref.vid && _libV(m.ref.vid) ? b('ref', '🎬 <span>この場面に結びつける</span>', 1) : ''}${b('close', '✓ <span>済み</span>', 1)}</div>`;
  const d = m.dest, back = `<button class="mm-dundo" data-mm-d="undo" data-id="${id}">元に戻す</button>`;
  if (k === 'issue') return `<div class="mm-dest">${d.done ? `<span class="mm-dt t-done">✓ <span>解決した</span> ${_md(d.done)}</span><button class="mm-dundo" data-mm-d="unsolve" data-id="${id}">まだ追う</button>` : `<span class="mm-dt t-issue">🎯 <span>課題として追っている</span></span>${b('solve', '解決した')}${back}`}</div>`;
  if (k === 'close') return `<div class="mm-dest"><span class="mm-dt t-close">✓ <span>済み</span></span>${back}</div>`;
  let txt = '', gone = false;
  if (k === 'vid') { const v = _libV(d.vid); gone = !v; txt = `${v ? v.title : d.title}${Number.isFinite(d.t) ? ' ' + _fmtSec(d.t) : ''}${d.label ? ' ' + d.label : ''}`; }
  else if (k === 'loop') { const L = window.wkDrills?.item?.(d.did); gone = !L; txt = L ? L.title : d.title; }
  else { gone = !_own(); txt = d.name || ''; }
  return `<div class="mm-dest"><button class="mm-dt t-${k}${gone ? ' gone' : ''}" data-mm-d="go" data-id="${id}">${DESTS.find(x => x.k === k).ic} <span data-user-text>${_esc(txt)}</span></button>${back}</div>`;
}

// 変えるのは dest だけ。取り消しは、その後に行き先をまた変えていたら戻さない
function _setDest(id, dest, msg) {
  const m = _data.find(x => x.id === id); if (!m) return;
  const before = m.dest ? JSON.parse(JSON.stringify(m.dest)) : null;
  const put = d => { if (d) m.dest = d; else delete m.dest; m.updatedAt = Date.now(); _save(); _paintList(); window.wkMurmursVpRefresh?.(); window.wkDash?.murmurChanged?.(); };
  put(dest); const after = JSON.stringify(m.dest || null);
  if (msg) window.toastUndo?.(msg, () => { if (!_data.includes(m) || JSON.stringify(m.dest || null) !== after) { window.toast?.('戻せませんでした（その後に変わっています）'); return; } put(before); });
}
function _destAct(act, id) {
  const m = _data.find(x => x.id === id); if (!m) return;
  const now = Date.now();
  if (act === 'open') _openDest(m);
  else if (act === 'issue') _setDest(id, { k: 'issue', at: now }, '🎯 課題として追います');
  else if (act === 'close') _setDest(id, { k: 'close', at: now }, '✓ 済みにしました');
  else if (act === 'ref') _tieVid(m, _refScene(m));
  else if (act === 'solve') _setDest(id, { ...m.dest, done: now }, '✓ 解決した課題にしました');
  else if (act === 'unsolve') { const { done, ...d } = m.dest; _setDest(id, d, '🎯 課題として追います'); }
  else if (act === 'undo') _setDest(id, null, _dk(m) === 'loop' ? '未整理に戻しました（作ったループは残ります）' : _dk(m) === 'goal' ? '未整理に戻しました（Dashboard に足した項目は残ります）' : '未整理に戻しました');
  else if (act === 'go') _destGo(m);
}
function _destGo(m) {
  const d = m.dest;
  if (d.k === 'vid') { if (!_libV(d.vid)) { window.toast?.('この動画はライブラリにありません'); return; }
    if (Number.isFinite(d.t) && d.t >= 1 && window.vpOpenAt) window.vpOpenAt(d.vid, d.t); else window.openVPanel?.(d.vid); }
  else if (d.k === 'loop') { if (!window.wkDrills?.item?.(d.did)) { window.toast?.('このループは削除されています'); return; } window.wkDrillOpen?.(d.did); }
  else if (d.k === 'goal' && _own()) window.switchTab?.('dashboard');
}
// 行き先を選ぶ窓（Journal のほかの窓と同じ部品）
const _optHTML = (i, ic, n, s, user) => `<button class="mm-dopt" data-i="${i}"><i>${ic}</i><span><b${user ? ' data-user-text' : ''}>${_esc(n)}</b>${s ? `<small${user ? ' data-user-text' : ''}>${_esc(s)}</small>` : ''}</span></button>`;
function _choose(title, m, opts) {   // opts: [{ic, n, s?, user?, fn}]
  _openModal(title, `<div class="mm-dq" data-user-text>${_esc(m.body)}</div>${opts.map((o, i) => _optHTML(i, o.ic, o.n, o.s, o.user)).join('')}`);
  $$m('#mm-mbd .mm-dopt').forEach(b => b.onclick = () => { window._murmursCloseModal(); opts[+b.dataset.i].fn(); });
}
function _openDest(m) {
  const now = () => Date.now();
  const run = { issue: () => _destAct('issue', m.id), close: () => _destAct('close', m.id),
    vid: () => _pickScene(m, '動画に結びつける', 'この動画全体', s => _tieVid(m, s)),
    loop: () => _pickScene(m, 'ループにする', '始まりは動画パネルで決める', s => _makeLoop(m, s)),
    goal: () => { const ts = window.wkDash?.goalTargets?.() || [];
      _choose('どのパーツに入れますか', m, ts.map(t => ({ ic: '✎', n: t.title || '（題名なし）', s: t.isNew ? '新しく作る' : '', user: !t.isNew, fn: () => {
        const r = window.wkDash.goalAdd(t, m.body); if (r) _setDest(m.id, { k: 'goal', at: now(), ...r }, '⭐ Dashboard に足しました'); } }))); } };
  _choose('行き先を選ぶ', m, DESTS.filter(d => !d.own || _own()).map(d => ({ ic: d.ic, n: d.n, s: d.s, fn: run[d.k] })));
}
const _refScene = m => ({ vid: m.ref.vid, ...(Number.isFinite(m.ref.t) ? { t: m.ref.t } : {}) });
// 動画を選ぶ（今あるフィルターの窓）→ その動画のどこか（ブックマークの一覧）。読むだけ
function _pickScene(m, title, whole, fn) {
  const scene = vid => {
    const v = _libV(vid); if (!v) return;
    const sec = t => typeof t === 'number' ? t : String(t ?? '').split(':').map(Number).reduce((a, b) => a * 60 + (b || 0), 0);
    const bms = (v.bookmarks || []).map((b, i) => ({ i, t: sec(b.time), n: b.label || '' })).sort((a, b) => a.t - b.t);
    if (!bms.length) return fn({ vid });
    _choose(title, m, [{ ic: '🎬', n: whole, s: v.title, fn: () => fn({ vid }) },
      ...bms.map(b => ({ ic: '🔖', n: `${_fmtSec(b.t)} ${b.n}`, user: true, fn: () => fn({ vid, t: b.t, label: b.n, bm: b.i }) }))]);
  };
  const lib = () => {
    if (!window.uniOpenForNote) return;
    window._notesFcVideoCallback = vd => { window.uniClose?.(); scene(vd.videoId); };
    window.uniOpenForNote('__fc__', { fresh: true, onClose: () => { window._notesFcVideoCallback = null; } });
  };
  if (!(m.ref && m.ref.vid && _libV(m.ref.vid))) return lib();
  const L = _vrefLabel(m.ref);
  _choose(title, m, [{ ic: '🎬', n: `${L.name}${L.at ? ' ' + L.at : ''}`, s: '', user: true, fn: () => fn(_refScene(m)) },
    { ic: '🔖', n: 'この動画のほかの場面', fn: () => scene(m.ref.vid) }, { ic: '🔍', n: 'ほかの動画を選ぶ', fn: lib }]);
}
function _tieVid(m, s) {
  _setDest(m.id, { k: 'vid', at: Date.now(), vid: s.vid, ...(Number.isFinite(s.t) ? { t: s.t } : {}), title: _libV(s.vid)?.title || '', ...(s.label ? { label: s.label } : {}) }, '🎬 動画に結びつけました');
}
function _makeLoop(m, s) {
  window.wkDrillNewFor?.({ vid: s.vid, a: s.t || 0, bm: s.bm, title: m.body.split('\n')[0].trim().slice(0, 40),
    onDone: d => _setDest(m.id, { k: 'loop', at: Date.now(), did: d.id, vid: d.vid, title: d.title }) });
}
document.addEventListener('click', e => {
  const b = e.target.closest?.('[data-mm-d]'); if (!b) return;
  e.stopPropagation(); _destAct(b.dataset.mmD, b.dataset.id);
});

// ── 上の切り替えと、右の「追っている課題」「まとめ（AI）」 ──
function _paintDest() {
  const tb = $m('#mm-dtabs'); if (!tb) return;
  const todo = _data.filter(m => !_dk(m)).length, iss = _data.filter(m => _dk(m) === 'issue'), open = iss.filter(m => !m.dest.done);
  tb.innerHTML = [['todo', '未整理', todo ? `<b>${todo}</b>` : ''], ['issue', '追っている課題', open.length ? ` <i>${open.length}</i>` : ''], ['all', 'すべて', '']]
    .map(([k, n, c]) => `<button type="button" data-mm-tab="${k}" aria-pressed="${_tab === k}"><span>${n}</span>${c}</button>`).join('');
  $$m('#mm-dtabs [data-mm-tab]').forEach(b => b.onclick = () => { _tab = b.dataset.mmTab; _editingId = null; _paintList(); });
  const kb = $m('#mm-kbar'); if (kb) { kb.outerHTML = _kindBarHTML(); _bindKindBar(); }
  const sd = $m('#mm-side'); if (!sd) return;
  sd.classList.toggle('issue', _tab === 'issue');
  const by = (a, b) => (Date.parse(b.ts) || 0) - (Date.parse(a.ts) || 0), done = iss.filter(m => m.dest.done).sort((a, b) => b.dest.done - a.dest.done).slice(0, 3);
  const S = _own() ? window.wkDash?.lastSum?.() : null;
  sd.innerHTML = `<div class="mm-scard mm-scard-iss"><h3>追っている課題</h3>${[...open.sort(by), ...done].map(m => `<div class="mm-iss${m.dest.done ? ' ok' : ''}"><div><span data-user-text>${_esc(m.body)}</span><small>${_md(m.ts)}${m.dest.done ? ` → <span>解決した</span> ${_md(m.dest.done)}` : ''}</small></div>${m.dest.done ? '' : `<button class="mm-dc" data-mm-d="solve" data-id="${_esc(m.id)}">解決した</button>`}</div>`).join('') || '<p class="mm-note-s">追っている課題はありません</p>'}</div>`
    + (S && S.problems.length ? `<div class="mm-scard mm-scard-ai"><h3>つぶやきのまとめ（AI）<small>${_esc(S.label)}</small></h3>${S.problems.map((x, i) => `<div class="mm-iss"><div><span data-user-text>${_esc(x.text)}</span></div>${_aiTracked(S.id, x.text) ? '<span class="mm-dt t-issue">🎯 <span>追っている</span></span>' : `<button class="mm-dc" data-mm-ai="${i}">🎯 <span>課題として追う</span></button>`}</div>`).join('')}</div>` : '');
  $$m('#mm-side [data-mm-ai]').forEach(b => b.onclick = () => { window.wkMurmurTrackAi(S.id, S.problems[+b.dataset.mmAi].text); });
}
// AI のまとめの課題を追う: 課題の記録を1件足す。src を付けて、次の AI のまとめには渡さない（AI が書いた文を本人のつぶやきとして読ませない）
const _aiTracked = (sid, text) => _data.some(m => m.src && m.src.sum === sid && m.src.text === text && _dk(m) === 'issue');
window.wkMurmurAiTracked = _aiTracked;
window.wkMurmurTrackAi = function (sid, text) {
  if (_aiTracked(sid, text)) return;
  const tab = _tab;
  const rec = _commit(text, detectTags(text).map(v => v.label), null, null, _kindOf('k_problem') ? ['k_problem'] : []);
  rec.src = { sum: sid, text }; rec.dest = { k: 'issue', at: Date.now() };
  _tab = tab; _save(); _paintList(); window.wkDash?.murmurChanged?.();
  window.toast?.('🎯 課題として追います');
};
// Dashboard の「追っている課題」
window.wkMurmurIssues = () => _data.filter(m => _dk(m) === 'issue');
window.wkMurmurOpenIssues = () => { _tab = 'issue'; window.switchTab?.('murmurs'); };
window.wkMurmurSolve = id => _destAct('solve', id);
// 動画パネル: この動画に結びつけたつぶやき（ブックマーク・ループの下。無ければ何も出さない・読むだけ）
window.wkMurmursBoxHTML = function (vid) {
  const L = _data.filter(m => _dk(m) === 'vid' && m.dest.vid === vid).sort((a, b) => (a.dest.t ?? -1) - (b.dest.t ?? -1));
  if (!L.length) return '';
  return `<div class="vp-loops"><div class="vp-sec-hd vp-loops-hd" style="display:flex;align-items:center;width:100%"><span class="vp-lbl vp-loops-lbl">✎ つぶやき</span><span class="vp-fold-sum vp-loops-n"><span class="vp-fold-n">${L.length}件</span></span></div>
    <div class="vp-loops-body">${L.map(m => `<div class="vp-loop-row vp-mur-row">${Number.isFinite(m.dest.t) ? `<button class="vp-mur-t" onclick="window._vpDrillKit?.seek?.(${Number(m.dest.t)})">▶ ${_fmtSec(m.dest.t)}</button>` : ''}<span class="vp-mur-b" data-user-text="1">${_esc(m.body)}<small>${_esc(_fmtDate(m.ts))}</small></span></div>`).join('')}</div></div>`;
};
window.wkMurmursVpRefresh = function () {
  const vid = window.openVPanelId, el = vid && document.getElementById('vp-murs-' + vid); if (el) el.innerHTML = window.wkMurmursBoxHTML(vid);
};

// 追加はここ1本に集約する。_data の先頭に足すだけで、既存の要素は書き換えない。
function _commit(body, tags, from, ref, kinds) {
  const rec = {
    id: _uid(),
    ts: new Date().toISOString(),
    body, tags, star: false,
    updatedAt: Date.now()
  };
  if (from) rec.from = from;
  if (kinds && kinds.length) rec.kinds = kinds.slice();   // 種類（v53.196・付けたときだけ）
  if (ref) rec.ref = { vid: ref.vid, t: ref.t, title: ref.title };   // どの動画を見ながら書いたか（v53.025・新しい記録に足すだけ）
  _data.unshift(rec);
  if (_tab === 'issue') _tab = 'todo';   // 新しく書いたものは未整理に入るので、見える所へ
  _save();
  return rec;
}

function _post() {
  const txt = $m('#mm-cp-text');
  const body = (txt ? txt.value : '').trim();
  if (!body) return;
  const tags = _liveTags();
  _commit(body, tags, null, _vref, _kindsArr(_cKinds));
  _resetComposer();
  closeComposer();
  renderMurmurs();
  const n = matchVideos(tags).length;
  window.toast?.(n ? `書きました — 関連動画 ${n}本` : '書きました');
}

// 記録の 🎬 を押すと、その動画を書いたときの位置から開く（v53.025）
document.addEventListener('click', e => {
  const b = e.target.closest?.('[data-mm-vref]'); if (!b) return;
  const m = _data.find(x => x.id === b.dataset.mmVref); if (!m || !m.ref) return;
  e.stopPropagation();
  if (!(window.videos || []).some(v => v.id === m.ref.vid)) { window.toast?.('この動画はライブラリにありません'); return; }
  if (Number.isFinite(m.ref.t) && m.ref.t >= 1 && window.vpOpenAt) window.vpOpenAt(m.ref.vid, m.ref.t);
  else window.openVPanel?.(m.ref.vid);
});

// ─────────────────────────────── キーボード
document.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const el = document.activeElement;
  const typing = el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);
  if (e.key === 'Escape') {
    if ($m('#mm-composer')?.classList.contains('open')) { closeComposer(); return; }
    if ($m('#mm-modal')?.classList.contains('open')) { window._murmursCloseModal(); return; }
    if (_editingId) { _editingId = null; renderMurmurs(); }
    return;
  }
  if (typing) return;
  if (e.key !== 'n' && e.key !== 'N') return;
  // 他のオーバーレイが開いているときは邪魔しない
  if (document.querySelector('#fc-overlay.open, #vpanel.show, .n-sheet-overlay, #vp-panel.show')) return;
  if (window.openVPanelId) return;
  e.preventDefault();
  openComposer();
});

// ─────────────────────────────── 一覧
//
// 見せ方は2つ。どちらも同じ絞り込み結果を出す。
//   リスト … 1件ずつ縦に読む
//   シート … 表にして日時・タグを並べて見る
// ★ は「トップに固定」ではなく、ただの印。並びは変えず、★のみ ボタンで絞って見る。
// 絞り込みも見せ方も画面だけの状態で、_data には一切書き込まない。

function _tagOptions() {
  const c = new Map();
  _data.forEach(m => new Set(m.tags || []).forEach(t => { if (t) c.set(t, (c.get(t) || 0) + 1); }));
  return [...c.entries()].map(([label, n]) => ({ label, n }))
    .sort((a, b) => b.n - a.n || a.label.localeCompare(b.label, 'ja'));
}

// 絞り込み。_data は読むだけ。並べ替えも複製の上で行う（元配列はそのまま保存されるため触らない）。
function _filtered() {
  let list = _data.filter(_inTab);
  if (_flt.star) list = list.filter(m => m.star);
  if (_flt.kind) list = list.filter(m => Array.isArray(m.kinds) && m.kinds.includes(_flt.kind));
  if (_flt.tag)  list = list.filter(m => (m.tags || []).includes(_flt.tag));
  if (_flt.q) {
    const q = _flt.q.trim().toLowerCase();
    list = list.filter(m => String(m.body || '').toLowerCase().includes(q)
                         || (m.tags || []).some(t => String(t).toLowerCase().includes(q)));
  }
  if (_flt.from) {
    const t = new Date(_flt.from + 'T00:00:00').getTime();
    if (!isNaN(t)) list = list.filter(m => (Date.parse(m.ts) || 0) >= t);
  }
  if (_flt.to) {
    const t = new Date(_flt.to + 'T23:59:59.999').getTime();
    if (!isNaN(t)) list = list.filter(m => (Date.parse(m.ts) || 0) <= t);
  }
  const dir = _view.sort === 'asc' ? 1 : -1;
  const top = m => (_tab === 'issue' && m.dest.done ? 1 : 0);   // 「追っている課題」では、解決したものは下
  list.sort((a, b) => top(a) - top(b) || ((Date.parse(a.ts) || 0) - (Date.parse(b.ts) || 0)) * dir);
  return list;
}

export function renderMurmurs() {
  _ensureFab(); _ensureComposer(); _ensureModal();
  const root = document.getElementById('murmursTab');
  if (!root) return;

  if (_fltNarrow()) _fltOpen = true;   // 絞り込み中なら条件を見せたまま描き直す

  root.innerHTML = `
    <div class="mm-wrap">
      <div class="mm-hd">
        <h2>Journal</h2>
        <span class="mm-hd-sub">ふわっと思ったことをすぐ記録</span>
        <span class="mm-spacer"></span>
        <button class="mm-ghost" id="mm-btn-random">🎲 ランダムに1件</button>
        <button class="mm-ghost" id="mm-btn-tpl">⊞ テンプレート</button>
        <button class="mm-ghost" id="mm-btn-pos">⚙ 設定</button>
      </div>
      <div class="mm-cols">
        <div class="mm-col">
          ${_inlineHTML()}
          <div class="mm-dtabs" id="mm-dtabs"></div>
          ${_toolbarHTML()}
          ${_data.length ? _resurfHTML() : ''}
          <div id="mm-list"></div>
        </div>
        <div class="mm-side" id="mm-side"></div>
      </div>
    </div>`;

  $m('#mm-btn-random').onclick = _randomResurf;
  $m('#mm-btn-tpl').onclick = () => window._murmursOpenTplList();
  $m('#mm-btn-pos').onclick = () => window._murmursOpenPosSetting();
  _bindInline();
  _bindToolbar();
  _bindResurf();
  _paintList();
  window.wkMurmursVpRefresh?.();   // 動画パネルに出しているつぶやきも合わせる
}

// ── その場で書く欄 ──
function _inlineHTML() {
  return `
    <div class="mm-in">
      <textarea id="mm-in-text" rows="3" placeholder="ふわっと思ったことを書く…"></textarea>
      ${_kindRowHTML(_iKinds, 'in')}
      <div class="mm-in-ft">
        <button class="mm-in-tag" id="mm-in-tag" title="タグを付ける">＋ タグ</button>
        <span class="mm-in-det" id="mm-in-det"></span>
        <span class="mm-spacer"></span>
        <span class="mm-hint">⌘ + Enter</span>
        <button class="mm-btn-go" id="mm-in-post" disabled>つぶやく</button>
      </div>
    </div>`;
}

function _bindInline() {
  const ta = $m('#mm-in-text'); if (!ta) return;
  ta.value = _draft;                       // 描き直しをまたいでも書きかけを失わない
  const sync = () => { const b = $m('#mm-in-post'); if (b) b.disabled = !ta.value.trim(); };
  sync();
  ta.addEventListener('input', () => { _draft = ta.value; sync(); _renderInlineDet(); });
  ta.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); _postInline(); }
  });
  $m('#mm-in-post').onclick = _postInline;
  $m('#mm-in-tag').onclick = () => window._murmursOpenTagPicker('inline');
  _bindKindRow(_iKinds, 'in');
  _renderInlineDet();
}

function _iLiveTags() {
  const auto = detectTags(_draft).map(v => v.label).filter(l => !_iRm.has(l));
  return [...new Set([...auto, ..._iAdd])];
}

function _renderInlineDet() {
  const el = $m('#mm-in-det'); if (!el) return;
  const auto = detectTags(_draft).filter(v => !_iRm.has(v.label));
  el.innerHTML = auto.map(v => _detChip(v.label, false, 'i')).join('')
               + [..._iAdd].map(l => _detChip(l, true, 'i')).join('');
  $$m('#mm-in-det [data-mm-idrop]').forEach(b => b.onclick = () => { _iRm.add(b.dataset.mmIdrop); _renderInlineDet(); });
  $$m('#mm-in-det [data-mm-iunadd]').forEach(b => b.onclick = () => { _iAdd.delete(b.dataset.mmIunadd); _renderInlineDet(); });
}

function _postInline() {
  const ta = $m('#mm-in-text');
  const body = (ta ? ta.value : _draft).trim();
  if (!body) return;
  const tags = _iLiveTags();
  _commit(body, tags, null, null, _kindsArr(_iKinds));
  _draft = ''; _iAdd.clear(); _iRm.clear(); _iKinds.clear();
  renderMurmurs();
  const n = matchVideos(tags).length;
  window.toast?.(n ? `つぶやきました — 関連動画 ${n}本` : 'つぶやきました');
  setTimeout(() => $m('#mm-in-text')?.focus(), 30);
}

function _applyTplInline(k) {
  const t = _allTpls().find(x => x.k === k); if (!t) return;
  _draft = t.body;
  const ta = $m('#mm-in-text');
  if (ta) {
    ta.value = _draft;
    const b = $m('#mm-in-post'); if (b) b.disabled = !_draft.trim();
    ta.focus();
    ta.setSelectionRange(ta.value.length, ta.value.length);
  }
  _renderInlineDet();
}

// シートの列見出しは、上のヘッダーに隠れない位置で止める。
// ヘッダーの高さは画面幅（1行/2行）で変わるため実測して CSS 変数に入れる。
function _syncStickyTop() {
  const tb = document.querySelector('.topbar');
  const h = tb ? Math.round(tb.getBoundingClientRect().height) : 0;
  document.documentElement.style.setProperty('--mm-stick', h + 'px');
}
let _stickTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(_stickTimer);
  _stickTimer = setTimeout(_syncStickyTop, 120);
});

// ── 見せ方と絞り込みのバー ──
function _toolbarHTML() {
  const opts = _tagOptions();
  const n = _fltCount();
  return `
  <div class="mm-bar">
    <span class="mm-bar-cnt"><span class="mm-num" id="mm-cnt">${_data.length}</span> 件</span>
    <div class="mm-seg">
      <button type="button" data-mm-view="list" aria-pressed="${_view.mode === 'list'}">☰ リスト</button>
      <button type="button" data-mm-view="sheet" aria-pressed="${_view.mode === 'sheet'}">⊞ シート</button>
    </div>
    <span class="mm-spacer"></span>
    <button class="mm-ghost mm-fbtn" id="mm-f-star" aria-pressed="${_flt.star}"
            title="★ を付けたものだけ出す">★のみ</button>
    <button class="mm-ghost mm-fbtn" id="mm-f-toggle" aria-pressed="${_fltOpen}"
            title="本文・タグ・期間で絞り込む">⌕ 絞り込み<span class="mm-fbadge" id="mm-fbadge"${n ? '' : ' hidden'}>${n}</span></button>
  </div>
  ${_kindBarHTML()}
  <div class="mm-fbar${_fltOpen ? ' on' : ''}" id="mm-fbar">
    <input type="search" class="mm-f-in mm-f-q" id="mm-f-q" autocomplete="off"
           placeholder="本文・タグで絞り込み…" value="${_esc(_flt.q)}">
    <select class="mm-f-sel" id="mm-f-tag" title="タグで絞り込む">
      <option value="">すべてのタグ</option>
      ${opts.map(o => `<option value="${_esc(o.label)}"${o.label === _flt.tag ? ' selected' : ''}>#${_esc(o.label)}</option>`).join('')}
    </select>
    <span class="mm-f-range">
      <input type="date" class="mm-f-in mm-f-date" id="mm-f-from" value="${_esc(_flt.from)}" title="この日から">
      <span class="mm-f-tilde">〜</span>
      <input type="date" class="mm-f-in mm-f-date" id="mm-f-to" value="${_esc(_flt.to)}" title="この日まで">
    </span>
    <button class="mm-ghost" id="mm-f-clear">クリア</button>
  </div>`;
}

// 種類で見る（すべて／各種類）。画面だけの状態で保存しない
function _kindBarHTML() {
  const ks = _liveKinds();
  if (!ks.length) return '';
  const n = id => _data.filter(m => _inTab(m) && Array.isArray(m.kinds) && m.kinds.includes(id)).length;
  return `<div class="mm-kbar" id="mm-kbar"><span class="mm-kinds-lbl">種類</span>
    <button type="button" class="mm-kf" data-mm-kf="" aria-pressed="${!_flt.kind}">すべて</button>
    ${ks.map(k => `<button type="button" class="mm-kf" data-mm-kf="${_esc(k.id)}" aria-pressed="${_flt.kind === k.id}">${_kindTxt(k)}<span class="mm-chip-n">${n(k.id)}</span></button>`).join('')}
  </div>`;
}

function _bindKindBar() {
  $$m('#mm-kbar [data-mm-kf]').forEach(b => b.onclick = () => {
    _flt.kind = b.dataset.mmKf;
    $$m('#mm-kbar [data-mm-kf]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.mmKf === _flt.kind)));
    _paintList();
  });
}
function _bindToolbar() {
  _bindKindBar();
  $$m('.mm-bar [data-mm-view]').forEach(b => b.onclick = () => {
    if (_view.mode === b.dataset.mmView) return;
    _view.mode = b.dataset.mmView; _saveView();
    $$m('.mm-bar [data-mm-view]').forEach(x =>
      x.setAttribute('aria-pressed', String(x.dataset.mmView === _view.mode)));
    _editingId = null;
    _paintList();
  });
  const st = $m('#mm-f-star');
  if (st) st.onclick = () => {
    _flt.star = !_flt.star;
    st.setAttribute('aria-pressed', String(_flt.star));
    _paintList();
  };
  const tg = $m('#mm-f-toggle');
  if (tg) tg.onclick = () => {
    _fltOpen = !_fltOpen;
    tg.setAttribute('aria-pressed', String(_fltOpen));
    $m('#mm-fbar')?.classList.toggle('on', _fltOpen);
    if (_fltOpen) setTimeout(() => $m('#mm-f-q')?.focus(), 20);
  };
  const q = $m('#mm-f-q');
  if (q) {
    let tm = null;
    q.oninput = () => {
      _flt.q = q.value;
      clearTimeout(tm);
      tm = setTimeout(() => { _syncFltUI(); _paintList(); }, 140);
    };
  }
  const tag = $m('#mm-f-tag');
  if (tag) tag.onchange = () => { _flt.tag = tag.value; _syncFltUI(); _paintList(); };
  const fr = $m('#mm-f-from'), to = $m('#mm-f-to');
  if (fr) fr.onchange = () => { _flt.from = fr.value; _syncFltUI(); _paintList(); };
  if (to) to.onchange = () => { _flt.to   = to.value; _syncFltUI(); _paintList(); };
  const cl = $m('#mm-f-clear');
  if (cl) cl.onclick = _clearFilters;
}

function _clearFilters() {
  _flt.q = ''; _flt.tag = ''; _flt.from = ''; _flt.to = ''; _flt.star = false; _flt.kind = '';
  $$m('#mm-kbar [data-mm-kf]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.mmKf === '')));
  ['#mm-f-q', '#mm-f-tag', '#mm-f-from', '#mm-f-to'].forEach(s => { const el = $m(s); if (el) el.value = ''; });
  $m('#mm-f-star')?.setAttribute('aria-pressed', 'false');
  _syncFltUI(); _paintList();
}

function _syncFltUI() {
  const b = $m('#mm-fbadge');
  if (!b) return;
  const n = _fltCount();
  b.textContent = String(n);
  b.hidden = !n;
}

// ── 一覧の中身だけを描き直す（上の入力欄と絞り込み欄はそのまま）──
function _paintList() {
  const el = document.getElementById('mm-list'); if (!el) return;
  const list = _filtered();
  _paintDest();

  const cnt = document.getElementById('mm-cnt'), all = _data.filter(_inTab).length;
  if (cnt) cnt.textContent = _fltActive() ? `${list.length} / ${all}` : String(all);
  const rf = document.querySelector('.mm-resurf');
  if (rf) rf.hidden = _fltActive();      // 絞り込み中は見返しを引っ込める
  document.querySelector('.mm-wrap')?.classList.toggle('wide', _view.mode === 'sheet');

  if (!_data.length) {
    el.innerHTML = `
      <div class="mm-empty">
        <p class="mm-empty-t">まだ何もありません</p>
        <p class="mm-empty-d">練習で気づいたこと、うまくいったこと、気になった技。<br>
           ひとことでも残しておくと、あとで読み返せます。</p>
        <button class="mm-btn-go" id="mm-empty-new">最初のひとことを書く</button>
      </div>`;
    const en = $m('#mm-empty-new');
    if (en) en.onclick = () => $m('#mm-in-text')?.focus();
    return;
  }

  if (!list.length && !_fltActive()) {
    el.innerHTML = `<div class="mm-empty"><p class="mm-empty-t">${_tab === 'issue' ? '追っている課題はありません' : '未整理のつぶやきはありません'}</p></div>`;
    return;
  }

  if (!list.length) {
    el.innerHTML = `
      <div class="mm-empty">
        <p class="mm-empty-t">この条件に合うものがありません</p>
        <p class="mm-empty-d">絞り込みを外すと、${all}件すべてが出ます。</p>
        <button class="mm-btn-go" id="mm-none-clear">絞り込みをクリア</button>
      </div>`;
    $m('#mm-none-clear').onclick = _clearFilters;
    return;
  }

  if (_view.mode === 'sheet') _syncStickyTop();
  el.innerHTML = _view.mode === 'sheet' ? _sheetHTML(list) : list.map(_rowHTML).join('');
  _bindRows();
  const so = $m('#mm-th-sort');
  if (so) so.onclick = () => {
    _view.sort = _view.sort === 'asc' ? 'desc' : 'asc';
    _saveView(); _paintList();
  };
}

// ── 行の部品（リストとシートで共通）──
function _editHTML(m) {
  return `
    <textarea class="mm-edit" data-mm-ed="${_esc(m.id)}" rows="4">${_esc(m.body)}</textarea>
    ${_kindRowHTML(_editKinds, 'ed')}
    <div class="mm-edit-tags" id="mm-edit-tags">${_editTagsHTML()}</div>
    <div class="mm-edit-ft">
      <span class="mm-hint">⌘ + Enter で保存 / Esc で取消</span>
      <button class="mm-ghost" data-mm-cancel="${_esc(m.id)}">やめる</button>
      <button class="mm-btn-go" data-mm-save="${_esc(m.id)}">保存</button>
    </div>`;
}

function _starHTML(m) {
  return `<button class="mm-ic mm-ic-star${m.star ? ' on' : ''}" data-mm-star="${_esc(m.id)}"
    title="${m.star ? '★ を外す' : '★ を付ける'}">${m.star ? '★' : '☆'}</button>`;
}

function _actsHTML(m, withStar) {
  return (withStar ? _starHTML(m) : '') + `
    <button class="mm-ic" data-mm-edit="${_esc(m.id)}" title="編集">✎</button>
    <button class="mm-ic" data-mm-note="${_esc(m.id)}" title="ノートにする">📓</button>
    <button class="mm-ic" data-mm-del="${_esc(m.id)}" title="削除">🗑</button>`;
}

function _tagChipsHTML(m, isEd, allowAdd) {
  const tags = m.tags || [];
  if (tags.length) {
    return tags.map(t =>
      `<button class="mm-tag" data-mm-edittag="${_esc(m.id)}" title="タグを編集">#${_esc(t)}</button>`).join('');
  }
  return (isEd || !allowAdd) ? ''
    : `<button class="mm-tag add" data-mm-edittag="${_esc(m.id)}" title="タグを付ける">＋ タグ</button>`;
}

function _linksHTML(m) {
  const vids = matchVideos(m.tags || []);
  const r = m.ref && m.ref.vid ? _vrefLabel(m.ref) : null;
  return (r ? `<button class="mm-vref-link${r.gone ? ' gone' : ''}" data-mm-vref="${_esc(m.id)}" title="${r.gone ? 'この動画はライブラリにありません' : 'この動画を、書いたときの位置から開く'}">🎬 ${_esc(r.name)}${r.at ? ` <span class="mm-vref-at">${r.at}</span>` : ''}</button>` : '')
    + (vids.length ? `<button class="mm-vids" data-mm-rel="${_esc(m.id)}">▸ 関連動画 ${vids.length}本</button>` : '');
}

// ── リスト表示 ──
function _rowHTML(m) {
  const isEd = _editingId === m.id;
  const meta = (isEd ? '' : _kindBadgesHTML(m)) + _tagChipsHTML(m, isEd, false) + _linksHTML(m);
  return `
  <div class="mm-row${m.star ? ' starred' : ''}" data-mm-row="${_esc(m.id)}">
    ${_starHTML(m)}
    <div class="mm-main">
      ${isEd ? _editHTML(m) : `<div class="mm-body">${_esc(m.body)}</div>`}
      ${meta ? `<div class="mm-meta">${meta}</div>` : ''}
      ${isEd ? '' : _destHTML(m)}
    </div>
    <div class="mm-acts">${_actsHTML(m, false)}</div>
    <div class="mm-date">${_esc(_fmtDate(m.ts))}</div>
  </div>`;
}

// ── シート（表）表示 ──
function _sheetHTML(list) {
  const asc = _view.sort === 'asc';
  return `
  <div class="mm-sheet-wrap">
    <table class="mm-sheet">
      <thead>
        <tr>
          <th class="mm-th-b">つぶやき</th>
          <th class="mm-th-d">
            <button class="mm-th-sort" id="mm-th-sort" title="${asc ? '新しい順にする' : '古い順にする'}"
              >つぶやいた日時 <span class="mm-th-ar">${asc ? '▲' : '▼'}</span></button>
          </th>
          <th class="mm-th-k">種類</th>
          <th class="mm-th-t">タグ</th>
          <th class="mm-th-a">操作</th>
        </tr>
      </thead>
      <tbody>${list.map(_cellsHTML).join('')}</tbody>
    </table>
  </div>`;
}

function _cellsHTML(m) {
  const isEd = _editingId === m.id;
  const links = _linksHTML(m);
  return `
  <tr class="mm-tr${m.star ? ' starred' : ''}" data-mm-row="${_esc(m.id)}">
    <td class="mm-td-b">
      ${isEd ? _editHTML(m) : `<div class="mm-td-txt">${_esc(m.body)}</div>`}
      ${links ? `<div class="mm-td-sub">${links}</div>` : ''}
      ${isEd ? '' : _destHTML(m)}
    </td>
    <td class="mm-td-d">${_esc(_fmtDateTime(m.ts))}</td>
    <td class="mm-td-k"><div class="mm-td-tags">${_kindBadgesHTML(m)}</div></td>
    <td class="mm-td-t"><div class="mm-td-tags">${_tagChipsHTML(m, isEd, true)}</div></td>
    <td class="mm-td-a"><div class="mm-acts mm-acts-sh">${_actsHTML(m, true)}</div></td>
  </tr>`;
}

function _bindRows() {
  $$m('#mm-list [data-mm-star]').forEach(b => b.onclick = () => {
    const m = _data.find(x => x.id === b.dataset.mmStar); if (!m) return;
    m.star = !m.star; m.updatedAt = Date.now();
    _save();
    window.toast?.(m.star ? '★ を付けました' : '★ を外しました');
    _paintList();                       // 並びは変えない。見たいときは ★のみ で絞る。
    if (m.star && !_flt.star) _flashRow(m.id);
  });
  $$m('#mm-list [data-mm-edit]').forEach(b => b.onclick = () => _startEdit(b.dataset.mmEdit));
  $$m('#mm-list [data-mm-edittag]').forEach(b => b.onclick = () => _startEdit(b.dataset.mmEdittag, true));
  $$m('#mm-list [data-mm-save]').forEach(b => b.onclick = () => _saveEdit(b.dataset.mmSave));
  $$m('#mm-list [data-mm-cancel]').forEach(b => b.onclick = () => { _editingId = null; _paintList(); });
  _bindEditTags();
  _bindKindRow(_editKinds, 'ed');
  $$m('#mm-list [data-mm-ed]').forEach(ta => {
    ta.onkeydown = e => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); _saveEdit(ta.dataset.mmEd); }
    };
    ta.oninput = () => {
      detectTags(ta.value).forEach(v => { if (!_editDropped.has(v.label)) _editTags.add(v.label); });
      const box = $m('#mm-edit-tags');
      if (box) { box.innerHTML = _editTagsHTML(); _bindEditTags(); }
    };
  });
  $$m('#mm-list [data-mm-note]').forEach(b => b.onclick = () => _toNote(b.dataset.mmNote));
  $$m('#mm-list [data-mm-rel]').forEach(b => b.onclick = () => {
    const m = _data.find(x => x.id === b.dataset.mmRel);
    if (m) window._murmursShowRelated(m.tags || []);
  });
  $$m('#mm-list [data-mm-del]').forEach(b => b.onclick = () => _del(b.dataset.mmDel));
}

function _startEdit(id, focusTags) {
  const m = _data.find(x => x.id === id); if (!m) return;
  _editingId = id;
  _editTags = new Set(m.tags || []);
  // 一覧から外した種類の id も持ったまま（保存で消さない）
  _editKinds = new Set(Array.isArray(m.kinds) ? m.kinds : []);
  _editDropped = new Set();
  _paintList();
  if (focusTags) { $m('#mm-edit-tags')?.scrollIntoView({ block:'center' }); return; }
  const ta = $m(`[data-mm-ed="${CSS.escape(id)}"]`);
  if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
}

function _editTagsHTML() {
  return `<span class="mm-et-lbl">タグ</span>` +
    [..._editTags].map(t =>
      `<span class="mm-et-chip">#${_esc(t)}<span class="mm-chip-n">${_tagCount(t)}</span><button class="mm-et-x" data-mm-etdrop="${_esc(t)}" aria-label="外す">×</button></span>`).join('') +
    `<button class="mm-et-add" id="mm-et-add">＋ 追加</button>` +
    (_editTags.size ? '' : `<span class="mm-et-none">なし</span>`);
}

function _bindEditTags() {
  $$m('#mm-edit-tags [data-mm-etdrop]').forEach(b => b.onclick = () => {
    const t = b.dataset.mmEtdrop;
    _editTags.delete(t); _editDropped.add(t);
    const box = $m('#mm-edit-tags');
    if (box) { box.innerHTML = _editTagsHTML(); _bindEditTags(); }
  });
  const add = $m('#mm-et-add');
  if (add) add.onclick = () => window._murmursOpenTagPicker('edit');
}

function _saveEdit(id) {
  const ta = $m(`[data-mm-ed="${CSS.escape(id)}"]`); if (!ta) return;
  const v = ta.value.trim();
  if (!v) { window.toast?.('本文が空です'); return; }
  const m = _data.find(x => x.id === id); if (!m) return;
  m.body = v;
  m.tags = [..._editTags];   // 画面に出ているタグがそのまま保存される
  // 種類: 画面で選んだもの＋一覧から外した種類（画面に出ないので触れない＝そのまま残す）
  const live = new Set(_liveKinds().map(k => k.id));
  const keptHidden = (Array.isArray(m.kinds) ? m.kinds : []).filter(id => !live.has(id));
  const kinds = [..._kindsArr(_editKinds), ...keptHidden];
  if (kinds.length) m.kinds = kinds; else delete m.kinds;
  m.updatedAt = Date.now();
  _editingId = null;
  _save(); renderMurmurs();
  window.toast?.('保存しました');
}

function _del(id) {
  const idx = _data.findIndex(x => x.id === id);
  if (idx < 0) return;
  const [removed] = _data.splice(idx, 1);
  // 消すのはこの1件だけ（ほかの記録の from は読まないので触らない・v53.198）
  if (!_data.length) _allowEmptySave = true;  // 明示的に全部消した場合のみ空保存を許可
  _save(); renderMurmurs();
  window.toastUndo?.('🗑 削除しました', () => {
    _data.splice(idx, 0, removed);
    _allowEmptySave = false;
    _save(); renderMurmurs();
  });
}

function _flashRow(id, scroll) {
  const el = $m(`[data-mm-row="${CSS.escape(id)}"]`);
  if (!el) return;
  if (scroll) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.classList.remove('flash');
  void el.offsetWidth;
  el.classList.add('flash');
}

// メモをノートに育てる。同じタグの過去のメモも一緒に渡す。
function _toNote(id) {
  const m = _data.find(x => x.id === id); if (!m) return;
  const tags = m.tags || [];
  const related = tags.length
    ? _data.filter(x => x.id !== id && (x.tags || []).some(t => tags.includes(t)))
           .slice(0, 8).map(x => x.body)
    : [];
  if (!window.openNoteTemplatePicker) { window.toast?.('テンプレートを読み込めませんでした'); return; }
  window.openNoteTemplatePicker({ body: m.body, tags, related });
}

// ─────────────────────────────── 見返し
function _resurfPick() {
  if (!_data.length) return null;
  // 「1ヶ月前の今日」に近いものがあればそれ、無ければランダム
  const target = Date.now() - 30 * 86400000;
  const near = _data.filter(m => Math.abs(Date.parse(m.ts) - target) < 3 * 86400000);
  const pool = near.length ? near : _data;
  return pool[Math.floor(Math.random() * pool.length)];
}
function _resurfHTML() {
  if (!_resurfId || !_data.some(m => m.id === _resurfId)) {
    const p = _resurfPick();
    _resurfId = p ? p.id : null;
  }
  const m = _data.find(x => x.id === _resurfId);
  if (!m) return '';
  const days = Math.floor((Date.now() - Date.parse(m.ts)) / 86400000);
  const lbl = days >= 25 && days <= 35 ? '1ヶ月前の今日'
            : days >= 360 ? `${Math.floor(days / 365)}年前`
            : days >= 25 ? `${Math.floor(days / 30)}ヶ月前`
            : `${days}日前`;
  return `
    <div class="mm-resurf">
      <div class="mm-rf-lbl">${_esc(lbl)}のあなた</div>
      <div class="mm-rf-body">${_esc(m.body)}</div>
      <div class="mm-rf-acts">
        <button class="mm-ghost" id="mm-rf-note">📓 ノートにする</button>
        <button class="mm-ghost" id="mm-rf-jump">元の場所へ</button>
        <button class="mm-ghost" id="mm-rf-next">別のを見る</button>
      </div>
    </div>`;
}
function _bindResurf() {
  const nb = $m('#mm-rf-note'); if (nb) nb.onclick = () => _toNote(_resurfId);
  const j = $m('#mm-rf-jump');   if (j) j.onclick = () => { const m = _data.find(x => x.id === _resurfId); if (m && !_inTab(m)) { _tab = 'all'; _paintList(); } _flashRow(_resurfId, true); };
  const n = $m('#mm-rf-next');   if (n) n.onclick = _randomResurf;
}
function _randomResurf() {
  if (!_data.length) return;
  const p = _resurfPick();
  _resurfId = p ? p.id : null;
  renderMurmurs();
}

// ─────────────────────────────── モーダル
function _ensureModal() {
  if (document.getElementById('mm-modal')) return;
  const d = document.createElement('div');
  d.id = 'mm-modal';
  d.innerHTML = `
    <div class="mm-mcard" role="dialog" aria-label="Journal">
      <div class="mm-mhd"><h2 id="mm-mh"></h2><button class="mm-x" id="mm-mx" aria-label="閉じる">✕</button></div>
      <div class="mm-mbd" id="mm-mbd"></div>
      <div class="mm-mft" id="mm-mft"></div>
    </div>`;
  document.body.appendChild(d);
  d.onclick = e => { if (e.target === d) window._murmursCloseModal(); };
  $m('#mm-mx').onclick = () => window._murmursCloseModal();
}
function _openModal(title, bodyHTML, footHTML) {
  _ensureModal();
  $m('#mm-mh').textContent = title;
  $m('#mm-mbd').innerHTML = bodyHTML;
  $m('#mm-mft').innerHTML = footHTML || '';
  $m('#mm-modal').classList.add('open');
}
window._murmursCloseModal = () => $m('#mm-modal')?.classList.remove('open');

// ── 関連動画 ──
const REL_PAGE = 60;
let _relShown = REL_PAGE, _relTags = [];

window._murmursShowRelated = function (tags) {
  _relTags = tags; _relShown = REL_PAGE;
  _paintRelated();
};

function _paintRelated() {
  const tags = _relTags;
  const vids = matchVideos(tags);
  const shown = vids.slice(0, _relShown);
  const rest = vids.length - shown.length;
  _openModal(
    `${tags.map(t => '#' + t).join(' ')} — ${vids.length}本`,
    vids.length
      ? `<p class="mm-note">この名前がついた動画です。まだ見ていないものが上です。${
           vids.length > REL_PAGE ? '<br>多すぎるときは、もっと具体的な言葉のタグに替えると絞れます。' : ''}</p>
         <div class="mm-rel">${shown.map(v => `
           <button class="mm-rel-row${(v.playCount || 0) === 0 ? ' buried' : ''}" data-mm-play="${_esc(v.id)}">
             <span class="mm-rel-th">${v.thumb ? `<img src="${_esc(v.thumb)}" alt="" loading="lazy">` : ''}</span>
             <span class="mm-rel-main">
               <span class="mm-rel-t">${_esc(v.title || '(タイトルなし)')}</span>
               ${_srcLine(v)}
               <span class="mm-rel-m">${_esc(_buriedLabel(v))}</span>
             </span>
           </button>`).join('')}</div>` +
         (rest > 0 ? `<button class="mm-more" id="mm-rel-more">さらに見る（残り ${rest}本）</button>` : '')
      : `<p class="mm-note">この名前の動画はまだありません。</p>`
  );
  $$m('#mm-mbd [data-mm-play]').forEach(b => b.onclick = () => {
    window._murmursCloseModal();
    closeComposer();
    window.openVPanel?.(b.dataset.mmPlay);
  });
  const more = $m('#mm-rel-more');
  if (more) more.onclick = () => { _relShown += REL_PAGE; _paintRelated(); };
}

// ── タグを足す ──
window._murmursOpenTagPicker = function (mode) {
  const isEdit = mode === 'edit';
  const isInline = mode === 'inline';
  const cur = () => new Set(isEdit ? _editTags : isInline ? _iLiveTags() : _liveTags());

  const rows = q => {
    const sel = cur();
    const query = (q || '').trim().toLowerCase();
    let list = _tagIndex();
    if (query) list = list.filter(x => x.label.toLowerCase().includes(query));
    const exact = query && _tagIndex().some(x => x.label.toLowerCase() === query);
    const head = (query && !exact)
      ? `<button class="mm-newtag" data-mm-newtag="${_esc(q.trim())}">
           ＋「${_esc(q.trim())}」をタグにする
           <span class="mm-nt-note">手持ちの動画にない言葉でも残せます</span>
         </button>` : '';
    if (!list.length && !head)
      return `<p class="mm-note">動画に付いているタグがまだありません。上の欄に書けば、そのまま新しいタグにできます。</p>`;
    return head + `<div class="mm-tagwrap">${list.slice(0, 300).map(x =>
      `<button class="mm-chip" data-mm-addtag="${_esc(x.label)}" aria-pressed="${sel.has(x.label)}"
       >#${_esc(x.label)}<span class="mm-chip-n">${x.n}</span></button>`).join('')}</div>` +
      (list.length > 300 ? `<p class="mm-note-s">ほか ${list.length - 300} 件。絞り込んでください。</p>` : '');
  };

  _openModal('タグ',
    `<input class="mm-fld mm-tagq" id="mm-tagq" type="text" autocomplete="off"
            placeholder="書いて検索、そのまま新しいタグにもできます">
     <p class="mm-note-s">数字はその言葉が付いている動画の本数です。多いものほど広い言葉になります。</p>
     <div id="mm-tagrows">${rows('')}</div>`,
    `<button class="mm-btn-go" id="mm-tag-done">完了</button>`);
  $m('#mm-tag-done').onclick = () => window._murmursCloseModal();

  const q = $m('#mm-tagq');
  const repaint = () => { $m('#mm-tagrows').innerHTML = rows(q.value); bindRows(); };
  const commit = label => {
    const l = String(label).trim(); if (!l) return;
    const sel = cur();
    if (isEdit) {
      if (sel.has(l)) { _editTags.delete(l); _editDropped.add(l); }
      else { _editTags.add(l); _editDropped.delete(l); }
      const box = $m('#mm-edit-tags');
      if (box) { box.innerHTML = _editTagsHTML(); _bindEditTags(); }
    } else if (isInline) {
      if (sel.has(l)) { _iAdd.delete(l); _iRm.add(l); }
      else { _iAdd.add(l); _iRm.delete(l); }
      _renderInlineDet();
    } else {
      if (sel.has(l)) { _addTags.delete(l); _rmTags.add(l); }
      else { _addTags.add(l); _rmTags.delete(l); }
      _renderDetect();
    }
  };
  function bindRows() {
    $$m('#mm-tagrows [data-mm-addtag]').forEach(b => b.onclick = () => { commit(b.dataset.mmAddtag); repaint(); });
    const nt = $m('#mm-tagrows [data-mm-newtag]');
    if (nt) nt.onclick = () => { commit(nt.dataset.mmNewtag); q.value = ''; repaint(); q.focus(); };
  }
  bindRows();
  q.oninput = repaint;
  q.onkeydown = e => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const l = q.value.trim(); if (!l) return;
    commit(l); q.value = ''; repaint(); q.focus();
  };
  setTimeout(() => q.focus(), 40);
};

// ── テンプレート一覧 ──
window._murmursOpenTplList = function () {
  const card = t => `
    <div class="mm-tpl-row">
      <button class="mm-tpl-hit" data-mm-pick="${_esc(t.k)}">
        <span class="mm-tpl-nm">${_esc(t.nm)}${t.preset ? '' : ' <span class="mm-badge">自作</span>'}</span>
        <span class="mm-tpl-ds">${_esc(t.body ? t.body.split('\n').filter(Boolean).join(' / ') : '本文なし')}</span>
      </button>
      <span class="mm-tpl-acts">
        <button class="mm-ic${t.pinned ? ' on' : ''}" data-mm-pin="${_esc(t.k)}"
                title="${t.pinned ? 'ボタンから外す' : 'ボタンに出す'}">${t.pinned ? '★' : '☆'}</button>
        ${t.preset
          ? `<button class="mm-ic" data-mm-dup="${_esc(t.k)}" title="複製して編集">⧉</button>`
          : `<button class="mm-ic" data-mm-tedit="${_esc(t.k)}" title="編集">✎</button>
             <button class="mm-ic" data-mm-tdel="${_esc(t.k)}" title="削除">🗑</button>`}
      </span>
    </div>`;
  const presets = _allTpls().filter(t => t.preset);
  const mine    = _allTpls().filter(t => !t.preset);
  _openModal('テンプレート',
    `<p class="mm-note">押すと本文に入ります。埋めなくても投稿できます。<br>
       <span class="mm-note-s">★ を付けたものが入力欄のボタンになります（${PIN_MAX}つまで）</span></p>
     <p class="mm-sec2">プリセット</p>
     <div class="mm-tpl-list">${presets.map(card).join('')}</div>
     <p class="mm-sec2">自分のテンプレート</p>
     <div class="mm-tpl-list">${mine.map(card).join('')}
       <button class="mm-tpl-new" id="mm-tpl-new">＋ 新しく作る</button>
     </div>`);

  $$m('#mm-mbd [data-mm-pick]').forEach(b => b.onclick = () => {
    window._murmursCloseModal();
    const inline = $m('#mm-in-text');
    if (inline && inline.offsetParent !== null) { _applyTplInline(b.dataset.mmPick); return; }
    if (!$m('#mm-composer')?.classList.contains('open')) openComposer();
    setTimeout(() => _applyTpl(b.dataset.mmPick), 40);
  });
  $$m('#mm-mbd [data-mm-pin]').forEach(b => b.onclick = () => _togglePin(b.dataset.mmPin));
  $$m('#mm-mbd [data-mm-dup]').forEach(b => b.onclick = () => {
    const s = _allTpls().find(x => x.k === b.dataset.mmDup);
    _openTplEditor({ nm: s.nm + ' のコピー', body: s.body });
  });
  $$m('#mm-mbd [data-mm-tedit]').forEach(b => b.onclick = () =>
    _openTplEditor(_tpls.find(x => x.k === b.dataset.mmTedit)));
  $$m('#mm-mbd [data-mm-tdel]').forEach(b => b.onclick = () => {
    _tpls = _tpls.filter(x => x.k !== b.dataset.mmTdel);
    _save(); _renderQuickTpl(); window._murmursOpenTplList();
    window.toast?.('削除しました');
  });
  $m('#mm-tpl-new').onclick = () => {
    const txt = $m('#mm-cp-text');
    _openTplEditor({ nm: '', body: txt ? txt.value.trim() : '' });
  };
};

function _togglePin(k) {
  const preset = PRESET_TPLS.find(x => x.k === k);
  let t = _tpls.find(x => x.k === k);
  if (!t && preset) {
    // プリセットの★状態を変えるときは、上書き用のコピーを持つ
    t = { ...preset, preset: true };
    _tpls.push(t);
  }
  if (!t) return;
  if (!t.pinned && _pinned().length >= PIN_MAX) {
    window.toast?.(`ボタンは${PIN_MAX}つまで。どれかの ★ を外してください`);
    return;
  }
  t.pinned = !t.pinned;
  _save(); _renderQuickTpl(); window._murmursOpenTplList();
}

let _tplEditing = null;
function _openTplEditor(src) {
  _tplEditing = (src && src.k && !src.preset) ? src : null;
  _openModal(_tplEditing ? 'テンプレートを編集' : '新しいテンプレート',
    `<label class="mm-fl" for="mm-t-nm">名前</label>
     <input class="mm-fld" id="mm-t-nm" type="text" placeholder="例：今日の練習したこと" value="${_esc(src?.nm || '')}">
     <label class="mm-fl" for="mm-t-body">本文</label>
     <textarea class="mm-fld" id="mm-t-body" rows="6" placeholder="効いた：&#10;効かなかった：&#10;次に試す：">${_esc(src?.body || '')}</textarea>
     <p class="mm-note-s">押したときに本文へ入る文字です。質問を並べるだけで十分。</p>`,
    `<button class="mm-ghost" id="mm-t-cancel">やめる</button>
     <button class="mm-btn-go" id="mm-t-save">保存</button>`);
  $m('#mm-t-cancel').onclick = () => window._murmursOpenTplList();
  $m('#mm-t-save').onclick = () => {
    const nm = $m('#mm-t-nm').value.trim();
    const body = $m('#mm-t-body').value;
    if (!nm) { window.toast?.('名前を入れてください'); $m('#mm-t-nm').focus(); return; }
    if (_tplEditing) { _tplEditing.nm = nm; _tplEditing.body = body; }
    else _tpls.push({ k: 'u' + _uid(), nm, body, pinned: false, preset: false });
    _save(); _renderQuickTpl();
    window._murmursOpenTplList();
    window.toast?.(_tplEditing ? '更新しました' : 'テンプレートを作りました');
  };
  setTimeout(() => $m('#mm-t-nm')?.focus(), 40);
}

// ── 種類の一覧の編集（設定の中）。一覧だけを変え、記録は書き換えない ──
function _kindSetHTML() {
  return `<p class="mm-sec2">種類</p>
    <div class="mm-kset-list">${_liveKinds().map(k => `
      <div class="mm-kset-row">
        <input class="mm-fld mm-kset-nm" type="text" maxlength="30" data-mm-kname="${_esc(k.id)}" value="${_esc(k.name)}" data-user-text>
        <button type="button" class="mm-kset-x" data-mm-kdel="${_esc(k.id)}" title="この種類を外す" aria-label="外す">×</button>
      </div>`).join('')}
      <div class="mm-kset-row">
        <input class="mm-fld mm-kset-nm" type="text" maxlength="30" id="mm-kset-new" placeholder="新しい種類">
        <button type="button" class="mm-ghost" id="mm-kset-add">＋ 追加</button>
      </div>
    </div>
    <p class="mm-note-s" style="margin-bottom:20px">つぶやきを後で見返すための仕分けです。1件にいくつでも付けられます。<br>
       名前を変えたり外したりしても、書いたつぶやきは変わりません（外した種類は表示されなくなるだけです）。全部の端末で同じです。</p>`;
}
function _kindSetRepaint() {
  const box = $m('#mm-kset'); if (!box) return;
  box.innerHTML = _kindSetHTML();
  _bindKindSet();
  if ($m('#murmursTab')) renderMurmurs();
}
function _kindRename(id, name) {
  name = String(name || '').trim().slice(0, 30);
  const k = _liveKinds().find(x => x.id === id);
  if (!k || !name || name === k.name) return false;
  if (_liveKinds().some(x => x.id !== id && x.name === name)) { window.toast?.('同じ名前の種類があります'); return false; }
  _kindsSet(_kindList().map(x => x.id === id ? { ...x, name } : x));
  return true;
}
function _kindAdd(name) {
  name = String(name || '').trim().slice(0, 30);
  if (!name) return false;
  if (_liveKinds().some(x => x.name === name)) { window.toast?.('同じ名前の種類があります'); return false; }
  const gone = _kindList().find(x => x.del && x.name === name);   // 前に外した同じ名前は、その種類を戻す（付けていたつぶやきにまた出る）
  if (gone) _kindsSet(_kindList().map(x => x.id === gone.id ? { id: x.id, name: x.name } : x));
  else _kindsSet([..._kindList(), { id: 'k' + _uid(), name }]);
  return true;
}
function _bindKindSet() {
  $$m('#mm-kset [data-mm-kname]').forEach(inp => {
    const done = () => { if (!_kindRename(inp.dataset.mmKname, inp.value)) { const k = _kindOf(inp.dataset.mmKname); if (k) inp.value = k.name; } else _kindSetRepaint(); };
    inp.onchange = done;
    inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } };
  });
  $$m('#mm-kset [data-mm-kdel]').forEach(b => b.onclick = () => {
    const id = b.dataset.mmKdel;
    const k = _kindOf(id); if (!k) return;
    const n = _data.filter(m => Array.isArray(m.kinds) && m.kinds.includes(id)).length;
    _kindsSet(_kindList().map(x => x.id === id ? { ...x, del: true } : x));
    if (_flt.kind === id) _flt.kind = '';
    _kindSetRepaint();
    const msg = `「${k.name}」を外しました` + (n ? `（付けていた${n}件はそのまま）` : '');
    const undo = () => { _kindsSet(_kindList().map(x => x.id === id ? { id: x.id, name: x.name } : x)); _kindSetRepaint(); };
    if (window.toastUndo) window.toastUndo(msg, undo); else window.toast?.(msg);
  });
  const inp = $m('#mm-kset-new'), add = $m('#mm-kset-add');
  const go = () => { if (_kindAdd(inp.value)) { _kindSetRepaint(); setTimeout(() => $m('#mm-kset-new')?.focus(), 20); } };
  if (add) add.onclick = go;
  if (inp) inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); go(); } };
}

// ── 表示設定（この端末だけ）──
window._murmursOpenPosSetting = function () {
  const cur = window._murmursGetPos();
  const hours = [7, 12, 17, 19, 21, 23];
  const spans = [[1, '毎日'], [2, '2日おき'], [3, '3日おき'], [7, '週に1回']];
  _openModal('Journal の設定',
    `<div id="mm-kset">${_kindSetHTML()}</div>
     <p class="mm-sec2">書くボタンの置き場所</p>
     <div class="mm-tagwrap">${POS_OPTS.map(([v, nm]) =>
       `<button class="mm-chip" data-mm-pos-btn="${v}" aria-pressed="${cur === v}">${nm}</button>`).join('')}</div>
     <p class="mm-note-s" style="margin-bottom:20px">「出さない」にしても、N キーでいつでも開けます。<br>
        動画を見ているあいだは、どの設定でも画面には浮かべず、動画パネルの ＋ から書きます。</p>

     <p class="mm-sec2">声をかける</p>
     <div class="mm-tagwrap">
       <button class="mm-chip" data-mm-rem-on="1" aria-pressed="${_rem.on}">かける</button>
       <button class="mm-chip" data-mm-rem-on="0" aria-pressed="${!_rem.on}">かけない</button>
     </div>
     <div id="mm-rem-detail" class="mm-fold${_rem.on ? ' on' : ''}">
       <p class="mm-sec2">頻度</p>
       <div class="mm-tagwrap">${spans.map(([d, nm]) =>
         `<button class="mm-chip" data-mm-rem-every="${d}" aria-pressed="${(_rem.everyDays||1) === d}">${nm}</button>`).join('')}</div>
       <p class="mm-sec2">この時刻より後に開いたとき</p>
       <div class="mm-tagwrap">${hours.map(h =>
         `<button class="mm-chip" data-mm-rem-hour="${h}" aria-pressed="${(_rem.hour ?? 19) === h}">${h}時</button>`).join('')}</div>
     </div>
     <p class="mm-note-s">アプリを開いたときに画面の上へ1本出るだけです。通知は使いません。<br>
        その日にもう書いていれば出ません。「今はいい」を押すとその日は出ません。</p>`);

  _bindKindSet();
  $$m('#mm-mbd [data-mm-rem-on]').forEach(b => b.onclick = () => {
    _rem.on = b.dataset.mmRemOn === '1'; _saveRem();
    $$m('#mm-mbd [data-mm-rem-on]').forEach(x =>
      x.setAttribute('aria-pressed', String((x.dataset.mmRemOn === '1') === _rem.on)));
    $m('#mm-rem-detail').classList.toggle('on', _rem.on);
  });
  $$m('#mm-mbd [data-mm-rem-every]').forEach(b => b.onclick = () => {
    _rem.everyDays = Number(b.dataset.mmRemEvery); _saveRem();
    $$m('#mm-mbd [data-mm-rem-every]').forEach(x =>
      x.setAttribute('aria-pressed', String(Number(x.dataset.mmRemEvery) === _rem.everyDays)));
  });
  $$m('#mm-mbd [data-mm-rem-hour]').forEach(b => b.onclick = () => {
    _rem.hour = Number(b.dataset.mmRemHour); _saveRem();
    $$m('#mm-mbd [data-mm-rem-hour]').forEach(x =>
      x.setAttribute('aria-pressed', String(Number(x.dataset.mmRemHour) === _rem.hour)));
  });
  $$m('#mm-mbd [data-mm-pos-btn]').forEach(b => b.onclick = () => {
    window._murmursSetPos(b.dataset.mmPosBtn);
    window.toast?.('表示を変えました');
  });
};

// 初期化：ログイン前でもローカルキャッシュを見せる
_loadLocal();
