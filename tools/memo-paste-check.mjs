// VPanel のメモ欄に、コピーした画像を直接貼れること／画像の行のメモが拡大表示のメモと同じになること。
//
// なぜ必要か: メモ欄に貼り付けの受け口が無く、貼った画像は原寸のままメモに入り（編集できない大きさ）、
// 同時にスナップショット欄にも入っていた（v52.844 で対応）。
// 見ること: ① 貼るとメモに小さいサムネが1枚入る（スナップショットも1枚だけ）
//           ② 行のメモに書いた文がスナップショットのメモ（拡大表示）へ写る
//           ③ 拡大表示で直した文がメモの行へ写り、保存される
//           ④ 既存のメモは消えない ／ ⑤ 文字の貼り付けは横取りしない
//           ⑥ サムネと点線の欄のすき間に書いた文字も写す ／ ⑦ 以前の版で欄の外に書いたメモは開いたとき取り込み、改行の後ろは触らない（v52.946）
//           ⑫ 🖼 で入れる画像は、押す前にメモのカーソルがあった所に入る（窓・ファイルの選択を挟んでも。v53.356）
// 使い方: node tools/memo-paste-check.mjs
import http from 'http'; import fs from 'fs'; import path from 'path'; import { execSync } from 'child_process';
const pw = await import(path.join(execSync('npm root -g',{encoding:'utf8'}).trim(),'playwright','index.mjs'));
const ROOT=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..'), PORT=8143;
let html=fs.readFileSync(ROOT+'/index.html','utf8').replace(/<script\b[\s\S]*?<\/script>/g,'');
html=html.replace('</body>',`<script type="module">
import * as vp from './js/vpanel.js'; import * as se from './js/snapshot-editor.js';
window.vpSaveMemo=vp.vpSaveMemo; window.initSnapshotSection=se.initSnapshotSection; window.toast=m=>console.log('TOAST',m);
window.debounceSave=()=>{}; window.__vp=vp; window.__ready=true;
</script></body>`);
const MIME={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png'};
const srv=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p==='/'){r.writeHead(200,{'Content-Type':'text/html'});return r.end(html)}
 const f=path.join(ROOT,p);if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end('')}r.writeHead(200,{'Content-Type':MIME[path.extname(f)]||'application/octet-stream'});r.end(fs.readFileSync(f))});
await new Promise(r=>srv.listen(PORT,r));
const exe=process.env.PLAYWRIGHT_CHROMIUM||'/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
const b=await pw.chromium.launch(fs.existsSync(exe)?{executablePath:exe}:{});
const ctx=await b.newContext({viewport:{width:1280,height:860}});
await ctx.route(new RegExp(`^https?://(?!localhost:${PORT})`),r=>r.abort());
const page=await ctx.newPage(); const errs=[];
page.on('pageerror',e=>errs.push(String(e).split('\n')[0])); page.on('console',m=>{if(m.type()==='error'||m.text().startsWith('TOAST'))errs.push(m.text().slice(0,150))});
await page.goto(`http://localhost:${PORT}/`); await page.waitForFunction(()=>window.__ready,null,{timeout:15000});
await page.evaluate(()=>{window.videos=[{id:'pst1',title:'t',pt:'youtube',ytId:'dQw4w9WgXcQ',memo:'<div>既存のメモ</div><img src="data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==" width="2000" height="1500">'}];
 window.__vp._openPanel('pst1','https://www.youtube.com/embed/x',null,'youtube');});
await page.waitForSelector('#vp-memo-pst1',{timeout:8000}); await page.waitForTimeout(800);
const r=await page.evaluate(async()=>{const el=document.getElementById('vp-memo-pst1');window.vpMemoEdit?.(el.id.slice(8),true);el.focus();
 const rg=document.createRange();rg.selectNodeContents(el);rg.collapse(false);getSelection().removeAllRanges();getSelection().addRange(rg);
 const oldImg=el.querySelector('img:not(.snap-ref)');const oldSz=oldImg&&[oldImg.getBoundingClientRect().width,oldImg.getBoundingClientRect().height];
 const c=document.createElement('canvas');c.width=1600;c.height=900;c.getContext('2d').fillRect(0,0,1600,900);
 const blob=await new Promise(res=>c.toBlob(res,'image/png'));const dt=new DataTransfer();dt.items.add(new File([blob],'s.png',{type:'image/png'}));
 let n=0;const o=window.snapAddBlob;window.snapAddBlob=async(...a)=>{n++;return o(...a)};
 const ev=new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true});el.dispatchEvent(ev);
 for(let i=0;i<50&&!el.querySelector('img.snap-ref');i++)await new Promise(r=>setTimeout(r,100));await new Promise(r=>setTimeout(r,500));
 const img=el.querySelector('img.snap-ref');const v=window.videos[0];
 const cap=el.querySelector('.snap-cap'); const inCap=cap&&cap.contains(getSelection().anchorNode);
 // type into cap
 document.execCommand('insertText',false,'腕・脚ともに45度');
 await new Promise(r=>setTimeout(r,100));
 const snapMemo=(v.snapshots||[]).find(s=>s.id===img.dataset.snapId)?.memo;
 // edit in lightbox
 window.snapOpenLightboxById(img.dataset.snapId); await new Promise(r=>setTimeout(r,200));
 const lb=document.getElementById('snap-lb-memo'); const lbVal=lb.value;
 lb.value='膝は寝ないように'; lb.dispatchEvent(new Event('input'));
 const capAfter=cap.innerText.replace(/​/g,'');
 const memoHasNew=v.memo.includes('膝は寝ないように');
 const dt2=new DataTransfer();dt2.setData('text/plain','abc');const ev2=new ClipboardEvent('paste',{clipboardData:dt2,bubbles:true,cancelable:true});el.dispatchEvent(ev2);
 return {prevented:ev.defaultPrevented,refs:el.querySelectorAll('img.snap-ref').length,thumb:img&&[img.getBoundingClientRect().width,img.getBoundingClientRect().height],
  snapAdd:n,snapsTotal:(v.snapshots||[]).length,inCap,snapMemo,lbVal,capAfter,memoHasNew,keepsOld:v.memo.includes('既存のメモ'),oldSz,textPrevented:ev2.defaultPrevented,memoLen:v.memo.length}});
// ⑥ サムネと点線の欄のすき間に打つと、文字は欄の外に入る（オーナーの画面）。それも同じ画像のメモとして写す（v52.946）
// ⑦ 以前の版で欄の外に書いたメモは、拡大表示を開いたとき（拡大表示のメモが空なら）取り込む。改行の後ろの別のメモは触らない
const r2=await page.evaluate(async()=>{const el=document.getElementById('vp-memo-pst1');const v=window.videos[0];
 const img=el.querySelector('img.snap-ref');const id=img.dataset.snapId;const cap=el.querySelector('.snap-cap');
 cap.textContent='​';window.snapSetMemo(id,'');
 const gap=img.nextSibling;  // サムネと欄の間の &nbsp;
 window.vpMemoEdit?.(el.id.slice(8),true);el.focus();const rg=document.createRange();rg.setStart(gap,gap.textContent.length);rg.collapse(true);getSelection().removeAllRanges();getSelection().addRange(rg);
 document.execCommand('insertText',false,'すき間に書いた');await new Promise(r=>setTimeout(r,100));
 const inCap=cap.textContent.replace(/​/g,'');const snapGap=(v.snapshots||[]).find(s=>s.id===id)?.memo;
 // ⑦ 古いデータ: 欄の外に文字があり、スナップショットのメモは空
 cap.textContent='​';[...el.childNodes];window.snapSetMemo(id,'');
 const row=img.parentElement;[...row.childNodes].forEach(n=>{if(n.nodeType===3&&n!==gap&&row.contains(n)&&n.previousSibling===img)n.remove();});
 gap.textContent=' 古い説明';cap.after(document.createElement('br'),document.createTextNode('別のメモ'));
 document.getElementById('snap-lb')?.classList.remove('open');
 window.snapOpenLightboxById(id);await new Promise(r=>setTimeout(r,200));
 const lb=document.getElementById('snap-lb-memo');const lbOpen=lb.value;
 lb.value='直した';lb.dispatchEvent(new Event('input'));
 const rowTxt=row.innerText.replace(/​/g,'');
 return {inCap,snapGap,lbOpen,rowHasFix:rowTxt.includes('直した'),oldGone:!rowTxt.includes('古い説明'),otherKept:rowTxt.includes('別のメモ'),memoSaved:v.memo.includes('直した')&&v.memo.includes('別のメモ')}});
// ⑧ 続けて入れるとき、前の画像の行の中（サムネの直後・その画像のメモ欄）には入れない（v53.120・オーナーの画面で3枚目が前の欄の中に入って改行された）
const r3=await page.evaluate(async()=>{const out={};
 for(const where of ['afterImg','inCap']){
  const VID='p'+where;   // 毎回べつの動画で開く（同じ動画だと前の中身が残る）
  window.videos=[{id:VID,title:'t',pt:'youtube',ytId:'dQw4w9WgXcQ',memo:''}];window.__vp._openPanel(VID,'https://www.youtube.com/embed/x',null,'youtube');
  for(let i=0;i<50&&!document.getElementById('vp-memo-'+VID);i++)await new Promise(r=>setTimeout(r,100));await new Promise(r=>setTimeout(r,300));
  const el=document.getElementById('vp-memo-'+VID);window.vpMemoEdit?.(el.id.slice(8),true);el.focus();
  const paste=async()=>{const c=document.createElement('canvas');c.width=160;c.height=90;c.getContext('2d').fillRect(0,0,160,90);
   const blob=await new Promise(res=>c.toBlob(res,'image/png'));const dt=new DataTransfer();dt.items.add(new File([blob],'s.png',{type:'image/png'}));
   const n0=el.querySelectorAll('img.snap-ref').length;el.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));
   for(let i=0;i<50&&el.querySelectorAll('img.snap-ref').length===n0;i++)await new Promise(r=>setTimeout(r,100));await new Promise(r=>setTimeout(r,300));};
  await paste();
  const im1=el.querySelector('img.snap-ref');const sel=getSelection();const rg=document.createRange();
  if(where==='afterImg'){rg.setStartAfter(im1);}else{rg.selectNodeContents(el.querySelector('.snap-cap'));rg.collapse(false);}
  rg.collapse(true);sel.removeAllRanges();sel.addRange(rg);
  await paste();
  const imgs=[...el.querySelectorAll('img.snap-ref')];const id1=imgs[0].dataset.snapId,id2=imgs[1]?.dataset.snapId;
  const row1=imgs[0].parentElement;
  out[where+'Html']=el.innerHTML.replace(/src="[^"]+"/g,'').replace(/style="[^"]+"/g,'').slice(0,700);
  out[where]={two:imgs.length===2,top:imgs.every(i=>i.parentElement.parentElement===el),notInCap:imgs.every(i=>!i.closest('.snap-cap')),
   row1Clean:row1.querySelectorAll('.snap-cap').length===1&&!row1.querySelector(`[data-snap-id="${id2}"]`)};
 }
 // 前の版で欄の中に入ってしまった行は、見た目だけ1行に戻る（中身は変えない）
 const el=document.getElementById('vp-memo-pinCap');const G=el.querySelector('img.snap-ref').src;el.style.width='260px';   // オーナーの右の列の幅
 el.innerHTML=`<div><a class="ts-link" contenteditable="false" data-sec="78">▶ 1:18</a>&nbsp;<img class="snap-ref" data-snap-id="a" src="${G}" style="height:34px;width:56px">&nbsp;<span class="snap-cap" data-snap-id="a"><div><a class="ts-link" contenteditable="false" data-sec="87" id="tsx">▶ 1:27</a>&nbsp;<img class="snap-ref" id="imx" data-snap-id="b" src="${G}" style="height:34px;width:56px">&nbsp;<span class="snap-cap" data-snap-id="b">​</span></div></span></div>`;
 const ra=document.getElementById('tsx').getBoundingClientRect(),ri=document.getElementById('imx').getBoundingClientRect();
 out.oldOneLine=Math.abs(ra.bottom-ri.bottom)<14&&ri.left>ra.right-2;
 return out;});
if(process.env.DBG)console.log(JSON.stringify(r3,null,1));
// ⑨ 写真の行の説明は残りの幅をいっぱいに使う（v53.132・オーナー「この隙間なんなの」。前は上限「行の幅 − 150px」で、狭い列では細く折れ右が空いた）
const r9=await page.evaluate(()=>{const el=document.getElementById('vp-memo-pinCap');const G=el.querySelector('img.snap-ref').src;const out={};
 for(const w of [270,600]){el.style.width=w+'px';
  el.innerHTML=`<div style="margin:4px 0"><a class="ts-link" contenteditable="false" data-sec="70">▶ 1:10</a>&nbsp;<img class="snap-ref" contenteditable="false" data-snap-id="a" src="${G}" style="height:34px;width:56px">&nbsp;<span class="snap-cap" data-snap-id="a">ニーカットディフェンスでは、遠い肩だけでなく両方の肩をフレームすることで、より良いリカバリーのチャンスが得られる。</span></div>`;
  const c=el.querySelector('.snap-cap').getBoundingClientRect(),i=el.querySelector('img').getBoundingClientRect(),m=el.getBoundingClientRect();
  const rs=[...el.querySelector('.snap-cap').getClientRects()];
  out[w]={lines:rs.length,gap:Math.round(m.right-Math.max(...rs.map(x=>x.right))),wrapLeft:rs.length>1?Math.round(rs[rs.length-1].left-m.left):null,sameLine:Math.abs((rs[0].top+rs[0].bottom)/2-(i.top+i.bottom)/2)<14};}
 // ⑩ 写真の行の中にほかの写真・文字が混ざっていても、横並びの部品として右端へ飛ばさない（v53.162・オーナー「このレイアウト崩れる感じなんなの」）
 el.style.width='500px';
 el.innerHTML=`<div style="margin:4px 0"><a class="ts-link" contenteditable="false" data-sec="257">▶ 4:17</a>&nbsp;<img class="snap-ref" contenteditable="false" data-snap-id="b" src="${G}" style="height:34px;width:56px">&nbsp;<span class="snap-cap" data-snap-id="b">\u200B</span><img class="snap-ref" id="im2" contenteditable="false" data-snap-id="b2" src="${G}" style="height:34px;width:56px"><br>一度起き上がる</div>`;
 const c1=el.querySelector('.snap-cap').getBoundingClientRect(),i2=document.getElementById('im2').getBoundingClientRect(),i1=el.querySelector('img').getBoundingClientRect();
 out.mix={gapToSecond:Math.round(i2.left-i1.right),capW:Math.round(c1.width)};
 el.style.width='';return out;});if(process.env.DBG)console.log(JSON.stringify(r9));   // DBG=1 で ⑧ の中身を出す
// ⑪ 写真の説明の中で改行すると、説明を終えて写真の行の下にふつうの行ができる（v53.162・オーナー「コメントいれるとおかしくなった」。
//    前はブラウザが説明の欄（同じ写真の id）ごと次の行に複製し、続けて打った文がその写真の2つ目の説明になった）
await page.evaluate(()=>{const el=document.getElementById('vp-memo-pinCap');const G=el.querySelector('img.snap-ref').src;
 el.innerHTML=`<div style="margin:4px 0"><img class="snap-ref" contenteditable="false" data-snap-id="z1" src="${G}" style="height:34px;width:56px">&nbsp;<span class="snap-cap" data-snap-id="z1">\u200B説明</span></div>`;
 window.vpMemoEdit?.(el.id.slice(8),true);el.focus();const c=el.querySelector('.snap-cap');const r=document.createRange();r.selectNodeContents(c);r.collapse(false);getSelection().removeAllRanges();getSelection().addRange(r);});
await page.keyboard.press('Enter'); await page.keyboard.type('次の行'); await page.waitForTimeout(150);
const r11=await page.evaluate(()=>{const el=document.getElementById('vp-memo-pinCap');const caps=[...el.querySelectorAll('.snap-cap[data-snap-id="z1"]')];
 const last=el.lastElementChild;return {caps:caps.length,capText:caps[0]?.textContent.replace(/\u200B/g,''),lastPlain:!!last&&!last.querySelector('.snap-cap,img')&&last.textContent==='次の行',rows:el.children.length};});
if(process.env.DBG)console.log(JSON.stringify(r11));
// ⑫ 🖼 の「端末の画像から選ぶ」で入れると、メモの最後ではなく、押す前にカーソルがあった所に入る（v53.356・オーナー「今現在カーソルがある位置に」）。
//    押すと窓・ファイルの選択を挟むのでカーソルはメモから外れる（ここでは窓を開く前にメモの外の文字を選んで外す）
const r12={};
{await page.evaluate(async()=>{const VID='pcar';window.videos=[{id:VID,title:'t',pt:'youtube',ytId:'dQw4w9WgXcQ',memo:'<div>一行目</div><div>二行目</div><div>三行目</div>'}];
  window.__vp._openPanel(VID,'https://www.youtube.com/embed/x',null,'youtube');
  for(let i=0;i<50&&!document.getElementById('vp-memo-'+VID);i++)await new Promise(r=>setTimeout(r,100));await new Promise(r=>setTimeout(r,300));
  const el=document.getElementById('vp-memo-'+VID);window.vpMemoEdit(VID,true);window.wkVpFoldOpen?.('memo');await new Promise(r=>setTimeout(r,300));el.focus();
  const t=[...el.querySelectorAll('div')].find(d=>d.textContent==='一行目').firstChild;const rg=document.createRange();rg.setStart(t,t.length);rg.collapse(true);getSelection().removeAllRanges();getSelection().addRange(rg);
  await new Promise(r=>setTimeout(r,50));
  const out=document.createElement('div');out.id='outside';out.textContent='外の文字';document.body.appendChild(out);const r2=document.createRange();r2.selectNodeContents(out);getSelection().removeAllRanges();getSelection().addRange(r2);
  // 検査で使う古い型のパネルは「外を押すと閉じる」ので、窓とファイル選択の click を外へ伝えない（本物の動画パネルには無い動き）
  document.addEventListener('click',e=>{if(e.target.closest?.('#vp-img-ov')||e.target.type==='file')e.stopPropagation()},true);
  window.vpMemoInsertImage(VID);});
 const buf=Buffer.from(await page.evaluate(()=>{const c=document.createElement('canvas');c.width=160;c.height=90;c.getContext('2d').fillRect(0,0,160,90);return c.toDataURL('image/png').split(',')[1]}),'base64');
 const [fc]=await Promise.all([page.waitForEvent('filechooser',{timeout:5000}),page.evaluate(()=>document.getElementById('vp-img-pick').onclick())]);
 await fc.setFiles({name:'s.png',mimeType:'image/png',buffer:buf});
 await page.waitForFunction(()=>document.querySelector('#vp-memo-pcar img.snap-ref'),null,{timeout:8000}).catch(()=>{});await page.waitForTimeout(300);
 Object.assign(r12,await page.evaluate(()=>{const el=document.getElementById('vp-memo-pcar');const kids=[...el.children];
  const iImg=kids.findIndex(k=>k.querySelector?.('img.snap-ref')||k.matches?.('img.snap-ref'));const i1=kids.findIndex(k=>k.textContent.includes('一行目'));const i2=kids.findIndex(k=>k.textContent==='二行目');
  return {iImg,i1,i2,n:kids.length,html:el.innerHTML.replace(/src="[^"]+"/g,'').slice(0,500)}}));}
if(process.env.DBG)console.log(JSON.stringify(r12));
const C=[['① 貼った画像がメモに小さく入る',r.prevented&&r.refs===1&&r.thumb&&r.thumb[0]<=80],
 ['① スナップショットには1枚だけ',r.snapAdd===1&&r.snapsTotal===1],
 ['② 行のメモ → 拡大表示のメモ',r.snapMemo==='腕・脚ともに45度'&&r.lbVal==='腕・脚ともに45度'],
 ['③ 拡大表示のメモ → 行のメモ（保存も）',r.capAfter==='膝は寝ないように'&&r.memoHasNew],
 ['④ 既存のメモは消えない',r.keepsOld],
 ['⑥ サムネと欄のすき間に書いた文字も拡大表示のメモへ',r2.snapGap==='すき間に書いた'],
 ['⑦ 以前の版で欄の外に書いたメモは、開いたとき取り込む',r2.lbOpen==='古い説明'],
 ['⑦ 拡大表示で直すと行が置き換わり、改行の後ろの別のメモは残る',r2.rowHasFix&&r2.oldGone&&r2.otherKept&&r2.memoSaved],['⑤ 文字の貼り付けは横取りしない',r.textPrevented===false]];
C.push(['⑨ 狭い列（270px）でも説明は写真のすぐ後ろから始まり、折り返した行は左端から全幅・右に大きな空きが無い',r9[270].sameLine&&r9[270].lines>1&&r9[270].wrapLeft<12&&r9[270].gap<20&&r9[270].gap>-2],
 ['⑨ 広い列（600px）では説明は写真の横で残りの幅いっぱい',r9[600].sameLine&&r9[600].gap<20&&r9[600].gap>-2],
['⑪ 写真の説明の中で改行すると、説明は1つのまま・次の文は写真の行の下のふつうの行に入る',r11.caps===1&&r11.capText==='説明'&&r11.lastPlain&&r11.rows===2],
 ['⑩ 行の中に混ざったほかの写真は、説明の欄の後ろにすぐ続く（右端へ飛ばない・点線が伸びない）',r9.mix.gapToSecond<120&&r9.mix.capW<90]);
C.push(['⑧ サムネの直後にカーソルがあっても、次の画像は前の行の外に1行で入る',r3.afterImg.two&&r3.afterImg.top&&r3.afterImg.notInCap&&r3.afterImg.row1Clean],
 ['⑧ 前の画像のメモ欄にカーソルがあっても、次の画像は前の行の外に1行で入る',r3.inCap.two&&r3.inCap.top&&r3.inCap.notInCap&&r3.inCap.row1Clean],
 ['⑧ 前の版で欄の中に入ってしまった行も、見た目は時刻とサムネが1行',r3.oldOneLine],
 ['⑫ 🖼 で入れた画像は、押す前のカーソルの位置（一行目の後ろ）に入る・最後ではない',r12.iImg>=0&&r12.iImg>r12.i1&&r12.iImg<r12.i2]);
const bad=errs.filter(e=>/Error/.test(e));
let f=0;for(const [n,ok] of C){console.log((ok?'✓ ':'✗ ')+n);if(!ok)f++}
if(bad.length)console.log('✗ JSエラー',bad);
await b.close(); srv.close();
if(f||bad.length){console.log(JSON.stringify(r));process.exit(1)}
console.log('\n✓ メモへの画像貼り付け 通過');process.exit(0);
