// gd-import-names-check.mjs の手順。本物の index.html・偽の Drive。
export default async function ({ open, hub, enter, pickFolder, got, shot, ck }) {
  const sug = (pg, sel) => pg.evaluate((s) => [...document.querySelectorAll(s + ' .gdp-sg')].map(b => ({ t: b.querySelector('b').textContent, sub: b.querySelector('small').textContent, on: b.getAttribute('aria-pressed') === 'true' })), sel);
  const result = (pg) => pg.evaluate(() => document.getElementById('gd-pl-result').innerText.replace(/\s+/g, ' ').trim());
  const doImport = async (pg) => { await pg.locator('#gd-import-btn').click(); await pg.waitForTimeout(500); };

  // ── ① 既定（フォルダ名）: サブフォルダごと選ぶとフォルダごとに分かれる ──
  { const { ctx, pg } = await open({ width: 390, height: 760 });
    await hub(pg);
    ck('① 何も選んでいないとき候補は出さない', (await sug(pg, '#gd-ch-sugg')).length === 0);
    await pickFolder(pg, 'Triforce');
    const r = await result(pg);
    ck('① 結果に「2つのプレイリストに分かれます」とフォルダ名・本数・既存/新規が出る',
      /2つのプレイリスト/.test(r) && /ガード基礎.*既存に追加.*2本/.test(r) && /パス.*新規.*2本/.test(r), r);
    const ch = await sug(pg, '#gd-ch-sugg');
    ck('① 道のりのフォルダ名が既存チャンネルと同じなら候補に出る（押すまで欄は空）',
      ch.some(c => c.t === 'Triforce' && /フォルダ名から/.test(c.sub) && /既存 2本/.test(c.sub)) && (await pg.inputValue('#gd-channel')) === '', ch);
    await shot(pg, '1-folder-mode');
    await pg.locator('#gd-ch-sugg .gdp-sg', { hasText: 'Triforce' }).click(); await pg.waitForTimeout(200);
    ck('① 候補を押すとチャンネル名に入り、印が付く', (await pg.inputValue('#gd-channel')) === 'Triforce' && (await sug(pg, '#gd-ch-sugg')).find(c => c.t === 'Triforce')?.on);
    ck('① 設定の見出しが「変更あり」', (await pg.textContent('#gd-optsum')) === '変更あり');
    await doImport(pg);
    const v = await got(pg);
    ck('① 取り込んだ動画: フォルダごとのプレイリスト・押したチャンネル名',
      v.length === 4 && v.filter(x => x.pl === 'ガード基礎').length === 2 && v.filter(x => x.pl === 'パス').length === 2 && v.every(x => x.ch === 'Triforce' && x.channel === 'Triforce'), v);
    ck('① 保存が呼ばれる', await pg.evaluate(() => window.__saved >= 1));
    ck('① エラーなし', pg.errs.length === 0, pg.errs);
    await ctx.close(); }

  // ── ② 名前を指定: 打った名前が全部に入る（オーナーの報告そのもの）──
  { const { ctx, pg } = await open({ width: 390, height: 760 });
    await hub(pg);
    await pickFolder(pg, 'Triforce');
    await pg.locator('#gd-pl-seg [data-pl="name"]').click(); await pg.waitForTimeout(200);
    ck('② 「名前を指定」で名前の欄が出る', await pg.isVisible('#gd-playlist'));
    const ps = await sug(pg, '#gd-pl-sugg');
    ck('② 候補はフォルダ名だけ（「似ている」既存プレイリストを混ぜない）',
      ps.some(c => c.t === 'ガード基礎' && /フォルダ名/.test(c.sub)) && ps.every(c => /フォルダ名/.test(c.sub)) && !ps.some(c => c.t === 'パスガード' || c.t === 'Triforce 2024'), ps);
    // 名前が空のまま取り込もうとしたら止める
    await doImport(pg);
    ck('② 名前が空のままでは取り込まない（黙ってプレイリストなしにしない）', (await got(pg)).length === 0 && await pg.evaluate(() => document.getElementById('yt-import-ov').classList.contains('open')));
    await pg.locator('#gd-playlist').click();
    await pg.keyboard.type('ガ'); await pg.waitForTimeout(300);
    const dd = await pg.evaluate(() => { const d = document.getElementById('gd-pl-dd'); const r = d.getBoundingClientRect();
      const el = document.elementFromPoint(r.left + 20, r.top + 12);
      return { shown: d.style.display !== 'none', hit: !!el && d.contains(el), items: [...d.querySelectorAll('.vp-dd-item')].map(x => x.textContent) }; });
    ck('② 打つと既存の名前の候補がその場に出て、押せる位置にある', dd.shown && dd.hit && dd.items.some(t => t.includes('ガード基礎')), dd);
    await shot(pg, '2-name-typed');
    await pg.fill('#gd-playlist', 'わたしの新リスト'); await pg.waitForTimeout(200);
    const r = await result(pg);
    ck('② 結果に打った名前・新規・4本・「すべてこの1つにまとめます」', /わたしの新リスト.*新規.*4本/.test(r) && /この1つにまとめます/.test(r), r);
    await pg.evaluate(() => gdToggleDrawer()); await pg.waitForTimeout(150);
    const dr = await pg.evaluate(() => [...document.querySelectorAll('#gd-drawer .gdp-drow')].map(x => x.textContent.replace(/\s+/g, ' ').trim()));
    ck('② 内訳にも実際に入るプレイリスト名が出る', dr.length === 4 && dr.every(t => t.includes('わたしの新リスト') && !t.includes('ガード基礎')), dr);
    await shot(pg, '2-name-result');
    await doImport(pg);
    const v = await got(pg);
    ck('② 取り込んだ4本とも、打ったプレイリスト名（フォルダ名ではない）', v.length === 4 && v.every(x => x.pl === 'わたしの新リスト'), v);
    ck('② チャンネル名は空のまま（推測で入れない）', v.every(x => x.ch === '' && x.channel === ''), v);
    await ctx.close(); }

  // ── ③ 入れない ──
  { const { ctx, pg } = await open({ width: 1300, height: 900 });
    await hub(pg);
    await enter(pg, '教則DL');
    await pg.locator('#gd-allhere').click(); await pg.waitForTimeout(300);
    await pg.locator('#gd-pl-seg [data-pl="none"]').click(); await pg.waitForTimeout(200);
    ck('③ 「入れない」で名前の欄は隠れ、結果にそう書く', !(await pg.isVisible('#gd-playlist')) && /プレイリストには入れません/.test(await result(pg)));
    // ファイル名からの候補
    const ch = await sug(pg, '#gd-ch-sugg');
    ck('③ ファイル名の先頭の名前が候補に出る（既存は本数つき・先に並ぶ）',
      ch.some(c => c.t === 'マイケ大浦' && /ファイル名から/.test(c.sub) && /既存 1本/.test(c.sub)) && ch.some(c => c.t === '宇原浩一'), ch);
    ck('③ 名前を取れないファイルがあれば「ファイルごとに別々」は出さない', !(await pg.locator('#gd-ch-sugg [data-chmulti]').count()));
    await doImport(pg);
    const v = await got(pg);
    ck('③ 取り込んだ3本ともプレイリストなし', v.length === 3 && v.every(x => x.pl === ''), v);
    await ctx.close(); }

  // ── ④ ファイルごとに別々 ──
  { const { ctx, pg } = await open({ width: 1300, height: 900 });
    await hub(pg);
    await enter(pg, '教則DL');
    for (const n of ['マイケ大浦', '宇原浩一']) { await pg.locator('#gd-browser-list .gdp-row[data-kind="video"]', { hasText: n }).click(); await pg.waitForTimeout(150); }
    await pg.fill('#gd-channel', '手で打った名前'); await pg.waitForTimeout(150);
    const m = pg.locator('#gd-ch-sugg [data-chmulti]');
    ck('④ 全部のファイルから名前が取れて2人以上なら「ファイルごとに別々（2人）」が出る', (await m.count()) === 1 && /2人/.test(await m.textContent()));
    await m.click(); await pg.waitForTimeout(200);
    ck('④ 押すと欄は打てなくなり、見出しは「変更あり」', await pg.evaluate(() => document.getElementById('gd-channel').disabled) && (await pg.textContent('#gd-optsum')) === '変更あり');
    await shot(pg, '4-per-file');
    await m.click(); await pg.waitForTimeout(200);
    ck('④ もう一度押すと解除され、打ってあった名前が戻る', (await pg.inputValue('#gd-channel')) === '手で打った名前' && !(await pg.evaluate(() => document.getElementById('gd-channel').disabled)));
    await m.click(); await pg.waitForTimeout(200);
    await doImport(pg);
    const v = await got(pg);
    ck('④ 1本ずつ違うチャンネル名が入る・プレイリストはフォルダ名',
      v.length === 2 && v.find(x => x.id === 'gd-b1')?.ch === 'マイケ大浦' && v.find(x => x.id === 'gd-b2')?.ch === '宇原浩一' && v.every(x => x.pl === '教則DL' && x.channel === x.ch), v);
    // 開き直すと決め方は既定に戻る
    await pg.evaluate(() => { openImportHub(); switchImportTab('gd'); }); await pg.waitForTimeout(600);
    ck('④ 開き直すと「ファイルごとに別々」は解除・プレイリストは「フォルダ名」',
      await pg.evaluate(() => !document.getElementById('gd-channel').disabled && document.querySelector('#gd-pl-seg [data-pl="folder"]').getAttribute('aria-pressed') === 'true'));
    ck('④ エラーなし', pg.errs.length === 0, pg.errs);
    await ctx.close(); }

  // ── ⑤ 既存の動画は1文字も変えない ──
  { const { ctx, pg } = await open({ width: 1300, height: 900 });
    const before = await pg.evaluate(() => JSON.stringify(window.videos));
    await hub(pg);
    await pickFolder(pg, '教則DL');
    await pg.locator('#gd-pl-seg [data-pl="name"]').click();
    await pg.fill('#gd-playlist', 'X'); await pg.waitForTimeout(150);
    await pg.locator('#gd-ch-sugg .gdp-sg').first().click(); await pg.waitForTimeout(150);
    ck('⑤ 選ぶ・打つ・候補を押すだけでは動画を変えず、保存も呼ばない', before === await pg.evaluate(() => JSON.stringify(window.videos)) && !(await pg.evaluate(() => window.__saved)));
    await doImport(pg);
    ck('⑤ 取り込みは足すだけ（前からある動画はそのまま）', before === await pg.evaluate(() => JSON.stringify(window.videos.filter(v => v.pt !== 'gdrive'))));
    await ctx.close(); }
}
