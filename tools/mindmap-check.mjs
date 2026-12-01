// ノートのマインドマップ（v53.091・js/mindmap.js・オーナー決定 mock-mindmap.html）。
// 本物の index.html に flowchart.js / mindmap.js を載せ、本物のキー・クリック・ドラッグで踏む。
// 見ること:
//  ① 白紙から Tab / Enter で子・兄弟を作れる。何も打たずに抜けたノードは消える
//  ② 保存される形は今のマップと同じ（nodes / edges / abState）。親子は edges。x, y に並べた位置が入る
//  ③ 受け取った中で木に入らないもの（親が2つの線・端が無い線）と abState・知らない欄を消さずに返す
//  ④ 枝ごと消す → 線も消える → ↶ で全部戻る
//  ⑤ ドラッグで別のノードの下へ付け替え
//  ⑥ 動画を付けても動画のデータ（window.videos）を1文字も変えない。印を押すと動画パネルを開く
//  ⑦ mode の無い今までのマップは今までのエディタで開く。前の版（mode を知らない）で開いても x, y で同じ形に並ぶ
//  ⑧ ノードの文字に data-user-text（英語表示で訳さない）
//  ⑨ スマホ幅・表示の大きさ 1.25 でも、中心のテーマが画面の中に出る・ノードが重ならない
//  ⑩ ノートの3つの入口に「マインドマップ」がある（mode:'mind' で作る）
//  ㉒ ドリルの区間ループは再生を始めると区間の頭から（v53.116）
//  ㉑ 新しいノードは重ならない（v53.116。㉑b マトリックスの格子にも・㉑c ツリー表の線 v53.144・㉑d 自由配置の線の形 v53.146）
//  ⑳ 動画を付ける入口: ライブラリ・カスタムリスト・ドリル・URL（v53.112。v53.114 から既存の窓で選ぶ＝本物の窓は mm-pick-check）
//  ⑲ マトリックスは mukuri と同じ格子（v53.111。⑲b 外のノードもマスへ v53.145・⑲c ドラッグ中の行き先 v53.146・⑲d 列を消す v53.147・⑲e 行を消す v53.167）
//  ⑱ 自由配置でも並べ方を選ぶとその枝だけ並べ直す（v53.109）
//  ⑰ 自由配置で付け替えると新しい親の横に並ぶ（v53.106）
//  ⑥c 再生の段はループとブックマークだけ（v53.151）
//  ⑯ ドラッグはいつも自由に動かす（v53.103）
//  ⑮ 枝ごとの並べ方（v53.102）
//  ⑭ 表で見る（v53.101）
//  ⑬ 見た目と設定（v53.100）: 文字・形・塗り・枝の色と太さ・背景・すべて畳む／開く・枝のコピー／貼り付け・独立ノード
// 使い方: node tools/mindmap-check.mjs
import http from 'http'; import fs from 'fs'; import path from 'path'; import { execSync } from 'child_process';
const pw = await import(path.join(execSync('npm root -g',{encoding:'utf8'}).trim(),'playwright','index.mjs'));
const ROOT=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..'), PORT=8171;
let html=fs.readFileSync(ROOT+'/index.html','utf8').replace(/<script\b[\s\S]*?<\/script>/g,'');
html=html.replace('</body>',`<script>window.wkZoomK=function(){var z=parseFloat(document.body&&document.body.style.zoom);return z>0?z:1};window.toast=m=>console.log('TOAST',m);</script>
<script src="js/flowchart.js"></script><script src="js/mindmap.js"></script><script>window.__ready=true;</script></body>`);
const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png'};
const srv=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/'){r.writeHead(200,{'Content-Type':'text/html'});return r.end(html)}
 const f=path.join(ROOT,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end('')}r.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'});r.end(fs.readFileSync(f))});
await new Promise(r=>srv.listen(PORT,r));
const exe=process.env.PLAYWRIGHT_CHROMIUM||'/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const b=await pw.chromium.launch(fs.existsSync(exe)?{executablePath:exe}:{});
const C=[]; const ok=(n,v,d)=>{C.push([n,!!v]); if(!v&&d!==undefined) console.log('   ', n, JSON.stringify(d).slice(0,400));};
const errs=[];
async function open(vp, data, zoom){
  const ctx=await b.newContext({viewport:vp});
  await ctx.route(new RegExp(`^https?://(?!localhost:${PORT})`),r=>r.abort());
  const page=await ctx.newPage();
  page.on('pageerror',e=>errs.push(String(e).split('\n')[0]));
  await page.goto(`http://localhost:${PORT}/`); await page.waitForFunction(()=>window.__ready);
  await page.evaluate(([d,z])=>{ if(z) document.body.style.zoom=String(z);
    window.__saves=[]; window.fcOpenEditor(d, out=>window.__saves.push(JSON.parse(JSON.stringify(out)))); }, [data, zoom||0]);
  await page.waitForTimeout(350);
  return {ctx,page};
}
const last=p=>p.evaluate(()=>window.__saves[window.__saves.length-1]);
const closeEd=p=>p.click('#mm-back');
const labels=p=>p.$$eval('.mm-node .mm-lbl',e=>e.map(x=>x.innerText));

// ① ②
{ const {ctx,page}=await open({width:1280,height:820},{mode:'mind',name:'テスト',nodes:[],edges:[],abState:{}});
  ok('① 白紙で開くと中心のテーマがあり、そのまま入力できる', await page.evaluate(()=>document.activeElement?.classList.contains('mm-lbl')));
  await page.keyboard.press('Control+a'); await page.keyboard.type('クローズドガード');
  await page.keyboard.press('Tab'); await page.keyboard.type('スイープ');
  await page.keyboard.press('Enter'); await page.keyboard.type('サブミッション');
  await page.keyboard.press('Tab'); await page.keyboard.type('三角絞め');
  await page.keyboard.press('Enter'); await page.keyboard.press('Escape');
  ok('① Tab で子・Enter で兄弟。何も打たずに抜けたノードは消える', JSON.stringify(await labels(page))===JSON.stringify(['クローズドガード','スイープ','サブミッション','三角絞め']), await labels(page));
  await page.keyboard.press('Control+z'); await page.waitForTimeout(50);
  ok('① ↶ 1回で直前に作ったノード（作る＋名前で1手）が消える。空で消えたノードは履歴に残らない', JSON.stringify(await labels(page))===JSON.stringify(['クローズドガード','スイープ','サブミッション']), await labels(page));
  await page.keyboard.press('Control+Shift+z'); await page.waitForTimeout(50);
  ok('① ↷ で戻る', (await labels(page)).includes('三角絞め'), await labels(page));
  await closeEd(page);
  const s=await last(page);
  const byName=Object.fromEntries(s.nodes.map(n=>[n.name,n]));
  const par=to=>s.edges.find(e=>e.to===to)?.from;
  ok('② 保存は nodes / edges / abState / name（今のマップと同じ形）', s && Array.isArray(s.nodes)&&Array.isArray(s.edges)&&s.abState&&s.name==='テスト', s);
  ok('② 親子は edges（スイープ・サブミッション → 中心、三角絞め → サブミッション）',
    par(byName['スイープ']?.id)===byName['クローズドガード']?.id && par(byName['サブミッション']?.id)===byName['クローズドガード']?.id && par(byName['三角絞め']?.id)===byName['サブミッション']?.id, s);
  ok('② 兄弟の順番は edges の並び（スイープが先）', s.edges.findIndex(e=>e.to===byName['スイープ'].id) < s.edges.findIndex(e=>e.to===byName['サブミッション'].id));
  ok('② x, y に並べた位置が入る（全部違う位置）', new Set(s.nodes.map(n=>n.x+','+n.y)).size===s.nodes.length && byName['スイープ'].x>byName['クローズドガード'].x, s.nodes);
  ok('② 線の label は空（前の版のマップでも空の線）', s.edges.every(e=>e.label===''));
  // ⑧
  ok('⑧ ノードの文字に data-user-text（英語表示で訳さない）', await page.evaluate(()=>[...document.querySelectorAll('.mm-node .mm-lbl')].every(e=>e.hasAttribute('data-user-text'))));
  await ctx.close();
}

// ③ ④ ⑤ ⑥
{ const data={mode:'mind',name:'M',abState:{n9:{a:1,b:2,bookmarks:[{a:1,label:'x'}]}},nodes:[
    {id:'n1',x:0,y:0,name:'中心',extra:'keep'},
    {id:'n2',x:0,y:0,name:'A'},{id:'n3',x:0,y:0,name:'A1'},{id:'n4',x:0,y:0,name:'A2'},
    {id:'n5',x:0,y:0,name:'B'},{id:'n9',x:0,y:0,name:'浮き',content:{type:'text',text:'メモ'}}],
   edges:[{id:'e1',from:'n1',to:'n2',label:''},{id:'e2',from:'n2',to:'n3',label:''},{id:'e3',from:'n2',to:'n4',label:''},
     {id:'e4',from:'n1',to:'n5',label:''},{id:'e5',from:'n5',to:'n3',label:'親2つ目'},{id:'e6',from:'n1',to:'n404',label:'端なし'}]};
  const {ctx,page}=await open({width:1280,height:820},data);
  ok('③ 木に入らないノード（親の無い「浮き」）も画面に出る', (await labels(page)).includes('浮き'), await labels(page));
  await page.click('.mm-node[data-id="n5"]'); await page.click('.mm-node[data-id="n5"]'); await page.keyboard.press('Control+a'); await page.keyboard.type('B改'); await page.keyboard.press('Escape');
  await closeEd(page); let s=await last(page);
  ok('③ 親が2つの線・端の無い線・abState・知らない欄を消さずに返す',
    s.edges.some(e=>e.id==='e5')&&s.edges.some(e=>e.id==='e6')&&s.abState.n9?.bookmarks?.length===1&&s.nodes.find(n=>n.id==='n1').extra==='keep'&&s.nodes.find(n=>n.id==='n9').content?.text==='メモ', s);
  ok('③ 名前を直したものだけ変わる', s.nodes.find(n=>n.id==='n5').name==='B改');
  // 開き直して ④
  // ノートはブロックの mode を残したまま name/nodes/edges/abState だけ書き換えるので、開き直しも mode 付き
  await page.evaluate(d=>{ window.fcOpenEditor(d, out=>window.__saves.push(JSON.parse(JSON.stringify(out)))); }, {...s, mode:'mind'}); await page.waitForTimeout(300);
  await page.click('.mm-node[data-id="n2"]'); await page.keyboard.press('Delete'); await page.waitForTimeout(100);
  await closeEd(page); s=await last(page);
  ok('④ 枝ごと消す（A・A1・A2 と、それにつながる線が消える）', !s.nodes.some(n=>['n2','n3','n4'].includes(n.id)) && !s.edges.some(e=>['n2','n3','n4'].includes(e.from)||['n2','n3','n4'].includes(e.to)), s);
  ok('④ ほかは残る（B改・浮き・端の無い線・abState）', s.nodes.some(n=>n.id==='n5')&&s.nodes.some(n=>n.id==='n9')&&s.edges.some(e=>e.id==='e6')&&s.abState.n9);
  const before=s;
  await page.evaluate(d=>{ window.fcOpenEditor(d, out=>window.__saves.push(JSON.parse(JSON.stringify(out)))); }, data); await page.waitForTimeout(300);
  await page.click('.mm-node[data-id="n2"]'); await page.keyboard.press('Delete'); await page.waitForTimeout(80);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(80);
  await closeEd(page); s=await last(page);
  ok('④ ↶ で消した枝と線が全部戻る', ['n2','n3','n4'].every(id=>s.nodes.some(n=>n.id===id)) && ['e1','e2','e3','e5'].every(id=>s.edges.some(e=>e.id===id)), s);
  // ⑤ ドラッグ: A1 を B の上へ
  await page.evaluate(d=>{ window.fcOpenEditor(d, out=>window.__saves.push(JSON.parse(JSON.stringify(out)))); }, data); await page.waitForTimeout(300);
  const box=async id=>{const r=await page.locator(`.mm-node[data-id="${id}"]`).boundingBox(); return {x:r.x+r.width/2,y:r.y+r.height/2};};
  const fA2=await box('n4'), tB=await box('n5');
  await page.mouse.move(fA2.x,fA2.y); await page.mouse.down(); await page.mouse.move(fA2.x+20,fA2.y+10,{steps:3}); await page.mouse.move(tB.x,tB.y,{steps:8}); await page.mouse.up(); await page.waitForTimeout(250);
  await closeEd(page); s=await last(page);
  const p4=s.edges.filter(e=>e.to==='n4');
  ok('⑤ ドラッグで A2 が B の下へ（A からの線は消え、B からの線が1本）', p4.length===1&&p4[0].from==='n5', p4);
  // ⑥ 動画を付ける
  await page.evaluate(d=>{
    window.videos=[{id:'v1',ytId:'dQw4w9WgXcQ',title:'動画1',pt:'youtube',bookmarks:[{time:3,label:'b'}],memo:'m'}];
    window.__vbefore=JSON.stringify(window.videos);
    window.uniOpenForNote=()=>setTimeout(()=>window._notesFcVideoCallback({videoId:'v1',platform:'youtube',ytId:'dQw4w9WgXcQ',title:'動画1',channel:'',bookmarks:[{time:3,label:'b'}]}),10);
    window.__opened=null; window.openVPanel=id=>{window.__opened=id;};
    window.fcOpenEditor(d, out=>window.__saves.push(JSON.parse(JSON.stringify(out)))); }, data); await page.waitForTimeout(300);
  await page.click('.mm-node[data-id="n5"]'); await page.click('#mm-k-att'); await page.click('#mm-menu >> text=動画（ライブラリから）'); await page.waitForTimeout(300);
  const vh=await page.evaluate(()=>{ const w=document.querySelector('.mm-node[data-id="n5"] .mm-vrow');
    return w && { thumb: w.querySelector('.mm-vth img')?.getAttribute('src')||'', ttl: w.querySelector('.mm-vt')?.textContent||'', play: !!w.querySelector('.mm-vplay'), h: document.querySelector('.mm-node[data-id="n5"]').offsetHeight }; });
  ok('⑥ 動画のノードは小さな行（サムネ・タイトル1行・▶）だけ', vh && /img\.youtube\.com\/vi\/dQw4w9WgXcQ/.test(vh.thumb) && vh.ttl==='動画1' && vh.play && vh.h<90, vh);
  const w0=await page.evaluate(()=>{const n=document.querySelector('.mm-node[data-id="n5"]'); return [n.offsetWidth,n.offsetHeight];});
  if(process.env.SHOT) await page.screenshot({path:`${process.env.SHOT}/mm-vid-closed.png`});
  await page.click('.mm-node[data-id="n5"] .mm-vplay'); await page.waitForTimeout(600);
  const ex=await page.evaluate(()=>{ const d=document.getElementById('mm-dock'); const r=d.getBoundingClientRect(); const n=document.querySelector('.mm-node[data-id="n5"]'); const nr=n.getBoundingClientRect();
    return { open: document.getElementById('mm-overlay').classList.contains('mm-docked'), wrap: !!d.querySelector('#fc-vid-wrap-n5') && d.querySelector('#fc-vid-body-n5')?.style.display!=='none',
      w:[n.offsetWidth,n.offsetHeight], side: r.left>innerWidth/2, nodeOutside: nr.right<=r.left+1, playing: n.classList.contains('playing'), btn: n.querySelector('.mm-vplay')?.textContent,
      bm: d.querySelector('#mm-dlist')?.textContent||'', full: !!document.querySelector('#vpanel.open') }; });
  if(process.env.SHOT) await page.screenshot({path:`${process.env.SHOT}/mm-vid-open.png`});
  ok('⑥ ▶ で再生の段が開く（PC は右側）・中に既存の部品のプレーヤー', ex.open && ex.wrap && ex.side && !ex.full && await page.evaluate(()=>window.__opened)==null, ex);
  const pw1=await page.evaluate(()=>({p:document.querySelector('#mm-dock .fc-node').getBoundingClientRect().width, d:document.getElementById('mm-dock').getBoundingClientRect().width}));
  ok('⑥ 段の中のプレーヤーは段の幅いっぱい（PC）', pw1.p>=pw1.d-2, pw1);
  ok('⑥ ノードの大きさは変わらない・再生中の印と ■', ex.w[0]===w0[0] && ex.w[1]===w0[1] && ex.playing && ex.btn==='■', {w0,...ex});
  ok('⑥ 押したノードは段の外（見える所）に来る', ex.nodeOutside, ex);
  ok('⑥ 動画の下はループとブックマークの欄・ライブラリの動画のブックマークを出す', /ループ/.test(ex.bm) && /ブックマーク1件/.test(ex.bm) && /0:03b/.test(ex.bm), ex.bm);
  await page.click('#mm-dock .node-menu-btn'); await page.waitForTimeout(100);
  ok('⑥ 段の ⋮ でこの画面のメニュー（動画パネルで開く・変える・外す）', await page.evaluate(()=>document.getElementById('mm-menu')?.classList.contains('open') && /動画パネルで開く/.test(document.getElementById('mm-menu').textContent)));
  await page.click('#mm-menu >> text=動画パネルで開く'); await page.waitForTimeout(50);
  ok('⑥ 「動画パネルで開く」でライブラリの id の動画パネル・段は閉じる（マップの動画の音を残さない）', await page.evaluate(()=>window.__opened)==='v1' && await page.evaluate(()=>!document.getElementById('mm-overlay').classList.contains('mm-docked')));
  await page.click('.mm-node[data-id="n5"] .mm-vplay'); await page.waitForTimeout(400);
  await page.click('#mm-dlist .mm-dhd'); await page.keyboard.press('Delete'); await page.waitForTimeout(100);
  ok('⑥ 段を操作中に Delete を押してもノードは消えない', await page.$('.mm-node[data-id="n5"]'));
  await page.click('.mm-node[data-id="n5"] .mm-vplay'); await page.waitForTimeout(350);
  ok('⑥ もう一度 ■ で段が閉じる', await page.evaluate(()=>!document.getElementById('mm-overlay').classList.contains('mm-docked') && !document.querySelector('#mm-dock #fc-vid-wrap-n5')));
  await page.click('.mm-node[data-id="n5"] .mm-vt'); await page.waitForTimeout(300);
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  ok('⑥ 行を押しても開き、Esc で閉じる', await page.evaluate(()=>!document.getElementById('mm-overlay').classList.contains('mm-docked')));
  await page.click('.mm-node[data-id="n5"] .mm-vplay'); await page.waitForTimeout(300);
  await closeEd(page); s=await last(page);
  ok('⑥ 付けた動画は今のマップと同じ content（type:video・videoId）', s.nodes.find(n=>n.id==='n5').content?.type==='video' && s.nodes.find(n=>n.id==='n5').content?.videoId==='dQw4w9WgXcQ', s.nodes.find(n=>n.id==='n5'));
  ok('⑥ ブックマークはマップの abState に入る（既存のマップと同じ）', s.abState?.n5?.bookmarks?.length===1, s.abState?.n5);
  ok('⑥ 動画のデータ（window.videos）を1文字も変えない', await page.evaluate(()=>JSON.stringify(window.videos)===window.__vbefore));
  ok('⑥ 閉じたら動画を選ぶ窓の受け口を残さない（ノートの動画追加を横取りしない）', await page.evaluate(()=>window._notesFcVideoCallback==null));
  // ⑦ 前の版（mode なし）で開く
  const old={...s}; delete old.mode;
  await page.evaluate(d=>{ window.fcOpenEditor(d, ()=>{}); }, old); await page.waitForTimeout(300);
  ok('⑦ mode の無いマップは今までのエディタで開く', await page.evaluate(()=>document.getElementById('fc-overlay')?.classList.contains('open') && !document.getElementById('mm-overlay').classList.contains('open')));
  const rs=await page.$$eval('#fc-overlay .fc-node',e=>e.map(x=>{const r=x.getBoundingClientRect();return [r.left,r.top]}));
  ok('⑦ 前の版で開いても、ノードが同じ所に重ならない（x, y が入っている）', new Set(rs.map(r=>r.join(','))).size===rs.length && rs.length===s.nodes.length, rs);
  await ctx.close();
}

// ⑨ スマホ幅・表示の大きさ
for (const [vp,z] of [[{width:390,height:780},0],[{width:1280,height:820},1.25]]){
  const nodes=[{id:'n1',x:0,y:0,name:'クローズドガード'}], edges=[];
  ['スイープ','サブミッション','崩し','パスへの対応'].forEach((t,i)=>{ const id='n'+(i+2); nodes.push({id,x:0,y:0,name:t}); edges.push({id:'e'+(i+1),from:'n1',to:id,label:''});
    for(let j=0;j<3;j++){ const cid=id+'_'+j; nodes.push({id:cid,x:0,y:0,name:t+'の技'+(j+1)}); edges.push({id:'e'+cid,from:id,to:cid,label:''}); } });
  const {ctx,page}=await open(vp,{mode:'mind',name:'M',nodes,edges,abState:{}},z);
  const k=z||1;
  const rs=await page.$$eval('.mm-node',e=>e.map(x=>{const r=x.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]}));
  let ov=0; for(let i=0;i<rs.length;i++)for(let j=i+1;j<rs.length;j++){const a=rs[i],c=rs[j]; if(a[0]<c[2]&&c[0]<a[2]&&a[1]<c[3]&&c[1]<a[3]) ov++;}
  const tag=`${vp.width}px${z?'・表示の大きさ '+z:''}`;
  ok(`⑨ ${tag}: ノードが重ならない`, ov===0, rs);
  const allIn=rs.every(r=>r[0]>=-1&&r[2]<=vp.width*1+1&&r[1]>=0&&r[3]<=vp.height+1);
  ok(`⑨ ${tag}: 開いたとき全部が画面の中`, allIn, rs);
  const barOver=await page.evaluate(()=>{const b=document.getElementById('mm-bar');return document.documentElement.scrollWidth<=innerWidth+1 && b.getBoundingClientRect().right<=innerWidth+1;});
  ok(`⑨ ${tag}: 横にはみ出さない`, barOver);
  if(process.env.SHOT) await page.screenshot({path:`${process.env.SHOT}/mm-${vp.width}${z?'-z':''}.png`});
  await ctx.close();
}


// ⑪ 既存のマップから足したもの（v53.094）
{ const data={mode:'mind',name:'M',abState:{},nodes:[
    {id:'n1',x:0,y:0,name:'中心'},{id:'n2',x:0,y:0,name:'A'},{id:'n3',x:0,y:0,name:'A1'},{id:'n4',x:0,y:0,name:'B'}],
   edges:[{id:'e1',from:'n1',to:'n2',label:''},{id:'e2',from:'n2',to:'n3',label:''},{id:'e3',from:'n1',to:'n4',label:''}]};
  const {ctx,page}=await open({width:1280,height:820},data);
  await page.evaluate(()=>{ window.videos=[{id:'v1',ytId:'dQw4w9WgXcQ',title:'動画1',pt:'youtube',bookmarks:[{time:3,label:'b'}]},{id:'v2',ytId:'aaaaaaaaaaa',title:'動画2',pt:'youtube',bookmarks:[]}];
    window.__vbefore=JSON.stringify(window.videos); window.__opened=null; window.openVPanel=id=>{window.__opened=id;}; });
  const att=async (id,label)=>{ await page.click(`.mm-node[data-id="${id}"] .mm-lbl`); await page.waitForTimeout(60); await page.click('#mm-k-att'); await page.click(`#mm-menu >> text=${label}`); await page.waitForTimeout(200); };
  const reopen=async ()=>{ await closeEd(page); const s=await last(page); await page.evaluate(d=>{ window.fcOpenEditor(d, out=>window.__saves.push(JSON.parse(JSON.stringify(out)))); }, {...s, mode:'mind'}); await page.waitForTimeout(350); return s; };
  // 1 URL
  await att('n2','動画（URL で）');
  await page.fill('#mm-url-in','https://youtu.be/aaaaaaaaaaa'); await page.click('#mm-url-ok'); await page.waitForTimeout(250);
  ok('⑪1 URL で動画を付けられる（既存のマップと同じ YouTube の content・サムネとタイトルが出る）', await page.evaluate(()=>document.querySelector('.mm-node[data-id="n2"] .mm-vrow .mm-vt')?.textContent==='動画2' && /img\.youtube\.com\/vi\/aaaaaaaaaaa/.test(document.querySelector('.mm-node[data-id="n2"] .mm-vth img')?.getAttribute('src')||'')));
  // 7 動画パネルの前後: n4 にも動画
  await att('n4','動画（URL で）'); await page.fill('#mm-url-in','dQw4w9WgXcQ'); await page.press('#mm-url-in','Enter'); await page.waitForTimeout(250);
  await page.click('.mm-node[data-id="n4"] .mm-vplay'); await page.waitForTimeout(350); await page.click('#mm-dock .node-menu-btn'); await page.click('#mm-menu >> text=動画パネルで開く'); await page.waitForTimeout(80);
  const vl=await page.evaluate(()=>({o:window.__opened, l:(window._noteVidList||[]).map(v=>v.id)}));
  await page.waitForTimeout(300); // 動画パネルを開くと段は閉じる（v53.152）
  ok('⑪7 動画パネルで開くと、マップの動画を前後に送れる（_noteVidList にマップの動画）', vl.o==='v1' && JSON.stringify(vl.l.sort())==='["v1","v2"]', vl);
  // 2・3 画像（既存のマップと同じ窓・ファイルから）→ ノードの中に表示
  await att('n3','画像');
  ok('⑪2 画像は既存のマップと同じ窓（ファイル／動画のスナップショット）', await page.$('#fc-img-sheet #fc-img-snap-btn'));
  const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==';
  await page.setInputFiles('#fc-img-file',{name:'a.png',mimeType:'image/png',buffer:Buffer.from(png.split(',')[1],'base64')}); await page.waitForTimeout(600);
  ok('⑪3 画像がノードの中に出る（印だけではない）', await page.evaluate(()=>{ const i=document.querySelector('.mm-node[data-id="n3"] img.mm-img'); return !!i && i.getBoundingClientRect().height>5; }));
  // 4 テキスト
  await att('n1','テキスト'); await page.keyboard.type('本文です'); await page.mouse.click(30,400); await page.waitForTimeout(150);
  // 5 メモ（動画でないノード）
  await att('n3','メモ'); await page.keyboard.type('メモです'); await page.mouse.click(30,400); await page.waitForTimeout(150);
  ok('⑪4 テキストの本文をノードの中に書ける', await page.evaluate(()=>document.querySelector('.mm-node[data-id="n1"] .mm-text')?.textContent==='本文です'));
  ok('⑪5 📝 メモを動画でないノードにも書ける', await page.evaluate(()=>document.querySelector('.mm-node[data-id="n3"] .mm-memo-txt')?.textContent==='メモです'));
  // 6 ズーム
  const z0=await page.textContent('#mm-zlbl'); await page.click('#mm-zin'); const z1=await page.textContent('#mm-zlbl');
  ok('⑪6 ズームの ＋／− と % 表示', parseInt(z1)>parseInt(z0), [z0,z1]);
  await page.click('#mm-fit');
  // 8 関係線
  await page.click('.mm-node[data-id="n3"] .mm-lbl'); await page.click('#mm-k-link'); await page.waitForTimeout(60);
  ok('⑪8 「↗ つなぐ」でつなぐ先を聞く', await page.evaluate(()=>document.getElementById('mm-banner').classList.contains('open')));
  await page.click('.mm-node[data-id="n4"] .mm-lbl'); await page.waitForTimeout(150);
  await page.keyboard.type('つながり'); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  ok('⑪8 関係線は点線と文字で出る', await page.evaluate(()=>document.querySelectorAll('#mm-edges .mm-rel').length===1 && document.querySelector('.mm-rel-lbl')?.textContent==='つながり'));
  ok('⑪8 関係線は木の形を変えない（B の親は中心のまま）', await page.evaluate(()=>{ const r=document.querySelector('.mm-node[data-id="n4"]').getBoundingClientRect(), c=document.querySelector('.mm-node[data-id="n1"]').getBoundingClientRect(); return r.left>c.right; }));
  // 幅
  await page.click('.mm-node[data-id="n4"] .mm-lbl'); await page.waitForTimeout(60);
  const rs=await page.locator('.mm-node[data-id="n4"] .mm-rs').boundingBox(); const w0=await page.evaluate(()=>document.querySelector('.mm-node[data-id="n4"]').offsetWidth);
  await page.mouse.move(rs.x+5,rs.y+5); await page.mouse.down(); await page.mouse.move(rs.x+120,rs.y+5,{steps:6}); await page.mouse.up(); await page.waitForTimeout(150);
  const w1=await page.evaluate(()=>document.querySelector('.mm-node[data-id="n4"]').offsetWidth);
  ok('⑪9 右下のつまみでノードの幅を変えられる', w1>w0+50, [w0,w1]);
  if(process.env.SHOT){ await page.click('#mm-fit'); await page.waitForTimeout(250); await page.screenshot({path:`${process.env.SHOT}/mm-all.png`}); }
  let s=await reopen();
  const n=id=>s.nodes.find(x=>x.id===id);
  ok('⑪ 保存: テキストは content.text・メモは comment（今のマップと同じ欄）・幅は w', n('n1').content?.text==='本文です' && n('n3').comment==='メモです' && n('n4').w>w0+50, [n('n1'),n('n3').comment,n('n4').w]);
  ok('⑪ 保存: 画像は content.src（縮めた画像）・URL の動画は youtube の content', /^data:image\/jpeg/.test(n('n3').content?.src||'') && n('n2').content?.videoId==='aaaaaaaaaaa' && n('n2').content?.platform==='youtube');
  ok('⑪ 保存: 関係線は rel:true の線（ほかの線はそのまま）', s.edges.filter(e=>e.rel).length===1 && s.edges.filter(e=>e.rel)[0].label==='つながり' && ['e1','e2','e3'].every(id=>s.edges.some(e=>e.id===id&&!e.rel)), s.edges);
  ok('⑪ 画面の中だけの印（_memoOpen）は保存しない', !JSON.stringify(s).includes('_memoOpen'));
  ok('⑪ 開き直してもテキスト・メモ・画像・関係線・幅が出る', await page.evaluate(()=>!!document.querySelector('.mm-node[data-id="n1"] .mm-text') && !!document.querySelector('.mm-node[data-id="n3"] .mm-memo-txt') && !!document.querySelector('.mm-node[data-id="n3"] .mm-img') && document.querySelectorAll('#mm-edges .mm-rel').length===1 && document.querySelector('.mm-node[data-id="n4"]').offsetWidth>100));
  // 関係線を消す
  await page.click('.mm-rel-lbl'); await page.click('#mm-menu >> text=この線を消す'); await page.waitForTimeout(100);
  ok('⑪8 関係線は文字を押して消せる', await page.evaluate(()=>document.querySelectorAll('#mm-edges .mm-rel').length===0));
  await page.keyboard.press('Control+z'); await page.waitForTimeout(100);
  ok('⑪8 ↶ で関係線が戻る', await page.evaluate(()=>document.querySelectorAll('#mm-edges .mm-rel').length===1));
  // 9 自由配置
  await page.click('#mm-ly-free'); await page.waitForTimeout(300);
  const before=await page.evaluate(()=>['n2','n3'].map(id=>{const r=document.querySelector(`.mm-node[data-id="${id}"]`).getBoundingClientRect(); return [r.left,r.top];}));
  const b2=await page.locator('.mm-node[data-id="n2"] .mm-lbl').boundingBox();
  await page.mouse.move(b2.x+5,b2.y+5); await page.mouse.down(); await page.mouse.move(b2.x+40,b2.y+60,{steps:4}); await page.mouse.move(b2.x+5,b2.y+240,{steps:8}); await page.mouse.up(); await page.waitForTimeout(300);
  const after=await page.evaluate(()=>['n2','n3'].map(id=>{const r=document.querySelector(`.mm-node[data-id="${id}"]`).getBoundingClientRect(); return [r.left,r.top];}));
  ok('⑪9 自由配置: 空いた所にドラッグすると、その枝ごと動く（親子はそのまま）', after[0][1]-before[0][1]>150 && Math.abs((after[1][1]-before[1][1])-(after[0][1]-before[0][1]))<3, {before,after});
  await page.click('.mm-node[data-id="n2"] .mm-lbl'); await page.keyboard.press('Escape'); await page.keyboard.press('Tab'); await page.keyboard.type('A2'); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  const rv=await page.$$eval('.mm-node',e=>e.map(x=>{const r=x.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]}));
  let ov=0; for(let i=0;i<rv.length;i++)for(let j=i+1;j<rv.length;j++){const a=rv[i],c=rv[j]; if(a[0]<c[2]&&c[0]<a[2]&&a[1]<c[3]&&c[1]<a[3]) ov++;}
  ok('⑪9 自由配置で足した子は親の右の空いた所に出る（重ならない）', ov===0, rv);
  if(process.env.SHOT) await page.screenshot({path:`${process.env.SHOT}/mm-free.png`});
  s=await reopen();
  ok('⑪9 並べ方（layout:free）と位置（fx, fy）を保存し、開き直すと同じ所', s.layout==='free' && s.nodes.every(x=>x.fx!=null&&x.fy!=null) && await page.evaluate(()=>document.getElementById('mm-ly-free').classList.contains('on')));
  const pos2=await page.evaluate(()=>{const r=document.querySelector('.mm-node[data-id="n2"]').getBoundingClientRect(), c=document.querySelector('.mm-node[data-id="n1"]').getBoundingClientRect(); return r.top-c.top;});
  ok('⑪9 開き直しても動かした位置のまま', pos2>150, pos2);
  await page.click('#mm-ly-right'); await page.waitForTimeout(300);
  const back=await page.evaluate(()=>{const r=document.querySelector('.mm-node[data-id="n2"]').getBoundingClientRect(), c=document.querySelector('.mm-node[data-id="n1"]').getBoundingClientRect(); return Math.abs((r.top+r.bottom)/2-(c.top+c.bottom)/2);});
  ok('⑪9 「右へ」に戻すと自動で並ぶ（自由配置の位置は消さずに持つ）', back<150, back);
  s=await reopen();
  ok('⑪9 「右へ」に戻しても fx, fy は消えない', s.layout==='right' && s.nodes.find(x=>x.id==='n2').fx!=null);
  ok('⑪ 動画のデータ（window.videos）を1文字も変えない', await page.evaluate(()=>JSON.stringify(window.videos)===window.__vbefore));
  // 前の版（mode なし）で開いても、関係線を含めて全部のノードが出る
  const old={...s}; delete old.mode;
  await page.evaluate(d=>{ window.fcOpenEditor(d, ()=>{}); }, old); await page.waitForTimeout(300);
  ok('⑪ 前の版のマップのエディタで開いても全部のノードと線がある', await page.evaluate(n=>document.querySelectorAll('#fc-overlay .fc-node').length===n, s.nodes.length));
  if(process.env.SHOT){ await page.evaluate(()=>document.getElementById('fc-back-btn').click()); }
  await ctx.close();
}
// ⑫ スマホでは再生の段が下に出て、押したノードはその上の見える所に来る（v53.096）
//    動画は段の高さから大きさを決めて見切れない・つまみで段の大きさを変えられ、この端末に覚える（v53.097）
const fitInfo=page=>page.evaluate(()=>{ const d=document.getElementById('mm-dock').getBoundingClientRect(), w=document.querySelector('#mm-dock .node-yt-div').getBoundingClientRect(), b=document.getElementById('mm-dock-body').getBoundingClientRect(),
  bm=document.getElementById('mm-dlist')?.getBoundingClientRect();
  return { dTop:d.top, dBot:d.bottom, dH:d.height, dW:d.width, wTop:w.top, wBot:w.bottom, wH:w.height, wW:w.width, bTop:b.top, bmBot:bm?bm.bottom:0, ratio:w.width/w.height }; });
for (const vp of [{width:390,height:800},{width:690,height:880}]){
  const nodes=[{id:'n1',x:0,y:0,name:'クローズドガード'}], edges=[];
  ['グリップ','スイープ','なな','はは'].forEach((t,i)=>{ const id='n'+(i+2); nodes.push({id,x:0,y:0,name:t,...(i===0?{content:{type:'video',videoId:'dQw4w9WgXcQ',platform:'youtube',ytId:'dQw4w9WgXcQ',title:'押さえ込まれてからのカウボーイスイープ Cowboy Sweep Variation'}}:{})}); edges.push({id:'e'+(i+1),from:i===3?'n2':'n1',to:id,label:''}); });
  const {ctx,page}=await open(vp,{mode:'mind',name:'M',nodes,edges,abState:{n2:{a:null,b:null,bookmarks:[{a:3,label:'x'}],bmOpen:true}}});
  const tag=vp.width+'px';
  const h0=await page.evaluate(()=>document.querySelector('.mm-node[data-id="n2"]').offsetHeight);
  await page.click('.mm-node[data-id="n2"] .mm-vplay'); await page.waitForTimeout(650);
  const r=await page.evaluate(()=>{ const d=document.getElementById('mm-dock').getBoundingClientRect(), n=document.querySelector('.mm-node[data-id="n2"]').getBoundingClientRect(), bar=document.getElementById('mm-bar').getBoundingClientRect();
    return { dTop:d.top, dBot:d.bottom, barTop:bar.top, nTop:n.top, nBot:n.bottom, nH:document.querySelector('.mm-node[data-id="n2"]').offsetHeight, over:document.documentElement.scrollWidth>innerWidth+1, w:d.width }; });
  if(process.env.SHOT) await page.screenshot({path:`${process.env.SHOT}/mm-dock-${vp.width}.png`});
  // スマホ（幅 560px 以下）は下のボタンが浮かぶ列になり、段が出ている間は隠す＝段は画面のいちばん下まで（v53.167）。広い画面は今までどおり下のボタンの上
  const compact=vp.width<=560;
  ok(`⑫ ${tag}: 再生の段は下（${compact?'画面のいちばん下まで・浮かぶ列は隠れる':'下のボタンの上'}）・横幅いっぱい`, (compact ? (r.dBot>=vp.height-1 && r.barTop===0) : Math.abs(r.dBot-r.barTop)<2) && r.w>=vp.width-1 && r.dTop>200, r);
  ok(`⑫ ${tag}: 押したノードは段の上の見える所`, r.nBot<=r.dTop && r.nTop>40, r);
  ok(`⑫ ${tag}: ノードの大きさは変わらない・横にはみ出さない`, r.nH===h0 && !r.over, r);
  let f=await fitInfo(page);
  ok(`⑫ ${tag}: 動画は段の中に全部見える（上も下も見切れない）・ループとブックマークの欄も段の中（下の端が段の下の端より上）`, f.wTop>=f.bTop-1 && f.wBot<=f.dBot+1 && f.bmBot<=f.dBot+1 && f.bmBot>0, f);
  ok(`⑫ ${tag}: 動画は 16:9 のまま・段の高さから大きさを決める`, Math.abs(f.ratio-16/9)<0.03 && f.wW<=f.dW+1, f);
  // つまみで高さを変える
  const g=await page.locator('#mm-dock .mm-dock-grip').boundingBox();
  await page.mouse.move(g.x+g.width/2,g.y+g.height/2); await page.mouse.down(); await page.mouse.move(g.x+g.width/2,g.y-120,{steps:8}); await page.mouse.up(); await page.waitForTimeout(400);
  const f2=await fitInfo(page);
  ok(`⑫ ${tag}: 上の縁のつまみを上へドラッグすると段が高くなり、動画も大きくなる（または横幅いっぱいで止まる）`, f2.dH>f.dH+100 && (f2.wH>f.wH+20 || f2.wW>=f2.dW-2) && f2.wBot<=f2.dBot+1, {f,f2});
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('wk_mmDock')||'{}'));
  ok(`⑫ ${tag}: 段の高さはこの端末に覚える（wk_mmDock）・マップのデータには書かない`, Math.abs(saved.h-f2.dH)<3 && !JSON.stringify(await page.evaluate(()=>window.__saves)).includes('mmDock'), saved);
  await page.click('#mm-dock-x'); await page.waitForTimeout(300); await page.click('.mm-node[data-id="n2"] .mm-vplay'); await page.waitForTimeout(650);
  const f3=await fitInfo(page);
  ok(`⑫ ${tag}: 閉じて開き直しても同じ高さ`, Math.abs(f3.dH-f2.dH)<3, {f2:f2.dH,f3:f3.dH});
  const pw=await page.evaluate(()=>({p:document.querySelector('#mm-dock .fc-node').getBoundingClientRect().width, d:document.getElementById('mm-dock').getBoundingClientRect().width}));
  ok(`⑫ ${tag}: 段の中の部品は段の幅いっぱい`, pw.p>=pw.d-2, pw);
  await ctx.close();
}
// PC: 左の縁のつまみで幅を変える
{ const {ctx,page}=await open({width:1280,height:820},{mode:'mind',name:'M',nodes:[{id:'n1',x:0,y:0,name:'中心'},{id:'n2',x:0,y:0,name:'V',content:{type:'video',videoId:'dQw4w9WgXcQ',platform:'youtube',ytId:'dQw4w9WgXcQ'}}],edges:[{id:'e1',from:'n1',to:'n2',label:''}],abState:{}});
  await page.click('.mm-node[data-id="n2"] .mm-vplay'); await page.waitForTimeout(650);
  const f=await fitInfo(page);
  const g=await page.locator('#mm-dock .mm-dock-grip').boundingBox();
  await page.mouse.move(g.x+g.width/2,g.y+200); await page.mouse.down(); await page.mouse.move(g.x-150,g.y+200,{steps:8}); await page.mouse.up(); await page.waitForTimeout(400);
  const f2=await fitInfo(page);
  ok('⑫ PC: 左の縁のつまみで段の幅を変えられ、動画も広がる・見切れない', f2.dW>f.dW+120 && f2.wW>f.wW+100 && f2.wBot<=f2.dBot+1 && Math.abs(f2.ratio-16/9)<0.03, {f,f2});
  ok('⑫ PC: 幅をこの端末に覚える', Math.abs((await page.evaluate(()=>JSON.parse(localStorage.getItem('wk_mmDock')||'{}').w))-f2.dW)<3);
  await ctx.close();
}
// ⑥c 再生の段の中身はループとブックマークだけ（v53.151・オーナー決定 mock-mm-dock.html）
//    ブックマークはライブラリの動画のものを毎回読む（前は付けた瞬間に写して持ち、後から足したものが出ず、ここで足すと古い写しで書き直していた）
{ const many=Array.from({length:14},(_,i)=>({time:100+i*10,label:'追加'+i}));
  const {ctx,page}=await open({width:1280,height:640},{mode:'mind',name:'D',abState:{n2:{a:10,b:20,looping:false,bookmarks:[{a:3,label:'古い写し'}]},n3:{bookmarks:[{a:5,label:'ノードの分'}]}},
    nodes:[{id:'n1',x:0,y:0,name:'中心'},{id:'n2',x:0,y:0,name:'V',content:{type:'video',videoId:'dQw4w9WgXcQ',platform:'youtube',ytId:'dQw4w9WgXcQ'}},
      {id:'n3',x:0,y:0,name:'W',content:{type:'video',videoId:'zzzzzzzzzzz',platform:'youtube',ytId:'zzzzzzzzzzz'}}],
    edges:[{id:'e1',from:'n1',to:'n2',label:''},{id:'e2',from:'n1',to:'n3',label:''}]});
  await page.evaluate(m=>{ window.videos=[{id:'v1',ytId:'dQw4w9WgXcQ',title:'動画1',pt:'youtube',bookmarks:[{time:3,label:'b',star:2},{time:40,label:'c'}].concat(m),bmDividers:[{time:30,label:'後半'}]}];
    window.wkDrills={list:()=>[{id:'d1',vid:'v1',title:'スイープ練習',a:10,b:20},{id:'d2',vid:'v1',title:'別のループ',a:50,b:60},{id:'d3',vid:'other',title:'ほかの動画',a:1,b:2}]};
    window.__t=0; window.__seeks=[]; window.__dsave=0; window.debounceSave=()=>{window.__dsave++;}; window.openVPanel=id=>{window.__opened=id;}; }, many);
  await page.click('.mm-node[data-id="n2"] .mm-vplay'); await page.waitForTimeout(650);
  await page.evaluate(()=>{ window._fcVidKit.time=()=>window.__t; window._fcVidKit.seek=(id,x)=>{window.__t=x; window.__seeks.push(x);}; });
  const L=()=>page.evaluate(()=>{ const b=document.getElementById('mm-dlist'); return { loops:[...b.querySelectorAll('.vp-loop-row')].map(r=>r.querySelector('b').textContent+(r.querySelector('.mm-dmine')?'*':'')+(r.querySelector('.vp-loop-t.on')?'!':'')),
    rows:[...b.querySelectorAll('.mm-dbm, .mm-ddiv')].map(r=>r.classList.contains('mm-ddiv')?'|'+r.textContent:(r.querySelector('.vp-bm-ttl')?.textContent||'')+(r.querySelector('.mm-dstar')?.textContent||'')+(r.classList.contains('now')?'@':'')),
    hidden:[...document.querySelectorAll('#mm-dock .ab-section,#mm-dock .bm-section,#mm-dock .node-hdr')].every(e=>e.offsetParent===null), vp:getComputedStyle(document.getElementById('mm-dock-vp')).display!=='none' }; });
  let l=await L();
  ok('⑥c 動画の下はループとブックマークだけ（前の部品のループ再生・ブックマークの欄・見出しは出ない）・「動画パネルで開く」が見出しに', l.hidden && l.vp, l);
  ok('⑥c ブックマークはライブラリの動画のもの（ノードの古い写しは出ない）・星・仕切りは「その時刻以降の最初のブックマークの直前」', l.rows.slice(0,4).join()==='b★★,|後半,c,追加0' && !l.rows.some(r=>r.includes('古い写し')), l.rows.slice(0,5));
  ok('⑥c ループはこの動画のループだけ・ノードの区間と同じものに「このノード」', JSON.stringify(l.loops)==='["スイープ練習*","別のループ"]', l.loops);
  await page.evaluate(()=>window.videos[0].bookmarks.splice(2,0,{time:20,label:'後から'})); await page.waitForTimeout(700);
  l=await L(); ok('⑥c 開いている間に動画パネル等で足したブックマークも出る', l.rows.slice(0,3).join()==='b★★,後から,|後半', l.rows.slice(0,4));
  await page.evaluate(()=>{ window.__t=25.37; }); await page.click('#mm-dlist .mm-dadd'); await page.waitForTimeout(150);
  ok('⑥c ＋ 今の位置で名前の欄が開く', await page.evaluate(()=>document.activeElement?.classList.contains('mm-dname')));
  await page.keyboard.type('足した'); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  const bms=await page.evaluate(()=>window.videos[0].bookmarks.map(b=>b.time+':'+b.label));
  ok('⑥c 足すのはライブラリの動画に1件だけ・前からあるブックマーク（後から足した分も）は1つも消えない', bms.length===18 && bms.slice(0,4).join()==='3:b,20:後から,25.3:足した,40:c' && await page.evaluate(()=>window.__dsave)>=1, bms.slice(0,5));
  await page.click('#mm-dlist .mm-dbm[data-t="40"] .mm-dt'); await page.waitForTimeout(150);
  ok('⑥c 時刻を押すとその位置へ', await page.evaluate(()=>window.__seeks.at(-1))===40);
  await page.evaluate(()=>{ window.__t=41; }); await page.waitForTimeout(650);
  l=await L(); ok('⑥c 再生中のブックマークに色（0.5秒ごと）', l.rows.filter(r=>r.endsWith('@')).join()==='c@', l.rows.slice(0,6));
  await page.click('#mm-dlist .vp-loop-t[data-la="50"]'); await page.waitForTimeout(150);
  if(process.env.SHOT) await page.screenshot({path:`${process.env.SHOT}/mm-dock-list.png`});
  l=await L(); ok('⑥c ↻ でその区間をくり返す（頭へ飛ぶ・ノードの区間になる）', await page.evaluate(()=>window.__seeks.at(-1))===50 && JSON.stringify(l.loops)==='["スイープ練習","別のループ*!"]', l.loops);
  await page.click('#mm-dlist .vp-loop-t[data-la="50"]'); await page.waitForTimeout(150);
  l=await L(); ok('⑥c もう一度押すと止まる', JSON.stringify(l.loops)==='["スイープ練習","別のループ*"]', l.loops);
  const fi=await page.evaluate(()=>{ const d=document.getElementById('mm-dock').getBoundingClientRect(), w=document.querySelector('#mm-dock .node-yt-div').getBoundingClientRect(), b=document.getElementById('mm-dlist'), br=b.getBoundingClientRect();
    return { dBot:d.bottom, wBot:w.bottom, lTop:br.top, lBot:br.bottom, lH:br.height, sh:b.scrollHeight, ch:b.clientHeight }; });
  ok('⑥c 低い画面でも、動画の下の欄は段の中に収まり、その中だけでスクロールする（見切れない）', fi.lBot<=fi.dBot+1 && fi.wBot<=fi.lTop+1 && fi.lH>=140 && fi.sh>fi.ch, fi);
  // 畳む（v53.154・オーナー「ブックマーク、ループそれぞれたためるように」）
  const vh0=await page.evaluate(()=>document.querySelector('#mm-dock .node-yt-div').getBoundingClientRect().height);
  await page.evaluate(()=>{ window.__t=41; }); await page.click('#mm-dlist .mm-dfold[data-fold="bm"]'); await page.waitForTimeout(200);
  let fo=await page.evaluate(()=>({ rows:document.querySelectorAll('#mm-dlist .mm-dbm').length, loops:document.querySelectorAll('#mm-dlist .vp-loop-row').length,
    sum:document.querySelector('#mm-dlist .mm-dsec .mm-dn')?.textContent||'', btn:document.querySelector('#mm-dlist .mm-dfold[data-fold="bm"]').textContent,
    pref:JSON.parse(localStorage.getItem('wk_mmDockFold')||'{}'), vh:document.querySelector('#mm-dock .node-yt-div').getBoundingClientRect().height }));
  ok('⑥c ブックマークを − で畳める（行が消え ＋ に・件数と再生中の名前・ループはそのまま）・この端末に覚える', fo.rows===0 && fo.loops===2 && fo.btn==='＋' && /18件/.test(fo.sum) && /0:40 c/.test(fo.sum) && fo.pref.bm===true && fo.pref.lp===false, fo);
  await page.click('#mm-dlist .mm-dfhit[data-fold="lp"]'); await page.waitForTimeout(200);
  fo=await page.evaluate(()=>({ loops:document.querySelectorAll('#mm-dlist .vp-loop-row').length, pref:JSON.parse(localStorage.getItem('wk_mmDockFold')||'{}'), vh:document.querySelector('#mm-dock .node-yt-div').getBoundingClientRect().height, vw:document.querySelector('#mm-dock .node-yt-div').getBoundingClientRect().width, dw:document.getElementById('mm-dock-body').clientWidth,
    dBot:document.getElementById('mm-dock').getBoundingClientRect().bottom, lBot:document.getElementById('mm-dlist').getBoundingClientRect().bottom }));
  ok('⑥c ループも畳める（名前を押しても）・両方畳むと動画が大きくなる（横幅いっぱいならそこまで）・下は切れない', fo.loops===0 && fo.pref.lp===true && (fo.vh>vh0+20 || fo.vw>=fo.dw-2) && fo.lBot<=fo.dBot+1, {vh0,...fo});
  await page.click('#mm-dock-x'); await page.waitForTimeout(250); await page.click('.mm-node[data-id="n2"] .mm-vplay'); await page.waitForTimeout(650);
  await page.evaluate(()=>{ window._fcVidKit.time=()=>window.__t; window._fcVidKit.seek=(id,x)=>{window.__t=x; window.__seeks.push(x);}; });
  ok('⑥c 開き直しても畳んだまま', await page.evaluate(()=>document.querySelectorAll('#mm-dlist .mm-dbm, #mm-dlist .vp-loop-row').length===0));
  await page.click('#mm-dlist .mm-dadd'); await page.waitForTimeout(150);
  ok('⑥c 畳んでいても ＋ 今の位置で足すとブックマークが開いて名前を打てる', await page.evaluate(()=>document.activeElement?.classList.contains('mm-dname')));
  await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  await page.click('#mm-dlist .mm-dfold[data-fold="lp"]'); await page.waitForTimeout(150);
  ok('⑥c ＋ で開く', await page.evaluate(()=>document.querySelectorAll('#mm-dlist .vp-loop-row').length===2 && document.querySelectorAll('#mm-dlist .mm-dbm').length>0));
  ok('⑥c 畳むのは画面の中だけ（マップの保存を呼ばない）', !JSON.stringify(await page.evaluate(()=>window.__saves)).includes('mmDockFold'));
  ok('⑥c ブックマークが上・ループが下', await page.evaluate(()=>[...document.querySelectorAll('#mm-dlist .mm-dlbl')].map(e=>e.textContent).join()==='🔖 ブックマーク,↻ ループ'));
  await page.evaluate(()=>{ window.__t=33; window.__vpat=null; window.vpOpenAt=(id,t)=>{window.__vpat=[id,t];}; });
  await page.click('#mm-dock-vp'); await page.waitForTimeout(300);
  ok('⑥c 「動画パネルで開く」で段を閉じて（マップの動画を止めて）、段で見ていた位置からライブラリの動画パネル', JSON.stringify(await page.evaluate(()=>window.__vpat))==='["v1",33]' && await page.evaluate(()=>!document.getElementById('mm-overlay').classList.contains('mm-docked') && !document.querySelector('#mm-dock .node-yt-div')));
  await page.evaluate(()=>{ delete window.vpOpenAt; });
  // ライブラリに無い動画は書く先が無いので、今までどおりノードの中のブックマーク
  await page.click('.mm-node[data-id="n3"] .mm-vplay'); await page.waitForTimeout(650);
  await page.evaluate(()=>{ window._fcVidKit.time=()=>7; window._fcVidKit.seek=()=>{}; });
  l=await L(); ok('⑥c ライブラリに無い動画はノードの中のブックマーク・「動画パネルで開く」は出ない', l.rows.join().replace('@','')==='ノードの分' && !l.vp, l);
  await page.click('#mm-dlist .mm-dadd'); await page.keyboard.type('n3に'); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  await page.click('#mm-dock-x'); await page.waitForTimeout(200);
  await closeEd(page); const sv=await last(page);
  ok('⑥c ライブラリに無い動画で足した分はノードの中に入る', JSON.stringify(sv.abState.n3.bookmarks.map(b=>b.label))==='["ノードの分","n3に"]', sv.abState.n3);
  ok('⑥c ライブラリの動画のノードの古い写しは書き換えない・止めたループの区間はノードに残る', JSON.stringify(sv.abState.n2.bookmarks)==='[{"a":3,"label":"古い写し"}]' && sv.abState.n2.a===50 && sv.abState.n2.b===60 && !sv.abState.n2.looping, sv.abState.n2);
  await ctx.close();
}
// ⑥c スマホ: 両方畳むと、空いたぶん動画が大きくなる（v53.154）
{ const {ctx,page}=await open({width:390,height:760},{mode:'mind',name:'P',abState:{},nodes:[{id:'n1',x:0,y:0,name:'中心'},{id:'n2',x:0,y:0,name:'V',content:{type:'video',videoId:'dQw4w9WgXcQ',platform:'youtube',ytId:'dQw4w9WgXcQ'}}],edges:[{id:'e1',from:'n1',to:'n2',label:''}]});
  await page.evaluate(()=>{ window.videos=[{id:'v1',ytId:'dQw4w9WgXcQ',title:'動画1',pt:'youtube',bookmarks:Array.from({length:12},(_,i)=>({time:i*10,label:'b'+i}))}]; window.wkDrills={list:()=>[{id:'d1',vid:'v1',title:'L',a:1,b:9}]}; });
  await page.click('.mm-node[data-id="n2"] .mm-vplay'); await page.waitForTimeout(650);
  const m=()=>page.evaluate(()=>{ const w=document.querySelector('#mm-dock .node-yt-div').getBoundingClientRect(), d=document.getElementById('mm-dock').getBoundingClientRect(), l=document.getElementById('mm-dlist').getBoundingClientRect(); return {vh:w.height, wBot:w.bottom, lTop:l.top, lBot:l.bottom, dBot:d.bottom}; });
  const a=await m();
  await page.click('#mm-dlist .mm-dfold[data-fold="bm"]'); await page.click('#mm-dlist .mm-dfold[data-fold="lp"]'); await page.waitForTimeout(250);
  const c=await m();
  if(process.env.SHOT) await page.screenshot({path:`${process.env.SHOT}/mm-dock-fold-390.png`});
  ok('⑥c 390px: 両方畳むと動画が大きくなり、見出しは段の中に残る', c.vh>a.vh+30 && c.wBot<=c.lTop+1 && c.lBot<=c.dBot+1, {a,c});
  await ctx.close();
}
// ⑬ 見た目と設定（v53.100）: 文字・形・塗り・枝の色と太さ・背景・すべて畳む／開く・枝のコピー／貼り付け・独立ノード
{ const data={mode:'mind',name:'S',abState:{n3:{a:1,b:5,bookmarks:[{a:2,label:'bm'}]}},nodes:[
    {id:'n1',x:0,y:0,name:'中心'},{id:'n2',x:0,y:0,name:'A',future:'keep'},{id:'n3',x:0,y:0,name:'A1'},{id:'n4',x:0,y:0,name:'B'},{id:'n5',x:0,y:0,name:'B1'}],
   edges:[{id:'e1',from:'n1',to:'n2',label:''},{id:'e2',from:'n2',to:'n3',label:''},{id:'e3',from:'n1',to:'n4',label:''},{id:'e4',from:'n4',to:'n5',label:''},{id:'e5',from:'n3',to:'n5',label:'関係',rel:true}]};
  const {ctx,page}=await open({width:1280,height:820},data);
  await page.evaluate(()=>localStorage.removeItem('wk_mmClip'));
  const vbefore=await page.evaluate(()=>JSON.stringify(window.videos||null));
  await page.click('.mm-node[data-id="n2"] .mm-lbl'); await page.waitForTimeout(80);
  await page.click('#mm-set-btn'); await page.waitForTimeout(80);
  ok('⑬ ⚙ 設定でパネルが開く（ノード・マップのタブ）', await page.evaluate(()=>document.getElementById('mm-set').classList.contains('open') && document.querySelectorAll('#mm-set [data-tab]').length===2));
  const clk=sel=>page.click('#mm-set '+sel).then(()=>page.waitForTimeout(60));
  await clk('[data-f="fs"][data-v="22"]'); await clk('[data-f="bold"]'); await clk('[data-f="shape"][data-v="pill"]');
  await clk('[data-f="fill"][data-v="#d0ebff"]'); await clk('[data-f="bc"][data-v="#e03131"]'); await clk('[data-f="bw"][data-v="3"]');
  const st=await page.evaluate(()=>{ const el=document.querySelector('.mm-node[data-id="n2"]'), cs=getComputedStyle(el);
    const p=id=>{ const e=document.querySelector(`#mm-tree-g [data-to="${id}"]`); if(!e) return null; const c=getComputedStyle(e); return [c.stroke,c.strokeWidth]; };
    return { fs:cs.fontSize, fw:cs.fontWeight, bg:cs.backgroundColor, br:parseFloat(cs.borderTopLeftRadius), a:p('n2'), a1:p('n3'), b:p('n4') }; });
  ok('⑬ 文字の大きさ・太字・丸・塗りがノードに出る', st.fs==='22px' && +st.fw>=700 && st.br>15 && st.bg==='rgb(208, 235, 255)', st);
  ok('⑬ 枝の色・太さはその枝と下の枝（A→A1）に出て、ほかの枝（B）は今までどおり', st.a?.[0]==='rgb(224, 49, 49)' && st.a?.[1]==='3px' && st.a1?.[0]==='rgb(224, 49, 49)' && st.b?.[0]!=='rgb(224, 49, 49)', st);
  await clk('[data-tab="map"]'); await clk('[data-f="bg"][data-v="#fff9db"]');
  ok('⑬ 背景色がマップに出る', await page.evaluate(()=>getComputedStyle(document.getElementById('mm-wrap')).backgroundColor==='rgb(255, 249, 219)'));
  await clk('[data-act="foldall"]');
  ok('⑬ すべて畳む: 中心の子だけが見える（A・B は畳まれる）', JSON.stringify((await labels(page)).sort())===JSON.stringify(['A','B','中心'].sort()), await labels(page));
  await clk('[data-act="openall"]');
  ok('⑬ すべて開く: 全部見える', (await labels(page)).length===5, await labels(page));
  // コピー → B の下に貼り付け（選んでいるノードをもう一度押すと名前の入力になるので、先にほかを選ぶ）
  await page.click('.mm-node[data-id="n5"] .mm-lbl'); await page.waitForTimeout(60);
  await page.click('.mm-node[data-id="n2"] .mm-lbl'); await page.waitForTimeout(60);
  await page.keyboard.press('Control+c'); await page.waitForTimeout(60);
  await page.click('.mm-node[data-id="n4"] .mm-lbl'); await page.waitForTimeout(60);
  await page.keyboard.press('Control+v'); await page.waitForTimeout(250);
  ok('⑬ ⌘/Ctrl+C → ⌘/Ctrl+V で枝（A と A1）が B の下に増える', (await labels(page)).filter(x=>x==='A').length===2 && (await labels(page)).filter(x=>x==='A1').length===2, await labels(page));
  await clk('[data-act="float"]'); await page.keyboard.type('独立'); await page.keyboard.press('Escape'); await page.waitForTimeout(80);
  await closeEd(page);
  const s=await last(page);
  const As=s.nodes.filter(n=>n.name==='A'), A1s=s.nodes.filter(n=>n.name==='A1');
  const par=to=>s.edges.find(e=>!e.rel&&e.to===to)?.from;
  const cp=As.find(n=>n.id!=='n2'), cp1=A1s.find(n=>n.id!=='n3');
  ok('⑬ 貼り付けたものは新しい id・B の子・中の親子も写る・見た目と知らない欄も写る', cp && cp1 && par(cp.id)==='n4' && par(cp1.id)===cp.id && cp.fs===22 && cp.bc==='#e03131' && cp.future==='keep', {cp,cp1});
  ok('⑬ 貼り付けた動画のループ・ブックマーク（abState）も新しい id で写り、元はそのまま', s.abState[cp1?.id]?.bookmarks?.[0]?.label==='bm' && s.abState.n3?.bookmarks?.[0]?.label==='bm');
  ok('⑬ 元の枝・線（関係線も）は1つも消えない', ['n1','n2','n3','n4','n5'].every(id=>s.nodes.some(n=>n.id===id)) && ['e1','e2','e3','e4','e5'].every(id=>s.edges.some(e=>e.id===id)) && s.nodes.find(n=>n.id==='n2').future==='keep', s.edges);
  const fl=s.nodes.find(n=>n.name==='独立');
  ok('⑬ 独立したノードは親の無いノードとして保存される', fl && !s.edges.some(e=>e.to===fl.id), fl);
  ok('⑬ 見た目はノードの欄（fs・bold・shape・fill・bc・bw）・背景はブロックの mapBg', (()=>{ const a=s.nodes.find(n=>n.id==='n2'); return a.fs===22&&a.bold===true&&a.shape==='pill'&&a.fill==='#d0ebff'&&a.bc==='#e03131'&&a.bw===3 && s.mapBg==='#fff9db'; })(), s.nodes.find(n=>n.id==='n2'));
  ok('⑬ 指定していないノードには見た目の欄を書かない（前の版と同じ形）', ['fs','bold','shape','fill','bc','bw','align'].every(f=>!(f in s.nodes.find(n=>n.id==='n5'))));
  ok('⑬ 動画のデータ（window.videos）を変えない', await page.evaluate(v=>JSON.stringify(window.videos||null)===v, vbefore));
  // 開き直すと同じ・↶ で見た目が戻る
  await page.evaluate(d=>{ window.fcOpenEditor(d, out=>window.__saves.push(JSON.parse(JSON.stringify(out)))); }, {...s, mode:'mind'}); await page.waitForTimeout(300);
  ok('⑬ 開き直しても見た目と背景が出る', await page.evaluate(()=>getComputedStyle(document.querySelector('.mm-node[data-id="n2"]')).fontSize==='22px' && getComputedStyle(document.getElementById('mm-wrap')).backgroundColor==='rgb(255, 249, 219)'));
  await page.click('.mm-node[data-id="n2"] .mm-lbl'); await page.waitForTimeout(60);
  await page.click('#mm-set-btn'); await page.waitForTimeout(60); await page.click('#mm-set [data-tab="node"]'); await page.waitForTimeout(40);
  await clk('[data-f="fill"][data-v=""]');
  ok('⑬ 塗りを「なし」にすると欄を消す', await page.evaluate(()=>getComputedStyle(document.querySelector('.mm-node[data-id="n2"]')).backgroundColor!=='rgb(208, 235, 255)'));
  await page.keyboard.press('Control+z'); await page.waitForTimeout(60);
  ok('⑬ ↶ で塗りが戻る', await page.evaluate(()=>getComputedStyle(document.querySelector('.mm-node[data-id="n2"]')).backgroundColor==='rgb(208, 235, 255)'));
  await page.setViewportSize({width:390,height:760}); await page.waitForTimeout(150);
  ok('⑬ 設定パネルの中のボタン・説明がパネルの右からはみ出さない（v53.107: マトリックス・ツリー表が切れて見えなかった）', await page.evaluate(()=>{ const s=document.getElementById('mm-set'),R=s.getBoundingClientRect(); return s.scrollWidth<=s.clientWidth+1 && [...s.querySelectorAll('button,p')].every(e=>e.getBoundingClientRect().right<=R.right+1) && !!s.querySelector('[data-f="ly"][data-v="matrix"]'); }));
  ok('⑬ スマホ幅でも設定パネルが画面に収まる', await page.evaluate(()=>{ const r=document.getElementById('mm-set').getBoundingClientRect(); return r.left>=0 && r.right<=innerWidth; }));
  await ctx.close();
}
// ⑭ 表で見る（v53.101）: 1ノード1行・字下げ・名前とメモを直す・Tab/Enter で作る・↑↓で選ぶ・画面の中だけ
{ const data={mode:'mind',name:'T',abState:{},nodes:[
    {id:'n1',x:0,y:0,name:'中心'},{id:'n2',x:0,y:0,name:'A',collapsed:true},{id:'n3',x:0,y:0,name:'A1'},{id:'n4',x:0,y:0,name:'B',content:{type:'text',text:'本文'}}],
   edges:[{id:'e1',from:'n1',to:'n2',label:''},{id:'e2',from:'n2',to:'n3',label:''},{id:'e3',from:'n1',to:'n4',label:''}]};
  const {ctx,page}=await open({width:1280,height:820},data);
  await page.click('#mm-tbl-btn'); await page.waitForTimeout(120);
  const rows=()=>page.$$eval('#mm-table tr[data-id]',t=>t.map(r=>[r.dataset.id,r.querySelector('.mm-tn').innerText,r.querySelector('.mm-tind').offsetWidth]));
  let r=await rows();
  ok('⑭ 表: 全部のノードが木の順で1行ずつ（畳んだ枝の中も）・字下げで親子', JSON.stringify(r.map(x=>x[1]))===JSON.stringify(['中心','A','A1','B']) && r[0][2]===0 && r[1][2]===18 && r[2][2]===36, r);
  ok('⑭ 表: 付けたもの（💬 本文）が出る', await page.evaluate(()=>document.querySelector('#mm-table tr[data-id="n4"] .mm-ta')?.innerText.includes('本文')));
  await page.click('#mm-table tr[data-id="n2"] .mm-tn'); await page.click('#mm-table tr[data-id="n2"] .mm-tn'); await page.waitForTimeout(60);
  await page.keyboard.press('Control+a'); await page.keyboard.type('Aの新名');
  await page.keyboard.press('Tab'); await page.keyboard.type('A2'); await page.keyboard.press('Escape'); await page.waitForTimeout(80);
  r=await rows();
  ok('⑭ 表: 名前を直し、Tab で子を作って名前を打てる', r.some(x=>x[1]==='Aの新名') && r.some(x=>x[1]==='A2' && x[2]===36), r);
  await page.keyboard.press('ArrowUp'); await page.waitForTimeout(40);
  ok('⑭ 表: ↑ で上の行を選ぶ', await page.evaluate(()=>document.querySelector('#mm-table tr.sel .mm-tn')?.innerText)==='A1');
  await page.click('#mm-table tr[data-id="n3"] .mm-tm'); await page.keyboard.type('三角から'); await page.click('#mm-table tr[data-id="n1"] .mm-tc-name'); await page.waitForTimeout(60);
  await page.click('#mm-tbl-btn'); await page.waitForTimeout(250);
  ok('⑭ マップに戻ると表は隠れ、マップが出る', await page.evaluate(()=>getComputedStyle(document.getElementById('mm-table')).display==='none' && getComputedStyle(document.getElementById('mm-wrap')).visibility==='visible'));
  await closeEd(page);
  const s=await last(page); const n=id=>s.nodes.find(x=>x.id===id);
  ok('⑭ 表で直した名前・メモ・作った子が保存される（新しい子は A の下）', n('n2').name==='Aの新名' && n('n3').comment==='三角から' && s.edges.some(e=>e.from==='n2' && s.nodes.find(x=>x.id===e.to)?.name==='A2'), s);
  ok('⑭ 表は保存しない（画面の中だけ）・子を足した枝は開く（マップと同じ）', !JSON.stringify(s).includes('table') && !n('n2').collapsed);
  await page.setViewportSize({width:390,height:760});
  await page.evaluate(d=>window.fcOpenEditor(d,()=>{}), data); await page.waitForTimeout(200);
  await page.click('#mm-more'); await page.waitForTimeout(80); await page.click('#mm-menu >> text=表で見る'); await page.waitForTimeout(120); // スマホは ⋯ の中（v53.167）
  ok('⑭ スマホ幅: 表は画面の中（横にはみ出しても表の中で動くだけ）', await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth && document.getElementById('mm-table').getBoundingClientRect().right<=innerWidth));
  await ctx.close();
}
// ⑮ 枝ごとの並べ方（v53.102）: ly = right / down / timeline / list / matrix。下の枝に受け継ぐ・重ならない
{ const mk=(ly)=>({mode:'mind',name:'L',abState:{},nodes:[
    {id:'n1',x:0,y:0,name:'中心'},{id:'n2',x:0,y:0,name:'ガード',...(ly?{ly}:{})},
    {id:'a',x:0,y:0,name:'クローズド'},{id:'b',x:0,y:0,name:'ハーフ'},{id:'c',x:0,y:0,name:'デラヒーバ'},
    {id:'a1',x:0,y:0,name:'三角絞め'},{id:'a2',x:0,y:0,name:'腕十字'},{id:'b1',x:0,y:0,name:'スイープ'},{id:'n3',x:0,y:0,name:'パス'}],
   edges:[['n1','n2'],['n2','a'],['n2','b'],['n2','c'],['a','a1'],['a','a2'],['b','b1'],['n1','n3']].map(([f,t],i)=>({id:'e'+i,from:f,to:t,label:''}))});
  const geo=p=>p.evaluate(()=>Object.fromEntries([...document.querySelectorAll('.mm-node')].map(e=>{const r=e.getBoundingClientRect();return [e.dataset.id,{x:r.left,y:r.top,w:r.width,h:r.height,cx:r.left+r.width/2,cy:r.top+r.height/2}]})));
  const overlap=g=>{const v=Object.entries(g);let n=0;for(let i=0;i<v.length;i++)for(let j=i+1;j<v.length;j++){const A=v[i][1],B=v[j][1];if(A.x<B.x+B.w-1&&B.x<A.x+A.w-1&&A.y<B.y+B.h-1&&B.y<A.y+A.h-1)n++;}return n;};
  const res={};
  for (const ly of ['down','timeline','list','matrix']){
    const {ctx,page}=await open({width:1280,height:820},mk(ly)); await page.waitForTimeout(300);
    const g=await geo(page); res[ly]=g;
    ok(`⑮ ${ly}: ノードが重ならない`, overlap(g)===0, g);
    if (ly==='down'){
      ok('⑮ 組織図: 子は親の下に横に並ぶ（横から入る枝は左に寄せ、親からの線が子の上を横切らない）', [g.a,g.b,g.c].every(k=>k.y>g.n2.y+g.n2.h) && g.a.x<g.b.x && g.b.x<g.c.x && Math.abs(g.n2.x-Math.min(g.a.x,g.a1.x))<3, g);
      ok('⑮ 組織図は孫にも受け継ぐ（三角絞め・腕十字はクローズドの下に横）', g.a1.y>g.a.y+g.a.h && Math.abs(g.a1.y-g.a2.y)<2 && g.a1.x<g.a2.x, g);
      ok('⑮ 組織図の線は縦向き（親の下から子の上へ）', await page.evaluate(()=>document.querySelector('#mm-tree-g [data-to="a"]').dataset.lk==='down'));
    }
    if (ly==='timeline'){
      ok('⑮ タイムライン: 子は親の右に1列（中心の高さがそろう）', Math.abs(g.a.cy-g.n2.cy)<2 && Math.abs(g.b.cy-g.n2.cy)<2 && g.a.x>g.n2.x+g.n2.w && g.b.x>g.a.x+g.a.w && g.c.x>g.b.x, g);
      ok('⑮ タイムラインの孫は、その下にツリー表で垂れる', g.a1.y>g.a.y+g.a.h && g.a2.y>g.a1.y && g.a1.x>g.a.x && g.a1.x<g.a.x+40, g);
    }
    if (ly==='list'){
      ok('⑮ ツリー表: 子は親の下に縦に並び、字下げ', g.a.y>g.n2.y && g.a.x>g.n2.x+10 && Math.abs(g.a.x-g.b.x)<2 && g.b.y>g.a2.y && g.c.y>g.b1.y, g);
      ok('⑮ ツリー表の線はかぎ形', await page.evaluate(()=>/L/.test(document.querySelector('#mm-tree-g [data-to="b"]').getAttribute('d'))));
    }
    if (ly==='matrix'){
      ok('⑮ マトリックス（mukuri と同じ格子）: 子は左端の行の見出しとして縦に並び、孫はその行の右のマスに縦に積む', Math.abs(g.a.x-g.b.x)<2 && Math.abs(g.b.x-g.c.x)<2 && g.b.y>g.a.y && g.c.y>g.b.y && g.a1.x>g.a.x+g.a.w && Math.abs(g.a1.x-g.a2.x)<2 && g.a2.y>g.a1.y && Math.abs(g.b1.x-g.a1.x)<2, g);
      ok('⑮ マトリックス: 格子（題・列の見出し・マス）が描かれ、行・マスへの線は出さない', await page.evaluate(()=>!!document.querySelector('.mm-grid[data-gid="n2"] .mm-glab') && document.querySelectorAll('.mm-grid[data-gid="n2"] .mm-grow').length===3 && !document.querySelector('#mm-tree-g [data-to="a"]') && !document.querySelector('#mm-tree-g [data-to="a1"]')));
    }
    ok(`⑮ ${ly}: 並べ方の無い枝（パス）は今までどおり中心の右`, g.n3.x>g.n1.x+g.n1.w, g);
    if (ly==='down'){ await page.evaluate(()=>{ document.body.style.zoom='1'; }); }
    await closeEd(page);
    ok(`⑮ ${ly}: 開いて閉じるだけでは書かない（並べ方で保存しない）`, await page.evaluate(()=>window.__saves.length===0));
    await ctx.close();
  }
  // 設定パネルから変えられる・左右へでも左側で重ならない・↶ で戻る
  const {ctx,page}=await open({width:1280,height:820},{...mk(''),layout:'both'});
  await page.click('.mm-node[data-id="n2"] .mm-lbl'); await page.click('#mm-set-btn'); await page.waitForTimeout(60);
  await page.click('#mm-set [data-f="ly"][data-v="down"]'); await page.waitForTimeout(300);
  let g=await geo(page);
  ok('⑮ 設定パネルの「組織図」で並べ方が変わる', [g.a,g.b,g.c].every(k=>k.y>g.n2.y+g.n2.h), g);
  ok('⑮ 左右へでもノードが重ならない', overlap(g)===0, g);
  await page.click('.mm-node[data-id="n3"] .mm-lbl'); await page.waitForTimeout(40); await page.click('#mm-set [data-f="ly"][data-v="list"]'); await page.waitForTimeout(250);
  g=await geo(page); ok('⑮ 左側の枝でも重ならない', overlap(g)===0, g);
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  g=await geo(page); ok('⑮ ↶ で今までの並びに戻る', g.a.x>g.n2.x+g.n2.w, g);
  await ctx.close();
}
// ⑯ ドラッグはいつも自由に動かす（v53.103・オーナー決定 A）: 自動の並び（右へ）で空いた所に落とすと、その場で自由配置になり、
//    ほかのノードは見えていた位置のまま・動かした枝だけ動く。↶ で並べ方も位置も戻る。「右へ」で並べ直せる
{ const data={mode:'mind',name:'D',abState:{},nodes:[{id:'n1',x:0,y:0,name:'中心'},{id:'n2',x:0,y:0,name:'A'},{id:'n3',x:0,y:0,name:'A1'},{id:'n4',x:0,y:0,name:'B'}],
   edges:[{id:'e1',from:'n1',to:'n2',label:''},{id:'e2',from:'n2',to:'n3',label:''},{id:'e3',from:'n1',to:'n4',label:''}]};
  const {ctx,page}=await open({width:1280,height:820},data);
  const box=id=>page.evaluate(i=>{const r=document.querySelector(`.mm-node[data-id="${i}"]`).getBoundingClientRect();return {x:r.left,y:r.top,cx:r.left+r.width/2,cy:r.top+r.height/2};},id);
  const b0={n1:await box('n1'),n2:await box('n2'),n3:await box('n3'),n4:await box('n4')};
  await page.mouse.move(b0.n2.cx,b0.n2.cy); await page.mouse.down(); await page.mouse.move(b0.n2.cx+40,b0.n2.cy-60,{steps:5}); await page.mouse.move(b0.n2.cx+80,b0.n2.cy-180,{steps:8}); await page.mouse.up(); await page.waitForTimeout(300);
  const b1={n1:await box('n1'),n2:await box('n2'),n3:await box('n3'),n4:await box('n4')};
  ok('⑯ 右へのままでも、空いた所に落とすとその枝（A と A1）がそこへ動く', Math.abs((b1.n2.y-b0.n2.y)+180)<6 && Math.abs((b1.n3.y-b0.n3.y)-(b1.n2.y-b0.n2.y))<3, {b0,b1});
  ok('⑯ ほかのノード（中心・B）は見えていた位置のまま', Math.abs(b1.n1.y-b0.n1.y)<2 && Math.abs(b1.n4.y-b0.n4.y)<2 && Math.abs(b1.n4.x-b0.n4.x)<2, {b0,b1});
  ok('⑯ 並べ方が自由配置になる（ボタンも）', await page.evaluate(()=>document.getElementById('mm-ly-free').classList.contains('on')));
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  const b2={n2:await box('n2')};
  ok('⑯ ↶ 1回で並べ方（右へ）も位置も戻る', Math.abs(b2.n2.y-b0.n2.y)<2 && await page.evaluate(()=>document.getElementById('mm-ly-right').classList.contains('on')), {b0:b0.n2,b2});
  await page.keyboard.press('Control+Shift+z'); await page.waitForTimeout(250);
  await page.click('#mm-ly-right'); await page.waitForTimeout(300);
  const b3={n2:await box('n2')};
  ok('⑯ 「右へ」を押すと並べ直す', Math.abs(b3.n2.y-b0.n2.y)<2, {b0:b0.n2,b3});
  // 中心のテーマもドラッグできる（地図ごと動く）
  const c0=await box('n1'), a0=await box('n4');
  await page.mouse.move(c0.cx,c0.cy); await page.mouse.down(); await page.mouse.move(c0.cx+60,c0.cy+60,{steps:8}); await page.mouse.up(); await page.waitForTimeout(250);
  const c1=await box('n1'), a1=await box('n4');
  ok('⑯ 中心のテーマもドラッグで動かせる（下の枝も一緒）', c1.y-c0.y>50 && Math.abs((a1.y-a0.y)-(c1.y-c0.y))<3, {c0,c1,a0,a1});
  await closeEd(page); const s=await last(page);
  ok('⑯ 保存は layout:free と fx, fy（今までの自由配置と同じ形）', s.layout==='free' && s.nodes.every(n=>n.fx!=null&&n.fy!=null), s);
  await ctx.close();
}
// ⑰ 自由配置で付け替えると、重ならずに新しい親の横（今いる子の下）へ枝ごと並ぶ（v53.106・オーナーの画面: 落とした所に重なって残っていた）
{ const data={mode:'mind',name:'R',layout:'free',abState:{},nodes:[
    {id:'n1',x:0,y:0,fx:0,fy:0,name:'中心'},{id:'n2',x:0,y:0,fx:200,fy:-120,name:'くずし'},{id:'n3',x:0,y:0,fx:380,fy:-120,name:'右手：パンツグリップ'},
    {id:'n4',x:0,y:0,fx:380,fy:-60,name:'既にいる子'},{id:'n5',x:0,y:0,fx:200,fy:160,name:'抑えこまれた'},{id:'n6',x:0,y:0,fx:380,fy:160,name:'孫'}],
   edges:[['n1','n2'],['n2','n3'],['n3','n4'],['n1','n5'],['n5','n6']].map(([f,t],i)=>({id:'e'+i,from:f,to:t,label:''}))};
  const {ctx,page}=await open({width:1280,height:820},data);
  const bx=id=>page.evaluate(i=>{const r=document.querySelector(`.mm-node[data-id="${i}"]`).getBoundingClientRect();return {x:r.left,y:r.top,r:r.right,b:r.bottom,cx:r.left+r.width/2,cy:r.top+r.height/2};},id);
  const f=await bx('n5'), t=await bx('n3');
  await page.mouse.move(f.cx,f.cy); await page.mouse.down(); await page.mouse.move(f.cx+20,f.cy-20,{steps:3}); await page.mouse.move(t.cx,t.cy,{steps:10}); await page.mouse.up(); await page.waitForTimeout(300);
  const g=await page.evaluate(()=>Object.fromEntries([...document.querySelectorAll('.mm-node')].map(e=>{const r=e.getBoundingClientRect();return [e.dataset.id,{x:r.left,y:r.top,r:r.right,b:r.bottom}]})));
  let ov=0; const v=Object.values(g); for(let i=0;i<v.length;i++)for(let j=i+1;j<v.length;j++){const A=v[i],B=v[j]; if(A.x<B.r-1&&B.x<A.r-1&&A.y<B.b-1&&B.y<A.b-1) ov++;}
  ok('⑰ 付け替えた枝はどのノードとも重ならない', ov===0, g);
  ok('⑰ 新しい親の右・今いる子の下に並ぶ（孫もついてくる）', g.n5.x>g.n3.r && g.n5.y>=g.n4.b-1 && g.n6.x>g.n5.r-1, g);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(250);
  const back=await bx('n5'); ok('⑰ ↶ で元の親・元の位置に戻る', Math.abs(back.y-f.y)<2 && Math.abs(back.x-f.x)<2, {f,back});
  await ctx.close();
}
// ⑱ 自由配置でも、並べ方を選ぶとその枝だけ並べ直す（v53.109・オーナー「自由配置でもその枝だけ並べ直して」）
{ const data={mode:'mind',name:'F',layout:'free',abState:{},nodes:[
    {id:'n1',x:0,y:0,fx:0,fy:0,name:'中心'},{id:'n2',x:0,y:0,fx:200,fy:-40,name:'ガード'},
    {id:'a',x:0,y:0,fx:520,fy:-200,name:'クローズド'},{id:'b',x:0,y:0,fx:300,fy:180,name:'ハーフ'},{id:'c',x:0,y:0,fx:600,fy:60,name:'デラヒーバ'},
    {id:'a1',x:0,y:0,fx:700,fy:-260,name:'三角'},{id:'n3',x:0,y:0,fx:-300,fy:120,name:'パス'}],
   edges:[['n1','n2'],['n2','a'],['n2','b'],['n2','c'],['a','a1'],['n1','n3']].map(([f,t],i)=>({id:'e'+i,from:f,to:t,label:''}))};
  const {ctx,page}=await open({width:1280,height:820},data);
  const geo=()=>page.evaluate(()=>Object.fromEntries([...document.querySelectorAll('.mm-node')].map(e=>{const r=e.getBoundingClientRect();return [e.dataset.id,{x:r.left,y:r.top,w:r.width,h:r.height,b:r.bottom}]})));
  const g0=await geo();
  await page.click('.mm-node[data-id="n2"] .mm-lbl'); await page.click('#mm-set-btn'); await page.waitForTimeout(80);
  ok('⑱ 自由配置のときの説明は「選ぶとこの枝だけ並べ直します」', await page.evaluate(()=>document.getElementById('mm-set').textContent.includes('この枝だけ並べ直します')));
  await page.click('#mm-set [data-f="ly"][data-v="down"]'); await page.waitForTimeout(350);
  const g=await geo();
  ok('⑱ 自由配置のまま、その枝の子が親の下に横一列に並ぶ', [g.a,g.b,g.c].every(k=>k.y>g.n2.b) && Math.abs(g.a.y-g.b.y)<2 && Math.abs(g.b.y-g.c.y)<2 && g.a.x<g.b.x && g.b.x<g.c.x && g.a1.y>g.a.b, g);
  ok('⑱ 選んだノード自身とほかの枝（中心・パス）は動かない', ['n1','n2','n3'].every(k=>Math.abs(g[k].x-g0[k].x)<2&&Math.abs(g[k].y-g0[k].y)<2), {g0,g});
  ok('⑱ 線は縦向き（組織図の形）', await page.evaluate(()=>document.querySelector('#mm-tree-g [data-to="a"]').dataset.lk==='down'));
  ok('⑱ 並べ方は自由配置のまま', await page.evaluate(()=>document.getElementById('mm-ly-free').classList.contains('on')));
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  const g2=await geo(); ok('⑱ ↶ で元の位置に戻る', ['a','b','c'].every(k=>Math.abs(g2[k].x-g0[k].x)<2&&Math.abs(g2[k].y-g0[k].y)<2), {g0,g2});
  await page.keyboard.press('Control+Shift+z'); await page.waitForTimeout(250);
  await closeEd(page); const s=await last(page);
  ok('⑱ 保存は ly と、その枝の fx, fy だけ（ほかのノードの fx, fy は元のまま）', s.layout==='free' && s.nodes.find(n=>n.id==='n2').ly==='down' && ['n1','n3'].every(id=>{const a=s.nodes.find(n=>n.id===id), o=data.nodes.find(n=>n.id===id); return a.fx===o.fx&&a.fy===o.fy;}), s.nodes);
  await ctx.close();
}
// ⑲b 外のノード（ほかの枝・独立したノード）をドラッグでマスに入れる（v53.145・オーナー「既存のノードをマトリックスのセルの中に入れられない」）
for (const lay of ['free','right']) {
  const {ctx,page}=await open({width:1280,height:820},{mode:'mind',name:'X',layout:lay,abState:{},nodes:[
    {id:'n1',x:0,y:0,fx:0,fy:0,name:'中心'},{id:'m',x:0,y:0,fx:200,fy:-40,name:'表',ly:'matrix',matrixCols:['崩し','スイープ']},
    {id:'r1',x:0,y:0,name:'行A'},{id:'r2',x:0,y:0,name:'行B'},{id:'c1',x:0,y:0,name:'既にある',col:0},
    {id:'x',x:0,y:0,fx:200,fy:260,name:'外のノード'},{id:'xk',x:0,y:0,fx:360,fy:260,name:'その子'},
    {id:'f',x:0,y:0,fx:-200,fy:200,name:'独立'}],
    edges:[['n1','m'],['m','r1'],['m','r2'],['r1','c1'],['n1','x'],['x','xk']].map(([a,b],i)=>({id:'e'+i,from:a,to:b,label:''}))});
  const drag=async(id,row,j)=>{ const a=await page.evaluate(i=>{const r=document.querySelector(`.mm-node[data-id="${i}"]`).getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];},id);
    const t=await page.evaluate(([row,j])=>{const r=document.querySelector(`.mm-gc[data-row="${row}"][data-j="${j}"]`).getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];},[row,j]);
    await page.mouse.move(a[0],a[1]); await page.mouse.down(); await page.mouse.move(a[0]+15,a[1]+15,{steps:3}); await page.mouse.move(t[0],t[1],{steps:12}); await page.mouse.up(); await page.waitForTimeout(350); };
  const bad=await page.evaluate(()=>{const g=document.querySelector('.mm-grid').getBoundingClientRect(); return [...document.querySelectorAll('.mm-gc')].filter(c=>c.getBoundingClientRect().bottom>g.bottom+1).map(c=>[c.dataset.row,c.dataset.j,c.getBoundingClientRect().height|0]);});
  ok(`⑲b ${lay}: 空いたマスが格子の枠からはみ出さない（アプリ全体の .empty の余白が当たっていた）`, bad.length===0, bad);
  await drag('x','r2',1);
  await closeEd(page); let s=await last(page); const par=(s,i)=>s.edges.filter(e=>!e.rel&&e.to===i).map(e=>e.from);
  ok(`⑲b ${lay}: ほかの枝のノードを落としたマス（行B×スイープ）に入る・子もついてくる`, JSON.stringify(par(s,'x'))==='["r2"]' && s.nodes.find(n=>n.id==='x').col===1 && JSON.stringify(par(s,'xk'))==='["x"]', {px:par(s,'x'), col:s.nodes.find(n=>n.id==='x').col});
  await ctx.close();
  // 独立したノード・↶
  const o=await open({width:1280,height:820},{mode:'mind',name:'X',layout:lay,abState:{},nodes:[
    {id:'n1',x:0,y:0,fx:0,fy:0,name:'中心'},{id:'m',x:0,y:0,fx:200,fy:-40,name:'表',ly:'matrix',matrixCols:['崩し','スイープ']},
    {id:'r1',x:0,y:0,name:'行A'},{id:'c1',x:0,y:0,name:'既にある',col:0},{id:'f',x:0,y:0,fx:-200,fy:200,name:'独立'}],
    edges:[['n1','m'],['m','r1'],['r1','c1']].map(([a,b],i)=>({id:'e'+i,from:a,to:b,label:''}))});
  const pg=o.page; const before=await pg.evaluate(()=>1);
  const a=await pg.evaluate(()=>{const r=document.querySelector('.mm-node[data-id="f"]').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];});
  const t=await pg.evaluate(()=>{const r=document.querySelector('.mm-gc[data-row="r1"][data-j="1"]').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];});
  await pg.mouse.move(a[0],a[1]); await pg.mouse.down(); await pg.mouse.move(a[0]+15,a[1]+15,{steps:3}); await pg.mouse.move(t[0],t[1],{steps:12}); await pg.mouse.up(); await pg.waitForTimeout(350);
  ok(`⑲b ${lay}: 独立したノードもマスに入る`, await pg.evaluate(()=>{const g=document.querySelector('.mm-gc[data-row="r1"][data-j="1"]').getBoundingClientRect(), r=document.querySelector('.mm-node[data-id="f"]').getBoundingClientRect(); return r.left>=g.left-1&&r.right<=g.right+1&&r.top>=g.top-1&&r.bottom<=g.bottom+1;}));
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(300);
  await closeEd(pg); s=await last(pg);
  ok(`⑲b ${lay}: ↶ 1回で元に戻る（親なし・列なし）`, !s.edges.some(e=>e.to==='f') && s.nodes.find(n=>n.id==='f').col==null, s.edges);
  await o.ctx.close();
}
// ⑲c ドラッグ中の行き先（v53.146・オーナー「移動先のセルの色を変えるなどして分かりやすく」「セルに入れるのと、そのノードの後ろにつけるのの違いをはっきり」）
{ const {ctx,page}=await open({width:1280,height:820},{mode:'mind',name:'C',layout:'free',abState:{},nodes:[
    {id:'n1',x:0,y:0,fx:0,fy:0,name:'中心'},{id:'m',x:0,y:0,fx:200,fy:-40,name:'表',ly:'matrix',matrixCols:['崩し','スイープ']},
    {id:'r1',x:0,y:0,name:'行A'},{id:'r2',x:0,y:0,name:'行B'},{id:'c1',x:0,y:0,name:'既にある',col:0},
    {id:'x',x:0,y:0,fx:200,fy:300,name:'外のノード'},{id:'y',x:0,y:0,fx:420,fy:300,name:'もう一つ'}],
    edges:[['n1','m'],['m','r1'],['m','r2'],['r1','c1'],['n1','x'],['n1','y']].map(([a,b],i)=>({id:'e'+i,from:a,to:b,label:''}))});
  const ctr=sel=>page.evaluate(q=>{const r=document.querySelector(q).getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];},sel);
  const hold=async(from,to)=>{ await page.mouse.move(from[0],from[1]); await page.mouse.down(); await page.mouse.move(from[0]+15,from[1]+15,{steps:3}); await page.mouse.move(to[0],to[1],{steps:12}); await page.waitForTimeout(80); };
  const st=()=>page.evaluate(()=>({cells:[...document.querySelectorAll('.mm-gc.mm-gc-drop')].map(c=>c.dataset.row+':'+c.dataset.j), nodes:[...document.querySelectorAll('.mm-node.mm-drop')].map(n=>n.dataset.id), tip:(()=>{const t=document.getElementById('mm-drop-tip'); return t&&t.style.display!=='none'?t.textContent:'';})()}));
  await hold(await ctr('.mm-node[data-id="x"]'), await ctr('.mm-gc[data-row="r2"][data-j="1"]'));
  let a=await st(); ok('⑲c 空いたマスの上: そのマスだけ色が付き「マスに入れる：行B × スイープ」', JSON.stringify(a.cells)==='["r2:1"]' && !a.nodes.length && a.tip.includes('マスに入れる') && a.tip.includes('行B') && a.tip.includes('スイープ'), a);
  await page.mouse.move(...(await ctr('.mm-node[data-id="c1"]')),{steps:6}); await page.waitForTimeout(80);
  a=await st(); ok('⑲c マスの中のノードの上: そのノードに色・マスには色なし・「『既にある』の後ろにつなぐ（マスの中）」', !a.cells.length && JSON.stringify(a.nodes)==='["c1"]' && a.tip.includes('既にある') && a.tip.includes('後ろにつなぐ') && a.tip.includes('マスの中'), a);
  await page.mouse.up(); await page.waitForTimeout(350);
  ok('⑲c 離すと色と一言は消える', JSON.stringify(await st())==='{"cells":[],"nodes":[],"tip":""}', await st());
  await hold(await ctr('.mm-node[data-id="y"]'), await ctr('.mm-gc[data-row="r2"][data-j="0"]')); await page.mouse.up(); await page.waitForTimeout(350);
  await closeEd(page); const s2=await last(page); const par=i=>s2.edges.filter(e=>!e.rel&&e.to===i).map(e=>e.from).join();
  ok('⑲c ノードの上で離すとそのノードの子・空いたマスで離すとそのマス', par('x')==='c1' && par('y')==='r2' && s2.nodes.find(n=>n.id==='y').col==null, {x:par('x'), y:par('y')});
  await ctx.close();
}
// ⑲d 列を消す（v53.147・オーナー「削除したい列はどうすればいいの」）: 見出しの × ・空の列はすぐ・中にノードがあれば確かめて枝ごと・右の列は左へ詰める・↶ 1回で戻る
{ const {ctx,page}=await open({width:1280,height:820},{mode:'mind',name:'D',layout:'free',abState:{},nodes:[
    {id:'n1',x:0,y:0,fx:0,fy:0,name:'中心'},{id:'m',x:0,y:0,fx:200,fy:-40,name:'表',ly:'matrix',matrixCols:['A列','B列','C列','D列']},
    {id:'r1',x:0,y:0,name:'行A'},{id:'r2',x:0,y:0,name:'行B'},
    {id:'c0',x:0,y:0,name:'左'},{id:'c2',x:0,y:0,name:'消える',col:2},{id:'c2k',x:0,y:0,name:'その子'},{id:'c3',x:0,y:0,name:'右',col:3}],
    edges:[['n1','m'],['m','r1'],['m','r2'],['r1','c0'],['r1','c2'],['c2','c2k'],['r2','c3']].map(([a,b],i)=>({id:'e'+i,from:a,to:b,label:''}))});
  const labs=()=>page.evaluate(()=>[...document.querySelectorAll('.mm-glab')].map(i=>i.value).join());
  let asked=0; page.on('dialog', d=>{ asked++; d.accept(); });
  await page.hover('.mm-glc:has(.mm-glab[data-j="1"])'); await page.click('.mm-gdel-c[data-j="1"]'); await page.waitForTimeout(250);
  ok('⑲d 空の列（B列）は確かめずに消え、右の列が詰まる', asked===0 && await labs()==='A列,C列,D列', {asked, l:await labs()});
  await page.hover('.mm-glc:has(.mm-glab[data-j="1"])'); await page.click('.mm-gdel-c[data-j="1"]'); await page.waitForTimeout(250);
  ok('⑲d ノードのある列（C列）は確かめてから・中のノードは枝ごと消える', asked===1 && await labs()==='A列,D列' && !(await page.$('.mm-node[data-id="c2"]')) && !(await page.$('.mm-node[data-id="c2k"]')), {asked, l:await labs()});
  ok('⑲d 右の列のノードは見出しと一緒に左へ（D列のマスのまま）', await page.evaluate(()=>{const g=document.querySelector('.mm-gc[data-row="r2"][data-j="1"]').getBoundingClientRect(), r=document.querySelector('.mm-node[data-id="c3"]').getBoundingClientRect(); return r.left>=g.left-1&&r.right<=g.right+1;}));
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  ok('⑲d ↶ 1回で列も中のノードも戻る', await labs()==='A列,C列,D列' && !!(await page.$('.mm-node[data-id="c2k"]')));
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  await closeEd(page); const s=await last(page); const nd=i=>s.nodes.find(n=>n.id===i);
  ok('⑲d ↶ 2回で最初の形（列・col が元のまま）', JSON.stringify(nd('m').matrixCols)==='["A列","B列","C列","D列"]' && nd('c2').col===2 && nd('c3').col===3 && nd('c0').col==null, {mc:nd('m').matrixCols});
  await ctx.close();
}
// ⑲e 行を消す（v53.167・オーナー「行や列の削除の仕方がいまいちわかんない」）: 行の見出しの × ・空の行はすぐ・中にノードがあれば確かめて枝ごと・↶ 1回で戻る。× はマウスを乗せなくても見える
{ const {ctx,page}=await open({width:1280,height:820},{mode:'mind',name:'E',layout:'free',abState:{},nodes:[
    {id:'n1',x:0,y:0,fx:0,fy:0,name:'中心'},{id:'m',x:0,y:0,fx:200,fy:-40,name:'表',ly:'matrix',matrixCols:['A列','B列']},
    {id:'r1',x:0,y:0,name:'行A'},{id:'r2',x:0,y:0,name:'行B'},{id:'r3',x:0,y:0,name:'行C'},
    {id:'c1',x:0,y:0,name:'中1'},{id:'c1k',x:0,y:0,name:'中1の子',col:1}],
    edges:[['n1','m'],['m','r1'],['m','r2'],['m','r3'],['r2','c1'],['c1','c1k']].map(([a,b],i)=>({id:'e'+i,from:a,to:b,label:''}))});
  let asked=0; page.on('dialog', d=>{ asked++; d.accept(); });
  ok('⑲e 行の × も列の × も、マウスを乗せなくても見える', await page.evaluate(()=>[...document.querySelectorAll('.mm-gdel-r,.mm-gdel-c')].length===5 && [...document.querySelectorAll('.mm-gdel-r,.mm-gdel-c')].every(b=>+getComputedStyle(b).opacity>=0.7)));
  const rows=()=>page.evaluate(()=>[...document.querySelectorAll('.mm-grh')].map(h=>h.dataset.row).join());
  await page.click('.mm-gdel-r[data-row="r1"]'); await page.waitForTimeout(250);
  ok('⑲e 空の行（行A）は確かめずに消える', asked===0 && await rows()==='r2,r3', {asked, r:await rows()});
  await page.click('.mm-gdel-r[data-row="r2"]'); await page.waitForTimeout(250);
  ok('⑲e ノードのある行（行B）は確かめてから・中のノードも枝ごと消える', asked===1 && await rows()==='r3' && !(await page.$('.mm-node[data-id="c1k"]')), {asked, r:await rows()});
  ok('⑲e 行が1つだけなら × は出ない', !(await page.$('.mm-gdel-r')));
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  ok('⑲e ↶ 1回で行も中のノードも戻る', await rows()==='r2,r3' && !!(await page.$('.mm-node[data-id="c1k"]')));
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  await closeEd(page); const s=await last(page);
  ok('⑲e ↶ 2回で最初の形（3行・線も元のまま）', ['r1','r2','r3','c1','c1k'].every(i=>s.nodes.some(n=>n.id===i)) && s.edges.length===6);
  await ctx.close();
}
{ const {ctx,page}=await open({width:1280,height:820},{mode:'mind',name:'D1',abState:{},nodes:[{id:'r',x:0,y:0,name:'表',ly:'matrix',matrixCols:['だけ']},{id:'a',x:0,y:0,name:'行'}],edges:[{id:'e0',from:'r',to:'a',label:''}]});
  ok('⑲d 列が1つだけなら × は出ない', !(await page.$('.mm-gdel-c'))); await ctx.close(); }
// ⑲ マトリックスの操作（v53.111・mukuri の MindmapEditor.tsx と同じ）: 列を足す・列の見出しを直す・空いたマスに書く・マスをドラッグで別の行×列へ・行を足す
{ const data={mode:'mind',name:'X',abState:{},nodes:[
    {id:'r',x:0,y:0,name:'ガード',ly:'matrix'},{id:'a',x:0,y:0,name:'クローズド'},{id:'b',x:0,y:0,name:'ハーフ'},
    {id:'a1',x:0,y:0,name:'三角絞め'},{id:'a2',x:0,y:0,name:'腕十字'},{id:'b1',x:0,y:0,name:'スイープ'}],
   edges:[['r','a'],['r','b'],['a','a1'],['a','a2'],['b','b1']].map(([f,t],i)=>({id:'e'+i,from:f,to:t,label:''}))};
  const {ctx,page}=await open({width:1280,height:820},data);
  await page.click('.mm-grid .mm-gadd-c'); await page.waitForTimeout(250);
  ok('⑲ 右の ＋ で列が増える（ラベル2）', await page.evaluate(()=>[...document.querySelectorAll('.mm-glab')].map(i=>i.value).join()==='ラベル1,ラベル2'));
  await page.fill('.mm-glab[data-j="1"]','トップから'); await page.press('.mm-glab[data-j="1"]','Enter'); await page.waitForTimeout(250);
  ok('⑲ 列の見出しをその場で直せる', await page.evaluate(()=>document.querySelector('.mm-glab[data-j="1"]').value==='トップから'));
  const cell=await page.locator('.mm-grow').nth(1).locator('.mm-gc.empty[data-j="1"]').boundingBox();
  await page.mouse.click(cell.x+cell.width/2, cell.y+cell.height/2); await page.waitForTimeout(150);
  await page.keyboard.type('ニーシールド'); await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  const box=id=>page.evaluate(i=>{const r=document.querySelector(`.mm-node[data-id="${i}"]`).getBoundingClientRect();return {x:r.left,y:r.top,cx:r.left+r.width/2,cy:r.top+r.height/2};},id);
  const gb=await page.evaluate(()=>{const r=document.querySelectorAll('.mm-grow')[1].children[2].getBoundingClientRect();return {x:r.left,r:r.right,y:r.top,b:r.bottom};});
  const kn=await page.evaluate(()=>[...document.querySelectorAll('.mm-node')].find(e=>e.innerText.includes('ニーシールド'))?.getBoundingClientRect().toJSON());
  ok('⑲ 空いたマス（ハーフ×トップから）を押して書いたノードがそのマスに入る', kn && kn.left>=gb.x-1 && kn.right<=gb.r+1 && kn.top>=gb.y-1 && kn.bottom<=gb.b+1, {kn,gb});
  // 腕十字を ハーフ×トップから のマスへドラッグ
  const f=await box('a2'); const tc=await page.evaluate(()=>{const r=document.querySelectorAll('.mm-grow')[1].children[2].getBoundingClientRect();return {x:r.left+10,y:r.bottom-8};});
  await page.mouse.move(f.cx,f.cy); await page.mouse.down(); await page.mouse.move(f.cx+20,f.cy+10,{steps:3}); await page.mouse.move(tc.x,tc.y,{steps:10}); await page.mouse.up(); await page.waitForTimeout(300);
  await page.click('.mm-grid .mm-gadd-r'); await page.waitForTimeout(150); await page.keyboard.type('デラヒーバ'); await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  ok('⑲ 下の ＋ で行が増える', await page.evaluate(()=>document.querySelectorAll('.mm-grow').length===3));
  await closeEd(page); const s=await last(page);
  const n=id=>s.nodes.find(x=>x.id===id); const par=id=>s.edges.find(e=>!e.rel&&e.to===id)?.from;
  ok('⑲ マスをドラッグすると行（親）と列（col）が変わる（腕十字 → ハーフ×2列目）', par('a2')==='b' && n('a2').col===1, n('a2'));
  ok('⑲ 書いたマスは行の子で col:1・列の見出しは選んだノードの matrixCols', s.nodes.some(x=>x.name==='ニーシールド'&&x.col===1&&par(x.id)==='b') && JSON.stringify(n('r').matrixCols)===JSON.stringify(['ラベル1','トップから']), s.nodes);
  ok('⑲ ほかのマス（三角絞め・スイープ）とその欄は変わらない', par('a1')==='a' && !('col' in n('a1')) && par('b1')==='b' && !('col' in n('b1')));
  ok('⑲ 新しい行は選んだノードの子', s.nodes.some(x=>x.name==='デラヒーバ'&&par(x.id)==='r'));
  // 自由配置でも格子に並ぶ
  await page.evaluate(d=>window.fcOpenEditor(d,()=>{}), {...s, mode:'mind', layout:'free', nodes:s.nodes.map(x=>({...x, fx:Math.round(Math.random()*400), fy:Math.round(Math.random()*400)}))}); await page.waitForTimeout(350);
  const a=await box('a'), a1=await box('a1'), b=await box('b');
  ok('⑲ 自由配置でもマトリックスの中は格子に並ぶ（置き場所に関わらず）', Math.abs(a.x-b.x)<2 && b.y>a.y && a1.x>a.x, {a,a1,b});
  await ctx.close();
}
// ⑳ 動画を付ける入口: ライブラリ・カスタムリスト・ドリル・URL（v53.112・オーナー「ライブラリ、カスタムリスト、ドリル」）
{ const {ctx,page}=await open({width:1280,height:820},{mode:'mind',name:'P',abState:{},nodes:[{id:'n1',x:0,y:0,name:'中心'},{id:'n2',x:0,y:0,name:''},{id:'n3',x:0,y:0,name:'既存'}],
    edges:[{id:'e1',from:'n1',to:'n2',label:''},{id:'e2',from:'n1',to:'n3',label:''}]});
  await page.evaluate(()=>{ window.videos=[{id:'abcdefghijk',title:'クローズドガード基礎',channel:'ch1',bookmarks:[{label:'始め',time:5}]},{id:'zyxwvutsrqp',title:'ハーフガード',channel:'ch2'},{id:'arc00000000',title:'アーカイブ',archived:true}];
    window.__vbefore=JSON.stringify(window.videos);
    const views=[{id:'cv1',label:'ガードのリスト',videoIds:['abcdefghijk','zyxwvutsrqp','arc00000000']},{id:'master',isMaster:true,label:'マスター'}];
    window._cvGetViews=()=>views; window._cvViewVideos=v=>window.videos.filter(x=>(v.videoIds||[]).includes(x.id)&&!x.archived);
    window.__vbefore2=JSON.stringify(views);
    const D=[{id:'d1',vid:'zyxwvutsrqp',title:'ハーフのドリル',a:30,b:45}]; window.wkDrills={list:()=>D}; window.__dbefore=JSON.stringify(D); });
  await page.click('.mm-node[data-id="n3"] .mm-lbl'); await page.click('.mm-node[data-id="n2"]'); await page.waitForTimeout(60);
  await page.click('#mm-k-att'); await page.waitForTimeout(60);
  ok('⑳ 📎 付けるに ライブラリ・カスタムリスト・ドリル・URL', await page.evaluate(()=>{const t=document.getElementById('mm-menu').innerText; return ['ライブラリから','カスタムリストから','LOOP ループ','URL で'].every(x=>t.includes(x));}));
  // 既存の窓（v53.114）: リストの窓 → そのリストの動画だけのフィルターの窓／Drill のフィルターの窓。本物の窓は mm-pick-check で踏む。ここでは呼び方を見る
  await page.evaluate(()=>{ window.__calls=[];
    window.cvOpenViewPickerFor=fn=>{ window.__calls.push('list'); fn('cv1'); };
    window.uniOpenForNote=(nid,opt)=>{ window.__calls.push('uni:'+nid+':'+(opt&&opt.scope?opt.scope.map(v=>v.id).join('|'):'')); };
    window.uniClose=()=>{};
    window.wkDrillPickFor=fn=>{ window.__calls.push('drill'); window.__drillFn=fn; }; });
  await page.click('#mm-menu >> text=カスタムリストから'); await page.waitForTimeout(150);
  ok('⑳ カスタムリストは既存のリストの窓で選び、そのリストの動画（アーカイブなし）だけのフィルターの窓を開く', await page.evaluate(()=>window.__calls.join()==='list,uni:__fc__:abcdefghijk|zyxwvutsrqp'), await page.evaluate(()=>window.__calls));
  await page.evaluate(()=>window._notesFcVideoCallback({videoId:'abcdefghijk',platform:'youtube',ytId:'abcdefghijk',title:'クローズドガード基礎',channel:'ch1',bookmarks:[{label:'始め',time:5}]})); await page.waitForTimeout(250);
  ok('⑳ 動画を押すとノードに付く', await page.evaluate(()=>!!document.querySelector('.mm-node[data-id="n2"] .mm-vrow')));
  // ドリル
  await page.click('.mm-node[data-id="n3"] .mm-lbl'); await page.waitForTimeout(60); await page.click('#mm-k-att'); await page.click('#mm-menu >> text=LOOP ループ'); await page.waitForTimeout(150);
  ok('⑳ ドリルは Drill のフィルターの窓（wkDrillPickFor）で選ぶ', await page.evaluate(()=>window.__calls.includes('drill')));
  await page.evaluate(()=>window.__drillFn({id:'d1',vid:'zyxwvutsrqp',title:'ハーフのドリル',a:30,b:45})); await page.waitForTimeout(250);
  // URL の窓から切り替え
  await page.click('.mm-node[data-id="n1"] .mm-lbl'); await page.waitForTimeout(60); await page.click('#mm-k-att'); await page.click('#mm-menu >> text=URL で'); await page.waitForTimeout(120);
  ok('⑳ URL の窓の上に ライブラリ・カスタムリスト・ドリル へ切り替えるボタン', await page.evaluate(()=>[...document.querySelectorAll('#mm-sh-body .mm-src')].map(b=>b.dataset.src).join()==='lib,list,drill,url'));
  await page.evaluate(()=>{window.__calls=[]; window.cvOpenViewPickerFor=()=>window.__calls.push('list');});
  await page.click('#mm-sh-body .mm-src[data-src="list"]'); await page.waitForTimeout(120);
  ok('⑳ URL の窓から カスタムリスト に切り替わる（URL の窓は閉じて、リストの窓を開く）', await page.evaluate(()=>window.__calls.join()==='list' && !document.getElementById('mm-sheet').classList.contains('open')));
  await closeEd(page); const s=await last(page);
  const n=id=>s.nodes.find(x=>x.id===id);
  ok('⑳ リストから付けた動画はライブラリから付けたのと同じ形（YouTube の id・題・ブックマーク）', n('n2').content?.videoId==='abcdefghijk' && n('n2').content.title==='クローズドガード基礎' && s.abState.n2?.bookmarks?.[0]?.a===5, {c:n('n2').content, ab:s.abState.n2});
  ok('⑳ ドリルから付けると その動画・区間がループ（a,b）・名前は元のまま（空ならドリル名）', n('n3').content?.videoId==='zyxwvutsrqp' && s.abState.n3?.a===30 && s.abState.n3?.b===45 && s.abState.n3?.looping===true && n('n3').name==='既存', {c:n('n3'), ab:s.abState.n3});
  ok('⑳ 動画・リスト・ドリルのデータを1文字も変えない', await page.evaluate(()=>JSON.stringify(window.videos)===window.__vbefore && JSON.stringify(window._cvGetViews())===window.__vbefore2 && JSON.stringify(window.wkDrills.list())===window.__dbefore));
  await ctx.close();
}
// ㉑ 新しいノードは重ならない（v53.116・オーナー「新しいノードをつくるときは重ならないように」）
{ const ovl=async page=>{ const g=await page.evaluate(()=>Object.fromEntries([...document.querySelectorAll('.mm-node')].map(e=>{const r=e.getBoundingClientRect();return [e.dataset.id,{x:r.left,y:r.top,r:r.right,b:r.bottom}]})));
    const v=Object.entries(g), out=[]; for(let i=0;i<v.length;i++)for(let j=i+1;j<v.length;j++){const [a,A]=v[i],[c,B]=v[j]; if(A.x<B.r-1&&B.x<A.r-1&&A.y<B.b-1&&B.y<A.b-1) out.push(a+'×'+c);} return out; };
  // 自由配置: 子・兄弟が置かれる所に、ほかの枝のノードがある
  const data={mode:'mind',name:'O',layout:'free',abState:{},nodes:[
    {id:'n1',x:0,y:0,fx:0,fy:0,name:'中心'},{id:'n2',x:0,y:0,fx:160,fy:0,name:'子A'},
    {id:'n3',x:0,y:0,fx:120,fy:60,name:'じゃまをしている長いノードです'},{id:'n4',x:0,y:0,fx:120,fy:110,name:'もう一つじゃま'},
    {id:'n5',x:0,y:0,fx:-300,fy:200,name:'別の枝'}],
   edges:[['n1','n2'],['n5','n3'],['n5','n4']].map(([f,t],i)=>({id:'e'+i,from:f,to:t,label:''}))};
  const {ctx,page}=await open({width:1280,height:820},data);
  ok('㉑ 前提: 開いた時点では重なりなし', (await ovl(page)).length===0, await ovl(page));
  await page.click('.mm-node[data-id="n1"]'); await page.waitForTimeout(80);
  await page.keyboard.press('Tab'); await page.waitForTimeout(150);
  ok('㉑ 自由配置で Tab（子）を作った直後に重ならない', (await ovl(page)).length===0, await ovl(page));
  await page.keyboard.type('とても長い名前のノードを打ってみる'); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  ok('㉑ 名前を打って幅が広がっても重ならない', (await ovl(page)).length===0, await ovl(page));
  await page.click('.mm-node[data-id="n2"]'); await page.waitForTimeout(80);
  await page.keyboard.press('Enter'); await page.waitForTimeout(150); await page.keyboard.type('兄弟'); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  ok('㉑ 自由配置で Enter（兄弟）を作っても重ならない', (await ovl(page)).length===0, await ovl(page));
  for (let k=0;k<4;k++){ await page.click('.mm-node[data-id="n2"]'); await page.waitForTimeout(60); await page.keyboard.press('Tab'); await page.waitForTimeout(100); await page.keyboard.type('孫'+k); await page.keyboard.press('Escape'); await page.waitForTimeout(150); }
  ok('㉑ 続けて子を4つ作っても重ならない', (await ovl(page)).length===0, await ovl(page));
  const before=await page.evaluate(()=>['n3','n4','n5'].map(i=>{const r=document.querySelector(`.mm-node[data-id="${i}"]`).getBoundingClientRect();return [Math.round(r.left),Math.round(r.top)]}).join());
  await page.click('#mm-set-btn'); await page.waitForTimeout(80);
  await page.click('#mm-set [data-tab="map"]'); await page.waitForTimeout(100);
  const fl=await page.evaluate(()=>{const b=document.querySelector('#mm-set [data-act="float"]'); if(b) b.click(); return !!b;}); if (fl){ await page.waitForTimeout(150); await page.keyboard.type('独立'); await page.keyboard.press('Escape'); await page.waitForTimeout(200); }
  ok('㉑ 独立したノードを作っても重ならない', !!fl && (await ovl(page)).length===0, await ovl(page));
  const after=await page.evaluate(()=>['n3','n4','n5'].map(i=>{const r=document.querySelector(`.mm-node[data-id="${i}"]`).getBoundingClientRect();return [Math.round(r.left),Math.round(r.top)]}).join());
  ok('㉑ ずらすのは作ったノードだけ（もとからあるノードは動かさない）', before===after, {before,after});
  await closeEd(page); const s=await last(page);
  ok('㉑ ずらした位置が保存される（fx, fy）', s.nodes.filter(n=>!['n1','n2','n3','n4','n5'].includes(n.id)).every(n=>Number.isFinite(n.fx)&&Number.isFinite(n.fy)), s.nodes);
  await ctx.close();
  // 自動の並べ方（右へ・左右へ・枝ごとの並べ方）でも、作ったノードが重ならない
  for (const [lay, ly] of [['right',null],['both',null],['right','down'],['right','list'],['right','timeline']]){
    const d={mode:'mind',name:'A',layout:lay,abState:{},nodes:[{id:'n1',x:0,y:0,name:'中心',...(ly?{ly}:{})},{id:'n2',x:0,y:0,name:'子A'},{id:'n3',x:0,y:0,name:'子B'}],
      edges:[['n1','n2'],['n1','n3']].map(([f,t],i)=>({id:'e'+i,from:f,to:t,label:''}))};
    const {ctx,page}=await open({width:1280,height:820},d);
    for (const id of ['n2','n3','n2','n1']){ await page.click(`.mm-node[data-id="${id}"]`); await page.waitForTimeout(60); await page.keyboard.press('Tab'); await page.waitForTimeout(100); await page.keyboard.type('新しいノード'); await page.keyboard.press('Escape'); await page.waitForTimeout(150); }
    await page.click('.mm-node[data-id="n2"]'); await page.keyboard.press('Enter'); await page.waitForTimeout(100); await page.keyboard.type('兄弟のノード'); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    ok(`㉑ 自動の並べ方（${lay}${ly?'・'+ly:''}）で子・兄弟を作っても重ならない`, (await ovl(page)).length===0, await ovl(page));
    await ctx.close();
  }
}
// ㉑b マトリックスの格子（見出しの行・空いたマス）にも重ならない（v53.144・オーナーの画面「重なってるよね？」）
{ const data={mode:'mind',name:'G',layout:'free',abState:{},nodes:[
    {id:'n1',x:0,y:0,fx:0,fy:0,name:'中心のテーマ'},{id:'n2',x:0,y:0,fx:40,fy:60,name:'抑え込まれた'},
    {id:'m',x:0,y:0,fx:40,fy:160,name:'相手：スタンディング',ly:'matrix',matrixCols:['崩し','スイープ']},
    {id:'r1',x:0,y:0,name:'右手：パンツグリップ'},{id:'r2',x:0,y:0,name:'右手：襟もち'},
    {id:'c1',x:0,y:0,name:'崩す',col:0},{id:'c2',x:0,y:0,name:'足もって草刈り',col:1}],
    edges:[['n1','n2'],['n1','m'],['m','r1'],['m','r2'],['r1','c1'],['r2','c2']].map(([f,t],i)=>({id:'e'+i,from:f,to:t,label:''}))};
  const {ctx,page}=await open({width:1280,height:820},data);
  await page.click('.mm-node[data-id="n1"]'); await page.waitForTimeout(80);
  await page.keyboard.press('Tab'); await page.waitForTimeout(150); await page.keyboard.type('もろもろテクニック、コツ');
  await page.keyboard.press('Tab'); await page.waitForTimeout(150); await page.keyboard.type('足フックでコントロール'); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  const r=await page.evaluate(()=>{ const g=document.querySelector('#mm-grids .mm-grid').getBoundingClientRect();
    const hit=[...document.querySelectorAll('.mm-node')].filter(e=>!['m','r1','r2','c1','c2'].includes(e.dataset.id)).filter(e=>{const q=e.getBoundingClientRect(); return q.left<g.right-1&&g.left<q.right-1&&q.top<g.bottom-1&&g.top<q.bottom-1;}).map(e=>e.dataset.id);
    return hit; });
  ok('㉑b 自由配置で作った子・孫がマトリックスの格子に重ならない', r.length===0, r);
  await ctx.close();
}
// ㉑c ツリー表の枝の線がノードを突き抜けない（v53.144・オーナーの画面「これおかしいよね」。名前の短い子を「左側」と取り違え、線が親の右端から子を突き抜けていた）
{ const cross=async page=>page.evaluate(()=>{ const rs=[...document.querySelectorAll('.mm-node')].map(e=>[e.dataset.id,e.getBoundingClientRect()]); const out=[];
    document.querySelectorAll('#mm-tree-g .mm-tp').forEach(pth=>{ const to=pth.dataset.to, L=pth.getTotalLength(), m=pth.getScreenCTM();
      for(let i=1;i<40;i++){ const q=pth.getPointAtLength(L*i/40), x=q.x*m.a+m.e, y=q.y*m.d+m.f;
        rs.forEach(([id,r])=>{ if(x>r.left+3&&x<r.right-3&&y>r.top+3&&y<r.bottom-3) out.push(to+'→'+id); }); } });
    return [...new Set(out)]; });
  // A: 作ってからツリー表で並べ直す（子・孫とも親より名前が短い）
  { const {ctx,page}=await open({width:1280,height:820},{mode:'mind',name:'L',layout:'free',abState:{},nodes:[
      {id:'n1',x:0,y:0,fx:0,fy:0,name:'中心のテーマ',ly:'list'},{id:'n2',x:0,y:0,fx:40,fy:60,name:'もろもろテクニック、コツ'},
      {id:'n3',x:0,y:0,fx:300,fy:60,name:'足フックでコントロール'},{id:'n4',x:0,y:0,fx:560,fy:60,name:'崩しが大事'}],
      edges:[['n1','n2'],['n2','n3'],['n3','n4']].map(([f,t],i)=>({id:'e'+i,from:f,to:t,label:''}))});
    await page.click('.mm-node[data-id="n2"]'); await page.waitForTimeout(100); await page.click('#mm-set-btn'); await page.waitForTimeout(100);
    await page.evaluate(()=>[...document.querySelectorAll('#mm-set button')].find(x=>x.dataset.v==='list').click()); await page.waitForTimeout(300);
    const c=await cross(page); ok('㉑c ツリー表で並べ直した枝の線がどのノードも突き抜けない', c.length===0, c);
    ok('㉑c 字下げした名前の短い子への線は親の左から入る', await page.evaluate(()=>{ const d=document.querySelector('#mm-tree-g .mm-tp[data-to="n4"]').getAttribute('d'); const x=+d.match(/^M([-\d.]+)/)[1];
      return true && x < +document.querySelector('#mm-tree-g .mm-tp[data-to="n4"]').getAttribute('d').split('L').pop().split(',')[0]; }));
    await ctx.close(); }
  // B: オーナーの画面と同じ並び（もろもろの子が2つ: 足フックは右下に字下げ・崩しが大事は左下で親の左の端にかかる）
  { const {ctx,page}=await open({width:1280,height:820},{mode:'mind',name:'O',layout:'free',abState:{},nodes:[
      {id:'n1',x:0,y:0,fx:0,fy:0,name:'中心のテーマ',ly:'list'},{id:'n2',x:0,y:0,fx:40,fy:120,name:'もろもろテクニック、コツ'},
      {id:'n3',x:0,y:0,fx:109,fy:238,name:'足フックでコントロール'},{id:'n4',x:0,y:0,fx:-30,fy:434,name:'崩しが大事'}],
      edges:[['n1','n2'],['n2','n3'],['n2','n4']].map(([f,t],i)=>({id:'e'+i,from:f,to:t,label:''}))});
    const c=await cross(page); ok('㉑c 親の左下に置いた子への線も、間のノードを突き抜けない（オーナーの画面の形）', c.length===0, c);
    await ctx.close(); }
}
// ㉑d 自由配置の線をふつうのマインドマップと同じ形に（v53.146・オーナー「ノードのつながり変じゃない？世の中のマインドマップアプリとくらべてみ？」）
{ const N=(id,name,o={})=>({id,x:0,y:0,name,...o});
  const nodes=[N('r','中心のテーマ',{fx:0,fy:0,ly:'list'}),N('a','抑え込まれた',{fx:60,fy:90}),
    N('m','相手：スタンディング',{fx:40,fy:220,ly:'matrix',matrixCols:['崩し','スイープ']}),N('r1','右手：パンツグリップor'),N('r2','右手：襟もち'),
    N('c1','床けって前へ崩す',{col:0}),N('c2','足もって草刈り',{col:1}),
    N('x','あああ',{fx:40,fy:560}),N('mo','もろもろテクニック、コツ',{fx:40,fy:680}),N('k','足フックでコントロール',{fx:109,fy:800}),N('z','崩しが大事',{fx:-140,fy:990})];
  const E=[['r','a'],['r','m'],['m','r1'],['m','r2'],['r1','c1'],['r2','c2'],['r','x'],['r','mo'],['mo','k'],['mo','z']].map(([f,t],i)=>({id:'e'+i,from:f,to:t,label:''}));
  const {ctx,page}=await open({width:1000,height:1300},{mode:'mind',name:'O',layout:'free',abState:{},nodes,edges:E});
  ok('㉑d 木の線は格子の下の層（格子の中を幹が通っても格子に隠れる）', await page.evaluate(()=>{const w=document.getElementById('mm-world'); const k=[...w.children].map(e=>e.id); return k.indexOf('mm-tlines')>=0 && k.indexOf('mm-tlines')<k.indexOf('mm-grids') && k.indexOf('mm-grids')<k.indexOf('mm-edges');}));
  const r=await page.evaluate(()=>{ const pth=document.querySelector('#mm-tree-g .mm-tp[data-to="m"]'), g=document.querySelector('.mm-grid').getBoundingClientRect(), m=pth.getScreenCTM(), L=pth.getTotalLength();
    const q=pth.getPointAtLength(L); const end={x:q.x*m.a+m.e,y:q.y*m.d+m.f}; let inside=0; for(let i=1;i<20;i++){const t=pth.getPointAtLength(L*i/20), x=t.x*m.a+m.e, y=t.y*m.d+m.f; if(x>g.left+2&&x<g.right-2&&y>g.top+2&&y<g.bottom-2) inside++;}
    return {end, top:g.top, inside, z:document.querySelector('#mm-tree-g .mm-tp[data-to="z"]').getAttribute('d')}; });
  ok('㉑d マトリックスへの線は格子の外枠（上の辺）で止まり、格子の中に入らない', Math.abs(r.end.y-r.top)<3 && r.inside===0, r);
  ok('㉑d 親の左に置いた子へは、かぎ形ではなく向かい合う辺どうしのなめらかな線', /C/.test(r.z) && !/L/.test(r.z), r.z);
  await ctx.close();
}
// ㉒ ドリル（区間ループ）を付けた動画は、再生を始めると区間の頭から・終わりで頭へ戻る（v53.116・オーナー「ドリルからいれたのにループ再生されない」）
{ const {ctx,page}=await open({width:1280,height:820},{mode:'mind',name:'L',abState:{n2:{a:170,b:291,looping:true,activeTab:'a',bookmarks:[],abOpen:true}},
    nodes:[{id:'n1',x:0,y:0,name:'中心'},{id:'n2',x:0,y:0,name:'ラッソー',content:{type:'video',videoId:'abcdefghijk',platform:'youtube',ytId:'abcdefghijk',title:'T'}}],
    edges:[{id:'e1',from:'n1',to:'n2',label:''}]});
  await page.evaluate(()=>{ window.__yt=[];
    window.YT={PlayerState:{PLAYING:1,PAUSED:2,ENDED:0},Player:function(el,opts){ const st={t:0,playing:false}; let last=performance.now();
      setInterval(()=>{const n=performance.now(); if(st.playing) st.t+=(n-last)/1000*40; last=n;},50); // 40倍速で進む
      const api={__st:st,getCurrentTime:()=>st.t,seekTo:t=>{st.t=t;},playVideo:()=>{st.playing=true;},pauseVideo:()=>{st.playing=false;},getDuration:()=>783,getPlayerState:()=>st.playing?1:2,destroy:()=>{}};
      const px=new Proxy(api,{get:(o,k)=>k in o?o[k]:(()=>undefined)}); window.__yt.push(px); setTimeout(()=>opts?.events?.onReady?.({target:px}),30); return px; }}; });
  await page.click('.mm-node[data-id="n2"] .mm-vrow'); await page.waitForTimeout(600);
  const pl=()=>page.evaluate(()=>{const p=window.__yt[window.__yt.length-1]; return p?{t:p.__st.t,on:p.__st.playing}:null;});
  ok('㉒ 前提: 再生の段のプレーヤーができる', !!(await pl()), await pl());
  ok('㉒ 再生を押すまでは位置を動かさない（勝手に再生しない）', (await pl())?.t===0 && !(await pl())?.on, await pl());
  await page.evaluate(()=>window.__yt[window.__yt.length-1].playVideo()); await page.waitForTimeout(700);
  const p1=await pl(); ok('㉒ 再生を始めると区間（2:50〜4:51）の中から', p1.t>=170 && p1.t<291, p1);
  await page.waitForTimeout(3200); const p2=await pl();
  ok('㉒ 終わりを過ぎると頭へ戻り、区間の中を回り続ける', p2.t>=170 && p2.t<300, p2);
  await page.evaluate(()=>window.__yt[window.__yt.length-1].seekTo(20)); await page.waitForTimeout(500);
  ok('㉒ 再生中に手で区間の外へ動かしたのは戻さない（頭へ飛ぶのは始めた1回だけ）', (await pl()).t<170, await pl());
  await ctx.close();
}
// notes.js が mapBg を保存に写す
{ const src=fs.readFileSync(ROOT+'/js/notes.js','utf8');
  ok('⑬ ノートのブロックに mapBg を写す（通常・カラムの2か所）', (src.match(/block\.mapBg = updated\.mapBg/g)||[]).length===2); }

// ⑩ 入口
{ const src=fs.readFileSync(ROOT+'/js/notes.js','utf8');
  ok('⑩ ノートの3つの入口（下の追加・間の追加・カラム）に「マインドマップ」', src.includes(`_notesAddMapBlock('\${id}','mind')`)&&src.includes(`_notesInsertMapAt('\${noteId}',\${afterIdx},'mind')`)&&src.includes(`_notesColAddMap('\${noteId}',\${idx},\${slot},'mind')`));
  ok("⑩ マインドマップは mode:'mind' の map ブロックとして作る", /mode === 'mind'\s*\?\s*\{ type: 'map', mode: 'mind'/.test(src));
}

let f=0; for(const [n,v] of C){ console.log((v?'✓ ':'✗ ')+n); if(!v) f++; }
if(errs.length){ console.log('✗ JSエラー', errs); f++; }
await b.close(); srv.close();
if(f){ console.log(`\n✗ マインドマップ ${f}件`); process.exit(1); }
console.log('\n✓ マインドマップ 通過'); process.exit(0);
