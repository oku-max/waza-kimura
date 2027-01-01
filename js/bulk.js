// ═══ WAZA KIMURA — Bulk操作 ═══

export function openBulkVPanel() {
  if (!(window.selIds||new Set()).size) { window.toast?.('動画を選択してください'); return; }
  const panel = document.getElementById('bulk-vpanel');
  const body = document.getElementById('bulk-vpanel-body');
  const sub = document.getElementById('bulk-vpanel-subtitle');
  if (!panel || !body) return;
  if (sub) sub.textContent = window.selIds.size + '本の動画を編集中';
  body.innerHTML = buildBulkDrawerHTML();
  panel.classList.add('show');
  document.body.style.overflow = 'hidden';
}

export function closeBulkVPanel() {
  const panel = document.getElementById('bulk-vpanel');
  if (panel) panel.classList.remove('show');
  document.body.style.overflow = '';
  // パネルを閉じた後に即座にUI反映
  window.AF?.();
  if (window.bulkCtx === 'organize') window.renderOrg?.();
}

// 一括編集VPanel用のDrawerHTML（vパネルスタイル）
export function buildBulkDrawerHTML() {
  const selVids = [...(window.selIds||new Set())].map(id=>(window.videos||[]).find(v=>v.id===id)).filter(Boolean);
  const _esc = s => String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  // 練習回数（カウント）の欄は v52.890 で廃止（オーナー「古い、使ってない」）。数えるのはカスタム列の「± カウンター」。
  // 保存済みの v.practice は消さない（読まない・書かないだけ）。
  const markSec = '';

  // ── チャンネル・プレイリスト section ──
  const commonCh = selVids.every(v=>(v.ch||v.channel||'')===(selVids[0]?.ch||selVids[0]?.channel||'')) ? (selVids[0]?.ch||selVids[0]?.channel||'未設定') : '（複数）';
  const commonPl = selVids.every(v=>(v.pl||'')===(selVids[0]?.pl||'')) ? (selVids[0]?.pl||'未分類') : '（複数）';

  const srcSec = `<div class="fsec">
    <div class="fsec-title">チャンネル・プレイリスト</div>
    <div class="vp-row">
      <span class="vp-lbl">チャンネル</span>
      <div class="vp-dd-wrap">
        <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">
          <span class="chip active">${_esc(commonCh)}</span>
          <div class="chip" style="border-style:dashed" onclick="bvpTogDd('ch')">✎ 変更</div>
        </div>
        <div class="vp-dd" id="bvp-dd-ch" style="display:none">
          <input class="vp-dd-search" id="bvp-ch-inp" placeholder="検索・新規追加..."
            oninput="bvpChSuggest(this)" onfocus="bvpChSuggest(this)"
            onblur="setTimeout(()=>{const s=document.getElementById('bvp-ch-sug');if(s)s.innerHTML='';},200)"
            onkeydown="if(event.key==='Enter'){bvpSetChannel();event.preventDefault();}">
          <div class="vp-dd-list" id="bvp-ch-sug"></div>
          <button class="vp-tags-add-btn" style="width:100%;margin-top:6px" onclick="bvpSetChannel()">✓ 変更する</button>
        </div>
      </div>
    </div>
    <div class="vp-row">
      <span class="vp-lbl">プレイリスト</span>
      <div class="vp-dd-wrap">
        <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">
          <span class="chip active">${_esc(commonPl)}</span>
          <div class="chip" style="border-style:dashed" onclick="bvpTogDd('pl')">✎ 変更・検索</div>
        </div>
        <div class="vp-dd" id="bvp-dd-pl" style="display:none">
          <input class="vp-dd-search" id="bvp-pl-inp" placeholder="検索・新規追加..."
            oninput="bvpPlSuggest(this)" onfocus="bvpPlSuggest(this)"
            onblur="setTimeout(()=>{const s=document.getElementById('bvp-pl-sug');if(s)s.innerHTML='';},200)"
            onkeydown="if(event.key==='Enter'){bvpSetPlaylist();event.preventDefault();}">
          <div class="vp-dd-list" id="bvp-pl-sug"></div>
          <button class="vp-tags-add-btn" style="width:100%;margin-top:6px" onclick="bvpSetPlaylist()">✓ 変更する</button>
        </div>
        <div style="display:flex;gap:5px;flex-wrap:wrap">
          <button class="vp-pl-btn" onclick="openBulkPlOp('move')">↪ 移動</button>
          <button class="vp-pl-btn" onclick="openBulkPlOp('copy')">⧉ コピー</button>
          <button class="vp-pl-btn vp-pl-btn-del" onclick="bulkPlRemove()">✕ 削除</button>
        </div>
      </div>
    </div>
  </div>`;

  // ── タグ section（動画パネルと同じ作り・段階2c）──
  // タグ1〜4の枠のグループを並べ、選択肢の数で見せ方を決める（少なければ並べて押す、多ければプルダウン）。
  // 「付いている」＝選んだ動画のすべてに付いている値。押すと、全部に付いていれば全部から外し、そうでなければ全部に付ける。
  // 値は onclick の文字列に埋め込まず data 属性で渡す（' を含む値でボタンが壊れていた）。
  const _TGR = window.tagRegistry;
  const _TGS = _TGR ? _TGR.slots().filter(g => g && (['tb','cat','pos','tags'].includes(g.store) || g.store === 'map'))
    .filter(g => { if (g.store === 'map') return true; const s = (window.tagSettings || []).find(t => t.key === g.store); return s ? s.visible !== false : true; }) : [];
  const _ONC = { tb:'on-tb', cat:'on-cat', pos:'on-pos', tags:'on-tags' };
  const _tagRow = g => {
    const cls = _ONC[g.store] || 'on-tags';
    const common = [...new Set(selVids.flatMap(v => _TGR.valuesOf(v, g.id)))].filter(t => selVids.every(v => _TGR.valuesOf(v, g.id).includes(t)));
    const da = t => `data-gid="${_esc(g.id)}"` + (t != null ? ` data-val="${_esc(t)}"` : '');
    let inner;
    if (_TGR.displayMode(g.options.length) === 'chips') {
      const shown = g.options.concat(common.filter(t => !g.options.includes(t)));
      inner = _TGR.sectionChips(g, shown, t => `<span class="vp-chip${common.includes(t) ? ' ' + cls : ''}" style="cursor:pointer" ${da(t)} onclick="bvpTagChip(this)">${_esc(t)}</span>`);   // 中のタググループで区切る（v53.095）
      inner += _bvpDdHTML(g, da);   // 並べて押す形でも新しい値を打ち込める（v52.947）
    } else {
      inner = common.map(t => `<span class="vp-chip ${cls}" style="cursor:pointer" ${da(t)} onclick="bvpTagRemove(this)">${_esc(t)} ×</span>`).join('') + _bvpDdHTML(g, da);
    }
    return `<div class="vp-row"><span class="vp-lbl" data-user-text="1">${_esc(g.name)}</span><div class="vp-chips">${inner}</div></div>`;
  };
  const tagSec = _TGS.length ? `<div class="fsec">
    <div class="fsec-title">タグ</div>
    ${_TGS.map(_tagRow).join('')}
  </div>` : '';

  // AI一括実行（オーナー限定・Geminiを使うため）
  const _owner = window._firebaseCurrentUser?.()?.email === 'okujournal@gmail.com';
  const _gdCount = selVids.filter(v => v.pt === 'gdrive').length;
  const _chapCount = _bulkChapEligible(selVids).length;
  const _descCount = _bulkDescEligible(selVids).length;   // ブックマークの説明（ブックマークがある動画だけ）
  // 一括で走らせるのは字幕生成と自動ブックマーク。AI要約は廃止した（2026-09-20）。
  // まとめて編集の AI（v53.311・オーナー決定 mock-bulk-ai.html の右「⚙ の引き出しの AI と同じ形」）:
  // 同じタイル（.vpd-tile）・同じアイコン・同じ名前の折り方。名前の下に対象の本数、対象外がある理由は下に一言。
  // 押すと今までの設定の窓が開く（onclick も中身も今までのボタンと同じ）。
  const _aiTile = (k, fn, n, nm, ic) => `<button onclick="${fn}()" ${n ? '' : 'disabled'} class="vpd-tile${n ? '' : ' off'}" data-k="${k}">
      <span class="vpd-ic">${window.wkVpdIcon?.(ic || k) || ''}</span><span class="vpd-nm">${window.wkVpdName ? window.wkVpdName(nm) : nm}</span><span class="vpd-st">${n}本</span></button>`;
  const _aiOut = [];
  if (_gdCount < selVids.length) _aiOut.push(`<b>字幕生成</b>: Google Drive の動画だけ（${selVids.length - _gdCount}本は対象外）`);
  if (_chapCount < selVids.length) _aiOut.push(`<b>自動ブックマーク・解説ノート（Opus）・テーマで解説ノート</b>: YouTube・Google Drive の動画だけ（${selVids.length - _chapCount}本は対象外）`);
  if (_descCount < _chapCount) _aiOut.push(`<b>ブックマークの説明</b>: ブックマークの無い動画は対象外（${_chapCount - _descCount}本）`);
  const _aiBulkSec = _owner ? `<div class="fsec vpd-g vpd-g-ai" style="padding-top:6px">
      <div class="vpd-gh">AI（選んだ${selVids.length}本）</div>
      <div class="vpd-tiles">
        ${_aiTile('sub', 'bulkAiRun', _gdCount, '字幕生成')}
        ${_aiTile('chap', 'bulkChapRun', _chapCount, '自動ブックマーク')}
        ${_aiTile('desc', 'bulkDescRun', _descCount, 'ブックマークの説明')}
        ${_aiTile('opus', 'bulkOpusRun', _chapCount, '解説ノート（Opus）')}
        ${_aiTile('theme', 'bulkOpusThemeRun', _chapCount, 'テーマで解説ノート', 'opus')}
      </div>
      ${_aiOut.length ? `<div class="vpd-bulk-notes" style="font-size:11px;line-height:1.6;color:var(--text3);margin-top:6px">${_aiOut.join('<br>')}</div>` : ''}
    </div>` : '';

  return markSec + srcSec + tagSec
  + _aiBulkSec
  + `<div style="padding:4px 0;display:flex;gap:8px">
      <button onclick="bulkDo('archive')"
        style="flex:1;padding:8px;border-radius:8px;border:1.5px solid var(--purple,#8b5cf6);
               background:transparent;color:var(--purple,#8b5cf6);font-size:12px;
               font-weight:700;cursor:pointer">
        📦 アーカイブ
      </button>
      <button onclick="window.bulkTagReset()"
        style="flex:1;padding:8px;border-radius:8px;border:1.5px solid var(--text3);
               background:transparent;color:var(--text3);font-size:12px;
               font-weight:700;cursor:pointer">
        🔄 タグリセット
      </button>
    </div>
    <div style="padding:4px 16px 20px">
      <button onclick="bulkDo('delete')"
        style="width:100%;padding:10px;border-radius:10px;border:1.5px solid var(--red,#ef4444);
               background:transparent;color:var(--red,#ef4444);font-size:13px;
               font-weight:700;cursor:pointer;letter-spacing:.3px">
        🗑 選択した動画を削除
      </button>
    </div>`;
}

// ── BVP ドロップダウン制御（VPanelと同じ動的レンダリング） ──


export function bvpTogDd(key) {
  window.wkDdToggle(document.getElementById('bvp-dd-' + key), {
    focus: true,
    after: inp => {
      if (key === 'ch') bvpChSuggest(inp);
      else if (key === 'pl') bvpPlSuggest(inp);
    },
  });
}

// ── タグのプルダウン（グループ共通・段階2c）──
function _bvpEsc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function _bvpDdHTML(g, da) {
  const ph = g.store === 'tags' ? 'テクニック検索・新規追加（Enterで追加）' : '検索・新規追加（Enterで追加）';
  return `
    <div class="vp-dd-wrap" style="display:inline-block;position:relative">
      <span class="vp-chip" style="border-style:dashed;cursor:pointer" ${da()} onclick="bvpTagOpenDd(this)" data-user-text="1">＋ ${_bvpEsc(g.name)}</span>
      <div class="vp-dd" id="bvp-dd-g-${_bvpEsc(g.id)}" style="display:none">
        <input class="vp-dd-search" placeholder="${ph}" ${da()} oninput="bvpTagDdFilter(this)" onkeydown="bvpTagDdKey(event,this)">
        <div class="vp-dd-list" id="bvp-ddlist-g-${_bvpEsc(g.id)}"></div>
      </div>
    </div>`;
}
function _bvpSel() { return [...(window.selIds || new Set())].map(id => (window.videos || []).find(v => v.id === id)).filter(Boolean); }
function _bvpRenderDd(g, q) {
  const list = document.getElementById('bvp-ddlist-g-' + g.id);
  if (!list) return;
  const R = window.tagRegistry, sel = _bvpSel();
  const common = new Set([...new Set(sel.flatMap(v => R.valuesOf(v, g.id)))].filter(t => sel.every(v => R.valuesOf(v, g.id).includes(t))));
  // 候補 = 選択肢 ＋ ほかの動画に付いている値（動画パネルと同じ）
  const seen = new Set(g.allOptions || g.options), extra = new Set();   // 選択肢に出していないものは候補に出さない
  (window.videos || []).forEach(x => R.valuesOf(x, g.id).forEach(t => { if (!seen.has(t)) extra.add(t); }));
  const cands = g.options.concat([...extra].sort((a, b) => String(a).localeCompare(String(b), 'ja')));
  const posDict = g.store === 'pos' ? new Map((window.POSITIONS || []).map(p => [p.ja, p.en || ''])) : null;
  const ql = q.trim().toLowerCase();
  const items = cands.filter(t => !common.has(t)).filter(t => !ql || String(t).toLowerCase().includes(ql) || (posDict && (posDict.get(t) || '').toLowerCase().includes(ql)));
  list.innerHTML = items.length
    ? R.sectionList(g, items, t => `<div class="vp-dd-item" data-gid="${_bvpEsc(g.id)}" data-val="${_bvpEsc(t)}" onmousedown="bvpTagDdPick(this)">${_bvpEsc(t)}${posDict && posDict.get(t) ? `<span class="vp-dd-cnt">${_bvpEsc(posDict.get(t))}</span>` : ''}</div>`, { q })
    : `<div style="padding:10px 12px;color:var(--text3);font-size:11px">候補なし</div>`;
}
export function bvpTagOpenDd(el) {
  const g = window.tagRegistry?.group(el.dataset.gid); if (!g) return;
  // タグ4はスマホでキーボードが勝手に開かないよう focus しない（今までどおり）
  window.wkDdToggle(document.getElementById('bvp-dd-g-' + g.id), { focus: g.store !== 'tags', clear: g.store !== 'tags', after: () => _bvpRenderDd(g, '') });
}
export function bvpTagDdFilter(inp) {
  const g = window.tagRegistry?.group(inp.dataset.gid); if (g) _bvpRenderDd(g, inp.value);
}
// 選んだ動画すべてに、値を付ける／外す（書き込みは動画パネルと同じ入口 wkSetTagValue）
function _bvpApply(gid, val, on) {
  const sel = _bvpSel();
  if (!sel.length || val == null || val === '') return;
  bulkSnapshot();
  sel.forEach(v => window.wkSetTagValue(v, gid, val, on));
  const body = document.getElementById('bulk-vpanel-body');
  if (body) body.innerHTML = buildBulkDrawerHTML();
  window.toastUndo?.(sel.length + '本' + (on ? 'に「' : 'から「') + val + (on ? '」を追加' : '」を削除'), bulkUndo);
  window.AF?.(); if (window.bulkCtx === 'organize') window.renderOrg?.(); window.debounceSave?.();
}
export function bvpTagChip(el) {
  const gid = el.dataset.gid, val = el.dataset.val, R = window.tagRegistry;
  const sel = _bvpSel();
  const allHave = sel.length && sel.every(v => R.valuesOf(v, gid).includes(val));
  _bvpApply(gid, val, !allHave);
}
export function bvpTagRemove(el) { _bvpApply(el.dataset.gid, el.dataset.val, false); }
export function bvpTagDdPick(el) {
  const dd = document.getElementById('bvp-dd-g-' + el.dataset.gid); if (dd) dd.style.display = 'none';
  _bvpApply(el.dataset.gid, el.dataset.val, true);
}
export function bvpTagDdKey(ev, inp) {
  const g = window.tagRegistry?.group(inp.dataset.gid); if (!g) return;
  if (ev.key === 'Escape') { const dd = document.getElementById('bvp-dd-g-' + g.id); if (dd) dd.style.display = 'none'; return; }
  if (ev.key !== 'Enter') return;   // どのグループでも新しい値を打ち込める（v52.947。前はタグ4だけ）
  ev.preventDefault();
  const val = inp.value.trim(); if (!val) return;
  inp.value = '';
  _bvpApply(g.id, val, true);
}

// ── BVP操作関数 ──

export function bvpSet(field, val, el) {
  bulkSnapshot();
  const ids = [...(window.selIds||new Set())];
  const videos = window.videos || [];
  const fieldMap = { prio:'prio' };
  const f = fieldMap[field] || field;
  ids.forEach(id => { const v=videos.find(v=>v.id===id); if(v) v[f]=val; });
  // チップ状態更新（chip active トグル — VPanelと同じ）
  const rowId = field==='prio' ? 'bvp-prio' : 'bvp-prog';
  document.querySelectorAll('#'+rowId+' .chip').forEach(c => c.classList.remove('active'));
  el.classList.add('active');
  window.toastUndo?.((window.selIds||new Set()).size+'本に「'+val+'」を設定', bulkUndo);
  window.AF?.(); if(window.bulkCtx==='organize') window.renderOrg?.(); window.debounceSave?.();
}

export function bvpToggleWatch(el) {
  bulkSnapshot();
  const ids=[...(window.selIds||new Set())];
  const videos = window.videos || [];
  const vids=ids.map(id=>videos.find(v=>v.id===id)).filter(Boolean);
  const watchedCount=vids.filter(v=>v.watched).length;
  const setTo = watchedCount < vids.length/2;
  vids.forEach(v=>v.watched=setTo);
  el.textContent = setTo ? '視聴済み' : '未視聴';
  el.classList.toggle('active', setTo);
  window.toastUndo?.((window.selIds||new Set()).size+'本を'+(setTo?'視聴済み':'未視聴')+'に設定', bulkUndo);
  window.AF?.(); if(window.bulkCtx==='organize') window.renderOrg?.(); window.debounceSave?.();
}




// ── 一括 V4タグ操作 (VPanel v4と同じ構造) ──


function _bvpRenderList(field, inpId, sugId, setFn) {
  const inp = document.getElementById(inpId);
  const sug = document.getElementById(sugId);
  if (!sug) return;
  const q = (inp?.value || '').trim();
  const ql = q.toLowerCase();
  const videos = window.videos || [];
  const map = {};
  videos.forEach(v => {
    const k = v[field] || '';
    if (!k) return;
    map[k] = (map[k] || 0) + 1;
  });
  const all = Object.keys(map).sort((a, b) => map[b] - map[a]);
  const filtered = ql ? all.filter(k => k.toLowerCase().includes(ql)) : all;
  const exact = all.some(k => k.toLowerCase() === ql);
  const items = filtered.map(k =>
    `<div class="vp-dd-item" onmousedown="event.preventDefault();${setFn}('${k.replace(/'/g, "\\'")}')">${k}<span class="vp-dd-cnt">${map[k]}本</span></div>`
  );
  if (q && !exact) {
    items.unshift(`<div class="vp-dd-new" onmousedown="event.preventDefault();${setFn}('${q.replace(/'/g, "\\'")}')">＋「${q}」を新規追加</div>`);
  }
  if (!items.length) items.push(`<div style="padding:10px;color:var(--text3);font-size:11px;text-align:center">該当なし</div>`);
  sug.innerHTML = items.join('');
}

export function bvpChSuggest(inp) {
  _bvpRenderList('ch', 'bvp-ch-inp', 'bvp-ch-sug', 'bvpPickChannel');
}

export function bvpPickChannel(val) {
  const inp = document.getElementById('bvp-ch-inp');
  if (inp) inp.value = val;
  bvpSetChannel();
}

export function bvpSetChannel(valArg) {
  const inp = document.getElementById('bvp-ch-inp');
  const val = (valArg || inp?.value || '').trim();
  if (!val) return;
  bulkSnapshot();
  const ids = [...(window.selIds||new Set())];
  const videos = window.videos || [];
  ids.forEach(id => { const v=videos.find(v=>v.id===id); if(v) { v.ch=val; v.channel=val; } });
  if (inp) inp.value = '';
  const sug = document.getElementById('bvp-ch-sug'); if(sug) sug.innerHTML='';
  const dd = document.getElementById('bvp-dd-ch'); if(dd) dd.style.display='none';
  window.toastUndo?.((window.selIds||new Set()).size+'本のチャンネルを「'+val+'」に設定', bulkUndo);
  window.AF?.(); if(window.bulkCtx==='organize') window.renderOrg?.(); window.debounceSave?.();
}

export function bvpPlSuggest(inp) {
  _bvpRenderList('pl', 'bvp-pl-inp', 'bvp-pl-sug', 'bvpPickPlaylist');
}

export function bvpPickPlaylist(val) {
  const inp = document.getElementById('bvp-pl-inp');
  if (inp) inp.value = val;
  bvpSetPlaylist();
}

export function bvpSetPlaylist(valArg) {
  const inp = document.getElementById('bvp-pl-inp');
  const val = (valArg || inp?.value || '').trim();
  if (!val) return;
  bulkSnapshot();
  const ids = [...(window.selIds||new Set())];
  const videos = window.videos || [];
  ids.forEach(id => { const v=videos.find(v=>v.id===id); if(v) v.pl=val; });
  if (inp) inp.value = '';
  const sug = document.getElementById('bvp-pl-sug'); if(sug) sug.innerHTML='';
  const dd = document.getElementById('bvp-dd-pl'); if(dd) dd.style.display='none';
  window.toastUndo?.((window.selIds||new Set()).size+'本のプレイリストを「'+val+'」に変更', bulkUndo);
  window.AF?.(); if(window.bulkCtx==='organize') window.renderOrg?.(); window.debounceSave?.();
}

export function enterBulk(ctx='home', preserveSel=false){
  window.bulkMode=true; window.bulkCtx=ctx;
  document.body.classList.add('bulk-mode');
  if(!preserveSel) (window.selIds||new Set()).clear();
  window.bulkUndoStack=[];
  // ── Inline Transform: ツールバーを変形 ──
  const toolbar = ctx==='organize'
    ? document.querySelector('.org-count-bar')
    : document.querySelector('.results-header');
  if(toolbar){
    toolbar.classList.add('bulk-transform');
    const bi = toolbar.querySelector('.bulk-inline');
    if(bi) bi.classList.add('active');
  }
  const sh=document.getElementById('sh');if(sh)sh.style.display='none';
  // PCサイドバー・モバイル全ボタン：一括モード時に外見を変更しない（org-bulk-sel-btnと同様）
  const fsBtn=document.getElementById('fs-bulk-sel-btn');
  if(fsBtn){fsBtn.onclick=exitBulk;}
  const orgFsBtn=document.getElementById('org-fs-bulk-sel-btn');
  if(orgFsBtn){orgFsBtn.onclick=exitBulk;}
  if(ctx==='organize'){
    const orgBtn=document.getElementById('org-bulk-btn');if(orgBtn)orgBtn.style.display='none';
    if(!preserveSel) window.renderOrg?.();
  } else {
    window.AF?.();
  }
  updBulk();
}

export function bulkSnapshot(){
  const videos = window.videos || [];
  // 新しいタググループの値（v.tg）は、持っている動画だけ写す（全動画に項目を書き足さない）
  (window.bulkUndoStack||[]).push(videos.map(v=>{
    const s={id:v.id,prio:v.prio,watched:v.watched,tb:[...(v.tb||[])],cat:[...(v.cat||[])],pos:[...(v.pos||[])],tags:[...(v.tags||[])],pl:v.pl,channel:v.channel,archived:v.archived};
    if (v.tg && typeof v.tg === 'object') s.tg = JSON.parse(JSON.stringify(v.tg));
    return s;
  }));
}

// ─── Bulk Picker ───
let activeBulkPicker = null;
let _bulkPlMode = null; // 'move' or 'copy'

export function bulkUndo(){
  if(!(window.bulkUndoStack||[]).length){ window.toast?.('元に戻す履歴がありません'); return; }
  const snap=window.bulkUndoStack.pop();
  const videos = window.videos || [];
  snap.forEach(s=>{
    const v=videos.find(v=>v.id===s.id); if(!v) return;
    Object.assign(v,s);
    // 控えの時点で新しいタググループの値が無かった動画は、操作で足された分を空に戻す（項目は消さない）
    if (!('tg' in s) && v.tg && typeof v.tg === 'object') v.tg = {};
  });
  window.AF?.(); if(window.bulkCtx==='organize') window.renderOrg?.();
  window.toast?.('↩ 元に戻しました');
  window.debounceSave?.();
}

export function exitBulk(){
  window.bulkMode=false; (window.selIds||new Set()).clear();
  document.body.classList.remove('bulk-mode');
  // ── Inline Transform: ツールバーを復元 ──
  document.querySelectorAll('.bulk-transform').forEach(el => {
    el.classList.remove('bulk-transform');
    const bi = el.querySelector('.bulk-inline');
    if(bi) bi.classList.remove('active');
  });
  const _sh=document.getElementById('sh');if(_sh)_sh.style.display='';
  closeBulkVPanel();
  // card-sel-ov の vis クラスと sel-circle を直接除去（AF再描画を待たずに即座に非表示）
  document.querySelectorAll('.card-sel-ov').forEach(el => { el.classList.remove('vis'); });
  document.querySelectorAll('.sel-circle').forEach(el => { el.classList.remove('chk'); el.textContent = ''; });
  // Selectボタンをリセット
  const selBtn=document.getElementById('bulk-sel-btn');
  // 中身（線のアイコン＋文字）は一括モードで変えないので書き戻さない（v52.917。書き戻すとアイコンが消える）
  if(selBtn){selBtn.classList.remove('active','bulk-active');}
  const orgSelBtn=document.getElementById('org-bulk-sel-btn');
  if(orgSelBtn){orgSelBtn.textContent='☑ 一括編集';orgSelBtn.classList.remove('active','bulk-active');}
  // PCサイドバーの一括ボタンを元に戻す
  const fsBtn=document.getElementById('fs-bulk-sel-btn');
  if(fsBtn){fsBtn.textContent='☑ 一括編集';fsBtn.onclick=()=>enterBulk();fsBtn.style.color='';fsBtn.classList.remove('bulk-active');}
  const orgFsBtn=document.getElementById('org-fs-bulk-sel-btn');
  if(orgFsBtn){orgFsBtn.textContent='☑ 一括編集';orgFsBtn.onclick=()=>enterBulk('organize');orgFsBtn.classList.remove('bulk-active');}
  if(window.bulkCtx==='organize'){
    const selAllCb=document.getElementById('org-sel-all');if(selAllCb)selAllCb.checked=false;
    const orgBtn=document.getElementById('org-bulk-btn');if(orgBtn)orgBtn.style.display='';
    window.renderOrg?.();
  } else {
    window.AF?.();
  }
}

export function togSel(id){
  const selIds = window.selIds||new Set();
  selIds.has(id)?selIds.delete(id):selIds.add(id);
  const c=document.getElementById(`sel-${id}`)?.querySelector('.sel-circle');
  if(c){c.classList.toggle('chk',selIds.has(id));c.textContent=selIds.has(id)?'✓':'';}
  updBulk();
}

export function orgRowClick(event, id) {}

export function orgTogSel(id, cb) {
  if (cb.checked && !(window.bulkMode||false)) {
    // 初回チェックで一括編集モードを自動起動（selIdsを保持）
    (window.selIds||new Set()).add(id); // 先に追加してからpreserveSel=trueで起動
    enterBulk('organize', true);
    const rowCb = document.getElementById('org-cb-' + id);
    if (rowCb) rowCb.checked = true;
    const total = document.querySelectorAll('[id^="org-row-"]').length;
    const selAllCb = document.getElementById('org-sel-all');
    if (selAllCb) selAllCb.checked = (window.selIds||new Set()).size === total && total > 0;
    updBulk();
    return;
  }
  cb.checked ? (window.selIds||new Set()).add(id) : (window.selIds||new Set()).delete(id);
  // 全選択チェックボックスの状態を更新
  const total = document.querySelectorAll('[id^="org-row-"]').length;
  const selAllCb = document.getElementById('org-sel-all');
  if (selAllCb) selAllCb.checked = (window.selIds||new Set()).size === total && total > 0;
  updBulk();
}

export function orgTogSelAll(cb) {
  document.querySelectorAll('[id^="org-row-"]').forEach(tr => {
    const id = tr.id.replace('org-row-', '');
    cb.checked ? (window.selIds||new Set()).add(id) : (window.selIds||new Set()).delete(id);
    const rowCb = tr.querySelector('input[type=checkbox]');
    if (rowCb) rowCb.checked = cb.checked;
  });
  if (cb.checked && (window.selIds||new Set()).size > 0 && !(window.bulkMode||false)) {
    // preserveSel=true でselIdsを保持したままenterBulk
    enterBulk('organize', true);
  } else if (!cb.checked) {
    (window.selIds||new Set()).clear();
    updBulk();
  } else {
    updBulk();
  }
}

export function updBulk(){
  const cnt = (window.selIds||new Set()).size;
  const label = cnt + '本を選択中';
  // ── Inline Transform: カウント更新 ──
  document.querySelectorAll('.bulk-inline-count').forEach(el => el.textContent = label);
  document.querySelectorAll('.bulk-inline-edit').forEach(el => {
    if(cnt > 0) el.classList.add('has-sel'); else el.classList.remove('has-sel');
  });
  // bulk-sel-btnはテーブルビューのorg-bulk-sel-btnと同様、一括モード時に変更しない
  // 整理タブ行のハイライト更新
  if(window.bulkCtx==='organize'){document.querySelectorAll('[id^="org-row-"]').forEach(tr=>{const id=tr.id.replace('org-row-','');tr.style.background=(window.selIds||new Set()).has(id)?'var(--surface2)':'';}); }
}

export function selAll(){
  if(window.bulkCtx==='organize'){
    // 整理タブ: 現在表示中の行を全選択
    document.querySelectorAll('[id^="org-row-"]').forEach(tr=>{
      const id=tr.id.replace('org-row-','');
      (window.selIds||new Set()).add(id);
      const cb=tr.querySelector('input[type=checkbox]');if(cb)cb.checked=true;
    });
    const selAllCb=document.getElementById('org-sel-all');if(selAllCb)selAllCb.checked=true;
  } else {
    const f=filt(window.videos||[]);f.forEach(v=>(window.selIds||new Set()).add(v.id));window.AF?.();
  }
  updBulk();
}

export function selNone(){
  (window.selIds||new Set()).clear();
  if(window.bulkCtx==='organize'){
    document.querySelectorAll('[id^="org-row-"] input[type=checkbox]').forEach(cb=>cb.checked=false);
    const selAllCb=document.getElementById('org-sel-all');if(selAllCb)selAllCb.checked=false;
    updBulk();
  } else {
    window.AF?.(); updBulk();
  }
}

export function bulkSetPrio(val){
  bulkSnapshot();
  const ids=[...(window.selIds||new Set())];
  const videos = window.videos || [];
  ids.forEach(id=>{const v=videos.find(v=>v.id===id);if(v)v.prio=val;});
  window.AF?.(); window.toast?.('✅ '+ids.length+'本 → Priority: '+val);
}


// ═══ BULK PLAYLIST OPERATIONS ═══

export function openBulkPlOp(mode) {
  if(!(window.selIds||new Set()).size){ window.toast?.('動画を選択してください'); return; }
  _bulkPlMode = mode;
  window._vpPlOp = {id: null, mode: mode}; // モーダルを再利用

  const title = document.getElementById('vpPlOvTitle');
  const desc  = document.getElementById('vpPlOvDesc');
  const list  = document.getElementById('vpPlOvList');
  const inp   = document.getElementById('vpPlOvNew');

  const count = (window.selIds||new Set()).size;
  title.textContent = mode==='move' ? `↪ プレイリストに移動（${count}本）` : `⧉ プレイリストにコピー（${count}本）`;
  desc.textContent  = mode==='move'
    ? '選択した動画を移動先プレイリストに移動します'
    : '選択した動画を別のプレイリストにコピーします';
  inp.value = '';

  // 既存プレイリスト一覧
  const videos = window.videos || [];
  const pls = [...new Set(videos.filter(v=>!v.archived).map(v=>v.pl))].sort();
  list.innerHTML = '';
  pls.forEach(p => {
    const btn = document.createElement('button');
    btn.style.cssText = 'width:100%;text-align:left;padding:7px 10px;border-radius:6px;border:1.5px solid var(--border);background:var(--surface2);color:var(--text);font-size:12px;cursor:pointer;font-family:inherit;margin-bottom:2px;';
    btn.textContent = p;
    btn.onmouseover = ()=>{ btn.style.borderColor='var(--accent)'; btn.style.color='var(--accent)'; };
    btn.onmouseout  = ()=>{ btn.style.borderColor='var(--border)';  btn.style.color='var(--text)'; };
    btn.onclick = () => bulkPlConfirm(p);
    list.appendChild(btn);
  });

  // モーダルをbulk用に切り替える（vpPlOvConfirmをbulk用に上書き）
  document.getElementById('vpPlOvNew').onkeydown = function(e){
    if(e.key==='Enter') bulkPlConfirmNew();
  };
  document.querySelector('#vpPlOv .btn-save').onclick = ()=>{ window.closeOv?.('vpPlOv'); };
  document.getElementById('vpPlOv').classList.add('open');
}

export function bulkPlConfirm(targetPl) {
  const ids = [...(window.selIds||new Set())];
  const mode = _bulkPlMode;
  const videos = window.videos || [];
  bulkSnapshot();
  if(mode==='move'){
    ids.forEach(id=>{ const v=videos.find(v=>v.id===id); if(v) v.pl=targetPl; });
    window.closeOv?.('vpPlOv');
    window.AF?.(); window.debounceSave?.();
    window.toastUndo?.(`↪ ${ids.length}本を「${targetPl}」に移動しました`, bulkUndo);
  } else {
    const copies = ids.map(id=>{
      const v=videos.find(v=>v.id===id); if(!v) return null;
      const copy=JSON.parse(JSON.stringify(v));
      copy.id=v.id+'_copy_'+Date.now()+'_'+Math.random().toString(36).slice(2,6);
      copy.pl=targetPl;
      return copy;
    }).filter(Boolean);
    copies.forEach(c=>videos.push(c));
    window.closeOv?.('vpPlOv');
    window.AF?.(); window.debounceSave?.();
    window.toastUndo?.(`⧉ ${copies.length}本を「${targetPl}」にコピーしました`, bulkUndo);
  }
}

export function bulkPlConfirmNew() {
  const val = document.getElementById('vpPlOvNew').value.trim();
  if(!val){ window.toast?.('プレイリスト名を入力してください'); return; }
  bulkPlConfirm(val);
}

export function bulkPlRemove() {
  if(!(window.selIds||new Set()).size){ window.toast?.('動画を選択してください'); return; }
  const ids = [...(window.selIds||new Set())];
  const videos = window.videos || [];
  window.showConf?.('✕ プレイリストから削除', `${ids.length}本を「未分類」に移動します。`, ()=>{
    bulkSnapshot();
    ids.forEach(id=>{ const v=videos.find(v=>v.id===id); if(v) v.pl='未分類'; });
    window.AF?.(); window.debounceSave?.();
    window.toastUndo?.(`✕ ${ids.length}本を未分類に移動しました`, bulkUndo);
  });
}

// 個別動画のvpPlOvConfirmNewをモーダル再利用に合わせてリセット
export function resetVpPlModal() {
  const inp = document.getElementById('vpPlOvNew');
  if(inp) inp.onkeydown = function(e){ if(e.key==='Enter') window.vpPlOvConfirmNew?.(); };
}

export function bulkDo(type){
  if(!(window.selIds||new Set()).size){ window.toast?.('動画を選択してください'); return; }
  const ids=[...(window.selIds||new Set())];
  const videos = window.videos || [];
  bulkSnapshot();
  if(type==='watched'){ids.forEach(id=>{const v=videos.find(v=>v.id===id);if(v)v.watched=true;});window.AF?.();window.debounceSave?.();window.toastUndo?.('✅ '+ids.length+'本を視聴済みに', bulkUndo);}
  else if(type==='unwatched'){ids.forEach(id=>{const v=videos.find(v=>v.id===id);if(v)v.watched=false;});window.AF?.();window.debounceSave?.();window.toastUndo?.('👁 '+ids.length+'本を未視聴に戻した', bulkUndo);}
  else if(type==='archive'){ids.forEach(id=>{const v=videos.find(v=>v.id===id);if(v)v.archived=true;});window.AF?.();window.debounceSave?.();window.toastUndo?.('📦 '+ids.length+'本をアーカイブ', bulkUndo);}
  else if(type==='delete'){
    window.showConf?.('🗑 完全削除', ids.length+'本の動画を完全に削除します。この操作は元に戻せません。', async () => {
      // ユーザーが承知のうえで減らす分は保存側のガードに申告する（二重確認を避ける）
      window._wkDeleteIntent?.(ids.length);
      window.videos = (window.videos||[]).filter(v => !ids.includes(v.id));
      window.selIds?.clear();
      closeBulkVPanel();
      exitBulk();
      window.AF?.(); window.renderOrg?.();
      await window.saveUserData?.();
      window.toast?.('🗑 '+ids.length+'本を削除しました');
    });
    return;
  }
  else if(type==='share'){ids.forEach(id=>{const v=videos.find(v=>v.id===id);if(v)v.shared=2;});window.AF?.();window.debounceSave?.();window.toastUndo?.('🌐 '+ids.length+'本を全体公開にシェア', bulkUndo);}
  else if(type==='remove'){window.showConf?.('📋 PL除外',ids.length+'本をプレイリストから除外します。',()=>{ids.forEach(id=>{const v=videos.find(v=>v.id===id);if(v)v.pl='（除外済）';});window.AF?.();window.debounceSave?.();window.toastUndo?.('✂ 除外しました', bulkUndo);});}
}

// ── 一括タグリセット ──
// 確かめ・バックアップ・取り消しは js/tag-ops.js（動画パネルと共通。段階4）。
// 以前は今の4つだけで、押すとすぐ外れ、取り消しも無かった。
window.bulkTagReset = function() {
  if (!(window.selIds||new Set()).size) { window.toast?.('動画を選択してください'); return; }
  if (!window.wkTagOps) { window.toast?.('タグリセットを読み込めませんでした'); return; }
  window.wkTagOps.openReset([...(window.selIds||new Set())]);
};

// ─── Window registrations ───
window.openBulkVPanel = openBulkVPanel;
window.closeBulkVPanel = closeBulkVPanel;
window.buildBulkDrawerHTML = buildBulkDrawerHTML;
window.bvpSet = bvpSet;
window.bvpToggleWatch = bvpToggleWatch;
window.bvpChSuggest = bvpChSuggest;
window.bvpSetChannel = bvpSetChannel;
window.bvpPlSuggest = bvpPlSuggest;
window.bvpSetPlaylist = bvpSetPlaylist;
window.bvpPickChannel = bvpPickChannel;
window.bvpPickPlaylist = bvpPickPlaylist;
window.bvpTogDd = bvpTogDd;
window.bvpTagChip = bvpTagChip;
window.bvpTagRemove = bvpTagRemove;
window.bvpTagOpenDd = bvpTagOpenDd;
window.bvpTagDdFilter = bvpTagDdFilter;
window.bvpTagDdPick = bvpTagDdPick;
window.bvpTagDdKey = bvpTagDdKey;
window.enterBulk = enterBulk;
window.bulkSnapshot = bulkSnapshot;
window.bulkUndo = bulkUndo;
window.exitBulk = exitBulk;
window.togSel = togSel;
window.orgRowClick = orgRowClick;
window.orgTogSel = orgTogSel;
window.orgTogSelAll = orgTogSelAll;
window.updBulk = updBulk;
window.selAll = selAll;
window.selNone = selNone;
window.bulkSetPrio = bulkSetPrio;
window.openBulkPlOp = openBulkPlOp;
window.bulkPlConfirm = bulkPlConfirm;
window.bulkPlConfirmNew = bulkPlConfirmNew;
window.bulkPlRemove = bulkPlRemove;
window.resetVpPlModal = resetVpPlModal;
window.bulkDo = bulkDo;
Object.defineProperty(window, 'activeBulkPicker', {
  get() { return activeBulkPicker; },
  set(v) { activeBulkPicker = v; },
  configurable: true
});
Object.defineProperty(window, '_bulkPlMode', {
  get() { return _bulkPlMode; },
  set(v) { _bulkPlMode = v; },
  configurable: true
});

// ═══ AI一括実行（字幕生成 / AI要約）═══════════════════════
// 動画をまるごとGeminiへ送るため1本ずつ順番に処理する（並列にするとレート制限と
// Worker側のタイムアウトを踏む）。開始前に対象本数と概算コストを必ず提示し、
// 実行中はいつでも中断できるようにする。
let _bulkAiAbort = false;

function _bulkAiEligible(vids) {
  // 字幕もYouTubeに対応した（Driveは同じフォルダのSRT、YouTubeは字幕ドキュメントへ保存）
  return vids.filter(v => v.pt === 'gdrive' || (v.pt === 'youtube' && v.ytId));
}

function _bulkAiFmtUsd(n) { return n == null ? '—' : '$' + (n < 0.01 ? n.toFixed(4) : n.toFixed(2)); }

function _bulkAiOverlay(html) {
  let ov = document.getElementById('bulk-ai-ov');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'bulk-ai-ov';
    ov.style.cssText = 'position:fixed;inset:0;z-index:11000;background:rgba(0,0,0,.5);'
      + 'display:flex;align-items:center;justify-content:center;padding:16px';
    document.body.appendChild(ov);
  }
  ov.innerHTML = `<div onclick="event.stopPropagation()" style="background:var(--surface);border:1.5px solid var(--border);
      border-radius:14px;padding:18px 20px;width:min(430px,100%);max-height:82vh;overflow-y:auto;
      box-shadow:0 12px 40px rgba(0,0,0,.35)">${html}</div>`;
  if (_bulkAiMin && !window.wkAiJobs?.get('bulk')) _bulkAiMin = false;   // 帯を ✕ で消した後は、ふつうに出す
  ov.style.display = _bulkAiMin ? 'none' : 'flex';   // 「閉じて続ける」の間は出さない（中身は作っておく）
  return ov;
}
function _bulkAiClose() { document.getElementById('bulk-ai-ov')?.remove(); _bulkAiMin = false; window.wkAiJobs?.clear('bulk'); }

// ── 閉じて続ける（v53.190・オーナー「この画面から他の画面に遷移できないから、これやってるときはなんもできない」）──
// 進み具合の窓を隠して、左下の AI の帯（ほかの AI の作業と同じ1本）に出す。帯を押すと窓に戻る。
// 作業そのものは同じ（1本ずつ）。隠している間に終わったら、帯が「結果を見る」になる（勝手に窓を出さない）。
// 状態は画面の中だけ。
let _bulkAiMin = false, _bulkAiChipLast = null, _bulkAiRunning = false;
// 作業中にもう一度「一括作成」を押したら、新しく始めずに今の窓へ戻る（同時に2つ走らせない）
function _bulkAiBusy() { if (!_bulkAiRunning) return false; _bulkAiRestore(); return true; }
function _bulkAiChip(o) {
  _bulkAiChipLast = o;
  if (!_bulkAiMin) return;
  window.wkAiJobs?.set('bulk', Object.assign({ onGo: _bulkAiRestore, hold: false }, o));
}
function _bulkAiRestore() {
  _bulkAiMin = false;
  window.wkAiJobs?.clear('bulk');
  const ov = document.getElementById('bulk-ai-ov'); if (ov) ov.style.display = 'flex';
}
window._bulkAiMinimize = function () {
  _bulkAiMin = true;
  const ov = document.getElementById('bulk-ai-ov'); if (ov) ov.style.display = 'none';
  if (_bulkAiChipLast) _bulkAiChip(_bulkAiChipLast);
};
const _BULK_MIN_BTN = `<button onclick="_bulkAiMinimize()" id="bulk-ai-min" style="padding:7px 16px;border-radius:8px;border:1.5px solid var(--border);
          background:var(--surface2);color:var(--text);font-family:inherit;font-size:12px;font-weight:700;cursor:pointer">閉じて続ける</button>`;

// ── 途中で Google ドライブの認証が切れたら、止まって「続ける」を待つ（v53.358・オーナー「はい、それで直して」）──
// 認証（鍵）は約1時間で切れる。前は、始めるときに鍵が「あるか」だけを見て、切れていても次々に進み、残り全部が失敗していた
// （字幕の有無を調べる所は認証切れを「字幕なし」と返すので、「字幕が無いので飛ばした」に数えられることもあった）。
//   ・Drive の動画を始める前に、鍵が本当に使えるかを試す（読むだけの小さな問い合わせ1回）。もうすぐ切れるときもここで止める
//   ・失敗した・字幕が無いと言われたときも、認証が切れていないかを確かめる。切れていれば失敗に数えず、同じ動画からやり直す
//   ・「続ける」は、動画の「再認証して再生」と同じ認証（押した操作の中で Google の窓を開く）。自動では取り直さない
// 【データ】ここでは何も書かない。できた分はそのまま残る
let _bulkAuthWait = null;   // 待っている間だけ { res }
async function _bulkDriveDead(ahead) {
  const t = window.getDriveTokenIfAvailable?.();
  if (!t) return true;
  if (ahead && window.isDriveTokenEnding?.()) return true;
  try {
    const r = await fetch('https://www.googleapis.com/drive/v3/about?fields=kind', { headers: { Authorization: 'Bearer ' + t } });
    return r.status === 401;
  } catch (e) { return false; }   // 通信できないだけなら認証切れとは言わない（作業の側が理由を出す）
}
// 使えるまで止まる。true＝続けてよい ／ false＝中止された
// o.force … YouTube の動画でも見る（解説ノートは、YouTube の分も読み込み結果と依頼を Drive に書くため）
async function _bulkDriveGate(v, o) {
  if (v && v.pt !== 'gdrive' && !o.force) return true;
  while (await _bulkDriveDead(true)) { if (!(await _bulkAuthPause(v, o))) return false; }
  return true;
}
// 1本ぶんの作業を回す。認証切れで失敗したときは、止まってから同じ動画をやり直す
async function _bulkWithDrive(v, o, work) {
  for (;;) {
    if (!(await _bulkDriveGate(v, o))) return { aborted: true };
    o.paint?.();
    const r = await work();
    if (r?.ok || (r?.skipped && !r.noSub) || v.pt !== 'gdrive' || !(await _bulkDriveDead(false))) return r;
  }
}
function _bulkAuthPause(v, o) {
  return new Promise(res => {
    _bulkAuthWait = { res };
    const n = o.count();
    _bulkAiOverlay(`
      <div style="font-size:14px;font-weight:800;margin-bottom:8px">⏸ Google ドライブの認証が必要です</div>
      <div style="font-size:12px;margin-bottom:8px"><b>${n.done}</b> / ${n.total} 本</div>
      <div style="font-size:12px;line-height:1.7">${v ? '認証は約1時間で切れます。「続ける」を押すと、認証し直してこの動画から再開します。' : '認証は約1時間で切れます。「続ける」を押すと、認証し直して、読み終えた分を送ります。'}</div>
      ${v ? `<div style="font-size:11.5px;color:var(--text3);line-height:1.6;word-break:break-all;margin-top:6px" data-user-text="1">${_bulkEsc(v.title || v.id)}</div>` : ''}
      <div style="font-size:11.5px;color:var(--text3);line-height:1.6;margin-top:6px">できた分はそのまま残っています。</div>
      <div id="bulk-auth-msg" style="font-size:11.5px;color:var(--red,#ef4444);line-height:1.6;margin-top:8px;min-height:18px"></div>
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:10px">
        <button id="bulk-auth-stop" onclick="_bulkAuthStop()" style="padding:7px 16px;border-radius:8px;border:1.5px solid var(--red,#ef4444);
          background:transparent;color:var(--red,#ef4444);font-family:inherit;font-size:12px;font-weight:700;cursor:pointer">中止する</button>
        <button id="bulk-auth-go" onclick="_bulkAuthGo()" style="padding:7px 18px;border-radius:8px;border:1.5px solid var(--accent);
          background:var(--accent);color:var(--on-accent);font-family:inherit;font-size:12px;font-weight:700;cursor:pointer">続ける</button>
      </div>`);
    _bulkAiChip({ phase: 'run', hold: true, head: 'Google ドライブの認証が必要です', label: `${n.done} / ${n.total} 本`, title: '', start: 0, go: '開く' });
  });
}
// 「続ける」: 押した操作の中で認証の窓を開く。窓を閉じてしまったときに押し直せるよう、ボタンは止めない
window._bulkAuthGo = async function () {
  const w = _bulkAuthWait; if (!w) return;
  const say = m => { const e = document.getElementById('bulk-auth-msg'); if (e && _bulkAuthWait === w) e.textContent = m; };
  say('');
  window.clearDriveToken?.();
  let t = null;
  try { t = await window.ensureDriveToken?.(); } catch (e) {}
  if (_bulkAuthWait !== w) return;   // もう続いている・中止された
  if (!t) { say(window.getDriveAuthError?.() || '認証できませんでした。もう一度「続ける」を押してください'); return; }
  _bulkAuthWait = null; w.res(true);
};
window._bulkAuthStop = function () {
  const w = _bulkAuthWait; if (!w) return;
  _bulkAuthWait = null; _bulkAiAbort = true; w.res(false);
};

export async function bulkAiRun() {
  if (_bulkAiBusy()) return;
  const label = '字幕生成';
  const all   = [...(window.selIds || new Set())]
    .map(id => (window.videos || []).find(v => v.id === id)).filter(Boolean);
  const cands = _bulkAiEligible(all);

  if (!cands.length) {
    window.toast?.('YouTube または Google Drive の動画が選択されていません');
    return;
  }
  // Driveの認証が要るのはDrive動画があるときだけ（YouTubeはDriveを経由しない）
  if (cands.some(v => v.pt === 'gdrive') && !window.getDriveTokenIfAvailable?.()) {
    window.toast?.('Google Drive の認証が必要です。動画を一度再生してください。');
    return;
  }

  const skipped = all.length - cands.length;
  const known   = cands.filter(v => Number(v.duration) > 0);
  const totalSec = known.reduce((s, v) => s + Number(v.duration), 0);
  // 尺が分かっている動画から1本あたりの平均を出し、不明ぶんも同じ尺とみなして概算する
  const avgSec  = known.length ? totalSec / known.length : 0;
  const estSec  = avgSec ? totalSec + avgSec * (cands.length - known.length) : 0;
  const est     = estSec ? window.wkEstimateAiCost?.(estSec) : null;

  // 話されている言語（v53.281）: 日本語は ElevenLabs・英語は AssemblyAI で書き起こす（音声認識で作るときだけ使う）
  const langRow = `
    <div style="margin-top:12px">
      <div style="font-size:11.5px;font-weight:700;margin-bottom:5px">話されている言語</div>
      <select id="bulk-ai-src" style="width:100%;padding:7px 9px;border-radius:8px;border:1.5px solid var(--border);
        background:var(--surface);color:var(--text);font-family:inherit;font-size:12px">
        <option value="ja">日本語（ElevenLabs で書き起こします）</option><option value="en">英語（AssemblyAI で書き起こします）</option>
      </select>
    </div>
    <div style="margin-top:12px">
      <div style="font-size:11.5px;font-weight:700;margin-bottom:5px">出力言語</div>
      <select id="bulk-ai-lang" style="width:100%;padding:7px 9px;border-radius:8px;border:1.5px solid var(--border);
        background:var(--surface);color:var(--text);font-family:inherit;font-size:12px">
        <option value="ja">日本語</option><option value="orig">原語のまま</option>
      </select>
    </div>`;

  const skipRow = `
    <label style="display:flex;align-items:flex-start;gap:8px;margin-top:12px;cursor:pointer">
      <input type="checkbox" id="bulk-ai-skip" checked style="accent-color:var(--accent);width:15px;height:15px;margin-top:1px">
      <span style="font-size:11.5px;line-height:1.5">すでにその言語の字幕があるものは飛ばす<div style="font-size:10.5px;color:var(--text3)">別の言語の字幕しか無いものは、書き起こしをやり直さず翻訳して作ります（音声認識の料金がかかりません）。外すと既存の字幕を作り直して上書きします</div></span>
    </label>`;

  _bulkAiOverlay(`
    <div style="font-size:14px;font-weight:800;margin-bottom:4px">💬 ${label}を一括実行</div>
    <div style="font-size:11.5px;color:var(--text3);line-height:1.6;margin-bottom:10px">
      1本ずつ順番に処理します。時間がかかるので画面はこのままにしてください。<br>途中でいつでも中止できます。
    </div>
    <div style="background:var(--surface2);border-radius:9px;padding:10px 12px;font-size:12px;line-height:1.9">
      <div>対象: <b>${cands.length}本</b>${skipped ? `<span style="color:var(--text3)">（対象外 ${skipped}本を除外）</span>` : ''}</div>
      <div>合計時間: <b>${estSec ? Math.round(estSec / 60) + '分' : '不明'}</b>${
        known.length < cands.length ? `<span style="color:var(--text3)">（${cands.length - known.length}本は尺不明のため平均で概算）</span>` : ''}</div>
      <div>概算コスト: <b>${_bulkAiFmtUsd(est)}</b><span style="color:var(--text3)"> ※実測は処理後に出ます</span></div>
    </div>
    ${langRow}${skipRow}
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px">
      <button onclick="_bulkAiCloseBtn()" style="padding:7px 16px;border-radius:8px;border:1.5px solid var(--border);
        background:transparent;color:var(--text2);font-family:inherit;font-size:12px;font-weight:700;cursor:pointer">キャンセル</button>
      <button onclick="_bulkAiStart()" style="padding:7px 18px;border-radius:8px;border:1.5px solid var(--accent);
        background:var(--accent);color:var(--on-accent);font-family:inherit;font-size:12px;font-weight:700;cursor:pointer">開始する</button>
    </div>`);
}

window._bulkAiCloseBtn = () => _bulkAiClose();

window._bulkAiStart = async function() {
  const label    = '字幕生成';
  const subLang  = document.getElementById('bulk-ai-lang')?.value || 'ja';
  const srcLang  = document.getElementById('bulk-ai-src')?.value || 'ja';
  const skipDone = document.getElementById('bulk-ai-skip')?.checked !== false;

  const all   = [...(window.selIds || new Set())]
    .map(id => (window.videos || []).find(v => v.id === id)).filter(Boolean);
  const targets = _bulkAiEligible(all);
  // 字幕の既存判定はDrive上のファイルを見ないと分からないので、
  // vpGenSubtitle 側の existing 指定に委ねる（skip なら課金前に抜ける）。

  if (!targets.length) { _bulkAiClose(); window.toast?.('処理対象がありませんでした（すべて完了済み）'); return; }

  _bulkAiAbort = false; _bulkAiRunning = true;
  window.wkAiBusyBegin?.();   // 実行中はページ離脱を警告する（動画と動画の間も含めて）
  let done = 0, ok = 0, skip = 0, ng = 0, cost = 0;
  const errors = [];

  const paint = (curTitle) => {
    _bulkAiOverlay(`
      <div style="font-size:14px;font-weight:800;margin-bottom:8px">💬 ${label}を実行中</div>
      <div style="font-size:12px;margin-bottom:6px"><b>${done}</b> / ${targets.length} 本</div>
      <div style="height:7px;background:var(--surface2);border-radius:4px;overflow:hidden;margin-bottom:10px">
        <div style="height:100%;width:${Math.round(done / targets.length * 100)}%;background:var(--accent);transition:width .3s"></div>
      </div>
      <div style="font-size:11.5px;color:var(--text3);line-height:1.6;word-break:break-all;min-height:34px">
        ${curTitle ? '処理中: ' + curTitle : ''}
      </div>
      <div style="font-size:11.5px;line-height:1.8;margin-top:8px">
        完了 ${ok} ／ スキップ ${skip} ／ 失敗 ${ng}<br>
        実測コスト: <b>${_bulkAiFmtUsd(cost)}</b>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px">
        ${_BULK_MIN_BTN}
        <button onclick="_bulkAiCancel()" style="padding:7px 16px;border-radius:8px;border:1.5px solid var(--red,#ef4444);
          background:transparent;color:var(--red,#ef4444);font-family:inherit;font-size:12px;font-weight:700;cursor:pointer">中止する</button>
      </div>`);
    _bulkAiChip({ phase: 'run', head: '字幕を一括作成中', label: `${done} / ${targets.length} 本`, title: curTitle || '', start: t0, go: '開く' });
  };
  _bulkAiMin = false; _bulkAiChipLast = null;
  const t0 = Date.now();
  const count = () => ({ done, total: targets.length });
  paint('');

  try {
  for (const v of targets) {
    if (_bulkAiAbort) break;
    paint(v.title || v.id);
    const r = await _bulkWithDrive(v, { count, paint: () => paint(v.title || v.id) }, async () => {
      try { return await window.vpGenSubtitle?.(v.id, { subLang, srcLang, silent: true, existing: skipDone ? 'skip' : 'replace' }); }
      catch (e) { return { ok: false, error: e?.message || String(e) }; }
    });
    if (r?.aborted) break;
    done++;
    if (r?.ok)           { ok++; cost += Number(r.cost) || 0; }
    else if (r?.skipped) { skip++; }
    else                 { ng++; errors.push(`${v.title || v.id}: ${r?.error || '不明なエラー'}`); }
    paint(v.title || v.id);
  }
  } finally {
    _bulkAiRunning = false;
    window.wkAiBusyEnd?.();   // 途中で例外が出ても離脱警告を残さない
  }

  const stopped = _bulkAiAbort;
  _bulkAiOverlay(`
    <div style="font-size:14px;font-weight:800;margin-bottom:8px">${stopped ? '⏹ 中止しました' : '✅ 完了しました'}</div>
    <div style="background:var(--surface2);border-radius:9px;padding:10px 12px;font-size:12px;line-height:1.9">
      <div>完了: <b>${ok}本</b></div>
      <div>スキップ: ${skip}本</div>
      <div>失敗: ${ng}本</div>
      <div>実測コスト: <b>${_bulkAiFmtUsd(cost)}</b></div>
    </div>
    ${errors.length ? `<div style="margin-top:10px">
      <div style="font-size:11.5px;font-weight:700;margin-bottom:4px">失敗した動画</div>
      <div style="font-size:10.5px;color:var(--text3);line-height:1.7;max-height:150px;overflow-y:auto;word-break:break-all">
        ${errors.map(e => '・' + String(e).replace(/[&<>]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))).join('<br>')}
      </div></div>` : ''}
    <div style="display:flex;justify-content:flex-end;margin-top:16px">
      <button onclick="_bulkAiCloseBtn()" style="padding:7px 18px;border-radius:8px;border:1.5px solid var(--accent);
        background:var(--accent);color:var(--on-accent);font-family:inherit;font-size:12px;font-weight:700;cursor:pointer">閉じる</button>
    </div>`);
  _bulkAiChip({ phase: ng ? 'fail' : 'done', head: stopped ? '字幕の一括作成を中止しました' : '字幕の一括作成が終わりました', label: `完了 ${ok} ／ 失敗 ${ng}`, title: '', start: 0, go: '結果を見る' });
};

window._bulkAiCancel = function() {
  _bulkAiAbort = true;
  window.toast?.('現在の1本が終わったら中止します');
};

window.bulkAiRun = bulkAiRun;

// ═══ 自動ブックマークをまとめて作る（v53.180・オーナー「ひとつひとつやるのがめんどくさい」）═══
// 選んだ動画を1本ずつ、動画パネルの「自動ブックマーク」の「字幕から検出」と同じ処理
// （vpGenChapters の一括用の呼び方）に通す。
//   ・確認画面は出さず、そのまま追加する。**足すだけ**（今あるブックマークは1件も消さない・入れ替えない）
//   ・すでに自動ブックマークがある動画は飛ばす（二重にしない・料金もかからない）
//   ・字幕が無い動画は、飛ばすか、先に字幕を作る（字幕の一括生成と同じ呼び方）かを最初に選ぶ
//   ・聞くことは最初に全部聞く。長い処理はそのあと
function _bulkChapEligible(vids) {
  return vids.filter(v => v && (v.pt === 'gdrive' || v.pt === 'youtube'));
}
const _bulkChapHas = v => (v.bookmarks || []).some(b => b && b.auto === 'chapter');
const _bulkEsc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]));
const _bulkSelVids = () => [...(window.selIds || new Set())]
  .map(id => (window.videos || []).find(v => v.id === id)).filter(Boolean);

// 長さ・間隔の書き方（切り上げない）
const _bulkDurLabel = d => { d = Math.floor(Number(d) || 0); if (!d) return '';
  const h = Math.floor(d / 3600), m = Math.floor((d % 3600) / 60), s = d % 60;
  return h ? `${h}時間${m}分` : m ? `${m}分${s ? s + '秒' : ''}` : `${s}秒`; };
const _bulkEvery = (d, n) => { const a = Math.floor((Number(d) || 0) / n); if (a <= 0) return '';
  return a >= 60 ? `約${Math.floor(a / 60)}分${a % 60 ? (a % 60) + '秒' : ''}` : `約${a}秒`; };
// 1本のときの件数の画面と同じ書き方（平均 約◯分ごと）。動画ごとに長さが違うので、いちばん短い〜長いで出す
const _bulkAvg = a => a >= 60 ? `約${Math.floor(a / 60)}分` : `約${a}秒`;
let _bulkChapSt = null;   // 開いている間だけ { targets, n, every, per:{id: 件数}, yt:{id: 配列|null} }
// その動画に入れる件数。動画ごとに直した値 → 「約◯分ごと」（長さから割り出す）→ 全部同じ件数 の順
function _bulkChapCountFor(v) {
  const st = _bulkChapSt; if (!st) return 20;
  if (st.per[v.id]) return st.per[v.id];
  const d = Number(v.duration) || 0;
  if (st.every && d) return Math.max(1, Math.min(100, Math.round(d / st.every)));
  return st.n;
}

function _bulkChapOptDesc(n) {
  const ds = (_bulkChapSt?.targets || []).filter(v => !_bulkChapYtN(v)).map(v => Number(v.duration) || 0).filter(Boolean);
  if (!ds.length) return '動画全体にまんべんなく';
  const lo = _bulkAvg(Math.floor(Math.min(...ds) / n)), hi = _bulkAvg(Math.floor(Math.max(...ds) / n));
  return lo === hi ? `どの動画も${n}件（平均 ${lo}ごと）` : `どの動画も${n}件（動画によって 平均 ${lo}〜${hi}ごと）`;
}
const _bulkChapYtN = v => { const y = _bulkChapSt?.yt?.[v.id]; return Array.isArray(y) ? y.length : 0; };
// 動画ごとの1行: 長さ・件数（その場で直せる）→ 何秒ごと（YouTube のチャプターがある動画は、その個数）
function _bulkChapRowDesc(v) {
  const n = _bulkChapCountFor(v), dl = _bulkDurLabel(v.duration);
  return dl ? `長さ ${dl} → ${_bulkEvery(v.duration, n) || '約1秒'}ごと` : '長さが分かりません';
}
function _bulkChapRowsHTML() {
  const st = _bulkChapSt; if (!st) return '';
  return st.targets.map((v, i) => {
    const yn = _bulkChapYtN(v), mine = !!st.per[v.id];
    const body = yn
      ? `<div class="bulk-chap-row-d" style="font-size:11px;color:var(--accent);margin-top:1px">YouTubeのチャプター ${yn}個を取り込みます（件数の設定は使いません）</div>`
      : `<div style="display:flex;align-items:center;gap:6px;margin-top:3px;flex-wrap:wrap">
           <button class="bulk-chap-row-m" onclick="_bulkChapStep(this,-1)" title="1件減らす" style="${_bulkStepBtn}">−</button>
           <input class="bulk-chap-row-n" inputmode="numeric" autocomplete="off" value="${_bulkChapCountFor(v)}" oninput="_bulkChapRow(this)"
             style="width:54px;box-sizing:border-box;padding:4px 6px;border-radius:7px;border:1.5px solid ${mine ? 'var(--accent)' : 'var(--border)'};background:var(--surface);
                    color:var(--text);font-size:16px;text-align:right;font-family:inherit;outline:none">
           <button class="bulk-chap-row-p" onclick="_bulkChapStep(this,1)" title="1件増やす" style="${_bulkStepBtn}">＋</button>
           <span style="font-size:11px;color:var(--text2)">件</span>
           <span class="bulk-chap-row-d" style="font-size:11px;color:var(--text2);flex:1;min-width:0">${_bulkChapRowDesc(v)}</span>
         </div>`;
    return `<div class="bulk-chap-row" data-id="${_bulkEsc(v.id)}" style="padding:7px 0;${i ? 'border-top:0.5px solid var(--border)' : ''}">
      <div style="font-size:11.5px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><span style="color:var(--text3);font-weight:400">${i + 1}.</span> <span data-user-text="1">${_bulkEsc(v.title || v.id)}</span></div>
      ${body}</div>`;
  }).join('');
}
// 動画ごとの − ／ ＋（1件ずつ。欄に打ったのと同じ道を通す）
const _bulkStepBtn = 'width:32px;height:32px;border-radius:8px;border:1.5px solid var(--border);background:transparent;color:var(--text);font-family:inherit;font-size:16px;font-weight:700;cursor:pointer;line-height:1;padding:0';
window._bulkChapStep = function(btn, d) {
  const st = _bulkChapSt; if (!st) return;
  const row = btn.closest('.bulk-chap-row'), inp = row?.querySelector('.bulk-chap-row-n'), v = st.targets.find(x => x.id === row?.dataset.id);
  if (!inp || !v) return;
  const K = window._vpChapKit || {};
  const cur = K.countOf?.(inp.value) || _bulkChapCountFor(v);
  inp.value = String(Math.max(K.min || 1, Math.min(K.max || 100, cur + d)));
  window._bulkChapRow(inp);
};
// 動画ごとの件数を打ったとき（その行の説明だけ書き換える＝打っている欄を作り直さない）
window._bulkChapRow = function(inp) {
  const st = _bulkChapSt; if (!st) return;
  const row = inp.closest('.bulk-chap-row'), v = st.targets.find(x => x.id === row?.dataset.id); if (!v) return;
  const n = window._vpChapKit?.countOf?.(inp.value);
  const d = row.querySelector('.bulk-chap-row-d');
  if (!n) { delete st.per[v.id]; inp.style.borderColor = 'var(--red,#e05a4a)'; if (d) { d.textContent = `${window._vpChapKit?.min || 1}〜${window._vpChapKit?.max || 100}の数字で入れてください`; d.style.color = 'var(--red,#e05a4a)'; } return; }
  st.per[v.id] = n; inp.style.borderColor = 'var(--accent)';
  if (d) { d.textContent = _bulkChapRowDesc(v); d.style.color = 'var(--text2)'; }
};
function _bulkChapPaint() {
  const st = _bulkChapSt; if (!st) return;
  const K = window._vpChapKit || {};
  document.querySelectorAll('#bulk-chap-opts .bulk-chap-opt').forEach(b => {
    const on = !st.every && b.dataset.g === String(st.n);
    b.style.borderColor = on ? 'var(--accent)' : 'var(--border)';
    b.style.background  = on ? 'var(--gold-soft)' : 'transparent';
    b.classList.toggle('on', on);
    const d = b.querySelector('.bulk-chap-opt-d'); if (d) d.textContent = _bulkChapOptDesc(Number(b.dataset.g));
  });
  document.querySelectorAll('#bulk-chap-every .bulk-chap-ev').forEach(b => {
    const on = Number(b.dataset.s) === st.every;
    b.style.borderColor = on ? 'var(--accent)' : 'var(--border)';
    b.style.background  = on ? 'var(--gold-soft)' : 'transparent';
    b.classList.toggle('on', on);
    const d = b.querySelector('.bulk-chap-ev-d'); if (d) d.textContent = _bulkChapEvDesc(Number(b.dataset.s));
  });
  const hid = document.getElementById('bulk-chap-count'); if (hid) hid.value = String(st.n);
  const rows = document.getElementById('bulk-chap-rows'); if (rows) rows.innerHTML = _bulkChapRowsHTML();
  const hint = document.getElementById('bulk-chap-numhint'), num = document.getElementById('bulk-chap-num');
  if (hint && num) {
    const raw = String(num.value || '').trim(), bad = !!raw && !K.countOf?.(raw);
    hint.textContent = bad ? `${K.min || 1}〜${K.max || 100}の数字で入れてください` : `${K.min || 1}〜${K.max || 100}件で入れられます`;
    hint.style.color = bad ? 'var(--red,#e05a4a)' : 'var(--text3)';
  }
}
// 1本のときの「件数で決める／時間で決める」と同じ見た目・同じ好み。切り替えは出す欄を変えるだけ（選んだ件数は変えない）
const _bulkByStyle = on => `flex:1;padding:7px 8px;border-radius:8px;cursor:pointer;font-family:inherit;font-size:12px;font-weight:700;border:1.5px solid ${on ? 'var(--accent)' : 'var(--border)'};background:${on ? 'var(--gold-soft)' : 'transparent'};color:var(--text)`;
window._bulkChapBy = function(by) {
  by = by === 'time' ? 'time' : 'count';
  try { localStorage.setItem('wk_chapBy', by); } catch (e) {}
  document.querySelectorAll('#bulk-chap-by .bulk-chap-by').forEach(x => { x.style.cssText = _bulkByStyle(x.dataset.by === by); });
  const c = document.getElementById('bulk-chap-pane-count'), t = document.getElementById('bulk-chap-pane-time');
  if (c) c.style.display = by === 'count' ? 'block' : 'none';
  if (t) t.style.display = by === 'time' ? 'flex' : 'none';
  _bulkChapPaint();
};
// 「約◯ごと」の下の一言: 動画ごとに長さが違うので、できる件数をいちばん少ない〜多いで出す
function _bulkChapEvDesc(sec) {
  const ds = (_bulkChapSt?.targets || []).filter(v => !_bulkChapYtN(v)).map(v => Number(v.duration) || 0).filter(Boolean);
  if (!ds.length) return '動画の長さから件数を割り出します';
  const ns = ds.map(d => Math.max(1, Math.min(100, Math.round(d / sec))));
  const lo = Math.min(...ns), hi = Math.max(...ns);
  return lo === hi ? `どの動画も ${lo}件` : `動画によって ${lo}〜${hi}件`;
}
// 上の3つ（約◯分ごと・◯件・自分で決める）は「全部の動画に入れ直す」。動画ごとに直した値もここで入れ直す
window._bulkChapEvery = function(sec) {
  if (!_bulkChapSt) return;
  _bulkChapSt.every = Number(sec) || 0; _bulkChapSt.per = {};
  const num = document.getElementById('bulk-chap-num'); if (num) num.value = '';
  const ev = document.getElementById('bulk-chap-evnum'); if (ev) ev.value = '';
  _bulkChapEvHint();
  _bulkChapPaint();
};
// 自分で入れた間隔（v53.186・オーナー「一括にも自分で間隔を入れる欄がいる」）。数字＋秒ごと／分ごと。
// 読めない間は前の選び方のまま。件数は今までと同じ _bulkChapCountFor（1本あたり1〜100件に収める）
function _bulkChapEvHint(bad) {
  const h = document.getElementById('bulk-chap-evhint'); if (!h) return;
  h.textContent = bad ? '1以上の数字で入れてください' : '1本あたり1〜100件に収めます';
  h.style.color = bad ? 'var(--red,#e05a4a)' : 'var(--text3)';
}
window._bulkChapEveryNum = function() {
  if (!_bulkChapSt) return;
  const inp = document.getElementById('bulk-chap-evnum'), unit = document.getElementById('bulk-chap-evunit');
  const t = String(inp?.value || '').trim().replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
  if (!t) { _bulkChapEvHint(false); return; }
  if (!/^\d+$/.test(t) || Number(t) < 1) { _bulkChapEvHint(true); return; }
  _bulkChapEvHint(false);
  _bulkChapSt.every = Number(t) * (Number(unit?.value) || 1); _bulkChapSt.per = {};
  const num = document.getElementById('bulk-chap-num'); if (num) num.value = '';
  _bulkChapPaint();
};
window._bulkChapPick = function(k) {
  if (!_bulkChapSt) return;
  _bulkChapSt.n = Number(k) || 20; _bulkChapSt.every = 0; _bulkChapSt.per = {};
  const num = document.getElementById('bulk-chap-num'); if (num) num.value = '';
  const ev = document.getElementById('bulk-chap-evnum'); if (ev) ev.value = '';
  _bulkChapPaint();
};
window._bulkChapNum = function(val) {
  if (!_bulkChapSt) return;
  const n = window._vpChapKit?.countOf?.(val);
  if (n) { _bulkChapSt.n = n; _bulkChapSt.every = 0; _bulkChapSt.per = {}; const ev = document.getElementById('bulk-chap-evnum'); if (ev) ev.value = ''; }   // 読めない間は、前に選んだ件数のまま
  _bulkChapPaint();
};

export function bulkChapRun() {
  if (_bulkAiBusy()) return;
  const all   = _bulkSelVids();
  const cands = _bulkChapEligible(all);
  if (!cands.length) { window.toast?.('YouTube または Google Drive の動画が選択されていません'); return; }
  if (!window._firebaseCurrentUser?.()) { window.toast?.('ログインが必要です'); return; }
  if (cands.some(v => v.pt === 'gdrive') && !window.getDriveTokenIfAvailable?.()) {
    window.toast?.('Google Drive の認証が必要です。動画を一度再生してください。');
    return;
  }
  const have    = cands.filter(_bulkChapHas).length;
  const skipped = all.length - cands.length;
  const targets = cands.filter(v => !_bulkChapHas(v));
  const K = window._vpChapKit || {};
  const st = _bulkChapSt = { targets, n: 20, every: 0, per: {}, yt: {}, desc: K.descKey ? K.descKey() : 'short' };   // desc＝説明の分量（1本のときと同じ部品・同じ好み。v53.199）
  // 選び方は1本のときと同じ「件数で決める／時間で決める」（v53.193）。どちらを出すかも同じ好み（wk_chapBy・この端末だけ）
  let by = 'count';
  try { if (localStorage.getItem('wk_chapBy') === 'time') by = 'time'; } catch (e) {}
  const evSecs = K.everySecs || [10, 15, 20, 30, 45, 60, 90, 120, 180, 300, 600];
  const sel = 'width:100%;padding:7px 9px;border-radius:8px;border:1.5px solid var(--border);background:var(--surface);color:var(--text);font-family:inherit;font-size:12px';
  const ttl = 'font-size:11.5px;font-weight:700;margin-bottom:5px';
  _bulkAiOverlay(`
    <div style="font-size:14px;font-weight:800;margin-bottom:4px">📑 自動ブックマークを一括作成</div>
    <div style="font-size:11.5px;color:var(--text3);line-height:1.6;margin-bottom:10px">
      1本ずつ順番に、ブックマークを作って追加します。確認画面は出しません。<br>
      YouTube のチャプターがある動画はそれを取り込みます（無料・時刻が正確）。無い動画と Drive の動画は、字幕から検出します。<br>追加するだけで、今あるブックマークは消しません。途中でいつでも中止できます。
    </div>
    <div style="background:var(--surface2);border-radius:9px;padding:10px 12px;font-size:12px;line-height:1.9">
      <div>対象: <b>${targets.length}本</b>${skipped ? `<span style="color:var(--text3)">（対象外 ${skipped}本を除外）</span>` : ''}</div>
      ${have ? `<div style="color:var(--text3)">すでに自動ブックマークがある ${have}本は飛ばします</div>` : ''}
    </div>
    <div style="margin-top:12px">
      <div style="${ttl}">ブックマークの数（字幕から検出するとき）</div>
      <div style="font-size:10.5px;color:var(--text3);line-height:1.5;margin-bottom:7px">ここで選ぶと全部の動画に入ります。下の「動画ごとの件数」で1本ずつ直せます。</div>
      <input type="hidden" id="bulk-chap-count" value="20">
      <div id="bulk-chap-by" style="display:flex;gap:6px;margin-bottom:8px">
        <button class="bulk-chap-by" data-by="count" onclick="_bulkChapBy('count')" style="${_bulkByStyle(by === 'count')}">件数で決める</button>
        <button class="bulk-chap-by" data-by="time" onclick="_bulkChapBy('time')" style="${_bulkByStyle(by === 'time')}">時間で決める</button>
      </div>
      <div id="bulk-chap-pane-time" style="display:${by === 'time' ? 'flex' : 'none'};flex-direction:column;gap:7px">
        <div id="bulk-chap-every" style="display:flex;flex-direction:column;gap:7px">
          ${evSecs.map(sec => `
            <button class="bulk-chap-ev" data-s="${sec}" onclick="_bulkChapEvery(${sec})"
              style="display:block;width:100%;text-align:left;padding:9px 12px;border-radius:9px;cursor:pointer;font-family:inherit;border:1.5px solid var(--border);background:transparent">
              <div style="font-size:12.5px;font-weight:700;color:var(--text)">約${(K.secLabel || (x => x + '秒'))(sec)}ごと</div>
              <div class="bulk-chap-ev-d" style="font-size:10.5px;color:var(--text3);margin-top:2px"></div>
            </button>`).join('')}
        </div>
        <div style="border:1.5px dashed var(--border);border-radius:9px;padding:9px 12px;display:flex;flex-direction:column;gap:6px">
          <div style="font-size:12px;font-weight:700;color:var(--text)">自分で決める</div>
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
            <input id="bulk-chap-evnum" inputmode="numeric" placeholder="例 45" autocomplete="off" oninput="_bulkChapEveryNum()"
              style="width:76px;box-sizing:border-box;padding:6px 8px;border-radius:7px;border:1.5px solid var(--border);background:var(--surface);color:var(--text);font-size:16px;text-align:right;font-family:inherit;outline:none">
            <select id="bulk-chap-evunit" onchange="_bulkChapEveryNum()" style="padding:6px;border-radius:7px;border:1.5px solid var(--border);background:var(--surface);color:var(--text);font-size:13px;font-family:inherit">
              <option value="1">秒ごと</option><option value="60">分ごと</option></select>
          </div>
          <div id="bulk-chap-evhint" style="font-size:10.5px;color:var(--text3)">1本あたり1〜100件に収めます</div>
        </div>
      </div>
      <div id="bulk-chap-pane-count" style="display:${by === 'count' ? 'block' : 'none'}">
      <div id="bulk-chap-opts" style="display:flex;flex-direction:column;gap:7px">
        ${(K.keys || ['5', '10', '20', '30', '40', '50', '60']).map(k => `
          <button class="bulk-chap-opt" data-g="${k}" onclick="_bulkChapPick('${k}')"
            style="display:block;width:100%;text-align:left;padding:9px 12px;border-radius:9px;cursor:pointer;font-family:inherit;border:1.5px solid var(--border);background:transparent">
            <div style="font-size:12.5px;font-weight:700;color:var(--text)">${k}件</div>
            <div class="bulk-chap-opt-d" style="font-size:10.5px;color:var(--text3);margin-top:2px"></div>
          </button>`).join('')}
        <div style="border:1.5px dashed var(--border);border-radius:9px;padding:9px 12px;display:flex;flex-direction:column;gap:6px">
          <div style="font-size:12px;font-weight:700;color:var(--text)">自分で決める</div>
          <div style="display:flex;gap:6px;align-items:center">
            <input id="bulk-chap-num" inputmode="numeric" placeholder="例 15" autocomplete="off" oninput="_bulkChapNum(this.value)"
              style="width:76px;box-sizing:border-box;padding:6px 8px;border-radius:7px;border:1.5px solid var(--border);background:var(--surface);
                     color:var(--text);font-size:16px;text-align:right;font-family:inherit;outline:none">
            <span style="font-size:12px;color:var(--text2)">件</span>
          </div>
          <div id="bulk-chap-numhint" style="font-size:10.5px;color:var(--text3)"></div>
        </div>
      </div>
      </div>
    </div>
    <div id="bulk-chap-desc" style="margin-top:12px">${K.descPickHTML ? K.descPickHTML(st.desc) : ''}
      <div style="font-size:10.5px;color:var(--text3);line-height:1.5;margin-top:4px">字幕から検出する動画に入ります（YouTube のチャプターを取り込む動画には説明は入りません）。</div>
    </div>
    <div style="margin-top:12px">
      <div style="${ttl}">動画ごとの件数</div>
      <div id="bulk-chap-rows" style="background:var(--surface2);border-radius:9px;padding:4px 12px;max-height:260px;overflow-y:auto;-webkit-overflow-scrolling:touch"></div>
    </div>
    <label style="display:flex;gap:8px;align-items:flex-start;margin-top:12px;cursor:pointer">
      <input type="checkbox" id="bulk-chap-div" checked style="margin-top:2px">
      <span><span style="font-size:11.5px;font-weight:700">大きな区切りに仕切りを入れる</span><br>
        <span style="font-size:10.5px;color:var(--text3);line-height:1.5">ブックマークが6本以上できた動画だけ。今ある仕切りがある動画は触りません。検出で仕切りが付かなかった動画と YouTube のチャプターを取り込んだ動画は、ブックマークの名前の一覧だけを AI に送って探します（少額）。</span></span>
    </label>
    <div style="margin-top:12px">
      <div style="${ttl}">字幕が無い動画</div>
      <select id="bulk-chap-nosub" style="${sel}" onchange="document.getElementById('bulk-chap-langrow').style.display = this.value === 'make' ? '' : 'none'">
        <option value="skip">飛ばす</option>
        <option value="make">先に字幕を作ってから検出する</option>
      </select>
      <div id="bulk-chap-langrow" style="display:none;margin-top:8px">
        <div style="${ttl}">話されている言語</div>
        <select id="bulk-chap-src" style="${sel}">
          <option value="ja">日本語（ElevenLabs で書き起こします）</option><option value="en">英語（AssemblyAI で書き起こします）</option>
        </select>
        <div style="${ttl};margin-top:8px">作る字幕の言語</div>
        <select id="bulk-chap-lang" style="${sel}">
          <option value="ja">日本語</option><option value="orig">原語のまま</option>
        </select>
        <div style="font-size:10.5px;color:var(--text3);line-height:1.5;margin-top:4px">字幕を作る動画は、1本ごとに字幕生成の時間と料金がかかります。</div>
      </div>
    </div>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px">
      <button onclick="_bulkAiCloseBtn()" style="padding:7px 16px;border-radius:8px;border:1.5px solid var(--border);
        background:transparent;color:var(--text2);font-family:inherit;font-size:12px;font-weight:700;cursor:pointer">キャンセル</button>
      <button id="bulk-chap-go" onclick="_bulkChapStart()" ${targets.length ? '' : 'disabled'} style="padding:7px 18px;border-radius:8px;border:1.5px solid var(--accent);
        background:var(--accent);color:var(--on-accent);font-family:inherit;font-size:12px;font-weight:700;cursor:pointer;${targets.length ? '' : 'opacity:.4;cursor:default'}">開始する</button>
    </div>`);
  _bulkChapPaint();
  { const box = document.getElementById('bulk-chap-desc'); if (box) K.descPickWire?.(box, k => { st.desc = k; }); }
  // YouTube のチャプターの有無を調べて、ある動画の行を書き換える（読むだけ。調べられなければ今の行のまま）
  targets.filter(v => v.pt === 'youtube').forEach(v => {
    Promise.resolve(K.ytChaps?.(v.id)).then(r => { if (_bulkChapSt !== st) return; st.yt[v.id] = r; _bulkChapPaint(); }).catch(() => {});
  });
}

window._bulkChapStart = async function() {
  const count   = String(_bulkChapSt?.n || document.getElementById('bulk-chap-count')?.value || '20');
  const noSub   = document.getElementById('bulk-chap-nosub')?.value === 'make' ? 'make' : 'skip';
  const subLang = document.getElementById('bulk-chap-lang')?.value || 'ja';
  const srcLang = document.getElementById('bulk-chap-src')?.value || 'ja';
  const wantDiv = document.getElementById('bulk-chap-div')?.checked !== false;
  const desc    = _bulkChapSt?.desc || 'short';   // 説明の分量
  window._vpChapKit?.descSet?.(desc);   // 覚えるのは開始したときだけ（次の既定＝直前に作った設定）
  const cands   = _bulkChapEligible(_bulkSelVids());
  const targets = cands.filter(v => !_bulkChapHas(v));
  if (!targets.length) { _bulkAiClose(); window.toast?.('処理対象がありませんでした（すべて完了済み）'); return; }

  _bulkAiAbort = false; _bulkAiRunning = true;
  window.wkAiBusyBegin?.();
  let done = 0, ok = 0, added = 0, noSubN = 0, ng = 0, cost = 0, ytN = 0, divN = 0, divV = 0;
  const errors = [];
  const paint = (cur) => {
    _bulkAiOverlay(`
      <div style="font-size:14px;font-weight:800;margin-bottom:8px">📑 自動ブックマークを作成中</div>
      <div style="font-size:12px;margin-bottom:6px"><b>${done}</b> / ${targets.length} 本</div>
      <div style="height:7px;background:var(--surface2);border-radius:4px;overflow:hidden;margin-bottom:10px">
        <div style="height:100%;width:${Math.round(done / targets.length * 100)}%;background:var(--accent);transition:width .3s"></div>
      </div>
      <div style="font-size:11.5px;color:var(--text3);line-height:1.6;word-break:break-all;min-height:34px" data-user-text="1">${_bulkEsc(cur || '')}</div>
      <div style="font-size:11.5px;line-height:1.8;margin-top:8px">
        <span>完了 ${ok} ／ スキップ ${noSubN} ／ 失敗 ${ng}</span><br>
        実測コスト: <b>${_bulkAiFmtUsd(cost)}</b>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px">
        ${_BULK_MIN_BTN}
        <button onclick="_bulkAiCancel()" style="padding:7px 16px;border-radius:8px;border:1.5px solid var(--red,#ef4444);
          background:transparent;color:var(--red,#ef4444);font-family:inherit;font-size:12px;font-weight:700;cursor:pointer">中止する</button>
      </div>`);
    _bulkAiChip({ phase: 'run', head: '自動ブックマークを一括作成中', label: `${done} / ${targets.length} 本`, title: cur || '', start: t0, go: '開く' });
  };
  _bulkAiMin = false; _bulkAiChipLast = null;
  const t0 = Date.now();
  paint('');

  try {
    for (const v of targets) {
      if (_bulkAiAbort) break;
      const name = v.title || v.id;
      const preset = { silent: true, via: 'sub', desc, grain: String(_bulkChapSt ? _bulkChapCountFor(v) : count) };   // 件数は動画ごと
      paint(name);
      const r = await _bulkWithDrive(v, { count: () => ({ done, total: targets.length }), paint: () => paint(name) }, async () => {
      let r = null;
      try {
        // YouTube のチャプターがある動画はそれを取り込む（v53.181・オーナー決定 A。AI も料金も通らない）。
        // 無い・調べられないときは { noYt } が返るので、今までどおり字幕から検出する
        let viaYt = false;
        if (v.pt === 'youtube') {
          r = await window.vpGenChapters?.(v.id, { silent: true, via: 'yt' });
          viaYt = !r?.noYt;
        }
        if (!viaYt) r = await window.vpGenChapters?.(v.id, preset);
        if (viaYt && r?.ok) ytN++;
        if (r?.noSub && noSub === 'make') {
          // 字幕の一括生成と同じ呼び方（対話なし）。字幕が1つも無い動画にしか来ないので、既存の字幕には触らない
          const s = await window.vpGenSubtitle?.(v.id, { subLang, srcLang, silent: true, existing: 'skip' });
          if (s?.ok) {
            cost += Number(s.cost) || 0;
            r = await window.vpGenChapters?.(v.id, preset);
            // Drive は作った直後の検索に出てこないことがあるので、一度だけ待って引き直す
            if (r?.noSub) { await new Promise(res => setTimeout(res, 1500)); r = await window.vpGenChapters?.(v.id, preset); }
            if (r?.noSub) r = { ok: false, error: '字幕は作成できましたが、まだ一覧に出てきません。あとでもう一度実行してください' };
          } else {
            r = { ok: false, error: '字幕を作れませんでした' + (s?.error ? `（${s.error}）` : '') };
          }
        }
      } catch (e) {
        r = { ok: false, error: e?.message || String(e) };
      }
      return r;
      });
      if (r?.aborted) break;
      done++;
      if (r?.ok)         { ok++; added += Number(r.added) || 0; cost += Number(r.cost) || 0;
        // 仕切り（v53.184・オーナー「仕切りが作られてないじゃん」）。検出と一緒に付いていればそれを数える。
        // 付かなかった動画（YouTube のチャプターの取り込みは AI を通らないので付かない）は、名前の一覧から探して入れる。
        // 前から仕切りがある動画は触らない。仕切りを探せなくても、ブックマークは入っているので失敗にはしない
        let dn = Number(r.divs) || 0;
        if (wantDiv && !dn && !(v.bmDividers || []).length) {
          try { const dv = await window.vpDivAuto?.(v.id, { silent: true }); cost += Number(dv?.cost) || 0; dn = Number(dv?.n) || 0; } catch (e) {}
        }
        if (dn) { divN += dn; divV++; }
      }
      else if (r?.noSub) { noSubN++; }
      else               { ng++; errors.push(`${name}: ${r?.error || '不明なエラー'}`); }
      paint(name);
    }
  } finally {
    _bulkAiRunning = false;
    window.wkAiBusyEnd?.();
  }

  const stopped = _bulkAiAbort;
  _bulkAiOverlay(`
    <div style="font-size:14px;font-weight:800;margin-bottom:8px">${stopped ? '⏹ 中止しました' : '✅ 完了しました'}</div>
    <div style="background:var(--surface2);border-radius:9px;padding:10px 12px;font-size:12px;line-height:1.9">
      <div>追加した動画: <b>${ok}本</b>（ブックマーク ${added}件）</div>
      ${ytN ? `<div style="color:var(--text3)">うち YouTube のチャプターから: ${ytN}本</div>` : ''}
      <div>仕切りを入れた動画: ${divV}本（仕切り ${divN}本）</div>
      <div>字幕が無いので飛ばした: ${noSubN}本</div>
      <div>失敗: ${ng}本</div>
      ${stopped ? `<div>未処理: ${targets.length - done}本</div>` : ''}
      <div>実測コスト: <b>${_bulkAiFmtUsd(cost)}</b></div>
    </div>
    ${errors.length ? `<div style="margin-top:10px">
      <div style="font-size:11.5px;font-weight:700;margin-bottom:4px">失敗した動画</div>
      <div style="font-size:10.5px;color:var(--text3);line-height:1.7;max-height:150px;overflow-y:auto;word-break:break-all" data-user-text="1">
        ${errors.map(e => '・' + _bulkEsc(e)).join('<br>')}
      </div></div>` : ''}
    <div style="display:flex;justify-content:flex-end;margin-top:16px">
      <button onclick="_bulkAiCloseBtn()" style="padding:7px 18px;border-radius:8px;border:1.5px solid var(--accent);
        background:var(--accent);color:var(--on-accent);font-family:inherit;font-size:12px;font-weight:700;cursor:pointer">閉じる</button>
    </div>`);
  _bulkAiChip({ phase: ng ? 'fail' : 'done', head: stopped ? '自動ブックマークの一括作成を中止しました' : '自動ブックマークの一括作成が終わりました', label: `完了 ${ok} ／ 失敗 ${ng}`, title: '', start: 0, go: '結果を見る' });
  window.AF?.();   // 表のブックマークの本数などを出し直す
};

window.bulkChapRun = bulkChapRun;

// ── ブックマークの説明を一括で入れる（v53.311・オーナー「ブックマーク解説を一括編集でもできるように」）──
// 1本のとき（⚙ の AI の「ブックマークの説明」＝ vpBmDescAuto）と同じ窓の中身・同じ処理を、選んだ動画に1本ずつ使う。
// 書くのは各ブックマークの説明（bm.note）だけ。既定は説明が空のものだけ・空では上書きしない・待っている間に手で直したものは触らない
// （どれも vpBmDescAuto の決まりのまま）。字幕の無い動画は飛ばす（字幕は作らない）。
// 終わった画面の「元に戻す」は、入れた説明のうち今も入れたときのままのものだけを前の文に戻す。
function _bulkDescEligible(vids) {
  return _bulkChapEligible(vids).filter(v => (v.bookmarks || []).length);
}
let _bulkDescSt = null;
export function bulkDescRun() {
  if (_bulkAiBusy()) return;
  const all = _bulkSelVids(), targets = _bulkDescEligible(all);
  if (!targets.length) { window.toast?.('ブックマークがある YouTube・Google Drive の動画が選択されていません'); return; }
  if (!window._firebaseCurrentUser?.()) { window.toast?.('ログインが必要です'); return; }
  if (targets.some(v => v.pt === 'gdrive') && !window.getDriveTokenIfAvailable?.()) {
    window.toast?.('Google Drive の認証が必要です。動画を一度再生してください。');
    return;
  }
  const K = window._vpChapKit || {};
  let key = K.descKey ? K.descKey() : 'short'; if (key === 'none') key = 'short';
  let empty = 0, filled = 0;
  for (const v of targets) { const c = window.vpBmDescCount?.(v.id) || { empty: 0, filled: 0 }; empty += c.empty; filled += c.filled; }
  const st = _bulkDescSt = { key, empty, filled };
  const skipped = all.length - targets.length;
  _bulkAiOverlay(`
    <div style="font-size:14px;font-weight:800;margin-bottom:4px">📝 ブックマークの説明を一括で入れる</div>
    <div style="font-size:11.5px;color:var(--text3);line-height:1.6;margin-bottom:10px">字幕から、各ブックマークで語られていることを説明に入れます。字幕の無い動画は飛ばします。</div>
    <div style="background:var(--surface2);border-radius:9px;padding:10px 12px;font-size:12px;line-height:1.9">
      <div>対象: <b>${targets.length}本</b>${skipped ? `<span style="color:var(--text3)">（ブックマークの無い動画など ${skipped}本を除外）</span>` : ''}</div>
      <div id="bulk-desc-target"></div>
    </div>
    ${filled ? `<label style="display:flex;align-items:flex-start;gap:7px;font-size:11.5px;color:var(--text2);cursor:pointer;margin-top:10px">
      <input type="checkbox" id="bulk-desc-all" style="accent-color:var(--accent);margin-top:2px;flex-shrink:0">
      <span>すでに説明がある${filled}件も作り直す<div style="font-size:10px;color:var(--text3)">今の説明は入れ替わります。自分で書いた説明も入れ替わるので注意してください</div></span>
    </label>` : ''}
    <div id="bulk-desc-pick" style="margin-top:10px">${K.descPickHTML ? K.descPickHTML(key, ['short', 'mid', 'long']) : ''}</div>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px">
      <button onclick="_bulkAiCloseBtn()" style="padding:7px 16px;border-radius:8px;border:1.5px solid var(--border);
        background:transparent;color:var(--text2);font-family:inherit;font-size:12px;font-weight:700;cursor:pointer">キャンセル</button>
      <button id="bulk-desc-go" onclick="_bulkDescStart()" style="padding:7px 18px;border-radius:8px;border:1.5px solid var(--accent);
        background:var(--accent);color:var(--on-accent);font-family:inherit;font-size:12px;font-weight:700;cursor:pointer">説明を入れる</button>
    </div>`);
  const all1 = document.getElementById('bulk-desc-all'), go = document.getElementById('bulk-desc-go'), tg = document.getElementById('bulk-desc-target');
  const sync = () => {
    const n = empty + (all1?.checked ? filled : 0);
    tg.textContent = all1?.checked ? `${n}件のブックマーク全部に入れます`
      : empty ? `説明が空の${empty}件に入れます` + (filled ? `（説明がある${filled}件は変えません）` : '')
      : 'どのブックマークにも説明があります。作り直すときは下にチェックを入れてください';
    go.disabled = !n; go.style.opacity = n ? '1' : '.4'; go.style.cursor = n ? 'pointer' : 'default';
  };
  all1?.addEventListener('change', sync); sync();
  const box = document.getElementById('bulk-desc-pick'); if (box) K.descPickWire?.(box, k => { st.key = k; });
}
window.bulkDescRun = bulkDescRun;
window._bulkDescStart = async function () {
  const st = _bulkDescSt || {}, desc = st.key || 'short', all = !!document.getElementById('bulk-desc-all')?.checked;
  window._vpChapKit?.descSet?.(desc);   // 覚えるのは始めたときだけ（1本のときと同じ好み）
  const targets = _bulkDescEligible(_bulkSelVids());
  if (!targets.length) { _bulkAiClose(); return; }
  _bulkAiAbort = false; _bulkAiRunning = true;
  window.wkAiBusyBegin?.();
  let done = 0, ok = 0, n = 0, none = 0, noSubN = 0, ng = 0, cost = 0;
  const errors = [], undos = [];
  const t0 = Date.now();
  const paint = (cur) => {
    _bulkAiOverlay(`
      <div style="font-size:14px;font-weight:800;margin-bottom:8px">📝 ブックマークの説明を作成中</div>
      <div style="font-size:12px;margin-bottom:6px"><b>${done}</b> / ${targets.length} 本</div>
      <div style="height:7px;background:var(--surface2);border-radius:4px;overflow:hidden;margin-bottom:10px">
        <div style="height:100%;width:${Math.round(done / targets.length * 100)}%;background:var(--accent);transition:width .3s"></div>
      </div>
      <div style="font-size:11.5px;color:var(--text3);line-height:1.6;word-break:break-all;min-height:34px" data-user-text="1">${_bulkEsc(cur || '')}</div>
      <div style="font-size:11.5px;line-height:1.8;margin-top:8px">
        <span>完了 ${ok} ／ スキップ ${noSubN + none} ／ 失敗 ${ng}</span><br>
        実測コスト: <b>${_bulkAiFmtUsd(cost)}</b>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px">
        ${_BULK_MIN_BTN}
        <button onclick="_bulkAiCancel()" style="padding:7px 16px;border-radius:8px;border:1.5px solid var(--red,#ef4444);
          background:transparent;color:var(--red,#ef4444);font-family:inherit;font-size:12px;font-weight:700;cursor:pointer">中止する</button>
      </div>`);
    _bulkAiChip({ phase: 'run', head: 'ブックマークの説明を一括作成中', label: `${done} / ${targets.length} 本`, title: cur || '', start: t0, go: '開く' });
  };
  _bulkAiMin = false; _bulkAiChipLast = null;
  paint('');
  try {
    for (const v of targets) {
      if (_bulkAiAbort) break;
      const name = v.title || v.id;
      paint(name);
      const c = window.vpBmDescCount?.(v.id) || { empty: 0, filled: 0 };
      let r;
      if (!all && !c.empty) r = { skipped: true };   // 頼むブックマークが無い動画は AI を呼ばない
      else r = await _bulkWithDrive(v, { count: () => ({ done, total: targets.length }), paint: () => paint(name) }, async () => {
        try { return await window.vpBmDescAuto?.(v.id, { desc, all, silent: true }); }
        catch (e) { return { ok: false, error: e?.message || String(e) }; }
      });
      if (r?.aborted) break;
      done++;
      if (r?.ok) { cost += Number(r.cost) || 0; if (r.n) { ok++; n += r.n; if (r.undo) undos.push(r.undo); } else { ng++; errors.push(`${name}: AI が説明を返しませんでした（ブックマークは変えていません）`); } }
      else if (r?.skipped) none++;
      else if (r?.noSub) noSubN++;
      else { ng++; errors.push(`${name}: ${r?.error || '不明なエラー'}`); }
      paint(name);
    }
  } finally {
    _bulkAiRunning = false;
    window.wkAiBusyEnd?.();
  }
  const stopped = _bulkAiAbort;
  window._bulkDescUndo = () => {
    let k = 0; for (const u of undos) k += Number(u(true)) || 0;
    window.toast?.(k ? `↩ ${k}件の説明を元に戻しました` : '元に戻せる説明はありませんでした');
    undos.length = 0;
    const b = document.getElementById('bulk-desc-undo'); if (b) { b.disabled = true; b.style.opacity = '.4'; }
  };
  _bulkAiOverlay(`
    <div style="font-size:14px;font-weight:800;margin-bottom:8px">${stopped ? '⏹ 中止しました' : '✅ 完了しました'}</div>
    <div style="background:var(--surface2);border-radius:9px;padding:10px 12px;font-size:12px;line-height:1.9">
      <div>説明を入れた動画: <b>${ok}本</b>（説明 ${n}件）</div>
      ${none ? `<div>説明が空のブックマークが無いので飛ばした: ${none}本</div>` : ''}
      <div>字幕が無いので飛ばした: ${noSubN}本</div>
      <div>失敗: ${ng}本</div>
      ${stopped ? `<div>未処理: ${targets.length - done}本</div>` : ''}
      <div>実測コスト: <b>${_bulkAiFmtUsd(cost)}</b></div>
    </div>
    ${errors.length ? `<div style="margin-top:10px">
      <div style="font-size:11.5px;font-weight:700;margin-bottom:4px">失敗した動画</div>
      <div style="font-size:10.5px;color:var(--text3);line-height:1.7;max-height:150px;overflow-y:auto;word-break:break-all" data-user-text="1">
        ${errors.map(e => '・' + _bulkEsc(e)).join('<br>')}
      </div></div>` : ''}
    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px">
      ${undos.length ? `<button id="bulk-desc-undo" onclick="_bulkDescUndo()" style="padding:7px 16px;border-radius:8px;border:1.5px solid var(--border);
        background:transparent;color:var(--text2);font-family:inherit;font-size:12px;font-weight:700;cursor:pointer">元に戻す</button>` : ''}
      <button onclick="_bulkAiCloseBtn()" style="padding:7px 18px;border-radius:8px;border:1.5px solid var(--accent);
        background:var(--accent);color:var(--on-accent);font-family:inherit;font-size:12px;font-weight:700;cursor:pointer">閉じる</button>
    </div>`);
  _bulkAiChip({ phase: ng ? 'fail' : 'done', head: stopped ? 'ブックマークの説明の一括作成を中止しました' : 'ブックマークの説明の一括作成が終わりました', label: `完了 ${ok} ／ 失敗 ${ng}`, title: '', start: 0, go: '結果を見る' });
  window.AF?.();
};

// ═══ 解説ノート（Opus）へ一括で送る（v53.299・オーナー「複数トラックを一括で解説できるようにしたい」）═══
// 選んだ動画の字幕・ブックマーク・仕切り・講師の上下を、解説ノート（Opus）のページへ1回で送る（vpOpusNoteSendBulk）。
// 範囲はページでトラックごとに選ぶ（オーナー「今と同じようにトラックごとに選べるように」）。
// 字幕が無い動画は先に字幕を作る（オーナー決定 2B。飛ばすことも選べる）。できた解説は、開いていない動画にもメモの最後に入る（3B）。
// 【データ】ここで書くのは依頼のファイルと、作った字幕だけ。動画・メモには書かない
// テーマで解説ノート（v53.312・オーナー「トラック横断で1つの解説ノートを作る」）: theme=true のとき。送り方は同じで、
// 依頼のファイルとページが別（テーマはページで書く）。できたノートは Notes に新しいノートとして入る
let _bulkOpusTheme = false;
export function bulkOpusRun(theme) {
  if (_bulkAiBusy()) return;
  _bulkOpusTheme = theme === true;
  const all = _bulkSelVids(), cands = _bulkChapEligible(all);
  if (!cands.length) { window.toast?.('YouTube または Google Drive の動画が選択されていません'); return; }
  if (!window._firebaseCurrentUser?.()) { window.toast?.('ログインが必要です'); return; }
  if (cands.some(v => v.pt === 'gdrive') && !window.getDriveTokenIfAvailable?.()) {
    window.toast?.('Google Drive の認証が必要です。動画を一度再生してください。');
    return;
  }
  const sel = 'width:100%;padding:7px 9px;border-radius:8px;border:1.5px solid var(--border);background:var(--surface);color:var(--text);font-family:inherit;font-size:12px';
  const ttl = 'font-size:11.5px;font-weight:700;margin-bottom:5px';
  const skipped = all.length - cands.length;
  _bulkAiOverlay(`
    ${_bulkOpusTheme ? `<div style="font-size:14px;font-weight:800;margin-bottom:4px">🧩 テーマで解説ノート（複数トラック）</div>
    <div style="font-size:11.5px;color:var(--text3);line-height:1.6;margin-bottom:10px">
      選んだ動画の字幕・ブックマーク・仕切りを、テーマで解説ノートのページへまとめて送ります。ページでテーマを書き、トラックごとに範囲を選ぶと、全部をまたいだ1つのノートができます。<br>
      Drive の動画は、1本ごとに講師の上下を映像から調べます（少額）。できたノートは Notes に新しいノートとして入ります（今あるノート・メモには触りません）。
    </div>` : `<div style="font-size:14px;font-weight:800;margin-bottom:4px">📘 解説ノート（Opus）へ一括で送る</div>
    <div style="font-size:11.5px;color:var(--text3);line-height:1.6;margin-bottom:10px">
      選んだ動画の字幕・ブックマーク・仕切りを、解説ノート（Opus）のページへまとめて送ります。範囲はページでトラックごとに選びます。<br>
      Drive の動画は、1本ごとに講師の上下を映像から調べます（少額）。できた解説は、その動画のメモの最後に入ります（今のメモは消しません）。
    </div>`}
    <div style="background:var(--surface2);border-radius:9px;padding:10px 12px;font-size:12px;line-height:1.9">
      <div>対象: <b>${cands.length}本</b>${skipped ? `<span style="color:var(--text3)">（対象外 ${skipped}本を除外）</span>` : ''}</div>
    </div>
    <div style="margin-top:12px">
      <div style="${ttl}">字幕が無い動画</div>
      <select id="bulk-opus-nosub" style="${sel}" onchange="document.getElementById('bulk-opus-langrow').style.display = this.value === 'make' ? '' : 'none'">
        <option value="make">先に字幕を作ってから送る</option>
        <option value="skip">飛ばす</option>
      </select>
      <div id="bulk-opus-langrow" style="margin-top:8px">
        <div style="${ttl}">話されている言語</div>
        <select id="bulk-opus-src" style="${sel}">
          <option value="ja">日本語（ElevenLabs で書き起こします）</option><option value="en">英語（AssemblyAI で書き起こします）</option>
        </select>
        <div style="${ttl};margin-top:8px">作る字幕の言語</div>
        <select id="bulk-opus-lang" style="${sel}">
          <option value="ja">日本語</option><option value="orig">原語のまま</option>
        </select>
        <div style="font-size:10.5px;color:var(--text3);line-height:1.5;margin-top:4px">字幕を作る動画は、1本ごとに字幕生成の時間と料金がかかります。</div>
      </div>
    </div>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px">
      <button onclick="_bulkAiCloseBtn()" style="padding:7px 16px;border-radius:8px;border:1.5px solid var(--border);
        background:transparent;color:var(--text2);font-family:inherit;font-size:12px;font-weight:700;cursor:pointer">キャンセル</button>
      <button id="bulk-opus-go" onclick="_bulkOpusStart()" style="padding:7px 18px;border-radius:8px;border:1.5px solid var(--accent);
        background:var(--accent);color:var(--on-accent);font-family:inherit;font-size:12px;font-weight:700;cursor:pointer">送る</button>
    </div>`);
}
window._bulkOpusStart = async function () {
  const makeSub = document.getElementById('bulk-opus-nosub')?.value !== 'skip';
  const subLang = document.getElementById('bulk-opus-lang')?.value || 'ja';
  const srcLang = document.getElementById('bulk-opus-src')?.value || 'ja';
  const targets = _bulkChapEligible(_bulkSelVids());
  if (!targets.length) { _bulkAiClose(); return; }
  _bulkAiAbort = false; _bulkAiRunning = true;
  window.wkAiBusyBegin?.();
  _bulkAiMin = false; _bulkAiChipLast = null;
  const t0 = Date.now();
  let done = 0;
  const paint = (cur, what) => {
    _bulkAiOverlay(`
      <div style="font-size:14px;font-weight:800;margin-bottom:8px">${_bulkOpusTheme ? '🧩 テーマで解説ノート' : '📘 解説ノート（Opus）'}へ送る準備中</div>
      <div style="font-size:12px;margin-bottom:6px"><b>${done}</b> / ${targets.length} 本</div>
      <div style="height:7px;background:var(--surface2);border-radius:4px;overflow:hidden;margin-bottom:10px">
        <div style="height:100%;width:${Math.round(done / targets.length * 100)}%;background:var(--accent);transition:width .3s"></div>
      </div>
      <div style="font-size:11.5px;color:var(--text3);line-height:1.6;word-break:break-all;min-height:34px"><span>${what === 'sub' ? '字幕を作っています: ' : what ? '字幕を読んでいます: ' : ''}</span><span data-user-text="1">${_bulkEsc(cur || '')}</span></div>
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px">
        ${_BULK_MIN_BTN}
        <button onclick="_bulkAiCancel()" style="padding:7px 16px;border-radius:8px;border:1.5px solid var(--red,#ef4444);
          background:transparent;color:var(--red,#ef4444);font-family:inherit;font-size:12px;font-weight:700;cursor:pointer">中止する</button>
      </div>`);
    _bulkAiChip({ phase: 'run', head: (_bulkOpusTheme ? 'テーマで解説ノート' : '解説ノート（Opus）') + 'へ送る準備中', label: `${done} / ${targets.length} 本`, title: cur || '', start: t0, go: '開く' });
  };
  paint('', '');
  let r;
  try {
    r = await window.vpOpusNoteSendBulk?.(targets.map(v => v.id), { theme: _bulkOpusTheme, makeSub, subLang, srcLang, aborted: () => _bulkAiAbort,
      gate: v => _bulkDriveGate(v, { force: true, count: () => ({ done, total: targets.length }) }), dead: () => _bulkDriveDead(false),   // 認証切れなら止まって待つ（v53.358）
      onStep: (i, name, what) => { done = i; paint(name, what); } });
  } catch (e) { r = { ok: false, error: e?.message || String(e) }; }
  finally { _bulkAiRunning = false; window.wkAiBusyEnd?.(); }
  r = r || { ok: false, error: '送れませんでした' };
  const sk = r.skipped || [];
  const url = r.url || '';
  _bulkAiOverlay(`
    <div style="font-size:14px;font-weight:800;margin-bottom:8px">${r.ok ? (r.how === 'drive' ? '✅ 送りました' : '✅ コピーしました') : r.stopped ? '⏹ 中止しました' : '⚠️ 送れませんでした'}</div>
    <div style="background:var(--surface2);border-radius:9px;padding:10px 12px;font-size:12px;line-height:1.9">
      ${r.ok ? `<div>送った動画: <b>${r.n}本</b></div>` : `<div>${_bulkEsc(r.error || '')}</div>`}
      ${r.made ? `<div>字幕を作った動画: ${r.made}本</div>` : ''}
      ${sk.length ? `<div>送らなかった動画: ${sk.length}本</div>` : ''}
      ${r.cost ? `<div>実測コスト（字幕）: <b>${_bulkAiFmtUsd(r.cost)}</b></div>` : ''}
      ${r.ok && r.how === 'clip' ? '<div style="color:var(--text3)">ページの「ほかの読み込み方」に貼ってください。</div>' : ''}
      ${r.ok ? (_bulkOpusTheme ? '<div style="color:var(--text3)">ページでテーマを書き、動画ごとに範囲を選んで「ノートを作る」を押してください。</div>' : '<div style="color:var(--text3)">ページで動画ごとに範囲を選んで「解説を作る」を押してください。</div>') : ''}
    </div>
    ${sk.length ? `<div style="margin-top:10px">
      <div style="font-size:11.5px;font-weight:700;margin-bottom:4px">送らなかった動画</div>
      <div style="font-size:10.5px;color:var(--text3);line-height:1.7;max-height:150px;overflow-y:auto;word-break:break-all" data-user-text="1">
        ${sk.map(x => '・' + _bulkEsc(x.name + ': ' + x.why)).join('<br>')}
      </div></div>` : ''}
    <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px">
      <button onclick="_bulkAiCloseBtn()" style="padding:7px 16px;border-radius:8px;border:1.5px solid var(--border);
        background:transparent;color:var(--text2);font-family:inherit;font-size:12px;font-weight:700;cursor:pointer">閉じる</button>
      ${r.ok ? `<button id="bulk-opus-open" onclick="window.open('${url}', '_blank')" style="padding:7px 18px;border-radius:8px;border:1.5px solid var(--accent);
        background:var(--accent);color:var(--on-accent);font-family:inherit;font-size:12px;font-weight:700;cursor:pointer">ページを開く</button>` : ''}
    </div>`);
  _bulkAiChip({ phase: r.ok ? 'done' : 'fail', head: (_bulkOpusTheme ? 'テーマで解説ノート' : '解説ノート（Opus）') + (r.ok ? 'へ送りました' : 'へ送れませんでした'), label: r.ok ? `${r.n}本` : '', title: '', start: 0, go: '結果を見る' });
};
window.bulkOpusRun = bulkOpusRun;
// テーマで解説ノート（v53.312）のタイル。送り方は一括の解説ノート（Opus）と同じで、依頼のファイルとページが別
window.bulkOpusThemeRun = () => bulkOpusRun(true);
