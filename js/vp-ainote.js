// ═══ 解説ノート（v53.200〜201・オーナー決定 mock-ainote.html の A＋B） ═══
// 住み分け（オーナー決定 2026-12-07）: ブックマークの説明＝AI ／ 解説ノート＝AI が字幕から作る「咀嚼した解説」／ メモ＝自分だけ。
// ここは解説ノート。メモ（v.memo）にもブックマークにも動画のデータにも1文字も書かない。
//
// 保存: 動画1本につき1つの文書。Firestore users/{uid}/data/ainote_<動画id>
//         = { v, vid, title, at, note（動画全体の解説）, noteAt, taste, clipped,
//             parts: { r<開始>_<終了>: { a, b, label, at, taste, clipped, note } } }
//       一覧用の索引 users/{uid}/data/ainoteIndex = { items: { <動画id>: { vid, title, head, n, at } } }
//   ・v53.201 から、作る前に範囲（動画全体／仕切り／ブックマーク）とテイストを選ぶ（オーナー「いきなりトラック全体の解説を始めるのが気に入らない。範囲を選ばせて」
//     「テイストを三種類ぐらいテンプレートで」）。範囲ごとに1件（parts の1欄）。同じ範囲を作り直すと、その1欄だけ入れ替わる。
//   ・字幕（ytsub_）と同じ考え方で、動画の保存（videos.json）とは別の文書に置く。
//   ・書くのは「AI が中身のある解説を返したとき」だけ。空・読めない返事では書かない＝今ある解説を空で上書きしない。
//   ・書き方は set(…, {merge:true})。その範囲の欄だけを全部そろえて書く（ほかの範囲・ほかの欄に触らない）。
//   ・作り直すときも、新しい解説ができるまで前の解説はそのまま。できた後 90 秒は「前の解説に戻す」。
//   ・今の解説を読めなかったとき（通信の失敗）は作り始めない（あるものを知らずに上書きしない）。
//   ・消すのは、その解説の「消す」を押して確かめたときだけ。消えるのはその範囲の1欄だけ。
// 作るのはオーナーだけ（サーバーがオーナー以外を断る）。字幕が要る。開くたびに作り直さない。
// 画面: 動画パネルの「📖 解説」の欄（器は vpanel.js・ブックマークとメモの間）と、⛶ で大きく読む形（vpNoteFocusToggle）。
// 場面の札（1:28–1:51）を押すと、その区間をくり返し再生する（保存したループと同じ仕組み _vpDrillKit.loop。もう一度押すと止まる）。
(function () {
  'use strict';
  const PREFIX = 'ainote_', INDEX = 'ainoteIndex', VER = 5;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const kit = () => window._vpNoteKit || {};
  const DK = () => window._vpDrillKit || {};
  const user = () => window._firebaseCurrentUser?.() || null;
  const isOwner = () => !!window.wkIsOwner?.();
  const video = id => (window.videos || []).find(x => x.id === id) || null;
  const keyOf = id => String(id || '').replace(/[^\w-]/g, '_').slice(0, 180);
  const db = () => firebase.firestore();
  const ref = (uid, id) => db().collection('users').doc(uid).collection('data').doc(PREFIX + keyOf(id));
  const idxRef = uid => db().collection('users').doc(uid).collection('data').doc(INDEX);
  const fmt = t => { t = Math.max(0, Math.floor(Number(t) || 0)); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = String(t % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`; };
  const clone = o => JSON.parse(JSON.stringify(o));

  // モデルの比較（v53.216・オーナー「プロとの比較をしてもいい」）: 作る前の窓で Flash／Pro。選んだものはこの端末だけ（wk_ainoteModel）。
  // Pro で作った解説は範囲の欄の名前に _pro を付けて別に持つ（同じ範囲の Flash の解説を消さない＝並べて比べられる）
  // v53.217（オーナー「めんどくさいから1回でできるようにしろ」）: 「両方」を足して既定にした。1回押すと同じ範囲を Flash と Pro で同時に作る（料金は両方ぶん）
  // v53.230（オーナー「haiku, sonnet 両方いれてぜんぶで4つで比較したい」）: Claude の Haiku・Sonnet を足して4つ。範囲の欄の名前は _pro／_haiku／_sonnet
  // v53.238（オーナー「3通りできるようにしろ」）: Haiku を 今のまま／考え少なめ（effort medium）／見直しなし の3通りで同じ範囲を作って比べる。欄は _haikum／_haikunr
  // v53.249（オーナー「じゃあ実装しろ」）: 作り方は1つ（split＝字幕を区切って Haiku で抜き出す → 骨組み → 書く → 点検 → 補足）。
  // 比べるためのモデルの選択（Flash／Pro／Haiku 3通り／Sonnet）は窓から外した。前に作った解説はそのまま読めて、切り替えで見られる
  const MODELS = { split: 'Haiku（分けて作る）', flash: 'Flash', pro: 'Pro', haiku: 'Haiku', haikum: 'Haiku 考え少なめ', haikunr: 'Haiku 見直しなし', sonnet: 'Sonnet' };
  const MORDER = ['split', 'flash', 'pro', 'haiku', 'haikum', 'haikunr', 'sonnet'];
  const PICKS = { split: 'Haiku（分けて作る）' };
  const OLD_PICKS = { haiku3: 1, all4: 1, flash: 1, pro: 1, haiku: 1, sonnet: 1, both: 1 };   // 検査・前の版の呼び方（画面には出さない）
  const modelsOf = k => k === 'all4' ? ['flash', 'pro', 'haiku', 'sonnet'] : k === 'haiku3' ? ['haiku', 'haikum', 'haikunr'] : k === 'both' ? ['flash', 'pro'] : [k];   // both は前の版の呼び方（Flash と Pro）
  const SFX = /_(split|pro|haiku|haikum|haikunr|sonnet)$/;
  const mOfKey = k => (String(k).match(SFX) || [])[1] || 'flash';
  const baseOfKey = k => String(k).replace(SFX, '');
  // v53.224: 選んだモデルを覚えるのはやめた（前に一度 Pro を選ぶと以後ずっと Pro だけになり、比べられなかった）
  const modelGet = () => (PICKS[window.__wkAinoteModelDefault] || OLD_PICKS[window.__wkAinoteModelDefault] ? window.__wkAinoteModelDefault : 'split');   // __wkAinoteModelDefault は検査用（ふだんは無い）
  const keyOfRange = (r, model) => (r.all ? 'all' : `r${Math.round(r.a)}_${Math.round(r.b || 0)}`) + (MODELS[model] && model !== 'flash' ? '_' + model : '');
  // テイストの選択（v53.201〜214）は v53.215 で無くした（オーナーの見本の形1つ）。前に作った解説の taste は保存に残るが読まない

  // ── 状態（画面の中だけ） ──
  const S = new Map();      // uid|動画id → { load:'ing'|'ok'|'err', doc, p }
  const subsOf = {};        // 動画id → _vpAiKit.subsOf の結果（字幕があるか）
  const fail = {};          // 動画id → 直前の失敗の理由
  let busy = null;          // { id, start, uid, i, n }（作成中は1つだけ）
  let clock = null;
  const stOf = id => { const u = user(); return u ? S.get(u.uid + '|' + id) || null : null; };

  // ── 場面写真（v53.228・オーナー指定の手順。Drive の動画だけ） ──
  // ① 各パートの shot から +0〜+8 秒を 0.5 秒ごとに撮る ② くっきり（ラプラシアン分散）・動き（前後のコマとの差）を数え、
  //    暗いコマ・ブレたコマ・場面の切り替わりを外して上位8枚 ③ AI が1枚の番号を返す ④ そのコマを撮って保存・shot をその時刻に・shotBy で選び済み
  // 写真は1枚ずつ別の文書 users/{uid}/data/ainoteimg_…（{img: dataURL, vid, key, i, t, at}）。解説の文書には文書の名前だけ（img）を書く。
  // 書くのは、そのパートの sections の写真の欄（shot・shotBy・img）だけ。動画・メモ・ブックマーク・スナップショットには触らない
  const IMGP = 'ainoteimg_';
  const imgRef = (uid, docId) => db().collection('users').doc(uid).collection('data').doc(docId);
  const imgs = new Map();         // 文書の名前 → dataURL | 'ing' | 'err'（画面の中だけ）
  const shotQ = [];               // [{ id, key, at }]
  const shotWait = new Set();     // 動画id|範囲|パート番号（選んでいる途中）
  let shotRunning = false;
  const shotPending = (id, key, i) => shotWait.has(id + '|' + key + '|' + i);
  function loadImgs(id) {
    const u = user(); if (!u) return;
    const box = document.getElementById('vp-note-' + id); if (!box) return;
    box.querySelectorAll('[data-an-zoom]').forEach(b => {
      const k = b.dataset.anZoom; if (imgs.has(k)) return;
      imgs.set(k, 'ing');
      imgRef(u.uid, k).get().then(sn => { const d = sn.exists ? sn.data() : null; imgs.set(k, d && typeof d.img === 'string' && d.img.startsWith('data:image/') ? d.img : 'err'); })
        .catch(() => imgs.set(k, 'err')).then(() => render(id));
    });
  }
  // 数だけで決める部分（検査で直接呼ぶ）。fr: [{ t, mean, sharp, dPrev, dNext }]
  function rankFrames(fr) {
    const med = a => { const s = a.filter(x => x != null && isFinite(x)).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
    fr.forEach(f => { const ds = [f.dPrev, f.dNext].filter(x => x != null); f.motion = ds.length ? ds.reduce((a, b) => a + b, 0) / ds.length : 0; f.jump = ds.length ? Math.max(...ds) : 0; });
    const lit = fr.filter(f => f.mean >= 12);                                    // 真っ黒・暗転
    const mS = med(lit.map(f => f.sharp)), mD = med(lit.map(f => f.motion));
    let ok = lit.filter(f => f.sharp >= mS * 0.5 && !(f.jump > Math.max(30, mD * 4)));   // ブレ・場面の切り替わり
    if (!ok.length) ok = lit.slice();
    const maxS = Math.max(1e-6, ...ok.map(f => f.sharp)), maxM = Math.max(1e-6, ...ok.map(f => f.motion));
    ok.forEach(f => { f.score = f.sharp / maxS - f.motion / maxM; });          // くっきりして、動きが止まっている
    return ok.sort((a, b) => b.score - a.score).slice(0, 8).sort((a, b) => a.t - b.t);
  }
  function grayOf(c) {
    const W = 160, H = Math.max(1, Math.round(c.height * W / c.width));
    const k = document.createElement('canvas'); k.width = W; k.height = H;
    const x = k.getContext('2d'); x.drawImage(c, 0, 0, W, H);
    const d = x.getImageData(0, 0, W, H).data, g = new Float32Array(W * H); let sum = 0;
    for (let i = 0, j = 0; i < d.length; i += 4, j++) { g[j] = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114; sum += g[j]; }
    return { g, W, H, mean: sum / (W * H) };
  }
  function lapVar(o) {
    const { g, W, H } = o; let s = 0, s2 = 0, n = 0;
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; const v = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - W] - g[i + W]; s += v; s2 += v * v; n++; }
    if (!n) return 0; const m = s / n; return s2 / n - m * m;
  }
  const gdiff = (a, b) => { if (!a || !b || a.g.length !== b.g.length) return null; let s = 0; for (let i = 0; i < a.g.length; i++) s += Math.abs(a.g[i] - b.g[i]); return s / a.g.length; };
  async function shotCands(vel, t0, dur) {
    const fr = [];
    for (let k = 0; k <= 16; k++) {
      const t = Math.round((t0 + k * 0.5) * 10) / 10; if (dur && t > dur - 0.2) break;
      const c = await kit().grab(vel, t, 512); if (!c) continue;
      const g = grayOf(c); fr.push({ t, c, g, mean: g.mean, sharp: lapVar(g) });
    }
    fr.forEach((f, j) => { f.dPrev = j ? gdiff(fr[j - 1].g, f.g) : null; f.dNext = j < fr.length - 1 ? gdiff(f.g, fr[j + 1].g) : null; });
    return rankFrames(fr);
  }
  async function askShot(u, s, cands) {
    const res = await fetch('/api/ai-summary', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: await u.getIdToken(), mode: 'chapters', source: 'ainoteshot',
        images: cands.map(f => f.c.toDataURL('image/jpeg', 0.8).split(',')[1]),
        name: s.name, body: s.why || s.what || s.how || '', steps: [...(s.steps || []), ...(s.points || [])].map(x => x.text) }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok || !d.index) throw new Error(d.error || ('HTTP ' + res.status));
    const f = cands[d.index - 1]; if (!f) throw new Error('番号が候補の外です');
    console.log('[ainote] 写真:', fmt(f.t), d.reason || '', '/ 概算 $', d.costUsd);
    return f;
  }
  // そのパートの1つの section の写真の欄だけを書く。check(今の section) が偽なら書かない（その後に作り直された・手で変えた）
  async function writeSec(uid, id, key, i, at0, check, mut) {
    if (user()?.uid !== uid) return false;
    const sn = await ref(uid, id).get(); const d = sn.exists ? sn.data() : null;
    const raw = !d ? null : key === 'all' ? d.note : (d.parts && d.parts[key] && d.parts[key].note);
    const rawAt = !d ? null : key === 'all' ? (d.noteAt || d.at) : (d.parts && d.parts[key] && d.parts[key].at);
    if (!raw || rawAt !== at0 || !Array.isArray(raw.sections) || !raw.sections[i] || !check(raw.sections[i])) return false;
    const secs = clone(raw.sections); mut(secs[i]);
    await ref(uid, id).update({ [key === 'all' ? 'note.sections' : `parts.${key}.note.sections`]: secs });
    const st = S.get(uid + '|' + id);
    if (st && st.doc) {
      const nd = clone(st.doc), tgt = key === 'all' ? nd.note : (nd.parts && nd.parts[key] && nd.parts[key].note);
      if (tgt && Array.isArray(tgt.sections) && tgt.sections[i]) mut(tgt.sections[i]);
      S.set(uid + '|' + id, { load: 'ok', doc: nd, p: Promise.resolve(nd) });
    }
    render(id);
    return true;
  }
  async function saveShot(uid, id, key, i, at0, o, onlyEmpty) {
    const docId = (IMGP + keyOf(id) + '_' + key + '_' + i + '_' + Date.now().toString(36)).slice(0, 230);
    await imgRef(uid, docId).set({ img: o.url, vid: id, key, i, t: o.t, at: Date.now() });
    imgs.set(docId, o.url);
    let prev = null;
    const ok = await writeSec(uid, id, key, i, at0, s => !onlyEmpty || !s.shotBy, s => {
      if (!prev) prev = { shot: s.shot, shotBy: s.shotBy, img: s.img };
      s.shot = o.t; s.shotBy = o.by; s.img = docId;
    });
    return ok ? { docId, prev } : null;
  }
  function queueShots(id, keys) {
    const v = video(id); if (!v || v.pt !== 'gdrive' || !isOwner() || !kit().gdVideo) return;
    const doc = stOf(id)?.doc;
    keys.forEach(key => {
      const p = partOf(doc, key); if (!p) return;
      p.note.sections.forEach((s, i) => { if (s.shot != null && !s.shotBy && !s.img) shotWait.add(id + '|' + key + '|' + i); });
      shotQ.push({ id, key, at: p.at });
    });
    render(id); runShots();
  }
  async function runShots() {
    if (shotRunning) return; shotRunning = true;
    let vel = null, velId = null;
    const closeVel = () => { if (vel) { try { vel.pause(); vel.removeAttribute('src'); vel.load(); vel.remove(); } catch (_) {} } vel = null; velId = null; };
    try {
      while (shotQ.length) {
        const job = shotQ.shift(), { id, key } = job;
        const u = user(), v = video(id);
        const idxs = [...shotWait].filter(k => k.startsWith(id + '|' + key + '|')).map(k => Number(k.split('|').pop()));
        const clear = i => { shotWait.delete(id + '|' + key + '|' + i); render(id); };
        if (!u || !v || !idxs.length) { idxs.forEach(clear); continue; }
        if (velId !== id) {
          closeVel();
          const token = window.getDriveTokenIfAvailable?.();
          vel = token ? await kit().gdVideo(v, token) : null; velId = vel ? id : null;
        }
        if (!vel) { console.warn('[ainote] 写真: 動画を読み込めませんでした'); idxs.forEach(clear); continue; }
        const dur = Number(vel.duration) || Number(v.duration) || 0;
        for (const i of idxs) {
          try {
            if (!shotPending(id, key, i)) continue;   // 手で決めた
            const p = partOf(stOf(id)?.doc, key), s = p && p.at === job.at ? p.note.sections[i] : null;
            if (!s || s.shotBy || s.shot == null) continue;
            const cands = await shotCands(vel, s.shot, dur); if (!cands.length) continue;
            let pick = null, by = 'ai';
            try { pick = await askShot(u, s, cands); } catch (e) { console.warn('[ainote] 写真を AI が選べませんでした:', e); }
            if (!pick) { pick = cands.slice().sort((a, b) => b.score - a.score)[0]; by = 'score'; }   // AI が答えなければ、数がいちばん良いコマ
            if (!shotPending(id, key, i)) continue;
            const big = await kit().grab(vel, pick.t, 960);
            await saveShot(u.uid, id, key, i, job.at, { t: pick.t, by, url: (big || pick.c).toDataURL('image/jpeg', 0.75) }, true);
          } catch (e) { console.warn('[ainote] 写真:', e); }
          finally { clear(i); }
        }
      }
    } finally { closeVel(); shotRunning = false; }
  }
  // 手で差し替える: 動画パネルで再生中のコマ（v53.228 ③）。前の写真の文書は消さない（元に戻すため）
  async function setShot(id, key, i) {
    const u = user(), v = video(id); if (!u || !isOwner() || !v) return;
    const p = partOf(stOf(id)?.doc, key); if (!p || !p.note.sections[i]) return;
    const g = await kit().liveGrab?.(v, 960);
    if (!g) { window.toast?.('今のコマを撮れませんでした。動画を一度再生してから押してください', 6000); return; }
    shotWait.delete(id + '|' + key + '|' + i);
    let r = null;
    try { r = await saveShot(u.uid, id, key, i, p.at, { t: Math.round(g.t * 10) / 10, by: 'hand', url: g.canvas.toDataURL('image/jpeg', 0.75) }); } catch (e) { console.warn('[ainote] 写真:', e); }
    if (!r) { window.toast?.('写真を保存できませんでした（解説が作り直されたか、通信に失敗しました）', 7000); render(id); return; }
    const back = () => writeSec(u.uid, id, key, i, p.at, s => s.img === r.docId, s => { ['shot', 'shotBy', 'img'].forEach(k => { if (r.prev[k] === undefined) delete s[k]; else s[k] = r.prev[k]; }); })
      .then(ok => window.toast?.(ok ? '↩ 前の写真に戻しました' : '戻せませんでした（その後に変わっています）')).catch(e => window.toast?.('戻せませんでした: ' + (e?.message || e), 7000));
    (window.toastUndo || window.toast)?.('📷 このパートの写真を変えました', back);
  }
  function zoom(src) {
    document.getElementById('vp-an-zoom')?.remove();
    const bg = document.createElement('div'); bg.id = 'vp-an-zoom';
    bg.innerHTML = `<img src="${src}" alt="">`;
    const close = () => { bg.remove(); document.removeEventListener('keydown', onKey, true); };
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    bg.addEventListener('click', close); document.addEventListener('keydown', onKey, true);
    document.body.appendChild(bg);
  }

  // ── 保存の形から、解説の並びを取り出す（読むだけ） ──
  const okNote = n => !!(n && Array.isArray(n.sections) && n.sections.length);
  function partsOf(doc) {
    const out = [];
    if (!doc) return out;
    // 描くときは今の形に読み替える（前の形で保存した解説も出す。保存は書き換えない）
    const nz = n => normNote(n) || n;
    if (okNote(doc.note)) out.push({ key: 'all', a: null, b: null, label: '', at: doc.noteAt || doc.at || 0, taste: doc.taste || '', model: doc.noteModel || '', clipped: !!doc.clipped, stat: doc.noteStat || null, note: nz(doc.note) });
    const P = doc.parts && typeof doc.parts === 'object' ? doc.parts : {};
    Object.keys(P).forEach(k => { const p = P[k]; if (p && okNote(p.note)) out.push({ key: k, a: Number(p.a) || 0, b: Number(p.b) || 0, label: String(p.label || ''), at: p.at || 0, taste: p.taste || '', model: p.model || '', clipped: !!p.clipped, stat: p.stat || null, note: nz(p.note) }); });
    const head = k => baseOfKey(k) === 'all' ? 0 : 1, mi = k => MORDER.indexOf(mOfKey(k));
    return out.sort((x, y) => head(x.key) - head(y.key) || x.a - y.a || x.b - y.b || mi(x.key) - mi(y.key));
  }
  const partOf = (doc, key) => partsOf(doc).find(p => p.key === key) || null;

  // ── 読む（読めなかったことを「無い」と覚えない） ──
  function load(id, force) {
    const u = user(); if (!u) return Promise.resolve(null);
    const k = u.uid + '|' + id; let st = S.get(k);
    if (st && !force && (st.load === 'ok' || st.load === 'ing')) return st.p;
    st = { load: 'ing', doc: st ? st.doc : null }; S.set(k, st);
    st.p = ref(u.uid, id).get().then(snap => {
      const d = snap.exists ? snap.data() : null;
      st.doc = d && partsOf(d).length ? d : null;
      st.load = 'ok'; return st.doc;
    }).catch(e => { console.warn('[ainote] 読めませんでした:', e); st.load = 'err'; return null; })
      .then(r => { render(id); return r; });
    return st.p;
  }

  // ── AI の返事を、保存する形にそろえる（中身が無ければ null＝保存しない） ──
  // v53.208 から引き継ぎ書の形（見本 index2＝手順／index3＝理論）:
  //   { title, lead, map, table, sections:[{ type, name, trig, shot, why, steps:[{text,t,e}], points:[{text,t,e}], ng:{text,t,e}|null,
  //       what, principle, how, reps, focus, a, b }], pitfalls:[文], check:[{q,a}], common:[文] }
  //   type は theory（理論）／procedure（手順）／live（実戦）／drill（ドリル）。
  // 前の形（v53.200〜204: name・why・steps・demo・clips／v53.205〜207: headline・title・body・points・seen）で保存した解説も、
  // この形に読み替えて出す（保存は書き換えない）。
  const str = (x, n) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n);
  function secOf(x) {
    if (typeof x === 'number' && isFinite(x)) return x >= 0 ? Math.round(x) : null;
    const m = String(x == null ? '' : x).match(/(?:(\d{1,2}):)?(\d{1,3}):(\d{2})(?!\d)/);
    return m ? Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null;
  }
  // principle（v53.215・オーナーの見本「ニートゥチェスト解説ノート」の形）: 1パート＝1つの原則・本文・説明と実戦の区間の札
  const TYPES = ['theory', 'procedure', 'live', 'drill', 'principle'];
  const KINDS = ['主張', '実演', '実戦', '但し書き', '手順', '原則', '失敗'];   // 手順・原則・失敗は v53.249 の抜き出しの種類
  // lim: { dur, a, b }（動画の長さ・選んだ範囲）。範囲の外の時刻は使わない
  function normNote(raw, lim) {
    lim = typeof lim === 'number' ? { dur: lim } : (lim || {});
    let root = Array.isArray(raw) ? raw[0] : raw;
    if (root && typeof root === 'object' && !Array.isArray(root.sections) && root.note && typeof root.note === 'object') root = root.note;
    if (!root || typeof root !== 'object') return null;
    const T = x => { const t = secOf(x); if (t == null) return null;
      if (lim.dur && t > lim.dur + 5) return null;
      if (lim.b != null && (t < lim.a - 10 || t > lim.b + 10)) return null;
      return t; };
    // 1行（文と区間）: ["文", "m:ss", "m:ss"]・{text,t,e}・文字だけ のどれでも読む
    const one = x => {
      if (!x) return null;
      if (typeof x === 'string') { const text = str(x, 500); return text ? { text, t: null, e: null } : null; }
      if (Array.isArray(x)) x = { text: x[0], t: x[1], e: x[2] };
      if (typeof x !== 'object') return null;
      const text = str(x.text != null ? x.text : x.label, 500); if (!text) return null;
      const t = T(x.t != null ? x.t : x.start), e = T(x.e != null ? x.e : x.end);
      return { text, t, e: t != null && e != null && e > t ? e : null };
    };
    const list = (v, n) => (Array.isArray(v) ? v : []).map(one).filter(Boolean).slice(0, n);
    // 区間の札（v53.215）: AI は ["m:ss","m:ss","ラベル"]、保存は {text:ラベル, t, e}。ラベルは空でもよい
    const clipOne = x => {
      if (Array.isArray(x)) x = secOf(x[0]) != null ? { t: x[0], e: x[1], text: x[2] } : { text: x[0], t: x[1], e: x[2] };
      if (!x || typeof x !== 'object') return null;
      const t = T(x.t != null ? x.t : x.start); if (t == null) return null;
      const e = T(x.e != null ? x.e : x.end);
      return { text: str(x.text != null ? x.text : x.label, 60), t, e: e != null && e > t ? e : null };
    };
    const clipList = (v, n) => (Array.isArray(v) ? v : []).map(clipOne).filter(Boolean).slice(0, n);
    // 講師の主張の一覧（1段目・v53.215）: ["主張","m:ss","m:ss","種類"]、保存は {text, t, e, k}
    // v53.216 から1段目は {text, kind, at:[["m:ss","m:ss"], …]}（同じ主張をまとめ、根拠の区間を複数持つ）。保存は {text, k, t, e, at:[{t,e}]}
    const claimList = v => (Array.isArray(v) ? v : []).map(x => {
      if (x && !Array.isArray(x) && typeof x === 'object' && (x.kind != null || Array.isArray(x.at))) {
        const text = str(x.text, 500); if (!text) return null;
        const at = (Array.isArray(x.at) ? x.at : []).map(clipOne).filter(Boolean).slice(0, 6).map(c => ({ t: c.t, e: c.e }));
        const k = x.kind != null ? x.kind : x.k;
        return { text, k: KINDS.includes(k) ? k : '主張', t: at[0] ? at[0].t : null, e: at[0] ? at[0].e : null, at };
      }
      const k = Array.isArray(x) ? x[3] : x && x.k;
      const o = one(Array.isArray(x) ? [x[0], x[1], x[2]] : x); if (!o) return null;
      o.k = KINDS.includes(k) ? k : '主張'; return o;
    }).filter(Boolean).slice(0, 80);
    const sections = (Array.isArray(root.sections) ? root.sections : []).slice(0, 40).map(s => {
      if (!s || typeof s !== 'object') return null;
      const name = str(s.name != null ? s.name : s.title, 100);
      const steps = list(s.steps, 16);
      // 型の無い（見本の形の）パートは principle: clips は区間の札として持つ。前の形の clips は今までどおり要点に入れる
      const isP = s.type === 'principle' || (!s.type && !steps.length && Array.isArray(s.clips) && s.body != null);
      const clips = isP ? clipList(s.clips, 4) : [];
      const points = [...list(s.points, 12), ...list(s.demo, 8), ...(isP ? [] : list(s.clips, 6))].slice(0, 16);
      const ngIn = Array.isArray(s.ng) && (Array.isArray(s.ng[0]) || (s.ng[0] && typeof s.ng[0] === 'object')) ? s.ng[0] : s.ng;
      const ng = one(ngIn);
      const why = str(s.why != null ? s.why : s.body, 1800);
      const what = str(s.what, 900), principle = str(s.principle, 900), how = str(s.how, 900), reps = str(s.reps, 200), focus = str(s.focus, 600);
      if (!name || !(why || steps.length || points.length || what || how)) return null;
      const type = isP ? 'principle' : TYPES.includes(s.type) ? s.type : (steps.length ? 'procedure' : 'theory');
      const ts = [...steps, ...points, ...clips, ng].filter(Boolean).flatMap(x => [x.t, x.e]).filter(t => t != null);
      let a = T(s.start), b = T(s.end);
      if (a == null && ts.length) a = Math.min(...ts);
      if (b == null && ts.length) b = Math.max(...ts);
      if (a != null && b != null && b < a) b = null;
      let shot = T(s.shot); if (shot == null) shot = ([...clips, ...steps, ...points].find(p => p.t != null) || {}).t ?? a ?? null;
      const o = { type, name, trig: str(s.trig != null ? s.trig : s.when, 140), shot, why, steps, points, ng, what, principle, how, reps, focus, a, b };
      // v53.249: 点検を通った本文とは別枠の補足（例え・言い換え。本文の意味を変えていないか確かめて残したもの）
      const extra = str(s.extra, 400); if (extra) o.extra = extra;
      if (isP) o.clips = clips;
      // 場面写真（v53.228）: 選び方（ai／hand／score）と写真の文書の名前。読み直しても落とさない
      if (['ai', 'hand', 'score'].includes(s.shotBy)) o.shotBy = s.shotBy;
      if (typeof s.img === 'string' && /^ainoteimg_[\w-]{1,220}$/.test(s.img)) o.img = s.img;
      return o;
    }).filter(Boolean);
    if (!sections.length) return null;
    let table = null;
    const tb = root.table;
    if (tb && Array.isArray(tb.cols) && Array.isArray(tb.rows)) {
      const cols = tb.cols.map(c => str(c, 40)).filter(Boolean).slice(0, 4);
      // Firestore は配列の中の配列を保存できないので、行は {c:[…]} の形で持つ
      const rows = tb.rows.map(r => ({ c: (Array.isArray(r) ? r : (r && Array.isArray(r.c) ? r.c : [])).slice(0, cols.length).map(c => str(c, 120)) })).filter(r => r.c.length === cols.length && r.c.some(Boolean)).slice(0, 8);
      if (cols.length >= 2 && rows.length) table = { cols, rows, by: tb.by === 'speaker' ? 'speaker' : tb.by === 'ai' ? 'ai' : '' };
    }
    // 間違えやすい点は文だけ（前の版の {bad, result}・{text} も文にする）
    const pit = x => typeof x === 'string' ? str(x, 260) : !x || typeof x !== 'object' ? '' : x.text != null ? str(x.text, 260) : x.bad ? str(x.bad, 200) + (x.result ? ' → ' + str(x.result, 200) : '') : '';
    return {
      title: str(root.title || root.headline, 160),
      lead: str(root.lead, 900), map: root.map === true, table, sections,
      pitfalls: (Array.isArray(root.pitfalls) ? root.pitfalls : []).map(pit).filter(Boolean).slice(0, 8),
      check: (Array.isArray(root.check) ? root.check : []).map(c => ({ q: str(c && c.q, 240), a: str(c && c.a, 800) })).filter(c => c.q && c.a).slice(0, 8),
      common: (Array.isArray(root.common) ? root.common : []).map(x => str(x, 300)).filter(Boolean).slice(0, 8),
      clips: clipList(root.clips, 3), claims: claimList(root.claims), core: str(root.core, 400),
      mix: str(root.mix, 40),
      // 役の名前（v53.259・誰が動くかをこの名前で書いた）。無い解説には付けない
      ...(Array.isArray(root.roles) && root.roles.length ? { roles: root.roles.slice(0, 2).map(r => ({ name: str(r && r.name, 12), desc: str(r && r.desc, 80) })).filter(r => r.name) } : {}),
      ...(root.roleSrc === 'video' || root.roleSrc === 'text' ? { roleSrc: root.roleSrc } : {}),
    };
  }

  // ── 描く ──（見本 index3／index2 の形: 見出し → 考えの説明 → 表 → パートごとに 場面写真・解説・ループつきの要点）
  // AI が書いた文には data-user-text（英語表示で訳さない）。見出し・ボタンの文字は訳す。
  const U = 'data-user-text';
  // {{…}} は AI の補足（講師は言っていない例え・整理・言い換え・補った前提）。v53.215 オーナー「区別する印はとりあえず入れてみる。実験的に」
  const rich = s => esc(s).replace(/\{\{([\s\S]+?)\}\}/g, '<span class="an-add" title="AI の補足（講師は言っていない）">$1</span>').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const hasAdd = n => /\{\{[\s\S]+?\}\}/.test(JSON.stringify(n || {})) || !!(n && n.sections && n.sections.some(s => s.extra));   // **語** だけ太字にする（ほかの記号は文字のまま）
  // ループの札: 押すとその区間をくり返し再生・もう一度押すと止まる。終わりが無ければ、その位置から15秒
  const loopOf = (t, e) => t == null ? null : [t, e != null && e > t ? e : t + 15];
  const chip = (t, e, label) => { const r = loopOf(t, e); if (!r) return '';
    const len = Math.round(r[1] - r[0]);
    return `<button type="button" class="an-chip an-rg" data-an-lp="${r[0]}|${r[1]}" title="この区間をくり返し再生（もう一度押すと止まる）">${fmt(r[0])}–${fmt(r[1])}<small>${len}秒</small>${label ? `<span ${U}>${esc(label)}</span>` : ''}</button><button type="button" class="an-sv" data-an-sv="${r[0]}|${r[1]}" title="この区間をループに保存">LOOPに保存</button>`; };
  // 絵（手順のスクショ）は v53.211 で無くした（オーナー「じゃあ絵はいらない」。字幕だけでは、実演している時刻を確実には選べない）
  // AI の生の返事（画面の中だけ・オーナーが見てコピーするため）。動画id → 範囲のキー → { text, model, usage, cost, at, err }
  const raws = {};
  // 型ごとの描き方（見本 index2＝手順・index3＝理論から移した。引き継ぎ書の「ノートの型」）
  // v53.261（オーナー「同じループが２つ３つ連続ででてくる意味ねーだろ」）: 続く行が同じ区間なら、札はその続きの最後の行に1つだけ。
  // 時刻は根拠にした字幕の区間なので、1つの区間から何文も書くと同じ区間が並ぶ（文ごとの細かい時刻は字幕に無い）。描き方だけ・保存は変えない
  const sameR = (x, y) => { const a = loopOf(x && x.t, x && x.e), b = loopOf(y && y.t, y && y.e); return !!a && !!b && a[0] === b[0] && a[1] === b[1]; };
  // v53.264（オーナー「なんだこれ」＝全部の行が「ボトムは」で始まる）: 続く行が前の行と同じ役の主語「◯◯は」で始まるなら、その主語は出さない。
  //   役の名前は解説に残した roles（無ければトップ／ボトム）。主語が変わる行・「ボトムの」のような主語でない書き方はそのまま。描き方だけ・保存は変えない
  let curRoles = ['トップ', 'ボトム'];
  const subjOf = t => { const m = String(t || '').match(/^(.{1,12}?)は、?/); return m && curRoles.includes(m[1]) ? m : null; };
  const dropSubj = (x, prev) => { const m = subjOf(x && x.text), pm = subjOf(prev && prev.text); return m && pm && m[1] === pm[1] ? String(x.text).slice(m[0].length) : x.text; };
  const lineList = (arr, ol) => arr.length ? `<${ol ? 'ol' : 'ul'} class="an-steps">${arr.map((x, i) => `<li><span ${U}>${rich(dropSubj(x, arr[i - 1]))}</span>${sameR(x, arr[i + 1]) ? '' : chip(x.t, x.e)}</li>`).join('')}</${ol ? 'ol' : 'ul'}>` : '';
  const clipRow = arr => arr && arr.length ? `<div class="an-clips">${arr.map(c => chip(c.t, c.e, c.text)).join('')}</div>` : '';
  const box = (lb, txt, cls) => txt ? `<div class="${cls || 'an-why'}"><b>${lb}</b><span ${U}>${rich(txt)}</span></div>` : '';
  function secHTML(id, s, i, n, key) {
    // 場面写真（v53.228）: 小さく右に。押すと大きく見る（ほかは何もしない）。Drive の動画だけ
    const gd = video(id)?.pt === 'gdrive';
    const src = s.img ? imgs.get(s.img) : null;
    const ph = s.img ? `<button type="button" class="an-ph" data-an-zoom="${esc(s.img)}" title="大きく見る">${typeof src === 'string' && src.startsWith('data:') ? `<img src="${src}" alt="">` : `<span class="an-ph-ld">${src === 'err' ? '写真を読めませんでした' : '…'}</span>`}</button>`
      : gd && shotPending(id, key, i) ? '<span class="an-ph an-ph-wait">写真を選んでいます…</span>' : '';
    const setBtn = gd && isOwner() && window.openVPanelId === id ? `<button type="button" class="an-ph-set" data-an-setshot="${key}|${i}" title="再生中のコマを、このパートの写真にする">この場面をサムネにする</button>` : '';
    const head = `${ph}<h4 class="an-st" ${U}>${n > 1 ? `${i + 1}. ` : ''}${esc(s.name)}</h4>${setBtn}`;
    const trig = s.trig ? `<p class="an-when"><b>使う場面</b><span ${U}>${esc(s.trig)}</span></p>` : '';
    const ng = s.ng ? `<div class="an-ng"><b>よくある失敗：</b><span ${U}>${rich(s.ng.text)}</span>${chip(s.ng.t, s.ng.e)}</div>` : '';
    let body = '';
    if (s.type === 'procedure') body = box('なぜこの順番・この形か：', s.why) + lineList(s.steps, true) + lineList(s.points, false) + ng;
    else if (s.type === 'live') body = box('何が起きたか：', s.what) + box('どの原則が出ているか：', s.principle) + box('', s.why, 'an-body') + lineList([...s.steps, ...s.points], false) + ng;
    else if (s.type === 'principle') body = (s.why ? `<p class="an-body" ${U}>${rich(s.why)}</p>` : '') + clipRow(s.clips) + ng;
    else if (s.type === 'drill') body = box('やり方：', s.how) + box('回数：', s.reps) + box('意識する点：', s.focus) + box('', s.why, 'an-body') + lineList(s.steps, true) + lineList(s.points, false) + ng;
    else body = (s.why ? `<p class="an-body" ${U}>${rich(s.why)}</p>` : '') + lineList(s.steps, true) + lineList(s.points, false) + ng;
    const xtra = s.extra ? `<div class="an-xtra"><b>補足（AI）</b><span class="an-add" ${U}>${esc(s.extra)}</span></div>` : '';
    return `<section class="an-sec" id="an-s-${esc(id)}-${i}" data-type="${s.type}">${head}${trig}${body}${xtra}</section>`;
  }
  function partHTML(id, p) {
    const n = p.note, K = p.key, S = n.sections;
    curRoles = (Array.isArray(n.roles) && n.roles.length ? n.roles.map(r => r && r.name).filter(Boolean) : ['トップ', 'ボトム']);
    const d = new Date(p.at || 0);
    const when = p.at ? `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}` : '';
    const range = baseOfKey(K) === 'all' ? '<b>動画全体</b>' : `<b ${U}>${esc(p.label || '')}</b><em>${fmt(p.a)}–${fmt(p.b)}</em>`;
    const tb = n.table;
    const rw = raws[id] && raws[id][K];
    // 判断の地図（map のとき・各パートの使う場面 → 技の名前。押すとそのパートへ）
    const map = n.map && S.some(s => s.trig) ? `<ol class="an-map">${S.map((s, i) => `<li><span class="an-if" ${U}>${esc(s.trig || '')}</span><a href="#" data-an-go="${i}" ${U}>${esc(s.name)}</a></li>`).join('')}</ol>` : '';
    return `<div class="an-part" data-an-part="${K}">
      <div class="an-part-h">${range}<span class="an-part-m">${p.model ? `<span class="an-model">${esc(p.model)}</span>` : ''}${when ? `<span class="an-date">${when}</span>` : ''}</span>
        ${isOwner() ? `${rw ? `<button type="button" class="an-btn" data-an-raw="${K}">AI の返事</button>` : ''}<button type="button" class="an-btn" data-an-regen="${K}" ${busy ? 'disabled' : ''}>作り直す</button><button type="button" class="an-btn" data-an-del="${K}" ${busy ? 'disabled' : ''}>消す</button>` : ''}</div>
      ${hasAdd(n) || (tb && tb.by === 'ai') ? '<p class="an-legend"><span class="an-add">点線の下線</span>＝AI の補足（講師は言っていない例え・整理・言い換え）</p>' : ''}
      ${n.title ? `<h3 class="an-hl" ${U}>${rich(n.title)}</h3>` : ''}
      ${n.mix ? `<p class="an-mix"><small>この範囲の中身: ${esc(n.mix)}</small></p>` : ''}
      ${n.lead ? `<p class="an-ld" ${U}>${rich(n.lead)}</p>` : ''}
      ${tb ? `<div class="an-tbw${tb.by === 'ai' ? ' an-tb-ai' : ''}">${tb.by === 'ai' ? '<small class="an-tb-by">この表は AI の整理です</small>' : ''}<table class="an-tb"><tr>${tb.cols.map(c => `<th ${U}>${esc(c)}</th>`).join('')}</tr>${tb.rows.map(r => `<tr>${r.c.map(c => `<td ${U}>${rich(c)}</td>`).join('')}</tr>`).join('')}</table></div>` : ''}
      ${clipRow(n.clips)}
      ${map}
      <div class="an-rate"><span>速度</span>${[0.5, 0.75, 1].map(r => `<button type="button" data-an-rate="${r}" class="${rate === r ? 'on' : ''}">${r}×</button>`).join('')}<button type="button" data-an-looptog class="${loopOn ? 'on' : ''}">区間ループ</button></div>
      ${S.map((s, i) => secHTML(id, s, i, S.length, K)).join('')}
      ${n.pitfalls.length ? `<div class="an-pitbox"><h4>間違えやすいポイント</h4><ul>${n.pitfalls.map(x => `<li ${U}>${rich(typeof x === 'string' ? x : x.text || '')}</li>`).join('')}</ul></div>` : ''}
      ${n.check.length ? `<h4>理解チェック${n.claims && n.claims.length ? ' <small class="an-by">問いは AI が作ったもの</small>' : ''}</h4>${n.check.map(c => `<details class="an-q"><summary ${U}>${esc(c.q)}</summary><p ${U}>${rich(c.a)}</p></details>`).join('')}` : ''}
      ${n.common.length ? `<h4>全体を通しての共通点</h4><ul class="an-com">${n.common.map(c => `<li ${U}>${rich(c)}</li>`).join('')}</ul>` : ''}
      ${n.claims && n.claims.length ? `<details class="an-claims"><summary>講師の主張（${n.claims.length}件）</summary>${n.core ? `<p class="an-core"><b>講師が一番伝えたいこと</b><span ${U}>${esc(n.core)}</span></p>` : ''}<ol>${n.claims.map(c => `<li><span class="an-k" data-k="${esc(c.k)}">${esc(c.k)}</span><span ${U}>${esc(c.text)}</span>${(c.at && c.at.length ? c.at : [c]).map(x => chip(x.t, x.e)).join('')}</li>`).join('')}</ol></details>` : ''}
      ${p.clipped ? '<p class="an-note"><span>字幕が長いため、後半は入っていません。</span></p>' : ''}
    </div>`;
  }
  let rate = 1;
  let loopOn = true;   // 区間ループ（引き継ぎ書「ループは既定でオン、切り替え可能」・画面の中だけ）
  // AI の生の返事を見る・コピーする窓（オーナーだけ。画面の中だけ・保存しない）
  function rawDialog(id, key) {
    const r = raws[id] && raws[id][key]; if (!r) return;
    document.getElementById('vp-an-raw')?.remove();
    const bg = document.createElement('div'); bg.id = 'vp-an-raw'; bg.className = 'an-pick-bg';
    const meta = [r.model && `モデル: ${r.model}`,
      r.usage && `トークン: 入力 ${r.usage.promptTokenCount || '?'} ／ 出力 ${r.usage.candidatesTokenCount || '?'}`, r.cost && `概算 $${Number(r.cost).toFixed(3)}`, r.timing && r.timing.length && `かかった時間: ${r.timing.map(x => `${x.step} ${Math.round(x.ms / 1000)}秒（出力 ${x.out}）${x.err ? '・失敗' : ''}`).join(' → ')}`, r.err && `読み取れなかった理由: ${r.err}`].filter(Boolean);
    bg.innerHTML = `<div class="an-pick" role="dialog"><div class="an-pick-hd"><b>AI の返事（そのまま）</b><small>${meta.map(esc).join('<br>')}</small></div>
      <div class="an-pick-sc"><textarea class="an-raw-ta" readonly ${U}>${esc(r.text || '')}</textarea></div>
      <div class="an-pick-ft"><span class="an-pick-sum"></span><button type="button" class="an-btn" data-cancel>閉じる</button><button type="button" class="an-btn an-go" data-copy>コピー</button></div></div>`;
    bg.addEventListener('click', e => {
      if (e.target === bg || e.target.closest('[data-cancel]')) { bg.remove(); return; }
      if (e.target.closest('[data-copy]')) {
        const all = meta.join('\n') + '\n\n' + (r.text || '');
        (navigator.clipboard?.writeText(all) || Promise.reject()).then(() => window.toast?.('コピーしました'), () => { const ta = bg.querySelector('textarea'); ta.select(); document.execCommand?.('copy'); window.toast?.('コピーしました'); });
      }
    });
    document.body.appendChild(bg);
  }
  function addHTML(id, has) {
    const v = video(id), ok = v && (kit().isYt?.(v) || v.pt === 'gdrive');
    if (!ok) return has ? '' : `<div class="an-empty"><span>解説を作れるのは YouTube と Google Drive の動画だけです。</span></div>`;
    const sb = subsOf[id];
    const noSub = sb && sb.ok && !sb.labels.length;
    return `<div class="an-empty">
      ${has ? '' : `<span>この動画の解説はまだありません。</span>
      <small>範囲（動画全体・仕切り・ブックマーク）を選ぶと、その部分の字幕から AI が解説を作って保存します。メモ・ブックマークには書きません。</small>`}
      ${noSub ? `<small class="an-warn">この動画には字幕がまだありません。押すと、先に字幕を作ってから解説を作ります。</small>` : ''}
      <button type="button" class="an-btn an-go" data-an-gen ${busy ? 'disabled' : ''}>${has ? '＋ ほかの範囲の解説を作る' : '範囲を選んで解説を作る'}</button></div>`;
  }
  // v53.238: その解説を作るのにかかった時間・出力トークン・料金（段ごとも）。前の版で作った解説には無い
  const statHTML = p => {
    const t = p && p.stat; if (!t) return '';
    const yen = Math.round(t.cost * 150 * 10) / 10;
    const steps = (t.steps || []).map(x => `${esc(x.step)} ${fmt(x.sec)}`).join(' → ');
    return `<small class="an-stat">${esc(p.model || MODELS[mOfKey(p.key)])}: ${fmt(t.sec)}・出力 ${Number(t.out).toLocaleString()} トークン・約${yen}円（$${Number(t.cost).toFixed(3)}）${steps ? `<br>${steps}` : ''}</small>`;
  };
  const mtab = {};   // 同じ範囲の Flash／Pro のどちらを見ているか（動画id|範囲 → key・画面の中だけ）
  function render(id) {
    const row = document.getElementById('vp-note-row-' + id), el = document.getElementById('vp-note-' + id);
    if (!row || !el) return;
    const u = user(), st = stOf(id), doc = st ? st.doc : null, parts = partsOf(doc);
    // 作れるのはオーナーだけ。ほかの人には、解説がある動画でだけ出す（無い欄を見せない）
    // 2026-12-15 オーナー「これいらないって言ったよな」: 解説（Opus ではない方）の欄は出さない。保存済みの解説（ainote_*）は消さない・読まないだけ
    const show = false && !!u && (isOwner() || parts.length > 0);
    row.style.display = show ? '' : 'none';
    el.dataset.vid = id;
    let h = '';
    if (show) {
      if (busy && busy.id === id) h += `<div class="an-busy"><span class="vp-flow-spin"></span><span>${busy.sub ? '字幕を作成中…' : '解説を作成中…'}</span>${busy.n > 1 ? ` <span>${busy.i} / ${busy.n}</span>` : ''} <span class="an-el">${fmt((Date.now() - busy.start) / 1000)}</span>${busy.phase && !busy.sub ? ` <span>${esc(busy.phase)}</span>` : ''}<small>${busy.sub ? '字幕ができたら、続けて解説を作ります。' : '講師が言ったことを抜き出し、字幕で確かめてから書くので、1〜2分かかります。ほかの操作をしていて大丈夫です。'}</small></div>`;
      else if (fail[id]) h += `<div class="an-fail"><b>解説を作れませんでした</b><span ${U}>${esc(fail[id])}</span>${isOwner() && raws[id] ? Object.keys(raws[id]).filter(k => raws[id][k].err || !partOf(doc, k) || partOf(doc, k).at < raws[id][k].at - 60000).map(k => `<button type="button" class="an-btn" data-an-raw="${k}">AI の返事を見る${baseOfKey(k) === 'all' ? (mOfKey(k) !== 'flash' ? '（' + MODELS[mOfKey(k)] + '）' : '') : '（' + fmt(Number(k.slice(1).split('_')[0])) + '〜' + (mOfKey(k) !== 'flash' ? '・' + MODELS[mOfKey(k)] : '') + '）'}</button>`).join('') : ''}</div>`;
      // 同じ範囲の Flash と Pro は1つにまとめ、上の「Flash ｜ Pro」で切り替える（v53.221・オーナー「両方作れって依頼したのにプロしか出てないぞ」。
      // 縦に2つ並べていたので、長い方の下に隠れて見えなかった）。どちらを見ているかは画面の中だけ（mtab）
      if (parts.length) {
        const groups = [];
        parts.forEach(p => { const g = baseOfKey(p.key); const x = groups.find(o => o.g === g); if (x) x.ps.push(p); else groups.push({ g, ps: [p] }); });
        // v53.261（オーナー「分けて作るってなんだ」「なんにもいらね」）: 作り方の切り替えの行は出さない。
        // 同じ範囲に前の比べで作った解説が残っていれば、いちばん新しく作ったものだけを出す（ほかは保存したまま・消さない）
        h += groups.map(({ ps }) => partHTML(id, ps.reduce((x, y) => ((y.at || 0) > (x.at || 0) ? y : x)))).join('');
      }
      if (!parts.length && (!st || st.load === 'ing')) h += `<div class="an-empty"><span>読み込み中…</span></div>`;
      else if (st && st.load === 'err') h += `<div class="an-empty"><span>解説を読み込めませんでした。</span><button type="button" class="an-btn" data-an-retry>もう一度読み込む</button></div>`;
      else if (isOwner() && !(busy && busy.id === id)) h += addHTML(id, parts.length > 0);
      if (parts.length) h += `<div class="an-ft"><span>字幕から AI が再構成した解説です。講師の言葉そのものではありません。</span></div>`;
    }
    if (el._h !== h) { el._h = h; el.innerHTML = h; }
    foldSum(id); markLoop(); if (show) loadImgs(id);
    if (busy && !clock) clock = setInterval(() => {
      if (!busy) { clearInterval(clock); clock = null; return; }
      document.querySelectorAll('.vp-an .an-el').forEach(e => { e.textContent = fmt((Date.now() - busy.start) / 1000); });
    }, 1000);
  }
  // くり返し再生中の札に印（ループはバーの ✕ でも止まるので、0.8秒ごとに今の状態を見る。画面の中だけ）
  function markLoop() {
    const btns = document.querySelectorAll('.vp-an [data-an-lp]'); if (!btns.length) return;
    const ls = DK().loopState?.() || {};
    btns.forEach(b => { const [a, e] = b.dataset.anLp.split('|').map(Number);
      const on = !!ls.on && b.closest('.vp-an')?.dataset.vid === window.openVPanelId && Math.abs(ls.a - a) < 0.5 && Math.abs(ls.b - e) < 0.5;
      if (b.classList.contains('on') !== on) b.classList.toggle('on', on); });
  }
  setInterval(markLoop, 800);
  // 畳んだ見出しに、解説の題を出す（vpanel.js の _foldSum から）
  function foldSum(id) {
    const sp = document.getElementById('vp-fold-sum-note-' + id); if (!sp) return;
    let folded = false; try { folded = (JSON.parse(localStorage.getItem('wk_vpFold') || '{}') || {}).note === true; } catch (_) {}
    const ps = partsOf(stOf(id)?.doc);
    const h = !folded ? '' : busy && busy.id === id ? '<span class="vp-fold-n">作成中…</span>'
      : ps.length ? `${ps.length > 1 ? `<span class="vp-fold-n">${ps.length}件</span>` : ''}<span class="vp-fold-tags" ${U}>${esc(ps[0].note.title || ps[0].label || '')}</span>` : '<span class="vp-fold-n">まだありません</span>';
    if (sp._h !== h) { sp._h = h; sp.innerHTML = h; }
  }
  window.wkAiNoteFoldSum = foldSum;

  // 動画パネルを開いたとき（vpanel.js から）
  window.wkAiNoteMount = function (id) {
    imgs.forEach((v, k) => { if (v === 'err') imgs.delete(k); });   // 読めなかった写真は開き直したときに読み直す
    render(id);
    if (!user()) { [1500, 5000].forEach(ms => setTimeout(() => { if (window.openVPanelId === id && user() && !stOf(id)) window.wkAiNoteMount(id); }, ms)); return; }
    load(id).then(() => {
      if (!isOwner() || subsOf[id]) return;
      const A = window._vpAiKit; if (!A) return;
      A.subsOf(id).then(r => { subsOf[id] = r; render(id); }).catch(() => {});
    });
  };

  // ── 範囲を選ぶ窓 ──
  const toSec = t => typeof t === 'number' ? t : (secOf(t) != null ? secOf(t) : (Number(t) || 0));
  function rangeData(id) {
    const v = video(id);
    const dur = Number(v?.duration) || Number(DK().duration?.(id)) || 0;
    const bms = (v?.bookmarks || []).map(b => ({ t: toSec(b.time), label: String(b.label || ''), star: b.star === true ? 1 : (Number(b.star) || 0) })).sort((a, b) => a.t - b.t);
    const divs = (v?.bmDividers || []).filter(d => d && String(d.label || '').trim()).map(d => ({ t: toSec(d.time), label: String(d.label || '') })).sort((a, b) => a.t - b.t);
    return { dur, bms, divs };
  }
  // 選んだものを範囲にする（隣り合うものは1つにつなぐ）。終わりは次の仕切り／ブックマーク、最後は動画の終わり（分からなければ null＝字幕の最後まで）
  function rangesOf(arr, sel, dur) {
    const out = [];
    [...sel].filter(k => arr[k]).sort((a, b) => a - b).forEach(k => {
      const r = { a: arr[k].t, b: k + 1 < arr.length ? arr[k + 1].t : (dur || null), labels: [arr[k].label].filter(Boolean) }, last = out[out.length - 1];
      if (last && last.b != null && r.a <= last.b) { last.b = r.b; last.labels.push(...r.labels); } else out.push(r);
    });
    return out.map(r => ({ a: r.a, b: r.b, label: r.labels.join(' ／ ').slice(0, 120) }));
  }
  function pickDialog(id) {
    return new Promise(resolve => {
      document.getElementById('vp-an-pick')?.remove();
      const D = rangeData(id), doc = stOf(id)?.doc, have = new Set(partsOf(doc).map(p => p.key));
      const now = Number(kit().nowSec?.());
      const cur = arr => { let k = -1; if (isFinite(now)) arr.forEach((x, i) => { if (x.t <= now) k = i; }); return k; };
      let mode = D.divs.length ? 'div' : D.bms.length ? 'bm' : 'all', model = modelGet();
      const sel = { div: new Set(), bm: new Set() };
      // 時刻を自分で打つ（v53.202・オーナー「手入力で区間決めるのもいるだろ」）。最初は今の位置から1分
      const pSec = x => { const t = String(x || '').trim().replace(/[０-９：]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)); if (!/^\d+(:\d{1,2}){0,2}$/.test(t)) return null; return t.split(':').reduce((n, q) => n * 60 + Number(q), 0); };
      const n0 = isFinite(now) ? Math.max(0, Math.floor(now)) : 0;
      const tm = { a: fmt(n0), b: fmt(D.dur ? Math.min(D.dur, n0 + 60) : n0 + 60) };
      const tmRange = () => { const a = pSec(tm.a), b = pSec(tm.b); if (a == null || b == null) return { err: '時刻は 1:23 の形で入れてください' }; if (b <= a) return { err: '終了は開始より後にしてください' }; if (D.dur && a >= D.dur) return { err: '開始が動画の長さより後ろです' }; const e = D.dur ? Math.min(b, D.dur) : b; return { r: { a, b: e, label: fmt(a) + '〜' + fmt(e) } }; };
      if (cur(D.divs) >= 0) sel.div.add(cur(D.divs));
      if (cur(D.bms) >= 0) sel.bm.add(cur(D.bms));
      const bg = document.createElement('div');
      bg.id = 'vp-an-pick'; bg.className = 'an-pick-bg';
      const picked = () => mode === 'all' ? [{ all: true }] : mode === 'time' ? (tmRange().r ? [tmRange().r] : []) : rangesOf(mode === 'div' ? D.divs : D.bms, sel[mode], D.dur);
      const draw = () => {
        const arr = mode === 'div' ? D.divs : D.bms;
        const rs = picked();
        const list = mode === 'time'
          ? `<div class="an-pick-all an-pick-time"><label><span>開始</span><input type="text" inputmode="numeric" data-tm="a" value="${esc(tm.a)}" placeholder="0:00"><button type="button" class="an-btn" data-tmnow="a">今の位置</button></label><label><span>終了</span><input type="text" inputmode="numeric" data-tm="b" value="${esc(tm.b)}" placeholder="1:00"><button type="button" class="an-btn" data-tmnow="b">今の位置</button></label><small class="an-pick-tmerr">${tmRange().err || ''}</small><small>動画を止めずに「今の位置」で決められます。短い範囲（1〜5分）ほど細かい解説になります。</small></div>`
          : mode === 'all'
          ? `<div class="an-pick-all">${D.dur ? `<span>動画の最初から最後まで（${fmt(D.dur)}）を1つの解説にします。</span>` : '<span>動画の最初から最後までを1つの解説にします。</span>'}${have.has(keyOfRange({ all: true }, model)) ? '<small>動画全体の解説はもうあります。作ると入れ替わります。</small>' : ''}<small>長い動画は、仕切りやブックマークで分けて作るほうが細かい解説になります。</small></div>`
          : arr.length ? arr.map((x, k) => `<label class="an-pick-r${sel[mode].has(k) ? ' on' : ''}"><input type="checkbox" data-k="${k}" ${sel[mode].has(k) ? 'checked' : ''}><em>${fmt(x.t)}</em><span ${U}>${esc(x.label || '（名前なし）')}</span>${x.star ? `<i>${'★'.repeat(Math.min(3, x.star))}</i>` : ''}</label>`).join('')
          : `<div class="an-pick-all"><span>${mode === 'div' ? 'この動画には仕切りがありません。' : 'この動画にはブックマークがありません。'}</span></div>`;
        const dup = rs.filter(r => !r.all && modelsOf(model).some(m => have.has(keyOfRange(r, m)))).length;
        bg.innerHTML = `<div class="an-pick" role="dialog">
          <div class="an-pick-hd"><b>📖 解説を作る</b><small>選んだ範囲の字幕だけを AI に渡します。メモには書きません。</small></div>
          <div class="an-pick-sc">
            <div class="an-pick-lb">範囲</div>
            <div class="an-pick-seg">${[['div', '仕切り'], ['bm', 'ブックマーク'], ['time', '時刻を指定'], ['all', '動画全体']].map(([k, n]) => `<button type="button" data-mode="${k}" class="${mode === k ? 'on' : ''}">${n}</button>`).join('')}</div>
            ${mode !== 'all' && mode !== 'time' && arr.length ? `<div class="an-pick-tools"><button type="button" class="an-btn" data-selall="1">全部選ぶ</button><button type="button" class="an-btn" data-selall="0">全部外す</button><small>隣り合うものは1つの範囲につなぎます</small></div>` : ''}
            <div class="an-pick-list">${list}</div>
            <small class="an-pick-note">講師が言ったことを字幕から抜き出し、字幕で確かめられる文だけで書きます。例え・言い換えは本文と分けて出します。1〜2分かかります。</small>
          </div>
          <div class="an-pick-ft"><span class="an-pick-sum">${rs.length ? (rs[0].all ? '<span>動画全体</span>' : mode === 'time' ? `<span ${U}>${esc(rs[0].label)}</span>` : `<span>${rs.length}個の範囲</span>`) + (rs.length > 1 ? `<small>範囲ごとに1回ずつ AI を使います</small>` : '') + (dup ? `<small>作成済みの範囲は入れ替わります</small>` : '') : '<span>範囲を選んでください</span>'}</span>
            <button type="button" class="an-btn" data-cancel>キャンセル</button><button type="button" class="an-btn an-go" data-ok ${rs.length ? '' : 'disabled'}>解説を作る</button></div>
        </div>`;
      };
      const done = v => { bg.remove(); document.removeEventListener('keydown', onKey, true); resolve(v); };
      const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
      bg.addEventListener('click', e => {
        if (e.target === bg || e.target.closest('[data-cancel]')) return done(null);
        const m = e.target.closest('[data-mode]'); if (m) { mode = m.dataset.mode; return draw(); }
        const md = e.target.closest('[data-model]'); if (md) { model = md.dataset.model; return draw(); }
        const tn = e.target.closest('[data-tmnow]'); if (tn) { const c = Number(kit().nowSec?.()); if (isFinite(c)) { tm[tn.dataset.tmnow] = fmt(Math.floor(c)); draw(); } return; }
        
        const a = e.target.closest('[data-selall]'); if (a) { const arr = mode === 'div' ? D.divs : D.bms; sel[mode] = new Set(a.dataset.selall === '1' ? arr.map((_, i) => i) : []); return draw(); }
        if (e.target.closest('[data-ok]')) { const rs = picked(); if (!rs.length) return; return done({ ranges: rs, model }); }
      });
      // 打っている間は作り直さない（入力欄からカーソルが外れるため）。下の表示とボタンだけ合わせる
      bg.addEventListener('input', e => {
        const i = e.target.closest('input[data-tm]'); if (!i) return;
        tm[i.dataset.tm] = i.value; const q = tmRange();
        const er = bg.querySelector('.an-pick-tmerr'); if (er) er.textContent = q.err || '';
        const ok = bg.querySelector('[data-ok]'); if (ok) ok.disabled = !q.r;
        const sm = bg.querySelector('.an-pick-sum'); if (sm) sm.innerHTML = q.r ? `<span ${U}>${esc(q.r.label)}</span>` : '';
      });
      bg.addEventListener('change', e => {
        const c = e.target.closest('input[data-k]'); if (!c) return;
        const k = Number(c.dataset.k); if (c.checked) sel[mode].add(k); else sel[mode].delete(k);
        const sc = bg.querySelector('.an-pick-sc'), y = sc ? sc.scrollTop : 0; draw(); const s2 = bg.querySelector('.an-pick-sc'); if (s2) s2.scrollTop = y;
      });
      document.addEventListener('keydown', onKey, true);
      draw(); document.body.appendChild(bg);
    });
  }

  // 字幕（[M:SS] 本文 の行）から、範囲の行だけを取り出す
  function sliceTranscript(text, a, b) {
    const out = []; let last = null;
    String(text || '').split('\n').forEach(line => {
      const m = line.match(/^\[([^\]]+)\]/); const t = m ? secOf(m[1]) : null;
      if (t == null || t < a || (b != null && t >= b)) return;
      out.push(line); last = t;
    });
    return { text: out.join('\n'), last };
  }

  // ── 新しい作り方（v53.249）: 段をつなぐ。実験（lab3_q3.mjs）と同じ手順・同じ数 ──
  //   cues: 字幕の全部 [{t, text}]（前後を読むため範囲の外も渡す）／a, b: 範囲（動画全体なら null）
  //   call(step, payload) → { json, raw, usage, costUsd, ms, error }。返すのは保存する形の解説と、かかった時間・料金・消した文
  const tsec = x => { const p = String(x || '').split(':').map(Number); return p.some(n => !isFinite(n)) ? NaN : p.length === 2 ? p[0] * 60 + p[1] : p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : NaN; };
  const squeeze = t => String(t).replace(/([^\x00-\x7F])\s+(?=[^\x00-\x7F])/g, '$1');
  function cuesOf(text) {
    return String(text || '').split('\n').map(l => { const m = l.match(/^\[([^\]]+)\]\s*(.*)$/); if (!m) return null; const t = secOf(m[1]); return t == null || !m[2].trim() ? null : { t, text: squeeze(m[2].trim()) }; }).filter(Boolean);
  }
  // opt.gd = { gdFileId, accessToken }（Drive の動画のとき）: 講師が上か下かを映像から取る（v53.263）
  async function run2(all, a, b, call, prog, opt) {
    const T0 = Date.now(); const log = []; let cost = 0, out = 0;
    const line = c => `[${fmt(c.t)}] ${c.text}`;
    const span = (x, y) => all.filter(c => c.t >= x && c.t <= y).map(line).join('\n');
    const cues = all.filter(c => (a == null || c.t >= a) && (b == null || c.t < b));
    if (!cues.length) throw new Error('この範囲に字幕がありません');
    const ask = async (step, label, payload) => {
      for (let tr = 0; tr < 2; tr++) {
        const r = await call(step, payload);
        cost += Number(r && r.costUsd) || 0; out += (r && r.usage && r.usage.candidatesTokenCount) || 0;
        log.push({ step: label, ms: Number(r && r.ms) || 0, err: r && r.error ? 1 : 0 });
        if (r && r.error) throw new Error(label + ': ' + r.error + (r.detail ? `（${String(r.detail).slice(0, 120)}）` : ''));
        if (r && r.json) return r.json;
      }
      throw new Error(label + ': JSON が読めませんでした');
    };
    const dur = cues[cues.length - 1].t - cues[0].t;
    // ⓪ 役（v53.259）: 技をかけ合う2人の役の名前（トップ／ボトム など）と、講師が場面ごとにどちらを演じているか。
    //   誰が動くかを「自分／相手」ではなく役の名前で書かせる（取り違えが 9件 → 3件・4本×3回の試し）。決められなければ今までの頼み方のまま
    prog && prog('役');
    let R = {}, roleSrc = '', roleErr = '';
    // v53.263（オーナー「試してみろ」→「合ってる、進めて」）: Drive の動画は、講師が上か下かを映像から取る。
    //   字幕から推測した役の段が、トップとボトムを取り違えた（2.ラッソーXガードからのリアスイープ）。映像の答えは字幕と独立に決まる。
    //   映像で上下が1つも取れなければ（立ち技だけ・失敗）、今までどおり字幕から決める
    if (opt && opt.gd) {
      try {
        const vr = await ask('vrole', '講師の位置（映像）', opt.gd);
        const lo = cues[0].t - 180, hi = cues[cues.length - 1].t + 180;
        const segs = (Array.isArray(vr && vr.segments) ? vr.segments : []).filter(x => x && (x.position === 'top' || x.position === 'bottom'))
          .filter(x => { const t = tsec(x.t), e = tsec(x.e); return !isNaN(t) && !isNaN(e) && e >= lo && t <= hi; }).slice(0, 200);
        if (segs.length) {
          R = { roles: [{ name: 'トップ', desc: '上にいる人（相手の上・外側から抑える／パスする側）' }, { name: 'ボトム', desc: '背中かお尻をマットにつけ、脚で相手に対している人（ガードの側）' }],
            scenes: segs.map(x => ({ t: String(x.t), e: String(x.e), speaker: x.position === 'top' ? 'トップ' : 'ボトム' })) };
          roleSrc = 'video';
        } else roleErr = '映像から上下を取れませんでした';
      } catch (e) { roleErr = e?.message || String(e); }
    }
    if (!roleSrc) {
      try {
        const ro = await ask('role', '役', { text: span(cues[0].t - 180, cues[cues.length - 1].t + 180) });
        const roles = (Array.isArray(ro && ro.roles) ? ro.roles : []).filter(x => x && x.name).slice(0, 2).map(x => ({ name: String(x.name).slice(0, 12), desc: String(x.desc || '').slice(0, 80) }));
        const scenes = (Array.isArray(ro && ro.scenes) ? ro.scenes : []).filter(x => x && x.speaker).slice(0, 200).map(x => ({ t: String(x.t || ''), e: String(x.e || ''), speaker: String(x.speaker) }));
        if (roles.length === 2) { R = { roles, scenes }; roleSrc = 'text'; }
      } catch (_) { R = {}; }
    }
    // ① 抜き出し
    const CH = Math.max(90, Math.ceil(dur / 16));
    const chunks = [];
    for (let i = 0; i < cues.length;) { const x = cues[i].t; let j = i; while (j < cues.length && cues[j].t < x + CH) j++; chunks.push([i, j]); i = j; }
    prog && prog('抜き出し');
    const exs = await Promise.all(chunks.map(([i, j], k) => { const x = cues[i].t, y = j < cues.length ? cues[j].t : (b != null ? b : null);
      return ask('ex', '抜き出し' + (k + 1), Object.assign({ a: fmt(x), b: y != null ? fmt(y) : '', text: span(x - 180, (y != null ? y : x + CH) + 180) }, R)); }));
    const seen = new Set();
    const lo = a == null ? -1 : a - 10, hi = b == null ? Infinity : b + 10;
    const claims = exs.flatMap(x => (x && Array.isArray(x.items) ? x.items : [])).filter(c => c && c.ja && c.kind !== '雑談' && !isNaN(tsec(c.t)) && tsec(c.t) >= lo && tsec(c.t) <= hi)
      .filter(c => { const k = String(c.quote || c.ja).toLowerCase().replace(/[\s、。,.!?「」『』（）()\-—…]/g, '').slice(0, 40); if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((x, y) => tsec(x.t) - tsec(y.t));
    if (!claims.length) throw new Error('講師が言ったことを字幕から抜き出せませんでした');
    const tEx = (Date.now() - T0) / 1000;
    // ② 骨組み
    prog && prog('骨組み');
    const cl = claims.map((c, i) => `${i + 1}. （${c.kind}）${c.ja}　${c.t}–${c.e}`).join('\n');
    const nSec = Math.max(2, Math.min(12, Math.round(dur / 120)));
    let ol = null;
    for (let tr = 0; tr < 2; tr++) { ol = await ask('ol', '骨組み', { cl, nSec }); if (ol && Array.isArray(ol.sections) && ol.sections.length) break; }
    if (!ol || !Array.isArray(ol.sections)) ol = { title: '', sections: [] };
    { const st = [...new Map(ol.sections.map(x => [Number(x && x.start), x])).values()].filter(x => x && x.start >= 1 && x.start <= claims.length).sort((p, q) => p.start - q.start);
      if (!st.length || st[0].start !== 1) st.unshift({ start: 1, name: (st[0] && st[0].name) || '', type: (st[0] && st[0].type) || '原則' });
      ol.sections = st.map((x, k) => { const end = k + 1 < st.length ? st[k + 1].start - 1 : claims.length; const from = []; for (let n = x.start; n <= end; n++) from.push(n); return { name: String(x.name || ''), type: x.type === '手順' ? '手順' : '原則', from }; }).filter(x => x.from.length); }
    const tOl = (Date.now() - T0) / 1000;
    // ③ 土台 → ④ 点検 → ⑤ 補足（パートごとに同時に）
    prog && prog('書く・点検');
    const mat = ids => ids.map(n => { const c = claims[n - 1]; return `${n}. （${c.kind}）${c.ja}　${c.t}–${c.e}　原文 "${c.quote || ''}"`; }).join('\n');
    const win = ids => { const ts = ids.flatMap(n => [tsec(claims[n - 1].t), tsec(claims[n - 1].e)]).filter(x => !isNaN(x)); return span(Math.min(...ts) - 20, Math.max(...ts) + 20); };
    const secs = await Promise.all(ol.sections.map(async (s, k) => {
      let d = null; try { d = await ask('wr', '土台' + (k + 1), Object.assign({ name: s.name, type: s.type, mat: mat(s.from), win: win(s.from) }, R)); } catch (e) { return { err: e.message }; }
      const lines = [...(Array.isArray(d.steps) ? d.steps : []).map((x, i) => ({ id: 's' + (i + 1), ...x })), ...(Array.isArray(d.points) ? d.points : []).map((x, i) => ({ id: 'p' + (i + 1), ...x }))].filter(x => x && x.text);
      if (!lines.length) return { steps: [], points: [], dropped: [] };
      let v = null; try { v = await ask('ck', '点検' + (k + 1), Object.assign({ lines: lines.map(x => `${x.id}: ${x.text}`).join('\n'), win: win(s.from) }, R)); } catch (_) { v = { v: [] }; }   // 点検できなければ全部消す（確かめていない文は出さない）
      const okMap = new Map((Array.isArray(v && v.v) ? v.v : []).map(x => [x && x.id, x]));
      const keep = x => okMap.has(x.id) && okMap.get(x.id).ok === true;
      const c = { steps: lines.filter(x => x.id[0] === 's' && keep(x)), points: lines.filter(x => x.id[0] === 'p' && keep(x)), dropped: lines.filter(x => !keep(x)).map(x => ({ text: x.text, why: (okMap.get(x.id) || {}).why || '判定なし' })) };
      const base = [...c.steps.map((x, i) => `${i + 1}. ${x.text}`), ...c.points.map(x => '・' + x.text)].join('\n');
      if (base) {
        try {
          const ex = await ask('ad', '補足' + (k + 1), { name: s.name, base });
          if (ex && ex.text) { const ck = await ask('adck', '補足点検' + (k + 1), { base, text: ex.text }); if (ck && ck.ok === true) c.extra = String(ex.text); }
        } catch (_) {}
      }
      return c;
    }));
    // 保存する形にする（各文の時刻は、根拠にした項目の区間）
    const at = srcs => { const cs = (Array.isArray(srcs) ? srcs : []).map(n => claims[Number(n) - 1]).filter(Boolean); const t = cs.map(c => tsec(c.t)).filter(x => !isNaN(x)), e = cs.map(c => tsec(c.e)).filter(x => !isNaN(x));
      const t0 = t.length ? Math.min(...t) : null, e0 = e.length ? Math.max(...e) : null; return { t: t0 != null ? fmt(t0) : null, e: t0 != null && e0 != null && e0 > t0 ? fmt(e0) : null }; };
    const L = x => Object.assign({ text: String(x.text) }, at(x.src));
    const tot = c => (c.steps || []).length + (c.points || []).length;
    const sections = ol.sections.map((s, k) => { const c = secs[k] || {}; return { name: s.name, type: s.type === '手順' ? 'procedure' : 'theory', steps: (c.steps || []).map(L), points: (c.points || []).map(L), extra: c.extra || '' }; }).filter(s => s.steps.length || s.points.length);
    const nP = ol.sections.reduce((n, s, k) => n + (s.type === '手順' ? tot(secs[k] || {}) : 0), 0), nA = secs.reduce((n, c) => n + tot(c || {}), 0);
    const mixP = Math.round(10 * nP / Math.max(1, nA));
    const note = { title: String(ol.title || ''), mix: `手順${mixP}割・原則${10 - mixP}割`, sections, roles: R.roles || [], roleSrc,
      claims: claims.map(c => ({ text: c.ja, k: c.kind, t: c.t, e: c.e })) };
    const dropped = secs.flatMap(c => (c && c.dropped) || []), errs = secs.filter(c => c && c.err).map(c => c.err);
    return { note, cost, out, sec: (Date.now() - T0) / 1000, steps: [{ step: '役・抜き出し', sec: tEx }, { step: '骨組み', sec: tOl - tEx }, { step: '書く・点検・補足', sec: (Date.now() - T0) / 1000 - tOl }],
      log, dropped, errs, nClaims: claims.length, nChunks: chunks.length, roles: R, roleSrc, roleErr };
  }
  window._wkAiNoteRun2 = run2;   // 検査・比べる道具から同じ手順を呼ぶため（画面からは gen を通る）
  window._wkAiNoteCues = cuesOf;

  // ── 作る ──
  //   opt.ranges … [{all:true}] か [{a, b, label}]（渡さなければ範囲を選ぶ窓を出す）／opt.all … 動画全体／opt.taste／opt.yes … 作り直しを確かめない／opt.silent
  async function gen(id, opt) {
    opt = opt || {};
    const v = video(id);
    const say = m => { if (!opt.silent) window.toast?.(m, 7000); return { ok: false, error: m }; };
    if (!v || !(kit().isYt?.(v) || v.pt === 'gdrive')) return say('YouTube または Google Drive の動画のみ対応しています');
    const u = user(); if (!u) return say('ログインが必要です');
    if (!isOwner()) return say('この機能は今は使えません');
    if (busy) return say(busy.id === id ? '解説を作成中です' : 'ほかの動画の解説を作成中です。終わってから始めてください');
    const gdToken = v.pt === 'gdrive' ? window.getDriveTokenIfAvailable?.() : null;
    if (v.pt === 'gdrive' && !gdToken) return say('Google Drive の認証が必要です。動画を一度再生してください。');
    // 今の解説を先に確かめる（読めないまま作ると、あるものを知らずに上書きする）
    await load(id, stOf(id)?.load === 'err');
    if (stOf(id)?.load !== 'ok') return say('今の解説を確かめられませんでした。通信を確かめて、もう一度お試しください');
    if (busy) return say('解説を作成中です');
    let ranges = opt.ranges || (opt.all ? [{ all: true }] : null), taste = '';   // v53.215 からテイストは選ばない
    let model = PICKS[opt.model] || OLD_PICKS[opt.model] ? opt.model : modelGet();
    if (!ranges) {
      const pick = await pickDialog(id); if (!pick) return { ok: false, skipped: true };
      ranges = pick.ranges; if (PICKS[pick.model]) model = pick.model;
      if (busy) return say('解説を作成中です');
    }
    const models = modelsOf(model);
    const doc0 = stOf(id)?.doc || null;
    if (opt.confirm && !opt.yes && ranges.some(r => models.some(m => partOf(doc0, keyOfRange(r, m)))) && !window.confirm('この解説を作り直しますか？\n今の解説は、新しいものができたら入れ替わります。')) return { ok: false, skipped: true };

    // 字幕が無ければ、先に字幕を作る（v53.209・オーナー「字幕がない場合は先に字幕をつくるようにして」）。
    // 自動ブックマークの「字幕から検出」と同じ: 聞くこと（範囲・テイスト）を全部終えてから、字幕生成を引数なし＝ボタンを押したのと同じに呼ぶ。
    // 字幕生成は解説ノートを知らない（依存は一方向）。言語を聞く・料金・失敗の知らせは字幕生成の側が出す
    // v53.260: 字幕の有無は毎回確かめ直す（前に開いたときの控えを使わない）。確かめられなかったときも、
    // 字幕を読みに行って「無い」と分かったら字幕を作る（オーナー「字幕ない場合は字幕つくりからはじめるように伝えたはず」。
    // 確かめられないまま進むと「字幕が見つかりません」で止まっていた）
    let madeSub = false;
    const makeSub = async () => {
      if (typeof window.vpGenSubtitle !== 'function') return say('字幕を作れませんでした');
      busy = { id, start: Date.now(), uid: u.uid, i: 0, n: ranges.length, sub: true }; delete fail[id]; render(id);
      let g = null;
      try { g = await window.vpGenSubtitle(id); } catch (e) { g = { ok: false, error: e?.message || String(e) }; }
      busy = null; delete subsOf[id];
      if (!g || !g.ok) { render(id); return { ok: false, skipped: !!g?.skipped, error: g?.error || '' }; }
      madeSub = true;
      if (window._vpAiKit?.subsOf) window._vpAiKit.subsOf(id).then(r => { subsOf[id] = r; render(id); }).catch(() => {});
      return null;
    };
    let sb = null;
    if (window._vpAiKit?.subsOf) { try { sb = subsOf[id] = await window._vpAiKit.subsOf(id); } catch (_) {} }
    let tr0 = null;
    if (sb && sb.ok && !sb.labels.length) { const r = await makeSub(); if (r) return r; }
    else {
      // 有無を確かめられなかった（sb が ok でない）か、あると言われたとき: 実際に読んでみて、無ければ作る
      try { tr0 = await kit().transcript(v, gdToken); }
      catch (e) { if (e && e.noSub) { const r = await makeSub(); if (r) return r; } }
    }

    const J = window.wkAiJobs, start = Date.now(), SK = u.uid + '|' + id;
    busy = { id, start, uid: u.uid, i: 1, n: ranges.length }; delete fail[id];
    const goSee = () => { if (window.openVPanelId === id) show(id); else window.openVPanel?.(id); };
    const jset = () => J?.set('note', { phase: 'run', head: '解説を作成中', label: busy.n > 1 ? `${busy.i} / ${busy.n}` : '', title: v.title || '', vid: id, start, go: '', onGo: null });
    jset(); render(id); window.wkVpDrawerRefresh?.();
    const made = [], errs = []; let cost = 0;
    try {
      let tr = (tr0 && tr0.text && !madeSub) ? tr0 : await kit().transcript(v, gdToken);
      // Drive は作った直後の字幕ファイルが検索にまだ出ないことがあるので、空なら一度だけ待って読み直す（自動ブックマークと同じ）
      if (madeSub && !(tr && tr.text)) { await new Promise(r => setTimeout(r, 1500)); tr = await kit().transcript(v, gdToken); }
      if (!(tr && tr.text)) throw new Error(madeSub ? '字幕は作成できました。まだ読み込めないので、もう一度「解説を作る」を押してください' : '字幕を読み込めませんでした');
      // 1つの範囲を1つのモデルで作る（AI に頼んで読むまで）。保存は後で1つずつ（画面の中の控えを同時に書き換えない）
      const ask = async (r, a, b, text, model) => {
        const rkey = keyOfRange(r.all ? r : { a, b }, model), tag = models.length > 1 ? `${MODELS[model]}: ` : '';
        if (model === 'split') {
          // v53.249: 段ごとに1回ずつサーバーに頼み、画面で段をつなぐ（run2）
          try {
            const call = async (step, payload) => {
              try {
                const res = await fetch('/api/ai-summary', { method: 'POST', headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(Object.assign({ idToken: await u.getIdToken(), mode: 'chapters', source: 'ainote2', step }, payload)) });
                const d = await res.json().catch(() => ({}));
                if (!res.ok && !d.error) d.error = 'HTTP ' + res.status;
                return d;
              } catch (e) { return { error: e?.message || String(e) }; }
            };
            const R = await run2(cuesOf(tr.text), r.all ? null : a, r.all ? null : b, call, ph => { busy.phase = ph; render(id); },
              v.pt === 'gdrive' && gdToken ? { gd: { gdFileId: (v.id || '').replace(/^gd-/, ''), accessToken: gdToken } } : null);
            const RL = R.roles || {};
            const roleTxt = `【役（${R.roleSrc === 'video' ? '講師の位置は映像から' : R.roleSrc === 'text' ? '講師の位置は字幕から推測' : '決められなかった'}）】${R.roleErr ? `\n映像: ${R.roleErr}` : ''}\n${(RL.roles || []).map(x => `・${x.name}：${x.desc}`).join('\n')}\n${(RL.scenes || []).map(x => `${x.t}〜${x.e} 講師＝${x.speaker}`).join('\n')}\n\n`;
            cost += R.cost;
            raws[id] = raws[id] || {};
            raws[id][rkey] = { text: roleTxt + `【講師が言ったこと（抜き出し ${R.nClaims}件・区切り ${R.nChunks}）】\n${R.note.claims.map((c, i) => `${i + 1}. （${c.k}）${c.text}　${c.t}–${c.e || ''}`).join('\n')}\n\n【点検で消した文（${R.dropped.length}）】\n${R.dropped.map(x => `・${x.text}　← ${x.why}`).join('\n')}${R.errs.length ? `\n\n【書けなかったパート】\n${R.errs.join('\n')}` : ''}\n\n【ノート】\n${JSON.stringify(R.note)}`,
              model: MODELS.split, usage: { promptTokenCount: '?', candidatesTokenCount: R.out }, cost: R.cost, timing: R.steps.map(x => ({ step: x.step, ms: x.sec * 1000, out: '' })), at: Date.now(), err: '' };
            const note = normNote(R.note, r.all ? { dur } : { dur, a, b });
            if (!note) { raws[id][rkey].err = '点検を通った文がありませんでした'; throw new Error('字幕で確かめられる文が1つも残りませんでした（「AI の返事」で中身を見られます）'); }
            const stat = { sec: Math.round(R.sec), out: R.out, cost: R.cost, steps: R.steps.map(x => ({ step: x.step, sec: Math.round(x.sec), out: 0 })), dropped: R.dropped.length };
            return { ok: true, rkey, model, note, stat, clipped: false };
          } catch (e) { console.warn('[ainote] 失敗:', e); return { ok: false, msg: (r.all ? '' : `${fmt(r.a)}〜: `) + (e?.message || String(e)) }; }
        }
        try {
          // 字幕だけを渡す（引き継ぎ書「解説の本体は字幕から作り、映像の読み込みは任意の追加処理（フェーズ2）」）
          const res = await fetch('/api/ai-summary', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken: await u.getIdToken(), mode: 'chapters', source: 'ainote', transcript: text, taste, model,
              range: r.all ? '' : `${fmt(a)}〜${fmt(b)}`,
              title: v.title || '', channel: v.ch || v.channel || '', playlist: v.pl || '' }),
          });
          const d = await res.json().catch(() => ({}));
          (raws[id] || (raws[id] = {}))[rkey] = { text: d.raw1 ? `【1段目：講師の主張の抜き出し】\n${d.raw1}\n\n【2段目：ノート】\n${d.raw2 || d.summary || d.error || ''}` : String(d.summary || d.error || ''), model: d.model || '', usage: d.usage || null, cost: d.costUsd || 0, timing: Array.isArray(d.timing) ? d.timing : null, at: Date.now(), err: '' };
          if (!res.ok || !d.summary) throw new Error((d.error || ('HTTP ' + res.status)) + (d.detail ? `（${d.detail}）` : ''));
          if (d.cut) throw new Error('AI の返事が途中で切れました（' + d.cut + '）。範囲を短くして作り直してください');
          if (d.model) console.log('[ainote] model:', d.model);
          let parsed;
          try { parsed = JSON.parse(String(d.summary).replace(/^```[a-z]*\n?/i, '').replace(/\n?```\s*$/, '').trim()); }
          catch (e) { raws[id][rkey].err = 'JSON として読めませんでした'; throw new Error('結果を読み取れませんでした（「AI の返事」で中身を見られます）'); }
          if (d.usage) console.log('[ainote] tokens:', d.usage, '/ 概算 $', d.costUsd);
          cost += Number(d.costUsd) || 0;
          const note = normNote(parsed, r.all ? { dur } : { dur, a, b });
          if (!note) { raws[id][rkey].err = '解説のパートが1つも読み取れませんでした'; throw new Error('AI が解説を返しませんでした（「AI の返事」で中身を見られます）'); }
          // v53.238: かかった時間・出力トークン・料金をその解説と一緒に残す（比べるため。リロードしても見える）
          const tm = Array.isArray(d.timing) ? d.timing : [];
          const stat = { sec: Math.round(tm.reduce((n, x) => n + (Number(x.ms) || 0), 0) / 1000), out: (d.usage && d.usage.candidatesTokenCount) || 0, cost: Number(d.costUsd) || 0,
            steps: tm.map(x => ({ step: String(x.step || ''), sec: Math.round((Number(x.ms) || 0) / 1000), out: Number(x.out) || 0 })), reviewed: d.reviewed ? 1 : 0 };
          return { ok: true, rkey, model, note, stat, clipped: !!(d.clipped || (r.all && tr.clipped)) };
        } catch (e) { console.warn('[ainote] 失敗:', e); return { ok: false, msg: (r.all ? '' : `${fmt(r.a)}〜: `) + tag + (e?.message || String(e)) }; }
      };
      const dur = Number(v.duration) || 0;
      for (let i = 0; i < ranges.length; i++) {
        const r = ranges[i]; busy.i = i + 1; jset(); render(id);
        let text = tr.text, a = null, b = null;
        if (!r.all) {
          const sl = sliceTranscript(tr.text, r.a, r.b);
          if (!sl.text) { errs.push(`${fmt(r.a)}〜: この範囲に字幕がありません`); continue; }
          text = sl.text; a = Math.round(r.a); b = Math.round(r.b != null ? r.b : sl.last + 10);
        }
        // モデルが2つなら同時に頼む（待ち時間を倍にしない）
        const outs = await Promise.all(models.map(m => ask(r, a, b, text, m)));
        for (const o of outs) {
          if (!o.ok) { errs.push(o.msg); continue; }
          try {
            if (user()?.uid !== u.uid) throw new Error('アカウントが変わったので保存しませんでした');
            const key = o.rkey, at = Date.now(), md = MODELS[o.model], clipped = o.clipped, note = o.note, stat = o.stat || null;
            const cur = stOf(id)?.doc || null, prev = partOf(cur, key);
            // その範囲の欄だけを、全部そろえて書く（前の欄が残らない）。ほかの範囲・ほかの欄には触らない
            const base = { v: VER, vid: id, title: v.title || '', at };
            // 動画全体を Pro で作ったときも parts に入れる（all_pro・a=0／b=長さ）。Flash の動画全体（note）を消さない
            // v53.224: base を書き換えない（前は Object.assign(base, …) で base に parts が入り、下の画面の控えでほかの範囲の解説が消えていた。
            // クラウドは merge なので無事。画面だけ、リロードするまで最後に作った1つしか出なかった＝オーナー「リロードしないと表示されない」）
            const patch = key === 'all' ? Object.assign({}, base, { note, noteAt: at, noteModel: md, noteStat: stat, taste, clipped })
              : Object.assign({}, base, { parts: { [key]: { a: r.all ? 0 : a, b: r.all ? Math.round(dur) : b, label: r.all ? '' : String(r.label || ''), at, taste, model: md, clipped, stat, note } } });
            await ref(u.uid, id).set(patch, { merge: true });
            const next = cur ? clone(cur) : {};
            if (key === 'all') Object.assign(next, patch); else { Object.assign(next, base); next.parts = Object.assign({}, next.parts, patch.parts); }
            S.set(SK, { load: 'ok', doc: next, p: Promise.resolve(next) });
            made.push({ key, at, prev });
          } catch (e) { console.warn('[ainote] 失敗:', e); errs.push((r.all ? '' : `${fmt(r.a)}〜: `) + (models.length > 1 ? `${MODELS[o.model]}: ` : '') + (e?.message || String(e))); }
        }
      }
    } catch (e) { console.warn('[ainote] 失敗:', e); errs.push(e?.message || String(e)); }
    busy = null;
    if (made.length) { writeIndex(u.uid, id); queueShots(id, made.map(m => m.key)); }   // 場面写真は作った直後に裏で選ぶ（v53.228）
    if (errs.length) fail[id] = errs.join(' ／ ') + (made.length ? '' : (partsOf(doc0).length ? '（今の解説はそのままです）' : ''));
    // 作り直した範囲は、前の解説に戻せる（今の解説がこの回のもののままのときだけ）
    const redo = made.filter(m => m.prev);
    const undo = redo.length ? async () => {
      if (user()?.uid !== u.uid) return;
      let n = 0;
      for (const m of redo) {
        const cur = stOf(id)?.doc, now = partOf(cur, m.key);
        if (!now || now.at !== m.at) continue;   // その後に作り直された・消された
        const p = m.prev;
        const patch = m.key === 'all' ? { note: p.note, noteAt: p.at, noteModel: p.model || '', taste: p.taste || '', clipped: !!p.clipped } : { parts: { [m.key]: { a: p.a, b: p.b, label: p.label, at: p.at, taste: p.taste || '', model: p.model || '', clipped: !!p.clipped, note: p.note } } };
        try {
          await ref(u.uid, id).set(patch, { merge: true });
          const next = clone(cur); if (m.key === 'all') Object.assign(next, patch); else next.parts = Object.assign({}, next.parts, patch.parts);
          S.set(SK, { load: 'ok', doc: next, p: Promise.resolve(next) }); n++;
        } catch (e) { window.toast?.('戻せませんでした: ' + (e?.message || e), 7000); }
      }
      if (n) { writeIndex(u.uid, id); render(id); }
      window.toast?.(n ? '↩ 前の解説に戻しました' : '戻せませんでした（その後に作り直されています）');
    } : null;
    if (!made.length) J?.set('note', { phase: 'fail', head: '解説を作れませんでした', label: fail[id] || '', title: v.title || '', go: '' });
    else if (undo) J?.set('note', { phase: 'done', head: '解説を作り直しました', label: errs.length ? `${errs.length}件は作れませんでした` : '', title: v.title || '', go: '前の解説に戻す', goOnly: true, onGo: undo, ttl: 90000 });
    else J?.set('note', { phase: 'done', head: '解説ができました', label: (made.length > 1 ? `${made.length}件` : '') + (errs.length ? ` ${errs.length}件は作れませんでした` : ''), title: v.title || '', go: '見る', onGo: goSee, ttl: 60000 });
    render(id); window.wkVpDrawerRefresh?.();
    return made.length ? { ok: true, n: made.length, cost, undo, errors: errs } : { ok: false, error: fail[id] || '' };
  }
  // 索引（Notes タブの一覧用）: その動画の1件ぶんだけ足す。書けなくても解説は保存済みなので、失敗は知らせるだけ
  function writeIndex(uid, id) {
    const doc = stOf(id)?.doc, ps = partsOf(doc);
    if (!ps.length) return;
    idxRef(uid).set({ items: { [keyOf(id)]: { vid: id, title: doc.title || '', head: ps[0].note.title || '', n: ps.length, at: doc.at || Date.now() } } }, { merge: true })
      .catch(e => console.warn('[ainote] 一覧に載せられませんでした:', e));
  }
  window.wkAiNoteGen = gen;

  // ── 消す（その範囲の1欄だけ・確かめてから） ──
  async function del(id, key, opt) {
    const u = user(), st = stOf(id);
    if (!u || !isOwner() || busy || !st || st.load !== 'ok' || !partOf(st.doc, key)) return { ok: false };
    if (!(opt && opt.yes) && !window.confirm('この解説を消しますか？\n消えるのはこの範囲の解説だけです（メモ・ブックマークは変わりません）。')) return { ok: false, skipped: true };
    const DEL = firebase.firestore.FieldValue.delete();
    try {
      await ref(u.uid, id).update(key === 'all' ? { note: DEL, noteAt: DEL } : { ['parts.' + key]: DEL });
      const next = clone(st.doc); if (key === 'all') { delete next.note; delete next.noteAt; } else if (next.parts) delete next.parts[key];
      const left = partsOf(next).length;
      S.set(u.uid + '|' + id, { load: 'ok', doc: left ? next : null, p: Promise.resolve(left ? next : null) });
      if (left) writeIndex(u.uid, id); else idxRef(u.uid).update({ ['items.' + keyOf(id)]: DEL }).catch(() => {});
      render(id); window.toast?.('解説を消しました');
      return { ok: true };
    } catch (e) { window.toast?.('消せませんでした: ' + (e?.message || e), 7000); return { ok: false, error: String(e?.message || e) }; }
  }
  window.wkAiNoteDel = del;

  // 解説の欄を開いて見せる
  function show(id) {
    window.wkVpFoldOpen?.('note');
    const row = document.getElementById('vp-note-row-' + id);
    if (row && row.style.display !== 'none') row.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  // ⚙ の「AI」の行から: 解説があれば開いて見せる・無ければ範囲を選ぶ窓
  window.wkAiNoteGo = async function (id) {
    show(id);
    const doc = await load(id);
    if (!doc && stOf(id)?.load === 'ok') return gen(id);
    return { ok: true, shown: true };
  };
  // ⚙ の「AI」の行が読む（vp-ai.js）
  window.wkAiNoteState = function (id) {
    const st = stOf(id);
    return { has: !!(st && st.doc), loaded: !!st && st.load === 'ok', busy: busy ? { id: busy.id, start: busy.start } : null };
  };
  // 検査用（読むだけ）
  // 1つの場面の写真を選ぶ（v53.228 の決まりそのまま）。解説ノート（Opus）をメモに入れるときにも使う（v53.267）。
  // 戻り値 { t, by:'ai'|'score', canvas(960px) }。候補が撮れなければ null
  async function pickShot(vel, t0, dur, s) {
    const cands = await shotCands(vel, t0, dur); if (!cands.length) return null;
    let pick = null, by = 'ai'; const u = user();
    try { if (u) pick = await askShot(u, s, cands); } catch (e) { console.warn('[ainote] 写真を AI が選べませんでした:', e); }
    if (!pick) { pick = cands.slice().sort((a, b) => b.score - a.score)[0]; by = 'score'; }
    const big = await kit().grab(vel, pick.t, 960);
    return { t: pick.t, by, canvas: big || pick.c };
  }
  window._wkAiNoteKit = { pickShot, rankFrames, queueShots, setShot, shotPending, normNote, secOf, keyOf, load, state: stOf, partsOf, rangesOf, sliceTranscript, pick: pickDialog, partHTML };

  // ── 押したとき（欄の中だけ） ──
  document.addEventListener('click', e => {
    const box = e.target.closest?.('.vp-an[data-vid]'); if (!box) return;
    const id = box.dataset.vid, here = window.openVPanelId === id;
    const mk = e.target.closest('[data-an-mk]');
    if (mk) { const [k, m] = mk.dataset.anMk.split("|"); const p = partOf(stOf(id)?.doc, k); if (p) gen(id, { ranges: [baseOfKey(p.key) === 'all' ? { all: true } : { a: p.a, b: p.b, label: p.label }], model: m }); return; }
    const zm = e.target.closest('[data-an-zoom]');
    if (zm) { const src = imgs.get(zm.dataset.anZoom); if (typeof src === 'string' && src.startsWith('data:')) zoom(src); return; }
    const ssh = e.target.closest('[data-an-setshot]');
    if (ssh) { const [k, i] = ssh.dataset.anSetshot.split('|'); setShot(id, k, Number(i)); return; }
    const mt = e.target.closest('[data-an-mt]');
    if (mt) { const [g, k] = mt.dataset.anMt.split('|'); mtab[id + '|' + g] = k; render(id); return; }
    const lp = e.target.closest('[data-an-lp]');
    if (lp) {   // 区間の札: くり返し再生（もう一度押すと止まる）。ほかの動画ならその位置から開く
      const [a, b] = lp.dataset.anLp.split('|').map(Number);
      if (!here) { window.vpOpenAt?.(id, a); return; }
      const K = DK(), ls = K.loopState?.() || {};
      // v53.260: 頭を出すだけでなく再生も始める（オーナー「そこの頭を出すだけじゃなくて再生がはじまるように」）
      if (!loopOn) { K.loopStop?.(); kit().seek?.(a); K.play?.(); markLoop(); return; }
      if (ls.on && Math.abs(ls.a - a) < 0.5 && Math.abs(ls.b - b) < 0.5) K.loopStop?.(); else { if (K.loop) K.loop(a, b); else kit().seek?.(a); K.play?.(); }
      markLoop(); return;
    }
    const sv = e.target.closest('[data-an-sv]');
    if (sv) {   // その区間をループに保存（ループの保存のカードを開くだけ。保存はカードで決める）
      const [a, b] = sv.dataset.anSv.split('|').map(Number);
      const li = sv.closest('li, .an-ng'), sec = sv.closest('.an-sec');
      const name = (li?.querySelector('span')?.textContent || sec?.querySelector('.an-st')?.textContent || '').replace(/^\d+\.\s*/, '').slice(0, 40);
      window.wkDrillFromRange?.(id, a, b, name); return;
    }
    const t = e.target.closest('[data-an-t]');
    if (t) { const sec = Number(t.dataset.anT) || 0; if (here) kit().seek?.(sec); else window.vpOpenAt?.(id, sec); return; }
    const doc = stOf(id)?.doc;
    const rt = e.target.closest('[data-an-rate]');
    if (rt) { rate = Number(rt.dataset.anRate) || 1; if (here) DK().setRate?.(rate); box.querySelectorAll('[data-an-rate]').forEach(b => b.classList.toggle('on', Number(b.dataset.anRate) === rate)); return; }
    const rw = e.target.closest('[data-an-raw]');
    if (rw) { rawDialog(id, rw.dataset.anRaw); return; }
    if (e.target.closest('[data-an-looptog]')) { loopOn = !loopOn; if (!loopOn) DK().loopStop?.(); box.querySelectorAll('[data-an-looptog]').forEach(b => b.classList.toggle('on', loopOn)); markLoop(); return; }
    const go = e.target.closest('[data-an-go]');
    if (go) { e.preventDefault(); const sec = go.closest('.an-part')?.querySelectorAll('.an-sec')[Number(go.dataset.anGo)]; sec?.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
    if (e.target.closest('[data-an-gen]')) { gen(id); return; }
    const rg = e.target.closest('[data-an-regen]');
    if (rg) { const p = partOf(doc, rg.dataset.anRegen); if (p) gen(id, { ranges: [baseOfKey(p.key) === 'all' ? { all: true } : { a: p.a, b: p.b, label: p.label }], model: 'split', confirm: true }); return; }   // v53.249: 作り直すのはいつも今の作り方
    const dl = e.target.closest('[data-an-del]');
    if (dl) { del(id, dl.dataset.anDel); return; }
    if (e.target.closest('[data-an-retry]')) { load(id, true); render(id); return; }
  }, true);   // 動画パネルは中のクリックを外へ伝えないので、先に受け取る（capture）

  // ── 古い「解説」の保存データを消す（2026-12-15 オーナー「すでにある解説の中のデータも消していい」）──
  // 消すのは users/{uid}/data の ainote_*（解説の本文）・ainoteimg_*（その写真）・ainoteIndex（一覧）だけ。
  // 動画・メモ（v.memo＝解説ノート（Opus）が入る所）・ブックマーク・ほかの文書には触らない。名前を1つずつ確かめてから消す。
  // オーナーでログインしている端末で1回だけ（終わったらこの端末に印・失敗したら印を付けずに次の起動でもう一度）
  const WIPE_RE = /^(ainote_[\w-]{1,200}|ainoteimg_[\w-]{1,240}|ainoteIndex)$/;
  async function wipeOld() {
    const u = user(); if (!u || !isOwner() || !window.firebase?.firestore) return false;
    const mark = 'wk_ainoteWiped_' + u.uid;
    try { if (localStorage.getItem(mark)) return true; } catch (_) {}
    const col = db().collection('users').doc(u.uid).collection('data'), FP = firebase.firestore.FieldPath.documentId();
    const ids = new Set();
    for (const pre of ['ainote_', 'ainoteimg_']) {
      const qs = await col.where(FP, '>=', pre).where(FP, '<', pre + '').get();
      qs.forEach(d => ids.add(d.id));
    }
    if ((await col.doc(INDEX).get()).exists) ids.add(INDEX);
    const list = [...ids].filter(x => WIPE_RE.test(x));
    for (let k = 0; k < list.length; k += 400) {
      const b = db().batch(); list.slice(k, k + 400).forEach(x => b.delete(col.doc(x))); await b.commit();
    }
    try { localStorage.setItem(mark, String(Date.now())); } catch (_) {}
    console.log('[ainote] 古い解説のデータを消しました:', list.length, '件');
    return true;
  }
  window.wkAiNoteWipeOld = wipeOld;
  let _wipeTries = 0;
  const _wipeT = setInterval(() => {
    if (++_wipeTries > 120) return clearInterval(_wipeT);   // 10分見て、ログインしなければやめる（次の起動でまた見る）
    if (!user() || !isOwner()) return;
    clearInterval(_wipeT);
    wipeOld().catch(e => console.warn('[ainote] 古い解説のデータを消せませんでした（次の起動でもう一度）:', e));
  }, 5000);
})();
