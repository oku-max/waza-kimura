// ── ブックマークの説明に、メモの同じ時刻の内容を映す（試作・v53.104）──────────────
// オーナー「ブックマークの中にメモみれたら便利」「タイムスタンプがある場合はそこ対応するブックマークの
// 説明欄にもミラーリングができる。それはオンオフで選べる」「実際のvパネルでみたい」。
// 【試作】URL に ?bmmirror=1 を付けたタブだけで出る（この端末に覚える localStorage wk_bmmirrorTrial。?bmmirror=0 で戻る）。
//   付けなければ今までと1文字も同じ（html() が '' を返し、ボタンも出さない）。
// 【データ】読むだけ。メモ（v.memo）もブックマーク（v.bookmarks）も書かない・保存を呼ばない。
//   コピーではなく、描くたびにメモから作る＝メモを直せばブックマーク側も変わる。
//   オン／オフはこの端末だけ（localStorage wk_bmMirror）。
// 【決まり】メモの行のうち、時刻（▶時刻のリンク・写真の時刻）を持つ行を、その時刻を含むブックマーク
//   （その時刻〜次のブックマークの手前）の説明欄に出す。✨要約の見出し（ブックマーク名）は出さない
//   （ブックマークの題名と同じなので）。見出しの下の要点・くわしくは、その見出しのブックマークに出す。
//   時刻の無いふつうの行は出さない。自分の説明は消さず、その下に出す（v53.105・オーナー「もとの説明が消えてるよ」）。
(function () {
  'use strict';
  // 試作の印はこの端末に覚える（v53.108。前はタブの中だけ＝sessionStorage で、開き直す・ホーム画面のアプリから開くと消えた）
  const FLAG = (() => { try { const q = new URLSearchParams(location.search).get('bmmirror'); if (q != null) localStorage.setItem('wk_bmmirrorTrial', q); return (q ?? localStorage.getItem('wk_bmmirrorTrial')) === '1'; } catch (e) { return false; } })();
  // オーナーでログインしていれば、URL を付けなくても出す（v53.110・オーナー「だからどこにあんだよ！」。URL の印が入らず2回ボタンが出なかった）
  const TRIAL = () => FLAG || !!window.wkIsOwner?.();
  const KEY = 'wk_bmMirror';
  const isOn = () => { if (!TRIAL()) return false; try { return JSON.parse(localStorage.getItem(KEY) || '{}')?.on === true; } catch (e) { return false; } };
  const toS = t => typeof t === 'number' ? t : String(t ?? '').split(':').map(Number).reduce((p, q) => p * 60 + (q || 0), 0);
  const BLOCK = /^(DIV|P|UL|OL|H[1-6]|BLOCKQUOTE|TABLE|PRE)$/;
  const cls = (e, c) => !!e && e.nodeType === 1 && e.classList.contains(c);

  // メモを「行」に分ける。箱（div 等）は1つで1行、箱に入っていない文字は改行までを1行
  function lines(root) {
    const out = []; let run = [];
    const flush = () => { if (run.length) { out.push({ nodes: run }); run = []; } };
    root.childNodes.forEach(n => {
      if (n.nodeType === 1 && n.tagName === 'BR') { flush(); return; }
      if (n.nodeType === 1 && BLOCK.test(n.tagName)) { flush(); out.push({ el: n }); return; }
      if (n.nodeType === 3 && !n.textContent.trim() && !run.length) return;
      if (n.nodeType === 1 || n.nodeType === 3) run.push(n);
    });
    flush();
    return out;
  }
  function secOf(line) {
    const pick = n => {
      if (n.nodeType !== 1) return null;
      const a = n.matches('a.ts-link[data-sec], img.snap-ref[data-sec]') ? n : n.querySelector('a.ts-link[data-sec], img.snap-ref[data-sec]');
      const s = a ? parseInt(a.dataset.sec) : NaN;
      return isNaN(s) ? null : s;
    };
    if (line.el) return pick(line.el);
    for (const n of line.nodes) { const s = pick(n); if (s != null) return s; }
    return null;
  }
  // 写して出す（メモの要素そのものは動かさない）。id と直書きのイベントは外す
  function htmlOf(line) {
    const box = document.createElement('div');
    if (line.el) box.appendChild(line.el.cloneNode(true));
    else { const d = document.createElement('div'); line.nodes.forEach(n => d.appendChild(n.cloneNode(true))); box.appendChild(d); }
    box.querySelectorAll('*').forEach(e => {
      e.removeAttribute('id');
      [...e.attributes].forEach(a => { if (/^on/i.test(a.name)) e.removeAttribute(a.name); });
    });
    return box.innerHTML;
  }

  let cache = null;        // { id, src, key, map }
  let dirty = false;
  const watched = new WeakSet();
  let timer = 0, lastSig = '';

  function source(id) {
    const el = document.getElementById('vp-memo-' + id);
    if (el && el.tagName !== 'TEXTAREA') { watch(id, el); return el; }   // 閲覧モード（v53.273）の欄も読む
    const v = (window.videos || []).find(x => x.id === id);
    return v && typeof v.memo === 'string' ? v.memo : '';
  }
  function watch(id, el) {
    if (watched.has(el)) return;
    watched.add(el);
    new MutationObserver(() => {
      dirty = true;
      if (!isOn()) return;
      clearTimeout(timer);
      timer = setTimeout(() => refreshIfChanged(id), 600);
    }).observe(el, { childList: true, characterData: true, subtree: true });
  }
  // メモを書き換えたら、映している中身が変わったときだけブックマークの一覧を描き直す。
  // ブックマークを編集中・一覧の中で入力中は描き直さない（打っている欄を消さない）
  function refreshIfChanged(id) {
    if (!isOn()) return;
    const list = document.getElementById('vp-bm-list-' + id); if (!list) return;
    const bms = ((window.videos || []).find(x => x.id === id) || {}).bookmarks || [];
    const sig = [...build(id, bms).values()].join('\u0001');
    if (sig === lastSig) return;
    if (window._vpBmExpanded?.[id] != null) return;
    const ae = document.activeElement;
    if (ae && list.contains(ae) && /INPUT|TEXTAREA|SELECT/.test(ae.tagName)) return;
    if (typeof window._vpRefreshBmList === 'function') window._vpRefreshBmList(id);
  }

  function build(id, bms) {
    const src = source(id);
    const key = (bms || []).map(b => toS(b.time)).join(',');
    if (cache && cache.id === id && cache.src === src && cache.key === key && !dirty) return cache.map;
    dirty = false;
    let root = src;
    if (typeof src === 'string') { root = document.createElement('div'); if (/<[a-z][^>]*>/i.test(src)) root.innerHTML = src; }
    const ts = (bms || []).map((b, i) => ({ i, t: toS(b.time) })).filter(b => isFinite(b.t)).sort((a, b) => a.t - b.t);
    const bmAt = s => { let hit = -1; for (const b of ts) { if (b.t <= s + 0.5) hit = b.i; else break; } return hit; };
    const parts = new Map();
    const push = (i, h) => { if (i < 0) return; (parts.get(i) || parts.set(i, []).get(i)).push(h); };
    let cur = -1, fromHead = false;
    for (const line of lines(root)) {
      const e = line.el || null;
      if (cls(e, 'memo-sum-t') || cls(e, 'memo-sum-ov')) { cur = -1; fromHead = false; continue; }   // 要約の題・全体の要約
      if (cls(e, 'op-note')) { cur = -1; fromHead = false; continue; }   // 解説ノート（Opus）のブロック（2026-12-12）は丸ごと1行なので映さない
      const s = secOf(line);
      if (cls(e, 'memo-sum-ch')) { cur = s != null ? bmAt(s) : -1; fromHead = cur >= 0; continue; }   // 見出し＝ブックマーク名（出さない）
      const inSum = cls(e, 'memo-sum-it') || cls(e, 'memo-sum-dh') || cls(e, 'memo-sum-pt') || cls(e, 'memo-sum-tx');
      if (inSum && fromHead) { push(cur, htmlOf(line)); continue; }       // 見出しの下は、その見出しのブックマークへ
      if (s != null) { cur = bmAt(s); fromHead = false; push(cur, htmlOf(line)); continue; }
      if (inSum && cur >= 0) { push(cur, htmlOf(line)); continue; }       // 時刻の無い要点・くわしくの見出しは前の行と同じ所へ
      cur = -1; fromHead = false;                                          // 時刻の無いふつうの行は映さない
    }
    const map = new Map();
    parts.forEach((a, i) => map.set(i, a.join('')));
    cache = { id, src, key, map };
    return map;
  }

  const TITLE = 'ブックマークの説明に、メモの同じ時刻の内容を表示する（メモは書き換えません）';
  const NONE = 'メモに、時刻（▶時刻・写真）の付いた行がありません';
  window.wkBmMirror = {
    get trial() { return TRIAL(); },
    on: isOn,
    // その行に出す中身（オフ・映す行が無ければ ''）
    html(id, i, bms) {
      if (!isOn()) return '';
      const h = build(id, bms).get(i) || '';
      return h ? `<div class="vp-bm-mir-cap">📝 メモ</div>${h}` : '';
    },
    // 見出しのボタン（試作のタブだけ）。映せる行が1つも無ければ出さない
    btnHTML(id, bms) {
      if (!TRIAL()) return '';
      const any = anyOf(id, bms);
      // 映せる行が無いときも隠さず、押せない形で出す（v53.108・オーナー「どこにメモボタンあるの」。隠すと、試作が効いていないのか行が無いのか見分けられない）
      return `<button id="vp-bm-mir-${id}" class="vp-bm-mirbtn${isOn() ? ' on' : ''}" onclick="wkBmMirror.toggle('${id}')" ${any ? '' : 'disabled'} title="${any ? TITLE : NONE}">📝 メモを表示</button>`;
    },
    sync(id, bms) {
      if (!TRIAL()) return;
      const b = document.getElementById('vp-bm-mir-' + id); if (!b) return;
      const any = anyOf(id, bms);
      b.disabled = !any; b.title = any ? TITLE : NONE;
      b.classList.toggle('on', isOn());
      if (isOn()) lastSig = [...build(id, bms).values()].join('\u0001');
    },
    toggle(id) {
      if (!TRIAL()) return;
      try { localStorage.setItem(KEY, JSON.stringify({ on: !isOn() })); } catch (e) {}
      window._vpRefreshBmList?.(id);
    },
  };
  // オフのときも「映せる行があるか」は見る（ボタンを出すかどうか）
  function anyOf(id, bms) { return build(id, bms).size > 0; }

  // 映した中の ▶時刻・写真は、メモの中と同じ動き（その時刻へ飛ぶ・写真を大きく見る）
  document.addEventListener('click', ev => {
    const host = ev.target.closest?.('.vp-bm-mir'); if (!host) return;
    const a = ev.target.closest('a.ts-link[data-sec]');
    if (a) { ev.preventDefault(); ev.stopPropagation(); const s = parseInt(a.dataset.sec); if (!isNaN(s)) window.vpSeek?.(null, s); return; }
    const img = ev.target.closest('img.snap-ref[data-snap-id]');
    if (img) { ev.preventDefault(); ev.stopPropagation(); window.snapOpenLightboxById?.(img.dataset.snapId); }
  }, true);
})();
