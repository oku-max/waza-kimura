// ブックマークの説明に、メモの同じ時刻の内容を映す（試作・v53.104・js/vp-bm-mirror.js）。
// ?bmmirror=1 のタブだけ。読むだけ（メモもブックマークも書かない）。オフ・試作でないタブは今までと同じ。
// 使い方: node tools/bm-mirror-check.mjs   （SHOT=ディレクトリ で画面を撮る）
import http from 'http'; import fs from 'fs'; import path from 'path'; import { execSync } from 'child_process';
const pw = await import(path.join(execSync('npm root -g',{encoding:'utf8'}).trim(),'playwright','index.mjs'));
const ROOT=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..'), PORT=8197;
let html=fs.readFileSync(ROOT+'/index.html','utf8').replace(/<script\b[\s\S]*?<\/script>/g,'');
html=html.replace('</body>',`<script src="js/vp-bm-mirror.js"></script><script type="module">
import * as vp from './js/vpanel.js'; import * as se from './js/snapshot-editor.js';
window.vpSaveMemo=vp.vpSaveMemo; window.initSnapshotSection=se.initSnapshotSection; window.toast=m=>console.log('TOAST',m);
window.__saves=0; window.debounceSave=()=>{window.__saves++}; window.__vp=vp; window.__ready=true;
</script></body>`);
const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png'};
const srv=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/'){r.writeHead(200,{'Content-Type':'text/html'});return r.end(html)}
 const f=path.join(ROOT,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end('')}r.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'});r.end(fs.readFileSync(f))});
await new Promise(r=>srv.listen(PORT,r));
const exe=process.env.PLAYWRIGHT_CHROMIUM||'/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const b=await pw.chromium.launch(fs.existsSync(exe)?{executablePath:exe}:{});
const PX='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const MEMO=`<div class="memo-sum-t">✂️ 要約 0:04–1:42</div><div class="memo-sum-ov">全体の要約の文。</div>`
 +`<div class="memo-sum-ch">1 ガードパスの共通概念 <a class="ts-link" contenteditable="false" data-sec="4">▶ 0:04</a></div><div class="memo-sum-pt">共通原則の要点。</div>`
 +`<div class="memo-sum-it"><a class="ts-link" contenteditable="false" data-sec="4">▶ 0:04</a> 普遍的な考え方。</div>`
 +`<div class="memo-sum-ch">2 間合いを保つ姿勢 <a class="ts-link" contenteditable="false" data-sec="39">▶ 0:39</a></div><div class="memo-sum-pt">間合いを詰めさせない要点。</div>`
 +`<div class="memo-sum-it"><a class="ts-link" contenteditable="false" data-sec="39">▶ 0:39</a> <img class="snap-ref" contenteditable="false" data-snap-id="s1" data-sec="39" src="${PX}" style="height:34px;width:56px"> 体を地面につける。</div>`
 +`<div class="memo-sum-it"><a class="ts-link" contenteditable="false" data-sec="47">▶ 0:47</a> 腰を遠ざけて脚を回復。</div>`
 +`<div>時刻の無い自分のメモ</div><div><a class="ts-link" contenteditable="false" data-sec="100">▶ 1:40</a> 手で書いた行</div>`;
const BMS=[{time:0,label:'',note:''},{time:4,label:'ガードパスの共通概念',note:'元の説明A'},{time:39,label:'間合いを保つ姿勢',note:'元の説明B'},{time:54,label:'フレームの重要性',note:'元の説明C'},{time:90,label:'説明なし',note:''}];
async function open(q,w){
  const ctx=await b.newContext({viewport:{width:w||1280,height:860}});
  await ctx.addInitScript(()=>{ try{localStorage.setItem('wk_bmToolsOpen','1');}catch(e){} });   // v53.126 から見出しのボタンは ⚙ の下（開いた状態で始める）
  await ctx.route(new RegExp(`^https?://(?!localhost:${PORT})`),r=>r.abort());
  const page=await ctx.newPage(); page.errs=[];
  page.on('pageerror',e=>page.errs.push(String(e).split('\n')[0]));
  await page.goto(`http://localhost:${PORT}/${q}`); await page.waitForFunction(()=>window.__ready,null,{timeout:15000});
  await page.evaluate(([m,bm])=>{window.__seek=[];window.videos=[{id:'bm1',title:'t',pt:'youtube',ytId:'dQw4w9WgXcQ',memo:m,bookmarks:bm}];
    window.__vp._openPanel('bm1','https://www.youtube.com/embed/x',null,'youtube');},[MEMO,BMS]);
  await page.waitForSelector('#vp-bm-list-bm1',{timeout:8000}); await page.waitForTimeout(700);
  await page.evaluate(()=>{window.vpSeek=(i,s)=>window.__seek.push(s)});
  return page;
}
const st=p=>p.evaluate(()=>{const L=document.getElementById('vp-bm-list-bm1');const row=i=>L.querySelector(`[data-bm-idx="${i}"]`);
  const m=(id=>{window.vpBmToolsToggle(id);const p=document.getElementById('vp-bm-tools-pop');const on=p?.querySelector('[data-k="mir"].on');const any=p?.querySelector('[data-k="mir"]');const r={has:!!any,on:on?.dataset.v==='on',dis:!!any?.disabled};window.vpBmToolsToggle(id);return r;})('bm1');   // v53.127 から「メモを表示」は見出しの ⚙ のメニューの中
  return {btn:m.has,btnHidden:!m.has,on:m.on,
   togs:L.querySelectorAll('.vp-bm-note-tog').length,notes:[0,1,2,3,4].map(i=>[...(row(i)?.querySelectorAll('.vp-bm-note')||[])].map(e=>e.textContent).join(' ').replace(/\s+/g,' ').trim()),
   mir:[0,1,2,3,4].map(i=>!!row(i)?.querySelector('.vp-bm-mir')),own:[0,1,2,3,4].map(i=>row(i)?.querySelector('.vp-bm-note:not(.vp-bm-mir)')?.textContent||''),imgs:L.querySelectorAll('.vp-bm-mir img.snap-ref').length,
   overflow:L.scrollWidth>L.clientWidth+1}});
const C=[]; const ck=(n,ok)=>C.push([n,!!ok]);
const data=p=>p.evaluate(()=>JSON.stringify([window.videos[0].memo,window.videos[0].bookmarks]));

// ① 試作でないタブ: ボタンが無く、今までと同じ
{ const p=await open(''); await p.evaluate(()=>vpBmNoteAll('bm1')); const s=await st(p);
  ck('① ?bmmirror を付けないタブではボタンが無く、説明は今までどおり',!s.btn&&s.notes[1]==='元の説明A'&&s.notes[2]==='元の説明B'&&!s.mir.some(Boolean)&&s.togs===3); await p.context().close(); }
// ①b URL を付けなくても、オーナーでログインしていれば出る
{ const o=await open(''); await o.evaluate(()=>{window.wkIsOwner=()=>true;window._vpRefreshBmList('bm1');});
  const had=await o.evaluate(()=>(id=>{window.vpBmToolsToggle(id);const p=document.getElementById('vp-bm-tools-pop');const on=p?.querySelector('[data-k="mir"].on');const any=p?.querySelector('[data-k="mir"]');const r={has:!!any,on:on?.dataset.v==='on',dis:!!any?.disabled};window.vpBmToolsToggle(id);return r;})('bm1').has);
  // 見出しはパネルを開いたときに作るので、開き直して見る
  await o.evaluate(()=>{window.__vp._openPanel('bm1','https://www.youtube.com/embed/x',null,'youtube')}); await o.waitForTimeout(600);
  const r=await o.evaluate(()=>{const m=(id=>{window.vpBmToolsToggle(id);const p=document.getElementById('vp-bm-tools-pop');const on=p?.querySelector('[data-k="mir"].on');const any=p?.querySelector('[data-k="mir"]');const r={has:!!any,on:on?.dataset.v==='on',dis:!!any?.disabled};window.vpBmToolsToggle(id);return r;})('bm1');return m.has&&!m.dis});
  ck('①b URL 無しでも、オーナーなら ⚙ のメニューに「メモを表示」',r===true); await o.context().close(); }
// ② 試作のタブ
const p=await open('?bmmirror=1'); await p.evaluate(()=>localStorage.removeItem('wk_bmMirror')); 
const d0=await data(p);
let s=await st(p);
ck('② 試作のタブでは見出しに「📝 メモを表示」・最初はオフ',s.btn&&!s.btnHidden&&!s.on);
await p.evaluate(()=>vpBmNoteAll('bm1')); s=await st(p);
ck('② オフのあいだは自分の説明のまま',s.notes[2]==='元の説明B'&&!s.mir.some(Boolean));
await p.evaluate(()=>vpBmNoteAll('bm1'));
await p.evaluate(()=>{window.vpBmToolsToggle('bm1');const p=document.getElementById('vp-bm-tools-pop');const cur=p.querySelector('[data-k="mir"].on')?.dataset.v;p.querySelector(`[data-k="mir"][data-v="${cur==='on'?'off':'on'}"]`).click();window.vpBmToolsToggle('bm1');}); await p.evaluate(()=>vpBmNoteAll('bm1')); s=await st(p);
ck('③ オンにすると、同じ時刻のメモの行がそのブックマークに出る（0:39 と 0:47 は「間合いを保つ姿勢」）',s.on&&s.mir[2]&&/体を地面につける/.test(s.notes[2])&&/腰を遠ざけて/.test(s.notes[2])&&/間合いを詰めさせない要点/.test(s.notes[2]));
ck('③ 自分の説明は消えず、その下にメモが出る',s.own[2]==='元の説明B'&&s.own[1]==='元の説明A'&&s.notes[2].indexOf('元の説明B')===0);
ck('③ 要約の見出し（ブックマーク名）・題・全体の要約・時刻の無い行は出さない',!s.notes.some(t=>/ガードパスの共通概念|✂️|全体の要約|時刻の無い自分のメモ/.test(t)));
ck('③ メモに行の無いブックマークは自分の説明のまま',!s.mir[3]&&s.notes[3]==='元の説明C');
ck('③ 説明の無いブックマークにも、メモの行があれば出る（手で書いた 1:40 の行）',s.mir[4]&&/手で書いた行/.test(s.notes[4]));
ck('③ 写真も出る',s.imgs===1);
await p.click('#vp-bm-list-bm1 [data-bm-idx="2"] .vp-bm-mir a.ts-link[data-sec="47"]');
ck('④ 映した ▶時刻 を押すとその時刻へ飛ぶ',(await p.evaluate(()=>window.__seek)).join()==='47');
// ⑤ メモを直すとブックマーク側も変わる
await p.evaluate(()=>{const e=document.getElementById('vp-memo-bm1');const it=[...e.querySelectorAll('.memo-sum-it')].find(x=>/腰を遠ざけて/.test(x.textContent));it.lastChild.textContent=' 書き直した文。';});
await p.waitForTimeout(1200); if(process.env.DBG)console.log(await p.evaluate(()=>({open:window.openVPanelId,ce:document.getElementById('vp-memo-bm1')?.isContentEditable,memo:document.getElementById('vp-memo-bm1')?.innerHTML.slice(-200),exp:JSON.stringify(window._vpBmExpanded)}))); s=await st(p);
ck('⑤ メモを直すと、ブックマーク側も変わる（コピーではない）',/書き直した文/.test(s.notes[2])&&!/腰を遠ざけて/.test(s.notes[2]));
if(process.env.SHOT){fs.mkdirSync(process.env.SHOT,{recursive:true});await p.screenshot({path:process.env.SHOT+'/mirror-on.png'});}
// ⑥ 編集は自分の説明のまま
await p.evaluate(()=>(window.vpBmToggleEdit||window.__vp.vpBmToggleEdit)('bm1',2)); 
ck('⑥ 「編集」を開くと、欄には自分の説明（メモの中身ではない）',await p.evaluate(()=>document.getElementById('vp-bm-note-bm1-2')?.value==='元の説明B'));
await p.evaluate(()=>(window.vpBmClose||window.__vp.vpBmClose)('bm1',2));
// ⑦ オフで戻る
await p.evaluate(()=>{window.vpBmToolsToggle('bm1');const p=document.getElementById('vp-bm-tools-pop');const cur=p.querySelector('[data-k="mir"].on')?.dataset.v;p.querySelector(`[data-k="mir"][data-v="${cur==='on'?'off':'on'}"]`).click();window.vpBmToolsToggle('bm1');}); s=await st(p);
ck('⑦ オフにすると自分の説明に戻る',!s.on&&s.notes[2]==='元の説明B'&&!s.mir.some(Boolean));
const d1=await p.evaluate(()=>JSON.stringify(window.videos[0].bookmarks));
ck('⑧ ブックマークのデータを1文字も変えない・オンオフで保存を呼ばない',d1===JSON.stringify(BMS)&&JSON.parse(d0)[0]===MEMO);
const errs=[...p.errs]; await p.context().close();
// ⑩ 映せる行が無い動画でもボタンは出る（押せない）・開き直しても試作のまま
{ const q=await open('?bmmirror=1'); await q.evaluate(()=>{window.videos[0].memo='';const e=document.getElementById('vp-memo-bm1');if(e)e.innerHTML='ただのメモ';}); await q.waitForTimeout(300); await q.evaluate(()=>window._vpRefreshBmList('bm1'));
  const r=await q.evaluate(()=>{const m=(id=>{window.vpBmToolsToggle(id);const p=document.getElementById('vp-bm-tools-pop');const on=p?.querySelector('[data-k="mir"].on');const any=p?.querySelector('[data-k="mir"]');const r={has:!!any,on:on?.dataset.v==='on',dis:!!any?.disabled};window.vpBmToolsToggle(id);return r;})('bm1');return {hidden:!m.has,dis:m.dis,vis:m.has,trial:localStorage.getItem('wk_bmmirrorTrial')}});
  ck('⑩ 映せる行が無くても ⚙ のメニューに出る（押せない）・試作の印は端末に残る',r&&!r.hidden&&r.dis&&r.vis&&r.trial==='1'); errs.push(...q.errs); await q.context().close(); }
// ⑨ スマホ幅
{ const m=await open('?bmmirror=1',390); await m.evaluate(()=>localStorage.setItem('wk_bmMirror','{"on":true}')); await m.evaluate(()=>{window._vpRefreshBmList('bm1');vpBmNoteAll('bm1')}); const t=await st(m);
  ck('⑨ 390px でも出て、横にはみ出さない',t.mir[2]&&!t.overflow);
  if(process.env.SHOT)await m.screenshot({path:process.env.SHOT+'/mirror-390.png'}); errs.push(...m.errs); await m.context().close(); }
let f=0; for(const [n,ok] of C){console.log((ok?'✓ ':'✗ ')+n);if(!ok)f++}
if(errs.length)console.log('✗ JSエラー',errs);
await b.close(); srv.close();
if(f||errs.length)process.exit(1);
console.log('\n✓ ブックマークにメモを映す（試作） 通過');process.exit(0);
