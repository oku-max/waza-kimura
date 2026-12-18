// ═══ WAZA KIMURA — クラウドの保存の大きさを測る（読むだけ・何も書かない）═══
//
// 使い方: WAZA KIMURA をブラウザで開いてログインした状態で、
//   F12 → Console にこのファイルの中身を全部貼り付けて Enter。
// 結果は表（console.table）と、最後にコピー用の JSON が出る。
//
// 測るもの:
//   1. Firestore users/<uid>/data の全文書: 1つずつの大きさ（1MB 上限にどれだけ近いか）と件数の目安
//   2. Firestore users/<uid>/snapshots（写真）: 本数（集計クエリ）と、先頭5件から見積もった合計
//   3. Firebase Storage users/<uid>/videos.json: ファイルの大きさと最終保存
//
// 前提（数字を読むときに必ず添える）:
//   - 「大きさ」は JSON にした文字数（Blob のバイト数）。Firestore が数える文書の大きさ
//     （欄の名前＋値＋文書名）とは数%〜1割ほどずれる。1MB 上限に近いかどうかの目安として使う。
//   - 写真の合計は「先頭5件の平均 × 本数」の見積もり。写真の大きさは1枚ずつ違う。
//   - この実行自体が Firestore を読む: data の文書数 ＋ 写真5件 ＋ 集計1回。書き込みは 0。
(async () => {
  const fb = window.firebase;
  const user = fb?.auth?.().currentUser;
  if (!user) { console.log('ログインしていません'); return; }
  const uid = user.uid;
  const db = fb.firestore();
  const LIMIT = 1048576;
  const kb = n => (n / 1024).toFixed(1) + ' KB';
  const bytes = o => { try { return new Blob([JSON.stringify(o)]).size; } catch (e) { return -1; } };
  const nkeys = o => (o && typeof o === 'object') ? Object.keys(o).length : 0;
  const hint = (id, d) => {
    if (!d) return '';
    if (id === 'notes') return `フォルダ ${(d.data || []).length}・ルート ${(d.root || []).length}`;
    if (id === 'murmurs') return `記録 ${(d.data || []).length}・テンプレ ${(d.tpls || []).length}`;
    if (id === 'drills') return `ループ ${nkeys(d.items)}・リスト ${nkeys(d.menus)}`;
    if (id === 'playback') return `動画 ${nkeys(d.pos)}`;
    if (id === 'groupings') return `グルーピング ${nkeys(d.items)}`;
    if (id === 'cvFilters') return `リスト ${nkeys(d.snaps)}`;
    if (id === 'settings') return `customViews(旧) ${(d.customViews || []).length}・tagSettings ${(d.tagSettings || []).length}`;
    if (id === 'cv_index') return `索引 ${(d.ids || []).length}`;
    if (id.startsWith('cv_')) return `動画 ${((d.view && d.view.videoIds) || []).length}（${(d.view && d.view.label) || ''}）`;
    if (id.startsWith('ytsub_')) return `言語 ${nkeys(d.tracks)}`;
    if (id === 'tagRegistry') return `グループ ${((d.reg && d.reg.groups) || []).length}・枠 ${((d.reg && d.reg.slots) || []).length}`;
    return '';
  };
  const out = { at: new Date().toISOString(), uid, data: [], groups: {}, snapshots: {}, videosJson: {} };

  // 1) data の全文書
  const snap = await db.collection('users').doc(uid).collection('data').get();
  let total = 0;
  const rows = [];
  snap.forEach(doc => {
    const d = doc.data();
    const b = bytes(d);
    total += Math.max(0, b);
    rows.push({ 文書: doc.id, 大きさ: kb(b), 上限比: (b / LIMIT * 100).toFixed(1) + '%', 中身の目安: hint(doc.id, d), _b: b });
  });
  rows.sort((a, b) => b._b - a._b);
  console.log(`── Firestore users/${uid}/data ── ${rows.length} 文書・合計 ${kb(total)}（1文書の上限は 1024 KB）`);
  console.table(rows.map(({ _b, ...r }) => r));
  out.data = rows.map(r => ({ id: r.文書, bytes: r._b, hint: r.中身の目安 }));
  const grp = (prefix) => { const g = rows.filter(r => r.文書.startsWith(prefix)); return { n: g.length, bytes: g.reduce((s, r) => s + Math.max(0, r._b), 0) }; };
  out.groups = { cv_: grp('cv_'), ytsub_: grp('ytsub_') };
  console.log(`カスタムリスト cv_*: ${out.groups.cv_.n} 文書・合計 ${kb(out.groups.cv_.bytes)} / YouTube字幕 ytsub_*: ${out.groups.ytsub_.n} 文書・合計 ${kb(out.groups.ytsub_.bytes)}`);
  const near = rows.filter(r => r._b >= LIMIT * 0.5);
  if (near.length) console.warn('⚠️ 上限の半分を超えている文書:', near.map(r => `${r.文書} ${r.大きさ}`).join(' / '));
  else console.log('上限の半分（512 KB）を超えている文書はありません');

  // 2) 写真（snapshots サブコレクション）
  try {
    const col = db.collection('users').doc(uid).collection('snapshots');
    let count = null;
    try { const agg = await col.count().get(); count = agg.data().count; } catch (e) { console.warn('[snapshots] 集計クエリが使えませんでした:', e?.message || e); }
    const sample = await col.limit(5).get();
    const sizes = []; sample.forEach(doc => sizes.push(bytes(doc.data())));
    const avg = sizes.length ? sizes.reduce((a, b) => a + b, 0) / sizes.length : 0;
    out.snapshots = { count, sampleN: sizes.length, sampleAvgBytes: Math.round(avg), sampleBytes: sizes, estTotalBytes: count != null ? Math.round(avg * count) : null };
    console.log(`── 写真 users/${uid}/snapshots ── 本数 ${count ?? '不明'}・先頭${sizes.length}件の平均 ${kb(avg)}（${sizes.map(kb).join(', ')}）→ 合計の見積もり ${count != null ? kb(avg * count) : '不明'}`);
  } catch (e) { console.warn('[snapshots] 読めませんでした:', e?.message || e); }

  // 3) videos.json（Storage）
  try {
    const meta = await fb.storage().ref(`users/${uid}/videos.json`).getMetadata();
    out.videosJson = { bytes: Number(meta.size) || 0, updated: meta.updated, updatedAt: meta.customMetadata?.updatedAt || '' };
    console.log(`── Storage users/${uid}/videos.json ── ${(out.videosJson.bytes / 1048576).toFixed(2)} MB・最終保存 ${out.videosJson.updatedAt || meta.updated}`);
  } catch (e) { console.warn('[videos.json] メタデータを読めませんでした:', e?.message || e); }

  console.log('── コピー用 JSON ──');
  console.log(JSON.stringify(out));
  window.__wkUsage = out;
  return out;
})();
