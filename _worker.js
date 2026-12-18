// ═══ WAZA KIMURA — Cloudflare Worker ═══
// /api/* リクエストをハンドル、それ以外は静的ファイルを返す

export default {
  async fetch(request, env) {
    const url  = new URL(request.url);
    const path = url.pathname;

    // 内部ディレクトリへのアクセスをブロック
    if (path.startsWith('/.git') || path.startsWith('/.claude') || path.startsWith('/.wrangler')) {
      return new Response('Not found', { status: 404 });
    }
    if (path.startsWith('/api/')) {
      return handleApi(request, env, path);
    }

    // 静的ファイルを返す（JS/CSS は no-cache）
    const res = await env.ASSETS.fetch(request);
    if (/\.(js|css)(\?|$)/.test(path)) {
      const headers = new Headers(res.headers);
      headers.set('Cache-Control', 'no-cache, must-revalidate');
      return new Response(res.body, { status: res.status, headers });
    }
    return res;
  },
};

// ── ルーティング ──────────────────────────────────────────
async function handleApi(request, env, path) {
  // 未捕捉の例外でCloudflare既定の500（非JSON）を返さないよう、必ずJSONエラーに変換する
  try {
    switch (path) {
      case '/api/drive':       return await handleDrive(request);
      case '/api/rss-proxy':   return await handleRssProxy(request);
      case '/api/thumb-proxy': return await handleThumbProxy(request);
      case '/api/yt-search':        return await handleYtSearch(request, env);
      case '/api/yt-playlist-items': return await handleYtPlaylistItems(request, env);
      case '/api/yt-videos':        return await handleYtVideos(request, env);
      case '/api/ai-group':         return await handleAiGroup(request, env);
      case '/api/ai-summary':  return await handleAiSummary(request, env);
      case '/api/vimeo-proxy': return await handleVimeoProxy(request);
      // 字幕をASR（AssemblyAI）で作る経路。Geminiの字幕生成とは別系統で、既存には触らない。
      case '/api/asr-src':     return await handleAsrSrc(request, env);
      case '/api/asr-start':   return await handleAsrStart(request, env);
      case '/api/asr-status':  return await handleAsrStatus(request, env);
      case '/api/asr-srt':     return await handleAsrSrt(request, env);
      case '/api/asr-sentences': return await handleAsrSentences(request, env);
      case '/api/translate':   return await handleTranslate(request, env);
      case '/api/yt-transcript': return await handleYtTranscript(request, env);
      default:                 return new Response('Not found', { status: 404 });
    }
  } catch (e) {
    return jsonRes({ error: 'サーバー内部エラー', detail: String((e && (e.message || e.name)) || e).slice(0, 300) }, 500);
  }
}

// ── /api/drive — Google Drive 動画プロキシ ───────────────
async function handleDrive(request) {
  const url    = new URL(request.url);
  const fileId = url.searchParams.get('fileId');
  const token  = url.searchParams.get('token');

  if (!fileId || !token) {
    return new Response('Missing fileId or token', { status: 400 });
  }

  const driveHeaders = { Authorization: `Bearer ${token}` };
  const range = request.headers.get('range');
  if (range) driveHeaders['Range'] = range;

  const driveRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    { headers: driveHeaders }
  );

  const resHeaders = {
    'Accept-Ranges':               'bytes',
    'Access-Control-Allow-Origin': '*',
  };
  const ct = driveRes.headers.get('content-type');
  resHeaders['Content-Type'] = ct || 'video/mp4';
  const cl = driveRes.headers.get('content-length');
  if (cl) resHeaders['Content-Length'] = cl;
  const cr = driveRes.headers.get('content-range');
  if (cr) resHeaders['Content-Range']  = cr;

  return new Response(driveRes.body, { status: driveRes.status, headers: resHeaders });
}

// ── /api/rss-proxy — YouTube RSS フィード ────────────────
async function handleRssProxy(request) {
  const feedUrl = new URL(request.url).searchParams.get('url');
  if (!feedUrl) return new Response('Missing url param', { status: 400 });

  try {
    const u = new URL(feedUrl);
    if (!u.hostname.endsWith('youtube.com')) {
      return new Response('Only youtube.com feeds allowed', { status: 403 });
    }
  } catch {
    return new Response('Invalid URL', { status: 400 });
  }

  try {
    const res  = await fetch(feedUrl);
    if (!res.ok) return new Response(`Upstream error: ${res.status}`, { status: res.status });
    const body = await res.text();
    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type':                'application/xml; charset=utf-8',
        'Cache-Control':               'public, max-age=300',
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch (e) {
    return new Response(`Fetch failed: ${e.message}`, { status: 502 });
  }
}

// ── /api/thumb-proxy — Google Drive サムネイル ───────────
async function handleThumbProxy(request) {
  const params   = new URL(request.url).searchParams;
  const thumbUrl = params.get('url');
  const token    = params.get('token');

  if (!thumbUrl) return new Response('Missing url', { status: 400 });

  try {
    const u = new URL(thumbUrl);
    if (!u.hostname.endsWith('.googleusercontent.com') && !u.hostname.endsWith('.google.com')) {
      return new Response('Invalid thumbnail domain', { status: 403 });
    }
  } catch {
    return new Response('Invalid URL', { status: 400 });
  }

  const headers = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;

  try {
    const res = await fetch(thumbUrl, { headers });
    if (!res.ok) return new Response(`Upstream error: ${res.status}`, { status: res.status });
    const blob = await res.arrayBuffer();
    return new Response(blob, {
      status: 200,
      headers: {
        'Content-Type':                res.headers.get('content-type') || 'image/jpeg',
        'Cache-Control':               'public, max-age=86400',
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch (e) {
    return new Response(`Fetch failed: ${e.message}`, { status: 502 });
  }
}

// ── /api/yt-search — YouTube 検索 ────────────────────────
async function handleYtSearch(request, env) {
  if (request.method !== 'GET') {
    return jsonRes({ error: 'Method not allowed' }, 405);
  }

  const apiKey = env.YOUTUBE_API_KEY;
  if (!apiKey) return jsonRes({ error: 'YOUTUBE_API_KEY が未設定です' }, 500);

  const sp            = new URL(request.url).searchParams;
  const q             = sp.get('q');
  const type          = sp.get('type')          || 'video';
  const pageToken     = sp.get('pageToken')     || '';
  const maxResults    = sp.get('maxResults')    || '25';
  const videoDuration = sp.get('videoDuration') || 'any';

  if (!q) return jsonRes({ error: 'q が必要です' }, 400);

  try {
    const params = new URLSearchParams({
      part: 'snippet', type, q,
      maxResults:        String(Math.min(Number(maxResults), 50)),
      key:               apiKey,
      relevanceLanguage: 'ja',
      safeSearch:        'moderate',
    });
    if (pageToken) params.set('pageToken', pageToken);
    if (type === 'video' && videoDuration !== 'any') params.set('videoDuration', videoDuration);

    const ytRes = await fetch(`https://www.googleapis.com/youtube/v3/search?${params}`);
    const data  = await ytRes.json();
    if (data.error) return jsonRes({ error: data.error.message, ytError: data.error }, ytRes.status);

    // 動画の場合: contentDetails（duration）を取得してマージ
    if (type === 'video' && Array.isArray(data.items) && data.items.length > 0) {
      const videoIds = data.items.map(item => item.id?.videoId).filter(Boolean).join(',');
      if (videoIds) {
        const dp = new URLSearchParams({ part: 'contentDetails', id: videoIds, key: apiKey });
        const dr = await fetch(`https://www.googleapis.com/youtube/v3/videos?${dp}`);
        const dd = await dr.json();
        if (!dd.error && Array.isArray(dd.items)) {
          const durMap = Object.fromEntries(dd.items.map(v => [v.id, v.contentDetails]));
          for (const item of data.items) {
            const vid = item.id?.videoId;
            if (vid && durMap[vid]) item.contentDetails = durMap[vid];
          }
        }
      }
    }

    // プレイリストの場合: contentDetails（itemCount）を取得してマージ
    if (type === 'playlist' && Array.isArray(data.items) && data.items.length > 0) {
      const plIds = data.items.map(item => item.id?.playlistId).filter(Boolean).join(',');
      if (plIds) {
        const pp = new URLSearchParams({ part: 'contentDetails', id: plIds, key: apiKey });
        const pr = await fetch(`https://www.googleapis.com/youtube/v3/playlists?${pp}`);
        const pd = await pr.json();
        if (!pd.error && Array.isArray(pd.items)) {
          const cntMap = Object.fromEntries(pd.items.map(p => [p.id, p.contentDetails]));
          for (const item of data.items) {
            const pid = item.id?.playlistId;
            if (pid && cntMap[pid]) item.contentDetails = cntMap[pid];
          }
        }
      }
    }

    return jsonRes(data, 200, { 'Cache-Control': 's-maxage=60, stale-while-revalidate=120' });
  } catch (e) {
    return jsonRes({ error: '検索失敗: ' + e.message }, 500);
  }
}

// ── /api/yt-playlist-items — プレイリスト内動画一覧 ────────
async function handleYtPlaylistItems(request, env) {
  if (request.method !== 'GET') return jsonRes({ error: 'Method not allowed' }, 405);
  const apiKey = env.YOUTUBE_API_KEY;
  if (!apiKey) return jsonRes({ error: 'YOUTUBE_API_KEY 未設定' }, 500);

  const sp         = new URL(request.url).searchParams;
  const playlistId = sp.get('playlistId');
  const pageToken  = sp.get('pageToken') || '';
  const maxResults = sp.get('maxResults') || '50';
  if (!playlistId) return jsonRes({ error: 'playlistId required' }, 400);

  try {
    const params = new URLSearchParams({
      part: 'snippet,contentDetails',
      playlistId,
      maxResults: String(Math.min(Number(maxResults), 50)),
      key: apiKey,
    });
    if (pageToken) params.set('pageToken', pageToken);

    const res  = await fetch(`https://www.googleapis.com/youtube/v3/playlistItems?${params}`);
    const data = await res.json();
    if (data.error) return jsonRes({ error: data.error.message }, res.status);
    return jsonRes(data, 200, { 'Cache-Control': 's-maxage=300, stale-while-revalidate=600' });
  } catch (e) {
    return jsonRes({ error: e.message }, 500);
  }
}

// ── /api/yt-videos — 動画IDからタイトル/チャンネル名を取得 ──
//   URL貼り付けでの登録に使う。noembed など第三者プロキシは
//   チャンネル名が実際と食い違うことがあるため、YouTube公式APIを一次情報にする。
async function handleYtVideos(request, env) {
  if (request.method !== 'GET') return jsonRes({ error: 'Method not allowed' }, 405);
  const apiKey = env.YOUTUBE_API_KEY;
  if (!apiKey) return jsonRes({ error: 'YOUTUBE_API_KEY 未設定' }, 500);

  const raw = new URL(request.url).searchParams.get('ids') || '';
  const ids = raw.split(',').map(s => s.trim()).filter(Boolean).slice(0, 50);
  if (!ids.length) return jsonRes({ error: 'ids が必要です' }, 400);

  try {
    const params = new URLSearchParams({
      part: 'snippet,contentDetails', id: ids.join(','), key: apiKey,
    });
    const res  = await fetch(`https://www.googleapis.com/youtube/v3/videos?${params}`);
    const data = await res.json();
    if (data.error) return jsonRes({ error: data.error.message }, res.status);

    const th = (t) => t?.medium?.url || t?.high?.url || t?.default?.url || '';
    const items = (data.items || []).map(v => ({
      id:       v.id,
      title:    v.snippet?.title        || '',
      channel:  v.snippet?.channelTitle || '',
      thumb:    th(v.snippet?.thumbnails),
      duration: v.contentDetails?.duration || '',
      desc:     v.snippet?.description  || '',   // チャプター（説明文の時刻）の有無を先に知るため（v52.929）
    }));
    return jsonRes({ items }, 200, { 'Cache-Control': 's-maxage=300, stale-while-revalidate=600' });
  } catch (e) {
    return jsonRes({ error: e.message }, 500);
  }
}

// ── /api/ai-group — AI タググループ割り当て ──────────────
async function handleAiGroup(request, env) {
  if (request.method === 'OPTIONS') return corsOk();
  if (request.method !== 'POST')    return jsonRes({ error: 'Method not allowed' }, 405);

  const apiKey = env.ANTHROPIC_API_KEY;
  if (!apiKey) return jsonRes({ error: 'API key not configured' }, 500);

  const { tags, existingGroups } = await request.json().catch(() => ({}));
  if (!Array.isArray(tags) || !tags.length)           return jsonRes({ error: 'tags array is required' }, 400);
  if (!Array.isArray(existingGroups) || !existingGroups.length) return jsonRes({ error: 'existingGroups array is required' }, 400);

  const groupList    = existingGroups.map(g => `- ${g.name}`).join('\n');
  const systemPrompt = `あなたはBJJの専門知識を持つアシスタントです。未分類タグを既存グループのいずれかに割り当ててください。
ルール: 各タグは既存グループから最適な1つに割り当て、明確に合わないタグは除外。グループ名は一字一句正確に。JSONのみ返す。
返却形式: {"assignments":[{"tag":"タグ名","group":"グループ名"}]}`;

  try {
    const res  = await anthropicCall(apiKey, 'claude-haiku-4-5-20251001', 800, systemPrompt,
      [{ role: 'user', content: `既存グループ:\n${groupList}\n\n未分類タグ:\n${tags.join(', ')}` }]);
    if (!res.ok) return jsonRes({ error: 'AI API error', detail: await res.text() }, 502);

    const data       = await res.json();
    const text       = data.content?.[0]?.text || '{}';
    const parsed     = safeJson(text);
    const validNames = new Set(existingGroups.map(g => g.name));
    const assignments = (parsed.assignments || []).filter(a => a.tag && a.group && validNames.has(a.group));
    return jsonRes({ assignments });
  } catch (e) {
    return jsonRes({ error: e.message }, 500);
  }
}


// ── /api/ai-summary — Gemini 動画要約（オーナー限定）──────
// POST { idToken, source:'youtube', ytId, title?, channel?, playlist? }
// Returns: { summary }
const OWNER_EMAIL          = 'okujournal@gmail.com';
const FIREBASE_WEB_API_KEY = 'AIzaSyC1VafF24ys4XdTZe7lqIDAZjSmOUqM6Lw'; // 公開Webキー（クライアント同梱済み）

// Firebase IDトークンを Identity Toolkit で検証し、オーナーのメールか確認する
async function verifyOwner(idToken, env) {
  if (!idToken) return { ok: false, error: 'missing idToken' };
  const key = env.FIREBASE_API_KEY || FIREBASE_WEB_API_KEY;
  try {
    const res  = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${key}`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ idToken }),
    });
    const data  = await res.json();
    const email = data.users?.[0]?.email;
    if (!res.ok || !email)     return { ok: false, error: 'invalid token' };
    if (email !== OWNER_EMAIL) return { ok: false, error: 'forbidden' };
    return { ok: true, email };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

async function handleAiSummary(request, env) {
  if (request.method === 'OPTIONS') return corsOk();
  if (request.method !== 'POST')    return jsonRes({ error: 'Method not allowed' }, 405);

  const apiKey = env.GEMINI_API_KEY;
  if (!apiKey) return jsonRes({ error: 'GEMINI_API_KEY が未設定です（Cloudflare環境変数を確認）' }, 500);

  const body = await request.json().catch(() => ({}));
  const { idToken, source, ytId, title, channel, playlist } = body;
  // mode: 'subtitle'(SRT字幕生成・既定) | 'chapters'(チャプター検出JSON) | 'branch'(分岐抽出JSON)
  // AI要約（summary / desc）は廃止した（2026-09-20）。メモはユーザーが書く。
  const mode = ['branch','chapters'].includes(body.mode) ? body.mode : 'subtitle';
  // subtitle時の出力言語: 'ja'(日本語に翻訳・既定) | 'orig'(話されている言語のまま)
  const subLang = body.subLang === 'orig' ? 'orig' : 'ja';
  // 生成の細かい指定（文体・逐語/意訳・用語・フィラー・画面内文字・字幕の量）
  const subOpts = (body.subOpts && typeof body.subOpts === 'object') ? body.subOpts : {};
  // チャプター検出の指定（最短の長さ・最大件数）
  const chapOpts = (body.chapOpts && typeof body.chapOpts === 'object') ? body.chapOpts : {};

  const auth = await verifyOwner(idToken, env);
  if (!auth.ok) return jsonRes({ error: 'unauthorized', detail: auth.error }, 403);

  const { gdFileId, accessToken: gdToken } = body;

  // 字幕テキストからチャプターを推定する経路。動画本体を送らないので速く安い。
  if (source === 'transcript') {
    if (mode !== 'chapters') return jsonRes({ error: 'source:transcript は mode:chapters のみ対応しています' }, 400);
    return _aiChaptersFromTranscript(env, body.transcript, title, channel, playlist, chapOpts);
  }

  // 「部分だけの要約」（source:rangesum・メモに入れる）は v53.199 で無くした（オーナー決定「AI にはメモには一切触らせない」）。
  // いまあるブックマークに、字幕から説明だけを入れる（v53.199・js/vpanel.js の vpBmDescAuto）。番号と文だけを返す。サーバーは何も保存しない。
  if (source === 'bmdesc') return _streamJson(() => _aiBookmarkDescs(env, body, title, channel, playlist));

  // 解説ノート（v53.200・js/vp-ainote.js）: 字幕から「咀嚼した解説」を JSON で返す。サーバーは何も保存しない。メモには書かない。
  if (source === 'ainote') return _streamJson(() => _aiNote(env, body, title, channel, playlist));
  if (source === 'ainoteshot') return _streamJson(() => _aiNoteShot(env, body));
  // つぶやきのまとめ（v53.328・Dashboard の試験版・js/dashboard.js）: つぶやきだけを読み、課題・手応え・前からの変化を番号つきで返す。サーバーは何も保存しない。
  if (source === 'murmursum') return _streamJson(() => _aiMurmurSum(env, body));
  // 解説ノートの新しい作り方（v53.249）: 段ごとに1回ずつ頼む（画面が段をつなぐ）
  if (source === 'ainote2') return _streamJson(() => _aiNote2Step(env, body));

  // すでにあるブックマークの一覧（名前と時刻）だけを読んで、大きな区切り（仕切り）を探す経路（v52.953）。
  // 動画も字幕も送らない。ブックマークを作り直さず、仕切りだけを後から入れるためのもの。
  if (source === 'bmlist') {
    if (mode !== 'chapters') return jsonRes({ error: 'source:bmlist は mode:chapters のみ対応しています' }, 400);
    return _aiDividersFromBookmarks(env, body.items, title, channel, playlist);
  }

  // 貼り付けられたチャプター一覧（テキスト／スクショ画像）を読み取る経路。
  // 動画も字幕も送らないので最も安い。ここでは表を構造化するだけで、
  // 時刻が書かれていない場合の位置決めは別リクエスト（titles付き）で行う。
  if (source === 'chapterlist') {
    if (mode !== 'chapters') return jsonRes({ error: 'source:chapterlist は mode:chapters のみ対応しています' }, 400);
    return _aiChapterListParse(env, body.listText, body.listImages);
  }

  if (source === 'youtube') {
    if (!ytId || !/^[\w-]{6,20}$/.test(ytId)) {
      return jsonRes({ error: 'ytId が不正です' }, 400);
    }
    // 動画の長さは字幕・チャプターの検証（欠損や打ち切りの判定）に使う。
    // 分からない場合は 0 のまま＝長さに依存する検証だけが働かない。
    return _streamJson(() => _aiSummaryYoutube(env, ytId, title, channel, playlist, mode, subLang, subOpts, chapOpts, Number(body.durationSec) || 0));
  }
  if (source === 'gdrive') {
    if (!gdFileId || !gdToken) {
      return jsonRes({ error: 'gdFileId と accessToken が必要です' }, 400);
    }
    return _streamJson(() => _aiSummaryGdrive(env, gdFileId, gdToken, title, channel, playlist, mode, subLang, subOpts, chapOpts));
  }
  return jsonRes({ error: 'source は youtube / gdrive / transcript を指定してください' }, 400);
}

// ── 長い処理の応答をストリーミングで返す ─────────────────────
// Cloudflareは応答が始まらないまま約100秒経つと接続を切る（524）。
// 以前ユーザーに届いた「error code: 524」はブラウザ→Worker間が切られた証拠
// （Geminiのサーバーは Cloudflare の後ろにいないので、524が届く経路は他にない）。
// 生成が100秒を超えると動画の長さに関係なく失敗していたのはこれ。
//
// 対策: 先に応答を開始し、処理中は10秒ごとに改行1つを流し続け、
// 終わったら本体のJSONを書いて閉じる。改行はJSONの先頭空白として合法なので、
// クライアントの res.json() はそのまま動く（クライアント変更不要・PWAキャッシュの影響なし）。
// ステータスは常に200になるため、成否は本文の error フィールドで伝える
// （クライアントは元々 d.summary / d.error を見て判定している）。
// ── 講師が上か下かを映像から取る（v53.263・解説ノートの役の段・Drive の動画だけ）──
// 字幕から推測した役の段が、トップとボトムを取り違えた（2.ラッソーXガードからのリアスイープ）。
// 2026-12-11 の試し（同じ動画・$0.018）で、映像と声だけから出した上下が字幕の「トップをキープ」等の時刻と合い、オーナーが「合ってる」と確かめた。
// 字幕は渡さない（字幕からの推測と独立に、映像と声だけで決めさせる）。書き出しを返すだけ・何も保存しない。
const ROLEVID_PROMPT = `添付は柔術（BJJ）の教則動画です。説明している講師と、技を受けるもう一人が映っています。
動画を見て、時間ごとに「講師がどの位置にいるか」を書き出してください。

決まり：
・講師は、声で説明している人です。話している人の口の動き・カメラに向かって説明している人で決めてください。決められなければ instructor にその理由を書く。
・position は次のどれか1つ：
  "top"（相手の上・相手の外側から抑える／パスする側。膝立ち・立って相手のガードの前にいる場合も含む）
  "bottom"（背中かお尻をマットにつけ、脚で相手に対している側＝ガードの側）
  "standing"（二人とも立っていて、どちらも寝ていない）
  "none"（講師が技を見せていない・説明だけ・組んでいない）
  "unsure"（映像から決められない）
・区切りは講師の position が変わるところ。動画の最初から最後まで、すき間なく。
・see は映像で実際に見えたことだけを短く（講師の道着の色、どちらが寝ているか）。見えないことを推測で書かない。
・時刻は動画の経過時間 m:ss。
出力は JSON のみ：{"instructor":"講師の見た目","partner":"もう一人の見た目","segments":[{"t":"m:ss","e":"m:ss","position":"...","see":"..."}]}`;
async function _aiRoleVid(env, body) {
  const { gdFileId, accessToken } = body || {};
  if (!gdFileId || !accessToken) return jsonRes({ error: 'gdFileId と accessToken が必要です' }, 400);
  const t0 = Date.now();
  const up = await _gdriveToGemini(env, gdFileId, accessToken);
  if (up.error) { const { status, ...e } = up; return jsonRes(Object.assign({ step: 'vrole' }, e), status || 502); }
  let r;
  try {
    r = await _geminiGenerate(env, [
      { fileData: { mimeType: up.mimeType, fileUri: up.fileUri } },
      { text: ROLEVID_PROMPT },
    ], { json: true, maxOutputTokens: 16384, mediaResolution: 'MEDIA_RESOLUTION_LOW', what: '講師の上下' });
  } finally {
    _deleteGeminiFile(env.GEMINI_API_KEY, up.geminiName);
  }
  const ms = Date.now() - t0;
  if (r.error) return jsonRes(Object.assign({}, r, { step: 'vrole', ms }), 502);
  const json = _aiNoteJson(r.summary);
  return jsonRes({ step: 'vrole', json, raw: json ? '' : String(r.summary || '').slice(0, 4000), usage: r.usage, costUsd: r.costUsd, model: r.model, ms, durationSec: up.durationSec });
}

function _streamJson(run) {
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();
  const enc = new TextEncoder();
  const timer = setInterval(() => { writer.write(enc.encode('\n')).catch(() => {}); }, 10000);
  (async () => {
    let out;
    try {
      const res = await run();               // 既存の処理は Response を返すのでそのまま使う
      out = await res.text();
    } catch (e) {
      out = JSON.stringify({ error: 'サーバー内部エラー', detail: String((e && (e.message || e.name)) || e).slice(0, 300) });
    }
    clearInterval(timer);
    try { await writer.write(enc.encode(out)); } catch (e) {}
    try { await writer.close(); } catch (e) {}
  })();
  return new Response(readable, { status: 200, headers: { 'Content-Type': 'application/json', ...CORS } });
}

// ── モード別プロンプト選択 ──────────────────────────────────
// 動画を送る経路のプロンプト（字幕生成・チャプター検出・分岐抽出）。
// 要約と一言は字幕テキストから作るので、ここは通らない。
function _promptFor(mode, ctx, subLang, subOpts, chapOpts) {
  if (mode === 'subtitle') return _aiSubtitlePrompt(ctx, subLang, subOpts);
  if (mode === 'chapters') return _aiChaptersPrompt(ctx, chapOpts, null);
  return _aiBranchPrompt(ctx);   // 残るは branch のみ（summary / desc は字幕から作る）
}

// 生成オプション（mode別）。字幕は本文が長いので出力枠を大きく取り、思考は切って全部本文に回す。
function _genOptsFor(mode) {
  if (mode === 'branch')   return { json: true };
  if (mode === 'subtitle') return { maxOutputTokens: 65536, thinkingBudget: 0, temperature: 0.3, what: '字幕', mediaResolution: 'MEDIA_RESOLUTION_LOW' };
  // チャプターは出力そのものは短いが「どこで話題が変わるか」の判断に思考を使わせたい。
  // 2.5系は思考トークンも maxOutputTokens を食うので、思考ぶんを上乗せした枠を取る。
  // 長い動画を細かく区切ると100件を超える。16384 では思考ぶんを引くと足りず途中で切れるので広げる（v52.965。課金は実際に出た分だけ）
  if (mode === 'chapters') return { json: true, maxOutputTokens: 32768, thinkingBudget: 4096, temperature: 0.2, what: 'チャプター' };
  // 要約は既定(8192)だと「細かめ」で足りず、途中で切れた本文がそのまま保存されていた。
  // 2.5系は思考トークンも maxOutputTokens を食うので、思考ぶんを上乗せした枠を取る。
  if (mode === 'summary') return { maxOutputTokens: 16384, thinkingBudget: 2048, what: '要約' };
  return {};
}

// 字幕生成: 動画の音声をSRT形式に文字起こし（必要なら指定言語へ翻訳）
const SUB_LANG_NAMES = { ja:'日本語' };

function _aiSubtitlePrompt(ctx, subLang, subOpts) {
  const o = subOpts || {};
  const langName = SUB_LANG_NAMES[subLang] || null;
  const rules = [];

  if (subLang === 'orig' || !langName) {
    rules.push('話されている言語のまま文字起こしする（翻訳しない）');
  } else {
    rules.push(`音声が${langName}以外なら自然な${langName}に翻訳する。${langName}の音声ならそのまま文字起こしする`);
  }

  if (o.terms === 'english')        rules.push('柔術の専門用語は英語表記のまま残す（guard, sweep, pass 等）');
  else if (o.terms === 'translate') rules.push('柔術の専門用語もできるだけ訳語にする');
  else if (subLang === 'ja')        rules.push('柔術用語（ガード, スイープ, パスガード, マウント, バックテイク, ラペラ 等）は無理に和訳せずカタカナで表記する');

  if (subLang === 'ja') {
    rules.push(o.style === 'dearu' ? '文体は「である調」で統一する' : '文体は「ですます調」で統一する');
  }

  if (o.verbatim === 'verbatim') rules.push('言い回しを省略せず、話した通りに逐語で起こす');
  else                           rules.push('冗長な言い回しは削り、意味を保ったまま字幕として読みやすい長さに整える');

  rules.push(o.fillers === 'keep'
    ? 'フィラー（えーと, you know 等）もそのまま残す'
    : 'フィラー（えーと, あの, you know, like 等）と言い直しは省く');

  if (o.onScreen) rules.push('ホワイトボードやテロップなど画面内の重要な文字も、該当時刻の字幕として補足する');

  // 行の折り返しはクライアント側が決定論的にやり直すので、ここでは指定しない。
  // モデルに任せても字数は守られず、守らせても表示前に上書きされるだけで無意味。
  // 代わりに「表示側では直せないもの」＝キューの区切り方（時間の粒度）だけを指定する。
  const perCue = Math.max(20, (Number(o.maxChars) || 20) * (Number(o.maxLines) || 2));

  return `この動画の音声を最初から最後まで文字起こしし、SRT形式の字幕を作成してください。
${ctx ? '\n【動画情報】\n' + ctx + '\n' : ''}
【厳守】
- 出力はSRT本文のみ。前置き・解説・コードフェンスは一切書かない
- 通し番号は1から連番
- タイムコードは MM:SS,mmm --> MM:SS,mmm 形式（分:秒,ミリ秒。時間の桁は付けない）
  1時間を超えても分で数え続ける（例: 59:59 の次は 60:00、67:50、105:30）
- 実際の発話タイミングに正確に合わせる
- 1つの字幕は1〜6秒を目安に、文や句の切れ目で区切る（長い説明は複数の字幕に分ける）
- 1つの字幕は${perCue}文字程度まで。超えるなら発話タイミングに沿って別の字幕に分ける
- 字幕テキスト内では改行しない。1つの字幕の本文は1行で書く（折り返しは表示側で行う）
- ただしSRTの体裁は厳守する。各字幕は「通し番号 / タイムコード / 本文」の3行で書き、
  字幕と字幕の間には必ず空行を1行入れる（空行を省略しない）
- タイムコードは動画の先頭を 00:00,000 として数える（途中から始めない）
- 無音・発話の無い区間には字幕を作らない
- 「1、2、3…」とレップ（回数）を数えているだけの区間は書き起こさない
${rules.map(r => '- ' + r).join('\n')}

出力例:
1
00:02,400 --> 00:05,120
クローズドガードから始めます

2
67:50,000 --> 67:53,500
1時間を超えても分で数え続けます`;
}

// ── チャプター検出 ────────────────────────────────────────
// 1本に複数のテクニックが収録された長尺教則を、話題の切り替わりで区切る。
// transcript が渡された時は字幕テキストだけを根拠に判定する（動画本体は送らない）。
const CHAP_MIN_SEC   = 45;      // これより短い区切りは作らせない（既定）
const CHAP_MAX_COUNT = 40;      // 件数の上限（既定）
const CHAP_TRANSCRIPT_MAX = 400000;  // 送られてくる字幕テキストの上限（文字）

// 説明の分量（v53.199・オーナー決定「分量は3段階」＝短く・ふつう・くわしく。それと「なし」）。
// 画面（js/vpanel.js の CHAP_DESCS）と同じ4つの名前。来ていなければ short＝今までの頼み方と同じ。
// 自動ブックマークの summary と、あとから説明だけ入れる（source:'bmdesc'）が同じ決まりを使う。
function _descKey(k) { return (k === 'none' || k === 'mid' || k === 'long') ? k : 'short'; }
const _DESC_COMMON = `  - title の言い直しにしない。何を話すかの予告・あらすじ（「〜について説明します」「〜を解説しています」「〜を紹介」「〜の方法」）で書かない
  - 中身そのものを言い切りで書く。具体的な体の使い方・持つ場所・順番・狙い・失敗しやすい点など、そこでしか分からないことを優先する`;
function _descRule(k, name) {
  k = _descKey(k);
  if (k === 'none') return `【${name}】書かない。すべて空（""）にする。`;
  if (k === 'mid') return `【${name}】そのチャプターで実際に語られている中身（要点・コツ・注意点）を、話の内容から2〜3文・120文字程度で書く。
${_DESC_COMMON}
  - 良い例: 「遠い側の襟を取ると相手の体の片側を固定でき、亀になって逃げられなくなる。肘を固定して頭を相手の腰の向こうへ入れ、自分が回り込むのではなく相手を引き寄せてサイドに入る。」
  - 講師が言っていないことを足さない。話の内容から中身が読み取れなければ、推測で書かずに空（""）にする`;
  if (k === 'long') return `【${name}】そのチャプターで実際に語られている中身を、次の形で書く。全体で250〜350文字程度。
  - 1行目: いちばんの要点を1〜2文
  - 2行目から: 改行して「・」で始まる箇条書きを3〜5個。手順・コツ・注意点・失敗しやすい点を、1個につき1文で
  - 行の区切りは改行（JSON の文字列の中では \\n）。見出し・番号・マークダウン記号は使わない
${_DESC_COMMON}
  - チャプターが短く、語られていることが少なければ、箇条書きを減らしてよい（水増ししない）
  - 良い例: 「遠い側の襟で相手の片側を固定し、引き寄せてサイドに入る。\\n・先にパンツかベルトで腰を押さえる\\n・襟を取ったら肘を固定し、頭を相手の腰の向こう側へ入れる\\n・自分が回り込まず、相手を自分の方へ引き寄せる\\n・襟を取っただけで肩を回すと、下の脚が戻ってきて正対される」
  - 講師が言っていないことを足さない。話の内容から中身が読み取れなければ、推測で書かずに空（""）にする`;
  return `【${name}】そのチャプターで実際に語られている中身（要点・コツ・注意点）を、話の内容から1〜2文・60文字程度までで書く。
${_DESC_COMMON}
  - 悪い例: 「クローズドガードの基礎について説明します」「ニーカットパスのやり方を解説」
  - 良い例: 「腰を切って相手の姿勢を崩し、右手で襟を深く持つのが基本」「膝を相手の太ももの上に乗せ、頭を低く保ったまま斜めに抜ける」
  - 話の内容から中身が読み取れなければ、推測で書かずに空（""）にする`;
}
function _descJson(k) {
  k = _descKey(k);
  return k === 'none' ? '' : k === 'mid' ? 'そこで語られている要点（2〜3文・120文字程度・無ければ空）'
    : k === 'long' ? '要点1〜2文\\n・箇条書き3〜5個（全体で250〜350文字程度・無ければ空）'
    : 'そこで語られている要点（題名の言い直しにしない・60文字程度まで・無ければ空）';
}
// くわしい説明は返しが長い（100件×約300文字）。件数が多いときに途中で切れないよう枠を広げる（課金は実際に出た分だけ）
function _chapGen(chapOpts) {
  const g = _genOptsFor('chapters'), k = _descKey(chapOpts && chapOpts.desc);
  return (k === 'mid' || k === 'long') ? { ...g, maxOutputTokens: 65536 } : g;
}

function _aiChaptersPrompt(ctx, chapOpts, transcript) {
  const o = chapOpts || {};
  const minSec = Math.max(10, Math.min(600, Number(o.minSec) || CHAP_MIN_SEC));
  const maxCount = Math.max(2, Math.min(200, Number(o.maxCount) || CHAP_MAX_COUNT));   // 上限は画面が動画の長さから出す（v52.965。以前は80で頭打ち）
  const titleLen = Math.max(6, Math.min(40, Number(o.titleLen) || 18));
  // 画面で選んだ件数（10・20・30。v52.966）。来ていなければ前の版の「最大◯件」で頼む
  const count = Number(o.count) > 0 ? Math.max(1, Math.min(100, Math.round(Number(o.count)))) : 0;
  const sumRule = _descRule(o.desc, 'summary'), sumJson = _descJson(o.desc);

  // チャプター一覧が渡された時は「位置合わせ」に切り替える。
  // 何が何件あるかは確定しているので、探すのは各章の開始時刻だけ。
  const titles = Array.isArray(o.titles) ? o.titles.filter(t => String(t || '').trim()) : [];
  if (titles.length) return _aiChapterAlignPrompt(ctx, titles, transcript);

  const source = transcript
    ? `以下は、この動画の字幕（発話の文字起こし）です。各行の先頭 [M:SS] はその発話が始まる時刻です。
これだけを根拠に、話題が切り替わる点を判定してください。

【字幕】
${transcript}`
    : 'この動画を最初から最後まで視聴し、話題が切り替わる点を判定してください。';

  return `あなたはブラジリアン柔術(BJJ)に精通したアシスタントです。
1本の長い教則動画に複数のテクニック／トピックが連続して収録されています。その区切り（チャプター）を検出してJSONで出力してください。
${ctx ? `\n【動画情報】\n${ctx}\n` : ''}
${source}

【チャプターの単位】話の内容のまとまりを1チャプターとする。1つの技の中でも、手順の段階（組み手・崩し・足の抜き方・仕上げ など）、相手の反応による分岐、よくある失敗、ドリル・実演に移るところは区切る。
【区切ってよい点】扱うテクニックが変わる／ポジションや状況設定が変わる／解説から実演やスパーに移る、など話の内容が実際に切り替わる点。
【区切ってはいけない点】カメラの切り替わり、言い直し。これらは前のチャプターに含めること。
【start】そのチャプターの話が始まる時刻。「次は〜をやります」のような予告から始まる場合はその予告を含めた時刻にする。動画の先頭を 0:00 として数える。
【最初のチャプター】動画の冒頭（0:00 付近）から必ず1つ目を始めること。
【title】そのチャプターの中身が分かる短い日本語のタイトル。${titleLen}文字程度まで。
  - 通し番号（「1.」「第1章」等）や記号で飾らない。内容だけを書く
  - 柔術用語（ガード, スイープ, パスガード, マウント, バックテイク, ラペラ 等）はカタカナで表記する
  - 「〜について」「〜の解説」のような中身の無い語尾は付けない
  - 良い例: 「デラヒーバから足関節」「ニーカットの膝の入れ方」「クローズドガードのグリップ作り」
${sumRule}
【sections（仕切り）】items をいくつかの大きなまとまりに分け、各まとまりの最初のチャプターの start と、そのまとまりの短い見出しを返す。ブックマーク一覧に、文字だけの仕切りとして挟むためのもの。
  - 字幕（話の内容）から判断して、扱うテクニック・ポジション・テーマが大きく変わる所だけに入れる。1時間あたり3〜8か所程度が目安
  - start は items のどれか1つの start と同じ値にする
  - 1つのまとまりに items が3件以上入るようにする
  - items が6件未満の時や、大きな区切りが無い時は [] にする
  - title は${titleLen}文字程度までの日本語。通し番号や記号で飾らない。柔術用語はカタカナ

【厳守】
- 出力は次のJSONのみ。前置き・解説・コードフェンスは書かない
- start は時刻の早い順に並べ、同じ時刻を2回出さない
${count
  ? `- チャプターは${count}件前後（${Math.max(1, count - 2)}〜${count + 2}件）にする。
- 先に動画（字幕）の最初から最後までを見渡し、話の量に合わせて${count}件を全体にまんべんなく配分してから区切る。頭から順に刻んでいって、後半を少なくしたり省いたりしない
- 区切りの長さは内容に合わせてよいが、前半だけ細かく後半が粗い、のような偏りは作らない`
  : `- チャプターは最大${maxCount}件まで。迷ったら刻む（多い分は後から削れる）`}
- 動画（字幕）の最後まで区切る。途中で打ち切らない
- 実際に動画（字幕）に無い内容を推測で足さない

{"items":[{"start":"M:SS または H:MM:SS","title":"短い日本語のタイトル","summary":"${sumJson}"}],"sections":[{"start":"items のどれかの start と同じ値","title":"まとまりの短い見出し"}]}`;
}

// 位置合わせ: チャプターの顔ぶれと順序は公式の表で確定済み。開始時刻だけを探させる。
// 自由検出より精度が出るうえ、教則の目次と完全に一致した区切りになる。
function _aiChapterAlignPrompt(ctx, titles, transcript) {
  const list = titles.map((t, i) => `${i + 1}. ${t}`).join('\n');
  const source = transcript
    ? `以下は、この動画の字幕（発話の文字起こし）です。各行の先頭 [M:SS] はその発話が始まる時刻です。
これを読んで、各チャプターがどこから始まるかを判定してください。

【字幕】
${transcript}`
    : 'この動画を最初から最後まで視聴し、各チャプターがどこから始まるかを判定してください。';

  return `あなたはブラジリアン柔術(BJJ)に精通したアシスタントです。
この動画の公式チャプター一覧はすでに分かっています。あなたの仕事は、各チャプターが動画のどこから始まるかを特定することだけです。
${ctx ? `\n【動画情報】\n${ctx}\n` : ''}
【公式チャプター一覧（これが正解。全${titles.length}件）】
${list}

${source}

【厳守】
- title は上の一覧の文字列を一字一句そのまま返す。翻訳・要約・言い換え・記号の付け足しをしない
- 項目を増やさない・減らさない・並べ替えない。上から順に必ず${titles.length}件返す
- start は動画の先頭を 0:00 として数えた、そのチャプターが始まる時刻
- start は必ず前の項目より後（同じ時刻や逆転はさせない）
- 1つ目は通常 0:00 付近から始まる
- どうしても位置が判断できない項目は start を null にする。推測で埋めない
- 出力は次のJSONのみ。前置き・解説・コードフェンスは書かない

{"items":[{"start":"M:SS または H:MM:SS。不明なら null","title":"一覧のタイトルをそのまま"}]}`;
}

// 貼り付けられたチャプター一覧（テキスト／スクショ画像）を構造化する。
// 表に何が書いてあるかを写すだけで、動画の中身は一切見ない。
function _aiChapterListPrompt(hasImage) {
  return `これはブラジリアン柔術の教則DVD/動画の「公式チャプター一覧（目次）」です。${
    hasImage ? '画像とテキストの' : ''}内容から、チャプターを載っている順にすべて抜き出してJSONで出力してください。

【title】表に書かれているタイトルをそのまま写す。翻訳・要約・言い換えを絶対にしない
  - 英語なら英語のまま、日本語なら日本語のまま写す
  - 行頭の通し番号（"1." "01" "Chapter 3" "第2章" 等）は番号部分だけ取り除き、タイトル本体は原文のまま
【start】その項目に「開始時刻」が書かれていればその値。無ければ null
【duration】その項目に「長さ・尺」が書かれていればその値。無ければ null
  - 時間が1つしか書かれていない表では、値が項目ごとに増え続けるなら開始時刻、
    そうでなければ各章の長さ、と判断して振り分ける
【含めないもの】見出し行、収録時間の合計、価格・購入案内・出演者・解説文・レビューなど、チャプターでないもの

【厳守】
- 出力は次のJSONのみ。前置き・解説・コードフェンスは書かない
- 表に載っている項目を飛ばさない。順序も変えない
- 読み取れない項目があっても、読めた範囲だけを返す

{"items":[{"title":"原文のまま","start":"H:MM:SS / M:SS。無ければ null","duration":"同上。無ければ null"}]}`;
}

const CHAP_LIST_TEXT_MAX  = 60000;   // 貼り付けテキストの上限（文字）
const CHAP_LIST_IMG_MAX   = 6;       // 画像の枚数上限
const CHAP_LIST_IMG_BYTES = 8000000; // 画像1枚あたりのbase64長の上限

async function _aiChapterListParse(env, listText, listImages) {
  const text = String(listText || '').trim().slice(0, CHAP_LIST_TEXT_MAX);
  const imgs = (Array.isArray(listImages) ? listImages : [])
    .filter(im => im && typeof im.data === 'string' && im.data.length <= CHAP_LIST_IMG_BYTES)
    .slice(0, CHAP_LIST_IMG_MAX);
  if (!text && !imgs.length) return jsonRes({ error: 'チャプター名のテキストか画像が必要です' }, 400);

  const parts = [];
  for (const im of imgs) {
    parts.push({ inlineData: { mimeType: im.mimeType || 'image/jpeg', data: im.data } });
  }
  parts.push({ text: _aiChapterListPrompt(imgs.length > 0) + (text ? `\n\n【貼り付けられたテキスト】\n${text}` : '') });

  const result = await _geminiGenerate(env, parts, {
    json: true, maxOutputTokens: 16384, thinkingBudget: 1024, temperature: 0, what: 'チャプター一覧',
  });
  if (result.error) return jsonRes(result, 502);
  return jsonRes({
    summary: result.summary, usage: result.usage, costUsd: result.costUsd, via: 'chapterlist',
  });
}

// 動画から検出する時のフレーム間引き。
// Gemini は既定で毎秒1フレーム（≈258トークン/枚）を見るため、1時間で約100万トークンに達し、
// 長尺だと入力がコンテキスト上限を超えて検出そのものができない。
// チャプターの判断材料は主に音声（「次は〜をやります」等）なので、
// 長い動画はフレームを間引いて全体を1回で読み切れるようにする。
const CHAP_THIN_FROM_SEC    = 1800;    // これを超える動画だけ間引く（短い動画は既存の挙動のまま）
const CHAP_INPUT_BUDGET     = 700000;  // 入力全体のトークン目安（1Mコンテキストに余裕を残す）
const CHAP_TOKENS_PER_FRAME = 258;
const CHAP_TOKENS_PER_SEC_AUDIO = 32;  // 音声は間引けないので先に差し引く

function _chapThinVideo(filePart, durationSec) {
  const dur = Number(durationSec) || 0;
  if (!dur || dur <= CHAP_THIN_FROM_SEC) return filePart;
  // 音声ぶんは削れないため、残りをフレームに割り当てる
  const frameBudget = CHAP_INPUT_BUDGET - (CHAP_TOKENS_PER_SEC_AUDIO * dur);
  const raw = frameBudget / (CHAP_TOKENS_PER_FRAME * dur);
  const fps = Math.max(0.05, Math.min(0.5, Math.floor(raw * 100) / 100));
  return { ...filePart, videoMetadata: { ...(filePart.videoMetadata || {}), fps } };
}

// 音声だけで枠を超える長さは、フレームをいくら間引いても1回では読み切れない。
// 字幕の生成は区間分割できるので、そちら経由を案内する（無駄な課金をしない）。
function _chapTooLongForVideo(durationSec) {
  return (Number(durationSec) || 0) * CHAP_TOKENS_PER_SEC_AUDIO > CHAP_INPUT_BUDGET;
}

// fps 指定がこのAPIバージョンで通らなかった時だけ、間引き無しでもう一度試す。
// 「長すぎる」等の本当の失敗で二重に課金しないよう、フィールド不正のときに限る。
function _chapFpsRejected(r) {
  return /fps|Unknown name|Invalid JSON payload|INVALID_ARGUMENT/i.test(String(r?.detail || r?.error || ''));
}

async function _generateChapters(env, filePart, ctx, chapOpts, durationSec) {
  if (_chapTooLongForVideo(durationSec)) {
    return {
      error:  'この動画は長すぎて動画からの検出ができません',
      detail: '先に字幕を作成し、「字幕から検出」をお使いください',
    };
  }
  const gen    = _chapGen(chapOpts);
  const prompt = { text: _aiChaptersPrompt(ctx, chapOpts, null) };
  const thinned = _chapThinVideo(filePart, durationSec);
  if (thinned !== filePart) {
    const r = await _geminiGenerate(env, [thinned, prompt], gen);
    if (!r.error) return r;
    if (!_chapFpsRejected(r)) return r;
    console.log('[chapters] fps指定が通らなかったため間引き無しで再試行:', r.detail || r.error);
  }
  return _geminiGenerate(env, [filePart, prompt], gen);
}

// 字幕テキストのみでチャプターを検出する（Drive・Gemini Files APIを使わない軽い経路）
async function _aiChaptersFromTranscript(env, transcript, title, channel, playlist, chapOpts) {
  const text = String(transcript || '').trim();
  if (!text) return jsonRes({ error: '字幕テキストが空です' }, 400);
  // 上限を超えるぶんは切る（末尾を落とすとチャプターも欠けるので、その旨を返して知らせる）
  const clipped = text.length > CHAP_TRANSCRIPT_MAX;
  const body = clipped ? text.slice(0, CHAP_TRANSCRIPT_MAX) : text;

  const prompt = _aiChaptersPrompt(_ctxStr(title, channel, playlist), chapOpts, body);
  const result = await _geminiGenerate(env, [{ text: prompt }], _chapGen(chapOpts));
  if (result.error) return jsonRes(result, 502);
  return jsonRes({
    summary: result.summary, usage: result.usage, costUsd: result.costUsd,
    via: 'transcript', clipped,
  });
}

// ── いまあるブックマークに、説明だけを入れる（v53.199・オーナー決定「後から説明だけ入れる機能は要る」）──
// 受け取るのは字幕（[M:SS] 本文 の行）と、ブックマークの一覧 items:[{t:秒, label, want:説明がほしいか}]。動画は送らない。
// 返すのは {points:[{i:番号, text}]}。番号で返させる（時刻も名前も作らせない＝必ず実在するブックマークに入る）。
// 分量は自動ブックマークと同じ決まり（_descRule）。
async function _aiBookmarkDescs(env, body, title, channel, playlist) {
  let text = String(body.transcript || '').trim();
  if (!text) return jsonRes({ error: '字幕テキストが空です' }, 400);
  const clipped = text.length > CHAP_TRANSCRIPT_MAX; if (clipped) text = text.slice(0, CHAP_TRANSCRIPT_MAX);
  const desc = _descKey(body.desc);
  if (desc === 'none') return jsonRes({ error: '説明の分量を選んでください' }, 400);
  const tm = t => { t = Math.max(0, Math.round(Number(t) || 0)); const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60, z = n => String(n).padStart(2, '0'); return h ? `${h}:${z(m)}:${z(s)}` : `${m}:${z(s)}`; };
  const src = (Array.isArray(body.items) ? body.items : []).slice(0, BMLIST_MAX);
  const want = src.map((it, i) => it && it.want ? i + 1 : 0).filter(Boolean);
  if (!want.length) return jsonRes({ error: '説明を入れるブックマークがありません' }, 400);
  const list = src.map((it, i) => `${i + 1}. [${tm(it?.t)}〜${src[i + 1] ? tm(src[i + 1].t) : '最後'}] ${String(it?.label || '').replace(/\s+/g, ' ').trim().slice(0, 200) || '（名前なし）'}${it && it.want ? '' : ' （書かない）'}`);
  const ctx = _ctxStr(title, channel, playlist);
  const prompt = `あなたはブラジリアン柔術(BJJ)に精通したアシスタントです。
以下は教則動画の字幕と、その動画に付けられたブックマーク（チャプター）の一覧です。
各ブックマークの区間（その時刻から次のブックマークの時刻まで）で語られていることを、字幕だけを根拠に、ブックマークの説明として書いてください。
${ctx ? `\n【動画情報】\n${ctx}\n` : ''}
【字幕】（各行の先頭 [M:SS] はその発話が始まる時刻）
${text}

【ブックマーク一覧（全${list.length}件）】（番号. [区間] 名前）
${list.join('\n')}

${_descRule(desc, 'text')}

【決まり】
- 書くのは「（書かない）」が付いていないブックマークだけ。i はそのブックマークの番号（1〜${list.length}）。番号の早い順に並べ、同じ番号を2回出さない
- その区間の字幕に書かれていることだけを書く。前後の区間の内容を混ぜない
- 区間に字幕がほとんど無い・中身が読み取れないブックマークは、points に入れない
- 柔術用語はカタカナ（ハーフガード、アンダーフック 等）
- 出力は次のJSONのみ。前置き・解説・コードフェンスは書かない

{"points":[{"i":番号,"text":"${_descJson(desc)}"}]}`;
  const result = await _geminiGenerate(env, [{ text: prompt }], { ..._genOptsFor('chapters'), maxOutputTokens: 65536, what: '説明' });
  if (result.error) return jsonRes(result, 502);
  return jsonRes({ summary: result.summary, usage: result.usage, costUsd: result.costUsd, via: 'bmdesc', clipped });
}

// ── つぶやきのまとめ（v53.328・Dashboard の試験版）──
// 受け取るのは、その期間のつぶやき（番号・日付・種類・タグ・本文）と、前のまとめ（あれば）。
// 返すのは番号で根拠を示した JSON。根拠の番号は画面の側でつぶやきの id に直し、実在しない番号は捨てる。
const MURMUR_SUM_MAX = 60000;
async function _aiMurmurSum(env, body) {
  const items = (Array.isArray(body.items) ? body.items : []).slice(0, 600);
  if (!items.length) return jsonRes({ error: 'つぶやきがありません' }, 400);
  let lines = items.map((m, i) => `${i + 1}. [${String(m?.d || '').slice(0, 10)}]${m?.k ? `［${String(m.k).slice(0, 40)}］` : ''}${m?.tags ? ` #${String(m.tags).slice(0, 80)}` : ''} ${String(m?.b || '').replace(/\s+/g, ' ').trim().slice(0, 600)}`).join('\n');
  const clipped = lines.length > MURMUR_SUM_MAX; if (clipped) lines = lines.slice(0, MURMUR_SUM_MAX);
  const prev = body.prev && typeof body.prev === 'object' ? body.prev : null;
  const prevTxt = prev ? [
    `期間: ${String(prev.period || '').slice(0, 40)}`,
    ...(Array.isArray(prev.problems) ? prev.problems.slice(0, 8).map(t => `課題: ${String(t).slice(0, 200)}`) : []),
    ...(Array.isArray(prev.wins) ? prev.wins.slice(0, 8).map(t => `手応え: ${String(t).slice(0, 200)}`) : []),
  ].join('\n') : '';
  const prompt = `あなたはブラジリアン柔術(BJJ)を練習している人の、練習日誌を読む相棒です。
以下は、その人が ${String(body.period || 'この期間').slice(0, 40)} に書いたつぶやき（短い練習メモ）です。番号. [日付]［種類］ #タグ 本文 の形です。
これを読んで、本人が「いま何を課題に思っているか」「どこに手応えを感じているか」を、本人に向けて短くまとめてください。

【つぶやき（全${items.length}件）】
${lines}
${prevTxt ? `\n【前のまとめ】\n${prevTxt}\n` : ''}
【決まり】
- つぶやきに書かれていることだけを根拠にする。書かれていない技・理由・アドバイスを足さない。励ましや指導は書かない
- problems は、くり返し出てくる・強く書かれている課題。wins は、うまくいった・分かった・手応えがあったこと。それぞれ多くて5つ、少なければ0でよい
- 同じ話題の複数のつぶやきは1つにまとめ、refs にその番号を全部入れる。refs が無い項目は書かない
- text は1〜2文・60文字程度まで。「〜について悩んでいる」より、何がどうなっているかを具体的に書く
- lead は全体を1文で（40文字程度まで）
${prevTxt ? '- changes は、前のまとめと比べて変わったこと（前の課題が手応えに変わった・新しく出てきた課題 等）。0〜3つ。refs は今回のつぶやきの番号（無ければ空）\n' : '- changes は空の配列にする\n'}- 柔術用語はカタカナ。です・ます調にしない（「〜している」「〜できた」の言い切り）
- 出力は次のJSONのみ

{"lead":"…","problems":[{"text":"…","refs":[番号]}],"wins":[{"text":"…","refs":[番号]}],"changes":[{"text":"…","refs":[番号]}]}`;
  const item = { type: 'OBJECT', properties: { text: { type: 'STRING' }, refs: { type: 'ARRAY', items: { type: 'INTEGER' } } }, required: ['text', 'refs'] };
  const schema = { type: 'OBJECT', properties: { lead: { type: 'STRING' }, problems: { type: 'ARRAY', items: item }, wins: { type: 'ARRAY', items: item }, changes: { type: 'ARRAY', items: item } }, required: ['lead', 'problems', 'wins', 'changes'] };
  let result = await _geminiGenerate(env, [{ text: prompt }], { json: true, schema, maxOutputTokens: 16384, what: 'つぶやきのまとめ' });
  // 形の指定を受け付けなかった（4xx・何も書かれていない）ときだけ、指定なしで1回呼び直す（解説ノートの1段目と同じ）
  if (result.error && !result.quota && result.status >= 400 && result.status < 500) result = await _geminiGenerate(env, [{ text: prompt }], { json: true, maxOutputTokens: 16384, what: 'つぶやきのまとめ' });
  if (result.error) return jsonRes(result, 502);
  return jsonRes({ summary: result.summary, usage: result.usage, costUsd: result.costUsd, via: 'murmursum', clipped });
}

// ── 解説ノート（v53.208・引き継ぎ書の仕様に戻した）──
// 頼み方は引き継ぎ書「WAZA KIMURA：AI解説ノート機能」の「ノート生成」の文をそのまま使う
// （オーナー「最初の主旨が理解できてない」。v53.205〜207 は私が書き直した頼み方で、型と番号付き手順が消えていた）。
// 足したのはオーナーが後から頼んだものだけ: 範囲を選んで作る（v53.201）・テイスト3種類（v53.201）・ループは5〜30秒（「5分10分のループは意味ない」）。
// 時刻は字幕の行頭の時刻をそのまま写させる（秒に計算させない）。字幕だけを渡す（映像はフェーズ2）。モデルはほかの AI 機能と同じ（オーナー決定 Flash）。
// 受け取るのは字幕（[M:SS] 本文 の行）。返すのは下の形の JSON。サーバーは何も保存しない（画面の側が保存する）。
// テイスト（画面の側 js/vp-ainote.js の TASTES と同じ2つの名前。v53.212 オーナー決定）
// どちらも講師が言っていないことは足さない。違うのは言い方だけ。
// v53.213 オーナー「2つのタイプの違いが全くない」: 1行の指示では、後ろの「足さない」に負けて同じ文になっていた。
// 欄ごとに何を変えるかを具体的に書き、言い換え・例え話は「足す」に当たらないと明記する。
const AINOTE_TASTES = {
  video: `書き方：「動画に沿って」
・講師の言い回しをそのまま日本語にした短い文で書く。講師が話した順番を変えない。
・例え話、「つまり」「言い換えると」「〜のようなもの」は使わない。
・lead・why・本文は講師の説明を並べるだけで、各1〜2文に収める。
・手順・要点の文は、講師がその場で言った言葉に近い形で、1文ずつ短く。`,
  reword: `書き方：「言い換えて丁寧に」（講師の言葉をそのまま写した文は不可）
・lead：講師の主張を別の言葉で言い直し、身近な例え話を1つ入れる。2〜4文。
・各パートの why（理論は本文）：講師の説明を「つまり〜ということです」と別の言葉で言い直し、柔術以外の身近な例え話を必ず1つ入れ、例えのどこが技のどこに当たるかまで書く。3〜5文。
・手順・要点の文：講師の言い回しを写さず、初めて聞く人に伝わる言葉に言い直す。講師がその動作の目的を言っていれば「〜するため」と添える。
・言い換えと例え話は「足す」には当たらない。足してはいけないのは、講師が言っていない事実・理由・コツだけ。`,
};
function _aiNotePrompt(ctx, text, range, taste) {
  return `あなたは柔術の指導経験が豊富なコーチです。以下は教則動画の字幕です（[m:ss] は時刻）。
学ぶ人のために、要約ではなく「咀嚼した解説ノート」を作ってください。
${range ? `字幕は動画の ${range} の部分です。この範囲だけを解説してください。\n` : ''}${ctx ? `\n動画情報：\n${ctx}\n` : ''}
手順：
1. 字幕を内容のまとまり（パート）に分け、各パートの型を判定する。
   theory＝原則や理由の説明 / procedure＝技の手順 / live＝スパーや実戦の解説 / drill＝ドリル
2. 型に合わせて書く。
   theory：講師が説明している「なぜ」を分かりやすく説明する。講師が言っている間違えやすい点と、理解を確かめる問いを付ける。
   procedure：番号付きの手順にし、各ステップに開始・終了の時刻を付ける。講師が「なぜこの順番・この形か」を言っていれば一言添え、講師が実演する失敗例があれば時刻付きで入れる。
   live：何が起きたか → どの原則が出ているか。
   drill：やり方・回数・意識する点。
3. 技が「前の技を防がれたら次」という順で並ぶ章なら map を true にし、各パートの trig に「使う場面（相手の反応）」を書く。

${AINOTE_TASTES[taste] || AINOTE_TASTES.video}

守ること：
・日本語。技名はカタカナで統一。
・講師が言っていないこと（前提・理由・コツ・一般論）は足さない。字幕から読み取れない欄は空にする。
・上の「書き方」はすべての文に当てはめる。書き終えたら、各文が「書き方」に合っているか見直す。
・時刻は必ず字幕にある時刻を使う（行頭の m:ss をそのまま写す）。各パートの代表場面を shot に入れる。
・時刻の区間（開始〜終了）は1つの動作・1つの要点だけにし、長さは5〜30秒にする。1分・5分の区間は作らない。
・出力は指定の JSON のみ。

JSON の形（型ごとに使う欄だけ書く）：
{"title":"章全体の核心を一文で","lead":"章全体の核心を2〜3文で","map":false,
 "table":null,
 "sections":[
  {"type":"procedure","name":"技の名前","trig":"使う場面","shot":"m:ss","why":"なぜこの順番・この形か",
   "steps":[["手順","m:ss","m:ss"]],"ng":["講師が実演する失敗例","m:ss","m:ss"]},
  {"type":"theory","name":"","shot":"m:ss","why":"講師が説明している、なぜそうなるか",
   "points":[["説明","m:ss","m:ss"]]},
  {"type":"live","name":"","shot":"m:ss","what":"何が起きたか","principle":"どの原則が出ているか","points":[["場面","m:ss","m:ss"]]},
  {"type":"drill","name":"","shot":"m:ss","how":"やり方","reps":"回数","focus":"意識する点","points":[["場面","m:ss","m:ss"]]}],
 "pitfalls":["間違えやすい点"],
 "check":[{"q":"理解を確かめる問い","a":"答え"}],
 "common":["全体を通しての共通点"]}
・table は前提を比べる表があるときだけ {"cols":["",""],"rows":[["",""]]}。無ければ null
・失敗例が無ければ ng は null。pitfalls・check・common は無ければ []

字幕：
${text}`;
}
// ── 解説ノートの新しい作り方（v53.249・2026-12-11 オーナー「じゃあ実装しろ」）──
// 実験（scratchpad の lab3_q3.mjs・一度も見ていない7本×3回で、誤り 1本あたり 5.1個／Sonnet 8.6個・約1分15秒）と同じ頼み方の文。
//   ① 抜き出し（字幕を区切り、区切りごとに同時に） → ② 骨組み（パート分け・手順か原則か） → ③ 土台（パートごとに同時に・材料だけで書く）
//   → ④ 点検（1文ずつ字幕と突き合わせ、食い違う・確かめられない文は消す） → ⑤ 補足（例え・言い換えを別枠で1つ・意味を変えていないか確かめて残す）
// 全部 Haiku。段をつなぐのは画面（js/vp-ainote.js の run2）。サーバーは1回の呼び出しで1つの頼みだけを AI に送る
// （1回の呼び出しで約50回 AI を呼ぶと、Cloudflare の1回あたりの外部への呼び出しの上限・同時接続の上限にかかるため）。何も保存しない。
const AINOTE2 = { model: 'claude-haiku-5-5', price: { in: 0.10, out: 0.50 }, effort: { role: 'medium', ex: 'medium', ol: 'none', wr: 'medium', ck: 'medium', ad: 'medium', adck: 'medium' } };
const _n2s = (x, n) => String(x == null ? '' : x).slice(0, n);
// 役（v53.259・2026-12-11 オーナー「それでいい、入れて」）: 誰が動くかを「自分／相手」ではなく役の名前で書かせる。
// 4本×3回の試し（scratchpad の lab3_q5.mjs）で、前の作り方が自分と相手を取り違えた11か所の誤りが 9件 → 3件。
// 画面が ⓪ 役の段（step 'role'）で決めた roles・scenes を、抜き出し・土台・点検に渡す。渡されなければ今までの頼み方のまま。
function _n2Roles(b) {
  const roles = (Array.isArray(b && b.roles) ? b.roles : []).filter(r => r && r.name).slice(0, 2).map(r => ({ name: _n2s(r.name, 12), desc: _n2s(r.desc, 80) }));
  if (roles.length < 2) return '';
  const scenes = (Array.isArray(b.scenes) ? b.scenes : []).filter(x => x && x.speaker).slice(0, 200).map(x => `${_n2s(x.t, 9)}〜${_n2s(x.e, 9)} 講師＝${_n2s(x.speaker, 12)}`);
  return `役（この動画で技をかけ合う2人）：
${roles.map(r => `・${r.name}：${r.desc}`).join('\n')}
講師がどちらの役として話しているか（場面ごと）：
${scenes.join('\n')}
・誰が動くかは、必ず上の役の名前で書く。「自分」「相手」「私」「僕」「こちら」を主語に使わない。
・字幕の I・me・my・私・僕・こっち は、その時刻に講師が演じている役。you・相手・she・he は、その場面の言葉の流れで決める。
・誰の動きか確かめられなければ、その文は書かない。`;
}
function _aiNote2Prompt(step, b) {
  const RR = _n2Roles(b);
  if (step === 'role') return `下は柔術の教則動画の字幕です。この動画で技をかけ合う2人に、役の名前を付けてください。
・roles：2つ。名前は次の順で決める。
  ① 寝技で上下がある場面が中心（ガード・パス・抑え込み・エスケープなど）なら「トップ」と「ボトム」。
  ② 立ち技が中心なら「攻める人」と「守る人」。
  ③ どちらでもない（ダブルガード・50/50 など上下が無い）なら、この動画での役目で短く（8字まで）。
  desc はその役が何をする人か1文。
・scenes：講師が実演・説明している場面ごとに、講師（字幕の I・me・my・私・僕・こっち）がどちらの役として話しているか。t, e は行頭の m:ss をそのまま写す。分からない場面は speaker を "不明" にする。
・字幕で確かめられることだけ。出力は JSON のみ：{"roles":[{"name":"","desc":""}],"scenes":[{"t":"m:ss","e":"m:ss","speaker":""}]}

字幕：
${_n2s(b.text, 120000)}`;
  if (step === 'ex') return `下に柔術の教則動画の字幕（担当の部分とその前後）があります。あなたの担当は ${_n2s(b.a, 12)}〜${_n2s(b.b, 12) || '最後'} の部分だけです。
その部分で講師が言っていることを、字幕で確かめられる範囲だけで一覧にしてください。解説はまだ書きません。前後は、何の話か・誰の動きか・体のどこの話かをつかむためだけに読む。
いちばん大事な決まり：字幕に書かれていないことを足さない。推測・一般論・あなたの知識で補わない。聞き取れない・意味が取れない所は項目にしない（少なくてよい）。
・1項目＝講師が言った1つのこと（やり方の1手順／原則／理由／条件／失敗例／例外）。
・quote：根拠の講師の言葉を字幕からそのまま写す（短く・語を変えない）。
・ja：quote の意味を日本語1文で。${RR ? '主語（誰が動くか）は下の役の名前で書く。条件・順序・左右・上下・向き・体の部位は字幕のとおり。' : '主語（誰が動くか）・条件・順序・左右・上下・向き・体の部位は字幕のとおり。字幕で誰の動きか分からなければ、主語を補わない。'}講師が理由を言っていなければ理由を書かない。英語の語を残さない。日本語の字幕なら音声認識の誤字・言い淀みだけを直す。
・日本語の字幕は音声認識なので誤字が多い。技名・用語の誤字は、文脈で確かに分かるときだけ柔術の正しい用語に直す（分からなければその項目は書かない）。誤字のまま書かない。
・講師が相手役に出した指示（「〜して」「〜してみて」）は自分の手順ではない。相手の動きとして書くか、書かない。
・講師が言い直した・撤回した所は、最後の言い方だけを使う。可能性・例の話（〜することもある）を、決まり・禁止に変えない。
・質疑応答は、質問の場面・条件（どんなときの話か）を同じ項目に入れる。
・kind：手順（やり方・動きの順番）／原則（考え方・概念・なぜ）／失敗（やってはいけないこと・よくある誤り）／但し書き（例外・条件）／雑談（あいさつ・宣伝・技の中身でないもの）。
・t, e：区間。行頭の m:ss をそのまま写す（5〜30秒）。
・出力は JSON のみ：{"items":[{"ja":"","quote":"","kind":"","t":"m:ss","e":"m:ss"}]}
${RR ? '\n' + RR + '\n' : ''}
字幕：
${_n2s(b.text, 60000)}`;
  if (step === 'ol') return `下は柔術の教則動画で講師が言ったことの一覧（時刻順）です。これを、話題の切れ目でパートに区切ってください。内容は書かず、区切り方だけを決めます。
・sections：時刻順に${Math.max(2, Math.min(12, Number(b.nSec) || 4))}パート前後。各パートは start（そのパートの最初の項目の番号）から、次のパートの start の手前まで。最初のパートの start は 1。
  話題が変わる所（別の技・別の場面・別の原則に移る所）で区切る。
  type：そのパートが主に「手順」（技のやり方を順に見せる）か「原則」（考え方・なぜを説明する）か。
  name：パートの見出し。その範囲の項目に書かれている言葉で短く（20字まで）。
・title：動画全体の題。一覧の言葉で20字まで。
・出力は JSON のみ：{"title":"","sections":[{"start":1,"name":"","type":"手順"}]}

一覧：
${_n2s(b.cl, 60000)}`;
  if (step === 'wr') { const proc = b.type === '手順';
    return `柔術の教則動画の解説ノートの1パートを書きます。このパート：「${_n2s(b.name, 60)}」（${proc ? '手順のパート' : '原則のパート'}）。
材料（講師が言ったこと）だけを使って書く。材料に無いこと（理由・順序・タイミング・体の使い方・場面・例え）を足さない。分かりやすくするための補足もここでは書かない。
材料どうしが食い違うときや、材料だけでは意味が通らないときは、その文を書かない（少なくてよい）。
${proc
  ? '・steps：やり方を、講師が見せた順番で1手ずつ。誰が（' + (RR ? '役の名前' : '自分／相手') + '）・左右・上下・向きは材料のとおり（材料で分からなければ書かない）。\n・points：手順以外で講師が言った要点・理由・失敗・例外（あれば）。'
  : '・points：講師が言った原則・理由・条件・失敗・例外を1文ずつ。理由は講師が言ったものだけ。\n・steps：講師がやり方の順番を見せていれば、その順で（無ければ空）。'}
・各文に src（根拠の材料の番号）を付ける。1文は短く、日本語・です・ます調・やさしい言葉。英語の語を残さない。講師の「私」は書かない。${RR ? '誰が動くかは役の名前で書く（自分・相手・私・僕を使わない）。' : ''}
・出力は JSON のみ：{"steps":[{"text":"","src":[1]}],"points":[{"text":"","src":[1]}]}
${RR ? '\n' + RR + '\n' : ''}
材料：
${_n2s(b.mat, 40000)}

字幕（材料の前後。何の話か・誰の動きかの確認用）：
${_n2s(b.win, 40000)}`; }
  if (step === 'ck') return `あなたは柔術の解説ノートの事実確認係です。下の各文が、字幕の講師の言葉で確かめられるかを1文ずつ判定してください。
ok：字幕で講師がそう言っている（言い換えは可）。
ng：字幕と食い違う（主語・自分と相手・左右・上下・順序・条件・体の部位の取り違え、講師が否定したことを肯定）か、字幕で確かめられないこと（講師が言っていない理由・順序・場面・一般論）が入っている。
音声認識の誤字のまま書かれた語・意味の通らない語も ng。${RR ? '\n誰が動くか：各文の動作をしている役が、字幕のその場面で実際にその動作をしている人と同じか、1文ずつ確かめる（講師がどちらの役で話しているかは下の表）。違えば ng。' : ''}
迷ったら ng。出力は JSON のみ：{"v":[{"id":"s1","ok":true,"why":""}]}
${RR ? '\n' + RR + '\n' : ''}
文：
${_n2s(b.lines, 30000)}

字幕：
${_n2s(b.win, 40000)}`;
  if (step === 'ad') return `下は柔術の解説ノートの1パート「${_n2s(b.name, 60)}」の本文です（事実確認済み）。読む人の理解を助ける補足を1つだけ考えてください。
・身近な動作に置き換えた例え、または別の言い方での言い換え。読んですぐ場面が浮かぶものだけ。
・本文に無い事実（理由・順序・体の使い方・効果）を足さない。本文の意味を変えない・強めない。
・良い補足が無ければ {"text":""} を返す（無理に作らない）。
・日本語・です・ます調・2文まで。出力は JSON のみ：{"text":""}

本文：
${_n2s(b.base, 20000)}`;
  if (step === 'adck') return `次の「補足」は、「本文」の意味を変えたり、本文に無い事実（理由・順序・体の使い方・効果）を足したりしていますか。誤解を招く例えも ng。迷ったら ng。
出力は JSON のみ：{"ok":true,"why":""}
本文：
${_n2s(b.base, 20000)}
補足：
${_n2s(b.text, 2000)}`;
  return '';
}
async function _aiNote2Step(env, body) {
  const step = String(body.step || '');
  // 講師が上か下かを映像から取る（v53.263・Drive の動画だけ）
  if (step === 'vrole') return _aiRoleVid(env, body);
  const prompt = _aiNote2Prompt(step, body);
  if (!prompt) return jsonRes({ error: '段の指定が正しくありません' }, 400);
  const t0 = Date.now();
  let r;
  // 混んでいる（429・5xx）ときだけ、少し待って頼み直す（何も書かれていないので料金は増えない）
  for (let tr = 0; tr < 4; tr++) {
    r = await _claudeGenerate(env, [{ text: prompt }], { effort: AINOTE2.effort[step], maxTokens: 64000 }, AINOTE2.model, AINOTE2.price);
    if (!(r && r.error && (r.status === 429 || r.status >= 500))) break;
    await new Promise(z => setTimeout(z, 3000 * (tr + 1)));
  }
  const ms = Date.now() - t0;
  if (r.error) return jsonRes(Object.assign({}, r, { step, ms }), 502);
  const json = _aiNoteJson(r.summary);
  return jsonRes({ step, json, raw: json ? '' : String(r.summary || '').slice(0, 4000), usage: r.usage, costUsd: r.costUsd, model: r.model, ms, finish: r.finish || '' });
}

async function _aiNote(env, body, title, channel, playlist) {
  let text = String(body.transcript || '').trim();
  if (!text) return jsonRes({ error: '字幕テキストが空です' }, 400);
  const clipped = text.length > CHAP_TRANSCRIPT_MAX; if (clipped) text = text.slice(0, CHAP_TRANSCRIPT_MAX);
  // 範囲を選んで作るとき（v53.201）: 画面の側がその範囲の字幕だけを送り、range に「2:00〜5:30」の形で範囲を書く
  const range = String(body.range || '').replace(/[^0-9:〜]/g, '').slice(0, 30);
  const ctx = _ctxStr(title, channel, playlist);
  // v53.215 からは2段（_aiNoteTwoStep）。taste は受け取っても使わない（テイストの選択は無くした）
  return _aiNoteTwoStep(env, ctx, text, range, clipped, ['pro', 'haiku', 'haikum', 'haikunr', 'sonnet'].includes(body.model) ? body.model : 'flash');
}

// ── 解説ノートの2段の作り方（v53.215・オーナー「結局良いアウトプットが全て。この作り方でやりなさい」）──
// オーナーの見本「ニートゥチェスト解説ノート」を作った元のチャットの回答から:
//  ・一度に書かせない。①講師の主張を時刻つきで全部抜き出す → ②それをもとに咀嚼したノートを書く
//  ・核は講師の言葉から取る。並びは字幕の順ではなく理解しやすい順
//  ・見本そのものをお手本として渡すのが一番効く
// 講師が言っていない例え・整理・言い換えは見本と同じように入れてよい（オーナー決定）。
// ただし本文の中では {{…}} で囲ませ、画面で印を付ける（オーナー「とりあえず入れてみる。実験的に」）。
// v53.222（オーナー「仕込みなんかさせんな」）: 前はオーナーの見本（ニートゥチェスト）の中身をそのまま渡していたので、
// AI が見本の言葉・例え・技をほかの動画の解説に写し込んでいた。いまは中身の無い「形」（AINOTE_FORM）だけを渡す。
// 各欄には何を書くかの説明だけを入れ、技・姿勢・例えの言葉は1つも入れない。頼み方の文の例からも見本の中身を外した。
// AINOTE_SAMPLE は検査（お手本の形と同じ欄を持つか）のためだけに残す。AI には渡さない。
const AINOTE_FORM = {
  title: '〔講師の核を、話題の名前ではなく主張の一言で。20字まで。「です・ます」で終えない〕',
  lead: '〔核心にある緊張・意外な点を1〜2文。要の語は **語** で囲む〕',
  table: { by: 'ai', cols: ['〔相手の動き・場面〕', '〔とる形〕', '〔なぜそうするか（効く理由）〕'], rows: [['〔場面A〕', '〔…〕', '〔…〕'], ['〔場面B〕', '〔…〕', '〔…〕'], ['〔場面C〕', '〔…〕', '〔…〕']] },
  clips: [['m:ss', 'm:ss', '〔核を言っている区間の短いラベル〕']],
  sections: [
    { name: '〔やることを「〜する」「〜しない」の言い切りで1文（命令形にしない）〕', shot: 'm:ss', body: '〔3〜4文。なぜそうなるか・間違えたらどうなるか。講師が言っていない補足の部分だけ {{ }} で囲む。実演・実戦があれば「〜の場面がまさにこれ」とつなげる〕', clips: [['m:ss', 'm:ss', '〔その区間で何が分かるかを10〜20字で（「説明」「実戦の場面」だけにしない）〕'], ['m:ss', 'm:ss', '〔同じく中身が分かる名前〕']], from: [1, 2] },
  ],
  pitfalls: ['〔やりがちなこと〕 → 〔どうなるか〕'],
  check: [{ q: '〔場面を出して理屈で答えさせる問い〕', a: '〔理由まで書いた答え〕' }],
};
const AINOTE_SAMPLE = {
  core: '相手が入りたい空間を、先に自分の体で埋めておくこと（3:15「パスで相手が入りたい空間を占めさせない」）',
  title: 'ニートゥチェストは、{{「空間を先に埋める」の一形態}}',
  lead: '相手が入りたい空間を、先に自分の体で埋めておく。パスの種類によって **真逆の姿勢** が正解になる、というのがこの章の核心です。',
  table: { by: 'ai', cols: ['相手のパス', '通りたい空間', '閉め方'], rows: [['上・外を回る', '膝と肩の間', '膝を肩へ寄せる'], ['脚の下をくぐる', '脚と床の間', '背中をつけ腰を伸ばす']] },
  clips: [['3:15', '3:45', '空間という考え方']],
  sections: [
    { name: '膝を開いて「膝を肩へ」', shot: '1:47', body: '膝を胸の真ん中にそろえると、{{両脚がひとかたまりの棒になり、}}横に倒すだけで処理されます。膝を外に開いて肩・二の腕へ向けると、{{土台が左右に広がって}}まとめて倒せません。正しくは「ニートゥショルダー」。', clips: [['1:28', '1:51', '膝を開く']], from: [1] },
    { name: '腹筋を入れて、肩が膝についていく', shot: '4:46', body: '{{守るのは膝と肩の **距離**。膝を引きはがされたら、肩の方から近づいても隙間は閉じます。}}腹筋が抜けると上半身が床に置き去りになります。アリが肩を浮かせて追う場面がまさにこれ。', clips: [['0:26', '0:41', '説明'], ['4:44', '4:50', '実戦の場面']], from: [2, 7] },
    { name: '足を腰のラインより上に置く', shot: '2:27', body: '{{足が腰より低いと、押された力は「腰を潰す・膝を離す」方向へ。}}足が腰より高いと、同じ力が「膝をさらに曲げる」方向に変わり、守りを強める側に回ります。相手は真上に乗らないと剥がせず、その間に足を差し直せます。柔軟性は講師本人も取り組み中なので、できる範囲で高めに。', clips: [['1:54', '2:24', '足の高さ']], from: [3, 4] },
    { name: '脚の下を狙われたら、逆に平らに', shot: '4:00', body: 'くぐられるときに丸まると、{{脚の下に **トンネルを作ってあげる** ことになります。}}背中をつけ腰を伸ばせば、脚と床の間しか残らず通れません。アリは膝を胸から押し離して相手の腕を潰し、反対の脚を差し直しています。', clips: [['3:40', '4:10', '説明'], ['5:27', '5:57', '実戦の場面']], from: [5, 8] },
    { name: '相手を向く。でも横向きになりきらない', shot: '7:15', body: '「相手を向け」は「背を向けるな」の意味。真横になると下の脚を床に縫いつけられ、片側に固定されて反対側へのパスに遅れます。{{天井を向きつつ、少しだけ相手側へ。}}', clips: [['6:29', '6:59', '向きの加減']], from: [6] },
  ],
  pitfalls: ['膝を胸の真ん中にそろえて抱える → まとめて横に倒される', 'どんなパスにも膝を抱える → 下をくぐるパスには逆効果', '相手を向こうとして真横になる → 下の脚をピンされる'],
  check: [
    { q: '相手が足を押し込んできた。足が腰より上と下で何が変わる？', a: '下だと押す力が腰を潰し、膝を胸から離す方向に働く。上だと同じ力が膝をさらに曲げる方向に変わり、守りを強める側に回る。' },
    { q: '相手が脚の下に頭を入れてきた。膝を抱える？伸ばす？', a: '伸ばす。抱えると脚の下にトンネルができる。背中をつけ腰を伸ばして、脚と床の隙間をなくす。' },
    { q: '膝を引きはがされて戻せない。他に隙間を閉じる方法は？', a: '守るのは膝と肩の距離。腹筋を入れて、肩の方から膝についていく。' },
  ],
};
// v53.216: 1段目が「字幕を10秒ずつ訳して区切っただけ」（39件・文の途中で切れる）になっていた（オーナーの AI の返事で確認）。
// 字幕を写させず、同じ主張を1つにまとめ、根拠の区間を複数持たせる（説明と実戦の両方を1つの主張に結べる）。
function _aiNoteStep1Prompt(ctx, text, range) {
  return `あなたは柔術の指導経験が豊富なコーチです。以下は教則動画の字幕です（[m:ss] は時刻）。
解説はまだ書かないでください。まず字幕を最後まで読み、講師が主張していることを、時刻つきで漏れなく一覧にしてください。
${range ? `字幕は動画の ${range} の部分です。\n` : ''}${ctx ? `\n動画情報：\n${ctx}\n` : ''}
決まり：
・字幕を写したり、字幕を順に区切って訳したりしない。字幕の1行は主張の途中で切れていることが多い。
・1項目＝完結した1つの主張。講師の言葉に近い日本語の1〜2文で、主語と結論まで書く（例の形「Aではなく、Bにする。Aだと〜になる」）。
・同じ主張が何度も出てきたら1項目にまとめ、根拠の区間を全部 at に入れる（説明した所・実演した所・実戦で出た所）。
・区間は字幕の行頭の m:ss をそのまま写す。1つの区間はその主張を言っている1〜3行ぶん（5〜30秒）にし、長い区間を作らない。
・種類 kind：主張（原則・やり方）／実演（講師がやって見せる・失敗例を見せる）／実戦（スパー映像の解説）／但し書き（柔軟性・例外など）。
  主張に実演や実戦の区間があるときは、主張として1項目にし、区間を at に足す。実戦の場面にしか出てこない学びは実戦として1項目にする。
・目安は10〜20項目。字幕にないことは書かない。
・core：この章で講師が一番伝えたいこと。講師が「最初に言ったように」「つまり」などと原則として言い直している所を優先して選び、
  講師の言葉を根拠に1文で書く（根拠の時刻と言葉も括弧で添える）。字幕の最初の行だという理由で選ばない。
・出力は JSON のみ：{"claims":[{"text":"","kind":"主張|実演|実戦|但し書き","at":[["m:ss","m:ss"]]}],"core":""}

字幕：
${text}`;
}
// 1段目の返事を {text, kind, at:[[t,e]]} の並びにそろえる（v53.215 の配列の形 ["主張","m:ss","m:ss","種類"] も読む）
function _aiNoteClaims(s1) {
  return (Array.isArray(s1 && s1.claims) ? s1.claims : []).map(c => {
    if (Array.isArray(c)) return c[0] ? { text: String(c[0]), kind: String(c[3] || '主張'), at: [[c[1], c[2]]] } : null;
    if (!c || typeof c !== 'object' || !c.text) return null;
    const at = (Array.isArray(c.at) ? c.at : []).map(x => Array.isArray(x) ? [x[0], x[1]] : (x && typeof x === 'object' ? [x.t, x.e] : null)).filter(x => x && x[0]);
    return { text: String(c.text), kind: String(c.kind || '主張'), at };
  }).filter(Boolean);
}
function _aiNoteStep2Prompt(ctx, text, range, step1, retry) {
  const claims = _aiNoteClaims(step1).map((c, i) => `${i + 1}. （${c.kind}）${c.text}　区間: ${c.at.map(x => `${x[0] || ''}–${x[1] || ''}`).join(' / ')}`).join('\n');
  return `あなたは柔術の指導経験が豊富なコーチです。学ぶ人のための「解説ノート」を書いてください。要約ではありません。
道場の先輩が横で解説してくれるような、咀嚼したノートです。
${range ? `対象は動画の ${range} の部分です。\n` : ''}${ctx ? `\n動画情報：\n${ctx}\n` : ''}
材料：
・講師の主張の一覧（字幕から抜き出したもの）
${claims}
・この章で講師が一番伝えたいこと：${String(step1.core || '')}

書き方：
・title：章の核を一言で。20字まで（句読点を含む）。講師が一番伝えたいことをもとに、話題の名前ではなく主張にする。
  「〜です」「〜ます」で終えない。2つの話を1つの題に詰め込まない。
  20字に収まらないときは、言葉を削ったり縮めたりせず、字幕で講師が使っている言い方をやさしくして短く言う。
・lead：核心にある緊張・意外な点を1〜2文。要の語は **語** で囲む。
・table：講師が場面（相手の動き・状況）ごとにやり方を変えて話しているときは、場面ごとの表にする。
  列は「相手の動き・場面 → とる形 → なぜ（効く理由）」。行は講師が話した場面を全部（3行以上を目安）。
  「高い／低い」のような2択の比べだけで終わらせない。場面の違いが無い章で、比べると分かりやすい対立があればその表にする。どちらも無ければ null。
  講師の整理なら by:"speaker"、あなたの整理なら by:"ai"。
・clips：核を講師が一番はっきり言っている区間を1つ。
・sections：1パート＝1つの原則。並びは字幕の順ではなく、理解しやすい順。3〜7パート。
  name は、学ぶ人がそのまま実行できることを「〜する」「〜しない」の言い切りで（例の形「Aではなく、Bにする」）。
  命令形（〜しろ・〜になれ・〜するな）と呼びかけ（〜しましょう）は使わない。名前から想像される誤解があれば正す形にする。
  title・本文・pitfalls・check も同じく、命令形を使わない。
  body は3〜4文。「なぜそうなるか」を体の構造や力の向きまでさかのぼって説明し、間違えたらどうなるかを書く。
  講師が当たり前と思って言わなかった前提を補ってよい。
・例え話は、ノート全体で0〜2つ。入れるのは、ふだんよくやる動作・よく見る場面で、読んだ人がすぐ場面を思い浮かべられるものだけ。
  ふつうはしない動作（例の形「ドアを持ち上げる」）や、考えないと分からない例えは入れない。良い例えが無ければ入れない（無理に作らない）。
  入れるときは、いちばん理解が進むパートだけに入れる。例えは柔術以外の身近なもので作り、例えのどこが技のどこに当たるかが分かるように、説明の中に溶かして使う（別の文にしない）。
  from に実演・実戦の主張が入っているパートは、本文に「m:ss の場面で〜している（何が起きたか）」を1文入れて、原則とつなげる。
  時刻はその主張の区間からそのまま写す。講師の但し書き（柔軟性など）は残す。
  本文（title・lead・body・pitfalls・check）に時刻を書くのは、この「m:ss の場面で〜」の1文だけ。ほかの文の後ろに「（m:ss）」を付けない（区間は clips に入れる）。
  clips は、使った主張の区間から1〜3個をそのまま写す（区間をつないで長くしない）。説明と実戦があれば対にする。
  ラベルは、押す前にその区間で何が分かるかが読める名前にする（10〜20字。例の形「〜する理由」「実戦で〜する場面」）。
  「説明」「実戦の場面」「実演」のような中身の無い名前だけにしない。上の clips のラベルも同じ。
  from に、そのパートで使った主張の番号を全部書く（例 [1, 4, 9]）。
・主張（kind が主張・実演・実戦のもの）は、どれも必ずどこかのパートの from に入れる。入らない主張があれば、独立した1つの原則としてパートにする。
・pitfalls：「やりがちなこと → どうなるか」の1行。2〜4個。
・check：場面を出して、理屈で答えさせる問いを2〜4個。答えは理由まで書く。
・講師の発言と、あなたの補足（例え・整理・言い換えで講師が言っていない内容・補った前提）を区別する。
  title・lead・body・pitfalls の中で、あなたの補足の部分は {{ と }} で囲む。講師が言っていないことを講師の発言にしない。
  一覧にある講師の主張と同じ内容は、言い換えていても {{ }} で囲まない。囲むのは一覧に無い内容だけ。
${retry ? `\n前回の案では、次の主張がどのパートの from にも入っていませんでした。全部をどれかのパートに入れるか、独立したパートにして、ノート全体を書き直してください：\n${retry}\n` : ''}
・日本語。技名はカタカナで統一。です・ます調。
・基本は「より易しく」。無理に新しい表現を作らない。辞書に無い言葉・ふつう使わない言い回し（例の形「〜し分ける」のような造語の複合動詞）を作るくらいなら、
  字幕で講師が使っている言い方（またはそれに近い言い方）を、よりやさしい言葉に言い換えて使う。
・道場の先輩が話すような、やわらかく自然な言い切りで書く。説明書や論文のような硬い言い回し（「〜が求められます」「〜を維持しておけば」「〜することが不可欠」）を避ける。
・字幕に出てくる体の部位・向き・力の方向（どこをどこに近づける・どちらを向く・どちらへ押す）は省かずに残す。「良い形にする」のようなぼかした言い方で済ませない。
・講師の一人称「私」「I」はそのまま書かない。講師のことなら「講師」、ガードをしている側のことなら「自分」、相手のことなら「相手」に言い換える。
・1文は短く（目安40字前後）。カタカナ語（フラットバック・パンメル・アーム等）は、字幕で講師が使っていても、意味が分かる日本語を添えるか言い換える。
  技名でない英語由来の語（アーム＝腕 など）は日本語で書く。
・時刻は必ず一覧か字幕にある時刻を使う（m:ss をそのまま写す）。
・材料は上の一覧と下の字幕だけ。字幕に出てこない技・姿勢・場面を書かない。ほかの動画の話を持ち込まない。
・出力は JSON のみ。形は下のとおり（〔 〕は何を書くかの説明。〔 〕ごと中身に置き換える）：
${JSON.stringify(AINOTE_FORM)}

字幕（時刻と細部の確認用）：
${text}`;
}
// v53.234: Haiku だけの見直しの段（オーナー了承）。書き上がったノートを点検して、直した全体を同じ形で返させる。
// オーナーの画面で「足が腰のラインを越えた状態で押し下げられ、腰が地面に平らに」のような、読んでも分からない説明があった（オーナー「みてもわからん。説明が変」）
function _aiNoteReviewPrompt(ctx, text, range, step1, note) {
  const claims = _aiNoteClaims(step1).map((c, i) => `${i + 1}. （${c.kind}）${c.text}　区間: ${c.at.map(x => `${x[0] || ''}–${x[1] || ''}`).join(' / ')}`).join('\n');
  return `あなたは柔術の指導経験が豊富なコーチで、解説ノートの校正係です。下の「ノートの案」を点検し、直したノート全体を同じ形の JSON で返してください。
${range ? `対象は動画の ${range} の部分です。\n` : ''}${ctx ? `\n動画情報：\n${ctx}\n` : ''}
点検すること（当てはまる所だけ直す。問題の無い所は変えない）：
1. 意味が通らない説明・ほかのパートや講師の主張と食い違う説明が無いか。とくに、どちらの状態の話か（高い／低い・浮く／つく・近づける／離す）が入れ替わっていないか。
   字幕と講師の主張で確かめ、読んだ人が一度で分かる言い方に直す。字幕で確かめられない内容は消す。
2. 表：講師が場面ごとにやり方を変えて話していれば、場面ごとの表（相手の動き・場面 → とる形 → なぜ）になっているか。
3. 例え話：読んですぐ場面が浮かぶか（ふだんよくやる動作・よく見る場面か）。浮かばない・ふつうはしない動作の例えは消す（言い換えられなければ消すだけ）。
   例えは0〜2つ。新しく足すのは、すぐ場面が浮かぶ良い例えがあるときだけ。3つ以上なら減らす。
4. from に実演・実戦の主張があるパートに「m:ss の場面で〜」の1文があるか。本文の時刻はその1文だけか（ほかの文の後ろの「（m:ss）」は消す）。
5. 講師の一人称「私」「I」が残っていないか（講師／自分／相手に言い換える）。
6. 1文が長すぎないか（目安40字前後）。説明の無いカタカナ語が無いか（日本語を添えるか言い換える）。
7. 講師の主張（主張・実演・実戦）が、どれもどこかのパートの from に入っているか。
直すときも、元の書き方の決まりは守る：命令形・呼びかけを使わない／です・ます調／講師が言っていない補足は {{ }} で囲む（一覧にある主張と同じ内容は囲まない）／
時刻は一覧か字幕にある m:ss をそのまま写す／字幕に出てこない技・姿勢・場面を書かない／clips・from・shot の形を変えない。
出力は直したノート全体の JSON のみ（説明や点検の結果は書かない）。

講師の主張の一覧：
${claims}
この章で講師が一番伝えたいこと：${String(step1.core || '')}

ノートの案：
${JSON.stringify(note)}

字幕（確認用）：
${text}`;
}
// v53.226: オーナーの画面の1段目の返事が、中身は全部あるのに閉じかっこが1つ足りず（`["7:05","7:28"]}]` の `]` 抜け）読めなかった。
// かっこの対応だけを直して読み直す（文字列の中は触らない・中身は足さない）。それでも読めなければ今までどおり null。
function _jsonBalance(t) {
  const st = []; let out = '', inS = false, esc = false;
  for (const ch of t) {
    if (inS) { out += ch; if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inS = false; continue; }
    if (ch === '"') { inS = true; out += ch; continue; }
    if (ch === '{' || ch === '[') { st.push(ch); out += ch; continue; }
    if (ch === '}' || ch === ']') {
      const want = ch === '}' ? '{' : '[';
      if (!st.includes(want)) continue;                          // 対応する開きが無い閉じは捨てる
      while (st.length && st[st.length - 1] !== want) out += st.pop() === '{' ? '}' : ']';  // 足りない閉じを足す
      st.pop(); out += ch; continue;
    }
    out += ch;
  }
  while (st.length) out += st.pop() === '{' ? '}' : ']';
  return out;
}
function _aiNoteJson(s) {
  const t = String(s || '').replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  try { return JSON.parse(t); } catch (_) {}
  const m = t.match(/[\[{][\s\S]*[\]}]/); if (m) { try { return JSON.parse(m[0]); } catch (_) {} }
  try { return JSON.parse(_jsonBalance(m ? m[0] : t)); } catch (_) {}
  return null;
}
// 1段目の形を Gemini に守らせる（responseSchema。かっこの崩れそのものを起こさせない）
const _AINOTE_S1_SCHEMA = {
  type: 'OBJECT',
  properties: {
    claims: { type: 'ARRAY', items: { type: 'OBJECT', properties: {
      text: { type: 'STRING' },
      kind: { type: 'STRING', enum: ['主張', '実演', '実戦', '但し書き'] },
      at: { type: 'ARRAY', items: { type: 'ARRAY', items: { type: 'STRING' } } },
    }, required: ['text', 'kind', 'at'], propertyOrdering: ['text', 'kind', 'at'] } },
    core: { type: 'STRING' },
  },
  required: ['claims', 'core'],
  propertyOrdering: ['claims', 'core'],
};
// モデルの比較（v53.216・オーナー「プロとの比較をしてもいい」）: 画面が model:'pro' を送ったときだけ Pro。単価は100万トークンあたりのドル
// v53.218: gemini-2.5-pro は Google が新しい利用者に出さなくなった（オーナーの画面の返事「This model … is no longer available to new users」）。
// 候補を順に試す。使えないモデルの返事（エラー）は何も書かれていないので、次を試しても料金は増えない。
// 名前と単価は Google のページの検索結果から（この環境から Google のページを開けず未確認）。単価は概算の表示にだけ使う
const AINOTE_MODELS = { flash: null, pro: { models: ['gemini-3.1-pro-preview', 'gemini-pro-latest'], price: { in: 2, out: 12 } },
  // v53.230（オーナー「haiku, sonnet 両方いれてぜんぶで4つで比較したい」）: 文字だけなので Claude でも作れる。キーは前から入っている ANTHROPIC_API_KEY。
  // 単価は 2026-11 の公式の表（100万トークンあたり。Haiku 5.5 は入力10万トークンまでの値）
  // effort＝考える量・review＝見直しの段（Haiku だけ）。v53.238（オーナー「3通りできるようにしろ」）: 時間を縮める2つの案を、今のままと並べて比べる
  haiku: { claude: true, models: ['claude-haiku-5-5'], price: { in: 0.10, out: 0.50 }, effort: 'high', review: true },
  haikum: { claude: true, models: ['claude-haiku-5-5'], price: { in: 0.10, out: 0.50 }, effort: 'medium', review: true },
  haikunr: { claude: true, models: ['claude-haiku-5-5'], price: { in: 0.10, out: 0.50 }, effort: 'high', review: false },
  sonnet: { claude: true, models: ['claude-sonnet-5-5'], price: { in: 2, out: 10 } } };
// Claude を _geminiGenerate と同じ形の返事で呼ぶ（{summary, usage:{promptTokenCount, candidatesTokenCount}, costUsd, model, finish, error, status}）。
// 長い返事が切れないように stream で受ける。temperature は送らない（Sonnet 5.5・Haiku 5.5 は既定以外を受け付けない）。考えるのは既定の adaptive。
async function _claudeGenerate(env, parts, o, model, price) {
  const key = env.ANTHROPIC_API_KEY;
  if (!key) return { error: 'ANTHROPIC_API_KEY が設定されていません', status: 500 };
  const text = parts.map(p => (p && p.text) || '').join('\n');
  // v53.233: 32000 だと、考える量 high の Haiku が2段目で上限まで考えて本文を1文字も書かずに終わった（オーナーの画面: 出力 41772・2段目が空）。
  // 考えた分も上限に数えられるので、Haiku 5.5・Sonnet 5.5 の上限 128000 にする（stream で受けているので時間切れにはならない）
  const body = { model, max_tokens: 128000, stream: true, messages: [{ role: 'user', content: text }] };
  const headers = { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' };
  // Sonnet 5.5 は安全の判定で断られたとき、ほかのモデルで答え直す（server-side fallback）。Haiku 5.5 には無い
  if (/sonnet/.test(model)) { body.fallbacks = 'default'; headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'; }
  // v53.232: Haiku 5.5 の考える量の既定は medium。解説ノートは high で考えさせる（オーナー決定）
  // v53.238: どのモデルにするかは AINOTE_MODELS の effort で決める（Haiku 3通り）
  if (o && o.effort === 'none') body.thinking = { type: 'disabled' };
  else if (o && o.effort) body.output_config = { effort: o.effort };
  if (o && o.maxTokens) body.max_tokens = o.maxTokens;
  let res;
  try { res = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers, body: JSON.stringify(body) }); }
  catch (e) { return { error: 'Claude への接続に失敗しました', detail: (e && e.message) || String(e) }; }
  if (!res.ok) { const raw = await res.text().catch(() => ''); return { error: 'Claude API error', detail: raw.slice(0, 600) || ('HTTP ' + res.status), status: res.status }; }
  let out = '', inTok = 0, outTok = 0, stop = '', used = model, buf = '';
  const take = line => {
    if (!line.startsWith('data:')) return;
    let j; try { j = JSON.parse(line.slice(5).trim()); } catch (_) { return; }
    if (j.type === 'message_start' && j.message) { used = j.message.model || used; inTok = (j.message.usage && j.message.usage.input_tokens) || 0; }
    else if (j.type === 'content_block_delta' && j.delta && j.delta.type === 'text_delta') out += j.delta.text || '';
    else if (j.type === 'message_delta') { if (j.delta && j.delta.stop_reason) stop = j.delta.stop_reason; if (j.usage && j.usage.output_tokens != null) outTok = j.usage.output_tokens; if (j.usage && j.usage.input_tokens) inTok = j.usage.input_tokens; }
    else if (j.type === 'error') stop = 'error:' + ((j.error && j.error.message) || '');
  };
  const dec = new TextDecoder(), rd = res.body.getReader();
  for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); let i; while ((i = buf.indexOf('\n')) >= 0) { take(buf.slice(0, i).trimEnd()); buf = buf.slice(i + 1); } }
  if (buf) take(buf.trim());
  const usage = { promptTokenCount: inTok, candidatesTokenCount: outTok };
  const costUsd = (inTok * price.in + outTok * price.out) / 1e6;
  if (stop === 'refusal') return { error: 'Claude が答えませんでした（安全の判定で断られました）', usage, costUsd, model: used };
  if (/^error:/.test(stop)) return { error: 'Claude API error', detail: stop.slice(6), usage, costUsd, model: used };
  return { summary: out, usage, costUsd, model: used, finish: stop === 'max_tokens' ? 'MAX_TOKENS' : stop };
}
const _aiNoteNoModel = r => !!(r && r.error && /no longer available|not found|is not supported|does not exist|404/i.test(String(r.detail || '') + ' ' + String(r.error || '')));
async function _aiNoteTwoStep(env, ctx, text, range, clipped, modelKey) {
  const M = AINOTE_MODELS[modelKey] || null;
  const opt = Object.assign({ json: true, maxOutputTokens: 65536, thinkingBudget: 4096, what: '解説ノート' }, M ? { model: M.models[0], price: M.price, effort: M.effort || '' } : {});
  // ① 講師の主張を抜き出す（Pro はモデルが使えなければ次の候補へ。決まったモデルを②③でも使う）
  // v53.236: 段ごとのかかった時間と出力トークンを記録して返す（どこが遅いかを画面の「AI の返事」で見る）
  const timing = [];
  let stepName = '1段目';
  const ask = async (p, o) => {
    const t0 = Date.now();
    const r = await (M && M.claude ? _claudeGenerate(env, p, o, o.model, M.price) : _geminiGenerate(env, p, o));
    timing.push({ step: stepName, ms: Date.now() - t0, out: (r && r.usage && r.usage.candidatesTokenCount) || 0, err: r && r.error ? 1 : 0 });
    return r;
  };
  const p1 = [{ text: _aiNoteStep1Prompt(ctx, text, range) }];
  const o1 = () => Object.assign({}, opt, { temperature: 0.2, schema: _AINOTE_S1_SCHEMA });
  let r1 = await ask(p1, o1());
  for (let i = 1; M && i < M.models.length && _aiNoteNoModel(r1); i++) {
    opt.model = M.models[i];
    r1 = await ask(p1, o1());
  }
  // 形の指定（schema）を Google が受け付けなかった（4xx・何も書かれていない）ときだけ、指定なしで1回呼び直す（Claude には形を指定していない）
  if (!(M && M.claude) && r1.error && !r1.quota && r1.status >= 400 && r1.status < 500 && !_aiNoteNoModel(r1)) r1 = await ask(p1, Object.assign({}, opt, { temperature: 0.2 }));
  if (r1.error) return jsonRes(Object.assign({}, r1, { timing }), 502);
  let s1 = _aiNoteJson(r1.summary);
  if (Array.isArray(s1)) s1 = s1[0];
  if (!s1 || !_aiNoteClaims(s1).length) {
    // 2段目は呼ばない（料金をかけない）。生の返事は raw1 で返す（画面の「AI の返事を見る」）
    return jsonRes({ error: '講師の主張を抜き出せませんでした（1段目）', raw1: r1.summary, usage: r1.usage, costUsd: r1.costUsd, via: 'ainote', model: r1.model, timing }, 502);
  }
  // ② 主張の一覧と字幕とお手本から、ノートを書く
  const claims = _aiNoteClaims(s1);
  const s2of = r => { let x = _aiNoteJson(r.summary); if (Array.isArray(x)) x = x[0]; return x && typeof x === 'object' && Array.isArray(x.sections) ? x : null; };
  // どのパートの from にも入っていない主張（主張・実演・実戦。但し書きは本文に溶けていればよいので数えない）
  const missed = s => { const used = new Set(); (s.sections || []).forEach(x => (Array.isArray(x && x.from) ? x.from : []).forEach(n => used.add(Number(n)))); return claims.map((c, i) => ({ c, n: i + 1 })).filter(o => o.c.kind !== '但し書き' && !used.has(o.n)); };
  stepName = '2段目';
  let r2 = await ask([{ text: _aiNoteStep2Prompt(ctx, text, range, s1) }], Object.assign({}, opt, { temperature: 0.5 }));
  const rs = [r1, r2];
  const sumUsage = () => rs.reduce((u, r) => ({ promptTokenCount: u.promptTokenCount + (r.usage?.promptTokenCount || 0), candidatesTokenCount: u.candidatesTokenCount + (r.usage?.candidatesTokenCount || 0) }), { promptTokenCount: 0, candidatesTokenCount: 0 });
  const sumCost = () => rs.reduce((n, r) => n + (Number(r.costUsd) || 0), 0);
  if (r2.error) return jsonRes(Object.assign({}, r2, { raw1: r1.summary, timing }), 502);
  let s2 = s2of(r2), raw2 = r2.summary, retried = 0, miss = s2 ? missed(s2) : [];
  // 主張の取りこぼしがあれば1回だけ書き直しを頼む（v53.216・オーナー了承）。直らなければ1回目を使う（2回目が悪くなったときも）
  if (s2 && miss.length) {
    stepName = '書き直し';
    const r3 = await ask([{ text: _aiNoteStep2Prompt(ctx, text, range, s1, miss.map(o => `${o.n}. （${o.c.kind}）${o.c.text}`).join('\n')) }], Object.assign({}, opt, { temperature: 0.5 }));
    if (!r3.error) {
      rs.push(r3); retried = 1;
      const s3 = s2of(r3);
      if (s3 && missed(s3).length < miss.length) { s2 = s3; r2 = r3; miss = missed(s3); raw2 = raw2 + '\n\n【書き直し】\n' + r3.summary; }
      else raw2 = raw2 + '\n\n【書き直し（採らなかった）】\n' + r3.summary;
    }
  }
  // ③ Haiku だけ見直す（v53.234）。読めない・切れた・主張の取りこぼしが増えた見直しは採らず、前の案のまま
  let reviewed = 0;
  if (M && M.review && s2 && r2.finish !== 'MAX_TOKENS') {
    stepName = '見直し';
    const r4 = await ask([{ text: _aiNoteReviewPrompt(ctx, text, range, s1, s2) }], Object.assign({}, opt, { temperature: 0.3 }));
    if (!r4.error) {
      rs.push(r4);
      const s4 = s2of(r4);
      if (s4 && r4.finish !== 'MAX_TOKENS' && missed(s4).length <= miss.length) { s2 = s4; r2 = r4; miss = missed(s4); reviewed = 1; raw2 = raw2 + '\n\n【見直し】\n' + r4.summary; }
      else raw2 = raw2 + '\n\n【見直し（採らなかった）】\n' + r4.summary;
    } else raw2 = raw2 + '\n\n【見直し（失敗）】\n' + (r4.error || '');
  }
  // 途中で切れた返事を、黙って完成品として返さない
  const cut = r2.finish === 'MAX_TOKENS' ? '出力が上限に達しました' : (r2.cut || '');
  // 読めなければ生の返事のまま返す（画面の側が「AI の返事」で見せる）
  const summary = s2 ? JSON.stringify(Object.assign({}, s2, { claims, core: String(s1.core || '') })) : r2.summary;
  return jsonRes({ summary, raw1: r1.summary, raw2, usage: sumUsage(), costUsd: sumCost(), via: 'ainote', clipped, cut, model: r2.model, steps: rs.length, retried, reviewed, missed: miss.map(o => o.n), timing });
}

// ブックマークの一覧から仕切り（大きな区切り）を探す。返すのは「何番の前に、どんな見出しを入れるか」だけ。
// 番号で返させるので、仕切りは必ず実在するブックマークの頭に入る（時刻を推測させない）。
const BMLIST_MAX = 400;
// ── 解説ノートの場面写真を選ぶ（v53.228・オーナー指定の手順） ──
// 画面の側が、各パートの shot から +0〜+8 秒のコマのうち「くっきりして動きが止まっている」上位8枚を長辺512pxで送る。
// AI は番号を1つ返すだけ（時刻は推測させない）。写真そのものは画面の側が撮って保存する
const _AINOTE_SHOT_SCHEMA = { type: 'OBJECT', properties: { index: { type: 'INTEGER' }, reason: { type: 'STRING' } }, required: ['index', 'reason'], propertyOrdering: ['index', 'reason'] };
function _aiNoteShotPrompt(name, text, steps, n) {
  return `柔術の技の解説ノート用の写真を選びます。説明の内容が一番はっきり見える1枚の番号を答えてください。講師がカメラに向かって話しているだけのコマ、2人の体が重なって要点が見えないコマ、動きの途中でブレたコマは避けてください。JSON で {"index": 番号, "reason": "理由"} だけを返してください。

セクションの名前：${name}
説明：${text}${steps.length ? `\n手順：\n${steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}` : ''}

写真は ${n} 枚です。番号は 1〜${n}（各写真の直前に書いてあります）。`;
}
async function _aiNoteShot(env, body) {
  const imgs = (Array.isArray(body.images) ? body.images : []).filter(s => typeof s === 'string' && s.length < 600000 && /^[A-Za-z0-9+/=]+$/.test(s)).slice(0, 8);
  if (!imgs.length) return jsonRes({ error: '候補の写真がありません' }, 400);
  const cut = (x, n) => String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, n);
  const name = cut(body.name, 120), text = cut(String(body.body || '').replace(/\{\{|\}\}|\*\*/g, ''), 1200);
  const steps = (Array.isArray(body.steps) ? body.steps : []).map(s => cut(String(s || '').replace(/\{\{|\}\}|\*\*/g, ''), 200)).filter(Boolean).slice(0, 10);
  const parts = [{ text: _aiNoteShotPrompt(name, text, steps, imgs.length) }];
  imgs.forEach((b, i) => { parts.push({ text: `写真${i + 1}` }); parts.push({ inlineData: { mimeType: 'image/jpeg', data: b } }); });
  const r = await _geminiGenerate(env, parts, { json: true, schema: _AINOTE_SHOT_SCHEMA, maxOutputTokens: 1024, thinkingBudget: 512, what: '解説ノートの写真' });
  if (r.error) return jsonRes(r, 502);
  const j = _aiNoteJson(r.summary);
  const idx = Number(j && j.index);
  if (!(Number.isInteger(idx) && idx >= 1 && idx <= imgs.length)) return jsonRes({ error: '写真の番号を読み取れませんでした', raw: r.summary, usage: r.usage, costUsd: r.costUsd }, 502);
  return jsonRes({ index: idx, reason: cut(j.reason, 300), usage: r.usage, costUsd: r.costUsd, model: r.model });
}

async function _aiDividersFromBookmarks(env, items, title, channel, playlist) {
  const list = (Array.isArray(items) ? items : []).slice(0, BMLIST_MAX).map((it, i) => {
    const t = Math.max(0, Math.round(Number(it?.t) || 0));
    const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60, z = n => String(n).padStart(2, '0');
    const tm = h ? `${h}:${z(m)}:${z(sec)}` : `${m}:${z(sec)}`;
    const label = String(it?.label || '').replace(/\s+/g, ' ').trim().slice(0, 200) || '（名前なし）';
    const note  = String(it?.note || '').replace(/\s+/g, ' ').trim().slice(0, 160);
    return `${i + 1}. [${tm}] ${label}${note ? ` — ${note}` : ''}`;
  });
  if (list.length < 2) return jsonRes({ error: 'ブックマークが少なすぎます' }, 400);
  const ctx = _ctxStr(title, channel, playlist);
  const prompt = `あなたはブラジリアン柔術(BJJ)に精通したアシスタントです。
以下は1本の長い教則動画に付けられたブックマーク（チャプター）の一覧です。各行は「番号. [開始時刻] 名前 — 補足」です。
これをいくつかの大きなまとまりに分け、各まとまりの最初のブックマークの番号と、そのまとまりの短い見出しを返してください。
ブックマーク一覧に、文字だけの仕切りとして挟むためのものです。
${ctx ? `\n【動画情報】\n${ctx}\n` : ''}
【ブックマーク一覧（全${list.length}件）】
${list.join('\n')}

【決まり】
- 名前と補足の内容から判断して、扱うテクニック・ポジション・テーマが大きく変わる所だけに入れる。1時間あたり3〜8か所程度が目安
- at はまとまりの最初のブックマークの番号（1〜${list.length}）。番号の早い順に並べ、同じ番号を2回出さない
- 1つのまとまりにブックマークが3件以上入るようにする
- 大きな区切りが無い時は [] にする
- title は20文字程度までの日本語。通し番号や記号で飾らない。柔術用語はカタカナ
- 出力は次のJSONのみ。前置き・解説・コードフェンスは書かない

{"sections":[{"at":番号,"title":"まとまりの短い見出し"}]}`;
  const result = await _geminiGenerate(env, [{ text: prompt }], _genOptsFor('chapters'));
  if (result.error) return jsonRes(result, 502);
  return jsonRes({ summary: result.summary, usage: result.usage, costUsd: result.costUsd, via: 'bmlist' });
}

// 分岐抽出: 「シチュエーション → 相手の反応(＝分岐/発生ポイント) → こちらの対応」を構造化JSONで返す。
// 分岐マップの素材。分岐＝相手のリアクションによって、こちらができることが切り替わる点。
function _aiBranchPrompt(ctx) {
  return `あなたはブラジリアン柔術(BJJ)に精通したアシスタントです。
この動画を視聴し、「どの状況で・相手がどういう状態/反応のときに → こちらは何ができるか」を、一言レベルの短い対応として抽出しJSONで出力してください。
${ctx ? `\n【動画情報】\n${ctx}\n` : ''}
【最重要・粒度】各項目は「状況＋相手の状態/反応 → こちらの技」を1行で言い切る短さにすること。良い例:「クォーターポジション（トップ）で相手が膝を閉じてニーカットを防御 → パンツを掴み下半身を固定して横移動するスマッシュパス」。これはマップ上の1ノードに相当する、一言解説と同じ粒度です。
【絶対禁止】手順の羅列を書かないこと。「まず○○を掴み、次に△△を差し込み、□□でフックして…」のような段階的な動作説明は一切書かない（それは分岐ではなく手順であり、ここでは不要）。response は技名＋要点をせいぜい1文にまとめること。
【trigger（分岐）の捉え方】分岐＝相手のリアクション・防御姿勢・状態の違い。相手がどう構える/防ぐ/動くかで、こちらの技が変わる、その切り替わりの点。相手の防御姿勢そのもの（例:「膝を閉じてニーカットを防御」「フレームを作って距離を作る」「アップライトで胸を張る」）を必ず trigger に書くこと。相手側に特筆すべき状態が無い時のみ「基本」。
【出力形式】次のJSONのみを出力（コードフェンス・説明文は禁止）:
{"items":[{"situation":"開始ポジションと自分がトップ/ボトムか（例: クォーターポジション（トップ））","trigger":"相手の状態・反応・防御姿勢（例: 膝を閉じてニーカットを防御）。特筆なければ「基本」","response":"こちらの技を一言で（技名＋ごく短い要点。手順の羅列は禁止。例: パンツを掴み下半身を固定して横移動するスマッシュパス）","timestamp":"その技が映像で実演されている瞬間の M:SS"}]}
【ルール】
- 1本の動画が単一テクニックなら項目は1〜2個で十分。無理に増やさない。逆に複数の相手反応が扱われていれば、その数だけ trigger 違いで並べる。
- trigger は必ず「相手側」の視点。自分の動作を trigger にしない。
- detail や手順フィールドは作らない。response を短く保つこと。
- timestamp は実演が画面に映っている瞬間（数秒後ろ寄り）。
- 動画に無い情報を推測で足さないこと。`;
}

// ── 共通プロンプト生成 ──────────────────────────────────────
function _ctxStr(title, channel, playlist) {
  return [
    title    ? `タイトル: ${title}`        : null,
    channel  ? `チャンネル: ${channel}`    : null,
    playlist ? `プレイリスト: ${playlist}` : null,
  ].filter(Boolean).join('\n');
}

// B: streamGenerateContent を使う。
// generateContent は生成完了まで応答が来ないため、長尺だと100秒でCloudflareに切られる（524）。
// ストリーミングなら細切れに届き続けるので接続が切れない。
// v53.219（オーナー「機能としてダメなもんは直すに決まってんだろ」）: Google は 2.5 Flash を 2026-12-01 で廃止し、2.5 の名前の呼び出しを
// gemini-3.8-flash に回している（Google の返事も「models/gemini-3.8-flash を使え」）。回されたまま低い temperature を送ると、
// Gemini 3 の手引きの言う「くり返し・質の低下」が起きうるので、名前で 3.8 Flash を呼び temperature は 1.0 にする。
// 環境変数 GEMINI_MODEL に 2.5 の名前が残っていても使わない。3.8 Flash の名前が通らなかったときだけ、今まで動いていた 2.5 の名前で1回呼び直す
// （使えないモデルの返事は何も書かれないので料金は増えない）
const FLASH_MODEL = 'gemini-3.8-flash';
let _flashDown = false;
async function _geminiGenerate(env, parts, opts) {
  const o = opts || {};
  const envM = /gemini-2\.5/.test(env.GEMINI_MODEL || '') ? '' : (env.GEMINI_MODEL || '');
  const model = o.model || envM || (_flashDown ? 'gemini-2.5-flash' : FLASH_MODEL);
  const r = await _geminiGenerateAt(env, parts, o, model);
  // 呼び直すのは、Google が受け付けずに返した（4xx・何も書かれていない＝料金なし）ときだけ。書き始めた後の失敗・枠切れでは呼び直さない。
  // 一度通らなかったら、このサーバーの中では以後 2.5 の名前で呼ぶ（毎回むだに試さない）
  // v53.226: 呼び直すのは「そのモデルが無い」と言われたときだけ（形の指定が通らなかった等の 400 でモデルを落とさない）
  if (!o.model && model === FLASH_MODEL && r.error && !r.quota && r.status >= 400 && r.status < 500 && (r.status === 404 || _aiNoteNoModel(r))) { _flashDown = true; return _geminiGenerateAt(env, parts, o, 'gemini-2.5-flash'); }
  return r;
}
async function _geminiGenerateAt(env, parts, o, model) {
  const apiKey = env.GEMINI_API_KEY;
  // 2.5系の思考モデルは思考トークンが出力枠を食い潰し、本文が空になることがある。
  // 思考量を上限付きに固定し、出力枠を広く確保して本文ぶんを必ず残す。
  // Gemini 3 系は temperature を既定の 1.0 のままにする（Google の Gemini 3 の手引き: 下げるとくり返し・質の低下が起きうる）。
  const g3 = /gemini-(3|pro-latest)/.test(model);
  const generationConfig = {
    temperature:     g3 ? 1 : (o.temperature != null ? o.temperature : 0.3),
    maxOutputTokens: o.maxOutputTokens || 8192,
  };
  // 思考の上限は、今まで（2.5 の名前で 3.8 Flash に回されていた間）と同じに 3.8 Flash にも送る。Pro（3.1）は送らない（v53.218 のまま）
  if (/2\.5/.test(model) || model === FLASH_MODEL) generationConfig.thinkingConfig = { thinkingBudget: o.thinkingBudget != null ? o.thinkingBudget : 2048 };
  if (o.json) generationConfig.responseMimeType = 'application/json';
  // responseMimeType だけでは「JSONではあるが構造は自由」になる。形を決めたいときは
  // スキーマまで渡す（渡さずに比較して片方が空になった反省）。
  if (o.schema) generationConfig.responseSchema = o.schema;
  if (o.mediaResolution) generationConfig.mediaResolution = o.mediaResolution;

  let gRes;
  try {
    gRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts }], generationConfig }),
      }
    );
  } catch (e) {
    return { error: 'Gemini への接続に失敗しました', detail: (e && e.message) || String(e) };
  }
  if (!gRes.ok) {
    const r = await _jsonOrErr(gRes, 'Gemini の呼び出し');
    const raw = r.error ? String(r.detail || '') : String(r.data?.error?.message || '');
    // 枠切れ(429)は待たずに再試行しても絶対に成功しない。英語の長文をそのまま出さず、
    // 何が起きていて何をすべきかを日本語で返す。quota フラグで呼び出し側の再試行も止める。
    if (gRes.status === 429 || /free_tier|quota/i.test(raw)) {
      const m = raw.match(/retry in ([\d.]+)s/i);
      return {
        error: 'Gemini APIの利用枠を使い切りました', quota: true,
        detail: '無料枠の上限に達しています。'
          + (m ? `約${Math.ceil(Number(m[1]))}秒後に再試行できますが、` : '')
          + '根本対処は課金の有効化です（Google AI Studio → 該当キーのプロジェクト）',
      };
    }
    if (r.error) return Object.assign({}, r, { status: gRes.status });
    return { error: 'Gemini API error', detail: raw || _httpErrText(gRes.status), status: gRes.status };
  }

  // SSE（data: {...}）を読み進めて本文を繋ぐ
  let text = '', usage = null, finish = '', cut = '';
  try {
    const reader = gRes.body.getReader();
    const dec = new TextDecoder();
    let buf = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line.startsWith('data:')) continue;
        const payload = line.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;
        let j;
        try { j = JSON.parse(payload); } catch (e) { continue; }
        const cand = j.candidates?.[0];
        for (const pt of (cand?.content?.parts || [])) if (pt.text) text += pt.text;
        if (cand?.finishReason) finish = cand.finishReason;
        if (j.usageMetadata) usage = j.usageMetadata;
      }
    }
  } catch (e) {
    // 途中まで取れていればそれを使う（長尺で切れた場合の救済）。
    // ただし「切れた」事実は必ず持ち帰る。黙って途中までを完成品として返すと、
    // 34分の動画に対して5分ぶんしかない字幕がそのまま保存される（実際に起きた）。
    cut = (e && e.message) || String(e);
    if (!text.trim()) return { error: 'Gemini の応答の読み取りに失敗しました', detail: cut };
  }
  // 正常終了なら最後のチャンクに finishReason が来る。何も来ていなければ
  // 応答が途中で終わっている（例外を伴わない切断）。
  if (!finish) cut = cut || '応答が最後まで届きませんでした';

  text = text.trim();
  if (!text) {
    const detail = finish === 'MAX_TOKENS' ? '出力が上限に達しました（動画が長い可能性）'
                 : finish === 'SAFETY' || finish === 'PROHIBITED_CONTENT' ? 'コンテンツ判定で生成がブロックされました'
                 : finish === 'RECITATION' ? '引用判定でブロックされました'
                 : (finish || '応答が空でした');
    return { error: `${o.what || '要約'}を取得できませんでした`, detail };
  }
  return { summary: text, usage, costUsd: _estimateCostUsd(env, usage, o.price), finish, cut, model };
}

// A: 生の数字ではなく何が起きたかを返す。524はCloudflareのタイムアウト（100秒）。
function _httpErrText(status) {
  if (status === 524) return '処理が100秒を超えたため接続が切られました（動画が長い可能性）';
  if (status === 504) return 'ゲートウェイがタイムアウトしました';
  if (status === 502 || status === 503) return '一時的にサーバーへ到達できませんでした';
  if (status === 429) return 'リクエストが多すぎます（レート制限）。少し待ってから再試行してください';
  if (status === 403) return 'アクセスが拒否されました（APIキーまたは権限）';
  if (status === 400) return 'リクエストが不正です';
  return `HTTP ${status}`;
}

// JSONで返らないことがある（524などは素のテキスト）。パースエラーをそのまま
// 表に出さず、何が起きたかに変換する。
async function _jsonOrErr(res, what) {
  const raw = await res.text();
  try {
    return { data: JSON.parse(raw) };
  } catch (e) {
    const m = raw.match(/error code:\s*(\d+)/i);
    const code = m ? Number(m[1]) : res.status;
    return { error: `${what}に失敗しました`, detail: _httpErrText(code) };
  }
}

// 実測トークン数から概算コスト(USD)を出す。
// 単価はCloudflareの環境変数で上書きできる（Googleの価格改定にコード変更なしで追随するため）。
// v53.219（オーナー「なんで正しくない料金を表示すんだよ」）: Google は 2.5 Flash を 2026-12-01 で廃止し、2.5 の名前の呼び出しを
// gemini-3.8-flash に回してその単価で請求している。3.8 Flash は 2026-12-31 まで 入力$0.75／出力$3.75、2027-01-01 から $1.50／$7.50（検索結果から・
// ai.google.dev はこの環境から開けず未確認）。前の単価（$0.30／$2.50）が環境変数に残っていても使わない（古い値で安く見せない）。
// 音声入力も文字と同じ単価（v53.220・Google Cloud の価格表「input (text, image, video, audio)」と OpenRouter の「Input Audio」が同じ $0.75）。
// 環境変数 GEMINI_PRICE_AUDIO も読まない（前の $1.00 が残っていても使わない）
function _flashPrice(now) {
  const p = (now || Date.now()) >= Date.UTC(2027, 0, 1) ? { in: 1.5, out: 7.5 } : { in: 0.75, out: 3.75 };
  p.audio = p.in; return p;
}
function _estimateCostUsd(env, usage, price) {
  if (!usage) return null;
  // price: モデルを呼び出しごとに変えたとき（解説ノートの Pro）の単価 {in, out}（100万トークンあたりドル）
  const fp = _flashPrice();
  const pIn    = price ? price.in  : fp.in;
  const pAudio = price ? price.in : fp.audio;
  const pOut   = price ? price.out : fp.out;
  let audio = 0;
  for (const d of (usage.promptTokensDetails || [])) {
    if (String(d.modality || '').toUpperCase() === 'AUDIO') audio += (d.tokenCount || 0);
  }
  const nonAudio = Math.max(0, (usage.promptTokenCount || 0) - audio);
  // 思考トークンは出力と同じ単価で課金される
  const out = (usage.candidatesTokenCount || 0) + (usage.thoughtsTokenCount || 0);
  const usd = (nonAudio * pIn + audio * pAudio + out * pOut) / 1e6;
  return Math.round(usd * 1e6) / 1e6;
}

function _srtTime(sec) {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  const ss = Math.floor(s % 60), ms = Math.round((s - Math.floor(s)) * 1000);
  const z = (n, w) => String(n).padStart(w, '0');
  return `${z(h,2)}:${z(m,2)}:${z(ss,2)},${z(ms,3)}`;
}
// AIが時刻を「05:41:292」のようにミリ秒までコロンで区切って返すことがある。
// SRT/VTT の規定は「,」か「.」なので、この行は時刻として読めず、そのまま本文に
// 混ざる。実際に画面へ「55 05:41:292 --> 05:55:762」が字幕として表示された。
// しかも先頭の数分だけ正しい書式で返ってくるため、そこまでは普通に出て、
// 書式が変わった時点から「字幕が切れた」ように見える。
// 末尾3桁はミリ秒なので、読む前にカンマへ直す。HH:MM:SS（ミリ秒なし）と
// 取り違えないよう、ちょうど3桁の時だけ直す。
const SRT_MS_COLON = /(\d{1,3}:\d{2}(?::\d{2})?):(\d{3})(?!\d)/g;
function _srtFixMs(text) { return String(text ?? '').replace(SRT_MS_COLON, '$1,$2'); }

// 動画の長さに収まる読み方を採る。
//
// Geminiは公式ドキュメントのとおり 1時間を超えても分で数える（59:59 の次が 60:00）。
// こちらが SRT の HH:MM:SS,mmm を要求すると、モデルは MM:SS に桁を足した
// 「67:50:00,000」のような形を出す。これを時間として読むと 67時間50分になり、
// 動画の長さを超えるので _cleanupCues に捨てられ、そこから先の字幕が消える。
// 実測: 1時間7分57秒の動画で、最大の開始時刻が 244200秒(67.8時間) になっていた。
// 67:50 を「67分50秒 = 4070秒」と読めば動画の末尾とぴったり合う。
//
// プロンプトで MM:SS を指定してもモデルが守るとは限らないので、読む側でも吸収する。
// 時間として読んで収まるならそのまま。収まらず、分:秒 として読めば収まる時だけ読み直す。
//
// prevSec: 直前に採用した時刻。読み直した結果がそれより前に戻るなら採らない。
//   読み直しは「時間として読むと尺を超える」時にしか働かないが、Geminiは長尺で
//   時刻そのものを壊すことがある（YouTube URL経由の既知の不具合。下記の出典）。
//   壊れた大きな時刻まで 分:秒 として読み直すと、動画のまるで別の場所に収まる
//   小さな値になり、_cleanupCues の並べ替えで順序ごと入れ替わる。
//   つまり「捨てられて消える」代わりに「見当違いの場所に出る」に化ける。
//   前へ戻る読み直しは救済ではなく破壊なので、元の値のまま（＝範囲外として
//   捨てられる）にする。本来の 67:50 のような連続した崩れは単調に増えるので
//   この条件に引っかからない。
function _srtSecFit(tc, durationSec, prevSec) {
  const v = _srtSec(tc);
  const dur = Number(durationSec) || 0;
  if (!dur || v <= dur + 5) return v;
  const m = String(tc).match(/(\d{1,3}):(\d{2})(?::(\d{2}))?[.,](\d{1,3})/);
  if (!m || m[3] == null) return v;                 // もともと 分:秒 表記なら直しようがない
  const ms  = Number((m[4] + '00').slice(0, 3)) / 1000;
  const alt = Number(m[1]) * 60 + Number(m[2]) + ms;
  if (alt > dur + 5) return v;
  if (Number.isFinite(prevSec) && prevSec >= 0 && alt < prevSec) return v;
  return alt;
}

function _srtSec(tc) {
  const m = String(tc).match(/(\d{1,3}):(\d{2})(?::(\d{2}))?[.,](\d{1,3})/);
  if (!m) return 0;
  const ms = Number((m[4] + '00').slice(0, 3));
  return m[3] != null
    ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + ms / 1000
    : Number(m[1]) * 60 + Number(m[2]) + ms / 1000;
}
// 空行区切りに依存せず、タイムコード行を目印にキューを取り出す
// 「時刻の行らしいが、こちらの規定では読めない行」を数える。
//
// 今回の不具合は、AIが途中から MM:SS:mmm で書いたのを1行も読めず、
// それらが本文に化けたことだった。書式を直す対応だけでは、次に別の崩れ方
// （--> が全角、秒が1桁、ピリオドが2つ 等）をした時にまた黙って通る。
// 「読めない時刻行が多い＝出力を読み取れていない」を、崩れ方に依らず捕まえる。
// 基準は「通し番号」にする。時刻の行そのものを当てにすると、矢印が全角になった
// ような崩れ方を検知できない（時刻行として数えられないので、減ったことにも
// 気づけない）。SRTは1キューにつき通し番号が1つ必ず付くので、
//   最後の通し番号 ≫ 読み取れたキュー数
// なら、その差のぶんが本文に化けている。崩れ方の種類に依らない。
const SRT_IDX_LINE  = /^\s*(\d{1,5})\s*$/;
const SRT_TC_STRICT = /^\s*\d{1,3}:\d{2}(?::\d{2})?[.,]\d{1,3}\s*-->/;
function _srtUnreadableTc(text, cueCount) {
  const lines = _srtFixMs(text).replace(/\r\n?/g, '\n').split('\n');
  let maxIdx = 0, lastIdx = 0, sample = '', firstBadIdx = 0;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(SRT_IDX_LINE);
    if (m) { lastIdx = Number(m[1]); if (lastIdx > maxIdx) maxIdx = lastIdx; continue; }
    // 読めなかった時刻らしき行を1つだけ拾い、その直前の通し番号も残す。
    // 「何番目から崩れたか」が分かれば、次に起きた時に推測しないで済む。
    if (!sample && /-+>|ー>|→/.test(lines[i]) && !SRT_TC_STRICT.test(lines[i])) {
      sample = lines[i].trim().slice(0, 60);
      firstBadIdx = lastIdx;
    }
  }
  const cues = Number(cueCount) || 0;
  return { maxIdx, cues, lost: Math.max(0, maxIdx - cues), sample, firstBadIdx };
}

function _srtCues(text, durationSec) {
  const lines = _srtFixMs(text).replace(/\r\n?/g, '\n').split('\n');
  const TC = /^\s*(\d{1,3}:\d{2}(?::\d{2})?[.,]\d{1,3})\s*-->\s*(\d{1,3}:\d{2}(?::\d{2})?[.,]\d{1,3})/;
  const marks = [];
  for (let i = 0; i < lines.length; i++) if (TC.test(lines[i])) marks.push(i);
  const cues = [];
  let prev = -1;                                    // 直前に採用した開始時刻（読み直しの暴走止め）
  for (let k = 0; k < marks.length; k++) {
    const m = lines[marks[k]].match(TC);
    const body = lines.slice(marks[k] + 1, k + 1 < marks.length ? marks[k + 1] : lines.length);
    while (body.length && body[body.length - 1].trim() === '') body.pop();
    if (body.length && /^\d{1,5}$/.test(body[body.length - 1].trim())) body.pop();
    while (body.length && body[body.length - 1].trim() === '') body.pop();
    const t = body.join('\n').trim();
    if (!t) continue;
    const start = _srtSecFit(m[1], durationSec, prev);
    const end   = _srtSecFit(m[2], durationSec, start);
    if (!(end > start)) continue;
    cues.push({ start, end, text: t });
    prev = start;
  }
  return cues;
}
// 全体が一定量ずれている場合に直す。
// 捨ててから「0件」と言うのではなく、直せるものは直す。
function _repairOffset(cues, durationSec) {
  const dur = Number(durationSec) || 0;
  if (!dur || !cues.length) return cues;
  const inRange = (sh) => cues.reduce((n, c) =>
    n + ((c.start + sh) >= -2 && (c.start + sh) <= dur + 5 ? 1 : 0), 0);
  const now = inRange(0);
  if (now >= cues.length * 0.8) return cues;        // ほぼ収まっているなら触らない

  // 候補は時間・分単位のきれいなズレのみ。
  // 「先頭を0に寄せる」を候補にすると、デタラメな時刻でも必ず範囲内に収まって
  // しまい、壊れた字幕を止められなくなる（検証で発覚したため外した）。
  const cands = [];
  for (let h = 1; h <= 5; h++) cands.push(-3600 * h);
  for (let m = 1; m <= 59; m++) cands.push(-60 * m);
  let bestN = now;
  for (const sh of cands) bestN = Math.max(bestN, inRange(sh));
  if (bestN <= now) return cues;                     // 直しようがない
  // ほぼ同等ならきれいな単位を優先（ファイル本来の構造を壊さない）
  for (const sh of cands) {
    if (inRange(sh) >= bestN * 0.95) {
      return cues.map(c => ({ ...c, start: c.start + sh, end: c.end + sh }));
    }
  }
  return cues;
}

// 繋いだ結果を整える。壊れたキューを混ぜたまま保存しないための最後の砦。
function _cleanupCues(cues, durationSec) {
  const dur = Number(durationSec) || 0;
  const repaired = _repairOffset(cues, dur);          // 捨てる前に直す
  const limit = dur > 0 ? dur + 5 : Infinity;
  let out = repaired
    .filter(c => c.start >= -1 && c.start < limit && c.end > c.start)
    .sort((a, b) => a.start - b.start);
  // 同じ時刻に重なったキューは後ろを詰める（区間の境目で重複しうる）
  for (let i = 0; i < out.length - 1; i++) {
    if (out[i].end > out[i + 1].start) out[i].end = Math.max(out[i].start + 0.2, out[i + 1].start);
  }
  // まったく同じ内容が連続していたら1つにする
  out = out.filter((c, i) => i === 0 || c.text !== out[i - 1].text || c.start - out[i - 1].start > 0.5);
  return out;
}

function _cuesToSrt(cues) {
  return cues.map((c, i) => `${i + 1}\n${_srtTime(c.start)} --> ${_srtTime(c.end)}\n${c.text}`).join('\n\n') + '\n';
}

// 出来上がったSRTが動画に対して妥当か検査する。
// おかしいまま返すとユーザーが「壊れた字幕」を保存してしまうので、
// ここで止めて理由を返す。
function _validateSrt(srt, durationSec) {
  const dur = Number(durationSec) || 0;
  const cues = _srtCues(srt, dur);
  if (!cues.length) return '字幕が1件も取れませんでした';
  if (dur > 0) {
    const outside = cues.filter(c => c.start > dur + 5).length;
    if (outside > cues.length * 0.2) return `字幕の時刻が動画の長さ(${Math.round(dur)}秒)と合っていません`;
  }
  // 「動画の何割を覆っているか」は不正の根拠にならない。
  // 無音や実演だけの区間が長い教則では、発話が一部に偏るのが普通で、
  // これを条件にすると正常な字幕まで弾いてしまう（実際に弾いていた）。
  return null;
}

// ── 字幕生成: 動画1本＝リクエスト1回（全長共通・経路は1本だけ）──
// 区間分割（videoMetadataの窓指定）は本番で窓が守られず、前半30分が丸ごと欠けた
// 二重内容のファイルを$0.365で生成したため廃止した。長尺の成立条件は分割ではなく:
//  - 転送: 応答を最初の1バイトから流す（645秒のリクエスト完走を本番で確認済み）
//  - 入力量: media_resolution LOW（フレーム258→66トークン）で60分でも約35万トークン
async function _generateSubtitle(env, filePart, ctx, subLang, subOpts, durationSec) {
  const dur = Number(durationSec) || 0;
  const t0 = Date.now();
  const r = await _geminiGenerate(env,
    [filePart, { text: _aiSubtitlePrompt(ctx, subLang, subOpts) }], _genOptsFor('subtitle'));
  if (r.error) return r;
  const sec = Math.round((Date.now() - t0) / 1000);

  const cues = _srtCues(r.summary, dur);
  if (!cues.length) {
    return { error: '字幕の生成結果が不正です', detail: '字幕が1件も取れませんでした（作り直してください）' };
  }
  // 大量欠損は「範囲外を捨てた後」では検出できない。捨てる前に先頭位置を見る
  // （前半30分が無いファイルを検証が素通しして保存した反省）。
  const repaired = _repairOffset(cues, dur);
  const first = repaired.reduce((m, c) => Math.min(m, c.start), Infinity);
  if (dur >= 600 && first > dur / 2) {
    return { error: '字幕の生成結果が不正です',
             detail: `字幕が${Math.floor(first / 60)}分以降にしかありません（動画全体を処理できていない可能性）。保存していません` };
  }
  // 生成が途中で終わったのに「完成品」として保存させない。
  // 判定は2条件そろったときだけ（誤検知で正常な字幕を弾いた過去があるため）:
  //   ① 応答が最後まで届いていない（finishReasonなし／読み取り例外／MAX_TOKENS）
  //   ② 最後のキューが動画のかなり手前で終わっている
  // ①だけなら通す＝取りこぼしても壊さない側に倒す。短尺(10分未満)は対象外。
  const last = repaired.reduce((m, c) => Math.max(m, c.start), 0);
  if (dur >= 600 && (r.cut || r.finish === 'MAX_TOKENS') && last < dur * 0.6) {
    const mmss = (s) => `${Math.floor(s / 60)}分${String(Math.floor(s % 60)).padStart(2, '0')}秒`;
    return { error: '字幕の生成が途中で切れました',
             detail: `${mmss(dur)}の動画に対して字幕が${mmss(last)}までしかありません`
               + `（${r.finish === 'MAX_TOKENS' ? '出力が上限に達しました' : r.cut}）。`
               + `途中までのものは保存していません。もう一度生成してください` };
  }
  // 読めない時刻行が混ざっていないか。混ざっていれば、その行から先は本文に
  // 化けている＝字幕が途中で終わる。黙って保存せず、実物の行を添えて返す。
  const tc = _srtUnreadableTc(r.summary, cues.length);
  if (tc.lost > Math.max(3, tc.maxIdx * 0.1)) {
    return { error: '字幕の時刻を読み取れませんでした',
             detail: `AIは${tc.maxIdx}枚書いていますが、読み取れたのは${tc.cues}枚です`
               + `（${tc.lost}枚が読めない書式）`
               + `${tc.firstBadIdx ? `。${tc.firstBadIdx}枚目から崩れています` : ''}`
               + `${tc.sample ? `。例: ${tc.sample}` : ''}。`
               + `そのまま保存すると、その時刻から先が本文に化けて字幕が途中で終わります。`
               + `保存していません。もう一度生成してください` };
  }
  const fixed = _cuesToSrt(_cleanupCues(cues, dur));
  const bad = _validateSrt(fixed, dur);
  if (bad) return { error: '字幕の生成結果が不正です', detail: bad + '（作り直してください）' };
  return { summary: fixed, usage: r.usage, costUsd: r.costUsd,
           diag: [{ sec, cues: cues.length, idx: tc.maxIdx, lost: tc.lost, badFrom: tc.firstBadIdx,
                    first: first === Infinity ? null : Math.round(first),
                    last: Math.round(last), fin: r.finish || (r.cut ? 'CUT' : ''),
                    outTok: r.usage?.candidatesTokenCount || 0 }] };
}

// ── YouTube 要約/一言解説/分岐抽出/字幕/チャプター ─────────
// Gemini は YouTube の URL をそのまま動画として受け取れる。Drive のように
// ファイルを中継アップロードする必要がないだけで、生成そのものは同じなので、
// 字幕とチャプターは Drive と同じ関数（検証・整形つき）を通す。
// ここを素の _geminiGenerate のままにすると、Drive 側で積み上げた
// 「前半が丸ごと欠けたSRTを弾く」「途中で切れた生成を保存させない」といった
// 安全確認が YouTube だけ素通りしてしまう。
async function _aiSummaryYoutube(env, ytId, title, channel, playlist, mode, subLang, subOpts, chapOpts, durationSec) {
  const videoUrl = `https://www.youtube.com/watch?v=${ytId}`;
  const filePart = { fileData: { fileUri: videoUrl } };
  const ctx      = _ctxStr(title, channel, playlist);
  try {
    const result = mode === 'subtitle'
      ? await _generateSubtitle(env, filePart, ctx, subLang, subOpts, durationSec)
      : mode === 'chapters'
      ? await _generateChapters(env, filePart, ctx, chapOpts, durationSec)
      : await _geminiGenerate(env, [
          filePart,
          { text: _promptFor(mode, ctx, subLang, subOpts, chapOpts) },
        ], _genOptsFor(mode));
    if (result.error) return jsonRes(result, 502);
    return jsonRes({ summary: result.summary, usage: result.usage, costUsd: result.costUsd,
                     via: 'video', durationSec: Number(durationSec) || 0, diag: result.diag });
  } catch (e) {
    return jsonRes({ error: e.message }, 500);
  }
}

// ── Google Drive 要約（Drive→Gemini Files APIストリーミング中継）──
// Drive の動画を Gemini の Files API へ中継する（v53.205 で _aiSummaryGdrive から切り出した。中身は同じ）。
// 返すのは { fileUri, mimeType, geminiName, durationSec } か { error, detail, status }。
function _gdErr(o, status) { return { ...o, status }; }
async function _gdriveToGemini(env, gdFileId, accessToken) {
  const apiKey = env.GEMINI_API_KEY;
  const jsonRes = _gdErr;   // この中の失敗は応答ではなく { error, status } で返す（本体は切り出す前と同じ書き方のまま）

  // 1. Drive ファイルメタデータ取得
  const metaRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(gdFileId)}?fields=size,mimeType,name,videoMediaMetadata(durationMillis)`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!metaRes.ok) return jsonRes({ error: 'Drive metadata error', detail: (await metaRes.text()).slice(0, 200) }, 502);
  const meta = await metaRes.json();
  const fileSize = parseInt(meta.size || '0');
  const mimeType = meta.mimeType || 'video/mp4';
  const fileName = meta.name || 'video.mp4';
  const durationSec = Number(meta.videoMediaMetadata?.durationMillis || 0) / 1000;
  if (!fileSize) return jsonRes({ error: 'ファイルサイズが取得できませんでした' }, 400);

  // 2. Gemini Files API — resumable upload 開始
  const initRes = await fetch(
    `https://generativelanguage.googleapis.com/upload/v1beta/files?uploadType=resumable&key=${apiKey}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Upload-Protocol': 'resumable',
        'X-Goog-Upload-Command': 'start',
        'X-Goog-Upload-Header-Content-Length': String(fileSize),
        'X-Goog-Upload-Header-Content-Type': mimeType,
      },
      body: JSON.stringify({ file: { display_name: fileName } }),
    }
  );
  if (!initRes.ok) return jsonRes({ error: 'Gemini upload init failed', detail: (await initRes.text()).slice(0, 200) }, 502);
  const uploadUrl = initRes.headers.get('X-Goog-Upload-URL');
  if (!uploadUrl) return jsonRes({ error: 'Gemini upload URL not returned' }, 502);

  // 3. Drive を Range で分割取得し、Gemini へ分割アップロード（resumable）
  //    一括ストリーム中継は大容量で "Network connection lost" になるため、16MBずつ中継する。
  const driveUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(gdFileId)}?alt=media`;
  const CHUNK = 16 * 1024 * 1024;
  let upData = null;
  for (let offset = 0; offset < fileSize; offset += CHUNK) {
    const end = Math.min(offset + CHUNK, fileSize) - 1;
    const isLast = end >= fileSize - 1;
    // Drive から該当バイト範囲を取得（一過性失敗に1回リトライ）
    let buf = null, dlErr = '';
    for (let attempt = 0; attempt < 2 && !buf; attempt++) {
      try {
        const dr = await fetch(driveUrl, { headers: { Authorization: `Bearer ${accessToken}`, Range: `bytes=${offset}-${end}` } });
        if (dr.status !== 206 && dr.status !== 200) { dlErr = 'Drive ' + dr.status; continue; }
        buf = await dr.arrayBuffer();
      } catch (e) { dlErr = e.message || String(e); }
    }
    if (!buf) return jsonRes({ error: 'Drive download failed', detail: `offset ${offset}: ${dlErr}` }, 502);
    // Gemini へ該当チャンクをPUT（最後のみ finalize、一過性失敗に1回リトライ）
    let okRes = null, upErr = '';
    for (let attempt = 0; attempt < 2 && !okRes; attempt++) {
      try {
        const r = await fetch(uploadUrl, {
          method: 'PUT',
          headers: {
            'Content-Length': String(buf.byteLength),
            'X-Goog-Upload-Offset': String(offset),
            'X-Goog-Upload-Command': isLast ? 'upload, finalize' : 'upload',
          },
          body: buf,
        });
        if (r.ok) okRes = r;
        else upErr = r.status + ': ' + (await r.text()).slice(0, 150);
      } catch (e) { upErr = e.message || String(e); }
    }
    if (!okRes) return jsonRes({ error: 'Gemini upload failed', detail: `chunk@${offset} ${upErr}` }, 502);
    if (isLast) upData = await okRes.json();
  }
  if (!upData) return jsonRes({ error: 'Gemini upload: 最終応答なし' }, 502);
  const fileUri  = upData.file?.uri;
  const geminiName = upData.file?.name;
  if (!fileUri) return jsonRes({ error: 'Gemini file URI not returned', detail: JSON.stringify(upData).slice(0, 200) }, 502);

  // 4. ファイル処理待ち（ACTIVE になるまでポーリング）
  let state = upData.file?.state || 'PROCESSING';
  // 1時間級の動画はGemini側の処理に数分かかる。応答は心拍で維持されるので長めに待つ。
  for (let i = 0; i < 96 && state !== 'ACTIVE'; i++) {
    await new Promise(r => setTimeout(r, 5000));
    const poll = await fetch(`https://generativelanguage.googleapis.com/v1beta/${geminiName}?key=${apiKey}`);
    const pd   = await poll.json();
    state = pd.state || state;
    if (pd.state === 'FAILED') {
      _deleteGeminiFile(apiKey, geminiName);
      return jsonRes({ error: 'Gemini ファイル処理失敗' }, 502);
    }
  }
  if (state !== 'ACTIVE') {
    _deleteGeminiFile(apiKey, geminiName);
    return jsonRes({ error: 'Gemini ファイル処理タイムアウト' }, 504);
  }

  return { fileUri, mimeType, geminiName, durationSec };
}
async function _aiSummaryGdrive(env, gdFileId, accessToken, title, channel, playlist, mode, subLang, subOpts, chapOpts) {
  const apiKey = env.GEMINI_API_KEY;
  const up = await _gdriveToGemini(env, gdFileId, accessToken);
  if (up.error) { const { status, ...e } = up; return jsonRes(e, status || 502); }
  const { fileUri, mimeType, geminiName, durationSec } = up;

  // 5. 生成（mode: summary/desc/branch）
  const ctx = _ctxStr(title, channel, playlist);
  let result;
  try {
    result = mode === 'subtitle'
      ? await _generateSubtitle(env, { fileData: { mimeType, fileUri } }, ctx, subLang, subOpts, durationSec)
      : mode === 'chapters'
      ? await _generateChapters(env, { fileData: { mimeType, fileUri } }, ctx, chapOpts, durationSec)
      : await _geminiGenerate(env, [
          { fileData: { mimeType, fileUri } },
          { text: _promptFor(mode, ctx, subLang, subOpts, chapOpts) },
        ], _genOptsFor(mode));
  } finally {
    _deleteGeminiFile(apiKey, geminiName); // 6. Gemini ファイル削除（課金回避）
  }
  if (result.error) return jsonRes(result, 502);
  return jsonRes({
    summary: result.summary, usage: result.usage, costUsd: result.costUsd,
    segments: result.segments || 1, via: 'video', durationSec, diag: result.diag,
  });
}

function _deleteGeminiFile(apiKey, name) {
  if (!name) return;
  fetch(`https://generativelanguage.googleapis.com/v1beta/${name}?key=${apiKey}`, { method: 'DELETE' }).catch(() => {});
}

// ── ユーティリティ ────────────────────────────────────────
// ── /api/vimeo-proxy — Vimeo oEmbed プロキシ ─────────────
async function handleVimeoProxy(request) {
  const videoUrl = new URL(request.url).searchParams.get('url');
  if (!videoUrl || !/^https:\/\/vimeo\.com\/\d/.test(videoUrl)) {
    return jsonRes({ error: 'url パラメータが不正です' }, 400);
  }
  const oembedUrl = `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(videoUrl)}`;
  try {
    const res  = await fetch(oembedUrl, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; WazaKimura/1.0)' } });
    const text = await res.text();
    return new Response(text, {
      status: res.status,
      headers: { 'Content-Type': 'application/json', ...CORS, 'Cache-Control': 'public, max-age=3600' },
    });
  } catch (e) {
    return jsonRes({ error: 'proxy failed: ' + e.message }, 500);
  }
}

const CORS = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function jsonRes(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS, ...extra },
  });
}

function corsOk() {
  return new Response(null, { status: 200, headers: CORS });
}

function safeJson(text) {
  try {
    const m = text.match(/\{[\s\S]*\}/);
    return m ? JSON.parse(m[0]) : {};
  } catch { return {}; }
}

function anthropicCall(apiKey, model, maxTokens, system, messages) {
  return fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type':      'application/json',
      'x-api-key':         apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({ model, max_tokens: maxTokens, system, messages }),
  });
}

// ═══ 字幕をASRで作る（AssemblyAI）════════════════════════════
// 設計の要点:
//  - タイムコードは音声から実測された値をそのまま使う。こちらでは一切作らない・直さない。
//    （LLMに時刻を書かせると60秒グリッドや途中打ち切りになるのが今回の原因だった）
//  - 非同期ジョブなので、Workerは投げて即返す。100秒制限とは無関係になる。
//  - Geminiの字幕生成経路には手を入れていない。並行して置く。

// AssemblyAI は audio_url を自分で取りに来る。Driveの動画を渡すには外から読める
// URLが要るが、ユーザーのGoogleトークンを他社に渡すわけにはいかない。
// そこで {fileId, token, exp} を封筒に入れて暗号化し、開けるのはこのWorkerだけにする。
async function _sealKey(env) {
  const secret = env.URL_SIGNING_KEY || env.ASSEMBLYAI_API_KEY || '';
  if (!secret) throw new Error('署名鍵がありません');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('wk-asr-src\n' + secret));
  return crypto.subtle.importKey('raw', digest, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
function _b64uEnc(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function _b64uDec(str) {
  const s = String(str).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '='.repeat((4 - s.length % 4) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function _seal(env, obj, ttlSec) {
  const key = await _sealKey(env);
  const iv  = crypto.getRandomValues(new Uint8Array(12));
  const body = new TextEncoder().encode(JSON.stringify({ ...obj, exp: Date.now() + ttlSec * 1000 }));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, body));
  const all = new Uint8Array(iv.length + ct.length);
  all.set(iv, 0); all.set(ct, iv.length);
  return _b64uEnc(all);
}
async function _open(env, blob) {
  const key = await _sealKey(env);
  const all = _b64uDec(blob);
  const pt  = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, key, all.slice(12));
  const obj = JSON.parse(new TextDecoder().decode(pt));
  if (!obj.exp || Date.now() > obj.exp) throw new Error('期限切れ');
  return obj;
}

// AssemblyAI がここを取りに来る。封筒を開けてDriveの中身を素通しするだけ。
async function handleAsrSrc(request, env) {
  const blob = new URL(request.url).searchParams.get('t');
  if (!blob) return new Response('Missing t', { status: 400 });
  let o;
  try { o = await _open(env, blob); }
  catch (e) { return new Response('Link expired or invalid', { status: 403 }); }

  const h = { Authorization: `Bearer ${o.token}` };
  const range = request.headers.get('range');
  if (range) h['Range'] = range;
  const r = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(o.fileId)}?alt=media`, { headers: h });

  const out = { 'Accept-Ranges': 'bytes' };
  for (const k of ['content-type', 'content-length', 'content-range']) {
    const v = r.headers.get(k);
    if (v) out[k] = v;
  }
  return new Response(r.body, { status: r.status, headers: out });
}

const AAI = 'https://api.assemblyai.com/v2';
function _aaiHeaders(env) {
  // 認証は authorization にキーをそのまま。Bearer は付けない（AssemblyAIの仕様）
  return { authorization: env.ASSEMBLYAI_API_KEY, 'content-type': 'application/json' };
}
function _aaiGuard(env) {
  if (!env.ASSEMBLYAI_API_KEY) {
    return jsonRes({ error: '字幕の書き起こしサービスが未設定です',
                     detail: 'ASSEMBLYAI_API_KEY が Worker に設定されていません' }, 500);
  }
  return null;
}

// ① 投げる: Driveの動画IDを受け取り、封筒URLを作って書き起こしに渡す
//   英語は AssemblyAI、日本語は ElevenLabs（v53.280。失敗しても切り替えない）。ElevenLabs の鍵が無ければ AssemblyAI。
//   2026-12-10 の比べ（日本語5本）: ElevenLabs Scribe v3 1.32% / AssemblyAI 3.4%（docs/handoff-asr-eval.md）。
async function handleAsrStart(request, env) {
  if (!env.ELEVENLABS_API_KEY) { const bad = _aaiGuard(env); if (bad) return bad; }
  if (request.method !== 'POST') return jsonRes({ error: 'POSTしてください' }, 405);

  let body;
  try { body = await request.json(); } catch { return jsonRes({ error: 'リクエストが不正です' }, 400); }
  const { fileId, token, langCode } = body || {};
  if (!fileId || !token) return jsonRes({ error: 'fileId と token が必要です' }, 400);
  // 手がかり（v53.242）: 動画の題名の語（keyterms_prompt）と、音声の説明1文（prompt）。
  // plain:true なら何も付けない（書き起こしの途中で失敗したときの頼み直し）。
  const plain = !!(body && body.plain);
  const terms = plain ? [] : _asrTerms([..._asrTitleTerms(body && body.title), ...(Array.isArray(body && body.terms) ? body.terms : [])]);
  const prompt = plain ? '' : ASR_PROMPT;

  // 30分あれば取り込みは終わる。Driveのアクセストークン自体の寿命より短くする。
  const sealed = await _seal(env, { fileId, token }, 30 * 60);
  const srcUrl = new URL(request.url).origin + '/api/asr-src?t=' + sealed;

  // どちらで書き起こすか（v53.280・オーナー「日本語の時だけ ElevenLabs」「AssemblyAI はいらない」）:
  //   話されている言語（langCode）が英語なら AssemblyAI（英語は 2026-12-10 の比べで互角）。
  //   日本語（と、言語を聞いていない前の呼び方）は ElevenLabs。失敗しても AssemblyAI には切り替えず、理由を返す
  //   （v53.247〜279 は切り替えていたので、クレジットが切れた後の日本語の字幕が黙って AssemblyAI で作られていた）。
  const isEn = /^en/i.test(String(langCode || ''));
  if (env.ELEVENLABS_API_KEY && !isEn && !(body && body.engine === 'aai')) {
    // ElevenLabs は書き終えるまで返事をしない（非同期の受け取り口は管理画面で webhook を作らないと使えない）。
    // 長い動画で 100 秒を超えても切れないよう、待っている間は空白を流し、最後に JSON を書く
    // （画面は res.json() で読む。前の空白は JSON として読み飛ばされる）。
    return _keepAliveJson(async () => {
      // 技の名前の一覧（v53.256・オーナー決定「265語を渡すようにして」）: 画面が検索辞書の日本語の呼び名を elTerms で渡す。
      // ElevenLabs の keyterms にだけ使う（AssemblyAI には渡さない＝v53.240 の上限越えを繰り返さない）。
      // 語を付けて断られたら、付けずに ElevenLabs へ1回だけ頼み直す（今までの頼み方）。
      const elTerms = plain ? [] : _elKeyterms(body && body.elTerms);
      let el = await _elStart(env, srcUrl, langCode, elTerms);
      // 利用枠（クレジット）切れは、語を外しても通らないので頼み直さない
      if (!el.id && elTerms.length && !el.quota) {
        console.warn('[asr] 技の名前を付けた ElevenLabs が失敗したので、付けずに頼み直します:', el.error, el.detail || '');
        el = await _elStart(env, srcUrl, langCode);
      } else if (el.id) el.kt = elTerms.length;
      if (el.id) return el;
      // AssemblyAI には切り替えない（v53.281）。quota: 利用枠（クレジット）切れ。画面はオーナーにだけ理由を出す
      console.warn('[asr] ElevenLabs で書き起こせませんでした:', el.error, el.detail || '');
      return Object.assign({}, el, { engine: 'elevenlabs', quota: !!el.quota });
    });
  }
  const r = await _aaiStart(env, srcUrl, langCode, terms, prompt);
  return jsonRes(r.data, r.status);
}

// AssemblyAI に頼む（今までの頼み方そのまま）。返すのは { status, data }。
async function _aaiStart(env, srcUrl, langCode, terms, prompt) {
  const payload = { audio_url: srcUrl };
  if (langCode) payload.language_code = langCode;   // 未指定なら向こうが自動判定
  else payload.language_detection = true;

  // 技の名前の一覧（検索辞書 SEARCH_DICT の呼び名）を渡して、聞き取りの手がかりにする。
  // 向こうがこの指定を受け付けなかった（4xx）ときは、指定なしで1回だけ頼み直す
  // （今までと同じ頼み方に戻るだけ。字幕が作れなくなることはない）。
  const post = (p) => fetch(`${AAI}/transcript`, { method: 'POST', headers: _aaiHeaders(env), body: JSON.stringify(p) });
  let res, ktDropped = null;
  try {
    if (terms.length || prompt) {
      const hint = {};
      if (terms.length) hint.keyterms_prompt = terms;
      if (prompt) hint.prompt = prompt;
      res = await post({ ...payload, ...hint });
      if (res.status >= 400 && res.status < 500) {
        ktDropped = await res.text().catch(() => '') || ('HTTP ' + res.status);
        console.warn('[asr] 技の名前の指定を受け付けなかったので、指定なしで頼み直します:', ktDropped.slice(0, 300));
        res = await post(payload);
      }
    } else {
      res = await post(payload);
    }
  } catch (e) {
    return { status: 502, data: { error: '書き起こしサービスへの接続に失敗しました', detail: String(e && e.message || e) } };
  }
  const r = await _jsonOrErr(res, '書き起こしの依頼');
  if (r.error) return { status: 502, data: r };
  if (!res.ok) {
    return { status: 502, data: { error: '書き起こしを依頼できませんでした',
                                  detail: String(r.data?.error || _httpErrText(res.status)) } };
  }
  return { status: 200, data: { id: r.data.id, status: r.data.status, engine: 'assemblyai',
                   kt: ktDropped == null ? terms.length : 0,
                   prompt: ktDropped == null && !!prompt,
                   ktDropped: ktDropped == null ? null : String(ktDropped).slice(0, 300) } };
}

// ── ElevenLabs（Scribe）────────────────────────────────────────
// id は 'el_' + ElevenLabs の transcription_id。状態・字幕・文は、その id で書き起こしを取り直して作る
// （こちらには何も保存しない）。時刻は ElevenLabs が音から測った1語（日本語は1文字）ごとの値をそのまま使い、
// こちらは「どこで区切るか」だけを決める（時刻を作らない・ずらさない）。
// ElevenLabs が作る SRT は日本語を1文字ずつ空白で区切り、語の途中で行を折るので使わない（2026-12-10 実物で確認）。
const EL = 'https://api.elevenlabs.io/v1';
const EL_MODEL = 'scribe_v3';
// ElevenLabs は言語を3文字（ISO 639-3）で返す。字幕のファイル名・画面は2文字で扱う。
const EL_LANG2 = { jpn: 'ja', eng: 'en', kor: 'ko', zho: 'zh', cmn: 'zh', yue: 'zh', spa: 'es', por: 'pt', fra: 'fr',
                   deu: 'de', ita: 'it', rus: 'ru', nld: 'nl', pol: 'pl', tur: 'tr', ara: 'ar', hin: 'hi', tha: 'th',
                   vie: 'vi', ind: 'id', ukr: 'uk', swe: 'sv' };
function _elLang2(c) { c = String(c || '').toLowerCase(); return EL_LANG2[c] || (c.length === 2 ? c : c.slice(0, 2)); }
function _elId(id) { const m = /^el_([A-Za-z0-9_-]{4,100})$/.exec(String(id || '')); return m ? m[1] : null; }

// 返事を待つ間、空白を流して接続を保つ。最後に JSON を1つ書く（状態はいつも 200・失敗は error で伝える）。
function _keepAliveJson(run) {
  const { readable, writable } = new TransformStream();
  const w = writable.getWriter(), enc = new TextEncoder();
  const tick = setInterval(() => { w.write(enc.encode(' ')).catch(() => {}); }, 15000);
  (async () => {
    let out;
    try { out = await run(); } catch (e) { out = { error: '書き起こしに失敗しました', detail: String(e && e.message || e) }; }
    clearInterval(tick);
    try { await w.write(enc.encode(JSON.stringify(out))); await w.close(); } catch (_) {}
  })();
  return new Response(readable, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
}

// ElevenLabs の keyterms（1語50文字まで・重ねない・1000語まで）
function _elKeyterms(a) {
  const out = [], seen = new Set();
  for (const x of (Array.isArray(a) ? a : [])) { const t = String(x || '').trim(); if (!t || t.length > 50 || seen.has(t)) continue; seen.add(t); out.push(t); if (out.length >= 1000) break; }
  return out;
}

async function _elStart(env, srcUrl, langCode, keyterms) {
  const fd = new FormData();
  fd.append('model_id', EL_MODEL);
  fd.append('cloud_storage_url', srcUrl);
  fd.append('tag_audio_events', 'false');
  fd.append('timestamps_granularity', 'word');
  // 言いよどみ（uh・like・えー・言い直し）を書かない。今までの AssemblyAI の字幕と同じ読みやすさになり、
  // 日本語5本の文字誤りも 1.32% → 0.88% に下がった（2026-12-10）。
  fd.append('no_verbatim', 'true');
  if (langCode) fd.append('language_code', ({ en: 'eng', ja: 'jpn' })[langCode] || String(langCode));   // 無ければ向こうが自動判定
  for (const t of (Array.isArray(keyterms) ? keyterms : [])) fd.append('keyterms', t);   // 技の名前（渡されたときだけ）
  let res;
  try {
    res = await fetch(`${EL}/speech-to-text`, { method: 'POST', headers: { 'xi-api-key': env.ELEVENLABS_API_KEY }, body: fd });
  } catch (e) {
    return { error: '書き起こしサービスへの接続に失敗しました', detail: String(e && e.message || e) };
  }
  const r = await _jsonOrErr(res, '書き起こしの依頼');
  if (r.error) return r;
  if (!res.ok) {
    const d = r.data && r.data.detail;
    // 利用枠（クレジット）切れ（2026-12-12 の実物: 401・code/status が quota_exceeded）
    const quota = !!(d && (d.code === 'quota_exceeded' || d.status === 'quota_exceeded' || /quota/i.test(String(d.message || ''))));
    return { error: '書き起こしを依頼できませんでした', quota, detail: String((d && (d.message || d)) || _httpErrText(res.status)).slice(0, 300) };
  }
  const tid = r.data && r.data.transcription_id;
  if (!tid || !Array.isArray(r.data.words) || !r.data.words.length) {
    return { error: '書き起こしが空でした', detail: '音声が聞き取れなかった可能性があります' };
  }
  return { id: 'el_' + tid, status: 'completed', engine: 'elevenlabs', model: EL_MODEL, kt: 0, prompt: false,
           lang: _elLang2(r.data.language_code), sec: r.data.audio_duration_secs || null };
}

async function _elGet(env, tid) {
  const res = await fetch(`${EL}/speech-to-text/transcripts/${encodeURIComponent(tid)}`, { headers: { 'xi-api-key': env.ELEVENLABS_API_KEY } });
  const r = await _jsonOrErr(res, '書き起こしの取得');
  if (r.error) return r;
  if (!res.ok) return { error: '書き起こしを取得できませんでした', detail: _httpErrText(res.status) };
  return { data: r.data };
}

// 語（日本語は1文字）を、表示の1枚（cue）に分ける。どの言語でも同じ決まり:
//   ・文の終わり（。．.！!？?）で切る
//   ・1秒以上の間（無音）で切る
//   ・maxChars を超えるなら、手前の読点・空白（後半寄り）で切る。無ければそこで切る
// 時刻は1枚目の語の start ～ 最後の語の end（実測値そのまま）。
const EL_END = /[。．.！!？?]$/, EL_SOFT = /[、，,]$/, EL_PUNCT = /^[\s。．.、，,！!？?」』）)]+$/;
function _elTokens(words) {
  const out = [];
  for (const w of (Array.isArray(words) ? words : [])) {
    if (!w || w.type === 'audio_event') continue;
    const text = String(w.text == null ? '' : w.text);
    if (w.type === 'spacing') { if (out.length) out[out.length - 1].sp = true; continue; }
    if (!text.trim()) continue;
    out.push({ text, start: Number(w.start) || 0, end: Number(w.end) || Number(w.start) || 0, sp: false });
  }
  return out;
}
function _elJoin(toks) {
  let s = '';
  toks.forEach((t, i) => { s += t.text; if (t.sp && i < toks.length - 1) s += ' '; });
  return s.trim();
}
function _elCues(words, maxChars, opts) {
  const sentencesOnly = !!(opts && opts.sentences);
  const max = sentencesOnly ? Infinity : Math.max(8, Math.min(200, Number(maxChars) || 40));
  const toks = _elTokens(words), cues = [];
  let cur = [];
  const len = a => _elJoin(a).length;
  const flush = (upto) => {
    const n = upto == null ? cur.length : upto;
    if (!n) return;
    const part = cur.slice(0, n); cur = cur.slice(n);
    const text = _elJoin(part);
    if (text) cues.push({ start: part[0].start, end: Math.max(part[part.length - 1].end, part[0].start + 0.2), text });
  };
  for (const t of toks) {
    // 句読点だけのかけら（「。」）は、間が空いていても前の文にくっつける。
    // ElevenLabs は句点に自分の時刻を付けて返すことがあり、間で切ると「。」だけの行ができていた（v53.248）
    if (EL_PUNCT.test(t.text)) {
      if (cur.length) {
        const p = cur[cur.length - 1];
        // 時刻は間が空いていないときだけ句点の終わりまで延ばす（間の先まで前の文を出し続けない）
        cur[cur.length - 1] = Object.assign({}, p, { text: p.text + t.text.trim(), sp: t.sp, end: t.start - p.end < 1 ? Math.max(p.end, t.end) : p.end });
        if (EL_END.test(t.text)) flush();
      }
      else if (cues.length) cues[cues.length - 1].text += t.text.trim();
      continue;
    }
    if (cur.length && t.start - cur[cur.length - 1].end >= (sentencesOnly ? 2 : 1)) flush();
    cur.push(t);
    if (len(cur) > max) {
      // 後半寄りの読点・空白で切る（前半で切ると細切れになる）
      let cut = -1;
      for (let i = cur.length - 2; i >= 1; i--) {
        if ((EL_SOFT.test(cur[i].text) || cur[i].sp) && len(cur.slice(0, i + 1)) >= max * 0.4) { cut = i + 1; break; }
      }
      flush(cut > 0 ? cut : cur.length - 1);
    }
    if (EL_END.test(t.text)) flush();
  }
  flush();
  // 重なりだけ整える（隣と食い合うと表示がちらつく）
  for (let i = 0; i < cues.length - 1; i++) if (cues[i].end > cues[i + 1].start) cues[i].end = Math.max(cues[i].start + 0.2, cues[i + 1].start);
  return cues;
}
function _srtTc(sec) {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60, f = ms % 1000;
  const p = (n, k) => String(n).padStart(k, '0');
  return `${p(h, 2)}:${p(m, 2)}:${p(s, 2)},${p(f, 3)}`;
}
function _elSrt(words, maxChars) {
  return _elCues(words, maxChars).map((c, i) => `${i + 1}\n${_srtTc(c.start)} --> ${_srtTc(c.end)}\n${c.text}\n`).join('\n');
}

// 聞き取りの手がかりにする語（keyterms_prompt）を整える。
// 向こうの上限: 1000語まで・1語は6単語まで。広すぎる短い英単語（half・open 等）は
// 普通の会話の聞き取りをゆがめるので入れない（呼び名の一覧の中の判断で、動画ごとの調整ではない）。
// 向こうの頼み方の上限は約2672トークン（実測: 545語で 2681 と言われて書き起こしが失敗した・v53.239）。
// 日本語は1文字1トークン、英語は3.5文字で1トークンと見積もり、1500 で切る（上限の6割弱）。
// 並びは渡された順（画面は各行の日本語の名前 → 英語の名前 → ほかの書き方の順で渡す）。
const ASR_TERM_BUDGET = 1500;

// 音声の説明（prompt）。どの言語の動画にも同じ1文を渡す（言語ごとの決め打ちをしない）。
// 2026-12-10 の比べ（日本語5本・英語5本・言語は自動判定のまま・題名の語と合わせて）:
// 日本語の文字誤り 3.20% → 1.87%。英語はもともと 0.3% 前後で、変わったのは口癖の拾い方くらい。
const ASR_PROMPT = 'Martial arts (Brazilian jiu-jitsu) instructional video. An instructor explains and demonstrates techniques to the camera, naming positions, grips and body parts.';

// 動画の題名から、聞き取りの手がかりにする語を取り出す。
// 区切り（_ / | ・ 、 → 括弧 vs 等）で分け、番号（08-Quick2. ・ 4.09 ・ Part2）と拡張子は捨てる。
// 英語は語のまとまり（Recumbent Guard Kuzushi）のまま、日本語は空白でも分ける。
// 短すぎる語・広すぎる語は _asrTerms が落とす。
const ASR_TITLE_SPLIT = /[_/|・、,，→⇒>＞<＜()（）\[\]【】「」『』&＆+＋:：;；!！?？~〜]+|\s+vs\.?\s+/i;
function _asrTitleTerms(title) {
  const t = String(title == null ? '' : title).replace(/\.(mp4|mov|m4v|mkv|webm|avi)\s*$/i, '').slice(0, 300);
  const out = [];
  for (let c of t.split(ASR_TITLE_SPLIT)) {
    c = c.replace(/\s+/g, ' ').trim();
    if (!c) continue;
    const parts = /^[\x20-\x7e]+$/.test(c) ? [c] : c.split(' ');
    for (let x of parts) {
      x = x.replace(/^\d+[.\-][\d.\-]*\s*/, '').replace(/[.\-\s]+$/, '').trim();
      if (!x) continue;
      if (/^[\x20-\x7e]+$/.test(x) && !x.includes(' ') && /\d/.test(x)) continue;   // Quick2・Part1 のような番号
      // 末尾の番号（K GUARD-1・Reintroduced 01）は外す（v53.299。2026-12-15 の比べで「K GUARD-1」を渡すと、
      // 講師が「K guard」と言った所が「K guard-1」と書き起こされた・3か所）
      x = x.replace(/[\s_\-]+\d+$/, '').trim();
      if (!x) continue;
      out.push(x);
    }
  }
  return out;
}
function _asrTermCost(t) {
  const ja = t.replace(/[\x20-\x7e]/g, '').length;
  return ja + (t.length - ja) / 3.5 + 1;
}
function _asrTerms(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [], seen = new Set();
  let used = 0;
  for (const x of raw) {
    const t = String(x == null ? '' : x).replace(/\s+/g, ' ').trim();
    if (!t || t.length > 60) continue;
    if (t.split(' ').length > 6) continue;
    const ascii = /^[\x20-\x7e]+$/.test(t);
    if (ascii && !t.includes(' ') && t.replace(/[^a-z]/gi, '').length < 6) continue;  // half / dlr / x-guard の類
    if (!ascii && t.length < 3) continue;                                              // 短すぎる日本語
    const k = t.toLowerCase();
    if (seen.has(k)) continue;
    const c = _asrTermCost(t);
    if (used + c > ASR_TERM_BUDGET) continue;   // 入らない長い語は飛ばし、短い語は続けて入れる
    seen.add(k); out.push(t); used += c;
    if (out.length >= 1000) break;
  }
  return out;
}

// ② 待つ: 状態だけ返す。動画の長さも返るので、あとで見積りに使える。
async function handleAsrStatus(request, env) {
  const id = new URL(request.url).searchParams.get('id');
  const elId = _elId(id);
  if (elId) {
    if (!env.ELEVENLABS_API_KEY) return jsonRes({ error: '字幕の書き起こしサービスが未設定です', detail: 'ELEVENLABS_API_KEY が Worker に設定されていません' }, 500);
    const g = await _elGet(env, elId);
    if (g.error) return jsonRes(g, 502);
    return jsonRes({ status: 'completed', error: null, sec: g.data.audio_duration_secs || null,
                     lang: _elLang2(g.data.language_code), model: EL_MODEL });
  }
  const bad = _aaiGuard(env); if (bad) return bad;
  if (!id) return jsonRes({ error: 'id が必要です' }, 400);

  const res = await fetch(`${AAI}/transcript/${encodeURIComponent(id)}`, { headers: _aaiHeaders(env) });
  const r = await _jsonOrErr(res, '書き起こしの確認');
  if (r.error) return jsonRes(r, 502);
  const d = r.data || {};
  return jsonRes({
    status: d.status,                       // queued / processing / completed / error
    error:  d.error || null,
    sec:    d.audio_duration || null,
    lang:   d.language_code || null,
    model:  d.speech_model_used || d.speech_model || null,   // 実際に書き起こしたモデル（観測用）
  });
}

// ③ SRTを取る: 1キューあたりの最大文字数は向こうに任せる（自前で折り返さない）
async function handleAsrSrt(request, env) {
  const q  = new URL(request.url).searchParams;
  const id = q.get('id');
  const chars = Number(q.get('chars')) || 0;
  const elId = _elId(id);
  if (elId) {
    if (!env.ELEVENLABS_API_KEY) return jsonRes({ error: '字幕の書き起こしサービスが未設定です' }, 500);
    const g = await _elGet(env, elId);
    if (g.error) return jsonRes(g, 502);
    const srt = _elSrt(g.data.words, chars || 40);
    if (!srt) return jsonRes({ error: '字幕を取得できませんでした', detail: '書き起こしが空でした' }, 502);
    return new Response(srt, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  const bad = _aaiGuard(env); if (bad) return bad;
  if (!id) return jsonRes({ error: 'id が必要です' }, 400);

  const u = `${AAI}/transcript/${encodeURIComponent(id)}/srt`
          + (chars > 0 ? `?chars_per_caption=${Math.min(200, Math.max(8, Math.round(chars)))}` : '');
  const res = await fetch(u, { headers: { authorization: env.ASSEMBLYAI_API_KEY } });
  const text = await res.text();
  if (!res.ok) {
    return jsonRes({ error: '字幕を取得できませんでした', detail: _httpErrText(res.status) }, 502);
  }
  return new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

// ── /api/yt-transcript — YouTube側の字幕を、時刻ごと取ってくる ──────────
//
// なぜ要るか:
//   YouTube動画の字幕をAI（Gemini）に動画を見せて作らせると、時刻が使い物にならない。
//   AIは時刻を音から測っておらず、実演中の無音を飲み込むので、進むほどズレが大きくなる。
//   実測: 1:07:58 の動画で、どこで起きたか分からない無音が315秒ぶん散っていた。
//   無音の位置も長さもバラバラなので、後からずらしても伸ばしても直らない。
//
//   直す方法は1つだけ: 最初から正しい時刻を手に入れること。
//   YouTube自身が持っている字幕（自動生成を含む）は、時刻が音に対して正確。
//   ただしブラウザからもWorkerからも直接は取れない:
//     ・2025年から timedtext に PoToken（BotGuardが発行する証明）が必要
//     ・URLは ei / expire / signature 付きでセッションに束縛される
//     ・データセンターIPは弾かれる
//   そこを肩代わりする業者のAPIを1本呼ぶ。返ってくるのは text と offset(ミリ秒)。
//
// 取れた時刻はそのまま使い、本文だけ翻訳する（既存の「翻訳だけやり直す」と同じ考え方）。
// だから翻訳がどう転んでもタイミングは壊れない。
// ── まず無料で、YouTubeから直接取りにいく ───────────────────────
//
// 2025年から timedtext は PoToken（BotGuardの証明）を要求し、URLは署名付きで
// セッションに束縛され、データセンターIPは弾かれる、と言われている。
// ただし「必ず失敗する」とは限らない（動画・地域・経路で差が出る）。
// 無料なので必ず先に試す。ダメだった理由は diag に残して、次に推測しないで済むようにする。
//
// 取りに行く先は2つ:
//   A. InnerTube の player（Androidクライアントを名乗る）… PoTokenを迂回できる場合がある
//   B. 視聴ページのHTMLに埋まっている ytInitialPlayerResponse
// どちらも captionTracks[].baseUrl が取れれば、そこに &fmt=json3 を付けて本文と時刻を取る。
const YT_UA_WEB = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const YT_UA_AND = 'com.google.android.youtube/19.09.37 (Linux; U; Android 11) gzip';
const YT_IT_KEY = 'AIzaSyA8eiZmM1FaDVjRy-df2KTyQ_vz_yYM39w';   // 公開のInnerTubeキー

// captionTracks から欲しい1本を選ぶ。lang 指定があればそれ、無ければ先頭（＝元の言語）。
function _ytPickCap(tracks, lang) {
  if (!Array.isArray(tracks) || !tracks.length) return null;
  const base = String(lang || '').slice(0, 2);
  return (base && tracks.find(t => String(t.languageCode || '').slice(0, 2) === base)) || tracks[0];
}

// json3 → キュー（秒）。時刻は向こうの値をそのまま使う。
function _ytJson3Cues(j) {
  const ev = Array.isArray(j?.events) ? j.events : [];
  const out = [];
  for (const e of ev) {
    const segs = Array.isArray(e?.segs) ? e.segs : [];
    const text = segs.map(x => String(x?.utf8 ?? '')).join('').replace(/\s+/g, ' ').trim();
    const st   = Number(e?.tStartMs);
    if (!text || text === '\n' || !Number.isFinite(st)) continue;
    const dur = Number(e?.dDurationMs);
    out.push({ start: st / 1000, end: st / 1000 + (Number.isFinite(dur) && dur > 0 ? dur / 1000 : 2), text });
  }
  out.sort((a, b) => a.start - b.start);
  for (let i = 0; i < out.length - 1; i++) {
    if (out[i].end > out[i + 1].start) out[i].end = Math.max(out[i].start + 0.2, out[i + 1].start);
  }
  return out;
}

async function _ytCapsFromTracks(tracks, lang, diag, how) {
  const pick = _ytPickCap(tracks, lang);
  if (!pick || !pick.baseUrl) { diag.push(how + ':トラック無し'); return null; }
  const url = String(pick.baseUrl).replace(/\\u0026/g, '&') + '&fmt=json3';
  try {
    const r = await fetch(url, { headers: {
      'User-Agent': YT_UA_WEB, 'Accept-Language': 'en-US,en;q=0.9',
      'Referer': 'https://www.youtube.com/', 'Origin': 'https://www.youtube.com',
    } });
    const t = await r.text();
    // PoTokenで弾かれると「200なのに空」で返る。それを他の失敗と区別して残す。
    if (r.ok && !t.trim()) { diag.push(`${how}:200だが空(PoToken待ちの典型)`); return null; }
    if (!r.ok) { diag.push(`${how}:本文HTTP ${r.status}`); return null; }
    const cues = _ytJson3Cues(JSON.parse(t));
    if (!cues.length) { diag.push(how + ':キュー0件'); return null; }
    diag.push(`${how}:OK ${cues.length}件`);
    return { cues, lang: String(pick.languageCode || ''), how };
  } catch (e) {
    diag.push(`${how}:${String(e?.message || e).slice(0, 60)}`);
    return null;
  }
}

// A. InnerTube の player。
// クライアントの名乗り方で通ったり弾かれたりするので、数種類を順に試す。
// 実測(v52.775): ANDROIDだけを名乗って HTTP 400。拒否ではなくリクエストが不正だった。
// 欲しいのは字幕トラックの一覧だけで、映像の配信URLは要らない。
// 字幕の一覧は、配信URLが取れないクライアントでも返ってくることが多い。
const YT_IT_CLIENTS = [
  { key: 'AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8', name: 'web',
    ua: YT_UA_WEB, num: '1',
    client: { clientName: 'WEB', clientVersion: '2.20260101.00.00', hl: 'en', gl: 'US' } },
  { key: 'AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8', name: 'tv-embed',
    ua: YT_UA_WEB, num: '85',
    client: { clientName: 'TVHTML5_SIMPLY_EMBEDDED_PLAYER', clientVersion: '2.0',
              clientScreen: 'EMBED', hl: 'en', gl: 'US' },
    thirdParty: { embedUrl: 'https://www.youtube.com' } },
  { key: 'AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8', name: 'mweb',
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
    num: '2', client: { clientName: 'MWEB', clientVersion: '2.20260101.00.00', hl: 'en', gl: 'US' } },
  { key: 'AIzaSyB-63vPrdThhKuerbB2N_l7Kwwcxj6yUAc', name: 'ios',
    ua: 'com.google.ios.youtube/19.09.3 (iPhone16,2; U; CPU iOS 17_5 like Mac OS X)', num: '5',
    client: { clientName: 'IOS', clientVersion: '19.09.3', deviceModel: 'iPhone16,2', hl: 'en', gl: 'US' } },
  { key: 'AIzaSyA8eiZmM1FaDVjRy-df2KTyQ_vz_yYM39w', name: 'android',
    ua: YT_UA_AND, num: '3',
    client: { clientName: 'ANDROID', clientVersion: '19.09.37', androidSdkVersion: 30, hl: 'en', gl: 'US' } },
];

async function _ytCapsInnertube(ytId, lang, diag) {
  for (const c of YT_IT_CLIENTS) {
    try {
      const r = await fetch(`https://www.youtube.com/youtubei/v1/player?key=${c.key}&prettyPrint=false`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': c.ua,
          'Origin': 'https://www.youtube.com',
          'Referer': 'https://www.youtube.com/',
          'Accept-Language': 'en-US,en;q=0.9',
          'X-YouTube-Client-Name': c.num,
          'X-YouTube-Client-Version': c.client.clientVersion,
        },
        body: JSON.stringify({
          videoId: ytId,
          context: { client: c.client, ...(c.thirdParty ? { thirdParty: c.thirdParty } : {}) },
          contentCheckOk: true, racyCheckOk: true,
        }),
      });
      if (!r.ok) {
        const t = await r.text().catch(() => '');
        diag.push(`it/${c.name}:HTTP ${r.status}${t ? ' ' + t.slice(0, 80).replace(/\s+/g, ' ') : ''}`);
        continue;
      }
      const d = await r.json().catch(() => ({}));
      const tracks = d?.captions?.playerCaptionsTracklistRenderer?.captionTracks;
      if (!Array.isArray(tracks) || !tracks.length) {
        const st = d?.playabilityStatus?.status || '-';
        diag.push(`it/${c.name}:字幕一覧なし(状態 ${st})`);
        continue;
      }
      const got = await _ytCapsFromTracks(tracks, lang, diag, 'it/' + c.name);
      if (got) return got;
    } catch (e) {
      diag.push(`it/${c.name}:` + String(e?.message || e).slice(0, 50));
    }
  }
  return null;
}

// B. 視聴ページ / 埋め込みページに埋まっている playerResponse
// 実測(v52.775): captionTracks が見つからなかった。同意ページ等が返っている可能性があるので
// 同意クッキーを付け、埋め込みページも試し、何が返ってきたかを diag に残す。
async function _ytCapsWatchPage(ytId, lang, diag) {
  const pages = [
    ['watch', `https://www.youtube.com/watch?v=${encodeURIComponent(ytId)}&hl=en&bpctr=9999999999&has_verified=1`],
    ['embed', `https://www.youtube.com/embed/${encodeURIComponent(ytId)}?hl=en`],
  ];
  for (const [name, url] of pages) {
    try {
      const r = await fetch(url, { headers: {
        'User-Agent': YT_UA_WEB,
        'Accept-Language': 'en-US,en;q=0.9',
        'Cookie': 'CONSENT=YES+cb; SOCS=CAI',
      } });
      if (!r.ok) { diag.push(`${name}:HTTP ${r.status}`); continue; }
      const html = await r.text();
      const m = html.match(/"captionTracks":(\[.*?\])/s);
      if (!m) {
        // 何が返ってきたのかを一言だけ残す。次に推測しないで済むように。
        const what = /consent\.youtube\.com|CONSENT/i.test(html) ? '同意ページ'
                   : /captcha|unusual traffic/i.test(html)         ? 'ボット判定'
                   : /ytInitialPlayerResponse/.test(html)          ? 'playerResponseはあるが字幕なし'
                   : 'playerResponseが無い';
        diag.push(`${name}:captionTracksが無い(${what}・${Math.round(html.length / 1024)}KB)`);
        continue;
      }
      const tracks = JSON.parse(m[1].replace(/\\u0026/g, '&'));
      const got = await _ytCapsFromTracks(tracks, lang, diag, name);
      if (got) return got;
    } catch (e) {
      diag.push(`${name}:` + String(e?.message || e).slice(0, 50));
    }
  }
  return null;
}

async function _ytCapsFree(ytId, lang, diag) {
  return (await _ytCapsInnertube(ytId, lang, diag))
      || (await _ytCapsWatchPage(ytId, lang, diag));
}

const SUPADATA = 'https://api.supadata.ai/v1';

async function handleYtTranscript(request, env) {
  if (request.method === 'OPTIONS') return corsOk();
  if (request.method !== 'POST')    return jsonRes({ error: 'POSTしてください' }, 405);
  const body = await request.json().catch(() => ({}));
  const auth = await verifyOwner(body.idToken, env);
  if (!auth.ok) return jsonRes({ error: 'unauthorized', detail: auth.error }, 403);

  const ytId = String(body.ytId || '').trim();
  if (!/^[A-Za-z0-9_-]{6,20}$/.test(ytId)) return jsonRes({ error: 'ytId が不正です' }, 400);
  // lang は「この言語の字幕があれば優先」。無ければ向こうが既定の言語を返す。
  const lang = /^[a-z]{2}(-[A-Za-z]{2,4})?$/.test(String(body.lang || '')) ? body.lang : '';

  // ① 無料の直接取得。
  // 【実測で確定・2026-09-19】Workerから直接は取れない。5通りのクライアントと
  // 視聴/埋め込みページを試して全滅した:
  //   it/web:LOGIN_REQUIRED / it/mweb:LOGIN_REQUIRED / it/tv-embed:ERROR
  //   it/ios・it/android:HTTP 400 Precondition check failed
  //   watch:HTTP 429 / embed:同意ページ(142KB)
  // LOGIN_REQUIRED と 429 と同意ページが同時に出るのは、データセンターのIPを
  // 拒否しているときの形。PoTokenの壁より手前で止まっている。名乗り方を変えても直らない。
  // したがってキーがあるなら試すだけ無駄（毎回7回のリクエストと十数秒を捨てる）。
  // キーが無い場合だけ、望みは薄いが試す（他の環境なら通る可能性は残る）。
  const diag = [];
  // 測り直し用（オーナーだけ・2026-11-27）: キーがあっても無料の直接取得だけを試し、
  // 結果をそのまま返す。業者のAPIは呼ばない（料金なし）。字幕もデータも書かない。
  // 使い方: ブラウザのコンソールで wkYtProbe('動画ID')
  if (body.probe) {
    const t0 = Date.now();
    const got = await _ytCapsFree(ytId, lang, diag);
    return jsonRes({
      probe: true, ok: !!got, ms: Date.now() - t0, diag,
      src: got ? got.how : null, lang: got ? got.lang : null,
      cues: got ? got.cues.length : 0,
      lastSec: got ? Math.round(got.cues[got.cues.length - 1].end) : 0,
      colo: request.cf?.colo || null,
    });
  }
  const free = env.SUPADATA_API_KEY ? null : await _ytCapsFree(ytId, lang, diag);
  if (free) {
    return jsonRes({
      srt: _cuesToSrt(free.cues), lang: free.lang, availableLangs: [],
      cues: free.cues.length, lastSec: Math.round(free.cues[free.cues.length - 1].end),
      src: free.how, diag,
    });
  }
  // ② 直接取れなければ業者のAPI。キーが無ければここで終わり（呼び出し側はGeminiへ落ちる）
  if (!env.SUPADATA_API_KEY) {
    return jsonRes({ error: 'YouTubeの字幕を直接取得できませんでした',
                     detail: 'SUPADATA_API_KEY も未設定です', diag }, 404);
  }

  const head = { 'x-api-key': env.SUPADATA_API_KEY };
  const u = new URL(SUPADATA + '/youtube/transcript');
  u.searchParams.set('videoId', ytId);
  u.searchParams.set('text', 'false');          // 時刻付きで欲しいので必ず false
  if (lang) u.searchParams.set('lang', lang);

  let res, data;
  try {
    res  = await fetch(u.toString(), { headers: head });
    data = await res.json().catch(() => ({}));
  } catch (e) {
    return jsonRes({ error: 'YouTubeの字幕を取得できませんでした', detail: String(e?.message || e), diag }, 502);
  }

  // 長い動画は202でジョブIDが返る。ここで待ち切る（Workerは応答を流し続けられる）。
  if (res.status === 202 && data.jobId) {
    const out = await _ytTrPoll(env, data.jobId);
    if (out.error) return jsonRes(out, 502);
    data = out;
  } else if (!res.ok) {
    return jsonRes({ error: 'YouTubeの字幕を取得できませんでした',
                     detail: data.message || data.error || ('HTTP ' + res.status), diag }, res.status === 404 ? 404 : 502);
  }

  const cues = _ytTrCues(data);
  if (!cues.length) {
    return jsonRes({ error: 'この動画にはYouTube側の字幕がありません',
                     detail: 'YouTubeが字幕を持っていない動画では、この方法は使えません', diag }, 404);
  }
  return jsonRes({
    srt:  _cuesToSrt(cues),
    lang: String(data.lang || ''),
    availableLangs: Array.isArray(data.availableLangs) ? data.availableLangs : [],
    cues: cues.length,
    lastSec: Math.round(cues[cues.length - 1].end),
    src: 'supadata', diag,
  });
}

// 202 のときのジョブ待ち。3秒おき、最大4分。
async function _ytTrPoll(env, jobId) {
  const head = { 'x-api-key': env.SUPADATA_API_KEY };
  for (let i = 0; i < 80; i++) {
    await new Promise(r => setTimeout(r, 3000));
    let r2, d2;
    try {
      r2 = await fetch(`${SUPADATA}/transcript/${encodeURIComponent(jobId)}`, { headers: head });
      d2 = await r2.json().catch(() => ({}));
    } catch (e) { continue; }
    const st = String(d2.status || '');
    if (st === 'completed' || d2.content) return d2;
    if (st === 'failed') return { error: 'YouTubeの字幕の取得に失敗しました', detail: d2.error || '' };
  }
  return { error: 'YouTubeの字幕の取得が時間内に終わりませんでした' };
}

// {text, offset(ms), duration(ms)} の配列 → こちらのキュー（秒）
// 時刻は向こうの値をそのまま使う。丸めも詰め直しもしない（それが唯一の価値なので）。
function _ytTrCues(data) {
  const arr = Array.isArray(data?.content) ? data.content : [];
  const out = [];
  for (const c of arr) {
    const text = String(c?.text ?? '').replace(/\s+/g, ' ').trim();
    const off  = Number(c?.offset);
    const dur  = Number(c?.duration);
    if (!text || !Number.isFinite(off) || off < 0) continue;
    const start = off / 1000;
    const end   = start + (Number.isFinite(dur) && dur > 0 ? dur / 1000 : 2);
    out.push({ start, end, text });
  }
  out.sort((a, b) => a.start - b.start);
  // 重なりだけ整える（隣と食い合うと表示がちらつく）。長さは向こうの値を尊重する。
  for (let i = 0; i < out.length - 1; i++) {
    if (out[i].end > out[i + 1].start) out[i].end = Math.max(out[i].start + 0.2, out[i + 1].start);
  }
  return out;
}

// ── /api/asr-sentences — 文単位の書き起こし（翻訳用）─────────────
// なぜ SRT ではなく文が必要か:
//   SRT のキューは「文字数」で切られるので、文の途中で切れる。
//     1) "We're now going to talk about movements which"
//     2) "are really important for guard retention"
//   これを1行ずつ訳させると、英語と日本語は語順が逆なので 1) だけでは
//   日本語の文にならない。モデルは 2) の内容を引っ張ってきて1文にする。
//   結果、内容が丸ごと1キューぶん前にずれ、そのまま最後まで戻らない。
//   （実データで確認: 日本語字幕が冒頭から約3〜4秒早く出ていた）
// 文単位なら文が完結しているので、次の行から借りる必要がない。
// 時刻も AssemblyAI が単語単位で実測した文の開始・終了をそのまま使える。
async function handleAsrSentences(request, env) {
  const id = new URL(request.url).searchParams.get('id');
  const elId = _elId(id);
  if (elId) {
    if (!env.ELEVENLABS_API_KEY) return jsonRes({ error: '字幕の書き起こしサービスが未設定です' }, 500);
    const g = await _elGet(env, elId);
    if (g.error) return jsonRes(g, 502);
    return jsonRes({ sentences: _elCues(g.data.words, 0, { sentences: true }) });
  }
  const bad = _aaiGuard(env); if (bad) return bad;
  if (!id) return jsonRes({ error: 'id が必要です' }, 400);

  const res = await fetch(`${AAI}/transcript/${encodeURIComponent(id)}/sentences`,
                          { headers: { authorization: env.ASSEMBLYAI_API_KEY } });
  if (!res.ok) {
    return jsonRes({ error: '文の取得に失敗しました', detail: _httpErrText(res.status) }, 502);
  }
  const d = await res.json();
  // start/end はミリ秒。秒に直して返す（クライアントは秒で扱う）
  const sentences = (d.sentences || []).map(s => ({
    text:  String(s.text || '').trim(),
    start: Number(s.start || 0) / 1000,
    end:   Number(s.end   || 0) / 1000,
  })).filter(s => s.text && s.end > s.start);
  return jsonRes({ sentences });
}

// ═══ 字幕の翻訳（Gemini 2.5 Flash）════════════════════════════
// 設計の核心: タイムコードは受け取らない。テキスト行だけを訳す。
// 時刻はASRの実測値としてクライアント側に残るので、翻訳がどう転んでも
// 字幕の時刻は絶対に壊れない。
//
// 出力は「配列の順番」ではなく {"i": 行番号, "ja": 訳文}。順番だけに頼ると
// 1本抜けた瞬間に以降が全部ずれ、別の行に別の訳が入る（検証で実際に発生）。
// 番号で戻せば、抜けた行は空欄として特定でき、呼び出し側が原文で埋められる。

const TR_LANGS = { ja:'日本語', en:'English', zh:'简体中文', ko:'한국어', es:'Español', pt:'Português', fr:'Français' };
const TR_MAX_LINES = 30;   // 1リクエストの上限。多いとモデルが途中で打ち切る

// 読む速度の上限（1秒あたりの文字数）。字幕制作の一般的な基準に合わせる。
//   日本語 … 1秒4文字（映像翻訳の実務基準）
//   英語など … Netflix Timed Text Style Guide の 17〜20 CPS
// これを超える量を入れると、読み終わる前に次へ変わる。
const TR_CPS = { ja:4, zh:5, ko:9, en:17, es:17, pt:17, fr:17 };

function _trMaxChars(sec, lang) {
  const cps = TR_CPS[lang] || TR_CPS.ja;
  return Math.max(10, Math.round((Number(sec) || 0) * cps));
}

// 1つの「文」を、まるごと1つの訳文として返させる。
//
// 設計の経緯（同じ所で2回失敗している）:
//   1) 字幕1枚ずつ訳させた → 語順が逆で断片が文にならず、モデルが次の字幕から
//      内容を借りて訳がまるごと前にずれた
//   2) 文を「元の字幕の枚数」に強制的に割らせた → 日本語は英語よりずっと短いので、
//      英語6枚ぶんの1文が「ガードパスの／様々な種類に／適用される／一般的な／
//      コンセプトについて／解説します」という4〜6文字の破片6枚になった
//   枚数を決めるのは翻訳側の仕事ではない。訳文の長さと表示時間から決まるもの。
//   ここでは文をまるごと訳すだけにして、何枚に分けるかは呼び出し側で決める。
function _trPrompt(items, lang, opts) {
  const o = opts || {};
  const target = TR_LANGS[lang] || TR_LANGS.ja;
  const rules = [`- 出力言語は${target}`];
  if (lang === 'ja') {
    rules.push(o.style === 'dearu' ? '- である調' : '- ですます調');
    if (o.terms === 'english')        rules.push('- 柔術の技術用語は英語のまま残す');
    else if (o.terms === 'translate') rules.push('- 柔術の技術用語も日本語に訳す');
    else                              rules.push('- 柔術の技術用語はカタカナ');
  }
  const body = items.map((it, i) => `${i + 1}. 【${it.cap}文字以内】${it.text}`).join('\n');

  return `あなたはブラジリアン柔術(BJJ)・グラップリングの教則動画の字幕翻訳者です。
英語の文を${target}に訳してください。

【文脈】
講師が技術を実演しながら解説している教則動画です。日常会話ではありません。
次は柔術の技術用語です。一般語として訳さないでください:
guard（ガード。警備ではない） / pass the guard / mount / side control / sweep /
base / frame / grip / drill / hook / underhook / overhook / heel hook /
dead foot, live foot, side foot / heel / pinky / ball of the foot / posture

【出力の決まり】
- 入力の各件に対し {"i": 件番号, "ja": 訳文} を1つずつ返す
- 全${items.length}件ぶんを必ず返す。1件も飛ばさない
- i は入力に振られた番号をそのまま使う
- 訳文は**1つの続いた文章**として返す。字幕用に区切らない（区切りは別で行う）
- 【N文字以内】は表示時間から決まった上限。超えるときは意味の中心を残して
  言い換え・省略して縮める（字幕翻訳では逐語訳より尺に収めることを優先する）
- **上限に収めるために内容を削りすぎない。**上限の7割程度は使ってよい。
  途中で終わる不完全な文にしてはいけない
${rules.join('\n')}
- 音声認識の誤認識（例: "Gitu"→jiu-jitsu, "girls"→drills, "sci-fi"→side foot）は
  文脈から補正してよい

【入力】
${body}`;
}

// Gemini の responseSchema（OpenAPIサブセット。型は大文字、additionalProperties 非対応）
const _TR_SCHEMA = {
  type: 'OBJECT',
  properties: {
    translations: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { i: { type: 'INTEGER' }, ja: { type: 'STRING' } },
        required: ['i', 'ja'],
        propertyOrdering: ['i', 'ja'],
      },
    },
  },
  required: ['translations'],
};

// 番号つきの結果を元の並びに戻す。欠けた番号はそのまま報告する。
// 枚数が指定と違って返ってきた件は「訳せなかった」として扱う。無理に詰めると
// 別の字幕に別の内容が入り、いちばん直したかったズレが再発する。
function _trRebuild(items, n) {
  const out = new Array(n).fill('');
  for (const it of (Array.isArray(items) ? items : [])) {
    const i  = Number(it && it.i);
    const ja = String((it && it.ja) || '').trim();
    if (!Number.isFinite(i) || i < 1 || i > n || !ja) continue;
    out[i - 1] = ja;
  }
  const missing = [];
  for (let k = 0; k < n; k++) if (!out[k]) missing.push(k + 1);
  return { lines: out, missing };
}

// POST /api/translate — 行の配列を受け取り、訳した行の配列を返す。
// 時刻は一切扱わない。呼び出し側が分割して順に投げる。
async function handleTranslate(request, env) {
  if (request.method !== 'POST') return jsonRes({ error: 'POSTしてください' }, 405);
  let body;
  try { body = await request.json(); } catch { return jsonRes({ error: 'リクエストが不正です' }, 400); }

  // items: [{ text: 文, sec: その文の長さ(秒) }]
  const raw = Array.isArray(body?.items) ? body.items : [];
  if (!raw.length)               return jsonRes({ error: '翻訳する行がありません' }, 400);
  if (raw.length > TR_MAX_LINES) return jsonRes({ error: `一度に翻訳できるのは${TR_MAX_LINES}件までです` }, 400);
  const lang = TR_LANGS[body?.lang] ? body.lang : 'ja';

  const items = [];
  for (const it of raw) {
    const text = String(it?.text || '').trim();
    if (!text) return jsonRes({ error: 'リクエストが不正です' }, 400);
    items.push({ text, cap: _trMaxChars(it?.sec, lang) });
  }

  const r = await _geminiGenerate(env, [{ text: _trPrompt(items, lang, body?.opts) }], {
    json: true, schema: _TR_SCHEMA,
    maxOutputTokens: 16384, thinkingBudget: 0, temperature: 0.3, what: '翻訳',
  });
  if (r.error) return jsonRes(r, r.quota ? 429 : 502);

  let parsed;
  try { parsed = JSON.parse(r.summary); }
  catch (e) { return jsonRes({ error: '翻訳結果を読み取れませんでした' }, 502); }

  const b = _trRebuild(parsed && parsed.translations, items.length);
  return jsonRes({ ...b, usage: r.usage, costUsd: r.costUsd });
}
