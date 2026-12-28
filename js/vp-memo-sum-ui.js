// ═══ メモの要約: 開閉・⋯（さらにくわしく／ドリルにする）（v53.001・オーナー決定 mock-memo-actions.html） ═══
// 決定: ① 呼び出しは行の右の「⋯」（A） ② くわしくはその行のすぐ下（X） ③ 見出しは最初は閉じている
//   ・✨要約 がメモに入れた見出し（.memo-sum-ch＝ブックマーク／.memo-sum-dh＝くわしく）と一番上の題（.memo-sum-t）の左の ▾ で開閉
//   ・見出し・行（.memo-sum-it）の右の ⋯ で「▶ ここから再生／LOOP ループにする」
//       「🔍 さらにくわしく」（AI がメモに書き足す）と要約の窓は v53.199 で無くした（オーナー決定「AI にはメモには一切触らせない」）。
//       すでにメモに入っている要約・くわしくは消さない（開閉・再生中の印・追いかけは今までどおり）
//       ドリルにする   … 見出しはブックマークの行の DRILL と同じ（wkDrillFromBm）。行は 行の時刻〜次の行の時刻 で今のドリルのカード
//
// 【データ】このファイルはメモの中身（v.memo・メモ欄の DOM）を1文字も変えない。
//   ▾ と ⋯ は CSS の ::before / ::after で描き、開閉は「#vp-memo-ID > :nth-child(n) を隠す」<style> を作って効かせる。
//   メモ欄の要素にクラスや属性を付けないので、vpSaveMemo が保存する innerHTML に開閉の状態が混ざらない。
//   開閉の状態は画面の中だけ（WeakMap。開き直すと最初の形＝見出しは閉じている）。
//
// 【仕切り】（v53.002・オーナー決定 mock-memo-divider.html の ①「表示するときに今の仕切りから当てはめる」）
//   要約のブックマークの見出し（.memo-sum-ch）を、今の仕切り（v.bmDividers）ごとに紫の大見出しでまとめる。
//   大見出しはメモの外（メモ欄の上に重ねた層 .memo-dv-layer）に描き、場所はメモの要素に余白を足す <style> で空ける。
//   メモの文字には入れない＝前に作った要約にも付き、仕切りを動かす・名前を変えるとついてくる。
//   仕切りは最初は閉じている（v53.030 から。前は開いていた）。押すと中のブックマークをまとめて開閉。右の ⋯ で その仕切りの区間の さらにくわしく／ドリル。
//
// 【仕切りの開閉】（v53.030・オーナー決定 mock-memo-fold-auto.html）仕切りは最初は閉じている（後から入った要約の仕切りは開いて出る）。
//   帯の右の「すべて開く」で仕切りと中のブックマークを全部開く。全部開いていれば「すべて閉じる」（中のブックマークを閉じる・仕切りは開いたまま）。
// 【再生に合わせる】【再生中】（v53.026〜088）は v53.296 で無くした（オーナー「要約で使っていたもの。もはや不要」）。
(() => {
  const OPEN = new WeakMap();   // 見出しの要素 → 開いているか
  const SEEN = new WeakSet();
  const NEWT = new WeakSet();   // 開いた後に入った要約の題（その仕切りは開いて出す）   // 最初に見た見出し（これより後に現れた見出し＝今入った要約・くわしく は開いて出す）
  let cur = null;               // { id, el, mo, style, layer, ro }
  const DV_OPEN = new WeakMap();  // 要約の題（.memo-sum-t）→ Map(仕切りのキー → 開いているか)。既定は開
  const BAR_H = 36;               // 仕切りの帯1本ぶんの高さ（すき間込み）
  const toS = t => typeof t === 'number' ? t : String(t ?? '').split(':').map(Number).reduce((p, q) => p * 60 + (q || 0), 0);
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmtT = s => window._vpSumKit?.fmtSec?.(Math.floor(s)) || String(Math.floor(s));
  const videoOf = () => (window.videos || []).find(x => x.id === cur?.id) || null;
  const durOf = v => window._vpDrillKit?.duration?.(cur.id) || Number(v?.duration) || 0;
  const dividers = v => (v?.bmDividers || []).map(d => ({ t: toS(d.time), label: String(d.label || '') })).filter(d => isFinite(d.t)).sort((a, b) => a.t - b.t);

  const kind = e => e.classList.contains('memo-sum-t') ? 'T' : e.classList.contains('memo-sum-ch') ? 'C'
    : e.classList.contains('memo-sum-dh') ? 'D' : e.classList.contains('memo-sum-it') ? 'I'
    : (e.classList.contains('memo-sum-pt') || e.classList.contains('memo-sum-ov') || e.classList.contains('memo-sum-tx') || e.classList.contains('memo-sum-lb')) ? 'P' : 'O';   // ov＝全体の要約（題の下・v53.022）。題と一緒に開閉   // P＝章の要点（見出しの下の1〜3文・v53.005）。見出しと一緒に開閉する
  const lvOf = e => Number(e.dataset?.lv) || 0;
  const isHead = k => k === 'T' || k === 'C' || k === 'D';
  const defOpen = k => k === 'T';   // 題は開いている・見出しは閉じている（オーナー決定 ③）
  const isOpen = (e, k) => OPEN.has(e) ? OPEN.get(e) : defOpen(k);
  const secOf = e => { const a = e.querySelector('a.ts-link[data-sec]'); const s = a ? parseInt(a.dataset.sec) : NaN; return isNaN(s) ? null : s; };

  // 見出しの範囲（その見出しが畳む要素）。T: 次の T・要約でない要素まで／C: 次の C・T まで／D(lv n): 一段深いもの・同じ深さの行
  function groupOf(kids, i) {
    const e = kids[i], k = kind(e), n = lvOf(e), out = [];
    for (let j = i + 1; j < kids.length; j++) {
      const x = kids[j], t = kind(x);
      if (k === 'T') { if (t === 'T' || t === 'O') break; }
      else if (k === 'C') { if (t !== 'I' && t !== 'D' && t !== 'P') break; }
      else if (!((t === 'I' && lvOf(x) >= n) || (t === 'D' && lvOf(x) > n))) break;
      out.push(j);
    }
    return out;
  }
  function itemsCount(kids, i, grp) {
    const k = kind(kids[i]), n = lvOf(kids[i]);
    return grp.filter(j => kind(kids[j]) === 'I' && (k === 'D' ? lvOf(kids[j]) === n : lvOf(kids[j]) === 0)).length;
  }

  // ── 見出しの★（v53.350・オーナーだけ）: 要約の見出し（.memo-sum-ch・.memo-sum-dh）と解説ノートのパートの見出し（.op-note > .op-sec > .op-h2）。
  // ★はメモの外の層（.memo-hs-layer）に描き、保存は drills.js の hstars（メモの文字には何も書かない）。時刻の無い見出しには付けない（Picks で開けないため）
  const hsOwner = () => !!window.wkIsOwner?.() && !!window.wkHsId;
  const hsText = e => (e.textContent || '').replace(/▶\s*[\d:]+/g, '').replace(/\s+/g, ' ').trim();
  function hsHeads(kids) {
    if (!hsOwner()) return [];
    const out = [], id = cur.id;
    kids.forEach(e => {
      const k = kind(e);
      if (k === 'C' || k === 'D') {
        const r = rangeOf({ e, k }); if (!r) return;
        const t = hsText(e).replace(/^\d+\s*/, ''), key = `m|${id}|${k}|${Math.round(r.a)}|${t}`;
        out.push({ e, o: { key, src: 'memo', vid: id, a: r.a, b: r.b, title: t } });
      }
      if (e.classList.contains('op-note')) e.querySelectorAll(':scope > .op-sec > .op-h2').forEach(h => {
        const sec = h.parentElement, c = sec.querySelector('a.ts-link[data-sec]');
        const a = c ? Number(c.dataset.sec) : Number(sec.dataset.shot); if (!isFinite(a)) return;
        const b = c && c.dataset.end != null ? Number(c.dataset.end) : NaN, t = hsText(h);
        out.push({ e: h, o: { key: `o|${id}|${e.dataset.opus || ''}|${t}`, src: 'memo', vid: id, a, b: isFinite(b) && b > a ? b : a + 30, title: t } });
      });
    });
    out.forEach(x => { x.id = window.wkHsId(x.o.key); x.n = window.wkHsGet(x.id); });
    return out;
  }
  function layoutStars(HS) {
    const L = cur.slayer; if (!L) return;
    const vis = HS.filter(x => x.e.getClientRects().length);
    cur.hs = vis;
    if (!vis.length) { if (L.innerHTML) L.innerHTML = ''; return; }
    const base = L.getBoundingClientRect(), k = (L.offsetHeight && base.height) ? base.height / L.offsetHeight : 1;
    const html = vis.map((x, i) => { const r = x.e.getBoundingClientRect();
      return `<button type="button" class="memo-hs${x.n ? ' on' : ''}${x.n > 1 ? ' m' : ''}" data-i="${i}" title="★を付ける（押すたびに ★1 → ★2 → ★3 → 外す）・★ Picks で見返せます" style="top:${(r.top - base.top) / k + 1}px;left:${(r.left - base.left) / k + 23}px">${x.n ? '★'.repeat(x.n) : '☆'}</button>`; }).join('');
    if (L.innerHTML !== html) L.innerHTML = html;
  }
  function onStar(ev) {
    const b = ev.target.closest('.memo-hs'); if (!b || !cur) return;
    ev.preventDefault(); ev.stopPropagation();
    const x = cur.hs?.[+b.dataset.i]; if (!x) return;
    const n = window.wkHsCycle(x.o);
    if (n === 1) window.toast?.('★を付けました（★ Picks で見返せます・押すたびに ★2 → ★3 → 外す）');
    paint();
  }

  function paint() {
    if (!cur || !cur.el.isConnected) return;
    opLoopMark();
    const kids = [...cur.el.children], hid = new Set(), sel = `#${CSS.escape(cur.el.id)} > :nth-child`;
    let css = '';
    const HS = hsHeads(kids), starred = new Set(HS.filter(x => x.n).map(x => x.e));
    cur.el.classList.toggle('vp-hs', HS.length > 0);   // メモ欄そのものに付けるクラス（中身ではない＝保存されない）
    const starMode = foldLv === 'star' && starred.size > 0, keep = new Set();   // ★を全部外したら、ふだんの形に戻る
    if (starMode) kids.forEach((e, i) => { if (starred.has(e)) { OPEN.set(e, true); keep.add(i); groupOf(kids, i).forEach(j => keep.add(j)); } else if (kind(e) === 'T') OPEN.set(e, true); });
    kids.forEach((e, i) => {
      const k = kind(e); if (!isHead(k)) return;
      if (!SEEN.has(e)) { SEEN.add(e); if (cur.ready && !OPEN.has(e)) OPEN.set(e, true); if (cur.ready && k === 'T') NEWT.add(e); }
      if (starMode && k !== 'T' && !starred.has(e)) { if (!keep.has(i)) hid.add(i); groupOf(kids, i).forEach(j => { if (!keep.has(j)) hid.add(j); }); return; }
      if (isOpen(e, k)) return;
      const grp = groupOf(kids, i); grp.forEach(j => hid.add(j));
      const n = itemsCount(kids, i, grp);
      css += `${sel}(${i + 1})::before{content:'▸'}`;
      const cnt = n ? (window.WK_LANG?.() === 'en' ? `${n} items` : `${n}件`) : '';
      css += `${sel}(${i + 1})::after{content:'${cnt}${k === 'C' ? '　⋯' : ''}'}`;
      if (cnt) css += `${sel}(${i + 1}){padding-right:${k === 'C' ? 74 : 48}px}`;   // 件数が長い見出しの文字に重ならないように（v53.267）
    });
    // ── 仕切り: 要約ごとに、ブックマークの見出しを今の仕切りでまとめる ──
    const v = videoOf(), D = starMode ? [] : dividers(v), dur = durOf(v), bars = [], indent = new Map();   // ★だけのときは仕切りでまとめない
    if (D.length) kids.forEach((e, ti) => {
      if (kind(e) !== 'T' || hid.has(ti) || !isOpen(e, 'T')) return;
      let end = ti + 1; while (end < kids.length && !['T', 'O'].includes(kind(kids[end]))) end++;   // この要約の範囲 (ti, end)
      const divOf = t => { let k = -1; D.forEach((d, i) => { if (d.t <= t + 0.5) k = i; }); return k; };
      let g = null; const groups = [];
      for (let j = ti + 1; j < end; j++) {
        if (kind(kids[j]) !== 'C') continue;
        const s = secOf(kids[j]), k = s == null ? (g ? g.k : -1) : divOf(s);
        if (!g || k !== g.k) { if (g) g.end = j - 1; g = { k, start: j }; groups.push(g); }
      }
      if (g) g.end = end - 1;
      const st = DV_OPEN.get(e) || new Map(); DV_OPEN.set(e, st);
      groups.filter(x => x.k >= 0).forEach(x => {
        const d = D[x.k], key = d.t + '|' + d.label, open = st.has(key) ? st.get(key) : NEWT.has(e);   // 最初は閉じている（v53.030）
        const cs = []; for (let j = x.start; j <= x.end; j++) if (kind(kids[j]) === 'C') cs.push(j);
        const allOpen = open && cs.every(j => isOpen(kids[j], 'C'));
        if (!open) for (let j = x.start; j <= x.end; j++) hid.add(j);
        else for (let j = x.start; j <= x.end; j++) indent.set(j, 14 + lvOf(kids[j]) * 14);
        bars.push({ T: e, key, open, allOpen, cs: cs.map(j => kids[j]), start: x.start, end: x.end, n: cs.length, label: d.label, a: d.t, b: x.k + 1 < D.length ? D[x.k + 1].t : (dur > d.t ? dur : null) });
      });
    });
    css += opFold(kids, sel, starMode ? starred : null);
    const hide = hid.size ? [...hid].map(j => `${sel}(${j + 1})`).join(',') + '{display:none!important}' : '';
    css += [...indent].map(([j, px]) => `${sel}(${j + 1}){margin-left:${px}px!important}`).join('');
    cur.style.textContent = css + hide;
    layoutBars(kids, hid, bars, css + hide, sel);
    cur.hid = hid; renderFoldAll();
    layoutStars(HS);
  }

  // 解説ノート（Opus）の今の形のブロック（div.op-note・2026-12-12）の開閉。見出し（題＝.op-h1・パート＝.op-sec > .op-h2）の左の ▾ で畳む。
  // ほかの要約と同じく、開閉は <style> で隠すだけ（メモの要素に何も付けない＝保存されない）。題は開いて・パートは閉じて始まる（オーナー決定 ③ と同じ）。
  // 開いている間に入ったブロック（今入れた・入れ替えた）は開いて出る。
  const opDef = h => h.classList.contains('op-h1');
  const opOpen = h => OPEN.has(h) ? OPEN.get(h) : opDef(h);
  function opFold(kids, sel, starOnly) {
    let css = '';
    kids.forEach((e, i) => {
      if (!e.classList.contains('op-note')) return;
      const ks = [...e.children], base = `${sel}(${i + 1}) > :nth-child`;
      const seen = h => { if (!SEEN.has(h)) { SEEN.add(h); if (cur.ready && !OPEN.has(h)) OPEN.set(h, true); } };
      const hi = ks.findIndex(x => x.classList.contains('op-h1'));
      if (starOnly) {   // ★だけ: 題と★の付いたパートだけ（パートは開く）
        const rest = ks.map((x, j) => { const h = x.querySelector?.(':scope > .op-h2'); if (j === hi) return ''; if (h && starOnly.has(h)) { OPEN.set(h, true); return ''; } return `${base}(${j + 1})`; }).filter(Boolean);
        if (rest.length) css += rest.join(',') + '{display:none!important}';
        return;
      }
      if (hi >= 0) {
        seen(ks[hi]);
        if (!opOpen(ks[hi])) {
          css += `${base}(${hi + 1})::before{content:'▸'}`;
          const rest = ks.map((x, j) => j === hi ? '' : `${base}(${j + 1})`).filter(Boolean);
          if (rest.length) css += rest.join(',') + '{display:none!important}';
          return;
        }
      }
      ks.forEach((x, j) => {
        if (!x.classList.contains('op-sec')) return;
        const h = x.querySelector(':scope > .op-h2'); if (!h) return;
        seen(h);
        if (!opOpen(h)) css += `${base}(${j + 1}) > .op-h2::before{content:'▸'}${base}(${j + 1}) > :not(.op-h2){display:none!important}`;
      });
    });
    return css;
  }

  // 仕切りの帯を、メモの要素のすき間（余白を足して空ける）に重ねて描く。帯はメモの外の要素なので保存されない
  function layoutBars(kids, hid, bars, baseCss, sel) {
    const L = cur.layer; if (!L) return;
    if (!bars.length) { L.innerHTML = ''; return; }
    // 帯を置く相手: 区間の最初の見える要素（閉じた区間なら、その後ろの最初の見える要素）。無ければメモの最後
    const at = new Map(); let tail = [];
    bars.forEach(bar => { let j = bar.start; while (j < kids.length && hid.has(j)) j++; if (j < kids.length) { if (!at.has(j)) at.set(j, []); at.get(j).push(bar); } else tail.push(bar); });
    let css = baseCss;
    at.forEach((list, j) => { const mt = parseFloat(getComputedStyle(kids[j]).marginTop) || 0; css += `${sel}(${j + 1}){margin-top:${Math.max(mt, 10) + list.length * BAR_H}px!important}`; });
    if (tail.length) css += `#${CSS.escape(cur.el.id)}{padding-bottom:${tail.length * BAR_H + 10}px!important}`;
    cur.style.textContent = css;
    // 位置は画面上の座標の差で測る（層はメモ欄の親＝行に重ねている）
    const el = cur.el, cs = getComputedStyle(el), padL = parseFloat(cs.paddingLeft) || 0, padR = parseFloat(cs.paddingRight) || 0;
    // 設定の「表示の大きさ」（body.style.zoom）が 1 以外だと、画面上の座標は拡大された値になる。
    // 帯の top/left は拡大前の単位なので、層の見た目の高さ÷本来の高さで割り戻す（v53.003。割らないと下にずれて見出しに重なった）
    const base = L.getBoundingClientRect(), er = el.getBoundingClientRect();
    const k = (L.offsetHeight && base.height) ? base.height / L.offsetHeight : 1;
    const left = (er.left - base.left) / k + el.clientLeft + padL, width = el.clientWidth - padL - padR;
    const place = (list, bottom) => list.map((bar, n) => ({ bar, top: bottom - (list.length - n) * BAR_H }));
    const rows = [];
    at.forEach((list, j) => rows.push(...place(list, (kids[j].getBoundingClientRect().top - base.top) / k - 4)));
    if (tail.length) rows.push(...place(tail, (er.bottom - base.top) / k - el.clientTop - 6));
    cur.bars = rows.map(r => r.bar);
    const en = window.WK_LANG?.() === 'en';
    L.innerHTML = rows.map((r, i) => `<div class="memo-dv" data-i="${i}" style="top:${r.top}px;left:${left}px;width:${width}px">
      <button class="memo-dv-f" data-a="fold" aria-expanded="${r.bar.open}">${r.bar.open ? '▾' : '▸'}</button>
      <span class="memo-dv-n" data-a="fold"><span data-user-text="1">${esc(r.bar.label || '（名前なし）')}</span></span>
      ${r.bar.open ? '' : `<span class="memo-dv-c">${en ? r.bar.n + ' headings' : r.bar.n + '見出し'}</span>`}
      <button class="memo-dv-all" data-a="all">${r.bar.allOpen ? (en ? 'Close all' : 'すべて閉じる') : (en ? 'Open all' : 'すべて開く')}</button>
      <button class="memo-dv-m" data-a="menu" title="この仕切りの区間で">⋯</button></div>`).join('');
  }
  function onBar(ev) {
    const b = ev.target.closest('[data-a]'), row = ev.target.closest('.memo-dv'); if (!b || !row || !cur) return;
    const bar = cur.bars?.[+row.dataset.i]; if (!bar) return;
    ev.preventDefault();
    if (b.dataset.a === 'fold') {
      const st = DV_OPEN.get(bar.T); st.set(bar.key, !bar.open);
      paint(); return;
    }
    if (b.dataset.a === 'all') {
      // すべて開く＝仕切りと中のブックマークを全部開く／すべて閉じる＝中のブックマークを閉じる（仕切りは開いたまま）
      const st = DV_OPEN.get(bar.T), open = !bar.allOpen;
      if (open) st.set(bar.key, true);
      bar.cs.forEach(e => { OPEN.set(e, open); });
      paint(); return;
    }
    const v = videoOf(), dur = durOf(v), a = bar.a, z = bar.b ?? (dur > a + 1 ? dur : a + 60);
    popMenu({ a, b: z }, b.getBoundingClientRect(), {
      play: () => window._vpDrillKit?.seek?.(a),
      drill: () => window.wkDrillFromRange?.(cur.id, a, z, bar.label),
    });
  }

  // 「再生に合わせる」（再生中の印・自動で追いかける・再生に合わせて開く・Memo の ⚙）は v53.296 で無くした（オーナー「要約で使っていたもの。もはや不要」）。
  // 保存済みの好み（localStorage wk_memoFollow）は消さない（読まないだけ）。ブックマークの側から呼ばれる窓口は何もしない形で残す。
  window.wkMemoFollowSet = () => {};
  window.wkMemoSumNow = () => {};

  // ── 一括の開閉（v53.297・オーナー決定 B）: Memo の見出しのボタン1つ。押すたびに 見出しだけ → 全部開く → 題だけ → 見出しだけ…
  // 題だけ＝要約・解説ノートの題を閉じる／見出しだけ＝題と仕切りを開き、見出し（ブックマーク・くわしく・パート）は閉じる（目次のように並ぶ）／全部開く。
  // 状態は画面の中だけ（メモに何も書かない・保存を呼ばない）。最初は「見出しだけ」（題は開いて見出しは閉じて始まる＝オーナー決定 ③ と同じ形）。
  const FOLD_LV = ['title', 'head', 'all', 'star'];
  let foldLv = 'head';
  function foldHeads() {
    const kids = [...cur.el.children], T = [], H = [];
    kids.forEach(e => {
      const k = kind(e);
      if (k === 'T') T.push(e); else if (k === 'C' || k === 'D') H.push(e);
      if (e.classList.contains('op-note')) {
        e.querySelectorAll(':scope > .op-h1').forEach(h => T.push(h));
        e.querySelectorAll(':scope > .op-sec > .op-h2').forEach(h => H.push(h));
      }
    });
    return { T, H };
  }
  // ボタンは「▾ 表示」1つ。押すと小さなメニュー（ブックマークの ⚙ と同じ .memo-fol-pop）で、どこまで開くかを選ぶ（v53.303・オーナー「表示っていうボタンを作って、その先にいれる」）。
  // 前（v53.297〜301）は押すたびに回るボタンで、文字が今の状態「題だけ／見出し／全部」だったので何のボタンか分からなかった。
  const FOLD_OPT = [
    ['title', 'すべて閉じる', '題だけを残して、中を全部閉じる'],
    ['head', '見出しまで開く', '題と見出しだけを目次のように並べる'],
    ['all', 'すべて開く', '見出しの中の行・本文まで全部出す'],
  ];
  let foldPop = null;
  function foldPopClose() { if (foldPop) { foldPop.el.remove(); document.removeEventListener('pointerdown', foldPop.off, true); foldPop = null; } }
  function foldPopDraw() {
    if (!foldPop) return;
    foldPop.el.innerHTML = '<div class="mfp-q">表示</div><div class="mfp-list">'
      + [...FOLD_OPT, ...(cur && hsHeads([...cur.el.children]).some(x => x.n) ? [['star', '★だけ', '★を付けた見出しだけを開いて並べる（オーナーだけ）']] : [])].map(([lv, t, d]) => `<button type="button" data-lv="${lv}" class="${foldLv === lv ? 'on' : ''}">${t}<small>${d}</small></button>`).join('') + '</div>';
  }
  function foldPopOpen(btn) {
    if (foldPop) { foldPopClose(); return; }
    const el = document.createElement('div');
    el.id = 'vp-memo-foldall-pop'; el.className = 'memo-fol-pop';
    foldPop = { el };
    foldPopDraw();
    document.body.appendChild(el);
    window.wkPopPlace(el, btn);   // ブックマークの ⚙ と同じ置き方
    el.addEventListener('click', e => {
      const b = e.target.closest('button[data-lv]'); if (!b) return;
      e.stopPropagation();
      window.wkMemoFoldLevel(b.dataset.lv); foldPopDraw();
    });
    foldPop.off = e => { if (!e.target.closest('#vp-memo-foldall-pop') && !e.target.closest('.vp-memo-foldall')) foldPopClose(); };
    setTimeout(() => foldPop && document.addEventListener('pointerdown', foldPop.off, true), 0);
  }
  function renderFoldAll() {
    const box = cur && document.getElementById('vp-memo-foldall-' + cur.id);
    if (!box) { foldPopClose(); return; }
    const { T, H } = foldHeads();
    const html = !(T.length || H.length) ? '' : `<button type="button" title="まとめて開く・閉じる"><span class="vp-mfa-tri" aria-hidden="true">▾</span>表示</button>`;
    if (!html) foldPopClose();
    if (box.dataset.h === html) return;
    box.dataset.h = html; box.innerHTML = html;
    box.onclick = ev => { ev.stopPropagation(); const b = ev.target.closest('button'); if (b) foldPopOpen(b); };
  }
  window.wkMemoFoldLevel = function (lv) {
    if (!cur || !FOLD_LV.includes(lv)) return;
    if (lv === 'star') { foldLv = lv; paint(); return; }
    const { T, H } = foldHeads();
    T.forEach(e => OPEN.set(e, true)); paint();   // 仕切りの帯は開いた題の中にだけ出るので、いったん題を開いてから帯を決める
    (cur.bars || []).forEach(b => DV_OPEN.get(b.T)?.set(b.key, lv !== 'title'));
    H.forEach(e => OPEN.set(e, lv === 'all'));
    T.forEach(e => OPEN.set(e, lv !== 'title'));
    foldLv = lv; paint();
  };

  // 押した場所: 見出しの左の ▾（28px）／見出し・行の右の ⋯（28px）
  function zone(ev) {
    const host = cur?.el; if (!host) return null;
    const oh = ev.target.closest?.('.op-note > .op-h1, .op-note > .op-sec > .op-h2');
    if (oh && host.contains(oh) && ev.clientX - oh.getBoundingClientRect().left < 28) return { e: oh, op: true, act: 'fold' };
    // パートの見出しの右の ⋯（Drive の動画・オーナーだけ）: この場面をサムネにする（v53.228 と同じ）
    if (oh && host.contains(oh) && oh.matches('.op-h2') && host.classList.contains('vp-memo-gd') && oh.getBoundingClientRect().right - ev.clientX < 28) return { e: oh, op: true, act: 'opshot' };
    // 解説ノート（Opus）のループのリンクの右の ⋯（v53.334）: 区間を直す・ループに追加。リンクのほかの所は今までどおりくり返す
    const lc = ev.target.closest?.('.op-note a.op-chip.ts-loop[data-sec][data-end]');
    if (lc && host.contains(lc) && lc.getBoundingClientRect().right - ev.clientX < 30) return { e: lc, op: true, act: 'oploop' };
    let e = ev.target; while (e && e.parentElement !== host) e = e.parentElement;
    if (!e) return null;
    const k = kind(e), r = e.getBoundingClientRect(), x = ev.clientX;
    if (isHead(k) && x - r.left < 28) return { e, k, act: 'fold' };
    if ((k === 'C' || k === 'I') && r.right - x < 28) return { e, k, act: 'menu' };
    return null;
  }

  // 範囲: 見出し＝そのブックマークの区間（ドリルの bm と同じ決まり）／行＝その行の時刻〜次の行の時刻（無ければ次のブックマーク・動画の終わり）
  function rangeOf(z) {
    const id = cur.id, v = (window.videos || []).find(x => x.id === id); if (!v) return null;
    const a = secOf(z.e); if (a == null) return null;
    const toS = t => typeof t === 'number' ? t : String(t ?? '').split(':').map(Number).reduce((p, q) => p * 60 + (q || 0), 0);
    const bms = (v.bookmarks || []).map((b, i) => ({ i, t: toS(b.time), end: b.endTime != null ? toS(b.endTime) : null, label: b.label || '' })).sort((x, y) => x.t - y.t);
    const dur = window._vpDrillKit?.duration?.(id) || Number(v.duration) || 0;
    const nextBm = t => { const n = bms.find(b => b.t > t + 0.5); return n ? n.t : (dur > t + 1 ? dur : t + 60); };
    if (z.k === 'C') {
      const name = (z.e.textContent || '').replace(/^\s*\d+\s*/, '').replace(/▶\s*[\d:]+\s*$/, '').trim();
      const bm = bms.filter(b => Math.abs(b.t - a) < 1).sort((x, y) => (y.label === name) - (x.label === name))[0];
      const b = bm ? (bm.end != null && bm.end > bm.t ? bm.end : nextBm(bm.t)) : nextBm(a);
      return { a, b, bmIdx: bm ? bm.i : null, label: name, lv: 0 };
    }
    const n = lvOf(z.e); let b = null;
    for (let x = z.e.nextElementSibling; x; x = x.nextElementSibling) {
      const t = kind(x);
      if (t === 'I' && lvOf(x) === n) { const s = secOf(x); if (s != null && s > a) { b = s; break; } continue; }
      if (t === 'I' || (t === 'D' && lvOf(x) > n)) continue;
      break;
    }
    if (b == null) b = nextBm(a);
    const head = (() => { for (let x = z.e.previousElementSibling; x; x = x.previousElementSibling) { const t = kind(x); if (t === 'C' || t === 'T') return x; } return null; })();
    const txt = (z.e.textContent || '').replace(/^\s*▶\s*[\d:]+\s*/, '').trim();
    return { a, b, label: txt.length > 24 ? txt.slice(0, 24) + '…' : txt, lv: n, head };
  }

  function menu(z) {
    const r = rangeOf(z); if (!r) { window.toast?.('この行には時刻がありません'); return; }
    const id = cur.id;
    popMenu(r, z.e.getBoundingClientRect(), {
      play: () => z.e.querySelector('a.ts-link')?.click(),   // 行の ▶時刻 を押したのと同じ
      drill: btn => {
        if (z.k === 'C' && r.bmIdx != null) window.wkDrillFromBm?.(id, r.bmIdx, btn && btn.isConnected ? btn : z.e);   // ブックマークの行の DRILL と同じ
        else window.wkDrillFromRange?.(id, r.a, r.b);
      },
    });
  }
  function popMenu(r, er, act) {
    document.getElementById('memo-act-pop')?.remove();
    const fmt = fmtT, pop = document.createElement('div');
    pop.id = 'memo-act-pop'; pop.className = 'memo-act-pop';
    pop.innerHTML = `<button data-a="play">▶ ここから再生<small>${fmt(r.a)}</small></button>
      <button data-a="drill"><span class="drl-pill">LOOP</span> ループにする<small>${fmt(r.a)}–${fmt(r.b)}</small></button>`;
    document.body.appendChild(pop);
    const w = pop.offsetWidth, h = pop.offsetHeight, k = window.wkZoomK?.() || 1;   // 表示の大きさで割り戻す（v53.034）
    const vw = window.innerWidth / k, vh = window.innerHeight / k, eT = er.top / k, eR = er.right / k, eH = er.height / k;
    pop.style.left = Math.max(8, Math.min(eR - w, vw - w - 8)) + 'px';
    const top = eT + Math.min(eH, 28) + 2;
    pop.style.top = (top + h > vh - 8 ? Math.max(8, eT - h - 2) : top) + 'px';
    const close = () => { pop.remove(); document.removeEventListener('pointerdown', off, true); };
    const off = e => { if (!e.target.closest('#memo-act-pop')) close(); };
    setTimeout(() => document.addEventListener('pointerdown', off, true), 0);
    pop.addEventListener('click', e => {
      const b = e.target.closest('button[data-a]'); if (!b) return;
      const a = b.dataset.a; close();
      act[a]?.(b);
    });
  }

  // パートの写真を手で差し替えるメニュー（解説ノート（Opus）の今の形・vpanel.js の vpOpusSetShot を呼ぶだけ）
  function opShotMenu(h) {
    document.getElementById('memo-act-pop')?.remove();
    const pop = document.createElement('div'); pop.id = 'memo-act-pop'; pop.className = 'memo-act-pop';
    const now = window._vpSumKit?.nowSec?.();
    pop.innerHTML = `<button data-a="shot">📷 この場面をサムネにする<small>${now != null && isFinite(now) ? fmtT(now) : ''}</small></button>`;
    document.body.appendChild(pop);
    const er = h.getBoundingClientRect(), w = pop.offsetWidth, ph = pop.offsetHeight, k = window.wkZoomK?.() || 1;
    const vw = window.innerWidth / k, vh = window.innerHeight / k, top = er.top / k + Math.min(er.height / k, 28) + 2;
    pop.style.left = Math.max(8, Math.min(er.right / k - w, vw - w - 8)) + 'px';
    pop.style.top = (top + ph > vh - 8 ? Math.max(8, er.top / k - ph - 2) : top) + 'px';
    const close = () => { pop.remove(); document.removeEventListener('pointerdown', off, true); };
    const off = e => { if (!e.target.closest('#memo-act-pop')) close(); };
    setTimeout(() => document.addEventListener('pointerdown', off, true), 0);
    pop.addEventListener('click', e => { if (!e.target.closest('button[data-a="shot"]')) return; close(); window.vpOpusSetShot?.(cur.id, h); });
  }

  // 解説のループのリンクの ⋯ のメニュー（v53.334・mock-opus-loop-edit.html。見た目は ⚙ のメニューと同じ .memo-fol-pop）
  function opLoopMenu(c) {
    const id = cur.id, a = Number(c.dataset.sec), b = Number(c.dataset.end), name = (c.querySelector('span')?.textContent || c.closest('.op-sec')?.querySelector('.op-h2')?.textContent || '').trim();
    loopMenu(c, { name, a, b,
      edit: () => window.vpOpusLoopEdit?.(id, c), add: () => window.wkDrillFromOpus?.(id, a, b, name) });
  }
  // メモの解説ノートと Notes のテーマの解説ノートで同じメニュー（v53.336）
  function loopMenu(c, o) {
    document.getElementById('memo-act-pop')?.remove();
    const a = o.a, b = o.b, name = o.name;
    const e = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const pop = document.createElement('div'); pop.id = 'memo-act-pop'; pop.className = 'memo-fol-pop';
    pop.innerHTML = `<div class="mfp-q" data-user-text="1">${e(name || fmtT(a) + '–' + fmtT(b))}</div><div class="mfp-list">
      <button data-a="edit">✎ 区間を直す<small>${o.note ? 'このリンクの開始・終了・名前を直します（ノートの中のこのリンクだけ）' : 'このリンクの開始・終了・名前を直します（メモの中のこのリンクだけ）'}</small></button>
      <button data-a="add">＋ ループに追加<small>${o.note ? 'この区間を ★ Picks のループに入れます（ノートは変わりません）' : 'この区間を ★ Picks のループに入れます（メモは変わりません）'}</small></button></div>`;
    document.body.appendChild(pop);
    const er = c.getBoundingClientRect(), w = pop.offsetWidth, ph = pop.offsetHeight, k = window.wkZoomK?.() || 1;
    const vw = window.innerWidth / k, vh = window.innerHeight / k, top = er.bottom / k + 4;
    pop.style.left = Math.max(8, Math.min(er.right / k - w, vw - w - 8)) + 'px';
    pop.style.top = (top + ph > vh - 8 ? Math.max(8, er.top / k - ph - 4) : top) + 'px';
    const close = () => { pop.remove(); document.removeEventListener('pointerdown', off, true); };
    const off = ev => { if (!ev.target.closest('#memo-act-pop')) close(); };
    setTimeout(() => document.addEventListener('pointerdown', off, true), 0);
    pop.addEventListener('click', ev => {
      const bt = ev.target.closest('button[data-a]'); if (!bt) return; close();
      if (bt.dataset.a === 'edit') o.edit(); else o.add();
    });
  }
  window.wkOpLoopMenu = loopMenu;
  // ループに追加したリンクに「LOOP」の印（v53.334・オーナー決定 A）。メモには何も書かず、<style> の属性の一致で付ける。
  // 追加したループ: そのリンクから作った（srcA/srcB）か、区間が同じ（0.5秒以内）ループがこの動画にある
  function opLoopMark() {
    // Notes のテーマの解説ノート（v53.336）: 描き直さずに印だけ付け替える
    { const ls = window.wkDrills?.list?.() || [];
      document.querySelectorAll('.op-note.op-theme a.op-chip[data-vid][data-end]').forEach(c => {
        const v = c.dataset.vid, a = Number(c.dataset.sec), b = Number(c.dataset.end), k = String(c.dataset.key || '').split('|');
        const hit = (x, y) => ls.some(d => d && d.vid === v && ((Math.abs(Number(d.srcA) - x) < 0.05 && Math.abs(Number(d.srcB) - y) < 0.05) || (Math.abs(d.a - x) < 0.5 && Math.abs(d.b - y) < 0.5)));
        c.classList.toggle('op-looped', hit(a, b) || (k.length === 3 && hit(Number(k[1]), Number(k[2]))));
      }); }
    let st = document.getElementById('vp-oploop-style');
    if (!cur || !cur.el.isConnected) { if (st) st.textContent = ''; return; }
    const ls = (window.wkDrills?.list?.() || []).filter(d => d && d.vid === cur.id);
    const sel = `#${CSS.escape(cur.el.id)} .op-note a.op-chip.ts-loop`, seen = new Set(), out = [];
    cur.el.querySelectorAll('.op-note a.op-chip.ts-loop[data-sec][data-end]').forEach(c => {
      const sa = c.getAttribute('data-sec'), sb = c.getAttribute('data-end'), a = Number(sa), b = Number(sb), key = sa + '|' + sb;
      if (seen.has(key)) return; seen.add(key);
      if (!ls.some(d => (Math.abs(Number(d.srcA) - a) < 0.05 && Math.abs(Number(d.srcB) - b) < 0.05) || (Math.abs(d.a - a) < 0.5 && Math.abs(d.b - b) < 0.5))) return;
      out.push(`${sel}[data-sec="${CSS.escape(sa)}"][data-end="${CSS.escape(sb)}"]`);
    });
    const css = out.length ? `${out.join(',')}{border-color:#2e9d5a}\n${out.map(x => x + '::before').join(',')}{content:'LOOP';border:0;background:#2e9d5a;color:#fff;font-size:9px;font-weight:800;letter-spacing:.04em;line-height:1;padding:3px 5px;border-radius:4px}` : '';
    if (!st) { if (!css) return; st = document.createElement('style'); st.id = 'vp-oploop-style'; document.head.appendChild(st); }
    if (st.textContent !== css) st.textContent = css;
  }
  window.wkOpLoopMark = opLoopMark;

  function onDown(ev) { if (zone(ev)) ev.preventDefault(); }   // 押しても文字の入力に入らない（ts-link と同じ）
  function onClick(ev) {
    const z = zone(ev); if (!z) return;
    ev.preventDefault(); ev.stopPropagation();
    if (document.activeElement === cur.el) { try { cur.el.blur(); } catch (_) {} }
    if (z.op && z.act === 'opshot') opShotMenu(z.e);
    else if (z.op && z.act === 'oploop') opLoopMenu(z.e);
    else if (z.op) { OPEN.set(z.e, !opOpen(z.e)); paint(); }
    else if (z.act === 'fold') { OPEN.set(z.e, !isOpen(z.e, z.k)); paint(); }
    else menu(z);
  }

  // 動画パネルがメモを描くたびに呼ぶ（vpanel.js の _initMemoEditor の直後）
  window.wkMemoSumUi = function (id) {
    const el = document.getElementById('vp-memo-' + id); if (!el || el.tagName === 'TEXTAREA') return;   // 閲覧モード（v53.273）でも付ける
    // Drive の動画でオーナーなら、解説ノート（Opus）のパートの見出しに ⋯（この場面をサムネにする）。クラスはメモ欄そのものに付く（中身ではない＝保存されない）
    { const v = (window.videos || []).find(x => x.id === id); el.classList.toggle('vp-memo-gd', !!(v && v.pt === 'gdrive' && window._vpAiKit?.isOwner?.())); }
    if (cur?.el === el) { paint(); return; }
    cur?.mo?.disconnect(); cur?.ro?.disconnect(); cur?.style?.remove(); cur?.layer?.remove(); cur?.slayer?.remove();
    document.getElementById('memo-act-pop')?.remove();
    const style = document.createElement('style'); style.id = 'vp-memo-fold-style';
    document.head.appendChild(style);
    // 仕切りの帯を重ねる層（メモ欄の外・同じ行の中。メモと一緒にスクロールする）
    const row = el.parentElement, layer = document.createElement('div');
    layer.className = 'memo-dv-layer';
    if (row && getComputedStyle(row).position === 'static') row.style.position = 'relative';
    row?.appendChild(layer);
    layer.addEventListener('click', onBar);
    const slayer = document.createElement('div'); slayer.className = 'memo-hs-layer';
    row?.appendChild(slayer);
    slayer.addEventListener('pointerdown', ev => { if (ev.target.closest('.memo-hs')) ev.preventDefault(); });   // 押してもメモの入力に入らない
    slayer.addEventListener('click', onStar);
    cur = { id, el, style, layer, slayer, ready: false };
    foldLv = 'head';

    el.classList.add('vp-memo-sumui');
    el.addEventListener('mousedown', onDown, true);
    el.addEventListener('click', onClick, true);
    let raf = 0;
    cur.mo = new MutationObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(paint); });
    cur.mo.observe(el, { childList: true });
    // 文字を打つ・画像が読み込まれる・幅が変わると見出しの位置が動くので、帯を置き直す
    let lastH = -1, lastW = -1;
    cur.ro = new ResizeObserver(() => { if (el.offsetHeight === lastH && el.offsetWidth === lastW) return; lastH = el.offsetHeight; lastW = el.offsetWidth; cancelAnimationFrame(raf); raf = requestAnimationFrame(paint); });
    cur.ro.observe(el);
    paint(); cur.ready = true;
  };
  // 全部開く／全部閉じる（検査・将来のボタン用）
  // 仕切りを直したとき（ブックマーク欄）に帯を描き直す
  window.wkMemoSumRepaint = () => { if (cur) paint(); };
  window.wkMemoSumFoldAll = function (open) {
    if (!cur) return;
    [...cur.el.children].forEach(e => { const k = kind(e); if (isHead(k) && k !== 'T') OPEN.set(e, !!open); });
    paint();
    (cur.bars || []).forEach(b => DV_OPEN.get(b.T)?.set(b.key, !!open));   // 仕切りも（v53.030 から最初は閉じている）
    paint();
  };
})();
