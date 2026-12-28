// ═══ 動画パネルで、上の操作の段（題名・ボタン・スキップ）を隠す（v53.334・v53.349 から横向きも） ═══
// オーナー（2026-12-19）「縦型で再生中の赤枠部分がもったいない。自動的に隠れてメモなどの表示領域を増やせるようにしたい。
//   EXCELのリボンみたいなかんじ。それを選べるように」→ 見本 mock-vp-head-hide.html → 決定「1, 2, 7, 4・既定は 1・置き場所は ⚙ の引き出し」。
// 隠し方（この端末だけ。縦向きは localStorage wk_vpHeadHide、横向きは wk_vpHeadHideL＝別々に選べる・v53.349）:
//   always … 常時表示（既定＝今までと同じ）
//   auto   … 再生中に3秒さわらないと畳む。動画を押すと出し入れ・一時停止すると出る
//   scroll … メモ等を下へスクロールすると畳み、上へ戻すと出る。畳んでいる間は細い帯（時刻・題名）を残し、押すと出る
//   manual … 「︿ 畳む」で細い帯に。帯を押すと一時的に開き、操作の後（2.5秒）かスクロールでまた畳む。「📌 開いたまま」で畳まない
// 縦向きも横向きも使える（v53.349・オーナー「ランドスケープのときもこれ使えるようにしよう」）。メモを大きくしている間は何もしない（出したまま）。
// 背の低い横向き（スマホ）は、畳んだぶん動画を大きくする（vpanel.js の _vpAutoLandscapeRatio。'wk-vp-head' を受けて測り直す）。
// 動画のデータ・クラウドには何も書かない。題名の欄の中身は vpanel.js が作る（ここは外側の高さを絞るだけ・帯とボタンを足すだけ）。
(function () {
  const KEYS = { port: 'wk_vpHeadHide', land: 'wk_vpHeadHideL' };   // 縦向きは今までの名前のまま（選んであった値を引き継ぐ）
  const MODES = [
    ['always', '常時表示', 'いつも出しておきます（今までと同じ）。'],
    ['auto', '自動で隠す', '再生中に3秒さわらないと隠します。動画を押すと出し入れ、一時停止すると出ます。'],
    ['manual', '手動で畳む', '「︿ 畳む」で細い帯にします。帯を押すと一時的に開き、操作の後かスクロールでまた畳みます。'],
    ['scroll', 'スクロール', 'メモなどを下へスクロールすると隠れて細い帯が残り、上へ戻すか帯を押すと出ます。'],
  ];
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const orient = () => $('vpanelInner')?.classList.contains('is-portrait') ? 'port' : 'land';
  function read(o) { try { const m = localStorage.getItem(KEYS[o]); if (MODES.some(x => x[0] === m)) return m; } catch (e) {} return 'always'; }
  let side = 'port', mode = read(side);
  let movedAt = 0, hidden = false, tmp = false, pinned = false, timer = null, lastT = null, playing = false, was = false, acc = 0, lastSt = 0, scroller = null;

  function els() { return [$('vpanel-title-area'), $('vpanel-skip-area')].filter(Boolean); }
  function active() {
    const p = $('vpanel'), i = $('vpanelInner');
    return !!(p && i && p.classList.contains('open') && !i.classList.contains('vp-memo-focus') && !i.classList.contains('vp-vbig') && !window._srVpOpen);
  }
  function drawerOpen() { const d = document.querySelector('.vp-drawer'); return !!(d && d.getClientRects().length); }

  // 高さを絞る／戻す（中身は作り直されても、外側の欄の style は残る）
  function collapse(anim) {
    for (const el of els()) {
      el.style.transition = 'none';
      el.style.overflow = 'hidden';
      el.style.maxHeight = el.scrollHeight + 'px';
      void el.offsetHeight;
      el.style.transition = anim ? 'max-height .22s ease' : 'none';
      el.style.maxHeight = '0px';
      if (el.dataset.hhBt == null) el.dataset.hhBt = el.style.borderTop;   // 元の上の線（題名の欄は style に border-top を持つ）
      el.style.borderTop = 'none';
    }
  }
  function expand(anim) {
    for (const el of els()) {
      if (!el.style.maxHeight) continue;
      if (!anim) { clear(el); continue; }
      el.style.transition = 'max-height .22s ease';
      el.style.maxHeight = el.scrollHeight + 'px';
      setTimeout(() => { if (!hidden) clear(el); }, 260);
    }
  }
  function clear(el) {
    el.style.maxHeight = ''; el.style.overflow = ''; el.style.transition = '';
    if (el.dataset.hhBt != null) { el.style.borderTop = el.dataset.hhBt; delete el.dataset.hhBt; }
  }

  function setHidden(h, anim = true) {
    if (h && drawerOpen()) return;      // ⚙ の引き出しが開いている間は畳まない（⚙ が消えると引き出しの置き場所がずれる）
    if (h === hidden) { syncStrip(); return; }
    hidden = h; movedAt = Date.now();
    if (h) collapse(anim); else expand(anim);
    syncStrip();
    window.dispatchEvent(new Event('wk-vp-head'));
  }
  function arm(ms) {
    clearTimeout(timer); timer = null;
    if (!active()) return;
    if (mode === 'auto' && playing && !hidden) timer = setTimeout(() => { timer = null; if (mode === 'auto' && playing && active()) setHidden(true); }, ms || 3000);
    else if (mode === 'manual' && tmp && !pinned && !hidden) timer = setTimeout(() => { timer = null; if (mode === 'manual' && tmp && !pinned) { tmp = false; setHidden(true); } }, ms || 2500);
  }

  // 細い帯（scroll・manual で畳んでいる間）
  function strip() {
    let s = $('vp-hh-strip');
    const skip = $('vpanel-skip-area');
    if (!s && skip) {
      s = document.createElement('div');
      s.id = 'vp-hh-strip';
      s.className = 'vp-hh-strip';
      s.innerHTML = '<span class="vp-hh-pl">▶</span><span class="vp-hh-t"></span><span class="vp-hh-n" data-user-text></span><span class="vp-hh-x">操作 ▾</span>';
      s.onclick = ev => { ev.stopPropagation(); onStrip(); };
      skip.after(s);
    }
    return s;
  }
  function syncStrip() {
    const s = strip(); if (!s) return;
    const on = hidden && active() && (mode === 'scroll' || mode === 'manual');
    s.style.display = on ? 'flex' : 'none';
    if (on) {
      const K = window._vpDrillKit, t = K?.now?.();
      s.querySelector('.vp-hh-t').textContent = t != null ? K.fmt(t) : '';
      s.querySelector('.vp-hh-pl').textContent = playing ? '▶' : '❚❚';
      const tt = document.querySelector('[id^="vp-title-text-"]');
      const n = tt ? tt.textContent : '';
      const nEl = s.querySelector('.vp-hh-n'); if (nEl.textContent !== n) nEl.textContent = n;
    }
    syncFoldBtn();
  }
  function onStrip() {
    if (mode === 'manual') { tmp = true; pinned = false; setHidden(false); arm(4000); }
    else setHidden(false);
  }

  // 手動で畳むのボタン（題名の行の右上）
  function syncFoldBtn() {
    const ht = document.querySelector('#vpanel-title-area .vp-head-title');
    let b = $('vp-hh-fold');
    const want = mode === 'manual' && active() && ht;
    if (!want) { if (b) b.remove(); ht?.classList.remove('vp-hh-has'); return; }
    if (!b || b.parentNode !== ht) {
      b?.remove();
      b = document.createElement('button');
      b.id = 'vp-hh-fold'; b.type = 'button'; b.className = 'vp-hh-fold';
      b.onclick = ev => {
        ev.stopPropagation();
        if (tmp && !pinned) { pinned = true; tmp = false; clearTimeout(timer); timer = null; syncFoldBtn(); return; }
        pinned = false; tmp = false; setHidden(true);
      };
      ht.appendChild(b); ht.classList.add('vp-hh-has');
    }
    const lbl = (tmp && !pinned) ? '📌 開いたまま' : '︿ 畳む';
    if (b.textContent !== lbl) b.textContent = lbl;
  }

  // 0.4秒ごと: 再生中か（時刻が進んでいるか）を見る
  // 向きが変わったら、その向きの選び方に切り替える（いったん全部出してから始める）
  function follow() {
    const o = orient(); if (o === side) return;
    side = o; mode = read(side);
    tmp = false; pinned = false; acc = 0; was = false; clearTimeout(timer); timer = null;
    if (hidden) { hidden = false; movedAt = Date.now(); expand(false); window.dispatchEvent(new Event('wk-vp-head')); }
    syncStrip();
  }
  function tick() {
    follow();
    if (!active()) {
      if (hidden) { hidden = false; expand(false); }
      clearTimeout(timer); timer = null; tmp = false; was = false; lastT = null;
      syncStrip();
      return;
    }
    if (!was) {   // パネルを開いた・使える形になった
      was = true; tmp = false; acc = 0;
      if (mode === 'manual' && !pinned) setHidden(true, false);
    }
    const t = window._vpDrillKit?.now?.();
    const p = t != null && lastT != null && t > lastT + 0.05 && t - lastT < 2.5;
    lastT = t;
    if (p !== playing) {
      playing = p;
      if (mode === 'auto') { if (!playing && hidden) setHidden(false); arm(); }
    } else if (mode === 'auto' && playing && !hidden && !timer) arm();
    // 題名の欄が作り直されたら、畳んだ高さを付け直す
    if (hidden) for (const el of els()) if (el.style.maxHeight !== '0px') collapse(false);
    syncStrip();
  }

  // スクロール（メモ・ブックマークの欄）
  function onScroll(ev) {
    const sc = ev.target;
    if (!sc || (sc.id !== 'vpanel-edit-wrap' && sc.id !== 'vp-tab-left') || !active()) return;   // 横向きは左下の欄も
    const st = sc.scrollTop, d = sc === scroller ? st - lastSt : 0;
    scroller = sc; lastSt = st;
    // 畳む／出すと欄の高さや幅が変わり、ブラウザがスクロール位置をずらすことがある。それを指の操作と数えない
    if (Date.now() - movedAt < 450) return;
    if (mode === 'manual') { if (tmp && !pinned && !hidden && Math.abs(d) > 2) { tmp = false; setHidden(true); } return; }
    if (mode !== 'scroll') return;
    if (st < 8) { acc = 0; if (hidden) setHidden(false); return; }
    acc = (d > 0) === (acc > 0) ? acc + d : d;
    if (acc > 24 && !hidden) { acc = 0; setHidden(true); }
    else if (acc < -24 && hidden) { acc = 0; setHidden(false); }
  }

  // 動画を押した（Drive の <video> は直接・YouTube 等の iframe はページの focus が iframe へ移ったことで知る）
  function onVideoTap() {
    if (!active() || mode !== 'auto') return;
    setHidden(!hidden); arm();
  }

  document.addEventListener('scroll', onScroll, true);
  document.addEventListener('pointerdown', ev => {
    if (!active()) return;
    if (ev.target.closest?.('#vpanel-title-area')) { if (mode === 'auto') arm(); else if (mode === 'manual' && tmp) arm(2500); return; }
    if (ev.target.closest?.('#vpanel-video-wrap')) onVideoTap();
  }, true);
  window.addEventListener('blur', () => setTimeout(() => {
    const a = document.activeElement;
    if (a && a.tagName === 'IFRAME' && $('vpanel-video-wrap')?.contains(a)) { onVideoTap(); try { a.blur(); } catch (e) {} }
  }, 0));
  setInterval(tick, 400);

  window.wkHeadHide = {
    refresh: () => tick(),
    mode: () => { follow(); return mode; },
    hidden: () => hidden,
    set(m) {
      if (!MODES.some(x => x[0] === m)) return;
      follow();
      mode = m;   // 今の向きの分だけを変える
      try { if (m === 'always') localStorage.removeItem(KEYS[side]); else localStorage.setItem(KEYS[side], m); } catch (e) {}
      tmp = false; pinned = false; acc = 0; clearTimeout(timer); timer = null;
      if (hidden) setHidden(false);
      arm(); syncStrip();
    },
  };
  // ⚙ の引き出しの「再生」のかたまりに入れる行
  window.wkHeadHideRowHTML = function () {
    follow();
    const cur = MODES.find(x => x[0] === mode);
    return `<div class="vpd-hh"><div class="vpd-hh-l">${side === 'port' ? '上の操作の段（縦向き）' : '上の操作の段（横向き）'}</div><div class="vpd-hh-row">`
      + MODES.map(([k, n]) => `<button type="button" class="vpd-hh-c${k === mode ? ' on' : ''}" data-hh="${k}">${esc(n)}</button>`).join('')
      + `</div><div class="vpd-hh-d">${esc(cur[2])}</div></div>`;
  };
})();
