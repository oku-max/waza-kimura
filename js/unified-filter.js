// ═══ WAZA KIMURA — 統合フィルターパネル v52.337 ═══
// state / src / tag の3グループを1つのポップアップに統合
(function () {
  'use strict';

  const MAIN = [
    { k: 'src',   label: 'プレイリスト' },
    { k: 'tag',   label: 'タグ' },
    { k: 'video', label: 'タイトル' },
    { k: 'state', label: 'その他' }
  ];

  let _tab = 'src';
  let _q = '';
  const _queries = { state: '', src: '', tag: '', video: '' }; // タブごとに検索ワードを記憶
  let _ctx = 'lib'; // 'lib' or 'org'
  const _sort = { ch:'cnt', pl:'cnt', tb:'abc', cat:'abc', pos:'abc', tags:'abc' };
  let _vcSort = 'addedAt'; let _vcSortAsc = false;
  // 列の並べ方（Channel/Playlist/タグの 最近・名前順・件数順、該当動画の 追加日… と ↑↓）はこの端末に覚える（v53.035）。
  // 表示の好みだけ（localStorage wk_uniSort）。クラウド・動画・リストには書かない。
  const _SORT_KEY = 'wk_uniSort';
  const _SORT_OK = ['recent', 'abc', 'cnt'];
  const _VC_OK = ['addedAt', 'title', 'duration', 'playCount', 'lastPlayed'];
  try {
    const o = JSON.parse(localStorage.getItem(_SORT_KEY) || 'null');
    if (o && typeof o === 'object') {
      if (o.s && typeof o.s === 'object') for (const k of Object.keys(o.s)) if (_SORT_OK.includes(o.s[k])) _sort[k] = o.s[k];   // 新しいタググループの列（ID）も
      if (_VC_OK.includes(o.vc)) _vcSort = o.vc;
      if (typeof o.vcAsc === 'boolean') _vcSortAsc = o.vcAsc;
    }
  } catch (e) {}
  function _saveSort() {
    try { localStorage.setItem(_SORT_KEY, JSON.stringify({ s: _sort, vc: _vcSort, vcAsc: _vcSortAsc })); } catch (e) {}
  }
  let _autoScrolled = false;
  let _noteMode = null; // null = 通常, noteId = ノートに追加モード
  let _noteScope = null;
  let _noteOnChange = null; // 絞り込みが変わるたびに、いまの該当動画を渡す（マインドマップの動画の一覧・その場で合わせる v53.161）
  function _noteNotify(){ if (!_noteOnChange) return; let vids = [], on = false;
    try { vids = _ctxVideos(null); on = _hasActiveFilters() || !!window.unwOnly || !!window.watchedOnly || !!_queries['video'] || !!(_noteQ || '').trim(); } catch (e) { return; }
    try { _noteOnChange(vids, on); } catch (e) { console.warn('[uni] onChange', e); } }
  let _noteOnClose = null;
  let _linkPick = null;    // 行（チャンネル・プレイリスト・タグ）の ＋ でその行を選んで渡す使い方（Dashboard のリンク・v53.361）。行そのものを押すと今までどおり絞り込み
  let _noteQ = '';         // fresh で開くときの検索語（マインドマップ: 語で作ったリスト。ライブラリの検索語の代わりに使う・v53.162） // 閉じるときに、絞り込んだ動画と条件を渡す（マインドマップの動画の一覧・試作 v53.158）
  let _noteFresh = null;  // 何も絞っていないライブラリから選ぶ（v53.146・マインドマップ）。開く前の絞り込みの控え。閉じたら戻す // ノートに追加モードで、選べる動画をこの配列に限る（v53.114・マインドマップの「カスタムリストから」）
  let _shownNoteVideos = []; // ノートモードで表示中の動画ID一覧（全追加用）
  let _vlBlockTarget = null; // null = 通常, { noteId, path } = vidlistブロック条件編集モード
  let _vlFilterBackup = null; // 編集前のフィルタ状態（保存・キャンセルで復元）
  let _cvMode = null; // null = 通常, viewId = カスタムビュー動画選択モード
  // ドリル（v52.991・js/drills.js）: 同じ窓を Drill タブの絞り込みにも使う。_ctx === 'drill' のときだけ通る。
  // 状態は window._drillUni（drills.js）が持つ。ライブラリ（filters）・整理の表（orgFilters）には触らない。
  const _D = () => (_ctx === 'drill' ? window._drillUni || null : null);

  function _esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
      '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
    }[c]));
  }

  // タグの呼び名は tag-filter.js で読み替える（lib: tbNew/cat/posNew/tags、org: tb/action/position/tags）
  const _TF   = () => window.tagFilter;
  const _sch  = () => (_ctx === 'org' ? 'org' : 'lib');
  const _gidC = col => _TF().gidOfField(col);                        // 列（tb/cat/pos/tags）→ グループID
  const _tk   = col => _TF().keyFor(_gidC(col), _sch());           // その場所で書く呼び名
  const _tsel = (f, col) => _TF().selected(f, _gidC(col), _sch());  // どの呼び名で入っていても読む

  // ── メイン検索バーの語に当たるかを判定する関数（ライブラリ・整理の表と同じ本物の検索を使う）──
  // 以前はタイトル・チャンネル・プレイリスト・タグ4だけを素の部分一致で見ていたので、
  // タグ1〜3やメモにだけある語・「-除外」「"完全一致"」で、このパネルの件数と実際の結果が食い違っていた。
  // 検索語は1回だけ読む（動画ごとに画面の入力欄を読みに行かない）。
  function _mainQMatcher() {
    if (_D()) return () => true;   // ドリルの検索語はドリルの名前に効かせる（drills.js）。動画の数え方には使わない
    if (_noteFresh){ // 何も絞っていないライブラリから選ぶ: ライブラリの検索語は持ち込まない（渡された語だけ・ライブラリと同じ検索）
      const q = (_noteQ || '').trim(); if (!q || !window._parseQuery || !window._matchQuery) return () => true;
      const pq = window._parseQuery(q); return v => window._matchQuery(v, pq, null); }
    const isOrg = _ctx === 'org';
    const raw = isOrg
      ? (window.wkSearchWord ? window.wkSearchWord() : '')
      : (window.wkSearchWord ? window.wkSearchWord() : '');
    const q = raw.trim();
    if (!q) return () => true;
    if (window._parseQuery && window._matchQuery) {
      const parsed = window._parseQuery(q);
      return v => window._matchQuery(v, parsed, null);
    }
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return v => {
      const hay = [v.title || '', v.channel || v.ch || '', v.pl || ''].join(' ').toLowerCase();
      return words.every(w => hay.includes(w));
    };
  }

  // CV選択中（非選択モード）の場合はCVの動画のみをベースにする
  function _getCvBase() {
    if (_D()) return _D().base();   // ドリルがある動画だけ（今のリストの範囲）
    if (_noteMode && _noteScope) return _noteScope;   // 選んだリストの動画だけ（読むだけ）
    // 開いているリストの範囲は、絞り込みを掛ける前のリストの中身から取る（掛けた後の
    // _cvVideoIds を使うと、1つ選ぶとほかのチャンネル・プレイリストが列から消える）
    const listV = !_cvMode && window._cvListVideos?.();
    if (listV) return listV;
    const cvIds = !_cvMode && (window._cvVideoIds || window._cvCardVideoIds);
    if (cvIds && cvIds.size > 0) {
      return (window.videos || []).filter(v => cvIds.has(v.id));
    }
    return window.videos || [];
  }

  // ── ファセット用: excludeKey 以外の全フィルターを適用した動画 ──
  // _ctx='org' 時は orgFilters / orgXxxOnly を参照する
  function _ctxVideos(excludeKey) {
    const isOrg = _ctx === 'org', D = _D();
    const f = D ? D.f : isOrg ? (window.orgFilters || {}) : (window.filters || {});
    const unw   = D ? false : isOrg ? window.orgUnwOnly     : window.unwOnly;
    const wat   = D ? false : isOrg ? window.orgWatchedOnly : window.watchedOnly;
    const bm    = D ? false : isOrg ? window.orgBmOnly      : window.bmOnly;
    const memo  = D ? false : isOrg ? window.orgMemoOnly    : window.memoOnly;
    const img   = D ? false : isOrg ? window.orgImgOnly     : window.imgOnly;
    // タグの条件は1回だけ組み立てる。excludeKey がタグの列（tb/cat/pos/tags）ならそのグループだけ外す
    const _exGid = ['tb','cat','pos','tags'].includes(excludeKey) ? _gidC(excludeKey) : (excludeKey ? _TF().gidForKey(excludeKey, _sch()) : null);
    const _tagOk = _TF().compile(f, _sch(), { except: _exGid });
    const _mq = _mainQMatcher();
    // タイトルタブの検索クエリ — 他タブのファセット計算にも適用して双方向連動させる
    const _vidTabQ = D ? '' : _queries['video'];
    return _getCvBase().filter(v => {
      if (v.archived) return false;
      if (!_mq(v)) return false;
      if (_vidTabQ) {
        const hay = [(v.title||'').toLowerCase(), (v.channel||v.ch||'').toLowerCase()].join(' ');
        if (!hay.includes(_vidTabQ)) return false;
      }
      if (excludeKey !== 'unw' && unw && v.watched) return false;
      if (excludeKey !== 'wat' && wat && !v.watched) return false;
      if (excludeKey !== 'bm'  && bm  && !(v.bm || (v.bookmarks && v.bookmarks.length))) return false;
      if (excludeKey !== 'memo'&& memo&& !(v.memo && String(v.memo).trim())) return false;
      if (excludeKey !== 'img' && img && !(v.img || (v.images && v.images.length) || (v.snapshots && v.snapshots.length))) return false;
      if (excludeKey !== 'platform' && !window.wkSetHit(f.platform, v.pt || v.src || 'youtube')) return false;
      if (excludeKey !== 'channel'  && !window.wkSetHit(f.channel, v.channel || v.ch))           return false;
      if (excludeKey !== 'playlist' && !window.wkSetHit(f.playlist, v.pl))                       return false;
      if (excludeKey !== 'prio'     && f.prio?.size     && !f.prio.has(v.prio))                         return false;
      if (!_tagOk(v)) return false;
      if (excludeKey !== 'videoIds' && f.videoIds?.size   && !f.videoIds.has(v.id)) return false;
      // 進捗ランク・最終カウント日（古い練習回数）の絞り込みは v52.890 で廃止。保存済みの状態が残っていても効かせない
      return true;
    });
  }

  // ── DOM 注入 ──
  function _inject() {
    if (document.getElementById('uni-popup')) return;
    const css = `<style id="uni-css">
#uni-bd{position:fixed;inset:0;background:rgba(0,0,0,.45);display:none;z-index:100000}
#uni-bd.open{display:block}
#uni-popup{position:fixed;inset:32px;max-width:1080px;max-height:600px;margin:auto;background:var(--surface);color:var(--text);box-shadow:0 8px 32px rgba(0,0,0,.5);border:1px solid var(--border);border-radius:12px;overflow:hidden;display:none;flex-direction:column;z-index:100001}
#uni-popup.open{display:flex}
#uni-popup .uni-topbar{display:flex;align-items:center;gap:8px;padding:8px 10px;background:var(--surface2);border-bottom:1px solid var(--border);flex-shrink:0}
#uni-popup .uni-tabs{display:flex;gap:3px;flex:1;min-width:0;overflow-x:auto;-webkit-overflow-scrolling:touch}
#uni-popup .uni-tab{padding:5px 10px;font-size:11px;font-weight:700;color:var(--text2);cursor:pointer;border-radius:6px;background:var(--surface);border:1px solid var(--border);white-space:nowrap;font-family:inherit}
#uni-popup .uni-tab.on{background:var(--accent);color:var(--on-accent);border-color:var(--accent)}
#uni-popup .uni-tab .uni-bdg{display:inline-block;background:var(--accent);color:var(--on-accent);font-size:9px;padding:0 5px;border-radius:6px;margin-left:4px;font-weight:700}
#uni-popup .uni-tab.on .uni-bdg{background:rgba(255,255,255,.3);color:#fff}
#uni-popup .uni-x{color:var(--text3);cursor:pointer;font-size:18px;padding:0 8px;line-height:1;flex-shrink:0}
#uni-popup .uni-x:hover{color:var(--text)}
#uni-popup .uni-searchbar{padding:6px 10px;background:var(--surface2);border-bottom:1px solid var(--border);flex-shrink:0;display:flex;align-items:center;gap:6px}
#uni-popup .uni-searchbar input{flex:1;min-width:0;padding:7px 10px;border:1px solid var(--border);border-radius:6px;font-size:12px;background:var(--surface);color:var(--text);font-family:inherit;box-sizing:border-box}
#uni-popup .uni-cols{flex:1;display:flex;overflow-x:auto;overflow-y:hidden;min-height:0;-webkit-overflow-scrolling:touch;touch-action:pan-x pan-y}
#uni-popup .uni-col{flex:1 0 160px;display:flex;flex-direction:column;border-right:1px solid var(--border);min-height:0;overflow:hidden}
#uni-popup .uni-col:last-child{border-right:none}
#uni-popup .uni-col.narrow{flex:0 0 auto;width:clamp(100px,12vw,140px)}
#uni-popup .uni-col.wide{flex:1.5 0 240px}
:is(#uni-popup,#mm-shelf) .uni-col-hdr{padding:8px 12px 6px;font-size:10px;font-weight:700;color:var(--text3);background:var(--surface2);border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;letter-spacing:.3px;flex-shrink:0}
:is(#uni-popup,#mm-shelf) .uni-col-hdr select{font-size:10px;border:1px solid var(--border);border-radius:4px;padding:2px 4px;background:var(--surface);color:var(--text2);font-family:inherit}
:is(#uni-popup,#mm-shelf) .uni-col-body{flex:1;overflow-y:auto;padding:2px 0;min-height:0;-webkit-overflow-scrolling:touch}
#uni-popup .uni-row{padding:7px 12px;display:flex;justify-content:space-between;align-items:center;cursor:pointer;font-size:12px;border-left:3px solid transparent;color:var(--text)}
#uni-popup .uni-row:hover{background:var(--surface2)}
#uni-popup .uni-row.on{background:rgba(107,63,212,.14);border-left-color:var(--accent);color:var(--accent);font-weight:700}
#uni-popup .uni-sech{display:flex;align-items:center;gap:6px;padding:6px 10px;font-size:11px;font-weight:700;color:var(--text2);background:var(--surface2);border-top:1px solid var(--border);cursor:pointer;position:sticky;top:0;z-index:1;user-select:none}
#uni-popup .uni-sech i{width:3px;height:12px;border-radius:2px;background:var(--c);flex:none}
#uni-popup .uni-sech-car{color:var(--text3);font-size:9px;width:9px}
#uni-popup .uni-sech .uni-cnt{background:none;color:var(--text3);font-weight:400;padding:0;min-width:0}
#uni-popup .uni-secall{margin-left:auto;border:1px solid var(--border);background:var(--surface);color:var(--accent);border-radius:6px;padding:1px 7px;font-size:10.5px;font-weight:400;cursor:pointer;font-family:inherit}
#uni-popup .uni-secall.on{background:var(--accent);color:var(--on-accent);border-color:var(--accent)}
#uni-popup .uni-row .uni-cnt{min-width:22px;height:20px;padding:0 8px;border-radius:10px;background:rgba(107,63,212,.1);color:var(--accent);font-size:10px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;font-variant-numeric:tabular-nums}
#uni-popup .uni-row.on .uni-cnt{background:var(--accent);color:var(--on-accent)}
#uni-popup .uni-row.ex{background:rgba(229,72,77,.14);border-left-color:#e5484d;color:#e5484d;font-weight:700}
#uni-popup .uni-row.ex .uni-nm{text-decoration:line-through}
#uni-popup .uni-row.ex .uni-cnt{background:#e5484d;color:#fff}
#uni-popup .uni-exb{font-size:9px;font-weight:700;color:#e5484d;border:1px solid #e5484d;border-radius:4px;padding:0 4px;margin-left:6px;margin-right:auto;white-space:nowrap}
#uni-popup .uni-pill.ex{background:#e5484d;color:#fff}
#uni-popup .uni-ftr{border-top:1px solid var(--border);padding:8px 14px;background:var(--surface2);display:flex;gap:8px;align-items:center;min-height:44px;flex-wrap:wrap;flex-shrink:0}
#uni-popup .uni-lbl{font-size:10px;color:var(--text3);font-weight:700;margin-right:4px}
#uni-popup .uni-pill{background:var(--accent);color:var(--on-accent);padding:2px 9px;border-radius:10px;font-size:10px;cursor:pointer;font-weight:700}
#uni-popup .uni-pill:after{content:" ×";opacity:.7}
#uni-popup .uni-sp{flex:1}
#uni-popup .uni-hit{font-size:12px;color:var(--accent);font-weight:700}
#uni-popup .uni-clr{font-size:11px;font-weight:700;color:#dc2626;cursor:pointer;background:#fef2f2;border:1.5px solid #fca5a5;border-radius:6px;padding:4px 12px;margin-right:4px;font-family:inherit}
#uni-popup .uni-clr:hover{background:#fee2e2;border-color:#f87171}
#uni-popup .uni-apply{background:var(--accent);color:var(--on-accent);border:none;padding:6px 16px;border-radius:6px;font-weight:700;font-size:11px;cursor:pointer;font-family:inherit}
#uni-popup .uni-apply:hover{filter:brightness(1.1)}
/* 保存した検索条件 */
#uni-popup .uni-ss-item{padding:8px 12px;cursor:pointer;border-left:3px solid transparent;font-size:12px;display:flex;align-items:flex-start;gap:8px;position:relative}
#uni-popup .uni-ss-item:hover{background:var(--surface2)}
#uni-popup .uni-ss-name{flex:1;font-weight:600;min-width:0;word-break:break-all;line-height:1.5}
#uni-popup .uni-ss-cnt{font-size:10px;color:var(--text3);flex-shrink:0}
#uni-popup .uni-ss-dots{width:26px;height:26px;border-radius:6px;border:none;background:transparent;color:var(--text3);font-size:14px;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0;flex-shrink:0;font-weight:700}
#uni-popup .uni-ss-dots:hover{background:var(--surface3);color:var(--text)}
#uni-popup .uni-ss-reorder{display:flex;gap:4px;padding:6px 14px}
#uni-popup .uni-ss-reorder button{flex:1;padding:5px 0;border-radius:6px;border:1px solid var(--border);background:var(--surface);font-size:11px;cursor:pointer;font-weight:600;color:var(--text2);font-family:inherit}
#uni-popup .uni-ss-reorder button:hover{background:var(--surface2);border-color:var(--accent);color:var(--accent)}
#uni-popup .uni-ss-div{height:1px;background:var(--border);margin:4px 0}
#uni-popup .uni-ss-act{padding:7px 14px;display:flex;align-items:center;gap:8px;cursor:pointer;color:var(--text);white-space:nowrap}
#uni-popup .uni-ss-act:hover{background:var(--surface2)}
#uni-popup .uni-ss-icon{font-size:12px;width:16px;text-align:center;flex-shrink:0;color:var(--text2)}
#uni-popup .uni-ss-del{color:#c44}
#uni-popup .uni-ss-del .uni-ss-icon{color:#c44}
#uni-popup .uni-ss-add{font-size:10px;color:var(--accent);cursor:pointer;font-weight:700}
/* 動画タブ */
#uni-popup .uni-tab-video{color:#16a34a;border-color:#a7f3d0;background:#f0fdf4}
#uni-popup .uni-tab-video.on{background:#16a34a;color:#fff;border-color:#16a34a}
#uni-popup .uni-vid-row{padding:8px 14px;border-bottom:1px solid var(--border);cursor:pointer;display:flex;gap:10px;align-items:center}
#uni-popup .uni-vid-row:hover{background:var(--surface2)}
#uni-popup .uni-vid-row.on{background:rgba(107,63,212,.12);border-left:3px solid var(--accent)}
#uni-popup .uni-vid-sel-hdr{display:flex;align-items:center;gap:8px;padding:5px 12px;border-bottom:1px solid var(--border);background:var(--surface2);flex-shrink:0;font-size:11px;color:var(--text2)}
#uni-popup .uni-vid-thumb{width:56px;height:36px;background:var(--surface3);border-radius:5px;flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:11px;color:var(--text2)}
#uni-popup .uni-vid-info{flex:1;min-width:0}
#uni-popup .uni-vid-title{font-size:12px;font-weight:600;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#uni-popup .uni-vid-meta{font-size:10px;color:var(--text3);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
/* 最近みた動画 */
#uni-popup .uni-rc-item{padding:6px 12px;cursor:pointer;border-left:3px solid transparent;font-size:11px;display:flex;align-items:center;gap:8px}
#uni-popup .uni-rc-item:hover{background:var(--surface2)}
#uni-popup .uni-rc-rank{font-size:10px;color:var(--text3);font-weight:700;width:18px;text-align:right;flex-shrink:0}
#uni-popup .uni-rc-thumb{width:48px;min-width:48px;height:32px;border-radius:4px;background:var(--surface3);flex-shrink:0;overflow:hidden;position:relative}
#uni-popup .uni-rc-thumb img{width:100%;height:100%;object-fit:cover;display:block}
#uni-popup .uni-rc-play{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);font-size:12px;color:rgba(255,255,255,.9);text-shadow:0 1px 3px rgba(0,0,0,.5);pointer-events:none}
#uni-popup .uni-rc-info{flex:1;min-width:0}
#uni-popup .uni-rc-title{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px}
#uni-popup .uni-rc-meta{font-size:10px;color:var(--text3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
/* 検索条件保存ボタン */
#uni-popup .uni-save-modal-btn{font-size:11px;font-weight:700;color:var(--text2);cursor:pointer;background:var(--surface);border:1.5px solid var(--border);border-radius:6px;padding:4px 12px;font-family:inherit}
#uni-popup .uni-save-modal-btn:hover{border-color:var(--accent);color:var(--accent)}
/* 検索条件保存モーダル */
#uni-save-modal-bd{display:none;position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:100200;align-items:center;justify-content:center}
#uni-save-modal-bd.open{display:flex}
#uni-save-modal{background:var(--surface);border-radius:12px;padding:22px;width:340px;box-shadow:0 8px 32px rgba(0,0,0,.4);font-family:inherit}
#uni-save-modal .usm-title{font-size:14px;font-weight:700;margin-bottom:5px;color:var(--text)}
#uni-save-modal .usm-desc{font-size:11px;color:var(--text3);margin-bottom:14px;line-height:1.5}
#uni-save-modal input{width:100%;padding:9px 11px;border-radius:8px;border:1px solid var(--border);background:var(--surface2);color:var(--text);font-size:13px;font-family:inherit;outline:none;margin-bottom:14px}
#uni-save-modal input:focus{border-color:var(--accent)}
#uni-save-modal .usm-actions{display:flex;gap:8px;justify-content:flex-end}
#uni-save-modal .usm-cancel{padding:7px 15px;border-radius:7px;border:1px solid var(--border);background:none;color:var(--text2);font-size:12px;cursor:pointer;font-family:inherit}
#uni-save-modal .usm-ok{padding:7px 18px;border-radius:7px;border:none;background:var(--accent);color:var(--on-accent);font-size:12px;font-weight:700;cursor:pointer;font-family:inherit}
#uni-save-modal .usm-ok:disabled{background:var(--surface3);color:var(--text2);cursor:not-allowed}
/* スクロールバー常時表示 — style.css の ::-webkit-scrollbar{display:none} を上書き */
:is(#uni-popup,#mm-shelf) .uni-col-body::-webkit-scrollbar{display:block;width:7px}
:is(#uni-popup,#mm-shelf) .uni-col-body::-webkit-scrollbar-track{background:var(--surface3)}
:is(#uni-popup,#mm-shelf) .uni-col-body::-webkit-scrollbar-thumb{background:#9090a8;border-radius:4px}
:is(#uni-popup,#mm-shelf) .uni-col-body::-webkit-scrollbar-thumb:hover{background:#6060a0}
#uni-popup .uni-cols::-webkit-scrollbar{display:block;height:7px}
#uni-popup .uni-cols::-webkit-scrollbar-track{background:var(--surface3)}
#uni-popup .uni-cols::-webkit-scrollbar-thumb{background:#9090a8;border-radius:4px}
#uni-popup .uni-cols::-webkit-scrollbar-thumb:hover{background:#6060a0}
:is(#uni-popup,#mm-shelf) .uni-col-body{scrollbar-width:thin;scrollbar-color:#9090a8 #dddde5}
#uni-popup .uni-cols{scrollbar-width:thin;scrollbar-color:#9090a8 #dddde5}
/* ── 該当動画カラム ── */
#uni-popup .uni-col-vc{flex:0 0 280px;border-left:2px solid rgba(107,63,212,.2);background:rgba(107,63,212,.02)}
:is(#uni-popup,#mm-shelf) .uni-vc-row{padding:6px 10px;border-bottom:1px solid var(--border);cursor:pointer;display:flex;gap:8px;align-items:center}
:is(#uni-popup,#mm-shelf) .uni-vc-row:hover{background:var(--surface2)}
:is(#uni-popup,#mm-shelf) .uni-vc-thumb{width:64px;min-width:64px;height:36px;border-radius:4px;background:var(--surface3);flex-shrink:0;overflow:hidden;display:flex;align-items:center;justify-content:center}
:is(#uni-popup,#mm-shelf) .uni-vc-info{flex:1;min-width:0}
:is(#uni-popup,#mm-shelf) .uni-vc-title{font-size:11px;font-weight:600;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:1.3}
:is(#uni-popup,#mm-shelf) .uni-vc-meta{font-size:10px;color:var(--text3);margin-top:1px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
:is(#uni-popup,#mm-shelf) .uni-vc-notice{padding:7px 10px;font-size:10px;color:var(--text3);background:rgba(107,63,212,.06);border-bottom:1px solid rgba(107,63,212,.12);text-align:center;line-height:1.5}
:is(#uni-popup,#mm-shelf) .uni-vc-notice-sm{background:none;border-bottom:1px solid var(--border);color:var(--accent);font-weight:700;display:flex;align-items:center;justify-content:space-between}
:is(#uni-popup,#mm-shelf) .uni-vc-addall-btn{font-size:10px;font-weight:700;padding:2px 8px;border-radius:4px;border:1px solid rgba(59,130,246,.4);background:rgba(59,130,246,.1);color:#93c5fd;cursor:pointer;white-space:nowrap;font-family:inherit}
:is(#uni-popup,#mm-shelf) .uni-vc-addall-btn:hover{background:rgba(59,130,246,.2)}
@media(max-width:480px){#uni-popup .uni-col-vc{flex:0 0 240px}}
/* スマホの横向き（背の低い画面）: 上下の余白を詰めて高さを使う（v53.164・オーナー「もう少し高さあってもいいのかな」。inset 32px で中身が約半分になっていた） */
@media (orientation:landscape) and (max-height:560px){#uni-popup{inset:6px 10px;max-height:none}#uni-popup .uni-topbar{padding:4px 8px}#uni-popup .uni-searchbar{padding:4px 8px}#uni-popup .uni-searchbar input{padding:5px 9px}#uni-popup .uni-ftr{padding:4px 10px;min-height:36px}}
/* 行の ＋（リンクを貼る・v53.361） */
#uni-popup .uni-lkadd{flex:none;min-width:34px;min-height:28px;margin:-3px -6px -3px 8px;border:1px solid #05966966;border-radius:7px;background:#05966914;color:#059669;font-size:15px;font-weight:700;line-height:1;cursor:pointer;font-family:inherit}
#uni-popup .uni-lkadd:hover{background:#059669;color:#fff}
#uni-popup .uni-row:has(.uni-lkadd) .uni-nm{flex:1;min-width:0}
#uni-popup .uni-lknote{flex:none;padding:6px 12px;font-size:12px;font-weight:700;color:#059669;background:#05966910;border-bottom:1px solid var(--border)}
/* ── ノートに追加モード ── */
:is(#uni-popup,#mm-shelf) .uni-vc-row-nm{border-left:3px solid #059669}
:is(#uni-popup,#mm-shelf) .uni-vc-row-nm:hover{background:#05966910}
:is(#uni-popup,#mm-shelf) .uni-vc-add-btn{font-size:16px;font-weight:700;color:#059669;flex-shrink:0;padding:0 2px}
#uni-popup .uni-vid-row-nm{border-left:3px solid #059669}
#uni-popup .uni-vid-row-nm:hover{background:#05966910}
:is(#uni-popup,#mm-shelf) .uni-vc-row-added,#uni-popup .uni-vid-row-added{opacity:.6;cursor:default;border-left-color:#059669}
:is(#uni-popup,#mm-shelf) .uni-vc-row-added:hover,#uni-popup .uni-vid-row-added:hover{background:inherit}
:is(#uni-popup,#mm-shelf) .uni-vc-added-badge{font-size:9px;font-weight:700;color:#059669;background:#05966918;border:1px solid #05966940;border-radius:10px;padding:2px 6px;flex-shrink:0;white-space:nowrap}
</style>`;
    document.head.insertAdjacentHTML('beforeend', css);
    // uni-q フォーカス時にクラスを付与→保存バーを非表示（キーボード出現時のレイアウト圧迫を防ぐ）
    document.addEventListener('focusin',  e => { if (e.target?.id === 'uni-q') document.getElementById('uni-popup')?.classList.add('uni-q-focus'); });
    document.addEventListener('focusout', e => { if (e.target?.id === 'uni-q') document.getElementById('uni-popup')?.classList.remove('uni-q-focus'); });
    document.body.insertAdjacentHTML('beforeend', `
<div id="uni-bd" onclick="uniClose()"></div>
<div id="uni-popup" role="dialog" aria-modal="true">
  <div class="uni-topbar">
    <div class="uni-tabs" id="uni-tabs"></div>
    <button class="bbt" style="--bc:var(--surface2);--tc:var(--text2);flex-shrink:0" onclick="uniClose()">✕ 閉じる</button>
  </div>
  <div class="uni-searchbar"><input id="uni-q" placeholder="🔍 検索..." oninput="uniSearch(this.value)"></div>
  <div id="uni-content" style="flex:1;display:flex;flex-direction:column;min-height:0;overflow:visible"></div>
  <div class="uni-ftr">
    <span class="uni-lbl">選択中:</span>
    <div id="uni-pills" style="display:flex;gap:5px;flex-wrap:wrap"></div>
    <span class="uni-sp"></span>
    <button class="uni-clr" onclick="uniClearAll()">リセット</button>
    <span class="uni-hit" id="uni-hit">0 件</span>
    <button class="uni-save-modal-btn" onclick="window._cvCreateFromCurrentFilter?.()">カスタムビューとして保存</button>
    <button id="uni-cv-over-btn" class="uni-save-modal-btn" style="display:none;background:var(--accent);color:var(--on-accent);border-color:var(--accent)" onclick="window._cvDynSave?.()">このリストに上書き保存</button>
    <button id="uni-cv-ftr-btn" class="uni-save-modal-btn" style="display:none"></button>
  </div>
</div>
<input type="hidden" id="uni-save-name">`);
  }

  // 中のタググループの見出し（v53.095）。畳んだ状態は画面の中だけ。_secRows は描いたときの各見出しの値（「全部」で使う）
  const _secFold = {};
  const _secRows = {};
  window.uniSecFold = function (el) { const fk = el.dataset.fk; _secFold[fk] = !_secFold[fk]; _render(); };
  window.uniSecAll = function (el) {
    const r = _secRows[el.dataset.fk]; if (!r || !r.names.length) return;
    const D = _D(), isOrg = _ctx === 'org';
    const f = D ? D.f : (isOrg ? (window.orgFilters || {}) : (window.filters || {}));
    const sch = D ? 'lib' : _sch();
    const _g = _TF().gidForKey(r.k, sch); if (!_g) return;
    const set = _TF().setFor(f, _g, sch);
    const all = r.names.every(n => set.has(n));
    // 全部選んでいれば全部外す。そうでなければ全部を「選ぶ」にする（除外にしていたものも選ぶに変える）
    r.names.forEach(n => { set.delete(_TF().mkEx(n)); if (all) set.delete(n); else set.add(n); });
    if (D) { D.refresh(); _render(); return; }
    if (isOrg) window.renderOrg?.(); else { window.AF?.(); window.buildSidebarFovRows?.(); }
    _render();
  };

  const _lkKind = o => (o.filterKey === 'channel' ? 'ch' : o.filterKey === 'playlist' ? 'pl' : o.secGid ? 'tg' : '');
  window.uniLinkPick = function (el) { const fn = _linkPick, d = el.dataset; if (!fn) return; const a = [d.k, d.n, d.g]; window.uniClose(); fn(...a); };
  // ── 列HTMLビルダー ──
  function _colHtml(title, listKey, items, opts) {
    opts = opts || {};
    let arr = items.slice();
    if (_q) arr = arr.filter(r => (r.label || r.name).toLowerCase().includes(_q));
    // ゼロ件は非表示。選択中は残す
    arr = arr.filter(r => r.sel || r.ex || r.cnt > 0);
    // r.ex … 除外にしている行（押すたびに 選ぶ → 除外 → なし。v53.063）
    // r.pin … 並べ方に関わらず先頭に出す行（タグの列の「タグなし」）。r.label … 見せる名前（値は r.name のまま）
    const _pinned = arr.filter(r => r.pin);
    arr = arr.filter(r => !r.pin);
    const sortMode = (opts.sortable !== false) ? (_sort[listKey] || 'abc') : null;

    // r.warn … 選択中なのに「どの動画にも無い」「選択肢に無い」値の印（タグ列だけが付ける）
    // 値は data 属性で渡す（' を含む名前で onclick の文字列が壊れていた）
    const _mkRow = r =>
      `<div class="uni-row${r.sel ? ' on' : ''}${r.ex ? ' ex' : ''}" data-k="${_esc(opts.rowKeys && r.key ? r.key : opts.filterKey)}" data-n="${_esc(r.name)}"${r.warn && r.sel ? ' data-rm="1"' : ''} onclick="uniToggleEl(this)">` +
      `<span class="uni-nm"${r.pin && !r.sel && !r.ex ? ' style="color:var(--text3)"' : ''}>${_esc(r.label || r.name)}</span>` +
      (r.ex ? `<span class="uni-exb">除外</span>` : '') +
      (r.warn ? `<span class="uni-warn" style="font-size:10px;color:#d97706;margin-left:6px;margin-right:auto;white-space:nowrap">⚠ ${_esc(r.warn)}</span>` : '') +
      `<span class="uni-cnt">${r.cnt}</span>` +
      (_linkPick && !r.pin && _lkKind(opts) ? `<button class="uni-lkadd" data-k="${_lkKind(opts)}" data-n="${_esc(r.name)}" data-g="${_esc(opts.secGid || '')}" onclick="event.stopPropagation();uniLinkPick(this)" title="リンクを貼る" aria-label="リンクを貼る">＋</button>` : '') + `</div>`;

    let rows;
    // 「グループ別」（旧テクニックの見出し）は v52.833 で廃止
    if (sortMode === 'recent') {
      const _rfKey = listKey === 'ch' ? 'wk_recent_filter_ch' : listKey === 'pl' ? 'wk_recent_filter_pl' : null;
      const _rec = _rfKey ? (() => { try { return JSON.parse(localStorage.getItem(_rfKey) || '[]'); } catch(e) { return []; } })() : [];
      arr.sort((a,b) => { const ai=_rec.indexOf(a.name), bi=_rec.indexOf(b.name); return (ai<0?9999:ai)-(bi<0?9999:bi); });
    } else if (sortMode === 'abc') arr.sort((a,b) => a.name.localeCompare(b.name,'ja'));
    else if (sortMode === 'cnt') arr.sort((a,b) => b.cnt - a.cnt);
    // 中のタググループ（v53.095）: タグの列はタググループごとに見出しを付けて区切る。並べ方（名前順・件数順）はグループの中で効く。
    // 見出しを押すと畳める（画面の中だけ）。右の「全部」でそのグループのタグを全部選ぶ（全部選んでいれば全部外す）
    const _parts = opts.secGid && window.tagRegistry?.sectionize ? window.tagRegistry.sectionize(opts.secGid, arr.map(r => r.name)) : null;
    if (_parts && !(_parts.length === 1 && _parts[0].id == null)) {
      rows = _pinned.map(_mkRow).join('') + _parts.map(p => {
        const its = arr.filter(r => p.values.includes(r.name));   // 並べ方はこの列のまま（グループの中で）
        const fk = opts.secGid + '|' + (p.id == null ? '' : p.id);
        const fold = !_q && !!_secFold[fk];
        const allOn = its.length && its.every(r => r.sel);
        _secRows[fk] = { k: opts.filterKey, names: its.map(r => r.name) };
        return `<div class="uni-sech" data-fk="${_esc(fk)}" onclick="uniSecFold(this)" style="--c:${p.color || 'transparent'}"><span class="uni-sech-car">${fold ? '▶' : '▼'}</span><i></i>`
          + (p.id == null ? '<span>グループなし</span>' : `<span data-user-text="1">${_esc(p.name)}</span>`) + `<span class="uni-cnt" style="margin-left:4px">${its.length}</span>`
          + `<button class="uni-secall${allOn ? ' on' : ''}" data-fk="${_esc(fk)}" onclick="event.stopPropagation();uniSecAll(this)">${allOn ? '✓ 全部' : '全部'}</button></div>`
          + (fold ? '' : its.map(_mkRow).join(''));
      }).join('');
      if (!arr.length && !_pinned.length) rows = '<div style="padding:14px;color:var(--text3);font-size:11px">該当なし</div>';
    } else {
    arr = _pinned.concat(arr);
    rows = arr.length ? arr.map(_mkRow).join('') : '<div style="padding:14px;color:var(--text3);font-size:11px">該当なし</div>';
    }

    const sortSel = opts.sortable === false ? '' :
      `<select onchange="uniSetSort('${listKey}',this.value)">` +
      ((listKey === 'ch' || listKey === 'pl') ? `<option value="recent"${sortMode==='recent'?' selected':''}>最近</option>` : '') +
      `<option value="abc"${sortMode==='abc'?' selected':''}>名前順</option>` +
      `<option value="cnt"${sortMode==='cnt'?' selected':''}>件数順</option>` +
      `</select>`;
    return `<div class="uni-col${opts.narrow ? ' narrow' : ''}">
      <div class="uni-col-hdr"><span${opts.userText ? ' data-user-text="1"' : ''}>${title}</span>${sortSel}</div>
      <div class="uni-col-body">${rows}</div>
    </div>`;
  }

  // ── アクティブフィルター判定 ──
  function _hasActiveFilters() {
    const D = _D();
    if (D) return D.stateCount() > 0 || ['platform','channel','playlist'].some(k => D.f[k]?.size > 0) || _TF().hasAny(D.f, 'lib');
    const isOrg = _ctx === 'org';
    const f = isOrg ? (window.orgFilters || {}) : (window.filters || {});
    return (isOrg ? window.orgBmOnly   : window.bmOnly)   ||
           (isOrg ? window.orgMemoOnly : window.memoOnly) ||
           (isOrg ? window.orgImgOnly  : window.imgOnly)  ||
           ['platform','channel','playlist','videoIds'].some(k => f[k]?.size > 0) ||
           _TF().hasAny(f, _sch());
  }

  // ── 該当動画カラム ──
  function _mkVideoCol() {
    const raw = _ctxVideos(null);
    if (_D()) return _D().colHtml(raw);   // 該当ドリル（drills.js が同じ列の形で作る）

    const sorted = [...raw].sort((a, b) => {
      let av, bv;
      if      (_vcSort === 'title')      { av = (a.title||'').toLowerCase(); bv = (b.title||'').toLowerCase(); }
      else if (_vcSort === 'addedAt')    { av = a.addedAt||0;    bv = b.addedAt||0; }
      else if (_vcSort === 'duration')   { av = a.duration||0;   bv = b.duration||0; }
      else if (_vcSort === 'playCount')  { av = a.playCount||0;  bv = b.playCount||0; }
      else if (_vcSort === 'lastPlayed') { av = a.lastPlayed||0; bv = b.lastPlayed||0; }
      else return 0;
      if (av < bv) return _vcSortAsc ? -1 : 1;
      if (av > bv) return _vcSortAsc ? 1 : -1;
      return 0;
    });

    const total = raw.length;
    const shown = sorted.slice(0, 50);

    const isNoteMode = !!_noteMode;
    const isVlMode = !!_vlBlockTarget;
    const isCvMode = !!_cvMode;
    const isCvCond = isCvMode && window._cvSelectionMode === 'condition';
    const isAddMode = isNoteMode || isVlMode || isCvMode;
    const addedIds = isVlMode
      ? (window._notesVlGetIds?.(_vlBlockTarget.noteId, _vlBlockTarget.path) || new Set())
      : (isNoteMode ? (window._notesGetAddedVideoIds?.(_noteMode) || new Set())
      : (isCvMode ? (window._cvGetAddedIds?.(_cvMode) || new Set()) : new Set()));
    if (isAddMode) _shownNoteVideos = sorted.filter(v => !addedIds.has(v.id)).map(v => v.id);
    else _shownNoteVideos = [];
    const rows = shown.map(v => {
      const ytId = v.ytId || ((v.pt||v.src||'youtube') === 'youtube' ? v.id : null);
      const gdId = (v.pt==='gdrive'||(v.id||'').startsWith('gd-')) ? (v.id||'').replace(/^gd-/,'') : null;
      let thumbSrc = '';
      if (ytId) {
        thumbSrc = `https://i.ytimg.com/vi/${ytId}/mqdefault.jpg`;
      } else if (gdId) {
        thumbSrc = `https://drive.google.com/thumbnail?id=${gdId}&sz=w120`;
      } else if (v.thumb) {
        thumbSrc = v.thumb;
      }
      const gdAttr = gdId ? ` data-gdid="${gdId}"` : '';
      const thumb = thumbSrc
        ? `<img src="${thumbSrc}"${gdAttr} loading="lazy" style="width:100%;height:100%;object-fit:cover;border-radius:3px" onerror="this.style.display='none';this.parentNode.innerHTML='<span style=\\'font-size:12px;color:var(--text3)\\'>▶</span>'">`
        : `<span style="font-size:12px;color:var(--text3)">▶</span>`;
      const isAdded = isAddMode && addedIds.has(v.id);
      const onclick = (!isAdded && !isCvCond) ? `window._uniVideoClick('${_esc(v.id)}')` : '';
      const rowClass = isAddMode
        ? 'uni-vc-row uni-vc-row-nm' + (isAdded ? ' uni-vc-row-added' : '')
        : 'uni-vc-row';
      const indicator = isCvCond
        ? ''
        : (isAddMode
          ? (isAdded ? `<span class="uni-vc-added-badge">✓ 追加済み</span>` : `<span class="uni-vc-add-btn">＋</span>`)
          : '');
      return `<div class="${rowClass}" onclick="${onclick}">
        <div class="uni-vc-thumb">${thumb}</div>
        <div class="uni-vc-info">
          <div class="uni-vc-title">${_esc(v.title||'')}</div>
          <div class="uni-vc-meta">${_esc(v.channel||v.ch||'')}</div>
        </div>${indicator}
      </div>`;
    }).join('');

    const addableCount = _shownNoteVideos.length;
    const addAllBtn = isAddMode && !isCvCond && !_linkPick && addableCount > 0
      ? `<button class="uni-vc-addall-btn" onclick="window._uniAddAllToNote()">📌 手動で選択（${addableCount}件）</button>`
      : '';
    const saveVlBtn = (isVlMode || isCvCond)
      ? `<button class="uni-vc-addall-btn" style="background:var(--surface2);color:var(--text2);border:1px solid var(--border)" onclick="${isVlMode ? 'window._uniSaveVlBlockFilter()' : 'window._cvSaveDynamic()'}">🔄 現在の条件で保存</button>`
      : '';
    // 件数の後ろに合計時間を出す（書式は一覧の件数バーと共通）。
    // 数えるのは表示中の50件ではなく、条件に一致した全件(raw)。
    const durLbl = window._wkTotalDurLabel?.(raw) || '';
    const notice = total > 50
      ? `<div class="uni-vc-notice">上位50件を表示中（全${total}件${durLbl}）${addAllBtn}${saveVlBtn}</div>`
      : total === 0
      ? `<div class="uni-vc-notice">条件に一致する動画がありません${saveVlBtn}</div>`
      : `<div class="uni-vc-notice uni-vc-notice-sm"><span>${total}件${durLbl}</span>${addAllBtn}${saveVlBtn}</div>`;

    const colHeader = isVlMode ? '📋 リスト編集' : (_linkPick ? '該当動画' : isNoteMode ? 'ノートに追加' : (isCvMode ? 'ビューに追加' : '該当動画'));
    const sortSel = `<span style="display:flex;align-items:center;gap:2px">
      <select onchange="window._uniVcSortKey(this.value)" style="font-size:10px;border:1px solid var(--border);border-radius:4px;padding:2px 4px;background:var(--surface);color:var(--text2);font-family:inherit">
        <option value="addedAt"   ${_vcSort==='addedAt'   ?'selected':''}>追加日</option>
        <option value="title"     ${_vcSort==='title'     ?'selected':''}>名前</option>
        <option value="duration"  ${_vcSort==='duration'  ?'selected':''}>長さ</option>
        <option value="playCount" ${_vcSort==='playCount' ?'selected':''}>再生回数</option>
        <option value="lastPlayed"${_vcSort==='lastPlayed'?'selected':''}>最近再生</option>
      </select>
      <button onclick="window._uniVcSortDir()" style="font-size:10px;padding:2px 5px;border:1px solid var(--border);border-radius:4px;background:var(--surface);color:var(--text2);cursor:pointer;font-family:inherit">${_vcSortAsc ? '↑' : '↓'}</button>
    </span>`;
    return `<div class="uni-col uni-col-vc">
      <div class="uni-col-hdr"><span>${colHeader}</span>${sortSel}</div>
      <div class="uni-col-body">${notice}${rows || '<div style="padding:20px;text-align:center;color:var(--text3);font-size:11px">フィルターを選択すると<br>動画が表示されます</div>'}</div>
    </div>`;
  }

  function _rebuildVideoCol() {
    _noteNotify();
    const existing = document.querySelector('#uni-popup .uni-col-vc');
    if (!existing) return;
    const tmp = document.createElement('div');
    tmp.innerHTML = _mkVideoCol();
    existing.replaceWith(tmp.firstElementChild);
    window.loadGdriveCardThumbs?.();
  }

  // フィルタ条件問わず動画列までスクロール（uniOpenFor* で使用）
  function _forceScrollToVidCol() {
    const cols = document.querySelector('#uni-popup .uni-cols');
    if (!cols) return;
    cols.scrollTo({ left: cols.scrollWidth, behavior: 'smooth' });
    _autoScrolled = true;
  }
  function _scrollToVidCol() {
    if (_autoScrolled) return;
    if (!_hasActiveFilters()) return;
    _autoScrolled = true;
    setTimeout(() => {
      const cols = document.querySelector('#uni-popup .uni-cols');
      if (cols) cols.scrollTo({ left: cols.scrollWidth, behavior: 'smooth' });
    }, 60);
  }

  // ── レンダリング ──
  function _badges(ctx) {
    const c = ctx || _ctx;
    if (c === 'drill') {
      const D = window._drillUni; if (!D) return { state: 0, src: 0, tag: 0, video: 0 };
      const f = D.f;
      return { state: D.stateCount(), src: (f.platform?.size || 0) + (f.channel?.size || 0) + (f.playlist?.size || 0),
        tag: _TF().groups().reduce((n, g) => n + _TF().selected(f, g.id, 'lib').size, 0), video: 0 };
    }
    const isOrg = c === 'org';
    const f = isOrg ? (window.orgFilters || {}) : (window.filters || {});
    const stateN = ((isOrg ? window.orgBmOnly : window.bmOnly) ? 1 : 0)
      + ((isOrg ? window.orgMemoOnly : window.memoOnly) ? 1 : 0)
      + ((isOrg ? window.orgImgOnly : window.imgOnly) ? 1 : 0);
    const srcN = (f.platform?.size || 0) + (f.channel?.size || 0) + (f.playlist?.size || 0);
    const tagN = _TF().groups().reduce((n, g) => n + _TF().selected(f, g.id, isOrg ? 'org' : 'lib').size, 0);
    const vidN = f.videoIds?.size || 0;
    return { state: stateN, src: srcN, tag: tagN, video: vidN };
  }

  function _render() {
    _noteNotify();
    // タイトルタブのクエリをグローバルに同期（filter.js の filt() が参照する）
    const D = _D();
    if (!D) window._uniVideoQ = _queries['video'] || '';   // ドリルの窓はライブラリのタイトル検索に触らない
    const isOrg = _ctx === 'org';
    const f = D ? D.f : isOrg ? (window.orgFilters || {}) : (window.filters || {});
    const tabsEl = document.getElementById('uni-tabs');
    const bd = _badges();
    const _tsTabVis = key => { const ts = window.tagSettings || []; const s = ts.find(t => t.key === key); return s ? s.visible !== false : true; };
    // タグのタブは、枠に出すグループが1つでもあれば出す（新しいタググループだけでも出す）
    const _R0 = window.tagRegistry;
    const _tagTabVisible = _R0
      ? _R0.slots().some(g => g && (g.store === 'map' || (['tb', 'cat', 'pos', 'tags'].includes(g.store) && _tsTabVis(g.store))))
      : (_tsTabVis('tb') || _tsTabVis('cat') || _tsTabVis('pos') || _tsTabVis('tags'));
    const _visibleMain = MAIN.filter(m => (m.k !== 'tag' || _tagTabVisible) && !(D && m.k === 'video') && !(_linkPick && m.k === 'state'));
    tabsEl.innerHTML = _visibleMain.map(m =>
      `<div class="uni-tab${_tab===m.k?' on':''}" onclick="uniSetTab('${m.k}')">${m.label}${bd[m.k]?`<span class="uni-bdg">${bd[m.k]}</span>`:''}</div>`
    ).join('');

    const content = document.getElementById('uni-content');
    // スクロール位置を保存（content.innerHTML置換でリセットされるのを防ぐ）
    const _savedColScrolls = [...content.querySelectorAll('.uni-col-body')].map(el => el.scrollTop);
    const _restoreColScrolls = () => {
      content.querySelectorAll('.uni-col-body').forEach((el, i) => {
        if (_savedColScrolls[i]) el.scrollTop = _savedColScrolls[i];
      });
    };

    if (_tab === 'state') {
      // ══ 1列目: ブックマーク・メモ・画像（進捗ランク・最終カウント日は v52.890 で廃止）══
      // マーク（★・Next・ドリル）と習得は v52.876 から普通のタググループ。タグのタブで絞る。
      const markItems = D ? D.stateItems(_ctxVideos) : [
        { name:'📌 ブックマーク', cnt:_ctxVideos('bm').filter(v=>v.bm || (v.bookmarks && v.bookmarks.length)).length,    sel:!!(isOrg ? window.orgBmOnly : window.bmOnly),       key:'@bm'    },
        { name:'💬 メモあり', cnt:_ctxVideos('memo').filter(v=>v.memo && String(v.memo).trim()).length,                 sel:!!(isOrg ? window.orgMemoOnly : window.memoOnly), key:'@memo'},
        { name:'🖼 画像あり', cnt:_ctxVideos('img').filter(v=>v.img || (v.snapshots && v.snapshots.length)).length,     sel:!!(isOrg ? window.orgImgOnly : window.imgOnly),  key:'@img' }
      ];


      const mkCol1 = () => {
        const grpLabel = s => `<div style="padding:6px 12px 2px;font-size:9px;font-weight:800;color:var(--accent);letter-spacing:.5px">${s}</div>`;
        const divider = '<div style="height:1px;background:var(--border);margin:6px 0"></div>';
        let markArr = markItems.slice();
        if (_q) markArr = markArr.filter(r => r.name.toLowerCase().includes(_q));
        markArr = markArr.filter(r => r.sel || r.cnt > 0);
        const markRows = markArr.map(r =>
          `<div class="uni-row${r.sel?' on':''}" onclick="uniToggle('${r.key}','')"><span>${_esc(r.name)}</span><span class="uni-cnt">${r.cnt}</span></div>`
        ).join('');

        const sections = [];
        if (markRows) sections.push(markRows);

        const colHdr   = D ? 'ループ' : 'その他';

        return `<div class="uni-col">
          <div class="uni-col-hdr"><span>${colHdr}</span></div>
          <div class="uni-col-body">
            ${sections.join(divider)}
          </div>
        </div>`;
      };

      // ══ 「保存した検索条件」列はカスタムビューに統合したため撤去（v52.594） ══

      // ══ 最近みた動画 TOP 15 ══
      const mkCol3 = () => {
        const recents = JSON.parse(localStorage.getItem('wk_recent_views') || '[]').slice(0, 15);
        const rows = recents.length ? recents.map((v, i) => {
          const _gdId = (v.id||'').startsWith('gd-') ? (v.id).replace('gd-', '') : '';
          const thumb = v.ytId
            ? `<img src="https://i.ytimg.com/vi/${v.ytId}/mqdefault.jpg" style="width:100%;height:100%;object-fit:cover" loading="lazy">`
            : _gdId
            ? `<img src="https://drive.google.com/thumbnail?id=${_gdId}&sz=w320" style="width:100%;height:100%;object-fit:cover" loading="lazy">`
            : '';
          return `<div class="uni-rc-item" onclick="window.openVPanel?.('${v.id}');uniClose()">
            <span class="uni-rc-rank">${i+1}</span>
            <div class="uni-rc-thumb">${thumb}<span class="uni-rc-play">▶</span></div>
            <div class="uni-rc-info"><div class="uni-rc-title">${_esc(v.title)}</div><div class="uni-rc-meta">${_esc(v.channel||'')}</div></div>
          </div>`;
        }).join('') : '<div style="padding:20px 12px;text-align:center;color:var(--text3);font-size:11px">まだ視聴した動画はありません</div>';
        return `<div class="uni-col wide">
          <div class="uni-col-hdr"><span>最近みた動画 TOP 15</span></div>
          <div class="uni-col-body">${rows}</div>
        </div>`;
      };

      content.innerHTML = D ? `<div class="uni-cols">${mkCol1()}${_mkVideoCol()}</div>` : `<div class="uni-cols">${mkCol1()}${mkCol3()}</div>`;
      _restoreColScrolls();
      window.loadGdriveCardThumbs?.();
    }

    else if (_tab === 'src') {
      // Source
      const srcCtx = _ctxVideos('platform');
      const srcItems = [['youtube','YouTube'],['vimeo','Vimeo'],['gdrive','GDrive'],['x','X']].map(([v,l]) => ({
        name: l,
        cnt: srcCtx.filter(x => (x.pt||x.src||'youtube') === v).length,
        sel: !!f.platform?.has(v), ex: _TF().stateOf(f.platform, v) === 'ex',
        val: v
      }));
      // 特殊: platform は label と値が異なる
      const mkSrcCol = () => {
        let arr = srcItems.slice();
        if (_q) arr = arr.filter(r => r.name.toLowerCase().includes(_q));
        arr = arr.filter(r => r.sel || r.ex || r.cnt > 0);
        const rows = arr.length ? arr.map(r =>
          `<div class="uni-row${r.sel?' on':''}${r.ex?' ex':''}" onclick="uniToggle('platform','${r.val}')">
            <span class="uni-nm">${_esc(r.name)}</span>${r.ex ? '<span class="uni-exb">除外</span>' : ''}<span class="uni-cnt">${r.cnt}</span>
          </div>`
        ).join('') : '<div style="padding:14px;color:var(--text3);font-size:11px">該当なし</div>';
        return `<div class="uni-col narrow"><div class="uni-col-hdr"><span>Source</span></div><div class="uni-col-body">${rows}</div></div>`;
      };

      // Channel / Playlist
      const chCtx = _ctxVideos('channel');
      const chMap = {};
      chCtx.forEach(v => { const k = v.channel || v.ch; if (k) chMap[k] = (chMap[k]||0)+1; });
      [...(f.channel||[])].forEach(v => { v = _TF().baseOf(v); if (!(v in chMap)) chMap[v] = 0; });
      const chItems = Object.entries(chMap).map(([n,c]) => ({ name:n, cnt:c, sel:f.channel?.has(n), ex:_TF().stateOf(f.channel, n) === 'ex' }));

      const plCtx = _ctxVideos('playlist');
      const plMap = {};
      plCtx.forEach(v => { if (v.pl) plMap[v.pl] = (plMap[v.pl]||0)+1; });
      [...(f.playlist||[])].forEach(v => { v = _TF().baseOf(v); if (!(v in plMap)) plMap[v] = 0; });
      const plItems = Object.entries(plMap).map(([n,c]) => ({ name:n, cnt:c, sel:f.playlist?.has(n), ex:_TF().stateOf(f.playlist, n) === 'ex' }));

      content.innerHTML = `<div class="uni-cols">
        ${mkSrcCol()}
        ${_colHtml('Channel', 'ch', chItems, { filterKey:'channel' })}
        ${_colHtml('Playlist', 'pl', plItems, { filterKey:'playlist' })}
        ${_mkVideoCol()}
      </div>`;
      _restoreColScrolls();
      _scrollToVidCol();
      window.loadGdriveCardThumbs?.();
    }

    else if (_tab === 'video') {
      const vids = _ctxVideos('videoIds').filter(v => {
        if (!_q) return true;
        return (v.title || '').toLowerCase().includes(_q)
          || (v.channel || v.ch || '').toLowerCase().includes(_q);
      });
      const vidAddedIds = _noteMode ? (window._notesGetAddedVideoIds?.(_noteMode) || new Set()) : new Set();
      const cvAddedIds = _cvMode ? (window._cvGetAddedIds?.(_cvMode) || new Set()) : new Set();
      const selSet = (!_noteMode && !_vlBlockTarget && !_cvMode) ? ((isOrg ? window.orgFilters : window.filters)?.videoIds || new Set()) : new Set();
      const allSel = vids.length > 0 && vids.every(v => selSet.has(v.id));
      const selCount = vids.filter(v => selSet.has(v.id)).length;
      // store current list for _uniVidSelAll
      window._uniCurVidIds = vids.map(v => v.id);

      const hdr = _vlBlockTarget
        ? `<div class="uni-vid-sel-hdr">
            <span style="color:var(--text3)">タイトル条件:</span>
            <span style="color:${_q ? 'var(--accent)' : 'var(--text3)'};font-weight:${_q ? '700' : '400'}">${_q ? `"${_esc(_q)}"` : '(未設定)'}</span>
            <span style="flex:1"></span>
            <button onclick="window._uniSaveVlBlockFilter()"
              style="font-size:10px;padding:3px 10px;border-radius:6px;border:1px solid var(--accent);background:var(--accent);color:var(--on-accent);cursor:pointer;font-family:inherit">
              💾 動的条件で保存
            </button>
           </div>`
        : (!_noteMode && !_cvMode
          ? `<div class="uni-vid-sel-hdr">
              <span>${vids.length}件${selCount ? ` · <b style="color:var(--accent)">${selCount}件選択中</b>` : ''}</span>
              <span style="flex:1"></span>
              <button onclick="window._uniVidSelAll(${allSel})"
                style="font-size:10px;padding:3px 10px;border-radius:6px;border:1px solid var(--border);background:var(--surface);color:var(--text2);cursor:pointer;font-family:inherit">
                ${allSel ? '全解除' : '全選択'}
              </button>
             </div>`
          : '');

      const rows = vids.length
        ? vids.map(v => {
            const ytId = v.ytId || ((v.pt || v.src || 'youtube') === 'youtube' ? v.id : null);
            const _gdId = (!ytId && (v.pt === 'gdrive' || (v.id||'').startsWith('gd-'))) ? (v.id||'').replace(/^gd-/,'') : '';
            const thumb = ytId
              ? `<img src="https://i.ytimg.com/vi/${ytId}/default.jpg" loading="lazy" style="width:100%;height:100%;object-fit:cover;display:block;border-radius:4px">`
              : _gdId
              ? `<img src="https://drive.google.com/thumbnail?id=${_gdId}&sz=w120" loading="lazy" style="width:100%;height:100%;object-fit:cover;display:block;border-radius:4px">`
              : '▶';
            const isVidAdded = !!_noteMode && vidAddedIds.has(v.id);
            const isVidCvAdded = !!_cvMode && cvAddedIds.has(v.id);
            const isSel = selSet.has(v.id);
            const vidOnclick = _noteMode || _vlBlockTarget || _cvMode
              ? ((!isVidAdded && !isVidCvAdded) ? `window._uniVideoClick('${_esc(v.id)}')` : '')
              : `window._uniVidToggle('${_esc(v.id)}')`;
            const vidRowClass = _noteMode
              ? 'uni-vid-row uni-vid-row-nm' + (isVidAdded ? ' uni-vid-row-added' : '')
              : _cvMode
              ? 'uni-vid-row uni-vid-row-nm' + (isVidCvAdded ? ' uni-vid-row-added' : '')
              : 'uni-vid-row' + (isSel ? ' on' : '');
            const vidIndicator = _noteMode
              ? (isVidAdded ? `<span class="uni-vc-added-badge">✓ 追加済み</span>` : `<span class="uni-vc-add-btn">＋</span>`)
              : _cvMode
              ? (isVidCvAdded ? `<span class="uni-vc-added-badge">✓ 追加済み</span>` : `<span class="uni-vc-add-btn">＋</span>`)
              : _vlBlockTarget ? `<span class="uni-vc-add-btn">＋</span>`
              : (isSel ? `<span style="color:var(--accent);font-size:14px;flex-shrink:0">✓</span>` : '');
            return `<div class="${vidRowClass}" onclick="${vidOnclick}">
              <div class="uni-vid-thumb">${thumb}</div>
              <div class="uni-vid-info">
                <div class="uni-vid-title">${_esc(v.title || '')}</div>
                <div class="uni-vid-meta">${_esc(v.channel || v.ch || '')} · ${_esc(v.pl || '')}</div>
              </div>${vidIndicator}
            </div>`;
          }).join('')
        : '<div style="padding:24px;text-align:center;color:var(--text3);font-size:12px">一致する動画がありません</div>';
      content.innerHTML = `<div style="flex:1;display:flex;flex-direction:column;overflow:hidden">${hdr}<div style="flex:1;overflow-y:auto">${rows}</div></div>`;
    }

    else {
      // tag — 列 = タグ1〜4の枠に入っているグループ（段階2d。枠を入れ替えると列も付いてくる）。
      // 書く呼び名は tag-filter.js が決める（lib: tbNew/cat/posNew/tags、org: tb/action/position/tags、新しいグループはID）。
      // 候補はユーザーの選択肢（Notion 確認事項03・v52.818）。タグ4は選択肢を持たないので動画に付いている値。
      // 今選択されている値は、選択肢から消えていても必ず出す（見えない条件を作らない）。
      // その値がどの動画にも無ければ「該当する動画なし」、選択肢に無ければ「選択肢に無い」と印を付ける。
      const _allVids = window.videos || [];
      const _FIELDS = ['tb', 'cat', 'pos', 'tags'];
      const _tsV = key => { const ts = window.tagSettings || []; const s = ts.find(t => t.key === key); return s ? s.visible !== false : true; };
      const _R = window.tagRegistry;
      const _gs = (_R ? _R.slots() : []).filter(g => g && (_FIELDS.includes(g.store) || g.store === 'map'))
        .filter(g => !_FIELDS.includes(g.store) || _tsV(g.store));
      const _mkItems = (g, src, ctx) => {
        const sel = _TF().selected(f, g.id, _sch());   // どの呼び名で入っていても選択として見せる
        const NONE = _TF().NONE;
        const names = src.filter(n => n !== NONE);
        [...sel].forEach(n => { n = _TF().baseOf(n); if (n !== NONE && !names.includes(n)) names.push(n); });
        const inOpt = new Set(src);
        const isEx = n => sel.has(_TF().mkEx(n));
        // 「タグなし」＝このグループに何も付いていない動画（v53.051）。いつも先頭。0本で選んでもいなければ出ない
        const none = { name: NONE, label: _TF().NONE_LABEL, pin: true, sel: sel.has(NONE), ex: isEx(NONE),
          cnt: ctx.filter(v => !_TF().valuesOf(v, g.id).length).length };
        return [none].concat(names.map(n => {
          const it = { name: n, cnt: ctx.filter(v => _TF().valuesOf(v, g.id).includes(n)).length, sel: sel.has(n), ex: isEx(n) };
          if (it.ex) return it;
          if (it.sel && _allVids.length && !_allVids.some(v => _TF().valuesOf(v, g.id).includes(n))) it.warn = '該当する動画なし';
          else if (it.sel && !inOpt.has(n)) it.warn = '選択肢に無い';
          return it;
        }));
      };
      const tagCols = _gs.map(g => {
        const listKey = _FIELDS.includes(g.store) ? g.store : g.id;   // 並べ替えの記憶（今の4つは今までどおり）
        const src = g.store === 'tags'
          ? [...new Set(_allVids.filter(v => !v.archived).flatMap(v => _TF().valuesOf(v, g.id)))].filter(x => x && !(g.hidden || []).includes(x)).sort()   // 選択肢に出していないものは出さない（選んでいれば _mkItems が出す）
          : g.options.slice();
        const items = _mkItems(g, src, _ctxVideos(listKey));
        return _colHtml(_esc(g.name), listKey, items, { filterKey: _TF().keyFor(g.id, _sch()), userText: true, secGid: g.id });
      }).join('');
      content.innerHTML = `<div class="uni-cols">${tagCols}${_mkVideoCol()}</div>`;
      _restoreColScrolls();
      _scrollToVidCol();
      window.loadGdriveCardThumbs?.();
    }

    if (_linkPick) content.insertAdjacentHTML('afterbegin', '<div class="uni-lknote">＋ を押すとリンクを貼ります。名前を押すと絞り込みます</div>');
    // ── Pills ──
    const pills = [];
    const _bm    = D ? false : isOrg ? window.orgBmOnly    : window.bmOnly;
    const _memo  = D ? false : isOrg ? window.orgMemoOnly  : window.memoOnly;
    const _img   = D ? false : isOrg ? window.orgImgOnly   : window.imgOnly;
    if (_bm)   pills.push(['@bm',   '📌 ブックマーク']);
    if (_memo) pills.push(['@memo', '💬 メモ']);
    if (_img)  pills.push(['@img',  '🖼 画像あり']);
    if (D) D.statePills().forEach(p => pills.push(p));
    // 除外は「− 名前」（赤）。押すと外れる（切り替えではなく、外すだけ）
    const _SRCL = { youtube: 'YouTube', vimeo: 'Vimeo', gdrive: 'GDrive', x: 'X' };
    [...(f.platform||[])].forEach(v => pills.push(['platform', v, _TF().isEx(v) ? '− ' + (_SRCL[_TF().baseOf(v)] || _TF().baseOf(v)) : v]));
    [...(f.channel ||[])].forEach(v => pills.push(['channel',  v, _TF().labelOf(v)]));
    [...(f.playlist||[])].forEach(v => pills.push(['playlist', v, _TF().labelOf(v)]));
    // タグ: すべてのグループの選択を出す（枠に無い・しまってあるグループの選択も、見えない条件にしない）
    // 「タグなし」はどのグループのことか分かるように「グループ名: タグなし」と出す
    _TF().groups().forEach(g => [..._TF().selected(f, g.id, _sch())].forEach(v => {
      const k = _TF().keyFor(g.id, _sch());
      const b = _TF().baseOf(v), x = _TF().isEx(v) ? '− ' : '';
      if (b === _TF().NONE) pills.push([k, v, x + g.name + ': ' + _TF().NONE_LABEL]); else pills.push([k, v, x + b]);
    }));
    [...(f.videoIds||[])].forEach(id => {
      const vid = (window.videos||[]).find(v => v.id === id);
      const lbl = vid?.title ? (vid.title.length > 25 ? vid.title.slice(0, 25) + '…' : vid.title) : id;
      pills.push(['videoIds', id, lbl]);
    });

    const pillsEl = document.getElementById('uni-pills');
    pillsEl.innerHTML = pills.length
      ? pills.map(([k, val, lbl]) => `<span class="uni-pill${_TF().isEx(val) ? ' ex' : ''}" data-k="${_esc(k)}" data-n="${_esc(String(val))}" onclick="${String(k).startsWith('@') || k === 'videoIds' ? 'uniToggleEl(this)' : 'uniRemoveEl(this)'}">${_esc(String(lbl !== undefined ? lbl : val))}</span>`).join('')
      : '<span style="color:var(--text3);font-size:11px">なし</span>';

    // Hit
    const hitEl = document.getElementById('uni-hit');
    if (hitEl) hitEl.textContent = D ? D.hitLabel(_ctxVideos(null)) : _ctxVideos(null).length + ' 件';

    // CVモード時はフッターの「検索条件を保存」を非表示にし、代替ボタンを表示
    const saveMdBtn = document.getElementById('uni-save-modal-btn') || document.querySelector('.uni-save-modal-btn');
    const cvFtrBtn = document.getElementById('uni-cv-ftr-btn');
    if (saveMdBtn) saveMdBtn.style.display = (_cvMode || D || _linkPick) ? 'none' : '';
    if (cvFtrBtn) {
      const isCvCondNow = !!_cvMode && window._cvSelectionMode === 'condition';
      if (_cvMode) {
        cvFtrBtn.style.display = '';
        if (isCvCondNow) {
          cvFtrBtn.textContent = '🔄 現在の条件で保存';
          cvFtrBtn.onclick = () => window._cvSaveDynamic?.();
        } else {
          const cnt = _shownNoteVideos.length;
          cvFtrBtn.textContent = `📌 手動で選択（${cnt}件）`;
          cvFtrBtn.onclick = () => window._uniAddAllToNote?.();
        }
      } else {
        cvFtrBtn.style.display = 'none';
      }
    }

    // 条件で作ったリストの「上書き保存」（v53.020）
    if (!D) window._cvDynBarSync?.();
    else { const ob = document.getElementById('uni-cv-over-btn'); if (ob) ob.style.display = 'none'; }
    // Sidebar badge sync
    _syncSidebarBadges(bd);
  }

  function _syncSidebarBadges(bd) {
    const upd = (id, n) => {
      const el = document.getElementById(id);
      if (!el) return;
      if (n) { el.style.display = 'inline-block'; el.textContent = n; }
      else   { el.style.display = 'none'; }
    };
    // Library badges
    const libBd = _ctx === 'lib' ? bd : _badges('lib');
    upd('uni-state-badge', libBd.state);
    upd('uni-src-badge',   libBd.src);
    upd('uni-tag-badge',   libBd.tag);
    upd('fs-v4-btn-badge', libBd.tag);
    // Organize badges
    const orgBd = _ctx === 'org' ? bd : _badges('org');
    upd('org-uni-state-badge', orgBd.state);
    upd('org-uni-src-badge',   orgBd.src);
    upd('org-uni-tag-badge',   orgBd.tag);
    // Drill badges
    if (window._drillUni) {
      const dBd = _ctx === 'drill' ? bd : _badges('drill');
      upd('drl-uni-state-badge', dBd.state);
      upd('drl-uni-src-badge',   dBd.src);
      upd('drl-uni-tag-badge',   dBd.tag);
    }
  }

  // ── グローバル公開 ──
  const _phMap = { video:'🔍 動画タイトル・チャンネルを検索…', src:'🔍 チャンネル・プレイリストを検索', tag:'🔍 タグの検索' };
  function _syncSearchbar(t) {
    const sb  = document.querySelector('#uni-popup .uni-searchbar');
    const inp = document.getElementById('uni-q');
    if (sb)  sb.style.display = t === 'state' ? 'none' : '';
    if (inp) {
      inp.placeholder = _phMap[t] || '🔍 検索...';
      // タイトルタブ: まだ入力がなければメイン検索バーの値を引き継ぐ
      if (t === 'video' && !_queries[t] && !_noteFresh) {
        const mainQ = window.wkSearchWord ? window.wkSearchWord() : '';
        _queries[t] = mainQ.toLowerCase();
      }
      inp.value = _queries[t] || '';
    }
    _q = _queries[t] || '';
  }
  window.uniEnsureCss = () => _inject(); // 列の部品の見た目（CSS）を、窓を開く前から使う所のため（マインドマップの動画の一覧・試作 v53.158）
  window.uniOpenForNote = function (noteId, opt) {
    _noteMode = noteId;
    _noteScope = opt && Array.isArray(opt.scope) ? opt.scope : null;
    // fresh: いまライブラリで開いているリスト・絞り込み・検索語を持ち込まず、全部の動画から選ぶ（オーナー「何のフィルターも入っていないライブラリーが表示されるべき」）。
    // ライブラリの絞り込みは控えて空にし、閉じたら控えから戻す。開いている間はリストの「前回の絞り込み」として覚えない（_uniCvEditing）
    // 閉じてから 0.9 秒の間（_noteFresh がまだ残っている）に開き直しても、ライブラリの絞り込みを持ち込まない（v53.175。前はそのまま窓に入っていた）。控えは前のもの＝ライブラリの状態
    if (opt && opt.fresh){ if (!_noteFresh) _noteFresh = _snapshotFilters(); _restoreFilters({});
      if (!_noteScope) _noteScope = (window.videos || []).filter(v => !v.archived); }
    if (opt && opt.fresh && opt.preset) _restoreFilters(opt.preset); // 前に絞った条件から始める（控えは上で取った開く前のライブラリのもの）
    _noteOnClose = opt && typeof opt.onClose === 'function' ? opt.onClose : null;
    _noteOnChange = opt && typeof opt.onChange === 'function' ? opt.onChange : null;
    _noteQ = (opt && opt.fresh && typeof opt.q === 'string') ? opt.q : '';
    _linkPick = opt && typeof opt.linkPick === 'function' ? opt.linkPick : null;
    const _lk = _linkPick && opt.linkKind !== 'v' ? opt.linkKind : '';
    _ctx = 'lib';
    _autoScrolled = !!_lk;   // チャンネル・プレイリスト・タグを選ぶときは、勝手に動画の列へ動かさない
    _inject();
    _tab = _lk === 'tg' ? 'tag' : 'src';
    document.getElementById('uni-bd').classList.add('open');
    document.getElementById('uni-popup').classList.add('open');
    _syncSearchbar(_tab);
    _render();
    // 動画追加モードでは並び替え・追加ボタンが見える動画列まで自動スクロール。リンクで選ぶ列が決まっていれば、その列へ（狭い画面）
    setTimeout(() => { if (!_lk) { _forceScrollToVidCol(); return; }
      const cols = document.querySelector('#uni-popup .uni-cols'), c = cols?.querySelector(`.uni-lkadd[data-k="${_lk}"]`)?.closest('.uni-col');
      if (c) cols.scrollLeft += (c.getBoundingClientRect().left - cols.getBoundingClientRect().left) / (window.wkZoomK?.() || 1); }, 60);
  };

  // ── vidlistブロックの条件編集モード ──
  // 開く前に window.filters と関連globalsをバックアップし、ブロックの保存済み条件をロード
  // path: ルート階層なら "5"、カラム内なら "3.0.1"（colIdx.slot.bIdx）
  window.uniOpenForVlBlock = function (noteId, path, blockFilter) {
    _vlBlockTarget = { noteId, path: String(path) };
    _ctx = 'lib';
    _autoScrolled = false;
    _vlFilterBackup = _snapshotFilters();
    _restoreFilters(blockFilter || {});
    _inject();
    _tab = 'src';
    document.getElementById('uni-bd').classList.add('open');
    document.getElementById('uni-popup').classList.add('open');
    _syncSearchbar(_tab);
    _render();
    setTimeout(() => _forceScrollToVidCol(), 60);
  };

  function _snapshotFilters() {
    const f = window.filters || {};
    const snap = {};
    Object.keys(f).forEach(k => {
      snap[k] = f[k] instanceof Set ? [...f[k]] : f[k];
    });
    snap._unwOnly = !!window.unwOnly;
    snap._watchedOnly = !!window.watchedOnly;
    snap._bmOnly = !!window.bmOnly;
    snap._memoOnly = !!window.memoOnly;
    snap.titleQ = _queries['video'] || '';
    return snap;
  }

  function _restoreFilters(snap) {
    const f = window.filters || {};
    ['tbNew','cat','posNew'].forEach(k => { if (!(k in f)) f[k] = new Set(); });
    Object.keys(f).forEach(k => {
      if (f[k] instanceof Set) {
        f[k].clear();
        const arr = snap[k];
        if (Array.isArray(arr)) arr.forEach(v => f[k].add(v));
      }
    });
    // orgFilters も同期（カスタムビュー切替時のフィルター漏れを防ぐ）
    const of = window.orgFilters;
    if (of) {
      Object.keys(of).forEach(k => {
        if (of[k] instanceof Set) {
          of[k].clear();
          const arr = snap[k];
          if (Array.isArray(arr)) arr.forEach(v => of[k].add(v));
        }
      });
    }
    // タグはどの呼び名で保存されていても、それぞれの場所の呼び名で入れる。
    // 同じ名前で写すだけだと、ライブラリの tbNew/cat/posNew が整理の表（tb/action/position）に届かなかった。
    _TF().fromPlain(snap, f, 'lib', 'lib');
    if (of) _TF().fromPlain(snap, of, 'lib', 'org');
    // boolean/スカラー系は snap に無ければ既定値へ確実にリセットする。
    window.unwOnly     = !!snap._unwOnly;
    window.watchedOnly = !!snap._watchedOnly;
    window.bmOnly      = !!snap._bmOnly;
    window.memoOnly    = !!snap._memoOnly;
    _queries['video'] = snap.titleQ || '';
    window.AF?.();
  }

  // vidlistブロックに現在のフィルタ条件を保存
  window._uniSaveVlBlockFilter = function () {
    if (!_vlBlockTarget) return;
    const snap = _snapshotFilters();
    if (typeof window._notesVlSaveFilter === 'function') {
      window._notesVlSaveFilter(_vlBlockTarget.noteId, _vlBlockTarget.path, snap);
    }
    if (_vlFilterBackup) _restoreFilters(_vlFilterBackup);
    _vlFilterBackup = null;
    _vlBlockTarget = null;
    window.uniClose?.();
  };
  window.uniOpen = function (tab, ctx) {
    _noteMode = null;
    _noteScope = null; _linkPick = null;
    _ctx = ctx || 'lib';
    _inject();
    if (tab && MAIN.some(m => m.k === tab)) _tab = tab;
    document.getElementById('uni-bd').classList.add('open');
    document.getElementById('uni-popup').classList.add('open');
    _syncSearchbar(_tab);
    _render();
  };
  window.uniClose = function () {
    // vlBlock編集モードを閉じる場合: フィルタバックアップを復元、ノートを再描画
    let vlNoteId = null;
    if (_vlBlockTarget) {
      vlNoteId = _vlBlockTarget.noteId;
      if (_vlFilterBackup) {
        _restoreFilters(_vlFilterBackup);
        _vlFilterBackup = null;
      }
      _vlBlockTarget = null;
    }
    // カスタムビュー条件編集/新規作成のフィルタバックアップを復元
    // （保存時もキャンセル時も、開く前の window.filters 状態に戻す）
    if (window._cvFilterBackup) {
      _restoreFilters(window._cvFilterBackup);
      window._cvFilterBackup = null;
    }
    _noteOnChange = null;
    if (_noteOnClose){ const cb = _noteOnClose; _noteOnClose = null; let vids = [], snap = null, on = false;
      try { vids = _ctxVideos(null); snap = _snapshotFilters(); on = _hasActiveFilters() || !!window.unwOnly || !!window.watchedOnly || !!_queries['video'] || !!(_noteQ || '').trim(); } catch (e) {}
      try { cb(vids, snap, on); } catch (e) { console.warn('[uni] onClose', e); } }
    _noteMode = null;
    _noteScope = null; _noteQ = ''; _linkPick = null;
    if (_noteFresh){ const bk = _noteFresh; _restoreFilters(bk); setTimeout(() => { if (_noteFresh === bk) _noteFresh = null; }, 900); } // 戻した後、覚える処理（0.6秒後）が走り終えるまで「編集中」のまま
    if (window._drillUni){ const h = window._drillUni.closeHook; window._drillUni.closeHook = null; window._drillUni.pick = null; if (h) h(); }
    _cvMode = null;
    document.getElementById('uni-bd')?.classList.remove('open');
    document.getElementById('uni-popup')?.classList.remove('open');
    Object.keys(_queries).forEach(k => _queries[k] = '');
    _q = '';
    const inp = document.getElementById('uni-q');
    if (inp) inp.value = '';
    // 手動追加の反映
    if (vlNoteId && typeof window._notesRerenderNote === 'function') {
      window._notesRerenderNote(vlNoteId);
    }
  };
  window.uniSetTab = function (t) {
    _queries[_tab] = _q;
    _tab = t;
    _autoScrolled = false;
    _syncSearchbar(t);
    _render();
  };
  window.uniRerender = function () { if (document.getElementById('uni-popup')) _render(); };   // 窓を開いたまま描き直す（Picks のリストに入れる／外す）
  window.uniSetSort = function (k, v) { _sort[k] = v; _saveSort(); _render(); };
  window._uniVcSortKey = function (v) { _vcSort = v; _saveSort(); _rebuildVideoCol(); };
  window._uniVcSortDir = function ()  { _vcSortAsc = !_vcSortAsc; _saveSort(); _rebuildVideoCol(); };
  window.uniSearch = function (v) {
    _q = (v||'').trim().toLowerCase();
    _queries[_tab] = _q;
    if (_tab === 'video' && !_noteMode && !_vlBlockTarget) {
      window._uniVideoQ = _q;
      window.AF?.();
      window.buildSidebarFovRows?.();
    }
    _render();
  };
  // ⚠ の付いた値（どの動画にも無い・選択肢に無い）は、押すと外すだけ（無い値を除外にしても意味が無い）
  window.uniToggleEl = function (el) { window.uniToggle(el.dataset.k, el.dataset.n, el.dataset.rm === '1'); };
  // 「選択中」の × … その値を外すだけ（切り替えない）。値は入れ物に入っているそのまま（除外は「(除外)名前」）
  window.uniRemoveEl = function (el) { window.uniToggle(el.dataset.k, el.dataset.n, true); };
  // 行を押すたびに 選ぶ → 除外 → なし（v53.063・オーナー決定 mock-filter-exclude.html の B）。
  // 動画そのものを選ぶ videoIds は今までどおり 付ける／外す の2つだけ
  function _uniStep(key, set, val, rm) {
    if (rm) { set.delete(val); return; }
    if (key === 'videoIds') { set.has(val) ? set.delete(val) : set.add(val); return; }
    _TF().cycle(set, val);
  }
  window.uniToggle = function (key, val, rm) {
    const D = _D();
    if (D) {
      if (String(key).startsWith('@')) D.toggleState(key);
      else { const _g = _TF().gidForKey(key, 'lib'); const set = _g ? _TF().setFor(D.f, _g, 'lib') : (D.f[key] || (D.f[key] = new Set())); _uniStep(key, set, val, rm); }
      D.refresh(); _render(); return;
    }
    const isOrg = _ctx === 'org';
    const f = isOrg ? (window.orgFilters || {}) : (window.filters || {});
    const refresh = isOrg ? () => window.renderOrg?.() : () => { window.AF?.(); window.buildSidebarFovRows?.(); };
    // 擬似ブール系
    if (key === '@unw')  { isOrg ? window.togOrgUnw?.()     : window.togUnw?.();     _render(); return; }
    if (key === '@wat')  { isOrg ? window.togOrgWatched?.() : window.togWatched?.(); _render(); return; }
    if (key === '@bm')   { isOrg ? window.togOrgBm?.()      : window.togBm?.();      _render(); return; }
    if (key === '@memo') { isOrg ? window.togOrgMemo?.()    : window.togMemo?.();    _render(); return; }
    if (key === '@img')   { isOrg ? window.togOrgImg?.()    : window.togImg?.();     _render(); return; }
    // Set系（タグの呼び名なら、古い呼び名に入っていた分も寄せてから切り替える）
    const _g = _TF().gidForKey(key, _sch());
    const set = _g ? _TF().setFor(f, _g, _sch()) : (f[key] || (f[key] = new Set()));
    _uniStep(key, set, val, rm);
    refresh();
    _render();
  };
  window.uniClearAll = function () {
    if (_D()) { _D().clear(); _render(); return; }
    window._uniVideoQ = '';  // clearAll() が AF() を呼ぶ前にクリアしておく
    _ctx === 'org' ? window.clearOrgFilters?.() : window.clearAll?.();
    Object.keys(_queries).forEach(k => _queries[k] = '');
    _q = '';
    const inp = document.getElementById('uni-q');
    if (inp) inp.value = '';
    _render();
  };
  window.uniSyncBadges = function () { _syncSidebarBadges(_badges()); };

  // ── 保存した検索条件: UI操作 ──
  let _currentSavedName = null;
  // 保存した検索の一覧（uniApplySaved / uniSSRename / uniSSEdit / uniSSDel / uniSSMove / uniSSMenu / uniSSSave）は v52.873 で削除。
  // 一覧は v52.594 から常に空で、描く場所も無かった。
  window.uniOpenSaveModal = function () {
    const bd = document.getElementById('uni-save-modal-bd');
    const input = document.getElementById('usm-input');
    const desc = document.getElementById('usm-desc');
    const ok = document.getElementById('usm-ok');
    if (!bd) return;
    if (_currentSavedName) {
      input.value = _currentSavedName;
      desc.textContent = '名前をそのままにすると上書き保存、変更すると別名で保存されます';
      ok.disabled = false;
      setTimeout(() => { input.select(); }, 50);
    } else {
      input.value = '';
      desc.textContent = '現在の絞り込み条件をリストとして保存します';
      ok.disabled = true;
      setTimeout(() => input.focus(), 50);
    }
    bd.classList.add('open');
  };
  window.uniCloseSaveModal = function () {
    document.getElementById('uni-save-modal-bd')?.classList.remove('open');
  };
  window.uniConfirmSaveModal = function () {
    const input = document.getElementById('usm-input');
    if (!input) return;
    const name = input.value.trim();
    if (!name) return;
    // 既存名と同じなら上書き、違えば別名保存
    const el = document.getElementById('uni-save-name');
    if (el) el.value = name;
    window.saveCurrentSearchFromInput?.('uni-save-name', _ctx === 'org');
    _currentSavedName = name;
    window.uniCloseSaveModal();
    _render();
  };
  window.uniSaveFromBar = function () {
    window.saveCurrentSearchFromInput?.('uni-save-name', _ctx === 'org');
    _render();
  };

  // popoverを外クリックで閉じる
  // モーダルをEscで閉じる / Enterで確定
  document.addEventListener('keydown', e => {
    const bd = document.getElementById('uni-save-modal-bd');
    if (!bd?.classList.contains('open')) return;
    if (e.key === 'Escape') { e.stopPropagation(); window.uniCloseSaveModal(); }
    if (e.key === 'Enter') {
      const ok = document.getElementById('usm-ok');
      if (!ok?.disabled) { e.preventDefault(); window.uniConfirmSaveModal(); }
    }
  });

  // 表示中の動画をすべてノートまたはvidlistに一括追加
  window._uniAddAllToNote = function() {
    if (!_shownNoteVideos.length) return;
    if (_vlBlockTarget) {
      window._notesVlAddAllVideos?.(_vlBlockTarget.noteId, _vlBlockTarget.path, _shownNoteVideos);
      window.toast?.(`📋 ${_shownNoteVideos.length}件をリストに追加`, 1500);
      _shownNoteVideos = [];
      _render();
      return;
    }
    if (_cvMode) {
      const addedIds = window._cvGetAddedIds?.(_cvMode) || new Set();
      const toAdd = _shownNoteVideos.filter(id => !addedIds.has(id));
      if (toAdd.length) {
        // _cvBulkAdd があればまとめて1回で保存・再描画（_cvVideoClick の N 回ループは renderOrg が N 回走る O(n²) 問題）
        if (window._cvBulkAdd) {
          window._cvBulkAdd(toAdd);
        } else {
          toAdd.forEach(id => window._cvVideoClick?.(id));
        }
        window.toast?.(`📌 ${toAdd.length}件を追加しました`, 1500);
      }
      _shownNoteVideos = [];
      _render();
      return;
    }
    if (_noteMode) {
      _shownNoteVideos.forEach(id => window._notesAddFromLib?.(id, _noteMode));
      _shownNoteVideos = [];
      _render();
    }
  };

  // タイトルタブ：1件トグル選択
  window._uniVidToggle = function(id) {
    const isOrg = _ctx === 'org';
    const f = isOrg ? (window.orgFilters || {}) : (window.filters || {});
    if (!f.videoIds) f.videoIds = new Set();
    f.videoIds.has(id) ? f.videoIds.delete(id) : f.videoIds.add(id);
    (isOrg ? window.renderOrg?.() : (window.AF?.(), window.buildSidebarFovRows?.()));
    _render();
  };

  // タイトルタブ：全選択 / 全解除（現在表示中の一覧を対象）
  window._uniVidSelAll = function(currentlyAllSel) {
    const isOrg = _ctx === 'org';
    const f = isOrg ? (window.orgFilters || {}) : (window.filters || {});
    if (!f.videoIds) f.videoIds = new Set();
    const ids = window._uniCurVidIds || [];
    if (currentlyAllSel) ids.forEach(id => f.videoIds.delete(id));
    else ids.forEach(id => f.videoIds.add(id));
    (isOrg ? window.renderOrg?.() : (window.AF?.(), window.buildSidebarFovRows?.()));
    _render();
  };

  // 動画クリックの分岐
  window._uniVideoClick = function(videoId) {
    if (_vlBlockTarget) {
      window._notesVlAddVideo?.(_vlBlockTarget.noteId, _vlBlockTarget.path, videoId);
      _render();
      return;
    }
    if (_cvMode) {
      window._cvVideoClick?.(videoId);
      _render();
      return;
    }
    if (_noteMode) {
      window._notesAddFromLib?.(videoId, _noteMode);
      _render();
    } else {
      window.openVPanel?.(videoId);
      window.uniClose();
    }
  };

  window.uniOpenForCv = function(viewId) {
    _cvMode = viewId;
    _ctx = 'lib';
    _noteMode = null;
    _vlBlockTarget = null;
    // パネルを開く前の window.filters をバックアップし、閉じたら必ず復元する。
    // （条件編集の選択がマスター/カスタム表示へ漏れるのを防ぐ）
    // cvOpenConditionEditor 側で既にバックアップ済みならそれを尊重、無ければここで取る。
    if (window._cvFilterBackup == null) window._cvFilterBackup = _snapshotFilters();
    window._uniApplyHook = function() {
      window._cvApply?.();
      _cvMode = null;
      window._uniApplyHook = null;
      window.uniClose();
      return true;
    };
    _inject();
    document.getElementById('uni-bd').classList.add('open');
    document.getElementById('uni-popup').classList.add('open');
    _syncSearchbar(_tab);
    _render();
    setTimeout(() => document.getElementById('uni-q')?.focus(), 80);
  };

  window.uniCloseForCv = function() {
    _cvMode = null;
    window._uniApplyHook = null;
    window.uniClose();
  };

  // リストの条件の編集画面（新しいリストの条件選びも）が開いているか。開いている間の window.filters は
  // 編集中の条件であって、そのリストの絞り込みではない（custom-view.js が「前回の絞り込み」として覚えないために読む）
  window._uniCvEditing = () => !!_cvMode || !!_noteFresh;
  // ビュー切替時のフィルタ状態保存・復元（custom-view.js から呼ぶ）
  window._uniSnapshotFilters = _snapshotFilters;
  window._uniRestoreFilters = function(snap) { _restoreFilters(snap || {}); };
})();
