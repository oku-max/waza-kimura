// flowchart.js — Map ブロック全画面エディタ
// API: window.fcOpenEditor(mapData, onSave)
//      mapData: { name, nodes, edges, abState }
//      onSave:  function(mapData) called on close

(function(){
  // ── Element helper ────────────────────────────────────────────
  function _el(id){ return document.getElementById('fc-'+id); }

  // ── State ─────────────────────────────────────────────────────
  let _nodes=[], _edges=[], _abState={}, _mapName='';
  let _onSave=null;
  let _panX=60, _panY=40, _panning=false, _panSt={x:0,y:0};
  let _dragNode=null, _dragOff={x:0,y:0};
  let _connecting=null;
  let _ctxNodeId=null, _editingEdgeId=null;
  let _edgePopupId=null;
  let _longPressTimer=null;
  let _placing=false, _pendingContent=null;
  let _addBtnCancelling=false;
  let _onVidInsert=null, _onImgInsert=null;
  let _nc=20, _ec=10;
  let _ytPlayers={}, _ytTimers={};
  let _vmPlayers={}, _vmCurTimes={};
  let _gdVideoEls={};
  let _resizeNode=null;
  let _wired=false;
  let _editingBm=null; // {nid, idx, field:'start'|'end', origA, origB}
  let _autoSaveTimer=null;
  let _zoom=1, _pinchDist=0;

  function _loadVimeoApi(cb){
    if(window.Vimeo?.Player) return cb();
    if(document.getElementById('vm-iframe-api-script')){
      const t=setInterval(()=>{ if(window.Vimeo?.Player){ clearInterval(t); cb(); }},50); return;
    }
    const s=document.createElement('script'); s.id='vm-iframe-api-script';
    s.src='https://player.vimeo.com/api/player.js';
    s.onload=()=>cb(); document.head.appendChild(s);
  }

  function _initGDriveNode(nodeId, gdId, div){
    const token=window.getDriveTokenIfAvailable?.();
    if(token){
      _createGDriveVideo(nodeId, gdId, div, token);
    } else {
      div.innerHTML=`<div style="width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;background:#111;padding:12px;box-sizing:border-box">
        <div style="color:#aaa;font-size:11px;text-align:center">再生にはGoogle認証が必要です</div>
        <button style="padding:7px 16px;background:var(--accent,#2563eb);color:var(--on-accent,#fff);border:none;border-radius:7px;cursor:pointer;font-size:12px;font-weight:600;font-family:inherit" id="fc-gd-auth-${nodeId}">Googleで認証して再生</button>
        <div id="fc-gd-auth-msg-${nodeId}" style="color:var(--red,#f66);font-size:10px;text-align:center;line-height:1.6"></div>
      </div>`;
      const btn=div.querySelector('#fc-gd-auth-'+nodeId);
      const msg=div.querySelector('#fc-gd-auth-msg-'+nodeId);
      if(btn) btn.onclick=async(e)=>{
        e.stopPropagation();
        if(msg) msg.textContent='';
        btn.textContent='認証中…'; btn.disabled=true;
        const t=await window.ensureDriveToken?.().catch(()=>null);
        if(t){ _createGDriveVideo(nodeId, gdId, div, t); }
        else{ btn.textContent='認証に失敗しました。再試行'; btn.disabled=false;
              if(msg) msg.textContent=window.getDriveAuthError?.()||''; }
      };
    }
  }
  function _createGDriveVideo(nodeId, gdId, div, token){
    const src=`/api/drive?fileId=${encodeURIComponent(gdId)}&token=${encodeURIComponent(token)}`;
    const video=document.createElement('video');
    video.src=src; video.controls=true; video.autoplay=false;
    video.setAttribute('playsinline',''); video.setAttribute('webkit-playsinline','');
    video.style.cssText='width:100%;height:100%;background:#000';
    video.addEventListener('loadedmetadata',()=>_updateDurLabel(nodeId,video.duration));
    // 読めなかったときに黒いまま黙らない（v53.173・オーナー「ドライブ動画は再生されない」）。動画パネルの _onGDriveVideoError と同じ: 理由と「再認証して再生」
    video.addEventListener('error',()=>{
      console.error('GDrive video error (map):', video.error?.code, video.error?.message);
      if(_gdVideoEls[nodeId]===video) delete _gdVideoEls[nodeId];
      _vidFail(div, '再生に失敗しました', '認証の期限切れか、ファイルへのアクセス権がない可能性があります', `https://drive.google.com/file/d/${encodeURIComponent(gdId)}/view`, 'Driveで開く', async(btn,msg)=>{
        window.clearDriveToken?.(); const t=await window.ensureDriveToken?.().catch(()=>null);
        if(t){ _createGDriveVideo(nodeId, gdId, div, t); return true; }
        if(msg) msg.textContent=window.getDriveAuthError?.()||''; return false; });
    });
    _gdVideoEls[nodeId]=video;
    div.innerHTML=''; div.appendChild(video);
    _loopKick[nodeId]=true; _startNodeTimer(nodeId);
  }

  // 再生できなかったことを枠の中に出す（理由・開くリンク・やり直しのボタン）。retry は true を返せば作り直した
  function _vidFail(div, title, why, href, hrefLabel, retry){
    div.innerHTML=`<div style="width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;background:#000;padding:10px;box-sizing:border-box;text-align:center">
      <div style="color:var(--red,#f66);font-size:12px;font-weight:600">${_esc(title)}</div>
      <div style="color:#aaa;font-size:11px;line-height:1.6">${_esc(why)}</div>
      ${retry?'<button class="fc-vf-retry" style="padding:6px 16px;background:var(--accent,#2563eb);color:var(--on-accent,#fff);border:none;border-radius:7px;cursor:pointer;font-size:12px;font-weight:600;font-family:inherit">再認証して再生</button>':''}
      ${href?`<a href="${href}" target="_blank" rel="noopener" style="color:#ccc;font-size:11px;text-decoration:underline">${_esc(hrefLabel)}</a>`:''}
      <div class="fc-vf-msg" style="color:var(--red,#f66);font-size:10px;line-height:1.6"></div></div>`;
    const btn=div.querySelector('.fc-vf-retry'), msg=div.querySelector('.fc-vf-msg');
    if(btn) btn.onclick=async e=>{ e.stopPropagation(); btn.textContent='認証中…'; btn.disabled=true;
      const ok=await retry(btn,msg); if(!ok){ btn.textContent='認証に失敗しました。再試行'; btn.disabled=false; } };
  }
  // YouTube の onError のコード（https://developers.google.com/youtube/iframe_api_reference#onError）
  function _ytWhy(c){
    if(c===101||c===150) return 'この動画は、ほかのサイトでの再生が許可されていません（投稿者の設定）';
    if(c===100) return '動画が見つかりません（削除・非公開の可能性があります）';
    if(c===2) return '動画のIDが正しくありません';
    if(c===5) return 'この端末のブラウザで再生できませんでした';
    return 'YouTube から再生できないと返ってきました（コード '+c+'）';
  }
  let _extraN=null;
  function _findN(id){ return _nodes.find(n=>n.id===id) || (_extraN ? _extraN(id) : null); }
  function _initVidNode(nodeId){
    const nd=_findN(nodeId); if(!nd?.content?.videoId) return;
    const platform=nd.content.platform||'youtube';
    const rawId=nd.content.videoId;
    const div=document.getElementById('fc-vid-'+nodeId); if(!div) return;
    if(platform==='youtube'){
      const doInit=()=>{
        if(!document.getElementById('fc-vid-'+nodeId)) return;
        _ytPlayers[nodeId]=new YT.Player('fc-vid-'+nodeId,{
          videoId:rawId,
          playerVars:{rel:0,modestbranding:1,autoplay:0,playsinline:1},
          events:{onReady:(e)=>{ _updateDurLabel(nodeId,e.target.getDuration()); _loopKick[nodeId]=true; _startNodeTimer(nodeId); },
            // 押しても再生されないときに黙らない（v53.173）。理由と YouTube で開くリンクを枠に出す
            onError:(e)=>{ const c=e?.data; console.warn('YT error (map):', c); const p=_ytPlayers[nodeId]; delete _ytPlayers[nodeId];
              const box=document.getElementById('fc-vid-wrap-'+nodeId); if(!box) return; try{p?.destroy?.();}catch(er){}
              let d=document.getElementById('fc-vid-'+nodeId); if(!d){ d=document.createElement('div'); d.id='fc-vid-'+nodeId; d.style.cssText='width:100%;height:100%'; box.innerHTML=''; box.appendChild(d); }
              _vidFail(d, '再生できません', _ytWhy(c), `https://www.youtube.com/watch?v=${encodeURIComponent(rawId)}`, 'YouTubeで開く', null); }}
        });
      };
      if(window.YT && window.YT.Player){
        doInit();
      } else {
        if(!document.getElementById('yt-iframe-api-script')){
          const tag=document.createElement('script');
          tag.id='yt-iframe-api-script';
          tag.src='https://www.youtube.com/iframe_api';
          tag.async=true;
          document.head.appendChild(tag);
        }
        const prev=window._pendingYTInit;
        window._pendingYTInit=function(){ if(prev) prev(); doInit(); };
      }
    } else if(platform==='gdrive'){
      const gdId=rawId.replace(/^gd-/,'');
      _initGDriveNode(nodeId, gdId, div);
    } else {
      const vmId=rawId.replace(/^yt-/,'');
      const hash=nd.content.vmHash?`?h=${nd.content.vmHash}`:'';
      div.innerHTML=`<iframe src="https://player.vimeo.com/video/${vmId}${hash}" frameborder="0" allow="autoplay;fullscreen" allowfullscreen style="border:none;display:block;width:100%;height:100%"></iframe>`;
      _loadVimeoApi(()=>{
        const ifr=div.querySelector('iframe'); if(!ifr) return;
        try{
          const player=new Vimeo.Player(ifr);
          _vmPlayers[nodeId]=player;
          _vmCurTimes[nodeId]=0;
          player.on('timeupdate',data=>{ _vmCurTimes[nodeId]=data.seconds||0; });
          player.getDuration().then(d=>_updateDurLabel(nodeId,d||0)).catch(()=>{});
          _loopKick[nodeId]=true; _startNodeTimer(nodeId);
        }catch(e){ console.warn('Vimeo player init:',e); }
      });
    }
  }
  function _startNodeTimer(nodeId){
    if(_ytTimers[nodeId]) return;
    _ytTimers[nodeId]=setInterval(()=>{
      if(!_ytPlayers[nodeId]?.getCurrentTime && !_vmPlayers[nodeId] && !_gdVideoEls[nodeId]) return;
      const t=_curTime(nodeId);
      const sl=document.getElementById('fc-ab-sl-'+nodeId); if(sl) sl.value=t;
      const disp=document.getElementById('fc-ab-disp-'+nodeId);
      const st=_getAb(nodeId);
      if(disp) disp.textContent=_fmt(st.activeTab==='a'?(st.a??t):(st.b??t));
      // 新しく作ったプレーヤーで再生が始まったとき、区間ループが入っていて区間の外なら区間の頭へ（v53.116・オーナー「ドリルからいれたのにループ再生されない」。
      // 前は終わりを過ぎたときだけ戻したので、0:00 から始まり終わりまで普通に流れていた）。1回だけ・その後に手で外へ動かしたのは戻さない
      if(_loopKick[nodeId]&&t>0.3){ delete _loopKick[nodeId];
        if(st.looping&&st.a!=null&&st.b!=null&&(t<st.a-1||t>=st.b)){ _seekTo(nodeId,st.a); return; } }
      if(st.looping&&st.a!=null&&st.b!=null&&t>=st.b) _seekTo(nodeId,st.a);
    },200);
  }
  const _loopKick={};
  function _updateDurLabel(nodeId,dur){ const lbl=document.getElementById('fc-ab-dur-'+nodeId); if(lbl) lbl.textContent=_fmt(dur); }
  function _curTime(nid){
    if(_vmPlayers[nid]) return _vmCurTimes[nid]||0;
    if(_gdVideoEls[nid]) return _gdVideoEls[nid].currentTime||0;
    return _ytPlayers[nid]?.getCurrentTime?.()||0;
  }
  function _seekTo(nid, sec){
    const p=_ytPlayers[nid]; if(p?.seekTo){ p.seekTo(sec,true); p.playVideo?.(); return; }
    const vm=_vmPlayers[nid]; if(vm){ vm.setCurrentTime(sec).then(()=>vm.play().catch(()=>{})).catch(()=>{}); return; }
    const gd=_gdVideoEls[nid]; if(gd){ gd.currentTime=sec; gd.play().catch(()=>{}); }
  }

  // ── AB state ──────────────────────────────────────────────────
  function _getAb(nid){
    if(!_abState[nid]) _abState[nid]={a:null,b:null,looping:false,activeTab:'a',bookmarks:[],abOpen:false,vidOpen:false};
    return _abState[nid];
  }

  // ── Library ───────────────────────────────────────────────────
  function _mapLibBms(bms){
    // VPanel format: {time, endTime?, label, note} → flowchart format: {a, b?, label}
    return bms.map(b=>{
      const o={ label:b.label||'', a:b.time??b.a??0 };
      const end=b.endTime??b.b;
      if(end!=null) o.b=end;
      return o;
    });
  }

  // ── Canvas transform ──────────────────────────────────────────
  function _applyTransform(){
    _el('canvas').style.transform=`translate(${_panX}px,${_panY}px) scale(${_zoom})`;
    const lbl=document.getElementById('fc-zoom-label');
    if(lbl) lbl.textContent=Math.round(_zoom*100)+'%';
  }
  function _setZoom(newZoom, vpX, vpY){
    newZoom=Math.max(0.3, Math.min(3, newZoom));
    if(Math.abs(newZoom-_zoom)<0.001) return;
    const wr=_el('wrap').getBoundingClientRect();
    const cx=vpX!==undefined?vpX:wr.width/2;
    const cy=vpY!==undefined?vpY:wr.height/2;
    _panX=cx - newZoom*(cx-_panX)/_zoom;
    _panY=cy - newZoom*(cy-_panY)/_zoom;
    _zoom=newZoom;
    _applyTransform();
  }

  // ── Auto-save ─────────────────────────────────────────────────
  function _triggerAutoSave(){
    if(!_onSave) return;
    clearTimeout(_autoSaveTimer);
    _autoSaveTimer=setTimeout(_doSave, 2000);
  }
  function _doSave(){
    if(!_onSave) return;
    clearTimeout(_autoSaveTimer); _autoSaveTimer=null;
    _onSave({
      name: _mapName,
      nodes: JSON.parse(JSON.stringify(_nodes)),
      edges: JSON.parse(JSON.stringify(_edges)),
      abState: JSON.parse(JSON.stringify(_abState))
    });
    const btn=document.getElementById('fc-save-btn');
    if(btn){ btn.textContent='✅ 保存済み'; setTimeout(()=>{ if(btn) btn.textContent='💾 保存'; },2000); }
  }

  // ── Public API ────────────────────────────────────────────────
  window.fcOpenEditor = function(mapData, onSave){
    // マインドマップのブロック（v53.091）は別のエディタ（js/mindmap.js）で開く。データの形は同じ。
    if(mapData && mapData.mode==='mind' && window.mmOpenEditor) return window.mmOpenEditor(mapData, onSave);
    _onSave = onSave;
    _mapName  = mapData.name  || '新しいマップ';
    _nodes    = (mapData.nodes||[]).map(n=>({...n}));
    _edges    = (mapData.edges||[]).map(e=>({...e}));
    _abState  = JSON.parse(JSON.stringify(mapData.abState||{}));
    _nc = Math.max(20, ..._nodes.map(n=>parseInt(n.id.replace('n',''))||0));
    _ec = Math.max(10, ..._edges.map(e=>parseInt(e.id.replace('e',''))||0));
    _panX=60; _panY=40; _zoom=1; _placing=false; _connecting=null;
    _dragNode=null; _edgePopupId=null;

    _ensureOverlay();
    _el('overlay').classList.add('open');
    _el('tb-title').textContent = _mapName;
    _renderAll();
    _applyTransform();
    if(!_wired){ _wireGlobal(); _wired=true; }
    if(_nodes.length) requestAnimationFrame(_fitToContent);
  };

  function _fitToContent(){
    const cv=_el('canvas');
    const wr=_el('wrap').getBoundingClientRect();
    if(!wr.width) return;
    const z=parseFloat(document.body.style.zoom)||1;
    const wrW=wr.width/z, wrH=wr.height/z;
    let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
    _nodes.forEach(nd=>{
      const el=cv.querySelector('#fc-node-'+nd.id);
      const w=(el?el.offsetWidth:(nd.w||200))/z;
      const h=(el?el.offsetHeight:120)/z;
      if(nd.x        <minX) minX=nd.x;
      if(nd.y        <minY) minY=nd.y;
      if(nd.x+w>maxX) maxX=nd.x+w;
      if(nd.y+h>maxY) maxY=nd.y+h;
    });
    const pad=80;
    const cw=maxX-minX, ch=maxY-minY;
    const newZoom=Math.min(1, Math.min(wrW/(cw+pad*2), wrH/(ch+pad*2)));
    _zoom=Math.max(0.3, newZoom);
    _panX=wrW/2-(minX+cw/2)*_zoom;
    _panY=wrH/2-(minY+ch/2)*_zoom;
    _applyTransform();
  }

  function _closeEditor(){
    clearTimeout(_autoSaveTimer); _autoSaveTimer=null;
    _el('overlay').classList.remove('open');
    Object.values(_ytTimers).forEach(clearInterval); _ytTimers={};
    Object.values(_ytPlayers).forEach(p=>{ try{ p.destroy(); }catch(e){} }); _ytPlayers={};
    Object.values(_vmPlayers).forEach(p=>{ try{ p.destroy(); }catch(e){} }); _vmPlayers={}; _vmCurTimes={};
    Object.values(_gdVideoEls).forEach(v=>{ try{ v.pause(); }catch(e){} }); _gdVideoEls={};
    if(_onSave){ _onSave({ name:_mapName, nodes:_nodes, edges:_edges, abState:_abState }); }
  }

  // ── Overlay HTML ──────────────────────────────────────────────
  function _ensureOverlay(){
    if(document.getElementById('fc-overlay')) return;
    const o=document.createElement('div');
    o.id='fc-overlay';
    o.innerHTML=`
<div id="fc-topbar">
  <button class="fc-tb-btn" id="fc-back-btn">← 戻る</button>
  <span class="fc-tb-title" id="fc-tb-title" contenteditable="true" spellcheck="false"></span>
  <button class="fc-tb-btn" id="fc-save-btn">💾 保存</button>
  <button class="fc-tb-btn accent" id="fc-add-btn">＋ ノード追加 ▾</button>
</div>
<div id="fc-wrap">
  <div id="fc-canvas" style="transform-origin:0 0">
    <svg id="fc-svg-layer" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <marker id="fc-arrow" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
          <path d="M 0 0 L 8 3 L 0 6 Z" fill="#bbb"/>
        </marker>
      </defs>
      <path id="fc-connect-line" d=""/>
    </svg>
    <div id="fc-label-editor"><input id="fc-label-input" type="text" placeholder="条件を入力…"></div>
  </div>
</div>
<div id="fc-ctx-menu">
  <div class="fc-ctx-item" id="fc-ctx-vid">▶ 動画を追加</div>
  <div class="fc-ctx-item" id="fc-ctx-img">🖼 画像を追加</div>
  <div class="fc-ctx-item" id="fc-ctx-txt">💬 テキストを追加</div>
  <div class="fc-ctx-item" id="fc-ctx-chg" style="display:none">🔄 コンテンツを変更</div>
  <div class="fc-ctx-item" id="fc-ctx-vp" style="display:none">▶ Vパネルで開く</div>
  <div class="fc-ctx-sep"></div>
  <div class="fc-ctx-item danger" id="fc-ctx-del">🗑 削除</div>
</div>
<div id="fc-edge-popup">
  <button class="fc-ep-btn" id="fc-ep-edit">✏ 編集</button>
  <button class="fc-ep-btn danger" id="fc-ep-del">🗑 削除</button>
</div>
<div id="fc-connect-banner">
  <span>「<span id="fc-connect-banner-src" class="fc-connect-banner-src"></span>」から接続中</span>
  <span style="color:#555">→</span>
  <span>青いノードをクリック</span>
  <button class="connect-cancel-btn" id="fc-cancel-connect-btn">✕ キャンセル</button>
</div>
<div id="fc-zoom-bar" style="position:absolute;bottom:16px;right:16px;display:flex;align-items:center;gap:2px;background:var(--surface,#fff);border:1px solid var(--border,#ddd);border-radius:8px;padding:2px 6px;z-index:20;box-shadow:0 1px 4px rgba(0,0,0,.12)">
  <button id="fc-zoom-out" style="width:28px;height:28px;border:none;background:none;cursor:pointer;font-size:18px;line-height:1;border-radius:4px;color:var(--text,#222)">−</button>
  <span id="fc-zoom-label" style="min-width:36px;text-align:center;font-size:12px;color:var(--text2,#666);user-select:none">100%</span>
  <button id="fc-zoom-in" style="width:28px;height:28px;border:none;background:none;cursor:pointer;font-size:18px;line-height:1;border-radius:4px;color:var(--text,#222)">＋</button>
</div>
<div id="fc-hint">ノードをドラッグして移動 / 下の ＋ をクリックまたはドラッグで接続</div>`;
    document.body.appendChild(o);
    const p=document.createElement('div');
    p.id='fc-type-picker';
    p.innerHTML=`<div class="fc-tp-item" data-fc-type="text">💬 テキスト</div><div class="fc-tp-item" data-fc-type="video">▶ 動画</div><div class="fc-tp-item" data-fc-type="image">🖼 画像</div>`;
    document.body.appendChild(p);
    _wireStatic();
  }

  // ── Static event wiring (once) ────────────────────────────────
  function _wireStatic(){
    _el('back-btn').addEventListener('click', _closeEditor);
    _el('save-btn').addEventListener('click', _doSave);
    _el('zoom-in').addEventListener('click',()=>_setZoom(_zoom*1.25));
    _el('zoom-out').addEventListener('click',()=>_setZoom(_zoom/1.25));
    _el('wrap').addEventListener('wheel',e=>{
      if(!_el('overlay').classList.contains('open')) return;
      e.preventDefault();
      const wr=_el('wrap').getBoundingClientRect();
      _setZoom(_zoom*(e.deltaY<0?1.1:1/1.1), e.clientX-wr.left, e.clientY-wr.top);
    },{passive:false});

    const tb = _el('tb-title');
    tb.addEventListener('blur', ()=>{ _mapName=tb.textContent.trim()||'マップ'; tb.textContent=_mapName; _triggerAutoSave(); });
    tb.addEventListener('keydown', e=>{ if(e.key==='Enter'){ e.preventDefault(); tb.blur(); }});

    _el('add-btn').addEventListener('click', e=>{
      e.stopPropagation();
      if(_addBtnCancelling){ _cancelPlace(); } else { _showTypePicker(e); }
    });

    _el('type-picker').querySelectorAll('.fc-tp-item').forEach(item=>{
      item.addEventListener('click', ()=>_startPlace(item.dataset.fcType));
    });

    const li = _el('label-input');
    li.addEventListener('keydown', e=>{ if(e.key==='Enter'||e.key==='Escape') _finishLabel(); });
    li.addEventListener('blur', _finishLabel);

    _el('ctx-vid').addEventListener('click', ()=>_ctxAct('vid'));
    _el('ctx-img').addEventListener('click', ()=>_ctxAct('img'));
    _el('ctx-txt').addEventListener('click', ()=>_ctxAct('txt'));
    _el('ctx-chg').addEventListener('click', ()=>_ctxAct('chg'));
    _el('ctx-vp').addEventListener('click', ()=>_ctxAct('vp'));
    _el('ctx-del').addEventListener('click', ()=>_ctxAct('del'));

    _el('ep-edit').addEventListener('click', _edgePopupEdit);
    _el('ep-del').addEventListener('click', _edgePopupDelete);

    _el('cancel-connect-btn').addEventListener('click', _cancelConnect);

  }

  // ── Global event wiring (once) ────────────────────────────────
  function _wireGlobal(){
    _el('wrap').addEventListener('mousedown', _onWrapDown);
    _el('wrap').addEventListener('touchstart', _onWrapTouch, {passive:false});

    document.addEventListener('mousemove', e=>{
      if(!_el('overlay').classList.contains('open')) return;
      if(_dragNode && !(e.buttons & 1)){ const el=document.getElementById('fc-node-'+_dragNode.id); if(el) el.style.zIndex=''; _dragNode=null; }
      if(_resizeNode && !(e.buttons & 1)){ _resizeNode=null; }
      _applyMove(e.clientX, e.clientY);
    });
    document.addEventListener('touchmove', e=>{
      if(!_el('overlay').classList.contains('open')) return;
      if(e.target.closest('#uni-popup')) return;
      e.preventDefault();
      if(e.touches.length===2 && _pinchDist>0){
        const t0=e.touches[0], t1=e.touches[1];
        const dist=Math.hypot(t1.clientX-t0.clientX, t1.clientY-t0.clientY);
        const wr=_el('wrap').getBoundingClientRect();
        const mx=(t0.clientX+t1.clientX)/2-wr.left;
        const my=(t0.clientY+t1.clientY)/2-wr.top;
        _setZoom(_zoom*(dist/_pinchDist), mx, my);
        _pinchDist=dist;
      } else {
        _applyMove(e.touches[0].clientX, e.touches[0].clientY);
      }
    },{passive:false});
    document.addEventListener('mouseup', e=>{
      if(!_el('overlay').classList.contains('open')) return;
      _applyRelease(e.clientX, e.clientY, false);
    });
    document.addEventListener('touchend', e=>{
      if(!_el('overlay').classList.contains('open')) return;
      if(e.touches.length<2) _pinchDist=0;
      const t=e.changedTouches[0]; _applyRelease(t.clientX, t.clientY, true);
    },{passive:false});
    document.addEventListener('keydown', e=>{
      if(!_el('overlay').classList.contains('open')) return;
      if(e.key==='Escape'){ _cancelPlace(); _cancelConnect(); }
    });
    document.addEventListener('click', e=>{
      if(!_el('overlay').classList.contains('open')) return;
      if(!e.target.closest('#fc-ctx-menu')) _hideCtx();
      if(!e.target.closest('#fc-type-picker')&&!e.target.closest('#fc-add-btn')) _hidePicker();
      if(!e.target.closest('#fc-edge-popup')) _closeEdgePopup();
    });
  }

  // ── Render ────────────────────────────────────────────────────
  function _renderAll(){ _renderNodes(); _renderEdges(); }

  function _renderNodes(){
    const cv = _el('canvas');
    cv.querySelectorAll('.fc-node').forEach(e=>e.remove());
    _nodes.forEach(nd=>{
      const el=document.createElement('div');
      el.id='fc-node-'+nd.id;
      el.className='fc-node'+(nd.content?.type==='video'?' vid-node':'')+(nd._commentOpen?' cm-open':'');
      el.style.left=nd.x+'px'; el.style.top=nd.y+'px';
      if(nd.w) el.style.width=nd.w+'px';
      el.innerHTML=_nodeHTML(nd);
      cv.appendChild(el);
      _wireNode(el,nd);
      if(nd.content?.type==='video' && nd.content.videoId && _getAb(nd.id).vidOpen===true) setTimeout(()=>_initVidNode(nd.id),100);
    });
  }

  function _findLibVid(videoId){
    return (window.videos||[]).find(v=>v.id===videoId||v.ytId===videoId);
  }
  function _memoTxtContent(nd){
    if(nd.content?.type==='video' && nd.content?.videoId){
      return _findLibVid(nd.content.videoId)?.memo||'';
    }
    return nd.comment||'';
  }
  function _nodeHTML(nd){
    const isVid=nd.content?.type==='video' && nd.content?.videoId;
    let hdrHtml;
    if(isVid){
      const vid=nd.content.videoId;
      const platform=nd.content.platform||'youtube';
      const isYT=platform==='youtube';
      const isGD=platform==='gdrive';
      const rawId=vid.replace(/^yt-/,'').replace(/^gd-/,'');
      const ytId=isYT?rawId:null;
      const gdId=isGD?rawId:null;
      const thumbUrl=ytId?`https://img.youtube.com/vi/${ytId}/mqdefault.jpg`
        :isGD&&gdId?`https://drive.google.com/thumbnail?id=${gdId}&sz=w120`:'';
      const libVid=_findLibVid(vid);
      const title=_esc(libVid?.title||nd.name||vid);
      const channel=_esc(libVid?.ch||libVid?.channel||'');
      const st=_getAb(nd.id);
      const vidOpen=st.vidOpen===true;
      hdrHtml=`<div class="node-hdr n-vl-row-hdr fc-vid-hdr${vidOpen?' acc-open':''}">
        <div class="n-vl-thumb">${thumbUrl?`<img src="${thumbUrl}" loading="lazy" onerror="this.style.display='none'">`:''}</div>
        <div class="n-vl-info">
          <div class="n-vl-ttl">${title}</div>
          ${channel?`<div class="n-vl-meta"><span class="n-vl-ch">${channel}</span></div>`:''}
        </div>
        <button class="n-vl-play-btn fc-expand-btn" title="動画を表示">▶</button>
        <span class="node-hdr-btn node-cmt-btn${nd._commentOpen?' open':''}" id="fc-cmt-btn-${nd.id}" title="メモ">📝</span>
        <span class="node-hdr-btn node-menu-btn" data-id="${nd.id}">⋮</span>
      </div>`;
    } else {
      hdrHtml=`<div class="node-hdr">
        <span class="node-name" id="fc-nm-${nd.id}">${_esc(nd.name)}</span>
        <span class="node-hdr-btn node-cmt-btn${nd._commentOpen?' open':''}" id="fc-cmt-btn-${nd.id}" title="メモ">📝</span>
        <span class="node-hdr-btn node-menu-btn" data-id="${nd.id}">⋮</span>
      </div>`;
    }
    return `${hdrHtml}
    ${nd.content?_contentHTML(nd):''}
    <div class="node-comment-area" id="fc-cmt-area-${nd.id}">
      <div class="node-cmt-inner">
        <span class="node-cmt-ico">📝</span>
        <div class="node-cmt-txt" id="fc-cmt-txt-${nd.id}" data-ph="メモを追加…">${_escNl(_memoTxtContent(nd))}</div>
      </div>
    </div>
    <div class="fc-resize-handle" title="ドラッグでサイズ変更"></div>
    <div class="node-port" id="fc-port-${nd.id}" title="クリックまたはドラッグで接続">+</div>`;
  }

  function _contentHTML(nd){
    const c=nd.content;
    if(c.type==='text') return `<div class="node-content"><div class="node-text-area" id="fc-ta-${nd.id}" data-ph="テキストを入力…">${_esc(c.text||'')}</div></div>`;
    if(c.type==='image') return `<div class="node-content"><img class="node-img" src="${_esc(c.src)}" alt="" draggable="false" ondragstart="return false"></div>`;
    if(c.type==='video') return _videoHTML(nd);
    return '';
  }

  function _videoHTML(nd){
    const vid=nd.content.videoId||'';
    if(!vid) return `<div class="node-content node-vid-setup">
      <button class="fc-add-vid-btn" onclick="event.stopPropagation();window._fcShowAddSheet('${nd.id}')">＋ 動画を追加</button>
    </div>`;
    const platform=nd.content.platform||'youtube';
    const isYT=platform==='youtube';
    const isVM=(platform==='vimeo'||platform==='vm');
    const isGD=platform==='gdrive';
    const st=_getAb(nd.id);
    const vidOpen=st.vidOpen===true;
    const bmOpen=st.bmOpen===true;
    const bmList=st.bookmarks.length
      ?st.bookmarks.map((bm,i)=>_bmItemHTML(nd.id,bm,i)).join('')
      :`<div class="bm-empty">ブックマークなし</div>`;
    const statusBadge=st.a!=null&&st.b!=null
      ?`<span class="ab-status-badge active">${_fmt(st.a)}〜${_fmt(st.b)}</span>`
      :`<span class="ab-status-badge">未設定</span>`;
    const addBmBtn=`<button class="bm-add-btn" onclick="event.stopPropagation();window._fcAddBmNow('${nd.id}')">＋ 現在位置</button>`;
    return `<div class="node-content">
      <div class="fc-vid-body" id="fc-vid-body-${nd.id}" style="${vidOpen?'':'display:none'}">
        <div class="node-yt-div" id="fc-vid-wrap-${nd.id}" data-platform="${platform}"><div id="fc-vid-${nd.id}"></div></div>
        ${(isYT||isVM||isGD)?`<div class="ab-section">
          <div class="ab-hdr" onclick="window._fcToggleAb('${nd.id}')">
            <span class="ab-hdr-label">🔁 ループ再生</span>${statusBadge}
            <span class="ab-toggle">${st.abOpen?'∧':'∨'}</span>
          </div>
          ${st.abOpen?_abBodyHTML(nd,st):''}
        </div>`:''}
        <div class="bm-section">
          <div class="bm-hdr" onclick="window._fcToggleBm('${nd.id}')">
            <span class="bm-hdr-label">📌 ブックマーク${st.bookmarks.length?` (${st.bookmarks.length})`:''}</span>
            ${addBmBtn}
            <span class="bm-toggle">${bmOpen?'∧':'∨'}</span>
          </div>
          ${bmOpen?`<div class="bm-list" id="fc-bm-list-${nd.id}">${bmList}</div>`:''}
        </div>
      </div>
    </div>`;
  }

  function _abBodyHTML(nd,st){
    return `<div class="ab-body">
      <div class="ab-times-row">
        <span class="ab-pt-lbl">開始:</span><span class="ab-t" id="fc-ab-a-${nd.id}">${_fmt(st.a)}</span>
        <span class="ab-arrow">↔</span>
        <span class="ab-pt-lbl">終了:</span><span class="ab-t" id="fc-ab-b-${nd.id}">${_fmt(st.b)}</span>
        <button class="ab-clear-btn" onclick="window._fcClearAb('${nd.id}')">× クリア</button>
      </div>
      <div class="ab-pt-tabs">
        <button class="ab-pt-tab${st.activeTab==='a'?' on':''}" id="fc-ab-tab-a-${nd.id}" onclick="window._fcSetAbTab('${nd.id}','a')">▶ 開始</button>
        <button class="ab-pt-tab${st.activeTab==='b'?' on':''}" id="fc-ab-tab-b-${nd.id}" onclick="window._fcSetAbTab('${nd.id}','b')">■ 終了</button>
      </div>
      <div class="ab-time-display" id="fc-ab-disp-${nd.id}">${_fmt(st.activeTab==='a'?st.a:st.b)}</div>
      <div class="ab-slider-outer">
        <span style="font-size:9px;color:#888;font-family:monospace;min-width:26px">0:00</span>
        <input type="range" class="ab-slider" id="fc-ab-sl-${nd.id}" min="0" max="300" value="${st.activeTab==='a'?(st.a||0):(st.b||0)}" oninput="window._fcOnSlider('${nd.id}',this.value)">
        <span id="fc-ab-dur-${nd.id}" style="font-size:9px;color:#888;font-family:monospace;min-width:30px;text-align:right">5:00</span>
      </div>
      <div class="ab-micro-row">
        <span class="ab-micro-lbl">微調整</span>
        ${[-10,-5,-3,-1,1,3,5,10].map(s=>`<button class="ab-micro-btn" onclick="window._fcMicroAdj('${nd.id}',${s})">${s>0?'+':''}${s}s</button>`).join('')}
        <button class="ab-micro-btn cur" onclick="window._fcMicroAdj('${nd.id}',null)">現在地</button>
      </div>
      <div class="ab-save-row"><button class="ab-save-btn" onclick="window._fcSaveAbBm('${nd.id}')">✓ 保存</button></div>
    </div>`;
  }

  // ── Node wiring ───────────────────────────────────────────────
  function _wireNode(el,nd){
    const hdr=el.querySelector('.node-hdr');
    hdr.addEventListener('mousedown',e=>{
      if(e.target.classList.contains('node-menu-btn'))return;
      if(e.target.classList.contains('node-cmt-btn'))return;
      if(e.target.classList.contains('fc-expand-btn'))return;
      if(e.target.classList.contains('node-name'))return;
      e.stopPropagation();
      _dragNode=nd; _dragOff={x:(e.clientX-_panX)/_zoom-nd.x,y:(e.clientY-_panY)/_zoom-nd.y};
      el.style.zIndex=10;
    });
    hdr.addEventListener('touchstart',e=>{
      if(e.target.classList.contains('node-menu-btn'))return;
      if(e.target.classList.contains('node-cmt-btn'))return;
      if(e.target.classList.contains('fc-expand-btn'))return;
      e.stopPropagation(); e.preventDefault();
      const t=e.touches[0];
      _dragNode=nd; _dragOff={x:(t.clientX-_panX)/_zoom-nd.x,y:(t.clientY-_panY)/_zoom-nd.y};
      el.style.zIndex=10;
    },{passive:false});

    const nm=el.querySelector('.node-name');
    if(nm){
      nm.addEventListener('dblclick',e=>{ e.stopPropagation(); nm.contentEditable='true'; nm.classList.add('editing'); nm.focus(); _selAll(nm); });
      nm.addEventListener('keydown',e=>{ if(e.key==='Enter'){e.preventDefault();nm.blur()} if(e.key==='Escape'){nm.textContent=_esc(nd.name);nm.blur()} });
      nm.addEventListener('blur',()=>{ nm.contentEditable='false'; nm.classList.remove('editing'); const v=nm.textContent.trim(); if(v) nd.name=v; nm.textContent=nd.name; _triggerAutoSave(); });
    }

    const ta=el.querySelector('.node-text-area');
    if(ta){
      ta.addEventListener('focus',()=>{ ta.contentEditable='true'; ta.classList.add('editing'); });
      ta.addEventListener('blur',()=>{ ta.contentEditable='false'; ta.classList.remove('editing'); if(nd.content) nd.content.text=ta.textContent.trim(); _triggerAutoSave(); });
      ta.addEventListener('click',e=>e.stopPropagation());
    }

    const expandBtn=el.querySelector('.fc-expand-btn');
    if(expandBtn) expandBtn.addEventListener('click',e=>{ e.stopPropagation(); window._fcToggleVidPanel(nd.id); });

    el.querySelector('.node-cmt-btn').addEventListener('click',e=>{
      e.stopPropagation();
      nd._commentOpen=!nd._commentOpen;
      el.classList.toggle('cm-open',nd._commentOpen);
      e.currentTarget.classList.toggle('open',nd._commentOpen);
      // 動画ノードは開くたびに最新のv.memoを反映
      if(nd._commentOpen && nd.content?.type==='video' && nd.content?.videoId){
        const v=_findLibVid(nd.content.videoId);
        const cmtTxt=el.querySelector('.node-cmt-txt');
        if(cmtTxt && v) cmtTxt.textContent=v.memo||'';
      }
    });

    const cmtTxt=el.querySelector('.node-cmt-txt');
    if(cmtTxt){
      cmtTxt.addEventListener('click',e=>{ e.stopPropagation(); cmtTxt.contentEditable='true'; cmtTxt.classList.add('editing'); cmtTxt.focus(); });
      cmtTxt.addEventListener('blur',()=>{
        cmtTxt.contentEditable='false'; cmtTxt.classList.remove('editing');
        const txt=cmtTxt.textContent.trim();
        if(nd.content?.type==='video' && nd.content?.videoId){
          const v=_findLibVid(nd.content.videoId);
          if(v){ v.memo=txt; window.debounceSave?.(); }
        } else {
          nd.comment=txt;
        }
      });
    }

    el.querySelector('.node-menu-btn').addEventListener('click',e=>{ e.stopPropagation(); const r=e.currentTarget.getBoundingClientRect(); _showCtx(nd.id,r.left,r.bottom+4); });

    const rh=el.querySelector('.fc-resize-handle');
    if(rh){
      rh.addEventListener('mousedown',e=>{ e.stopPropagation(); _resizeNode={nd,el,startX:e.clientX,startW:el.offsetWidth}; });
      rh.addEventListener('touchstart',e=>{ e.stopPropagation(); e.preventDefault(); const t=e.touches[0]; _resizeNode={nd,el,startX:t.clientX,startW:el.offsetWidth}; },{passive:false});
    }

    el.addEventListener('mouseenter',()=>{ if(_connecting&&el.classList.contains('connect-target')) el.classList.add('connect-hover'); });
    el.addEventListener('mouseleave',()=>el.classList.remove('connect-hover'));
    el.addEventListener('click',e=>{
      if(_connecting&&el.classList.contains('connect-target')){
        e.stopPropagation(); _createEdge(_connecting.fromId,nd.id); _cancelConnect();
      }
    });

    const port=el.querySelector('.node-port');
    port.addEventListener('mousedown',e=>{ e.stopPropagation(); _startConnect(nd,el,port); });
    port.addEventListener('touchstart',e=>{
      e.stopPropagation(); e.preventDefault();
      if(_connecting&&_connecting.fromId!==nd.id&&el.classList.contains('connect-target')){
        _createEdge(_connecting.fromId,nd.id); _cancelConnect(); return;
      }
      if(!_connecting) _startConnect(nd,el,port);
    },{passive:false});
    port.addEventListener('click',e=>{
      e.stopPropagation();
      if(_connecting&&_connecting.fromId!==nd.id&&el.classList.contains('connect-target')){
        _createEdge(_connecting.fromId,nd.id); _cancelConnect(); return;
      }
      if(!_connecting) _startConnect(nd,el,port);
    });
  }

  function _startConnect(nd,el,port){
    const cx=nd.x+el.offsetWidth/2, cy=nd.y+el.offsetHeight;
    _connecting={fromId:nd.id,fromX:cx,fromY:cy};
    port.classList.add('active'); el.classList.add('connect-src');
    const line=_el('connect-line');
    line.setAttribute('d',`M${cx},${cy} C${cx},${cy+40} ${cx},${cy+40} ${cx},${cy+40}`);
    line.style.display='';
    _el('canvas').querySelectorAll('.fc-node').forEach(n=>{ if(n.id!=='fc-node-'+nd.id) n.classList.add('connect-target'); });
    _showConnectBanner(nd.name);
  }

  // ── Edges ─────────────────────────────────────────────────────
  function _renderEdges(){
    const svg=_el('svg-layer');
    svg.querySelectorAll('.fc-edge,.edge-label-group,.fc-edge-del-group').forEach(e=>e.remove());
    _edges.forEach(_drawEdge);
  }

  function _drawEdge(edge){
    const svg=_el('svg-layer');
    const fEl=document.getElementById('fc-node-'+edge.from);
    const tEl=document.getElementById('fc-node-'+edge.to);
    if(!fEl||!tEl) return;
    const fx=parseFloat(fEl.style.left)+fEl.offsetWidth/2;
    const fy=parseFloat(fEl.style.top)+fEl.offsetHeight;
    const tx=parseFloat(tEl.style.left)+tEl.offsetWidth/2;
    const ty=parseFloat(tEl.style.top);
    const cy=(fy+ty)/2;
    const path=document.createElementNS('http://www.w3.org/2000/svg','path');
    path.classList.add('fc-edge');
    path.setAttribute('d',`M${fx},${fy} C${fx},${cy} ${tx},${cy} ${tx},${ty}`);
    svg.appendChild(path);

    const lbl=edge.label||'条件を入力…';
    const mx=(fx+tx)/2, my=(fy+ty)/2;
    const w=Math.max(72,lbl.length*7+16);

    const g=document.createElementNS('http://www.w3.org/2000/svg','g');
    g.classList.add('edge-label-group');
    g.style.cursor='pointer';

    const bg=document.createElementNS('http://www.w3.org/2000/svg','rect');
    bg.classList.add('edge-label-bg');
    bg.setAttribute('x',mx-w/2); bg.setAttribute('y',my-9); bg.setAttribute('width',w); bg.setAttribute('height',17); bg.setAttribute('rx',4);
    g.appendChild(bg);

    const txt=document.createElementNS('http://www.w3.org/2000/svg','text');
    txt.classList.add('edge-label-text');
    txt.setAttribute('x',mx); txt.setAttribute('y',my+4); txt.setAttribute('text-anchor','middle');
    txt.textContent=lbl; g.appendChild(txt);

    // Pattern A: click → popup
    g.addEventListener('click',e=>{ e.stopPropagation(); _openEdgePopup(edge.id,e.clientX,e.clientY); });
    g.addEventListener('touchend',e=>{
      e.stopPropagation();
      const t=e.changedTouches[0];
      if(!_longPressTimer) _openEdgePopup(edge.id,t.clientX,t.clientY);
    },{passive:false});

    svg.appendChild(g);
  }

  function _deleteEdge(edgeId){
    _edges=_edges.filter(e=>e.id!==edgeId);
    _renderEdges(); _triggerAutoSave();
  }

  function _openEdgePopup(edgeId,clientX,clientY){
    _edgePopupId=edgeId;
    const p=_el('edge-popup');
    const pw=120,ph=72;
    const left=Math.min(clientX,window.innerWidth-pw-8);
    const top=Math.min(clientY+6,window.innerHeight-ph-8);
    p.style.left=left+'px'; p.style.top=top+'px';
    p.classList.add('open');
  }
  function _closeEdgePopup(){ _el('edge-popup').classList.remove('open'); _edgePopupId=null; }
  function _edgePopupEdit(){
    if(!_edgePopupId) return;
    const edge=_edges.find(e=>e.id===_edgePopupId);
    _closeEdgePopup();
    if(!edge) return;
    const fEl=document.getElementById('fc-node-'+edge.from), tEl=document.getElementById('fc-node-'+edge.to);
    if(!fEl||!tEl) return;
    const mx=(parseFloat(fEl.style.left)+fEl.offsetWidth/2+parseFloat(tEl.style.left)+tEl.offsetWidth/2)/2;
    const my=(parseFloat(fEl.style.top)+fEl.offsetHeight+parseFloat(tEl.style.top))/2;
    _startLabel(_edgePopupId||edge.id, mx, my);
  }
  function _edgePopupDelete(){ const id=_edgePopupId; _closeEdgePopup(); _deleteEdge(id); }

  // ── Label editor ──────────────────────────────────────────────
  function _startLabel(edgeId,cx,cy){
    const edge=_edges.find(e=>e.id===edgeId); if(!edge) return;
    _editingEdgeId=edgeId;
    const ed=_el('label-editor'), inp=_el('label-input');
    ed.style.left=(cx-52)+'px'; ed.style.top=(cy-14)+'px'; ed.style.display='block';
    inp.value=(edge.label&&edge.label!=='条件を入力…')?edge.label:'';
    inp.focus(); inp.select();
  }
  function _finishLabel(){
    if(!_editingEdgeId) return;
    const edge=_edges.find(e=>e.id===_editingEdgeId);
    if(edge){ edge.label=_el('label-input').value.trim()||'条件を入力…'; _renderEdges(); _triggerAutoSave(); }
    _el('label-editor').style.display='none';
    _editingEdgeId=null;
  }

  // ── Canvas events ─────────────────────────────────────────────
  function _onWrapDown(e){
    if(e.target.closest('.fc-node')) return;
    _hideCtx();
    if(_placing){ _doPlace(e); return; }
    if(_connecting){ _cancelConnect(); return; }
    _panning=true; _panSt={x:e.clientX-_panX,y:e.clientY-_panY};
    _el('wrap').style.cursor='grabbing';
  }
  function _onWrapTouch(e){
    if(e.target.closest('.fc-node')) return;
    e.preventDefault();
    if(_placing){ _doPlaceTouch(e); return; }
    if(_connecting){ _cancelConnect(); return; }
    if(e.touches.length===2 && !_dragNode){
      const t0=e.touches[0], t1=e.touches[1];
      _pinchDist=Math.hypot(t1.clientX-t0.clientX, t1.clientY-t0.clientY);
      _panning=false; return;
    }
    const t=e.touches[0];
    _pinchDist=0; _panning=true; _panSt={x:t.clientX-_panX,y:t.clientY-_panY};
  }

  function _applyMove(clientX,clientY){
    if(_resizeNode){
      const dw=(clientX-_resizeNode.startX)/_zoom;
      const newW=Math.max(200,_resizeNode.startW+dw);
      _resizeNode.el.style.width=newW+'px';
      _resizeNode.nd.w=newW;
      _renderEdges(); return;
    }
    if(_connecting){
      const wr=_el('wrap').getBoundingClientRect();
      const mx=(clientX-wr.left-_panX)/_zoom, my=(clientY-wr.top-_panY)/_zoom;
      const cy2=(_connecting.fromY+my)/2;
      _el('connect-line').setAttribute('d',
        `M${_connecting.fromX},${_connecting.fromY} C${_connecting.fromX},${cy2} ${mx},${cy2} ${mx},${my}`);
      return;
    }
    if(_dragNode){
      const wr=_el('wrap').getBoundingClientRect();
      const x=(clientX-wr.left-_panX)/_zoom-_dragOff.x, y=(clientY-wr.top-_panY)/_zoom-_dragOff.y;
      const el=document.getElementById('fc-node-'+_dragNode.id);
      if(el){ el.style.left=x+'px'; el.style.top=y+'px'; }
      _dragNode.x=x; _dragNode.y=y; _renderEdges(); return;
    }
    if(_panning){
      _panX=clientX-_panSt.x; _panY=clientY-_panSt.y;
      _applyTransform();
    }
  }

  function _applyRelease(clientX,clientY,isTouch){
    if(_resizeNode){ _resizeNode=null; return; }
    if(_connecting){
      const target=document.elementFromPoint(clientX,clientY)?.closest('.fc-node.connect-target');
      if(target){
        const toId=target.id.replace('fc-node-','');
        if(toId!==_connecting.fromId) _createEdge(_connecting.fromId,toId);
        _cancelConnect();
      }
      if(_dragNode) _dragNode=null;
      return;
    }
    if(_dragNode){ const el=document.getElementById('fc-node-'+_dragNode.id); if(el) el.style.zIndex=''; _dragNode=null; _triggerAutoSave(); }
    _panning=false;
    _el('wrap').style.cursor=_placing?'crosshair':'default';
  }

  function _createEdge(fromId,toId){
    const ne={id:'e'+(++_ec),from:fromId,to:toId,label:'条件を入力…'};
    _edges.push(ne); _renderEdges(); _triggerAutoSave();
    const fEl=document.getElementById('fc-node-'+fromId);
    const tEl=document.getElementById('fc-node-'+toId);
    if(fEl&&tEl){
      const mx=(parseFloat(fEl.style.left)+fEl.offsetWidth/2+parseFloat(tEl.style.left)+tEl.offsetWidth/2)/2;
      const my=(parseFloat(fEl.style.top)+fEl.offsetHeight+parseFloat(tEl.style.top))/2;
      setTimeout(()=>_startLabel(ne.id,mx,my),60);
    }
  }

  function _showConnectBanner(srcName){
    _el('connect-banner-src').textContent=srcName;
    _el('connect-banner').classList.add('visible');
    _el('hint').classList.add('hidden');
  }
  function _cancelConnect(){
    _el('connect-line').style.display='none';
    _el('connect-line').setAttribute('d','');
    _el('canvas').querySelectorAll('.connect-target,.connect-src,.connect-hover').forEach(n=>{
      n.classList.remove('connect-target','connect-src','connect-hover');
    });
    _el('overlay').querySelectorAll('.node-port.active').forEach(p=>p.classList.remove('active'));
    _connecting=null;
    _el('connect-banner').classList.remove('visible');
    _el('hint').classList.remove('hidden');
  }

  // ── Placing ───────────────────────────────────────────────────
  function _showTypePicker(e){
    const p=_el('type-picker');
    if(p.style.display==='block'){ _hidePicker(); return; }
    const r=_el('add-btn').getBoundingClientRect();
    p.style.display='block';
    requestAnimationFrame(()=>{
      const pr=p.getBoundingClientRect();
      const z=parseFloat(document.body.style.zoom)||1;
      let left=r.left, top=r.bottom+4;
      if(left+pr.width  > window.innerWidth -8) left=window.innerWidth -pr.width -8;
      if(top +pr.height > window.innerHeight-8) top =r.top-pr.height-4;
      p.style.left=Math.max(8,left)/z+'px';
      p.style.top =Math.max(8,top )/z+'px';
    });
  }
  function _hidePicker(){ _el('type-picker').style.display='none'; }
  const _typeLabel = { text:'💬 テキスト', video:'▶ 動画', image:'🖼 画像' };
  function _startPlace(type){
    _hidePicker(); _pendingContent=null;
    if(type==='text'){ _enterPlacingMode('text'); }
    else if(type==='video'){ _pendingContent={type:'video',videoId:'',platform:'youtube',title:'',channel:''}; _enterPlacingMode('video'); }
    else if(type==='image'){ _onImgInsert=()=>_enterPlacingMode('image'); _openFcImgPicker(); }
  }
  function _enterPlacingMode(type){
    _placing=true; _addBtnCancelling=true; _el('wrap').classList.add('placing');
    const btn=_el('add-btn');
    btn.classList.add('placing'); btn.textContent='✕ キャンセル';
    document.getElementById('fc-placing-badge')?.remove();
    const badge = document.createElement('span');
    badge.id = 'fc-placing-badge';
    badge.className = 'fc-placing-badge';
    badge.innerHTML = `<span class="fc-placing-dot"></span>${_typeLabel[type]||''}`;
    btn.insertAdjacentElement('afterend', badge);
    _el('hint').textContent='キャンバスをクリックしてノードを配置  /  Esc でキャンセル';
    _el('hint').classList.remove('hidden');
  }
  function _cancelPlace(){
    _placing=false; _addBtnCancelling=false; _pendingContent=null; _el('wrap').classList.remove('placing');
    const btn=_el('add-btn');
    btn.classList.remove('placing'); btn.textContent='＋ ノード追加 ▾';
    document.getElementById('fc-placing-badge')?.remove();
    _el('hint').textContent='ノードをドラッグして移動 / 下の ＋ をクリックまたはドラッグで接続';
    _el('hint').classList.remove('hidden');
  }
  function _doPlace(e){ _placeAt(e.clientX,e.clientY); }
  function _doPlaceTouch(e){ const t=e.touches[0]; _placeAt(t.clientX,t.clientY); }
  function _placeAt(clientX,clientY){
    const wr=_el('wrap').getBoundingClientRect();
    const x=((clientX-wr.left-_panX)/_zoom-75)|0, y=((clientY-wr.top-_panY)/_zoom-20)|0;
    const nd={id:'n'+(++_nc),x,y,name:'新しい技'};
    if(_pendingContent){
      const{_libBookmarks,...rest}=_pendingContent;
      nd.content=rest;
      if(_libBookmarks?.length) _abState[nd.id]={a:null,b:null,looping:false,activeTab:'a',bookmarks:_libBookmarks,abOpen:false};
    }
    _nodes.push(nd); _cancelPlace(); _renderAll(); _triggerAutoSave();
    setTimeout(()=>{ const nm=document.getElementById('fc-nm-'+nd.id); if(nm){ nm.contentEditable='true'; nm.classList.add('editing'); nm.focus(); _selAll(nm); }},60);
  }

  // ── Context menu ──────────────────────────────────────────────
  function _showCtx(nodeId,x,y){
    _ctxNodeId=nodeId;
    const nd=_findN(nodeId), has=!!(nd?.content);
    ['ctx-vid','ctx-img','ctx-txt'].forEach(id=>_el(id).style.display=has?'none':'');
    _el('ctx-chg').style.display=has?'':'none';
    _el('ctx-vp').style.display=(has&&nd.content?.type==='video'&&nd.content?.videoId)?'':'none';
    const m=_el('ctx-menu'); m.style.display='block';
    // ビューポートからはみ出さないよう調整
    const mw=m.offsetWidth||180, mh=m.offsetHeight||160;
    const vw=window.innerWidth, vh=window.innerHeight;
    m.style.left=Math.max(4,Math.min(x,vw-mw-4))+'px';
    m.style.top=Math.max(4,Math.min(y,vh-mh-4))+'px';
  }
  function _hideCtx(){ _el('ctx-menu').style.display='none'; }
  function _ctxAct(action){
    _hideCtx();
    const nd=_nodes.find(n=>n.id===_ctxNodeId); if(!nd) return;
    if(action==='del'){ _nodes=_nodes.filter(n=>n.id!==nd.id); _edges=_edges.filter(e=>e.from!==nd.id&&e.to!==nd.id); _renderAll(); _triggerAutoSave(); return; }
    if(action==='vid'||action==='chg'){ _onVidInsert=null; if(window._fcLibPick) window._fcLibPick(nd.id); else _openFcVidPicker(); }
    else if(action==='img'){ _onImgInsert=null; _openFcImgPicker(); }
    else if(action==='txt'){ nd.content={type:'text',text:''}; _renderAll(); setTimeout(()=>{ const ta=document.getElementById('fc-ta-'+nd.id); if(ta){ ta.contentEditable='true'; ta.classList.add('editing'); ta.focus(); }},50); }
    else if(action==='vp'){ if(nd.content?.videoId){
      const v=_findLibVid(nd.content.videoId);
      const mapVids=_nodes.filter(n=>n.content?.type==='video'&&n.content?.videoId)
        .map(n=>{ const lv=_findLibVid(n.content.videoId); return lv||(window.videos||[]).find(x=>x.id===n.content.videoId); })
        .filter(Boolean);
      window._noteVidList=mapVids.length>1?mapVids:null;
      window.openVPanel?.(v?.id||nd.content.videoId);
    } }
  }

  // ── Video picker ───────────────────────────────────────────────
  function _openFcVidPicker(){
    window._notesFcVideoCallback = function(vidData) {
      window.uniClose?.();
      const ytId = vidData.ytId || (vidData.platform==='youtube' ? vidData.videoId : null) || vidData.videoId || vidData.id;
      _applyVideo(ytId, vidData);
    };
    window.uniOpenForNote?.('__fc__');
  }
  window._fcShowAddSheet = function(nid) {
    document.getElementById('fc-add-sheet')?.remove();
    const overlay = document.createElement('div');
    overlay.id = 'fc-add-sheet';
    overlay.className = 'n-sheet-overlay vis';
    overlay.innerHTML = `<div class="n-sheet n-sheet-sm" onclick="event.stopPropagation()">
      <div class="n-sheet-hdr"><span class="n-sheet-title">＋ 動画を追加</span></div>
      <div class="n-sheet-body">
        <label class="n-sheet-lbl">追加方法を選択</label>
        <div class="n-src-list">
          <button class="n-src-btn" onclick="window._fcSheetToUrl('${nid}')">
            <span class="n-src-icon">🔗</span>
            <div class="n-src-info"><div class="n-src-ttl">URLで追加</div><div class="n-src-sub">YouTube・URL直接入力</div></div>
            <span class="n-src-arr">›</span>
          </button>
          <button class="n-src-btn" onclick="window._fcAddSheetClose();window._fcLibPick('${nid}')">
            <span class="n-src-icon">🔍</span>
            <div class="n-src-info"><div class="n-src-ttl">ライブラリから選ぶ</div><div class="n-src-sub">フィルターで絞り込んで選択</div></div>
            <span class="n-src-arr">›</span>
          </button>
        </div>
      </div>
      <div class="n-sheet-btns">
        <button class="n-btn n-btn-ghost" onclick="window._fcAddSheetClose()">キャンセル</button>
      </div>
    </div>`;
    overlay.addEventListener('click', e => { if (e.target === overlay) window._fcAddSheetClose(); });
    document.body.appendChild(overlay);
  };

  window._fcSheetToUrl = function(nid) {
    const overlay = document.getElementById('fc-add-sheet'); if(!overlay) return;
    overlay.innerHTML = `<div class="n-sheet n-sheet-sm" onclick="event.stopPropagation()">
      <div class="n-sheet-hdr">
        <button class="n-sheet-back" onclick="window._fcShowAddSheet('${nid}')">‹</button>
        <span class="n-sheet-title">🔗 URLで追加</span>
      </div>
      <div class="n-sheet-body">
        <label class="n-sheet-lbl">YouTube URL</label>
        <input id="fc-sheet-url-in" class="n-sheet-input" type="text"
               placeholder="https://www.youtube.com/watch?v=..."
               onkeydown="if(event.key==='Enter') window._fcUrlOk('${nid}')">
      </div>
      <div class="n-sheet-btns">
        <button class="n-btn n-btn-ghost" onclick="window._fcShowAddSheet('${nid}')">戻る</button>
        <button class="n-btn n-btn-primary" onclick="window._fcUrlOk('${nid}')">追加する</button>
      </div>
    </div>`;
    overlay.querySelector('.n-sheet-overlay') && null;
    setTimeout(() => document.getElementById('fc-sheet-url-in')?.focus(), 80);
  };

  window._fcAddSheetClose = function() {
    const el = document.getElementById('fc-add-sheet');
    if (el) el.remove();
  };

  window._fcUrlOk = function(nid){
    const inp = document.getElementById('fc-sheet-url-in'); if(!inp) return;
    const ytId = _extractVid(inp.value.trim());
    if(!ytId){ inp.style.outline='2px solid red'; setTimeout(()=>inp.style.outline='',1500); return; }
    const nd = _findN(nid); if(!nd) return;
    window._fcAddSheetClose();
    nd.content = {type:'video', videoId:ytId, platform:'youtube', title:'', channel:''};
    if(!_abState[nd.id]) _abState[nd.id]={a:null,b:null,looping:false,activeTab:'a',bookmarks:[],abOpen:false};
    _reRenderVideoNode(nid);
  };
  window._fcLibPick = function(nid){
    _ctxNodeId = nid;
    window._notesFcVideoCallback = function(vidData) {
      window.uniClose?.();
      const ytId = vidData.ytId || (vidData.platform==='youtube' ? vidData.videoId : null) || vidData.videoId || vidData.id;
      _applyVideo(ytId, vidData);
    };
    window.uniOpenForNote?.('__fc__');
  };
  function _applyVideo(vid, vidData){
    const rawBms = vidData?.bookmarks || [];
    const mappedBms = _mapLibBms(rawBms);
    const platform = vidData?.platform || 'youtube';
    const storeId = platform==='youtube' ? (vidData?.ytId || vid) : (vidData?.videoId || vid);
    const content = {type:'video', videoId:storeId, platform,
      ytId: vidData?.ytId||undefined, vmHash: vidData?.vmHash||undefined,
      title: vidData?.title||'', channel: vidData?.channel||''};
    if(_onVidInsert){
      _pendingContent = content;
      if(mappedBms.length) _pendingContent._libBookmarks = mappedBms;
      _onVidInsert(); _onVidInsert=null;
    } else {
      const nd=_nodes.find(n=>n.id===_ctxNodeId); if(!nd) return;
      nd.content=content;
      if(!_abState[nd.id]) _abState[nd.id]={a:null,b:null,looping:false,activeTab:'a',bookmarks:[],abOpen:false};
      if(mappedBms.length) _abState[nd.id].bookmarks=mappedBms;
      _triggerAutoSave();
      _renderAll();
    }
  }

  // ── Image picker — notes-style 2-option sheet ────────────────
  function _openFcImgPicker(){
    _removeFcImgSheet();
    const overlay=document.createElement('div');
    overlay.id='fc-img-sheet';
    overlay.className='n-sheet-overlay';
    overlay.innerHTML=`
      <div class="n-sheet n-sheet-sm" onclick="event.stopPropagation()">
        <div class="n-sheet-hdr"><span class="n-sheet-title">📸 画像を追加</span></div>
        <div class="n-src-list">
          <button class="n-src-btn" id="fc-img-upload-btn">
            <span class="n-src-icon">📷</span>
            <div class="n-src-info"><div class="n-src-ttl">ファイルを選択・貼り付け</div><div class="n-src-sub">ローカルの画像ファイルを選択</div></div>
            <span class="n-src-arr">›</span>
          </button>
          <button class="n-src-btn" id="fc-img-snap-btn">
            <span class="n-src-icon">🎬</span>
            <div class="n-src-info"><div class="n-src-ttl">動画のスナップから選ぶ</div><div class="n-src-sub">VPanelに登録済みの画像をインポート</div></div>
            <span class="n-src-arr">›</span>
          </button>
        </div>
        <div class="n-sheet-btns"><button class="n-btn n-btn-ghost" id="fc-img-cancel-btn">キャンセル</button></div>
        <input type="file" id="fc-img-file" accept="image/*" style="display:none">
      </div>`;
    overlay.addEventListener('click',e=>{ if(e.target===overlay) _removeFcImgSheet(); });
    document.body.appendChild(overlay);
    requestAnimationFrame(()=>overlay.classList.add('vis'));
    overlay.querySelector('#fc-img-upload-btn').addEventListener('click',()=>overlay.querySelector('#fc-img-file').click());
    overlay.querySelector('#fc-img-file').addEventListener('change',e=>{
      const file=e.target.files[0]; if(!file) return;
      const reader=new FileReader();
      reader.onload=async ev=>{ const c=await _compressImg(ev.target.result); _applyImage(c); _removeFcImgSheet(); };
      reader.readAsDataURL(file);
    });
    overlay.querySelector('#fc-img-snap-btn').addEventListener('click',()=>_openFcSnapPicker(overlay));
    overlay.querySelector('#fc-img-cancel-btn').addEventListener('click',_removeFcImgSheet);
  }
  function _removeFcImgSheet(){ document.getElementById('fc-img-sheet')?.remove(); }
  async function _openFcSnapPicker(overlay){
    const getSnap = window._getSnapshot;
    if(!getSnap){ window.toast?.('スナップ機能が利用できません'); return; }
    const videosWithSnaps=(window.videos||[]).filter(v=>v.snapshots?.length);
    if(!videosWithSnaps.length){ window.toast?.('VPanelにスナップショットが登録されている動画がありません'); return; }
    const sheet=overlay.querySelector('.n-sheet'); if(!sheet) return;
    sheet.innerHTML=`
      <div class="n-sheet-hdr">
        <button class="n-sheet-back" id="fc-snap-back">‹</button>
        <span class="n-sheet-title">🎬 スナップを選ぶ</span>
      </div>
      <div class="n-sheet-body" id="fc-snap-body" style="overflow-y:auto;flex:1"></div>
      <div class="n-sheet-btns"><button class="n-btn n-btn-ghost" id="fc-snap-cancel">キャンセル</button></div>`;
    sheet.querySelector('#fc-snap-back').addEventListener('click',()=>{ _removeFcImgSheet(); _openFcImgPicker(); });
    sheet.querySelector('#fc-snap-cancel').addEventListener('click',_removeFcImgSheet);
    const body=sheet.querySelector('#fc-snap-body');
    for(const v of videosWithSnaps){
      const hdr=document.createElement('div'); hdr.className='n-snap-picker-hdr'; hdr.textContent=v.title||v.id; body.appendChild(hdr);
      const grid=document.createElement('div'); grid.className='n-snap-picker-grid'; body.appendChild(grid);
      for(const ref of v.snapshots){
        const card=document.createElement('div'); card.className='n-snap-picker-card'; card.title=ref.memo||'';
        card.onclick=async()=>{ try{ const snap=await getSnap(ref.id); if(snap?.blob){ const r2=new FileReader(); r2.onload=async ev=>{ const c=await _compressImg(ev.target.result); _applyImage(c); _removeFcImgSheet(); }; r2.readAsDataURL(snap.blob); } }catch(e){ window.toast?.('スナップの取得に失敗しました'); } };
        card.innerHTML=`<span style="font-size:18px">📷</span>`; grid.appendChild(card);
        (async()=>{ try{ const snap=await getSnap(ref.id); if(snap?.blob){ const url=URL.createObjectURL(snap.blob); card.innerHTML=`<img src="${url}" style="width:100%;height:100%;object-fit:cover;border-radius:4px">`; } }catch(e){} })();
      }
    }
  }
  function _compressImg(src, maxPx=640, quality=0.60){
    return new Promise(resolve=>{
      const img=new Image();
      img.onload=()=>{
        const scale=Math.min(1, maxPx/Math.max(img.width||1, img.height||1));
        const cv=document.createElement('canvas');
        cv.width=Math.round((img.width||maxPx)*scale);
        cv.height=Math.round((img.height||maxPx)*scale);
        cv.getContext('2d').drawImage(img,0,0,cv.width,cv.height);
        resolve(cv.toDataURL('image/jpeg',quality));
      };
      img.onerror=()=>resolve(src);
      img.src=src;
    });
  }

  function _applyImage(src){
    const content={type:'image',src};
    if(_onImgInsert){ _pendingContent=content; _onImgInsert(); _onImgInsert=null; }
    else{ const nd=_nodes.find(n=>n.id===_ctxNodeId); if(!nd) return; nd.content=content; _renderAll(); }
  }

  // ── AB controls (global callbacks) ───────────────────────────
  window._fcToggleAb  = function(nid){ const st=_getAb(nid); st.abOpen=!st.abOpen; _toggleAbBodyDOM(nid); };
  window._fcSetAbTab  = function(nid,tab){
    const st=_getAb(nid); st.activeTab=tab;
    [document.getElementById('fc-ab-tab-a-'+nid),document.getElementById('fc-ab-tab-b-'+nid)].forEach(b=>b?.classList.remove('on'));
    document.getElementById('fc-ab-tab-'+tab+'-'+nid)?.classList.add('on');
    const sl=document.getElementById('fc-ab-sl-'+nid); if(sl) sl.value=tab==='a'?(st.a||0):(st.b||0);
    _updateAbDisplay(nid);
  };
  window._fcOnSlider  = function(nid,val){
    const t=parseFloat(val), st=_getAb(nid);
    if(st.activeTab==='a') st.a=t; else st.b=t;
    _updateAbDisplay(nid); _updateAbTimeLabels(nid,st);
    _seekTo(nid, t);
  };
  window._fcMicroAdj  = function(nid,secs){
    const st=_getAb(nid); let base;
    if(secs===null){ base=_curTime(nid); }
    else{ const cur=st.activeTab==='a'?(st.a??_curTime(nid)):(st.b??_curTime(nid)); base=Math.max(0,cur+secs); }
    if(st.activeTab==='a') st.a=base; else st.b=base;
    const sl=document.getElementById('fc-ab-sl-'+nid); if(sl) sl.value=base;
    _seekTo(nid, base);
    _updateAbDisplay(nid); _updateAbTimeLabels(nid,st);
  };
  // ── ブックマークUI部分更新（iframeに触れない） ─────────────────
  function _bmItemHTML(nid,bm,i){
    if(_editingBm?.nid===nid && _editingBm?.idx===i) return _bmItemEditHTML(nid,bm,i);
    return `<div class="bm-item">
      <span class="bm-chip" onclick="window._fcSeekBm('${nid}',${i})">${_fmt(bm.a)}${bm.b!=null?' → '+_fmt(bm.b):''}</span>
      <span class="bm-item-label">${_esc(bm.label||'（ラベルなし）')}</span>
      <button class="bm-del-btn" onclick="window._fcDelBm('${nid}',${i})">×</button>
      <button class="bm-edit-btn" onclick="window._fcBmEditOpen('${nid}',${i})">編集</button>
    </div>`;
  }
  function _bmItemEditHTML(nid,bm,i){
    const field=_editingBm?.field||'start';
    const curVal=field==='start'?(bm.a||0):(bm.b??bm.a??0);
    const hasEnd=bm.b!=null;
    const S='flex:1;text-align:center;font-size:11px;font-weight:600;padding:6px 4px;cursor:pointer;border-right:0.5px solid var(--border);background:var(--accent,#2563eb);color:var(--on-accent,#fff)';
    const U='flex:1;text-align:center;font-size:11px;padding:6px 4px;cursor:pointer;border-right:0.5px solid var(--border);color:var(--text2);background:var(--surface2)';
    const E='flex:1;text-align:center;font-size:11px;font-weight:600;padding:6px 4px;cursor:pointer;background:var(--accent,#2563eb);color:var(--on-accent,#fff)';
    const F='flex:1;text-align:center;font-size:11px;padding:6px 4px;cursor:pointer;color:var(--text2);background:var(--surface2)';
    const tabS=field==='start'?S:U; const tabE=field==='end'?E:F;
    const timeDisp=field==='start'?_fmt(bm.a):(hasEnd?_fmt(bm.b):'——');
    const sp=e=>`event.stopPropagation();${e}`;
    const adjBtn=(s)=>`<button onclick="${sp(`window._fcBmEditMicro('${nid}',${i},${s})`)}" style="font-size:9px;padding:2px 5px;border-radius:5px;border:1px solid var(--border);background:var(--surface2);color:var(--text2);cursor:pointer;font-family:inherit">${s>0?'+':''}${s}s</button>`;
    return `<div class="bm-item" style="display:block;padding:8px;background:var(--gold-soft);border-left:3px solid var(--accent,#2563eb);border-radius:4px;margin:2px 0">
      <input id="fc-bm-lbl-${nid}-${i}" type="text" value="${_esc(bm.label||'')}" placeholder="ブックマーク名（空欄でも可）"
        style="width:100%;font-size:11px;padding:4px 8px;border:1.5px solid var(--accent,#2563eb);border-radius:6px;background:var(--surface);color:var(--text);font-family:inherit;outline:none;box-sizing:border-box;margin-bottom:5px"
        onclick="${sp('')}" onmousedown="${sp('')}">
      <input id="fc-bm-note-${nid}-${i}" type="text" value="${_esc(bm.note||'')}" placeholder="コメント（空欄でも可）"
        style="width:100%;font-size:11px;padding:4px 8px;border:1.5px solid var(--border);border-radius:6px;background:var(--surface);color:var(--text);font-family:inherit;outline:none;box-sizing:border-box;margin-bottom:8px"
        onclick="${sp('')}" onmousedown="${sp('')}">
      <div style="border:0.5px solid var(--border);border-radius:8px;overflow:hidden;margin-bottom:6px;background:var(--surface)">
        <div style="display:flex;border-bottom:0.5px solid var(--border)">
          <div onclick="${sp(`window._fcBmEditTab('${nid}',${i},'start')`)}" style="${tabS}">▶ 開始</div>
          <div onclick="${sp(`window._fcBmEditTab('${nid}',${i},'end')`)}" style="${tabE}">■ 終了</div>
        </div>
        <div style="padding:8px 10px">
          <div id="fc-bm-tdisp-${nid}-${i}" style="font-size:20px;font-weight:500;text-align:center;margin:2px 0 6px;font-family:monospace">${timeDisp}</div>
          <input type="range" id="fc-bm-sl-${nid}-${i}" min="0" max="600" value="${curVal}" step="1"
            style="width:100%;margin-bottom:6px;accent-color:var(--accent,#2563eb)"
            oninput="${sp(`window._fcBmEditSlider('${nid}',${i},this.value)`)}"
            onclick="${sp('')}" onmousedown="${sp('')}">
          <div style="display:flex;gap:3px;flex-wrap:wrap;align-items:center">
            <span style="font-size:9px;color:var(--text3);width:100%;margin-bottom:2px">微調整</span>
            ${[-10,-5,-3,-1,1,3,5,10].map(s=>adjBtn(s)).join('')}
            <button onclick="${sp(`window._fcBmEditCurrent('${nid}',${i})`)}" style="font-size:9px;padding:2px 5px;border-radius:5px;border:1px solid var(--border);background:var(--accent,#2563eb);color:var(--on-accent,#fff);cursor:pointer;font-family:inherit">現在地</button>
          </div>
        </div>
      </div>
      <div style="display:flex;justify-content:space-between;align-items:center;padding-top:4px">
        <div style="display:flex;gap:5px">
          <button onclick="${sp(`window._fcBmEditReset('${nid}',${i})`)}" style="font-size:10px;padding:3px 8px;border-radius:5px;border:1px solid var(--border);background:var(--surface2);color:var(--text2);cursor:pointer;font-family:inherit">↺ リセット</button>
          <button onclick="${sp(`window._fcDelBm('${nid}',${i})`)}" style="font-size:10px;padding:3px 8px;border-radius:5px;border:1px solid var(--border);background:var(--surface2);color:var(--danger,#c0392b);cursor:pointer;font-family:inherit">🗑 削除</button>
        </div>
        <div style="display:flex;gap:5px">
          <button onclick="${sp(`window._fcBmEditClose('${nid}')`)}" style="font-size:10px;padding:3px 8px;border-radius:5px;border:1px solid var(--border);background:var(--surface2);color:var(--text2);cursor:pointer;font-family:inherit">閉じる</button>
          <button onclick="${sp(`window._fcBmEditSave('${nid}',${i})`)}" style="font-size:10px;padding:3px 8px;border-radius:5px;border:1px solid var(--text);background:var(--text);color:var(--bg);cursor:pointer;font-family:inherit;font-weight:600">✔ 保存</button>
        </div>
      </div>
    </div>`;
  }
  function _refreshBmUI(nid){
    const st=_getAb(nid);
    // リスト再描画
    const list=document.getElementById('fc-bm-list-'+nid);
    if(list){
      list.innerHTML=st.bookmarks.length
        ?st.bookmarks.map((bm,i)=>_bmItemHTML(nid,bm,i)).join('')
        :`<div class="bm-empty">ブックマークなし</div>`;
    }
    // カウンタ更新
    const lbl=document.querySelector(`#fc-node-${nid} .bm-hdr-label`);
    if(lbl) lbl.textContent=`📌 ブックマーク${st.bookmarks.length?' ('+st.bookmarks.length+')':''}`;
  }
  function _toggleBmListDOM(nid){
    const st=_getAb(nid);
    const section=document.querySelector(`#fc-node-${nid} .bm-section`); if(!section) return;
    const toggle=section.querySelector('.bm-toggle'); if(toggle) toggle.textContent=st.bmOpen===true?'∧':'∨';
    let list=document.getElementById('fc-bm-list-'+nid);
    if(st.bmOpen===true){
      if(!list){ list=document.createElement('div'); list.className='bm-list'; list.id='fc-bm-list-'+nid; section.appendChild(list); }
      _refreshBmUI(nid);
    } else {
      if(list) list.remove();
    }
  }
  function _toggleAbBodyDOM(nid){
    const st=_getAb(nid);
    const abSection=document.querySelector(`#fc-node-${nid} .ab-section`); if(!abSection) return;
    const toggle=abSection.querySelector('.ab-toggle'); if(toggle) toggle.textContent=st.abOpen?'∧':'∨';
    const body=abSection.querySelector('.ab-body');
    if(st.abOpen){
      if(!body){ const nd=_findN(nid); abSection.insertAdjacentHTML('beforeend', _abBodyHTML(nd,st)); }
    } else {
      if(body) body.remove();
    }
  }

  window._fcClearAb   = function(nid){ const st=_getAb(nid); st.a=null; st.b=null; st.looping=false; _reRenderVideoNode(nid); _triggerAutoSave(); };
  window._fcSaveAbBm  = function(nid){
    const st=_getAb(nid);
    if(st.a==null||st.b==null){ window.toast?.('開始と終了を両方設定してください'); return; }
    st.bookmarks.push({label:'',a:st.a,b:st.b});
    _syncBmsToLib(nid); _triggerAutoSave();
    _refreshBmUI(nid);
    _focusLastBmLabel(nid);
  };
  window._fcSeekBm    = function(nid,idx){
    const st=_getAb(nid); const bm=st.bookmarks[idx]; if(!bm) return;
    _seekTo(nid, bm.a);
    if(bm.b!=null){ st.a=bm.a; st.b=bm.b; st.looping=true; }
  };
  window._fcAddBmNow  = function(nid){
    const t=_curTime(nid);
    _getAb(nid).bookmarks.push({label:'',a:t});
    _syncBmsToLib(nid); _triggerAutoSave();
    _refreshBmUI(nid);
    _focusLastBmLabel(nid);
  };
  window._fcBmEditOpen = function(nid,idx){
    const st=_getAb(nid); const bm=st.bookmarks[idx]; if(!bm) return;
    _editingBm={nid, idx, field:'start', origA:bm.a, origB:bm.b};
    _refreshBmUI(nid);
    setTimeout(()=>{
      const sl=document.getElementById('fc-bm-sl-'+nid+'-'+idx); if(!sl) return;
      if(_ytPlayers[nid]?.getDuration){ const d=_ytPlayers[nid].getDuration(); if(d>0) sl.max=Math.ceil(d); }
      else if(_gdVideoEls[nid]){ const d=_gdVideoEls[nid].duration; if(d>0) sl.max=Math.ceil(d); }
      else if(_vmPlayers[nid]) _vmPlayers[nid].getDuration().then(d=>{ if(sl&&d>0) sl.max=Math.ceil(d); }).catch(()=>{});
      const lbl=document.getElementById('fc-bm-lbl-'+nid+'-'+idx); if(lbl){ lbl.focus(); lbl.select(); }
    },50);
  };
  window._fcBmEditClose = function(nid){
    _editingBm=null; _refreshBmUI(nid);
  };
  window._fcBmEditSave = function(nid,idx){
    const st=_getAb(nid); const bm=st.bookmarks[idx]; if(!bm) return;
    const lbl=document.getElementById('fc-bm-lbl-'+nid+'-'+idx);
    const note=document.getElementById('fc-bm-note-'+nid+'-'+idx);
    if(lbl) bm.label=lbl.value.trim();
    if(note) bm.note=note.value.trim();
    _editingBm=null; _syncBmsToLib(nid); _refreshBmUI(nid);
    _triggerAutoSave();
  };
  window._fcBmEditTab = function(nid,idx,field){
    if(!_editingBm) return;
    const st=_getAb(nid); const bm=st.bookmarks[idx]; if(!bm) return;
    if(field==='end' && bm.b==null) bm.b=bm.a;
    _editingBm.field=field; _refreshBmUI(nid);
    setTimeout(()=>{
      const sl=document.getElementById('fc-bm-sl-'+nid+'-'+idx); if(!sl) return;
      sl.value=field==='start'?(bm.a||0):(bm.b??0);
    },30);
  };
  window._fcBmEditSlider = function(nid,idx,val){
    const t=parseFloat(val); const st=_getAb(nid); const bm=st.bookmarks[idx]; if(!bm) return;
    const field=_editingBm?.field||'start';
    if(field==='start') bm.a=t; else bm.b=t;
    const disp=document.getElementById('fc-bm-tdisp-'+nid+'-'+idx); if(disp) disp.textContent=_fmt(t);
    _seekTo(nid, t);
  };
  window._fcBmEditMicro = function(nid,idx,secs){
    const st=_getAb(nid); const bm=st.bookmarks[idx]; if(!bm) return;
    const field=_editingBm?.field||'start';
    const cur=field==='start'?(bm.a||0):(bm.b??bm.a??0);
    const t=Math.max(0,cur+secs);
    if(field==='start') bm.a=t; else bm.b=t;
    _seekTo(nid,t); _refreshBmUI(nid);
  };
  window._fcBmEditCurrent = function(nid,idx){
    const t=_curTime(nid); const st=_getAb(nid); const bm=st.bookmarks[idx]; if(!bm) return;
    const field=_editingBm?.field||'start';
    if(field==='start') bm.a=t; else bm.b=t;
    _seekTo(nid,t); _refreshBmUI(nid);
  };
  window._fcBmEditReset = function(nid,idx){
    if(!_editingBm) return;
    const st=_getAb(nid); const bm=st.bookmarks[idx]; if(!bm) return;
    bm.a=_editingBm.origA; bm.b=_editingBm.origB; _refreshBmUI(nid);
  };
  function _focusLastBmLabel(nid){
    setTimeout(()=>{
      const items=document.querySelectorAll(`#fc-bm-list-${nid} .bm-item`);
      const last=items[items.length-1]?.querySelector('.bm-item-label'); if(!last) return;
      last.contentEditable='true'; last.classList.add('editing'); last.focus(); _selAll(last);
      last.addEventListener('blur',()=>{ last.contentEditable='false'; last.classList.remove('editing'); const bms=_getAb(nid).bookmarks; const bm=bms[bms.length-1]; if(bm){ bm.label=last.textContent.trim(); _syncBmsToLib(nid); } },{once:true});
      last.addEventListener('keydown',e=>{ if(e.key==='Enter'||e.key==='Escape'){e.preventDefault();last.blur();} },{once:true});
    },60);
  }
  window._fcVpShow = function(nid){
    const nd=_findN(nid); if(!nd?.content?.videoId) return;
    const v=_findLibVid(nd.content.videoId);
    window.openVPanel?.(v?.id||nd.content.videoId);
  };
  window._fcVpJump = function(nid){
    const nd=_findN(nid); if(!nd?.content?.videoId) return;
    _closeEditor();
    const v=_findLibVid(nd.content.videoId);
    window.openVPanel?.(v?.id||nd.content.videoId);
  };
  window._fcToggleVidPanel = function(nid){
    const body=document.getElementById('fc-vid-body-'+nid);
    const nodeEl=document.getElementById('fc-node-'+nid);
    const hdr=nodeEl?.querySelector('.fc-vid-hdr');
    if(!body) return;
    const opening=body.style.display==='none';
    body.style.display=opening?'':'none';
    if(hdr) hdr.classList.toggle('acc-open',opening);
    if(opening){
      setTimeout(()=>_initVidNode(nid),50);
    } else {
      const yt=_ytPlayers[nid]; if(yt?.pauseVideo) try{yt.pauseVideo();}catch(e){}
      const gd=_gdVideoEls[nid]; if(gd) gd.pause();
    }
    const st=_getAb(nid); st.vidOpen=opening;
    _triggerAutoSave();
  };
  window._fcToggleBm = function(nid){
    const st=_getAb(nid); st.bmOpen=!(st.bmOpen===true); _toggleBmListDOM(nid);
  };
  window._fcAddBmManual = function(nid){
    _getAb(nid).bookmarks.push({label:'',a:0});
    _syncBmsToLib(nid);
    _refreshBmUI(nid);
    _focusLastBmLabel(nid);
  };
  window._fcDelBm = function(nid,idx){
    _getAb(nid).bookmarks.splice(idx,1);
    _editingBm=null;
    _syncBmsToLib(nid);
    _refreshBmUI(nid);
    _triggerAutoSave();
  };
  function _syncBmsToLib(nid){
    const nd=_findN(nid); if(!nd?.content?.videoId) return;
    const v=(window.videos||[]).find(v=>v.id===nd.content.videoId||v.ytId===nd.content.videoId);
    if(!v) return;
    const bms=_getAb(nid).bookmarks;
    // Save in VPanel format: {time, endTime, label, note}
    // 4項目だけで書き直すと星（star）・自動チャプターの印（auto）が消えるので、同じブックマークのものを引き継ぐ（v52.981）
    const fresh=bms.map(b=>{ const o={time:b.a??0, label:b.label||'', note:b.note||''}; if(b.b!=null) o.endTime=b.b; return o; });
    v.bookmarks=window.wkBmKeepExtra ? window.wkBmKeepExtra(v.bookmarks, fresh) : fresh;
    window.debounceSave?.();
  }

  function _updateAbDisplay(nid){ const st=_getAb(nid); const d=document.getElementById('fc-ab-disp-'+nid); if(d) d.textContent=_fmt(st.activeTab==='a'?st.a:st.b); }
  function _updateAbTimeLabels(nid,st){ const ea=document.getElementById('fc-ab-a-'+nid),eb=document.getElementById('fc-ab-b-'+nid); if(ea) ea.textContent=_fmt(st.a); if(eb) eb.textContent=_fmt(st.b); }
  function _reRenderVideoNode(nid){
    const nd=_findN(nid); if(!nd||nd.content?.type!=='video') return;
    const el=document.getElementById('fc-node-'+nd.id); if(!el) return;
    if(nd.w) el.style.width=nd.w+'px';
    if(_vmPlayers[nid]){ try{ _vmPlayers[nid].destroy(); }catch(e){} delete _vmPlayers[nid]; delete _vmCurTimes[nid]; }
    if(_gdVideoEls[nid]){ try{ _gdVideoEls[nid].pause(); }catch(e){} delete _gdVideoEls[nid]; }
    const savedPlayer=_ytPlayers[nid];
    el.innerHTML=_nodeHTML(nd); _wireNode(el,nd);
    const wrap=el.querySelector('.node-yt-div');
    if(savedPlayer&&wrap){
      wrap.innerHTML='';
      const ifr=savedPlayer.getIframe();
      if(ifr) wrap.appendChild(ifr);
      _ytPlayers[nid]=savedPlayer; _startNodeTimer(nid);
    } else if(nd.content.videoId && _getAb(nid).vidOpen===true) setTimeout(()=>_initVidNode(nid),100);
    _renderEdges();
  }

  // ── マインドマップ（js/mindmap.js）に動画ノードの部品を貸す窓口（v53.093）──────────
  // サムネ・タイトル・▶ でその場に開く再生・ループ・ブックマーク・📝 メモを、このファイルの関数のまま使う。
  // マインドマップを開いている間は、このファイルの _nodes / _abState をマインドマップの配列に向ける（自由配置のマップとは同時に開かない）。
  // 変更はマインドマップの保存（onChange）に乗る。自由配置のマップのエディタの動きは変えない。
  function _dropPlayer(nid){
    if(_ytTimers[nid]){ clearInterval(_ytTimers[nid]); delete _ytTimers[nid]; }
    if(_ytPlayers[nid]){ try{ _ytPlayers[nid].destroy(); }catch(e){} delete _ytPlayers[nid]; }
    if(_vmPlayers[nid]){ try{ _vmPlayers[nid].destroy(); }catch(e){} delete _vmPlayers[nid]; delete _vmCurTimes[nid]; }
    if(_gdVideoEls[nid]){ try{ _gdVideoEls[nid].pause(); }catch(e){} delete _gdVideoEls[nid]; }
  }
  window._fcVidKit = {
    // extra(id): 保存しない仮のノード（マインドマップの一覧のプレビュー）を返す。_nodes には入れない（v53.168）
    bind(nodes, abState, onChange, extra){
      _ensureOverlay(); if(!_wired){ _wireGlobal(); _wired=true; }
      _nodes=nodes; _edges=[]; _abState=abState; _onSave=()=>onChange(); _extraN=(typeof extra==='function')?extra:null;
    },
    html(nd){ return _nodeHTML(nd); },
    wire(el, nd){ _wireNode(el, nd); if(nd.content?.videoId && _getAb(nd.id).vidOpen===true) setTimeout(()=>_initVidNode(nd.id),100); },
    drop: _dropPlayer,
    // マインドマップの再生の段が、ループとブックマークを自分で描くための窓口（v53.151）。今の位置を読む・その位置へ飛ぶだけ
    time: _curTime,
    seek: _seekTo,
    // 既存のマップと同じ画像の選び方（ファイル・貼り付け／動画のスナップショット）。選んだ画像 {type:'image', src} を cb に渡す（v53.094）
    pickImage(cb){
      _onImgInsert=()=>{ const c=_pendingContent; _pendingContent=null; if(c) cb(c); };
      _openFcImgPicker();
    },
    unbind(){
      // 待っている保存（ループ・ブックマークの変更）は捨てずにマインドマップへ知らせてから外す
      if(_autoSaveTimer){ clearTimeout(_autoSaveTimer); _autoSaveTimer=null; if(_onSave) _onSave(); }
      Object.keys({..._ytPlayers,..._ytTimers,..._vmPlayers,..._gdVideoEls}).forEach(_dropPlayer);
      _nodes=[]; _edges=[]; _abState={}; _onSave=null; _extraN=null; _editingBm=null; _onImgInsert=null; _pendingContent=null;
    }
  };

  // ── Helpers ───────────────────────────────────────────────────
  function _fmt(t){ if(t==null) return'--:--'; t=Math.max(0,t); return Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0'); }
  function _extractVid(url){ if(!url) return null; const m=url.match(/(?:v=|youtu\.be\/|embed\/)([A-Za-z0-9_-]{11})/); if(m) return m[1]; if(/^[A-Za-z0-9_-]{11}$/.test(url)) return url; return null; }
  function _esc(s){ return(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
  function _escNl(s){ return _esc(s).replace(/\n/g,'<br>'); }
  function _selAll(el){ const r=document.createRange(); r.selectNodeContents(el); const s=window.getSelection(); s.removeAllRanges(); s.addRange(r); }
})();
