// ═══ WAZA KIMURA — カスタムビュー v52.397 ═══
(function () {
'use strict';

// ── 定数 ──
// タグ列(4グループ)の見出しはユーザーが付けた名前なのでここに書かない。
// organize.js の orgColLabel() に集約してある。
const ORG_COL_LABELS = {
  counter:'カウント', channel:'チャンネル',
  playlist:'プレイリスト', memo:'要約/メモ', addedAt:'追加日', duration:'長さ'
};
const _cvColLabel = id => (window.orgColLabel ? window.orgColLabel(id) : (ORG_COL_LABELS[id] || id));
const CV_COL_DEFAULT = ['tb','action','position','technique','counter','channel','playlist','addedAt','duration','memo'];

const SEL_COLORS = [
  { bg:'rgba(74,144,217,.25)',  text:'#70b0f0' },
  { bg:'rgba(224,144,0,.25)',   text:'#f0b830' },
  { bg:'rgba(76,175,80,.25)',   text:'#7ed680' },
  { bg:'rgba(224,90,0,.25)',    text:'#f07840' },
  { bg:'rgba(160,90,200,.25)',  text:'#c898f8' },
  { bg:'rgba(0,180,210,.25)',   text:'#60d8f8' },
];

const TYPE_DEFS = [
  { type:'checkbox',    icon:'☐', label:'チェックボックス' },
  { type:'select',      icon:'▾', label:'セレクト' },
  { type:'multiselect', icon:'≡', label:'マルチセレクト' },
  { type:'tracker',     icon:'●', label:'トラッカー' },
  { type:'text',        icon:'T', label:'テキスト' },
  { type:'number',      icon:'#', label:'数値' },
  { type:'progress',    icon:'%', label:'進捗バー' },
  { type:'stars',       icon:'★', label:'評価' },
  { type:'counter',     icon:'±', label:'カウンター' },   // v52.889: −/数字/＋。押した日時も記録（v.cfLog）
];

// 列の種類をパッと見で分かるようにするアイコン（列設定の一覧・表の見出し）。
// 最初からある列は種類名を出さずアイコンだけ（灰色）、カスタム列は金色。
const _STD_KIND = { channel:'text', playlist:'text', memo:'text', tb:'tag', action:'tag', position:'tag', technique:'tag',
  tag5:'tag', tag6:'tag', tag7:'tag', tag8:'tag', tag9:'tag', tag10:'tag',
  duration:'time', addedAt:'date', counter:'count' };
const _STD_KIND_ICON = { text:'T', tag:'🏷', time:'⏱', date:'📅', count:'#' };
function _colIconHTML(id, col) {
  let ic, custom = false;
  if (_STD_KIND[id]) ic = _STD_KIND_ICON[_STD_KIND[id]];
  else {
    const c = col || _shDef(id);
    const t = c && TYPE_DEFS.find(d => d.type === c.type);
    if (!t) return '';
    ic = t.icon; custom = true;
  }
  return `<i class="cv-col-ic${custom ? ' cv-col-ic-c' : ''}" style="font-style:normal">${ic}</i>`;
}
window._cvColIconHTML = id => _colIconHTML(id);

const FILTERABLE_TYPES = new Set(['checkbox','select','multiselect','text','number','stars','progress','tracker','counter']);

const CV_TEMPLATES = [
  { id:'drill', icon:'🏋️', label:'ドリル管理', desc:'練習頻度と進捗を追う',
    columns:[{type:'tracker',label:'ドリルトラッカー',pastDays:4,futureDays:1},{type:'select',label:'メニュー',options:['A','B','C','D']},{type:'checkbox',label:'今週やった'}] },
  { id:'game', icon:'🏆', label:'試合前チェック', desc:'試合に向けた技の準備状況',
    columns:[{type:'stars',label:'習得度'},{type:'progress',label:'完成度'},{type:'number',label:'練習回数',unit:'回'},{type:'text',label:'課題メモ'}] },
  { id:'simple', icon:'📝', label:'シンプルメモ', desc:'軽い記録とチェック管理',
    columns:[{type:'checkbox',label:'チェック'},{type:'stars',label:'優先度'},{type:'text',label:'メモ'}] },
  { id:'progress', icon:'📈', label:'進捗トラッカー', desc:'技の上達具合を数値で管理',
    columns:[{type:'progress',label:'完成度'},{type:'number',label:'スパー回数',unit:'回'},{type:'select',label:'フェーズ',options:['学習中','反復中','使えてる']},{type:'text',label:'次のステップ'}] },
];
const BLANK_TEMPLATE = { id:'blank', icon:'📄', label:'空白から始める', desc:'自分で列を追加', columns:[] };

// 表示文言の翻訳。モジュール全体で使うのでトップレベルに置く
// （関数内の局所定義にすると、そこから呼ばれる別関数で ReferenceError になる）
const T = (k, fb) => (window.t ? window.t(k, fb) : fb);

// ── 状態 ──
let _views = [];
let _curId = null;
window._cvGetViews = () => _views;
// リストの中の動画（読むだけ・アーカイブは出さない）。マインドマップの「カスタムリストから付ける」が使う（v53.112）
// リストの中身（読むだけ・マインドマップの「リストから」と動画の一覧が使う）。
// 条件で作ったリストは条件と保存した語の両方（_dynamicList＝一覧の本数と同じ）。v53.160 まで語を見ていなかったので、
// 語で作ったリスト（例: ラッソー）が全部の動画を返していた
window._cvViewVideos = view => { try { const L = view && view.saveMode === 'dynamic' ? (_dynamicList(view) || []) : _getViewVideos(view); return L.filter(v => !v.archived); } catch (e) { return []; } };
let _editingViewId = null;
let _cvSelectedIds = new Set();
let cvColOrder = [...CV_COL_DEFAULT];
let cvColVisibility = {tb:true,action:true,position:true,technique:true,counter:false,channel:true,playlist:true,memo:true,addedAt:true,duration:true};
let _nextColId = 100;
let _selectedTplId = CV_TEMPLATES[0].id;
let _cvUserTemplates = [];

// add-col modal state
let _addColTargetViewId = null;
let _selectedType = null;
let _newColOptions = [];
let _newColPastDays = 3;
let _newColFutureDays = 1;

// sort state
let _cvSortColId = null, _cvSortAsc = true;
// カスタム列で並べたときの、標準の並べ替えの状態。標準の並べ替えを変えたらカスタム列の並べ替えは解除する
let _cvSortStd = '';
const _stdSortSig = () => String(window.orgSortCol) + ':' + String(window.orgSortAsc);
// quick-add state
let _cvQuickAddViewId = null;
// new view type selection state
let _selectedViewType = 'table';
let _selectedSelectionMode = 'manual';
let _cvSrchQ = '';
let _cvSavedOrgColOrder = null;
let _cvSavedOrgColVis = null;
let _cvSavedOrgSavePrefs = null;

// ビューごとの統合フィルタ状態スナップショット { [viewId | 'master']: snap }
const _viewFilterSnapshots = {};

// ── リストごとの絞り込みを端末をまたいで覚える（v52.959・オーナー「毎回リセットされてる」「検索語も含む」「端末横断」）──
// 以前は上の _viewFilterSnapshots（開いている間だけのメモ）にしか覚えず、開き直すたびに消えていた。
// 【データ経路】
//   この端末: localStorage wk_cvFilterSnaps = { [key]: { snap, at } }（起動直後にすぐ戻すための控え）
//   クラウド: users/{uid}/data/cvFilters の snaps.{key}（js/firebase.js の _cvFiltPush / _cvFiltStart）→ 全端末
//   リストの本体（_views・cv_* 文書・view.searchQuery）には書かない（v52.872 の焼き付きはリストの本体に保存して起きた）。
// 【安全側の決まり】
//   ・記録するのは「覚えていた中身と違う」ときだけ。何も覚えていないリストが空のままなら記録しない
//     （開いただけの端末が、ほかの端末で覚えた絞り込みを空で上書きしない）
//   ・リストごとに時刻（at）の新しい方を採る。書くのは変えたリストの分だけ
//   ・クラウドを読み終えるまではクラウドへ書かない（firebase.js 側で止める）
const _CVF_KEY = 'wk_cvFilterSnaps';
const _cvFiltAt = {};   // key -> at（覚えた時刻）
// 比べるための形（配列は並びを揃える・鍵の順を揃える・空の欄は無いのと同じ）。
// クラウドから来た短い形（検索語だけ等）と、画面から取り直した全部の欄の形を、同じ中身なら同じとみなす
// （でないと、開いて離れるだけで同じ中身を記録し直して書き込んでいた）
function _cvFiltNorm(snap) {
  const o = {};
  Object.keys(snap || {}).sort().forEach(k => {
    const v = snap[k];
    if (Array.isArray(v) ? !v.length : (v && typeof v === 'object') ? _cvFiltIsEmpty(v) : !v) return;
    o[k] = Array.isArray(v) ? v.map(String).sort() : (v && typeof v === 'object' ? _cvFiltNorm(v) : v);
  });
  return JSON.stringify(o);
}
function _cvFiltIsEmpty(snap) {
  return Object.values(snap || {}).every(v =>
    Array.isArray(v) ? v.length === 0 : (v && typeof v === 'object') ? _cvFiltIsEmpty(v) : !v);
}
function _cvFiltCacheSave() {
  try {
    const o = {};
    Object.keys(_cvFiltAt).forEach(k => { if (_viewFilterSnapshots[k]) o[k] = { snap: _viewFilterSnapshots[k], at: _cvFiltAt[k] }; });
    localStorage.setItem(_CVF_KEY, JSON.stringify(o));
  } catch (e) {}
}
(function _cvFiltCacheLoad() {
  try {
    const o = JSON.parse(localStorage.getItem(_CVF_KEY) || '{}') || {};
    Object.keys(o).forEach(k => {
      const e = o[k];
      if (e && e.snap && typeof e.snap === 'object' && Number(e.at) > 0) { _viewFilterSnapshots[k] = e.snap; _cvFiltAt[k] = Number(e.at); }
    });
  } catch (e) {}
})();
// 今の絞り込みを、そのリストの分として覚える（変わっていれば）。クラウドへは firebase.js が送る
function _cvFiltRecord(key, snap) {
  const prev = _viewFilterSnapshots[key];
  if (!prev && _cvFiltIsEmpty(snap)) return;             // 覚えていないリストが空のまま＝記録しない
  if (prev && _cvFiltNorm(prev) === _cvFiltNorm(snap)) return;
  _viewFilterSnapshots[key] = snap;
  _cvFiltAt[key] = Date.now();
  _cvFiltCacheSave();
  window._cvFiltPush?.(key, { snap, at: _cvFiltAt[key] });
}
let _cvFiltT = null;
// 条件の編集画面が開いている間は覚えない（v53.007）。
// 編集画面は window.filters に「編集中の条件」を入れて動く。以前はチップを押すたびに、それを
// そのとき開いているリストの「前回の絞り込み」として覚え、クラウドへも送っていた。
// 保存すれば上書きされたが、編集画面を開いたまま閉じる・再読み込みする・ほかの端末で同じリストを
// 開いている と途中の状態が残り、リストの条件の上に見えない絞り込みとして掛かり続けた
// （オーナーの「Lachlan Giles _Guard Retention」: 条件は181件なのに、最初に選んだプレイリストだけの39本）。
const _cvEditingNow = () => !!window._uniCvEditing?.();
function _cvFiltRecordSoon() {
  clearTimeout(_cvFiltT);
  if (_cvEditingNow()) return;
  if (_isDyn(_curView())) return;   // 条件で作ったリストは保存した状態で開く。前回の絞り込みは覚えない（v53.020）
  _cvFiltT = setTimeout(() => { if (window._uniSnapshotFilters && !_cvEditingNow() && _cvFiltShown === (_curId || 'master')) _cvFiltRecord(_curId || 'master', _cvFiltCurrent()); }, 600);
}
// 覚えた分を画面に戻した先（v53.009）。戻す前の画面を、そのリスト・マスターの分として記録しない。
// 以前は起動直後、まだ何も戻していない空の画面を「マスターの分」として記録し、時刻が新しいので
// クラウドの正しい分より優先して全端末へ送っていた（再読み込みのたびにマスターの絞り込みが消えた）。
let _cvFiltShown = null, _cvFiltApplied = false;
function _cvFiltCurrent() {
  const snap = window._uniSnapshotFilters();   // window.filters + boolean + titleQ
  // そのリストの検索ワードも覚える（カード/テーブルの検索を1つにまとめる）。_uniVideoQ は別物なので混ぜない
  // 語は1か所（wkSearchWord）からだけ読む（v53.009）。以前は空のとき _cvSrchQ を代わりに使っていたが、
  // サイドパネルの検索欄は _cvSrchQ を更新しない（silent）ので、語を消しても古い語が記録され、開き直すと戻ってきた
  snap._search = window.wkSearchWord ? window.wkSearchWord() : (_cvSrchQ || '');
  return snap;
}
// クラウドから来た分を入れる。リストごとに新しい方を採り、今開いているリストが変わったら画面にも戻す
window._cvFiltApplyRemote = function(snaps) {
  if (!snaps || typeof snaps !== 'object') return;
  const cur = _curId || 'master';
  let changed = false, curChanged = false;
  Object.keys(snaps).forEach(k => {
    const e = snaps[k];
    if (!e || !e.snap || typeof e.snap !== 'object' || !(Number(e.at) > 0)) return;
    if (_cvFiltAt[k] && _cvFiltAt[k] >= Number(e.at)) return;
    _viewFilterSnapshots[k] = e.snap; _cvFiltAt[k] = Number(e.at); changed = true;
    if (k === cur) curChanged = true;
  });
  // クラウドを読み終えた最初の1回は、いま開いている方の覚えた分を画面に戻す（v53.009）。
  // 戻すまでは記録しない（上の _cvFiltShown）。覚えた分が無ければ、いまの画面がその分
  if (!_cvFiltApplied) {
    _cvFiltApplied = true;
    if (changed) _cvFiltCacheSave();
    if (_cvEditingNow()) return;
    if (_isDyn(_curView())) { _cvFiltShown = cur; return; }   // 条件で作ったリストは保存した状態のまま（v53.020）
    if (_viewFilterSnapshots[cur]) { clearTimeout(_cvFiltT); _restoreFilterSnapshot(cur); }
    else _cvFiltShown = cur;
    return;
  }
  if (!changed) return;
  _cvFiltCacheSave();
  // 今見ている画面は書き換えない（v53.017）。届いた分は覚えておき、次にそのリストを開いたときに使う。
  // 以前はほかの窓・タブ・端末から届いた分で、開いている画面をその場で書き換えていた。ほかの窓が古い版のままだと、
  // こちらで消した検索語をその窓が入れ直してクラウドへ送り返し、約2秒後にこちらの画面に戻ってきた
  // （オーナーの録画: 「polish」を消すたびに何もしていないのに戻る）。ほかの窓の版や動きに、今の画面を左右させない。
  // そのかわり、この画面はもう古いので、開き直すまで記録しない（離れるときに古い画面で新しい分を上書きしない）
  if (curChanged) { clearTimeout(_cvFiltT); _cvFiltShown = null; }
};
// クラウドを読み終えたとき、この端末にだけある（または新しい）分を送るために渡す
window._cvFiltLocalEntries = function() {
  const o = {};
  Object.keys(_cvFiltAt).forEach(k => { if (_viewFilterSnapshots[k]) o[k] = { snap: _viewFilterSnapshots[k], at: _cvFiltAt[k] }; });
  return o;
};

// カスタムビューの検索ワード等を localStorage/Firestore に遅延保存（キー入力ごとの
// Firestore 書き込みを避けるためデバウンス）。永続対象は追加フィールドのみ・非破壊。
let _cvPersistT = null;
function _cvPersistSoon() { clearTimeout(_cvPersistT); _cvPersistT = setTimeout(() => { _save(); }, 700); }

function _saveCurrentFilterSnapshot() {
  if (!window._uniSnapshotFilters) return;
  clearTimeout(_cvFiltT);
  if (_cvEditingNow()) return;   // 編集中の条件をリストの絞り込みとして覚えない（v53.007）
  if (_isDyn(_curView())) return;   // 条件で作ったリストの変更は「上書き保存」を押したときだけ（v53.020）
  if (_cvFiltShown !== (_curId || 'master')) return;   // まだ覚えた分を戻していない画面は記録しない（v53.009）
  _cvFiltRecord(_curId || 'master', _cvFiltCurrent());
  // リストの持ち物（view.searchQuery）としては保存しない（v52.872）。
  // 一度テストで打った「-quick」がリストに焼き付き、リロードのたびに復活して
  // 「何度直しても0本のまま」になっていた。覚えるのは上の _cvFiltRecord（端末の控えと
  // クラウドの cvFilters。リストの本体とは別の場所）。保存済みの searchQuery は消さない（読まなくなるだけ）。
}

// ── 条件で作ったリスト＝保存した絞り込み（v53.020・オーナー「カスタムのプレイリストは、ある特定のフィルターの状態を保存してるだけ」）──
// 以前は「リストの条件」で範囲を切り、その上に別の「絞り込み」を重ねていた。絞り込みはリストの中しか見えないので、
// ほかのチャンネル・プレイリストを足せず、リセットしても全部の動画に戻らなかった（条件を変える画面は奥の「編集」だけ）。
// いまは開くと、保存した条件をふつうのフィルターとして掛ける（範囲は全部の動画）。リセットで全部、何でも足し引きできる。
// 【データ経路】リストの条件（view.filterConditions / view.searchQuery → _save → localStorage wk_cv_views・クラウド・全端末）を
//   書き換えるのは「上書き保存」を押したときだけ（オーナー決定 1）。触っただけ・リセットしただけ・離れただけでは書かない。
//   条件なし（全部）で上書きするときは確かめる。直後のトーストで取り消せる（前の条件をそのまま書き戻す）。
//   このリストの「前回の絞り込み」（cvFilters・v52.959）は覚えない・使わない（保存済みの分は消さない）。開くといつも保存した状態。
const _isDyn = v => !!(v && !v.isMaster && v.saveMode === 'dynamic');
const _curView = () => (_curId ? _views.find(v => v.id === _curId) : null);
let _cvDynBase = null;    // { id, key } 開いたとき（保存したとき）の絞り込みの形
let _cvDynForce = false;  // 条件の編集画面で保存した直後は、変更中でも保存した条件で開き直す
function _cvDynKey() {
  return _cvFiltNorm({ fc: _getCurrentFilterConditions(), q: String(window.wkSearchWord ? window.wkSearchWord() : (_cvSrchQ || '')).trim() });
}
function _cvDynDirty() {
  const v = _curView();
  if (_cvEditingNow()) return false;   // 条件の編集画面の中は、その画面の保存ボタンが担当する
  return !!(_isDyn(v) && _cvDynBase && _cvDynBase.id === v.id && _cvDynKey() !== _cvDynBase.key);
}
// 保存してある条件を、ライブラリの絞り込み（window.filters・真偽の絞り込み）に入れる。条件の編集画面と同じ読み方
function _cvCondsToFilters(fc) {
  const f = window.filters || {};
  if (!fc) return;
  // タグ: 条件の形（tb/cat/pos/tech・グループID）から、ライブラリの呼び名へ（読み替えは tag-filter.js）
  window.tagFilter?.fromPlain(fc, f, 'fc', 'lib');
  if (!f.channel)  f.channel  = new Set();
  if (!f.playlist) f.playlist = new Set();
  (fc.ch || []).forEach(x => f.channel.add(x));
  (fc.pl || []).forEach(x => f.playlist.add(x));
  window.unwOnly     = !!fc.unwOnly;
  window.watchedOnly = !!fc.watchedOnly;
  window.bmOnly      = !!fc.bmOnly;
  window.memoOnly    = !!fc.memoOnly;
}
// 設定「未使用のタググループの条件もカスタムリストで効かせる」がオフのときに見ない条件のグループ（_applyConditions と同じ）
function _cvSkipGids() {
  const _R = window.tagRegistry;
  return (_R && _R.pref && _R.pref('unusedCondApply') === false) ? _R.groups().filter(g => g.slot < 0).map(g => g.id) : [];
}
// 条件で作ったリストの条件を、フィルターの窓の形（_uniSnapshotFilters と同じ）にして返す（読むだけ・v53.162）。
// window.filters には触らない（触ると開いているリストの「前回の絞り込み」として覚えられる＝v53.007 の教訓）。
// マインドマップでリストを選んだとき、ライブラリと同じく「保存した絞り込み」として窓に掛け、そこから変えられるようにする
window._cvDynSnap = function(view) {
  if (!_isDyn(view)) return null;
  const fc = view.filterConditions, f = {};
  if (fc) {
    window.tagFilter?.fromPlain(fc, f, 'fc', 'lib');
    f.channel = new Set(fc.ch || []); f.playlist = new Set(fc.pl || []);
    if (window.tagFilter) _cvSkipGids().forEach(gid => window.tagFilter.setFor(f, gid, 'lib').clear());
  }
  const snap = {};
  Object.keys(f).forEach(k => { snap[k] = f[k] instanceof Set ? [...f[k]] : f[k]; });
  snap._unwOnly = !!(fc && fc.unwOnly); snap._watchedOnly = !!(fc && fc.watchedOnly); snap._bmOnly = !!(fc && fc.bmOnly); snap._memoOnly = !!(fc && fc.memoOnly);
  return { snap, q: String(view.searchQuery || '').trim() };
};
// 開く: 今の絞り込みを全部消して、保存した条件と語を入れる（画面のための状態だけ。リストには書かない）
function _cvDynLoad(view) {
  const q = view.searchQuery || '';
  _cvSrchQ = q;
  window.wkSetSearchWord ? window.wkSetSearchWord(q, { silent: true }) : null;
  window._uniRestoreFilters?.({});
  _cvCondsToFilters(view.filterConditions);
  // 効かせない設定のグループの条件はフィルターに掛けない（一覧の本数と同じにする）。条件そのものは上書き保存でもそのまま残す
  if (window.tagFilter) _cvSkipGids().forEach(gid => window.tagFilter.setFor(window.filters, gid, 'lib').clear());
  // 整理の表の絞り込み（orgFilters）にも同じものを入れる（_uniRestoreFilters が両方に配る）
  if (window._uniSnapshotFilters && window._uniRestoreFilters) window._uniRestoreFilters(window._uniSnapshotFilters());
  _cvFiltShown = view.id;
  _cvDynBase = { id: view.id, key: _cvDynKey() };
}
// サイドパネルと統合フィルターの窓に「変更あり・上書き保存／元に戻す」を出す（画面の中だけ）
function _cvDynBarSync() {
  const v = _curView(), dirty = _cvDynDirty();
  const bar = document.getElementById('cv-dyn-bar');
  if (bar) {
    if (dirty) {
      bar.style.display = 'flex';
      bar.innerHTML = `<span style="flex:1;min-width:0;font-size:11px;font-weight:700;color:var(--accent)">変更あり</span>` +
        `<button class="lvt-inner-btn" style="flex:0 0 auto;padding:4px 8px;font-size:11px" onclick="window._cvDynRevert()">元に戻す</button>` +
        `<button class="lvt-inner-btn" style="flex:0 0 auto;padding:4px 8px;font-size:11px;background:var(--accent);color:var(--on-accent);border-color:var(--accent)" onclick="window._cvDynSave()">上書き保存</button>`;
    } else { bar.style.display = 'none'; bar.innerHTML = ''; }
  }
  const ub = document.getElementById('uni-cv-over-btn');
  if (ub) ub.style.display = (dirty && !_cvEditingNow()) ? '' : 'none';
  if (ub && v) ub.title = `「${v.label}」の条件をいまの絞り込みで上書きします`;
}
window._cvDynBarSync = _cvDynBarSync;
window._cvDynState = () => { const v = _curView(); return { dyn: _isDyn(v), dirty: _cvDynDirty(), id: v ? v.id : null }; };
window._cvDynSave = function() {
  const v = _curView();
  if (!_isDyn(v)) return;
  const fc = _getCurrentFilterConditions();
  // フィルターに掛けていない（効かせない設定の）グループの条件は、前の条件のまま残す（黙って消さない）
  if (window.tagFilter && v.filterConditions) _cvSkipGids().forEach(gid => {
    const old = window.tagFilter.selected(v.filterConditions, gid, 'fc');
    if (old.size) fc[window.tagFilter.keyFor(gid, 'fc')] = [...old];
  });
  const q = String(window.wkSearchWord ? window.wkSearchWord() : (_cvSrchQ || '')).trim();
  if (!Object.keys(fc).length && !q &&
      !confirm(`「${v.label}」を条件なし（全部の動画）で上書き保存します。よろしいですか？`)) return;
  const prev = { fc: v.filterConditions == null ? v.filterConditions : JSON.parse(JSON.stringify(v.filterConditions)),
                 had: Object.prototype.hasOwnProperty.call(v, 'searchQuery'), q: v.searchQuery };
  v.filterConditions = fc;
  v.searchQuery = q;
  _save();
  _cvDynBase = { id: v.id, key: _cvDynKey() };
  _cvDynBarSync();
  _renderViewBar();
  const id = v.id;
  const undo = () => {
    const w = _views.find(x => x.id === id);
    if (!w) return;
    w.filterConditions = prev.fc;
    if (prev.had) w.searchQuery = prev.q; else delete w.searchQuery;
    _save();
    if (_curId === id) { _cvDynLoad(w); window.AF?.(); }
    _cvDynBarSync();
    _renderViewBar();
  };
  window.toastUndo ? window.toastUndo(`「${v.label}」の条件を上書き保存しました`, undo) : window.toast?.(`「${v.label}」の条件を上書き保存しました`);
};
window._cvDynRevert = function() {
  const v = _curView();
  if (!_isDyn(v)) return;
  _cvDynLoad(v);
  window.buildSidebarFovRows?.();
  window.refreshOpenSbAccordions?.();
  window.AF?.();
  _cvDynBarSync();
};

function _restoreFilterSnapshot(key) {
  const snap = _viewFilterSnapshots[key];
  // 検索ワードの復元: セッション内スナップショットを優先（直近のクリア操作も尊重）、
  // 無ければ view に永続保存した searchQuery を復元（リロード後の再訪でワードを呼び戻す）。
  const view = _views.find(v => v.id === key);
  // 条件で作ったリスト（dynamic）は、語もそのリストの定義の一部なので戻す。
  // 手で選んだリスト（manual）は、語は一時的な操作でしかないので戻さない（v52.872）。
  const _defQ = (view && view.saveMode === 'dynamic') ? (view.searchQuery || '') : '';
  // 前回の検索語があればそれ（空にしたなら空のまま）、無ければ条件で作ったリストに保存してある語（v53.016）。
  // v53.011 で「空ならリストの語」にしたら、検索欄で消した語が開き直すたびに戻ってきた（オーナー「polish を消してもなんどでも復活する」）
  const q = (snap && typeof snap._search === 'string') ? snap._search : _defQ;
  // ワードは _uniRestoreFilters より先に確定する。_uniRestoreFilters は AF→_cvUpdateSearch を
  // 誘発することがあり、その時点で _cvSrchQ が未設定(空)だと searchQuery を空で上書きしてしまうため。
  _cvSrchQ = q;
  // ここで window._uniVideoQ に入れてはいけない（v52.871）。
  // _uniVideoQ は統合フィルターの「動画を探す」欄の別物で、判定は
  //   タイトル＋チャンネル名に、打った文字がそのまま含まれるか
  // だけ。演算子を解釈しないので、「-quick」を入れると **どの動画にも当たらず全部消える**。
  // しかも見ているのはカード表示（filt）だけなので、「テーブルには出るのにカードは0本」になる。
  // リストに保存された検索語はリロード後も復元されるため、一度この形になると
  // ハードリロードしても 0本 のままだった。
  window.wkSetSearchWord ? window.wkSetSearchWord(q, { silent: true })
                         : ['si-lib-pc','si-org','si-org-pc','si'].forEach(id => { const el = document.getElementById(id); if (el) el.value = q; });
  // window.filters + boolean + titleQ を復元（記憶が無ければ空＝完全クリア）。
  // 条件ビューの filterConditions は window.filters に入れない（絞り込みは
  // _getViewVideos→_applyConditions→_cvVideoIds で行う。入れると次リストへ漏れる）。
  _cvFiltShown = key;
  if (window._uniRestoreFilters) window._uniRestoreFilters(snap || {});
}

// filter state
const filterState = {}; // { [viewId]: { [colId]: filterData } }
let _filterCtx = null;
let _cvDragSrc = null;

function _esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function getOptionColor(options, value) {
  const idx = (options || []).indexOf(value);
  return SEL_COLORS[((idx % SEL_COLORS.length) + SEL_COLORS.length) % SEL_COLORS.length];
}

// ── Storage ──
// _nextColId を既存データの最大値に更新（セッション跨ぎの ID 重複防止）
function _syncNextColId() {
  _views.forEach(v => {
    (v.columns || []).forEach(c => {
      if (c.id && c.id.startsWith('col')) {
        const n = parseInt(c.id.slice(3));
        if (!isNaN(n) && n > _nextColId) _nextColId = n;
      }
    });
  });
}

const _UTPL_KEY = 'wk_cv_user_tpls';
function _saveTemplates() {
  try { localStorage.setItem(_UTPL_KEY, JSON.stringify(_cvUserTemplates)); } catch(e) {}
}
function _loadTemplates() {
  try { const r = localStorage.getItem(_UTPL_KEY); if (r) _cvUserTemplates = JSON.parse(r); } catch(e) {}
}

// ══════════════════════════════════════════════════════════
// ── 共有列（マスターと複数のリストで使う列）──
// ══════════════════════════════════════════════════════════
// 【データ経路】
//   定義: _shared.cols = [{id:'gc_…', type, label, options?, pastDays?, futureDays?, unit?}]
//         → localStorage(wk_cv_shared) ＋ settings.cvShared（saveUserSettings）→ 全端末
//   値:   動画オブジェクトの v.cf[列id]。videos.json（saveUserData の競合チェック付き経路）で保存。
//         リストの rowData は使わない＝同じ動画はどのリスト・マスターでも同じ値。
//   リスト側: view.columns に参照 {id, shared:true, width?, hidden?, def} だけを置く。
//         type/label/options 等は定義へのアクセサ（列挙されない＝JSONには出ない）。
//         def は定義の写し。定義が他端末の古い保存で消えても、使っているリストから復元できる。
//   マスター: _shared.master = {columns:[参照…], unifiedOrder:[…]}
// 【安全側の約束】
//   ・共有列の定義は足すだけ。ライブラリから定義を消す操作は無い。
//   ・リスト/マスターから「外す」は参照を外すだけ。動画の値（v.cf）は消さない。
//   ・共有列にする変換は、元の列を view.sharedFrom に、値を rowData にそのまま残す。
//   ・一度も共有列を持ったことの無い端末は cvShared に null を書く＝クラウドを空で上書きしない。
const _SH_KEY = 'wk_cv_shared';
// off … 「この列を非表示にする」（全部のリスト・マスターの一覧と表から見えなくする。値は消さない）
const _SH_DEF_KEYS = ['type', 'label', 'options', 'pastDays', 'futureDays', 'unit', 'off'];
const _MASTER_ID = '__master__';
// deleted … 「完全に削除」した列の id（削除した印）。全端末に同期し、どこからも復活させない
let _shared = { cols: [], master: { columns: [], unifiedOrder: [] }, deleted: [] };
const _isDeleted = id => _shared.deleted.includes(id);
const _masterView = { id: _MASTER_ID, label: 'マスター', isMaster: true, saveMode: 'dynamic',
  columns: [], rowData: {}, unifiedOrder: [] };

const _isSharedId = id => typeof id === 'string' && id.startsWith('gc_');
function _shDef(id) { return _shared.cols.find(c => c.id === id) || null; }
function _newSharedId() { return 'gc_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function _defSnap(d) {
  const o = {};
  _SH_DEF_KEYS.forEach(k => { if (d[k] !== undefined) o[k] = JSON.parse(JSON.stringify(d[k])); });
  return o;
}
// 定義の形が正しいものだけ受け取る
function _cleanDef(d) {
  if (!d || typeof d !== 'object' || !_isSharedId(d.id) || !d.type) return null;
  return { id: d.id, ..._defSnap(d) };
}

// 参照（リスト/マスターの列）を作る。type/label 等は定義を読み書きする。
function _mkRef(src) {
  const ref = { id: src.id, shared: true };
  if (src.width) ref.width = src.width;
  if (src.hidden) ref.hidden = true;
  // 定義が無い（他端末の古い保存で消えた等）なら、写しから定義を復元する（足すだけ）。
  // 完全に削除した列は復元しない
  if (!_shDef(src.id) && !_isDeleted(src.id) && src.def && src.def.type) {
    const d = _cleanDef({ id: src.id, ...src.def });
    if (d) _shared.cols.push(d);
  }
  const d0 = _shDef(src.id);
  if (d0) ref.def = _defSnap(d0);
  else if (src.def) ref.def = src.def;
  _SH_DEF_KEYS.forEach(k => Object.defineProperty(ref, k, {
    get: () => { const d = _shDef(ref.id); return d ? d[k] : undefined; },
    set: val => { const d = _shDef(ref.id); if (d) d[k] = val; },
    enumerable: false, configurable: true
  }));
  return ref;
}
function _hydrateView(view) {
  if (!view || !Array.isArray(view.columns)) return;
  view.columns = view.columns.filter(c => !(c && c.shared && _isDeleted(c.id))).map(c => (c && c.shared) ? _mkRef(c) : c);
  if (Array.isArray(view.unifiedOrder)) view.unifiedOrder = view.unifiedOrder.filter(id => !_isDeleted(id));
}
// 描画できる列（共有列で定義がまだ届いていないもの・非表示にした列は描かない。参照は消さない）
function _liveCols(view) { return (view && view.columns || []).filter(c => c && c.type && !c.off); }
// どの表の一覧にも並べるカスタム列（非表示にしたものも位置は保つので全部）
function _libIds() { return _shared.cols.map(d => d.id); }

function _hasShared() { return _shared.cols.length > 0 || _masterView.columns.length > 0 || _shared.deleted.length > 0; }
function _loadShared() {
  try {
    const raw = localStorage.getItem(_SH_KEY);
    if (!raw) return;
    const o = JSON.parse(raw);
    _shared.deleted = (Array.isArray(o.deleted) ? o.deleted : []).filter(_isSharedId);
    _shared.cols = (Array.isArray(o.cols) ? o.cols : []).map(_cleanDef).filter(d => d && !_isDeleted(d.id));
    const m = o.master || {};
    _masterView.columns = (Array.isArray(m.columns) ? m.columns : []).filter(c => c && _isSharedId(c.id) && !_isDeleted(c.id)).map(_mkRef);
    _masterView.unifiedOrder = (Array.isArray(m.unifiedOrder) ? m.unifiedOrder : []).filter(id => !_isDeleted(id));
  } catch (e) { console.warn('[cvShared] load failed', e); }
}
function _sharedRaw() {
  if (!_hasShared()) return null; // 一度も使っていない端末は null（クラウドを空で上書きしない）
  return {
    cols: _shared.cols.map(d => ({ id: d.id, ..._defSnap(d) })),
    deleted: [..._shared.deleted],
    master: { columns: JSON.parse(JSON.stringify(_masterView.columns)), unifiedOrder: [...(_masterView.unifiedOrder || [])] }
  };
}
function _saveShared() {
  const raw = _sharedRaw();
  if (!raw) return;
  try { localStorage.setItem(_SH_KEY, JSON.stringify(raw)); } catch (e) {}
}
// 参照の写し(def)を最新の定義に揃える
function _refreshSharedSnaps() {
  const upd = c => { if (c && c.shared) { const d = _shDef(c.id); if (d) c.def = _defSnap(d); } };
  _views.forEach(v => (v.columns || []).forEach(upd));
  _masterView.columns.forEach(upd);
}
window._cvSharedRaw = _sharedRaw;
// クラウドから受け取る。定義は id ごとに足し合わせ（クラウド優先・手元にしか無いものも残す）。
// マスターの列は、クラウドに1つ以上あるときだけ採用（空で手元を上書きしない）。
window._cvApplySharedRemote = function(obj) {
  if (!obj || !Array.isArray(obj.cols)) return false;
  // 削除した印は足し合わせ（どの端末で削除しても全端末で消えたままにする）
  (Array.isArray(obj.deleted) ? obj.deleted : []).forEach(id => { if (_isSharedId(id) && !_isDeleted(id)) _shared.deleted.push(id); });
  obj.cols.map(_cleanDef).filter(d => d && !_isDeleted(d.id)).forEach(d => {
    const i = _shared.cols.findIndex(c => c.id === d.id);
    if (i >= 0) _shared.cols[i] = d; else _shared.cols.push(d);
  });
  const m = obj.master || {};
  if (Array.isArray(m.columns) && m.columns.length) {
    _masterView.columns = m.columns.filter(c => c && _isSharedId(c.id)).map(_mkRef);
    if (Array.isArray(m.unifiedOrder)) _masterView.unifiedOrder = m.unifiedOrder;
  }
  _purgeDeletedRefs();
  _saveShared();
  if (!_curId && window._libViewMode === 'org') window.renderOrg?.();
  return true;
};

// 削除した印のある列を、定義・マスター・各リストの参照から外す（値は _purgeDeletedValues）
function _purgeDeletedRefs() {
  if (!_shared.deleted.length) return false;
  let changed = false;
  _shared.cols = _shared.cols.filter(d => { if (_isDeleted(d.id)) { changed = true; return false; } return true; });
  [..._views, _masterView].forEach(v => {
    const n = (v.columns || []).length;
    v.columns = (v.columns || []).filter(c => !(c && c.shared && _isDeleted(c.id)));
    if (v.columns.length !== n) changed = true;
    if (Array.isArray(v.unifiedOrder)) v.unifiedOrder = v.unifiedOrder.filter(id => !_isDeleted(id));
  });
  return changed;
}
// 削除した列の値を動画から消す（完全に削除した列だけ。ほかの値には触らない）
function _purgeDeletedValues(onlyId) {
  const ids = onlyId ? [onlyId] : _shared.deleted;
  if (!ids.length) return 0;
  let n = 0;
  (window.videos || []).forEach(v => {
    const hasCf = v.cf && typeof v.cf === 'object';
    if (!hasCf && !v.cfLog) return;
    ids.forEach(id => {
      if (hasCf && id in v.cf) { delete v.cf[id]; n++; }
      if (v.cfLog && typeof v.cfLog === 'object' && id in v.cfLog) { delete v.cfLog[id]; n++; }
    });
  });
  if (n) window.debounceSave?.();
  return n;
}

// ── セルの値の読み書き（共有列は動画、それ以外はリストの rowData）──
function _videoOf(vid) { return _cvVideoById(window.videos || []).get(vid) || null; }
function _cellVal(view, vid, col) {
  if (!col) return undefined;
  if (col.shared) { const v = _videoOf(vid); return (v && v.cf && typeof v.cf === 'object') ? v.cf[col.id] : undefined; }
  return ((view.rowData || {})[vid] || {})[col.id];
}
function _setCellVal(view, vid, col, val) {
  if (!col) return;
  if (col.shared) {
    const v = _videoOf(vid);
    if (!v) return;
    if (!v.cf || typeof v.cf !== 'object') v.cf = {};
    v.cf[col.id] = val;
    window.debounceSave?.();   // 動画データとして保存（videos.json）
    return;
  }
  if (!view.rowData) view.rowData = {};
  if (!view.rowData[vid]) view.rowData[vid] = {};
  view.rowData[vid][col.id] = val;
  _save();
}

function _findView(id) { return id === _MASTER_ID ? _masterView : _views.find(v => v.id === id); }
// 列メニュー等が相手にする「いま表示中のテーブル」。マスターは共有列を持つときだけ
// （持たないときは従来の列メニューのまま）。
function _activeTableView() {
  if (_curId) return _views.find(v => v.id === _curId) || null;
  if (window._libViewMode === 'org') return _masterView;
  return null;
}
// マスターのテーブル描画後に共有列を差し込む（リスト表示中は何もしない）
function _masterAfterRender() {
  if (_curId) return;
  _addCvCols(_masterView);
}

function _load() {
  try {
    _loadShared();
    const raw = localStorage.getItem('wk_cv_views');
    if (raw) _views = JSON.parse(raw);
    _views.forEach(v => { if (!v.rowData) v.rowData = {}; _hydrateView(v); });
    _cvFpRemember();
    _syncNextColId();
    _loadTemplates();
    const prefs = localStorage.getItem('wk_cv_col_prefs');
    if (prefs) { const p = JSON.parse(prefs); cvColOrder = p.order || cvColOrder; cvColVisibility = p.vis || cvColVisibility; }
  } catch(e) { _views = []; }
}

// ── この端末で作って、まだクラウドへ送れていないリスト（v53.159）──
// 起動の読み込みが終わるまでは送らない（firebase.js の _settingsReady）。読み込みが終わるとクラウドの一覧で
// 手元の一覧を置き換えるので、その間に作ったリストは手元からも消えていた（オーナー「新しくつくったリストが端末を横断して保存されていない」）。
// 作ったときに id だけを控え、送れたら外す。起動時のまとめ（_cvLoadAndMerge）は、控えにある id だけを手元から残して送る。
// 控えに載るのは「この端末で作り、一度もクラウドに届いていない」リストだけ＝ほかの端末で消したリストは生き返らない。
const _CV_PEND = 'wk_cv_pending';
function _cvPendRead() { try { const a = JSON.parse(localStorage.getItem(_CV_PEND) || '[]'); return Array.isArray(a) ? a.filter(x => typeof x === 'string') : []; } catch (e) { return []; } }
function _cvPendWrite(a) { try { a.length ? localStorage.setItem(_CV_PEND, JSON.stringify(a)) : localStorage.removeItem(_CV_PEND); } catch (e) {} }
function _cvPendAdd(id) { const a = _cvPendRead(); if (id && !a.includes(id)) { a.push(id); _cvPendWrite(a); } }
window._cvPendDel = function(id) { const a = _cvPendRead(); if (a.includes(id)) _cvPendWrite(a.filter(x => x !== id)); };
window._cvPendingIds = _cvPendRead;

function _save() {
  _cvStampEdited();
  _refreshSharedSnaps();
  _saveShared();
  try {
    localStorage.setItem('wk_cv_views', JSON.stringify(_views));
  } catch(e) {}
  // 新形式: 変更されたプレイリストだけを個別ドキュメントへ同期（多端末クロバー＆1MiB上限対策）
  window._cvSyncRemote?.();
  // 旧形式: settings.customViews への保存も当面維持（無回帰フォールバック）
  window.saveUserSettings?.();
}

// ── 起動時に表示するリストの設定 ＆ 直前に開いていたリストの記憶 ──
// 設定(list/scope)と共有スコープ時の直近ビューは Firestore の小ドキュメント
// (data/cvStartup, saveCvStartup/loadCvStartup)に集約して全端末同期する。
// 端末ごとスコープの直近ビューは localStorage(wk_cv_lastView)＝端末ローカル。
//   list : 'last'   … 前回開いていたリストを復元（既定）
//          'master' … 常にマスターを表示
//   scope: 'device' … 直近ビューを端末ごとに記憶（既定）
//          'shared' … 直近ビューを全端末で共有
const _LAST_VIEW_KEY   = 'wk_cv_lastView';  // 端末ごとの直近ビューID
const _STARTUP_CFG_KEY = 'wk_cvStartup';    // 起動設定のローカルミラー {list,scope}（即時利用/オフライン用）
let _lastViewRestoreDone = false;

window._startupCfg = { list: 'last', scope: 'device' };
window._cvLastViewShared = ''; // 共有スコープ時の直近ビューID（Firestore同期値）

// ローカルミラーから起動設定を読む（Firestore読込前の即時反映用）
(function _loadStartupCfgLocal() {
  try {
    const c = JSON.parse(localStorage.getItem(_STARTUP_CFG_KEY) || '{}');
    if (c.list === 'master' || c.list === 'last')  window._startupCfg.list  = c.list;
    if (c.scope === 'device' || c.scope === 'shared') window._startupCfg.scope = c.scope;
  } catch(e) {}
})();

// Firestore(data/cvStartup)の内容を適用（loadCvStartup から呼ばれる）
window._applyCvStartup = function(data) {
  if (!data || typeof data !== 'object') return;
  if (data.list === 'master' || data.list === 'last')  window._startupCfg.list  = data.list;
  if (data.scope === 'device' || data.scope === 'shared') window._startupCfg.scope = data.scope;
  if (typeof data.lastView === 'string') window._cvLastViewShared = data.lastView;
  try { localStorage.setItem(_STARTUP_CFG_KEY, JSON.stringify({ list: window._startupCfg.list, scope: window._startupCfg.scope })); } catch(e) {}
  window._cvSyncStartupUI?.();
};

// 設定画面の <select> を現在値へ同期
window._cvSyncStartupUI = function() {
  const l = document.getElementById('setting-startup-list');
  const s = document.getElementById('setting-startup-scope');
  if (l) l.value = window._startupCfg.list;
  if (s) s.value = window._startupCfg.scope;
};

// 設定画面の <select> 変更時（onchange）
window._saveStartupListCfg = function() {
  const l = document.getElementById('setting-startup-list');
  const s = document.getElementById('setting-startup-scope');
  if (l && (l.value === 'master' || l.value === 'last'))  window._startupCfg.list  = l.value;
  if (s && (s.value === 'device' || s.value === 'shared')) window._startupCfg.scope = s.value;
  try { localStorage.setItem(_STARTUP_CFG_KEY, JSON.stringify({ list: window._startupCfg.list, scope: window._startupCfg.scope })); } catch(e) {}
  // 共有へ切り替えた場合は現在の選択を共有値の初期値にする
  if (window._startupCfg.scope === 'shared') window._cvLastViewShared = _curId || '';
  window.saveCvStartup?.({ list: window._startupCfg.list, scope: window._startupCfg.scope, lastView: window._cvLastViewShared || '' });
};

let _startupSaveT = null;
function _saveStartupStateSoon() {
  clearTimeout(_startupSaveT);
  _startupSaveT = setTimeout(() => {
    window.saveCvStartup?.({ list: window._startupCfg.list, scope: window._startupCfg.scope, lastView: window._cvLastViewShared || '' });
  }, 800);
}

function _saveLastView() {
  try { localStorage.setItem(_LAST_VIEW_KEY, _curId || ''); } catch(e) {} // 端末ごと値は常に更新
  if (window._startupCfg.scope === 'shared') {
    window._cvLastViewShared = _curId || '';
    _saveStartupStateSoon(); // 共有時のみ小docをデバウンス同期（大きな設定docは書かない）
  }
}

// ── 起動時、前回開いていたリストを開くまで（v53.018・オーナー決定 mock-startup-loading.html の 1 と 4）──
// 1: この端末の控え（wk_cv_views・wk_cv_lastView）から、アプリの準備ができた直後（最初の AF。列の並び等を読み込んだ後）に開く。
//    v53.010 は早すぎて（organize.js が動く前）マスターの列の並びが空になった。その順番は守る。
// 4: 開くまでの間はマスターを出さず「前回開いていたリスト「…」を開いています…」と設定の案内を出す。
//    サイドパネルのリスト名はそのリスト、絞り込みは押せない。画面の中だけ（何も保存しない）。
let _bootView = null, _bootEl = null, _bootT = null;
function _bootPos() {
  const m = document.getElementById('libMain'); if (!m || !_bootEl) return;
  const r = m.getBoundingClientRect();
  // 右と下は画面の端に合わせる（幅・高さを測った値で決めない）。測った値は表示の大きさ（body.style.zoom）や
  // 測った瞬間の並びで画面より大きくなることがあり、文字サイズ105%のスマホで右が切れた（v53.155）。左と上は本体の位置（拡大を割り戻す）
  const k = window.wkZoomK ? window.wkZoomK() : 1;
  if (r.width > 0) Object.assign(_bootEl.style, { left: Math.max(0, r.left / k) + 'px', top: Math.max(0, r.top / k) + 'px', right: '0', bottom: '0', width: 'auto', height: 'auto' });
}
function _bootShow() {
  if (_bootEl || _curId || _lastViewRestoreDone) return;
  if (window._startupCfg.list === 'master' || window._startupCfg.scope === 'shared') return;
  let saved = ''; try { saved = localStorage.getItem(_LAST_VIEW_KEY) || ''; } catch (e) {}
  const view = saved && _views.find(v => v.id === saved);
  if (!view || !document.getElementById('libMain')) return;
  _bootView = view;
  const el = document.createElement('div');
  el.id = 'cv-boot-loading';
  el.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;z-index:900;background:var(--bg);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center;box-sizing:border-box';
  el.innerHTML = `<div class="cv-boot-spin"></div>
    <div style="font-size:15px;font-weight:700;color:var(--text)">${_esc(`前回開いていたリスト「${view.label}」を開いています…`)}</div>
    <div style="font-size:12px;color:var(--text3);line-height:1.7;max-width:380px;background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:10px 14px">
      <span>起動時に開くリストは</span><br><a href="#" id="cv-boot-setting" style="color:var(--accent);font-weight:700;text-decoration:none">Settings ＞ 外観設定 ＞ 起動時のリスト</a><span> で変えられます（いまは「前回開いたリスト」）</span>
    </div>`;
  document.body.appendChild(el);
  _bootEl = el;
  el.querySelector('#cv-boot-setting').onclick = e => {
    e.preventDefault();
    window.switchTab?.('settings');
    setTimeout(() => document.getElementById('setting-startup-list')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 120);
  };
  if (!document.getElementById('cv-boot-style')) {
    const st = document.createElement('style'); st.id = 'cv-boot-style';
    st.textContent = '.cv-boot-spin{width:28px;height:28px;border-radius:50%;border:3px solid var(--border);border-top-color:var(--accent);animation:cvBootSp 1s linear infinite}@keyframes cvBootSp{to{transform:rotate(360deg)}}#libSidebar.cv-booting .lib-sb-body>*:not(:first-child){opacity:.45;pointer-events:none}';
    document.head.appendChild(st);
  }
  document.getElementById('libSidebar')?.classList.add('cv-booting');
  // 起動中は本体の位置が動く（上の帯が出入りする）ので、出ている間は毎フレーム合わせる（v53.155。最初に測った位置のままだと上にすき間ができ、マスターが見えた）
  _bootPos(); window.addEventListener('resize', _bootPos);
  { const tick = () => { if (!_bootEl) return; _bootPos(); requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
  _bootT = setTimeout(_bootHide, 20000);   // 何かで開けなかったときに出しっぱなしにしない
  _renderViewBar();
}
function _bootHide() {
  if (!_bootEl && !_bootView) return;
  clearTimeout(_bootT);
  _bootEl?.remove(); _bootEl = null; _bootView = null;
  window.removeEventListener('resize', _bootPos);
  document.getElementById('libSidebar')?.classList.remove('cv-booting');
  _renderViewBar();
}
// アプリの準備ができた直後に呼ばれる（index.html の最初の AF）。端末ごとの記憶なら、クラウドを待たずに開く
// 動画（この端末の控え）が出てから開く。動画が0本のうちに開くと、カード表示のリストは中身を0本で数えたままになる
let _cvRestoredEarly = false, _cvEarlyReshown = false;
window._cvRestoreLastViewEarly = function() {
  if (_lastViewRestoreDone || window._startupCfg.scope === 'shared') return;
  if (!(window.videos || []).length) return;   // 次の AF でもう一度
  _restoreLastViewOnce();
  if (_lastViewRestoreDone && _curId) _cvRestoredEarly = true;
};
function _restoreLastViewOnce() {
  _restoreLastViewOnceInner();
  if (_lastViewRestoreDone) _bootHide();   // 開いた・開かないと決まったら読み込み中を消す
}
function _restoreLastViewOnceInner() {
  if (_lastViewRestoreDone) return;
  if (window._startupCfg.list === 'master') { _lastViewRestoreDone = true; return; } // 常にマスター
  let saved = '';
  if (window._startupCfg.scope === 'shared') saved = window._cvLastViewShared || '';
  else { try { saved = localStorage.getItem(_LAST_VIEW_KEY) || ''; } catch(e) {} }
  if (!saved) { _lastViewRestoreDone = true; return; }  // 記憶なし → master のまま
  if (!_views.length) return;                           // ビュー未ロード → 次の呼び出しを待つ
  _lastViewRestoreDone = true;
  if (_curId) return;                                   // すでにビューへ遷移済み
  const view = _views.find(v => v.id === saved);
  if (!view) return;                                    // 削除済み → master のまま
  // 起動タブが Library(home) のときだけ復帰。notes/settings 等を起動タブにしている場合は邪魔しない。
  if (!document.getElementById('homeTab')?.classList.contains('active')) return;
  try {
    // 表示モードをビュー種別に合わせて先に確定＆ホスト表示を切替。
    // これで _showView が「モード一致(=IF)分岐」を通り、保存済み検索ワードがクリアされず適用される。
    const mode = (view.viewType || 'table') === 'card' ? 'card' : 'org';
    window._libViewMode = mode;
    window._libView?.(mode);
    _showView(saved);
  } catch(e) { console.error('restore last view:', e); }
}

// ── ビューバー描画 ──
function _renderViewBar() {
  // サイドバー「リスト」ボタンに現在選択中のリスト名を表示
  const iconEl = document.getElementById('cv-list-icon');
  const nameEl = document.getElementById('cv-list-name');
  const editBtn = document.getElementById('cv-list-edit');
  const addBtn = document.getElementById('cv-list-add');
  if (addBtn) addBtn.style.display = 'none';
  if (!iconEl || !nameEl) return;
  if (_curId) {
    const view = _views.find(v => v.id === _curId);
    if (view) {
      iconEl.textContent = view.saveMode === 'dynamic' ? '🔄' : '📌';
      nameEl.textContent = view.label;
      if (editBtn) editBtn.style.display = '';  // カスタムビュー選択中＝編集ボタン表示
      if (addBtn) addBtn.style.display = view.saveMode === 'dynamic' ? 'none' : '';  // 手で選んだリストだけ「＋ 動画」（v53.098）
      return;
    }
  }
  // 前回開いていたリストを開くまでの間は、そのリストの名前を出す（v53.018）
  if (_bootView) {
    iconEl.textContent = _bootView.saveMode === 'dynamic' ? '🔄' : '📌';
    nameEl.textContent = _bootView.label;
    if (editBtn) editBtn.style.display = 'none';
    return;
  }
  // 未選択＝マスター（編集ボタンは隠す）
  iconEl.textContent = '🏠';
  nameEl.textContent = window.t ? window.t('cv.master', 'マスター') : 'マスター';
  if (editBtn) editBtn.style.display = 'none';
}

// リストの表示形式（'card' | 'table'）を取得
function _viewTypeOf(id) {
  if (id === '__master__') {
    const s = localStorage.getItem('wk_masterViewType');
    return s === 'card' ? 'card' : (s === 'org' ? 'table' : (window._libViewMode === 'card' ? 'card' : 'table'));
  }
  const v = _views.find(x => x.id === id);
  return (v && v.viewType === 'card') ? 'card' : 'table';
}

// サイドバー「ビュー」切替：選択中リストの表示形式を変更＆リストごとに記憶
window._cvSetView = function(vt) { // vt: 'card' | 'table'
  const mode = vt === 'card' ? 'card' : 'org';
  if (_curId) {
    const view = _views.find(v => v.id === _curId);
    if (view) { view.viewType = (vt === 'card' ? 'card' : 'table'); _save(); _showView(_curId); }
  } else {
    localStorage.setItem('wk_masterViewType', mode);
    window._libView?.(mode);
  }
};

// ── カスタムビュー選択モーダル ──
let _cvPickerEditMode = false;

window.cvOpenViewPicker = function() {
  let el = document.getElementById('cv-picker-overlay');
  if (!el) {
    el = document.createElement('div');
    el.id = 'cv-picker-overlay';
    el.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9100;display:flex;align-items:center;justify-content:center';
    el.addEventListener('click', e => { if (e.target === el) _closePicker(); });
    document.body.appendChild(el);
  }
  el.innerHTML = _buildPickerHTML();
  el.style.display = 'flex';
};

// ── ピッカーの並べ替え（v52.948・オーナー「リスト名、編集日、動画数で降順、昇順」）──
// 表示の並びだけを変える。_views の順番（「整理」で決める手動の並び・全端末同期）は書き換えない。
// 並べ方はこの端末の好みとして localStorage（wk_cvPickerSort）にだけ置く。
const _CV_PSORT_KEY = 'wk_cvPickerSort';
const _CV_PSORT_KEYS = ['manual', 'name', 'edited', 'count'];
function _cvPickerSortGet() {
  try {
    const o = JSON.parse(localStorage.getItem(_CV_PSORT_KEY) || '{}') || {};
    return { key: _CV_PSORT_KEYS.includes(o.key) ? o.key : 'manual', dir: o.dir === 'asc' ? 'asc' : 'desc' };
  } catch (e) { return { key: 'manual', dir: 'desc' }; }
}
window._cvPickerSetSort = function(key, dir) {
  const cur = _cvPickerSortGet();
  const next = { key: _CV_PSORT_KEYS.includes(key) ? key : cur.key, dir: (dir === 'asc' || dir === 'desc') ? dir : cur.dir };
  try { localStorage.setItem(_CV_PSORT_KEY, JSON.stringify(next)); } catch (e) {}
  const ov = document.getElementById('cv-picker-overlay');
  if (ov) ov.innerHTML = _buildPickerHTML();
};
// 編集日: 中身（名前・選び方・動画・条件・語）が変わった時刻。無ければ作った時刻（id の cv_<時刻>）。
function _cvEditedAt(v) {
  if (typeof v.updatedAt === 'number') return v.updatedAt;
  const m = /^cv_(\d{10,})/.exec(v.id || '');
  return m ? Number(m[1]) : 0;
}
// 表示する順の _views の写し（元の配列は触らない）。counts は id → 本数（不明は -1）。
function _cvPickerOrder(counts) {
  const { key, dir } = _cvPickerSortGet();
  const list = _views.slice();
  if (key === 'manual' || _cvPickerEditMode) return list;
  const sgn = dir === 'asc' ? 1 : -1;
  const idx = new Map(_views.map((v, i) => [v.id, i]));
  const cmp = {
    name:   (a, b) => String(a.label || '').localeCompare(String(b.label || ''), 'ja', { numeric: true, sensitivity: 'base' }),
    edited: (a, b) => _cvEditedAt(a) - _cvEditedAt(b),
    count:  (a, b) => (counts.get(a.id) ?? -1) - (counts.get(b.id) ?? -1),
  }[key];
  return list.sort((a, b) => (cmp(a, b) * sgn) || (idx.get(a.id) - idx.get(b.id)));
}
function _cvPickerSortHTML() {
  const { key, dir } = _cvPickerSortGet();
  const opt = (k, ja) => `<option value="${k}"${key === k ? ' selected' : ''}>${ja}</option>`;
  const st = 'font-size:11px;padding:3px 6px;border:1px solid var(--border);border-radius:7px;background:var(--surface2);color:var(--text2);cursor:pointer';
  const dirBtn = key === 'manual' ? '' :
    `<button class="cv-picker-sort-dir" style="${st}" onclick="window._cvPickerSetSort(null,'${dir === 'asc' ? 'desc' : 'asc'}')" title="${dir === 'asc' ? '昇順' : '降順'}">${dir === 'asc' ? '↑ 昇順' : '↓ 降順'}</button>`;
  return `<select class="cv-picker-sort" style="${st}" onchange="window._cvPickerSetSort(this.value)" title="並び順">
      ${opt('manual', '手動の並び')}${opt('name', 'リスト名')}${opt('edited', '編集日')}${opt('count', '動画数')}
    </select>${dirBtn}`;
}

// 編集日の記録: 保存のたびに中身の指紋を比べ、変わったリストだけ updatedAt を足す（足すだけ・ほかは触らない）。
// 他の端末から来た変更（updatedAt が変わっている）は記録だけして時刻を書き換えない。
const _cvFp = new Map();   // id → { fp, at }
function _cvFingerprint(v) {
  return JSON.stringify([v.label || '', v.saveMode || '', v.videoIds || [], v.filterConditions || null,
    v.saveMode === 'dynamic' ? (v.searchQuery || '') : '']);
}
function _cvFpRemember() { _views.forEach(v => { if (v && v.id && !_cvFp.has(v.id)) _cvFp.set(v.id, { fp: _cvFingerprint(v), at: v.updatedAt }); }); }
function _cvStampEdited() {
  _views.forEach(v => {
    if (!v || !v.id) return;
    const fp = _cvFingerprint(v), prev = _cvFp.get(v.id);
    if (!prev || (prev.fp !== fp && prev.at === v.updatedAt)) v.updatedAt = Date.now();
    _cvFp.set(v.id, { fp, at: v.updatedAt });
  });
}

function _buildPickerHTML() {
  // ── マスター行（先頭） ──
  const masterActive = !_curId;
  const masterRow = `<div class="cv-picker-item${masterActive ? ' active' : ''}" onclick="window._cvClearSelection();window._closePicker()">
    <span class="cv-picker-icon">🏠</span>
    <span class="cv-picker-info">
      <span class="cv-picker-name">${T('cv.master','マスター')}</span>
      <span class="cv-picker-meta">${T('cv.masterDesc','ライブラリ全体')}</span>
    </span>
    <span class="cv-picker-check">${masterActive ? '✓' : ''}</span>
  </div>`;

  // ── カスタムリスト群 ──
  const counts = new Map();
  if (_cvPickerSortGet().key === 'count') _views.forEach(v => { const l = _cvPickerList(v); counts.set(v.id, l ? l.length : -1); });
  const items = _cvPickerOrder(counts).filter(v => !_cvAddIds || v.saveMode !== 'dynamic').map((v, idx) => {
    const icon = v.saveMode === 'dynamic' ? '🔄' : '📌';
    const modeLbl = v.saveMode === 'dynamic' ? T('cv.dynamic','条件で自動選択') : T('cv.manual','手動選択');
    // 動画が未読込のときは 0 と嘘をつかず「—」を出す
    const cnt = _cvPickerCountLabel(v);
    // 「リストに追加」の窓（v53.149）: ✓ は「その動画（選んだ動画すべて）が入っている」
    const inN = _cvAddIds ? _cvAddIds.filter(id => (v.videoIds || []).includes(id)).length : 0;
    const isActive = _cvAddIds ? (inN > 0 && inN === _cvAddIds.length) : (v.id === _curId && !_cvPickFn);
    const addMeta = _cvAddIds && _cvAddIds.length > 1 && inN && inN < _cvAddIds.length ? ` · <span>${inN}本は入っています</span>` : '';

    if (_cvPickerEditMode) {
      return `<div class="cv-picker-item cv-picker-edit-row" data-cv-sort="views" data-cv-id="${v.id}">
        <div class="cv-drag-handle" title="${T('cv.dragSort','ドラッグして並べ替え')}"></div>
        <span class="cv-picker-icon">${icon}</span>
        <span class="cv-picker-info">
          <span class="cv-picker-name">${_esc(v.label)}</span>
          <span class="cv-picker-meta">${modeLbl} · ${cnt}</span>
        </span>
        <button class="cv-picker-save-tpl-btn" onclick="event.stopPropagation();window._cvSaveAsTemplate('${v.id}')" title="テンプレとして保存" style="background:none;border:none;cursor:pointer;font-size:16px;padding:4px;line-height:1">💾</button>
        <button class="cv-picker-del-btn" onclick="event.stopPropagation();window._cvDeleteView('${v.id}')" title="削除">🗑</button>
      </div>`;
    }

    // 条件のうち、どの動画にも付いていない値（タグを消した・統合した後に残ったもの）
    const dead = _cvDeadValues(v);
    const deadHtml = dead.length
      ? `<span class="cv-picker-dead" style="display:block;font-size:11px;color:#d97706;margin-top:2px">`
        + `<span>⚠ 該当する動画が無い条件</span>: `
        + `<span>${dead.map(d => _esc(d.value)).join('、')}</span></span>`
      : '';
    return `<div class="cv-picker-item${isActive ? ' active' : ''}" onclick="window._cvPickerSelect('${v.id}')">
      <span class="cv-picker-icon">${icon}</span>
      <span class="cv-picker-info">
        <span style="display:flex;align-items:center;gap:4px">
          <span class="cv-picker-name">${_esc(v.label)}</span>
        </span>
        <span class="cv-picker-meta">${modeLbl} · ${cnt}${addMeta}</span>
        ${_cvAddIds ? '' : deadHtml}
      </span>
      <span class="cv-picker-check">${isActive ? '✓' : ''}</span>
      <button class="cv-picker-edit-btn" onclick="event.stopPropagation();window._cvPickerEditMenu('${v.id}',this)">${T('cv.edit','編集')}</button>
    </div>`;
  }).join('');

  // ── カスタムビュー見出し（テンプレ/整理を内包） ──
  const editToggleBtn = _views.length > 0 ? `<button onclick="window._cvPickerToggleEdit()" class="cv-picker-organize-btn${_cvPickerEditMode ? ' active' : ''}">${_cvPickerEditMode ? T('cv.done','完了') : T('cv.manage','整理')}</button>` : '';
  const tplMgrBtn = _cvUserTemplates.length > 0 ? `<button onclick="window._cvOpenTemplateManager()" class="cv-picker-organize-btn">${T('cv.tpl','テンプレ')}</button>` : '';
  const cvSecHeader = `<div style="display:flex;align-items:center;gap:6px;padding:8px 16px 4px">
    <span style="font-size:10px;font-weight:800;color:var(--text3);letter-spacing:.04em;flex:1">${T('cv.section','カスタムビュー')}</span>
    ${_views.length > 1 && !_cvPickerEditMode ? _cvPickerSortHTML() : ''}
    ${tplMgrBtn}${editToggleBtn}
  </div>`;

  const newRow = _cvPickerEditMode ? '' : `
    <div class="cv-picker-item cv-picker-new" onclick="window._closePicker();window.cvOpenNewModal()">
      <span class="cv-picker-icon" style="color:var(--accent);font-size:18px">＋</span>
      <span class="cv-picker-info"><span class="cv-picker-name" style="color:var(--accent)">${T('cv.new','新しいカスタムビューを作成')}</span><span class="cv-picker-meta">${T('cv.manual','手動選択')} / ${T('cv.dynamic','条件で自動選択')}</span></span>
    </div>`;

  if (_cvPickFn || _cvAddIds) {   // 選ぶだけの窓（cvOpenViewPickerFor）・リストに追加の窓（cvPickListFor）
    const pickItems = items.replace(/<button class="cv-picker-edit-btn"[\s\S]*?<\/button>/g, '');
    // マスターも選べる形（v53.175・マインドマップの動画の一覧の Library。オーナー「三枚目が立ち上がって、マスターえらんだらそのままフィルタが立ち上がる」）
    const pm = !_cvAddIds && _cvPickOpt && _cvPickOpt.master;
    const pmRow = pm ? `<div class="cv-picker-item${_cvPickOpt.cur == null ? ' active' : ''}" onclick="window._cvPickerSelect('__master__')">
    <span class="cv-picker-icon">🏠</span>
    <span class="cv-picker-info"><span class="cv-picker-name">${T('cv.master','マスター')}</span><span class="cv-picker-meta">${T('cv.masterDesc','ライブラリ全体')}</span></span>
    <span class="cv-picker-check">${_cvPickOpt.cur == null ? '✓' : ''}</span>
  </div><div class="cv-picker-divider"></div>` : '';
    const ttl = pm ? T('cv.picker.title','リスト') : !_cvAddIds ? T('cv.picker.pickTitle','リストを選ぶ')
      : _cvAddIds.length > 1 ? `${_cvAddIds.length}本をリストに追加` : 'リストに追加';
    return `<div class="cv-picker-modal${_cvAddIds ? ' cv-picker-addmode' : ''}">
    <div class="cv-picker-header">
      <span style="font-size:14px;font-weight:700">${ttl}</span>
      <button onclick="window._closePicker()" style="border:none;background:var(--surface2);color:var(--text3);border-radius:50%;width:28px;height:28px;cursor:pointer;font-size:14px">✕</button>
    </div>
    <div class="cv-picker-body">
      ${pmRow}
      <div style="display:flex;align-items:center;gap:6px;padding:8px 16px 4px">
        <span style="font-size:10px;font-weight:800;color:var(--text3);letter-spacing:.04em;flex:1">${T('cv.section','カスタムビュー')}</span>
        ${_views.length > 1 ? _cvPickerSortHTML() : ''}
      </div>
      ${pickItems || `<div style="padding:10px 16px;font-size:12px;color:var(--text3)">${_cvAddIds ? '手で選んだリストがありません' : T('cv.empty','カスタムビューがありません')}</div>`}
      ${_cvAddIds ? `<div class="cv-picker-item cv-picker-new cv-picker-addnew" onclick="window._cvAddNewList()">
        <span class="cv-picker-icon" style="color:var(--accent);font-size:18px">＋</span>
        <span class="cv-picker-info"><span class="cv-picker-name" style="color:var(--accent)">新しいリストを作って追加</span><span class="cv-picker-meta">${T('cv.manual','手動選択')}</span></span>
      </div>` : ''}
    </div>
  </div>`;
  }
  return `<div class="cv-picker-modal">
    <div class="cv-picker-header">
      <span style="font-size:14px;font-weight:700">${T('cv.picker.title','リスト')}</span>
      <button onclick="window._closePicker()" style="border:none;background:var(--surface2);color:var(--text3);border-radius:50%;width:28px;height:28px;cursor:pointer;font-size:14px">✕</button>
    </div>
    <div class="cv-picker-body">
      ${masterRow}
      <div class="cv-picker-divider"></div>
      ${cvSecHeader}
      ${items || `<div style="padding:10px 16px;font-size:12px;color:var(--text3)">${T('cv.empty','カスタムビューがありません')}</div>`}
      ${newRow}
    </div>
  </div>`;
}

// ── 行の「編集」を押すと出る小さなメニュー（v52.949・オーナー決定: mock-cv-rename.html の A）──
// 「名前を変える」は今までの ✏️ と同じ _cvRenameView、「条件を編集／動画を選び直す」は
// 今までの「編集」と同じ cvOpenConditionEditor を、そのまま呼ぶだけ（入口を足すだけで中身は変えない）。
// 本体（.cv-picker-body）は縦に流れるので、下の行で見切れないよう画面に固定して出す。
function _cvCloseEditMenu() { document.getElementById('cv-picker-edit-menu')?.remove(); }
window._cvPickerEditMenu = function(id, btn) {
  const was = document.getElementById('cv-picker-edit-menu');
  _cvCloseEditMenu();
  if (was && was.dataset.id === id) return;           // 同じ「編集」をもう一度押したら閉じる
  const view = _views.find(v => v.id === id);
  const ov = document.getElementById('cv-picker-overlay');
  if (!view || !ov) return;
  const dyn = view.saveMode === 'dynamic';
  const m = document.createElement('div');
  m.id = 'cv-picker-edit-menu';
  m.dataset.id = id;
  m.className = 'cv-picker-edit-menu';
  m.innerHTML = `<button data-act="rename">✏️ <span>名前を変える</span></button>`
    + `<button data-act="edit">⚙️ <span>${dyn ? '条件を編集' : '動画を選び直す'}</span></button>`
    + (dyn ? '' : `<button data-act="add">＋ <span>動画を追加</span></button>`);
  m.addEventListener('click', e => {
    e.stopPropagation();
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    _cvCloseEditMenu();
    if (b.dataset.act === 'rename') window._cvRenameView(id);
    else if (b.dataset.act === 'add') window.cvOpenQuickAdd(id);   // 窓の上に重ねて開く（リストの窓は閉じない）
    else { window._closePicker(); window.cvOpenConditionEditor(id); }
  });
  ov.appendChild(m);
  const r = btn.getBoundingClientRect(), mw = m.offsetWidth, mh = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(r.right - mw, window.innerWidth - mw - 8)) + 'px';
  m.style.top = (r.bottom + 4 + mh > window.innerHeight - 8 ? Math.max(8, r.top - 4 - mh) : r.bottom + 4) + 'px';
  setTimeout(() => document.addEventListener('pointerdown', function _off(e) {
    if (!e.target.closest('#cv-picker-edit-menu, .cv-picker-edit-btn')) { _cvCloseEditMenu(); document.removeEventListener('pointerdown', _off, true); }
  }, true), 0);
};

window._cvEditCurrent = function() {
  if (_curId) window.cvOpenConditionEditor(_curId);
};

window._cvRenameView = function(id) {
  const view = _views.find(v => v.id === id);
  if (!view) return;
  const newName = prompt('カスタムビューの名前を変更', view.label);
  if (newName === null) return;
  const trimmed = newName.trim();
  if (!trimmed) return;
  view.label = trimmed;
  _save();
  _renderViewBar();
  const el = document.getElementById('cv-picker-overlay');
  if (el && el.style.display !== 'none') el.innerHTML = _buildPickerHTML();
};

// ── 開いているリストの範囲は1か所から読む（v52.871）──
// 範囲を指す変数は2つある: カード型は _cvCardVideoIds、表型は _cvVideoIds。
// filt() は _cvCardVideoIds だけ、orgFilt() は _cvVideoIds だけを見ていたので、
// カード型のリストを開いてテーブルに切り替えると **リストに入っていない動画まで出ていた**。
// どちらか入っている方を返す（両方 null なら範囲なし＝全部）。
window.wkListScope = function () {
  return window._cvVideoIds || window._cvCardVideoIds || null;
};

// ── ほかの画面から「リストを1つ選ぶ」だけに使う（v53.114・マインドマップの「カスタムリストから」）──
// 同じリストの窓（_buildPickerHTML）を開き、押したリストの id を fn に渡すだけ。開いているリスト・_views・動画には触らない。
// この間は、マスター・新しく作る・整理・テンプレ・編集の行は出さない（選ぶだけの窓）。
let _cvPickFn = null;
let _cvPickOpt = null;  // {master:true, cur: 今選んでいるリストの id（マスターなら null）}。マスターの行を出すときだけ
let _cvAddIds = null;   // 「リストに追加」の窓で入れる動画（v53.149）。null なら今までの窓
window.cvOpenViewPickerFor = function(fn, opt) {
  _cvAddIds = null;
  _cvPickFn = typeof fn === 'function' ? fn : null;
  _cvPickOpt = opt && typeof opt === 'object' ? opt : null;
  _cvPickerEditMode = false;
  window.cvOpenViewPicker();
};
window._cvPickerSelect = function(id, fromNote) {
  if (_cvAddIds) { _cvAddToggle(id); return; }
  if (_cvPickFn) { const fn = _cvPickFn; _closePicker(); fn(id); return; }
  _closePicker();
  if (!fromNote) window._cvHideReturnBanner?.();
  _showView(id);
};

// ── ノートへの戻るバナー ──
window._cvShowReturnBanner = function(noteId, noteName) {
  window._cvReturnNoteId = noteId;
  const banner = document.getElementById('cv-return-banner');
  const nameEl = document.getElementById('cv-return-note-name');
  if (!banner) return;
  if (nameEl) nameEl.textContent = noteName || 'ノート';
  banner.style.display = 'flex';
};
window._cvHideReturnBanner = function() {
  window._cvReturnNoteId = null;
  const banner = document.getElementById('cv-return-banner');
  if (banner) banner.style.display = 'none';
};
window._cvReturnToNote = function() {
  const noteId = window._cvReturnNoteId;
  window._cvHideReturnBanner();
  window.switchTab?.('notes');
  if (noteId) setTimeout(() => window._notesOpenNote?.(noteId), 60);
};

window._cvClearSelection = function() {
  _bootHide();
  _saveCurrentFilterSnapshot();
  _curId = null;
  _saveLastView(); // master に戻ったことを記憶（次回リロードは master 表示）
  window._cvVideoIds = null;
  window._cvCardVideoIds = null;
  window._cvOnViewChange?.();
  _cvDynBase = null;
  _restoreFilterSnapshot('master');
  _cvDynBarSync();
  // 検索語は上の復元がマスターで覚えていた語を入れている（v52.959。以前はここで消していたので、マスターの語が毎回消えた）。
  // 残存バックアップと「動画を探す」欄だけ消す
  window._uniVideoQ = '';
  window._cvFilterBackup = null;
  // マスターの表示形式を記憶から復元
  const saved = localStorage.getItem('wk_masterViewType');
  window._libView?.(saved || window._libViewMode || 'card');
  _renderViewBar();
};

window._closePicker = function() {
  _cvPickFn = null; _cvPickOpt = null;
  _cvAddIds = null;
  _cvCloseEditMenu();
  _cvPickerEditMode = false;
  const el = document.getElementById('cv-picker-overlay');
  if (el) { el.style.display = 'none'; el.style.zIndex = '9100'; }
};

window._cvPickerToggleEdit = function() {
  _cvPickerEditMode = !_cvPickerEditMode;
  const el = document.getElementById('cv-picker-overlay');
  if (el && el.style.display !== 'none') el.innerHTML = _buildPickerHTML();
};

window._cvDeleteView = function(id) {
  const view = _views.find(v => v.id === id);
  if (!view) return;
  if (!confirm(`「${view.label}」を削除してよろしいですか？`)) return;
  _views = _views.filter(v => v.id !== id);
  window._cvPendDel(id);
  window._cvDeleteRemote?.(id);  // 新形式: 該当プレイリストの個別ドキュメントを明示削除
  if (_curId === id) {
    _curId = null;
    window._cvVideoIds = null;
    window._cvCardVideoIds = null;
    window._cvOnViewChange?.();
  }
  _save();
  _renderViewBar();
  const el = document.getElementById('cv-picker-overlay');
  if (el && el.style.display !== 'none') el.innerHTML = _buildPickerHTML();
};

window._cvMoveView = function(id, dir) {
  const idx = _views.findIndex(v => v.id === id);
  if (idx < 0) return;
  const newIdx = idx + dir;
  if (newIdx < 0 || newIdx >= _views.length) return;
  [_views[idx], _views[newIdx]] = [_views[newIdx], _views[idx]];
  _save();
  _renderViewBar();
  const el = document.getElementById('cv-picker-overlay');
  if (el && el.style.display !== 'none') el.innerHTML = _buildPickerHTML();
};

// ── テンプレート保存 ──
window._cvSaveAsTemplate = function(viewId) {
  const view = _views.find(v => v.id === viewId);
  if (!view) return;
  const name = prompt('テンプレート名を入力してください', view.label);
  if (name === null) return;
  const trimmed = name.trim();
  if (!trimmed) return;

  // カスタム列を ID なしでコピー（cus:N プレースホルダー用）
  // 共有列は定義を写さず「どの共有列か」だけ持つ（テンプレから作ったリストも同じ共有列を使う）
  const cols = (view.columns || []).map(c => c.shared ? { shared: true, sharedId: c.id } : (({ id: _id, ...rest }) => rest)(c));

  // unifiedOrder の custom col ID → 'cus:N' に変換
  const colIdToCusN = {};
  (view.columns || []).forEach((c, i) => { colIdToCusN[c.id] = 'cus:' + i; });
  const unifiedOrder = (view.unifiedOrder || []).map(id => _isCustomColId(id) ? (colIdToCusN[id] || id) : id);

  // 標準列の表示状態と順序のみ保存
  const colVis = {};
  Object.entries(view.colVis || window.orgColVisibility || {}).forEach(([k, v]) => { if (!_isCustomColId(k)) colVis[k] = v; });
  const colOrder = (view.colOrder || window.orgColOrder || []).filter(id => !_isCustomColId(id));

  _cvUserTemplates.push({
    id: 'utpl_' + Date.now(),
    label: trimmed,
    columns: cols,
    colOrder,
    colVis,
    unifiedOrder,
    createdAt: Date.now()
  });
  _saveTemplates();

  const el = document.getElementById('cv-picker-overlay');
  if (el && el.style.display !== 'none') el.innerHTML = _buildPickerHTML();
  window.toast?.(`「${trimmed}」をテンプレートとして保存しました`);
};

// ── テンプレートマネージャー ──
function _buildTemplateManagerHTML() {
  const items = _cvUserTemplates.map((tpl, idx) => {
    return `<div class="cv-picker-item cv-picker-edit-row" data-cv-sort="tpls" data-cv-id="${tpl.id}">
      <div class="cv-drag-handle" title="ドラッグして並べ替え"></div>
      <span class="cv-picker-icon" style="font-size:16px">📐</span>
      <span class="cv-picker-info" style="flex:1;min-width:0">
        <span class="cv-picker-name" style="word-break:break-all">${_esc(tpl.label)}</span>
        <span class="cv-picker-meta">${tpl.columns.length}列のカスタムテンプレート</span>
      </span>
      <button onclick="event.stopPropagation();window._cvRenameTpl('${tpl.id}')" title="名前を変更" style="background:none;border:none;cursor:pointer;font-size:16px;padding:4px;line-height:1">✏️</button>
      <button class="cv-picker-del-btn" onclick="event.stopPropagation();window._cvDeleteTpl('${tpl.id}')" title="削除">🗑</button>
    </div>`;
  }).join('') || '<div style="padding:16px;text-align:center;font-size:12px;color:var(--text3)">テンプレートがありません</div>';

  return `<div class="cv-picker-modal">
    <div class="cv-picker-header">
      <span style="font-size:14px;font-weight:700">マイテンプレート</span>
      <button onclick="document.getElementById('cv-tpl-manager-overlay').style.display='none'" style="border:none;background:var(--surface2);color:var(--text3);border-radius:50%;width:28px;height:28px;cursor:pointer;font-size:14px">✕</button>
    </div>
    <div class="cv-picker-body">${items}</div>
  </div>`;
}

window._cvOpenTemplateManager = function() {
  let el = document.getElementById('cv-tpl-manager-overlay');
  if (!el) {
    el = document.createElement('div');
    el.id = 'cv-tpl-manager-overlay';
    el.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:9200;display:flex;align-items:center;justify-content:center';
    el.addEventListener('click', e => { if (e.target === el) el.style.display = 'none'; });
    document.body.appendChild(el);
  }
  el.innerHTML = _buildTemplateManagerHTML();
  el.style.display = 'flex';
};

window._cvDeleteTpl = function(id) {
  const tpl = _cvUserTemplates.find(t => t.id === id);
  if (!tpl) return;
  if (!confirm(`「${tpl.label}」を削除しますか？`)) return;
  _cvUserTemplates = _cvUserTemplates.filter(t => t.id !== id);
  _saveTemplates();
  const mgr = document.getElementById('cv-tpl-manager-overlay');
  if (mgr && mgr.style.display !== 'none') mgr.innerHTML = _buildTemplateManagerHTML();
  const picker = document.getElementById('cv-picker-overlay');
  if (picker && picker.style.display !== 'none') picker.innerHTML = _buildPickerHTML();
};

window._cvRenameTpl = function(id) {
  const tpl = _cvUserTemplates.find(t => t.id === id);
  if (!tpl) return;
  const newName = prompt('テンプレート名を変更', tpl.label);
  if (newName === null) return;
  const trimmed = newName.trim();
  if (!trimmed) return;
  tpl.label = trimmed;
  _saveTemplates();
  const el = document.getElementById('cv-tpl-manager-overlay');
  if (el && el.style.display !== 'none') el.innerHTML = _buildTemplateManagerHTML();
};

window._cvMoveTpl = function(id, dir) {
  const idx = _cvUserTemplates.findIndex(t => t.id === id);
  if (idx < 0) return;
  const newIdx = idx + dir;
  if (newIdx < 0 || newIdx >= _cvUserTemplates.length) return;
  [_cvUserTemplates[idx], _cvUserTemplates[newIdx]] = [_cvUserTemplates[newIdx], _cvUserTemplates[idx]];
  _saveTemplates();
  const el = document.getElementById('cv-tpl-manager-overlay');
  if (el && el.style.display !== 'none') el.innerHTML = _buildTemplateManagerHTML();
};

// ══ ドラッグ&ドロップ並べ替え（Pointer Events＝マウス/タッチ/ペン共通） ══
// リスト（_views）／マイテンプレート（_cvUserTemplates）／列メニュー（unifiedOrder・
// orgColOrder）で共用する汎用エンジン。▲▼ボタンは従来通り残す。
//
// 使い方: 行に data-cv-sort=グループ名 / data-cv-id=対象id を付け、
//   中に <div class="cv-drag-handle"> を置く。グループは window._wkSortGroups へ登録する。
//     ids()          … 現在の「並べ替え対象idの並び」（画面の描画順と一致すること）
//     commit(newIds) … 新しい並びを実データへ反映して保存する
//     render()       … 一覧/メニューを再描画（変更なし・中止時にも呼ばれる）
//
// 【安全設計 / CLAUDE.md ルール1】
//   ここで扱う _views・orgColOrder は Firestore 同期対象（＝全端末に波及する）。
//   ドラッグ中はDOMの並びを変えるだけで実データには触れない。指を離した時点で
//   「DOM上のidの並び」と「ids() の並び」を突き合わせ、
//     ・件数が同じ ・同じidの集合 ・id重複なし
//   をすべて満たす＝純粋な並べ替えである場合に限り commit を呼ぶ。
//   1つでも欠けたり増えたりしていたら保存せず、render() で正しい状態へ描き直す。
//   削除・空化・要素の作り直しは一切行わない。
window._wkSortGroups = window._wkSortGroups || {};

// 2つのid配列が「同じ集合の並べ替え」かどうか（重複なしも確認）
function _cvIsPermutation(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || !a.length) return false;
  if (b.some(x => typeof x !== 'string' || !x)) return false;
  if (new Set(b).size !== b.length) return false;
  return JSON.stringify(a.slice().sort()) === JSON.stringify(b.slice().sort());
}

// id の並びに合わせて配列（オブジェクトの配列）を並べ替える。
// 1つでも対応する要素が見つからなければ何も変更せず false を返す。
function _cvReorderInPlace(arr, newIds) {
  if (!Array.isArray(arr) || !Array.isArray(newIds) || arr.length !== newIds.length) return false;
  const byId = new Map();
  arr.forEach(o => { if (o && o.id != null) byId.set(o.id, o); });
  const next = [];
  for (const id of newIds) {
    const o = byId.get(id);
    if (o === undefined) return false; // 途中で中止しても arr は無傷（next にしか触っていない）
    next.push(o);
  }
  if (next.length !== arr.length) return false;
  arr.splice(0, arr.length, ...next);
  return true;
}

// 「表示中の列」の並びだけを、全体順(order)の該当スロットへ流し込む。
// curVis→newVis が並べ替えでなければ何もしない。非表示列の位置は動かさないので、
// order は必ず「元と同じ集合の並べ替え」になる（列が消えることはない）。
// 列メニュー（統合／標準）の両方から使う。
window._cvFillVisibleSlots = function(order, curVis, newVis) {
  if (!Array.isArray(order)) return false;
  if (!_cvIsPermutation(curVis, newVis)) return false;
  const want = new Set(newVis);
  const slots = [];
  order.forEach((id, i) => { if (want.has(id)) slots.push(i); });
  if (slots.length !== newVis.length) return false;
  slots.forEach((pos, k) => { order[pos] = newVis[k]; });
  return true;
};

window._wkSortGroups.views = {
  ids: () => _views.map(v => v.id),
  commit: (newIds) => {
    if (!_cvReorderInPlace(_views, newIds)) return;
    _save();
    _renderViewBar();
  },
  render: () => {
    const el = document.getElementById('cv-picker-overlay');
    if (el && el.style.display !== 'none') el.innerHTML = _buildPickerHTML();
  }
};

window._wkSortGroups.tpls = {
  ids: () => _cvUserTemplates.map(t => t.id),
  commit: (newIds) => {
    if (!_cvReorderInPlace(_cvUserTemplates, newIds)) return;
    _saveTemplates();
  },
  render: () => {
    const el = document.getElementById('cv-tpl-manager-overlay');
    if (el && el.style.display !== 'none') el.innerHTML = _buildTemplateManagerHTML();
  }
};

// 統合列メニュー（カスタムビュー表示中）の並べ替え
window._wkSortGroups.unifiedcols = {
  ids: () => _cvVisibleUnifiedIds() || [],
  commit: (newVis) => {
    const view = _activeTableView();
    if (!view || !Array.isArray(view.unifiedOrder)) return;
    if (!window._cvFillVisibleSlots(view.unifiedOrder, _cvVisibleUnifiedIds() || [], newVis)) return;
    _syncStdColOrder(view);
    _save();
    _reorderAllCols(view);
  },
  render: () => {
    const panel = document.getElementById('org-col-menu-panel');
    // カスタムビューを抜けていた場合は標準メニューへ戻る（空にはしない）
    if (panel) panel.innerHTML = window._buildOrgColMenuHTML?.() || window._cvGetUnifiedMenuHTML() || '';
  }
};

let _cvDrag = null;

function _cvSortRows(container, group) {
  return Array.from(container.querySelectorAll('[data-cv-sort="' + group + '"]'));
}

// 縦スクロールする最も近い祖先（ドラッグ中の自動スクロール用）
function _cvScrollParent(el) {
  let n = el;
  while (n && n !== document.body) {
    const ov = getComputedStyle(n).overflowY;
    if ((ov === 'auto' || ov === 'scroll') && n.scrollHeight > n.clientHeight + 2) return n;
    n = n.parentElement;
  }
  return null;
}

function _cvDragEnd(commit) {
  const d = _cvDrag;
  if (!d) return;
  _cvDrag = null;
  d.row.style.transform = '';
  d.row.classList.remove('cv-sort-dragging');
  document.body.classList.remove('cv-sorting');
  if (!d.active) return;
  const g = window._wkSortGroups[d.group];
  if (!g) return;
  if (commit) {
    const cur = g.ids();
    const now = _cvSortRows(d.container, d.group).map(r => r.getAttribute('data-cv-id'));
    // 「同じ集合の並べ替え」かつ実際に順序が変わったときだけ保存する
    if (_cvIsPermutation(cur, now) && JSON.stringify(cur) !== JSON.stringify(now)) g.commit(now);
  }
  g.render(); // 変更なし・中止・異常時も、正しい状態へ描き直す
}

document.addEventListener('pointerdown', function(e) {
  if (_cvDrag) return;
  if (e.button != null && e.button > 0) return; // 右クリック等は無視
  const handle = e.target && e.target.closest ? e.target.closest('.cv-drag-handle') : null;
  if (!handle) return;
  const row = handle.closest('[data-cv-sort]');
  if (!row) return;
  const group = row.getAttribute('data-cv-sort');
  const id    = row.getAttribute('data-cv-id');
  const container = row.parentElement;
  if (!window._wkSortGroups[group] || !id || !container) return;
  if (_cvSortRows(container, group).length < 2) return;
  _cvDrag = {
    row, group, id, container,
    pointerId: e.pointerId,
    startY: e.clientY, baseY: e.clientY,
    active: false,
    scroller: _cvScrollParent(container)
  };
  e.preventDefault();
}, true);

document.addEventListener('pointermove', function(e) {
  const d = _cvDrag;
  if (!d || e.pointerId !== d.pointerId) return;
  if (!d.active) {
    if (Math.abs(e.clientY - d.startY) < 5) return; // 誤タップでドラッグ開始しない
    d.active = true;
    d.row.classList.add('cv-sort-dragging');
    document.body.classList.add('cv-sorting');
  }
  e.preventDefault();

  // 端に近づいたら自動スクロール。スクロールした分だけ基準をずらし、
  // ドラッグ中の行が指の下から逃げないようにする。
  const sc = d.scroller;
  if (sc) {
    const r = sc.getBoundingClientRect();
    const EDGE = 40;
    const before = sc.scrollTop;
    if (e.clientY < r.top + EDGE)         sc.scrollTop -= Math.min(20, (r.top + EDGE - e.clientY) / 2);
    else if (e.clientY > r.bottom - EDGE) sc.scrollTop += Math.min(20, (e.clientY - (r.bottom - EDGE)) / 2);
    d.baseY -= (sc.scrollTop - before);
  }

  const dy = e.clientY - d.baseY;
  d.row.style.transform = 'translateY(' + dy + 'px)';

  // 指/カーソルが重なった行と入れ替える（DOMを直接動かし、見た目は指の下に留める）
  const layoutTop = d.row.getBoundingClientRect().top - dy; // transform を除いたレイアウト位置
  const rows = _cvSortRows(d.container, d.group);
  for (const r of rows) {
    if (r === d.row) continue;
    const rect = r.getBoundingClientRect();
    if (e.clientY < rect.top || e.clientY > rect.bottom) continue;
    const ref = (e.clientY > rect.top + rect.height / 2) ? r.nextSibling : r;
    if (ref === d.row) break;
    d.container.insertBefore(d.row, ref);
    const newTop = d.row.getBoundingClientRect().top - dy;
    d.baseY += (newTop - layoutTop);
    d.row.style.transform = 'translateY(' + (e.clientY - d.baseY) + 'px)';
    break;
  }
}, true);

document.addEventListener('pointerup', function(e) {
  if (_cvDrag && e.pointerId === _cvDrag.pointerId) _cvDragEnd(true);
}, true);
document.addEventListener('pointercancel', function(e) {
  if (_cvDrag && e.pointerId === _cvDrag.pointerId) _cvDragEnd(false);
}, true);

// ── ビュー切替 ──
function _showView(id) {
  _bootHide();
  _saveCurrentFilterSnapshot();
  const _prevId = _curId;
  // 同じリストを開き直す（カード⇔テーブル・列の変更・起動後の数え直し）とき、変更中の絞り込みは消さない（v53.020）
  const _keepDyn = _prevId === id && !_cvDynForce && _cvDynDirty();
  _cvDynForce = false;
  _curId = id;
  _saveLastView(); // リロード復帰用に「直前に開いていたリスト」を記憶
  const _v0 = _views.find(v => v.id === id);
  if (_isDyn(_v0)) { if (!_keepDyn) _cvDynLoad(_v0); }
  else { _cvDynBase = null; _restoreFilterSnapshot(id); }
  // 検索・フィルターは _restoreFilterSnapshot がリストごとに復元/クリア済み。
  // 条件編集の残存バックアップだけは念のため除去する。
  window._cvFilterBackup = null;
  _renderViewBar();
  const view = _views.find(v => v.id === id);
  if (!view) return;

  // このビューの動画だけ見せるフィルター。条件で作ったリストは全部の動画（条件はフィルターとして掛かっている・v53.020）
  const viewVideos = _isDyn(view) ? (window.videos || []) : _getViewVideos(view);
  const videoIds = viewVideos.map(v => v.id);
  window._cvVideoIds = new Set(videoIds);
  window._vpFilteredList = viewVideos.length ? viewVideos : null;

  if ((view.viewType || 'table') === 'card') {
    window._cvCardVideoIds = window._cvVideoIds;
    window._cvVideoIds = null;
    window._cvAfterRender = null;
    if (window._libViewMode === 'card') {
      window.AF?.();
    } else {
      window._cvInternalNav = true;
      window._libView?.('card');
    }
  } else {
    window._cvCardVideoIds = null;
    window._cvAfterRender = () => _addCvCols(view);
    const filterBtn = document.getElementById('org-filter-toggle-btn');
    if (filterBtn) {
      filterBtn.textContent = '☰ フィルター';
      filterBtn.onclick = () => window.openOrgFilterOverlay?.();
    }
    // 初回のみグローバル列設定をバックアップ
    if (_cvSavedOrgColOrder === null) {
      _cvSavedOrgColOrder = [...(window.orgColOrder || [])];
      _cvSavedOrgColVis   = {...(window.orgColVisibility || {})};
      _cvSavedOrgSavePrefs = window._saveOrgColPrefs;
    }
    // ビュー固有の列設定を適用
    window.orgColOrder      = view.colOrder ? [...view.colOrder] : [..._cvSavedOrgColOrder];
    window.orgColVisibility = view.colVis   ? {...view.colVis}   : {..._cvSavedOrgColVis};
    // _saveOrgColPrefs をビュー保存にオーバーライド
    window._saveOrgColPrefs = () => {
      view.colOrder = [...window.orgColOrder];
      view.colVis   = {...window.orgColVisibility};
      _save();
    };
    const siOrg = document.getElementById('si-org');
    if (siOrg) {
      // 打った語は4つの入力欄すべてに配る（ここだけに入れるとカードに届かない）
      siOrg.oninput = () => { _cvSrchQ = window.wkSetSearchWord ? window.wkSetSearchWord(siOrg.value, { silent: true }) : siOrg.value; _cvUpdateSearch(view); };
    }
    if (window._libViewMode === 'org') {
      _cvUpdateSearch(view);
    } else {
      _cvSrchQ = window.wkSearchWord ? window.wkSearchWord() : '';   // 打った語は残す
      window._cvInternalNav = true;
      window._libView?.('org');
    }
  }
}

// ── テーブル再描画（列追加・削除・名前変更後）──
function _renderTable(view) {
  if (!view) return;
  if (view.isMaster) { if (!_curId) window.renderOrg?.(); return; }
  _showView(view.id);
}

// ══════════════════════════════════════════════════════════
// ── 統合列順序エンジン（標準列＋カスタム列の混在配置）──
// ══════════════════════════════════════════════════════════

// カスタム列IDかどうか（標準列IDは固定セット）
// fav/next/drill/status は v52.876 で無くなった列。保存済みの並びに残っている名前をカスタム列と
// 取り違えないよう、ここには残す（表に出さないのは organize.js の _ORG_GONE_COLS）。
const _STD_COL_IDS = new Set(['fav','next','drill','tb','action','position','technique','tag5','tag6','tag7','tag8','tag9','tag10','counter','status','channel','playlist','addedAt','duration','memo']);
const _isCustomColId = id => !_STD_COL_IDS.has(id);

// マスター用: 標準列の並びは常に orgColOrder に従い、共有列は「直前の標準列」の後ろに置く。
// （マスターの標準列は共有列が無いあいだ従来の列メニューで並べ替わるので、
//   unifiedOrder 側の標準列の並びを信じない）
function _mergeMasterOrder(view) {
  const std = window.orgColOrder || [];
  const valid = new Set((view.columns || []).map(c => c.id).concat(_libIds()));
  const after = new Map(); // 標準列id(null=先頭) → [共有列id...]
  const placed = new Set();
  let last = null;
  (view.unifiedOrder || []).forEach(id => {
    if (!_isCustomColId(id)) { last = id; return; }
    if (!valid.has(id) || placed.has(id)) return;
    const key = (last === null || std.includes(last)) ? last : '__end__';
    if (!after.has(key)) after.set(key, []);
    after.get(key).push(id); placed.add(id);
  });
  const out = [...(after.get(null) || [])];
  std.forEach(sid => { out.push(sid); out.push(...(after.get(sid) || [])); });
  out.push(...(after.get('__end__') || []));
  (view.columns || []).map(c => c.id).concat(_libIds()).forEach(id => { if (!placed.has(id)) { out.push(id); placed.add(id); } });
  return out;
}

// view.unifiedOrder を最新状態に同期
function _ensureUnifiedOrder(view) {
  if (view.isMaster) {
    const next = _mergeMasterOrder(view);
    if (JSON.stringify(next) !== JSON.stringify(view.unifiedOrder || [])) { view.unifiedOrder = next; _saveShared(); }
    return;
  }
  const before = JSON.stringify(view.unifiedOrder || []);
  if (!view.unifiedOrder || !view.unifiedOrder.length) {
    // 初回: 標準列(現在の順)→カスタム列 の順で初期化
    view.unifiedOrder = [
      ...(window.orgColOrder || []),
      ...(view.columns || []).filter(c => !c.hidden).map(c => c.id)
    ];
  }
  const current = new Set(view.unifiedOrder);
  // 新しい標準列・この表の列・どの表でも使えるカスタム列を末尾に追加
  (window.orgColOrder || []).concat((view.columns || []).map(c => c.id), _libIds()).forEach(id => {
    if (!current.has(id)) { view.unifiedOrder.push(id); current.add(id); }
  });
  // 無くなった列を除去（標準列は非表示でも保持・カスタム列は定義が残っていれば保持）
  const validCustom = new Set((view.columns || []).map(c => c.id).concat(_libIds()));
  const validStd    = new Set(window.orgColOrder || []);
  view.unifiedOrder = view.unifiedOrder.filter(id =>
    _isCustomColId(id) ? validCustom.has(id) : validStd.has(id)
  );
  if (JSON.stringify(view.unifiedOrder) !== before) _save();
}

// orgColOrder を view.unifiedOrder の標準列部分に同期
function _syncStdColOrder(view) {
  const newStd = view.unifiedOrder.filter(id => !_isCustomColId(id));
  window.orgColOrder.length = 0;
  newStd.forEach(id => window.orgColOrder.push(id));
  view.colOrder = [...newStd];
  window._saveOrgColPrefs?.();
}

// TH / TD を view.unifiedOrder の順にDOM並べ替え
function _reorderAllCols(view) {
  if (!view?.unifiedOrder?.length) return;
  const order = view.unifiedOrder;

  // ─ TH 並べ替え ─
  const theadRow = document.getElementById('orgTheadRow');
  if (theadRow) {
    // アンカー: data-col-id を持たない .cv-custom-th（削除ボタン・追加ボタン）
    const anchor = [...theadRow.querySelectorAll('.cv-custom-th')]
      .find(th => !th.dataset.colId) || null;
    order.forEach(id => {
      const th = _isCustomColId(id)
        ? theadRow.querySelector(`.cv-custom-th[data-col-id="${id}"]`)
        : theadRow.querySelector(`th[data-col="${id}"]`);
      if (!th) return; // 非表示 or 未存在はスキップ
      anchor ? theadRow.insertBefore(th, anchor) : theadRow.appendChild(th);
    });
  }

  // ─ TD 並べ替え（各行）─
  const tbody = document.getElementById('orgList');
  if (!tbody) return;
  tbody.querySelectorAll('tr.org-tr').forEach(tr => {
    // アンカー: data-col-id を持たない .cv-custom-td（削除ボタン・空セル）
    const anchor = [...tr.querySelectorAll('.cv-custom-td')]
      .find(td => !td.dataset.colId) || null;
    order.forEach(id => {
      const td = _isCustomColId(id)
        ? tr.querySelector(`.cv-custom-td[data-col-id="${id}"]`)
        : tr.querySelector(`td[data-col="${id}"]`);
      if (!td) return;
      anchor ? tr.insertBefore(td, anchor) : tr.appendChild(td);
    });
  });
}

// ── カスタム列をorg-tableに追加 ──
// ヘッダーは毎回削除→再追加（syncOrgColHeadersの後に正しく末尾へ配置するため）
// セルはバッチ遅延追加があるため未追加行のみ処理
function _addCvCols(view) {
  if (!view || !view.columns) return;
  const liveCols = _liveCols(view).filter(c => !c.hidden);   // 列設定でチェックを外した列は描かない
  // マスターでカスタム列を出していないときは何も足さない（列は「列設定」から出す）
  if (view.isMaster && !liveCols.length) {
    document.querySelectorAll('#orgTheadRow .cv-custom-th').forEach(el => el.remove());
    return;
  }

  // カスタム列ヘッダー: 常に削除して再構築
  const theadRow = document.getElementById('orgTheadRow');
  if (theadRow) {
    theadRow.querySelectorAll('.cv-custom-th').forEach(el => el.remove());

    // 標準列のみの幅を計算（カスタム列削除後＝標準列のみの状態で計算）
    const table = theadRow.closest('table');
    const fixedW = 40 + 76 + (window.orgTitleW?.() || 180);
    let scrollW = 0;
    theadRow.querySelectorAll('th[data-col]').forEach(th => {
      scrollW += th.offsetWidth || parseInt(th.style.width) || 120;
    });
    const baseW = fixedW + scrollW;

    liveCols.forEach(col => {
      const canFilter = FILTERABLE_TYPES.has(col.type);
      const filterActive = canFilter && hasActiveFilter(view.id, col.id);
      const th = document.createElement('th');
      th.className = 'cv-custom-th';
      th.dataset.colId = col.id;
      th.dataset.col = 'cv:' + col.id; // resize machinaryが th[data-col] を参照するため
      th.style.cssText = `width:${col.width||120}px;min-width:60px`;
      const isSortActive = _cvSortColId === col.id;
      const sortIndText = isSortActive ? (_cvSortAsc ? '▲' : '▼') : '⇅';
      th.innerHTML = `<div class="th-inner" style="font-size:11px;cursor:pointer">${_colIconHTML(col.id, col)}${_esc(col.label)}<span class="cv-sort-ind" style="font-size:9px;margin-left:4px;color:${isSortActive ? 'var(--accent)' : 'var(--text3)'};opacity:${isSortActive ? '1' : '0.5'}">${sortIndText}</span><button class="cv-th-menu-btn" data-col-id="${col.id}" title="列オプション" style="margin-left:auto">▾</button></div>`;
      th.addEventListener('click', e => {
        if (e.target.closest('.cv-th-menu-btn')) return;
        e.stopPropagation();
        openThDropdown(th, view, col);
      });
      // ⇅ を押したらメニューを開かずに、その場で昇順・降順を切り替える（v52.924）
      const _ind = th.querySelector('.cv-sort-ind');
      if (_ind) {
        _ind.style.cursor = 'pointer'; _ind.style.padding = '2px 4px'; _ind.style.margin = '-2px -1px -2px 0'; _ind.style.borderRadius = '4px';
        _ind.title = '昇順・降順を切り替え';
        _ind.addEventListener('click', e => {
          e.stopPropagation();
          closeThDropdown();
          if (_cvSortColId === col.id) _cvSortAsc = !_cvSortAsc; else { _cvSortColId = col.id; _cvSortAsc = true; }
          _cvSortStd = _stdSortSig();
          _applyCvSort(_findView(view.id) || view);
        });
      }
      th.querySelector('.cv-th-menu-btn')?.addEventListener('click', e => {
        e.stopPropagation();
        openThDropdown(th, view, col);
      });
      th.addEventListener('dblclick', e => { e.stopPropagation(); e.preventDefault(); });
      // ドラッグ&ドロップで列順変更（before/after をマウスX位置で判定）
      th.draggable = true;
      th.ondragstart = e => {
        _cvDragSrc = col.id;
        th.classList.add('org-th-dragging');
        e.dataTransfer.effectAllowed = 'move';
      };
      th.ondragend = () => {
        _cvDragSrc = null;
        theadRow.querySelectorAll('th').forEach(el =>
          el.classList.remove('org-th-dragging', 'org-th-drop-before', 'org-th-drop-after'));
      };
      th.ondragover = e => {
        if (!_cvDragSrc || _cvDragSrc === col.id) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        const rect = th.getBoundingClientRect();
        const isBefore = e.clientX < rect.left + rect.width / 2;
        theadRow.querySelectorAll('th').forEach(el =>
          el.classList.remove('org-th-drop-before', 'org-th-drop-after'));
        th.classList.add(isBefore ? 'org-th-drop-before' : 'org-th-drop-after');
        th.dataset.cvDropAfter = isBefore ? '0' : '1';
      };
      th.ondragleave = () => th.classList.remove('org-th-drop-before', 'org-th-drop-after');
      th.ondrop = e => {
        e.preventDefault();
        if (!_cvDragSrc || _cvDragSrc === col.id) return;
        const srcId = _cvDragSrc;
        const insertAfter = th.dataset.cvDropAfter === '1';
        theadRow.querySelectorAll('th').forEach(el =>
          el.classList.remove('org-th-drop-before', 'org-th-drop-after'));

        // 1. view.columns の順序を更新（before/after を反映）
        const from = view.columns.findIndex(c => c.id === srcId);
        if (from < 0) return;
        const [moved] = view.columns.splice(from, 1);
        const to = view.columns.findIndex(c => c.id === col.id);
        if (to < 0) { view.columns.splice(from, 0, moved); return; }
        view.columns.splice(insertAfter ? to + 1 : to, 0, moved);

        // 2. view.unifiedOrder も同期（_reorderAllCols が参照するため必須）
        _ensureUnifiedOrder(view);
        const ui = view.unifiedOrder.indexOf(srcId);
        if (ui >= 0) {
          view.unifiedOrder.splice(ui, 1);
          const newUj = view.unifiedOrder.indexOf(col.id);
          if (newUj >= 0) view.unifiedOrder.splice(insertAfter ? newUj + 1 : newUj, 0, srcId);
          else view.unifiedOrder.push(srcId);
        }

        _save();
        _reorderAllCols(view);
      };
      theadRow.appendChild(th);
      // リサイズハンドル（organize.js の addResizeHandle を再利用）
      window.addResizeHandle?.(th, () => {
        col.width = th.offsetWidth;
        _save();
        const tbl = theadRow.closest('table');
        if (!tbl) return;
        const fW = 40 + 76 + (window.orgTitleW?.() || 180);
        let sW = 0;
        tbl.querySelectorAll('thead tr th[data-col]').forEach(t => sW += t.offsetWidth || parseInt(t.style.width) || 120);
        tbl.style.width = (fW + sW) + 'px';
      }, null);
    });

    // 標準列TH にもCV列ドラッグの受け入れを追加（カスタム列をデフォルト列の間に挿入可能にする）
    theadRow.querySelectorAll('th[data-col]').forEach(stdTh => {
      const stdColId = stdTh.dataset.col;
      if (!stdColId || stdColId.startsWith('cv:')) return; // カスタム列は別途処理済みなのでスキップ
      stdTh.ondragover = e => {
        if (!_cvDragSrc) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        const rect = stdTh.getBoundingClientRect();
        const isBefore = e.clientX < rect.left + rect.width / 2;
        theadRow.querySelectorAll('th').forEach(el =>
          el.classList.remove('org-th-drop-before', 'org-th-drop-after'));
        stdTh.classList.add(isBefore ? 'org-th-drop-before' : 'org-th-drop-after');
        stdTh.dataset.cvDropAfter = isBefore ? '0' : '1';
      };
      stdTh.ondragleave = () => stdTh.classList.remove('org-th-drop-before', 'org-th-drop-after');
      stdTh.ondrop = e => {
        e.preventDefault();
        if (!_cvDragSrc) return;
        const srcId = _cvDragSrc;
        const insertAfter = stdTh.dataset.cvDropAfter === '1';
        _ensureUnifiedOrder(view);
        const ui = view.unifiedOrder.indexOf(srcId);
        if (ui >= 0) {
          view.unifiedOrder.splice(ui, 1);
          const newUj = view.unifiedOrder.indexOf(stdColId);
          if (newUj >= 0) view.unifiedOrder.splice(insertAfter ? newUj + 1 : newUj, 0, srcId);
          else view.unifiedOrder.push(srcId);
        }
        theadRow.querySelectorAll('th').forEach(el =>
          el.classList.remove('org-th-drop-before', 'org-th-drop-after'));
        _save();
        _reorderAllCols(view);
      };
    });

    // 手動モード専用: 削除列ヘッダー（行をリストから外す ✕ の列）
    if (view.saveMode !== 'dynamic') {
      const delTh = document.createElement('th');
      delTh.className = 'cv-custom-th';
      delTh.style.cssText = 'width:40px;min-width:40px';
      delTh.innerHTML = `<div class="th-inner"></div>`;
      theadRow.appendChild(delTh);
    }
    // 列を足す入口は「列設定」の1か所だけ（v52.887: 表の右端の「＋ 列を追加」は廃止）

    // テーブル幅を標準列＋カスタム列の合計に更新
    if (table) {
      const cvW = liveCols.length * 120 + (view.saveMode !== 'dynamic' ? 40 : 0); // 120px/列 + 行を外す ✕ の列
      table.style.width = (baseW + cvW) + 'px';
    }
  }

  // 各行にカスタムセルを追加（バッチ遅延追加があるため未追加行のみ）
  const tbody = document.getElementById('orgList');
  if (!tbody) return;
  tbody.querySelectorAll('tr.org-tr').forEach(tr => {
    if (tr.querySelector('.cv-custom-td')) return;
    const vid = tr.id.replace('org-row-', '');
    if (!vid) return;
    liveCols.forEach(col => {
      const td = document.createElement('td');
      td.className = 'cv-custom-td org-td';
      td.dataset.vid = vid;
      td.dataset.colId = col.id;
      _renderCell(td, col, _cellVal(view, vid, col), view);
      tr.appendChild(td);
    });
    // 手動モード専用: 削除ボタン（emptyTdより先に追加）
    if (view.saveMode !== 'dynamic') {
      const delTd = document.createElement('td');
      delTd.className = 'cv-custom-td org-td';
      delTd.style.cssText = 'text-align:center;padding:0 4px;width:40px';
      delTd.innerHTML = `<button onclick="window._cvRemoveVideo('${view.id}','${_esc(vid)}')" style="background:none;border:none;color:var(--text3);cursor:pointer;font-size:13px;padding:4px 6px;border-radius:4px;line-height:1" title="リストから削除" onmouseover="this.style.color='var(--red)'" onmouseout="this.style.color='var(--text3)'">✕</button>`;
      tr.appendChild(delTd);
    }
  });

  // マスターで共有列がまだ無いときは「＋ 列を追加」を出すだけ（並び・表示には触らない）
  if (view.isMaster && !liveCols.length) return;
  _applyCvSort(view);
  _applyCustomFilters(view);
  // 統合順序を適用（標準列とカスタム列を混在配置）
  _ensureUnifiedOrder(view);
  _reorderAllCols(view);
}

function _getViewVideos(view) {
  const all = window.videos || [];
  // 条件が無い（null）条件リストは「絞り込みなし＝全部」。一覧の本数（_dynamicList・v52.669）と同じ決まり（v53.014）
  if (view.saveMode === 'dynamic') return _applyConditions(view.filterConditions, all);
  if (view.videoIds && view.videoIds.length) {
    return all.filter(v => view.videoIds.includes(v.id));
  }
  return [];
}

// 開いているリストの範囲（リストの条件・手動の動画だけ。絞り込み・検索語は掛けない）。
// 統合フィルターの窓は、ここから数えないと、選んだ絞り込みで範囲が縮み、2つ目以降の
// チャンネル・プレイリストが列から消えて複数選べなかった（_cvVideoIds は表の絞り込み後の本数）。
window._cvListVideos = function() {
  if (!_curId) return null;
  const view = _views.find(v => v.id === _curId);
  if (!view || view.isMaster) return null;
  if (_isDyn(view)) return window.videos || [];   // 条件はフィルターとして掛かっている（v53.020）
  return _getViewVideos(view);
};

function _cvUpdateSearch(view) {
  // 検索語は1か所から読む（js/search-word.js）。カードと同じ語を見る。
  const rawQ = window.wkSearchWord ? window.wkSearchWord() : (_cvSrchQ || '');
  const videos = _isDyn(view) ? (window.videos || []) : _getViewVideos(view);
  let filtered;
  const parse = window._parseQuery;
  const match = window._matchQuery;
  if (rawQ.trim() && parse && match) {
    // organize.js と同じクエリ構文 (-除外 / "完全一致" / field:値 / フレーズ) を適用
    const parsed = parse(rawQ);
    filtered = videos.filter(v => match(v, parsed, null));
  } else {
    const ql = rawQ.trim().toLowerCase();
    filtered = ql ? videos.filter(v => (v.title || '').toLowerCase().includes(ql)) : videos;
  }
  filtered = _cvApplyGlobalFilters(filtered);
  window._cvVideoIds = new Set(filtered.map(v => v.id));
  window._vpFilteredList = filtered.length ? filtered : null;
  _cvDynBarSync();
  // 検索ワードを view に永続化（変更時のみ・デバウンス保存）。開いた直後は復元値と一致し保存不要。
  // 打った語はリストに焼き付けない（v52.872）。保存済みのものは消さない。
  window.renderOrg?.();
}

function _cvApplyGlobalFilters(list) {
  const f = window.filters;
  if (!f) return list;
  // タグの条件は tag-filter.js で1回だけ組み立てる（どの呼び名で入っていても同じグループとして読む）
  const _tagOk = window.tagFilter ? window.tagFilter.compile(f, 'lib') : () => true;
  return list.filter(v => {
    if (window.unwOnly    && v.watched)                                 return false;
    if (window.watchedOnly && !v.watched)                               return false;
    if (window.bmOnly     && !(v.bookmarks && v.bookmarks.length > 0)) return false;
    if (window.memoOnly   && !v.memo)                                   return false;
    if (!window.wkSetHit(f.platform, v.pt))                    return false;
    if (!window.wkSetHit(f.playlist, v.pl))                    return false;
    if (f.prio?.size      && !f.prio.has(v.prio))                      return false;
    if (!_tagOk(v)) return false;
    if (!window.wkSetHit(f.channel, v.channel || v.ch))        return false;
    return true;
  });
}

// 「条件で自動」のリストの件数。
//
// 以前は filterConditions だけを見て、無ければ 0 と出していた:
//   v.filterConditions ? _applyConditions(...).length : 0
// ところが動的ビューは3通りの作られ方をする。
//   ・絞り込み条件つき     → filterConditions に中身が入る
//   ・ワード検索だけ       → filterConditions は空 {}、条件は searchQuery 側
//   ・条件を持たずに作成   → filterConditions は null（_cvPendingFilterConditions 未設定）
// null は「1本も無い」ではなく「絞り込みなし＝全部」なのに 0 と表示していた。
// searchQuery も一切数えていなかった。開くと動画が出るのに 0本 と出るのはこのため。
//
// 件数はビューを開いたときと同じ条件で数える（_cvUpdateSearch と同じ照合を使う）。
// 動画がまだ読み込めていないときは 0 と嘘をつかず null を返す（呼び出し側で「—」）。
// all / fc を渡すと、その動画・条件で数える（確かめる画面で「何本 → 何本」を出すため。読むだけ）
function _dynamicList(v, all0, fc0) {
  const all = all0 || window.videos || [];
  if (!all.length) return null;
  let list = _applyConditions(fc0 !== undefined ? fc0 : v.filterConditions, all);   // null/未設定は「制限なし」
  const q = (v.searchQuery || '').trim();
  if (q) {
    const parse = window._parseQuery, match = window._matchQuery;
    if (parse && match) {
      const parsed = parse(q);
      list = list.filter(x => match(x, parsed, null));
    } else {
      const ql = q.toLowerCase();
      list = list.filter(x => (x.title || '').toLowerCase().includes(ql));
    }
  }
  return list;
}
// ピッカーに出す「N本 · 合計時間」。手動選択は videoIds を実体に引き当てて数える。
// 合計時間の書式は一覧の件数バーと共通（organize.js の _orgTotalDurLabel）。
// 本数で並べるときにも使う。動画がまだ読み込めていなければ null（手動選択は本数だけの配列）。
// 一覧の本数は、開いたときと同じ計算で数える（v53.015・オーナー「即時で保存されねえとおかしいだろ」）。
//   リストの条件（条件なしは全部）／手で選んだ動画 → アーカイブを除く → そのリストに保存されている絞り込み・検索語
// 開いているリストは、いま画面に掛かっている絞り込み・検索語で数える。読むだけ（リスト・動画・覚えた絞り込みに書かない）
function _cvSnapFilter(list, snap, defQ) {
  snap = snap || {};
  const A = k => Array.isArray(snap[k]) ? snap[k] : (snap[k] instanceof Set ? [...snap[k]] : []);
  const pl = A('playlist'), ch = A('channel'), pf = A('platform'), pr = A('prio'), ids = A('videoIds');
  const tagOk = window.tagFilter ? window.tagFilter.compile(snap, 'lib') : () => true;
  const q = (typeof snap._search === 'string') ? snap._search : (defQ || '');   // 開いたときと同じ決まり（v53.016）
  const parsed = (q && window._parseQuery && window._matchQuery) ? window._parseQuery(q) : null;
  return list.filter(v => {
    if (snap._unwOnly && v.watched) return false;
    if (snap._watchedOnly && !v.watched) return false;
    if (snap._bmOnly && !(v.bookmarks && v.bookmarks.length)) return false;
    if (snap._memoOnly && !v.memo) return false;
    if (!window.wkSetHit(pf, v.pt)) return false;
    if (!window.wkSetHit(pl, v.pl)) return false;
    if (pr.length && !pr.includes(v.prio)) return false;
    if (!window.wkSetHit(ch, v.channel || v.ch)) return false;
    if (ids.length && !ids.includes(v.id)) return false;
    if (!tagOk(v)) return false;
    if (parsed && !window._matchQuery(v, parsed, null)) return false;
    return true;
  });
}
function _cvPickerList(v) {
  const all = window.videos || [];
  if (!all.length) return null;
  // 条件で作ったリスト（v53.020）: 開いているものは、いま掛かっている絞り込み（全部の動画から）。
  // 開いていないものは保存した条件と語（前回の絞り込みは使わない＝開くといつも保存した状態）
  if (_isDyn(v)) {
    if (v.id === _curId && window._uniSnapshotFilters) return _cvSnapFilter(all.filter(x => !x.archived), _cvFiltCurrent(), '');
    return _cvSnapFilter(_applyConditions(v.filterConditions, all).filter(x => !x.archived), null, v.searchQuery || '');
  }
  let base;
  if (v.saveMode === 'dynamic') base = _applyConditions(v.filterConditions, all);
  else { const byId = _cvVideoById(all); base = (v.videoIds || []).map(id => byId.get(id)).filter(Boolean); }
  base = base.filter(x => !x.archived);
  const snap = (v.id === _curId && window._uniSnapshotFilters) ? _cvFiltCurrent() : _viewFilterSnapshots[v.id];
  const defQ = v.saveMode === 'dynamic' ? (v.searchQuery || '') : '';
  return _cvSnapFilter(base, snap, defQ);
}
function _cvPickerCountLabel(v) {
  const all = window.videos || [];
  if (v.saveMode !== 'dynamic' && !all.length) return `${(v.videoIds || []).length}${T('cv.count','本')}`;   // 実体が無いので本数だけ
  const list = _cvPickerList(v);
  if (!list) return '—';                         // 動画がまだ読み込めていない
  return `${list.length}${T('cv.count','本')}` + (window._wkTotalDurLabel?.(list) || '');
}

// ── 外部からカスタムリストを読むための入口（読み取り専用）──
// ランダムに1本など、リストの中身だけ欲しい所が _views の形に依存しないで済むように。
// ここでは _views にも動画データにも一切書き込まない。
window._cvListSummaries = () => _views.map(v => ({
  id: v.id,
  label: v.label,
  saveMode: v.saveMode === 'dynamic' ? 'dynamic' : 'static',
  count: (window._cvResolveVideos(v.id) || []).length
}));
// ── タグの名前を変えた・まとめたとき（js/tag-ops.js）──（v52.883。オーナー「名前を変えてるだけなら、続けて検索で出せるようにしろ」）
// 条件で作ったリストの本数（vids: 変えた後の動画、ren: 条件の名前の置き換え {gid, from, to}）。読むだけ
window._cvDynCount = (viewId, vids, ren) => {
  const v = _views.find(x => x.id === viewId);
  if (!v || v.saveMode !== 'dynamic') return null;
  let fc = v.filterConditions;
  if (ren && fc && window.tagFilter) { fc = JSON.parse(JSON.stringify(fc)); window.tagFilter.renameIn(fc, ren.gid, 'fc', ren.from, ren.to); }
  const l = _dynamicList(v, vids, fc);
  return l ? l.length : 0;
};
// 条件の中の値の名前を変える。変えたリストの控え（前・後）を返す（取り消し用）。値を消すことはしない
window._cvRenameCond = (gid, from, to) => {
  const TF = window.tagFilter; if (!TF) return [];
  const out = [];
  _views.forEach(v => {
    if (v.saveMode !== 'dynamic' || !v.filterConditions) return;
    const before = JSON.stringify(v.filterConditions);
    if (TF.renameIn(v.filterConditions, gid, 'fc', from, to)) out.push({ id: v.id, before, after: JSON.stringify(v.filterConditions) });
  });
  // そのセッションで覚えている絞り込み（リストを行き来したときに戻すもの。保存はしない）も合わせる
  Object.keys(_viewFilterSnapshots).forEach(k => TF.renameIn(_viewFilterSnapshots[k], gid, 'lib', from, to));
  if (out.length) _save();
  return out;
};
// 取り消し: その後にまた条件を変えていたリストは戻さない
window._cvRestoreCond = (list) => {
  let n = 0;
  (list || []).forEach(r => {
    const v = _views.find(x => x.id === r.id);
    if (v && JSON.stringify(v.filterConditions) === r.after) { v.filterConditions = JSON.parse(r.before); n++; }
  });
  if (n) _save();
  return n;
};

// アーカイブした動画は入れない（v53.013。ランダムに1本の範囲の本数がアーカイブも数えていた）
window._cvResolveVideos = (viewId) => {
  const v = _views.find(x => x.id === viewId);
  if (!v) return null;
  if (v.saveMode === 'dynamic') return (_dynamicList(v) || []).filter(x => !x.archived);
  const byId = _cvVideoById(window.videos || []);
  return (v.videoIds || []).map(id => byId.get(id)).filter(x => x && !x.archived);
};

// id→動画 の対応表。ピッカーは行ごとに引くので、videos が変わらない限り使い回す。
let _cvByIdCache = null, _cvByIdSrc = null;
function _cvVideoById(all) {
  if (_cvByIdCache && _cvByIdSrc === all && _cvByIdCache.size === all.length) return _cvByIdCache;
  _cvByIdCache = new Map(all.map(x => [x.id, x]));
  _cvByIdSrc = all;
  return _cvByIdCache;
}

function _applyConditions(fc, all) {
  // 条件のタグは tb/cat/pos/tech（保存済みの条件の形のまま）。読み替えは tag-filter.js
  // 未使用のタググループの条件を効かせない設定なら、その条件は見ない（条件そのものは書き換えない・消さない）
  const _R = window.tagRegistry;
  const _skip = (_R && _R.pref && _R.pref('unusedCondApply') === false) ? _R.groups().filter(g => g.slot < 0).map(g => g.id) : [];
  const _tagOk = (fc && window.tagFilter) ? window.tagFilter.compile(fc, 'fc', { except: _skip }) : () => true;
  return all.filter(v => {
    if (!fc) return true;
    if (!_tagOk(v)) return false;
    if (Array.isArray(fc.ch) && !window.wkSetHit(fc.ch, v.channel||v.ch)) return false;
    if (Array.isArray(fc.pl) && !window.wkSetHit(fc.pl, v.pl)) return false;
    // boolean系（マスターのフィルタ filt() と同じ判定）
    // 以前のマークの条件（favOnly 等）は、マークのタグの条件として tag-filter.js が読む（書き換えない）
    if (fc.unwOnly     && v.watched) return false;
    if (fc.watchedOnly && !v.watched) return false;
    if (fc.bmOnly      && !(v.bookmarks && v.bookmarks.length > 0)) return false;
    if (fc.memoOnly    && !v.memo) return false;
    return true;
  });
}

// 条件に入っているタグの値のうち、今どの動画にも付いていないもの（Notion 確認事項04）。
// タグを消したり統合したりすると、条件リストは黙って0本になる。せめて見えるようにする。
// 表示だけに使う。条件そのものは書き換えない（データ層に触れない）。
// 動画がまだ読み込めていないときは判断しない（無いと嘘をつかない）。
const _CV_TAG_FIELDS = [['tb', 'tb'], ['cat', 'cat'], ['pos', 'pos'], ['tech', 'tags']];  // 条件のキー → 動画のフィールド
function _cvDeadValues(v) {
  if (!v || v.saveMode !== 'dynamic' || !v.filterConditions) return [];
  const all = window.videos || [];
  if (!all.length) return [];
  const fc = v.filterConditions, out = [];
  const TF = window.tagFilter;
  if (TF) {
    TF.groups().forEach(g => {
      TF.selected(fc, g.id, 'fc').forEach(val => {
        val = TF.baseOf(val);          // 除外にしている値も、名前で見る
        if (val === TF.NONE) return;   // 「タグなし」はタグの名前ではない（⚠ を付けない）
        if (!all.some(x => TF.valuesOf(x, g.id).includes(val))) out.push({ key: TF.fieldOf(g.id) || g.id, value: val });
      });
    });
    return out;
  }
  for (const [ck, vk] of _CV_TAG_FIELDS) {
    (fc[ck] || []).forEach(val => {
      if (!all.some(x => (x[vk] || []).includes(val))) out.push({ key: vk, value: val });
    });
  }
  return out;
}
window._cvDeadConditionValues = (viewId) => _cvDeadValues(_views.find(x => x.id === viewId));

// ═══ タグを消すときの、条件リストへの影響（Notion 確認事項02）═══
// 統合（重複整理）・仕分けは v52.828 で廃止。条件を書き換える経路もそれと一緒に消した。
// 条件リストはタグの名前そのものを保存しているので、タグ側を変えても条件は変わらず、
// リストが黙って0本になっていた。タグを変える操作は、実行前にここで影響を調べて知らせる。
//   field … 動画のフィールド名 'tb' | 'cat' | 'pos' | 'tags'（条件のキーは tags だけ tech）
const _CV_FIELD_TO_CK = { tb: 'tb', cat: 'cat', pos: 'pos', tags: 'tech' };

// names の値を条件に使っているリスト。names を null にすると、そのグループに条件があるもの全部。
window._cvListsUsingTags = function(names, fields) {
  const set = names ? new Set(names) : null;
  const fs = fields || ['tb', 'cat', 'pos', 'tags'];
  return _views.filter(v => v.saveMode === 'dynamic' && v.filterConditions).map(v => {
    const hits = [];
    fs.forEach(f => {
      const vals = window.tagFilter
        ? window.tagFilter.selected(v.filterConditions, window.tagFilter.gidOfField(f), 'fc')
        : (v.filterConditions[_CV_FIELD_TO_CK[f]] || []);
      vals.forEach(x => { if (window.tagFilter) x = window.tagFilter.baseOf(x); if (!set || set.has(x)) hits.push(x); });
    });
    return hits.length ? { id: v.id, label: v.label, hits: [...new Set(hits)] } : null;
  }).filter(Boolean);
};

// グループID で聞く版（新しいタググループも。段階4 の js/tag-ops.js が使う）。条件は読むだけ
window._cvListsUsingGroupValues = function(names, gids) {
  const TF = window.tagFilter; if (!TF) return [];
  const set = names ? new Set(names) : null;
  return _views.filter(v => v.saveMode === 'dynamic' && v.filterConditions).map(v => {
    const hits = [];
    (gids || []).forEach(gid => TF.selected(v.filterConditions, gid, 'fc').forEach(x => { x = TF.baseOf(x); if (!set || set.has(x)) hits.push(x); }));
    return hits.length ? { id: v.id, label: v.label, hits: [...new Set(hits)] } : null;
  }).filter(Boolean);
};

// 確認ダイアログに足す一文。どのリストも使っていなければ空文字（ダイアログは今までどおり）。
// kind: 'delete'（消す）
window._cvTagUsageNote = function(names, fields, kind) {
  return window._cvUsageNoteFromLists(window._cvListsUsingTags(names, fields), kind);
};
window._cvUsageNoteFromLists = function(lists, kind) {
  if (!lists || !lists.length) return '';
  const nm = lists.slice(0, 5).map(l => `「${l.label}」`).join('、') + (lists.length > 5 ? ` ほか${lists.length - 5}個` : '');
  const tail = '消すと、これらのリストに出てくる動画が減ります（0本になることもあります）。\nリストの条件は書き換えません（⚠ が付きます）。';
  return `\n\n⚠ カスタムリスト ${lists.length}個 が、この値を条件に使っています: ${nm}\n${tail}`;
};

// ── セルレンダリング ──
function _renderCell(td, col, val, view) {
  td.innerHTML = '';
  switch(col.type) {
    case 'checkbox': {
      td.style.width = '80px';
      const wrap = document.createElement('div');
      wrap.style.cssText = 'display:flex;justify-content:center';
      const chk = document.createElement('input');
      chk.type = 'checkbox'; chk.checked = !!val;
      chk.style.cssText = 'accent-color:var(--accent);width:16px;height:16px;cursor:pointer';
      chk.addEventListener('change', () => window._cvSetCell(view.id, td.dataset.vid, col.id, chk.checked));
      wrap.appendChild(chk); td.appendChild(wrap);
      break;
    }
    case 'stars': {
      td.style.width = '100px';
      const wrap = document.createElement('div');
      wrap.style.cssText = 'display:flex;gap:1px';
      let current = Number(val) || 0;
      const btns = [];
      for (let i = 1; i <= 5; i++) {
        const b = document.createElement('button');
        b.style.cssText = `background:none;border:none;cursor:pointer;font-size:16px;color:${i<=current?'#f0c040':'var(--text3)'};padding:0;line-height:1`;
        b.textContent = '★'; b.dataset.star = i; btns.push(b); wrap.appendChild(b);
      }
      function setStars(n, hover) {
        btns.forEach((b, idx) => { b.style.color = idx < n ? (hover ? '#f0c040' : '#f0c040') : 'var(--text3)'; });
      }
      btns.forEach((b, idx) => {
        b.addEventListener('mouseenter', () => setStars(idx+1, true));
        b.addEventListener('click', () => {
          const n = idx+1; current = current === n ? 0 : n;
          window._cvSetCell(view.id, td.dataset.vid, col.id, current);
          setStars(current, false);
        });
      });
      wrap.addEventListener('mouseleave', () => setStars(current, false));
      td.appendChild(wrap);
      break;
    }
    case 'progress': {
      td.style.width = '140px';
      const pct = Math.max(0, Math.min(100, Number(val)||0));
      const wrap = document.createElement('div');
      wrap.style.cssText = 'display:flex;align-items:center;gap:6px';
      const barWrap = document.createElement('div');
      barWrap.style.cssText = 'flex:1;height:8px;background:var(--surface3);border-radius:4px;overflow:visible;cursor:pointer;position:relative;border-radius:4px;flex-shrink:0;width:90px';
      const fill = document.createElement('div');
      fill.style.cssText = `height:100%;border-radius:4px;background:var(--accent);width:${pct}%;pointer-events:none`;
      barWrap.appendChild(fill);
      const pctLabel = document.createElement('div');
      pctLabel.style.cssText = 'font-size:11px;color:var(--text2);min-width:30px;text-align:right;font-family:monospace';
      pctLabel.textContent = pct + '%';
      function updateProgress(e) {
        const rect = barWrap.getBoundingClientRect();
        const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        const newPct = Math.round(ratio * 100);
        fill.style.width = newPct + '%'; pctLabel.textContent = newPct + '%';
        window._cvSetCell(view.id, td.dataset.vid, col.id, newPct);
      }
      let dragging = false;
      barWrap.addEventListener('mousedown', e => { dragging = true; updateProgress(e); e.preventDefault(); });
      document.addEventListener('mousemove', e => { if (dragging) updateProgress(e); });
      document.addEventListener('mouseup', () => { dragging = false; });
      wrap.appendChild(barWrap); wrap.appendChild(pctLabel); td.appendChild(wrap);
      break;
    }
    case 'counter': {
      // −/数字/＋（動画パネルのカウンターと同じ動き: ＋で日時を1つ記録、−で最後の記録を1つ取り消す）
      td.style.width = '130px';
      const vid = td.dataset.vid;
      const n = Number(val) || 0;
      const log = _counterLog(vid, col.id);
      const last = log.length ? log[log.length - 1] : 0;
      const ago = last ? (window.vpCntFormatAgo ? window.vpCntFormatAgo(last) : '') : '';
      const bS = 'width:24px;height:24px;border-radius:6px;border:1px solid var(--border);background:var(--surface2);color:var(--text);font-size:14px;line-height:1;cursor:pointer;padding:0;flex-shrink:0;font-family:inherit';
      td.innerHTML = `<div style="display:flex;align-items:center;gap:6px">
        <button type="button" class="cv-cnt-dec" style="${bS}" title="1つ減らす">−</button>
        <span class="cv-cnt-n" style="min-width:18px;text-align:center;font-weight:700;font-size:13px">${n}</span>
        <button type="button" class="cv-cnt-inc" style="${bS};border-color:var(--accent);color:var(--accent)" title="1つ増やす">＋</button>
        ${ago ? `<span class="cv-cnt-ago" style="font-size:10px;color:var(--text3);white-space:nowrap" title="最後に数えた日">${_esc(ago)}</span>` : ''}
      </div>`;
      td.querySelector('.cv-cnt-dec').addEventListener('click', e => { e.stopPropagation(); window._cvCounterStep(view.id, vid, col.id, -1); });
      td.querySelector('.cv-cnt-inc').addEventListener('click', e => { e.stopPropagation(); window._cvCounterStep(view.id, vid, col.id, 1); });
      break;
    }
    case 'number': {
      td.style.width = '90px';
      const wrap = document.createElement('div');
      wrap.style.cssText = 'display:flex;align-items:center;gap:4px;justify-content:flex-end';
      const inp = document.createElement('input');
      inp.type = 'number'; inp.value = val != null ? val : ''; inp.min = '0';
      inp.style.cssText = 'background:transparent;border:none;color:var(--text);font-size:12px;font-family:monospace;width:50px;text-align:right;outline:none;padding:2px 4px;border-radius:4px';
      inp.addEventListener('mouseenter', () => inp.style.background = 'var(--surface3)');
      inp.addEventListener('mouseleave', () => { if (document.activeElement !== inp) inp.style.background = 'transparent'; });
      inp.addEventListener('focus', () => inp.style.background = 'var(--surface2)');
      inp.addEventListener('blur', () => { inp.style.background = 'transparent'; window._cvSetCell(view.id, td.dataset.vid, col.id, inp.value === '' ? null : Number(inp.value)); });
      const unit = document.createElement('span');
      unit.style.cssText = 'color:var(--text3);font-size:11px'; unit.textContent = col.unit || '';
      wrap.appendChild(inp); wrap.appendChild(unit); td.appendChild(wrap);
      break;
    }
    case 'text': {
      const displayText = val || '';
      const div = document.createElement('div');
      div.className = 'org-memo-text';
      div.style.cssText = 'cursor:pointer;min-height:20px';
      div.innerHTML = displayText
        ? _esc(displayText).replace(/\n/g, '<br>')
        : '<span style="color:var(--text3);font-size:10px">—</span>';
      div.addEventListener('click', e => {
        e.stopPropagation();
        const curVal = td.dataset.cvVal || '';
        const ta = document.createElement('textarea');
        ta.className = 'org-inline-memo';
        ta.value = curVal;
        td.innerHTML = '';
        td.classList.add('org-td-editing');
        td.appendChild(ta);
        requestAnimationFrame(() => { ta.focus(); ta.style.height = Math.max(48, td.clientHeight - 4) + 'px'; });
        ta.addEventListener('keydown', e2 => {
          if (e2.key === 'Escape') { _renderCell(td, col, curVal, view); td.classList.remove('org-td-editing'); e2.preventDefault(); }
        });
        ta.addEventListener('blur', () => {
          const nv = ta.value;
          window._cvSetCell(view.id, td.dataset.vid, col.id, nv);
          _renderCell(td, col, nv, view);
          td.classList.remove('org-td-editing');
        });
      });
      td.dataset.cvVal = displayText; // 生の値を保持（HTML escapeせずに取得するため）
      td.appendChild(div);
      break;
    }
    case 'select': {
      td.style.width = '110px';
      const wrap = document.createElement('div');
      wrap.style.cursor = 'pointer';
      const opts = col.options || [];
      const cur = val || '';
      if (cur && opts.includes(cur)) {
        const color = getOptionColor(opts, cur);
        const pill = document.createElement('span');
        pill.style.cssText = `display:inline-flex;align-items:center;padding:2px 9px;border-radius:10px;font-size:11px;font-weight:500;background:${color.bg};color:${color.text}`;
        pill.textContent = cur;
        wrap.appendChild(pill);
      } else {
        const empty = document.createElement('span');
        empty.style.cssText = 'color:var(--text3);font-size:12px';
        empty.textContent = '─ 選択'; wrap.appendChild(empty);
      }
      wrap.addEventListener('click', e => {
        e.stopPropagation();
        openSelectPopup(td, col, cur, view, newVal => {
          window._cvSetCell(view.id, td.dataset.vid, col.id, newVal);
          _renderCell(td, col, newVal, view);
        });
      });
      td.appendChild(wrap);
      break;
    }
    case 'multiselect': {
      td.style.width = '150px';
      const wrap = document.createElement('div');
      wrap.style.cssText = 'cursor:pointer;display:flex;align-items:center;gap:3px;flex-wrap:nowrap;overflow:hidden;max-width:150px';
      const vals = Array.isArray(val) ? val : [];
      if (vals.length === 0) {
        const empty = document.createElement('span');
        empty.style.cssText = 'color:var(--text3);font-size:12px';
        empty.textContent = '─ 選択'; wrap.appendChild(empty);
      } else {
        vals.forEach(v => {
          const color = getOptionColor(col.options || [], v);
          const pill = document.createElement('span');
          pill.style.cssText = `display:inline-flex;align-items:center;padding:1px 6px;border-radius:10px;font-size:10px;font-weight:500;flex-shrink:0;background:${color.bg};color:${color.text}`;
          pill.textContent = v; wrap.appendChild(pill);
        });
      }
      wrap.addEventListener('click', e => {
        e.stopPropagation();
        openMultiselectPopup(td, col, vals, view, newVals => {
          window._cvSetCell(view.id, td.dataset.vid, col.id, newVals);
          _renderCell(td, col, newVals, view);
        });
      });
      td.appendChild(wrap);
      break;
    }
    case 'date':
      td.innerHTML = `<input type="date" value="${_esc(val||'')}" style="font-size:11px;padding:2px 6px;border-radius:6px;border:1.5px solid var(--border);background:var(--surface2);color:var(--text);font-family:inherit;cursor:pointer" onchange="window._cvSetCell('${view.id}','${td.dataset.vid}','${col.id}',this.value)">`;
      break;
    case 'tracker': {
      const past = col.pastDays ?? 4;
      const future = col.futureDays ?? 1;
      const doneDates = Array.isArray(val) ? [...val] : [];
      const wrap = document.createElement('div');
      wrap.style.cssText = 'display:flex;gap:0;align-items:flex-end';
      for (let i = -past; i <= future; i++) {
        if (i === 1) {
          const sep = document.createElement('div');
          sep.style.cssText = 'width:1px;height:20px;background:var(--border2);margin:0 3px;flex-shrink:0;align-self:center';
          wrap.appendChild(sep);
        }
        const d = new Date(); d.setDate(d.getDate() + i);
        const ds = d.toISOString().slice(0,10);
        const isToday = i === 0; const isFuture = i > 0;
        const isDone = doneDates.includes(ds);
        const mm = d.getMonth()+1; const dd2 = d.getDate();
        const dayWrap = document.createElement('div');
        dayWrap.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:3px;width:28px';
        const lbl = document.createElement('div');
        lbl.style.cssText = 'font-size:9px;color:var(--text3);line-height:1';
        lbl.textContent = `${mm}/${dd2}`;
        const dot = document.createElement('div');
        dot.style.cssText = [
          'width:18px;height:18px;border-radius:50%;cursor:pointer;',
          'display:flex;align-items:center;justify-content:center;',
          'font-size:11px;font-weight:700;line-height:1;flex-shrink:0;',
          isDone
            ? `background:${isFuture ? 'rgba(74,144,217,.4)' : 'var(--accent)'};border:none;color:#fff;`
            : isToday
              ? 'background:transparent;border:2px solid var(--accent);color:transparent;'
              : isFuture
                ? 'background:transparent;border:1.5px dashed var(--text3);color:transparent;'
                : 'background:var(--surface3);border:1.5px solid var(--text3);color:transparent;'
        ].join('');
        dot.textContent = isDone ? '✓' : '';
        dot.addEventListener('click', () => {
          const idx = doneDates.indexOf(ds);
          if (idx >= 0) doneDates.splice(idx, 1); else doneDates.push(ds);
          window._cvSetCell(view.id, td.dataset.vid, col.id, [...doneDates]);
          _renderCell(td, col, [...doneDates], view);
        });
        dayWrap.appendChild(lbl); dayWrap.appendChild(dot); wrap.appendChild(dayWrap);
      }
      td.appendChild(wrap);
      break;
    }
    default:
      td.textContent = val != null ? String(val) : '';
  }
}

// ── セル更新 ──
// カウンター列の日時の記録。動画の v.cfLog[列id] = [押した日時(ms)...]（値 v.cf[列id] と同じ動画データで保存）
function _counterLog(vid, colId) {
  const v = _videoOf(vid);
  const l = v && v.cfLog && v.cfLog[colId];
  return Array.isArray(l) ? l : [];
}
window._cvCounterStep = function(viewId, videoId, colId, dir) {
  const view = _findView(viewId);
  const col = view && ((view.columns || []).find(c => c.id === colId));
  const v = _videoOf(videoId);
  if (!col || col.type !== 'counter' || !col.shared || !v) return;
  if (!v.cf || typeof v.cf !== 'object') v.cf = {};
  const n = Number(v.cf[colId]) || 0;
  if (dir < 0 && n <= 0) return;
  if (!v.cfLog || typeof v.cfLog !== 'object') v.cfLog = {};
  const log = Array.isArray(v.cfLog[colId]) ? v.cfLog[colId] : (v.cfLog[colId] = []);
  if (dir > 0) { v.cf[colId] = n + 1; log.push(Date.now()); }
  else { v.cf[colId] = n - 1; if (log.length) log.pop(); }
  window.debounceSave?.();
  // その行のセルだけ描き直す（表全体は描き直さない）
  document.querySelectorAll(`tr#org-row-${CSS.escape(videoId)} .cv-custom-td[data-col-id="${CSS.escape(colId)}"]`).forEach(td => _renderCell(td, col, v.cf[colId], view));
};

window._cvSetCell = function(viewId, videoId, colId, val) {
  const view = _findView(viewId);
  if (!view) return;
  _setCellVal(view, videoId, (view.columns || []).find(c => c.id === colId), val);
};
window._cvRemoveVideo = function(viewId, videoId) {
  if (!confirm('本当に削除してよろしいですか？')) return;
  const view = _views.find(v => v.id === viewId);
  if (!view) return;
  view.videoIds = (view.videoIds || []).filter(id => id !== videoId);
  _cvSelectedIds.delete(videoId);
  _save();
  _cvUpdateSearch(view);
  _renderViewBar();
};

window._cvRerender = function(viewId) {
  const view = _findView(viewId);
  if (view) _renderTable(view);
};
window._cvToggleTracker = function(viewId, videoId, colId, dateStr) {
  const view = _findView(viewId);
  if (!view) return;
  const col = (view.columns || []).find(c => c.id === colId);
  if (!col) return;
  const cur = _cellVal(view, videoId, col);
  let arr = Array.isArray(cur) ? [...cur] : [];
  if (arr.includes(dateStr)) arr = arr.filter(d => d !== dateStr);
  else arr.push(dateStr);
  _setCellVal(view, videoId, col, arr);
  // セル単体だけ再描画（テーブル全体の再レンダリング不要）
  const td = document.querySelector(`tr#org-row-${videoId} .cv-custom-td[data-col-id="${colId}"]`);
  if (td) _renderCell(td, view.columns.find(c => c.id === colId), arr, view);
};

// ── Select / Multiselect ポップアップ ──
function openSelectPopup(td, col, currentValue, view, callback) {
  const popup = document.getElementById('cv-popup');
  if (!popup) return;
  popup.innerHTML = '';
  const title = document.createElement('div');
  title.className = 'cv-popup-title'; title.textContent = col.label;
  popup.appendChild(title);
  (col.options || []).forEach(opt => {
    const color = getOptionColor(col.options, opt);
    const item = document.createElement('div');
    item.className = 'cv-popup-item';
    const check = document.createElement('span');
    check.className = 'cv-popup-check'; check.textContent = currentValue === opt ? '✓' : '';
    const pill = document.createElement('span');
    pill.style.cssText = `display:inline-flex;align-items:center;padding:2px 8px;border-radius:10px;font-size:11px;background:${color.bg};color:${color.text}`;
    pill.textContent = opt;
    item.appendChild(check); item.appendChild(pill);
    item.addEventListener('click', e => { e.stopPropagation(); callback(currentValue === opt ? null : opt); closePopup(); });
    popup.appendChild(item);
  });
  positionAndShowPopup(popup, td);
}

function openMultiselectPopup(td, col, currentValues, view, callback) {
  const popup = document.getElementById('cv-popup');
  if (!popup) return;
  popup.innerHTML = '';
  let selected = [...currentValues];
  const title = document.createElement('div');
  title.className = 'cv-popup-title'; title.textContent = col.label;
  popup.appendChild(title);
  const itemsWrap = document.createElement('div');
  popup.appendChild(itemsWrap);
  function refreshItems() {
    itemsWrap.innerHTML = '';
    (col.options || []).forEach(opt => {
      const color = getOptionColor(col.options, opt);
      const item = document.createElement('div');
      item.className = 'cv-popup-item';
      const check = document.createElement('span');
      check.className = 'cv-popup-check'; check.textContent = selected.includes(opt) ? '✓' : '';
      const pill = document.createElement('span');
      pill.style.cssText = `display:inline-flex;align-items:center;padding:2px 8px;border-radius:10px;font-size:11px;background:${color.bg};color:${color.text}`;
      pill.textContent = opt;
      item.appendChild(check); item.appendChild(pill);
      item.addEventListener('click', e => {
        e.stopPropagation();
        const idx = selected.indexOf(opt);
        if (idx >= 0) selected.splice(idx, 1); else selected.push(opt);
        callback([...selected]); refreshItems();
      });
      itemsWrap.appendChild(item);
    });
  }
  refreshItems();
  const closeWrap = document.createElement('div');
  closeWrap.className = 'cv-popup-close';
  const closeBtn = document.createElement('button');
  closeBtn.textContent = '✕ 閉じる';
  closeBtn.addEventListener('click', e => { e.stopPropagation(); closePopup(); });
  closeWrap.appendChild(closeBtn);
  popup.appendChild(closeWrap);
  positionAndShowPopup(popup, td);
}

function positionAndShowPopup(popup, anchorEl) {
  popup.style.display = 'block';
  const rect = anchorEl.getBoundingClientRect();
  const winH = window.innerHeight, winW = window.innerWidth;
  const popH = popup.offsetHeight || 200;
  let top = rect.bottom + 4;
  if (top + popH > winH - 8) top = rect.top - popH - 4;
  if (top < 8) top = 8;
  let left = rect.left;
  const popW = popup.offsetWidth || 180;
  if (left + popW > winW - 8) left = winW - popW - 8;
  if (left < 8) left = 8;
  popup.style.top = top + 'px'; popup.style.left = left + 'px';
}

function closePopup() {
  const p = document.getElementById('cv-popup');
  if (p) p.style.display = 'none';
}

// ── TH ドロップダウン（ソート・再設定・フィルター・操作を統合） ──
let _openThDdCol = null, _openThDdViewId = null, _openThDdLastTime = 0;
// col はクロージャから直接渡される列オブジェクト（find/indexOf 不要、重複IDにも対応）
// ── 選択肢の名前を変える（入力済みの値も付け替える・取り消せる）──
// 【データ経路】共有列: 全動画の v.cf[列id] → videos.json（debounceSave）
//              リストだけの列: view.rowData → wk_cv_views / Firestore（_save）
// 名前の対応 ren = {旧:新} を1回だけ当てる（A↔B の入れ替えも正しく入れ替わる）。
// 同じ名前に2つをまとめたら、マルチセレクトは重ならないように1つにする。値は消さない。
function _mapOptVal(val, ren) {
  if (typeof val === 'string') return Object.prototype.hasOwnProperty.call(ren, val) ? ren[val] : val;
  if (Array.isArray(val)) {
    const out = [];
    val.forEach(x => { const y = (typeof x === 'string' && Object.prototype.hasOwnProperty.call(ren, x)) ? ren[x] : x; if (!out.includes(y)) out.push(y); });
    return out;
  }
  return val;
}
function _cvRenameOptions(view, col, nextOptions, ren) {
  const prevOptions = [...(col.options || [])];
  col.options = nextOptions;
  const changed = []; // [{holder, key, before, after}]
  if (Object.keys(ren).length) {
    const touch = holder => {
      if (!holder || typeof holder !== 'object' || !(col.id in holder)) return;
      const before = holder[col.id];
      const after = _mapOptVal(before, ren);
      if (JSON.stringify(before) === JSON.stringify(after)) return;
      holder[col.id] = after;
      changed.push({ holder, before, after });
    };
    if (col.shared) (window.videos || []).forEach(v => touch(v.cf));
    else Object.values(view.rowData || {}).forEach(touch);
    // 開いている絞り込みの選択も新しい名前に
    Object.values(filterState).forEach(fs => {
      const f = fs && fs[col.id];
      if (f && f.values instanceof Set) f.values = new Set([...f.values].map(x => _mapOptVal(x, ren)));
    });
  }
  _save();
  if (col.shared && changed.length) window.debounceSave?.();
  _renderTable(view);
  if (!changed.length) return;
  const undo = () => {
    // その後にまた変えたセルは戻さない（後の変更を消さない）
    let n = 0;
    changed.forEach(c => {
      if (JSON.stringify(c.holder[col.id]) !== JSON.stringify(c.after)) return;
      c.holder[col.id] = c.before; n++;
    });
    if (JSON.stringify(col.options) === JSON.stringify(nextOptions)) col.options = prevOptions;
    _save();
    if (col.shared && n) window.debounceSave?.();
    _renderTable(view);
  };
  const msg = `✏️ 選択肢の名前を変えました（${changed.length}本の値も変更）`;
  if (typeof window.toastUndo === 'function') window.toastUndo(msg, undo);
  else if (typeof window.toast === 'function') window.toast(msg);
}
// ── ✎ カスタム列を直す（名前・選択肢・日数・単位／この列を非表示にする）──
// 描画先は毎回 body に作る（index.html に器を置かない＝「器が無くて黙って抜ける」を起こさない）
window._cvOpenColEdit = function(viewId, colId) {
  const view = _findView(viewId);
  const col = view && ((view.columns || []).find(c => c.id === colId) || (_isSharedId(colId) ? _mkRef({ id: colId }) : null));
  if (!col || !col.type) return;
  document.getElementById('cv-col-edit')?.remove();
  const tdef = TYPE_DEFS.find(d => d.type === col.type);
  const isSel = col.type === 'select' || col.type === 'multiselect';
  const st = { label: col.label || '', opts: (col.options || []).map(o => ({ orig: o, val: o })),
               past: col.pastDays ?? 3, future: col.futureDays ?? 1, unit: col.unit || '' };
  const used = col.shared ? (window.videos || []).filter(v => v.cf && !_isBlankVal(v.cf[col.id], col.type)).length : 0;
  const ov = document.createElement('div');
  ov.id = 'cv-col-edit';
  ov.className = 'cv-col-edit-ov';
  ov.addEventListener('click', e => { if (e.target === ov) ov.remove(); });
  ov.innerHTML = `<div class="cv-modal-box" onclick="event.stopPropagation()">
    <h2>カスタム列を直す</h2>
    <div class="cv-modal-section"><div class="cv-modal-label">列名</div><input type="text" class="cv-modal-input" id="cv-ce-label"></div>
    <div class="cv-modal-section"><div class="cv-modal-label">種類</div><div style="font-size:13px;color:var(--text2)">${_colIconHTML(col.id, col)}${_esc(tdef ? tdef.label : '')}</div></div>
    ${isSel ? `<div class="cv-modal-section"><div class="cv-modal-label">選択肢</div><div class="cv-options-list" id="cv-ce-opts"></div>
      <button class="cv-add-option-btn" id="cv-ce-addopt">＋ 選択肢を追加</button>
      <div class="cv-col-note">名前を変えると、その値が入っている動画も新しい名前になります（タグと同じ）。消しても入力済みの値は残ります。</div></div>` : ''}
    ${col.type === 'tracker' ? `<div class="cv-modal-section"><div class="cv-modal-label">過去◯日 / 未来◯日</div>
      <div style="display:flex;gap:10px;align-items:center"><input type="number" min="0" max="7" class="cv-modal-input" id="cv-ce-past" style="width:70px"> / <input type="number" min="0" max="7" class="cv-modal-input" id="cv-ce-future" style="width:70px"></div></div>` : ''}
    ${col.type === 'number' ? `<div class="cv-modal-section"><div class="cv-modal-label">単位</div><input type="text" class="cv-modal-input" id="cv-ce-unit" placeholder="例: 回、分、kg"></div>` : ''}
    <div class="cv-modal-actions"><button class="cv-btn-cancel" id="cv-ce-cancel">キャンセル</button><button class="cv-btn-primary" id="cv-ce-save">保存</button></div>
    ${col.shared ? `<div class="cv-col-danger"><button class="cv-col-off-btn" id="cv-ce-off">🚫 この列を非表示にする</button>
      <div class="cv-col-note">全部のリストとマスターの一覧から見えなくなります。入力した値は消えません（いま ${used} 本の動画に値あり）。列設定の一番下の「非表示の列」からいつでも表示に戻せます。</div>
      <button class="cv-col-del-btn" id="cv-ce-del">🗑 この列を完全に削除する</button>
      <div class="cv-col-note">全部のリストとマスターから消え、入力した値（${used} 本）も消えます。直後なら「↩ 取り消し」で戻せます。</div></div>` : ''}
  </div>`;
  document.body.appendChild(ov);
  const $e = id => ov.querySelector('#' + id);
  $e('cv-ce-label').value = st.label;
  $e('cv-ce-label').addEventListener('input', e => { st.label = e.target.value; });
  if (col.type === 'tracker') {
    $e('cv-ce-past').value = st.past; $e('cv-ce-future').value = st.future;
  }
  if (col.type === 'number') $e('cv-ce-unit').value = st.unit;
  const drawOpts = () => {
    const box = $e('cv-ce-opts'); if (!box) return;
    box.innerHTML = '';
    st.opts.forEach((o, i) => {
      const row = document.createElement('div'); row.className = 'cv-option-row';
      const inp = document.createElement('input'); inp.type = 'text'; inp.value = o.val;
      inp.addEventListener('input', () => { o.val = inp.value; });
      const del = document.createElement('button'); del.className = 'cv-option-del'; del.textContent = '✕';
      del.addEventListener('click', () => { st.opts.splice(i, 1); drawOpts(); });
      row.appendChild(inp); row.appendChild(del); box.appendChild(row);
    });
  };
  drawOpts();
  $e('cv-ce-addopt')?.addEventListener('click', () => { st.opts.push({ orig: null, val: '' }); drawOpts(); const ins = $e('cv-ce-opts').querySelectorAll('input'); ins[ins.length - 1]?.focus(); });
  $e('cv-ce-cancel').addEventListener('click', () => ov.remove());
  $e('cv-ce-off')?.addEventListener('click', () => { ov.remove(); window._cvSetColOff(col.id, true); });
  $e('cv-ce-del')?.addEventListener('click', () => { if (window._cvDeleteCol(col.id)) ov.remove(); });
  $e('cv-ce-save').addEventListener('click', () => {
    const label = st.label.trim();
    if (label) col.label = label;
    if (col.type === 'tracker') {
      const clamp = x => Math.max(0, Math.min(7, parseInt(x, 10) || 0));
      col.pastDays = clamp($e('cv-ce-past').value); col.futureDays = clamp($e('cv-ce-future').value);
    }
    if (col.type === 'number') col.unit = $e('cv-ce-unit').value.trim();
    ov.remove();
    if (isSel) {
      const next = [], ren = {};
      st.opts.forEach(o => {
        const v = String(o.val || '').trim();
        if (!v) return;
        if (o.orig != null && o.orig !== v) ren[o.orig] = v;
        if (!next.includes(v)) next.push(v);
      });
      _cvRenameOptions(view, col, next, ren);   // 保存・再描画・取り消しのトーストまで
    } else {
      _save();
      _renderTable(view);
    }
    _cvRedrawColMenu();
  });
  setTimeout(() => $e('cv-ce-label')?.focus(), 50);
};

window._cvRenameOptions = (viewId, colId, next, ren) => {
  const view = _findView(viewId); const col = view && (view.columns || []).find(c => c.id === colId);
  if (col) _cvRenameOptions(view, col, next, ren);
};

function openThDropdown(btn, view, col) {
  const dd = document.getElementById('cv-th-dropdown');
  if (!dd) return;
  if (!col || !col.type) return;
  const currentView = _findView(view.id) || view;
  const _now = Date.now();
  const _isSameDd = (_openThDdCol === col && _openThDdViewId === currentView.id);
  const _timeDiff = _now - _openThDdLastTime;
  // 必ず先に既存ドロップダウンを閉じる（古い内容が残る問題を防ぐ）
  closeFilterPopup(); closePopup();
  closeThDropdown();
  // 同じ列を 350ms 以内に再タップ → トグルで閉じる
  if (_isSameDd && _timeDiff < 350) return;
  _openThDdLastTime = _now;
  _openThDdCol = col; _openThDdViewId = currentView.id;
  dd.innerHTML = '';
  dd.style.cssText = 'position:fixed;z-index:10000;background:var(--surface);border:1.5px solid var(--border2);border-radius:10px;box-shadow:0 4px 24px rgba(0,0,0,.4);min-width:230px;max-width:270px;max-height:80vh;overflow-y:auto;padding:0';

  // ── ヘッダー（アイコン・列名・種類）──
  const hdr = document.createElement('div');
  hdr.style.cssText = 'padding:8px 12px 6px;font-size:11px;font-weight:700;color:var(--text3);border-bottom:1px solid var(--border)';
  const tdef = TYPE_DEFS.find(d => d.type === col.type);
  hdr.innerHTML = `${_colIconHTML(col.id, col)}<span data-user-text="1">${_esc(col.label)}</span> <span style="font-weight:400">・${_esc(tdef ? tdef.label : '')}</span>`;
  dd.appendChild(hdr);
  const _actS = 'display:block;width:100%;text-align:left;padding:7px 10px;background:none;border:none;border-radius:6px;cursor:pointer;font-size:12px;color:var(--text)';

  // ── 並べ替え ──
  const sortSec = document.createElement('div');
  sortSec.style.cssText = 'padding:4px 6px';
  [['↑ 昇順に並べる', true], ['↓ 降順に並べる', false]].forEach(([lbl, asc]) => {
    const b = document.createElement('button'); b.textContent = lbl; b.style.cssText = _actS;
    if (_cvSortColId === col.id && _cvSortAsc === asc) b.style.color = 'var(--accent)';
    b.addEventListener('click', e => { e.stopPropagation(); _cvSortColId = col.id; _cvSortAsc = asc; _cvSortStd = _stdSortSig(); _applyCvSort(currentView); closeThDropdown(); });
    sortSec.appendChild(b);
  });
  dd.appendChild(sortSec);

  // ── フィルター ──
  if (FILTERABLE_TYPES.has(col.type)) {
    const sec = _mkSec('フィルター');
    const f = getFilter(currentView.id, col.id) || {};
    _filterCtx = { view: currentView, col, btn };
    switch(col.type) {
      case 'checkbox':    buildChkFilterUI(sec, currentView, col, f);     break;
      case 'select':
      case 'multiselect': buildSelFilterUI(sec, currentView, col, f);     break;
      case 'text':        buildTextFilterUI(sec, currentView, col, f);    break;
      case 'number':
      case 'counter':     buildNumFilterUI(sec, currentView, col, f);     break;
      case 'stars':       buildStarsFilterUI(sec, currentView, col, f);   break;
      case 'progress':    buildProgressFilterUI(sec, currentView, col, f); break;
      case 'tracker':     buildTrackerFilterUI(sec, currentView, col, f);  break;
    }
    const clrBtn = document.createElement('button'); clrBtn.textContent = 'クリア';
    clrBtn.style.cssText = 'font-size:11px;color:var(--text3);background:none;border:none;cursor:pointer;padding:4px 0;display:block';
    clrBtn.addEventListener('click', e => { e.stopPropagation(); clearFilter(currentView.id, col.id); _applyCustomFilters(currentView); closeThDropdown(); });
    sec.appendChild(clrBtn);
    dd.appendChild(sec);
  }

  // ── 名前・選択肢を直す（✎。非表示にするのもここから）──
  const actSec = document.createElement('div');
  actSec.style.cssText = 'padding:4px 6px;border-top:1px solid var(--border)';
  const editBtn = document.createElement('button');
  editBtn.textContent = '✎ 名前・選択肢を直す';
  editBtn.style.cssText = _actS;
  editBtn.addEventListener('click', e => { e.stopPropagation(); closeThDropdown(); window._cvOpenColEdit(currentView.id, col.id); });
  actSec.appendChild(editBtn);
  dd.appendChild(actSec);

  // ── 位置決め ──
  dd.style.display = 'block';
  const rect = btn.getBoundingClientRect();
  const winW = window.innerWidth;
  let left = rect.left;
  if (left + 240 > winW - 8) left = winW - 240 - 8;
  if (left < 8) left = 8;
  dd.style.top = (rect.bottom + 4) + 'px'; dd.style.left = left + 'px';
}

function _mkSec(title) {
  const sec = document.createElement('div');
  sec.style.cssText = 'padding:8px 10px;border-top:1px solid var(--border)';
  if (title) {
    const lbl = document.createElement('div');
    lbl.style.cssText = 'font-size:10px;font-weight:700;color:var(--text3);margin-bottom:6px;text-transform:uppercase;letter-spacing:.4px';
    lbl.textContent = title; sec.appendChild(lbl);
  }
  return sec;
}

function closeThDropdown() {
  _openThDdCol = null; _openThDdViewId = null;
  const dd = document.getElementById('cv-th-dropdown');
  if (dd) dd.style.display = 'none';
  _filterCtx = null;
}

// ── 列を追加モーダル ──
window.cvOpenAddCol = function(viewId) { openAddColModal(viewId); };

function openAddColModal(viewId) {
  _addColTargetViewId = viewId;
  _selectedType = null;
  _newColOptions = ['A', 'B', 'C'];
  _newColPastDays = 3; _newColFutureDays = 1;
  const grid = document.getElementById('cv-type-grid');
  if (!grid) return;
  grid.innerHTML = '';
  TYPE_DEFS.forEach(def => {
    const btn = document.createElement('button');
    btn.className = 'cv-type-btn'; btn.dataset.type = def.type;
    btn.innerHTML = `<span class="cv-type-icon">${def.icon}</span>${def.label}`;
    btn.addEventListener('click', () => {
      _selectedType = def.type;
      grid.querySelectorAll('.cv-type-btn').forEach(b => b.classList.toggle('selected', b.dataset.type === def.type));
      showColConfig(def.type);
    });
    grid.appendChild(btn);
  });
  const colConfig = document.getElementById('cv-col-config');
  if (colConfig) colConfig.style.display = 'none';
  const newLabel = document.getElementById('cv-new-col-label');
  if (newLabel) newLabel.value = '';
  const extraConfig = document.getElementById('cv-extra-config');
  if (extraConfig) extraConfig.innerHTML = '';
  const modal = document.getElementById('cv-add-col-modal');
  if (modal) modal.style.display = 'flex';
}

// 共有列を、このリスト/マスターに足す（参照を足すだけ）
window._cvAddSharedCol = function(viewId, colId) {
  const view = _findView(viewId);
  if (!view || !_shDef(colId)) return;
  if ((view.columns || []).some(c => c.id === colId)) return;
  view.columns.push(_mkRef({ id: colId }));
  _save();
  window.cvCloseAddColModal();
  _renderTable(view);
  _cvRedrawColMenu();
};

// ── 既存の列を、すべて共有列にまとめる（v52.887）──
// 種類と名前が同じ列は1つの共有列にまとめる（同じ名前の共有列が既にあればそこへ）。
// 値: 動画ごとに1つにする。食い違いは
//   チェックボックス … どれかでオンならオン
//   マルチセレクト・トラッカー … 全部を足し合わせ
//   それ以外 … 既に共有列に入っている値 → リストの並び順で先のリストの値
// 元の列の定義は view.sharedFrom に、値は rowData にそのまま残す（消さない）。
// id は種類と名前から決める（2台で別々に押しても同じ列になる）。
function _hashKey(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}
function _unifyPlan() {
  const groups = new Map();
  _views.forEach(view => (view.columns || []).forEach(col => {
    if (!col || col.shared || !col.type) return;
    const label = String(col.label || '').trim() || (TYPE_DEFS.find(d => d.type === col.type) || {}).label || '列';
    const key = col.type + '\u0001' + label;
    if (!groups.has(key)) groups.set(key, { key, type: col.type, label, items: [] });
    groups.get(key).items.push({ view, col });
  }));
  const byId = _cvVideoById(window.videos || []);
  const plans = [];
  groups.forEach(g => {
    const existing = _shared.cols.find(d => d.type === g.type && String(d.label || '').trim() === g.label);
    const id = existing ? existing.id : ('gc_m' + _hashKey(g.key));
    if (_isDeleted(id)) return;   // 完全に削除した列は作り直さない（古い端末の列はそのまま残す）
    const vals = new Map(); // vid -> value
    let conflicts = 0, missing = 0;
    const merge = (vid, val) => {
      if (!vals.has(vid)) { vals.set(vid, JSON.parse(JSON.stringify(val))); return; }
      const cur = vals.get(vid);
      if (g.type === 'checkbox') { if (!cur && val) vals.set(vid, true); return; }
      if (g.type === 'multiselect' || g.type === 'tracker') {
        const out = Array.isArray(cur) ? [...cur] : [];
        (Array.isArray(val) ? val : []).forEach(x => { if (!out.includes(x)) out.push(x); });
        vals.set(vid, out); return;
      }
      if (JSON.stringify(cur) !== JSON.stringify(val)) conflicts++;
    };
    // 既に共有列に入っている値が先
    byId.forEach((v, vid) => { const cv = v.cf && v.cf[id]; if (!_isBlankVal(cv, g.type)) merge(vid, cv); });
    g.items.forEach(({ view, col }) => Object.entries(view.rowData || {}).forEach(([vid, rd]) => {
      if (!rd || typeof rd !== 'object') return;
      const val = rd[col.id];
      if (_isBlankVal(val, g.type)) return;
      if (!byId.has(vid)) { missing++; return; }
      merge(vid, val);
    }));
    const options = [...((existing && existing.options) || [])];
    g.items.forEach(({ col }) => (col.options || []).forEach(o => { if (!options.includes(o)) options.push(o); }));
    const lists = [...new Set(g.items.map(it => it.view.label || it.view.id))];
    plans.push({ ...g, id, existing: !!existing, vals, conflicts, missing, options, lists });
  });
  return plans;
}
window._cvUnifyPlan = () => _unifyPlan().map(p => ({ label: p.label, type: p.type, id: p.id, lists: p.lists,
  values: p.vals.size, conflicts: p.conflicts, missing: p.missing, cols: p.items.length }));
// 読み込み直後に1回だけ（firebase.js の loadUserSettings の最後から）。前の版で作った
// 「リストだけの列」を全部カスタム列にまとめる（v52.887・オーナー決定: 値は入れていないので全部まとめてよい）。
// 元の値・元の列は各リストに残す。id は種類と名前から決まるので、2台で走っても同じ列になる。
window._cvAutoUnify = function() {
  try {
    // 前の端末で「完全に削除」したあと、値を消す前に閉じられていた分をここで消す
    const pv = _purgeDeletedValues();
    if (pv) console.log('[cvDelete] 削除した列の値を動画から消しました:', pv);
    const n = window._cvUnifyAllCols(true, true);
    if (n) console.log('[cvUnify] リストだけの列をカスタム列にまとめました:', n);
    return n;
  } catch (e) { console.error('[cvUnify] まとめに失敗（何も変えていません）', e); return 0; }
};
window._cvUnifyAllCols = function(skipConfirm, quiet) {
  const plans = _unifyPlan();
  if (!plans.length) return 0;
  const tl = t => (TYPE_DEFS.find(d => d.type === t) || {}).label || t;
  const lines = plans.map(p => `・${p.label}（${tl(p.type)}）… ${p.lists.length}個のリストから → 1列 / 値 ${p.vals.size}本` +
    (p.conflicts ? ` / 食い違い ${p.conflicts}本は先のリストの値` : '') + (p.existing ? ' / 同じ名前の共有列へ' : ''));
  if (!skipConfirm && !confirm(`次の列を共有列にまとめます。\n\n${lines.join('\n')}\n\n元の値は各リストに残します（消しません）。`)) return 0;
  const byId = _cvVideoById(window.videos || []);
  let wroteVideos = 0;
  plans.forEach(p => {
    let def = _shDef(p.id);
    if (!def) {
      const first = p.items[0].col;
      def = { id: p.id, ..._defSnap(first), label: p.label };
      _shared.cols.push(def);
    }
    if (p.type === 'select' || p.type === 'multiselect') def.options = p.options;
    p.vals.forEach((val, vid) => {
      const v = byId.get(vid); if (!v) return;
      if (!v.cf || typeof v.cf !== 'object') v.cf = {};
      if (JSON.stringify(v.cf[p.id]) === JSON.stringify(val)) return;
      v.cf[p.id] = val; wroteVideos++;
    });
    p.items.forEach(({ view, col }) => {
      const idx = view.columns.indexOf(col);
      if (idx < 0) return;
      view.sharedFrom = Array.isArray(view.sharedFrom) ? view.sharedFrom : [];
      view.sharedFrom.push({ col: JSON.parse(JSON.stringify(col)), to: p.id, at: Date.now() });
      const already = view.columns.some(c => c !== col && c.id === p.id);
      if (already) {
        view.columns.splice(idx, 1);
        if (Array.isArray(view.unifiedOrder)) view.unifiedOrder = view.unifiedOrder.filter(x => x !== col.id);
      } else {
        view.columns.splice(idx, 1, _mkRef({ id: p.id, width: col.width, hidden: col.hidden }));
        if (Array.isArray(view.unifiedOrder)) view.unifiedOrder = view.unifiedOrder.map(x => x === col.id ? p.id : x);
      }
      clearFilter(view.id, col.id);
      if (_cvSortColId === col.id) _cvSortColId = p.id;
    });
  });
  _save();
  if (wroteVideos) window.debounceSave?.();
  window.cvCloseAddColModal?.();
  if (!quiet && typeof window.toast === 'function') window.toast(`${plans.length}個のカスタム列にまとめました`);
  const cur = _activeTableView(); if (cur) _renderTable(cur);
  return plans.length;
};

// リストの列を共有列にする。
//   値: rowData の空でない値を、その動画の v.cf[新id] に写す（v.cf に既に値があれば触らない）。
//   元: 列の定義は view.sharedFrom に、値は rowData にそのまま残す（消さない＝戻せる）。
// 空とみなす値（列を足したときの初期値）。数値列の 0 は意味のある値なので残す。
const _isBlankVal = (x, type) => x == null || x === '' || x === false || (x === 0 && type !== 'number') || (Array.isArray(x) && !x.length);
window._cvShareCol = function(viewId, colId) {
  const view = _views.find(v => v.id === viewId);
  if (!view) return;
  const idx = (view.columns || []).findIndex(c => c.id === colId);
  const col = view.columns[idx];
  if (!col || col.shared) return;
  if (!confirm(`列「${col.label}」を共有列にしますか？\n\n・マスターや他のリストでも「＋ 列を追加」から使えるようになります\n・値は動画ごとに1つになり、どこで直しても全部に反映されます\n・このリストで入力済みの値はそのまま引き継ぎます`)) return;
  const byId = _cvVideoById(window.videos || []);
  const newId = _newSharedId();
  let moved = 0;
  Object.entries(view.rowData || {}).forEach(([vid, rd]) => {
    if (!rd || typeof rd !== 'object') return;
    const val = rd[col.id];
    if (_isBlankVal(val, col.type)) return;
    const v = byId.get(vid);
    if (!v) return;          // 動画が無い行は rowData に残るだけ
    if (!v.cf || typeof v.cf !== 'object') v.cf = {};
    if (v.cf[newId] !== undefined) return;
    v.cf[newId] = JSON.parse(JSON.stringify(val));
    moved++;
  });
  _shared.cols.push({ id: newId, ..._defSnap(col) });
  view.sharedFrom = Array.isArray(view.sharedFrom) ? view.sharedFrom : [];
  view.sharedFrom.push({ col: JSON.parse(JSON.stringify(col)), to: newId, at: Date.now() });
  view.columns.splice(idx, 1, _mkRef({ id: newId, width: col.width, hidden: col.hidden }));
  if (Array.isArray(view.unifiedOrder)) view.unifiedOrder = view.unifiedOrder.map(x => x === col.id ? newId : x);
  clearFilter(view.id, col.id);
  if (_cvSortColId === col.id) _cvSortColId = newId;
  _save();
  if (moved) window.debounceSave?.();
  if (typeof window.toast === 'function') window.toast(`🔗 共有列にしました（${moved}本の値を引き継ぎ）`);
  _renderTable(view);
};

function showColConfig(type) {
  const colConfig = document.getElementById('cv-col-config');
  if (colConfig) colConfig.style.display = 'block';
  const extra = document.getElementById('cv-extra-config');
  if (!extra) return;
  extra.innerHTML = '';
  if (type === 'select' || type === 'multiselect') {
    extra.innerHTML = `
      <div class="cv-modal-section">
        <div class="cv-modal-label">選択肢</div>
        <div class="cv-options-list" id="cv-options-list"></div>
        <button class="cv-add-option-btn" onclick="window._cvAddOptionRow()">＋ 選択肢を追加</button>
      </div>`;
    _newColOptions = ['A', 'B', 'C'];
    _renderOptionsList();
  } else if (type === 'tracker') {
    const _stepBtnS = 'width:28px;height:28px;border-radius:6px;border:1.5px solid var(--border);background:var(--surface2);color:var(--text);font-size:16px;cursor:pointer;font-family:inherit;line-height:1';
    extra.innerHTML = `
      <div class="cv-modal-section">
        <div class="cv-modal-label">過去◯日</div>
        <div style="display:flex;align-items:center;gap:8px;margin-top:4px">
          <button type="button" id="cv-past-dec" style="${_stepBtnS}">−</button>
          <span id="cv-past-days-val" style="font-size:16px;font-weight:700;color:var(--text);min-width:32px;text-align:center">3</span>
          <button type="button" id="cv-past-inc" style="${_stepBtnS}">＋</button>
        </div>
      </div>
      <div class="cv-modal-section" style="margin-top:10px">
        <div class="cv-modal-label">未来◯日</div>
        <div style="display:flex;align-items:center;gap:8px;margin-top:4px">
          <button type="button" id="cv-future-dec" style="${_stepBtnS}">−</button>
          <span id="cv-future-days-val" style="font-size:16px;font-weight:700;color:var(--text);min-width:32px;text-align:center">1</span>
          <button type="button" id="cv-future-inc" style="${_stepBtnS}">＋</button>
        </div>
      </div>`;
    _newColPastDays = 3; _newColFutureDays = 1;
    document.getElementById('cv-past-dec').addEventListener('click', () => {
      if (_newColPastDays > 0) { _newColPastDays--; document.getElementById('cv-past-days-val').textContent = _newColPastDays; }
    });
    document.getElementById('cv-past-inc').addEventListener('click', () => {
      if (_newColPastDays < 7) { _newColPastDays++; document.getElementById('cv-past-days-val').textContent = _newColPastDays; }
    });
    document.getElementById('cv-future-dec').addEventListener('click', () => {
      if (_newColFutureDays > 0) { _newColFutureDays--; document.getElementById('cv-future-days-val').textContent = _newColFutureDays; }
    });
    document.getElementById('cv-future-inc').addEventListener('click', () => {
      if (_newColFutureDays < 7) { _newColFutureDays++; document.getElementById('cv-future-days-val').textContent = _newColFutureDays; }
    });
  } else if (type === 'number') {
    extra.innerHTML = `
      <div class="cv-modal-section">
        <div class="cv-modal-label">単位</div>
        <input type="text" class="cv-modal-input" id="cv-new-col-unit" placeholder="例: 回、分、kg">
      </div>`;
  }
}

function _renderOptionsList() {
  const list = document.getElementById('cv-options-list');
  if (!list) return;
  list.innerHTML = '';
  _newColOptions.forEach((opt, idx) => {
    const row = document.createElement('div');
    row.className = 'cv-option-row';
    const inp = document.createElement('input');
    inp.type = 'text'; inp.value = opt;
    inp.addEventListener('change', () => { _newColOptions[idx] = inp.value; });
    const del = document.createElement('button');
    del.className = 'cv-option-del'; del.textContent = '✕';
    del.addEventListener('click', () => { _newColOptions.splice(idx, 1); _renderOptionsList(); });
    row.appendChild(inp); row.appendChild(del); list.appendChild(row);
  });
}

window._cvAddOptionRow = function() {
  _newColOptions.push('');
  _renderOptionsList();
  const inputs = document.querySelectorAll('#cv-options-list input');
  if (inputs.length) inputs[inputs.length-1].focus();
};

window.cvCloseAddColModal = function() {
  const modal = document.getElementById('cv-add-col-modal');
  if (modal) {
    modal.style.display = 'none';
    const h2 = modal.querySelector('h2');
    const btn = modal.querySelector('.cv-btn-primary');
    if (h2) h2.textContent = 'カスタム列を作る';
    if (btn) btn.textContent = '作る';
  }
  _selectedType = null;
};

window.cvConfirmAddCol = function() {
  if (!_selectedType) { alert('型を選択してください'); return; }
  const labelEl = document.getElementById('cv-new-col-label');
  const label = (labelEl ? labelEl.value.trim() : '') || TYPE_DEFS.find(d => d.type === _selectedType)?.label || '新しい列';

  // ── 追加モード ──
  const view = _findView(_addColTargetViewId);
  if (!view) return;
  // 新しい列は必ず共有列（v52.887: リストだけの列は作らない＝値は動画ごとに1つ）
  {
    const def = { id: _newSharedId(), type: _selectedType, label };
    if (_selectedType === 'select' || _selectedType === 'multiselect') {
      def.options = _newColOptions.filter(o => o.trim() !== '');
    } else if (_selectedType === 'tracker') {
      def.pastDays = _newColPastDays; def.futureDays = _newColFutureDays;
    } else if (_selectedType === 'number') {
      const unitEl = document.getElementById('cv-new-col-unit');
      def.unit = unitEl ? unitEl.value.trim() : '';
    }
    _shared.cols.push(def);
    view.columns.push(_mkRef({ id: def.id }));   // 今の表にはチェック済みで出す。ほかの表は列設定に並ぶだけ
    _save();
    window.cvCloseAddColModal();
    _renderTable(view);
    _cvRedrawColMenu();
    if (typeof window.toast === 'function') window.toast(`カスタム列「${label}」を作りました。ほかのリストでも列設定から出せます`);
    return;
  }
};

// ── フィルターシステム ──
function getFilter(viewId, colId) { return (filterState[viewId] || {})[colId] || null; }
function setFilter(viewId, colId, data) {
  if (!filterState[viewId]) filterState[viewId] = {};
  filterState[viewId][colId] = data;
}
function clearFilter(viewId, colId) { if (filterState[viewId]) delete filterState[viewId][colId]; }
function hasActiveFilter(viewId, colId) { const f = getFilter(viewId, colId); return !!(f && f.active); }

function _applyCustomFilters(view) {
  const tbody = document.getElementById('orgList');
  if (!tbody) return;
  const fs = filterState[view.id] || {};
  tbody.querySelectorAll('tr.org-tr').forEach(tr => {
    const vid = tr.id.replace('org-row-', '');
    if (!vid) { tr.style.display = ''; return; }
    let show = true;
    for (const col of _liveCols(view)) {
      const f = fs[col.id];
      if (!f || !f.active) continue;
      if (!passesFilter(col, f, _cellVal(view, vid, col))) { show = false; break; }
    }
    tr.style.display = show ? '' : 'none';
  });
  view.columns.forEach(col => {
    const th = document.querySelector(`.cv-custom-th[data-col-id="${col.id}"]`);
    if (!th) return;
    const fb = th.querySelector('.cv-th-filter-btn');
    if (fb) fb.classList.toggle('active', hasActiveFilter(view.id, col.id));
  });
}

function passesFilter(col, f, value) {
  switch(col.type) {
    case 'checkbox':
      if (!f.active || f.value === 'all') return true;
      return f.value === 'on' ? value === true : value !== true;
    case 'select': {
      if (!f.active || !f.values || f.values.size === 0) return true;
      const v = (value == null || value === '') ? '__empty__' : value;
      return f.values.has(v);
    }
    case 'multiselect': {
      if (!f.active || !f.values || f.values.size === 0) return true;
      const arr = Array.isArray(value) ? value : [];
      if (arr.length === 0) return f.values.has('__empty__');
      return arr.some(v => f.values.has(v));
    }
    case 'text':
      if (!f.active || !f.text) return true;
      return (value || '').toLowerCase().includes(f.text.toLowerCase());
    case 'number':
    case 'counter': {
      if (!f.active || f.val === '' || f.val == null) return true;
      const n = Number(value);
      if (isNaN(n)) return false;
      if (f.op === '=')     return n === Number(f.val);
      if (f.op === '>=')    return n >= Number(f.val);
      if (f.op === '<=')    return n <= Number(f.val);
      if (f.op === 'range') return n >= Number(f.val) && n <= Number(f.val2);
      return true;
    }
    case 'stars':
      if (!f.active || f.minStars == null) return true;
      return (Number(value) || 0) >= f.minStars;
    case 'progress': {
      if (!f.active || f.val === '' || f.val == null) return true;
      const pct = Number(value) || 0;
      if (f.op === '>=')    return pct >= Number(f.val);
      if (f.op === '<=')    return pct <= Number(f.val);
      if (f.op === 'range') return pct >= Number(f.val) && pct <= Number(f.val2);
      return true;
    }
    case 'tracker': {
      if (!f.active || f.value === 'all') return true;
      const dates = Array.isArray(value) ? value : [];
      return f.value === 'done' ? dates.length > 0 : dates.length === 0;
    }
    default: return true;
  }
}

function openFilterPopup(btn, view, col) {
  closeFilterPopup(); closePopup(); closeThDropdown();
  const popup = document.getElementById('cv-filter-popup');
  if (!popup) return;
  popup.innerHTML = '';
  _filterCtx = { view, col, btn };
  const title = document.createElement('div');
  title.className = 'cv-popup-title'; title.textContent = 'フィルター: ' + col.label;
  popup.appendChild(title);
  const f = getFilter(view.id, col.id) || {};
  switch(col.type) {
    case 'checkbox':    buildChkFilterUI(popup, view, col, f);       break;
    case 'select':      buildSelFilterUI(popup, view, col, f);        break;
    case 'multiselect': buildSelFilterUI(popup, view, col, f);        break;
    case 'text':        buildTextFilterUI(popup, view, col, f);       break;
    case 'number':      buildNumFilterUI(popup, view, col, f);        break;
    case 'stars':       buildStarsFilterUI(popup, view, col, f);      break;
    case 'progress':    buildProgressFilterUI(popup, view, col, f);   break;
    case 'tracker':     buildTrackerFilterUI(popup, view, col, f);    break;
  }
  const sep = document.createElement('div');
  sep.style.cssText = 'margin-top:6px;padding-top:6px;border-top:1px solid var(--border)';
  const clearBtn = document.createElement('button');
  clearBtn.className = 'cv-filter-clear-btn'; clearBtn.textContent = 'フィルターをクリア';
  clearBtn.addEventListener('click', e => {
    e.stopPropagation();
    clearFilter(view.id, col.id); _applyCustomFilters(view); closeFilterPopup();
  });
  sep.appendChild(clearBtn); popup.appendChild(sep);
  popup.style.display = 'block';
  _positionFilterPopup(btn);
}

function _positionFilterPopup(anchor) {
  const popup = document.getElementById('cv-filter-popup');
  if (!popup) return;
  const rect = anchor.getBoundingClientRect();
  const winH = window.innerHeight, winW = window.innerWidth;
  const popH = popup.offsetHeight || 200, popW = popup.offsetWidth || 200;
  let top = rect.bottom + 4;
  if (top + popH > winH - 8) top = rect.top - popH - 4;
  if (top < 8) top = 8;
  let left = rect.left;
  if (left + popW > winW - 8) left = winW - popW - 8;
  if (left < 8) left = 8;
  popup.style.top = top + 'px'; popup.style.left = left + 'px';
}

function closeFilterPopup() {
  const fp = document.getElementById('cv-filter-popup');
  if (fp) fp.style.display = 'none';
  _filterCtx = null;
}

function buildChkFilterUI(popup, view, col, f) {
  const cur = f.value || 'all';
  [{v:'all',l:'すべて'},{v:'on',l:'チェックあり ✓'},{v:'off',l:'チェックなし'}].forEach(opt => {
    const label = document.createElement('label');
    label.className = 'cv-filter-row';
    const radio = document.createElement('input');
    radio.type = 'radio'; radio.name = 'cv-fp-chk'; radio.value = opt.v;
    radio.className = 'cv-filter-chk'; radio.checked = cur === opt.v;
    radio.addEventListener('change', () => {
      setFilter(view.id, col.id, { active: opt.v !== 'all', value: opt.v });
      _applyCustomFilters(view);
    });
    label.appendChild(radio); label.appendChild(document.createTextNode(' ' + opt.l));
    popup.appendChild(label);
  });
}

function buildTrackerFilterUI(popup, view, col, f) {
  const cur = f.value || 'all';
  [{v:'all',l:'すべて'},{v:'done',l:'完了あり'},{v:'none',l:'完了なし'}].forEach(opt => {
    const label = document.createElement('label');
    label.className = 'cv-filter-row';
    const radio = document.createElement('input');
    radio.type = 'radio'; radio.name = 'cv-fp-trk'; radio.value = opt.v;
    radio.className = 'cv-filter-chk'; radio.checked = cur === opt.v;
    radio.addEventListener('change', () => {
      setFilter(view.id, col.id, { active: opt.v !== 'all', value: opt.v });
      _applyCustomFilters(view);
    });
    label.appendChild(radio); label.appendChild(document.createTextNode(' ' + opt.l));
    popup.appendChild(label);
  });
}

function buildSelFilterUI(popup, view, col, f) {
  const allOpts = [...(col.options || []), '__empty__'];
  const curSel = (f.active && f.values) ? f.values : new Set(allOpts);
  const masterLabel = document.createElement('label');
  masterLabel.className = 'cv-filter-row';
  const masterChk = document.createElement('input');
  masterChk.type = 'checkbox'; masterChk.className = 'cv-filter-chk';
  masterChk.checked = curSel.size >= allOpts.length;
  masterLabel.appendChild(masterChk); masterLabel.appendChild(document.createTextNode(' すべて'));
  popup.appendChild(masterLabel);
  const divider = document.createElement('div');
  divider.style.cssText = 'height:1px;background:var(--border);margin:3px 0'; popup.appendChild(divider);
  const rows = [];
  allOpts.forEach(opt => {
    const isEmpty = opt === '__empty__';
    const label = document.createElement('label');
    label.className = 'cv-filter-row';
    const chk = document.createElement('input');
    chk.type = 'checkbox'; chk.className = 'cv-filter-chk'; chk.checked = curSel.has(opt);
    const span = document.createElement('span');
    if (!isEmpty) {
      const c = getOptionColor(col.options || [], opt);
      span.style.cssText = `display:inline-flex;align-items:center;padding:2px 8px;border-radius:10px;font-size:11px;background:${c.bg};color:${c.text}`;
      span.textContent = opt;
    } else {
      span.style.color = 'var(--text3)'; span.textContent = '(未設定)';
    }
    label.appendChild(chk); label.appendChild(span);
    popup.appendChild(label); rows.push({ chk, opt });
    chk.addEventListener('change', () => updateSel());
  });
  masterChk.addEventListener('change', () => { rows.forEach(r => { r.chk.checked = masterChk.checked; }); updateSel(); });
  function updateSel() {
    const vals = new Set(rows.filter(r => r.chk.checked).map(r => r.opt));
    masterChk.checked = vals.size >= allOpts.length;
    setFilter(view.id, col.id, { active: vals.size < allOpts.length, values: vals });
    _applyCustomFilters(view);
  }
}

function buildTextFilterUI(popup, view, col, f) {
  const input = document.createElement('input');
  input.type = 'text'; input.className = 'cv-filter-input';
  input.placeholder = 'キーワードで検索...'; input.value = f.text || '';
  input.addEventListener('input', () => {
    setFilter(view.id, col.id, { active: input.value.length > 0, text: input.value });
    _applyCustomFilters(view);
  });
  popup.appendChild(input);
  setTimeout(() => input.focus(), 50);
}

function buildNumFilterUI(popup, view, col, f) {
  const curOp = f.op || '>=', curVal = f.val ?? '', curVal2 = f.val2 ?? '';
  const opRow = document.createElement('div');
  opRow.className = 'cv-filter-number-row';
  const opSel = document.createElement('select');
  opSel.className = 'cv-filter-op-select';
  [{v:'>=',l:'以上 (≥)'},{v:'<=',l:'以下 (≤)'},{v:'=',l:'等しい (=)'},{v:'range',l:'範囲'}].forEach(o => {
    const opt = document.createElement('option');
    opt.value = o.v; opt.textContent = o.l; opt.selected = curOp === o.v;
    opSel.appendChild(opt);
  });
  const valInput = document.createElement('input');
  valInput.type = 'number'; valInput.className = 'cv-filter-num-input';
  valInput.value = curVal; valInput.placeholder = '値';
  opRow.appendChild(opSel); opRow.appendChild(valInput);
  if (col.unit) { const u = document.createElement('span'); u.style.cssText = 'color:var(--text3);font-size:11px;white-space:nowrap'; u.textContent = col.unit; opRow.appendChild(u); }
  popup.appendChild(opRow);
  const rangeRow = document.createElement('div');
  rangeRow.className = 'cv-filter-number-row';
  rangeRow.style.display = curOp === 'range' ? 'flex' : 'none';
  const toLabel = document.createElement('span'); toLabel.style.cssText = 'color:var(--text3);font-size:11px;flex-shrink:0'; toLabel.textContent = '〜';
  const val2Input = document.createElement('input'); val2Input.type = 'number'; val2Input.className = 'cv-filter-num-input'; val2Input.value = curVal2; val2Input.placeholder = '上限';
  rangeRow.appendChild(toLabel); rangeRow.appendChild(val2Input);
  if (col.unit) { const u2 = document.createElement('span'); u2.style.cssText = 'color:var(--text3);font-size:11px;white-space:nowrap'; u2.textContent = col.unit; rangeRow.appendChild(u2); }
  popup.appendChild(rangeRow);
  function updateNum() {
    const op = opSel.value, val = valInput.value, val2 = val2Input.value;
    rangeRow.style.display = op === 'range' ? 'flex' : 'none';
    setFilter(view.id, col.id, { active: val !== '', op, val, val2 });
    _applyCustomFilters(view);
    if (_filterCtx?.btn) _positionFilterPopup(_filterCtx.btn);
  }
  opSel.addEventListener('change', updateNum);
  valInput.addEventListener('input', updateNum);
  val2Input.addEventListener('input', updateNum);
}

function buildStarsFilterUI(popup, view, col, f) {
  const curMin = f.active ? f.minStars : null;
  [{v:null,l:'すべて',stars:0},{v:1,l:'★1以上',stars:1},{v:2,l:'★2以上',stars:2},{v:3,l:'★3以上',stars:3},{v:4,l:'★4以上',stars:4},{v:5,l:'★5のみ',stars:5}].forEach(opt => {
    const label = document.createElement('label');
    label.className = 'cv-filter-row';
    const radio = document.createElement('input');
    radio.type = 'radio'; radio.name = 'cv-fp-stars'; radio.className = 'cv-filter-chk'; radio.checked = curMin === opt.v;
    const span = document.createElement('span');
    span.innerHTML = (opt.stars > 0 ? `<span style="color:#f0c040;font-size:12px">${'★'.repeat(opt.stars)}</span> ` : '') + opt.l;
    radio.addEventListener('change', () => { setFilter(view.id, col.id, { active: opt.v !== null, minStars: opt.v }); _applyCustomFilters(view); });
    label.appendChild(radio); label.appendChild(span); popup.appendChild(label);
  });
}

function buildProgressFilterUI(popup, view, col, f) {
  const curOp = f.op || '>=', curVal = f.val ?? '', curVal2 = f.val2 ?? '';
  const opRow = document.createElement('div'); opRow.className = 'cv-filter-number-row';
  const opSel = document.createElement('select'); opSel.className = 'cv-filter-op-select';
  [{v:'>=',l:'以上 (≥)'},{v:'<=',l:'以下 (≤)'},{v:'range',l:'範囲'}].forEach(o => {
    const opt = document.createElement('option'); opt.value = o.v; opt.textContent = o.l; opt.selected = curOp === o.v; opSel.appendChild(opt);
  });
  const valInput = document.createElement('input'); valInput.type = 'number'; valInput.className = 'cv-filter-num-input'; valInput.value = curVal; valInput.placeholder = '0〜100'; valInput.min = '0'; valInput.max = '100';
  const pct1 = document.createElement('span'); pct1.style.cssText = 'color:var(--text3);font-size:11px;flex-shrink:0'; pct1.textContent = '%';
  opRow.appendChild(opSel); opRow.appendChild(valInput); opRow.appendChild(pct1); popup.appendChild(opRow);
  const rangeRow = document.createElement('div'); rangeRow.className = 'cv-filter-number-row'; rangeRow.style.display = curOp === 'range' ? 'flex' : 'none';
  const toLabel = document.createElement('span'); toLabel.style.cssText = 'color:var(--text3);font-size:11px;flex-shrink:0'; toLabel.textContent = '〜';
  const val2Input = document.createElement('input'); val2Input.type = 'number'; val2Input.className = 'cv-filter-num-input'; val2Input.value = curVal2; val2Input.placeholder = '100'; val2Input.min = '0'; val2Input.max = '100';
  const pct2 = document.createElement('span'); pct2.style.cssText = 'color:var(--text3);font-size:11px;flex-shrink:0'; pct2.textContent = '%';
  rangeRow.appendChild(toLabel); rangeRow.appendChild(val2Input); rangeRow.appendChild(pct2); popup.appendChild(rangeRow);
  function updatePct() {
    const op = opSel.value, val = valInput.value, val2 = val2Input.value;
    rangeRow.style.display = op === 'range' ? 'flex' : 'none';
    setFilter(view.id, col.id, { active: val !== '', op, val, val2 });
    _applyCustomFilters(view);
    if (_filterCtx?.btn) _positionFilterPopup(_filterCtx.btn);
  }
  opSel.addEventListener('change', updatePct); valInput.addEventListener('input', updatePct); val2Input.addEventListener('input', updatePct);
}

// ── カスタム列ソート ──
function _applyCvSort(view) {
  const tbody = document.getElementById('orgList');
  if (!tbody) return;
  if (_cvSortColId && _cvSortStd !== _stdSortSig()) _cvSortColId = null; // 標準の並べ替えが選ばれた
  // sort indicator sync
  document.querySelectorAll('.cv-custom-th').forEach(th => {
    const ind = th.querySelector('.cv-sort-ind');
    if (!ind) return;
    const cid = th.dataset.colId;
    const on = cid === _cvSortColId;
    ind.textContent = on ? (_cvSortAsc ? '▲' : '▼') : '⇅';
    ind.style.color = on ? 'var(--accent)' : 'var(--text3)';
    ind.style.opacity = on ? '1' : '0.5';
  });
  if (!_cvSortColId) return;
  const col = _liveCols(view).find(c => c.id === _cvSortColId);
  if (!col) return;
  const rows = [...tbody.querySelectorAll('tr.org-tr')];
  rows.sort((a, b) => {
    const va = a.id.replace('org-row-', '');
    const vb = b.id.replace('org-row-', '');
    let av = _cellVal(view, va, col);
    let bv = _cellVal(view, vb, col);
    if (col.type === 'number' || col.type === 'stars' || col.type === 'progress' || col.type === 'counter') {
      av = Number(av) || 0; bv = Number(bv) || 0;
    } else if (col.type === 'checkbox') {
      av = av ? 1 : 0; bv = bv ? 1 : 0;
    } else if (col.type === 'tracker') {
      av = Array.isArray(av) ? av.length : 0; bv = Array.isArray(bv) ? bv.length : 0;
    } else if (col.type === 'multiselect') {
      av = Array.isArray(av) ? av.join(',') : ''; bv = Array.isArray(bv) ? bv.join(',') : '';
    } else {
      av = String(av || '').toLowerCase(); bv = String(bv || '').toLowerCase();
    }
    if (av < bv) return _cvSortAsc ? -1 : 1;
    if (av > bv) return _cvSortAsc ? 1 : -1;
    return 0;
  });
  rows.forEach(r => tbody.appendChild(r));
}

// ── 手で選んだリストに、あとから動画を足す・外す（v53.098・オーナー「既存の固定型リストに個別で動画を追加」）──
// 入口は3つ: A 開いているリストの「＋ 動画」（クイック追加の窓）／B 動画パネルの ⚙ の「リストに追加」／
// C まとめて選択のバーの「リストに追加」。どれも _cvChangeIds の1か所だけを通る。
// 書くのはそのリストの view.videoIds だけ（動画のデータには書かない）。条件で作ったリストは対象外。
// 足すのは未登録の id だけ（重ならない）。外すのは指定した id だけ。空で丸ごと上書きしない。
// 取り消しは「この操作で足した／外した id」だけを逆にする（その後の変更は消さない）。
function _cvStaticViews() { return _views.filter(v => v && !v.isMaster && v.saveMode !== 'dynamic'); }
function _cvRefreshIfOpen(view) {
  if (_curId !== view.id) return;
  if ((view.viewType || 'table') === 'card') {
    const vids = _getViewVideos(view);
    window._cvCardVideoIds = new Set(vids.map(v => v.id));
    window._vpFilteredList = vids.length ? vids : null;
    window.AF?.();
  } else {
    _cvUpdateSearch(view);
  }
}
function _cvChangeIds(viewId, addIds, removeIds) {
  const view = _views.find(v => v.id === viewId);
  if (!view || view.isMaster || view.saveMode === 'dynamic') return { added: [], removed: [] };
  const cur = Array.isArray(view.videoIds) ? view.videoIds.slice() : [];
  const has = new Set(cur);
  const known = new Set((window.videos || []).map(v => v.id));
  const added = [], removed = [];
  (addIds || []).forEach(id => { if (id && !has.has(id) && known.has(id)) { has.add(id); added.push(id); } });
  const rm = new Set((removeIds || []).filter(id => has.has(id) && !added.includes(id)));
  rm.forEach(id => removed.push(id));
  if (!added.length && !removed.length) return { added, removed };
  view.videoIds = cur.filter(id => !rm.has(id)).concat(added);
  if (_editingViewId === viewId) { added.forEach(id => _cvSelectedIds.add(id)); removed.forEach(id => _cvSelectedIds.delete(id)); }
  _save();
  _cvRefreshIfOpen(view);
  _renderViewBar();
  return { added, removed };
}
// 外す・足すの後のトースト（取り消しつき）
function _cvChangeToast(view, r) {
  const name = view ? view.label : '';
  let msg = '';
  if (r.added.length && !r.removed.length) msg = r.added.length === 1 ? `📋「${name}」に追加しました` : `📋「${name}」に${r.added.length}本を追加しました`;
  else if (r.removed.length && !r.added.length) msg = r.removed.length === 1 ? `「${name}」から外しました` : `「${name}」から${r.removed.length}本を外しました`;
  else return;
  const undo = () => _cvChangeIds(view.id, r.removed, r.added);
  if (typeof window.toastUndo === 'function') window.toastUndo(msg, undo); else window.toast?.(msg);
}
window._cvChangeIds = _cvChangeIds;   // 検査用
window.cvListsHaving = function(videoId) { return _cvStaticViews().filter(v => (v.videoIds || []).includes(videoId)).map(v => v.id); };

// ── A: クイック追加（タイトル検索・最近見た） ──
window.cvOpenQuickAdd = function(viewId) {
  const view = _views.find(v => v.id === (viewId || _curId));
  if (!view || view.saveMode === 'dynamic') return;
  _cvQuickAddViewId = view.id;
  const modal = document.getElementById('cv-quick-add-modal');
  if (!modal) return;
  const ttl = document.getElementById('cv-quick-add-title');
  if (ttl) ttl.textContent = `「${view.label}」に動画を追加`;
  const q = document.getElementById('cv-quick-add-q');
  if (q) { q.value = ''; q.oninput = () => _renderQuickAddList(q.value); }
  _renderQuickAddList('');
  modal.style.display = 'flex';
  setTimeout(() => q?.focus(), 80);
};
window._cvQuickAddCurrent = function() { if (_curId) window.cvOpenQuickAdd(_curId); };

function _renderQuickAddList(query) {
  const list = document.getElementById('cv-quick-add-list');
  if (!list) return;
  const view = _views.find(v => v.id === _cvQuickAddViewId);
  if (!view) return;
  const all = (window.videos || []).filter(v => !v.archived);
  const nz = window._normTag || (s => String(s || '').toLowerCase());
  let candidates;
  const qq = query.trim();
  if (qq) {
    // 全角/半角・カタカナ/ひらがな・長音などの揺れは検索と同じ正規化で吸収する
    const words = qq.split(/\s+/).map(nz).filter(Boolean);
    candidates = all.filter(v => { const s = nz((v.title || '') + ' ' + (v.ch || v.channel || '') + ' ' + (v.pl || '')); return words.every(w => s.includes(w)); }).slice(0, 60);
  } else {
    candidates = all.filter(v => v.lastPlayed).sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0)).slice(0, 15);
  }
  list.innerHTML = '';
  if (!candidates.length) {
    const empty = document.createElement('div');
    empty.style.cssText = 'color:var(--text3);font-size:12px;padding:16px 0;text-align:center';
    empty.textContent = '該当なし';
    list.appendChild(empty); return;
  }
  if (!qq) {
    const hdr = document.createElement('div');
    hdr.style.cssText = 'font-size:10px;font-weight:700;color:var(--text3);margin-bottom:6px;text-transform:uppercase;letter-spacing:.4px';
    hdr.textContent = '最近見た動画';
    list.appendChild(hdr);
  }
  candidates.forEach(v => {
    const row = document.createElement('div');
    row.className = 'cv-qa-row';
    row.dataset.vid = v.id;
    row.style.cssText = 'display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--border)';
    const info = document.createElement('div'); info.style.cssText = 'flex:1;min-width:0';
    const title = document.createElement('div');
    title.style.cssText = 'font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
    title.textContent = v.title || '(無題)';
    const ch = document.createElement('div');
    ch.style.cssText = 'font-size:10px;color:var(--text3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
    ch.textContent = v.ch || v.channel || '';
    info.appendChild(title); info.appendChild(ch);
    const btn2 = document.createElement('button');
    btn2.className = 'cv-qa-btn';
    const sync = () => {
      const isIn = (view.videoIds || []).includes(v.id);
      btn2.textContent = isIn ? '✓' : '＋';
      btn2.title = isIn ? 'リストから外す' : 'リストに追加';
      btn2.style.cssText = `width:28px;height:28px;border-radius:50%;font-size:13px;font-weight:700;cursor:pointer;flex-shrink:0;border:1.5px solid ${isIn?'var(--accent)':'var(--border)'};background:${isIn?'var(--accent)':'var(--surface2)'};color:${isIn?'#fff':'var(--text)'}`;
    };
    sync();
    btn2.addEventListener('click', () => {
      const isIn = (view.videoIds || []).includes(v.id);
      const r = isIn ? _cvChangeIds(view.id, [], [v.id]) : _cvChangeIds(view.id, [v.id], []);
      if (r.removed.length) _cvChangeToast(view, r);   // 外したときだけ取り消しを出す（足すのは ✓ で見える）
      sync();
    });
    row.appendChild(info); row.appendChild(btn2); list.appendChild(row);
  });
}

window.cvCloseQuickAdd = function() {
  const modal = document.getElementById('cv-quick-add-modal');
  if (modal) modal.style.display = 'none';
  _cvQuickAddViewId = null;
  // リストの窓の「編集」から開いたときは、窓の本数を数え直す
  const ov = document.getElementById('cv-picker-overlay');
  if (ov && ov.style.display !== 'none' && ov.innerHTML) ov.innerHTML = _buildPickerHTML();
};

// ── B・C: 動画（1本／選んだ何本か）をリストに入れる（v53.149・オーナー「すでにあるやんそれつかえよ」）──
// 窓は今までのリストの窓（_buildPickerHTML）そのもの。手で選んだリストだけを並べ、押すと開く代わりに入れる。
// 1本（B）: 押すたびに入れる／外す（✓ が入っている印）。何本か（C）: 足すだけ（外さない）。窓は閉じずに続けて押せる。
function _cvAddToggle(viewId) {
  const ids = _cvAddIds || [];
  const view = _views.find(v => v.id === viewId);
  if (!view || !ids.length) return;
  const set = new Set(view.videoIds || []);
  let r;
  if (ids.length === 1 && set.has(ids[0])) r = _cvChangeIds(view.id, [], ids);
  else r = _cvChangeIds(view.id, ids, []);
  if (ids.length > 1 && !r.added.length) { window.toast?.(`「${view.label}」には全部入っています`); return; }
  _cvChangeToast(view, r);
  const ov = document.getElementById('cv-picker-overlay');
  if (ov && ov.style.display !== 'none') ov.innerHTML = _buildPickerHTML();
}
window.cvPickListFor = function(ids) {
  const known = new Set((window.videos || []).map(v => v.id));   // ライブラリにある動画だけ（数と ✓ を正しく出す）
  ids = [...new Set((ids || []).filter(x => x && known.has(x)))];
  if (!ids.length) { window.toast?.('動画を選択してください'); return; }
  _cvPickFn = null; _cvPickOpt = null;
  _cvPickerEditMode = false;
  window.cvOpenViewPicker();          // 今までのリストの窓を開く（中身は _cvAddIds を見て組む）
  _cvAddIds = ids;
  const ov = document.getElementById('cv-picker-overlay');
  // マインドマップ・マップの上の動画パネル（z-index 10000）から開いても隠れないよう、この間だけ上に出す
  if (ov) { ov.style.zIndex = '10010'; ov.innerHTML = _buildPickerHTML(); }
};
// C: まとめて選択のバーから（いま選んでいる動画）
window.cvPickListForSel = function() { window.cvPickListFor([...(window.selIds || new Set())]); };

// ── 新規ビューフロー ──
window._cvSelViewType = function(type) {
  _selectedViewType = type;
  const cardLbl = document.getElementById('cv-type-card-lbl');
  const tblLbl = document.getElementById('cv-type-table-lbl');
  if (!cardLbl || !tblLbl) return;
  cardLbl.style.borderColor = type === 'card' ? 'var(--accent)' : 'var(--border)';
  cardLbl.style.background = type === 'card' ? 'rgba(0,120,255,.08)' : '';
  tblLbl.style.borderColor = type === 'table' ? 'var(--accent)' : 'var(--border)';
  tblLbl.style.background = type === 'table' ? 'rgba(0,120,255,.08)' : '';
};

window._cvSelSelectionMode = function(mode) {
  _selectedSelectionMode = mode;
  const manualLbl = document.getElementById('cv-sel-manual-lbl');
  const condLbl = document.getElementById('cv-sel-condition-lbl');
  if (!manualLbl || !condLbl) return;
  manualLbl.style.borderColor = mode === 'manual' ? 'var(--accent)' : 'var(--border)';
  manualLbl.style.background = mode === 'manual' ? 'rgba(0,120,255,.08)' : '';
  condLbl.style.borderColor = mode === 'condition' ? 'var(--accent)' : 'var(--border)';
  condLbl.style.background = mode === 'condition' ? 'rgba(0,120,255,.08)' : '';
};

// 「リストに追加」の窓から新しいリストを作るとき（v53.150・オーナー「新しいビューを新規に作成して、そこに追加」）:
// 今までの「新しいビューを作成」の窓（名前 → テンプレート）をそのまま使い、動画の追加方法は聞かずに選んだ動画を入れる。
// 作ったらリストは開かず、追加の窓に戻る（✓ が付いた新しいリストが並ぶ）。
let _cvNewForAdd = null;
function _cvNewAddMode(on) {
  const modal = document.getElementById('cv-new-modal');
  const pickBlock = document.getElementById('cv-sel-manual-lbl')?.parentElement?.parentElement;
  if (pickBlock) pickBlock.style.display = on ? 'none' : '';
  if (modal) modal.style.zIndex = on ? '10020' : '10000';   // '' にすると index.html の z-index:10000 まで消え、ほかの画面の下に隠れる（v53.176 で発見）   // 追加の窓（10010）の上に出す
}
window._cvAddNewList = function() {
  const ids = (_cvAddIds || []).slice();
  if (!ids.length) return;
  window.cvOpenNewModal();
  _cvNewForAdd = ids;
  _cvNewAddMode(true);
};
// ほかの画面（Picks）が、この同じ窓で名前と「手動で選択／条件で自動選択」を聞くための入口（v53.176・オーナー「Picks上でのリスト作成は、Libraryと同じ方式にして」）。
// 「次へ」で fn(名前, 'static'|'dynamic') を呼んで閉じる。テンプレート（表の列）の段は出さない。ライブラリのリストは作らない・何も書かない。
// opt.noMode: 追加方法を聞かない（選んだものを入れた手動のリストを作るとき）
let _cvNewHook = null;
function _cvNewHookMode(on) {
  const st = document.getElementById('cv-step1')?.firstElementChild;   // 「1 ビュー名・追加方法 ― 2 テンプレート」の帯
  if (st) st.style.display = on ? 'none' : '';
}
window.cvOpenNewModalFor = function(fn, opt) {
  // 窓はライブラリの画面の中に置いてあり、ほかのタブ（Picks）の画面の下に隠れる。body の直下へ移す（位置は fixed なので見た目は同じ）
  const md = document.getElementById('cv-new-modal'); if (md && md.parentElement !== document.body) document.body.appendChild(md);
  window.cvOpenNewModal();
  _cvNewHook = typeof fn === 'function' ? fn : null;
  _cvNewHookMode(!!_cvNewHook);
  if (opt && opt.noMode) _cvNewAddMode(true);
};
window.cvOpenNewModal = function() {
  _cvNewForAdd = null;
  _cvNewHook = null; _cvNewHookMode(false);
  _cvNewAddMode(false);
  document.getElementById('cv-new-name').value = '';
  _selectedTplId = CV_TEMPLATES[0].id;
  _cvSelectedIds = new Set();
  _editingViewId = null;
  _selectedViewType = 'table';
  _selectedSelectionMode = 'manual';
  window._cvSelViewType('table');
  window._cvSelSelectionMode('manual');
  const modal = document.getElementById('cv-new-modal');
  document.getElementById('cv-step1').style.display = '';
  document.getElementById('cv-step3').style.display = 'none';
  modal.style.display = 'flex';
  setTimeout(() => document.getElementById('cv-new-name').focus(), 50);
};

window.cvCloseModal = function() {
  _cvNewForAdd = null;
  _cvNewHook = null; _cvNewHookMode(false);
  _cvNewAddMode(false);
  document.getElementById('cv-new-modal').style.display = 'none';
  const sheet = document.getElementById('cv-src-sheet');
  sheet.classList.remove('vis');
  sheet.style.display = 'none';
  window.uniCloseForCv?.();
};

window.cvGoStep2 = function() {
  const name = document.getElementById('cv-new-name').value.trim();
  if (!name) {
    const inp = document.getElementById('cv-new-name');
    inp.focus(); inp.style.outline = '2px solid var(--red)';
    setTimeout(() => inp.style.outline = '', 1200);
    return;
  }
  if (_cvNewHook) { const h = _cvNewHook, mode = _selectedSelectionMode === 'condition' ? 'dynamic' : 'static'; window.cvCloseModal(); h(name, mode); return; }
  if (_cvNewForAdd) { _goStep3(null, _cvNewForAdd.slice(), 'static'); return; }   // 追加の窓から: 選んだ動画を入れた手動リスト
  _goStep3(null, null, _selectedSelectionMode === 'condition' ? 'dynamic' : 'static');
};

window.cvSrcClose = function() {
  const sheet = document.getElementById('cv-src-sheet');
  sheet.classList.remove('vis');
  setTimeout(() => { sheet.style.display = 'none'; document.getElementById('cv-new-modal').style.display = 'flex'; }, 200);
};

window.cvSrcPickLib = function() {
  const sheet = document.getElementById('cv-src-sheet');
  sheet.classList.remove('vis');
  setTimeout(() => { sheet.style.display = 'none'; }, 200);
  _cvSelectedIds = new Set();
  window.uniOpenForCv('__new__');
};

// Unified Filter からのフック
window._cvGetAddedIds = function(viewId) { return _cvSelectedIds; };
window._cvVideoClick = function(videoId) {
  if (_cvSelectedIds.has(videoId)) _cvSelectedIds.delete(videoId);
  else _cvSelectedIds.add(videoId);
  if (_editingViewId) {
    const view = _views.find(v => v.id === _editingViewId);
    if (view) { view.videoIds = [..._cvSelectedIds]; _save(); _cvUpdateSearch(view); _renderViewBar(); }
  }
};
// 一括追加用: IDをまとめてセットし、保存・再描画を1回だけ実行（_cvVideoClick N回ループによる O(n²) 問題の解消）
window._cvBulkAdd = function(ids) {
  ids.forEach(id => _cvSelectedIds.add(id));
  if (_editingViewId) {
    const view = _views.find(v => v.id === _editingViewId);
    if (view) { view.videoIds = [..._cvSelectedIds]; _save(); _cvUpdateSearch(view); _renderViewBar(); }
  }
};
window._cvApply = function() {
  if (_editingViewId) {
    // 先に編集画面を閉じて、開く前の絞り込みに戻してから保存・表示する（v52.817）。
    // 逆順だと、保存後の表示切替（_renderTable→_showView）が編集中の一時的な絞り込みを
    // 「そのリストの絞り込み」として記憶してしまい、閉じた後もライブラリに残っていた。
    const viewId = _editingViewId;
    _editingViewId = null;
    window.uniCloseForCv?.();
    const view = _views.find(v => v.id === viewId);
    if (view) { view.saveMode = 'static'; view.videoIds = [..._cvSelectedIds]; view.filterConditions = null; _save(); _renderTable(view); _renderViewBar(); }
  } else {
    window.uniCloseForCv?.();
    _goStep3(null, [..._cvSelectedIds], 'static');
  }
};
window._cvSaveDynamic = function() {
  const fc = _getCurrentFilterConditions();   // 閉じる前に、編集画面の条件を読み取っておく
  if (_editingViewId) {
    // 先に閉じてから保存・表示する（理由は _cvApply と同じ・v52.817）
    const viewId = _editingViewId;
    _editingViewId = null;
    window.uniCloseForCv?.();
    const view = _views.find(v => v.id === viewId);
    if (view) { view.saveMode = 'dynamic'; view.filterConditions = fc; view.videoIds = null; _save(); _cvDynForce = (_curId === view.id); _renderTable(view); _cvDynForce = false; _renderViewBar(); }
  } else {
    window.uniCloseForCv?.();
    _goStep3(fc, null, 'dynamic');
  }
};

// 「現在の絞り込み」をそのままカスタムビュー(動的条件)として保存する。
// 旧「保存した検索条件」の代替（統合パネルのフッター等から呼ばれる）。
// ウィザードに依存せず、名前を尋ねて動的ビューを直接作成する。
window._cvCreateFromCurrentFilter = function() {
  const fc = _getCurrentFilterConditions();
  const q = window.wkSearchWord ? window.wkSearchWord() : '';   // 検索語は1か所から（js/search-word.js）
  if (!Object.keys(fc).length && !q) {
    window.toast?.('絞り込み条件が設定されていません');
    return;
  }
  window.uniClose?.();                 // 統合パネルを閉じる
  const name = (prompt('カスタムビューの名前を入力してください:') || '').trim();
  if (!name) return;
  const view = {
    id: 'cv_' + Date.now(),
    label: name,
    viewType: (window._libViewMode === 'card') ? 'card' : 'table',
    saveMode: 'dynamic',       // 条件で自動選択（=旧「保存した検索条件」相当）
    videoIds: null,
    filterConditions: fc,
    columns: [],
    rowData: {}
  };
  if (q) view.searchQuery = q; // ワード検索も引き継ぐ
  _views.push(view);
  _cvPendAdd(view.id);
  _save();
  _renderViewBar();
  window._libViewMode = view.viewType;
  window._cvPickerSelect(view.id);     // 作成したビューを開く
  window.toast?.('✅ カスタムビュー「' + name + '」を作成しました');
};

function _getCurrentFilterConditions() {
  const f = window.filters || {};
  // タグは条件の形（tb/cat/pos/tech。新しいタググループはグループID）で書く。読み替えは tag-filter.js。
  // 古い呼び名に入っている分も落とさない（以前は新しい呼び名が空のときだけ古い方を見ていた）。
  const fc = window.tagFilter ? window.tagFilter.toPlain(f, 'lib', 'fc') : {};
  if (f.channel  && f.channel.size)   fc.ch   = [...f.channel];
  if (f.playlist && f.playlist.size)  fc.pl   = [...f.playlist];
  // boolean系フラグ（true のものだけ保存）
  if (window.unwOnly)     fc.unwOnly = true;
  if (window.watchedOnly) fc.watchedOnly = true;
  if (window.bmOnly)      fc.bmOnly = true;
  if (window.memoOnly)    fc.memoOnly = true;
  return fc;
}

function _goStep3(filterConditions, videoIds, saveMode) {
  window._cvPendingFilterConditions = filterConditions;
  window._cvPendingVideoIds = videoIds;
  window._cvPendingSaveMode = saveMode;
  if (_selectedViewType === 'card') {
    _selectedTplId = 'blank';
    window.cvConfirm();
    return;
  }
  _renderTemplateGrid();
  document.getElementById('cv-step1').style.display = 'none';
  document.getElementById('cv-step3').style.display = '';
  document.getElementById('cv-new-modal').style.display = 'flex';
}

window.cvGoBackToLib = function() {
  document.getElementById('cv-step3').style.display = 'none';
  document.getElementById('cv-step1').style.display = '';
  document.getElementById('cv-new-modal').style.display = 'flex';
};

function _renderTemplateGrid() {
  const grid = document.getElementById('cv-template-grid');
  if (!grid) return;
  grid.innerHTML = '';

  const addCard = (tpl, extraClass = '') => {
    const card = document.createElement('div');
    card.className = 'cv-template-card' + (tpl.id === _selectedTplId ? ' selected' : '') + (extraClass ? ' ' + extraClass : '');
    card.dataset.tplId = tpl.id;
    card.innerHTML = `<span class="cv-tpl-icon">${tpl.icon}</span>
      <div><div class="cv-tpl-label">${_esc(tpl.label)}</div><div class="cv-tpl-desc">${_esc(tpl.desc)}</div></div>`;
    card.addEventListener('click', () => {
      _selectedTplId = tpl.id;
      grid.querySelectorAll('.cv-template-card').forEach(c => c.classList.toggle('selected', c.dataset.tplId === tpl.id));
    });
    grid.appendChild(card);
  };

  // 組み込みテンプレート
  [...CV_TEMPLATES, BLANK_TEMPLATE].forEach(tpl => addCard(tpl, tpl.id === 'blank' ? 'blank' : ''));

  // ユーザーテンプレート
  if (_cvUserTemplates.length > 0) {
    const sep = document.createElement('div');
    sep.style.cssText = 'grid-column:1/-1;font-size:10px;font-weight:800;color:var(--text3);letter-spacing:.5px;margin-top:8px;padding-top:10px;border-top:1px solid var(--border)';
    sep.textContent = 'マイテンプレート';
    grid.appendChild(sep);
    _cvUserTemplates.forEach(tpl => addCard({ ...tpl, icon: '📐', desc: `カスタム${tpl.columns.length}列` }));
  }
}

window.cvConfirm = function() {
  const name = document.getElementById('cv-new-name').value.trim();
  if (!name) return;
  const builtIn  = [...CV_TEMPLATES, BLANK_TEMPLATE].find(t => t.id === _selectedTplId);
  const userTpl  = _cvUserTemplates.find(t => t.id === _selectedTplId);
  const tpl = builtIn || userTpl || BLANK_TEMPLATE;
  const id = 'cv_' + Date.now();

  // 各カスタム列に新しいIDを割り当て、cus:N → 新ID のマップを作る
  const colIdMap = {};
  // テンプレートの列も共有列にする。種類と名前が同じ共有列があればそれを使う（同じ列を二重に作らない）
  const cols = [];
  tpl.columns.forEach((c, i) => {
    let sid = (c.shared && c.sharedId) ? c.sharedId : null;
    if (sid && !_shDef(sid)) return;   // 完全に削除した列はテンプレートから作らない
    if (!sid) {
      const label = String(c.label || '').trim() || (TYPE_DEFS.find(d => d.type === c.type) || {}).label || '列';
      const found = _shared.cols.find(d => d.type === c.type && String(d.label || '').trim() === label);
      sid = found ? found.id : ('gc_m' + _hashKey(c.type + '\u0001' + label));
      if (_isDeleted(sid)) sid = _newSharedId();   // 同じ名前の列を完全に削除していたら、別の新しい列にする
      if (!_shDef(sid)) _shared.cols.push({ id: sid, ..._defSnap(c), label });
    }
    colIdMap['cus:' + i] = sid;
    if (!cols.some(x => x.id === sid)) cols.push(_mkRef({ id: sid }));
  });

  const view = {
    id, label: name,
    viewType: _selectedViewType,
    saveMode: window._cvPendingSaveMode || 'static',
    videoIds: window._cvPendingVideoIds || null,
    filterConditions: window._cvPendingFilterConditions || null,
    columns: cols,
    rowData: {}
  };
  // 「現在の絞り込みからカスタムビュー化」でワード検索も持ち込んだ場合は引き継ぐ
  if (window._cvPendingSearchQuery) view.searchQuery = window._cvPendingSearchQuery;
  window._cvPendingSearchQuery = '';

  // ユーザーテンプレートなら列設定も復元
  if (userTpl) {
    if (userTpl.colOrder) view.colOrder = [...userTpl.colOrder];
    if (userTpl.colVis)   view.colVis   = { ...userTpl.colVis };
    if (userTpl.unifiedOrder) {
      view.unifiedOrder = userTpl.unifiedOrder.map(oid => colIdMap[oid] || oid);
    }
  }

  if (_cvNewForAdd) {   // 追加の窓から: 選んだ動画（ライブラリにあるものだけ）を入れ、開かずに追加の窓へ戻る
    const known = new Set((window.videos || []).map(v => v.id));
    view.saveMode = 'static';
    view.filterConditions = null;
    view.videoIds = [...new Set(_cvNewForAdd)].filter(x => known.has(x));
    _views.push(view);
    _cvPendAdd(view.id);
    _save();
    window.cvCloseModal();
    window.toast?.(view.videoIds.length === 1 ? `📋「${name}」を作って追加しました` : `📋「${name}」を作って${view.videoIds.length}本を追加しました`);
    const ov = document.getElementById('cv-picker-overlay');
    if (ov && ov.style.display !== 'none' && _cvAddIds) ov.innerHTML = _buildPickerHTML();
    return;
  }
  _views.push(view);
  _cvPendAdd(view.id);
  _save();
  window.cvCloseModal();
  _showView(id);
  window.cvOpenConditionEditor(id);
};

// ── 条件再編集 ──
window.cvOpenConditionEditor = function(viewId) {
  const view = _views.find(v => v.id === viewId);
  if (!view) return;
  _editingViewId = viewId;
  _cvSelectedIds = new Set(view.videoIds || []);
  window._cvSelectionMode = view.saveMode === 'dynamic' ? 'condition' : 'manual';
  const f = window.filters || {};
  // window.filters をいじる前に現在状態をバックアップ（パネルを閉じたら uniClose で復元）
  window._cvFilterBackup = window._uniSnapshotFilters ? window._uniSnapshotFilters() : null;
  // 全フィルターをリセット（マスターのフィルタが残らないよう window.filters の全Set + boolean）
  Object.keys(f).forEach(k => { if (f[k] instanceof Set) f[k].clear(); });
  window.unwOnly = false; window.watchedOnly = false; window.bmOnly = false; window.memoOnly = false;
  if (view.saveMode === 'dynamic' && view.filterConditions) {
    // 条件モード: 保存済み条件を、編集画面（統合フィルター・ライブラリ文脈）が
    // 実際に読むキー tbNew / cat / posNew に戻す（v52.817）。
    // 以前は旧キー tb / action / position に戻していたため、上下・カテゴリ・ポジションの
    // 条件が編集画面で選択状態に見えず、そのグループのチップを1つ押すと
    // 見えていなかった古い条件が黙って置き換わっていた（Notion 確認事項01）。
    // 保存側 _getCurrentFilterConditions は新キー優先・旧キーへフォールバックなので変えない。
    // タグ・チャンネル・プレイリスト・真偽の絞り込みを、編集画面が読む呼び名へ（開いたリストと同じ読み方）
    _cvCondsToFilters(view.filterConditions);
  }
  window.uniOpenForCv(viewId);
};

// ── ビュー削除 ──
window._cvDeleteView = function(viewId) {
  if (!confirm('このビューを削除しますか？')) return;
  _views = _views.filter(v => v.id !== viewId);
  window._cvPendDel(viewId);
  window._cvDeleteRemote?.(viewId);  // 新形式: 該当プレイリストの個別ドキュメントを明示削除
  _save();
  if (_curId === viewId) {
    _curId = null;
    window._cvVideoIds = null;
    window._cvCardVideoIds = null;
    window._cvAfterRender = _masterAfterRender;
    document.querySelectorAll('#orgTheadRow .cv-custom-th').forEach(el => el.remove());
    window._libView?.('card');
  }
  _renderViewBar();
};

// ── III列メニュー ──
window.cvToggleColMenu = function(e) {
  e.stopPropagation();
  let menu = document.getElementById('cv-col-menu');
  if (menu) { menu.remove(); return; }
  const view = _views.find(v => v.id === _curId);
  if (!view || !view.columns?.length) return;
  const cols = view.columns;
  menu = document.createElement('div');
  menu.id = 'cv-col-menu';
  menu.style.cssText = 'position:fixed;z-index:9999;background:var(--surface);border:1.5px solid var(--border);border-radius:10px;padding:10px 14px;box-shadow:0 4px 20px rgba(0,0,0,.4);min-width:200px';
  const btn = e.currentTarget;
  const r = btn.getBoundingClientRect();
  menu.style.left = r.left + 'px';
  menu.style.top = (r.bottom + 4) + 'px';
  menu.innerHTML = '<div style="font-size:10px;font-weight:800;color:var(--text3);margin-bottom:8px;letter-spacing:.5px">カスタム列（↑↓で並替え）</div>' +
    cols.map((col, i) => `
      <div style="display:flex;align-items:center;gap:4px;padding:2px 0">
        <button onclick="window.cvMoveCol('${col.id}',-1)" style="background:none;border:1px solid var(--border);border-radius:4px;font-size:14px;cursor:pointer;padding:4px 7px;opacity:${i===0?'.2':'1'};min-width:32px;min-height:32px;display:flex;align-items:center;justify-content:center" ${i===0?'disabled':''}>▲</button>
        <button onclick="window.cvMoveCol('${col.id}',1)" style="background:none;border:1px solid var(--border);border-radius:4px;font-size:14px;cursor:pointer;padding:4px 7px;opacity:${i===cols.length-1?'.2':'1'};min-width:32px;min-height:32px;display:flex;align-items:center;justify-content:center" ${i===cols.length-1?'disabled':''}>▼</button>
        <span style="font-size:12px;flex:1">${_esc(col.label)}</span>
      </div>`).join('');
  document.body.appendChild(menu);
  setTimeout(() => document.addEventListener('click', function h(ev){
    if (!menu.contains(ev.target) && !ev.target.closest('[onclick*="cvToggleColMenu"]')) {
      menu.remove(); document.removeEventListener('click', h);
    }
  }), 100);
};
window.cvMoveCol = function(colId, dir) {
  const view = _views.find(v => v.id === _curId);
  if (!view) return;
  const i = view.columns.findIndex(c => c.id === colId);
  if (i < 0) return;
  const j = i + dir;
  if (j < 0 || j >= view.columns.length) return;
  const targetId = view.columns[j].id; // splice前に記録
  const [moved] = view.columns.splice(i, 1);
  view.columns.splice(j, 0, moved);
  // unifiedOrder も同期（隣接スワップ）
  if (view.unifiedOrder) {
    const ui = view.unifiedOrder.indexOf(colId);
    const uj = view.unifiedOrder.indexOf(targetId);
    if (ui >= 0 && uj >= 0) [view.unifiedOrder[ui], view.unifiedOrder[uj]] = [view.unifiedOrder[uj], view.unifiedOrder[ui]];
  }
  _save();
  document.querySelectorAll('.cv-custom-td').forEach(td => td.remove());
  _addCvCols(view);
  const panel = document.getElementById('org-col-menu-panel');
  if (panel) panel.innerHTML = window._buildOrgColMenuHTML?.() || '';
  else window.toggleOrgColMenu?.();
};

// 統合列メニューフック（_buildOrgColMenuHTML から呼ばれる）
// カスタムビュー中は標準列+カスタム列を一本のリストで表示
window._cvGetColMenuSection = function() { return null; }; // 統合メニューで置き換え済み

// 列設定の一覧に並ぶ列のid（描画順＝ドラッグ対象の順）。チェックの有無に関係なく全部並ぶ。
//   標準列: 表に出せない列（空いたタグの枠・v52.876 で無くなった列）は出さない。位置は動かさない
//   カスタム列: 非表示にした列（def.off）は一番下の「非表示の列」に回す
function _cvVisibleUnifiedIds() {
  const view = _activeTableView();
  if (!view) return null;
  _ensureUnifiedOrder(view);
  if (!Array.isArray(view.unifiedOrder)) return null;
  return view.unifiedOrder.filter(id => {
    if (_isCustomColId(id)) {
      const ref = (view.columns || []).find(c => c.id === id);
      if (_isSharedId(id)) { const d = _shDef(id); return !!d && !d.off; }
      return !!(ref && ref.type);
    }
    return window._orgColShown ? window._orgColShown(id) : true;
  });
}
// その表に出しているか（チェックの状態）
function _cvColChecked(view, id) {
  if (_isCustomColId(id)) { const ref = (view.columns || []).find(c => c.id === id); return !!(ref && !ref.hidden); }
  return (window.orgColVisibility || {})[id] !== false;
}

window._cvGetUnifiedMenuHTML = function() {
  const view = _activeTableView();
  if (!view) return null;
  const ids = _cvVisibleUnifiedIds() || [];
  const tname = view.isMaster ? T('cv.master', 'マスター') : (view.label || '');
  let html = `<div style="font-size:10px;font-weight:800;color:var(--text3);margin-bottom:8px;letter-spacing:.5px">表示する列 — <span data-user-text="1">${_esc(tname)}</span>（⠿ をつかんで並べ替え）</div>`;
  ids.forEach(id => {
    const isCv  = _isCustomColId(id);
    const col   = isCv ? ((view.columns || []).find(c => c.id === id) || _shDef(id)) : null;
    const label = isCv ? (col?.label || id) : _cvColLabel(id);
    const tdef  = isCv ? TYPE_DEFS.find(d => d.type === col?.type) : null;
    html += `
      <div class="cv-colmenu-row" data-cv-sort="unifiedcols" data-cv-id="${_esc(id)}">
        <div class="cv-drag-handle" title="つかんで並べ替え"></div>
        <label class="cv-col-lbl">
          <input type="checkbox" ${_cvColChecked(view, id) ? 'checked' : ''} onchange="window._cvUnifiedSetVis('${_esc(id)}',this.checked)">
          ${_colIconHTML(id, col)}<span class="cv-col-name" data-user-text="1">${_esc(label)}</span>${isCv ? '<em class="cv-cbadge">カスタム</em>' : ''}
        </label>
        ${isCv ? `<span class="cv-col-type">${_esc(tdef ? tdef.label : '')}</span><button class="cv-col-edit" title="名前・選択肢を直す" onclick="window._cvOpenColEdit('${_esc(view.id)}','${_esc(id)}')">✎</button>` : '<span class="cv-col-edit" style="visibility:hidden">✎</span>'}
      </div>`;
  });
  html += `<button class="cv-newcol" onclick="window.cvOpenAddCol('${_esc(view.id)}')">＋ カスタム列を作る</button>
    <div class="cv-col-note">✎ が付いているのはカスタム列（自分で作った列）。どのリスト・マスターでも同じ列で、値も同じです。</div>`;
  const off = _shared.cols.filter(d => d.off);
  if (off.length) {
    html += `<details class="cv-off" ${window._cvOffOpen ? 'open' : ''} ontoggle="window._cvOffOpen=this.open">
      <summary>▸ 非表示の列（${off.length}）— 入力した値はそのまま残っています</summary>` +
      off.map(d => `<div class="cv-off-row">${_colIconHTML(d.id, d)}<span class="cv-col-name" data-user-text="1">${_esc(d.label || '')}</span><button class="cv-off-back" onclick="window._cvSetColOff('${_esc(d.id)}',false)">表示する</button></div>`).join('') +
      `</details>`;
  }
  return html;
};
function _cvRedrawColMenu() {
  const panel = document.getElementById('org-col-menu-panel');
  if (panel) panel.innerHTML = window._buildOrgColMenuHTML?.() || window._cvGetUnifiedMenuHTML() || '';
}

// 一覧の中で1つ前後へ動かす（画面のボタンは無い。ドラッグは _wkSortGroups.unifiedcols）
window._cvUnifiedMoveCol = function(id, dir) {
  const view = _activeTableView();
  if (!view) return;
  const ids = _cvVisibleUnifiedIds() || [];
  const i = ids.indexOf(id), j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length) return;
  const next = [...ids]; [next[i], next[j]] = [next[j], next[i]];
  if (!window._cvFillVisibleSlots(view.unifiedOrder, ids, next)) return;
  _syncStdColOrder(view);
  _save();
  _reorderAllCols(view);
  _cvRedrawColMenu();
};

// 列設定のチェック: この表に出す／出さない（値には触らない）
window._cvUnifiedSetVis = function(id, visible) {
  const view = _activeTableView();
  if (!view) return;
  if (_isCustomColId(id)) {
    let col = (view.columns || []).find(c => c.id === id);
    if (!col) {
      if (!visible || !_shDef(id)) return;
      col = _mkRef({ id });          // ほかの表で作ったカスタム列を、この表にも出す
      view.columns.push(col);
    }
    col.hidden = !visible;
    _save();
    _renderTable(view);
  } else {
    window.orgColVisibility[id] = visible;
    view.colVis = { ...window.orgColVisibility };
    _save();
    window._saveOrgColPrefs?.();
    _renderTable(view);
  }
  _cvRedrawColMenu();
};

// 「この列を完全に削除する」: 全部のリスト・マスターから外し、入っている値も消す（オーナー決定 v52.888: 値ごと）。
//   定義と参照はその場で外す。値は取り消しの時間（トースト）が過ぎてから消す。
//   削除した印（_shared.deleted）を設定に残して全端末で同じにする（古い情報から復活させない）。
const _CV_DEL_DELAY = 8000;
window._cvDeleteCol = function(id, skipConfirm) {
  const d = _shDef(id);
  if (!d) return false;
  const used = (window.videos || []).filter(v => v.cf && !_isBlankVal(v.cf[id], d.type)).length;
  if (!skipConfirm && !confirm(`カスタム列「${d.label}」を完全に削除しますか？\n\n全部のリストとマスターから消え、${used}本の動画に入っている値も消えます。\n直後なら「↩ 取り消し」で戻せます。`)) return false;
  const snap = { def: { ...d }, defIdx: _shared.cols.indexOf(d), refs: [], orders: [] };
  [..._views, _masterView].forEach(v => {
    const i = (v.columns || []).findIndex(c => c.id === id);
    if (i >= 0) { const r = v.columns[i]; snap.refs.push({ v, i, width: r.width, hidden: r.hidden }); v.columns.splice(i, 1); }
    if (Array.isArray(v.unifiedOrder) && v.unifiedOrder.includes(id)) { snap.orders.push({ v, order: [...v.unifiedOrder] }); v.unifiedOrder = v.unifiedOrder.filter(x => x !== id); }
    if (filterState[v.id]) delete filterState[v.id][id];
  });
  _shared.cols = _shared.cols.filter(c => c.id !== id);
  if (!_isDeleted(id)) _shared.deleted.push(id);
  window._cvSyncDeleted?.([id]);   // 印は別の doc に足す（古い端末の保存で消されない。firebase.js）
  if (_cvSortColId === id) _cvSortColId = null;
  _save();
  const cur = _activeTableView(); if (cur) _renderTable(cur);
  _cvRedrawColMenu();
  const timer = setTimeout(() => { if (_isDeleted(id)) _purgeDeletedValues(id); }, _CV_DEL_DELAY);
  const undo = () => {
    clearTimeout(timer);
    _shared.deleted = _shared.deleted.filter(x => x !== id);
    window._cvSyncDeleted?.(null, [id]);
    if (!_shDef(id)) _shared.cols.splice(Math.min(Math.max(snap.defIdx, 0), _shared.cols.length), 0, snap.def);
    snap.refs.forEach(r => {
      if (r.v !== _masterView && !_views.includes(r.v)) return;
      if ((r.v.columns || []).some(c => c.id === id)) return;
      r.v.columns.splice(Math.min(r.i, r.v.columns.length), 0, _mkRef({ id, width: r.width, hidden: r.hidden }));
    });
    snap.orders.forEach(o => { if (o.v === _masterView || _views.includes(o.v)) o.v.unifiedOrder = o.order; });
    _save();
    const c2 = _activeTableView(); if (c2) _renderTable(c2);
    _cvRedrawColMenu();
  };
  const msg = `「${d.label}」を削除しました`;
  if (typeof window.toastUndo === 'function') window.toastUndo(msg, undo);
  else if (typeof window.toast === 'function') window.toast(msg);
  window.__cvLastDeleteUndo = undo;   // 検査用
  return true;
};
window._cvFlushDeletes = () => _purgeDeletedValues();   // 検査用: 取り消しの時間を待たずに値を消す

// 「この列を非表示にする」／「表示する」: 全部のリスト・マスターで見えなくする／戻す。値・各表のチェックには触らない
window._cvSetColOff = function(id, off, quiet) {
  const d = _shDef(id);
  if (!d) return;
  if (off) d.off = true; else delete d.off;
  _save();
  const cur = _activeTableView(); if (cur) _renderTable(cur);
  _cvRedrawColMenu();
  if (quiet || typeof window.toast !== 'function') return;
  if (off && typeof window.toastUndo === 'function') window.toastUndo(`「${d.label}」を非表示にしました（値は残っています）`, () => window._cvSetColOff(id, false, true));
  else window.toast(off ? `「${d.label}」を非表示にしました（値は残っています）` : `「${d.label}」を表示に戻しました`);
};

// orgMoveCol のカスタムビュー文脈での上書き
window.orgMoveColOverride = function(col, dir) {
  const view = _activeTableView();
  if (!view) return false;
  _ensureUnifiedOrder(view);

  const order = view.unifiedOrder;
  const i = order.indexOf(col);
  if (i < 0) return false;
  const j = i + dir;
  if (j < 0 || j >= order.length) return false;
  [order[i], order[j]] = [order[j], order[i]];

  _syncStdColOrder(view);
  _save();
  _reorderAllCols(view);

  const panel = document.getElementById('org-col-menu-panel');
  if (panel) panel.innerHTML = window._cvGetUnifiedMenuHTML() || '';
  return true;
};

// ヘッダードラッグのカスタムビュー文脈での上書き
window.orgDragReorderOverride = function(fromCol, toCol) {
  const view = _activeTableView();
  if (!view) return false;
  _ensureUnifiedOrder(view);

  const order = view.unifiedOrder;
  const i = order.indexOf(fromCol);
  const j = order.indexOf(toCol);
  if (i < 0 || j < 0) return false;
  order.splice(i, 1);
  order.splice(j, 0, fromCol);

  _syncStdColOrder(view);
  _save();
  // ヘッダー再構築 → カスタム列再追加 → DOM並べ替え
  window.syncOrgColHeaders?.();
  window._cvAfterRender?.();
  return true;
};
window._cvRerenderCur = function() {
  const view = _activeTableView();
  if (!view) return;
  _renderTable(view);
};

// ── グローバルクリック閉じる ──
document.addEventListener('click', e => {
  const popup = document.getElementById('cv-popup');
  if (popup && popup.style.display !== 'none' && !popup.contains(e.target)) closePopup();
  const dd = document.getElementById('cv-th-dropdown');
  if (dd && dd.style.display !== 'none' && !dd.contains(e.target)) closeThDropdown();
  const fp = document.getElementById('cv-filter-popup');
  if (fp && fp.style.display !== 'none' && !fp.contains(e.target) && !e.target.closest('.cv-th-filter-btn')) closeFilterPopup();
});

// ── ビュー切り替え時のcvステートクリア ──
// index.html の _libView(mode==='card') から直接呼ばれる
window._cvOnViewChange = function() {
  _curId = null;
  // 検索語は消さない。カード⇔テーブルの切替でもここを通るため、
  // 消すとユーザーが打った語が黙って消える（v52.866）。リストの状態だけを畳む。
  _cvSrchQ = window.wkSearchWord ? window.wkSearchWord() : '';
  window._cvVideoIds = null;
  window._cvCardVideoIds = null;
  window._cvAfterRender = _masterAfterRender; // マスターの表では共有列を描く
  window._vpFilteredList = null;
  document.querySelectorAll('#orgTheadRow .cv-custom-th').forEach(el => el.remove());
  const filterBtn = document.getElementById('org-filter-toggle-btn');
  if (filterBtn) {
    filterBtn.textContent = '☰ フィルター';
    filterBtn.onclick = () => window.openOrgFilterOverlay?.();
  }
  // グローバル列設定を復元
  if (_cvSavedOrgColOrder !== null) {
    window.orgColOrder      = _cvSavedOrgColOrder;
    window.orgColVisibility = _cvSavedOrgColVis;
    _cvSavedOrgColOrder = null;
    _cvSavedOrgColVis   = null;
  }
  if (_cvSavedOrgSavePrefs !== null) {
    window._saveOrgColPrefs = _cvSavedOrgSavePrefs;
    _cvSavedOrgSavePrefs = null;
  }
  const siOrg = document.getElementById('si-org');
  if (siOrg) siOrg.oninput = () => { window.wkSetSearchWord?.(siOrg.value, { silent: true }); window.renderOrg?.(); };
  _renderViewBar();
};

// ── 初期化 ──
function _init() {
  _load();
  if (!_curId && !window._cvAfterRender) window._cvAfterRender = _masterAfterRender;
  _renderViewBar();
  _bootShow();   // 前回開いていたリストを開くまでの「読み込み中」（v53.018）
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', _init);
else _init();

window._cvSave = _save;
window._cvRefreshViewBar = _renderViewBar;  // 言語切替時の再描画用

// Firestore sync 用: saveUserSettings から参照
// 開いているリストの id（読むだけ。グルーピング js/cv-groupings.js がリストごとに分けて持つのに使う）
window._cvCurId = () => _curId;
Object.defineProperty(window, '_cvViews', { get: () => _views, set: v => { _views = v; _cvFpRemember(); }, configurable: true });
// 現在選択中のカスタムビューID（master のとき null）。_syncURL 等が「CV 表示中か」を
// _cvVideoIds 確定前でも判定できるように公開する。
Object.defineProperty(window, '_cvActiveViewId', { get: () => _curId, configurable: true });
window._cvApplyLoadedViews = function(views) {
  if (!Array.isArray(views)) return;
  _views = views;
  _views.forEach(v => { if (!v.rowData) v.rowData = {}; _hydrateView(v); });
  _cvFpRemember();
  _syncNextColId();
  _renderViewBar();
  // アクティブなテーブルビューがある場合、列ヘッダーを最新データで再構築（stale closure 対策）
  if (_curId) {
    const v = _views.find(v => v.id === _curId);
    if (v && (v.viewType || 'table') === 'table') {
      window._cvAfterRender = () => _addCvCols(v);
      window._cvAfterRender();
    }
  }
  // 端末の控えで先に開いていたら、クラウドの最新の内容（動画・リスト）で1回だけ開き直して数え直す（v53.018）
  if (_cvRestoredEarly && !_cvEarlyReshown && _curId) { _cvEarlyReshown = true; _showView(_curId); }
  // 初回ロード時、直前に開いていたカスタムビューへ復帰（動画・ビュー読込後の初回のみ）
  _restoreLastViewOnce();
};

// ── （撤去）ログアウト時のカスタムビュー消去は、Firestoreを空で上書きしてデータ消失を
//    起こすため廃止。安全策が固まるまで何もしない（_views と localStorage は保持する）。
window._cvClearForLogout = function() { /* no-op: データ保全のため無効化 */ };

// ── パブリックAPI（フィルタールーティング用） ──

// 現在テーブル型カスタムビューを表示中かどうか
window._cvIsTableView = function() {
  return !!(_curId && !window._cvCardVideoIds);
};

// ワード検索をカスタムビューに反映（si-lib-pc oninput から呼ばれる）
// 語だけを受け取る（描き直さない）。js/search-word.js から配られる
window._cvSetSearchQ = function(q) { _cvSrchQ = String(q == null ? '' : q).trim(); };

window._cvApplySearch = function(q) {
  // 入力欄すべてに同じ語を配る（カードとテーブルで違う語を持たない）
  _cvSrchQ = window.wkSetSearchWord ? window.wkSetSearchWord(q, { silent: true }) : (q || '');
  const view = _views.find(v => v.id === _curId);
  if (view) _cvUpdateSearch(view);
};

// フィルターリセット時にカスタムビュー状態もクリア（clearAll から呼ばれる）
window._cvClearFilters = function() {
  _cvSrchQ = window.wkSetSearchWord ? window.wkSetSearchWord('', { silent: true }) : '';
  if (_curId && filterState[_curId]) {
    Object.keys(filterState[_curId]).forEach(k => delete filterState[_curId][k]);
  }
  // リストに保存してある語（view.searchQuery）には触らない（v53.011）。以前はここで空にして保存していたので、
  // 語で作った条件リストはリセットのたびに定義の語が消え、全部の動画が出るようになっていた（クラウドにも空で保存）。
  // 再描画は呼び出し元の AF() → _cvOnAfCalled に委ねる
};

// AF() 実行後にテーブルビューも更新（window.AF ラッパーから呼ばれる）
window._cvOnAfCalled = function() {
  _cvFiltRecordSoon();   // 絞り込み・検索語が変わったら、そのリストの分として覚える（v52.959）
  _cvDynBarSync();       // 条件で作ったリストの「変更あり」（v53.020）
  if (!_curId || window._cvCardVideoIds) return; // テーブルビュー以外は無視
  const view = _views.find(v => v.id === _curId);
  if (view) _cvUpdateSearch(view);
};

})();
