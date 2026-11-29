// ═══ タグ設定の画面（段階3b。オーナー承認済みのモック「1画面」）═══
// タグ1〜4 の枠と「未使用のタググループ」を同じ形の行で並べ、押すとその場で開く。
// 開いた中で: 名前・使う場所（入れ替え）・選択肢（足す／外す／出さない）・重複している可能性のあるタグ・検索の対象・
// ほかから選択肢をコピー・初期値に戻す。
//
// 動画には触らない（マージ・削除・「動画からも外す」は段階4の js/tag-ops.js。先にバックアップと取り消しを付ける）。
// 選択肢は「選択肢に出さない」（残したまま、タグを付ける画面・絞り込みの候補に出さない）もできる（v52.878）。
// ほかのタググループにも同じ名前があることは知らせない（オーナー「知ったこっちゃない」v52.878）。
// 書き込み先: 今の4つ（tb/cat/pos/tags）の名前・選択肢・表示は tagSettings（settings.js の入口）、
//             それ以外（枠・検索の対象・マーク／習得／新しいグループの名前と選択肢）は一覧（tag-registry.js）。
// マーク・習得は v52.876 から普通のタググループ（選択肢も自由に足し引きできる）。
// 文言にユーザーのデータ（グループ名・値）を埋め込まない。別の要素に分ける（訳せるように・名前を訳さないように）。
(function () {
  'use strict';

  const FIELDS = ['tb', 'cat', 'pos', 'tags'];
  const R = () => window.tagRegistry;
  const _esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const _isField = g => FIELDS.includes(g.store);
  const _vis = g => { if (!_isField(g)) return true; const t = (window.tagSettings || []).find(x => x.key === g.store); return t ? t.visible !== false : true; };

  // 画面の状態（保存しない）
  const S = { exp: null, unOpen: false, copy: null, dup: null, tag: null,
    pick: null, picked: new Set(), fold: {}, secMenu: null, addSec: {}, dragging: false };
  // pick … 「まとめて選ぶ」をしているタグの id、picked … 選んだタグ、fold … 畳んだタググループ（'タグid|中のid'）
  // secMenu … ⋯ を開いている中のタググループ、addSec … 選択肢を足す先（タグごと）。どれも画面の中だけ（保存しない）
  // S.tag … 開いているタグの操作 { gid, v, kind:'opt'（選択肢）|'ghost'（選択肢に無いタグ）, to（まとめ先） }

  // ── 集計 ──
  // 重複している可能性のあるタグ: 選択肢に無いのに動画に付いている値（件数つき）。
  // 「ラッソー」が選択肢にあって「ラッソーガード」が動画にだけ付いている、のような別の書き方が多い。
  // 選択肢に出していないもの（allOptions）は選択肢にあるものとして数える。
  function _issues(g) {
    const opts = new Set(g.allOptions || g.options);
    const cnt = new Map();
    (window.videos || []).forEach(v => {
      if (v.archived) return;
      R().valuesOf(v, g.id).forEach(t => { if (t && !opts.has(t)) cnt.set(t, (cnt.get(t) || 0) + 1); });
    });
    // 重複の相手（似ている選択肢）がある行を先に並べる
    const ghosts = [...cnt.entries()].sort((a, b) => (_similar(g, b[0]).length > 0) - (_similar(g, a[0]).length > 0) || b[1] - a[1]);
    return { ghosts, n: ghosts.length };
  }
  // 重複の相手: 名前を検索と同じ揃え方（カタカナ/ひらがな・長音・末尾の「ガード」等）にして、
  // 同じになる選択肢と、片方がもう片方を含む選択肢（2文字以上）。新しい判定は作らない（検索の _norm をそのまま使う）。
  function _similar(g, v) {
    const N = window._normTag || (x => String(x || '').toLowerCase());
    const k = N(v);
    if (!k) return [];
    return (g.allOptions || g.options).filter(o => {
      if (o === v) return false;
      const ko = N(o);
      if (!ko) return false;
      if (ko === k) return true;
      return Math.min(ko.length, k.length) >= 2 && (k.includes(ko) || ko.includes(k));
    }).sort((a, b) => Math.abs(N(a).length - k.length) - Math.abs(N(b).length - k.length));
  }

  // ── 描画 ──
  function render() {
    const el = document.getElementById('tag-display-settings');
    if (!el || !R()) return;
    _bind(el);
    const all = R().groups();
    const slots = R().slots();
    const ro = R().isReadOnly();
    let h = '';
    if (ro) h += `<div class="ts-warn">${_t('この一覧は新しい版のアプリで保存されています。この端末では変更できません。')}</div>`;
    // 「直前の操作: … 元に戻す」の帯は出さない（v52.884 オーナー「いらない」）。取り消しは操作の直後のトーストで行う
    h += `<div class="ts-cap">${_t('使用中のタグ')}</div><div class="ts-card">`;
    // 行の左のつかむ所（⠿）を押したまま上下に動かすと、タグ1〜4の順番を並べ替えられる（_bindDrag）
    const grip = k => ro ? '' : `<span class="ts-grip" data-grip="${k}" title="${_t('ドラッグで並べ替え')}" aria-label="${_t('ドラッグで並べ替え')}">⠿</span>`;
    // 最後に空きの行を1つ足す（タグ5〜10 を足す入口。最大 MAX_SLOTS。v53.053）
    const rows = slots.slice();
    if (!ro && rows.length < (R().MAX_SLOTS || 4) && rows[rows.length - 1] !== null) rows.push(null);
    rows.forEach((g, k) => {
      // 足すための最後の空きの行は、並べ替えの対象にしない（つかむ所も出さない）
      const extra = k >= slots.length;
      h += `<div class="${extra ? 'ts-slotnew' : 'ts-slot'}" data-k="${k}">`;
      if (!g) {
        const key = 'slot' + k, open = S.exp === key;
        h += `<div class="ts-slotrow">${extra ? '' : grip(k)}<button class="ts-row" data-act="exp" data-key="${key}"><span class="ts-num off">${_t('タグ' + (k + 1))}</span><span class="ts-unset">${_t('未設定')}</span><span class="ts-car">${open ? '▲' : '▼'}</span></button></div>`;
        if (open) h += `<div class="ts-panel">${_slotPicker(k, all)}</div>`;
      } else {
        h += _row(g, k, all, grip(k));
      }
      h += `</div>`;
    });
    h += `</div>`;
    const un = all.filter(g => g.slot < 0);
    h += `<button class="ts-cap ts-capbtn" data-act="unopen"><span>${_t('未使用のタグ（' + un.length + '）')}</span><span class="ts-car">${S.unOpen ? '▲' : '▼'}</span></button>`;
    if (S.unOpen) {
      h += `<div class="ts-card">`;
      if (!un.length) h += `<div class="ts-empty">${_t('ありません')}</div>`;
      un.forEach(g => { h += _row(g, -1, all); });
      h += `</div><div class="ts-note">${_t('付けたタグは動画に残っています。使うときは、開いて「使う場所」を選びます。')}</div>`;
      const on = R().pref('unusedCondApply') !== false;
      h += `<button class="ts-acc ts-mt" data-act="unusedcond"${ro ? ' disabled' : ''}><span class="ts-grow">`
        + `<span class="ts-block">${_t('未使用のタグの条件も、カスタムリストで効かせる')}</span>`
        + `<span class="ts-block ts-small">${_t(on ? 'カスタムリストの条件にあれば、未使用でも絞り込みに使います' : '未使用のタグの条件は、カスタムリストで無視します（条件は消しません）')}</span></span>`
        + `<span class="ts-sw${on ? ' on' : ''}"><span></span></span></button>`;
    }
    el.innerHTML = h;
  }

  function _row(g, k, all, grip) {
    const open = S.exp === g.id;
    const iss = _issues(g);
    const hidden = !_vis(g);
    const n = g.options.length, nh = (g.hidden || []).length;
    let h = (grip ? `<div class="ts-slotrow">${grip}` : '') + `<button class="ts-row" data-act="exp" data-key="${_esc(g.id)}">`
      + (k >= 0 ? `<span class="ts-num">${_t('タグ' + (k + 1))}</span>` : `<span class="ts-num off">${_t('未使用')}</span>`)
      + `<span class="ts-name" data-user-text="1">${_esc(g.name)}</span>`
      + `<span class="ts-sub">${_t(n + '個')}${nh ? `<span>${_t('・' + nh + '個は出していない')}</span>` : ''}${g.search ? '' : `<span>${_t('・検索の対象外')}</span>`}${hidden ? `<span>${_t('・非表示中')}</span>` : ''}</span>`
      + `<span class="ts-car">${open ? '▲' : '▼'}</span></button>` + (grip ? `</div>` : '');
    if (open) h += `<div class="ts-panel">${_panel(g, k, all, iss)}</div>`;
    return h;
  }

  // 空いている枠: 入れるグループを選ぶ
  function _slotPicker(k, all) {
    const cands = all.filter(g => g.slot < 0);
    let h = `<div class="ts-p">${_t('タグ' + (k + 1) + 'に使うタグを選んでください。')}</div><div class="ts-chips">`;
    cands.forEach(g => { h += `<button class="ts-chip" data-act="fillslot" data-gid="${_esc(g.id)}" data-k="${k}" data-user-text="1">${_esc(g.name)}</button>`; });
    h += `<button class="ts-chip ts-gold" data-act="newgroup" data-k="${k}">${_t('＋ 新しく作る')}</button></div>`;
    return h;
  }

  function _panel(g, k, all, iss) {
    const ro = R().isReadOnly();
    let h = '';
    // 名前と使う場所
    h += `<div class="ts-two"><div><label class="ts-lbl" for="ts-name-${_esc(g.id)}">${_t('タグの名前')}</label>`
      + `<input id="ts-name-${_esc(g.id)}" class="ts-inp" value="${_esc(g.name)}" data-user-text="1" data-chg="rename" data-gid="${_esc(g.id)}"${ro ? ' disabled' : ''}></div>`;
    h += `<div><label class="ts-lbl" for="ts-slot-${_esc(g.id)}">${_t('使う場所')}</label>`;
    {
      h += `<select id="ts-slot-${_esc(g.id)}" class="ts-sel" data-chg="slot" data-gid="${_esc(g.id)}"${ro ? ' disabled' : ''}>`
        + `<option value="-1"${k < 0 ? ' selected' : ''}>${_t('未使用')}</option>`;
      // 入れ替え相手の名前はユーザーのもの。訳させないよう、この行は画面側で言語に合わせて組み立てる
      const en = window.WK_LANG && window.WK_LANG() === 'en';
      const _sl = R().slots().slice();
      if (_sl.length < (R().MAX_SLOTS || 4) && _sl[_sl.length - 1] !== null) _sl.push(null);   // 次の空き（タグ5〜10）
      _sl.forEach((x, j) => {
        h += `<option value="${j}"${j === k ? ' selected' : ''} data-user-text="1">${en ? 'Tag ' : 'タグ'}${j + 1}${x && x.id !== g.id ? ' ⇄ ' + _esc(x.name) : ''}</option>`;
      });
      h += `</select>`;
    }
    h += `</div></div>`;
    if (!_vis(g)) {
      h += `<div class="ts-warn">${_t('このタグは表示していません（今までの「表示しない」）。')} <button class="ts-mini" data-act="show" data-store="${g.store}">${_t('表示する')}</button></div>`;
    }

    // 選択肢（v53.095: 中のタググループに分けて並べる・ドラッグで並べ替え・手動／名前順。オーナー決定 mock-tag-sections.html）
    h += `<div class="ts-lbl ts-mt">${_t('選択肢 ' + g.options.length + '個')}<span class="ts-right">${_t('タグを押すと、名前の変更・まとめる・消すができます')}</span></div>`;
    if (!ro) {
      const pick = S.pick === g.id;
      const secs = _secs(g);
      const allFold = secs.every(x => S.fold[g.id + '|' + (x.id || '')]);
      h += `<div class="ts-tbar"><button class="ts-mini${pick ? ' ts-on' : ''}" data-act="pick" data-gid="${_esc(g.id)}">${_t(pick ? '✓ まとめて選ぶ（終える）' : 'まとめて選ぶ')}</button>`
        + (g.sections.length ? `<button class="ts-mini" data-act="foldall" data-gid="${_esc(g.id)}">${_t(allFold ? 'すべて開く' : 'すべて畳む')}</button>` : '')
        + `<button class="ts-gold ts-small2" data-act="secadd" data-gid="${_esc(g.id)}">${_t('＋ タググループ')}</button></div>`;
      if (g.sections.length > 1) h += `<div class="ts-ordrow"><span>${_t('タググループの並び')}</span>${_seg('secsort', g.id, '', g.secSort)}</div>`;
      h += `<div class="ts-hint">${_t(pick ? 'タグを押して選び、下の欄からタググループへ移します。ドラッグでも動かせます。' : 'ドラッグ（スマホは長押ししてから）で並べ替え・ほかのタググループへ移せます。')}</div>`;
      h += _oldBox(g);
    }
    h += `<div class="ts-secs" data-gid="${_esc(g.id)}">`;
    _secs(g).forEach(x => { h += _secBox(g, x, iss, ro); });
    h += `</div>`;
    if (!g.options.length) h += `<span class="ts-dim">${_t('まだありません')}</span>`;
    // 選択肢に出していないもの（消してはいない。「出す」で戻る）
    if ((g.hidden || []).length) {
      h += `<div class="ts-lbl ts-mt">${_t('選択肢に出していないもの ' + g.hidden.length + '個')}</div><div class="ts-optwrap">`;
      g.hidden.forEach(o => {
        h += `<span class="ts-opt ts-hid"><span data-user-text="1">${_esc(R().optionLabel(g, o))}</span>`
          + (ro ? '' : `<button class="ts-show" data-act="unhide" data-gid="${_esc(g.id)}" data-v="${_esc(o)}">${_t('出す')}</button>`) + `</span>`;
      });
      h += `</div>`;
    }
    if (!ro) {
      h += `<div class="ts-addrow"><input id="ts-add-${_esc(g.id)}" placeholder="${_t('選択肢を追加...')}" aria-label="${_t('選択肢を追加...')}" data-key="add" data-gid="${_esc(g.id)}">`
        + (g.sections.length ? `<select id="ts-addsec-${_esc(g.id)}" class="ts-sel ts-addsec" aria-label="${_t('入れる先')}">${_secOpts(g, S.addSec[g.id] || '')}</select>` : '')
        + `<button class="ts-gold" data-act="addopt" data-gid="${_esc(g.id)}">${_t('追加')}</button></div>`;
      if (S.pick === g.id) h += _pickBar(g);
    }

    // 重複している可能性のあるタグ（押したときだけ出す。オーナー「いきなり羅列されても鬱陶しい」v52.878）
    if (iss.n) {
      const open = S.dup === g.id;
      h += `<button class="ts-acc ts-mt" data-act="dup" data-gid="${_esc(g.id)}"><span class="ts-grow">`
        + `<span class="ts-block">${_t('重複している可能性のあるタグを整理する（' + iss.n + '）')}</span></span><span class="ts-car">${open ? '▲' : '▼'}</span></button>`;
      if (open) {
        h += `<div class="ts-note">${_t('動画に付いているのに、選択肢に無いタグです。名前が似ている選択肢があれば「似ているタグ」に出します。')}</div><div class="ts-issue">`;
        iss.ghosts.forEach(([v, n]) => {
          const on = S.tag && S.tag.gid === g.id && S.tag.kind === 'ghost' && S.tag.v === v;
          const sim = _similar(g, v);
          h += `<button class="ts-irow ts-irowbtn${on ? ' on' : ''}" data-act="tagopen" data-gid="${_esc(g.id)}" data-v="${_esc(v)}"${ro ? ' disabled' : ''}>`
            + `<span><b data-user-text="1">${_esc(v)}</b> <small>${_t('（' + n + '本に付いています）')}</small>`
            + `<span class="ts-sim">` + (sim.length
              ? `${_t('似ているタグ:')} <b data-user-text="1">${_esc(sim.join('・'))}</b>`
              : `<span class="ts-simnone">${_t('似ているタグはありません')}</span>`) + `</span></span>`
            + `<span class="ts-car">${on ? '▲' : '▼'}</span></button>`;
          // 押した行のすぐ下に、そのタグの操作を出す
          if (on) h += _tagBox(g, iss);
        });
        h += `</div>`;
      }
    }

    // 検索の対象
    h += `<button class="ts-acc ts-mt" data-act="search" data-gid="${_esc(g.id)}"${ro ? ' disabled' : ''}><span class="ts-grow">`
      + `<span class="ts-block">${_t('検索の対象にする')}</span>`
      + `<span class="ts-block ts-small">${_t(g.search ? 'このタグも、ワード検索の対象になります' : 'ワード検索の対象外です（絞り込みには使えます）')}</span></span>`
      + `<span class="ts-sw${g.search ? ' on' : ''}"><span></span></span></button>`;

    // そのほかの操作
    if (!ro) {
      h += `<div class="ts-ops">`;
      h += `<button class="ts-mini" data-act="copy" data-gid="${_esc(g.id)}">${_t('ほかから選択肢をコピー')}</button>`;
      if (g.def) h += `<button class="ts-mini" data-act="defone" data-gid="${_esc(g.id)}">${_t('初期値に戻す')}</button>`;
      h += `</div>`;
    }
    if (S.copy && S.copy.to === g.id) h += _copyBox(g, all);
    return h;
  }

  // ── 中のタググループ（v53.095）──
  // 分けていなければ「すべてのタグ」1つ（並びの 手動／名前順 は付ける）。分けていれば各タググループ＋グループなし
  function _secs(g) {
    if (g.sections && g.sections.length) return g.sections;
    return [{ id: null, name: '', sort: g.uncSort, color: '', values: g.options, allValues: g.options, only: true }];
  }
  const _seg = (act, gid, sid, v) => `<span class="ts-seg"><button class="${v === 'manual' ? 'on' : ''}" data-act="${act}" data-gid="${_esc(gid)}" data-sid="${_esc(sid)}" data-v="manual">${_t('手動')}</button>`
    + `<button class="${v === 'name' ? 'on' : ''}" data-act="${act}" data-gid="${_esc(gid)}" data-sid="${_esc(sid)}" data-v="name">${_t('名前順')}</button></span>`;
  const _secName = x => x.id == null ? `<span>${_t(x.only ? 'すべてのタグ' : 'グループなし')}</span>` : `<span data-user-text="1">${_esc(x.name)}</span>`;
  function _secOpts(g, cur) {
    return g.sections.filter(x => x.id != null).map(x => `<option value="${_esc(x.id)}"${x.id === cur ? ' selected' : ''} data-user-text="1">${_esc(x.name)}</option>`).join('')
      + `<option value=""${!cur ? ' selected' : ''}>${_t('グループなし')}</option>`;
  }
  function _secBox(g, x, iss, ro) {
    const sid = x.id == null ? '' : x.id, fk = g.id + '|' + sid;
    if (x.id == null && !x.only && !x.values.length && !S.dragging) return '';
    const fold = !!S.fold[fk], pick = S.pick === g.id;
    const gripOn = !ro && x.id != null && g.secSort !== 'name';
    let h = `<div class="ts-sec${x.id == null && !x.only ? ' ts-unc' : ''}${fold ? '' : ' open'}" data-gid="${_esc(g.id)}" data-sid="${_esc(sid)}">`
      + `<div class="ts-sech">` + (x.id == null ? '' : `<span class="ts-sgrip${gripOn ? '' : ' off'}" data-sgrip="1" title="${_t('ドラッグで並べ替え')}">⠿</span>`)
      + (x.color ? `<span class="ts-sbar" style="background:${x.color}"></span>` : '')
      + `<button class="ts-sfold" data-act="fold" data-gid="${_esc(g.id)}" data-sid="${_esc(sid)}"><span class="ts-car">${fold ? '▶' : '▼'}</span>${_secName(x)} <span class="ts-scnt">${x.values.length}</span></button>`
      + `<span class="ts-sright">`
      + (pick && x.values.length ? `<button class="ts-mini ts-xs" data-act="pickall" data-gid="${_esc(g.id)}" data-sid="${_esc(sid)}">${_t('全部選ぶ')}</button>` : '')
      + (ro ? '' : _seg('ssort', g.id, sid, x.sort) + `<button class="ts-smenu" data-act="smenu" data-gid="${_esc(g.id)}" data-sid="${_esc(sid)}" aria-label="${_t('タググループの操作')}">⋯</button>`)
      + `</span></div>`;
    if (S.secMenu === fk && !ro) {
      h += `<div class="ts-secmenu">`;
      if (x.id != null) h += `<input id="ts-secname" class="ts-inp" value="${_esc(x.name)}" data-user-text="1" aria-label="${_t('タググループの名前')}"><button class="ts-gold" data-act="secrename" data-gid="${_esc(g.id)}" data-sid="${_esc(sid)}">${_t('名前を変える')}</button>`;
      h += `<button class="ts-mini" data-act="sortonce" data-gid="${_esc(g.id)}" data-sid="${_esc(sid)}"${x.sort === 'name' ? ' disabled' : ''}>${_t('いま名前順に並べる（1回だけ）')}</button>`;
      if (x.id != null) h += `<button class="ts-mini ts-danger" data-act="secdel" data-gid="${_esc(g.id)}" data-sid="${_esc(sid)}">${_t('タググループを消す')}</button>`
        + `<div class="ts-small" style="width:100%">${_t('タググループを消しても、中のタグは「グループなし」に戻るだけです（タグも動画も変わりません）。')}</div>`;
      h += `</div>`;
    }
    if (!fold) {
      h += `<div class="ts-optwrap ts-sbody${x.values.length ? '' : ' empty'}${x.sort === 'name' ? ' auto' : ''}" data-gid="${_esc(g.id)}" data-sid="${_esc(sid)}">`;
      x.values.forEach(o => {
        const lbl = R().optionLabel(g, o), on = S.tag && S.tag.kind === 'opt' && S.tag.gid === g.id && S.tag.v === o;
        const pk = pick && S.picked.has(o);
        h += `<span class="ts-opt${pk ? ' ts-picked' : ''}" data-v="${_esc(o)}">` + (ro ? `<span data-user-text="1">${_esc(lbl)}</span>`
            : `<button class="ts-optname ts-dchip${on ? ' on' : ''}" data-act="${pick ? 'pickone' : 'edit'}" data-gid="${_esc(g.id)}" data-v="${_esc(o)}" data-user-text="1">${pk ? '✓ ' : ''}${_esc(lbl)}</button>`)
          + `</span>`;
        // 押したタグの操作は、そのタグのすぐ次の行に出す（選択肢が多いと、一覧の下に出しても画面の外になるため。v52.881）
        if (on && !pick) h += `<div class="ts-tagwrap">${_tagBox(g, iss)}</div>`;
      });
      if (!x.values.length) h += `<span class="ts-empty2">${_t('ここへドラッグ（または選んで「移す」）')}</span>`;
      h += `</div>`;
    }
    return h + `</div>`;
  }
  function _pickBar(g) {
    const n = S.picked.size;
    return `<div class="ts-pickbar"><div class="ts-pickin"><span><b>${_t(n + '個')}</b> ${_t('選択中')}</span>`
      + `<select id="ts-pickto" class="ts-sel" aria-label="${_t('移す先')}">${_secOpts(g, '')}<option value="__new">${_t('＋ 新しいタググループを作って移す')}</option></select>`
      + `<button class="ts-gold" data-act="pickmove" data-gid="${_esc(g.id)}"${n ? '' : ' disabled'}>${_t('へ移す')}</button>`
      + `<button class="ts-mini" data-act="pickclear" data-gid="${_esc(g.id)}"${n ? '' : ' disabled'}>${_t('選択を外す')}</button>`
      + `<button class="ts-mini" data-act="pick" data-gid="${_esc(g.id)}">${_t('終える')}</button></div></div>`;
  }
  // 以前の「テクニックの見出し」（tagGroups・v52.833 で廃止）が残っていれば、取り込むか聞く（タグ4＝tags だけ・1回）
  function _oldHeads() { const a = window.getTagGroups ? window.getTagGroups() : []; return Array.isArray(a) ? a.filter(o => o && String(o.name || '').trim() && Array.isArray(o.techNames) && o.techNames.length) : []; }
  function _oldBox(g) {
    if (g.store !== 'tags' || R().oldHeadingsState(g.id)) return '';
    const old = _oldHeads(); if (!old.length) return '';
    const plan = R().oldHeadingsPlan(g.id, old);
    if (!plan.some(p => p.add.length)) return '';
    let h = `<div class="ts-old"><b>${_t('以前の「テクニックの見出し」が' + plan.length + 'つ残っています。')}</b>${_t('タググループとして取り込みますか？')}<table>`;
    plan.forEach(p => {
      h += `<tr><td><b data-user-text="1">${_esc(p.name)}</b></td><td>${_t(p.sameId ? '同じ名前のタググループに足す:' : '新しいタググループを作る:')} <b>${_t(p.add.length + '個')}</b> ${_t('入ります')}`
        + (p.already.length ? `<br><span class="ts-muted">${_t('もうほかのタググループに入っている' + p.already.length + '個は動かしません')}</span>` : '')
        + (p.missing.length ? `<br><span class="ts-muted">${_t('選択肢に無い' + p.missing.length + '個は入れません')}</span>` : '')
        + `</td></tr>`;
    });
    h += `</table><div class="ts-chips"><button class="ts-gold" data-act="oldimp" data-gid="${_esc(g.id)}">${_t('取り込む')}</button><button class="ts-mini" data-act="oldno" data-gid="${_esc(g.id)}">${_t('取り込まない')}</button></div>`
      + `<div class="ts-small">${_t('取り込まなくても、以前の見出しのデータは消しません。')}</div></div>`;
    return h;
  }

  // 1つのタグの操作（v52.880）。できることを全部、説明つきで並べる。
  //   選択肢のタグ   … 名前を変える／ほかのタグにまとめる／選択肢に出さない／選択肢から消す／動画からも外す
  //   選択肢に無いタグ … ほかのタグにまとめる／選択肢に入れる／動画から外す
  // まとめ先は、このタググループのどのタグでもよい（選択肢でも、動画にだけ付いている値でも）。
  function _tagBox(g, iss) {
    const t = S.tag, v = t.v, gid = _esc(g.id), ev = _esc(v);
    const cnt = new Map((iss.ghosts || []).map(([x, n]) => [x, n]));
    const all = (g.allOptions || g.options).concat([...cnt.keys()].filter(x => !(g.allOptions || g.options).includes(x)));
    const n = cnt.has(v) ? cnt.get(v) : _countOn(g, v);
    const nOf = x => (cnt.has(x) ? cnt.get(x) : _countOn(g, x));
    const choice = (act, title, desc, cls) => `<button class="ts-choice${cls ? ' ' + cls : ''}" data-act="${act}" data-gid="${gid}" data-v="${ev}"><b>${_t(title)}</b><small>${_t(desc)}</small></button>`;
    let h = `<div class="ts-confirm ts-tagbox"><div class="ts-taghead"><b data-user-text="1">${ev}</b> <span>${_t('（' + n + '本に付いています）')}</span>`
      + (t.kind === 'ghost' ? ` <small>${_t('選択肢に無いタグ')}</small>` : '') + `</div>`;
    // 名前を変える（選択肢のタグだけ）
    if (t.kind === 'opt') {
      h += `<div class="ts-do"><label class="ts-lbl" for="ts-edit-${gid}">${_t('名前を変える')}</label>`
        + `<div class="ts-addrow ts-nomt"><input id="ts-edit-${gid}" value="${ev}" data-user-text="1" data-key="edit" data-gid="${gid}" aria-label="${_t('新しい名前')}">`
        + `<button class="ts-gold" data-act="editok" data-gid="${gid}">${_t('変える')}</button></div></div>`;
      // 中のタググループ（v53.095）。並べ替えはドラッグ（「表示順」のボタンは無くした・オーナー「全然スマートじゃない」）
      if (g.sections && g.sections.length) {
        const cur = (g.sections.find(x => x.id != null && (x.allValues || x.values).includes(v)) || {}).id || '';
        h += `<div class="ts-do"><label class="ts-lbl" for="ts-tsec-${gid}">${_t('タググループ')}</label>`
          + `<select id="ts-tsec-${gid}" class="ts-sel" data-chg="tsec" data-gid="${gid}" data-v="${ev}">${_secOpts(g, cur)}</select></div>`;
      }
    }
    // ほかのタグにまとめる
    const cands = all.filter(x => x !== v);
    h += `<div class="ts-do"><label class="ts-lbl" for="ts-merge-${gid}">${_t('ほかのタグにまとめる')}</label>`;
    if (cands.length) {
      h += `<div class="ts-addrow ts-nomt"><select id="ts-merge-${gid}" class="ts-sel" data-chg="mergeto" data-gid="${gid}" aria-label="${_t('まとめ先')}">`
        + `<option value=""${t.to ? '' : ' selected'}>${_t('まとめ先を選んでください')}</option>`
        + cands.map(x => `<option value="${_esc(x)}"${x === t.to ? ' selected' : ''} data-user-text="1">${_esc(x)}（${nOf(x)}）</option>`).join('') + `</select>`
        + `<button class="ts-gold" data-act="mergeok" data-gid="${gid}"${t.to ? '' : ' disabled'}>${_t('まとめる')}</button></div>`;
      h += t.to
        ? `<div class="ts-mergeto"><b data-user-text="1">${ev}</b> → <b data-user-text="1">${_esc(t.to)}</b> <small>${_t('（' + n + '本のタグが置き換わります）')}</small></div>`
        : `<div class="ts-small">${_t('まとめると、このタグが付いている動画は、まとめ先のタグに置き換わります。')}</div>`;
    } else {
      h += `<div class="ts-small">${_t('ここには、ほかのタグがありません。')}</div>`;
    }
    h += `</div>`;
    if (t.kind === 'opt') {
      h += choice('hideopt', '選択肢に出さない', '消さずに残します。タグを付けるときや絞り込みの候補に出なくなります。あとで戻せます。')
        + choice('rmoptok', '選択肢から消す', '選択肢から消します。付いている動画のタグはそのまま残ります。')
        + (n ? choice('rmall', '動画からも外す（' + n + '本）', '選択肢から消し、付いている動画からも外します。', 'ts-danger') : '');
    } else {
      h += choice('keep', '選択肢に入れる', 'この名前のまま、選択肢に入れます。')
        + choice('rmghost', '動画から外す（' + n + '本）', '付いている動画から、このタグを外します。', 'ts-danger');
    }
    h += `<button class="ts-plain" data-act="tagclose">${_t('閉じる')}</button></div>`;
    return h;
  }

  function _copyBox(T, all) {
    const c = S.copy;
    const srcs = all.filter(o => o.id !== T.id && o.options.length);
    let h = `<div class="ts-confirm"><p>${_t('どのタグからコピーしますか？ 動画のタグには触りません。')}</p><div class="ts-chips">`;
    srcs.forEach(o => { h += `<button class="ts-chip${c.from === o.id ? ' on' : ''}" data-act="copyfrom" data-gid="${_esc(o.id)}" data-user-text="1">${_esc(o.name)}</button>`; });
    if (!srcs.length) h += `<span class="ts-dim">${_t('ありません')}</span>`;
    h += `</div>`;
    const F = c.from && all.find(o => o.id === c.from);
    if (F) {
      h += `<p>${_t('写すものを選んでください。')}</p><div class="ts-chips">`;
      F.options.forEach(v => {
        const has = T.options.includes(v), pk = c.picks.includes(v);
        h += `<button class="ts-chip${has ? ' has' : pk ? ' on' : ''}" data-act="copypick" data-v="${_esc(v)}"${has ? ' disabled' : ''}>`
          + (has ? `<span>${_t('追加済み')}</span> ` : pk ? '✓ ' : '') + `<span data-user-text="1">${_esc(v)}</span></button>`;
      });
      h += `</div>`;
    }
    h += `<div class="ts-two"><button class="ts-plain" data-act="copycancel">${_t('キャンセル')}</button>`
      + `<button class="ts-gold" data-act="copydo"${c.picks.length ? '' : ' disabled'}>${_t('選んだ' + c.picks.length + '個をコピー')}</button></div></div>`;
    return h;
  }

  // ── 書き込み（今の4つは tagSettings、それ以外は一覧）──
  const _group = id => R().group(id);
  function _addOpt(g, v) {
    if (_isField(g)) window.tagOptAdd?.(g.store, v);
    else R().addOption(g.id, v);
    R().setOptionHidden(g.id, v, false);   // 前に「出さない」にして消した名前を入れ直したときは、出す
  }
  function _removeOpt(g, v) {
    if (_isField(g)) window.tagOptRemove?.(g.store, v);
    else R().removeOption(g.id, v);
  }
  function _rename(g, v) {
    const s = String(v == null ? '' : v).trim();
    if (!s) { window.toast?.(_t('名前は空にできません')); return; }
    if (_isField(g)) window.renameTagGroup?.(g.store, s);
    else R().setName(g.id, s);
  }
  // 名前順のタググループに入れたときは、置いた場所ではなく名前の位置に入ることを知らせる
  function _noteAuto(g, sid) {
    const x = g && _secs(g).find(y => (y.id || null) === (sid || null));
    if (x && x.sort === 'name') window.toast?.(_t('名前順のタググループなので、名前の位置に入りました。'));
  }
  function _focusSecName() { const i = document.getElementById('ts-secname'); if (i) { i.focus(); i.select(); } }
  function _countOn(g, v) { return (window.videos || []).filter(x => !x.archived && R().valuesOf(x, g.id).includes(v)).length; }
  function _after() { render(); window.AF?.(); }
  // 操作が済んだら（キャンセルでも）開いていた確認を閉じて描き直す
  function _op(p) { if (!p || !p.then) return; p.then(done => { if (done) S.tag = null; render(); }); }

  function _act(a, el) {
    const gid = el.dataset.gid, g = gid ? _group(gid) : null;
    switch (a) {
      case 'exp': S.exp = S.exp === el.dataset.key ? null : el.dataset.key; S.copy = null; S.dup = null; S.tag = null; S.pick = null; S.picked = new Set(); S.secMenu = null; return render();
      case 'unopen': S.unOpen = !S.unOpen; return render();
      case 'fillslot': R().setSlot(gid, +el.dataset.k); if (g && _isField(g)) window.tagSetVisible?.(g.store, true); S.exp = gid; return _after();
      case 'newgroup': { const id = R().createGroup('', +el.dataset.k); if (id) S.exp = id; return _after(); }
      case 'show': window.tagSetVisible?.(el.dataset.store, true); return _after();
      // ── 1つのタグの操作（そのタグのすぐ下に、できることを全部並べる。v52.880）──
      // 選択肢のタグは名前を押して開く。選択肢に無いタグは行を押して開く。もう一度押すと閉じる
      case 'edit': case 'tagopen': {
        const kind = a === 'tagopen' ? 'ghost' : 'opt', v = el.dataset.v;
        const same = S.tag && S.tag.gid === gid && S.tag.v === v && S.tag.kind === kind;
        // 選択肢に無いタグは、似ている選択肢（重複の相手）をまとめ先に最初から入れておく
        S.tag = same ? null : { gid, v, kind, to: kind === 'ghost' && g ? (_similar(g, v)[0] || '') : '' };
        render();
        // 開いた操作が画面の外にあれば、見えるところまで送る
        if (!same) { const box = document.querySelector('#tag-display-settings .ts-tagbox'); if (box && box.scrollIntoView) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
        return;
      }
      case 'tagclose': S.tag = null; return render();
      // ── 中のタググループ（v53.095）。どれも一覧だけを変える（動画には触らない）──
      case 'pick': S.pick = S.pick === gid ? null : gid; S.picked = new Set(); S.tag = null; return render();
      case 'pickone': { const v = el.dataset.v; S.picked.has(v) ? S.picked.delete(v) : S.picked.add(v); return render(); }
      case 'pickall': { const x = g && _secs(g).find(y => (y.id || '') === el.dataset.sid); if (x) x.values.forEach(v => S.picked.add(v)); return render(); }
      case 'pickclear': S.picked = new Set(); return render();
      case 'pickmove': {
        if (!g || !S.picked.size) return;
        const sel = document.getElementById('ts-pickto'); let to = sel ? sel.value : '';
        if (to === '__new') { to = R().addSection(gid, ''); if (!to) return; S.secMenu = gid + '|' + to; }
        const vals = g.options.filter(v => S.picked.has(v));   // 今の並びのまま移す
        R().placeValues(gid, vals, to || null, null);
        _noteAuto(_group(gid), to || null);
        S.picked = new Set(); _after(); _focusSecName(); return;
      }
      case 'fold': { const fk = gid + '|' + (el.dataset.sid || ''); S.fold[fk] = !S.fold[fk]; return render(); }
      case 'foldall': { if (!g) return; const ks = _secs(g).map(x => gid + '|' + (x.id || '')); const all = ks.every(k => S.fold[k]); ks.forEach(k => { S.fold[k] = !all; }); return render(); }
      case 'secadd': { const id = R().addSection(gid, ''); if (id) S.secMenu = gid + '|' + id; _after(); _focusSecName(); return; }
      case 'smenu': { const fk = gid + '|' + (el.dataset.sid || ''); S.secMenu = S.secMenu === fk ? null : fk; render(); _focusSecName(); return; }
      case 'secrename': { const i = document.getElementById('ts-secname'); if (i && i.value.trim()) R().renameSection(gid, el.dataset.sid, i.value); S.secMenu = null; return _after(); }
      case 'secdel': R().removeSection(gid, el.dataset.sid); S.secMenu = null; return _after();
      case 'sortonce': R().sortSectionOnce(gid, el.dataset.sid || null); S.secMenu = null; window.toast?.(_t('名前順に並べました（手動のままなので、ここから手で直せます）')); return _after();
      case 'ssort': {
        R().setSectionSort(gid, el.dataset.sid || null, el.dataset.v);
        if (el.dataset.v === 'manual') window.toast?.(_t('手動にしました。前に手で並べた順に戻っています。ドラッグで直せます。'));
        return _after();
      }
      case 'secsort': R().setSectionsSort(gid, el.dataset.v); return _after();
      case 'oldimp': { const n = R().importOldHeadings(gid, _oldHeads()); window.toast?.(_t('以前の見出しをタググループとして取り込みました（' + n + '個）')); return _after(); }
      case 'oldno': R().declineOldHeadings(gid); window.toast?.(_t('取り込みませんでした。以前の見出しのデータは消していません。')); return _after();
      case 'rmoptok': if (g) _removeOpt(g, el.dataset.v); S.tag = null; return _after();
      // 選択肢に出さない／出す（一覧だけを変える。動画と tagSettings には触らない）
      case 'hideopt': R().setOptionHidden(gid, el.dataset.v, true); S.tag = null; window.toast?.(_t('選択肢に出さないようにしました（消していません）')); return _after();
      case 'unhide': R().setOptionHidden(gid, el.dataset.v, false); return _after();
      case 'dup': S.dup = S.dup === gid ? null : gid; S.tag = null; return render();
      // ── 動画のタグを変える操作（段階4。確かめ・バックアップ・取り消しは js/tag-ops.js が持つ）──
      case 'rmall': return _op(window.wkTagOps?.removeEverywhere(gid, el.dataset.v));
      case 'rmghost': return _op(window.wkTagOps?.removeGhost(gid, el.dataset.v));
      case 'editok': { const i = document.getElementById('ts-edit-' + gid); return _op(window.wkTagOps?.renameValue(gid, S.tag && S.tag.v, i ? i.value : '')); }
      // ほかのタグにまとめる（同じタググループのどのタグにでも。js/tag-ops.js の mergeValue）
      case 'mergeok': if (S.tag && S.tag.to) return _op(window.wkTagOps?.mergeValue(gid, S.tag.v, S.tag.to)); return;
      case 'addopt': return _addFromInput(gid);
      case 'keep': if (g) _addOpt(g, el.dataset.v); S.tag = null; window.toast?.(_t('選択肢に入れました')); return _after();
      case 'search': if (g) R().setSearch(gid, !g.search); return _after();
      case 'unusedcond': R().setPref('unusedCondApply', R().pref('unusedCondApply') === false); if (window._libViewMode === 'org') window.renderOrg?.(); return _after();
      case 'copy': S.copy = { to: gid, from: '', picks: [] }; return render();
      case 'copyfrom': { const F = _group(gid), T = _group(S.copy.to); S.copy.from = gid; S.copy.picks = F && T ? F.options.filter(v => !T.allOptions.includes(v)) : []; return render(); }
      case 'copypick': { const v = el.dataset.v, p = S.copy.picks; S.copy.picks = p.includes(v) ? p.filter(x => x !== v) : p.concat([v]); return render(); }
      case 'copycancel': S.copy = null; return render();
      case 'copydo': {
        const T = _group(S.copy.to); if (!T) return;
        const n = S.copy.picks.length;
        S.copy.picks.forEach(v => { if (!T.allOptions.includes(v)) _addOpt(T, v); });
        S.copy = null; window.toast?.(_t(n + '個をコピーしました')); return _after();
      }
      case 'defone': return _resetOne(g);
    }
  }

  function _addFromInput(gid) {
    const g = _group(gid); if (!g) return;
    const inp = document.getElementById('ts-add-' + gid);
    const v = (inp && inp.value || '').trim();
    if (!v) return;
    if (g.allOptions.includes(v)) {
      // 出していないものを打ったら、出す（二重には足さない）
      if (g.hidden.includes(v)) { R().setOptionHidden(gid, v, false); if (inp) inp.value = ''; _after(); }
      return;
    }
    _addOpt(g, v);
    // 入れる先のタググループを選んでいれば、そこへ（選んでいなければ「グループなし」の最後）
    const sel = document.getElementById('ts-addsec-' + gid), sid = sel ? sel.value : '';
    if (sid) R().placeValues(gid, [v], sid, null);
    _after();
    const again = document.getElementById('ts-add-' + gid); if (again) again.focus();
  }

  // 初期値に戻す（B: 足りない初期の選択肢を足し、名前を初期に戻す。自分で足した選択肢は残す）
  function _resetOne(g) {
    if (!g || !g.def) return;
    const d = R().DEFAULTS[g.def];
    const name = R().defaultName(g.def);
    if (_isField(g)) {
      if (d) d.vals.forEach(v => { if (!g.allOptions.includes(v)) window.tagOptAdd?.(g.store, v); });
      if (name && name !== g.name) window.renameTagGroup?.(g.store, name);
    } else if (name) {
      R().setName(g.id, name);
    }
    window.toast?.(_t('初期値に戻しました'));
    _after();
  }

  // ── ドラッグで並べ替え（タグ1〜4の行）──
  // 指でもマウスでも動くように pointer イベントで作る。つかむ所（⠿）だけが動かす入口で、
  // 行そのものを押したときは今までどおり開閉する（スクロールや開閉と取り違えない）。
  // 動かしている間は見た目だけ動かし、離したときに1回だけ一覧（moveSlot）へ書く。
  function _bindDrag(el) {
    let D = null;
    el.addEventListener('pointerdown', e => {
      const g = e.target.closest('[data-grip]');
      if (!g || !el.contains(g) || R().isReadOnly()) return;
      const box = g.closest('.ts-slot');
      const items = [...el.querySelectorAll('.ts-slot')];
      if (!box || items.length < 2) return;
      e.preventDefault();
      D = { from: +box.dataset.k, box, items, y0: e.clientY, to: +box.dataset.k,
            rects: items.map(x => x.getBoundingClientRect()), id: e.pointerId };
      try { g.setPointerCapture(e.pointerId); } catch (_) {}
      box.classList.add('ts-dragging');
    });
    el.addEventListener('pointermove', e => {
      if (!D || e.pointerId !== D.id) return;
      e.preventDefault();
      const dy = e.clientY - D.y0;
      D.box.style.transform = `translateY(${dy}px)`;
      const r = D.rects[D.from], mid = r.top + r.height / 2 + dy;
      // いまの位置 = 自分以外で、真ん中が自分の真ん中と同じか上にある行の数（相手の真ん中まで来たら入れ替わる）
      let to = 0;
      D.rects.forEach((q, i) => { if (i !== D.from && q.top + q.height / 2 <= mid) to++; });
      D.to = to;
      // 間の行をずらして、入る場所を見せる
      D.items.forEach((x, i) => {
        if (i === D.from) return;
        let s = 0;
        if (D.from < to && i > D.from && i <= to) s = -r.height;
        if (D.from > to && i >= to && i < D.from) s = r.height;
        x.style.transform = s ? `translateY(${s}px)` : '';
      });
    });
    const end = e => {
      if (!D || e.pointerId !== D.id) return;
      const { from, to, items, box } = D;
      D = null;
      items.forEach(x => { x.style.transform = ''; });
      box.classList.remove('ts-dragging');
      if (from === to) return;
      if (S.exp && /^slot\d+$/.test(S.exp)) S.exp = null;   // 空いた枠の番号で開いていたものは閉じる（番号がずれるため）
      R().moveSlot(from, to);
      _after();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  // ── ドラッグで並べ替え（タグ・中のタググループ。v53.095）──
  // タグ: マウスは少し動かしたら、指は長押し（0.35秒）してから動く（それより前に動いたらスクロール）。
  // 中のタググループ: 見出しの ⠿ を押したら動く。動かしている間は見た目だけ動かし、離したときに1回だけ一覧へ書く。
  // ほかのタググループへ落とすと、そこへ移る。名前順のタググループでは、置いた場所ではなく名前の位置に入る。
  let D = null;
  // このファイルの CSS（見た目の文字列）がブラウザの CSS を隠すので、window から読む
  const _cssEsc = x => (window.CSS && window.CSS.escape ? window.CSS.escape(x) : String(x).replace(/["\\]/g, '\\$&'));
  function _scroller(node) {
    for (let n = node && node.parentElement; n && n !== document.body; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (/(auto|scroll)/.test(cs.overflowY) && n.scrollHeight > n.clientHeight + 2) return n;
    }
    return null;
  }
  function _dragStart(e) {
    D.on = true;
    const root = document.getElementById('tag-display-settings');
    if (D.kind === 'tag') {
      const v = D.v, g = _group(D.gid);
      D.items = (S.pick === D.gid && S.picked.has(v)) ? g.options.filter(x => S.picked.has(x)) : [v];
      D.from = D.wrap.closest('.ts-sec')?.dataset.sid || '';
      S.dragging = true; S.tag = null; render();   // 「グループなし」を落とし先として出す
      const box = root && root.querySelector(`.ts-secs[data-gid="${_cssEsc(D.gid)}"]`);
      D.wrap = box && box.querySelector(`.ts-opt[data-v="${_cssEsc(v)}"]`);
      if (!D.wrap) { D = null; S.dragging = false; render(); return; }
      D.items.forEach(x => box.querySelector(`.ts-opt[data-v="${_cssEsc(x)}"]`)?.classList.add('ts-ph'));
    } else {
      D.box.classList.add('ts-sdrag');
    }
    D.sc = _scroller(root);
    const gh = document.createElement('div'); gh.className = 'ts-ghost';
    gh.textContent = D.kind === 'tag' ? D.v + (D.items.length > 1 ? ' ＋' + (D.items.length - 1) : '') : (D.box.querySelector('.ts-sfold')?.textContent || '').replace(/^[▶▼]\s*/, '');
    document.body.appendChild(gh); D.ghost = gh;
    gh.style.left = e.clientX + 'px'; gh.style.top = e.clientY + 'px';
    try { navigator.vibrate && D.touch && navigator.vibrate(15); } catch (_) {}
  }
  function _dragOver(x, y) {
    D.ghost.style.display = 'none'; const t = document.elementFromPoint(x, y); D.ghost.style.display = '';
    document.querySelectorAll('#tag-display-settings .ts-sec.ts-drop').forEach(n => n.classList.remove('ts-drop'));
    D.target = null;
    const sec = t && t.closest('#tag-display-settings .ts-sec');
    if (!sec || sec.dataset.gid !== D.gid) return;
    if (D.kind === 'sec') {
      if (sec === D.box || !sec.dataset.sid) return;
      const r = sec.getBoundingClientRect();
      sec.parentNode.insertBefore(D.box, y < r.top + r.height / 2 ? sec : sec.nextSibling);
      return;
    }
    sec.classList.add('ts-drop');
    D.target = sec.dataset.sid;
    const body = sec.querySelector('.ts-sbody'); if (!body) return;   // 畳んだタググループ: 落とすと最後に入る
    const w = t.closest('.ts-opt');
    if (w && w !== D.wrap && w.parentNode === body) {
      const r = w.getBoundingClientRect();
      body.insertBefore(D.wrap, x < r.left + r.width / 2 ? w : w.nextSibling);
    } else if (!w && D.wrap.parentNode !== body) {
      body.insertBefore(D.wrap, body.querySelector('.ts-empty2'));
    }
  }
  function _dragEnd() {
    const d = D; D = null;
    clearTimeout(d.timer);
    d.ghost && d.ghost.remove();
    S._justDragged = true; setTimeout(() => { S._justDragged = false; }, 60);
    document.querySelectorAll('#tag-display-settings .ts-drop').forEach(n => n.classList.remove('ts-drop'));
    if (d.kind === 'sec') {
      const ids = [...d.box.parentNode.querySelectorAll(':scope > .ts-sec')].map(n => n.dataset.sid).filter(Boolean);
      R().setSectionOrder(d.gid, ids);
      return _after();
    }
    S.dragging = false;
    if (d.target != null) {
      let before = null;
      if (d.wrap.parentNode && d.wrap.closest('.ts-sec')?.dataset.sid === d.target) {
        for (let n = d.wrap.nextElementSibling; n; n = n.nextElementSibling) {
          if (n.classList.contains('ts-opt') && !d.items.includes(n.dataset.v)) { before = n.dataset.v; break; }
        }
      }
      R().placeValues(d.gid, d.items, d.target || null, before);
      const g = _group(d.gid), x = g && _secs(g).find(y => (y.id || '') === d.target);
      if (x && x.sort === 'name') window.toast?.(_t(d.from === d.target ? 'このタググループは名前順なので、手では並べ替えられません。「手動」にすると並べ替えられます。' : '名前順のタググループなので、名前の位置に入りました。'));
      if (S.pick === d.gid) S.picked = new Set();
    }
    _after();
  }
  function _bindChipDrag(el) {
    // ドラッグの直後のクリック（指を離したときに出る）は、タグを開く操作にしない
    el.addEventListener('click', e => { if (S._justDragged) { e.stopPropagation(); e.preventDefault(); S._justDragged = false; } }, true);
    el.addEventListener('pointerdown', e => {
      if (D || R().isReadOnly() || (e.button != null && e.button > 0)) return;
      const chip = e.target.closest('.ts-dchip'), grip = e.target.closest('[data-sgrip]');
      if (!chip && !grip) return;
      if (grip) {
        if (grip.classList.contains('off')) { window.toast?.(_t('タググループの並びが名前順なので動かせません。「手動」にすると動かせます。')); return; }
        const box = grip.closest('.ts-sec'); if (!box) return;
        e.preventDefault();
        D = { kind: 'sec', gid: box.dataset.gid, box, touch: e.pointerType !== 'mouse', x: e.clientX, y: e.clientY };
        _dragStart(e);
        return;
      }
      const wrap = chip.closest('.ts-opt'); if (!wrap) return;
      D = { kind: 'tag', gid: chip.dataset.gid, v: chip.dataset.v, wrap, touch: e.pointerType !== 'mouse', x: e.clientX, y: e.clientY, on: false };
      if (D.touch) D.timer = setTimeout(() => { if (D && !D.on) _dragStart({ clientX: D.x, clientY: D.y }); }, 350);
    });
    if (window.__tsDragBound) return;
    window.__tsDragBound = true;
    window.addEventListener('pointermove', e => {
      if (!D) return;
      if (!D.on) {
        const dist = Math.hypot(e.clientX - D.x, e.clientY - D.y);
        if (D.touch) { if (dist > 8) { clearTimeout(D.timer); D = null; } return; }   // 長押しの前に動いた＝スクロール
        if (dist < 5) return;
        _dragStart(e); if (!D) return;
      }
      e.preventDefault();
      D.ghost.style.left = e.clientX + 'px'; D.ghost.style.top = e.clientY + 'px';
      _dragOver(e.clientX, e.clientY);
      // 端に近づいたら送る（設定の画面がスクロールする欄の中にあればその欄を、無ければ画面を）
      const top = D.sc ? D.sc.getBoundingClientRect().top : 0, bot = D.sc ? D.sc.getBoundingClientRect().bottom : innerHeight;
      const dy = e.clientY < top + 50 ? -12 : e.clientY > bot - 50 ? 12 : 0;
      if (dy) { if (D.sc) D.sc.scrollTop += dy; else window.scrollBy(0, dy); }
    }, { passive: false });
    window.addEventListener('touchmove', e => { if (D && D.on) e.preventDefault(); }, { passive: false });
    window.addEventListener('contextmenu', e => { if (D) e.preventDefault(); });
    window.addEventListener('pointerup', () => { if (!D) return; if (D.on) _dragEnd(); else { clearTimeout(D.timer); D = null; } });
    window.addEventListener('pointercancel', () => { if (D && !D.on) { clearTimeout(D.timer); D = null; } });
  }

  // ── 入力のつなぎ（1回だけ。器ごとに1つ）──
  function _bind(el) {
    if (el.__tsBound) return;
    el.__tsBound = true;
    _bindDrag(el);
    _bindChipDrag(el);
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-act]');
      if (!b || !el.contains(b) || b.disabled) return;
      e.preventDefault();
      _act(b.dataset.act, b);
    });
    el.addEventListener('change', e => {
      if (e.target.classList && e.target.classList.contains('ts-addsec')) { S.addSec[e.target.id.slice('ts-addsec-'.length)] = e.target.value; return; }
      const t = e.target, g = t.dataset.gid && _group(t.dataset.gid);
      if (!g) return;
      if (t.dataset.chg === 'rename') { _rename(g, t.value); _after(); }
      if (t.dataset.chg === 'mergeto' && S.tag) { S.tag.to = t.value; render(); }
      if (t.dataset.chg === 'tsec') { R().placeValues(g.id, [t.dataset.v], t.value || null, null); _noteAuto(_group(g.id), t.value || null); _after(); }
      if (t.dataset.chg === 'slot') {
        const k = +t.value;
        R().setSlot(g.id, k);
        if (k >= 0 && _isField(g)) window.tagSetVisible?.(g.store, true);   // 枠に入れたら見えるように
        _after();
      }
    });
    el.addEventListener('keydown', e => {
      const t = e.target;
      if (t.dataset.key === 'add' && e.key === 'Enter') { e.preventDefault(); _addFromInput(t.dataset.gid); }
      if (t.dataset.key === 'edit' && e.key === 'Enter') { e.preventDefault(); _op(window.wkTagOps?.renameValue(t.dataset.gid, S.tag && S.tag.v, t.value)); }
    });
    if (!document.getElementById('ts-style')) {
      const st = document.createElement('style'); st.id = 'ts-style'; st.textContent = CSS;
      document.head.appendChild(st);
    }
  }
  // 画面の文言（翻訳は i18n.js が表示で行う。ここでは日本語のまま返す）
  function _t(s) { return _esc(s); }

  const CSS = `
#tag-display-settings .ts-cap{font-size:12px;color:var(--text3);margin:4px 2px 6px}
#tag-display-settings .ts-capbtn{background:none;border:none;display:flex;width:100%;justify-content:space-between;padding:10px 2px 6px;font-family:inherit;cursor:pointer}
#tag-display-settings .ts-card{border-top:1px solid var(--border2)}
#tag-display-settings .ts-slot{position:relative;background:var(--surface);transition:transform .15s}
#tag-display-settings .ts-slotnew{position:relative;background:var(--surface)}
#tag-display-settings .ts-slotnew .ts-row{padding-left:27px}
#tag-display-settings .ts-slot.ts-dragging{transition:none;z-index:5;box-shadow:0 6px 20px rgba(0,0,0,.25);border-radius:8px}
#tag-display-settings .ts-slotrow{display:flex;align-items:center}
#tag-display-settings .ts-slotrow .ts-row{flex:1;min-width:0}
#tag-display-settings .ts-grip{flex-shrink:0;align-self:stretch;display:flex;align-items:center;padding:0 10px 0 2px;color:var(--text3);font-size:18px;cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none;border-bottom:1px solid var(--border2)}
#tag-display-settings .ts-dragging .ts-grip{cursor:grabbing}
#tag-display-settings .ts-row{width:100%;display:flex;align-items:center;gap:10px;background:none;border:none;border-bottom:1px solid var(--border2);padding:13px 0;text-align:left;cursor:pointer;font-family:inherit;color:var(--text)}
#tag-display-settings .ts-num{font-size:11px;font-weight:700;padding:3px 8px;border-radius:10px;background:var(--accent);color:var(--on-accent);flex-shrink:0}
#tag-display-settings .ts-num.off{background:var(--surface3);color:var(--text3)}
#tag-display-settings .ts-name{font-size:15px;font-weight:600;min-width:0;overflow-wrap:anywhere}
#tag-display-settings .ts-unset{flex:1;color:var(--text3)}
#tag-display-settings .ts-sub{font-size:11px;color:var(--text3);flex:1;white-space:nowrap}
#tag-display-settings .ts-car{font-size:11px;color:var(--text3)}
#tag-display-settings .ts-panel{padding:10px 0 16px;border-bottom:1px solid var(--border2)}
#tag-display-settings .ts-two{display:grid;grid-template-columns:1fr 1fr;gap:8px}
#tag-display-settings .ts-lbl{display:block;font-size:11px;color:var(--text3);margin-bottom:5px}
#tag-display-settings .ts-mt{margin-top:12px}
#tag-display-settings .ts-right{float:right}
#tag-display-settings .ts-inp,#tag-display-settings .ts-sel{width:100%;box-sizing:border-box;background:var(--surface2);border:1.5px solid var(--border);border-radius:8px;padding:9px 8px;font-size:14px;color:var(--text);font-family:inherit}
#tag-display-settings .ts-optwrap,#tag-display-settings .ts-chips,#tag-display-settings .ts-ops{display:flex;flex-wrap:wrap;gap:6px}
#tag-display-settings .ts-ops{margin-top:12px}
#tag-display-settings .ts-opt{display:inline-flex;align-items:center;gap:2px;background:var(--surface2);border-radius:14px;padding:4px 11px;font-size:13px}
#tag-display-settings .ts-opt button{background:none;border:none;color:var(--text3);font-size:14px;padding:2px 6px;cursor:pointer}
#tag-display-settings .ts-hid{opacity:.6;padding-right:6px}
#tag-display-settings .ts-tagbox{margin:8px 0}
#tag-display-settings .ts-tagwrap{flex:0 0 100%;width:100%}
#tag-display-settings .ts-tagwrap .ts-tagbox{margin:2px 0 6px}
#tag-display-settings .ts-taghead{font-size:14px}
#tag-display-settings .ts-taghead small{color:var(--text3);font-size:11px}
#tag-display-settings .ts-do{border-top:1px solid var(--border2);padding-top:8px}
#tag-display-settings .ts-nomt{margin-top:0}
#tag-display-settings .ts-addrow button{white-space:nowrap;flex-shrink:0}
#tag-display-settings .ts-irowbtn>.ts-car{flex:0 0 auto;min-width:0;margin-left:auto}
#tag-display-settings .ts-choice{display:flex;flex-direction:column;align-items:flex-start;gap:2px;width:100%;text-align:left;padding:9px 12px;border-radius:8px;border:1px solid var(--border);background:none;color:var(--text);cursor:pointer;font-family:inherit}
#tag-display-settings .ts-choice b{font-size:13px}
#tag-display-settings .ts-choice small{font-size:11px;color:var(--text3);line-height:1.5}
#tag-display-settings .ts-choice.ts-danger b{color:#ef4444}
#tag-display-settings .ts-irowbtn{width:100%;background:none;border:none;border-bottom:1px solid var(--border2);color:var(--text);font-family:inherit;text-align:left;cursor:pointer}
#tag-display-settings .ts-irowbtn.on{background:var(--surface2)}
#tag-display-settings .ts-sim{display:block;font-size:11px;color:var(--text2);margin-top:2px}
#tag-display-settings .ts-sim b{color:var(--accent)}
#tag-display-settings .ts-simnone{color:var(--text3)}
#tag-display-settings .ts-optname.on{font-weight:700;color:var(--accent)}
#tag-display-settings .ts-mergeto{font-size:13px}
#tag-display-settings .ts-opt .ts-show{font-size:11px;color:var(--accent);font-weight:700;margin-left:4px}
#tag-display-settings .ts-addrow{display:flex;gap:6px;margin-top:8px}
#tag-display-settings .ts-addrow input{flex:1;min-width:0;background:var(--surface2);border:1.5px solid var(--border);border-radius:8px;padding:9px 8px;font-size:14px;color:var(--text);font-family:inherit}
#tag-display-settings .ts-chip{padding:7px 12px;border-radius:16px;border:1px solid var(--border);background:none;font-size:13px;color:var(--text);cursor:pointer;font-family:inherit}
#tag-display-settings .ts-chip.on{border-color:var(--accent);color:var(--accent);font-weight:700}
#tag-display-settings .ts-chip.has{opacity:.45;cursor:default}
#tag-display-settings .ts-gold{border:1px solid #d4a73a;color:#b7791f;background:none;border-radius:8px;padding:8px 12px;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit}
#tag-display-settings .ts-gold[disabled]{opacity:.4;cursor:default}
#tag-display-settings .ts-goldtxt{color:#b7791f}
#tag-display-settings .ts-mini{padding:7px 11px;border-radius:8px;border:1px solid var(--border);background:none;font-size:12px;color:var(--text);cursor:pointer;font-family:inherit}
#tag-display-settings .ts-mini[disabled]{opacity:.35;cursor:default}
#tag-display-settings .ts-plain{padding:10px;border-radius:8px;border:1px solid var(--border);background:none;color:var(--text);cursor:pointer;font-family:inherit}
#tag-display-settings .ts-redline{width:100%;margin-top:8px;padding:9px;border-radius:8px;border:1.5px solid #ef4444;background:transparent;color:#ef4444;font-weight:700;cursor:pointer;font-family:inherit}
#tag-display-settings .ts-optname{background:none;border:none;padding:0;color:inherit;font:inherit;cursor:pointer;text-decoration:underline dotted;text-underline-offset:3px}
#tag-display-settings .ts-btns{display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end}
#tag-display-settings .ts-danger{color:#ef4444;border-color:#ef444466}
#tag-display-settings .ts-red{padding:10px;border-radius:8px;border:none;background:#ef4444;color:#fff;font-weight:700;cursor:pointer;font-family:inherit}
#tag-display-settings .ts-confirm{margin-top:10px;border:1px solid var(--border);border-radius:9px;padding:10px 12px;display:flex;flex-direction:column;gap:8px}
#tag-display-settings .ts-confirm p{margin:0;font-size:12px;color:var(--text2);line-height:1.6}
#tag-display-settings .ts-issue{border:1px solid rgba(229,196,122,.45);border-radius:9px;padding:2px 10px}
#tag-display-settings .ts-irow{display:flex;align-items:center;gap:6px;padding:8px 0;border-bottom:1px solid var(--border2);font-size:13px;flex-wrap:wrap}
#tag-display-settings .ts-irow:last-child{border-bottom:none}
#tag-display-settings .ts-irow>span{flex:1;min-width:140px}
#tag-display-settings .ts-irow small{color:var(--text3);font-size:11px}
#tag-display-settings .ts-acc{width:100%;display:flex;align-items:center;gap:10px;background:none;border:1px solid var(--border);border-radius:9px;padding:10px 12px;text-align:left;cursor:pointer;font-family:inherit;color:var(--text)}
#tag-display-settings .ts-grow{flex:1}
#tag-display-settings .ts-block{display:block;font-size:13px}
#tag-display-settings .ts-small{font-size:11px;color:var(--text3);margin-top:2px}
#tag-display-settings .ts-sw{width:36px;height:20px;border-radius:10px;background:var(--surface3);position:relative;flex-shrink:0}
#tag-display-settings .ts-sw span{position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;transition:left .15s}
#tag-display-settings .ts-sw.on{background:var(--accent)}
#tag-display-settings .ts-sw.on span{left:18px}
#tag-display-settings .ts-warn{font-size:12px;color:#b7791f;background:rgba(229,196,122,.12);border-radius:8px;padding:8px 10px;margin-top:8px;line-height:1.6}
#tag-display-settings .ts-hint,#tag-display-settings .ts-note{font-size:11px;color:var(--text3);margin-top:6px;line-height:1.5}
#tag-display-settings .ts-p{font-size:12px;color:var(--text2)}
#tag-display-settings .ts-dim{font-size:12px;color:var(--text3)}
#tag-display-settings .ts-empty{font-size:12px;color:var(--text3);padding:12px 0}
#tag-display-settings .ts-tbar{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 4px;clear:both}
#tag-display-settings .ts-tbar button{white-space:nowrap}
#tag-display-settings .ts-mini.ts-on{background:#2b6fd6;border-color:#2b6fd6;color:#fff;font-weight:700}
#tag-display-settings .ts-small2{padding:6px 11px;font-size:12px}
#tag-display-settings .ts-xs{padding:3px 8px;font-size:11px}
#tag-display-settings .ts-ordrow{display:flex;align-items:center;gap:8px;flex-wrap:wrap;font-size:12px;color:var(--text2);margin:8px 0 2px}
#tag-display-settings .ts-seg{display:inline-flex;border:1px solid var(--border);border-radius:7px;overflow:hidden;flex:none}
#tag-display-settings .ts-seg button{border:0;background:none;padding:3px 8px;font-size:11px;color:var(--text2);cursor:pointer;font-family:inherit;white-space:nowrap}
#tag-display-settings .ts-seg button.on{background:var(--accent);color:var(--on-accent);font-weight:700}
#tag-display-settings .ts-secs{display:flex;flex-direction:column;gap:8px;margin-top:8px}
#tag-display-settings .ts-sec{border:1px solid var(--border);border-radius:10px;background:var(--surface)}
#tag-display-settings .ts-sec.ts-unc{border-style:dashed}
#tag-display-settings .ts-sec.ts-sdrag{opacity:.45}
#tag-display-settings .ts-sec.ts-drop{outline:2px solid #c8831a;outline-offset:-1px}
#tag-display-settings .ts-sech{display:flex;align-items:center;gap:6px;padding:5px 6px 5px 4px;flex-wrap:wrap}
#tag-display-settings .ts-sec.open .ts-sech{border-bottom:1px solid var(--border2)}
#tag-display-settings .ts-sgrip{cursor:grab;color:var(--text3);padding:4px 6px;touch-action:none;user-select:none;-webkit-user-select:none;font-size:15px}
#tag-display-settings .ts-sgrip.off{opacity:.3;cursor:default}
#tag-display-settings .ts-sbar{width:4px;align-self:stretch;min-height:16px;border-radius:3px;flex:none}
#tag-display-settings .ts-sfold{background:none;border:0;display:flex;align-items:center;gap:6px;font-weight:700;font-size:13px;color:var(--text);cursor:pointer;font-family:inherit;padding:3px 2px;text-align:left;flex:1;min-width:120px;overflow-wrap:anywhere}
#tag-display-settings .ts-scnt{color:var(--text3);font-weight:400;font-size:12px}
#tag-display-settings .ts-sright{display:flex;align-items:center;gap:6px;margin-left:auto}
#tag-display-settings .ts-smenu{background:none;border:0;color:var(--text2);font-size:16px;padding:2px 8px;cursor:pointer}
#tag-display-settings .ts-secmenu{display:flex;gap:6px;flex-wrap:wrap;padding:8px;background:var(--surface2);border-bottom:1px solid var(--border2)}
#tag-display-settings .ts-secmenu .ts-inp{flex:1;min-width:140px;width:auto}
#tag-display-settings .ts-sbody{padding:8px;min-height:40px}
#tag-display-settings .ts-sbody.auto{background:repeating-linear-gradient(135deg,transparent 0 10px,var(--surface2) 10px 11px)}
#tag-display-settings .ts-empty2{width:100%;text-align:center;font-size:12px;color:var(--text3);border:1px dashed var(--border);border-radius:8px;padding:8px}
#tag-display-settings .ts-sbody:not(.empty) .ts-empty2{display:none}
#tag-display-settings .ts-dchip{cursor:grab;touch-action:manipulation;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
#tag-display-settings .ts-opt.ts-ph{opacity:.3}
#tag-display-settings .ts-opt.ts-picked{background:rgba(43,111,214,.14);outline:1.5px solid #2b6fd6}
#tag-display-settings .ts-opt.ts-picked .ts-dchip{color:#2b6fd6;font-weight:700;text-decoration:none}
#tag-display-settings .ts-addsec{width:auto;max-width:42%;flex:none}
#tag-display-settings .ts-pickbar{position:fixed;left:0;right:0;bottom:0;z-index:900;background:var(--surface);border-top:2px solid #2b6fd6;box-shadow:0 -4px 16px rgba(0,0,0,.15)}
#tag-display-settings .ts-pickin{max-width:760px;margin:0 auto;padding:10px 14px calc(10px + env(safe-area-inset-bottom,0px));display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:13px}
#tag-display-settings .ts-pickin b{color:#2b6fd6}
#tag-display-settings .ts-pickin .ts-sel{width:auto;max-width:100%;padding:7px 8px;font-size:13px}
#tag-display-settings .ts-old{border:1px solid #d4a73a;background:rgba(229,196,122,.12);border-radius:10px;padding:10px 12px;margin:10px 0 4px;font-size:12.5px;line-height:1.7}
#tag-display-settings .ts-old table{border-collapse:collapse;width:100%;margin:6px 0 8px;font-size:12px}
#tag-display-settings .ts-old td{border-top:1px solid var(--border2);padding:5px 4px;vertical-align:top}
#tag-display-settings .ts-old td:first-child{width:7em}
#tag-display-settings .ts-muted{color:var(--text3)}
.ts-ghost{position:fixed;z-index:3000;pointer-events:none;padding:6px 12px;border-radius:999px;background:var(--accent);color:var(--on-accent);font-size:13px;font-weight:700;box-shadow:0 6px 18px rgba(0,0,0,.25);transform:translate(-50%,-130%);white-space:nowrap}
@media (max-width:420px){#tag-display-settings .ts-two{grid-template-columns:1fr}}
`;

  window.renderTagShelf = render;
  // 一覧が変わったら（他の端末の変更を含む）、開いていれば描き直す
  window.addEventListener('wk-tagreg', () => { if (document.getElementById('tag-display-settings')) render(); });
})();
