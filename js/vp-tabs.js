// ═══ 動画パネルのタブ（v53.349・オーナー決定 2026-12-28「左右ともタブでいこう」「縦長のときもタブ入れてね」） ═══
// 横向き（背の高い画面）: 左下と右の2か所にタブ。同じものは両方に出さない（反対側に出ているタブは薄くして押せない。
// 左右を入れ替える動きは v53.350 で無くした＝オーナー「左右入れ代わりは不要」）。
// 縦向き・背の低い横向き（スマホの横向き）: 下（右）の1か所にタブ。
// 部品は作り直さず、今ある要素を移して見せるだけ（同じ id の部品を2つ作ると、押した操作が片方にしか効かない）。
// 見た目だけ。動画のデータには何も書かず、保存も呼ばない。選んだタブはこの端末だけ（localStorage wk_vpTabs）。
(function () {
  const LS = 'wk_vpTabs';
  const KEYS = ['next', 'bm', 'memo', 'info'];
  const LABEL = { ctrl: '操作', next: '次の動画', bm: 'ブックマーク', memo: 'メモ', info: 'タグ・情報' };
  const $ = i => document.getElementById(i);
  // 狭くて名前が詰まるときの記号（v53.355・オーナー「字が読みづらいので、記号にしては」）。しおりと札は ⚙ の引き出しと同じ絵
  const svg = b => `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${b}</svg>`;
  const ICON = {
    ctrl: svg('<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>'),
    next: svg('<path d="M4 6h16M4 12h8M4 18h8"/><path d="M16 11.5v7l5-3.5z"/>'),
    memo: svg('<path d="M12 4H5v16h14v-7"/><path d="M10 14l1-3.5L18.5 3l2.5 2.5L13.5 13z"/>'),
  };
  const icon = k => ICON[k] || window.wkVpdIcon?.(k) || '';

  // l・r＝横向きの左下と右、p＝1列のとき
  let st = (function () {
    let o = {}; try { o = JSON.parse(localStorage.getItem(LS) || '{}') || {}; } catch (e) {}
    const ok = k => KEYS.includes(k);
    const s = { l: ok(o.l) ? o.l : 'bm', r: ok(o.r) ? o.r : 'memo', p: ok(o.p) ? o.p : 'bm' };
    if (s.l === s.r) { s.l = 'bm'; s.r = 'memo'; }
    return s;
  })();
  const save = () => { try { localStorage.setItem(LS, JSON.stringify(st)); } catch (e) {} };

  let moved = [];          // [移した要素, 元の場所の目印]
  let sig = '';            // 今の並び方（同じなら何も動かさない）
  let shown = [];          // [[スクロールする欄, 出しているもの]]
  let pos = {};            // タブごとのスクロール位置（動画を開き直すと忘れる）
  let movedAt = 0;         // 最後に欄を移した時刻
  // big＝背の低い横向きで、間の線を引いて動画を大きくしている（v53.351・vpanel.js）。下の題名・ボタン・スキップは
  // 「操作」タブへ移す。bigSel はその間に選んでいるタブ（覚えない）
  let big = false, bigSel = 'ctrl';
  function ctrlPane() {
    let p = $('vp-ctrl-pane');
    if (!p) { p = document.createElement('div'); p.id = 'vp-ctrl-pane'; $('vpanel-edit-wrap')?.appendChild(p); }
    return p;
  }

  // どの形か。null＝タブを出さない（パネルが閉じている・メモ／解説を大きくしている間）
  function mode() {
    const inner = $('vpanelInner');
    if (!inner || !$('vpanel')?.classList.contains('open') || !window.openVPanelId) return null;
    if (inner.matches('.vp-note-focus')) return null;
    if (window.innerHeight > window.innerWidth) return 'one';
    return window.innerHeight > 500 ? 'both' : 'one';   // 500 以下の横向きは動画の下に場所が無い
  }

  function nodesOf(key) {
    const inner = $('vpanelInner'), id = window.openVPanelId;
    const q = s => inner.querySelector(s);
    const by = p => q('#' + CSS.escape(p + id));
    if (key === 'next') return [q('#vpanel-blur-area')];
    if (key === 'bm') return [by('vp-bm-section-')];
    if (key === 'memo') return [by('vp-note-row-'), by('vp-memo-row-'), by('vp-snap-section-')];
    return [q('#vpanel-edit-area')];
  }

  function editing() {
    const e = document.activeElement;
    if (!e || !$('vpanelInner')?.contains(e)) return null;
    if (e.isContentEditable || e.tagName === 'TEXTAREA' || e.tagName === 'SELECT') return e;
    return e.tagName === 'INPUT' && !/^(range|checkbox|radio|button|submit)$/.test(e.type) ? e : null;
  }

  function restore() {
    while (moved.length) {
      const [node, ph] = moved.pop();
      if (ph.isConnected) ph.replaceWith(node); else node.remove();   // 作り直されていたら古い方は捨てる
    }
  }
  function moveTo(node, box) {
    if (!node || !box) return;
    const ph = document.createComment('vp-tab'); node.before(ph); box.appendChild(node);
    moved.push([node, ph]);
  }

  // 名前どうしの間が取れない幅なら記号にする（選んでいるタブだけは名前も出す）。間の線を引いて幅が変わったときも測り直す
  function fit(el) {
    const b = [...el.children]; if (!b.length || !el.clientWidth) return;
    el.classList.remove('vpt-ic');
    const need = b.reduce((n, x) => n + x.lastElementChild.offsetWidth + 16, 0);
    el.classList.toggle('vpt-ic', need > el.clientWidth);
  }
  const ro = window.ResizeObserver ? new ResizeObserver(es => es.forEach(e => fit(e.target))) : null;

  // other＝反対側に出ているもの（押せない）
  function bar(el, side, cur, other) {
    if (!el) return;
    el.innerHTML = (big && side === 'r' ? ['ctrl', ...KEYS] : KEYS).map(k => `<button type="button" role="tab" data-k="${k}" aria-selected="${k === cur}" class="${k === cur ? 'on' : ''}"${k === other ? ' disabled' : ''} title="${LABEL[k]}"><i class="vpt-i">${icon(k)}</i><span>${LABEL[k]}</span></button>`).join('');
    fit(el); setTimeout(() => fit(el), 120);   // 英語表示は、文字が差し替わった後にもう一度測る
    if (ro && !el._vptRo) { el._vptRo = 1; ro.observe(el); }
    el.onclick = ev => { ev.stopPropagation(); const b = ev.target.closest('button[data-k]'); if (b) pick(side, b.dataset.k); };
  }

  // force＝自分で操作したとき。入力中でも並べ替える（先に入力欄から抜ける＝メモは今の場所にあるうちに保存される）。
  // 自動の並べ替え（画面の大きさの変化）は、入力中はしない。タブレットはキーボードが出ると画面の高さが変わり、
  // そこで要素を移すと入力欄から抜けてキーボードが閉じる
  function sync(force) {
    const inner = $('vpanelInner'); if (!inner) return;
    const m = mode();
    const l = m === 'both' ? st.l : '', r = m === 'both' ? st.r : m === 'one' ? (big ? bigSel : st.p) : '';
    const next = m ? [m, window.openVPanelId, l, r, big ? 1 : 0].join('|') : '';
    if (next === sig) return;
    const ed = editing();
    if (ed) { if (!force) return; ed.blur(); }
    shown.forEach(([box, k]) => { pos[box.id + ':' + k] = box.scrollTop; });
    shown = []; sig = next; movedAt = Date.now();
    restore();
    inner.classList.toggle('vpt-on', !!m);
    inner.classList.toggle('vpt-both', m === 'both');
    if (!m) { delete inner.dataset.vptR; return; }
    inner.dataset.vptR = r;
    const left = $('vp-tab-left'), right = $('vpanel-edit-wrap');
    if (l) { nodesOf(l).forEach(n => moveTo(n, left)); shown.push([left, l]); }
    if (r === 'next') nodesOf('next').forEach(n => moveTo(n, right));
    if (big && m === 'one') moveTo($('vpanel-title-area'), ctrlPane());
    shown.push([right, r]);
    bar($('vp-tabbar-l'), 'l', l, r);
    bar($('vp-tabbar-r'), 'r', r, l);
    shown.forEach(([box, k]) => { box.scrollTop = pos[box.id + ':' + k] || 0; });
    window.wkMemoSumRepaint?.();   // メモの仕切りの帯は幅が変わると位置が動く
  }

  function pick(side, k) {
    if (mode() === 'both') {
      if (k === (side === 'l' ? st.r : st.l)) return;   // 反対側に出ているもの
      st[side] = k;
    } else if (big) { bigSel = k; if (k !== 'ctrl') st.p = k; }
    else st.p = k;
    save(); sync(true);
  }

  // 何かを書き込んだ欄が出ていなければ出す（⚙ やショートカットの「メモに時刻」「写真」は、見えないと入ったか分からない）
  function show(what) {
    const k = { bm: 'bm', memo: 'memo', snap: 'memo', note: 'memo', info: 'info' }[what], m = mode();
    if (!k || !m) return;
    if (m === 'both') { if (st.l !== k && st.r !== k) pick('r', k); }
    else if ((big ? bigSel : st.p) !== k) pick('p', k);
  }

  // 大きくしたら「操作」を選んで出す。戻したら、大きくする前（大きい間に選び直したらそれ）のタブ
  function setBig(on) {
    if (big === !!on) return;
    big = !!on; bigSel = 'ctrl'; sync(true);
  }

  // 作り直し・閉じる前に元の場所へ戻す
  function reset() {
    editing()?.blur();
    movedAt = Date.now();
    restore(); sig = ''; shown = []; pos = {};
    const inner = $('vpanelInner');
    inner?.classList.remove('vpt-on', 'vpt-both');
    if (inner) delete inner.dataset.vptR;
  }

  document.addEventListener('focusout', ev => {
    if (ev.target.closest?.('#vpanelInner')) setTimeout(() => sync(false), 250);
  });

  window.wkVpTabs = { sync, reset, show, setBig, movedAt: () => movedAt, state: () => ({ ...st, mode: mode() }) };
})();
