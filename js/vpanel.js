// ═══ WAZA KIMURA — 動画パネル（VPanel） v52.482 ═══
// YouTube iFrame Player API対応版
// モバイル用(#vpanel)・PC用(#vp-panel)両対応

// ── YT.Player管理 ──
let _ytPlayer = null;       // 現在アクティブなYT.Playerインスタンス
let _ytPlayerReady = false; // プレイヤーが操作可能な状態か
let _ytApiLoaded = false;   // YouTube iFrame API読み込み済みか
// GDrive用（OAuth + <video>タグ方式 → currentTime完全制御）
let _gdVideoEl = null;  // 再生中の<video>要素
let _gdContainer = null; // 再生中の<video>を入れたコンテナ。
                         // スマホは #vpanel-iframe-container、PCは #vp-panel-yt-player で
                         // idが違うため、決め打ちで引き直さず実際に使った要素を保持する。
let _gdFileId  = null;  // 再生中のfileId
let _gdPauseTimer = null;           // コントロール非表示タイマー
let _gdContainerClick = null;       // container click handler（蓄積防止用）
let _gdIntendedTime = null;         // 連続seek時の目標時刻（debounce用）
let _gdSeekTimer = null;            // seekデバウンスタイマー
let _gdStallTimer = null;           // waiting状態スタック回復タイマー
// 再生位置の記録対象（いまプレイヤーに載っている動画のID）。
// window.openVPanelId は切替時に新しいIDへ先に差し替わるため、それを使うと
// 「前の動画の位置を次の動画のIDで記録する」取り違えが起きる。
let _phCurrentId = null;
// Vimeo Player API
let _vmPlayer  = null;
let _vmCurTime = 0;
let _vmDuration = 0;
// 再生速度（連続再生時に引き継ぎ）
let _vpPlaybackRate = 1;
const VP_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];
function _vpRateLabel(r) {
  const n = Math.round((Number(r) || 1) * 100) / 100;
  return (n === 1 ? '1' : String(n)) + '×';
}
// 現在の再生速度を実プレイヤーから取得（取れなければキャッシュ値）
function _vpGetRate() {
  try {
    if (_ytPlayer && _ytPlayerReady && typeof _ytPlayer.getPlaybackRate === 'function') {
      const r = _ytPlayer.getPlaybackRate();
      if (isFinite(r) && r > 0) return r;
    }
  } catch(e) {}
  if (_gdVideoEl && isFinite(_gdVideoEl.playbackRate) && _gdVideoEl.playbackRate > 0) return _gdVideoEl.playbackRate;
  return (isFinite(_vpPlaybackRate) && _vpPlaybackRate > 0) ? _vpPlaybackRate : 1;
}
// 再生速度を変更（現在のプレイヤーへ適用し、次の動画にも引き継ぐ）
window.vpSetRate = function(rate) {
  let r = Number(rate);
  if (!isFinite(r) || r <= 0) r = 1;
  r = Math.max(0.25, Math.min(2, r));
  try {
    if (_ytPlayer && _ytPlayerReady && typeof _ytPlayer.setPlaybackRate === 'function') {
      // YouTube は端末ごとに選べる速度が決まっているので、一番近い値に寄せる
      let target = r;
      try {
        const avail = _ytPlayer.getAvailablePlaybackRates?.();
        if (Array.isArray(avail) && avail.length) {
          target = avail.reduce((a, b) => (Math.abs(b - r) < Math.abs(a - r) ? b : a), avail[0]);
        }
      } catch(e) {}
      _ytPlayer.setPlaybackRate(target);
      r = target;
    }
  } catch(e) {}
  if (_gdVideoEl) { try { _gdVideoEl.playbackRate = r; } catch(e) {} }
  if (_vmPlayer)  { try { _vmPlayer.setPlaybackRate(r)?.catch?.(() => {}); } catch(e) {} }
  _vpPlaybackRate = r;
  return r;
};
function _loadVimeoApi() {
  return new Promise((resolve) => {
    if (window.Vimeo && window.Vimeo.Player) return resolve();
    if (document.getElementById('vm-iframe-api-script')) {
      const t = setInterval(() => { if (window.Vimeo?.Player) { clearInterval(t); resolve(); } }, 50);
      return;
    }
    const s = document.createElement('script');
    s.id = 'vm-iframe-api-script';
    s.src = 'https://player.vimeo.com/api/player.js';
    s.onload = () => resolve();
    document.head.appendChild(s);
  });
}

// ── 連続再生・シャッフル状態 ──
let _vpRepeat  = 'off'; // 'off' | 'list' | 'one'
let _vpShuffle = false;
let _vpCurrentPlat = null; // 現在再生中のプラットフォーム（YT→YT再利用判定用）

// ── フィードバックキャプチャ（AI修正検出） ──
// タグ修正差分の記録（Admin「修正履歴」用）は v52.832 で廃止した。
// 記録は v.ai が付いた動画だけが対象で、AIタグ付けの廃止（v52.806/814）以降は
// ほぼ発火しなくなっていた。見る画面も消したので、書き込み経路ごと消す。

// ── Escape キーで全 DD を閉じる（VPanel / SR VP 共通） ──
// SR VP では iframe が focus を奪うため Escape が届かない場合があるが、
// 通常の VPanel や DD 内 input フォーカス中は有効。
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  document.querySelectorAll('.vp-dd').forEach(dd => {
    if (dd.style.display !== 'none') dd.style.display = 'none';
  });
}, true);

// ── ドロップダウン外クリックで閉じる（グローバル） ──
document.addEventListener('click', (e) => {
  const opened = document.querySelectorAll('.vp-dd');
  opened.forEach(dd => {
    if (dd.style.display === 'none' || !dd.style.display) return;
    if (dd.contains(e.target)) return;
    // トリガー（同じwrap内の要素 or onclick属性に関連する要素）クリックは無視
    const wrap = dd.closest('.vp-dd-wrap');
    if (wrap && wrap.contains(e.target)) return;
    dd.style.display = 'none';
  });
}, true);

// YouTube iFrame API: アプリ起動時にプリロード (初回 vpanel 開閉のネットワーク待機を排除)
function _loadYTApi() {
  if (_ytApiLoaded || document.getElementById('yt-iframe-api-script')) return;
  _ytApiLoaded = true;
  const tag = document.createElement('script');
  tag.id = 'yt-iframe-api-script';
  tag.src = 'https://www.youtube.com/iframe_api';
  tag.async = true;
  document.head.appendChild(tag);
}
// プリロード削除: オンデマンドで _initYTPlayer 内から呼ぶ
// （プリロードすると API が即座に使え、panel hidden 時に YT.Player が同期実行され低解像度になる。
//   オンデマンドなら API ロード中に panel が開き、正しいサイズで初期化される）

// YouTube iFrame APIの準備完了コールバック（グローバル必須）
window.onYouTubeIframeAPIReady = function() {
  if (window._pendingYTInit) {
    window._pendingYTInit();
    window._pendingYTInit = null;
  }
};

// YT.Player を初期化する (YT.Player にサイズ決定を任せる従来方式)
// containerId: iframe を入れる div の id
function _initYTPlayer(containerId, ytId, autoplay, onReady, extraVars = {}) {
  // 既存プレイヤーを破棄
  if (_ytPlayer) {
    try { _ytPlayer.destroy(); } catch(e) {}
    _ytPlayer = null;
    _ytPlayerReady = false;
  }

  const doInit = () => {
    _ytPlayer = new YT.Player(containerId, {
      videoId: ytId,
      playerVars: {
        autoplay: autoplay ? 1 : 0,
        rel: 0,
        modestbranding: 1,
        playsinline: 1,
        ...extraVars,
      },
      events: {
        onReady: (e) => {
          _ytPlayerReady = true;
          if (_vpPlaybackRate !== 1) { try { _ytPlayer.setPlaybackRate(_vpPlaybackRate); } catch(e2) {} }
          // autoplay:1 がブラウザにブロックされた場合の明示フォールバック
          if (autoplay) { try { _ytPlayer.playVideo(); } catch(e2) {} }
          _startTimeDisplay();
          if (onReady) onReady(e);
        },
        onStateChange: (e) => {
          if (e.data === 1) { _startTimeDisplay(); }
          else {
            _stopTimeDisplay(); _updateTimeDisplay();
            if (e.data === 0) _vpHandleEnded();
          }
        },
        onError: (e) => { console.warn('YT player error:', e.data); },
      },
    });
  };

  if (window.YT && window.YT.Player) {
    doInit();
  } else {
    _loadYTApi();
    window._pendingYTInit = doInit;
  }
}

// YouTube: playerVars.start が効かなかったときに位置を合わせ直す（onReady から呼ぶ）
function _ytResumeFallback(at) {
  if (!(at > 0) || !_ytPlayer || !_ytPlayerReady) return;
  try {
    const dur = _ytPlayer.getDuration?.() ?? 0;
    // 記録が実際の尺を超えていたら先頭へ（start は既に適用されているので戻す必要がある）
    if (dur > 0 && at >= dur - 5) { _ytPlayer.seekTo(0, true); return; }
    const cur = _ytPlayer.getCurrentTime?.() ?? 0;
    if (cur < at - 5) _ytPlayer.seekTo(at, true);
  } catch(e) {}
}

// 現在の再生位置（秒）を取得
function _getCurrentTime() {
  // Search VP が開いている場合は SR プレイヤーを優先
  if (window._srYtGetCurrentTime) return window._srYtGetCurrentTime();
  if (_gdVideoEl) {
    if (_gdIntendedTime !== null) return _gdIntendedTime;
    const t = _gdVideoEl.currentTime;
    return isNaN(t) ? null : Math.floor(t);
  }
  if (_vmPlayer) return Math.floor(_vmCurTime);
  if (!_ytPlayer || !_ytPlayerReady) return null;
  try { return Math.floor(_ytPlayer.getCurrentTime()); } catch(e) { return null; }
}

// 指定秒数にシーク
function _seekTo(sec) {
  // 止まっている間は 0.5 秒ごとの確認が止まるので、動かした所の「再生中」の印・「再生中だけ」の開閉をすぐ合わせる（v53.122）
  setTimeout(() => _bmNowSync(), 400);
  // Search VP が開いている場合は SR プレイヤーを優先
  if (window._srYtSeekTo) { window._srYtSeekTo(sec); return; }
  if (_gdVideoEl) {
    clearTimeout(_gdSeekTimer);
    _gdIntendedTime = sec;
    _gdSeekTimer = setTimeout(() => {
      if (!_gdVideoEl || _gdIntendedTime === null) return;
      const wasPlaying = !_gdVideoEl.paused;
      if (wasPlaying) _gdVideoEl.pause(); // 既存downloadをabortしてから
      _gdVideoEl.currentTime = _gdIntendedTime;
      _gdIntendedTime = null;
      if (wasPlaying) _gdVideoEl.play().catch(() => {});
    }, 120);
    return;
  }
  if (_vmPlayer) {
    try { _vmPlayer.setCurrentTime(sec).then(() => _vmPlayer.play().catch(()=>{})).catch(()=>{}); } catch(e) {}
    _vmCurTime = sec;
    return;
  }
  if (!_ytPlayer || !_ytPlayerReady) return;
  try { _ytPlayer.seekTo(sec, true); _ytPlayer.playVideo(); } catch(e) {}
}

// 秒数を mm:ss 形式に変換
function _formatTime(sec) {
  if (sec == null || isNaN(sec)) return '?:??';
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  // 1時間以上の動画は h:mm:ss（旧実装は 75:30 のように分だけで出していた）
  return h
    ? h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0')
    : m + ':' + String(s).padStart(2, '0');
}

// 動画の長さ（秒）。再生中のプレイヤーから取り、取れなければ動画データの duration。
// YouTube だけを見ていたため、GDrive/Vimeo や未再生だと長さ不明のまま
// スライダーが 10分（600秒）で頭打ちになっていた。
function _getDurationSec(id) {
  try { const d = window._srYtGetDuration?.(); if (d > 0) return Math.floor(d); } catch(e) {}
  if (_gdVideoEl && isFinite(_gdVideoEl.duration) && _gdVideoEl.duration > 0) return Math.floor(_gdVideoEl.duration);
  if (_vmDuration > 0) return Math.floor(_vmDuration);
  try { const d = _ytPlayer?.getDuration?.(); if (d > 0) return Math.floor(d); } catch(e) {}
  const v = (window.videos || []).find(x => x.id === id);
  const d2 = Number(v?.duration) || 0;
  return d2 > 0 ? Math.floor(d2) : 0;
}

// スライダーの上限。長さが分かればその値、分からなければ 1時間 + 現在値の余裕。
// いずれにせよ「今の値より手前で頭打ち」にはしない。
function _slMaxFor(id, curVal) {
  const dur = _getDurationSec(id);
  const cur = Math.ceil(Number(curVal) || 0);
  return dur > 0 ? Math.max(dur, cur) : Math.max(3600, cur + 600);
}

// ── タイトルバー時間表示 ──
let _timeDisplayTimer = null;
let _mirrorProgressTimer = null;

// ── 再生位置の記録（続きから再生）──
// 再生中の500msティックに相乗りする。ここでは端末内に控えるだけで、
// クラウドへの書き込みは playhead 側が間引く（再生中は最大1分に1回）。
function _recordPlayhead(flush) {
  const id = _phCurrentId;
  if (!id) return;
  const t = _getCurrentTime();
  if (t == null) return;
  window.phRecord?.(id, t, _getDurationSec(id));
  if (flush) console.log('[playhead] 記録:', id, t + '秒 /', _getDurationSec(id) + '秒');
  // flush=true は即時。false のときも playhead 側が間引いて最大1分に1回だけ実際に書く
  // （長時間の再生中にタブが落ちても、直前1分ぶんまでしか失わない）
  window.phFlush?.(flush);
}

function _startTimeDisplay() {
  _stopTimeDisplay();
  _timeDisplayTimer = setInterval(() => { _updateTimeDisplay(); _recordPlayhead(); _bmNowSync(); window.wkMemoSumNow?.(); }, 500);   // 要約の再生中の印（v53.026・js/vp-memo-sum-ui.js）
  _updateTimeDisplay();
}

function _stopTimeDisplay() {
  if (_timeDisplayTimer) { clearInterval(_timeDisplayTimer); _timeDisplayTimer = null; }
  _recordPlayhead();   // 一時停止・終了の位置を取りこぼさない
}

function _updateTimeDisplay() {
  const el = document.getElementById('vp-title-time');
  if (!el) return;
  if (_gdVideoEl) {
    const cur = Math.floor(_gdVideoEl.currentTime || 0);
    const dur = Math.floor(_gdVideoEl.duration   || 0);
    el.innerHTML = dur > 0
      ? `${_formatTime(cur)}<span style="font-size:9px;color:var(--text3)"> / ${_formatTime(dur)}</span>`
      : _formatTime(cur);
    return;
  }
  if (_vmPlayer) {
    const cur = _vmCurTime, dur = _vmDuration;
    if (dur > 0) {
      el.innerHTML = `${_formatTime(Math.floor(cur))}<span style="font-size:9px;color:var(--text3)"> / ${_formatTime(Math.floor(dur))}</span>`;
    } else {
      el.textContent = _formatTime(Math.floor(cur));
    }
    return;
  }
  if (!_ytPlayer || !_ytPlayerReady) return;
  try {
    const cur = _ytPlayer.getCurrentTime?.() ?? 0;
    const dur = _ytPlayer.getDuration?.() ?? 0;
    if (dur > 0) {
      el.innerHTML = `${_formatTime(Math.floor(cur))}<span style="font-size:9px;color:var(--text3)"> / ${_formatTime(Math.floor(dur))}</span>`;
    }
  } catch(e) {}
}

// ── 動画終了時ハンドラ ──
function _vpHandleEnded() {
  _stopTimeDisplay(); _updateTimeDisplay();
  window.phClear?.(_phCurrentId);   // 見終わった → 次に開くときは最初から
  if (_vpRepeat === 'one') {
    // 1本ループ: 先頭にシークして再生
    if (_gdVideoEl) { _gdVideoEl.currentTime = 0; _gdVideoEl.play().catch(()=>{}); }
    else if (_ytPlayer && _ytPlayerReady) { try { _ytPlayer.seekTo(0, true); _ytPlayer.playVideo(); } catch(e) {} }
    return;
  }
  if (_vpRepeat === 'list' || _vpShuffle) {
    const list = _vpOrderList();
    if (list.length <= 1) return;
    if (_vpShuffle) {
      const cur = window.openVPanelId;
      const others = list.filter(v => v.id !== cur);
      const next = others[Math.floor(Math.random() * others.length)];
      if (next) openVPanel(next.id);
    } else {
      vpNav(1);
    }
  }
}

// ── リピート/シャッフルトグル ──
export function vpCycleRepeat() {
  _vpRepeat = _vpRepeat === 'off' ? 'list' : _vpRepeat === 'list' ? 'one' : 'off';
  _refreshRepeatBtn();
}
export function vpToggleShuffle() {
  _vpShuffle = !_vpShuffle;
  _refreshShuffleBtn();
}
window.vpCycleRepeat  = vpCycleRepeat;
window.vpToggleShuffle = vpToggleShuffle;

function _refreshRepeatBtn() {
  setTimeout(() => window.wkVpScRender?.(), 0);   // ⚙ の右のショートカットの印（v53.118）
  document.querySelectorAll('.vp-repeat-btn').forEach(btn => {
    btn.dataset.state = _vpRepeat;
    if (_vpRepeat === 'off')  { btn.style.background='var(--surface2)'; btn.style.borderColor='var(--border)'; btn.style.color='var(--text3)'; }
    if (_vpRepeat === 'list') { btn.style.background='#111'; btn.style.borderColor='#111'; btn.style.color='#fff'; }
    if (_vpRepeat === 'one')  { btn.style.background='#2563eb'; btn.style.borderColor='#2563eb'; btn.style.color='#fff'; }
    const badge = btn.querySelector('.vp-repeat-badge');
    if (badge) badge.style.display = _vpRepeat === 'one' ? 'inline-block' : 'none';
  });
}
function _refreshShuffleBtn() {
  setTimeout(() => window.wkVpScRender?.(), 0);
  document.querySelectorAll('.vp-shuffle-btn').forEach(btn => {
    if (_vpShuffle) { btn.style.background='#111'; btn.style.borderColor='#111'; btn.style.color='#fff'; }
    else { btn.style.background='var(--surface2)'; btn.style.borderColor='var(--border)'; btn.style.color='var(--text3)'; }
  });
}

function _repeatBtnStyle() {
  if (_vpRepeat === 'list') return 'background:#111;border-color:#111;color:#fff';
  if (_vpRepeat === 'one')  return 'background:#2563eb;border-color:#2563eb;color:#fff';
  return 'background:var(--surface2);border-color:var(--border);color:var(--text3)';
}
function _shuffleBtnStyle() {
  return _vpShuffle ? 'background:#111;border-color:#111;color:#fff' : 'background:var(--surface2);border-color:var(--border);color:var(--text3)';
}

function _repeatSVG() {
  return `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>`;
}
function _shuffleSVG() {
  return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 3 21 6 17 9"/><path d="M2 19H5C9 19 15 6 21 6"/><polyline points="17 15 21 18 17 21"/><path d="M2 5H5C9 5 15 18 21 18"/></svg>`;
}

// ── スキップボタンHTML ──
function _skipBtnsHTML() {
  const minus = [
    {sec:-60, label:'1m',  icon:'◀'},
    {sec:-30, label:'30s', icon:'◀'},
    {sec:-10, label:'10s', icon:'◀'},
    {sec: -3, label:'3s',  icon:'◀'},
  ];
  const plus = [
    {sec:  3, label:'3s',  icon:'▶'},
    {sec: 10, label:'10s', icon:'▶'},
    {sec: 30, label:'30s', icon:'▶'},
    {sec: 60, label:'1m',  icon:'▶'},
  ];
  const sep = '<div class="ab-skip-sep"></div>';
  const left  = minus.map(b => `<button onclick="vpSkip(${b.sec})" class="ab-skip-btn ab-skip-minus"><span class="ab-skip-arrow">${b.icon}</span>${b.label}</button>`).join('');
  const right = plus.map(b  => `<button onclick="vpSkip(${b.sec})" class="ab-skip-btn ab-skip-plus">${b.label}<span class="ab-skip-arrow">${b.icon}</span></button>`).join('');
  const timer = `<span id="vp-title-time" style="flex-shrink:0;font-size:10px;font-family:'DM Mono',monospace;color:var(--text3);white-space:nowrap;margin-right:2px"></span>`;
  return `<div class="ab-skip-bar">${timer}${left}${sep}${right}</div>`;
}

export function vpSkip(sec) {
  const cur = _getCurrentTime();
  if (cur == null) { window.toast?.('動画を再生してからスキップしてください'); return; }
  _seekTo(Math.max(0, cur + sec));
}

// ── AB ループ ──
const _ab = { a: null, b: null, loop: false, timer: null, setMode: null }; // setMode: 'a'|'b'|null
// ループの見張り（0.2秒ごと）。終わりを過ぎたら頭へ戻す。
// hold: 終了を今の再生位置より手前（今の位置ちょうども）に決めた直後。頭へ飛ばさず続きを再生し、
// 再生位置が区間に入ったらふつうのループに戻る（v53.157・オーナー「おしりを確定した瞬間に頭にジャンプするのやめて」）
function _abTick() {
  if (!_ab.loop || _ab.a == null || _ab.b == null) return;
  const cur = _getCurrentTime();
  if (cur == null) return;
  if (_ab.hold) {
    if (!(cur >= _ab.a && cur < _ab.b - 0.3)) return;
    _ab.hold = false;
  }
  if (cur >= _ab.b) _seekTo(_ab.a);
}
// 終了を動かした後に呼ぶ: 今の再生位置がもう終了を過ぎているなら、頭へ飛ばさない
function _abHoldIfPast() {
  if (!_ab.loop || _ab.b == null) return;
  const cur = _getCurrentTime();
  if (cur != null && cur >= _ab.b - 0.3) _ab.hold = true;
}

function _loopSVG() {
  const col = _ab.loop ? '#fff' : 'var(--text)';
  return `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="${col}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>`;
}

// ── ループセクションのアクティブフィールド（'start'|'end'）
let _abActiveField = 'start';

// ループエディタの時間表示（入力欄）。旧 div 版が残っていても動くようにしておく。
const _abDur = () => _getDurationSec(window.openVPanelId);
function _abSetDisp(sec) {
  const inp = document.getElementById('vp-ab-time-in');
  if (inp) { inp.value = _formatTime(Math.floor(sec)); return; }
  const disp = document.getElementById('vp-ab-time-disp');
  if (disp) disp.textContent = _formatTime(Math.floor(sec));
}

function _loopSectionHTML() {
  // 既定では非表示。三点リーダーメニューの「ループ再生」を押した時だけ表示する。
  // ループ動作中（_ab.loop）は OFF 操作を残すため常に表示。
  // v53.179（オーナー「ループ再生って死んでる機能じゃん。青枠もいらない。消してくれボタンも青枠も」）:
  // 開始・終了をその場で決める設定パネルは出さない。保存した区間（↻）をくり返している間だけ、止めるための1行を出す。
  if (!_ab.loop) return '';
  const isExpanded = false;
  const aLabel = _ab.a != null ? _formatTime(Math.floor(_ab.a)) : '--:--';
  const bLabel = _ab.b != null ? _formatTime(Math.floor(_ab.b)) : '--:--';
  const hasA = _ab.a != null;
  const hasB = _ab.b != null;
  const hasConflict = hasA && hasB && _ab.a >= _ab.b;
  const loopIconSVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="var(--text3)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>`;

  // 折りたたみ状態
  const statusText = _ab.loop
    ? `<span onclick="vpAbToggleLoop()" class="ab-status-on" title="タップでループOFF">🔁 ON &nbsp;${aLabel} → ${bLabel} ✕</span>`
    : (hasA || hasB)
      ? `<span class="ab-status-text">${aLabel} → ${bLabel}</span>`
      : `<span class="ab-status-text">未設定</span>`;
  const expandLabel = isExpanded ? '∧ 閉じる' : (_ab.loop ? '編集 ∨' : '設定する ∨');

  // 時間が両方設定済みならON/OFFボタンを表示
  const canToggle = hasA && hasB;
  const toggleBtn = canToggle
    ? `<button onclick="vpAbToggleLoop()" class="ab-toggle-btn ${_ab.loop ? 'ab-toggle-btn--on' : 'ab-toggle-btn--off'}">${_ab.loop ? 'OFF' : 'ON'}</button>`
    : '';

  const collapsedRow = `<div class="ab-collapse-row">
    <span class="vp-lbl" style="display:flex;align-items:center;gap:5px;margin-bottom:0;">${loopIconSVG}ループ再生</span>
    ${statusText}
  </div>`;

  if (!isExpanded) {
    return `<div id="vp-loop-section" class="ab-section">${collapsedRow}</div>`;
  }

  // 展開状態
  const startClass = `ab-time ${hasA ? 'ab-time--set' : 'ab-time--unset'}`;
  const endClass = `ab-time ${hasConflict ? 'ab-time--error' : hasB ? 'ab-time--set' : 'ab-time--unset'}`;
  const loopToggleClass = `ab-loop-toggle ${_ab.loop ? 'ab-loop-toggle--on' : 'ab-loop-toggle--off'}`;
  const loopToggleSVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="${_ab.loop ? '#fff' : 'var(--text)'}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>`;

  // タブエディタ（開始/終了共通）
  const isStart = _abActiveField === 'start';
  const curVal = isStart ? (_ab.a ?? 0) : (_ab.b ?? _ab.a ?? 0);
  const tabStart = `<div onclick="vpAbSwitchField('start')" class="ab-tab ${isStart ? 'ab-tab--active' : 'ab-tab--inactive'}">▶ 開始</div>`;
  const tabEnd   = `<div onclick="vpAbSwitchField('end')" class="ab-tab ${!isStart ? 'ab-tab--active' : 'ab-tab--inactive'}">⏹ 終了</div>`;

  const adjBtns = [-10,-5,-3,-1,1,3,5,10].map(d =>
    `<button onclick="vpAbAdjField(${d})" class="ab-adj-btn">${d>0?'+':''}${d}s</button>`
  ).join('');

  return `<div id="vp-loop-section" class="ab-section">
    ${collapsedRow}
    <div class="ab-editor-body">
      <div style="display:flex;align-items:center;gap:6px;margin-bottom:8px;">
        <button onclick="vpAbSwitchField('start')" class="${startClass}">開始: ${aLabel}</button>
        <span style="font-size:10px;color:var(--accent);">↔</span>
        <button onclick="vpAbSwitchField('end')" class="${endClass}">終了: ${bLabel}</button>
        <button onclick="vpAbToggleLoop()" class="${loopToggleClass}" title="ループON/OFF">${loopToggleSVG}</button>
        <span style="flex:1;"></span>
        <button onclick="vpAbReset()" class="ab-clear-btn">✕ クリア</button>
      </div>
      <div id="vp-ab-editor" class="ab-editor">
        <div style="display:flex;border-bottom:0.5px solid var(--border);">${tabStart}${tabEnd}</div>
        <div style="padding:8px 10px;">
          <input type="text" id="vp-ab-time-in" class="ab-time-disp vp-time-in" inputmode="numeric" autocomplete="off"
            value="${_formatTime(Math.floor(curVal))}" placeholder="0:00"
            title="直接入力できます（例: 1:23:45 / 12:34 / 90）"
            onfocus="this.select()"
            onkeydown="if(event.key==='Enter'){event.preventDefault();this.blur();}">
          <div style="display:flex;justify-content:space-between;font-size:9px;color:var(--text3);margin-bottom:3px;"><span>0:00</span><span id="vp-ab-sl-dur">${_abDur() ? _formatTime(_abDur()) : '—'}</span></div>
          <input type="range" id="vp-ab-sl" min="0" max="${_slMaxFor(window.openVPanelId, curVal)}" value="${Math.floor(curVal)}" step="1"
            style="width:100%;height:4px;cursor:pointer;display:block;accent-color:var(--accent);outline:none;touch-action:none;margin-bottom:6px;box-sizing:border-box;">
          <div style="display:flex;gap:3px;flex-wrap:wrap;align-items:center;">
            <span style="font-size:9px;color:var(--text3);width:100%;margin-bottom:2px;">微調整</span>
            ${adjBtns}
            <button onclick="vpAbSetCurrentField()" class="ab-current-btn">現在地</button>
          </div>
        </div>
      </div>
      <div style="display:flex;justify-content:flex-end;margin-top:8px;">
        <button onclick="vpAbSaveLoop()" class="ab-save-btn">✔ 保存</button>
      </div>
    </div>
  </div>`;
}

// 後方互換（_abBarHTMLを呼んでいる箇所のため）
function _abBarHTML() {
  return _loopSectionHTML();
}

// いまくり返している区間のリンク（メモの中）に色を付ける（v53.357）。
// メモには何も書かず、<style> の属性の一致で付ける（vp-oploop-style と同じやり方）
function _loopLinkMark() {
  let css = '';
  if (_ab.loop && _ab.a != null && _ab.b != null) {
    const keys = new Set([_ab.a + '|' + _ab.b]);
    document.querySelectorAll('[id^="vp-memo-"] a.ts-link.ts-loop[data-sec][data-end]').forEach(c => {
      if (Math.abs(parseInt(c.dataset.sec) - _ab.a) < 0.5 && Math.abs(parseFloat(c.dataset.end) - _ab.b) < 0.5) keys.add(c.dataset.sec + '|' + c.dataset.end);
    });
    const sel = [...keys].map(k => { const [x, y] = k.split('|'); return `[id^="vp-memo-"] a.ts-link.ts-loop[data-sec="${CSS.escape(x)}"][data-end="${CSS.escape(y)}"]`; });
    const on = 'color:#fff!important';
    css = `${sel.join(',')}{background:#1d7a4a!important;border-color:#1d7a4a!important;${on}}\n${sel.flatMap(x => [x + ' *', x + '::after']).join(',')}{${on}}`;
  }
  let st = document.getElementById('vp-loopnow-style');
  if (!st) { if (!css) return; st = document.createElement('style'); st.id = 'vp-loopnow-style'; document.head.appendChild(st); }
  if (st.textContent !== css) st.textContent = css;
}

function _abRefresh(id) {
  _loopLinkMark();
  // ABバーを再描画
  const html = _abBarHTML();
  window.wkLoopsRefresh?.();   // 動画パネルの「ループ」の枠の再生中の印（v53.115）
  setTimeout(() => window.wkVpScRender?.(), 0);   // ⚙ の右のショートカットの印（v53.118）
  // Search VP が開いている場合はそちらを優先
  const abArea = window._srVpOpen
    ? document.getElementById('yt-sr-vp-ab-area')
    : document.getElementById('vpanel-ab-area');
  if (abArea) abArea.innerHTML = html;
  // 展開中ならスライダーをバインド
  if (_ab.setMode === 'loop') _abBindLoopSlider();
  // ブックマーク追加ボタンの文言・動作をAB状態に応じて更新
  const vid = id || window.openVPanelId;
  const bmAddBtn = document.getElementById('vp-bm-add-btn-' + vid);
  if (bmAddBtn) {
    const hasAB = _ab.a != null && _ab.b != null && _ab.loop;
    bmAddBtn.textContent = hasAB ? '＋ ループ区間をブックマーク' : '＋ 現在位置でブックマーク';
    bmAddBtn.setAttribute('onclick', hasAB ? "vpAddAbBm('" + vid + "')" : "vpAddBm('" + vid + "')");
    bmAddBtn.style.border = hasAB ? '1px solid var(--accent)' : '1px solid var(--border)';
    bmAddBtn.style.color = hasAB ? 'var(--accent)' : 'var(--text2)';
    bmAddBtn.style.fontWeight = hasAB ? '600' : '';
  }
}

export function vpAbSet(point) {
  const cur = _getCurrentTime();
  if (cur == null) { window.toast?.('動画を再生してください'); return; }
  _ab[point] = cur;
  _abRefresh();
}

// 旧クイック設定パネルの後片付け。対象要素は現在のUIには無いが、
// ブックマーク再生時のリセット処理から呼ばれているため残す。
function _abCloseQuickPanel() {
  ['vp-ab-quick-panel','vp-pc-ab-quick-panel'].forEach(id => {
    const el = document.getElementById(id);
    if (el) { el.style.display = 'none'; el.innerHTML = ''; }
  });
}

// ── ループエディタのスライダーバインド ──
function _abBindLoopSlider() {
  const sl = document.getElementById('vp-ab-sl');
  if (!sl) return;
  // 総秒数をmaxにセット（YouTube以外・未再生でも動画データの長さから拾う）
  const dur = _abDur();
  if (dur > 0) {
    sl.max = Math.max(dur, parseInt(sl.value, 10) || 0);
    const durEl = document.getElementById('vp-ab-sl-dur');
    if (durEl) durEl.textContent = _formatTime(dur);
  }

  function applyVal(v) {
    const max = parseInt(sl.max) || 600;
    v = Math.max(0, Math.min(max, v));
    sl.value = v;
    // 即時確定
    if (_abActiveField === 'start') _ab.a = v;
    else { _ab.b = v; _abHoldIfPast(); }
    _abSetDisp(v);
    // ヘッダーチップも更新
    _abUpdateChips();
  }
  sl.addEventListener('input',  () => applyVal(parseInt(sl.value)));
  sl.addEventListener('change', () => applyVal(parseInt(sl.value)));

  // 直接入力（1:23:45 / 12:34 / 90）。スライダーの上限より後ろでも受け付ける。
  const inp = document.getElementById('vp-ab-time-in');
  if (inp) inp.addEventListener('change', () => {
    const sec = _parseBmTime(inp.value);
    if (sec == null) {
      window.toast?.('正しい時間を入力してください（例: 1:30 または 90）');
      _abSetDisp(_abActiveField === 'start' ? (_ab.a ?? 0) : (_ab.b ?? _ab.a ?? 0));
      return;
    }
    if (sec > (parseInt(sl.max) || 0)) sl.max = sec;   // 長さ不明でも入力値まで伸ばす
    applyVal(sec);
  });
}

// ヘッダーチップ（開始/終了ボタン）のテキスト更新
function _abUpdateChips() {
  const aLabel = _ab.a != null ? _formatTime(Math.floor(_ab.a)) : '--:--';
  const bLabel = _ab.b != null ? _formatTime(Math.floor(_ab.b)) : '--:--';
  // ループセクションを再描画（軽量）
  const sec = document.getElementById('vp-loop-section');
  if (sec) {
    const abArea = window._srVpOpen
      ? document.getElementById('yt-sr-vp-ab-area')
      : document.getElementById('vpanel-ab-area');
    if (abArea) abArea.innerHTML = _loopSectionHTML();
    _abBindLoopSlider();
    // BM追加ボタンも更新
    const vid = window.openVPanelId;
    const bmAddBtn = document.getElementById('vp-bm-add-btn-' + vid);
    if (bmAddBtn) {
      const hasAB = _ab.a != null && _ab.b != null;
      bmAddBtn.textContent = hasAB ? '＋ ループ区間をブックマーク' : '＋ 現在位置でブックマーク';
      bmAddBtn.setAttribute('onclick', hasAB ? "vpAddAbBm('" + vid + "')" : "vpAddBm('" + vid + "')");
      bmAddBtn.style.border = hasAB ? '1px solid var(--accent)' : '1px solid var(--border)';
      bmAddBtn.style.color = hasAB ? 'var(--accent)' : 'var(--text2)';
      bmAddBtn.style.fontWeight = hasAB ? '600' : '';
    }
  }
}

// タブ切替（開始/終了）
export function vpAbSwitchField(field) {
  _abActiveField = field;
  const abArea = window._srVpOpen
    ? document.getElementById('yt-sr-vp-ab-area')
    : document.getElementById('vpanel-ab-area');
  if (abArea) abArea.innerHTML = _loopSectionHTML();
  _abBindLoopSlider();
}

// 展開/折りたたみトグル
export function vpAbToggleExpand() {
  _ab.setMode = _ab.setMode === 'loop' ? null : 'loop';
  _abActiveField = 'start';
  _abRefresh();
}

// ±ボタンで即時確定
export function vpAbAdjField(delta) {
  const cur = _abActiveField === 'start' ? (_ab.a ?? 0) : (_ab.b ?? _ab.a ?? 0);
  const sl = document.getElementById('vp-ab-sl');
  const dur = _abDur();
  // 長さが分かっていればそこまで。分からなければ頭打ちにしない。
  const nv = dur > 0 ? Math.max(0, Math.min(dur, cur + delta)) : Math.max(0, cur + delta);
  if (_abActiveField === 'start') _ab.a = nv; else { _ab.b = nv; _abHoldIfPast(); }
  _abSetDisp(nv);
  if (sl) { if (nv > (parseInt(sl.max) || 0)) sl.max = nv; sl.value = nv; }
  _abUpdateChips();
}

// 現在地ボタンで即時確定
export function vpAbSetCurrentField() {
  const cur = _getCurrentTime();
  if (cur == null) { window.toast?.('動画を再生してください'); return; }
  if (_abActiveField === 'start') _ab.a = cur; else { _ab.b = cur; _abHoldIfPast(); }
  _abSetDisp(cur);
  const sl = document.getElementById('vp-ab-sl');
  if (sl) { if (cur > (parseInt(sl.max) || 0)) sl.max = cur; sl.value = cur; }
  _abUpdateChips();
}

// 保存ボタン → ループONにして折りたたむ
export function vpAbSaveLoop() {
  if (_ab.a == null && _ab.b == null) { window.toast?.('開始・終了を設定してください'); return; }
  if (_ab.a != null && _ab.b != null && _ab.a >= _ab.b) { window.toast?.('⚠ 開始が終了より後になっています'); return; }
  // ループ開始
  if (_ab.a != null && _ab.b != null) {
    _ab.loop = true;
    clearInterval(_ab.timer);
    _seekTo(_ab.a);
    _ab.hold = false;
    _ab.timer = setInterval(_abTick, 200);
  }
  _ab.setMode = null; // 折りたたむ
  _abRefresh();
  window.toast?.('🔁 ループを開始しました');
}

// 後方互換：旧関数名をそのまま維持
export function vpAbClosePanel() { vpAbToggleExpand(); }
export function vpAbQpAdj(delta) { vpAbAdjField(delta); }
export function vpAbQpSetCurrent() { vpAbSetCurrentField(); }
export function vpAbQpSet() { vpAbSaveLoop(); }
export function vpAbQpClear() {
  if (_abActiveField === 'start') _ab.a = null; else _ab.b = null;
  if (_ab.loop) { _ab.loop = false; clearInterval(_ab.timer); _ab.timer = null; }
  _abRefresh();
}

export function vpAbToggleLoop() {
  if (_ab.a == null || _ab.b == null) { window.toast?.('開始・終了を両方設定してください'); return; }
  if (_ab.a >= _ab.b) { window.toast?.('⚠ 開始が終了より後になっています'); return; }
  _ab.loop = !_ab.loop;
  if (_ab.loop) {
    _seekTo(_ab.a);
    clearInterval(_ab.timer);
    _ab.hold = false;
    _ab.timer = setInterval(_abTick, 200);
  } else {
    clearInterval(_ab.timer);
    _ab.timer = null;
  }
  _abRefresh();
}

export function vpAbReset() {
  _ab.a = null; _ab.b = null; _ab.loop = false; _ab.setMode = null;
  clearInterval(_ab.timer); _ab.timer = null;
  _abRefresh();
}

export function vpAbSaveAsBm() {
  vpAbAddBm();
}

// ＋BMボタン → ラベル入力欄を展開
export function vpAbAddBm() {
  const row = document.getElementById('vp-ab-add-bm-row');
  if (!row) return;
  row.style.display = row.style.display === 'none' ? 'block' : 'none';
  if (row.style.display === 'block') {
    const inp = document.getElementById('vp-ab-bm-label');
    if (inp) {
      inp.placeholder = 'ブックマーク名（空欄でも可）';
    }
  }
}

export function vpAbConfirmAddBm() {
  const id = window.openVPanelId;
  if (!id) return;
  const v = (window.videos||[]).find(v => v.id === id);
  if (!v) return;
  const labelEl = document.getElementById('vp-ab-bm-label');
  const noteEl  = document.getElementById('vp-ab-bm-note');
  const label = labelEl ? labelEl.value.trim() : '';
  const note  = noteEl  ? noteEl.value.trim()  : '';
  const hasA = _ab.a != null, hasB = _ab.b != null;
  const t = hasA ? _ab.a : (_getCurrentTime() ?? 0);
  const e = (hasA && hasB) ? _ab.b : null;
  if (!v.bookmarks) v.bookmarks = [];
  v.bookmarks.push({ time: t, endTime: e, label, note });
  v.bookmarks.sort((a, b) => a.time - b.time);
  if (labelEl) labelEl.value = '';
  if (noteEl)  noteEl.value  = '';
  const row = document.getElementById('vp-ab-add-bm-row');
  if (row) row.style.display = 'none';
  // 追加後のインデックスを特定
  const addedIdx = v.bookmarks.findIndex(b => b.time === t && b.label === label);
  _refreshBmList(id, addedIdx >= 0 ? addedIdx : v.bookmarks.length - 1);
  window.debounceSave?.();
  window.toast?.('🔖 ブックマークを追加しました');
}

export function vpAbCancelAddBm() {
  const row = document.getElementById('vp-ab-add-bm-row');
  if (row) row.style.display = 'none';
}

// ── ブックマーク関連 ──
function _getBookmarks(id) {
  const v = (window.videos||[]).find(v => v.id === id);
  if (!v) return [];
  return v.bookmarks || [];
}

// ── ブックマークの星（v52.981・オーナー決定 mock-bm-star.html の B「右（編集の前）」）──
// 【データ】星はそのブックマークの star:true（動画のデータ＝videos.json に保存・全端末で同じ）。外すと star の欄を消す。
// ノートの埋め込みプレーヤー（notes.js）とフローチャート（flowchart.js）は、ブックマークを
// time/label/note/endTime の4項目だけで丸ごと書き直すので、そのままだと星（と自動チャプターの印 auto）が消える。
// 書き直すときは _bmKeepExtra で、同じブックマーク（時刻と題名が同じ・無ければ時刻が同じもの）の4項目以外の欄を引き継ぐ。
// 「★だけ表示」は画面の中だけ（window._vpBmStarOnly。動画のデータに書かない）。
// v52.985（オーナー決定 mock-bm-star-level.html の A「押すたびに増える」）: 星は1〜3。star に数（1・2・3）を入れる。
// 前の版の star:true は ★1 として読む（書き換えない）。押すたびに 1→2→3→外す。絞り込みは一覧の上の1行
// 「すべて／★1以上／★2以上／★3」（window._vpBmStarMin。画面の中だけ）。古い版の端末でも数の星は「星あり」として出る。
const _BM_BASE_KEYS = ['time', 'label', 'note', 'endTime'];
function _bmKeepExtra(oldList, newList) {
  const old = (Array.isArray(oldList) ? oldList : []).filter(b => b && typeof b === 'object');
  const used = new Set();
  const find = o => {
    let k = old.findIndex((b, i) => !used.has(i) && Number(b.time) === Number(o.time) && (b.label || '') === (o.label || ''));
    if (k < 0) k = old.findIndex((b, i) => !used.has(i) && Number(b.time) === Number(o.time));
    return k;
  };
  return (Array.isArray(newList) ? newList : []).map(o => {
    const k = find(o); if (k < 0) return o;
    used.add(k);
    const out = {};
    for (const [key, val] of Object.entries(old[k])) if (!_BM_BASE_KEYS.includes(key)) out[key] = val;
    return Object.assign(out, o);
  });
}
window.wkBmKeepExtra = _bmKeepExtra;
function _bmStarLv(bm) {
  const s = bm?.star;
  if (s === true) return 1;
  const n = Math.round(Number(s));
  return n >= 1 ? Math.min(3, n) : 0;
}
function _bmStarMin(id) { const m = Number(window._vpBmStarMin?.[id]); return m >= 1 && m <= 3 ? m : 0; }
// ブックマークの行の ⋯（v53.121）。開いているのは1行だけ・状態は画面の中だけ（動画のデータに書かない）
function _bmMenuOpen(id, i) { const m = window._vpBmMenu; return !!m && m.id === id && m.i === i; }
window.vpBmMore = function(id, i) {
  window._vpBmMenu = _bmMenuOpen(id, i) ? null : { id, i };
  _refreshBmList(id);
};
window.vpBmStar = function(id, i) {
  const v = (window.videos || []).find(x => x.id === id);
  const bm = v?.bookmarks?.[i]; if (!bm) return;
  const next = (_bmStarLv(bm) + 1) % 4;   // 1→2→3→外す
  if (next) bm.star = next; else delete bm.star;
  // 編集中に押したなら、「閉じる」で戻す控えにも同じ星を入れる（閉じたら星だけ戻る、を防ぐ）
  const snap = window._vpBmSnapshot?.[id + '-' + i];
  if (snap) { if (next) snap.star = next; else delete snap.star; }
  window.debounceSave?.();
  _refreshBmList(id);
};
window.vpBmStarMin = function(id, m) {
  (window._vpBmStarMin ||= {})[id] = Number(m) || 0;
  _refreshBmList(id);
};
// 一覧の上の絞り込み（星が1つも無く、絞ってもいなければ出さない）
function _bmStarFilterHTML(id, bms) {
  const min = _bmStarMin(id);
  if (!min && !bms.some(b => _bmStarLv(b))) return '';
  return `<div class="vp-bm-starflt">${[[0, 'すべて'], [1, '★1以上'], [2, '★2以上'], [3, '★3']].map(([m, l]) =>
    `<button type="button" class="${m === min ? 'on' : ''}" onclick="vpBmStarMin('${id}',${m})">${l}</button>`).join('')}</div>`;
}

// ── ブックマークの説明（note）の開閉 ──
// 説明は既定で閉じ、題名の横の ⌄ で開く。見出しの1つのボタンで全部を開く／閉じる。
// 開いているかどうかは画面の中だけで持つ（保存しない。動画のデータには書かない）。
// 行の番号は並べ替え・削除でずれるので、時刻と題名で見分ける。
function _bmNoteKey(bm) { return `${bm.time}|${bm.label || ''}`; }
function _bmNoteOpenSet(id) {
  const all = (window._vpBmNoteOpen ||= {});
  return (all[id] ||= new Set());
}
// 見出しのボタン: 閉じている説明が1つでもあれば「全部表示」、全部開いていれば「全部隠す」。
// 説明のあるブックマークが無ければ出さない。
// 説明として出すものがあるか（自分の説明、または試作のミラー＝メモの同じ時刻の行。js/vp-bm-mirror.js）
function _bmMirHTML(id, i) { return window.wkBmMirror?.html(id, i, _getBookmarks(id)) || ''; }
function _bmHasDesc(id, bm, i) { return !!(bm.note || _bmMirHTML(id, i)); }
function _bmNoteAllState(id) {
  const withNote = _getBookmarks(id).filter((b, i) => _bmHasDesc(id, b, i));
  const open = _bmNoteOpenSet(id);
  return { any: withNote.length > 0, allOpen: withNote.length > 0 && withNote.every(b => open.has(_bmNoteKey(b))) };
}
// ── 「再生中だけ」（v53.122・オーナー「再生中のブックマークのパートだけ説明を表示する、再生中の仕切りだけ開くモードも」）──
// 見出しの2つのボタンは押すたびに 隠す（閉じる）→ 全部 → 再生中だけ → 隠す と回る。文字は今の状態を出す。
// 「再生中だけ」の間は、再生中のブックマーク（仕切り）が変わるたびに、そこだけを開いてほかを閉じる（_bmNowSync）。
// 変わるまでは手で開閉したものはそのまま。好みはこの端末だけ（localStorage wk_bmAutoOpen = {note, div}）。
// 開閉の状態は今までどおり画面の中だけ（動画のデータに書かない・保存を呼ばない）。
const _BMA_KEY = 'wk_bmAutoOpen';
let _bmAutoKey = '';
function _bmAuto(k) { try { return JSON.parse(localStorage.getItem(_BMA_KEY) || '{}')?.[k] === true; } catch (_) { return false; } }
function _bmAutoSet(k, on) {
  try { const o = JSON.parse(localStorage.getItem(_BMA_KEY) || '{}') || {}; o[k] = !!on; localStorage.setItem(_BMA_KEY, JSON.stringify(o)); } catch (_) {}
  _bmAutoKey = '';   // 次の _bmNowSync で今の所を開き直す
}
const _BTN_CSS = 'font-size:11px;padding:3px 10px;border-radius:6px;cursor:pointer;font-family:inherit;white-space:nowrap;flex-shrink:0;';
const _autoCss = on => on ? 'border:1px solid var(--accent);background:var(--gold-soft);color:var(--accent);font-weight:700;' : 'border:1px solid var(--border);background:transparent;color:var(--text2);';
function _bmNoteLabel(id) { return _bmAuto('note') ? '説明：再生中だけ' : _bmNoteAllState(id).allOpen ? '説明：全部' : '説明：隠す'; }
function _bmNoteAllBtnHTML(id) {
  const st = _bmNoteAllState(id);
  return `<button data-bm-alltog="${id}" onclick="vpBmNoteCycle('${id}')" ${st.any ? '' : 'hidden'} title="押すたびに 隠す → 全部 → 再生中だけ"
    style="${_BTN_CSS}${_autoCss(_bmAuto('note'))}">${_bmNoteLabel(id)}</button>`;
}
function _bmNoteAllSync(id) {
  const st = _bmNoteAllState(id);
  document.querySelectorAll(`[data-bm-alltog="${id}"]`).forEach(b => {
    b.hidden = !st.any;
    b.textContent = _bmNoteLabel(id);
    b.style.cssText = _BTN_CSS + _autoCss(_bmAuto('note'));
  });
}
window.vpBmNoteToggle = function(id, i) {
  const bm = _getBookmarks(id)[i]; if (!bm) return;
  const set = _bmNoteOpenSet(id), k = _bmNoteKey(bm);
  set.has(k) ? set.delete(k) : set.add(k);
  _refreshBmList(id);
};
// 見出しのボタン: 隠す → 全部 → 再生中だけ → 隠す
window.vpBmNoteCycle = function(id) {
  const set = _bmNoteOpenSet(id);
  if (_bmAuto('note')) { _bmAutoSet('note', false); set.clear(); _refreshBmList(id); return; }
  if (_bmNoteAllState(id).allOpen) { _bmAutoSet('note', true); _bmNowSync(true); _refreshBmList(id); return; }
  _getBookmarks(id).forEach((b, i) => { if (_bmHasDesc(id, b, i)) set.add(_bmNoteKey(b)); });
  _refreshBmList(id);
};
// 全部開く ⇄ 全部閉じる（「再生中だけ」はやめる）。検査・ほかの所から呼ぶ
window.vpBmNoteAll = function(id) {
  _bmAutoSet('note', false);
  const set = _bmNoteOpenSet(id);
  if (_bmNoteAllState(id).allOpen) set.clear();
  else _getBookmarks(id).forEach((b, i) => { if (_bmHasDesc(id, b, i)) set.add(_bmNoteKey(b)); });
  _refreshBmList(id);
};

function _bookmarkListHTML(id) {
  const bms = _getBookmarks(id);
  const divs = _divSorted(id);
  if (!bms.length && !divs.length) return '<div style="font-size:11px;color:var(--text3);padding:4px 0">まだブックマークがありません</div>';

  // 仕切りは「その時刻以降の最初のブックマークの直前」に出す。編集中は行の間に「＋ ここに仕切り」
  // 編集中でなければ、仕切りを押すとその区切りのブックマークを開閉できる（v52.956。最初は閉じている）。
  // 編集中は全部開く（動かす先が見えないと困るため）。最初の仕切りより前のブックマークは常に出す。
  const editing = _divEditing(id);
  const folds = !editing && divs.length > 0;
  const counts = _divCounts(bms, divs);
  if (folds) {   // 編集を開いているブックマークの区切りは閉じない
    const ex = window._vpBmExpanded?.[id];
    if (ex != null && bms[ex]) _divOpenFor(id, bms[ex].time);
  }
  const openSet = _divOpenSet(id);
  const vDur = folds ? _getDurationSec(id) : 0;
  // 星の絞り込み（v52.981・v52.985 で ★◯以上）: その数以上の星の行だけ。その行がある区切りは開いて出し、無い区切りの仕切りは出さない。仕切りの編集中は全部出す
  const starMin = editing ? 0 : _bmStarMin(id);
  const starOnly = starMin > 0;
  const stars = divs.map(() => 0), hits = divs.map(() => 0);
  bms.forEach(b => { const lv = _bmStarLv(b); if (lv) { const k = _divSecOf(divs, Number(b.time)); if (k >= 0) { stars[k]++; if (lv >= starMin) hits[k]++; } } });
  const pass = bm => !starOnly || _bmStarLv(bm) >= starMin;
  const foldOf = (k, isOpen) => ({ open: isOpen, n: counts[k], stars: stars[k], start: Number(divs[k].d.time), end: _divEnd(divs, k, vDur) });
  let di = 0, curOpen = true;
  const head = editing ? _divAiBarHTML(id, bms.length) : '';
  const rows = bms.map((bm, i) => {
    let pre = editing ? _divSlotHTML(id, i) : '';
    while (di < divs.length && Number(divs[di].d.time) <= Number(bm.time)) {
      const k = di, x = divs[di++];
      curOpen = starOnly || !folds || openSet.has(_divKey(x.d));
      if (!starOnly || hits[k]) pre += _divRowHTML(id, x, folds ? foldOf(k, curOpen) : null);
    }
    if (_divUi.draft?.id === id && _divUi.draft.at === i) pre += _divInputHTML(id, 'draft', -1, '');
    return pre + (curOpen && pass(bm) ? _bmRowHTML(id, bm, i) : '');
  });
  let tail = '';
  while (di < divs.length) { const k = di, x = divs[di++]; if (!starOnly) tail += _divRowHTML(id, x, folds ? foldOf(k, openSet.has(_divKey(x.d))) : null); }
  if (starOnly && bms.length && !bms.some(pass)) tail += '<div style="font-size:11px;color:var(--text3);padding:6px 0">この数の星が付いたブックマークはありません</div>';
  if (_divUi.draft?.id === id && _divUi.draft.at === bms.length) tail += _divInputHTML(id, 'draft', -1, '');
  if (editing) tail += _divSlotHTML(id, bms.length);
  if (!bms.length) tail += '<div style="font-size:11px;color:var(--text3);padding:4px 0">まだブックマークがありません</div>';
  return (editing ? '' : _bmStarFilterHTML(id, bms)) + head + rows.join('') + tail;
}

function _bmRowHTML(id, bm, i) {
  {
    const hasEnd = bm.endTime != null;
    const timeLabel = hasEnd
      ? `${_formatTime(bm.time)} → ${_formatTime(bm.endTime)}`
      : _formatTime(bm.time);
    const isExpanded = window._vpBmExpanded?.[id] === i;
    const noteOpen = _bmNoteOpenSet(id).has(_bmNoteKey(bm));
    const mirHTML = isExpanded ? '' : _bmMirHTML(id, i);   // 試作: メモの同じ時刻の行（オフ・無ければ ''）
    const hasDesc = !!(bm.note || mirHTML);

    // ±ボタン（field付き）
    const fineButtons = (field) => [-10,-5,-3,-1,1,3,5,10].map(d =>
      `<button onclick="vpAdjustBmField('${id}',${i},'${field}',${d})" style="${_adjBtnStyle()}">${d>0?'+':''}${d}s</button>`
    ).join('');

    // 開始から+Xsボタン（終了フィールドのみ）
    const fromStartBtns = [3,5,10,30].map(d =>
      `<button onclick="vpSetBmEndFromStart('${id}',${i},${d})" style="${_adjBtnStyle('var(--surface2)','var(--accent)')}">+${d}s</button>`
    ).join('');

    // アクティブフィールド（デフォルトは開始）
    const activeField = (window._vpBmActiveField?.[id+'-'+i]) || 'start';
    const startActive = activeField === 'start';
    const endActive   = activeField === 'end';

    // タブ式統合エディタ（ループ再生と同じUI）
    const curVal = startActive ? bm.time : (hasEnd ? bm.endTime : bm.time);
    const slDur  = _getDurationSec(id);
    const slMax  = _slMaxFor(id, curVal);
    const adjBtnsStart = [-10,-5,-3,-1,1,3,5,10].map(d =>
      `<button onclick="vpAdjustBmField('${id}',${i},'start',${d})" style="${_adjBtnStyle()}">${d>0?'+':''}${d}s</button>`
    ).join('');
    const adjBtnsEnd = [-10,-5,-3,-1,1,3,5,10].map(d =>
      `<button onclick="vpAdjustBmField('${id}',${i},'end',${d})" style="${_adjBtnStyle()}">${d>0?'+':''}${d}s</button>`
    ).join('');

    const tabStyleStart = startActive
      ? 'flex:1;text-align:center;font-size:11px;font-weight:600;padding:6px 4px;cursor:pointer;border-right:0.5px solid var(--border);background:var(--accent);color:var(--on-accent);'
      : 'flex:1;text-align:center;font-size:11px;font-weight:500;padding:6px 4px;cursor:pointer;border-right:0.5px solid var(--border);color:var(--text2);background:var(--surface2);';
    const tabStyleEnd = endActive
      ? 'flex:1;text-align:center;font-size:11px;font-weight:600;padding:6px 4px;cursor:pointer;background:var(--accent);color:var(--on-accent);'
      : 'flex:1;text-align:center;font-size:11px;font-weight:500;padding:6px 4px;cursor:pointer;color:var(--text2);background:var(--surface2);';

    const editorHTML = isExpanded ? `
      <div style="padding:8px 0 2px">
        <input id="vp-bm-lbl-${id}-${i}" type="text" value="${(bm.label||'').replace(/"/g,'&quot;')}" placeholder="ブックマーク名（空欄でも可）"
          style="width:100%;font-size:11px;padding:4px 8px;border:1.5px solid var(--accent);border-radius:6px;background:var(--surface);color:var(--text);font-family:inherit;outline:none;min-width:0;box-sizing:border-box;margin-bottom:5px;">
        <textarea id="vp-bm-note-${id}-${i}" rows="${_vpNoteRows(bm.note)}" placeholder="コメント（空欄でも可）"
          oninput="this.style.height='auto';this.style.height=this.scrollHeight+'px'"
          style="width:100%;font-size:11px;padding:4px 8px;border:1.5px solid var(--border);border-radius:6px;background:var(--surface);color:var(--text);font-family:inherit;outline:none;min-width:0;box-sizing:border-box;margin-bottom:8px;line-height:1.5;resize:vertical;">${_vpEsc(bm.note || '')}</textarea>

        <!-- タブ式エディタ -->
        <div style="border:0.5px solid var(--border);border-radius:8px;overflow:hidden;margin-bottom:6px;background:var(--surface);">
          <div style="display:flex;border-bottom:0.5px solid var(--border);">
            <div onclick="vpBmActivateField('${id}',${i},'start')" style="${tabStyleStart}">▶ 開始</div>
            <div onclick="vpBmActivateField('${id}',${i},'end')" style="${tabStyleEnd}">⏹ 終了</div>
          </div>
          <div style="padding:8px 10px;">
            <input type="text" class="vp-time-in" inputmode="numeric" autocomplete="off"
              id="${startActive ? `vp-bm-time-inp-${id}-${i}` : `vp-bm-end-inp-${id}-${i}`}"
              value="${startActive ? _formatTime(bm.time) : (hasEnd ? _formatTime(bm.endTime) : '')}"
              placeholder="0:00"
              title="直接入力できます（例: 1:23:45 / 12:34 / 90）"
              onfocus="this.select()"
              onchange="vpSetBmTimeFromInput('${id}',${i},'${startActive?'start':'end'}')"
              onkeydown="if(event.key==='Enter'){event.preventDefault();this.blur();}">
            <div style="display:flex;justify-content:space-between;font-size:9px;color:var(--text3);margin-bottom:3px;"><span>0:00</span><span id="vp-bm-sl-dur-${id}-${i}">${slDur ? _formatTime(slDur) : '—'}</span></div>
            <input type="range" class="vp-bm-sl" id="vp-sl-${startActive?'start':'end'}-${id}-${i}"
              data-vid="${id}" data-idx="${i}" data-field="${startActive?'start':'end'}"
              min="0" max="${slMax}" value="${curVal}" step="1"
              style="width:100%;height:4px;cursor:pointer;display:block;accent-color:var(--accent);outline:none;touch-action:none;margin-bottom:6px;box-sizing:border-box;">
            <div style="display:flex;gap:3px;flex-wrap:wrap;align-items:center;">
              <span style="font-size:9px;color:var(--text3);width:100%;margin-bottom:2px;">微調整</span>
              ${startActive ? adjBtnsStart : adjBtnsEnd}
              <button onclick="vpSetBmFieldToCurrent('${id}',${i},'${startActive?'start':'end'}')" style="${_adjBtnStyle('var(--accent)','var(--on-accent)')}">現在地</button>
            </div>
            ${endActive ? `<div style="display:flex;gap:3px;align-items:center;flex-wrap:wrap;margin-top:5px;">
              <span style="font-size:9px;color:var(--text3);flex-shrink:0;">開始から:</span>
              ${fromStartBtns}
              ${hasEnd ? `<button onclick="vpClearBmEnd('${id}',${i})" style="font-size:9px;padding:2px 7px;border-radius:5px;border:1px solid var(--border);background:var(--surface2);color:var(--text3);cursor:pointer;font-family:inherit;margin-left:auto;">終了を削除</button>` : ''}
            </div>` : ''}
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;padding-top:4px;">
          <div style="display:flex;gap:5px;">
            <button onclick="vpBmReset('${id}',${i})" style="${_adjBtnStyle()}">↺ リセット</button>
            <button onclick="vpDeleteBm('${id}',${i})" style="${_adjBtnStyle('var(--surface2)','var(--danger,var(--red,#c84040))')}">🗑 削除</button>
          </div>
          <div style="display:flex;gap:5px;">
            <button onclick="vpBmClose('${id}',${i})" style="${_adjBtnStyle()}">閉じる</button>
            <button onclick="vpBmSave('${id}',${i})" style="${_adjBtnStyle('var(--text)','var(--bg)')}">✔ 保存</button>
          </div>
        </div>
      </div>` : '';

    // 編集中: アクセントカラー背景＋左ボーダー強調、非編集中: グレーアウト
    const rowStyle = isExpanded
      ? 'border-bottom:1px solid var(--border);padding:6px 8px;background:var(--gold-soft);border-left:3px solid var(--accent);margin:2px 0;border-radius:4px'
      : 'border-bottom:1px solid var(--border);padding:6px 8px;';
    const lv = _bmStarLv(bm);
    return `<div data-bm-idx="${i}" class="vp-bm-rowwrap${lv && !isExpanded ? ' starred lv' + lv : ''}" style="${rowStyle}">
      ${(() => {
        // 時刻のボタンだけがジャンプ。題名と ⌄ は説明の開閉（v52.986）。説明の無いブックマークは題名を押しても何もしない
        const canTog = hasDesc && !isExpanded;
        const tBtn = `<button class="vp-bm-tbtn" onclick="vpBmTimeClick('${id}',${i},${bm.time}${hasEnd ? ',' + bm.endTime : ''})" style="flex-shrink:0;padding:2px 8px;border-radius:5px;border:1.5px solid var(--accent);background:${hasEnd ? 'var(--surface)' : 'transparent'};color:var(--accent);font-size:12px;font-weight:500;cursor:pointer;font-family:inherit;white-space:nowrap" title="${hasEnd ? 'AB再生開始' : 'ここから再生'}">${timeLabel}</button>`;
        const ttl = `<span class="vp-bm-ttl"${canTog ? ` onclick="event.stopPropagation();vpBmNoteToggle('${id}',${i})" title="${noteOpen ? '説明を隠す' : '説明を表示'}" style="cursor:pointer"` : ''}>${bm.label || '（ラベルなし）'}</span>`;
        const tog = canTog ? `<button class="vp-bm-note-tog${noteOpen ? ' open' : ''}" onclick="event.stopPropagation();vpBmNoteToggle('${id}',${i})" title="${noteOpen ? '説明を隠す' : '説明を表示'}">⌄</button>` : '';
        const starBtn = `<button class="vp-bm-star${lv ? ' on' : ''}" data-lv="${lv}" onclick="event.stopPropagation();vpBmStar('${id}',${i})" aria-label="星 ${lv}" title="押すたびに星が増える（★★★の次は外れる）">${lv ? '★'.repeat(lv) : '☆'}</button>`;
        if (isExpanded) {
          // 編集中は今までどおり（☆ と ✔ 保存）
          return `<div class="vp-bm-line">${tBtn}${ttl}<span style="flex:1"></span>${starBtn}`
            + `<button onclick="vpBmSave('${id}',${i})" style="padding:2px 7px;border-radius:5px;border:1px solid var(--accent);background:var(--accent);color:#fff;font-size:9px;font-weight:600;cursor:pointer;font-family:inherit;flex-shrink:0;white-space:nowrap">✔ 保存</button></div>`;
        }
        // 行には 時刻・題名（2行まで）・付いている星とループの印・⋯ だけ。LOOP・☆・編集 は ⋯ の中（v53.121・オーナー決定 mock-bm-title.html の C）
        const nLoop = window.wkDrillBmCount?.(id, i) || 0;
        const open = _bmMenuOpen(id, i);
        const marks = (lv ? `<span class="vp-bm-lvmark">${'★'.repeat(lv)}</span>` : '')
          + (nLoop ? `<button class="vp-bm-loopmark" onclick="event.stopPropagation();wkDrillFromBm('${id}',${i},this)" title="この区間のループ">${window.wkDrillBmLabel?.(id, i) || ''}</button>` : '');
        const more = `<button class="vp-bm-more${open ? ' open' : ''}" onclick="event.stopPropagation();vpBmMore('${id}',${i})" title="ループ・星・編集" aria-label="ループ・星・編集">⋯</button>`;
        const acts = open ? `<div class="vp-bm-acts">`
          + `<button class="vp-bm-drill${nLoop ? ' on' : ''}" onclick="event.stopPropagation();wkDrillFromBm('${id}',${i},this)" title="この区間をループにする">${window.wkDrillBmLabel?.(id, i) || '<span class="drl-pill">LOOP</span>'}</button>`
          + starBtn
          + `<button class="vp-bm-edit" onclick="vpBmToggleEdit('${id}',${i})">編集</button></div>` : '';
        return `<div class="vp-bm-line">${tBtn}${ttl}${tog}${marks}${more}</div>${acts}`;
      })()}
      ${hasDesc && !isExpanded && noteOpen ? ((bm.note ? `<div class="vp-bm-note">${_vpEsc(bm.note)}</div>` : '') + (mirHTML ? `<div class="vp-bm-note vp-bm-mir">${mirHTML}</div>` : '')) : ''}
      ${editorHTML}
    </div>`;
  }
}

// ── ブックマークの仕切り（v52.952）──────────────────────────
// 長い動画のブックマーク一覧に、文字だけの仕切りを挟む。押しても飛ばない・時刻を持たない見た目。
// 【データ】仕切りはブックマークとは別の列 v.bmDividers = [{time, label, auto?}] に置く。
//   v.bookmarks には1文字も触らない。ノートの埋め込みプレーヤーは v.bookmarks を
//   time/label/note/endTime だけで書き直す（notes.js _nBviSyncBmsToLib）ので、
//   ブックマークの列に混ぜると、そこで普通のブックマークに化けて戻らなくなる。
// 位置は「何番目」ではなく時刻で覚える。ブックマークは足すたびに時刻順に並び直すので、
// 番号で覚えると1本足しただけでずれる。仕切りは time 以降の最初のブックマークの直前に出る。
// auto は自動チャプターで入れた印。もう一度作ったとき置き換えるのは auto の仕切りだけ。
// 手で名前を変えた・動かした仕切りは auto を外す（＝次の自動で消えない）。
// 編集中かどうか・入力中の欄は画面の中だけで持つ（保存しない）。
const CHAP_DIV_LABEL_MAX = 80;
const _divUi = { edit: {}, draft: null, rename: null };   // draft: {id, at} / rename: {id, di}

function _divList(v) { return Array.isArray(v?.bmDividers) ? v.bmDividers : []; }
function _divOk(d) { return d && typeof d === 'object' && Number.isFinite(Number(d.time)); }
// 時刻順の並び。di は v.bmDividers の中の番号（形が崩れたものは出さないが、消しもしない）
function _divSorted(id) {
  const v = (window.videos || []).find(x => x.id === id);
  return _divList(v).map((d, di) => ({ d, di })).filter(x => _divOk(x.d))
    .sort((a, b) => Number(a.d.time) - Number(b.d.time) || a.di - b.di);
}
function _divEditing(id) { return !!_divUi.edit[id]; }
// 番号 a のブックマークの直前に置くときの時刻（末尾なら最後のブックマークの1秒後）
function _divAnchorTime(id, a) {
  const bms = _getBookmarks(id);
  if (a < bms.length) return Number(bms[a].time) || 0;
  return bms.length ? (Number(bms[bms.length - 1].time) || 0) + 1 : 0;
}
// 今どのブックマークの直前にいるか（末尾なら bms.length）
function _divAnchorOf(id, d) {
  const bms = _getBookmarks(id);
  const i = bms.findIndex(b => Number(d.time) <= Number(b.time));
  return i < 0 ? bms.length : i;
}

function _divSlotHTML(id, at) {
  return `<div class="vp-bm-div-slot"><button onclick="vpDivAdd('${id}',${at})">＋ ここに仕切り</button></div>`;
}
function _divInputHTML(id, mode, di, val) {
  return `<div class="vp-bm-div"><input class="vp-bm-div-in" id="vp-div-in-${id}" data-mode="${mode}" data-di="${di}" maxlength="${CHAP_DIV_LABEL_MAX}"
    value="${_vpEsc(val)}" placeholder="仕切りの文字（例: デラヒーバ編）"
    onkeydown="if(event.key==='Enter'){event.preventDefault();this.blur()}else if(event.key==='Escape'){this.dataset.cancel='1';this.blur()}"
    onblur="vpDivCommit('${id}',this)"></div>`;
}
function _divRowHTML(id, x, fold) {
  const { d, di } = x;
  if (_divUi.rename?.id === id && _divUi.rename.di === di) return _divInputHTML(id, 'rename', di, d.label || '');
  // 開閉できる見出し（編集中でないとき）。▶ と中の本数。線は今までの仕切りと同じ
  if (fold) return `<div class="vp-bm-div vp-bm-div-fold${fold.open ? ' open' : ''}" data-div-idx="${di}" role="button" tabindex="0"
      aria-expanded="${fold.open}" onclick="vpDivFold('${id}',${di})" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();vpDivFold('${id}',${di})}"
      title="${fold.open ? 'この区切りを閉じる' : 'この区切りを開く'}">
    <span class="vp-bm-div-car">▶</span><span class="vp-bm-div-t">${_vpEsc(d.label || '')}</span>${_divMetaHTML(fold)}
  </div>`;
  const editing = _divEditing(id);
  const btn = (fn, label, title) =>
    `<button class="vp-bm-div-btn" onclick="${fn}('${id}',${di}${fn === 'vpDivMove' ? (label === '↑' ? ',-1' : ',1') : ''})" title="${title}">${label}</button>`;
  return `<div class="vp-bm-div${editing ? ' editing' : ''}" data-div-idx="${di}">
    ${editing ? `<span class="vp-bm-div-handle" onpointerdown="vpDivDragStart(event,'${id}',${di})" title="ドラッグで動かす">⠿</span>` : ''}
    <span class="vp-bm-div-t"${editing ? ` onclick="vpDivRename('${id}',${di})" title="押すと名前を変えられます"` : ''}>${_vpEsc(d.label || '')}</span>
    ${editing ? btn('vpDivMove', '↑', '1つ上へ') + btn('vpDivMove', '↓', '1つ下へ') + btn('vpDivDelete', '×', 'この仕切りを消す') : ''}
  </div>`;
}
// ── 仕切りでの開閉（v52.956・オーナー決定 mock-bm-fold.html の A）──
// 開いている区切りは画面の中だけで持つ（保存しない。動画のデータに書かない）。最初は全部閉じている。
// 区切りは仕切りの時刻と文字で見分ける（名前を変えた・動かした区切りは閉じた状態に戻る）。
function _divKey(d) { return `${Number(d.time)}|${d.label || ''}`; }
function _divOpenSet(id) { const all = (window._vpDivOpen ||= {}); return (all[id] ||= new Set()); }
// 区切りごとの本数（仕切りの時刻以上・次の仕切りの時刻未満）
function _divCounts(bms, divs) {
  const n = divs.map(() => 0);
  for (const b of bms) { const k = _divSecOf(divs, Number(b.time)); if (k >= 0) n[k]++; }
  return n;
}
function _divSecOf(divs, t) { let k = -1; for (let j = 0; j < divs.length; j++) { if (Number(divs[j].d.time) <= t) k = j; else break; } return k; }
// その時刻のブックマークが入る区切りを開く（足したばかり・編集中のブックマークが閉じた中に隠れないように）
function _divOpenFor(id, t) {
  const divs = _divSorted(id), k = _divSecOf(divs, Number(t));
  if (k >= 0) _divOpenSet(id).add(_divKey(divs[k].d));
}
// 区切りの終わり＝次の仕切りの時刻。最後の区切りは動画の終わり（長さが分からなければ書かない）
function _divEnd(divs, k, dur) {
  if (divs[k + 1]) return Number(divs[k + 1].d.time);
  return dur > Number(divs[k].d.time) ? dur : null;
}
// 仕切りの右側（v52.957・オーナー決定 mock-bm-fold-time.html の B）: 「28:40–47:50 · 19分 · 5件」。
// 時刻は分で数える（オーナーの例「67:00 - 72:12」）。区切りの長さは 時間・分（1分未満は秒）
function _mmss(sec) { const s = Math.max(0, Math.floor(Number(sec) || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
function _durShort(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h}時間${m}分` : m ? `${m}分` : `${s}秒`;
}
function _divMetaHTML(f) {
  const parts = [`<span class="vp-bm-div-range">${_mmss(f.start)}–${f.end != null ? _mmss(f.end) : ''}</span>`];
  if (f.end != null) parts.push(`<span>${_durShort(f.end - f.start)}</span>`);
  parts.push(`<span>${f.n}件</span>`);
  return `<span class="vp-bm-div-n">${parts.join(' · ')}${f.stars ? `<span class="vp-bm-div-star">★${f.stars}</span>` : ''}</span>`;
}
// 再生中のチャプターを目立たせる（v52.957・mock-bm-fold-time.html の ①）。0.5秒ごとの時刻表示と一緒に呼び、
// 変わったときだけ印を付け替える（一覧を作り直さない）。閉じた区切りの中なら、その仕切りの文字を同じ色にする（「再生中」の文字は出さない。v52.958 オーナー「いらん」）。
// 印は画面の中だけ（動画のデータに書かない）
let _bmNowKey = '';
// ── ブックマーク・メモを畳む（v53.138・オーナー決定 mock-vp-drawer-edit.html「ブックマークやメモをアコーディオンで閉じられるように」）──
// 見出しの左の ▾ で畳む。畳んだ見出しは 件数＋再生中のブックマーク名（ブックマーク）／行数（メモ）。
// 開いているかどうかはこの端末だけ（localStorage wk_vpFold）。動画のデータには書かない・保存を呼ばない。
// 隠すのは <style id="vp-fold-style"> だけ（一覧・メモを作り直しても畳んだまま・メモの中身に何も足さない）。
const _FOLD_KEY = 'wk_vpFold';
// v53.349: 動画パネルはタブになったので、欄ごとの開閉（＋／−）は無くした（オーナー「各パーツのアコーディオンは不要になるね」）。
// 残すのは、タブの無い YouTube 検索の画面のブックマークだけ（#vpanel の中は畳まない）。
const _FOLD_KS = ['bm'];
function _foldGet() { let o = {}; try { o = JSON.parse(localStorage.getItem(_FOLD_KEY) || '{}') || {}; } catch (_) {} const f = {}; _FOLD_KS.forEach(k => { f[k] = o[k] === true; }); return f; }
const _FOLD_TTL = { bm: 'ブックマーク' };
// スナップショット（snapshot-editor.js・ノートでも使う）の見出しは、動画パネルの中でだけほかの見出しと同じ帯にする（部品そのものは変えない・作り直されたら付け直す）
function _foldDecorate() {
  const id = window.openVPanelId; if (!id) return;
  const t = document.querySelector(`#vp-snap-section-${CSS.escape(id)} .fsec-title`);
  if (t && !t.classList.contains('vp-sec-hd')) t.classList.add('vp-sec-hd');
}
function _foldApply() {
  const f = _foldGet();
  let st = document.getElementById('vp-fold-style');
  if (!st) { st = document.createElement('style'); st.id = 'vp-fold-style'; document.head.appendChild(st); }
  st.textContent = f.bm ? '[id^="vp-bm-list-"]:not(#vpanel *),[id^="vp-bm-section-"] > .vp-bm-body:not(#vpanel *){display:none!important}' : '';
  _foldDecorate();
  document.querySelectorAll('.vp-fold[data-fold]').forEach(b => { const c = f[b.dataset.fold]; b.textContent = c ? '＋' : '−'; b.setAttribute('aria-expanded', String(!c)); });
  _foldSum();
}
function _foldSum() {
  const id = window.openVPanelId; if (!id) return;
  _foldDecorate();
  const bs = document.getElementById('vp-fold-sum-bm-' + id);
  if (!bs) return;
  let h = '';
  if (_foldGet().bm && !bs.closest('#vpanel')) {
    const bms = _getBookmarks(id), t = _getCurrentTime();
    let cur = null;
    if (t != null) bms.forEach(b => { if (Number(b.time) <= t && (!cur || Number(b.time) >= Number(cur.time))) cur = b; });
    h = `<span class="vp-fold-n">${bms.length}件</span>` + (cur ? `<span class="vp-fold-now">▶ ${_fmtSec(Math.floor(Number(cur.time) || 0))} ${_escHtml(cur.label || '')}</span>` : '');
  }
  if (bs._h !== h) { bs._h = h; bs.innerHTML = h; }
}
window.wkVpFold = function (k) {
  const f = _foldGet(); f[k] = !f[k];
  try { localStorage.setItem(_FOLD_KEY, JSON.stringify(f)); } catch (_) {}
  _foldApply();
};
// メモに何か入れたときは開いて見せる（畳んだまま入れると、入ったのが見えない）
window.wkVpFoldOpen = function (k) { window.wkVpTabs?.show(k); if (_foldGet()[k]) window.wkVpFold(k); };
const _foldBtn = k => { const c = _foldGet()[k]; return `<button type="button" class="vp-fold" data-fold="${k}" onclick="event.stopPropagation();wkVpFold('${k}')" aria-expanded="${!c}" title="${_FOLD_TTL[k]}を畳む／開く">${c ? '＋' : '−'}</button>`; };
_foldApply();

function _bmNowSync(force) {
  const id = window.openVPanelId; if (!id) return;
  _foldSum();
  const el = document.getElementById('vp-bm-list-' + id); if (!el) return;
  const t = _getCurrentTime();
  const bms = _getBookmarks(id);
  let bi = -1;
  if (t != null) bms.forEach((b, i) => { if (Number(b.time) <= t && (bi < 0 || Number(b.time) >= Number(bms[bi].time))) bi = i; });
  const divs = _divSorted(id), k = t != null ? _divSecOf(divs, t) : -1, sdi = k >= 0 ? divs[k].di : -1;
  const key = `${id}|${bi}|${sdi}`;
  // 「再生中だけ」（v53.122）: 再生中のブックマーク・仕切りが変わったときだけ、そこだけを開く（作り直した一覧でまたここを通るが、同じ key なので2回目は何もしない）
  const aN = _bmAuto('note'), aD = _bmAuto('div') && !_divEditing(id);
  if ((aN || aD) && key !== _bmAutoKey) {
    _bmAutoKey = key;
    if (aN) { const set = _bmNoteOpenSet(id); set.clear(); if (bi >= 0 && _bmHasDesc(id, bms[bi], bi)) set.add(_bmNoteKey(bms[bi])); }
    if (aD) { const set = _divOpenSet(id); set.clear(); if (k >= 0) set.add(_divKey(divs[k].d)); }
    _bmNowKey = '';
    _refreshBmList(id);
    return;
  }
  if (!force && key === _bmNowKey) { if (_bmFollowOn()) _bmFollow(el); return; }   // 追いかけは毎回見る（v53.090）
  _bmNowKey = key;
  el.querySelectorAll('.vp-bm-now').forEach(e => e.classList.remove('vp-bm-now'));
  el.querySelectorAll('.vp-bm-div-now').forEach(e => e.classList.remove('vp-bm-div-now'));
  if (bi >= 0) el.querySelector(`[data-bm-idx="${bi}"]`)?.classList.add('vp-bm-now');
  if (sdi >= 0) el.querySelector(`.vp-bm-div-fold[data-div-idx="${sdi}"]`)?.classList.add('vp-bm-div-now');
  _bmFollowBtnSync(id);
  if (_bmFollowOn()) _bmFollow(el);
}
// ── ブックマークの「▶ 再生に合わせる」（v53.089・オーナー「ブックマークのほうも追従機能」「メモとぶつからないように、どっちかがオンのときは片方はオフに自動的に」）──
// オンなら、再生中のブックマークの行（閉じた仕切りの中なら仕切りの行）が見えなくなったとき、ブックマークの入っている欄をスクロールして見せる。
// 再生中の行の色は今までどおりいつも付ける（このボタンは追いかけるかどうかだけ）。
// メモの「▶ 再生に合わせる」は v53.296 で無くした（前は同時にオンにならないよう、片方をオンにするともう片方をオフにしていた）。
// 好みはこの端末だけ（localStorage wk_bmFollow）。動画のデータには書かない・保存を呼ばない。
const _BMF_KEY = 'wk_bmFollow';
let _bmFolUser = 0;
let _bmFolSelf = null;   // 自分で動かした欄と位置（その scroll を手の操作と数えない）
['wheel', 'touchmove'].forEach(ev => document.addEventListener(ev, () => { _bmFolUser = Date.now(); }, { passive: true, capture: true }));
// スクロールバーをつかんで動かすと wheel が来ないので、自分で動かしたのでない scroll も手の操作として数える（v53.090）
document.addEventListener('scroll', e => {
  const t = e.target; if (!t?.querySelector?.('[id^="vp-bm-list-"]')) return;
  if (Date.now() - (window.wkVpTabs?.movedAt?.() || 0) < 500) return;   // タブで欄を移したときに起きる scroll は手の操作ではない（v53.349）
  if (_bmFolSelf && _bmFolSelf.box === t && Math.abs(t.scrollTop - _bmFolSelf.top) < 2) return;
  _bmFolUser = Date.now();
}, { passive: true, capture: true });
function _bmFollowOn() { try { return JSON.parse(localStorage.getItem(_BMF_KEY) || '{}')?.on === true; } catch (_) { return false; } }
function _bmFollowSet(on) {
  try { localStorage.setItem(_BMF_KEY, JSON.stringify({ on: !!on })); } catch (_) {}
  const id = window.openVPanelId; if (id) { _bmFollowBtnSync(id); _bmToolsSync(id); if (on) { const el = document.getElementById('vp-bm-list-' + id); if (el) _bmFollow(el, true); } }
}
window.vpBmFollowToggle = () => _bmFollowSet(!_bmFollowOn());
function _bmFollowBtnSync(id) {
  const b = document.getElementById('vp-bm-follow-' + id); if (!b) return;
  b.hidden = !_getBookmarks(id).length;
  b.classList.toggle('on', _bmFollowOn());
}
// 0.5秒ごとに見る（v53.090・オーナー「ブックマークが追従してないけど」。v53.089 は再生中のブックマークが変わったときだけ動き、
// しかも欄がまだスクロールできない時（パネルを開いた直後など）に一度試すと「済み」にしていたので、そのまま二度と動かなかった）。
// 手でスクロールした直後（4秒）と、ブックマークの欄で入力中は動かさない。4秒たてば再生中の所へ戻す。
function _bmFollow(el, force) {
  // 見せるのは再生中のブックマークの行。閉じた仕切りの中で行が見えないときだけ、仕切りの行（v53.117・オーナー「見切れてるじゃん」。
  // 前は2つを文書の順に探していたので、開いた仕切りの見出し（いつも行より上にある）を先に見つけ、それが見えているので動かなかった）
  const vis = e => e && e.offsetParent !== null;
  const now = el.querySelector('.vp-bm-now'), dv = el.querySelector('.vp-bm-div-now');
  const row = vis(now) ? now : vis(dv) ? dv : null;
  if (!row) return;
  if (!force && Date.now() - _bmFolUser < 4000) return;
  const ae = document.activeElement;
  if (ae && el.contains(ae) && /INPUT|TEXTAREA|SELECT/.test(ae.tagName)) return;
  let box = el.parentElement;
  while (box && box !== document.body) { const o = getComputedStyle(box).overflowY; if ((o === 'auto' || o === 'scroll') && box.scrollHeight > box.clientHeight + 4) break; box = box.parentElement; }
  if (!box || box === document.body) return;
  const br = box.getBoundingClientRect(), tr = row.getBoundingClientRect();
  // 上に残る見出し（メモの見出し sticky）が欄の上に重なっていれば、その下を見える所の上の端にする
  let top = br.top;
  box.querySelectorAll('.vp-memo-stickyhead').forEach(h => { const r = h.getBoundingClientRect(); if (r.bottom > br.top && r.top <= br.top + 2) top = Math.max(top, r.bottom); });
  if (tr.top >= top + 4 && tr.bottom <= br.bottom - 8) return;   // もう見えている
  const zk = window.wkZoomK?.() || 1;   // 画面上の座標は表示の大きさで拡大された値。scrollTop は拡大前の値なので割り戻す（v53.034 と同じ）
  box.scrollTop += (tr.top - top - Math.min(80, (br.bottom - top) / 3)) / zk;
  _bmFolSelf = { box, top: box.scrollTop };
}
window.vpDivFold = function(id, di) {
  const v = (window.videos || []).find(x => x.id === id);
  const d = _divList(v)[di]; if (!_divOk(d)) return;
  const set = _divOpenSet(id), k = _divKey(d);
  set.has(k) ? set.delete(k) : set.add(k);
  _refreshBmList(id);
};
// 見出しの1つのボタン（説明の「全部表示／全部隠す」と同じ形）: 閉じている区切りが1つでもあれば「全部開く」
function _divFoldState(id) {
  const divs = _divSorted(id), set = _divOpenSet(id);
  return { any: divs.length > 0 && !_divEditing(id), allOpen: divs.length > 0 && divs.every(x => set.has(_divKey(x.d))) };
}
function _divFoldLabel(id) { return _bmAuto('div') ? '仕切り：再生中だけ' : _divFoldState(id).allOpen ? '仕切り：全部開く' : '仕切り：閉じる'; }
function _divFoldBtnHTML(id) {
  const st = _divFoldState(id);
  return `<button data-div-foldall="${id}" onclick="vpDivFoldCycle('${id}')" ${st.any ? '' : 'hidden'} title="押すたびに 閉じる → 全部開く → 再生中だけ"
    style="${_BTN_CSS}${_autoCss(_bmAuto('div'))}">${_divFoldLabel(id)}</button>`;
}
function _divFoldBtnSync(id) {
  const st = _divFoldState(id);
  document.querySelectorAll(`[data-div-foldall="${id}"]`).forEach(b => {
    b.hidden = !st.any;
    b.textContent = _divFoldLabel(id);
    b.style.cssText = _BTN_CSS + _autoCss(_bmAuto('div'));
  });
}
// 見出しのボタン: 閉じる → 全部開く → 再生中だけ → 閉じる（v53.122）
window.vpDivFoldCycle = function(id) {
  const set = _divOpenSet(id);
  if (_bmAuto('div')) { _bmAutoSet('div', false); set.clear(); _refreshBmList(id); return; }
  if (_divFoldState(id).allOpen) { _bmAutoSet('div', true); _bmNowSync(true); _refreshBmList(id); return; }
  _divSorted(id).forEach(x => set.add(_divKey(x.d)));
  _refreshBmList(id);
};
// 全部開く ⇄ 全部閉じる（「再生中だけ」はやめる）。検査・ほかの所から呼ぶ
window.vpDivFoldAll = function(id) {
  _bmAutoSet('div', false);
  const set = _divOpenSet(id);
  if (_divFoldState(id).allOpen) set.clear();
  else _divSorted(id).forEach(x => set.add(_divKey(x.d)));
  _refreshBmList(id);
};

function _divBtnHTML(id) {
  const on = _divEditing(id);
  const show = _getBookmarks(id).length > 0 || _divSorted(id).length > 0;
  return `<button data-div-edit="${id}" onclick="vpDivEditToggle('${id}')" ${show ? '' : 'hidden'}
    title="ブックマークの間に、文字だけの仕切りを入れる・名前を変える・動かす・消す"
    style="font-size:11px;padding:3px 10px;border-radius:6px;border:1px solid ${on ? 'var(--accent)' : 'var(--border)'};background:${on ? 'var(--gold-soft)' : 'transparent'};color:${on ? 'var(--accent)' : 'var(--text2)'};cursor:pointer;font-family:inherit;white-space:nowrap;flex-shrink:0;font-weight:${on ? '700' : 'normal'}">${on ? '✔ 仕切りの編集を終える' : '✎ 仕切り'}</button>`;
}
function _divBtnSync(id) {
  document.querySelectorAll(`[data-div-edit="${id}"]`).forEach(b => { b.outerHTML = _divBtnHTML(id); });
}
function _divSave(v, id) {
  v.bmDividers.sort((a, b) => (Number(a?.time) || 0) - (Number(b?.time) || 0));
  window.debounceSave?.();
  _refreshBmList(id);
}
function _divFocus(id) {
  setTimeout(() => { const el = document.getElementById('vp-div-in-' + id); if (el) { el.focus(); el.select(); } }, 0);
}

window.vpDivEditToggle = function(id) {
  _divUi.edit[id] = !_divUi.edit[id];
  _divUi.draft = null; _divUi.rename = null;
  _refreshBmList(id);
};
// 足す: まず画面に入力欄だけ出す。文字が入って確定したときに初めて保存する（空の仕切りは作らない）
window.vpDivAdd = function(id, at) {
  _divUi.rename = null; _divUi.draft = { id, at };
  _refreshBmList(id); _divFocus(id);
};
window.vpDivRename = function(id, di) {
  _divUi.draft = null; _divUi.rename = { id, di };
  _refreshBmList(id); _divFocus(id);
};
window.vpDivCommit = function(id, el) {
  const mode = el.dataset.mode, di = Number(el.dataset.di);
  const draft = _divUi.draft, cancel = el.dataset.cancel === '1';
  _divUi.draft = null; _divUi.rename = null;
  const val = String(el.value || '').replace(/\s+/g, ' ').trim().slice(0, CHAP_DIV_LABEL_MAX);
  const v = (window.videos || []).find(x => x.id === id);
  if (!v || cancel || !val) { _refreshBmList(id); return; }   // 空・取り消しは何も書かない
  if (!Array.isArray(v.bmDividers)) v.bmDividers = [];
  if (mode === 'draft' && draft?.id === id) {
    v.bmDividers.push({ time: _divAnchorTime(id, draft.at), label: val });
  } else if (mode === 'rename') {
    const d = v.bmDividers[di];
    if (!_divOk(d) || d.label === val) { _refreshBmList(id); return; }
    d.label = val; delete d.auto;
  }
  _divSave(v, id);
};
window.vpDivMove = function(id, di, dir) {
  const v = (window.videos || []).find(x => x.id === id);
  const d = _divList(v)[di]; if (!_divOk(d)) return;
  const n = _getBookmarks(id).length;
  const a = Math.max(0, Math.min(n, _divAnchorOf(id, d) + dir));
  d.time = _divAnchorTime(id, a); delete d.auto;
  _divSave(v, id);
};
window.vpDivDelete = function(id, di) {
  const v = (window.videos || []).find(x => x.id === id);
  if (!_divOk(_divList(v)[di])) return;
  v.bmDividers.splice(di, 1);
  _divSave(v, id);
  window.toast?.('仕切りを消しました（ブックマークはそのままです）');
};
// ── 今あるブックマークに、後からAIで仕切りを入れる（v52.953）──
// 自動チャプターを作り直さずに、仕切りだけを足す。AIに渡すのはブックマークの名前・補足・時刻だけ
// （動画も字幕も送らない）。AIは「何番の前に入れるか」を返すので、仕切りは必ず実在する行の頭に入る。
// 書き込みは自動チャプターと同じ _applyChapterDividers（自動の仕切りだけ置き換え・手の仕切りは残す・
// 新しい仕切りが無ければ何も触らない）。ブックマークには触らない。
function _divAiBarHTML(id, n) {
  const ok = n >= CHAP_DIV_MIN_CHAPS;
  return `<div class="vp-bm-div-ai">
    <button id="vp-divai-${id}" onclick="vpDivAuto('${id}')" ${ok ? '' : 'disabled'}>🤖 AIで仕切りを入れる</button>
    <span>${ok ? 'いまのブックマークの名前から、大きな区切りを探します。ブックマークは変えません'
               : `ブックマークが${CHAP_DIV_MIN_CHAPS}本以上あるときに使えます`}</span>
  </div>`;
}
// AIの返し（1から数えた番号）をブックマークの番号へ。範囲外・同じ番号の2本目・空の見出しは落とす
function _divFromIndexed(raw, n) {
  const used = new Set(), out = [];
  for (const s of (Array.isArray(raw) ? raw : [])) {
    const at = Math.round(Number(s?.at)) - 1;
    const label = _chapDivLabel(s?.title ?? s?.label);
    if (!Number.isFinite(at) || at < 0 || at >= n || used.has(at) || !label) continue;
    used.add(at); out.push({ at, label });
  }
  return out.sort((a, b) => a.at - b.at);
}
// preset（まとめて作る bulk.js 用・v53.184）: { silent:true } なら確かめる画面も知らせも出さず、見つかった仕切りをそのまま入れて
// { ok, n, cost, error } を返す。ボタンから（引数なし）の動きは今までと同じ。
window.vpDivAuto = async function(id, preset) {
  const silent = !!(preset && preset.silent);
  const toast = (m) => { if (!silent) window.toast?.(m); };
  const v = (window.videos || []).find(x => x.id === id);
  const bms = _getBookmarks(id).slice();
  if (!v || bms.length < CHAP_DIV_MIN_CHAPS) { toast(`ブックマークが${CHAP_DIV_MIN_CHAPS}本以上あるときに使えます`); return { ok: false, few: true }; }
  const user = window._firebaseCurrentUser?.();
  if (!user) { toast('ログインが必要です'); return { ok: false }; }
  const btn = document.getElementById('vp-divai-' + id);
  const orig = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = '⏳ 探しています…'; }
  try {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/ai-summary', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        idToken, mode: 'chapters', source: 'bmlist',
        items: bms.map(b => ({ t: Number(b.time) || 0, label: b.label || '', note: b.note || '' })),
        title: v.title || '', channel: v.ch || v.channel || '', playlist: v.pl || '',
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok || !d.summary) throw new Error((d.error || ('HTTP ' + res.status)) + (d.detail ? `（${d.detail}）` : ''));
    let parsed;
    try { parsed = JSON.parse(String(d.summary).replace(/^```[a-z]*\n?/i, '').replace(/\n?```\s*$/, '').trim()); }
    catch (e) { throw new Error('結果を読み取れませんでした。もう一度お試しください'); }
    if (d.usage) console.log('[dividers] tokens:', d.usage, '/ 概算 $', d.costUsd);
    const divs = _divFromIndexed(parsed?.sections, bms.length);
    if (btn) { btn.disabled = false; btn.textContent = orig; }
    const cost = Number(d.costUsd) || 0;
    if (!divs.length) { toast('大きな区切りは見つかりませんでした（仕切りは変えていません）'); return { ok: true, n: 0, cost }; }
    const sel = silent
      ? divs.map(x => ({ time: Number(bms[x.at]?.time) || 0, label: x.label }))
      : await _divAutoDialog(id, bms, divs, cost);
    if (!sel) return { ok: false, cost };
    const n = _applyChapterDividers(v, sel);
    if (!n) { toast('入れられる仕切りがありませんでした（同じ位置に手で入れた仕切りがあります）'); return { ok: true, n: 0, cost }; }
    window.debounceSave?.();
    _refreshBmList(id);
    toast(`📑 仕切りを${n}本入れました`);
    return { ok: true, n, cost };
  } catch (e) {
    console.warn('[dividers] 失敗:', e);
    toast('⚠️ 仕切りを探せませんでした: ' + (e?.message || e));
    return { ok: false, error: e?.message || String(e) };
  } finally {
    const b2 = document.getElementById('vp-divai-' + id);
    if (b2 && b2.textContent.startsWith('⏳')) { b2.disabled = false; b2.textContent = orig; }
  }
};
// 確かめる画面。ブックマーク一覧に仕切りを挟んで見せ、文字を直す・× で外すができる。
// resolve は [{time, label}]（入れる仕切り）／キャンセルは null
function _divAutoDialog(id, bms, divs, cost) {
  return new Promise(resolve => {
    document.getElementById('vp-divai-bg')?.remove();
    const v = (window.videos || []).find(x => x.id === id);
    const autoN = _divList(v).filter(d => _divOk(d) && d.auto).length;
    const handN = _divList(v).filter(d => _divOk(d) && !d.auto).length;
    const divAt = new Map(divs.map(d => [d.at, d.label]));
    const rows = bms.map((b, i) => (divAt.has(i) ? `
      <div class="vp-divai-row" data-at="${i}" style="display:flex;align-items:center;gap:6px;padding:10px 2px 4px;border-bottom:2px solid var(--text3,#888)">
        <div class="vp-divai-t" contenteditable="plaintext-only"
          style="flex:1;min-width:0;font-size:12.5px;font-weight:700;color:var(--text,#eee);outline:none;padding:2px 4px;border-radius:5px;border:1px dashed var(--border,#444)"></div>
        <button type="button" class="vp-divai-x" title="この仕切りを入れない"
          style="flex-shrink:0;width:22px;height:20px;padding:0;border-radius:5px;border:1px solid var(--border,#444);background:transparent;color:var(--text3,#999);cursor:pointer;font-family:inherit">×</button>
      </div>` : '') + `
      <div style="display:flex;align-items:center;gap:7px;padding:4px 2px;border-bottom:0.5px solid var(--border,#444)">
        <span style="flex-shrink:0;padding:1px 7px;border-radius:5px;border:1.5px solid var(--accent);color:var(--accent);font-size:11px;font-family:'DM Mono',monospace">${_chapFmt(b.time)}</span>
        <span style="flex:1;min-width:0;font-size:11.5px;color:var(--text,#eee);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${_vpEsc(b.label || '（ラベルなし）')}</span>
      </div>`).join('');
    const bg = document.createElement('div');
    bg.id = 'vp-divai-bg';
    bg.style.cssText = 'position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:16px';
    bg.innerHTML = `
      <div class="vp-chap-rv-card" style="background:var(--surface,#222);border:1.5px solid var(--border,#444);border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.45);
                  width:100%;max-width:520px;max-height:86vh;display:flex;flex-direction:column;overflow:hidden">
        <div style="padding:12px 14px 8px;border-bottom:0.5px solid var(--border,#444)">
          <div style="font-size:13px;font-weight:700;color:var(--text,#eee)">🤖 AIで仕切りを入れる</div>
          <div id="vp-divai-cnt" style="font-size:10.5px;color:var(--text3,#999);margin-top:3px"></div>
          <div style="font-size:10.5px;color:var(--text3,#999);margin-top:2px"><span>ブックマークは変えません。仕切りの文字は押して直せます。</span>${
            autoN ? `<span>前に自動で入れた仕切り${autoN}本は置き換えます。</span>` : ''}${
            handN ? `<span>手で入れた・直した仕切り${handN}本はそのまま残します。</span>` : ''}${cost ? `<span> · $${cost.toFixed(3)}</span>` : ''}</div>
        </div>
        <div class="vp-chap-rv-list" style="flex:1;overflow-y:auto;padding:4px 14px 8px;min-height:60px">${rows}</div>
        <div style="padding:9px 14px 12px;display:flex;gap:7px;justify-content:flex-end;border-top:0.5px solid var(--border,#444)">
          <button id="vp-divai-cancel" style="${_adjBtnStyle()};padding:6px 12px;font-size:11.5px">キャンセル</button>
          <button id="vp-divai-ok" style="${_adjBtnStyle('var(--accent)','var(--on-accent)')};padding:6px 12px;font-size:11.5px">✔ 仕切りを入れる</button>
        </div>
      </div>`;
    document.body.appendChild(bg);
    const divRows = () => Array.from(bg.querySelectorAll('.vp-divai-row'));
    const paint = () => {
      const n = divRows().length;
      bg.querySelector('#vp-divai-cnt').textContent = `大きな区切りが${n}か所見つかりました`;
      const ok = bg.querySelector('#vp-divai-ok');
      ok.textContent = `✔ 仕切りを入れる（${n}本）`; ok.disabled = !n; ok.style.opacity = n ? '1' : '.45';
    };
    divRows().forEach(r => {
      const t = r.querySelector('.vp-divai-t');
      t.textContent = divAt.get(Number(r.dataset.at)) || '';
      t.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); t.blur(); } });
      r.querySelector('.vp-divai-x').addEventListener('click', () => { r.remove(); paint(); });
    });
    paint();
    const done = val => { bg.remove(); document.removeEventListener('keydown', onKey, true); resolve(val); };
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
    document.addEventListener('keydown', onKey, true);
    bg.querySelector('#vp-divai-cancel').addEventListener('click', () => done(null));
    bg.addEventListener('mousedown', e => { if (e.target === bg) done(null); });
    bg.querySelector('#vp-divai-ok').addEventListener('click', () => {
      const out = [];
      for (const r of divRows()) {
        const label = _chapDivLabel(r.querySelector('.vp-divai-t')?.textContent);
        const b = bms[Number(r.dataset.at)];
        if (label && b && !out.some(d => d.time === b.time)) out.push({ time: Number(b.time) || 0, label });
      }
      if (out.length) done(out);
    });
  });
}

// ⠿ のドラッグ（指でもマウスでも）。落とした隙間のすぐ下のブックマークの直前へ動かす
let _divDrag = null;
window.vpDivDragStart = function(e, id, di) {
  e.preventDefault();
  const list = document.getElementById('vp-bm-list-' + id);
  const el = e.target.closest('.vp-bm-div');
  if (!list || !el) return;
  el.classList.add('dragging');
  const line = document.createElement('div');
  line.className = 'vp-bm-div-dropline';
  list.style.position = list.style.position || 'relative';
  list.appendChild(line);
  _divDrag = { id, di, list, el, line, at: null };
  document.addEventListener('pointermove', _divDragMove);
  document.addEventListener('pointerup', _divDragEnd, { once: true });
  document.addEventListener('pointercancel', _divDragEnd, { once: true });
};
function _divDragMove(e) {
  const g = _divDrag; if (!g) return;
  const lr = g.list.getBoundingClientRect();
  const rows = [...g.list.querySelectorAll('[data-bm-idx]')];
  let best = { at: rows.length, y: rows.length ? rows[rows.length - 1].getBoundingClientRect().bottom : lr.top };
  let bd = Math.abs(e.clientY - best.y);
  rows.forEach((r, i) => {
    // その行の上に仕切りや「＋」が並んでいれば、そのいちばん上を隙間とする
    let top = r.getBoundingClientRect().top, p = r.previousElementSibling;
    while (p && (p.classList.contains('vp-bm-div') || p.classList.contains('vp-bm-div-slot'))) { if (p !== g.el) top = p.getBoundingClientRect().top; p = p.previousElementSibling; }
    const dd = Math.abs(e.clientY - top);
    if (dd < bd) { bd = dd; best = { at: i, y: top }; }
  });
  g.at = best.at;
  g.line.style.top = (best.y - lr.top - 2) + 'px';
  g.line.style.display = 'block';
}
function _divDragEnd() {
  document.removeEventListener('pointermove', _divDragMove);
  document.removeEventListener('pointerup', _divDragEnd);
  document.removeEventListener('pointercancel', _divDragEnd);
  const g = _divDrag; _divDrag = null;
  if (!g) return;
  g.line.remove(); g.el.classList.remove('dragging');
  if (g.at == null) return;   // 動かさずに離しただけ
  const v = (window.videos || []).find(x => x.id === g.id);
  const d = _divList(v)[g.di]; if (!_divOk(d)) return;
  const t = _divAnchorTime(g.id, g.at);
  if (Number(d.time) === t) { _refreshBmList(g.id); return; }
  d.time = t; delete d.auto;
  _divSave(v, g.id);
}

// HTMLに埋めるときのエスケープ。ブックマークのコメントはユーザーの文章なので
// < や & がそのまま入りうる（従来は素で埋めていて表示が崩れる可能性があった）。
function _vpEsc(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;' }[c]));
}

// コメント欄の初期の高さ。長い文章が1行に押し込まれて読めなかったので、
// 中身の量からだいたいの行数を決める（入力中は oninput で伸びる）。
function _vpNoteRows(note) {
  const s = String(note || '');
  if (!s) return 2;
  const lines = s.split('\n').length + Math.floor(s.length / 30);
  return Math.min(8, Math.max(2, lines));
}

function _adjBtnStyle(bg, color) {
  bg = bg || 'var(--surface2)';
  color = color || 'var(--text2)';
  return `padding:2px 7px;border-radius:5px;border:1px solid var(--border);background:${bg};color:${color};font-size:10px;font-weight:600;cursor:pointer;font-family:inherit`;
}

// ── この動画のYouTube動画ID ──────────────────────────────────
//
// 【必ずここを通すこと】v.ytId を直接読まない。
//
// 追加のしかたによって、保存される中身が違う:
//   ・YouTube検索／プレイリスト取り込み → id と ytId の両方が入る
//   ・URLを貼って追加（CSV取り込み含む）→ id だけ。ytId は入らない
// 動画IDそのものはどちらも持っているのに、v.ytId だけを見ていたせいで、
// 貼り付けで追加した動画では AI要約・字幕生成・自動チャプターのボタンが
// まるごと消えていた（2026-09-19 発覚）。ノートや整理の機能は昔から
// v.ytId || v.id の形で代用していて、AI系の3つだけが取り残されていた。
//
// 11文字の形に合うものだけを返す。プレイリスト（yt-pl-…）や、
// Drive等のIDを誤って動画IDとして扱わないため。
const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;
function _vYtId(v) {
  if (!v || v.isPlaylist) return '';
  if (v.ytId && YT_ID_RE.test(v.ytId)) return v.ytId;
  if (String(v.pt || '') !== 'youtube') return '';
  const id = String(v.id || '').replace(/^yt-/, '');
  return YT_ID_RE.test(id) ? id : '';
}
window._wkVYtId = _vYtId;   // 他のファイルからも同じ判定を使えるように

// ── 📑 チャプター欄は廃止（2026-09-20）──────────────────────
// YouTubeに埋め込まれたチャプターを並べて「再取得」できる専用の欄があったが、
// 出てくるものは「時刻＋名前の一覧」で、すぐ下のブックマークとまったく同じ形だった。
// 同じものが同じ画面に2つ並ぶので、置き場をブックマークに一本化した。
// 取得の入口は「📑 自動チャプター」→「YouTubeのチャプターを取得」に移した
// （_ytFetchEmbeddedChapters）。確認ダイアログを通ってブックマークに入る。
//
// v.ytChapters のデータ自体は残す。ノート（notes.js）が読んでいるので、
// 表示をやめるだけで消さない。
// （AIタグ付けも読んでいたが v52.806 で廃止。Notion「タグシステム再考」項目01）

// ── ブックマークの見出しの ⚙（v53.126 → v53.127）──────────────────────
// 押すと、メモの「再生に合わせる ▾」と同じ形（.memo-fol-pop：見出し・説明つきの選択肢・2つの切り替え）のメニュー。
// 中身: 再生に合わせる（オン／オフ）・説明（隠す／全部表示／再生中だけ）・仕切り（閉じる／全部開く／再生中だけ）・メモを表示（試作の端末だけ）・✎ 仕切りを編集。
// どれも今までのボタンと同じ関数を呼ぶだけ。メニューの開閉は画面の中だけ。
// 何かが「今の表示を変えている」とき（再生に合わせる・再生中だけ・メモを表示）は ⚙ に印（.act）。
function _bmToolsActive(id) { return _bmFollowOn() || _bmAuto('note') || _bmAuto('div') || !!window.wkBmMirror?.on?.(); }
function _bmToolsSync(id) {
  const g = document.getElementById('vp-bm-gear-' + id); if (g) g.classList.toggle('act', _bmToolsActive(id));
  const e = document.getElementById('vp-bm-divedit-' + id);
  if (e) { e.style.display = _divEditing(id) ? 'inline-flex' : 'none'; e.innerHTML = _divBtnHTML(id); }
  _bmToolsDraw();
}
let _bmPop = null;   // { id, el, btn }
function _bmToolsClose() { if (_bmPop) { _bmPop.el.remove(); document.removeEventListener('pointerdown', _bmPop.off, true); _bmPop = null; } }
function _bmNoteMode(id) { return _bmAuto('note') ? 'now' : _bmNoteAllState(id).allOpen ? 'all' : 'hide'; }
function _divMode(id) { return _bmAuto('div') ? 'now' : _divFoldState(id).allOpen ? 'all' : 'hide'; }
window.vpBmNoteSet = function(id, m) {
  const set = _bmNoteOpenSet(id);
  _bmAutoSet('note', m === 'now'); set.clear();
  if (m === 'all') _getBookmarks(id).forEach((b, i) => { if (_bmHasDesc(id, b, i)) set.add(_bmNoteKey(b)); });
  if (m === 'now') _bmNowSync(true);
  _refreshBmList(id);
};
window.vpDivFoldSet = function(id, m) {
  const set = _divOpenSet(id);
  _bmAutoSet('div', m === 'now'); set.clear();
  if (m === 'all') _divSorted(id).forEach(x => set.add(_divKey(x.d)));
  if (m === 'now') _bmNowSync(true);
  _refreshBmList(id);
};
function _bmToolsDraw() {
  if (!_bmPop) return;
  const { id, el } = _bmPop;
  const bms = _getBookmarks(id);
  const opt = (k, v, cur, t, d, dis) => `<button data-k="${k}" data-v="${v}" class="${cur === v ? 'on' : ''}"${dis ? ' disabled' : ''}>${t}${d ? `<small>${d}</small>` : ''}</button>`;
  const fol = _bmFollowOn() ? 'on' : 'off';
  const nm = _bmNoteMode(id), dm = _divMode(id);
  const hasNote = _bmNoteAllState(id).any, hasDiv = _divSorted(id).length > 0 && !_divEditing(id);
  const mir = window.wkBmMirror;
  let h = `<div class="mfp-q">再生に合わせる</div><div class="mfp-seg">`
    + opt('fol', 'on', fol, 'オン') + opt('fol', 'off', fol, 'オフ')
    + `</div><div class="mfp-n">再生中のブックマークが見えるように一覧を動かす</div>`;
  if (hasNote) h += `<div class="mfp-q">説明</div><div class="mfp-list">`
    + opt('note', 'hide', nm, '隠す', '説明は閉じておく。題名を押すとその1つだけ開く')
    + opt('note', 'all', nm, '全部表示', '説明のあるブックマークを全部開く')
    + opt('note', 'now', nm, '再生中だけ', '再生中のブックマークの説明だけ開き、次へ移ったら閉じる')
    + `</div>`;
  if (hasDiv) h += `<div class="mfp-q">仕切り</div><div class="mfp-list">`
    + opt('div', 'hide', dm, '閉じる', '仕切りは閉じておく。仕切りを押すとその区切りだけ開く')
    + opt('div', 'all', dm, '全部開く', 'どの区切りも開いて、ブックマークを全部出す')
    + opt('div', 'now', dm, '再生中だけ', '再生中の区切りだけ開き、次へ移ったら閉じる')
    + `</div>`;
  if (mir?.trial) {
    const any = !!mir.btnHTML(id, bms) && !/disabled/.test(mir.btnHTML(id, bms));
    const mo = mir.on() ? 'on' : 'off';
    h += `<div class="mfp-q">メモを表示（試作）</div><div class="mfp-seg">` + opt('mir', 'on', mo, 'オン', '', !any) + opt('mir', 'off', mo, 'オフ', '', !any) + `</div>`
      + `<div class="mfp-n">${any ? 'ブックマークの説明に、メモの同じ時刻の内容を出す（メモは書き換えません）' : 'メモに、時刻（▶時刻・写真）の付いた行がありません'}</div>`;
  }
  if (bms.length || _divSorted(id).length) h += `<div class="mfp-q">仕切りの編集</div><div class="mfp-list"><button class="vp-bm-pop-edit" data-k="edit">✎ 仕切りを編集<small>ブックマークをまとめる見出し（仕切り）を足す・名前を変える・並べ替える・消す</small></button></div>`;
  el.innerHTML = h;
}
// ボタンの下に出す小さなメニューの置き場所（⚙・▾ 表示・▾ 閲覧 で共通）。下に入りきらなければボタンの上へ（v53.349:
// ブックマークやメモが左下に出るようになり、下へ入らないメニューがボタンにかぶさっていた）。上下とも足りなければ広い方で中をスクロール
window.wkPopPlace = function (el, btn) {
  const k = window.wkZoomK?.() || 1, r = btn.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;   // 表示の大きさで割り戻す（v53.034）
  const vw = window.innerWidth / k, vh = window.innerHeight / k;
  const below = vh - r.bottom / k - 12, above = r.top / k - 12;
  const up = h > below && above > below;
  const room = Math.max(40, up ? above : below);
  el.style.left = Math.max(8, Math.min(r.right / k - w, vw - w - 8)) + 'px';
  el.style.top = (up ? Math.max(8, r.top / k - 4 - Math.min(h, room)) : r.bottom / k + 4) + 'px';
  el.style.maxHeight = room + 'px'; el.style.overflowY = 'auto';
};
window.vpBmToolsToggle = function(id, btn) {
  if (_bmPop && _bmPop.id === id) { _bmToolsClose(); return; }
  _bmToolsClose();
  btn = btn || document.getElementById('vp-bm-gear-' + id); if (!btn) return;
  const el = document.createElement('div');
  el.id = 'vp-bm-tools-pop'; el.className = 'memo-fol-pop vp-bm-tools-pop';
  _bmPop = { id, el, btn };
  _bmToolsDraw();
  document.body.appendChild(el);
  window.wkPopPlace(el, btn);
  el.addEventListener('click', e => {
    const b = e.target.closest('button[data-k]'); if (!b || b.disabled) return;
    e.stopPropagation();
    const { k: key, v } = b.dataset;
    if (key === 'fol') { if ((v === 'on') !== _bmFollowOn()) window.vpBmFollowToggle(); }
    else if (key === 'note') window.vpBmNoteSet(id, v);
    else if (key === 'div') window.vpDivFoldSet(id, v);
    else if (key === 'mir') { if ((v === 'on') !== !!window.wkBmMirror?.on()) window.wkBmMirror.toggle(id); }
    else if (key === 'edit') { _bmToolsClose(); window.vpDivEditToggle(id); return; }
    _bmToolsSync(id);
  });
  _bmPop.off = e => { if (!e.target.closest('#vp-bm-tools-pop') && !e.target.closest('.vp-bm-gear')) _bmToolsClose(); };
  setTimeout(() => _bmPop && document.addEventListener('pointerdown', _bmPop.off, true), 0);
};
function _bookmarkSectionHTML(id) {
  // YouTube動画は、パネルを開いた時点でYouTubeのチャプターの有無を調べる（v52.932。オーナー「開いた瞬間に判断するべき」）。
  // 結果は ⚙ の引き出しの AI（自動チャプター）に文で出る。押す前に分かる・押したときは待たずに出る
  const _cv = (window.videos||[]).find(v => v.id === id);
  const _ytid = _vYtId(_cv);
  const _peek = _ytid ? _ytChapCache.get(_ytid) : undefined;
  if (_ytid && _peek === undefined) setTimeout(() => _ytChapPrecheck(id), 0);
  // 「LOOP ここから」「AI」「＋ 現在位置でブックマーク」は v53.118 で ⚙ の引き出しへ（オーナー決定 mock-vp-drawer.html）
  return `
    <div class="vp-row" id="vp-bm-section-${id}">
      <div class="vp-sec-hd" style="display:flex;align-items:center;gap:5px;width:100%;margin-bottom:4px">
        ${_foldBtn('bm')}<span class="vp-lbl vp-fold-hit" style="margin-bottom:0" onclick="wkVpFold('bm')">🔖 ブックマーク</span><span class="vp-fold-sum vp-fold-hit" id="vp-fold-sum-bm-${id}" onclick="wkVpFold('bm')"></span>
        ${''/* 見出しのボタンは ⚙ 1つ（v53.126）。押すとメモの「再生に合わせる ▾」と同じ形のメニュー（v53.127・オーナー「こういう感じのわかりやすい見方にすればいいじゃん」） */}
        <span id="vp-bm-divedit-${id}" style="margin-left:auto;display:${_divEditing(id) ? 'inline-flex' : 'none'}">${_divBtnHTML(id)}</span>
        <button id="vp-bm-gear-${id}" class="vp-bm-gear${_bmToolsActive(id) ? ' act' : ''}" onclick="vpBmToolsToggle('${id}', this)" title="ブックマークの表示（再生に合わせる・説明・仕切り）">⚙</button>
      </div>
      <div class="vp-bm-body" style="width:100%">
        <div id="vp-bm-list-${id}">${_bookmarkListHTML(id)}</div>
      </div>
      ${''/* ループの欄はブックマークの下（v53.152・オーナー「ループはブックマークの下に配置」） */}
      <div id="vp-loops-${id}" style="width:100%">${window.wkLoopsBoxHTML?.(id) || ''}</div>
      <div id="vp-murs-${id}" style="width:100%">${window.wkMurmursBoxHTML?.(id) || ''}</div>
    </div>`;
}

// ブックマークのラベルをインライン編集
export function vpEditBm(id, idx) {
  const v = (window.videos||[]).find(v => v.id === id);
  if (!v || !v.bookmarks || !v.bookmarks[idx]) return;
  const bm = v.bookmarks[idx];
  const dispEl = document.getElementById(`vp-bm-label-disp-${id}-${idx}`);
  if (!dispEl) return;
  const inp = document.createElement('input');
  inp.value = bm.label || '';
  inp.style.cssText = 'flex:1;font-size:11px;padding:2px 6px;border:1.5px solid var(--accent);border-radius:5px;background:var(--surface);color:var(--text);font-family:inherit;min-width:0;width:100%';
  inp.placeholder = 'ラベルを入力...';
  dispEl.replaceWith(inp);
  inp.focus({ preventScroll: true }); inp.select();
  const commit = () => {
    bm.label = inp.value.trim();
    window.debounceSave?.();
    _refreshBmList(id);
  };
  inp.addEventListener('blur', commit);
  inp.addEventListener('keydown', e => {
    if (e.key === 'Enter') inp.blur();
    if (e.key === 'Escape') { inp.removeEventListener('blur', commit); _refreshBmList(id); }
  });
}

export function vpSaveBmLabel(id, idx) {
  const v = (window.videos||[]).find(v => v.id === id);
  if (!v || !v.bookmarks || !v.bookmarks[idx]) return;
  const inp = document.getElementById(`vp-bm-label-edit-${id}-${idx}`);
  if (inp) v.bookmarks[idx].label = inp.value.trim();
  window.debounceSave?.();
  _refreshBmList(id);
}

// 時間編集パネルの開閉
export function vpTogBmTimeEditor(id, idx) {
  const el = document.getElementById(`vp-bm-time-editor-${id}-${idx}`);
  if (!el) return;
  el.style.display = el.style.display === 'none' ? 'block' : 'none';
}

// ── ブックマーク時間編集（新仕様）──

// パース補助: "m:ss" or "ss" → 秒数
function _parseBmTime(val) {
  val = String(val ?? '').trim();
  if (!val) return null;
  if (val.includes(':')) {
    // 1:15:30（時:分:秒）と 12:34（分:秒）の両方を受ける
    const parts = val.split(':').map(x => parseInt(x, 10));
    if (parts.some(x => isNaN(x) || x < 0)) return null;
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    return null;
  }
  const n = parseInt(val, 10);
  return isNaN(n) || n < 0 ? null : n;
}

// アクティブフィールド管理（start / end）
const _bmActiveField = {};
export function vpSetActiveBmField(id, idx, field) {
  _bmActiveField[`${id}-${idx}`] = field;
}

// ±秒で指定フィールドを調整
export function vpAdjustBmField(id, idx, field, delta) {
  const v = (window.videos||[]).find(v => v.id === id);
  if (!v || !v.bookmarks || !v.bookmarks[idx]) return;
  const bm = v.bookmarks[idx];
  if (field === 'start') {
    bm.time = Math.max(0, bm.time + delta);
  } else {
    const base = bm.endTime != null ? bm.endTime : bm.time;
    bm.endTime = Math.max(0, base + delta);
  }
  _refreshBmList(id);
  window.debounceSave?.();
}

// 後方互換: 旧vpAdjustBmTime は start フィールドを操作
export function vpAdjustBmTime(id, idx, delta) {
  vpAdjustBmField(id, idx, 'start', delta);
}

// 現在地を指定フィールドにセット
export function vpSetBmFieldToCurrent(id, idx, field) {
  const v = (window.videos||[]).find(v => v.id === id);
  if (!v || !v.bookmarks || !v.bookmarks[idx]) return;
  const cur = _getCurrentTime();
  if (cur == null) { window.toast?.('動画を再生中に操作してください'); return; }
  if (field === 'start') {
    v.bookmarks[idx].time = cur;
    v.bookmarks.sort((a, b) => a.time - b.time);
  } else {
    v.bookmarks[idx].endTime = cur;
  }
  window.debounceSave?.();
  _refreshBmList(id);
  window.toast?.(`🔖 ${field === 'start' ? '開始' : '終了'}を ${_formatTime(cur)} に更新しました`);
}

// 後方互換
export function vpSetBmTimeToCurrent(id, idx) {
  vpSetBmFieldToCurrent(id, idx, 'start');
}

// 直接入力で指定フィールドを確定
export function vpSetBmTimeFromInput(id, idx, field) {
  field = field || 'start';
  const v = (window.videos||[]).find(v => v.id === id);
  if (!v || !v.bookmarks || !v.bookmarks[idx]) return;
  const inpId = field === 'start'
    ? `vp-bm-time-inp-${id}-${idx}`
    : `vp-bm-end-inp-${id}-${idx}`;
  const inp = document.getElementById(inpId);
  if (!inp) return;
  if (field === 'end' && inp.value.trim() === '') {
    // 空なら終了時間を削除
    delete v.bookmarks[idx].endTime;
    window.debounceSave?.();
    _refreshBmList(id);
    window.toast?.('終了時間を削除しました');
    return;
  }
  const sec = _parseBmTime(inp.value);
  if (sec == null || sec < 0) { window.toast?.('正しい時間を入力してください（例: 1:30 または 90）'); return; }
  if (field === 'start') {
    v.bookmarks[idx].time = sec;
    v.bookmarks.sort((a, b) => a.time - b.time);
  } else {
    v.bookmarks[idx].endTime = sec;
  }
  window.debounceSave?.();
  _refreshBmList(id);
  window.toast?.(`🔖 ${field === 'start' ? '開始' : '終了'}を ${_formatTime(sec)} に設定しました`);
}

// 開始時間 + delta秒 を終了時間にセット
export function vpSetBmEndFromStart(id, idx, delta) {
  const v = (window.videos||[]).find(v => v.id === id);
  if (!v || !v.bookmarks || !v.bookmarks[idx]) return;
  v.bookmarks[idx].endTime = v.bookmarks[idx].time + delta;
  window.debounceSave?.();
  _refreshBmList(id);
  window.toast?.(`終了を ${_formatTime(v.bookmarks[idx].endTime)} にセットしました`);
}

// 終了時間を削除（通常BMに戻す）
export function vpClearBmEnd(id, idx) {
  const v = (window.videos||[]).find(v => v.id === id);
  if (!v || !v.bookmarks || !v.bookmarks[idx]) return;
  delete v.bookmarks[idx].endTime;
  window.debounceSave?.();
  _refreshBmList(id);
  window.toast?.('終了時間を削除しました');
}

export function vpAddBm(id) {
  const v = (window.videos||[]).find(v => v.id === id);
  if (!v) return;
  const time = _getCurrentTime();
  if (time == null) { window.toast?.('動画を再生中にブックマークしてください'); return; }
  if (!v.bookmarks) v.bookmarks = [];
  v.bookmarks.push({ time, label: '', note: '' });
  v.bookmarks.sort((a, b) => a.time - b.time);
  window._vpBmMenu = null;   // 並びが変わるので ⋯ は閉じる
  _refreshBmList(id);
  window.debounceSave?.();
  window.toast?.('🔖 ' + _formatTime(time) + ' を記録しました');
}

export function vpAddAbBm(id) {
  const v = (window.videos||[]).find(v => v.id === id);
  if (!v) return;
  if (_ab.a == null || _ab.b == null) { window.toast?.('A点・B点をセットしてください'); return; }
  if (!v.bookmarks) v.bookmarks = [];
  v.bookmarks.push({ time: _ab.a, endTime: _ab.b, label: '', note: '' });
  v.bookmarks.sort((a, b) => a.time - b.time);
  _refreshBmList(id);
  window.debounceSave?.();
  window.toast?.('🔖 ' + _formatTime(_ab.a) + ' → ' + _formatTime(_ab.b) + ' を記録しました');
}

export function vpDeleteBm(id, idx) {
  const v = (window.videos||[]).find(v => v.id === id);
  if (!v || !v.bookmarks) return;
  v.bookmarks.splice(idx, 1);
  window._vpBmMenu = null;
  _refreshBmList(id);
  window.debounceSave?.();
}

export function vpSeekBm(id, time) {
  _seekTo(time);
}

// ブックマークの時間をAB再生のA点またはB点にセット
export function vpAbSetFromBm(time, point) {
  _ab[point] = time;
  _abRefresh();
  window.toast?.(`${point.toUpperCase()}点を ${_formatTime(time)} にセットしました`);
}

window._vpRefreshBmList = id => _refreshBmList(id);   // 試作のミラー（js/vp-bm-mirror.js）が、メモが変わったとき・オンオフのときに呼ぶ
function _refreshBmList(id, flashIdx) {
  if (!window._srVpOpen) window.wkMemoSumRepaint?.();   // メモの要約の仕切りの帯も今の仕切りで描き直す（v53.002・見た目だけ）
  // Search VP が開いている場合はそのコンテナ内を優先検索
  let el = null;
  if (window._srVpOpen) {
    const srScroll = document.getElementById('yt-sr-vp-scroll');
    if (srScroll) el = srScroll.querySelector('#vp-bm-list-' + id);
  }
  if (!el) el = document.getElementById('vp-bm-list-' + id);
  if (el) {
    // スクロール位置を保持（innerHTML置換でジャンプしないように）
    const _scrollWrap = el.closest('#vp-tab-left') || document.getElementById('vpanel-edit-wrap');
    const _savedScroll = _scrollWrap ? _scrollWrap.scrollTop : 0;
    // 足したばかりのブックマークが閉じた区切りに隠れないよう、その区切りを開く
    if (flashIdx != null) { const b = _getBookmarks(id)[flashIdx]; if (b) _divOpenFor(id, b.time); }
    el.innerHTML = _bookmarkListHTML(id);
    _bmNoteAllSync(id);
    window.wkBmMirror?.sync(id, _getBookmarks(id));
    _divBtnSync(id);
    _divFoldBtnSync(id);
    _bmToolsSync(id);
    _bmNowSync(true);
    if (_scrollWrap && flashIdx == null) _scrollWrap.scrollTop = _savedScroll;
    // スライダーのmax値（長さが分かったら反映。分からなければ描画時の余裕値のまま）
    const dur = _getDurationSec(id);
    if (dur > 0) {
      el.querySelectorAll('.vp-bm-sl').forEach(sl => {
        sl.max = Math.max(dur, parseInt(sl.value, 10) || 0);
      });
      el.querySelectorAll('[id^="vp-bm-sl-dur-"]').forEach(d => { d.textContent = _formatTime(dur); });
    }
    // スライダーのイベントをバインド
    el.querySelectorAll('.vp-bm-sl').forEach(sl => {
      sl.addEventListener('input', _onBmSliderInput);
      sl.addEventListener('change', _onBmSliderInput);
    });
    // フラッシュアニメーション（新規追加・保存後）
    if (flashIdx != null) {
      const items = el.querySelectorAll('[data-bm-idx]');
      const target = el.querySelector(`[data-bm-idx="${flashIdx}"]`);
      if (target) {
        target.style.transition = 'none';
        target.style.outline = '3px solid var(--accent,#c8831a)';
        target.style.outlineOffset = '2px';
        target.style.boxShadow = '0 0 0 6px rgba(200,131,26,0.35)';
        target.style.borderRadius = '6px';
        setTimeout(() => {
          target.style.transition = 'outline 1.2s, box-shadow 1.2s';
          target.style.outline = '3px solid transparent';
          target.style.boxShadow = 'none';
        }, 400);
        // スクロールして見えるように
        setTimeout(() => target.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 30);
      }
    }
  }
}

function _onBmSliderInput(e) {
  const sl = e.target;
  const vid = sl.dataset.vid, idx = parseInt(sl.dataset.idx), field = sl.dataset.field;
  const val = parseInt(sl.value);
  const v = (window.videos||[]).find(v => v.id === vid);
  if (!v || !v.bookmarks || !v.bookmarks[idx]) return;
  // 初回操作前にスナップショットを保存（なければ）
  const snapKey = vid + '-' + idx;
  if (!window._vpBmSnapshot) window._vpBmSnapshot = {};
  if (!window._vpBmSnapshot[snapKey]) {
    window._vpBmSnapshot[snapKey] = JSON.parse(JSON.stringify(v.bookmarks[idx]));
  }
  if (field === 'start') v.bookmarks[idx].time = val;
  else v.bookmarks[idx].endTime = val;
  // 新タブUI: スライダーの近くにある大きな時間表示を更新
  // data-bm-idx行の中のDM Mono 20px要素を探す
  const row = sl.closest('[data-bm-idx]');
  if (row) {
    // 時間の入力欄（直接入力もできる表示）
    const timeIn = row.querySelector('.vp-time-in');
    if (timeIn) timeIn.value = _formatTime(val);
    // 旧UI対応（念のため）
    const oldDisp = document.getElementById(`vp-tf-disp-${field}-${vid}-${idx}`);
    if (oldDisp) oldDisp.textContent = _formatTime(val);
    // ブックマーク行の時間バッジも更新
    const timeBadge = row.querySelector('button[style*="DM Mono"], button[style*="font-family"]');
    if (timeBadge) {
      const bm = v.bookmarks[idx];
      const hasEnd = bm.endTime != null;
      const tl = hasEnd ? `${_formatTime(bm.time)} → ${_formatTime(bm.endTime)}` : _formatTime(bm.time);
      timeBadge.textContent = tl;
    }
  }
}

// BMタイムスタンプタップの挙動
export function vpBmTimeClick(id, idx, startTime, endTime) {
  if (endTime != null) {
    // AB BM → A/B同時セット＋ループ開始
    _ab.a = startTime; _ab.b = endTime;
    _ab.loop = false;
    clearInterval(_ab.timer); _ab.timer = null;
    window._vpLoopVisible = true; // ループ起動に伴いループ再生UIを表示
    vpAbToggleLoop();
  } else {
    // 通常BM → ABリセット＋再生
    _ab.a = null; _ab.b = null; _ab.loop = false; _ab.setMode = null;
    clearInterval(_ab.timer); _ab.timer = null;
    _abCloseQuickPanel();
    _seekTo(startTime);
    _abRefresh(id);
  }
}

// 編集パネルのトグル
export function vpBmToggleEdit(id, idx) {
  window._vpBmMenu = null;   // ⋯ は閉じる
  if (!window._vpBmExpanded) window._vpBmExpanded = {};
  const vid = id;
  if (window._vpBmExpanded[vid] === idx) {
    delete window._vpBmExpanded[vid];
  } else {
    window._vpBmExpanded[vid] = idx;
    // 編集開始時にスナップショットを保存
    const v = (window.videos||[]).find(v => v.id === id);
    if (v && v.bookmarks && v.bookmarks[idx]) {
      if (!window._vpBmSnapshot) window._vpBmSnapshot = {};
      window._vpBmSnapshot[id+'-'+idx] = JSON.parse(JSON.stringify(v.bookmarks[idx]));
    }
  }
  _refreshBmList(id);
}

// フィールドアクティブ化（アコーディオン切り替え）
export function vpBmActivateField(id, idx, field) {
  if (!window._vpBmActiveField) window._vpBmActiveField = {};
  const key = id + '-' + idx;
  // 同じフィールドをタップしたらトグル（閉じる）→ 開始に戻す
  if (window._vpBmActiveField[key] === field) {
    window._vpBmActiveField[key] = field === 'start' ? 'end' : 'start';
  } else {
    window._vpBmActiveField[key] = field;
  }
  _refreshBmList(id);
}

// 保存
export function vpBmSave(id, idx) {
  const v = (window.videos||[]).find(v => v.id === id);
  if (!v || !v.bookmarks || !v.bookmarks[idx]) return;
  const lbl = document.getElementById(`vp-bm-lbl-${id}-${idx}`);
  const nte = document.getElementById(`vp-bm-note-${id}-${idx}`);
  if (lbl) v.bookmarks[idx].label = lbl.value.trim();
  if (nte) v.bookmarks[idx].note  = nte.value.trim();
  v.bookmarks.sort((a, b) => a.time - b.time);
  // 保存後のインデックス（ソート後の位置）を特定
  const savedTime = v.bookmarks[idx]?.time;
  const newIdx = savedTime != null ? v.bookmarks.findIndex(b => b.time === savedTime) : idx;
  if (!window._vpBmExpanded) window._vpBmExpanded = {};
  delete window._vpBmExpanded[id];
  if (window._vpBmSnapshot) delete window._vpBmSnapshot[id+'-'+idx];
  window.debounceSave?.();
  _refreshBmList(id, newIdx);
  window.toast?.('🔖 保存しました');
}

// 閉じる（変更を破棄）
export function vpBmClose(id, idx) {
  if (!window._vpBmExpanded) window._vpBmExpanded = {};
  delete window._vpBmExpanded[id];
  if (window._vpBmActiveField) delete window._vpBmActiveField[id+'-'+idx];
  if (window._vpBmSnapshot) delete window._vpBmSnapshot[id+'-'+idx];
  _refreshBmList(id);
}

// リセット（スナップショットから元の値に戻す）
export function vpBmReset(id, idx) {
  const v = (window.videos||[]).find(v => v.id === id);
  if (!v || !v.bookmarks || !v.bookmarks[idx]) return;
  const snap = window._vpBmSnapshot?.[id+'-'+idx];
  if (snap) {
    v.bookmarks[idx] = JSON.parse(JSON.stringify(snap));
  }
  _refreshBmList(id);
}

// ── VPanel オープン/クローズ（モバイル用） ──
export function vpNav(dir) {
  const cur = window.openVPanelId;
  if (!cur) return;
  // Picks（ループと★の一覧）から開いたときは、その一覧の前後の1件へ（drills.js が置く。閉じたら外す）
  try { if (window._vpNavHook && window._vpNavHook(dir)) return; } catch (e) {}
  const list = _vpOrderList();
  const idx = list.findIndex(v => v.id === cur);
  if (idx < 0) return;
  const next = list[(idx + dir + list.length) % list.length];
  if (next) openVPanel(next.id);
}

// カードのプレビューで見ていた位置から開く（v52.905・オーナー決定 H3）。1回だけ効く。
// 続きから再生（phGetResume）と同じ道で始めるので、YouTube の start・Drive の #t=・Vimeo の setCurrentTime がそのまま効く。
// 再生位置の記録（playhead）には書かない（開いた後はふだんどおり記録される）。
let _vpStartOnce = null;   // { id, t }
function _vpTakeStartOnce(id) {
  const o = _vpStartOnce;
  return (o && o.id === id) ? o.t : 0;
}
let _vpStartFresh = false;
// 動画パネルから Journal に書く（v53.025・オーナー「その動画のリンクを入れよう。作成を押した瞬間の秒数」）。
// 押した瞬間の動画と再生位置を Journal の書く画面に渡すだけ（動画のデータには書かない）。位置が分からなければ動画だけ
window.vpJournalHere = function(id) {
  const v = (window.videos || []).find(x => x.id === id);
  let t = null;
  try { const s = _getCurrentTime(); if (Number.isFinite(s) && s >= 0) t = Math.floor(s); } catch (e) {}
  window.openMurmurComposer?.(null, v ? { ref: { vid: id, t, title: v.title || '' } } : undefined);
};
window.vpOpenAt = function(id, t) {
  _vpStartOnce = (t >= 1) ? { id, t: Math.floor(t) } : null;
  _vpStartFresh = true;
  openVPanel(id);
  // Drive は認証の後で再生を作るので、そのとき（_createGDriveVideoEl）に使って消す。ほかはここで消す
  if (!(window.videos || []).find(v => v.id === id && v.pt === 'gdrive')) _vpStartOnce = null;
};
export function openVPanel(id) {
  _vpNoteFocus(false);
  // ふだんの開き方（サムネを押す等）では、前のプレビューの位置を持ち越さない
  if (!_vpStartFresh) _vpStartOnce = null;
  _vpStartFresh = false;
  // 直前まで見ていた動画の再生位置を確定させてから切り替える（プレイヤーを壊す前に）
  _recordPlayhead(true);
  _phCurrentId = null;   // 片付け中のpause等でIDを取り違えないよう、いったん外す
  const menu = document.getElementById('org-col-menu');
  if (menu) menu.remove();
  // Notesタブで再生中のインライン動画があれば一時停止
  window._notesPauseAllInlineVideos?.();
  window.wkCardPreviewStop?.();   // カードのプレビューは閉じる（2本同時に流さない）
  // 前の動画で開いていた字幕の見た目・⚙メニューは持ち越さない
  window.wkSubOptsClose?.();
  window.wkVpDrawerClose?.(); document.getElementById('vp-more-menu')?.remove();
  const v = (window.videos||[]).find(v => v.id === id);
  if (!v) return;
  window.wkVpTabs?.reset();   // タブで移した欄を元の場所へ戻してから作り直す（v53.349）
  // カード要素がなければ（Organizeタブ等）ビデオオブジェクトから算出
  const card = document.getElementById('card-' + id);
  let emb, ext, plat;
  if (card) {
    emb  = card.dataset.emb;
    ext  = card.dataset.ext;
    plat = card.dataset.plat;
  } else {
    const isYT = v.pt === 'youtube';
    const isGD = v.pt === 'gdrive';
    const isX  = v.pt === 'x';
    const ytId = _vYtId(v) || (isYT ? v.id : '');
    const gdId = isGD ? (v.id || '').replace('gd-', '') : '';
    const vmId = (!isYT && !isGD && !isX) ? (v.id || '').replace('yt-', '') : '';
    const xId  = isX ? (v.xTweetId || (v.id || '').replace('x-', '')) : '';
    plat = isYT ? 'yt' : isGD ? 'gd' : isX ? 'x' : 'vm';
    emb  = isYT ? `https://www.youtube.com/embed/${ytId}?autoplay=1&rel=0`
         : isGD ? `https://drive.google.com/file/d/${gdId}/preview`
         : isX  ? `https://platform.twitter.com/embed/Tweet.html?id=${xId}&lang=ja&theme=light&dnt=true&frame=false&hideCard=false&hideThread=false`
         : `https://player.vimeo.com/video/${vmId}?${v.vmHash ? `h=${v.vmHash}&` : ''}autoplay=1`;
    ext  = isYT ? `https://www.youtube.com/watch?v=${ytId}`
         : isGD ? `https://drive.google.com/file/d/${gdId}/view`
         : isX  ? `https://x.com/${v.xUser || 'i'}/status/${xId}`
         : `https://vimeo.com/${vmId}${v.vmHash ? '/' + v.vmHash : ''}`;
  }

  // Androidバックボタン対応: パネルを開いた時にhistory entryを追加
  // 既にVPanelが開いている（J/Kで切替）場合はreplaceStateで上書き
  if (window.openVPanelId && history.state?.vpanel) {
    history.replaceState({ vpanel: id }, '');
  } else {
    history.pushState({ vpanel: id }, '');
  }
  if (_memoEditId && _memoEditId !== id) _memoEditId = null;   // ほかの動画を開いたら閲覧モードから（v53.273）
  window.openVPanelId = id;
  // 続きから再生する位置（0 なら最初から）。設定OFF・冒頭すぎ・見終わりでは 0 になる。
  // 記録後に動画が差し替わって短くなっている場合に備え、既知の長さでクランプする
  // （長さを超えた位置を YouTube の start に渡すと再生が始まらないため）。
  const _pvAt  = _vpTakeStartOnce(id);   // プレビューで見ていた位置（あればこちらが先）
  const _phRaw = _pvAt || window.phGetResume?.(id) || 0;
  const _phDur = Number(v.duration) || 0;
  const resumeAt = (_phRaw > 0 && (!_phDur || _phRaw <= _phDur - 10)) ? _phRaw : 0;
  console.log('[playhead] 開く:', id, '記録=' + _phRaw + '秒', '長さ=' + _phDur + '秒', '→',
              resumeAt > 0 ? resumeAt + '秒から再開' : '最初から');
  v.lastPlayed = Date.now();
  v.playCount = (v.playCount || 0) + 1;
  window._playLogAdd?.(id);   // 見た日の記録（v53.328・Dashboard の試験版・オーナーだけ・別の文書に足すだけ）
  window.debounceSave?.();
  const panel    = document.getElementById('vpanel');
  const editArea = document.getElementById('vpanel-edit-area');

  const autoplayEl = document.getElementById('setting-autoplay');
  const autoplay   = autoplayEl ? autoplayEl.checked : true;

  // 再生速度を保存（次の動画に引き継ぐ）
  if (_ytPlayer && _ytPlayerReady)  { try { const r = _ytPlayer.getPlaybackRate(); if (isFinite(r) && r > 0) _vpPlaybackRate = r; } catch(e) {} }
  else if (_gdVideoEl)               { _vpPlaybackRate = _gdVideoEl.playbackRate || 1; }
  // Vimeo は playbackratechange イベントで _vpPlaybackRate をキャッシュ済み

  // YT→YT 遷移かどうか（プレイヤー再利用で autoplay を確実にするため）
  const isYTtoYT = plat === 'yt' && _vpCurrentPlat === 'yt' && _ytPlayer && _ytPlayerReady;
  _vpCurrentPlat = plat;

  // GDriveリセット — pause・タイマー・clickハンドラをすべて解除してから参照を切る
  if (_gdVideoEl) { try { _gdVideoEl.pause(); } catch(e) {} }
  clearTimeout(_gdPauseTimer); _gdPauseTimer = null;
  clearTimeout(_gdSeekTimer); _gdSeekTimer = null; _gdIntendedTime = null;
  clearTimeout(_gdStallTimer); _gdStallTimer = null;
  const _gdResetContainer = _gdContainer || document.getElementById('vpanel-iframe-container');
  if (_gdContainerClick && _gdResetContainer) { _gdResetContainer.removeEventListener('click', _gdContainerClick); }
  _gdContainerClick = null;
  _ytSubDetach();          // YouTube字幕のオーバーレイと描画ループも止める
  _gdResetContainer?.querySelector('#vp-sub-ui')?.remove();
  _gdResetContainer?.querySelector('#vp-sub-overlay')?.remove();
  _gdSubRevoke();
  _gdVideoEl = null; _gdFileId = null; _gdContainer = null;
  const iframeContainer = document.getElementById('vpanel-iframe-container');
  // YT→YT の場合はプレイヤーを破棄しない（再利用して autoplay を保持する）
  if (iframeContainer && !isYTtoYT) {
    iframeContainer.innerHTML = '<div id="vpanel-yt-player"></div>';
  }

  // タイトル+時間表示+☰リストボタンを左カラム（動画の下）に表示
  const titleEl = document.getElementById('vpanel-title-area');
  if (titleEl) {
    const chName = v.channel || v.ch || '';
    const navBtn = "flex-shrink:0;width:26px;height:26px;border-radius:6px;border:1.5px solid var(--border);background:var(--surface2);color:var(--text2);font-size:12px;font-weight:700;cursor:pointer;display:flex;align-items:center;justify-content:center;line-height:1";
    const iconBtn = "flex-shrink:0;width:26px;height:26px;border-radius:6px;border:1.5px solid;cursor:pointer;display:flex;align-items:center;justify-content:center;line-height:1;transition:background .15s,border-color .15s,color .15s;position:relative";
    const mirrorActive = window._vpMirrored;
    const mirrorBtn = `flex-shrink:0;width:30px;height:26px;border-radius:6px;border:1.5px solid ${mirrorActive ? 'var(--accent)' : 'var(--border)'};background:${mirrorActive ? 'rgba(229,196,122,.15)' : 'var(--surface2)'};color:${mirrorActive ? 'var(--accent)' : 'var(--text2)'};font-size:9px;font-weight:700;cursor:pointer;display:flex;align-items:center;justify-content:center;line-height:1;font-family:Georgia,serif;letter-spacing:-1px`;
    const repeatStyle = _repeatBtnStyle();
    const shuffleStyle = _shuffleBtnStyle();
    const ctrlSep = '<div style="width:1px;background:var(--border);align-self:stretch;flex-shrink:0;margin:3px 0"></div>';
    const srchSvg = `<svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor"><path d="M15.5 14h-.79l-.28-.27A6.471 6.471 0 0 0 16 9.5 6.5 6.5 0 1 0 9.5 16c1.61 0 3.09-.59 4.23-1.57l.27.28v.79l5 4.99L20.49 19l-4.99-5zm-6 0C7.01 14 5 11.99 5 9.5S7.01 5 9.5 5 14 7.01 14 9.5 11.99 14 9.5 14z"/></svg>`;
    const chHtml = chName ? `<div style="flex:1;min-width:0;font-size:9px;font-weight:600;color:var(--text3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1">${chName}</div>${ctrlSep}` : '<div style="flex:1"></div>';
    const pencilSvg = `<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg>`;
    const gdFileId = plat === 'gd' ? id.replace(/^gd-/, '') : '';
    const driveOpenBtn = gdFileId ? `<a href="https://drive.google.com/file/d/${gdFileId}/view" target="_blank" rel="noopener" title="GDriveで開いて再生→サムネイル生成" style="flex-shrink:0;display:flex;align-items:center;gap:2px;color:var(--accent);font-size:9px;font-weight:600;text-decoration:none;line-height:1;white-space:nowrap;opacity:.75;transition:opacity .15s" onmouseover="this.style.opacity='1';this.style.textDecoration='underline'" onmouseout="this.style.opacity='.75';this.style.textDecoration='none'">↗ GDrive</a>` : '';
    // 再生時刻はタイトルの下（チャンネル名の左）。v53.025 で DRILL を足してから、スマホでは時刻がボタンの列に並ぶとタイトルの幅がほぼ0になっていた（v53.027）
    // スマホの縦長だけ、タイトルを1行目に幅いっぱい・Back とボタンを2行目に（v53.028・css/style.css の .vp-head。横向き・PC は動画の高さを減らさないため1行のまま）
    titleEl.innerHTML = `
      <div class="vp-head" style="padding:7px 10px 6px;border-bottom:1px solid var(--border);display:flex;align-items:flex-start;gap:5px">
        <button onclick="closeVPanel()" style="flex-shrink:0;height:26px;padding:0 9px;border-radius:6px;border:1.5px solid var(--border);background:var(--surface2);color:var(--text2);font-size:11px;font-weight:700;cursor:pointer;display:flex;align-items:center;justify-content:center;line-height:1;font-family:inherit">←Back</button>
        <div class="vp-head-title" style="flex:1;min-width:0">
          <div id="vp-title-text-${id}" style="font-size:11px;font-weight:700;color:var(--text);line-height:1.35;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical">${v.title}</div>
          <div style="display:flex;align-items:baseline;gap:6px;margin-top:2px;min-width:0">
            <span id="vp-title-time" style="flex-shrink:0;font-size:10px;font-family:'DM Mono',monospace;color:var(--text3);white-space:nowrap"></span>
            ${chName ? `<span style="flex:1;min-width:0;font-size:9px;font-weight:600;color:var(--text3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${chName}</span>` : ''}
          </div>
        </div>
        <button id="vp-more-btn" onclick="vpTogMoreMenu(event,'${id}')" title="字幕・再生・残す・AI・その他" style="${navBtn};display:inline-flex;align-items:center;justify-content:center;position:relative"><svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><path d="M19.14 12.94a7.07 7.07 0 0 0 0-1.88l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.03 7.03 0 0 0-1.62-.94l-.36-2.54a.5.5 0 0 0-.5-.42h-3.84a.5.5 0 0 0-.5.42l-.36 2.54c-.59.24-1.13.56-1.62.94l-2.39-.96a.5.5 0 0 0-.6.22L2.67 8.84a.5.5 0 0 0 .12.64l2.03 1.58a7.07 7.07 0 0 0 0 1.88l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32c.13.22.39.3.6.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.04.24.25.42.5.42h3.84c.25 0 .46-.18.5-.42l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .6-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58zM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2z"/></svg><span class="vp-gear-ai">${window._wkAiGearBadge?.() || ''}</span></button>
        <span id="vp-sc-${id}" class="vp-sc-slot">${window.wkVpScHTML?.(id) || ''}</span>
        <button id="vp-list-btn" onclick="(window._srVpListAction || window.vpOpenNextList)?.()" title="リスト表示" style="${navBtn}"><svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><path d="M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z"/></svg></button>
        <button id="vp-journal-btn" onclick="window.vpJournalHere?.('${id}')" title="Journal に書く" style="${navBtn};display:inline-flex;align-items:center;justify-content:center"><span style="width:15px;height:15px;display:block">${window._murmursIcon || '+'}</span></button>
        <button id="vp-tut-btn" onclick="window.vpStartTutorial?.()" title="使い方" style="${navBtn}">?</button>
      </div>
      <div id="vpanel-ctrl-row2" style="display:flex;align-items:center;gap:4px;padding:5px 8px;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none">
        <button onclick="vpNav(-1)" title="前の動画" class="ab-skip-btn ab-skip-vnav">⏮</button>
        <div style="width:1px;height:20px;background:var(--border);flex-shrink:0;margin:0 2px"></div>
        <button onclick="vpSkip(-60)" class="ab-skip-btn ab-skip-minus"><span class="ab-skip-arrow">◀</span>1m</button>
        <button onclick="vpSkip(-30)" class="ab-skip-btn ab-skip-minus"><span class="ab-skip-arrow">◀</span>30s</button>
        <button onclick="vpSkip(-10)" class="ab-skip-btn ab-skip-minus"><span class="ab-skip-arrow">◀</span>10s</button>
        <button onclick="vpSkip(-3)" class="ab-skip-btn ab-skip-minus"><span class="ab-skip-arrow">◀</span>3s</button>
        <button onclick="vpSkip(3)" class="ab-skip-btn ab-skip-plus">3s<span class="ab-skip-arrow">▶</span></button>
        <button onclick="vpSkip(10)" class="ab-skip-btn ab-skip-plus">10s<span class="ab-skip-arrow">▶</span></button>
        <button onclick="vpSkip(30)" class="ab-skip-btn ab-skip-plus">30s<span class="ab-skip-arrow">▶</span></button>
        <button onclick="vpSkip(60)" class="ab-skip-btn ab-skip-plus">1m<span class="ab-skip-arrow">▶</span></button>
        <div style="width:1px;height:20px;background:var(--border);flex-shrink:0;margin:0 2px"></div>
        <button onclick="vpNav(1)" title="次の動画" class="ab-skip-btn ab-skip-vnav">⏭</button>
      </div>`;
  }



  // ここから先のプレイヤーはこの動画のもの＝再生位置の記録対象
  _phCurrentId = (plat === 'x') ? null : id;

  // プレイヤー初期化（panel hidden — API 未ロード時は非同期で後から初期化される）
  if (plat === 'yt') {
    const ytId = _extractYtId(emb);
    if (ytId) {
      if (isYTtoYT) {
        // プレイヤー再利用: loadVideoById は autoplay が保証される
        try {
          if (isFinite(_vpPlaybackRate) && _vpPlaybackRate !== 1) _ytPlayer.setPlaybackRate(_vpPlaybackRate);
          _ytPlayer.loadVideoById(ytId, resumeAt);
          _startTimeDisplay();
        } catch(e) {
          // 失敗時は通常フロー（新規作成）にフォールバック
          if (iframeContainer) iframeContainer.innerHTML = '<div id="vpanel-yt-player"></div>';
          _initYTPlayer('vpanel-yt-player', ytId, autoplay, () => _ytResumeFallback(resumeAt), resumeAt > 0 ? { start: resumeAt } : {});
        }
      } else {
        _initYTPlayer('vpanel-yt-player', ytId, autoplay, () => _ytResumeFallback(resumeAt), resumeAt > 0 ? { start: resumeAt } : {});
      }
      // この動画の字幕があれば読み込んで重ねる（無ければ何も起きない）
      _ytSubAttach(ytId);
    }
  } else if (plat === 'x') {
    if (iframeContainer) {
      iframeContainer.innerHTML = `<iframe src="${emb}" allowfullscreen allow="autoplay;encrypted-media" style="width:100%;height:100%;border:none;background:#fff"></iframe>`;
    }
  } else if (plat === 'gd') {
    const fileIdMatch = emb.match(/\/d\/([^/]+)\//);
    const fileId = fileIdMatch ? fileIdMatch[1] : '';
    if (iframeContainer && fileId) {
      _playGDriveVideo(iframeContainer, fileId);
    }
  } else {
    if (iframeContainer) {
      const src = autoplay ? (emb.includes('?') ? emb + '&autoplay=1' : emb + '?autoplay=1') : emb;
      iframeContainer.innerHTML = `<iframe id="vpanel-vm-iframe" src="${src}" allowfullscreen allow="autoplay;encrypted-media" style="width:100%;height:100%;border:none"></iframe>`;
      _vmCurTime = 0; _vmDuration = 0;
      if (_vmPlayer) { try { _vmPlayer.destroy(); } catch(e) {} _vmPlayer = null; }
      _loadVimeoApi().then(() => {
        const ifr = document.getElementById('vpanel-vm-iframe');
        if (!ifr) return;
        try {
          _vmPlayer = new Vimeo.Player(ifr);
          _vmPlayer.getDuration().then(d => { _vmDuration = d || 0; }).catch(()=>{});
          _vmPlayer.on('timeupdate', (data) => { _vmCurTime = data.seconds || 0; });
          _vmPlayer.on('playbackratechange', (data) => { _vpPlaybackRate = data.playbackRate || 1; });
          _vmPlayer.on('ended', () => { _vpHandleEnded(); });
          let _vmResumed = false;
          _vmPlayer.on('loaded', () => {
            _vmPlayer.getDuration().then(d => { _vmDuration = d || 0; }).catch(()=>{});
            if (_vpPlaybackRate !== 1) _vmPlayer.setPlaybackRate(_vpPlaybackRate).catch(()=>{});
            if (resumeAt > 0 && !_vmResumed) {
              _vmResumed = true;
              _vmPlayer.setCurrentTime(resumeAt).catch(()=>{});
            }
          });
          _startTimeDisplay();
        } catch(e) { console.warn('Vimeo player init error', e); }
      });
    }
  }

  if (resumeAt > 0 && plat !== 'x') {
    window.toastUndo?.((_pvAt ? '▶ プレビューの続き ' : '▶ 前回の続き ') + _formatTime(resumeAt) + ' から', () => _seekTo(0), '⏮ 最初から');
  }

  // UI 全て同期レンダリング（panel hidden のまま — 1回の reflow に集約）
  const skipArea = document.getElementById('vpanel-skip-area');
  if (skipArea) skipArea.innerHTML = '';

  const abArea = document.getElementById('vpanel-ab-area');
  window._vpLoopVisible = false; // 動画を開くたびにループ再生UIは非表示から始める
  if (abArea) abArea.innerHTML = _abBarHTML();

  const bmContainer = document.getElementById('vpanel-bm-area');
  if (bmContainer) {
    const vid = window.openVPanelId || id;
    const vd = (window.videos||[]).find(vx => vx.id === vid);
    // AI要約（一言・全体・区間）は廃止した（2026-09-20）。メモはユーザーが書く。
    // 動画の中身を把握する手段は、自動チャプター（目次）と字幕が担う。
    // すでにメモに書き込まれた要約テキストはユーザーのデータなので、そのまま残る。
    // ⏱ = いまの再生位置だけを入れる。撮影を伴わないので、どの端末でも必ず使える。
    // （📸 は画面キャプチャが要る＝スマホでは撮れない。役割を分けて並べる）
    const _tsBtn = `<button id="vp-ts-btn-${vid}" onclick="vpMemoInsertTs('${vid}')" title="いまの再生位置をメモに入れる"
           style="margin-left:6px;font-size:12px;padding:2px 4px;border-radius:6px;border:1px solid #a8c0f0;background:transparent;color:#2050c0;font-weight:700;cursor:pointer;vertical-align:middle">⏱</button>`;
    // 🖼 = 画像をメモに入れる入口。押すと「いまの画面を撮る／端末の画像から選ぶ」を選ばせる。
    // 撮影は端末によってできないので、入口は1つにして中で塞ぐ。
    const _snapBtn = `<button id="vp-img-btn-${vid}" onclick="vpMemoInsertImage('${vid}')" title="画像をメモに入れる"
           style="margin-left:4px;font-size:12px;padding:2px 4px;border-radius:6px;border:1px solid var(--border);background:transparent;color:var(--text2);cursor:pointer;vertical-align:middle">🖼</button>`;
    // 字幕生成のボタンは AI のメニュー（ブックマークの見出しの「AI」）に移した（v53.024）
    // 📖 解説（v53.200・オーナー決定 mock-ainote.html の A＋B）。器だけここで作り、中身は js/vp-ainote.js が描く（メモ・ブックマークとは別の保存）
    const _noteRow = `<div class="vp-row" id="vp-note-row-${vid}" style="display:none">
          <span class="vp-lbl vp-sec-hd" style="display:flex;align-items:center;width:100%"><span>📖 解説</span><button id="vp-note-full-${vid}" class="vp-memo-full-btn vp-note-full-btn" onclick="vpNoteFocusToggle()" title="解説を大きく表示（動画はそのまま）">⛶</button></span>
          <div class="vp-note-body vp-an" id="vp-note-${vid}"></div>
        </div>`;
    bmContainer.innerHTML = _bookmarkSectionHTML(vid) + _noteRow
      + `<div class="vp-row" id="vp-memo-row-${vid}" style="margin-top:8px">
          <div class="vp-memo-stickyhead">
            <span class="vp-lbl vp-sec-hd" style="display:flex;align-items:center;width:100%"><span>Memo</span>${_tsBtn}<button id="vp-loop-btn-${vid}" onclick="vpMemoInsertLoop('${vid}')" title="区間をくり返すループのリンクをメモに入れる" style="margin-left:4px;font-size:12px;padding:2px 4px;border-radius:6px;border:1px solid #8fd0a8;background:transparent;color:#1d8a4f;font-weight:700;cursor:pointer;vertical-align:middle">↻</button>${_snapBtn}<span id="vp-memo-foldall-${vid}" class="vp-memo-foldall" onclick="event.stopPropagation()"></span>${_memoFzBtns()}${_memoEditBtn(vid)}</span>
            ${_memoToolbarHTML(vid)}
          </div>
          <div class="vp-memo" id="vp-memo-${vid}" contenteditable="${_memoEditId === vid}"
            onblur="vpSaveMemo('${vid}')"
            oninput="clearTimeout(this._t);this._t=setTimeout(()=>vpSaveMemo('${vid}'),800)"></div>
        </div>
        <div id="vp-snap-section-${vid}"></div>`;
    _initMemoEditor(vid, vd?.memo||'');
    window.wkMemoSumUi?.(vid);   // 要約の見出しの開閉・⋯（v53.001。メモの中身は変えない）
    window.wkAiNoteMount?.(vid);   // 解説ノート（v53.200）
    setTimeout(() => window.vpOpusNoteImport?.(vid), 600);   // 解説ノート（Opus）の結果をメモに取り込む（v53.266・オーナーだけ）
    if (window.initSnapshotSection) {
      window.initSnapshotSection(vid, document.getElementById('vp-snap-section-' + vid));
    }
  }

  editArea.innerHTML = buildDrawerHTML(id);

  panel.classList.add('open');
  window.wkVpTabs?.sync(true);
  document.body.style.overflow = 'hidden';
  document.querySelector('.main-area')?.classList.add('vpanel-main-blur');

  window.scrollTo(0, 1);
  setTimeout(() => _vpUpdateOrientation(), 80);
  setTimeout(() => _vpUpdateOrientation(), 600);   // 開いた直後はバーの出し入れで高さが落ち着かないことがある（v53.142）
  // blur-area: パネル表示後に遅延描画（770件のDOM生成を初期表示からずらす）
  setTimeout(() => _renderBlurArea(id), 200);
}

// ── 前後・リストの順番（v52.915）──
// リスト独自の並べ替え（追加日・タイトル…）は廃止した。上から50本を切ってから並べ替えていたので
// 51本目以降は出ず、動画の下の「次の動画」（並べ替えてから20本）とも順番が食い違っていた。
// オーナー「ライブラリと同じ順でいい」。保存済みの wk_vplSortKey / wk_vplSortAsc は消さない（読まないだけ）。
// 順番を読む場所はここ1か所: ⏮⏭・自動で次へ・j/k・☰ のリスト・動画の下の「次の動画」が全部これを使う。
//   ノートから開いた … ノートの並び
//   テーブル表示      … 表に出ている順（renderOrg が filteredVideos に入れる）
//   カード表示        … カードに出ている順（AF が _vpFilteredList に入れる）
function _vpOrderList() {
  if (window._noteVidList) return window._noteVidList;
  if (window._libViewMode === 'org' && Array.isArray(window.filteredVideos) && window.filteredVideos.length) return window.filteredVideos;
  return window._vpFilteredList || window.filteredVideos || window.videos || [];
}

// リストの行に出す 再生時間 と チャンネル・プレイリスト（v52.913・オーナー「再生時間」「プレイリスト名も」）
// 長さが分からない動画は何も出さない（「?:??」は出さない）
const _vplEsc = t => String(t).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]));
function _vplDur(rv) {
  const d = Number(rv && rv.duration);
  return Number.isFinite(d) && d > 0 ? _formatTime(d) : '';
}
// チャンネル・プレイリストは押せるチップ（v52.917・オーナー決定 B）。押した後は動画パネルの右側と同じ
// vpJumpToChannel / vpJumpToPlaylist をそのまま呼ぶ（確かめる → 閉じる → ライブラリを絞る）。行の再生には進ませない。
// 右側と同じく、チャンネルは v.channel、プレイリストは v.pl があるときだけ押せる。
function _vplMeta(rv) {
  const id = String(rv.id).replace(/['"\\<>&]/g, '');
  const chip = (fn, icon, name, ttl) =>
    `<span class="vpl-chip" title="${ttl}" onclick="if(window.bulkMode)return;event.stopPropagation();window.vpCloseNextList?.();window.${fn}?.('${id}')"><i>${icon}</i>${_vplEsc(name)}</span>`;
  const out = [];
  if (rv.channel) out.push(chip('vpJumpToChannel', '👤', rv.channel, 'このチャンネルだけを表示'));
  else if (rv.ch) out.push(`<span>${_vplEsc(rv.ch)}</span>`);
  if (rv.pl) out.push(chip('vpJumpToPlaylist', '📁', rv.pl, 'このプレイリストだけを表示'));
  return out.join('');
}
// カード表示も同じチップ（v52.920・オーナー「リストと同じにしてください」）。作るのはここ1か所
window.wkJumpChipsHTML = _vplMeta;

// 一番下まで行ったら続きを読み込む（v53.324・オーナー「リスト、一番↓までいったら続き読み込むようにしてくれ」）。
// 最初は first 件（今の動画が入るまで）を描き、最後の行の後ろの目印が見えたら step 件ずつ足す。
// 目印は IntersectionObserver で見る（どの枠の中でスクロールしても効く）。描くだけ・動画のデータは読むだけ
function _vplLazy(box, items, row, first, step) {
  if (box._vplIO) { box._vplIO.disconnect(); box._vplIO = null; }
  let shown = Math.min(items.length, first);
  const more = () => items.length > shown ? `<div class="vpl-more" style="padding:10px;text-align:center;font-size:11px;color:var(--text3)">続きを読み込んでいます…（${shown} / ${items.length}本）</div>` : '';
  box.insertAdjacentHTML('beforeend', items.slice(0, shown).map(row).join('') + more());
  if (shown >= items.length || typeof IntersectionObserver === 'undefined') return;
  const io = new IntersectionObserver(es => {
    if (!es.some(e => e.isIntersecting)) return;
    const m = box.querySelector(':scope > .vpl-more'); if (!m) return;
    const next = Math.min(items.length, shown + step), add = items.slice(shown, next).map(row).join('');
    shown = next; m.remove();
    box.insertAdjacentHTML('beforeend', add + more());
    const m2 = box.querySelector(':scope > .vpl-more');
    io.disconnect(); if (m2) io.observe(m2); else box._vplIO = null;
  }, { rootMargin: '0px 0px 300px 0px' });
  box._vplIO = io; io.observe(box.querySelector(':scope > .vpl-more'));
}

// ── blur-area: 次の動画リスト ──
function _renderBlurArea(id) {
  const area = document.getElementById('vpanel-blur-area');
  if (!area) return;

  // フィルター済み配列を優先、なければ全件
  const all = _vpOrderList();
  const idx = all.findIndex(v => v.id === id);
  if (idx < 0) { area.innerHTML = ''; return; }

  // _noteVidList は手動順を保持、それ以外はソート（最初は20件・一番下まで行ったら続き）
  const candidates = all.filter((_, i) => i !== idx);

  if (candidates.length === 0) { area.innerHTML = ''; return; }

  area.innerHTML = `
    <div class="vp-next-hd" style="padding:7px 10px 3px;font-size:10px;font-weight:700;letter-spacing:.5px;color:var(--text3);text-transform:uppercase">次の動画</div>`;
  _vplLazy(area, candidates, (rv) => {
      const ytId = _extractYtId(rv.emb || '');
      const gdId = (rv.id||'').replace(/^gd-/,'');
      const thumb = rv.thumb || (ytId ? `https://img.youtube.com/vi/${ytId}/mqdefault.jpg` : rv.pt === 'gdrive' ? `https://drive.google.com/thumbnail?id=${gdId}&sz=w320` : '');
      return `<div onclick="openVPanel('${rv.id}')" style="display:flex;gap:8px;align-items:center;padding:6px 10px;cursor:pointer;transition:background .12s;border-top:1px solid var(--border2)" onmouseover="this.style.background='var(--surface2)'" onmouseout="this.style.background=''">
        <div style="width:64px;height:36px;border-radius:4px;overflow:hidden;flex-shrink:0;background:var(--surface3)">
          ${thumb ? `<img src="${thumb}" style="width:100%;height:100%;object-fit:cover;display:block" onerror="this.style.display='none'">` : ''}
        </div>
        <div style="flex:1;min-width:0">
          <div style="font-size:10px;font-weight:600;color:var(--text);line-height:1.35;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical">${rv.title || '(タイトルなし)'}</div>
          <div class="vpl-meta">${_vplMeta(rv)}</div>
        </div>
        ${_vplDur(rv) ? `<div style="flex-shrink:0;font-size:10px;color:var(--text3);font-family:'DM Mono',monospace">${_vplDur(rv)}</div>` : ''}
      </div>`;
    }, 20, 20);
}

// ── ☰ ボトムシート: 次の動画リスト（ポートレート用） ──
function _ensureBottomSheet() {
  if (document.getElementById('vp-bs-overlay')) return;
  const css = document.createElement('style');
  css.textContent = `
#vp-bs-overlay{position:fixed;inset:0;z-index:400;background:rgba(0,0,0,.45);opacity:0;transition:opacity .2s;pointer-events:none}
#vp-bs-overlay.open{opacity:1;pointer-events:auto}
#vp-bs-sheet{position:fixed;left:0;right:0;bottom:0;z-index:401;background:var(--surface);border-radius:16px 16px 0 0;box-shadow:0 -4px 24px rgba(0,0,0,.2);max-height:var(--zvh-60,60vh);transform:translateY(100%);transition:transform .25s ease;display:flex;flex-direction:column}
#vp-bs-sheet.open{transform:translateY(0)}
#vp-bs-handle{padding:10px 0 6px;text-align:center;cursor:grab;flex-shrink:0}
#vp-bs-handle::after{content:'';display:inline-block;width:36px;height:4px;border-radius:2px;background:var(--border)}
#vp-bs-hdr{padding:0 16px 10px;font-size:13px;font-weight:700;color:var(--text3);flex-shrink:0}
#vp-bs-list{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding-bottom:env(safe-area-inset-bottom,0)}
#vp-bs-list .bs-item{display:flex;gap:12px;align-items:center;padding:10px 16px;cursor:pointer;border-top:1px solid var(--border2);transition:background .12s}
#vp-bs-list .bs-item:hover{background:var(--surface2)}
#vp-bs-list .bs-item.now{background:var(--gold-soft);border-left:3px solid var(--accent)}
#vp-bs-list .bs-thumb{width:88px;height:50px;border-radius:6px;overflow:hidden;flex-shrink:0;background:var(--surface3)}
#vp-bs-list .bs-thumb img{width:100%;height:100%;object-fit:cover;display:block}
#vp-bs-list .bs-info{flex:1;min-width:0}
#vp-bs-list .bs-title{font-size:13.5px;font-weight:700;color:var(--text);line-height:1.35;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
#vp-bs-list .bs-ch{font-size:9px;color:var(--text3);margin-top:1px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
#vp-bs-list .bs-dur{flex-shrink:0;font-size:13px;color:var(--text3);font-family:'DM Mono',monospace}
#vp-bs-close{position:absolute;top:8px;right:10px;width:34px;height:34px;border:0;border-radius:8px;background:none;color:var(--text3);font-size:18px;cursor:pointer;line-height:1}
#vp-bs-close:hover{background:var(--surface2);color:var(--text)}
#vp-bs-sheet:not(.open) #vp-bs-close{pointer-events:none}
#vp-bs-list .vpl-meta{font-size:12px;margin-top:5px;gap:6px}
#vp-bs-list .vpl-chip{font-size:11.5px;padding:1px 9px}
@media (max-width:767px){
#vp-bs-list .bs-thumb{width:72px;height:40px}
#vp-bs-list .vpl-meta{flex-wrap:wrap;row-gap:4px}
#vp-bs-list .vpl-chip{max-width:100%}
}
/* PC・タブレット: 下から全幅ではなく、画面の真ん中に幅を絞ったポップアップで出す（v52.911・オーナー「横幅いっぱいに間延びしているのが嫌」） */
@media (min-width:768px){
#vp-bs-sheet{left:50%;right:auto;top:50%;bottom:auto;width:min(720px,calc(100vw - 48px));max-height:min(80vh,860px);border-radius:16px;box-shadow:0 18px 50px rgba(0,0,0,.45);transform:translate(-50%,-47%) scale(.98);opacity:0;pointer-events:none;transition:transform .18s ease,opacity .18s ease}
#vp-bs-sheet.open{transform:translate(-50%,-50%);opacity:1;pointer-events:auto}
#vp-bs-handle{display:none}
#vp-bs-hdr{padding-top:16px;font-size:14px}
#vp-bs-list .bs-thumb{width:112px;height:63px}
#vp-bs-list .bs-title{font-size:15px}
#vp-bs-list .bs-item{padding:11px 20px;gap:14px}
}`;
  document.head.appendChild(css);
  document.body.insertAdjacentHTML('beforeend',
    `<div id="vp-bs-overlay" onclick="vpCloseNextList()"></div>
     <div id="vp-bs-sheet">
       <div id="vp-bs-handle"></div>
       <button id="vp-bs-close" onclick="vpCloseNextList()" title="閉じる">✕</button>
       <div id="vp-bs-hdr">次の動画</div>
       <div id="vp-bs-list"></div>
     </div>`);
}

window.vpOpenNextList = function () {
  _ensureBottomSheet();
  const id = window.openVPanelId;
  const all = _vpOrderList();
  const list = document.getElementById('vp-bs-list');
  if (!list) return;
  const hdr = document.getElementById('vp-bs-hdr');
  if (hdr) hdr.textContent = '次の動画';
  // 最初は50本（v52.913）。一番下まで行ったら50本ずつ続きを読み込む（v53.324）。今の動画が50本目より後ろなら、そこまで描く
  const idx = all.findIndex(v => v.id === id);
  list.innerHTML = '';
  _vplLazy(list, all, rv => {
    const isCur = rv.id === id;
    const ytId = _extractYtId(rv.emb || '');
    const _gdId2 = (rv.id||'').replace(/^gd-/,'');
    const thumb = rv.thumb || (ytId ? `https://img.youtube.com/vi/${ytId}/mqdefault.jpg` : rv.pt === 'gdrive' ? `https://drive.google.com/thumbnail?id=${_gdId2}&sz=w320` : '');
    return `<div class="bs-item${isCur ? ' now' : ''}" onclick="${isCur ? '' : `openVPanel('${rv.id}');vpCloseNextList()`}">
      <div class="bs-thumb">${thumb ? `<img src="${thumb}" loading="lazy" onerror="this.style.display='none'">` : ''}</div>
      <div class="bs-info"><div class="bs-title">${rv.title || '(タイトルなし)'}</div><div class="vpl-meta">${_vplMeta(rv)}</div></div>
      ${_vplDur(rv) ? `<div class="bs-dur">${_vplDur(rv)}</div>` : ''}
    </div>`;
  }, Math.max(50, idx + 11), 50);
  // 現在の動画までスクロール
  requestAnimationFrame(() => {
    const cur = list.querySelector('.now');
    if (cur) cur.scrollIntoView({ block: 'center' });
  });
  document.getElementById('vp-bs-overlay')?.classList.add('open');
  document.getElementById('vp-bs-sheet')?.classList.add('open');
};

window.vpCloseNextList = function () {
  document.getElementById('vp-bs-overlay')?.classList.remove('open');
  document.getElementById('vp-bs-sheet')?.classList.remove('open');
};

// ── タイトル編集 ──
window.vpEditTitle = function(id) {
  const v = (window.videos || []).find(v => v.id === id);
  if (!v) return;
  const titleEl = document.getElementById('vp-title-text-' + id);
  if (!titleEl) return;
  const cur = v.title || '';
  const input = document.createElement('input');
  input.type  = 'text';
  input.value = cur;
  input.style.cssText = 'flex:1;font-size:11px;font-weight:700;color:var(--text);line-height:1.35;border:none;border-bottom:1.5px solid var(--accent);outline:none;background:transparent;width:100%;padding:2px 0;font-family:inherit;';
  titleEl.replaceWith(input);
  input.focus({ preventScroll: true });
  input.select();
  const restore = (newTitle) => {
    const div = document.createElement('div');
    div.id = 'vp-title-text-' + id;
    div.style.cssText = 'flex:1;font-size:11px;font-weight:700;color:var(--text);line-height:1.35;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical';
    div.textContent = newTitle;
    input.replaceWith(div);
  };
  const save = () => {
    const val = input.value.trim();
    if (!val || val === cur) { restore(cur); return; }
    v.title = val;
    window.debounceSave?.();
    restore(val);
    // メイン画面カードのタイトルも即時反映
    const cardTitleEl = document.querySelector(`#card-${id} .card-title`);
    if (cardTitleEl) cardTitleEl.textContent = val;
    window.toast?.(`タイトルを変更しました`, 1500);
  };
  input.onblur  = save;
  input.onkeydown = e => {
    if (e.key === 'Enter')  { e.preventDefault(); input.blur(); }
    if (e.key === 'Escape') { input.onblur = null; restore(cur); }
  };
};

function _vpMirrorGetPos() {
  if (_ytPlayer && _ytPlayerReady) {
    try { return { cur: Math.floor(_ytPlayer.getCurrentTime() || 0), dur: Math.floor(_ytPlayer.getDuration() || 0) }; } catch(e) {}
  }
  if (_gdVideoEl) {
    return { cur: Math.floor(_gdVideoEl.currentTime || 0), dur: Math.floor(_gdVideoEl.duration || 0) };
  }
  if (_vmPlayer) {
    return { cur: Math.floor(_vmCurTime || 0), dur: Math.floor(_vmDuration || 0) };
  }
  return { cur: 0, dur: 0 };
}

function _vpMirrorSeek(ratio) {
  if (_ytPlayer && _ytPlayerReady) {
    const dur = _ytPlayer.getDuration?.() || 0;
    if (dur > 0) _ytPlayer.seekTo(ratio * dur, true);
  } else if (_gdVideoEl) {
    const dur = _gdVideoEl.duration || 0;
    if (dur > 0) _gdVideoEl.currentTime = ratio * dur;
  } else if (_vmPlayer) {
    if (_vmDuration > 0) _vmPlayer.setCurrentTime(ratio * _vmDuration).catch(() => {});
  }
}

function _vpMirrorProgressToggle(on) {
  let bar = document.getElementById('vp-mirror-progress');

  if (!on) {
    if (bar) bar.style.display = 'none';
    clearInterval(_mirrorProgressTimer);
    _mirrorProgressTimer = null;
    return;
  }

  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'vp-mirror-progress';
    bar.style.cssText = 'display:flex;align-items:center;gap:8px;padding:0 10px;height:22px;background:var(--surface2);flex-shrink:0;border-top:1px solid var(--border)';
    bar.innerHTML = `
      <div id="vp-mirror-pb-track" style="flex:1;height:4px;background:rgba(255,255,255,.12);border-radius:2px;position:relative;cursor:pointer">
        <div id="vp-mirror-pb-fill" style="height:100%;width:0%;background:var(--accent);border-radius:2px"></div>
      </div>
      <span id="vp-mirror-pb-time" style="flex-shrink:0;font-size:9px;font-family:'DM Mono',monospace;color:var(--text3);white-space:nowrap">0:00 / 0:00</span>
    `;
    bar.querySelector('#vp-mirror-pb-track').addEventListener('click', e => {
      const rect = e.currentTarget.getBoundingClientRect();
      _vpMirrorSeek((e.clientX - rect.left) / rect.width);
    });
    document.getElementById('vpanel-iframe-container')?.insertAdjacentElement('afterend', bar);
  }

  bar.style.display = 'flex';
  clearInterval(_mirrorProgressTimer);
  _mirrorProgressTimer = setInterval(() => {
    const { cur, dur } = _vpMirrorGetPos();
    const fill = document.getElementById('vp-mirror-pb-fill');
    const time = document.getElementById('vp-mirror-pb-time');
    if (fill && dur > 0) fill.style.width = `${(cur / dur) * 100}%`;
    if (time) time.textContent = `${_formatTime(cur)} / ${_formatTime(dur)}`;
  }, 500);
}

window.vpToggleMirror = function () {
  window._vpMirrored = !window._vpMirrored;
  const on = window._vpMirrored;
  const container = document.getElementById('vpanel-iframe-container');
  const btn = document.getElementById('vp-mirror-btn');

  if (btn) {
    btn.style.borderColor = on ? 'var(--accent)' : '';
    btn.style.color      = on ? 'var(--accent)' : '';
    btn.style.background = on ? 'rgba(229,196,122,.15)' : '';
  }
  if (container) container.style.transform = on ? 'scaleX(-1)' : '';
  // 字幕は反転しない（v53.036・オーナー「字幕は反転しないようにできる？」）。
  // 字幕（#vp-sub-overlay）は動画の器の中にあるので、器と一緒に鏡文字になっていた。
  // 器に印を付け、字幕だけもう一度反転して戻す（見た目だけ・字幕の中身や設定には触らない）。
  // 動画そのものに焼き込まれた文字は映像の一部なので戻せない。
  if (container) container.classList.toggle('vp-mirrored', on);
  if (!document.getElementById('vp-mirror-sub-style')) {
    const st = document.createElement('style'); st.id = 'vp-mirror-sub-style';
    st.textContent = '#vpanel-iframe-container.vp-mirrored #vp-sub-overlay{transform:scaleX(-1)}';
    document.head.appendChild(st);
  }
  _vpMirrorProgressToggle(on);
  setTimeout(() => window.wkVpScRender?.(), 0);

  // YouTube: controls:0/1 で再初期化
  if (_ytPlayer && _ytPlayerReady) {
    const videoId = _ytPlayer.getVideoData?.()?.video_id;
    const savedTime = _ytPlayer.getCurrentTime?.() || 0;
    if (videoId) _ytReinit(videoId, savedTime, on ? { controls: 0 } : {});
  }

};

export function closeVPanel() {
  if (_memoEditId) { try { window.vpMemoEdit(_memoEditId, false); } catch (_) {} _memoEditId = null; }
  try {
    _vpNoteFocus(false);
    _recordPlayhead(true);   // 閉じる位置を確定させてクラウドへ送る
    _phCurrentId = null;
    // ボトムシートを閉じる
    window.vpCloseNextList?.();
    // 動画の上に出していたものは、パネルと一緒に必ず片付ける。
    // 指で閉じるとは限らない（Androidの戻る＝popstate でもここに来る）ので、
    // 「外を押したら閉じる」だけに任せない。残すと画面に出ないまま操作を食う。
    window.wkSubOptsClose?.();
    window.wkVpDrawerClose?.(); document.getElementById('vp-more-menu')?.remove();
    _vpBigCancel();   // 次に開くときは今の画面から
    window.wkVpTabs?.reset();
    _ab.loop = false; clearInterval(_ab.timer); _ab.timer = null; _ab.a = null; _ab.b = null;
    _loopLinkMark();
    window._vpLoopVisible = false; // ループ再生UIは既定で非表示に戻す
    _stopTimeDisplay();
    clearInterval(_mirrorProgressTimer); _mirrorProgressTimer = null;
    _vpMirrorProgressToggle(false);
    window._vpMirrored = false;
    const _mc = document.getElementById('vpanel-iframe-container'); if (_mc) { _mc.style.transform = ''; _mc.classList.remove('vp-mirrored'); }
    if (_gdVideoEl) { try { _gdVideoEl.pause(); } catch(e) {} _gdVideoEl = null; }
    clearTimeout(_gdPauseTimer); _gdPauseTimer = null;
    const _gdCloseContainer = _gdContainer || document.getElementById('vpanel-iframe-container');
    if (_gdContainerClick && _gdCloseContainer) { _gdCloseContainer.removeEventListener('click', _gdContainerClick); }
    _gdContainerClick = null;
    _ytSubDetach();          // YouTube字幕のオーバーレイと描画ループも止める
    _gdCloseContainer?.querySelector('#vp-sub-ui')?.remove();
    _gdCloseContainer?.querySelector('#vp-sub-overlay')?.remove();
    _gdSubRevoke();
    _gdFileId = null; _gdContainer = null;
    if (_vmPlayer) { try { _vmPlayer.unload(); _vmPlayer.destroy(); } catch(e) {} _vmPlayer = null; }
    _vmCurTime = 0; _vmDuration = 0;
    if (window.openVPanelId) {
      try { vpSave(window.openVPanelId); } catch(e) {}
    }
    if (window.cleanupSnapshots) { try { window.cleanupSnapshots(); } catch(e) {} }
    if (_ytPlayer) {
      try { _ytPlayer.destroy(); } catch(e) {}
      _ytPlayer = null;
      _ytPlayerReady = false;
    }
    _vpCurrentPlat = null;
    const iframeContainer = document.getElementById('vpanel-iframe-container');
    if (iframeContainer) iframeContainer.innerHTML = '<div id="vpanel-yt-player"></div>';
    const panel = document.getElementById('vpanel');
    if (panel) panel.classList.remove('open');
    const inner = document.getElementById('vpanelInner');
    if (inner) inner.classList.remove('is-portrait');
    document.body.style.overflow = '';
    window.openVPanelId = null;
    window._noteVidList = null;
    window._vpNavHook = null;
    document.querySelector('.main-area')?.classList.remove('vpanel-main-blur');
    // pushStateで追加した履歴エントリを除去（Xボタン/Escape経由の場合のみ）
    // バックボタン経由（_backButtonClosing）またはジャンプ遷移（_vpJumpClosing）なら back()不要
    if (!window._backButtonClosing && !window._vpJumpClosing && history.state?.vpanel) {
      history.back();
    }
    window._vpJumpClosing = false;
  } catch(e) {
    console.error('closeVPanel error:', e);
    const panel = document.getElementById('vpanel');
    if (panel) panel.classList.remove('open');
    document.body.style.overflow = '';
  }
}

// ── 背の低い横向き（スマホの横向き）: 間の線を右へ引いて動画を大きくする（v53.351・オーナー決定 mock-vp-phone-player.html） ──
// 「デフォルトは今まで通り。それ以上大きくしたいときにドラッグする」。下の題名・ボタン・スキップが入らない大きさまで引いたら、
// その欄を右の「操作」タブへ移し（js/vp-tabs.js）、左へ戻すと元に戻る。画面の中だけ（保存しない・閉じると元の画面）。
let _vpBig = null;   // null＝今の画面。数値＝ドラッグで決めた左の幅（CSS px）
let _vpRowsH = 0;    // 左にあるときの下の欄の高さ
// 当てはまる画面なら、見えている高さ（拡大前の px）。それ以外は 0
function _vpShortLandH() {
  const inner = document.getElementById('vpanelInner'), vv = window.visualViewport;
  const vh = Math.min(window.innerHeight, vv ? vv.height : Infinity);
  if (!inner || vh > 500 || window.innerWidth <= vh) return 0;
  if (inner.matches('.is-portrait,.vp-note-focus')) return 0;
  return vh / (Number(window.wkZoomK?.()) || 1);
}
const _vpBigMax = vh => Math.min(vh * 16 / 9, (document.getElementById('vpanelInner')?.offsetWidth || 0) - 236);   // 高さいっぱい・右は236以上残す
function _vpBigSet(w) {
  _vpBig = w;
  const inner = document.getElementById('vpanelInner'), on = w != null;
  if (!inner || inner.classList.contains('vp-vbig') === on) return;
  inner.classList.toggle('vp-vbig', on);
  window.wkHeadHide?.refresh?.();   // 大きくしている間は「上の操作の段を隠す」を休ませる（操作タブの中身が消えないように）
  window.wkVpTabs?.setBig(on);
}
// 大きくしたまま別の形にする前に、下の欄が入る幅へ戻す
function _vpBigCancel() {
  if (_vpBig == null) return;
  const vh = _vpShortLandH(), left = document.getElementById('vpanel-left-col');
  _vpBigSet(null);
  if (left) left.style.width = vh && _vpRowsH ? Math.max(180, (vh - _vpRowsH) * 16 / 9) + 'px' : '';
}
// 間の線のドラッグ（index.html）が呼ぶ。w＝引いた先の左の幅（CSS px）。使う幅を返す。当てはまらない画面は null（今までどおり）
window.wkVpBigDrag = function (w) {
  const vh = _vpShortLandH(); if (!vh) return null;
  if (_vpBig == null) _vpRowsH = ['vpanel-title-area', 'vpanel-skip-area'].reduce((n, i) => n + (document.getElementById(i)?.scrollHeight || 0), 1);
  const fit = (vh - _vpRowsH) * 16 / 9;
  let nw = Math.max(180, Math.min(_vpBigMax(vh), w));
  if (nw > fit + 12) _vpBigSet(nw);
  else { if (nw > fit) nw = Math.max(180, fit); _vpBigSet(null); }
  return nw;
};

// ── 縦向き: 動画の下の線を上下に引いて、動画と下の欄の割合を変える（v53.354） ──
// 決めた高さはこの端末に覚える（localStorage wk_vpVideoH）。元の高さ（幅いっぱいの16:9）まで下げたら覚えを消す。
(function () {
  const LS = 'wk_vpVideoH';
  const inner = document.getElementById('vpanelInner'), bar = document.getElementById('vpanel-row-resizer'), box = document.getElementById('vpanel-iframe-container');
  if (!inner || !bar || !box) return;
  let h = 0, y0 = 0, h0 = 0, on = false;
  const apply = () => { if (h) inner.style.setProperty('--vp-videoh', h + 'px'); else inner.style.removeProperty('--vp-videoh'); };
  try { h = Number(localStorage.getItem(LS)) || 0; } catch (e) {}
  apply();
  // 押せる部品にしておく。そうしないと、指のタッチはすぐ下の「押すと開く帯」（上の段を畳んだとき）に吸われる（実測）
  bar.addEventListener('click', e => e.stopPropagation());
  bar.addEventListener('pointerdown', e => {
    e.preventDefault(); e.stopPropagation();
    on = true; y0 = e.clientY; h0 = box.offsetHeight;
    try { bar.setPointerCapture(e.pointerId); } catch (_) {}
    inner.classList.add('vp-vdrag');
  });
  bar.addEventListener('pointermove', e => {
    if (!on) return;
    const k = Number(window.wkZoomK?.()) || 1, full = box.offsetWidth * 9 / 16;
    const nh = Math.round(Math.max(Math.min(120, full), Math.min(full, h0 + (e.clientY - y0) / k)));
    h = nh < full - 6 ? nh : 0;
    apply();
  });
  const end = () => {
    if (!on) return;
    on = false; inner.classList.remove('vp-vdrag');
    try { if (h) localStorage.setItem(LS, h); else localStorage.removeItem(LS); } catch (_) {}
  };
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(t => bar.addEventListener(t, end));
})();

function _vpAutoLandscapeRatio() {
  if (_vpBig != null) {   // 大きくしている間は、引いた幅のまま（高さが変わったら収まる所まで）
    const h = _vpShortLandH(), left = document.getElementById('vpanel-left-col');
    if (h) { if (left) left.style.width = Math.max(180, Math.min(_vpBig, _vpBigMax(h))) + 'px'; return; }
    _vpBigSet(null);
    if (left) left.style.width = '';
  }
  // スマホ横向きのみ（見えている高さ>500 = タブレット以上は除外）
  // v53.142: 結果で確かめる（オーナー「横向きでスキップボタンが見えていたはずが変わっている」）。
  //   見えている高さは visualViewport から読み（アドレスバー・ステータスバーの出し入れで innerHeight と違うことがある）、
  //   幅を決めた後にスキップの列（題名の欄の中 #vpanel-ctrl-row2）の下の端を測って、見えている所の外へ出ていたらそのぶん狭める。
  //   題名が幅で1行⇔2行に変わって題名の欄の高さが変わるので、高さが落ち着くまで3回まで測り直す。
  const vv = window.visualViewport;
  const vh = Math.min(window.innerHeight, vv ? vv.height : Infinity);
  if (vh > 500) return;
  if (window.innerWidth <= vh) return;
  const leftCol   = document.getElementById('vpanel-left-col');
  const titleArea = document.getElementById('vpanel-title-area');
  const skipArea  = document.getElementById('vpanel-skip-area');
  if (!leftCol) return;
  if (document.getElementById('vpanelInner')?.matches('.vp-note-focus')) return;   // 解説を大きくしている間は触らない
  const k = Number(window.wkZoomK?.()) || 1;
  const vhL = vh / k;   // 拡大前の高さ（offsetHeight と同じ物差し）
  // 上の操作の段を畳んでいる間（js/vp-head-hide.js）は、題名・スキップは高さ 0、代わりに細い帯のぶんを引く（v53.349）
  const strip = document.getElementById('vp-hh-strip');
  const hid = !!window.wkHeadHide?.hidden();
  let w = 0;
  for (let i = 0; i < 3; i++) {
    const titleH = titleArea ? titleArea.offsetHeight : 52;
    const skipH  = (skipArea ? skipArea.offsetHeight : 0) + (strip ? strip.offsetHeight : 0);
    w = Math.max(160, (vhL - titleH - skipH) * (16 / 9));
    if (hid) w = Math.min(w, Math.max(160, window.innerWidth / k - 225));   // 右の欄が読めなくなるほどは広げない
    leftCol.style.width = w + 'px';
    if (!titleArea || titleArea.offsetHeight === titleH) break;
  }
  const row = hid ? strip : (document.getElementById('vpanel-ctrl-row2') || titleArea);
  const top = vv ? vv.offsetTop : 0;
  const over = row ? (row.getBoundingClientRect().bottom - (top + vh)) / k : 0;
  if (over > 1) leftCol.style.width = Math.max(160, w - over * (16 / 9)) + 'px';
}

function _vpUpdateOrientation() {
  const inner = document.getElementById('vpanelInner');
  if (!inner) return;
  inner.classList.toggle('is-portrait', window.innerHeight > window.innerWidth);
  if (_vpBig != null && !_vpShortLandH()) { _vpBigSet(null); const left = document.getElementById('vpanel-left-col'); if (left) left.style.width = ''; }
  window.wkVpTabs?.sync();
  if (window.innerWidth > window.innerHeight) {
    setTimeout(_vpAutoLandscapeRatio, 50);
  }
}

// 上の操作の段を畳んだ・出したら、動画の幅を測り直す（背の低い横向きだけ効く・v53.349）
window.addEventListener('wk-vp-head', () => setTimeout(_vpAutoLandscapeRatio, 300));

window.addEventListener('resize', () => {
  if (_gdSubTracks.length) { _gdSubLastHtml = null; _gdSubRenderCues(); }
  const panel = document.getElementById('vpanel');
  if (panel && panel.classList.contains('open')) _vpUpdateOrientation();
});
// 見えている高さが変わったとき（アドレスバー・ステータスバーの出し入れ）も測り直す（v53.142）
window.visualViewport?.addEventListener('resize', () => {
  const panel = document.getElementById('vpanel');
  if (panel && panel.classList.contains('open')) _vpUpdateOrientation();
});
window.addEventListener('orientationchange', () => {
  setTimeout(() => {
    window.scrollTo(0, 1);
    setTimeout(() => {
      const panel = document.getElementById('vpanel');
      if (panel && panel.classList.contains('open')) _vpUpdateOrientation();
    }, 150);
  }, 100);
});

// ── Google Drive 再生（Vercelプロキシ /api/drive 経由ストリーミング）──
// <video>はAuthorizationヘッダーを送れないため、/api/drive がBearerトークン付きで転送
function _playGDriveVideo(container, fileId) {
  _gdFileId   = fileId;
  _gdVideoEl  = null;
  _gdContainer = container;

  const token = window.getDriveTokenIfAvailable?.();
  if (!token) { _showGDriveAuthUI(container, fileId); return; }
  _createGDriveVideoEl(container, fileId, token);
}

function _createGDriveVideoEl(container, fileId, token) {
  // 続きから再生の位置。メディアフラグメント(#t=)で「再生が始まる前に」開始位置を決める。
  // loadedmetadata後に currentTime を代入するだけだと、初期ダウンロードが走っている最中の
  // seek になり /api/drive 経由では無視されることがある（_seekTo が pause してから seek
  // しているのと同じ事情）。#t= ならブラウザが最初からその位置を要求するので確実。
  const resumeAt = _vpTakeStartOnce(_phCurrentId) || window.phGetResume?.(_phCurrentId) || 0;
  _vpStartOnce = null;
  const src = `/api/drive?fileId=${encodeURIComponent(fileId)}&token=${encodeURIComponent(token)}`
            + (resumeAt > 0 ? `#t=${resumeAt}` : '');
  const video = document.createElement('video');
  video.src         = src;
  video.controls    = true;
  video.autoplay    = true;
  // iOS Safari はJS propertyではなくHTML attributeで判定するため両方必要
  video.setAttribute('playsinline', '');
  video.setAttribute('webkit-playsinline', '');
  video.classList.add('wk-sub-video');   // ::cue の指定に使う（コンテナidはPC/スマホで違う）
  video.style.cssText = 'width:100%;height:100%;background:#000';
  // 停止後1秒でコントロール非表示（スクショ用）、タップで再生復帰
  video.addEventListener('pause', () => {
    clearTimeout(_gdPauseTimer);
    _gdPauseTimer = setTimeout(() => { video.controls = false; }, 1000);
  });
  video.addEventListener('play', () => {
    clearTimeout(_gdPauseTimer);
    _gdPauseTimer = null;
    video.controls = true;
  });
  _gdContainerClick = () => {
    if (video.paused && !video.controls) {
      video.controls = true;
      video.play().catch(() => {});
    }
  };
  container.addEventListener('click', _gdContainerClick);
  // #t= が効かなかったときの保険。ダウンロードを止めてから位置を合わせる（_seekTo と同じ手順）
  let _resumeSettled = false;
  const _applyResume = () => {
    if (_resumeSettled || !(resumeAt > 0)) return;
    if (!isFinite(video.duration) || video.duration <= 0) return;   // まだ長さが分からない
    _resumeSettled = true;
    // 目標位置へ合わせる。終わり際だった場合は先頭に戻す:
    // 長さが分からないまま記録された位置（phRecord は dur 不明だとそのまま残す）が
    // 実際の尺を超えていることがあり、#t= はブラウザ側で先に適用されてしまうため、
    // 「何もしない」では末尾に飛んだままになる。実測の尺が分かったここで戻す。
    const target = (resumeAt >= video.duration - 5) ? 0 : resumeAt;
    if (Math.abs(video.currentTime - target) < 2) return;           // すでに目標位置
    const wasPlaying = !video.paused;
    if (wasPlaying) video.pause();
    try { video.currentTime = target; } catch(e) {}
    if (wasPlaying) video.play().catch(() => {});
  };
  video.addEventListener('loadedmetadata', _applyResume);
  video.addEventListener('canplay',        _applyResume);
  video.addEventListener('ratechange', () => { _vpPlaybackRate = video.playbackRate || 1; });
  video.addEventListener('play',  () => {
    if (isFinite(_vpPlaybackRate) && _vpPlaybackRate !== 1 && video.playbackRate !== _vpPlaybackRate) video.playbackRate = _vpPlaybackRate;
    _startTimeDisplay();
    clearTimeout(_gdStallTimer); _gdStallTimer = null;
  });
  video.addEventListener('playing', () => { clearTimeout(_gdStallTimer); _gdStallTimer = null; });
  video.addEventListener('seeked',  () => { clearTimeout(_gdStallTimer); _gdStallTimer = null; });
  video.addEventListener('waiting', () => {
    clearTimeout(_gdStallTimer);
    _gdStallTimer = setTimeout(() => {
      if (!_gdVideoEl || _gdVideoEl.paused) return;
      // バッファ停止から回復: currentTimeを微小に動かしてRange再要求
      _gdVideoEl.currentTime = _gdVideoEl.currentTime;
    }, 3000);
  });
  video.addEventListener('pause', () => { _stopTimeDisplay(); _updateTimeDisplay(); });
  video.addEventListener('ended', () => { _vpHandleEnded(); });
  video.addEventListener('error', () => {
    console.error('GDrive video error:', video.error?.code, video.error?.message, src);
    _onGDriveVideoError(container, fileId);
  });
  _gdVideoEl = video;
  container.innerHTML = '';
  container.appendChild(video);
  // autoplay属性だけではブラウザにブロックされる場合があるため明示的に再生を試みる
  video.play().catch(() => {});
  // 字幕は再生を待たせずに後追いで載せる（見つからなければ何も起きない）
  _gdAttachSubtitle(video, fileId, token);
}


// ═══ 字幕オプション（整形 / 表示 / 生成）═══════════════════
// 保存はすべて localStorage のみ（端末ローカル）。Firestore同期対象には一切触れない。
// 整形と表示は「読み込んだSRTをVTTに変換する時」に適用するので、
// Drive上の元ファイルは一切書き換えない ＝ 何度でもやり直せる。
const SUB_OPTS_KEY   = 'wk_subOpts';
const SUB_OFFSET_KEY = 'wk_subOffsets';

// 字幕の言語表示名（ファイル名の .xx や生成言語の指定に使う）
const SUB_LANGS = { ja:'日本語', en:'English' };
const SUB_LANG_ALIAS = {
  jpn:'ja', jp:'ja', japanese:'ja', 日本語:'ja',
  eng:'en', english:'en', 英語:'en',
};

const SUB_OPTS_DEFAULT = {
  // 整形（生成済み・教材付属を問わずすべての字幕に効く）
  maxCharsJa: 20,   // 1行の最大文字数（日本語など全角）
  maxCharsEn: 42,   // 1行の最大文字数（英語など半角）
  maxLines:   2,    // 1つの字幕の最大行数
  wrapMode:   'balanced', // 折り返し方針 'strict'(文字数優先) | 'balanced' | 'natural'(区切り優先)
  minDur:     1.2,  // 最短表示秒
  maxDur:     7,    // 最長表示秒
  mergeShort: false,// 隣と結合すると後ろの文が早く出る（開始時刻が動く）ので既定は切る
  // 表示
  fontScale:  1,        // 文字サイズ倍率
  bgOpacity:  0.72,     // 背景の濃さ
  position:   'bottom', // 'bottom' | 'top'
  // 生成（変更すると再生成が必要＝コストがかかる）
  // エンジン。'asr' は音声認識で時刻を実測する（ズレない）。'gemini' は動画をLLMに
  // 見せて時刻ごと書かせる方式で、長尺だと時刻が破綻することが分かっている。
  genEngine:   'asr',
  genLang:     'ja',        // 出力言語。'orig' で話されている言語のまま
  genStyle:    'desu',      // 'desu'（ですます調）| 'dearu'（である調）
  genVerbatim: 'natural',   // 'verbatim'（逐語）| 'natural'（意訳して短く）
  genTerms:    'katakana',  // 'katakana' | 'english' | 'translate'
  genFillers:  'drop',      // 'drop' | 'keep'
  genOnScreen: false,       // 画面内の文字も拾うか
};

function subOpts() {
  try {
    const raw = JSON.parse(localStorage.getItem(SUB_OPTS_KEY) || '{}');
    return { ...SUB_OPTS_DEFAULT, ...(raw && typeof raw === 'object' ? raw : {}) };
  } catch(e) { return { ...SUB_OPTS_DEFAULT }; }
}
function _subOptsSave(o) {
  try { localStorage.setItem(SUB_OPTS_KEY, JSON.stringify(o)); } catch(e) {}
}

// 動画ごとのタイミング補正（秒）。fileId をキーに持つ小さな辞書。
function _subOffsets() {
  try { const v = JSON.parse(localStorage.getItem(SUB_OFFSET_KEY) || '{}'); return (v && typeof v === 'object') ? v : {}; }
  catch(e) { return {}; }
}
function _subOffsetGet(fileId) { return Number(_subOffsets()[fileId]) || 0; }
function _subOffsetSet(fileId, sec) {
  if (!fileId) return;
  const all = _subOffsets();
  if (!sec) delete all[fileId]; else all[fileId] = Math.round(sec * 10) / 10;
  // 際限なく増えないよう、古いものから間引く
  const keys = Object.keys(all);
  if (keys.length > 500) for (const k of keys.slice(0, keys.length - 500)) delete all[k];
  try { localStorage.setItem(SUB_OFFSET_KEY, JSON.stringify(all)); } catch(e) {}
}

// ── WebVTT の解析・整形・再構築 ──────────────────────────
function _tc2sec(tc) {
  const p = String(tc).trim().split(':').map(x => parseFloat(x));
  if (p.length === 3) return (p[0] * 3600) + (p[1] * 60) + p[2];
  if (p.length === 2) return (p[0] * 60) + p[1];
  return p[0] || 0;
}
function _sec2tc(s) {
  s = Math.max(0, s);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${sec.toFixed(3).padStart(6,'0')}`;
}

// キューの切り出しは空行区切りに依存しない。
// タイムコード行そのものを目印にする。
// （空行の無いSRTを空行区切りで解析すると、通し番号やタイムコードが
//   字幕テキストに混ざったまま巨大な1キューになる。実際にそれが起きた）
const VTT_TC_RE = /^\s*(\d{1,3}:\d{2}(?::\d{2})?[.,]\d{1,3})\s*-->\s*(\d{1,3}:\d{2}(?::\d{2})?[.,]\d{1,3})/;

function _parseVtt(vtt) {
  const lines = _srtFixMs(vtt).replace(/\r\n?/g, '\n').split('\n');
  const marks = [];
  for (let i = 0; i < lines.length; i++) if (VTT_TC_RE.test(lines[i])) marks.push(i);

  const cues = [];
  for (let k = 0; k < marks.length; k++) {
    const i = marks[k];
    const m = lines[i].match(VTT_TC_RE);
    if (!m) continue;
    // 次のタイムコード行までが本文。末尾に紛れる次キューの通し番号は落とす。
    const body = lines.slice(i + 1, k + 1 < marks.length ? marks[k + 1] : lines.length);
    while (body.length && body[body.length - 1].trim() === '') body.pop();
    if (body.length && /^\d{1,5}$/.test(body[body.length - 1].trim())) body.pop();
    while (body.length && body[body.length - 1].trim() === '') body.pop();
    const text = body.join('\n').trim();
    if (!text) continue;
    const start = _tc2sec(m[1].replace(',', '.'));
    const end   = _tc2sec(m[2].replace(',', '.'));
    if (!(end > start)) continue;   // 壊れた時間のキューは捨てる
    cues.push({ start, end, text });
  }
  return cues;
}

// 行頭に置かない文字 / 行末に置かない文字（日本語の禁則処理）
const JA_NO_START = '、。，．・？！」』）〕］｝〉》”’ゝゞーぁぃぅぇぉっゃゅょゎヵヶァィゥェォッャュョヮ';
const JA_NO_END   = '「『（〔［｛〈《“‘';

// 「いい区切り」の判定に使う。行を切ってよいのは、直前が句読点・閉じ括弧・助詞のとき。
const JA_BREAK_AFTER  = /[、。！？　」』）】]$/;
const JA_MULTI_AFTER  = /(?:から|まで|より|ので|のに|ため|けど|ように|こと)$/;
const JA_SINGLE_AFTER = /[はがをにへとでものや]$/;
const JA_HIRAGANA     = /[ぁ-ゖ]/;

// 上限文字数と「いい区切り」は同時に守れない（区切れる場所は文章側が決めるため、
// 区切りの無い区間が上限より長いと逃げ場がない）。どちらを優先するかを mode で選ぶ。
//   strict   … 上限を必ず守る。区切りが無ければ不自然でも切る
//   balanced … 上限内に区切りが無ければ 1.3倍までは超過を許す（既定）
//   natural  … 区切りが見つかるまで超過する。不自然な改行を作らない
function _wrapJa(t, max, mode) {
  const a = Array.from(t);
  const lines = [];
  let p = 0;

  const isGood = (i) => {
    if (i <= p || i >= a.length) return false;
    if (JA_NO_START.includes(a[i])) return false;   // 次の文字が行頭禁則なら切れない
    const head = a.slice(p, i).join('');
    if (JA_BREAK_AFTER.test(head)) return true;      // 句読点・閉じ括弧のあとは常に切れる
    if (JA_MULTI_AFTER.test(head)) return true;      // から/まで/ので/ように 等
    // 1文字の助詞は語の途中である可能性がある（「防御で|きる」の「で」など）。
    // 次が平仮名なら語が続いていると見て切らない。漢字・カタカナなら文節の境目とみなす。
    if (JA_SINGLE_AFTER.test(head) && !JA_HIRAGANA.test(a[i])) return true;
    return false;
  };
  const isSentenceEnd = (i) => /[。！？]$/.test(a.slice(p, i).join(''));

  while (p < a.length) {
    if (a.length - p <= max) { lines.push(a.slice(p).join('')); break; }

    const hardLimit = Math.min(p + max, a.length - 1);
    const minLen    = Math.max(3, Math.floor(max * 0.4));
    let cut = -1;

    // ① 上限内の文末（。！？）を最優先。ただし極端に短い行は作らない
    for (let i = hardLimit; i > p; i--) {
      if (isGood(i) && isSentenceEnd(i) && (i - p) >= minLen) { cut = i; break; }
    }
    // ② 上限内で最も後ろのいい区切り
    if (cut < 0) for (let i = hardLimit; i > p; i--) if (isGood(i)) { cut = i; break; }
    // ③ 上限内に無い場合、方針に応じて超過を許して探す
    if (cut < 0 && mode !== 'strict') {
      const tol = mode === 'natural' ? a.length - 1 : Math.min(a.length - 1, p + Math.ceil(max * 1.3));
      for (let i = hardLimit + 1; i <= tol; i++) if (isGood(i)) { cut = i; break; }
    }
    // ④ どこにも区切れる場所が無い → 禁則だけ守って強制的に切る
    if (cut < 0) {
      cut = p + max;
      while (cut < a.length && JA_NO_START.includes(a[cut])) cut++;
      if (cut - 1 > p && JA_NO_END.includes(a[cut - 1])) cut--;
      if (cut <= p) cut = p + max;
    }
    lines.push(a.slice(p, cut).join(''));
    p = cut;
  }
  // 1〜2文字だけの行は読みにくいので、超過を許す方針なら前の行にくっつける
  if (mode !== 'strict') {
    for (let i = 1; i < lines.length; i++) {
      if (Array.from(lines[i]).length > 2) continue;
      const merged = lines[i - 1] + lines[i];
      if (Array.from(merged).length <= Math.ceil(max * 1.3)) {
        lines[i - 1] = merged;
        lines.splice(i, 1);
        i--;
      }
    }
  }
  return lines.filter(x => x !== '');
}

function _wrapEn(t, max, mode) {
  const lines = [];
  let cur = '';
  for (const w of t.split(/\s+/)) {
    if (!w) continue;
    if (!cur) { cur = w; continue; }
    if ((cur + ' ' + w).length <= max) cur += ' ' + w;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  // 単語1つが上限を超える場合。strict のみ単語を割って上限を守る。
  if (mode !== 'strict') return lines;
  const out = [];
  for (let l of lines) {
    while (l.length > max) { out.push(l.slice(0, max)); l = l.slice(max); }
    if (l) out.push(l);
  }
  return out;
}

function _wrapText(text, o) {
  const t = String(text).replace(/\s*\n\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
  if (!t) return [];
  const mode = o.wrapMode || 'balanced';
  return /[぀-ヿ一-鿿]/.test(t) ? _wrapJa(t, o.maxCharsJa, mode) : _wrapEn(t, o.maxCharsEn, mode);
}

// 字幕は「時刻が内容そのもの」なので、表示の都合で時間を作り替えてはいけない。
//
// 以前はここで、行数が上限を超えたキューを文字数比で時間分割していた。
// 日本語訳は maxCharsJa×maxLines（既定40文字）を平気で超えるため、ほぼ全ての
// キューが2〜3個に切り刻まれ、その内側の時刻は音声から測った値ではなく
// 文字数で割った推定値になっていた。日本語は動詞が最後に来るので、前半だけ
// 先に出て残りは講師が次の話に移ってから出る。「字幕がずれる」の正体はこれ。
//
// いまは、時間的に十分長いキューだけを分割する。短いキューは分割せず、
// 測った時刻のまま行数を増やして表示する。レイアウトが時刻に合わせる。
// 字幕は「時刻が内容そのもの」なので、表示の都合で開始時刻を動かしてはいけない。
//
// 以前はここで、行数が上限を超えたキューを文字数比で時間分割していた。分割後の
// 時刻は音から測った値ではなく文字数からの推定値になる。だから v52.656 で分割を
// やめた。ところがそのとき「最大行数」の設定を見る処理まで一緒に消してしまい、
// 2行に設定しても3行出るようになった（ユーザーのスクリーンショットで発覚）。
//
// いまは生成の時点で「最大行数 × 1行の文字数」に収めているので、ふつうは超えない。
// それでも超えるのは外から持ち込んだ字幕など。そのときは、そのキュー自身の時間の
// 中だけで分ける。文字数比なので推定は入るが、誤差はそのキューの長さで頭打ちで、
// 前後のキューには一切はみ出さない（内容が丸ごとずれる類の壊れ方はしない）。
function _splitCue(cue, lines, o) {
  const one = () => [{ start: cue.start, end: cue.end, text: lines.join('\n') }];
  const max = Math.max(1, o.maxLines || 1);
  if (lines.length <= max) return one();

  const chunks = [];
  for (let i = 0; i < lines.length; i += max) chunks.push(lines.slice(i, i + max));
  const dur = Math.max(0.1, cue.end - cue.start);
  const total = chunks.reduce((sum, c) => sum + c.join('').length, 0) || 1;
  let t = cue.start;
  return chunks.map((c, i) => {
    const d = dur * (c.join('').length / total);
    const end = (i === chunks.length - 1) ? cue.end : t + d;   // 最後は必ず元の終了時刻
    const out = { start: t, end, text: c.join('\n') };
    t = end;
    return out;
  });
}

// 短すぎて読めないキューを、隣が近ければ結合する。
// ただし結合すると後ろの文が前のキューの開始時刻から出る＝最大0.4秒早く出る。
// 開始時刻が動くので既定では使わない（設定で明示的に有効にしたときだけ）。
function _mergeShortCues(cues, o) {
  const res = [];
  for (const c of cues) {
    const prev = res[res.length - 1];
    if (prev) {
      const gap    = c.start - prev.end;
      const bothShort = (prev.end - prev.start) < o.minDur && (c.end - c.start) < o.minDur;
      if (bothShort && gap >= 0 && gap < 0.4) {
        const joined = _wrapText(prev.text + ' ' + c.text, o);
        if (joined.length <= o.maxLines) {
          prev.end = c.end; prev.text = joined.join('\n');
          continue;
        }
      }
    }
    res.push({ start: c.start, end: c.end, text: c.text });
  }
  return res;
}

function _serializeVtt(cues, position) {
  const setting = position === 'top' ? ' line:8%' : '';
  let out = 'WEBVTT\n\n';
  cues.forEach((c, i) => {
    out += `${i + 1}\n${_sec2tc(c.start)} --> ${_sec2tc(c.end)}${setting}\n${c.text}\n\n`;
  });
  return out;
}

// 元のVTTを設定どおりに作り直す。元ファイルには触らない。
function _reflowVtt(vtt, o, offset) {
  let cues = _parseVtt(vtt);
  if (!cues.length) return vtt;

  let out = [];
  for (const c of cues) {
    const lines = _wrapText(c.text, o);
    if (lines.length) out.push(..._splitCue(c, lines, o));
  }
  if (o.mergeShort) out = _mergeShortCues(out, o);

  for (let i = 0; i < out.length; i++) {
    const nextStart = out[i + 1] ? out[i + 1].start : Infinity;
    let end = out[i].end;
    // maxDur は「話し終わったのに出しっぱなし」を防ぐためのもの。
    // 次のキューがすぐ続く＝まだ喋っている最中なら縮めない。縮めると、
    // まだ喋っている途中で字幕だけ消える（文単位のキューで実際に起きうる）。
    const gap = nextStart - end;
    if (!(gap < 1) && end - out[i].start > o.maxDur) end = out[i].start + o.maxDur;
    if (end - out[i].start < o.minDur) end = Math.min(out[i].start + o.minDur, nextStart);
    out[i].end = Math.max(end, out[i].start + 0.2);
  }
  if (offset) {
    for (const c of out) { c.start = Math.max(0, c.start + offset); c.end = Math.max(0.2, c.end + offset); }
  }
  return _serializeVtt(out, o.position);
}

// 字幕は ::cue ではなく自前のオーバーレイで描く。
// ::cue はブラウザ実装差やOSの字幕設定に上書きされることがあり、
// 文字サイズ・背景の濃さが効かない環境がある（実際に効かなかった）。
// track は mode='hidden' にしてキューだけ生かし、描画は自分で行う。
let _gdSubCueHandler = null;   // cuechange ハンドラ（解除用）
// 直前に描いた内容。無駄な再描画を避けるためだけに持つ。
// null は「まだ描いていない／次は必ず描き直す」。空文字は「字幕なしを描いた」状態で、
// 意味が違う。ここを '' で初期化＆リセットしていたため、字幕をOFFにすると
//   リセット('') → 今回描くべき内容('') → 同じなので描き換えない
// となり、最後に出ていた字幕が画面に残り続けていた。
let _gdSubLastHtml   = null;

function _gdSubOverlayEl(create) {
  const host = _gdContainer;
  if (!host) return null;
  let el = host.querySelector('#vp-sub-overlay');
  if (!el && create) {
    // div にすると `#vpanel-iframe-container > div` の !important 指定に
    // 巻き込まれて全画面に広がるので span を使う
    el = document.createElement('span');
    el.id = 'vp-sub-overlay';
    host.appendChild(el);
  }
  return el;
}

function _gdSubClamp(v, lo, hi, def) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def;
}

// 実際に描画する。設定はすべてインラインstyleで当てるので必ず反映される。
function _gdSubRenderCues() {
  const el = _gdSubOverlayEl(true);
  if (!el) return;
  const o     = subOpts();
  const scale = _gdSubClamp(o.fontScale, 0.3, 3, SUB_OPTS_DEFAULT.fontScale);
  const bg    = _gdSubClamp(o.bgOpacity, 0, 1, SUB_OPTS_DEFAULT.bgOpacity);
  // 画面サイズが変わっても比率を保つため、コンテナの高さから文字サイズを決める
  const h  = _gdContainer?.clientHeight || 0;
  const px = Math.max(9, Math.round((h > 0 ? h * 0.052 : 14) * scale));

  el.style.cssText = 'position:absolute;left:0;right:0;z-index:4;pointer-events:none;'
    + (o.position === 'top' ? 'top:5%;' : 'bottom:6%;')
    + 'display:flex;flex-direction:column;align-items:center;gap:2px;'
    + 'padding:0 4%;box-sizing:border-box;text-align:center;'
    + `font-size:${px}px;line-height:1.35;`;

  const t  = _gdSubTracks[_gdSubIndex];
  const tt = t && t.track && t.track.track;
  let html = '';
  if (_gdSubIndex >= 0 && tt) {
    const esc = x => String(x).replace(/[&<>]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;' }[c]));
    const lines = [];
    const cues = tt.activeCues || [];
    for (let i = 0; i < cues.length; i++) {
      for (const l of String(cues[i].text || '').split('\n')) if (l.trim()) lines.push(l);
    }
    html = lines.map(l =>
      `<span style="display:inline-block;background:rgba(0,0,0,${bg});color:#fff;`
      + `padding:0 .3em;border-radius:2px;text-shadow:0 1px 2px rgba(0,0,0,.85);`
      + `white-space:pre-wrap">${esc(l)}</span>`).join('');
  }
  if (html !== _gdSubLastHtml) { el.innerHTML = html; _gdSubLastHtml = html; }
}

// 選択中のトラックの cuechange を監視する
function _gdSubBindCueRender() {
  if (_gdSubCueHandler) {
    for (const t of _gdSubTracks) {
      const tt = t.track && t.track.track;
      if (tt) try { tt.removeEventListener('cuechange', _gdSubCueHandler); } catch(e) {}
    }
    _gdSubCueHandler = null;
  }
  const t  = _gdSubTracks[_gdSubIndex];
  const tt = t && t.track && t.track.track;
  if (!tt) return;
  _gdSubCueHandler = () => _gdSubRenderCues();
  tt.addEventListener('cuechange', _gdSubCueHandler);
  _gdSubFsSync();
}

// ── 全画面のときだけブラウザ内蔵の字幕表示に切り替える ────────────
// 全画面にすると字幕が消えるという報告。理由:
//   字幕は ::cue が環境ごとに効かないため自前のオーバーレイで描いている。
//   その置き場所は <video> の外（コンテナ）なので、全画面ボタンで <video> だけが
//   全画面レイヤーへ上がると、オーバーレイは下に取り残されて見えなくなる。
//   <video> は置換要素で子要素を持てないので、中へ移すこともできない。
//   iOS では全画面が完全にネイティブ描画で、そもそもDOMを重ねられない。
// 動画プレイヤーの定石は「コンテナごと全画面にする」だが、この画面はブラウザ内蔵の
// コントロール(video.controls=true)を使っており、全画面ボタンは <video> を上げる。
// そこで全画面の間だけ track を showing にして、ブラウザに描かせる。
// 見た目の設定（文字サイズ・背景の濃さ）は効かなくなるが、出ないよりよい。
// 全画面を抜けたら hidden に戻して自前の描画へ戻す。
function _gdSubFsSync() {
  const t  = _gdSubTracks[_gdSubIndex];
  const tt = t && t.track && t.track.track;
  const ov = _gdSubOverlayEl(false);
  const fsEl = document.fullscreenElement || document.webkitFullscreenElement || null;
  // <video> 自体が全画面に上がっているか（iOS は webkitDisplayingFullscreen で分かる）
  const videoFs = !!(_gdVideoEl && (_gdVideoEl.webkitDisplayingFullscreen || fsEl === _gdVideoEl));
  if (!tt) { if (ov) ov.style.display = ''; return; }
  if (videoFs) {
    if (tt.mode !== 'showing') tt.mode = 'showing';
    if (ov) ov.style.display = 'none';        // 二重に出さない
  } else {
    if (tt.mode !== 'hidden') tt.mode = 'hidden';
    if (ov) ov.style.display = '';
    _gdSubRenderCues();
  }
}

// 全画面の出入りを拾う。ブラウザごとにイベント名が違うので全部繋ぐ。
let _gdSubFsBound = false;
function _gdSubBindFullscreen(video) {
  if (!_gdSubFsBound) {
    for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) {
      document.addEventListener(ev, _gdSubFsSync);
    }
    _gdSubFsBound = true;
  }
  if (!video || video._wkFsBound) return;
  // iOS Safari の全画面は document のイベントを出さない
  for (const ev of ['webkitbeginfullscreen', 'webkitendfullscreen']) {
    video.addEventListener(ev, () => setTimeout(_gdSubFsSync, 0));
  }
  video._wkFsBound = true;
}

// ── Google Drive 字幕（サイドカー .srt / .vtt を自動検出 → WebVTT で <track> 表示）──
// 前提: ブラウザの <video> は MP4 に埋め込まれた字幕トラックを Safari 以外まったく表示しない
// （Chromium は demuxer 段階で AVDISCARD_ALL、Gecko は MP4 の text track を生成しない）。
// また <track> が読めるのは WebVTT のみで SRT は不可。したがって
// 「動画と同じDriveフォルダに置いた字幕ファイルを取ってきて VTT に変換して載せる」方式を採る。
// 動画ファイル自体は一切変更しない（再エンコードもDrive上の更新もしない）。
const GD_SUB_LANG_KEY = 'wk_gdSubLang'; // 選択中の字幕（'off' | ラベル）。端末ローカルのみでクラウド同期しない
const GD_SUB_OLD_KEY  = 'wk_gdSubOn';   // v52.602 の ON/OFF キー（移行用）
const GD_SUB_EXT_RE   = /\.(srt|vtt)$/i;
const GD_SUB_MAX      = 6;              // 1動画あたり取得する字幕ファイルの上限
const _gdSubLookup    = new Map();      // 動画fileId -> 候補配列（セッション内キャッシュ）
let   _gdSubLastError = '';             // 直近の探索エラー（wkSubDiag で見る）
let   _gdSubBlobUrls  = [];             // 生成した blob URL（解放用）
let   _gdSubTracks    = [];             // 現在の動画の字幕 [{label, track}]
let   _gdSubIndex     = -1;             // 表示中のインデックス（-1 = OFF）

// 内部都合の _gdSubSelect(-1) が 'off' を焼き付けてしまう不具合があり、
// 一度踏むと以後すべての動画で字幕が出なくなっていた（端末ごとに1つの設定のため）。
// 原因は直したが、すでに焼き付いた端末は消さないと直らないので1回だけ解除する。
// 消すのは表示の好みだけ。動画・ノート等のデータには触れない。
// 意図してオフにしていた人は、もう一度CCを押せば今度は正しく覚える。
const GD_SUB_OFF_FIX_KEY = 'wk_subOffFix_v1';
(function _gdSubClearStuckOff() {
  try {
    if (localStorage.getItem(GD_SUB_OFF_FIX_KEY)) return;
    localStorage.setItem(GD_SUB_OFF_FIX_KEY, '1');
    if (localStorage.getItem(GD_SUB_LANG_KEY) === 'off') {
      localStorage.removeItem(GD_SUB_LANG_KEY);
      console.log('[字幕] 端末に残っていた「字幕オフ」を解除しました（v52.720）');
    }
  } catch(e) {}
})();

// 保存されている選択（ラベル or 'off'）。未設定なら旧キーから移行
function _gdSubPref() {
  try {
    const v = localStorage.getItem(GD_SUB_LANG_KEY);
    if (v != null) return v;
    return localStorage.getItem(GD_SUB_OLD_KEY) === '0' ? 'off' : '';
  } catch(e) { return ''; }
}
function _gdSubSetPref(v) { try { localStorage.setItem(GD_SUB_LANG_KEY, v); } catch(e) {} }

function _gdSubRevoke() {
  if (_gdSubCueHandler) {
    for (const t of _gdSubTracks) {
      const tt = t.track && t.track.track;
      if (tt) try { tt.removeEventListener('cuechange', _gdSubCueHandler); } catch(e) {}
    }
    _gdSubCueHandler = null;
  }
  for (const u of _gdSubBlobUrls) { try { URL.revokeObjectURL(u); } catch(e) {} }
  _gdSubBlobUrls = [];
  _gdSubTracks   = [];
  _gdSubIndex    = -1;
  _gdSubLastHtml = null;
}

async function _driveApiGet(path, token) {
  const res = await fetch(`https://www.googleapis.com/drive/v3/${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Drive API ${res.status}`);
  return res.json();
}

// ファイル名の突き合わせ用の正規化。
// 「01-01- Intro To The Instructional.mp4」と「01-01-_Intro_To_The_Instructional.ja.srt」のように
// 空白/アンダースコア/ハイフン/ドットの表記ゆれがあっても同じ動画の字幕とみなせるようにする。
function _gdSubNorm(s) {
  return String(s).toLowerCase().replace(/[\s　_.\-]+/g, '');
}

// 「動画名.ja.srt」の末尾から言語を切り離して、本体名と言語に分ける。
// 先に言語を外しておかないと、動画名との突き合わせで邪魔になる。
// 言語らしくないもの（"部分2" など）は外さない＝本体名の一部として扱う。
function _gdSubStem(nameNoExt) {
  const m = /\.([A-Za-z]{2,3}(?:-[A-Za-z]{2,4})?)$/.exec(nameNoExt);
  if (m) {
    const code = SUB_LANG_ALIAS[m[1].toLowerCase()] || m[1].toLowerCase();
    return { stem: nameNoExt.slice(0, m.index), lang: code };
  }
  return { stem: nameNoExt, lang: '' };
}

// 字幕ファイルがこの動画のものか判定する。
// 動画をあとからリネームすると、動画名のほうが字幕名より長くなる。
// 「字幕名が動画名で始まるか」だけを見ていると、その瞬間に字幕が行方不明になる
// （実際に起きた: 動画を「Closed Guard 04」→「Closed Guard 04　トップロック…」に
//  変えたら Closed Guard 04.ja.srt が見つからなくなった）。
// どちらが長くても、片方がもう片方の先頭に一致すれば同じ動画のものとみなす。
const _SUB_TAIL_MAX = 12;   // 動画名の後ろに許す余分な文字数
const _SUB_STEM_MIN = 6;    // 逆向き一致で要求する字幕名の最低長（短すぎる名前の誤爆を防ぐ）
function _gdSubMatch(nstem, nbase) {
  if (!nstem || !nbase) return null;
  if (nstem === nbase) return { rem: '' };
  // 字幕名のほうが長い: 動画名 + 余分（言語や連番）
  if (nstem.startsWith(nbase)) {
    const rem = nstem.slice(nbase.length);
    return rem.length <= _SUB_TAIL_MAX ? { rem } : null;
  }
  // 動画名のほうが長い: 動画をリネームした後
  if (nbase.startsWith(nstem)) {
    return nstem.length >= _SUB_STEM_MIN ? { rem: '' } : null;
  }
  return null;
}

// 動画名を取り除いた「残り」から言語を判定する（残りが無ければ言語指定なし）
function _gdSubLabelOf(rem) {
  if (!rem) return { lang: '', label: '字幕' };
  const code = SUB_LANG_ALIAS[rem] || rem;
  if (SUB_LANGS[code]) return { lang: code, label: SUB_LANGS[code] };
  return { lang: rem, label: rem.toUpperCase() };
}

// 動画と同じフォルダから「動画名で始まる .srt / .vtt」をすべて探す
const _gdSubCantRead = () => `Google ドライブを読めなかったので、字幕があるか確かめられませんでした（${_gdSubLastError || '原因不明'}）`;
async function _gdFindSubtitleFiles(fileId, token) {
  if (_gdSubLookup.has(fileId)) return _gdSubLookup.get(fileId);
  let found = [];
  let failed = false;   // 通信に失敗したのか、探した結果ゼロなのかを区別する
  try {
    const meta   = await _driveApiGet(`files/${encodeURIComponent(fileId)}?fields=name,parents`, token);
    const parent = meta?.parents?.[0];
    const base   = String(meta?.name || '').replace(/\.[^.]+$/, '');
    if (parent && base) {
      const nbase = _gdSubNorm(base);
      const q     = `'${parent.replace(/'/g, "\\'")}' in parents and trashed=false`;
      const list  = await _driveApiGet(`files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=1000`, token);
      for (const f of (list?.files || [])) {
        if (!GD_SUB_EXT_RE.test(f.name)) continue;
        const { stem, lang } = _gdSubStem(f.name.replace(GD_SUB_EXT_RE, ''));
        const hit = _gdSubMatch(_gdSubNorm(stem), nbase);
        if (!hit) continue;
        // 言語は末尾の .ja / .en から取る。無ければ残り文字から推測する（従来どおり）
        const info = lang ? _gdSubLabelOf(lang) : _gdSubLabelOf(hit.rem);
        found.push({ id: f.id, name: f.name, ...info });
      }
      // 日本語 → 言語指定なし → その他 の順に並べる
      const rank = x => x.lang === 'ja' ? 0 : x.lang === '' ? 1 : 2;
      found.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
      found = found.slice(0, GD_SUB_MAX);
    }
  } catch(e) {
    failed = true;
    _gdSubLastError = e?.message || String(e);
    console.warn('subtitle lookup failed:', _gdSubLastError);
  }
  // 失敗したものを「字幕なし」として覚えない。
  // 覚えてしまうと、トークン切れや一時的な通信エラーが起きた瞬間から
  // その動画はリロードするまで永久に字幕が出なくなる（原因も見えない）。
  if (!failed) _gdSubLookup.set(fileId, found);
  return found;
}

// ── 字幕が出ない時に、どこで止まっているかを見るための診断 ──
// 「字幕が出ない」には、トークン切れ・フォルダが読めない・名前が合わない・
// 本文が取れない・トラックは出来ているが表示していない、と原因が何段もある。
// 推測で潰さないで済むように、各段の実際の値を出す。コンソールで wkSubDiag()。
window.wkSubDiag = async function() {
  const out = (...a) => console.log('[字幕診断]', ...a);
  const fileId = _gdFileId;
  out('動画fileId:', fileId || '(動画を再生していません)');
  if (!fileId) return '動画を再生してから実行してください';

  const pref = _gdSubPref();
  out('この端末の字幕設定:', pref === 'off' ? "★'off'（これだと全動画で出ません）"
    : pref ? `'${pref}' を優先` : '未設定（自動で先頭を選ぶ）');
  out('選択中インデックス:', _gdSubIndex, _gdSubIndex < 0 ? '★OFF' : '');

  const token = window.getDriveTokenIfAvailable?.();
  out('Driveトークン:', token ? `あり(${String(token).length}文字)` : '★なし');
  if (!token) return 'Driveトークンがありません。動画を一度再生し直してください';

  out('キャッシュ:', _gdSubLookup.has(fileId)
    ? `あり（${_gdSubLookup.get(fileId).length}件）` : 'なし（今から探します）');
  if (_gdSubLastError) out('直近の探索エラー:', _gdSubLastError);

  // 1) 動画そのものが読めるか
  let meta = null;
  try {
    meta = await _driveApiGet(`files/${encodeURIComponent(fileId)}?fields=name,parents`, token);
    out('動画ファイル名:', meta?.name, '/ 親フォルダ:', meta?.parents?.[0] || '★取得できず');
  } catch (e) { out('★動画の情報が取れません:', e?.message || e); return '動画の情報が取れません'; }

  const parent = meta?.parents?.[0];
  const base   = String(meta?.name || '').replace(/\.[^.]+$/, '');
  if (!parent) return '親フォルダが取れません（共有ドライブの権限かもしれません）';

  // 2) 同じフォルダの中身が読めるか
  let list = null;
  try {
    const q = `'${parent.replace(/'/g, "\\'")}' in parents and trashed=false`;
    list = await _driveApiGet(`files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=1000`, token);
    out('同フォルダのファイル数:', (list?.files || []).length);
  } catch (e) { out('★フォルダが読めません:', e?.message || e); return 'フォルダが読めません'; }

  // 3) どれが字幕として拾われ、どれがなぜ落ちたか
  const nbase = _gdSubNorm(base);
  out('動画名の正規化:', nbase);
  const hit = [], miss = [];
  for (const f of (list?.files || [])) {
    if (!GD_SUB_EXT_RE.test(f.name)) continue;               // そもそも字幕拡張子でない
    const { stem, lang } = _gdSubStem(f.name.replace(GD_SUB_EXT_RE, ''));
    const nstem = _gdSubNorm(stem);
    const m = _gdSubMatch(nstem, nbase);
    if (!m) { miss.push([f.name, `名前が動画と一致しない（字幕:${nstem} / 動画:${nbase}）`]); continue; }
    hit.push([f.name, (lang ? _gdSubLabelOf(lang) : _gdSubLabelOf(m.rem)).label]);
  }
  out(`字幕として採用: ${hit.length}件`); hit.forEach(([n, l]) => out('   ✓', n, `(${l})`));
  if (miss.length) { out(`除外した字幕ファイル: ${miss.length}件`); miss.forEach(([n, r]) => out('   ✗', n, '—', r)); }
  if (!hit.length) return '同じフォルダに、この動画名で始まる字幕ファイルがありません';

  // 4) 本文が実際に取れるか（プロキシ経由）
  const first = (list.files || []).find(f => f.name === hit[0][0]);
  try {
    const res  = await fetch(`/api/drive?fileId=${encodeURIComponent(first.id)}&token=${encodeURIComponent(token)}`);
    const text = res.ok ? _gdSubDecode(await res.arrayBuffer()) : '';
    out('本文の取得:', res.ok ? `OK (${text.length}文字)` : `★HTTP ${res.status}`);
    if (res.ok) out('字幕として読める形式か:', _looksLikeSrt(text) ? 'はい' : '★いいえ（中身が壊れています）');
  } catch (e) { out('★本文が取れません:', e?.message || e); }

  // 5) いま画面に付いているトラックの状態
  out('トラック数:', _gdSubTracks.length, '/ 選択中:', _gdSubIndex);
  _gdSubTracks.forEach((t, i) => out(`   [${i}]`, t?.cand?.name, 'mode=' + (t?.track?.track?.mode || '?')));
  return '診断おわり（上の [字幕診断] の行を見せてください）';
};

// UTF-8（BOM有無）優先、化けたら Shift_JIS を試す（Windows製SRTはCP932のことがある）
function _gdSubDecode(buf) {
  const bytes = new Uint8Array(buf);
  if (bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
    return _cjkJoin(new TextDecoder('utf-8').decode(bytes.subarray(3)));
  }
  const utf8 = new TextDecoder('utf-8').decode(bytes);
  if (utf8.includes('\uFFFD')) {
    try {
      const sjis = new TextDecoder('shift_jis').decode(bytes);
      if (!sjis.includes('\uFFFD')) return _cjkJoin(sjis);
    } catch(e) {}
  }
  return _cjkJoin(utf8);
}

// 音声認識（AssemblyAI）の日本語の SRT は、語のかけらを半角の空白でつないで返す
// （「ショ ル ダ ーブ リ ッ ジ」）。日本語・中国語の文字（かな・漢字・全角の記号）の
// 隣の半角の空白だけを取る。英語の語どうしの空白と、韓国語（ハングルは対象外）は触らない。
// 読むたびに直すだけで、Drive の字幕ファイルは書き換えない。
const _CJK = '\u3000-\u30ff\u3400-\u9fff\uf900-\ufaff\uff00-\uffef';
const _CJK_AFTER  = new RegExp('([' + _CJK + ']) +(?=\\S)', 'g');
const _CJK_BEFORE = new RegExp('(\\S) +(?=[' + _CJK + '])', 'g');
function _cjkJoin(text) {
  if (!text || !/[\u3040-\u30ff\u3400-\u9fff]/.test(text)) return text;
  return text.replace(_CJK_AFTER, '$1').replace(_CJK_BEFORE, '$1');
}
window._cjkJoin = _cjkJoin;

// SRT → WebVTT（ブラウザは WebVTT しか解釈しない）
function _srtToVtt(text) {
  let t = _srtFixMs(text).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (/^WEBVTT/.test(t.trimStart())) return t;          // すでにVTTならそのまま
  t = t.replace(/(\d{1,2}:\d{2}(?::\d{2})?),(\d{1,3})/g, '$1.$2');   // 00:00:01,500 → 00:00:01.500
  // 時間桁が無い mm:ss.mmm 形式には 00: を補う（VTTはどちらも可だが揃えておく）
  t = t.replace(/^(\d{2}:\d{2}\.\d{1,3})\s*-->\s*(\d{2}:\d{2}\.\d{1,3})/gm, '00:$1 --> 00:$2');
  return 'WEBVTT\n\n' + t.trim() + '\n';
}

// ファイル名に言語表記が無い字幕は中身から日本語/英語を判定してラベルを補正する
function _gdSubRefineLabel(cand, vtt) {
  if (cand.lang) return;
  const body = vtt.replace(/^WEBVTT[\s\S]*?\n\n/, '');
  if (/[぀-ヿ一-鿿]/.test(body))       { cand.lang = 'ja'; cand.label = SUB_LANGS.ja; }
  else if (/[A-Za-z]{3,}/.test(body))  { cand.lang = 'en'; cand.label = SUB_LANGS.en; }
}

// want: いま作ったばかりの字幕ファイル名。渡すとそれを選んだ状態で載せる。
async function _gdAttachSubtitle(video, fileId, token, want) {
  const cands = await _gdFindSubtitleFiles(fileId, token);
  if (!cands.length) return;
  if (_gdVideoEl !== video || !video.isConnected) return;   // 待っている間に別動画へ切替済み

  // 候補をすべて取得（字幕ファイルは数十KB程度なので並列で取り切る）
  const loaded = await Promise.all(cands.map(async c => {
    try {
      // 字幕本文も動画と同じ同一オリジンプロキシ経由で取る（CORS・認証の追加対応が不要）
      const res = await fetch(`/api/drive?fileId=${encodeURIComponent(c.id)}&token=${encodeURIComponent(token)}`);
      if (!res.ok) throw new Error(`fetch ${res.status}`);
      const vtt = _srtToVtt(_gdSubDecode(await res.arrayBuffer()));
      _gdSubRefineLabel(c, vtt);
      return { cand: c, vtt };
    } catch(e) {
      console.warn('subtitle fetch failed:', c.name, e?.message || e);
      return null;
    }
  }));
  if (_gdVideoEl !== video || !video.isConnected) return;

  _gdSubRevoke();
  const opts   = subOpts();
  const offset = _subOffsetGet(fileId);
  for (const item of loaded) {
    if (!item) continue;
    const url = URL.createObjectURL(new Blob([_reflowVtt(item.vtt, opts, offset)], { type: 'text/vtt' }));
    _gdSubBlobUrls.push(url);
    const track = document.createElement('track');
    track.kind    = 'subtitles';
    track.label   = item.cand.label;
    track.srclang = item.cand.lang || 'ja';
    track.src     = url;
    video.appendChild(track);
    // rawVtt を持っておくと、設定変更時に取得し直さず整形だけやり直せる
    _gdSubTracks.push({ id: item.cand.id, label: item.cand.label, name: item.cand.name, track, rawVtt: item.vtt, url });
  }
  _gdSubRenderCues();
  if (!_gdSubTracks.length) return;
  _gdSubBindFullscreen(video);   // 全画面の出入りを拾えるようにする

  // いま作った字幕(want)があるならそれを選ぶ。
  // 端末の記憶は「前に見ていたもの」で、'off' や別の言語が入っていることがある。
  // その場合、字幕を作った直後でも何も出ないまま終わる（作ったのに出ない、の原因）。
  // 作った本人の意思のほうが新しいので、記憶より優先し、記憶も更新する。
  // 記憶に書くのは実在するラベルだけ。ここから 'off' を焼き付けることはない。
  let idx = want ? _gdSubTracks.findIndex(t => t.name === want) : -1;
  if (idx >= 0) {
    _gdSubSetPref(_gdSubTracks[idx].label || '');
  } else {
    // 前回選んだ字幕を復元。見つからなければ先頭（＝日本語優先の並び順）
    const pref = _gdSubPref();
    idx = pref === 'off' ? -1 : _gdSubTracks.findIndex(t => t.label === pref);
    if (pref !== 'off' && idx < 0) idx = 0;
  }
  // track追加直後は textTracks が未反映のことがあるため次tickでモードを確定させる
  setTimeout(() => _gdSubSelect(idx), 0);
}

// 再生中の動画に字幕を載せ直す（生成直後など）。
// want は「いま作ったファイル名」。渡すとそれを選んだ状態で出す。
async function _gdSubReload(fileId, token, want) {
  if (!_gdVideoEl || _gdFileId !== fileId) return;
  document.getElementById('vp-sub-ui')?.remove();
  _gdSubRevoke();
  _gdVideoEl.querySelectorAll('track').forEach(el => el.remove());
  await _gdAttachSubtitle(_gdVideoEl, fileId, token, want);
}

// idx番目だけを表示。-1 で全OFF
// persist: この選択を「次からもこれ」として端末に覚えるか。
//   覚える設定は動画ごとではなく端末ごとに1つしかない。つまり一度でも 'off' を
//   書くと、以後すべての動画で字幕が出なくなる。だから覚えるのは
//   CCボタンを押した時だけにする。トラックの作り直しや削除など内部都合で
//   呼ばれた時にうっかり 'off' を焼き付けない（実際に焼き付く経路があった）。
function _gdSubSelect(idx, persist) {
  _gdSubIndex = idx;
  _gdSubTracks.forEach((t, i) => {
    const tt = t.track.track;   // HTMLTrackElement.track → TextTrack
    // 'showing' にするとブラウザが自前で描画してしまい、見た目の制御が効かない。
    // 'hidden' はキューは有効で描画されないので、表示は _gdSubRenderCues が行う。
    if (tt) tt.mode = (i === idx) ? 'hidden' : 'disabled';
  });
  // トラックが1つも無い状態の -1 は「ユーザーが消した」ではなく単に未読込なので覚えない
  if (persist && _gdSubTracks.length) {
    _gdSubSetPref(idx < 0 ? 'off' : (_gdSubTracks[idx]?.label || ''));
  }
  _gdSubBindCueRender();
  _gdSubLastHtml = null;      // 切替時は必ず描き直す（OFFで消すためにも null にする）
  _gdSubRenderCues();
  window.wkSubMenuSync?.();   // ⚙メニュー・設定パネルを開いていれば印を合わせる
}

// 映像の上に CC / ⚙ は置かない（v52.915・オーナー決定）。
// YouTube本体の CC / 設定と上下2つ並んでしまい、どちらが何か分からなくなる。
// 字幕の切替と設定は、動画の下のバーの ⚙ メニューから入る（vpTogMoreMenu）。

// ═══ YouTube動画の字幕 ═══════════════════════════════════════════
// Drive動画と違い、YouTubeには「動画と同じフォルダに置いたSRT」も、音声だけを
// 取り出してASRに掛ける手段も無い（再生はYouTubeのiframeの中で起きる）。そこで:
//   生成 … Gemini に YouTube の URL を渡して書き起こさせる（Driveの「AIに見せる」
//          方式と同じ経路。長尺では時刻がズレることがあるのも同じ）
//   保存 … Firestore の users/<uid>/data/ytsub_<ytId>（1動画＝1ドキュメント）
//   表示 … iframe の上に自前のオーバーレイを重ね、YT.Player の再生位置で描く
//
// 【データ設計と安全方針】
//  - videos ドキュメント（全動画が1つの塊で入る）には絶対に書かない。字幕は1本で
//    数万文字あり、そこへ入れると保存のたび全体が膨らんで Firestore の1MB上限に
//    近づく＝全動画の保存が丸ごと落ちる事故になりうる。だから動画1本ごとに
//    独立したドキュメントへ分ける（プレイヤー位置 data/playback と同じ考え方）。
//  - 書き込みは常に { merge:true } で tracks.<言語> のキーだけを触る。他の言語も
//    他端末が作った字幕も消さない。字幕を削除する経路はそもそも作らない。
//  - 空・壊れたSRTは保存しない（_looksLikeSrt を通らないものは書き込み前に弾く）。
//  - 読み込みに失敗しても「字幕が出ない」だけ。既存データには一切触れない。
const YT_SUB_PREFIX   = 'ytsub_';
const YT_SUB_PREF_KEY = 'wk_ytSubLang';   // 'off' | 'ja' | 'orig'（端末ローカルのみ・同期しない）
const _ytSubDocs = new Map();             // ytId -> ドキュメントの中身 | null（読んだが無い）

function _ytSubRef(ytId) {
  const uid = window._firebaseCurrentUser?.()?.uid;
  if (!uid || !ytId || !window.firebase?.firestore) return null;
  try {
    return window.firebase.firestore()
      .collection('users').doc(uid).collection('data').doc(YT_SUB_PREFIX + ytId);
  } catch (e) { return null; }
}

async function _ytSubFetch(ytId, force) {
  if (!ytId) return null;
  if (!force && _ytSubDocs.has(ytId)) return _ytSubDocs.get(ytId);
  const ref = _ytSubRef(ytId);
  if (!ref) return null;
  try {
    const snap = await ref.get();
    const d = snap.exists ? (snap.data() || null) : null;
    _ytSubDocs.set(ytId, d);
    return d;
  } catch (e) {
    // 失敗を「字幕なし」として覚えない（覚えるとリロードするまで永久に出なくなる）
    console.warn('[ytsub] 読込に失敗:', e?.message || e);
    return null;
  }
}

// 保存。tracks.<言語> のキーだけを足す／差し替える。他は触らない。
// Firestoreの1ドキュメントは1MBまで。2時間の教則でも日本語字幕は150KB程度なので
// 通常は当たらないが、当たると保存が丸ごと失敗するので手前で分かる形で止める。
const YT_SUB_MAX_CHARS = 700000;

// 保存済みのYouTube字幕を1言語だけ消す。
//
// Driveの字幕には「🗑 ゴミ箱へ」があるのに、YouTube側だけ削除経路が無かった。
// そのため一度おかしな字幕が保存されると、二度と取り除けない。さらに
// 「💬 字幕生成」で別の言語を頼むと、そのおかしな字幕を元に翻訳する経路
// （canTranslate）に入るので、作り直しても同じ欠けた内容が再生産され続ける。
// 消せるようにして初めて作り直しが意味を持つ。
//
// データの扱い: 消すのは tracks.<言語> の1キーだけ。ドキュメントごと消さない。
// 他の言語・他端末の字幕には触れない。呼ぶのは⚙の一覧のボタンだけで、
// 言語名を出した確認を必ず通す。
async function _ytSubDelete(ytId, lang) {
  const ref = _ytSubRef(ytId);
  if (!ref) throw new Error('ログインが必要です');
  const FV = window.firebase?.firestore?.FieldValue;
  if (!FV) throw new Error('削除に対応していません');
  await ref.set({ tracks: { [lang]: FV.delete() }, updatedAt: new Date().toISOString() }, { merge: true });
  // 手元のキャッシュからも外す（消えたのに一覧へ出続けないように）
  const cur = _ytSubDocs.get(ytId);
  if (cur && cur.tracks) {
    const tracks = { ...cur.tracks };
    delete tracks[lang];
    _ytSubDocs.set(ytId, { ...cur, tracks });
  }
}

window.wkYtSubDelete = async function(lang) {
  const ytId = _ytSubId;
  const t = _ytSubTracks.find(x => x.lang === lang);
  if (!ytId || !t) { window.toast?.('対象の字幕が見つかりません'); return; }
  if (!confirm(`この動画の「${t.label}」の字幕を削除します。\n\nこの動画のこの言語だけを消します（他の言語・他の動画には影響しません）。\n元に戻せません。作り直すには「AI」の「字幕生成」を押してください。`)) return;
  try {
    await _ytSubDelete(ytId, lang);
    window.toast?.(`🗑 「${t.label}」の字幕を削除しました`);
    await _ytSubRefreshNow(ytId);
    window.wkSubOptsRender?.();
  } catch (e) {
    window.toast?.('⚠️ 字幕の削除に失敗: ' + (e?.message || e));
  }
};

// 生成した字幕そのものを手元に取り出す（読むだけ・何も書き換えない）。
//
// 「後半だけズレる」のような症状は、画面を見ても原因が分からない。
// 保存されたSRTの時刻そのものを見れば、どこから・どれだけ狂ったかが1手で分かる。
// これまで YouTube の生成字幕は Firestore の中にしか無く、取り出す手段が無かった。
window.wkYtSubSave = function(lang) {
  const t = _ytSubTracks.find(x => x.lang === lang);
  if (!t || !t.srt) { window.toast?.('対象の字幕が見つかりません'); return; }
  const v = (window.videos || []).find(x => _vYtId(x) === _ytSubId);
  const base = String(v?.title || _ytSubId || 'subtitle').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([t.srt], { type: 'text/plain;charset=utf-8' }));
  a.download = `${base}.${lang}.srt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  window.toast?.('⬇ 字幕ファイルを保存しました');
};

async function _ytSubStore(ytId, lang, srt, meta) {
  if (!_looksLikeSrt(srt)) throw new Error('字幕として成立していないため保存を中止しました');
  if (srt.length > YT_SUB_MAX_CHARS) throw new Error('字幕が大きすぎて保存できません');
  const ref = _ytSubRef(ytId);
  if (!ref) throw new Error('ログインが必要です');
  const entry = { srt, chars: srt.length, updatedAt: new Date().toISOString(), ...(meta || {}) };
  await ref.set({ ytId, tracks: { [lang]: entry }, updatedAt: entry.updatedAt }, { merge: true });
  const cur = _ytSubDocs.get(ytId) || {};
  _ytSubDocs.set(ytId, { ...cur, ytId, tracks: { ...(cur.tracks || {}), [lang]: entry } });
  return entry;
}

const _ytSubLangLabel = (lang, e) =>
  // 'ytcc' は YouTube の字幕をそのまま入れた置き場所。名前は元の言語で出す。
  (lang === 'orig' || lang === 'ytcc')
    ? (e?.srcLang ? _langLabel(e.srcLang) : (lang === 'ytcc' ? 'YouTubeの字幕' : '原語'))
    : _langLabel(lang);

// ドキュメント → 表示・利用できる字幕の一覧（日本語を先頭に）
function _ytSubList(doc) {
  const tr = (doc && doc.tracks && typeof doc.tracks === 'object') ? doc.tracks : {};
  return Object.entries(tr)
    .filter(([, e]) => e && typeof e.srt === 'string' && _looksLikeSrt(e.srt))
    .map(([lang, e]) => ({ lang, label: _ytSubLangLabel(lang, e), srt: e.srt,
                           via: e.via || '', updatedAt: e.updatedAt || '' }))
    .sort((a, b) => (b.lang === 'ja') - (a.lang === 'ja'));
}

// ── 表示（iframeの上に重ねる）────────────────────────────────
// YouTubeのプレイヤーはiframeの中なので <track> は使えない。再生位置を
// YT.Player から読み、いま出すべきキューを自分で選んで描く。
// 整形（折り返し・最短/最長表示・位置）はDrive字幕と同じ _reflowVtt を通すので、
// 設定画面の見た目の設定がそのまま効く。
//
// 【字幕の選択は1箇所に集約する】
// この画面には字幕が2系統ある: YouTube純正のCCと、このアプリが作った生成字幕。
// 別々のボタンで別々に付け外しできると、両方出て重なるうえ「いま何を見ているか」
// が画面から分からない。そこで候補を1本のリストにまとめ、CCボタンを押すたびに
//   OFF → 生成:日本語 → 生成:原語 → YT:English → … → OFF
// と巡回する。選択は常にボタンのラベルに出し、⚙のパネルには一覧を出す。
// 出るのは必ず1つだけ（生成を選べば純正を切り、純正を選べばオーバーレイを消す）。
let _ytSubId       = null;   // いま字幕を載せているYouTube動画のID
let _ytSubTracks   = [];     // 生成字幕 [{lang,label,srt,rawVtt,cues}]
let _ytCcTracks    = [];     // YouTube純正 [{code,label,raw}]
let _ytSubSel      = 'off';  // 選択中のキー 'off' | 'gen:<言語>' | 'yt:<言語コード>'
let _ytSubPicked   = false;  // この動画でユーザーが自分で選び直したか
let _ytSubRaf      = null;
let _ytSubLastTick = 0;
let _ytSubLastCc   = 0;      // 純正字幕の状態を最後に確かめた時刻
let _ytSubLastHtml = null;   // null =「まだ描いていない／次は必ず描き直す」。'' は「字幕なしを描いた」
let _ytSubToken    = 0;      // 非同期の取得が古くなったかの判定用
let _ytSubHostEl   = null;   // オーバーレイを置いている器（毎フレーム探し直さない）
let _ytCcMod       = '';     // 純正字幕で実際に反応したモジュール名（'captions' | 'cc'）
let _ytCcPlayed    = false;  // この動画で一度でも再生が始まったか（字幕モジュールは再生後に用意される）
let _ytCcFound     = false;  // 純正トラックの一覧を取れたか（空＝字幕無しも「取れた」）
let _ytCcTries     = 0;      // 純正トラックを探した回数

// 端末に覚えている選択。v52.735 では 'ja' / 'orig' だったので 'gen:' を補う。
function _ytSubPref() {
  let v = '';
  try { v = localStorage.getItem(YT_SUB_PREF_KEY) || ''; } catch (e) {}
  if (!v) return '';
  return (v === 'off' || v.includes(':')) ? v : 'gen:' + v;
}
// 覚えるのはユーザーが選んだ時だけ。内部都合の付け外しで 'off' を焼き付けない
// （Drive字幕で実際にそれが起きて、全動画で字幕が出なくなったことがある）。
function _ytSubSetPref(v) { try { localStorage.setItem(YT_SUB_PREF_KEY, v); } catch (e) {} }

// ── YouTube純正のCC（IFrame APIの字幕モジュール）────────────
// 公式ドキュメントに載っていないAPIなので、取れなければ「純正は候補に出ない」
// だけで済むように、どの関数も失敗しても投げない作りにする。
const YT_CC_MODULES = ['captions', 'cc'];   // HTML5プレイヤーは 'captions'、旧いものは 'cc'
const YT_CC_MAX_TRIES = 40;                 // 2秒ごと＝約80秒まで探し続ける

// 「English (auto-generated)」のような名前から、言語名だけを取り出す。
// 自動生成かどうかは別に持つ（名前に混ぜると、並べたときに区別が読み取りにくい）。
function _ytCcName(t) {
  const raw = String(t.displayName || t.languageName || t.languageCode || '').trim();
  const name = raw.replace(/\s*[（(](?:auto-generated|自動生成|automatic)[）)]\s*/i, '').slice(0, 24);
  return name || '字幕';
}
// YouTubeが自動で作った字幕か。kind:'asr' が正。vss_id の 'a.' も同じ意味なので両方見る。
function _ytCcAuto(t) {
  return String(t.kind || '') === 'asr' || /^a\./.test(String(t.vss_id || ''));
}

// 純正トラックの一覧を取りに行く。取れたら true。
// getOptions() に 'captions' が並ぶのを待ってはいけない（実機では空のまま返ることがあり、
// それを条件にすると getOption を一度も呼ばずに終わる＝純正が永久に候補に出ない）。
// モジュール名を決め打ちせず、返事があった方を採用する。
function _ytCcRead() {
  const mods = _ytCcMod ? [_ytCcMod] : YT_CC_MODULES;
  for (const m of mods) {
    let list = null;
    try { list = _ytPlayer?.getOption?.(m, 'tracklist'); } catch (e) {}
    if (!Array.isArray(list)) continue;
    _ytCcMod = m;
    // 空で返ってきた直後に「この動画に字幕は無い」と決めない。
    // モジュールが用意されきる前は空の配列が返ることがあり、そこで確定すると
    // 実際には字幕がある動画で「字幕なし」と言い続けることになる（オーナー報告）。
    // 再生が始まる前の空配列は「まだ分からない」。再生前に確定させると、
    // 止めたまま置いておいた動画で「字幕なし」と覚えてしまう。
    if (!list.length && (!_ytCcPlayed || _ytCcTries < 10)) return false;
    _ytCcTracks = list
      .map(t => ({ code: String(t.languageCode || t.vss_id || ''), label: _ytCcName(t),
                   auto: _ytCcAuto(t), raw: t }))
      .filter(t => t.code);
    return true;
  }
  return false;
}

// 字幕モジュールを読ませる（再生が始まるまで用意されないことがある）
function _ytCcLoadModules() {
  for (const m of YT_CC_MODULES) { try { _ytPlayer?.loadModule?.(m); } catch (e) {} }
}

function _ytCcCurCode() {
  if (!_ytCcMod) return '';
  try { const t = _ytPlayer?.getOption?.(_ytCcMod, 'track'); return String(t?.languageCode || ''); }
  catch (e) { return ''; }
}

// いま出ている純正トラックの「何語か・自動生成か」。分からなければ空。
function _ytCcCurInfo() {
  let t = null;
  try { t = _ytCcMod ? _ytPlayer?.getOption?.(_ytCcMod, 'track') : null; } catch (e) {}
  const code = String(t?.languageCode || '');
  if (!code) {
    // プレイヤーが答えないときは、見つかっている一覧から探す
    const cur = _ytCcTracks.find(x => x.code === _ytCcCurCode());
    return cur ? `${cur.label} · ${cur.auto ? '自動生成' : '元から入っている字幕'}` : '';
  }
  const name = String(t.languageName || t.displayName || '') || _langLabel(code);
  return `${name} · ${_ytCcAuto(t) ? '自動生成' : '元から入っている字幕'}`;
}

function _ytCcSet(track) {
  if (!_ytCcMod) return false;
  try { _ytPlayer.setOption(_ytCcMod, 'track', track || {}); return true; } catch (e) { return false; }
}

// 選択どおりに純正字幕を合わせる。生成字幕を出している間は純正を必ず切る
// （両方出ると画面で重なって読めない。これが「表示が混ざる」の正体）。
function _ytSubEnforceCc() {
  if (_ytCcWanted) return;        // 自分で「出す」を押したものは触らない
  const cur = _ytSubCur();
  if (cur && cur.kind === 'yt') {
    if (_ytCcCurCode() !== cur.track.code) _ytCcSet(cur.track.raw);
    return;
  }
  if (cur) {                       // 生成字幕を出している間は純正を切る（重なって読めない）
    if (_ytCcCurCode()) _ytCcSet(null);
    return;
  }
  // どれも出していないとき。YouTube側の字幕も消す。
  // 「字幕なし」なのに YouTube の字幕だけ残るのが、いちばん分からない状態だった。
  if (_ytCcCurCode()) _ytCcSet(null);
}

// YouTube側のCCボタンで出ている字幕を、こちらの選択に映す。
// ユーザーが⚙で選んでいない間だけ。画面に出ているものと⚙の●がずれないようにする。
function _ytSubAdoptCc() {
  if (_ytSubPicked) return;
  const cur = _ytSubCur();
  if (cur && cur.kind === 'gen') return;     // 生成字幕を出している最中は触らない
  const code = _ytCcCurCode();
  const key  = code ? 'yt:' + code : 'off';
  if (key === _ytSubSel) return;
  if (key !== 'off' && !_ytSubSources().some(x => x.key === key)) return;
  _ytSubSel = key;
  window.wkSubMenuSync?.();
  window.wkSubOptsRender?.();
}

// 純正トラックは、モジュールが用意されるまで（多くは再生が始まるまで）取れない。
// タイマーで数回だけ見るのでは足りなかったので、描画ループの見張り（2秒ごと）から
// 見つかるまで呼び続ける。見つかったらボタンと⚙の一覧を描き直す。
function _ytCcSeek() {
  if (_ytCcFound || _ytCcTries >= YT_CC_MAX_TRIES) return;
  _ytCcTries++;
  if (_ytCcTries === 1 || _ytCcTries === 3 || _ytCcTries === 8) _ytCcLoadModules();
  if (!_ytCcRead()) return;
  _ytCcFound = true;
  // 覚えている選択が純正で、それが今回見つかったなら復元する
  // （ユーザーがこの動画で選び直していない場合だけ）
  const pref = _ytSubPref();
  if (!_ytSubPicked && pref.startsWith('yt:') && _ytSubSources().some(s => s.key === pref)) {
    _ytSubSel = pref;
  }
  window.wkSubMenuSync?.();
  window.wkSubOptsRender?.();
  console.log('[ytsub] YouTube側の字幕:', _ytCcTracks.length + '件',
              _ytCcTracks.map(t => t.code).join(',') || '(なし)', '/ モジュール:', _ytCcMod);
}

// 純正字幕が候補に出ない時に、どこで止まっているかを見るための診断
window.wkYtCcDiag = function() {
  const out = (...a) => console.log('[YT字幕診断]', ...a);
  const safe = (fn) => { try { return fn(); } catch (e) { return '例外: ' + (e?.message || e); } };
  out('プレイヤー:', _ytPlayer ? 'あり' : '★なし', '/ 再生位置:', safe(() => _ytPlayer?.getCurrentTime?.()));
  out('getOptions():', JSON.stringify(safe(() => _ytPlayer?.getOptions?.())));
  for (const m of YT_CC_MODULES) {
    const l = safe(() => _ytPlayer?.getOption?.(m, 'tracklist'));
    out(`getOption('${m}','tracklist'):`, Array.isArray(l)
      ? l.length + '件 ' + JSON.stringify(l.map(t => t.languageCode || t.vss_id))
      : JSON.stringify(l));
    out(`getOption('${m}','track'):`, JSON.stringify(safe(() => _ytPlayer?.getOption?.(m, 'track'))));
  }
  out('採用モジュール:', _ytCcMod || '★未特定', '/ 探した回数:', _ytCcTries, '/ 見つかった:', _ytCcFound);
  out('候補:', _ytSubSources().map(s => s.key).join(', ') || 'なし', '/ 選択:', _ytSubSel);
  out('再生を始めてから、もう一度 wkYtCcDiag() を実行すると変わることがあります');
  return '診断おわり（上の [YT字幕診断] の行を見せてください）';
};

// ── 字幕の候補（生成＋純正）と選択 ──────────────────────────
function _ytSubSources() {
  return [
    ..._ytSubTracks.map(t => ({ key: 'gen:' + t.lang, kind: 'gen', label: t.label, from: '生成字幕', track: t })),
    ..._ytCcTracks.map(t  => ({ key: 'yt:' + t.code,  kind: 'yt',  label: t.label, from: 'YouTube', track: t })),
  ];
}
function _ytSubCur() { return _ytSubSources().find(s => s.key === _ytSubSel) || null; }

function _ytSubSetSel(key, byUser) {
  _ytSubSel = key || 'off';
  if (byUser) { _ytSubPicked = true; _ytSubSetPref(_ytSubSel); }
  // null にして「前回と同じだから描き直さない」判定を必ず外す。
  // '' を入れると、消したいのに「前回も空」とみなされて前の字幕が残る。
  _ytSubLastHtml = null;
  _ytSubPaint('');         // 生成字幕ならこのあとtickがすぐ描き直す
  _ytSubEnforceCc();
  window.wkSubMenuSync?.();
  window.wkSubOptsRender?.();   // ⚙を開いていれば一覧のチェックも更新
}

// ⚙の一覧から直接選ぶ
window.wkYtSubPick = function(key) { _ytSubSetSel(key, true); };

// ── 字幕の選択肢を1つにまとめる ────────────────────────────
// Drive動画（_gdSubTracks）と YouTube動画（生成字幕 + YouTube自身の字幕）で
// 持ち方が違うが、画面に出すときは同じ1つの一覧にする。
// 画面側（⚙メニュー・設定パネル）は _subChoices() だけを見て、
// _gdSubTracks / _ytSubSources を直接読まない。
// src: 'wk' = WAZA KIMURA が作った字幕 ／ 'yt' = YouTube自身の字幕
const SUB_SRC_LABEL = { wk: 'WAZA KIMURA生成', yt: 'YouTube' };

// どうやって作った字幕かの一言。オーナーが見て意味の分かる言葉にする。
// アプリの字幕の説明。
// 「YouTubeの字幕から作成」のような材料の出どころは書かない（オーナー
// 「紛らわしい。アプリがオリジナルで生成した字幕だと分かりやすく言え」）。
// 例外は、時刻がAIの推測のもの（＝合わない字幕）。そこだけは黙って出さない。
function _subGenNote(t) {
  if (!t) return 'このアプリが作った字幕';
  const ai  = String(t.via || '') === 'gemini';
  const how = ai ? 'このアプリが作った字幕（時刻はAIの推測）' : 'このアプリが作った字幕';
  return how + (t.updatedAt ? ' · ' + String(t.updatedAt).slice(0, 10) : '');
}

// 「YouTube側の字幕を探しています」は出さない（v52.945・オーナー「日本語が
// おかしいだろいらんよ」）。探している最中かどうかは、字幕が出てきた時点で
// 行が増えることで分かる。途中経過を文章で説明しない。

// YouTube自身の字幕を取り込める状態か。
// すでに純正トラックが候補にある／YouTubeの字幕から作った字幕が入っている動画では出さない。
// いま何が起きているかを、オーナーにだけ1行で見せる。
// 「なんで出ないんだ」を推測で直すのをやめるため、画面に答えを出させる。
function _subStateLine() {
  const parts = [];
  parts.push('プレイヤー: ' + (_ytCcMod || 'モジュール未特定')
    + ' / 一覧 ' + _ytCcTracks.length + '件 / 探した ' + _ytCcTries + '回'
    + (_ytCcPlayed ? ' / 再生あり' : ' / 再生まだ'));
  for (const t of _ytSubTracks) parts.push(`保存: ${t.lang}=${t.via || '?'}`);
  return parts.join(' ／ ');
}

function _subChoices() {
  const out = [{ key: 'off', name: '字幕なし', src: '', note: '', on: false }];
  if (_gdSubTracks.length) {
    _gdSubTracks.forEach((t, i) => out.push({
      key: 'gd:' + i, name: t.label, src: 'wk', note: t.name || '', on: _gdSubIndex === i,
    }));
    out[0].on = _gdSubIndex < 0;
    return out;
  }
  for (const s of _ytSubSources()) {
    // プレイヤーが持っている純正トラック（YouTubeの中で描かれる）
    if (s.kind === 'yt') {
      const auto = !!s.track.auto;
      out.push({
        key: s.key,
        name: s.label,                                        // 何語か
        src: 'yt',
        note: auto ? '自動生成' : '元から入っている字幕',        // どういう字幕か
        on: _ytSubSel === s.key,
      });
      continue;
    }
    // 保存してある字幕は、このアプリの字幕。中身の元がYouTubeの字幕でも、
    // ファイルを持っているのも画面に描いているのもこちらなので「WAZA KIMURA生成」。
    // v52.923 でこれを「YouTube」と呼び替えたのは間違いだった（オーナー
    // 「アプリで生成した字幕じゃん。嘘じゃん」）。元の呼び方に戻す。
    // 中身がどこから来たかは説明の行に書く（YouTubeの字幕から作成 など）。
    out.push({
      key: s.key,
      name: s.label,
      src: 'wk',
      note: _subGenNote(s.track),
      on: _ytSubSel === s.key,
    });
  }
  out[0].on = !_ytSubCur();
  return out;
}

// 「日本語：WAZA KIMURA生成」の形。どこが作った字幕かを名前の中で言い切る。
// 「YT」「アプリ」のような略語は使わない（オーナー: 意味が分からない）。
function _subChoiceLabel(c) { return c.src ? `${c.name}：${SUB_SRC_LABEL[c.src]}` : c.name; }

// 一覧から1つ選ぶ。Drive動画とYouTube動画で入れ物が違うのはここで吸収する。
// 字幕の行を押したとき。
// ・いま出ているものをもう一度押したら消す（「字幕なし」の行は置かない）
// ・出るのは常に1つだけ。アプリの字幕を出すときは、YouTube側の字幕を必ず消す
//   （両方出ると画面で重なる。オーナー「中途半端」）
window.wkSubPick = function(key) {
  const on   = _subChoices().some(c => c.on && c.key === key);
  const next = on ? 'off' : (key || 'off');
  if (_ytCcWanted) _ytCcSetWanted(false);    // YouTube側は消す（出すのは下の1行だけ）
  if (_gdSubTracks.length) {
    const i = next === 'off' ? -1 : Number(String(next).slice(3));
    _gdSubSelect(Number.isFinite(i) ? i : -1, true);
  } else {
    _ytSubSetSel(next, true);
  }
  window.wkSubMenuSync?.();
  window.wkSubOptsRender?.();
};

// オーバーレイを置く器。スマホとPCでプレイヤーの入れ物が違ううえ、
// YT.Player は指定した div を iframe に置き換えるので、その親を使う。
function _ytSubHost() {
  if (_ytSubHostEl && _ytSubHostEl.isConnected) return _ytSubHostEl;
  const el = _vpPlayerEl();
  if (!el) return null;
  _ytSubHostEl = (el.tagName === 'IFRAME') ? el.parentElement : el;
  return _ytSubHostEl || null;
}

function _ytSubDetach() {
  _ytSubToken++;
  if (_ytSubRaf) { cancelAnimationFrame(_ytSubRaf); _ytSubRaf = null; }
  for (const id of ['vp-sub-overlay', 'vp-sub-ui']) {
    document.querySelectorAll('#' + id).forEach(el => {
      // Drive再生中のものは触らない（YouTubeとDriveが同時に動くことはないが、
      // 切替の途中で両方がDOMに居る瞬間はありうる）
      if (_gdContainer && _gdContainer.contains(el)) return;
      el.remove();
    });
  }
  _ytSubId = null; _ytSubTracks = []; _ytCcTracks = [];
  _ytSubSel = 'off'; _ytSubPicked = false;
  _ytCcMod = ''; _ytCcFound = false; _ytCcTries = 0; _ytCcPlayed = false; _ytCcWanted = false;
  _ytSubLastHtml = null; _ytSubHostEl = null;
}

// 設定変更・タイミング補正のあとに整形だけやり直す（取得はし直さない）
function _ytSubReflowTracks() {
  const o   = subOpts();
  const off = _subOffsetGet(_ytSubId);
  for (const t of _ytSubTracks) t.cues = _parseVtt(_reflowVtt(t.rawVtt, o, off));
}

// want: いま作った字幕の言語コード。渡すとそれを選んだ状態で載せる。
async function _ytSubAttach(ytId, want) {
  try { await _ytSubAttachInner(ytId, want); }
  // 字幕は「あれば嬉しい」もの。ここで転んでも再生そのものは止めない。
  catch (e) { console.warn('[ytsub] 表示の準備に失敗:', e?.message || e); }
}

async function _ytSubAttachInner(ytId, want) {
  _ytSubDetach();
  const my = ++_ytSubToken;
  if (!ytId) return;
  const doc  = await _ytSubFetch(ytId);
  if (my !== _ytSubToken) return;               // その間に別の動画へ移った
  const list = _ytSubList(doc);
  // 生成字幕が1つも無くても、ここで降りない（v52.918・オーナー報告）。
  // 降りていたので _ytCcSeek が一度も回らず、YouTube側に字幕があるのに
  // ⚙メニューが「この動画には字幕がありません」と言っていた。
  // 自前の字幕を描く器（host）は、生成字幕があるときだけ必要。
  // パネルが開ききる前だとプレイヤーの器が測れない（幅0）。一度だけ待って取り直す。
  _ytSubHostEl = null;
  let host = _ytSubHost();
  if (!host) {
    await new Promise(r => setTimeout(r, 400));
    if (my !== _ytSubToken) return;
    host = _ytSubHost();
  }
  if (!host && list.length) return;   // 生成字幕を描く場所が無いときだけ降りる

  _ytSubId = ytId;
  _ytSubTracks = list.map(t => ({ ...t, rawVtt: _srtToVtt(t.srt), cues: [] }));
  _ytSubReflowTracks();
  _ytCcRead();   // この時点で取れれば純正も候補に入る（たいていは後から）

  // 覚えている選択を復元。無ければ先頭（＝日本語の生成字幕）。
  // 覚えているのが純正字幕なら、見つかるまでは何も出さない（探している間だけ
  // 別の言語が出て、数秒後に切り替わる、というチラつきを作らない）。
  const pref = _ytSubPref();
  const srcs = _ytSubSources();
  // いま作った字幕(want)があるならそれを選ぶ。
  // 端末の記憶は「前に見ていたもの」で、'off' や別の言語が入っていることがある。
  // その場合、字幕を作った直後でも何も出ないまま終わる（作ったのに出ない、の原因）。
  // 作った本人の意思のほうが新しいので、記憶より優先し、記憶も更新する。
  // Drive側は v52.752 で同じ手当てをしている。こちらだけ抜けていた。
  const wantKey = want ? 'gen:' + want : '';
  if (wantKey && srcs.some(s => s.key === wantKey)) {
    _ytSubSel = wantKey;
    _ytSubSetPref(wantKey);
  } else {
    _ytSubSel = (pref === 'off' || (pref.startsWith('yt:') && !srcs.some(s => s.key === pref))) ? 'off'
              : (srcs.some(s => s.key === pref) ? pref : (srcs[0]?.key || 'off'));
  }

  window.wkSubMenuSync?.();
  _ytSubEnforceCc();
  _ytSubStartLoop();   // 純正トラックの探索もこのループの中で続ける
}

// 生成直後など、いま開いている動画の字幕を読み直して載せ直す
async function _ytSubRefreshNow(ytId, want) {
  if (!ytId) return;
  await _ytSubFetch(ytId, true);
  await _ytSubAttach(ytId, want);
}

function _ytSubOverlayEl(create) {
  const host = _ytSubHost();
  if (!host) return null;
  let el = host.querySelector('#vp-sub-overlay');
  if (!el && create) {
    // div にすると `#vpanel-iframe-container > div` の !important 指定に
    // 巻き込まれて全画面に広がるので span を使う
    el = document.createElement('span');
    el.id = 'vp-sub-overlay';
    host.appendChild(el);
  }
  return el;
}

// いまの再生位置に対応するキュー（無ければ null）
function _ytSubCueAt(cues, t) {
  let lo = 0, hi = cues.length - 1, idx = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (cues[m].start <= t) { idx = m; lo = m + 1; } else hi = m - 1;
  }
  if (idx < 0) return null;
  const c = cues[idx];
  return (t <= c.end) ? c : null;
}

function _ytSubPaint(text) {
  const want = String(text || '');
  // 出すものが無いのに器だけ作らない（字幕OFF・純正を選んでいる時に空のspanを置かない）
  const el = _ytSubOverlayEl(!!want);
  if (!el) return;
  const o     = subOpts();
  const scale = _gdSubClamp(o.fontScale, 0.3, 3, SUB_OPTS_DEFAULT.fontScale);
  const bg    = _gdSubClamp(o.bgOpacity, 0, 1, SUB_OPTS_DEFAULT.bgOpacity);
  const h  = _ytSubHost()?.clientHeight || 0;
  const px = Math.max(9, Math.round((h > 0 ? h * 0.052 : 14) * scale));
  // YouTubeのコントロールバーと重ならないよう、Drive字幕より少し上に置く
  el.style.cssText = 'position:absolute;left:0;right:0;z-index:4;pointer-events:none;'
    + (o.position === 'top' ? 'top:5%;' : 'bottom:12%;')
    + 'display:flex;flex-direction:column;align-items:center;gap:2px;'
    + 'padding:0 4%;box-sizing:border-box;text-align:center;'
    + `font-size:${px}px;line-height:1.35;`;

  const esc = x => String(x).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const html = want.split('\n').filter(l => l.trim()).map(l =>
    `<span style="display:inline-block;background:rgba(0,0,0,${bg});color:#fff;`
    + `padding:0 .3em;border-radius:2px;text-shadow:0 1px 2px rgba(0,0,0,.85);`
    + `white-space:pre-wrap">${esc(l)}</span>`).join('');
  if (html !== _ytSubLastHtml) { el.innerHTML = html; _ytSubLastHtml = html; }
}

function _ytSubTick() {
  _ytSubRaf = requestAnimationFrame(_ytSubTick);
  const now = performance.now();
  if (now - _ytSubLastTick < 100) return;       // 1秒に10回で十分（字幕の粒度は秒）
  _ytSubLastTick = now;

  // YouTube側が勝手に字幕を出し直すことがある（動画の切替・ユーザー設定）ので、
  // ときどき見張って選択どおりに戻す。読むだけなら安いので2秒に1回。
  if (now - _ytSubLastCc > 2000) {
    _ytSubLastCc = now;
    // 再生が始まったら、そこから探し直す（モジュールは再生後に用意される）
    let st = -1;
    try { st = Number(_ytPlayer?.getPlayerState?.()); } catch (e) {}
    if (!_ytCcPlayed && st === 1) {
      _ytCcPlayed = true;
      if (!_ytCcTracks.length) { _ytCcFound = false; _ytCcTries = 0; }
    }
    _ytCcSeek();          // 純正トラックが見つかるまで探し続ける
    _ytSubAdoptCc();      // YouTube側で出ている字幕を⚙の表示に映す
    _ytSubEnforceCc();
  }

  const cur = _ytSubCur();
  if (!cur || cur.kind !== 'gen' || !cur.track.cues.length) { _ytSubPaint(''); return; }
  let sec = NaN;
  try { sec = Number(_ytPlayer?.getCurrentTime?.()); } catch (e) {}
  if (!Number.isFinite(sec)) return;
  const cue = _ytSubCueAt(cur.track.cues, sec);
  _ytSubPaint(cue ? cue.text : '');
}

function _ytSubStartLoop() {
  if (_ytSubRaf) cancelAnimationFrame(_ytSubRaf);
  _ytSubLastTick = 0; _ytSubLastCc = 0;
  _ytSubRaf = requestAnimationFrame(_ytSubTick);
}

// 映像の上に CC / ⚙ は置かない（v52.915・オーナー決定）。
// YouTube自身の CC / 設定が右上に出るので、こちらのボタンと上下2つ並んでしまう。
// 字幕の切替と設定は、動画の下のバーの ⚙ メニューから入る（vpTogMoreMenu）。

// 設定・補正の変更を反映（Drive側の _gdSubReapply と対になるもの）
function _ytSubReapply() {
  if (!_ytSubTracks.length) return;
  _ytSubReflowTracks();
  _ytSubLastHtml = null;   // 次のtickで必ず描き直す
  _ytSubLastTick = 0;
}

// いま字幕を表示している再生位置キー（Driveなら fileId、YouTubeなら ytId）。
// タイミング補正はこのキーごとに端末内へ持つ。
function _subCurKey() { return _gdFileId || _ytSubId || null; }
function _subReapplyAll() { _gdSubReapply(); _ytSubReapply(); }

// ── SRTを訳し直す（時刻は元のまま）────────────────────────────
// 書き起こしをやり直さずに言語だけ変える共通部分。Drive（_retranslateFromSrt）と
// YouTubeの両方から使う。時刻は元の字幕のものをそのまま使うので、
// 翻訳がどう転んでもタイミングは壊れない。
async function _translateSrtText(srcText, want, setBtn) {
  const o    = subOpts();
  const cues = _parseVtt(_srtToVtt(srcText));
  if (!cues.length) throw new Error('字幕を読み取れませんでした');
  const groups = _sentencesFromCues(cues);
  const cap    = (want === 'ja' || want === 'zh' || want === 'ko')
    ? o.maxCharsJa * (o.maxLines || 1) : o.maxCharsEn * (o.maxLines || 1);

  const tr = await _translateItems(
    groups.map(g => ({
      text: g.text,
      sec:  cues[g.idx[g.idx.length - 1]].end - cues[g.idx[0]].start,
    })),
    want, _subGenPayload(), (d, n, label) => setBtn?.(`⏳ ${label}… ${d}/${n}`));
  if (tr.missing.length >= groups.length) throw new Error(tr.error || '翻訳できませんでした');

  const outCues = [];
  groups.forEach((g, k) => {
    if (tr.lines[k]) outCues.push(..._recueSentence(tr.lines[k], g.idx.map(i => cues[i]), cap));
  });
  if (!outCues.length) throw new Error('翻訳できませんでした');
  const srt = _srtJoin(outCues.map(c => ({
    tc: `${_sec2tc(c.start).replace('.', ',')} --> ${_sec2tc(c.end).replace('.', ',')}`,
    text: c.text,
  })));
  // 最後の砦: 字幕として成立していないものは保存に回さない
  if (!_looksLikeSrt(srt)) throw new Error('作った字幕が壊れています（保存を中止しました）');
  return { srt, cost: tr.cost, cues: outCues.length, missing: tr.missing.length, error: tr.error };
}

// この字幕が何分までしか無いか（最後のキューの終わり）。読めなければ 0。
function _srtLastEnd(srt) {
  try { const c = _parseVtt(_srtToVtt(srt)); return c.length ? c[c.length - 1].end : 0; }
  catch (e) { return 0; }
}

// この動画の尺。保存済みの値が無ければ、再生中のプレイヤーから実測値を取る。
function _ytDurationOf(v) {
  const saved = Number(v?.duration) || 0;
  if (saved) return saved;
  try { return Math.round(Number(_ytPlayer?.getDuration?.()) || 0); } catch (e) { return 0; }
}

// ── YouTube動画の字幕を作る ──────────────────────────────────
// 入り口は Drive と同じ vpGenSubtitle。作り方だけがここ。
//   1) 同じ言語の字幕がすでにあるなら、作り直すか必ず確認する（黙って壊さない）
//   2) 別の言語の字幕があるなら、それを訳すだけで済ませられる（安いうえ時刻が正確）
//   3) どちらも無ければ Gemini に動画を読ませて書き起こす
// YouTube自身が持っている字幕を、時刻ごと取ってくる（サーバー経由）。
// 取れなければ null を返すだけ。呼び出し側は従来どおりGeminiへ進む。
async function _ytFetchTranscript(idToken, ytId, subLang) {
  const res = await fetch('/api/yt-transcript', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken, ytId, lang: subLang === 'orig' ? '' : subLang }),
  });
  const d = await res.json().catch(() => ({}));
  // 取れても取れなくても、どこまで行けたかを必ず残す。
  // 「たぶんPoTokenで弾かれた」を次も推測しないで済むように、実際の理由を見る。
  if (Array.isArray(d.diag) && d.diag.length) console.log('[ytsub] YouTube側の字幕:', d.src || '-', d.diag.join(' / '));
  if (!res.ok || !d.srt) return { error: (d.error || ('HTTP ' + res.status)) + (d.detail ? `（${d.detail}）` : ''),
                                  diag: Array.isArray(d.diag) ? d.diag.join(' / ') : '' };
  return d;
}

// 測り直し用（オーナーだけ・コンソールから）: Worker から YouTube の字幕を直接取れるか試す。
// 業者のAPIは呼ばない・字幕も動画のデータも書かない。結果を出すだけ。
window.wkYtProbe = async function (ytId, lang) {
  const user = window._firebaseCurrentUser?.();
  if (!user) { console.warn('ログインが必要です'); return null; }
  const idToken = await user.getIdToken();
  const res = await fetch('/api/yt-transcript', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken, ytId, lang: lang || '', probe: true }),
  });
  const d = await res.json().catch(() => ({ error: 'HTTP ' + res.status }));
  console.log('[ytprobe]', res.status, d.ok ? '取れた' : '取れない', d);
  if (Array.isArray(d.diag)) console.table(d.diag.map(x => ({ 経路: x })));
  return d;
};

// ── YouTube自身の字幕を、このパネルで扱える字幕として取り込む ────────
// なぜ要るか: プレイヤーの字幕モジュール（公式ドキュメントに無いAPI）は返事が
// 無いことがある。それだけに頼ると「YouTubeには字幕が出ているのに、こちらの
// 一覧には出ない」になる（実際なった）。サーバー経由（/api/yt-transcript）なら
// YouTubeが持っている字幕を時刻ごと取れるので、こちらの字幕として保存して、
// 生成字幕と同じように選べる・見た目を変えられるようにする。
// 時刻は音に対して正確（AIに書かせた時刻と違い、進んでもズレない）。
// 【相乗りしない】_ytGenSubtitle（言語を聞く・翻訳する・既存を作り直す）には
// 渡さない。ここは「YouTubeの字幕をそのまま取り込む」だけの薄い入口にする。
// ── YouTube自身の字幕を出す／消す（本家の CC ボタンと同じこと）──────
// なぜこの作りか:
//   ・プレイヤーの中のCCボタンは別ドメインなので、こちらからは押せない。
//   ・字幕モジュール（getOption/setOption の 'captions'）は公開されていない機能で、
//     オーナーの画面では一度も返事をしなかった（一覧0件・モジュール未特定）。
//   ・公式に用意されているのは、プレイヤーを読み込むときの cc_load_policy だけ。
//     だから、いまの再生位置のままプレイヤーを作り直して字幕ありで読み込む。
//     「リバース」が controls:0 で同じことをしている（v52.?? から動いている作り）。
let _ytCcWanted = false;   // YouTube自身の字幕を出す指定

// いまの再生位置のまま、プレイヤーを作り直す。
// destroy() は iframe そのものを消す（公式リファレンス）。先に置き場所の div を
// 入れ直さないと、new YT.Player が置き場所を見つけられず、映像ごと消える。
// これを忘れていたため「YouTubeの字幕を出す」が何も起きないように見えた（v52.932）。
function _ytReinit(videoId, sec, extraVars) {
  const cur  = _vpPlayerEl();
  const isPc = !!cur && cur.id === 'vp-panel-yt-player';
  const host = isPc ? cur.parentElement : document.getElementById('vpanel-iframe-container');
  const divId = isPc ? 'vp-panel-yt-player' : 'vpanel-yt-player';
  if (_ytPlayer) { try { _ytPlayer.destroy(); } catch (e) {} }
  _ytPlayer = null; _ytPlayerReady = false;
  if (host) host.innerHTML = `<div id="${divId}"></div>`;
  _ytSubHostEl = null;   // 器が変わったので、字幕を重ねる先を取り直させる
  _initYTPlayer(divId, videoId, true,
    () => { try { _ytPlayer.seekTo(sec, true); } catch (e) {} },
    { start: sec, ...(extraVars || {}) });
}

// YouTube自身の字幕を出す／消す。読み込みのパラメータなので、同じ位置で作り直す。
function _ytCcSetWanted(on) {
  _ytCcWanted = !!on;
  if (!_ytPlayer || !_ytPlayerReady) return;
  const videoId = _ytPlayer.getVideoData?.()?.video_id;
  if (!videoId) return;
  const sec = Math.floor(_ytPlayer.getCurrentTime?.() || 0);
  _ytReinit(videoId, sec, { cc_load_policy: _ytCcWanted ? 1 : 0 });
}

window.wkYtCcToggle = function() {
  if (!_ytPlayer || !_ytPlayerReady) { window.toast?.('動画を再生してから押してください'); return; }
  if (!_ytPlayer.getVideoData?.()?.video_id) { window.toast?.('YouTubeの動画ではありません'); return; }
  const on = !_ytCcWanted;
  // 出すなら、こちらの字幕は消す（出るのは常に1つだけ）
  if (on) {
    if (_gdSubTracks.length) _gdSubSelect(-1, true);
    else                     _ytSubSetSel('off', true);
  }
  _ytCcSetWanted(on);
  window.wkSubMenuSync?.();
  window.wkSubOptsRender?.();
  window.toast?.(on ? 'YouTubeの字幕を出しました' : 'YouTubeの字幕を消しました');
};

async function _ytGenSubtitle(v, preset, btn, silent, t0) {
  const ytId   = _vYtId(v);
  const setBtn = txt => { if (!preset) window._wkAiSubStep?.(v.id, txt); if (btn) { btn.disabled = true; btn.style.opacity = '.6'; btn.textContent = txt; } };
  const subLang = preset ? preset.subLang : await _askSubtitleLang(btn || window._wkAiAnchor?.(v.id));
  if (!subLang) return { ok: false, skipped: true };

  const user = window._firebaseCurrentUser?.();
  if (!user) throw new Error('ログインが必要です');

  setBtn('⏳ 確認中…');
  // 生成してから保存できないと分かるのが最悪（課金だけして成果物が消える）。
  // 先に同じ場所へ小さく書いて、保存できることを確かめておく。
  // 書くのは目印だけで、既存の字幕（tracks）には触れない。
  const ref = _ytSubRef(ytId);
  if (!ref) throw new Error('ログインが必要です');
  try {
    await ref.set({ ytId, checkedAt: new Date().toISOString() }, { merge: true });
  } catch (e) {
    throw new Error('字幕の保存先に書き込めませんでした（' + (e?.message || e) + '）。生成は行っていません');
  }

  const have  = _ytSubList(await _ytSubFetch(ytId, true));
  const same  = have.find(t => t.lang === subLang);
  const other = have.find(t => t.lang !== subLang);

  if (same) {
    if (preset) { if (preset.existing !== 'replace') return { ok: false, skipped: true, target: same.label }; }
    else if (!confirm(`この動画にはすでに${same.label}の字幕があります。\n作り直しますか？`)) {
      return { ok: false, skipped: true, target: same.label };
    }
  }

  const idToken = await user.getIdToken();
  let srt = '', cost = 0, via = 'gemini', note = '', diagNote = '', ytErrNote = '', ytFailWhy = '';

  // 既にある字幕から訳す（書き起こしをやり直さない＝安い・時刻は元のまま）
  const canTranslate = !same && other && subLang !== 'orig';
  // 元になる字幕が動画の途中までしか無いなら、訳しても同じところで終わる。
  // それを知らずに「安い方」を選べてしまうと、作り直しても直らない。必ず見せる。
  const _dur    = _ytDurationOf(v);
  const _oEnd   = other ? _srtLastEnd(other.srt) : 0;
  const _shortWarn = (_dur && _oEnd && _oEnd < _dur * 0.9)
    ? `\n\n※その字幕は ${_chapFmt(_oEnd)} までしかありません（動画は ${_chapFmt(_dur)}）。`
      + `翻訳しても同じところで終わります。`
    : '';
  // ── YouTube側の字幕（時刻が正確）から作る ─────────────────────
  // ここが本命。AIに動画を見せて作った時刻は、実演中の無音を飲み込むので後半ほどズレ、
  // 後から直すこともできない（無音の位置も長さもバラバラなため）。
  // YouTube自身が持っている字幕は時刻が音に対して正確なので、それを土台にする。
  // 本文だけ訳し、時刻は1ミリ秒も動かさない（既存の「翻訳だけやり直す」と同じ考え方）。
  if (!srt) {
    setBtn('⏳ YouTubeの字幕を確認中…');
    const yt = await _ytFetchTranscript(idToken, ytId, subLang).catch(e => ({ error: e?.message || String(e) }));
    if (yt && yt.srt) {
      // 「原語のまま」は、話している言語で書き起こすという意味。
      // YouTube自身の字幕がまさにそれなので、AIに通さずそのまま使う。
      // 通していたため、原語の字幕が毎回ひと手間ぶん課金され、しかも
      // via が 'yt:xx+translate' になって「WAZA KIMURAが作った字幕」に見えていた。
      const same = (subLang === 'orig')
                || (yt.lang && yt.lang.slice(0, 2) === subLang);
      if (same) {
        srt = yt.srt; via = 'yt:' + yt.lang;
      } else {
        setBtn('⏳ 翻訳中…');
        const r = await _translateSrtText(yt.srt, subLang, setBtn);
        srt = r.srt; cost = r.cost; via = 'yt:' + (yt.lang || '?') + '+translate';
        if (r.missing) note = `（${r.missing}行は訳せず原文のまま）`;
      }
      diagNote = ` / YouTubeの字幕(${yt.lang || '?'})から作成 · ${yt.cues}枚 · 最後 ${_chapFmt(yt.lastSec || 0)}`
               + (yt.src ? ` · 取得元 ${yt.src}` : '');
    } else if (yt && yt.error) {
      // 失敗したことと理由を結果パネルに出す。
      ytErrNote = ` / YouTubeの字幕は使えませんでした: ${yt.error}${yt.diag ? `［${yt.diag}］` : ''}`;
      // 作れなかった時に「字幕が無い」と言い切らないよう、実際の理由を持っておく。
      // 無料枠切れ・通信エラー・キー未設定でも「無い」と出ていた（嘘になっていた）。
      ytFailWhy = yt.error;
      console.log('[ytsub] YouTubeの字幕は使えませんでした:', yt.error, yt.diag || '');
    }
  }

  if (!srt && canTranslate && (preset ? preset.translate !== false
        : confirm(`この動画には${other.label}の字幕があります。\n\nそれを翻訳して${_langLabel(subLang)}字幕を作りますか？（安い・時刻はそのまま）${_shortWarn}`))) {
    setBtn('⏳ 翻訳中…');
    const r = await _translateSrtText(other.srt, subLang, setBtn);
    srt = r.srt; cost = r.cost; via = 'translate:' + other.lang;
    if (r.missing) note = `（${r.missing}行は訳せず原文のまま）`;
  } else if (!srt && canTranslate) {
    // 翻訳するかを聞いて「いいえ」だった場合。失敗ではなく、あなたが中止しただけ。
    // ここでエラーを出すと、中止したのに「作れませんでした」と怒られることになる。
    return { ok: false, skipped: true };
  }

  // 【変更禁止】YouTube動画で、動画をAIに見せて字幕を作る経路は置かないこと。
  // AIは時刻を音から測らないので、出来上がる字幕は必ず後半ほどズレる。
  // しかも後から直せない（飲み込まれる無音の位置も長さもバラバラなため）。
  // 読めない時刻の字幕を金を払って作るくらいなら、作らないほうがいい。
  // YouTube動画で時刻が音に紐づくのは、YouTube自身の字幕を土台にする作り方だけ。
  // （Drive動画は音声を取り出せるので音声認識で実測できる。あちらは別の話。）
  if (!srt) {
    // 【変更禁止】ここでDriveに置くよう案内しないこと。
    // YouTube動画をDriveに移すには落とすしかなく、規約違反を勧めることになる。
    //
    // 【変更禁止】理由を決め打ちで書かないこと。
    // 「字幕が無い」と言い切っていたが、実際には無料枠切れ・通信エラー・キー未設定でも
    // 同じ文が出ていた。字幕はあるのにこちらが取れていないだけで、嘘になっていた。
    // 理由はサーバーが返したものをそのまま出す。
    throw new Error('字幕を作れませんでした: ' + (ytFailWhy || 'この動画にはYouTube側の字幕がありません'));
  }

  setBtn('⏳ 保存中…');
  await _ytSubStore(ytId, subLang, srt, { via, srcLang: subLang === 'orig' ? '' : subLang });
  // 新しい字幕に古いズレ補正を持ち越さない（端末内の値だけ・他端末には波及しない）
  _subOffsetSet(ytId, 0);

  const costStr = cost ? ` · $${cost.toFixed(3)}` : '';
  if (!silent) {
    window.toast?.(`✅ 字幕を作成しました（${_langLabel(subLang) || subLang}${costStr}）`);
    _subGenShowResult(v.id, true,
      `字幕を作成しました: ${_ytSubLangLabel(subLang)}${costStr} / ${Math.round((Date.now() - t0) / 1000)}秒${note}${diagNote}${ytErrNote}`
      + (srt ? ` / 保存した字幕は ${_chapFmt(_srtLastEnd(srt))} まで` : ''));
  }
  // 再生中ならその場で載せ直す（ここで転んでも保存は済んでいるので成功として返す）
  if (window.openVPanelId === v.id || window.openPlayer === v.id) {
    try { await _ytSubRefreshNow(ytId, subLang); }
    catch (e) { console.warn('[ytsub] 表示の更新に失敗:', e?.message || e); }
  }
  return { ok: true, target: _ytSubLangLabel(subLang), cost };
}

// ── 字幕の自動生成（Gemini でSRTを作り、動画と同じDriveフォルダに保存）──
// 生成本体は既存の /api/ai-summary（mode:'subtitle'）を再利用する。
// 保存先は動画と同じフォルダの「動画名.ja.srt」/「動画名.srt」で、
// 上書きになる場合は必ず確認を取る（既存の字幕を黙って壊さない）。
// AIが時刻を「05:41:292」のようにミリ秒までコロンで区切って返すことがある。
// SRT/VTT の規定は「,」か「.」なので、この行は時刻として読めず、そのまま本文に
// 混ざる。実際に画面へ「55 05:41:292 --> 05:55:762」が字幕として表示された。
// しかも先頭の数分だけ正しい書式で返ってくるため、そこまでは普通に出て、
// 書式が変わった時点から「字幕が切れた」ように見える。
// 末尾3桁はミリ秒なので、読む前にカンマへ直す。HH:MM:SS（ミリ秒なし）と
// 取り違えないよう、ちょうど3桁の時だけ直す。
const SRT_MS_COLON = /(\d{1,3}:\d{2}(?::\d{2})?):(\d{3})(?!\d)/g;
function _srtFixMs(text) { return String(text ?? '').replace(SRT_MS_COLON, '$1,$2'); }

function _looksLikeSrt(t) {
  return /\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}\s*-->/.test(_srtFixMs(t));
}

// 見つかった字幕から「上書き対象（同名）」と「そもそも字幕があるか」を決める。
// exact は保存時に中身を差し替える相手、anySub は生成をスキップすべきかの判断材料。
function _subExisting(found, target) {
  const list  = Array.isArray(found) ? found : [];
  const exact = list.find(f => f && f.name === target) || null;
  return { exact, anySub: exact || list[0] || null };
}

// 言語コードを揃える。拡張子に言語が付いていない「動画名.srt」は原語版で、
// 実際にはほぼ英語なので en と同じものとして扱う。
function _subLangNorm(x) {
  const s = String(x == null ? '' : x).toLowerCase();
  const c = SUB_LANG_ALIAS[s] || s;
  return c === '' ? 'en' : c;
}

// 「頼まれた言語の字幕がもうあるか」。
// ここを「字幕が1つでもあるか」で判定すると、英語を作った後に日本語を頼んでも
// 全部スキップされてしまう（実際にそうなっていた）。言語まで見て判断する。
function _subHasLang(found, want) {
  const w = _subLangNorm(want);
  return (Array.isArray(found) ? found : []).some(f => _subLangNorm(f?.lang) === w);
}

// 翻訳元にできる字幕（頼まれた言語以外のもの）を1つ選ぶ。
// 原語版（言語サフィックスなし）を優先する。
function _subTranslateSrc(found, want) {
  const w    = _subLangNorm(want);
  const list = (Array.isArray(found) ? found : []).filter(f => f && _subLangNorm(f.lang) !== w);
  return list.find(f => !f.lang) || list[0] || null;
}

// ── 生成中にページを離れると結果だけ失われる（課金は発生済み）ので確認する ──
// 動画はすでにGeminiへ送信済みで、離脱すると結果を受け取れないまま費用だけかかる。
// カウンタ方式にして、一括実行のように複数が重なっても正しく判定する。
let _aiBusy = 0;
window.wkAiBusyBegin = function() { _aiBusy++; };
window.wkAiBusyEnd   = function() { _aiBusy = Math.max(0, _aiBusy - 1); };
window.wkAiBusyCount = function() { return _aiBusy; };
window.addEventListener('beforeunload', (e) => {
  if (_aiBusy <= 0) return;
  // 文言はブラウザ側で固定されるため、こちらからは指定できない
  e.preventDefault();
  e.returnValue = '';
});

// モデルがコードフェンスや前置きを付けてきた場合に本文だけ取り出す
function _cleanSrt(t) {
  let s = _srtFixMs(t).replace(/\r\n?/g, '\n').trim();
  s = s.replace(/^```[a-z]*\n?/i, '').replace(/\n?```$/, '').trim();
  const i = s.search(/(^|\n)\d+\n\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}\s*-->/);
  if (i > 0) s = s.slice(i).trim();
  return s + '\n';
}

async function _driveUploadText(token, { name, parentId, text, existingId }) {
  const boundary = 'wkbnd' + Math.random().toString(36).slice(2);
  const meta = existingId ? {} : { name, parents: [parentId] };
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n`,
    `--${boundary}\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n`, text, `\r\n`,
    `--${boundary}--`,
  ], { type: `multipart/related; boundary=${boundary}` });
  const url = existingId
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingId)}?uploadType=multipart&fields=id,name`
    : `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name`;
  const res = await fetch(url, {
    method: existingId ? 'PATCH' : 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
  if (!res.ok) throw new Error(`Drive保存に失敗 (${res.status}) ${(await res.text()).slice(0, 150)}`);
  return res.json();
}

// 生成言語を選ぶ小メニュー。選択で resolve、外クリック/Escで null
// src（話されている言語）が分かっているとき（音声認識の経路・v53.281）は「翻訳しない」とほかの言語を並べる
function _subGenLangChoices(src) {
  if (src) {
    const out = [['orig', `翻訳しない（${src === 'en' ? '英語' : '日本語'}のまま）`]];
    for (const c of ['ja', 'en']) if (c !== src) out.push([c, c === 'en' ? '英語' : '日本語']);
    return out;
  }
  const cur = subOpts().genLang;
  const list = [['ja', SUB_LANGS.ja], ['orig', '原語のまま']];
  // 設定画面で選んでいる言語を先頭に出す
  list.sort((a, b) => (b[0] === cur) - (a[0] === cur));
  return list;
}
// 話されている言語（v53.281・オーナー「字幕生成をした後にオリジナルの言語は何かっていうのと翻訳する言語は何かっていうのをユーザーに押させる」）。
// 日本語は ElevenLabs、英語は AssemblyAI で書き起こす（どちらで頼むかはサーバーがこの言語で決める）
const _SUB_SRC_CHOICES = [['ja', '日本語'], ['en', '英語']];

// 小さなメニュー（押したボタンの下）。items = [{v, label, sub}]。押した v で resolve、外クリック/Esc で null
function _subPopMenu(anchorEl, items, title) {
  return new Promise(resolve => {
    document.getElementById('vp-subgen-menu')?.remove();
    const menu = document.createElement('div');
    menu.id = 'vp-subgen-menu';
    menu.style.cssText = 'position:fixed;z-index:10000;background:var(--surface,#222);border:1.5px solid var(--border,#444);'
      + 'border-radius:10px;padding:6px;box-shadow:0 8px 28px rgba(0,0,0,.35);min-width:190px;'
      + 'top:0;left:0;visibility:hidden';
    const item = it =>
      `<button class="vp-subgen-item" data-lang="${_vpEsc(it.v)}"
         style="display:block;width:100%;text-align:left;padding:8px 10px;border:none;border-radius:7px;background:transparent;
                color:var(--text,#eee);font-family:inherit;font-size:12px;font-weight:600;cursor:pointer">
         ${_vpEsc(it.label)}<div style="font-size:10px;font-weight:400;color:var(--text3,#999);margin-top:2px">${_vpEsc(it.sub || '')}</div>
       </button>`;
    menu.innerHTML = (title ? `<div class="vp-subgen-title" style="font-size:10.5px;font-weight:700;color:var(--text3,#999);padding:4px 10px 2px">${_vpEsc(title)}</div>` : '')
      + items.map(item).join('');
    document.body.appendChild(menu);
    // 実寸が出てから位置を決める（項目数が増えても見切れない）
    _fitPopup(menu, anchorEl);
    menu.style.visibility = '';

    const done = val => {
      menu.remove();
      document.removeEventListener('mousedown', onOut, true);
      document.removeEventListener('keydown', onKey, true);
      resolve(val);
    };
    const onOut = e => { if (!menu.contains(e.target)) done(null); };
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
    menu.querySelectorAll('.vp-subgen-item').forEach(b => {
      b.addEventListener('mouseenter', () => { b.style.background = 'var(--surface2,#333)'; });
      b.addEventListener('mouseleave', () => { b.style.background = 'transparent'; });
      b.addEventListener('click', () => done(b.dataset.lang));
    });
    setTimeout(() => {
      document.addEventListener('mousedown', onOut, true);
      document.addEventListener('keydown', onKey, true);
    }, 0);
  });
}

// 話されている言語を聞く（音声認識の経路だけ・v53.281）。窓の持ち主が待っているときは窓の中に出す。
// 答えは窓の持ち主に渡さない（持ち主に渡すのは次の「字幕の言語」）。やめたときだけ持ち主の待ちを外す
function _askSubtitleSrcLang(anchorEl) {
  const items = _SUB_SRC_CHOICES.map(([c, l]) => ({ v: c, label: l, sub: c === 'ja' ? 'ElevenLabs で書き起こします' : 'AssemblyAI で書き起こします' }));
  if (_flowWin.el && _flowWin.onAsked) {
    return _flowWinChoose(items, false).then(v => { if (!v) _flowWin.onAsked = null; return v; });
  }
  return _subPopMenu(anchorEl, items, '話されている言語');
}

function _askSubtitleLang(anchorEl, src) {
  // 共通の窓（_flowWin）の持ち主が答えを待っているとき（onAsked があるとき）は、その窓の中に出す（v52.955・v53.086 で戻した）。
  // onAsked が無いとき（AI のメニューから字幕生成を押した等）は、押したボタンの下（v53.024）。
  // 窓が開いているだけで窓に出すと、ほかの作業の窓が開いている間に字幕生成を押したとき、言語の選択がその窓に入ってしまう。
  // 窓の持ち主は onAsked で「答えた」ことを知る（字幕は窓の持ち主を知らない）
  const items = _subGenLangChoices(src).map(([c, l]) => ({
    v: c, label: l, sub: c === 'orig' ? (src ? '話されている言語のまま字幕にする' : '話されている言語で文字起こし') : 'この言語に翻訳して字幕にする' }));
  if (_flowWin.el && _flowWin.onAsked) {
    return _flowWinChoose(items, false)
      .then(v => { const f = _flowWin.onAsked; _flowWin.onAsked = null; if (v && f) f(v); return v; });
  }
  return _subPopMenu(anchorEl, items, src ? '字幕の言語' : '');
}

// 生成に関係する設定だけを抜き出してサーバへ渡す（整形・表示設定はクライアント側の話なので送らない）
function _subGenPayload() {
  const o = subOpts();
  return { style: o.genStyle, verbatim: o.genVerbatim, terms: o.genTerms,
           fillers: o.genFillers, onScreen: !!o.genOnScreen,
           maxChars: o.maxCharsJa, maxLines: o.maxLines };
}

// 3.8 Flash の単価（100万トークンあたりドル・v53.219）。サーバーの _flashPrice と同じ値。
// Google は 2.5 Flash を廃止し 3.8 Flash の単価で請求している: 2026年中 入力$0.75／出力$3.75、2027-01-01 から $1.50／$7.50。
// 音声入力も文字と同じ単価（v53.220・Google Cloud の価格表と OpenRouter が同じ $0.75）
window.wkFlashPrice = function () {
  const p = Date.now() >= Date.UTC(2027, 0, 1) ? { in: 1.5, out: 7.5 } : { in: 0.75, out: 3.75 };
  p.audio = p.in; return p;
};
// 字幕生成の概算コスト(USD)。動画を送るので尺に比例する
// （低解像度 66トークン/秒・音声 32トークン/秒・出力 約11トークン/秒）。
// 実測は生成後に usageMetadata から返るので、これはあくまで事前の目安。
window.wkEstimateAiCost = function(seconds) {
  const sec = Number(seconds) || 0;
  if (sec <= 0) return null;                       // 尺不明。呼び出し側で「不明」と表示する
  const p = window.wkFlashPrice();
  return sec * ((66 * p.in) + (32 * p.audio)) / 1e6 + sec * 11 * p.out / 1e6;
};

// 長時間処理の結果を一瞬のトーストで知らせない。
// 失敗は生成開始から100秒以上あとに起きるため、その瞬間に画面を見ていないと
// 9秒のトーストは確実に見逃される（実際に「エラーが出ない」として何度も報告された）。
// パネル内に✕で閉じるまで残る表示を出す。バージョンと経過秒も載せる。
function _subGenShowResult(id, ok, text) {
  try {
    // 置き場所はメモの行（v53.024 まで字幕生成ボタンのあった行。ボタンは AI のメニューに移った）
    const host = document.getElementById('vp-memo-' + id)?.closest('.vp-row') || null;
    if (!host) return;
    host.querySelector('.vp-subgen-result')?.remove();
    const box = document.createElement('div');
    box.className = 'vp-subgen-result';
    const ver = (document.title.match(/v[\d.]+/) || ['v?'])[0];
    box.style.cssText = 'margin:6px 0;padding:8px 10px;border-radius:8px;font-size:11.5px;line-height:1.6;'
      + 'display:flex;gap:8px;align-items:flex-start;user-select:text;'
      + (ok ? 'background:rgba(45,106,79,.15);border:1.5px solid var(--green,#2d6a4f);color:var(--text);'
            : 'background:rgba(239,68,68,.12);border:1.5px solid var(--red,#ef4444);color:var(--text);');
    const span = document.createElement('span');
    span.style.cssText = 'flex:1;word-break:break-word';
    span.textContent = (ok ? '✅ ' : '⚠️ ') + text + '（' + ver + '）';
    const x = document.createElement('button');
    x.textContent = '✕';
    x.style.cssText = 'flex-shrink:0;background:none;border:none;color:var(--text3);cursor:pointer;font-size:13px;padding:0 2px';
    x.onclick = () => box.remove();
    box.appendChild(span); box.appendChild(x);
    const head = host.querySelector('.vp-memo-stickyhead');
    if (head && head.nextSibling) host.insertBefore(box, head.nextSibling);
    else host.prepend(box);
  } catch (e) {}
}

// preset を渡すと対話なしで実行する（一括処理用）。
//   preset = { subLang, silent:true, existing:'skip'|'replace' }
// 戻り値: { ok, skipped, error, cost, target }
// ── 字幕の翻訳 ─────────────────────────────────────────────
// タイムコード行は文字列のまま持ち回り、本文だけを差し替える。
// 秒に変換して戻す往復をしないので、時刻はバイト単位で元のままになる。
function _srtSplit(srt) {
  const lines = String(srt).replace(/\r\n?/g, '\n').split('\n');
  const marks = [];
  for (let i = 0; i < lines.length; i++) if (VTT_TC_RE.test(lines[i])) marks.push(i);
  const out = [];
  for (let k = 0; k < marks.length; k++) {
    const body = lines.slice(marks[k] + 1, k + 1 < marks.length ? marks[k + 1] : lines.length);
    while (body.length && body[body.length - 1].trim() === '') body.pop();
    if (body.length && /^\d{1,5}$/.test(body[body.length - 1].trim())) body.pop();
    while (body.length && body[body.length - 1].trim() === '') body.pop();
    const text = body.join(' ').trim();
    if (!text) continue;
    out.push({ tc: lines[marks[k]].trim(), text });
  }
  return out;
}
function _srtJoin(cues) {
  if (!cues.length) return '';   // 空を「改行1文字のファイル」にしない
  return cues.map((c, i) => `${i + 1}\n${c.tc}\n${c.text}`).join('\n\n') + '\n';
}

// 行を分割して翻訳する。
// 47回の通信のうち1回でも転べばその25行がまるごと英語のまま残る。1回投げて
// 終わりにせず、抜けた行だけを小さくまとめて投げ直す（実際に26行＝25＋1が
// 未訳で残ったため）。最後まで訳せなかった行だけ原文で埋める。
// 文の配列を訳して、字幕1枚ずつの配列に戻す。
// items: [{ text, secs:[各字幕の秒数] }] / cap: 1枚に入る最大文字数
// 通信は1回で終わらせない。47回のうち1回転べばその塊がまるごと英語で残るので、
// 抜けた件だけを小さくまとめて投げ直す（実際に26行＝25＋1が未訳で残ったため）。
async function _translateItems(items, lang, opts, onProgress) {
  const SIZE = 20, RETRY_SIZE = 8, CONC = 3, ROUNDS = 2;
  const out = new Array(items.length).fill('');
  const errors = [];
  let cost = 0, calls = 0;

  const runBatch = async (idxs) => {
    calls++;
    try {
      const res = await fetch('/api/translate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: idxs.map(i => items[i]), lang, opts }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((d.error || ('HTTP ' + res.status)) + (d.detail ? `（${d.detail}）` : ''));
      (d.lines || []).forEach((t, k) => { if (t) out[idxs[k]] = t; });
      if (typeof d.costUsd === 'number') cost += d.costUsd;
    } catch (e) {
      errors.push(e?.message || String(e));
    }
  };

  const runAll = async (groups, label) => {
    if (!groups.length) return;
    const q = groups.slice();
    let done = 0;
    const worker = async () => {
      for (;;) {
        const g = q.shift();
        if (!g) return;
        await runBatch(g);
        onProgress?.(++done, groups.length, label);
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONC, groups.length) }, worker));
  };

  const chunk = (arr, size) => {
    const g = [];
    for (let i = 0; i < arr.length; i += size) g.push(arr.slice(i, i + size));
    return g;
  };
  const stillMissing = () => out.map((t, i) => (t ? -1 : i)).filter(i => i >= 0);

  await runAll(chunk(items.map((_, i) => i), SIZE), '翻訳中');
  const firstMissing = stillMissing().length;
  for (let round = 0; round < ROUNDS; round++) {
    const miss = stillMissing();
    if (!miss.length) break;
    await runAll(chunk(miss, RETRY_SIZE), '再試行中');
  }

  const missing = stillMissing();
  console.log('[translate]', { items: items.length, calls, firstMissing,
                               finalMissing: missing.length, cost, errors });
  return { lines: out, missing: missing.map(i => i + 1), firstMissing,
           cost, error: errors[0] || null, errorCount: errors.length };
}

// 訳した1文を、その文にまたがる字幕たちに割り振る（リキュー＝cueの振り直し）。
//
// 何枚に分けるかは「元の英語が何枚だったか」では決まらない。日本語は英語より
// ずっと短いので、英語6枚ぶんの1文をそのまま6枚に割ると4〜6文字の破片になる。
// 実際にそうなった:
//   英語1枚目(4.3秒) "We're now talking about general concepts that are going to apply throughout"
//   日本語 「ガードパスの」「様々な種類に」「適用される」「一般的な」…
// 枚数は訳文の長さと表示時間から決める:
//   ・1枚が長すぎない（画面に収まる＝最大行数×1行の文字数）
//   ・1枚が短すぎない（RECUE_MIN_CHARS 未満の破片を作らない）
//   ・話の進みに追従する（RECUE_AIM_SEC 秒に1枚くらい）
// 区切る位置は必ず「元の字幕の境目」。時刻は実測値のまま動かさない。
const RECUE_MIN_CHARS = 9;    // これ未満の枚を作らない
const RECUE_AIM_SEC   = 3.5;  // だいたいこの秒数に1枚

function _recueSentence(text, cues, cap) {
  const t = String(text || '').trim();
  if (!t || !cues.length) return [];
  const span = { start: cues[0].start, end: cues[cues.length - 1].end };
  const dur  = Math.max(0.1, span.end - span.start);

  const byFit  = Math.ceil(t.length / Math.max(1, cap));               // 画面に収めるのに要る枚数
  const byTime = Math.max(1, Math.round(dur / RECUE_AIM_SEC));         // 話に追従したい枚数
  const byMin  = Math.max(1, Math.floor(t.length / RECUE_MIN_CHARS));  // 破片を作らない上限
  const n = Math.max(1, Math.min(cues.length, Math.max(byFit, Math.min(byTime, byMin))));
  if (n <= 1) return [{ ...span, text: t }];

  // 訳文を n 個に切る。切ってよい場所を、良い順に探す。
  //   1) 句読点・閉じ括弧のあと      … いちばん自然
  //   2) 「から」「ので」等のあと
  //   3) 助詞1文字（は/が/を…）のあと … ただし直後がひらがなだと語の途中で切れる
  //      （「コンセプトに|ついて」「当ては|まる」）。次が仮名でないときだけ許す。
  //   4) それも無いときの逃げ道。せめて語の途中では切らない
  //      （「コンセプ|ト」のようにカタカナ語や英単語を割らない）
  const kana = /[ぁ-ゖ]/;
  const run  = /[ァ-ヴーA-Za-z0-9]/;   // 途中で割ってはいけない連なり
  const okAt = (s2, p, tier) => {
    const before = s2.slice(0, p);
    const next   = s2[p] || '';
    if (tier === 0) return JA_BREAK_AFTER.test(before);
    if (tier === 1) return JA_MULTI_AFTER.test(before) && !kana.test(next);
    if (tier === 2) return JA_SINGLE_AFTER.test(before) && !kana.test(next);
    // 逃げ道: 連なりの内側でなく、行頭に置けない文字が来ない位置
    return !(run.test(s2[p - 1] || '') && run.test(next))
        && !JA_NO_START.includes(next);
  };

  const per = Math.ceil(t.length / n);
  const parts = [];
  let rest = t;
  for (let k = 0; k < n - 1 && rest; k++) {
    const want = Math.min(per, rest.length - 1);
    const room = Math.floor(per / 2);
    let at = -1;
    for (let tier = 0; tier < 4 && at < 0; tier++) {
      for (let d = 0; d <= room && at < 0; d++) {
        for (const p of [want + d, want - d]) {
          if (p < 2 || p >= rest.length) continue;
          if (okAt(rest, p, tier)) { at = p; break; }
        }
      }
    }
    if (at <= 0) at = want;
    parts.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  if (rest) parts.push(rest);

  // 各枚に、元の字幕を文字数の割合で割り当てる。境目は必ず字幕の境目。
  const total = parts.reduce((a, p) => a + p.length, 0) || 1;
  const out = [];
  let ci = 0;
  for (let k = 0; k < parts.length; k++) {
    const left = parts.length - k;
    const take = (k === parts.length - 1)
      ? cues.length - ci
      : Math.max(1, Math.min(cues.length - ci - (left - 1), Math.round(cues.length * parts[k].length / total)));
    out.push({ start: cues[ci].start, end: cues[ci + take - 1].end, text: parts[k] });
    ci += take;
  }
  return out;
}

// 実測の字幕（ASRのSRT）を「文」ごとにまとめる。
// 字幕がどの文に属するかは、字幕の中心時刻がどの文の範囲に入るかで決める。
// どの文にも入らない字幕（無音の合間など）は、直前の文にぶら下げる。
function _groupCuesBySentence(cues, sents) {
  const groups = sents.map(s => ({ text: s.text, idx: [] }));
  let last = -1;
  for (let c = 0; c < cues.length; c++) {
    const mid = (cues[c].start + cues[c].end) / 2;
    let hit = -1;
    for (let k = 0; k < sents.length; k++) {
      if (mid >= sents[k].start && mid <= sents[k].end) { hit = k; break; }
    }
    if (hit < 0) hit = last >= 0 ? last : 0;
    groups[hit].idx.push(c);
    last = hit;
  }
  return groups.filter(g => g.idx.length);
}

const TR_LANG_LABEL = { zh:'中国語', ko:'韓国語', es:'スペイン語', pt:'ポルトガル語', fr:'フランス語' };
const _langLabel = (lang) => SUB_LANGS[lang] || TR_LANG_LABEL[lang] || lang;
const _subFileName = (base, lang) => base + (lang === 'en' ? '.srt' : `.${lang}.srt`);

// ── 音声認識(ASR)で字幕を作る ───────────────────────────────
// 時刻は音声から実測された値をそのまま使う。折り返しも1行の文字数も向こうに任せ、
// こちらでは一切いじらない。ここを触ると今回の「ズレる字幕」に逆戻りする。
async function _asrGenerateAndSave(ctx) {
  const { id, fileId, gdToken, subLang, srcLang, setBtn, silent, preset, t0 } = ctx;

  setBtn('⏳ 確認中…');
  const meta   = await _driveApiGet(`files/${encodeURIComponent(fileId)}?fields=name,parents`, gdToken);
  const parent = meta?.parents?.[0];
  const base   = String(meta?.name || '').replace(/\.[^.]+$/, '');
  if (!parent || !base) throw new Error('動画の保存先フォルダを取得できませんでした');

  // ボタンから作るとき（一括でないとき）、頼んだ言語の字幕がもうあれば、書き起こしを頼む前に上書きしてよいか聞く
  // （v53.279・オーナー「すでに字幕が作ってあるトラックでもう一回字幕生成をしたときは、上書きして作ってもいいかを聞いて、はいなら作り直せるように」）。
  // 前は書き起こしが終わって保存する時に初めて聞いていた（書き起こしの料金がかかった後）。
  // 「はい」と答えたら保存の時にもう一度は聞かない（preOk）。「いいえ」なら書き起こしを頼まない。
  let preOk = false;
  if (!preset) {
    const already = await _gdFindSubtitleFiles(fileId, gdToken).catch(() => []);
    const want0   = (subLang && subLang !== 'orig') ? subLang : '';
    const same    = want0 ? already.find(f => f && _subLangNorm(f.lang) === _subLangNorm(want0)) : already[0];
    if (same) {
      if (!confirm(`「${same.name}」はすでにあります。\n上書きして作り直しますか？`)) return { ok: false, skipped: true, target: same.name };
      preOk = true;
    }
  }

  // 一括処理で「すでに字幕があるものは飛ばす」が指定されている時は、依頼する前に判定する。
  // ASRは依頼した時点で課金されるので、保存時の重複チェックでは遅い
  // （作り直さないつもりでも毎回書き起こし代がかかってしまう）。
  // 判定は再生時の字幕検出と同じ探し方にして、「プレイヤーで字幕が出る＝ある」と揃える。
  if (preset && preset.existing !== 'replace') {
    const already = await _gdFindSubtitleFiles(fileId, gdToken).catch(() => []);
    const want0   = (subLang && subLang !== 'orig') ? subLang : '';

    if (!want0) {
      // 「原語のまま」は出来上がる言語が書き起こすまで分からない。
      // 何かあれば作らない（従来どおり安全側）。
      if (already.length) return { ok: false, skipped: true, target: already[0].name };

    } else if (_subHasLang(already, want0)) {
      // 頼まれた言語のものがもうある → 何もしない
      return { ok: false, skipped: true, target: (already.find(f => _subLangNorm(f.lang) === _subLangNorm(want0)) || already[0]).name };

    } else {
      // 別の言語の字幕はあるが、頼まれた言語のものは無い。
      // ASRは依頼した時点で課金されるので、使える字幕があるなら書き起こし直さず翻訳する。
      const src = _subTranslateSrc(already, want0);
      if (src) {
        try {
          setBtn('⏳ 既存の字幕を取得中…');
          const res = await fetch(`/api/drive?fileId=${encodeURIComponent(src.id)}&token=${encodeURIComponent(gdToken)}`);
          if (res.ok) {
            const text = _gdSubDecode(await res.arrayBuffer());
            if (_looksLikeSrt(text)) {
              const r = await _retranslateFromSrt({
                token: gdToken, videoFileId: fileId, srcName: src.name,
                srcText: text, want: want0, setBtn });
              _gdSubLookup.delete(fileId);
              return { ok: true, cost: r.cost, target: r.target, translated: true, src: src.name };
            }
          }
        } catch (e) {
          // 取れない・壊れている・訳せない時は下の書き起こし経路へ落とす
          console.warn('既存字幕からの翻訳に失敗、書き起こしに切り替えます:', e?.message || e);
        }
      }
    }
  }

  // 技の名前（v53.256）: 検索辞書の日本語の呼び名（3〜50文字・英字だけの語は除く）を ElevenLabs の keyterms に渡す。
  // 2026-12-11 の比べ（デラヒーバ・BR・SD）で ラスト→ラッソー・キムラ・三輪・レッグドラッグ・ショルダードライブ が直った。
  // 英語を選んだときは渡さない（日本語の語で英語の字幕が崩れないか確かめていない）。
  const _elKeytermsOf = () => { const out = [], seen = new Set();
    (window.SEARCH_DICT || []).forEach(row => (row || []).forEach(t => { t = String(t || '').trim();
      if (!t || /^[\x20-\x7e]+$/.test(t) || t.length < 3 || t.length > 50 || seen.has(t)) return; seen.add(t); out.push(t); }));
    return out; };
  // 英語の技の名前（v53.299・オーナー決定 2026-12-15「②でいこう」）: 話されている言語が英語のとき、
  // 検索辞書の英語の呼び名を AssemblyAI の keyterms に渡す（terms）。広い短い語の除外・上限はサーバーの _asrTerms。
  // 2026-12-15 の比べ（K GUARD-1 40分・Closed Guard Reintroduced 01 44分・5通り）で collar sleeve・omoplata・
  // double ankle sweep・armbar が直り、新しい誤りはほぼ出なかった（docs/handoff-asr-eval.md）。
  const _enKeytermsOf = () => { const out = [], seen = new Set();
    (window.SEARCH_DICT || []).forEach(row => (row || []).forEach(t => { t = String(t || '').trim();
      if (!t || !/^[\x20-\x7e]+$/.test(t) || seen.has(t.toLowerCase())) return; seen.add(t.toLowerCase()); out.push(t); }));
    return out; };
  const _isEnSrc = srcLang ? srcLang === 'en' : subLang === 'en';
  // 1. 依頼する（すぐIDが返る。ここで待たされないので100秒制限に当たらない）
  //    聞き取りの手がかり（v53.242）: 動画の名前を渡すと、サーバーが題名の語と音声の説明1文を付ける。
  //    手がかりを付けた書き起こしが途中で失敗したら、付けずに1回だけ頼み直す
  //    （v53.240 は依頼の後の書き起こしの途中で失敗し、字幕が作れなくなった）。
  let startD = null, st = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const plain = attempt > 0;
    // ElevenLabs はこの依頼の中で書き起こしまで終える（長い動画は数分）。経過を出しておく。
    const tReq = Date.now();
    setBtn(plain ? '⏳ 手がかりなしで依頼し直し中…' : '⏳ 書き起こし中…');
    const reqTick = setInterval(() => setBtn(`⏳ 書き起こし中… ${Math.round((Date.now() - tReq) / 1000)}秒`), 1000);
    let startRes;
    try {
      startRes = await fetch('/api/asr-start', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        // langCode は話されている言語（v53.281。ja＝ElevenLabs・en＝AssemblyAI）。聞いていない呼び方（前の一括処理）は今までどおり
        body: JSON.stringify({ fileId, token: gdToken, langCode: srcLang || (subLang === 'en' ? 'en' : null), title: base, plain,
                               elTerms: _isEnSrc ? [] : _elKeytermsOf(), terms: _isEnSrc ? _enKeytermsOf() : [] }),
      });
      startD = await startRes.json().catch(() => ({}));
    } finally { clearInterval(reqTick); }
    if (!startRes.ok || !startD.id) {
      // ElevenLabs で書き起こせなかったとき（v53.281）: AssemblyAI には切り替えない。理由はオーナーにだけ出す
      // （オーナー「クレジットが切れたら俺だけに分かるようなメッセージで伝えればいい」）
      if (startD.engine === 'elevenlabs') {
        console.warn('[asr] ElevenLabs で書き起こせませんでした:', startD.error, startD.detail || '');
        if (!window.wkIsOwner?.()) throw new Error('字幕を作れませんでした（書き起こしサービスが使えません）');
        if (startD.quota) throw new Error('ElevenLabs のクレジットが切れています。ElevenLabs の画面（サブスクリプション → 請求）でクレジットを追加してください' + (startD.detail ? `（${startD.detail}）` : ''));
        throw new Error('ElevenLabs で書き起こせませんでした：' + (startD.error || ('HTTP ' + startRes.status)) + (startD.detail ? `（${startD.detail}）` : ''));
      }
      throw new Error((startD.error || ('HTTP ' + startRes.status)) + (startD.detail ? `（${startD.detail}）` : ''));
    }

    // 2. 待つ（長尺でも向こうで走り続ける。5秒おきに最大60分）。ElevenLabs は依頼の時点で終わっている。
    st = null;
    for (let i = 0; i < 720; i++) {
      if (!(i === 0 && startD.status === 'completed')) await new Promise(r => setTimeout(r, 5000));
      const sr = await fetch('/api/asr-status?id=' + encodeURIComponent(startD.id));
      st = await sr.json().catch(() => ({}));
      if (st.status === 'completed' || st.status === 'error') break;
      const el = Math.round((Date.now() - t0) / 1000);
      setBtn(`⏳ 書き起こし中… ${el}秒`);
    }
    if (st && st.status === 'error' && !plain && (startD.kt || startD.prompt)) {
      console.warn('[asr] 手がかりを付けた書き起こしが失敗したので、付けずに頼み直します:', st.error);
      continue;
    }
    break;
  }
  if (st && st.status === 'error') throw new Error('書き起こしに失敗しました' + (st.error ? `（${st.error}）` : ''));
  if (!st || st.status !== 'completed') throw new Error('書き起こしが時間内に終わりませんでした');
  console.info('[asr] 書き起こし: モデル', st.model || '不明', '・題名の語', startD.kt || 0, '語・説明', startD.prompt ? 'あり' : 'なし', startD.ktDropped ? ('（受け付けられず指定なし: ' + startD.ktDropped + '）') : '');

  // 3. SRTを取る。1キューの最大文字数は言語に応じて渡すだけ（折り返しは向こうの仕事）
  const o     = subOpts();
  const lang  = SUB_LANG_ALIAS[String(st.lang || '').toLowerCase()] || String(st.lang || '').slice(0, 2) || 'en';
  const chars = lang === 'ja' ? (o.maxCharsJa * (o.maxLines || 1)) : (o.maxCharsEn * (o.maxLines || 1));
  setBtn('⏳ 取得中…');
  const srtRes = await fetch(`/api/asr-srt?id=${encodeURIComponent(startD.id)}&chars=${chars}`);
  const srt    = _cjkJoin(await srtRes.text());
  if (!srtRes.ok || !_looksLikeSrt(srt)) throw new Error('字幕を取得できませんでした');

  // 4. 保存先の名前は「実際に話されていた言語」で決める。
  //    要求された言語が音声と違うときは、原語版は「ついでに残すおまけ」であって
  //    頼まれた成果物ではない。だから既にあっても確認を出さず黙って残す。
  //    （頼んでいない英語ファイルの上書き確認でキャンセルすると、支払い済みの
  //      書き起こしごと中断されて肝心の翻訳が作られなかった。その反省）
  const want   = (subLang && subLang !== 'orig') ? subLang : lang;
  const target = _subFileName(base, lang);
  const translating = want !== lang;

  const saveOne = async (name, lg, text, ask) => {
    const q   = `'${parent.replace(/'/g, "\\'")}' in parents and trashed=false and name='${name.replace(/'/g, "\\'")}'`;
    const dup = await _driveApiGet(`files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=5`, gdToken);
    const ex  = dup?.files?.[0] || null;
    if (ex) {
      // 一括で「作り直す」を選んでいるならおまけ側も更新する。
      // そうでなければ、おまけは黙って残す（確認を出さない）。
      if (preset)      { if (preset.existing !== 'replace') return { skipped: true }; }
      else if (!ask)   { return { kept: true }; }
      else if (!preOk && !confirm(`「${name}」（${_langLabel(lg)}の字幕）はすでにあります。\n上書きして作り直しますか？`)) {
        return { skipped: true };
      }
    }
    // 最後の砦: 字幕として成立していないものは、既存ファイルの上に絶対に書かない
    if (!_looksLikeSrt(text)) throw new Error('保存しようとした字幕が壊れています（保存を中止しました）');
    await _driveUploadText(gdToken, { name, parentId: parent, text, existingId: ex?.id });
    return { saved: true };
  };

  setBtn('⏳ 保存中…');
  const r1 = await saveOne(target, lang, srt, !translating);
  // 中断してよいのは「原語版そのものが成果物」のときだけ
  if (r1.skipped && !translating) return { ok: false, skipped: true, target };

  // 5. 要求された言語が音声の言語と違うなら翻訳する。
  //    渡すのは本文だけ。タイムコードはここに残るので、翻訳がどう転んでも時刻は壊れない。
  let trTarget = null, trCost = 0, trMissing = 0, trErr = null, trFailed = false;
  if (translating) {
    // 時刻は「実測の字幕(SRT)」の細かさのまま使い、翻訳だけ「文」単位で行う。
    //   ・字幕1枚ずつ訳させる → 語順が逆なので断片が文にならず、モデルが次の
    //     字幕から内容を借りて訳がまるごと前にずれる（実データで確認）
    //   ・文まるごと1枚にする → 1枚が20秒出っぱなしになり話が先へ進む（同上）
    // 文で訳し、その文にまたがる字幕の枚数に分けて配る。分ける位置は文の中なので
    // 時刻は実測値の範囲から出ない。字幕翻訳でいうリキュー（cueの振り直し）。
    setBtn('⏳ 文を取得中…');
    let sents = [];
    try {
      const sres = await fetch('/api/asr-sentences?id=' + encodeURIComponent(startD.id));
      const sd   = await sres.json().catch(() => ({}));
      if (sres.ok && Array.isArray(sd.sentences)) sents = sd.sentences;
    } catch (e) { /* 下で失敗として扱う */ }

    const cues = _parseVtt(_srtToVtt(srt));
    if (!sents.length || !cues.length) {
      trFailed = true;
      trErr = !cues.length ? '字幕の中身を読み取れませんでした' : '文の区切りを取得できませんでした';
    } else {
      const groups = _groupCuesBySentence(cues, sents);
      setBtn('⏳ 翻訳中…');
      // 1枚に入る最大文字数は表示設定そのもの（最大行数 × 1行の文字数）。
      // 生成の時点で収めておけば、表示側で時刻をいじって分ける必要がなくなる。
      const cap = (want === 'ja' || want === 'zh' || want === 'ko')
        ? o.maxCharsJa * (o.maxLines || 1) : o.maxCharsEn * (o.maxLines || 1);
      const tr = await _translateItems(
        groups.map(g => ({
          text: g.text,
          sec:  cues[g.idx[g.idx.length - 1]].end - cues[g.idx[0]].start,
        })),
        want, _subGenPayload(),
        (d, n, label) => setBtn(`⏳ ${label}… ${d}/${n}`));
      trCost = tr.cost; trErr = tr.error;

      if (tr.missing.length >= groups.length) {
        trFailed = true;
        trErr = trErr || '翻訳できませんでした';
      } else {
        // 訳した文を、その文にまたがる字幕へ割り振る。時刻は実測値のまま。
        const outCues = [];
        groups.forEach((g, k) => {
          if (tr.lines[k]) outCues.push(..._recueSentence(tr.lines[k], g.idx.map(i => cues[i]), cap));
        });
        trMissing = tr.missing.length;
        const trSrt = _srtJoin(outCues.map(c => ({
          tc: `${_sec2tc(c.start).replace('.', ',')} --> ${_sec2tc(c.end).replace('.', ',')}`,
          text: c.text,
        })));
        trTarget = _subFileName(base, want);
        setBtn('⏳ 保存中…');
        const r2 = await saveOne(trTarget, want, trSrt, true);
        if (r2.skipped) trTarget = null;
      }
    }
  }

  _gdSubLookup.delete(fileId);
  // 前の字幕に合わせた補正は、新しい字幕には無意味どころか有害。
  // 端末内(localStorage)だけの値で、他端末やFirestoreには波及しない。
  _subOffsetSet(fileId, 0);
  const min  = st.sec ? Math.round(st.sec / 60) : 0;
  const cost = (st.sec ? (st.sec / 60) * 0.0025 : 0) + trCost;
  const names = trTarget ? `${target} + ${trTarget}` : target;
  const note = trFailed        ? `（翻訳に失敗したため原語版のみ: ${trErr}）`
             : trTarget && trMissing ? `（${trMissing}行は訳せず原文のまま${trErr ? ': ' + trErr : ''}）`
             : trErr             ? `（翻訳の一部が失敗: ${trErr}）` : '';
  if (!silent) {
    window.toast?.(`✅ 字幕を作成しました（${names}）`);
    _subGenShowResult(id, true,
      `字幕を作成しました: ${names} / 音声${min}分 · $${cost.toFixed(3)} / ${Math.round((Date.now() - t0) / 1000)}秒${note}`);
  }
  await _gdSubReload(fileId, gdToken, trTarget || target);
  return { ok: true, target: trTarget || target, cost };
}

// AI のメニュー（js/vp-ai.js）から呼ばれたとき（preset なし）は、進み具合と結果を AI の帯に知らせる（v53.024）。
// 字幕生成には窓が無いので、以前はボタンの文字（⏳ 生成中… 等）だけが進み具合だった。帯の言葉はその文字のまま
window.vpGenSubtitle = async function(id, preset) {
  const r = await _vpGenSubtitleBody(id, preset);
  if (!preset) window._wkAiSubEnd?.(id, r);
  return r;
};
async function _vpGenSubtitleBody(id, preset) {
  const silent = !!(preset && preset.silent);
  const fail = (msg) => { if (!silent) window.toast?.(msg); return { ok: false, error: msg }; };

  const v = (window.videos || []).find(x => x.id === id);
  const isYt = !!_vYtId(v);
  if (!v || (v.pt !== 'gdrive' && !isYt)) return fail('YouTube または Google Drive の動画のみ対応しています');

  const user = window._firebaseCurrentUser?.();
  if (!user) return fail('ログインが必要です');

  // YouTubeは保存先も作り方も違うので、専用の経路に分ける（Drive経路には触れない）
  if (isYt) {
    const ytBtn = null;   // ボタンは AI のメニューに移った（v53.024）。進み具合は AI の帯
    const ytOrig = ytBtn ? ytBtn.textContent : '';
    const _t0y = Date.now();
    window.wkAiBusyBegin();
    try {
      return await _ytGenSubtitle(v, preset, ytBtn, silent, _t0y);
    } catch (e) {
      console.warn('[ytsub] 生成失敗:', e);
      if (!silent) {
        window.toast?.('⚠️ 字幕の生成に失敗: ' + (e?.message || e), 9000);
        _subGenShowResult(id, false, '字幕の生成に失敗: ' + (e?.message || e)
          + ' / ' + Math.round((Date.now() - _t0y) / 1000) + '秒経過');
      }
      return { ok: false, error: (e?.message || String(e)) };
    } finally {
      window.wkAiBusyEnd();
      if (ytBtn) { ytBtn.disabled = false; ytBtn.style.opacity = ''; ytBtn.textContent = ytOrig; }
    }
  }

  const gdToken = window.getDriveTokenIfAvailable?.();
  if (!gdToken) return fail('Google Drive の認証が必要です。動画を一度再生してください。');

  const btn = null;   // ボタンは AI のメニューに移った（v53.024）。言語のメニューは AI ボタンの下
  // 音声認識で作るときは、先に話されている言語を聞き、次に字幕の言語を聞く（v53.281）。
  // 日本語は ElevenLabs、英語は AssemblyAI（サーバーが srcLang で決める）
  // Drive の動画はいつも音声認識（v53.315・「AIに見せる」は設定画面から外した。前に保存した genEngine は読まない）
  const engine0 = (preset && preset.engine) || 'asr';
  let srcLang = preset ? (preset.srcLang || null) : null;
  if (engine0 === 'asr' && !preset) {
    srcLang = await _askSubtitleSrcLang(window._wkAiAnchor?.(id));
    if (!srcLang) return { ok: false, skipped: true };
  }
  const subLang = preset ? preset.subLang : await _askSubtitleLang(window._wkAiAnchor?.(id), engine0 === 'asr' ? srcLang : null);
  if (!subLang) return { ok: false, skipped: true };

  const fileId = (v.id || '').replace(/^gd-/, '');
  const orig   = btn ? btn.textContent : '';
  const setBtn = txt => { if (!preset) window._wkAiSubStep?.(id, txt); if (btn) { btn.disabled = true; btn.style.opacity = '.6'; btn.textContent = txt; } };
  const endBtn = () => { if (btn) { btn.disabled = false; btn.style.opacity = ''; btn.textContent = orig; } };

  const _t0 = Date.now();
  window.wkAiBusyBegin();
  try {
    // 音声認識で作る場合はここで完結する（Gemini経路には触れていない）
    const engine = engine0;
    if (engine === 'asr') {
      return await _asrGenerateAndSave({ id, fileId, gdToken, subLang, srcLang, setBtn, silent, preset, t0: _t0 });
    }

    // 1. 保存先（動画と同じフォルダ）と、同名ファイルの有無を先に確認する
    setBtn('⏳ 確認中…');
    const meta   = await _driveApiGet(`files/${encodeURIComponent(fileId)}?fields=name,parents`, gdToken);
    const parent = meta?.parents?.[0];
    const base   = String(meta?.name || '').replace(/\.[^.]+$/, '');
    if (!parent || !base) throw new Error('動画の保存先フォルダを取得できませんでした');
    const target = base + (subLang === 'ja' ? '.ja.srt' : '.srt');

    // 既存判定は「同名ファイルがあるか」ではなく、再生時の字幕検出と同じ探し方をする。
    // 完全一致だけを見ていると、言語サフィックスの違い（.srt と .ja.srt）や、
    // 動画名との表記ゆれ・リネームで既存を見落とし、課金して作り直してしまう。
    // 「プレイヤーで字幕が出る＝字幕がある」と判定が一致するのが正しい。
    const found = await _gdFindSubtitleFiles(fileId, gdToken).catch(() => []);
    const { exact, anySub } = _subExisting(found, target);
    if (anySub) {
      // 一括処理では既定で「作らない」。既存の字幕を黙って作り直さない安全側に倒す。
      // ただし判定は言語まで見る。別言語の字幕があるだけでスキップすると、
      // 英語を作った後に日本語を頼んでも全部飛ばされてしまう。
      // 「原語のまま」(orig) は出来上がる言語が事前に分からないので従来どおり
      // 「何かあれば作らない」に倒す。
      const wantsAny = !subLang || subLang === 'orig';
      if (preset) {
        if (preset.existing !== 'replace' && (wantsAny || _subHasLang(found, subLang))) {
          endBtn(); return { ok: false, skipped: true, target: anySub.name };
        }
      } else {
        const msg = exact
          ? `「${target}」はすでにあります。\n上書きして作り直しますか？`
          : `この動画にはすでに字幕があります（${anySub.name}）。\n「${target}」として別に作りますか？`;
        if (!confirm(msg)) { endBtn(); return { ok: false, skipped: true, target }; }
      }
    }

    // 2. 生成（動画をGeminiへ送るので長尺だと数分かかる）
    setBtn('⏳ 生成中…');
    const idToken = await user.getIdToken();
    const res = await fetch('/api/ai-summary', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({
        idToken, mode: 'subtitle', subLang, subOpts: _subGenPayload(), source: 'gdrive',
        gdFileId: fileId, accessToken: gdToken,
        title: v.title || '', channel: v.ch || v.channel || '', playlist: v.pl || '',
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok || !d.summary) {
      throw new Error((d.error || ('HTTP ' + res.status)) + (d.detail ? `（${d.detail}）` : ''));
    }
    const srt = _cleanSrt(d.summary);
    if (!_looksLikeSrt(srt)) throw new Error('SRT形式で返ってきませんでした。もう一度お試しください');
    // 実測トークンと概算コスト（内訳はコンソール、金額はトーストに出す）
    if (d.usage) console.log('[subtitle] tokens:', d.usage, '/ 概算 $', d.costUsd);
    const costStr = typeof d.costUsd === 'number' ? ` · $${d.costUsd.toFixed(3)}` : '';

    // 3. Driveへ保存（既存があればその中身だけ差し替え）
    setBtn('⏳ 保存中…');
    // 同名があればその中身だけ差し替える。別名の字幕しか無い場合は新規作成（既存には触れない）
    await _driveUploadText(gdToken, { name: target, parentId: parent, text: srt, existingId: exact?.id });

    // 4. 検出キャッシュを捨てて、再生中ならその場で載せ直す
    _gdSubLookup.delete(fileId);
    if (!silent) {
      window.toast?.(`✅ 字幕を作成しました（${target}${costStr}）`);
      _subGenShowResult(id, true, `字幕を作成しました: ${target}${costStr} / ${Math.round((Date.now() - _t0) / 1000)}秒`);
    }
    await _gdSubReload(fileId, gdToken, target);
    return { ok: true, target, cost: typeof d.costUsd === 'number' ? d.costUsd : 0 };
  } catch (e) {
    console.warn('[subtitle] 生成失敗:', e);
    if (!silent) {
      window.toast?.('⚠️ 字幕の生成に失敗: ' + (e?.message || e), 9000);
      _subGenShowResult(id, false, '字幕の生成に失敗: ' + (e?.message || e) + ' / ' + Math.round((Date.now() - _t0) / 1000) + '秒経過');
    }
    return { ok: false, error: (e?.message || String(e)) };
  } finally {
    window.wkAiBusyEnd();
    endBtn();
  }
}

// ── 自動チャプター（長尺Drive動画を読み取ってチャプターごとにブックマークを作る）──
// 1本に複数のテクニックが入っている教則を、話題の切り替わりで区切ってブックマーク化する。
// 検出の入り口は2つ:
//   sub   … Driveにある字幕(SRT/VTT)の文字起こしだけをAIに渡す。動画を送らないので速く安い。
//           おまけに検出時刻を字幕キューの頭にスナップできるので、発話の途中で切れない。
//   video … 字幕が無い動画向け。字幕生成と同じ経路で動画本体をGeminiに読ませる（遅い・高い）。
// 書き込みは必ず確認ダイアログを通す。既存のブックマークは消さず追加のみ（データ保護）。
const CHAP_MIN_SEC   = 45;    // これより短い間隔の区切りは落とす（呼び出し側が指定しないときの既定）
const CHAP_MAX_COUNT = 40;    // 件数の上限（呼び出し側が指定しないときの既定）
const CHAP_DUP_SEC   = 20;    // 既存の自動チャプターとこれ以内なら重複として足さない
const CHAP_LABEL_MAX = 300;   // チャプター名の上限（暴走した返しへの歯止め。実在の名前は届かない長さ）
const CHAP_SNAP_SEC  = 12;    // 字幕キュー頭へスナップする最大のズレ
const CHAP_TR_MAX    = 400000; // AIへ渡す文字起こしの上限（文字）

// 検出の件数（v52.966・オーナー「細かい／粗いは分かりにくいから数字にしろ。10、20、30」「ユーザーに決めさせろ」）。
// 以前は 細かめ／ふつう／大きめ（1つの最短の長さと件数の上限）で、上限で頭から切っていたので後ろが消えた。
// いまは「何件に区切るか」を選び、AIには全体を見渡してその件数でまんべんなく区切ってもらう。
// 多く返ってきたら、いちばん詰まっている所から減らして件数に合わせる（_chapThin。頭から切らない）。
// 既定は20件。前の版の呼び出し（fine/normal/coarse）は近い件数に読み替える。
const CHAP_GRAINS = {
  '5':  { count: 5,  titleLen: 20, label: '5件' },   // v52.977・オーナー「チャプター数に５を追加して」
  '10': { count: 10, titleLen: 20, label: '10件' },
  '20': { count: 20, titleLen: 18, label: '20件' },
  '30': { count: 30, titleLen: 18, label: '30件' },
  '40': { count: 40, titleLen: 18, label: '40件' },
  '50': { count: 50, titleLen: 16, label: '50件' },
  '60': { count: 60, titleLen: 16, label: '60件' },
};
const CHAP_GRAIN_KEYS = ['5', '10', '20', '30', '40', '50', '60'];   // 60まで（v52.967）・5件を足す（v52.977）
const CHAP_GRAIN_OLD = { fine: '30', normal: '20', coarse: '10' };
// 自分で入れる件数（v52.979・オーナー決定 mock-chap-count.html の A「一覧の下に入力欄」・1〜最大100）
const CHAP_COUNT_MIN = 1, CHAP_COUNT_MAX = 100;
// 説明の分量（v53.199・オーナー決定「分量は3段階。目安がわかるようにサンプル説明をつける」）。
// ブックマークの説明（bm.note）に AI が入れる文の長さ。なし＋短く・ふつう・くわしく。
// サーバー（_worker.js の _descRule）と同じ4つの名前。short は今までと同じ頼み方。
// max は受け取った文を切る長さ（暴走した返しへの歯止め）。sample は画面に出す見本（実際の長さの目安）。
const CHAP_DESCS = {
  none:  { label: 'つけない',     hint: '名前だけ',           max: 0,   sample: '' },
  short: { label: '短く',     hint: '1〜2文',             max: 200,
           sample: '遠い側の襟を取り、相手を自分の方へ引き寄せてサイドに入る。' },
  mid:   { label: 'ふつう',   hint: '2〜3文',             max: 360,
           sample: '遠い側の襟を取ると相手の体の片側を固定でき、亀になって逃げられなくなる。肘を固定して頭を相手の腰の向こうへ入れ、自分が回り込むのではなく相手を引き寄せてサイドに入る。' },
  long:  { label: 'くわしく', hint: '要点＋箇条書き3〜5個', max: 800,
           sample: '遠い側の襟で相手の片側を固定し、引き寄せてサイドに入る。\n・先にパンツかベルトで腰を押さえる\n・襟を取ったら肘を固定し、頭を相手の腰の向こう側へ入れる\n・自分が回り込まず、相手を自分の方へ引き寄せる\n・襟を取っただけで肩を回すと、下の脚が戻ってきて正対される' },
};
const CHAP_DESC_KEYS = ['none', 'short', 'mid', 'long'];
// 選んだ分量はこの端末だけに覚える（localStorage wk_chapDesc・表示の好み）。何も選んでいなければ short＝今までと同じ
function _chapDescKey(k) {
  if (k == null) { try { k = localStorage.getItem('wk_chapDesc'); } catch (e) {} }
  return CHAP_DESCS[k] ? k : 'short';
}
function _chapDescSet(k) { if (!CHAP_DESCS[k]) return; try { localStorage.setItem('wk_chapDesc', k); } catch (e) {} }
// AI が返した説明を整える。行ごとに空白を詰め、改行は残す（くわしくの箇条書き）。分量が「なし」なら空
function _chapDescClean(raw, key) {
  const d = CHAP_DESCS[key] || CHAP_DESCS.short;
  if (!d.max) return '';
  return String(raw || '').replace(/\\n/g, '\n').split(/\n+/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n').slice(0, d.max);
}
// 分量を選ぶ部品（自動ブックマークの件数の画面・あとから説明を入れる画面・まとめて作る画面が同じものを使う）。
// keys … 出す選択肢（あとから入れる画面は「なし」を出さない）
function _chapDescPickHTML(cur, keys) {
  keys = keys || CHAP_DESC_KEYS;
  // 「つけない」と「つける（短く・ふつう・くわしく）」を線で分け、選んだときの色も変える（v53.307・オーナー「なし、とそれ以外で違いがわかるように」）
  const st = (on, k) => `flex:${k === 'none' ? '0 0 auto' : '1'};min-width:0;padding:6px ${k === 'none' ? '8px' : '2px'};border-radius:8px;cursor:pointer;font-family:inherit;font-size:12px;font-weight:700;white-space:nowrap;`
    + (k === 'none'
      ? `border:1.5px ${on ? 'solid var(--text2,#bbb)' : 'dashed var(--border,#444)'};background:${on ? 'var(--surface2,#333)' : 'transparent'};color:${on ? 'var(--text,#eee)' : 'var(--text3,#999)'}`
      : `border:1.5px solid ${on ? 'var(--accent)' : 'var(--border,#444)'};background:${on ? 'var(--gold-soft)' : 'transparent'};color:var(--text,#eee)`);
  const btn = k => `<button type="button" class="vp-chap-desc-opt" data-d="${k}" data-st-on="${_escAttr(st(true, k))}" data-st-off="${_escAttr(st(false, k))}" style="${st(k === cur, k)}">${CHAP_DESCS[k].label}</button>`;
  const on = keys.filter(k => k !== 'none'), hasNone = keys.includes('none');
  return `<div class="vp-chap-desc" data-cur="${cur}" style="border:1.5px solid var(--border,#444);border-radius:9px;padding:9px 10px;display:flex;flex-direction:column;gap:7px">
    <div style="font-size:12px;font-weight:700;color:var(--text,#eee)">${hasNone ? 'ブックマークの説明' : '説明の分量'} <span style="font-weight:400;font-size:10.5px;color:var(--text3,#999)">${hasNone ? 'つけるときは長さを選びます' : 'ブックマークごとに入る説明の長さ'}</span></div>
    <div style="display:flex;gap:5px;align-items:stretch">${hasNone ? `${btn('none')}<span style="width:1px;background:var(--border,#444);margin:2px 2px"></span><span style="align-self:center;font-size:10px;color:var(--text3,#999);white-space:nowrap">つける</span>` : ''}${on.map(btn).join('')}</div>
    <div class="vp-chap-desc-hint" style="font-size:10.5px;color:var(--text3,#999)"></div>
    <div class="vp-chap-desc-sample vp-bm-note" style="margin:0"></div>
  </div>`;
}
function _chapDescPickWire(root, onPick) {
  const box = root.querySelector('.vp-chap-desc'); if (!box) return;
  const show = k => {
    box.dataset.cur = k;
    box.querySelectorAll('.vp-chap-desc-opt').forEach(b => { b.style.cssText = b.dataset.d === k ? b.dataset.stOn : b.dataset.stOff; });
    const d = CHAP_DESCS[k], sm = box.querySelector('.vp-chap-desc-sample');
    box.querySelector('.vp-chap-desc-hint').textContent = d.max ? `見本（${d.hint}・約${d.sample.replace(/\n/g, '').length}文字）` : '説明はつけません（ブックマークの名前だけ）';
    sm.textContent = d.sample; sm.style.display = d.max ? '' : 'none';
  };
  box.querySelectorAll('.vp-chap-desc-opt').forEach(b => b.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); show(b.dataset.d); onPick?.(b.dataset.d); }));
  show(box.dataset.cur);
}
// 時間で決めるときの間隔（秒）。件数が 2〜100 になるものだけ画面に出す
const CHAP_EVERY_SECS = [10, 15, 20, 30, 45, 60, 90, 120, 180, 300, 600];
function _chapSecLabel(s) { s = Math.round(Number(s) || 0); const m = Math.floor(s / 60), r = s % 60; return m ? (r ? `${m}分${r}秒` : `${m}分`) : `${r}秒`; }
// 打った文字を件数に読む（全角数字も可）。1〜100 の整数でなければ null
function _chapCountOf(v) {
  const t = String(v == null ? '' : v).trim().replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n >= CHAP_COUNT_MIN && n <= CHAP_COUNT_MAX ? n : null;
}
function _chapGrainKey(k) {
  k = CHAP_GRAIN_OLD[k] || (k == null ? k : String(k));
  if (CHAP_GRAINS[k]) return k;
  const n = _chapCountOf(k);
  return n ? String(n) : '20';
}
function _chapGrain(k) {
  const key = _chapGrainKey(k);
  if (CHAP_GRAINS[key]) return CHAP_GRAINS[key];
  const n = Number(key);   // 自分で入れた件数。題の長さは近い一覧の件数に合わせる
  return { count: n, titleLen: n <= 10 ? 20 : n <= 40 ? 18 : 16, label: `${n}件` };
}
// 入力欄の下に出す説明（入れた件数の平均の長さ／範囲外の知らせ）
function _chapCountHint(v, dur) {
  if (!String(v || '').trim()) return { text: `${CHAP_COUNT_MIN}〜${CHAP_COUNT_MAX}件で入れられます`, bad: false };
  const n = _chapCountOf(v);
  if (!n) return { text: `${CHAP_COUNT_MIN}〜${CHAP_COUNT_MAX}の数字で入れてください`, bad: true };
  const d = Number(dur) || 0;
  if (!d) return { text: '動画全体にまんべんなく', bad: false };
  const a = Math.floor(d / n);
  return { text: `動画全体にまんべんなく（平均 ${a >= 60 ? `約${Math.floor(a / 60)}分` : `約${a}秒`}ごと）`, bad: false };
}
// これより短い区切りは作らない（言い直し・同じ時刻の重なりを落とすため）。件数から決める:
// 平均の長さの4分の1（10〜120秒）。長さが分からなければ30秒
function _chapMinSec(g, dur) {
  const d = Number(dur) || 0;
  return d > 0 ? Math.max(10, Math.min(120, Math.floor(d / g.count / 4))) : 30;
}
// 件数より多いときは、いちばん詰まっている所（外したときにできる区切りがいちばん短くなる所）から1つずつ外す。
// 先頭の区切りは残す。頭から n 件だけ残す（＝後ろを捨てる）ことはしない。
function _chapThin(list, n, dur) {
  const a = list.slice();
  const end = Number(dur) > 0 ? Number(dur) : (a.length ? a[a.length - 1].time + 1 : 0);
  while (a.length > Math.max(1, n)) {
    let best = -1, bestLen = Infinity;
    for (let i = 1; i < a.length; i++) {
      const next = i + 1 < a.length ? a[i + 1].time : end;
      const len = next - a[i - 1].time;
      if (len < bestLen) { bestLen = len; best = i; }
    }
    if (best < 0) break;
    a.splice(best, 1);
  }
  return a;
}

// チャプター用の時刻表記。_formatTime は 95:30 のように分が膨らむので、
// 1時間を超える動画では H:MM:SS にしてAIが誤読しないようにする。
function _chapFmt(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  const z = n => String(n).padStart(2, '0');
  return h ? `${h}:${z(m)}:${z(ss)}` : `${m}:${z(ss)}`;
}

// "1:02:03" / "12:34" / "754"（秒だけ）を秒に。読めなければ null
function _chapSec(v) {
  if (typeof v === 'number' && isFinite(v)) return Math.max(0, v);
  // 字幕の行の頭と同じ形（[0:15]）のまま返ってくることがあるので、囲みは外して読む
  const s = String(v == null ? '' : v).trim().replace(/^[\[(（【]\s*/, '').replace(/\s*[\])）】]$/, '');
  const m = s.match(/^(?:(\d{1,3}):)?(\d{1,3}):(\d{1,2})(?:[.,](\d{1,3}))?$/);
  if (m) {
    const ms = m[4] ? Number((m[4] + '00').slice(0, 3)) / 1000 : 0;
    return (Number(m[1] || 0) * 3600) + (Number(m[2]) * 60) + Number(m[3]) + ms;
  }
  const n = parseFloat(s);
  return isFinite(n) ? Math.max(0, n) : null;
}

// VTT → 「[M:SS] 発話」形式の文字起こし。
// 1キュー1行だと長尺で無駄に大きくなるので、近接キューは1行にまとめる
// （時間の粒度が粗くなるぶんは、あとで実キューへスナップして取り戻す）。
function _vttToTranscript(vtt, maxChars) {
  const cues = _parseVtt(vtt);
  if (!cues.length) return { text: '', cues: [], clipped: false };
  const lines = [];
  let cur = null;
  for (const c of cues) {
    const t = String(c.text).replace(/<[^>]*>/g, '').replace(/\s*\n\s*/g, ' ').trim();
    if (!t) continue;
    if (cur && (c.start - cur.start) < 10 && (cur.text.length + t.length) < 140) {
      cur.text += ' ' + t;
    } else {
      cur = { start: c.start, text: t };
      lines.push(cur);
    }
  }
  let text = lines.map(l => `[${_chapFmt(l.start)}] ${l.text}`).join('\n');
  // ここで切ると後半のチャプターが出なくなるので、切ったことを呼び出し側へ伝える
  const clipped = text.length > maxChars;
  if (clipped) text = text.slice(0, maxChars);
  return { text, cues, clipped };
}

// AIの返しからブックマークの並びを取り出す。決まりの形は {items:[…]} だが、
// 配列そのまま・chapters / bookmarks の名前で返ってきても読む（読めずに0件にしない）。
// AI が全体を [ { items:[…], sections:[…] } ] と配列で包んで返すことがある。包みは外して中身を読む
// （外さないと、包み1個を「時刻の無いブックマーク1件」と数えて0件になる）。
function _chapRoot(parsed) {
  const has = o => o && typeof o === 'object' && !Array.isArray(o) && ['items', 'chapters', 'bookmarks'].some(k => Array.isArray(o[k]));
  if (Array.isArray(parsed)) { const w = parsed.filter(has); if (w.length === 1 && parsed.length === 1) return w[0]; }
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && !has(parsed)) {
    for (const k of ['result', 'data', 'output', 'response']) if (has(parsed[k])) return parsed[k];
  }
  return parsed;
}
function _chapItemsOf(parsed0) {
  const parsed = _chapRoot(parsed0);
  if (Array.isArray(parsed)) return parsed;
  const p = parsed || {};
  for (const k of ['items', 'chapters', 'bookmarks']) if (Array.isArray(p[k])) return p[k];
  return [];
}
// ブックマークが0件だったときの知らせ。どこで0件になったかを言う（推測は書かない・数えた事実だけ）。
function _chapEmptyWhy(why, duration) {
  const base = 'ブックマークを検出できませんでした';
  if (!why) return base;
  const fed = why.lines ? `字幕は${why.lines}行読めて AI に渡しましたが、` : '';
  if (!why.got) return `${base}（${fed}AI が1件も返しませんでした。もう一度試すと作れることがあります）`;
  if (why.badTime >= why.got) return `${base}（AI は${why.got}件返しましたが、時刻を読み取れませんでした${why.badEx ? `。返ってきたもの: ${why.badEx}` : ''}）`;
  if (why.overDur) return `${base}（AI は${why.got}件返しましたが、${why.overDur}件の時刻が動画の長さ ${_formatTime(duration)} より後ろでした。字幕の時刻か、記録されている動画の長さが合っていません）`;
  return `${base}（AI は${why.got}件返しましたが、使えるものが残りませんでした）`;
}

// AIの返しを掃除する。時刻順に並べ、近すぎる区切り・動画の終わり際は落とす。
function _normalizeChapters(items, opts) {
  const o = opts || {};
  const dur = Number(o.duration) || 0;
  // 0 を渡せるようにする（貼り付けた一覧は短い章も正解なので間引かない）
  const minSec   = o.minSec   != null ? Number(o.minSec)   : CHAP_MIN_SEC;
  const maxCount = o.maxCount != null ? Number(o.maxCount) : CHAP_MAX_COUNT;
  const out = [];
  // 何件受け取り、なぜ落としたか（0件になったとき、理由を画面に出すため。o.stats を渡した呼び出しだけ）
  const st = o.stats || {};
  st.got = 0; st.badTime = 0; st.overDur = 0; st.badEx = '';
  for (const it of (Array.isArray(items) ? items : [])) {
    st.got++;
    const rawT = it?.start ?? it?.time ?? it?.t;
    const t = _chapSec(rawT);
    if (t == null) { st.badTime++;
      // 何が返ってきたかを画面に出すための見本（時刻の欄が無ければ、あった欄の名前）
      if (!st.badEx) st.badEx = (rawT == null ? '欄: ' + (it && typeof it === 'object' ? Object.keys(it).join(', ') : String(it)) : String(rawT)).slice(0, 60);
      continue; }
    // 終わり際の区切りは使いどころが無い（数秒しか中身が無いものはAIの取り違え）
    if (dur && t > dur - 5) { st.overDur++; continue; }
    // AIの生の返し（title/summary）と、変換済みチャプター（label/note）のどちらも受ける
    const rawTitle = it?.title != null ? it.title : it?.label;
    const rawNote  = it?.summary != null ? it.summary : it?.note;
    // 「1.」「第1章」「Chapter 3」のような通し番号はこちらで並べるので落とす。
    // ただし数字だけの接頭辞は区切り記号が付いている時に限る。
    // 「93 Guard」「50/50 Guard」のように数字が技名の一部であることがあり、
    // 番号が残るのは見れば直せるが、技名を削るのは気づけないため。
    const title = String(rawTitle || '')
      .replace(/\s+/g, ' ').trim()
      .replace(/^第\s*[\d０-９]+\s*(?:章|話|本目)\s*[.．、）)：:\-–—\s]*/, '')
      .replace(/^(?:chapter|part|section|track|vol\.?|disc)\s*[\d０-９]+\s*[.．、）)：:\-–—\s]*/i, '')
      .replace(/^[\d０-９]+\s*[.．、）)：:\-–—]+\s*/, '')
      .trim();
    out.push({
      time:  Math.round(t),
      // 60文字で切っていたため、長いチャプター名が途中で失われていた。
      //   「the Most Important Message Of This Video: The 5 Steps Of Gua」
      //   「Negate Advantage Completion Guard Passing Model – NAC Open G」
      // 画面で切れて見えたのは表示の問題ではなく、ここで文字列を捨てていたため。
      // 上限は「AIが段落まるごと返してきた場合の歯止め」なので、実在のチャプター名が
      // 引っかからない長さにする。貼り付けた一覧はユーザーの文字なので削らない。
      label: title.slice(0, CHAP_LABEL_MAX),
      note:  _chapDescClean(rawNote, o.desc),   // 分量に合わせて切る（o.desc が無ければ今までどおり200文字）
    });
  }
  out.sort((a, b) => a.time - b.time);
  const kept = [];
  for (const c of out) {
    // minSec=0 でも同一時刻の重複だけは落とす
    if (kept.length) {
      const gap = c.time - kept[kept.length - 1].time;
      if (gap < minSec || gap === 0) continue;
    }
    kept.push(c);
  }
  // 多いときは頭から切らず、詰まっている所から減らす（後ろを消さない v52.966）
  return kept.length > maxCount ? _chapThin(kept, maxCount, dur) : kept;
}

// 検出時刻を字幕キューの先頭へ寄せる（発話の途中から始まるチャプターを防ぐ）
function _snapChapters(chaps, cues) {
  if (!cues?.length) return chaps;
  for (const c of chaps) {
    let best = null;
    for (const q of cues) {
      if (q.start > c.time + 1.5) break;   // その時刻の直前に始まったキューを採る
      best = q;
    }
    if (best && Math.abs(best.start - c.time) <= CHAP_SNAP_SEC) c.time = Math.round(best.start);
  }
  chaps.sort((a, b) => a.time - b.time);
  return chaps;
}

// AIが返した仕切り（大きな区切り）を、検出したチャプターの頭に合わせる。
// 返しは { at: チャプターの番号, label }。合わせられないもの・同じチャプターへの2本目は落とす。
// チャプターが少ない動画には仕切りを入れない（区切っても見やすくならない）。
const CHAP_DIV_MIN_CHAPS = 6;
const CHAP_DIV_SNAP_SEC  = 60;
// 仕切りの見出しを整える（AIが付けがちな「第1章」「1.」の飾りを落とす）
function _chapDivLabel(v) {
  return String(v ?? '').replace(/\s+/g, ' ').trim()
    .replace(/^(?:第\s*[\d０-９]+\s*(?:章|部|編)|[\d０-９]+\s*[.．、）)：:\-–—]+)\s*/, '').trim()
    .slice(0, CHAP_DIV_LABEL_MAX);
}
function _chapSections(raw, chaps) {
  if (!Array.isArray(raw) || !Array.isArray(chaps) || chaps.length < CHAP_DIV_MIN_CHAPS) return [];
  const used = new Set(), out = [];
  for (const s of raw) {
    const t = _chapSec(s?.start ?? s?.time);
    const label = _chapDivLabel(s?.title ?? s?.label);
    if (t == null || !label) continue;
    let best = -1, bd = Infinity;
    chaps.forEach((c, i) => { const d = Math.abs(c.time - t); if (d < bd) { bd = d; best = i; } });
    if (best < 0 || bd > CHAP_DIV_SNAP_SEC || used.has(best)) continue;
    used.add(best);
    out.push({ at: best, label });
  }
  return out.sort((a, b) => a.at - b.at);
}

// ── チャプター一覧の貼り付け ──────────────────────────────
// 教則DVDは商品ページに章立てが載っていることが多い。それが手に入るなら
// AIに推測させるより正確なので、テキスト／スクショを読み取って章立てを確定させ、
// 時刻が書かれていない時だけ「どこから始まるか」を字幕・動画から探す。
const CHAP_IMG_MAX      = 6;      // 貼り付けられる画像の枚数
const CHAP_IMG_LONG_EDGE = 2000;  // 長辺の上限（文字を読ませるので落としすぎない）

// 画像を base64 にする。大きすぎる時だけ縮小し、文字が潰れない品質を保つ。
function _chapImgToBase64(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const long = Math.max(img.width, img.height);
        const scale = long > CHAP_IMG_LONG_EDGE ? CHAP_IMG_LONG_EDGE / long : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        const cx = cv.getContext('2d');
        cx.fillStyle = '#fff';           // 透過PNGが黒く潰れて読めなくなるのを防ぐ
        cx.fillRect(0, 0, w, h);
        cx.drawImage(img, 0, 0, w, h);
        const dataUrl = cv.toDataURL('image/jpeg', 0.92);
        URL.revokeObjectURL(url);
        resolve({ mimeType: 'image/jpeg', data: dataUrl.split(',')[1], preview: dataUrl });
      } catch (e) { URL.revokeObjectURL(url); reject(e); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('画像を読み込めませんでした')); };
    img.src = url;
  });
}

// ── 自動チャプターの窓（v52.955・オーナー決定 mock-chap-flow.html の A）──────────────
// 以前は1つの作業なのに、ボタンの下（作り方）・画面の真ん中（細かさ・確認）・字幕ボタンの下（字幕の言語）と
// 3か所に別々の窓が出ていた。1つの窓を真ん中に出し、位置も大きさも変えずに中身だけを進める。
// 各画面（作り方・細かさ・貼り付け・確認）は今までどおり自分のカードを作り、窓があればその中へ移す
// （_flowEmbed）。窓が無いとき（一括処理・検査から直接呼んだとき）は今までどおり単独で出る。
// 長い作業は「閉じて続ける」で窓を隠せる。隠している間は左下の帯（_chapChipSync）と 📑 ボタンに経過を出し、
// 終わったら帯が「確認する」に変わる。勝手にブックマークへ入れない（確認画面は窓を開いたときに出す）。
// 作業の状態は画面の中だけで持つ（保存しない）。アプリを閉じる・再読み込みすると止まる（作り終わった字幕は残る）。
const _flowWin = { el: null, box: null, sub: null, crumbs: null, note: null, body: null, visible: false, onX: null, onAsked: null };

function _flowWinOpen(title) {
  _flowWinClose();
  const bg = document.createElement('div');
  bg.id = 'vp-flow-win';
  bg.className = 'vp-flow-bg';
  bg.innerHTML = `
    <div class="vp-flow-box">
      <div class="vp-flow-head">
        <div style="display:flex;align-items:flex-start;gap:8px">
          <div style="flex:1;min-width:0">
            <div class="vp-flow-ttl">${_vpEsc(title)}</div>
            <div class="vp-flow-sub"></div>
          </div>
          <button class="vp-flow-x" title="閉じる">×</button>
        </div>
        <div class="vp-flow-crumbs"></div>
      </div>
      <div class="vp-flow-note" hidden></div>
      <div class="vp-flow-body"></div>
    </div>`;
  document.body.appendChild(bg);
  Object.assign(_flowWin, {
    el: bg, box: bg.querySelector('.vp-flow-box'), sub: bg.querySelector('.vp-flow-sub'),
    crumbs: bg.querySelector('.vp-flow-crumbs'), note: bg.querySelector('.vp-flow-note'),
    body: bg.querySelector('.vp-flow-body'), visible: true, onX: null, onAsked: null,
  });
  bg.querySelector('.vp-flow-x').addEventListener('click', () => _flowWin.onX?.());
  bg.addEventListener('mousedown', e => { if (e.target === bg) _flowWin.onX?.(); });
}
function _flowWinClose() {
  _flowWin.el?.remove();
  Object.assign(_flowWin, { el: null, box: null, sub: null, crumbs: null, note: null, body: null, visible: false, onX: null, onAsked: null });
  _chapChipSync();
}
function _flowWinShow() {
  if (!_flowWin.el) return;
  _flowWin.el.style.display = '';
  _flowWin.visible = true;
  const w = _chapJob?.wake; if (w) { _chapJob.wake = null; w(); }
  _chapChipSync();
}
function _flowWinHide() {
  if (!_flowWin.el) return;
  _flowWin.el.style.display = 'none';
  _flowWin.visible = false;
  _chapChipSync();
}
// 見出しの一言と、今どこにいるかの目印
function _flowWinHead(sub, crumbs, cur) {
  if (!_flowWin.el) return;
  _flowWin.sub.textContent = sub || '';
  if (crumbs) _flowWin.crumbs.innerHTML = crumbs.map((c, i) =>
    `<span class="${i === cur ? 'on' : i < cur ? 'done' : ''}">${i < cur ? '✓ ' : ''}${_vpEsc(c)}</span>`).join('<i>›</i>');
}
function _flowWinNote(text) {
  if (!_flowWin.el) return;
  _flowWin.note.hidden = !text;
  _flowWin.note.textContent = text || '';
}
// 各画面のカード（bg の中の1枚目）を窓へ移す。窓が無ければ今までどおり bg を画面に出す
function _flowEmbed(bg, onX) {
  if (!_flowWin.el) {
    document.body.appendChild(bg);
    return { root: bg, inWin: false, close: () => bg.remove() };
  }
  const card = bg.firstElementChild;
  card.classList.add('vp-flow-card');
  card.querySelectorAll('.vp-flow-dup').forEach(e => e.remove());
  const wrap = document.createElement('div');
  wrap.id = bg.id;
  wrap.className = 'vp-flow-embed';
  wrap.appendChild(card);
  _flowWin.body.replaceChildren(wrap);
  _flowWin.onX = onX;
  _flowWinShow();
  return { root: wrap, inWin: true, close: () => { wrap.remove(); if (_flowWin.onX === onX) _flowWin.onX = null; } };
}
// 窓の中に並べる選択肢（作り方・字幕の言語）。resolve は選んだ値 / キャンセルは null
function _flowWinChoose(items, footBack) {
  return new Promise(resolve => {
    const bg = document.createElement('div');
    bg.id = 'vp-flow-choose';
    bg.innerHTML = `<div style="display:flex;flex-direction:column;height:100%">
      <div style="flex:1;overflow-y:auto;padding:12px 14px;display:flex;flex-direction:column;gap:7px">
        ${items.map(it => `<button class="vp-flow-opt" data-v="${_vpEsc(it.v)}" ${it.disabled ? 'disabled' : ''}>
          <b>${_vpEsc(it.label)}</b><small>${_vpEsc(it.sub || '')}</small></button>`).join('')}
      </div>
      <div style="padding:9px 14px 12px;display:flex;gap:7px;align-items:center;border-top:0.5px solid var(--border,#444)">
        ${footBack ? '<button class="vp-flow-back" data-back>← 戻る</button>' : ''}<span style="flex:1"></span>
        <button data-cancel style="${_adjBtnStyle()};padding:6px 12px;font-size:11.5px">キャンセル</button>
      </div></div>`;
    const fm = _flowEmbed(bg, () => done(null));
    const onKey = e => { if (e.key === 'Escape' && _flowWin.visible) { e.stopPropagation(); done(null); } };
    const done = v => { document.removeEventListener('keydown', onKey, true); fm.close(); resolve(v); };
    document.addEventListener('keydown', onKey, true);
    fm.root.querySelectorAll('.vp-flow-opt').forEach(b => { if (!b.disabled) b.addEventListener('click', () => done(b.dataset.v)); });
    fm.root.querySelector('[data-cancel]').addEventListener('click', () => done(null));
    fm.root.querySelector('[data-back]')?.addEventListener('click', () => done('back'));
  });
}

// ── 作業の状態（画面の中だけ）と、閉じている間の帯 ──
let _chapJob = null;   // { id, title, phase:'ask'|'run'|'ready', label, start, cancelled, wake }
let _chapClock = null;
function _chapElapsed() {
  const sec = _chapJob?.start ? Math.max(0, Math.floor((Date.now() - _chapJob.start) / 1000)) : 0;
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}
// 長い作業の段（setBtn の文言を、窓・帯で読める言葉に）
const CHAP_RUN_LABEL = {
  '確認中…': '字幕やブックマークの有無を確かめています', '字幕を作成中…': '字幕を作っています（長い動画は数分かかります）',
  '検出中…': 'ブックマークと仕切りを検出しています', '取得中…': 'YouTubeのチャプターを取得しています', '位置合わせ中…': '位置を合わせています',
};
function _chapRun(txt) {
  const j = _chapJob; if (!j || j.cancelled) return;
  const key = String(txt || '').replace(/^⏳\s*/, '');
  j.phase = 'run';
  j.label = CHAP_RUN_LABEL[key] || key;
  if (!j.start) j.start = Date.now();
  if (!_chapClock) _chapClock = setInterval(() => {
    if (!_chapJob || _chapJob.phase !== 'run') return;
    document.querySelectorAll('.vp-chap-el').forEach(e => { e.textContent = _chapElapsed(); });
  }, 1000);
  if (_flowWin.el) {
    _flowWinNote('');
    _flowWin.onX = _flowWinHide;
    _flowWin.body.innerHTML = `
      <div style="display:flex;flex-direction:column;height:100%">
        <div style="flex:1;overflow-y:auto;padding:18px 16px">
          <div class="vp-flow-run"><span class="vp-flow-spin"></span><b>${_vpEsc(j.label)}</b></div>
          <div style="font-size:11px;color:var(--text3,#999);margin:6px 0 0 24px">経過 <span class="vp-chap-el">${_chapElapsed()}</span></div>
          <div class="vp-flow-hint"><span>「閉じて続ける」を押しても作成は続きます。進み具合は画面の一番上の1行と「AI」ボタンに出ます。終わったら一番上の1行の右に「確認する」が出ます（勝手にブックマークには入れません）。</span><br><b>アプリを閉じる・再読み込みすると止まります</b><span>（作り終わった字幕は残ります）。</span></div>
        </div>
        <div style="padding:9px 14px 12px;display:flex;gap:7px;align-items:center;border-top:0.5px solid var(--border,#444)">
          <button class="vp-flow-back" data-stop title="結果を受け取らずにやめます。AIへの依頼は止まらないため、料金がかかることがあります">作成をやめる</button>
          <span style="flex:1"></span>
          <button data-hide style="${_adjBtnStyle('var(--accent)','var(--on-accent)')};padding:6px 14px;font-size:11.5px">閉じて続ける</button>
        </div>
      </div>`;
    _flowWin.body.querySelector('[data-hide]').addEventListener('click', _flowWinHide);
    _flowWin.body.querySelector('[data-stop]').addEventListener('click', _chapStop);
  }
  _chapChipSync(); _chapBtnSync(j.id);
}
// やめる: 結果を受け取らない。AIへの依頼は止められない（料金はかかることがある）。字幕生成の途中なら字幕はできて残る
function _chapStop() {
  const j = _chapJob; if (!j) return;
  j.cancelled = true;
  _chapJob = null;
  _flowWinClose();
  _chapBtnSync(j.id);
  window.toast?.('作成をやめました（AIへの依頼は止まらないため、料金がかかることがあります）');
}
// 隠している間に終わったら、帯を「確認する」にして、窓を開くまで待つ
function _chapWaitShown() {
  const j = _chapJob;
  if (!j || !_flowWin.el || _flowWin.visible) return Promise.resolve();
  j.phase = 'ready';
  _chapChipSync(); _chapBtnSync(j.id);
  window.toast?.('✔ ブックマークができました。画面の一番上の右の「確認する」から追加できます', 6000);
  return new Promise(r => { j.wake = r; });
}
// 作成中・確認待ちを、AI の帯（js/vp-ai.js の wkAiJobs・3つで1本）に知らせる（v53.024。以前は専用の帯 #vp-chap-chip）。
// 窓が開いている間は帯に出さない（AI ボタンの件数とメニューには出る）。帯を押すと窓が戻る
function _chapChipSync() {
  const j = _chapJob, J = window.wkAiJobs;
  if (!J) return;
  if (!(j && !j.cancelled && (j.phase === 'run' || j.phase === 'ready'))) { J.clear('chap'); return; }
  const dock = !!(_flowWin.el && !_flowWin.visible);
  J.set('chap', j.phase === 'run'
    ? { phase: 'run', head: 'ブックマーク作成中', label: j.label || '', title: j.title || '', start: j.start, go: '開く', onGo: _flowWinShow, dock }
    : { phase: 'done', head: 'ブックマークができました', label: '', title: j.title || '', go: '確認する', onGo: _flowWinShow, dock });
}
function _chapBtnSync() { _chapChipSync(); }
// 作業中に再読み込み・タブを閉じようとしたら、ブラウザの確認を出す（止まってしまうため）
window.addEventListener('beforeunload', e => {
  if (_chapJob && !_chapJob.cancelled && _chapJob.phase === 'run') { e.preventDefault(); e.returnValue = ''; }
});

// テキスト貼り付け＋画像貼り付けの入力ダイアログ。resolve は {text, images} / キャンセルは null
// 「字幕から検出」「動画から検出」を選んだ後に出す2枚目。
// 貼り付けを選んだ時に一覧の入力画面が出るのと同じ位置づけ。
// 細かさは検出にしか効かないので、1枚目に混ぜず、ここで初めて聞く。
// resolve は '10'〜'60' / 戻る 'back' / キャンセルは null
function _chapGrainDialog(via, duration) {
  return new Promise(resolve => {
    document.getElementById('vp-chap-grain-bg')?.remove();
    const cur = _chapGrainKey();
    const dur = Number(duration) || 0;
    // 尺も切り上げない（54分33秒を「55分」と書かない）
    const durLabel = dur > 0
      ? (dur >= 3600 ? `${Math.floor(dur / 3600)}時間${Math.floor((dur % 3600) / 60)}分` : `${Math.floor(dur / 60)}分`)
      : '';
    let bg = document.createElement('div');
    bg.id = 'vp-chap-grain-bg';
    bg.style.cssText = 'position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:16px';
    // 平均の長さ。切り捨てて分で書く（1分未満は秒）
    const avgLabel = g => { const a = Math.floor(dur / g.count); return a >= 60 ? `約${Math.floor(a / 60)}分` : `約${a}秒`; };
    const desc = k => dur > 0 ? `動画全体にまんべんなく（平均 ${avgLabel(CHAP_GRAINS[k])}ごと）` : '動画全体にまんべんなく';
    // 時間で決める（v53.185・オーナー「本数ベースで決める場合と、時間単位で決めれるようにと両方」）。
    // 間隔を選ぶと 長さ÷間隔 の件数に直して、今までと同じ件数として返す（AI への頼み方は件数のまま）。
    // どちらで決めるかはこの端末だけに覚える（localStorage wk_chapBy・表示の好み）
    let by = 'count';
    let descK = _chapDescKey();   // 説明は前回作ったときの設定から。覚えるのは作り始めたときだけ（v53.307）
    try { if (localStorage.getItem('wk_chapBy') === 'time' && dur > 0) by = 'time'; } catch (e) {}
    const byStyle = on => `flex:1;padding:7px 8px;border-radius:8px;cursor:pointer;font-family:inherit;font-size:12px;font-weight:700;border:1.5px solid ${on ? 'var(--accent)' : 'var(--border,#444)'};background:${on ? 'var(--gold-soft)' : 'transparent'};color:var(--text,#eee)`;
    const evN = s => Math.round(dur / s);
    const evOpts = dur > 0 ? CHAP_EVERY_SECS.map(s => ({ s, n: evN(s) })).filter(o => o.n >= 2 && o.n <= CHAP_COUNT_MAX) : [];
    bg.innerHTML = `
      <div style="background:var(--surface,#222);border:1.5px solid var(--border,#444);border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.45);
                  width:100%;max-width:380px;max-height:86vh;display:flex;flex-direction:column;overflow:hidden">
        <div style="padding:12px 14px 8px;border-bottom:0.5px solid var(--border,#444)">
          <div style="font-size:13px;font-weight:700;color:var(--text,#eee)">自動ブックマークの設定</div>
          <div id="vp-chap-grain-sub" style="font-size:10.5px;color:var(--text3,#999);margin-top:3px">${
            via === 'sub' ? `この動画の字幕から検出します${durLabel ? `（${durLabel}）` : ""}` : `AIが動画を視聴して検出します${durLabel ? `（${durLabel}）` : ""}`}</div>
        </div>
        <div id="vp-chap-grain-list" style="padding:10px 14px;display:flex;flex-direction:column;gap:7px;flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain">
          ${_chapDescPickHTML(descK)}
          <div style="font-size:12px;font-weight:700;color:var(--text,#eee);margin-top:6px">ブックマークの数</div>
          <div id="vp-chap-grain-by" style="display:flex;gap:6px">
            <button class="vp-chap-by" data-by="count" style="${byStyle(by === 'count')}">件数で決める</button>
            <button class="vp-chap-by" data-by="time" style="${byStyle(by === 'time')}">時間で決める</button>
          </div>
          <div id="vp-chap-pane-time" style="display:${by === 'time' ? 'flex' : 'none'};flex-direction:column;gap:7px">
          ${!dur ? `<div style="font-size:11.5px;color:var(--text3,#999);padding:8px 2px">この動画の長さが分からないので、時間では決められません。件数で決めてください。</div>` : `
          ${evOpts.map(o => `
            <button class="vp-chap-every-opt" data-n="${o.n}"
              style="display:block;width:100%;text-align:left;padding:10px 12px;border-radius:9px;cursor:pointer;font-family:inherit;border:1.5px solid var(--border);background:transparent;">
              <div style="font-size:12.5px;font-weight:700;color:var(--text,#eee)">約${_chapSecLabel(o.s)}ごと</div>
              <div style="font-size:10.5px;color:var(--text3,#999);margin-top:2px">この動画（${durLabel || _chapSecLabel(dur)}）では ${o.n}件</div>
            </button>`).join('')}
          <div style="border:1.5px dashed var(--border,#444);border-radius:9px;padding:9px 12px;display:flex;flex-direction:column;gap:6px">
            <div style="font-size:12px;font-weight:700;color:var(--text,#eee)">自分で決める</div>
            <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
              <input id="vp-chap-every-num" inputmode="numeric" placeholder="例 45" autocomplete="off"
                style="width:76px;box-sizing:border-box;padding:6px 8px;border-radius:7px;border:1.5px solid var(--border,#444);background:var(--surface,#222);
                       color:var(--text,#eee);font-size:16px;text-align:right;font-family:inherit;outline:none">
              <select id="vp-chap-every-unit" style="padding:6px 6px;border-radius:7px;border:1.5px solid var(--border,#444);background:var(--surface,#222);color:var(--text,#eee);font-size:13px;font-family:inherit">
                <option value="1">秒ごと</option><option value="60">分ごと</option></select>
              <button id="vp-chap-every-go" disabled style="${_adjBtnStyle('var(--accent)','var(--on-accent)')};padding:6px 12px;font-size:11.5px;opacity:.45">この間隔で作る</button>
            </div>
            <div id="vp-chap-every-hint" style="font-size:10.5px;color:var(--text3,#999)">間隔を入れると、件数を出します</div>
          </div>`}
          </div>
          <div id="vp-chap-pane-count" style="display:${by === 'count' ? 'flex' : 'none'};flex-direction:column;gap:7px">
          ${CHAP_GRAIN_KEYS.map(k => `
            <button class="vp-chap-grain-opt" data-g="${k}"
              style="display:block;width:100%;text-align:left;padding:10px 12px;border-radius:9px;cursor:pointer;font-family:inherit;
                     border:1.5px solid ${k === cur ? 'var(--accent)' : 'var(--border)'};
                     background:${k === cur ? 'var(--gold-soft)' : 'transparent'};">
              <div style="font-size:12.5px;font-weight:700;color:var(--text,#eee)">${CHAP_GRAINS[k].label}</div>
              <div style="font-size:10.5px;color:var(--text3,#999);margin-top:2px">${desc(k)}</div>
            </button>`).join('')}
          <div style="border:1.5px dashed var(--border,#444);border-radius:9px;padding:9px 12px;display:flex;flex-direction:column;gap:6px">
            <div style="font-size:12px;font-weight:700;color:var(--text,#eee)">自分で決める</div>
            <div style="display:flex;gap:6px;align-items:center">
              <input id="vp-chap-grain-num" inputmode="numeric" placeholder="例 15" autocomplete="off"
                style="width:76px;box-sizing:border-box;padding:6px 8px;border-radius:7px;border:1.5px solid var(--border,#444);background:var(--surface,#222);
                       color:var(--text,#eee);font-size:16px;text-align:right;font-family:inherit;outline:none">
              <span style="font-size:12px;color:var(--text2,#bbb)">件</span>
              <button id="vp-chap-grain-go" disabled style="${_adjBtnStyle('var(--accent)','var(--on-accent)')};padding:6px 12px;font-size:11.5px;opacity:.45">この件数で作る</button>
            </div>
            <div id="vp-chap-grain-hint" style="font-size:10.5px;color:var(--text3,#999)">${CHAP_COUNT_MIN}〜${CHAP_COUNT_MAX}件で入れられます</div>
          </div>
          </div>
        </div>
        <div style="padding:2px 14px 12px;display:flex;justify-content:flex-end;align-items:center;gap:7px">
          ${_flowWin.el ? `<button id="vp-chap-grain-back" class="vp-flow-back">← 戻る</button><span style="flex:1"></span>` : ''}
          <button id="vp-chap-grain-cancel" style="${_adjBtnStyle()};padding:6px 12px;font-size:11.5px">キャンセル</button>
        </div>
      </div>`;
    const fm = _flowEmbed(bg, () => onX());
    bg = fm.root;

    const done = v => { if (v != null) _chapDescSet(descK); fm.close(); document.removeEventListener('keydown', onKey, true); resolve(v); };
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
    _chapDescPickWire(bg, k => { descK = k; });   // 件数を押したとき（作り始めるとき）に覚える
    bg.querySelectorAll('.vp-chap-grain-opt').forEach(b =>
      b.addEventListener('click', () => done(b.dataset.g)));
    // 自分で決める: 1〜100 の数字が入ったときだけ押せる。Enter でも作る
    const num = bg.querySelector('#vp-chap-grain-num'), go = bg.querySelector('#vp-chap-grain-go'), hint = bg.querySelector('#vp-chap-grain-hint');
    const syncNum = () => {
      const h = _chapCountHint(num.value, dur), n = _chapCountOf(num.value);
      hint.textContent = h.text; hint.style.color = h.bad ? 'var(--red,#e05a4a)' : 'var(--text3,#999)';
      go.disabled = !n; go.style.opacity = n ? '1' : '.45';
    };
    const goNum = () => { const n = _chapCountOf(num.value); if (n) done(String(n)); };
    num.addEventListener('input', syncNum);
    num.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); goNum(); } });
    go.addEventListener('click', goNum);
    // 件数で決める ⇄ 時間で決める
    bg.querySelectorAll('.vp-chap-by').forEach(b => b.addEventListener('click', () => {
      by = b.dataset.by;
      try { localStorage.setItem('wk_chapBy', by); } catch (e) {}
      bg.querySelectorAll('.vp-chap-by').forEach(x => { x.style.cssText = byStyle(x.dataset.by === by); });
      bg.querySelector('#vp-chap-pane-count').style.display = by === 'count' ? 'flex' : 'none';
      bg.querySelector('#vp-chap-pane-time').style.display = by === 'time' ? 'flex' : 'none';
      bg.querySelector('#vp-chap-grain-list').scrollTop = 0;
    }));
    bg.querySelectorAll('.vp-chap-every-opt').forEach(b => b.addEventListener('click', () => done(String(b.dataset.n))));
    const eNum = bg.querySelector('#vp-chap-every-num'), eUnit = bg.querySelector('#vp-chap-every-unit'), eGo = bg.querySelector('#vp-chap-every-go'), eHint = bg.querySelector('#vp-chap-every-hint');
    if (eNum) {
      // 打った間隔から件数を出す。1〜100件に収まらない間隔は押せない（黙って丸めない）
      const evRead = () => {
        const t = String(eNum.value || '').trim().replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
        if (!t) return { text: '間隔を入れると、件数を出します' };
        if (!/^\d+$/.test(t) || Number(t) < 1) return { text: '1以上の数字で入れてください', bad: true };
        const n = evN(Number(t) * Number(eUnit.value));
        if (n < CHAP_COUNT_MIN) return { text: 'この動画より長い間隔です。短くしてください', bad: true };
        if (n > CHAP_COUNT_MAX) return { text: `${n}件になります。${CHAP_COUNT_MAX}件までなので、間隔を長くしてください`, bad: true };
        return { text: `この動画では ${n}件`, n };
      };
      const evSync = () => { const r = evRead(); eHint.textContent = r.text; eHint.style.color = r.bad ? 'var(--red,#e05a4a)' : 'var(--text3,#999)'; eGo.disabled = !r.n; eGo.style.opacity = r.n ? '1' : '.45'; };
      const evGo = () => { const r = evRead(); if (r.n) done(String(r.n)); };
      eNum.addEventListener('input', evSync); eUnit.addEventListener('change', evSync);
      eNum.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); evGo(); } });
      eGo.addEventListener('click', evGo);
    }
    bg.querySelector('#vp-chap-grain-cancel').addEventListener('click', () => done(null));
    bg.querySelector('#vp-chap-grain-back')?.addEventListener('click', () => done('back'));
    function onX() { done(null); }
    if (!fm.inWin) bg.addEventListener('click', e => { if (e.target === bg) done(null); });
    document.addEventListener('keydown', onKey, true);
  });
}

function _chapListDialog() {
  return new Promise(resolve => {
    document.getElementById('vp-chap-in-bg')?.remove();
    let bg = document.createElement('div');
    bg.id = 'vp-chap-in-bg';
    bg.style.cssText = 'position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:16px';
    bg.innerHTML = `
      <div style="background:var(--surface,#222);border:1.5px solid var(--border,#444);border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.45);
                  width:100%;max-width:460px;max-height:86vh;display:flex;flex-direction:column;overflow:hidden">
        <div style="padding:12px 14px 8px;border-bottom:0.5px solid var(--border,#444)">
          <div style="font-size:13px;font-weight:700;color:var(--text,#eee)">📋 自分で一括入力</div>
          <div style="font-size:10.5px;color:var(--text3,#999);margin-top:3px">ブックマーク名と時間をまとめて入れてください。貼り付けでも手入力でも、スクショでも構いません</div>
        </div>
        <div style="flex:1;overflow-y:auto;padding:10px 14px">
          <textarea id="vp-chap-in-text" placeholder="例:\n0:00 イントロ\n2:30 クローズドガード\n15:42 ヒップバンプスイープ"
            style="width:100%;box-sizing:border-box;min-height:110px;font-size:11.5px;line-height:1.5;padding:8px;border:1px solid var(--border,#444);
                   border-radius:8px;background:var(--surface2,#2a2a2a);color:var(--text,#eee);font-family:inherit;outline:none;resize:vertical"></textarea>
          <div id="vp-chap-in-drop" style="margin-top:8px;padding:14px 10px;border:1.5px dashed var(--border,#555);border-radius:10px;text-align:center;cursor:pointer">
            <div style="font-size:11.5px;color:var(--text2,#bbb);font-weight:600">🖼 スクショを貼り付け / ドロップ</div>
            <div style="font-size:10px;color:var(--text3,#999);margin-top:3px">タップでファイルを選ぶこともできます</div>
          </div>
          <input type="file" id="vp-chap-in-file" accept="image/*" multiple style="display:none">
          <div id="vp-chap-in-thumbs" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px"></div>
        </div>
        <div style="padding:9px 14px 12px;display:flex;gap:7px;justify-content:flex-end;align-items:center;border-top:0.5px solid var(--border,#444)">
          ${_flowWin.el ? `<button id="vp-chap-in-back" class="vp-flow-back">← 戻る</button><span style="flex:1"></span>` : ''}
          <button id="vp-chap-in-cancel" style="${_adjBtnStyle()};padding:6px 12px;font-size:11.5px">キャンセル</button>
          <button id="vp-chap-in-ok" style="${_adjBtnStyle('var(--accent)','var(--on-accent)')};padding:6px 12px;font-size:11.5px">読み取る</button>
        </div>
      </div>`;
    const fm = _flowEmbed(bg, () => onX());
    bg = fm.root;

    const images  = [];
    const txt     = bg.querySelector('#vp-chap-in-text');
    const thumbs  = bg.querySelector('#vp-chap-in-thumbs');
    const fileInp = bg.querySelector('#vp-chap-in-file');
    const drop    = bg.querySelector('#vp-chap-in-drop');
    const okBtn   = bg.querySelector('#vp-chap-in-ok');

    const paint = () => {
      thumbs.innerHTML = images.map((im, i) => `
        <div style="position:relative">
          <img src="${im.preview}" style="width:62px;height:62px;object-fit:cover;border-radius:6px;border:1px solid var(--border,#444)">
          <button data-rm="${i}" style="position:absolute;top:-5px;right:-5px;width:18px;height:18px;border-radius:50%;border:none;
                  background:var(--danger,#c84040);color:var(--on-accent,#fff);font-size:11px;line-height:1;cursor:pointer;font-family:inherit">×</button>
        </div>`).join('');
      thumbs.querySelectorAll('[data-rm]').forEach(b =>
        b.addEventListener('click', () => { images.splice(Number(b.dataset.rm), 1); paint(); }));
      const has = !!txt.value.trim() || images.length > 0;
      okBtn.disabled = !has;
      okBtn.style.opacity = has ? '1' : '.45';
    };
    const addFiles = async files => {
      for (const f of Array.from(files || [])) {
        if (!f.type?.startsWith('image/')) continue;
        if (images.length >= CHAP_IMG_MAX) { window.toast?.(`画像は${CHAP_IMG_MAX}枚までです`); break; }
        try { images.push(await _chapImgToBase64(f)); } catch (e) { console.warn('[chapters] 画像の取り込みに失敗:', e); }
      }
      paint();
    };

    const onPaste = e => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const files = [];
      for (const it of items) if (it.type?.startsWith('image/')) { const f = it.getAsFile(); if (f) files.push(f); }
      // 画像が入っていた時だけ横取りする（文字の貼り付けは textarea にそのまま入れる）
      if (files.length) { e.preventDefault(); addFiles(files); }
    };
    const done = val => {
      fm.close();
      document.removeEventListener('paste', onPaste, true);
      document.removeEventListener('keydown', onKey, true);
      resolve(val);
    };
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };

    txt.addEventListener('input', paint);
    drop.addEventListener('click', () => fileInp.click());
    fileInp.addEventListener('change', () => { addFiles(fileInp.files); fileInp.value = ''; });
    drop.addEventListener('dragover', e => { e.preventDefault(); drop.style.borderColor = 'var(--accent)'; });
    drop.addEventListener('dragleave', () => { drop.style.borderColor = 'var(--border,#555)'; });
    drop.addEventListener('drop', e => {
      e.preventDefault(); drop.style.borderColor = 'var(--border,#555)';
      addFiles(e.dataTransfer?.files);
    });
    bg.querySelector('#vp-chap-in-cancel').addEventListener('click', () => done(null));
    bg.querySelector('#vp-chap-in-back')?.addEventListener('click', () => done('back'));
    function onX() { done(null); }
    if (!fm.inWin) bg.addEventListener('mousedown', e => { if (e.target === bg) done(null); });
    okBtn.addEventListener('click', () => {
      const text = txt.value.trim();
      if (!text && !images.length) return;
      done({ text, images: images.map(im => ({ mimeType: im.mimeType, data: im.data })) });
    });
    paint();
    document.addEventListener('paste', onPaste, true);
    document.addEventListener('keydown', onKey, true);
    setTimeout(() => txt.focus(), 0);
  });
}

// 表から取れた項目を、開始時刻つきのチャプターへ。
// 時刻が無く尺だけの表は積み上げて開始時刻にする。どちらも無ければ位置合わせが要る。
function _chapListToChapters(items) {
  const list = (Array.isArray(items) ? items : [])
    .map(it => ({
      title: String(it?.title || '').replace(/\s+/g, ' ').trim(),
      start: _chapSec(it?.start),
      dur:   _chapSec(it?.duration),
    }))
    .filter(x => x.title);
  if (!list.length) return { chaps: [], titles: [], needAlign: false };

  const titles = list.map(x => x.title);
  // 開始時刻が過半にあるならそれを使う（1件だけ欠けている表もあるため全件必須にしない）
  if (list.filter(x => x.start != null).length >= Math.ceil(list.length / 2)) {
    const chaps = list.filter(x => x.start != null)
      .map(x => ({ time: Math.round(x.start), label: x.title, note: '' }));
    return { chaps, titles, needAlign: false, missing: list.length - chaps.length };
  }
  // 尺しか無い表は先頭から積み上げる
  if (list.filter(x => x.dur != null).length >= Math.ceil(list.length / 2)) {
    let acc = 0;
    const chaps = [];
    for (const x of list) {
      chaps.push({ time: Math.round(acc), label: x.title, note: '' });
      if (x.dur == null) { return { chaps: [], titles, needAlign: true }; }  // 途中で欠けたら積み上げが狂う
      acc += x.dur;
    }
    return { chaps, titles, needAlign: false, missing: 0 };
  }
  return { chaps: [], titles, needAlign: true };
}

// 位置合わせの結果を公式タイトルに割り当てる。
// タイトルは必ず表のものを使う（AIが言い換えても表が正）。位置不明は落とす。
// 表の順序は確定しているので、時刻が前の章より前に戻った項目も信用せず落とす。
// （落とさずに後段のソートへ渡すと、公式と違う順番に並び替わったまま通ってしまう）
function _chapMergeAligned(titles, aligned) {
  const rows = Array.isArray(aligned) ? aligned : [];
  const out = [];
  let prev = -1;
  for (let i = 0; i < titles.length; i++) {
    const t = _chapSec(rows[i]?.start ?? rows[i]?.time);
    if (t == null) continue;
    const sec = Math.round(t);
    if (sec <= prev) continue;         // 逆転・重複はAIの取り違えなので採らない
    out.push({ time: sec, label: titles[i], note: '' });
    prev = sec;
  }
  return { chaps: out, unknown: titles.length - out.length };
}

// 検出の入り口を選ぶ小メニュー。選択で resolve、外クリック/Escで null
//
// 入口は3つ。上から「正確で安いもの」の順に並べる:
//   yt   … YouTubeに埋め込まれたチャプター（説明文のタイムスタンプ）をそのまま取る。
//          AIを通さないので無料・一瞬・名前も時刻も公式のまま。YouTube動画のときだけ出す。
//   sub  … 字幕の文字起こしをAIに読ませる。
//   list … 自分で一括入力（コピペ・スクショ）。
// 「動画から検出」はメニューから外した（2026-09-20）。遅くて高いうえ、
// 時刻がAIの推測になるため、上の3つで足りる。一括処理の経路だけは残してある。
function _askChapterSource(anchorEl, hasYt, ytPeek, hasSubs) {
  // AI を使う作り方（字幕から検出・自分で一括入力）はオーナーだけ（v53.181・オーナー決定 B）。
  // サーバー（/api/ai-summary）がオーナー以外を断るので、ほかの人には押しても必ず失敗する選択肢だった。
  // ほかの人に出すのは、AI を通らない「YouTubeのチャプターを取得」だけ。
  const own = !!window._vpAiKit?.isOwner?.();
  if (!own && !hasYt) { window.toast?.('自動ブックマークは YouTube の動画だけで使えます'); return Promise.resolve(null); }
  // 窓が開いていれば、その中に選択肢を並べる（v52.955）。勝手に「おすすめ」は付けない（オーナー指示）
  if (_flowWin.el) {
    const items = [];
    if (hasYt) items.push(Array.isArray(ytPeek) && !ytPeek.length
      ? { v: 'yt', label: 'YouTubeのチャプターを取得', sub: 'この動画にはYouTubeのチャプターがありません', disabled: true }
      : { v: 'yt', label: Array.isArray(ytPeek) ? `YouTubeのチャプターを取得（${ytPeek.length}個）` : 'YouTubeのチャプターを取得',
          sub: '動画に付いているブックマークをそのまま取り込む（無料・最も正確）' });
    // 字幕が無ければ、先に字幕を作ってから検出する（v53.086 で戻した。v53.024 で押せなくしていた＝オーナー「前はそれできてたはず」）
    if (own) {
      items.push({ v: 'sub', label: '字幕から検出', sub: hasSubs
        ? 'AIが字幕から内容を判断してブックマークを作る'
        : 'この動画には字幕がまだ無いので、先に字幕を作ってから検出します（数分）' });
      items.push({ v: 'list', label: '自分で一括入力', sub: 'ブックマーク名と時間をまとめて貼り付け・手入力する' });
    }
    return _flowWinChoose(items, false);
  }
  return new Promise(resolve => {
    document.getElementById('vp-chapgen-menu')?.remove();
    const menu = document.createElement('div');
    menu.id = 'vp-chapgen-menu';
    menu.style.cssText = 'position:fixed;z-index:10000;background:var(--surface,#222);border:1.5px solid var(--border,#444);'
      + 'border-radius:10px;padding:6px;box-shadow:0 8px 28px rgba(0,0,0,.35);min-width:260px;max-width:300px;top:0;left:0;visibility:hidden';
    const item = (val, label, sub, disabled) =>
      `<button class="vp-chapgen-item" data-via="${val}" ${disabled ? 'disabled' : ''}
         style="display:block;width:100%;text-align:left;padding:8px 10px;border:none;border-radius:7px;background:transparent;
                color:var(--text,#eee);font-family:inherit;font-size:12px;font-weight:600;cursor:${disabled ? 'default' : 'pointer'};opacity:${disabled ? '.45' : '1'}">
         ${label}<div style="font-size:10px;font-weight:400;color:var(--text3,#999);margin-top:2px">${sub}</div>
       </button>`;
    // ここは「どこから作るか」を選ぶだけ。細かさは検出を選んだ後に次の画面で聞く
    // （貼り付けには効かない設定を同じ画面に並べると分かりにくいため）。
    menu.innerHTML =
      // ytPeek: 配列＝調べた結果（0個なら押せない）／null＝分からなかった（今までどおり押せる）
      (hasYt ? (Array.isArray(ytPeek) && !ytPeek.length
                ? item('yt', 'YouTubeのチャプターを取得', 'この動画にはYouTubeのチャプターがありません', true)
                : item('yt', Array.isArray(ytPeek) ? `YouTubeのチャプターを取得（${ytPeek.length}個）` : 'YouTubeのチャプターを取得',
                       '動画に付いているブックマークをそのまま取り込む（無料・最も正確）', false)) : '')
      + (own ? item('sub', '字幕から検出',
             'AI が字幕から内容を判断してブックマークを作成。字幕がない場合は先に「字幕生成」を実行。', false)
      + item('list', '自分で一括入力', 'ブックマーク名と時間をまとめて貼り付け・手入力する', false) : '');
    document.body.appendChild(menu);
    _fitPopup(menu, anchorEl);
    menu.style.visibility = '';

    const done = val => {
      menu.remove();
      document.removeEventListener('mousedown', onOut, true);
      document.removeEventListener('keydown', onKey, true);
      resolve(val);
    };
    const onOut = e => { if (!menu.contains(e.target)) done(null); };
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
    menu.querySelectorAll('.vp-chapgen-item').forEach(b => {
      if (b.disabled) return;
      b.addEventListener('mouseenter', () => { b.style.background = 'var(--surface2,#333)'; });
      b.addEventListener('mouseleave', () => { b.style.background = 'transparent'; });
      b.addEventListener('click', () => done(b.dataset.via));
    });
    setTimeout(() => {
      document.addEventListener('mousedown', onOut, true);
      document.addEventListener('keydown', onKey, true);
    }, 0);
  });
}

// 検出結果の確認ダイアログ。ここを通さずにブックマークへ書き込まない。
// resolve は { chaps, divs, withEnd, replaceAuto, replaceAll } / キャンセルは null
function _chapReviewDialog(chaps, info) {
  return new Promise(resolve => {
    document.getElementById('vp-chap-rv-bg')?.remove();
    const autoCount = Number(info?.autoCount) || 0;
    const handCount = Number(info?.handCount) || 0;
    const starAuto  = Number(info?.starAuto) || 0;   // ★を付けた自動チャプター（入れ替えでも残す v52.981）
    const bmCount   = autoCount + handCount + starAuto;
    let bg = document.createElement('div');
    bg.id = 'vp-chap-rv-bg';
    bg.style.cssText = 'position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:16px';

    // タイトルは長いものが切れて読めなかった。
    //
    // 経緯: input(1行) → textarea + 高さを測って伸ばす、と直したが、まだ切れるという報告。
    // textarea は「rows で決まる高さ」しか持たないので、中身に合わせるには JS で測って
    // height を入れるしかなく、測った時点と描かれる時点で条件が違うと必ずずれる
    // （フォントの遅延適用・スクロールバーの出現・幅の変更）。測る限りこの穴は塞がらない。
    //
    // だから測るのをやめる。contenteditable の div は普通のブロック要素なので、
    // 中身が増えれば高さが勝手に伸びる。JS の計算もイベントも要らず、ずれようがない。
    // 読み出しは textContent なので、貼り付けにHTMLが混ざっても取り込まない。
    // contenteditable には placeholder が無いので空のときだけ薄字を出す
    if (!document.getElementById('vp-chap-ph-style')) {
      const st = document.createElement('style');
      st.id = 'vp-chap-ph-style';
      st.textContent = '.vp-chap-title:empty::before{content:attr(data-ph);color:var(--text3,#999)}';
      document.head.appendChild(st);
    }

    // 仕切り（大きな区切り）は、その位置のチャプターの上に出す。文字は直せる・× で外せる
    const divAt = new Map((Array.isArray(info?.divs) ? info.divs : []).map(d => [d.at, d.label]));
    const divRow = i => divAt.has(i) ? `
      <div class="vp-chap-divrow" data-at="${i}" style="display:flex;align-items:center;gap:6px;padding:10px 2px 4px;border-bottom:2px solid var(--text3,#888)">
        <div class="vp-chap-divt" contenteditable="plaintext-only" data-ph="仕切りの文字"
          style="flex:1;min-width:0;font-size:12.5px;font-weight:700;color:var(--text,#eee);outline:none;padding:2px 4px;border-radius:5px;border:1px dashed transparent"
          onfocus="this.style.borderColor='var(--accent)'" onblur="this.style.borderColor='transparent'"></div>
        <span style="font-size:9.5px;color:var(--text3,#999);flex-shrink:0">仕切り</span>
        <button type="button" class="vp-chap-divx" title="この仕切りを入れない"
          style="flex-shrink:0;width:22px;height:20px;padding:0;border-radius:5px;border:1px solid var(--border,#444);background:transparent;color:var(--text3,#999);cursor:pointer;font-family:inherit">×</button>
      </div>` : '';
    const rows = chaps.map((c, i) => divRow(i) + `
      <div style="display:flex;align-items:flex-start;gap:7px;padding:5px 2px;border-bottom:0.5px solid var(--border,#444)">
        <input type="checkbox" class="vp-chap-ck" data-i="${i}" checked style="flex-shrink:0;accent-color:var(--accent);width:15px;height:15px;cursor:pointer;margin-top:4px">
        <button class="vp-chap-seek" data-t="${c.time}" title="ここから再生"
          style="flex-shrink:0;padding:2px 7px;border-radius:5px;border:1.5px solid var(--accent);background:transparent;color:var(--accent);
                 font-size:11.5px;font-family:'DM Mono',monospace;cursor:pointer">${_chapFmt(c.time)}</button>
        <div class="vp-chap-title" data-i="${i}" contenteditable="plaintext-only" data-ph="タイトルを入力..."
          style="flex:1;min-width:0;font-size:11.5px;line-height:1.45;padding:5px 7px;border:1px solid var(--border,#444);border-radius:6px;
                 background:var(--surface,#222);color:var(--text,#eee);font-family:inherit;outline:none;
                 white-space:pre-wrap;overflow-wrap:anywhere;box-sizing:border-box"></div>
      </div>`).join('');

    bg.innerHTML = `
      <div class="vp-chap-rv-card" style="background:var(--surface,#222);border:1.5px solid var(--border,#444);border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.45);
                  width:100%;max-width:560px;max-height:86vh;display:flex;flex-direction:column;overflow:hidden">
        <div style="padding:12px 14px 8px;border-bottom:0.5px solid var(--border,#444)">
          <div class="vp-flow-dup" style="font-size:13px;font-weight:700;color:var(--text,#eee)">📑 自動ブックマーク</div>
          <div style="font-size:10.5px;color:var(--text3,#999);margin-top:3px">${_escAttr(info?.note || '')}</div>
          ${info?.warn ? `<div style="font-size:10.5px;color:var(--accent);margin-top:2px">⚠ ${_escAttr(info.warn)}</div>` : ''}
        </div>
        ${info?.canRedo ? `
        <div style="padding:8px 14px 0">
          <div style="font-size:10.5px;color:var(--text3,#999);margin-bottom:4px">件数を変えて検出し直せます</div>
          <div style="display:flex;gap:5px">
            ${CHAP_GRAIN_KEYS.map(k => {
              const on = k === info.grain;
              return `<button class="vp-chap-grain" data-g="${k}" ${on ? 'disabled' : ''}
                style="flex:1;padding:5px 4px;border-radius:7px;border:1.5px solid ${on ? 'var(--accent)' : 'var(--border,#444)'};
                       font-size:10.5px;font-weight:600;cursor:${on ? 'default' : 'pointer'};font-family:inherit;
                       background:${on ? 'var(--accent)' : 'var(--surface2,#2a2a2a)'};color:${on ? '#fff' : 'var(--text2,#bbb)'}"
                >${CHAP_GRAINS[k].label}</button>`;
            }).join('')}
          </div>
          <div style="display:flex;gap:6px;align-items:center;margin-top:6px;flex-wrap:wrap">
            <input id="vp-chap-redo-num" inputmode="numeric" placeholder="15" autocomplete="off" value="${CHAP_GRAINS[info.grain] ? '' : _escAttr(info.grain || '')}"
              style="width:64px;box-sizing:border-box;padding:4px 6px;border-radius:7px;border:1.5px solid var(--border,#444);background:var(--surface,#222);
                     color:var(--text,#eee);font-size:16px;text-align:right;font-family:inherit;outline:none">
            <span style="font-size:11px;color:var(--text2,#bbb)">件で</span>
            <button id="vp-chap-redo-go" disabled style="${_adjBtnStyle()};padding:5px 11px;font-size:11px;opacity:.45">作り直す</button>
            <span id="vp-chap-redo-hint" style="font-size:10px;color:var(--text3,#999)">${CHAP_COUNT_MIN}〜${CHAP_COUNT_MAX}件</span>
          </div>
        </div>` : ''}
        <div style="display:flex;gap:6px;padding:7px 14px 0">
          <button id="vp-chap-all"  style="${_adjBtnStyle()}">すべて選択</button>
          <button id="vp-chap-none" style="${_adjBtnStyle()}">すべて解除</button>
        </div>
        <div class="vp-chap-rv-list" style="flex:1;overflow-y:auto;padding:4px 14px 8px;min-height:60px">${rows}</div>
        <div style="padding:8px 14px;border-top:0.5px solid var(--border,#444);display:flex;flex-direction:column;gap:6px">
          ${divAt.size ? `<label style="display:flex;align-items:flex-start;gap:7px;font-size:11px;color:var(--text2,#bbb);cursor:pointer">
            <input type="checkbox" id="vp-chap-divs" checked style="accent-color:var(--accent);margin-top:1px;flex-shrink:0">
            <span id="vp-chap-divs-lbl">大きな区切りに仕切りを入れる（${divAt.size}本）<div style="font-size:10px;color:var(--text3,#999)">ブックマークの間に文字だけの仕切りを挟みます。あとで「✎ 仕切り」から名前・位置を直せます</div></span>
          </label>` : ''}
          <label style="display:flex;align-items:flex-start;gap:7px;font-size:11px;color:var(--text2,#bbb);cursor:pointer">
            <input type="checkbox" id="vp-chap-end" style="accent-color:var(--accent);margin-top:1px;flex-shrink:0">
            <span>終了時間を入れる（次の開始まで）<div style="font-size:10px;color:var(--text3,#999)">ブックマーク1つが区間になり、そのままループ再生できます</div></span>
          </label>
          ${bmCount ? `
          <div style="font-size:11px;color:var(--text2,#bbb)">
            <div style="font-weight:700;margin-bottom:5px">いまあるブックマーク ${bmCount}件をどうするか</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button type="button" class="vp-chap-mode" data-mode="add"
                style="${_adjBtnStyle('var(--accent)','var(--on-accent)')};padding:6px 11px;font-size:11.5px">追加する</button>
              ${autoCount ? `<button type="button" class="vp-chap-mode" data-mode="auto"
                style="${_adjBtnStyle()};padding:6px 11px;font-size:11.5px">自動の${autoCount}件だけ入れ替える</button>` : ''}
              <button type="button" class="vp-chap-mode" data-mode="all"
                style="${_adjBtnStyle()};padding:6px 11px;font-size:11.5px">全部入れ替える</button>
            </div>
            <div id="vp-chap-mode-note" style="font-size:10px;color:var(--text3,#999);margin-top:5px">
              いまの${bmCount}件はそのまま残します</div>
          </div>` : ''}
        </div>
        <div style="padding:9px 14px 12px;display:flex;gap:7px;justify-content:flex-end">
          <button id="vp-chap-cancel" style="${_adjBtnStyle()};padding:6px 12px;font-size:11.5px">追加しない</button>
          <button id="vp-chap-ok" style="${_adjBtnStyle('var(--accent)','var(--on-accent)')};padding:6px 12px;font-size:11.5px">✔ ブックマークに追加</button>
        </div>
      </div>`;
    const fm = _flowEmbed(bg, () => onX());
    bg = fm.root;

    // タイトルを流し込み、中身に合わせて高さを合わせる。
    // タイトルを流し込む。高さは要素が勝手に持つので計算しない。
    // Enter は改行ではなく確定扱い（タイトルに改行は要らない）。
    bg.querySelectorAll('.vp-chap-title').forEach(t => {
      t.textContent = chaps[Number(t.dataset.i)]?.label || '';
      t.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); t.blur(); } });
    });
    // 仕切りの文字を流し込む。× で外す・全体のチェックで出し入れする
    const divRows = () => Array.from(bg.querySelectorAll('.vp-chap-divrow'));
    const paintDivs = () => {
      const on = bg.querySelector('#vp-chap-divs')?.checked !== false;
      divRows().forEach(r => { r.style.display = on ? 'flex' : 'none'; });
      const lbl = bg.querySelector('#vp-chap-divs-lbl');
      if (lbl?.firstChild) lbl.firstChild.textContent = `大きな区切りに仕切りを入れる（${divRows().length}本）`;
    };
    divRows().forEach(r => {
      const t = r.querySelector('.vp-chap-divt');
      t.textContent = divAt.get(Number(r.dataset.at)) || '';
      t.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); t.blur(); } });
      r.querySelector('.vp-chap-divx').addEventListener('click', () => { r.remove(); paintDivs(); });
    });
    bg.querySelector('#vp-chap-divs')?.addEventListener('change', paintDivs);

    const cks = () => Array.from(bg.querySelectorAll('.vp-chap-ck'));
    // 既存のブックマークをどうするか。既定は「追加する」（消さない方）。
    let _chapMode = 'add';
    const MODE_NOTE = {
      add:  `いまの${bmCount}件はそのまま残します`,
      auto: `自動で作った${autoCount}件を消してから入れます。手で作った${handCount}件は残ります` + (starAuto ? `（★を付けた${starAuto}件も残します）` : ''),
      all:  `いまの${bmCount}件を全部消してから入れます（手で作った${handCount}件も消えます）`,
    };
    const paintOk = () => {
      const n = cks().filter(c => c.checked).length;
      const ok = bg.querySelector('#vp-chap-ok');
      ok.textContent = (_chapMode === 'add' ? `✔ ブックマークに追加（${n}件）`
                                            : `✔ 入れ替える（${n}件）`);
      ok.disabled = !n;
      ok.style.opacity = n ? '1' : '.45';
    };
    const paintMode = () => {
      bg.querySelectorAll('.vp-chap-mode').forEach(b => {
        const on = b.dataset.mode === _chapMode;
        b.style.background = on ? 'var(--accent)' : 'var(--surface2,#2a2a2a)';
        b.style.color      = on ? 'var(--on-accent,#fff)' : 'var(--text2,#bbb)';
      });
      const note = bg.querySelector('#vp-chap-mode-note');
      if (note) note.textContent = MODE_NOTE[_chapMode] || '';
      paintOk();
    };
    bg.querySelectorAll('.vp-chap-mode').forEach(b => b.addEventListener('click', () => {
      _chapMode = b.dataset.mode; paintMode();
    }));
    const done = val => {
      fm.close();
      document.removeEventListener('keydown', onKey, true);
      resolve(val);
    };
    const onKey = e => { if (e.key === 'Escape' && (!fm.inWin || _flowWin.visible)) { e.stopPropagation(); onX(); } };
    function onX() { if (fm.inWin) _flowWinHide(); else done(null); }

    bg.querySelectorAll('.vp-chap-seek').forEach(b =>
      b.addEventListener('click', () => _seekTo(Number(b.dataset.t) || 0)));
    // 別の粒度を押したら、この結果は捨てて検出からやり直す
    bg.querySelectorAll('.vp-chap-grain').forEach(b => {
      if (b.disabled) return;
      b.addEventListener('click', () => done({ redo: true, grain: b.dataset.g }));
    });
    // 件数を自分で入れて作り直す（今と同じ件数なら押せない）
    const rNum = bg.querySelector('#vp-chap-redo-num'), rGo = bg.querySelector('#vp-chap-redo-go'), rHint = bg.querySelector('#vp-chap-redo-hint');
    if (rNum && rGo) {
      const rSync = () => {
        const n = _chapCountOf(rNum.value), okN = !!n && String(n) !== String(info.grain);
        rGo.disabled = !okN; rGo.style.opacity = okN ? '1' : '.45';
        if (rHint) { const bad = !!String(rNum.value).trim() && !n; rHint.textContent = bad ? `${CHAP_COUNT_MIN}〜${CHAP_COUNT_MAX}の数字で入れてください` : `${CHAP_COUNT_MIN}〜${CHAP_COUNT_MAX}件`; rHint.style.color = bad ? 'var(--red,#e05a4a)' : 'var(--text3,#999)'; }
      };
      const rGoNow = () => { const n = _chapCountOf(rNum.value); if (n && String(n) !== String(info.grain)) done({ redo: true, grain: String(n) }); };
      rNum.addEventListener('input', rSync);
      rNum.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); rGoNow(); } });
      rGo.addEventListener('click', rGoNow);
      rSync();
    }
    cks().forEach(c => c.addEventListener('change', paintOk));
    bg.querySelector('#vp-chap-all').addEventListener('click',  () => { cks().forEach(c => { c.checked = true;  }); paintOk(); });
    bg.querySelector('#vp-chap-none').addEventListener('click', () => { cks().forEach(c => { c.checked = false; }); paintOk(); });
    bg.querySelector('#vp-chap-cancel').addEventListener('click', () => done(null));
    if (!fm.inWin) bg.addEventListener('mousedown', e => { if (e.target === bg) done(null); });
    bg.querySelector('#vp-chap-ok').addEventListener('click', () => {
      const titles = {};
      bg.querySelectorAll('.vp-chap-title').forEach(el => { titles[el.dataset.i] = (el.textContent || '').replace(/\s+/g, ' ').trim(); });
      const picked = cks().filter(c => c.checked).map(c => {
        const i = c.dataset.i;
        return { ...chaps[Number(i)], label: titles[i] ?? chaps[Number(i)].label };
      });
      if (!picked.length) return;
      // 仕切りは、その位置か後ろで最初に選ばれているチャプターの頭に付ける（外したチャプターの上には残さない）
      const pickedIdx = cks().filter(c => c.checked).map(c => Number(c.dataset.i));
      const divs = [];
      if (bg.querySelector('#vp-chap-divs')?.checked) {
        for (const r of divRows()) {
          const label = (r.querySelector('.vp-chap-divt')?.textContent || '').replace(/\s+/g, ' ').trim();
          const j = pickedIdx.find(k => k >= Number(r.dataset.at));
          if (!label || j == null) continue;
          const time = chaps[j].time;
          if (!divs.some(d => d.time === time)) divs.push({ time, label });
        }
      }
      done({
        chaps: picked,
        divs,
        withEnd:     !!bg.querySelector('#vp-chap-end')?.checked,
        replaceAuto: _chapMode === 'auto',
        replaceAll:  _chapMode === 'all',
      });
    });
    if (bmCount) paintMode(); else paintOk();
    document.addEventListener('keydown', onKey, true);
  });
}

// ブックマークへの反映。空では何も書かない・既存は消さない（置き換えは明示指定時のみ）。
function _applyChapters(id, sel, duration) {
  const v = (window.videos || []).find(x => x.id === id);
  if (!v || !sel?.chaps?.length) return { added: 0, divs: 0 };
  if (!Array.isArray(v.bookmarks)) v.bookmarks = [];

  // 明示的に選ばれた時だけ消す。既定（追加）では1件も消さない。
  // replaceAll は手で作ったものも消える＝確認画面でその旨と件数を出している。
  if (sel.replaceAll)       v.bookmarks = [];
  else if (sel.replaceAuto) v.bookmarks = v.bookmarks.filter(b => b.auto !== 'chapter' || b.star);   // ★を付けたものは残す（v52.981）

  // 再実行で同じ位置が二重にならないよう、近接する既存の自動チャプターは飛ばす
  const dup = t => v.bookmarks.some(b => b.auto === 'chapter' && Math.abs((b.time || 0) - t) <= CHAP_DUP_SEC);
  const list = sel.chaps.filter(c => !dup(c.time));

  if (sel.withEnd) {
    const dur = Number(duration) || 0;
    for (let i = 0; i < list.length; i++) {
      const next = list[i + 1] ? list[i + 1].time : (dur || 0);
      if (next > list[i].time + 1) list[i].endTime = Math.round(next);
    }
  }
  for (const c of list) {
    const bm = { time: c.time, label: c.label || '', note: c.note || '', auto: 'chapter' };
    if (c.endTime != null) bm.endTime = c.endTime;
    v.bookmarks.push(bm);
  }
  v.bookmarks.sort((a, b) => a.time - b.time);
  // 仕切りは、もう全部入っているチャプターに対してだけでも入れられる（再実行で仕切りだけ欲しい時）
  const divs = _applyChapterDividers(v, sel.divs);
  if (list.length || divs || sel.replaceAll || sel.replaceAuto) {
    window.debounceSave?.();
    _refreshBmList(id);
  }
  return { added: list.length, divs };
}

// 仕切りの反映。ブックマークとは別の列（v.bmDividers）に置く。
// 置き換えるのは前に自動で入れた仕切り（auto）だけ。手で入れた・直した仕切りは残す。
// 新しく入る仕切りが1本も無ければ、何も触らない（空や欠けで上書きしない）。
function _applyChapterDividers(v, divs) {
  const keep  = _divList(v).filter(d => !(_divOk(d) && d.auto));
  const fresh = [];
  for (const d of (Array.isArray(divs) ? divs : [])) {
    const t = Math.round(Number(d?.time));
    const label = String(d?.label || '').replace(/\s+/g, ' ').trim().slice(0, CHAP_DIV_LABEL_MAX);
    if (!Number.isFinite(t) || !label) continue;
    // 手で入れた仕切りと同じ位置・同じ時刻の2本目には足さない
    if (keep.some(k => _divOk(k) && Number(k.time) === t) || fresh.some(f => f.time === t)) continue;
    fresh.push({ time: t, label, auto: true });
  }
  if (!fresh.length) return 0;
  v.bmDividers = keep.concat(fresh).sort((a, b) => (Number(a?.time) || 0) - (Number(b?.time) || 0));
  return fresh.length;
}

// この動画の字幕本文（VTT）を1つ取る。再生中でメモリにあればそれを使う。
async function _chapGetVtt(fileId, gdToken, subs) {
  if (_gdFileId === fileId && _gdSubTracks.length) {
    const t = _gdSubTracks[_gdSubIndex >= 0 ? _gdSubIndex : 0] || _gdSubTracks[0];
    if (t?.rawVtt) return t.rawVtt;
  }
  const cand = subs?.[0];
  if (!cand) return '';
  // 動画本体と同じ同一オリジンプロキシ経由で取る（CORS・認証の追加対応が不要）
  const res = await fetch(`/api/drive?fileId=${encodeURIComponent(cand.id)}&token=${encodeURIComponent(gdToken)}`);
  if (!res.ok) throw new Error(`字幕の取得に失敗 (${res.status})`);
  return _srtToVtt(_gdSubDecode(await res.arrayBuffer()));
}

// ── YouTubeに埋め込まれたチャプターを取る ──────────────────
// 説明文のタイムスタンプがYouTubeのチャプターの正体なので、説明文を取って読む。
// AIを通さないので無料・一瞬。時刻も名前も投稿者が書いたそのままで、推測が入らない。
// 以前は再生パネルの「📑 チャプター」欄にあった「再取得」がこれ。
function _ytReadonlyToken() {
  if (window._ytToken) return Promise.resolve(window._ytToken);
  return new Promise((resolve, reject) => {
    try {
      google.accounts.oauth2.initTokenClient({
        client_id: '502684957551-bal1rfuj3vanhu1j6p452bsvc6gmcp7u.apps.googleusercontent.com',
        scope: 'https://www.googleapis.com/auth/youtube.readonly',
        callback: resp => {
          if (resp.error) return reject(new Error('認証エラー: ' + resp.error));
          window._ytToken = resp.access_token;
          resolve(resp.access_token);
        },
      }).requestAccessToken();
    } catch (e) { reject(e); }
  });
}

async function _ytFetchEmbeddedChapters(ytId, retried) {
  const token = await _ytReadonlyToken();
  const url = `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${encodeURIComponent(ytId)}&maxResults=1`;
  const res  = await fetch(url, { headers: { Authorization: 'Bearer ' + token } });
  // 保存していたトークンが切れていることがある。一度だけ取り直してやり直す
  if (res.status === 401 && !retried) {
    window._ytToken = null;
    return _ytFetchEmbeddedChapters(ytId, true);
  }
  const data = await res.json().catch(() => ({}));
  if (data.error) throw new Error(data.error.message || `YouTubeの取得に失敗 (${res.status})`);
  if (!res.ok)    throw new Error(`YouTubeの取得に失敗 (${res.status})`);
  const desc = data.items?.[0]?.snippet?.description || '';
  return window.parseYtTimestamps ? window.parseYtTimestamps(desc) : [];
}

// メニューを出す前に、この動画にYouTubeのチャプターがあるかを調べる（v52.929・オーナー「押してみないと分からないのは嫌」。v52.932 で開いた時点に前倒し）。
// 自前のサーバー（/api/yt-videos・APIキー）で説明文を読むので、Googleのログイン画面は出ない。
// 返り値: チャプターの配列（0個なら空）／分からなかったら null（非公開・通信失敗など。そのときは今までどおり押せる）
// 調べた結果を動画IDごとに覚える（このページを開いている間だけ。動画のデータには書かない）
//   配列 … 調べた結果（0個なら空）／ null … 調べられなかった
const _ytChapCache = new Map();
const _ytChapInflight = new Map();
function _ytChapLookup(ytId) {
  if (_ytChapCache.has(ytId)) return Promise.resolve(_ytChapCache.get(ytId));
  if (_ytChapInflight.has(ytId)) return _ytChapInflight.get(ytId);
  const pr = _ytPeekChapters(ytId).then(r => { _ytChapInflight.delete(ytId); if (r) _ytChapCache.set(ytId, r); return r; });
  _ytChapInflight.set(ytId, pr);
  return pr;
}
async function _ytChapPrecheck(id) {
  const v = (window.videos || []).find(x => x.id === id);
  const ytId = _vYtId(v);
  if (!ytId) return;
  await _ytChapLookup(ytId);
  window._wkAiMenuRefresh?.();   // AI のメニューが開いていれば、自動チャプターの行に数を出す
}
window._vpYtChapPrecheck = _ytChapPrecheck;
// まとめて作る画面（js/bulk.js）が、1本のときと同じ件数の選択肢・同じ読み方を使うための窓口（v53.181）。読むだけ
window._vpChapKit = {
  keys: CHAP_GRAIN_KEYS.slice(), min: CHAP_COUNT_MIN, max: CHAP_COUNT_MAX,
  countOf: _chapCountOf,
  descs: CHAP_DESCS, descKeys: CHAP_DESC_KEYS.slice(), descKey: _chapDescKey, descSet: _chapDescSet, descPickHTML: _chapDescPickHTML, descPickWire: _chapDescPickWire,   // 説明の分量（v53.199）
  everySecs: CHAP_EVERY_SECS.slice(), secLabel: _chapSecLabel,   // 「時間で決める」の間隔の一覧（1本のときと同じ）
  // YouTube のチャプター（自前のサーバー・Google のログインなし）。配列／null（調べられない・YouTube でない）
  ytChaps(id) { const v = (window.videos || []).find(x => x.id === id); const yt = v && v.pt !== 'gdrive' ? _vYtId(v) : ''; return yt ? _ytChapLookup(yt) : Promise.resolve(null); },
};

async function _ytPeekChapters(ytId) {
  try {
    const r = await fetch('/api/yt-videos?ids=' + encodeURIComponent(ytId));
    if (!r.ok) return null;
    const d = await r.json();
    const it = (d.items || []).find(x => x.id === ytId);
    if (!it || typeof it.desc !== 'string') return null;
    return window.parseYtTimestamps ? window.parseYtTimestamps(it.desc) : null;
  } catch (e) { return null; }
}

// ── いまあるブックマークに、説明だけを入れる（v53.199・オーナー決定「後から説明だけ入れる機能は要る」）──
// 字幕（話の内容）から、各ブックマークの区間で語られていることを説明（bm.note）に入れる。
// ・書くのは bm.note だけ。ブックマークの時刻・名前・★・仕切りは変えない。メモには触らない。
// ・既定は説明が空のブックマークだけ。自分で書いた説明は変えない（窓で「すでにある説明も作り直す」を選んだときだけ入れ替える）。
// ・AI が何も返さなかったブックマークは変えない（空で上書きしない）。待っている間に手で直した説明も変えない。
// ・終わった後の帯の「元に戻す」で、入れた説明だけを前の文に戻す（その後に手で直したものは戻さない）。
let _bmDescBusy = null;   // { id, start }（作成中は1つだけ。画面の中だけ）
window.vpBmDescBusy = () => _bmDescBusy;
// 説明を入れられるブックマークの数（AI のメニューが読む）: { empty, filled }
window.vpBmDescCount = function(id) {
  const bms = _getBookmarks(id);
  const empty = bms.filter(b => !String(b.note || '').trim()).length;
  return { empty, filled: bms.length - empty };
};
function _bmDescDialog(id) {
  return new Promise(resolve => {
    document.getElementById('vp-bmdesc-bg')?.remove();
    const c = window.vpBmDescCount(id);
    let key = _chapDescKey(); if (key === 'none') key = 'short';
    const bg = document.createElement('div');
    bg.id = 'vp-bmdesc-bg';
    bg.style.cssText = 'position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:16px';
    bg.innerHTML = `
      <div style="background:var(--surface,#222);border:1.5px solid var(--border,#444);border-radius:14px;box-shadow:0 12px 40px rgba(0,0,0,.45);
                  width:100%;max-width:400px;max-height:86vh;display:flex;flex-direction:column;overflow:hidden">
        <div style="padding:12px 14px 8px;border-bottom:0.5px solid var(--border,#444)">
          <div style="font-size:13px;font-weight:700;color:var(--text,#eee)">📝 ブックマークの説明</div>
          <div style="font-size:10.5px;color:var(--text3,#999);margin-top:3px">字幕から、各ブックマークで語られていることを説明に入れます</div>
        </div>
        <div style="padding:10px 14px;display:flex;flex-direction:column;gap:9px;flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain">
          <div id="vp-bmdesc-target" style="font-size:12px;color:var(--text,#eee);line-height:1.6"></div>
          ${c.filled ? `<label style="display:flex;align-items:flex-start;gap:7px;font-size:11.5px;color:var(--text2,#bbb);cursor:pointer">
            <input type="checkbox" id="vp-bmdesc-all" style="accent-color:var(--accent);margin-top:2px;flex-shrink:0">
            <span>すでに説明がある${c.filled}件も作り直す<div style="font-size:10px;color:var(--text3,#999)">今の説明は入れ替わります。自分で書いた説明も入れ替わるので注意してください</div></span>
          </label>` : ''}
          ${_chapDescPickHTML(key, ['short', 'mid', 'long'])}
        </div>
        <div style="padding:9px 14px 12px;display:flex;gap:7px;justify-content:flex-end;border-top:0.5px solid var(--border,#444)">
          <button id="vp-bmdesc-cancel" style="${_adjBtnStyle()};padding:6px 12px;font-size:11.5px">キャンセル</button>
          <button id="vp-bmdesc-ok" style="${_adjBtnStyle('var(--accent)','var(--on-accent)')};padding:6px 12px;font-size:11.5px">説明を入れる</button>
        </div>
      </div>`;
    document.body.appendChild(bg);
    const all = bg.querySelector('#vp-bmdesc-all'), ok = bg.querySelector('#vp-bmdesc-ok'), tg = bg.querySelector('#vp-bmdesc-target');
    const sync = () => {
      const n = c.empty + (all?.checked ? c.filled : 0);
      tg.textContent = all?.checked ? `${n}件のブックマーク全部に入れます`
        : c.empty ? `説明が空の${c.empty}件に入れます` + (c.filled ? `（説明がある${c.filled}件は変えません）` : '')
        : 'どのブックマークにも説明があります。作り直すときは下にチェックを入れてください';
      ok.disabled = !n; ok.style.opacity = n ? '1' : '.45';
    };
    all?.addEventListener('change', sync); sync();
    _chapDescPickWire(bg, k => { key = k; });
    const done = v => { bg.remove(); document.removeEventListener('keydown', onKey, true); resolve(v); };
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
    bg.querySelector('#vp-bmdesc-cancel').addEventListener('click', () => done(null));
    ok.addEventListener('click', () => { _chapDescSet(key); done({ desc: key, all: !!all?.checked }); });
    bg.addEventListener('click', e => { if (e.target === bg) done(null); });
    document.addEventListener('keydown', onKey, true);
  });
}
// 字幕を AI に渡す形（[M:SS] 本文 の行）で読む。自動ブックマークの「字幕から検出」と同じ探し方・同じ読み方。
// ブックマークの説明と解説ノート（js/vp-ainote.js）が使う。読むだけ。無い・読めないときは理由つきで投げる
async function _subTranscriptOf(v, gdToken) {
  const isGd = v.pt === 'gdrive';
  const fileId = isGd ? (v.id || '').replace(/^gd-/, '') : '';
  const subs = isGd ? await _gdFindSubtitleFiles(fileId, gdToken).catch(() => [])
                    : _ytSubList(await _ytSubFetch(_vYtId(v), true));
  // 探せなかった（通信の失敗・認証切れ）のを「字幕が無い」と言わない（v53.358。探せたときだけ _gdSubLookup に入る）
  if (!subs.length && isGd && !_gdSubLookup.has(fileId)) throw new Error(_gdSubCantRead());
  if (!subs.length) { const e = new Error('字幕が見つかりません。先に「AI」の「字幕生成」で字幕を作ってください'); e.noSub = true; throw e; }
  const vtt = isGd ? await _chapGetVtt(fileId, gdToken, subs) : (subs[0]?.srt ? _srtToVtt(subs[0].srt) : '');
  const tr = _vttToTranscript(vtt, CHAP_TR_MAX);
  if (!tr.text) throw new Error('字幕を読み取れませんでした');
  return tr;
}
// preset（検査・一括用）: { desc, all } を渡すと窓を出さない
window.vpBmDescAuto = async function(id, preset) {
  const v = (window.videos || []).find(x => x.id === id);
  const isYt = !!_vYtId(v), isGd = !!(v && v.pt === 'gdrive');
  const silent = !!(preset && preset.silent);   // 一括（js/bulk.js）: お知らせ・帯を出さず、結果だけ返す（v53.311）
  const say = m => { if (!silent) window.toast?.(m, 7000); return { ok: false, error: m }; };
  if (!v || (!isGd && !isYt)) return say('YouTube または Google Drive の動画のみ対応しています');
  if (_bmDescBusy) return say('ほかの動画の説明を作成中です。終わってから始めてください');
  if (!_getBookmarks(id).length) return say('ブックマークがありません。先に「自動ブックマーク」で作ってください');
  const user = window._firebaseCurrentUser?.();
  if (!user) return say('ログインが必要です');
  const gdToken = isGd ? window.getDriveTokenIfAvailable?.() : null;
  if (isGd && !gdToken) return say('Google Drive の認証が必要です。動画を一度再生してください。');

  const sel = preset || await _bmDescDialog(id);
  if (!sel) return { ok: false, skipped: true };
  const desc = _chapDescKey(sel.desc); if (desc === 'none') return { ok: false, skipped: true };

  // 始めた時点のブックマークの写し（時刻の早い順＝画面の順）。待っている間に変わっても、同じものにだけ書く
  const bms = _getBookmarks(id).slice().sort((a, b) => (a.time || 0) - (b.time || 0));
  const snap = bms.map(b => ({ time: Number(b.time) || 0, label: b.label || '', note: String(b.note || '') }));
  const want = snap.map(s => sel.all || !s.note.trim());
  if (!want.some(Boolean)) return say('説明を入れるブックマークがありません');

  const J = silent ? null : window.wkAiJobs, start = Date.now();
  _bmDescBusy = { id, start };
  J?.set('desc', { phase: 'run', head: '説明を作成中', label: CHAP_DESCS[desc].label, title: v.title || '', vid: id, start, go: '', onGo: null });
  try {
    const tr = await _subTranscriptOf(v, gdToken);

    const res = await fetch('/api/ai-summary', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        idToken: await user.getIdToken(), mode: 'chapters', source: 'bmdesc', desc, transcript: tr.text,
        items: snap.map((s, i) => ({ t: s.time, label: s.label, want: want[i] })),
        title: v.title || '', channel: v.ch || v.channel || '', playlist: v.pl || '',
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok || !d.summary) throw new Error((d.error || ('HTTP ' + res.status)) + (d.detail ? `（${d.detail}）` : ''));
    let parsed;
    try { parsed = JSON.parse(String(d.summary).replace(/^```[a-z]*\n?/i, '').replace(/\n?```\s*$/, '').trim()); }
    catch (e) { throw new Error('結果を読み取れませんでした。もう一度お試しください'); }
    if (d.usage) console.log('[bmdesc] tokens:', d.usage, '/ 概算 $', d.costUsd);
    const cost = Number(d.costUsd) || 0;

    // 書く: 番号が実在し・頼んだもので・文があり・待っている間に説明が変わっていないブックマークだけ
    const pts = Array.isArray(parsed?.points) ? parsed.points : (Array.isArray(parsed) ? parsed : []);
    const cur = _getBookmarks(id);
    const done = [];   // { bm, prev, text }
    const seen = new Set();
    for (const p of pts) {
      const i = Math.round(Number(p?.i)) - 1;
      if (!(i >= 0 && i < snap.length) || !want[i] || seen.has(i)) continue;
      seen.add(i);
      const text = _chapDescClean(p?.text, desc);
      if (!text) continue;
      const s = snap[i];
      const bm = cur.find(b => (Number(b.time) || 0) === s.time && (b.label || '') === s.label && String(b.note || '') === s.note);
      if (!bm || text === s.note) continue;
      bm.note = text;
      done.push({ bm, prev: s.note, text });
    }
    _bmDescBusy = null;
    if (!done.length) {
      J?.set('desc', { phase: 'fail', head: '説明を入れられませんでした', label: 'AI が説明を返しませんでした（ブックマークは変えていません）', title: v.title || '', go: '' });
      return { ok: true, n: 0, cost };
    }
    window.debounceSave?.();
    _refreshBmList(id);
    const undo = quiet => {   // quiet＝一括の「元に戻す」がまとめて知らせる（戻した件数を返す）
      let n = 0;
      for (const x of done) if (String(x.bm.note || '') === x.text) { x.bm.note = x.prev; n++; }   // その後に手で直したものは戻さない
      if (n) { window.debounceSave?.(); _refreshBmList(id); }
      if (quiet !== true) window.toast?.(n ? `↩ ${n}件の説明を元に戻しました` : '元に戻せる説明はありませんでした');
      return n;
    };
    const miss = want.filter(Boolean).length - done.length;
    J?.set('desc', { phase: 'done', head: `説明を${done.length}件入れました`, title: v.title || '',
      label: (miss ? `${miss}件は字幕から読み取れず、変えていません` : '') + (d.clipped || tr.clipped ? ' 字幕が長いため後半は読み取れていません' : ''),
      go: '元に戻す', goOnly: true, onGo: () => undo(), ttl: 90000 });
    if (!silent) window.toast?.(`📝 ${done.length}件のブックマークに説明を入れました`);
    return { ok: true, n: done.length, miss, cost, undo };
  } catch (e) {
    _bmDescBusy = null;
    console.warn('[bmdesc] 失敗:', e);
    J?.set('desc', { phase: 'fail', head: '説明を作れませんでした', label: e?.message || String(e), title: v.title || '', go: '' });
    return { ok: false, error: e?.message || String(e), noSub: !!e?.noSub };
  }
};

window.vpGenChapters = async function(id, preset) {
  const silent = !!(preset && preset.silent);
  let job = null;   // ボタンから始めたときの作業（窓・帯・ボタンの表示はこれから作る）。一括処理(preset)は null
  const fail = (msg) => { if (!silent && !job?.cancelled) window.toast?.(msg, job ? 9000 : undefined); return { ok: false, error: msg }; };

  const v = (window.videos || []).find(x => x.id === id);
  const isYt = !!_vYtId(v);
  const isGd = !!(v && v.pt === 'gdrive');
  if (!v || (!isGd && !isYt)) return fail('YouTube または Google Drive の動画のみ対応しています');

  const user = window._firebaseCurrentUser?.();
  if (!user) return fail('ログインが必要です');
  // Driveの認証が要るのはDrive動画だけ（YouTubeは字幕もURLもDriveを経由しない）
  const gdToken = isGd ? window.getDriveTokenIfAvailable?.() : null;
  if (isGd && !gdToken) return fail('Google Drive の認証が必要です。動画を一度再生してください。');

  // 作業中・確認待ちなら、新しく始めずにその窓を開く（同時に1つだけ）
  if (!preset && _chapJob) {
    _flowWinShow();
    if (_chapJob.id !== id) window.toast?.('ほかの動画でブックマークを作成中です。終わってから始めてください');
    return { ok: false, skipped: true };
  }

  const fileId = isGd ? (v.id || '').replace(/^gd-/, '') : '';
  const btn  = null;   // ボタンは AI のメニューに移った（v53.024）。進み具合は窓と帯（_chapRun）に出す
  const orig = '';
  // 窓で進めるときは、長い作業の段を窓・帯・ボタンに出す（_chapRun）。一括処理は今までどおりボタンだけ
  const setBtn = txt => { if (job) { head('作成しています…', '作成中'); _chapRun(txt); return; } if (btn) { btn.disabled = true; btn.style.opacity = '.6'; btn.textContent = txt; } };
  const endBtn = () => { if (job) return; if (btn) { btn.disabled = false; btn.style.opacity = ''; btn.innerHTML = orig; } };
  // 今どこにいるかの目印（作り方 › 件数 › 字幕の言語（字幕が無いとき） › 作成中 › 確認）
  let curVia = null, subs = [];
  const head = (sub, name) => {
    if (!job) return;
    const list = ['作り方',
      ...(curVia === 'list' ? ['貼り付け'] : curVia === 'sub' ? ['件数', ...(subs.length ? [] : ['字幕の言語'])] : []),
      '作成中', '確認'];
    _flowWinHead(sub, list, Math.max(0, list.indexOf(name)));
  };
  if (!preset) {
    job = _chapJob = { id, title: v.title || '', phase: 'ask', label: '', start: 0, cancelled: false, wake: null };
    _flowWinOpen('📑 自動ブックマーク');
    head('字幕やブックマークの有無を確かめています…', '作り方');
    _flowWin.onX = _chapStop;
    _flowWin.body.innerHTML = `<div class="vp-flow-run" style="padding:22px 16px"><span class="vp-flow-spin"></span><b>確かめています…</b></div>`;
  }

  try {
    // 1. 字幕があるか先に調べて、入り口を選ばせる
    if (!job) setBtn('⏳ 確認中…');
    // 字幕の在りか: Driveは動画と同じフォルダのSRT、YouTubeは字幕ドキュメント
    const findSubs = async () => isGd
      ? await _gdFindSubtitleFiles(fileId, gdToken).catch(() => [])
      : _ytSubList(await _ytSubFetch(_vYtId(v), true));
    // YouTubeのチャプターの有無も同時に調べる（メニューで「無い」なら押せないようにする）
    const [subsFound, ytPeek] = await Promise.all([findSubs(), (isYt && (!preset || preset.via === 'yt')) ? _ytChapLookup(_vYtId(v)) : Promise.resolve(null)]);
    subs = subsFound;
    endBtn();
    if (job?.cancelled) return { ok: false, skipped: true };
    // 細かさの説明は動画の長さで変わるので、先に尺を出しておく
    let duration = Number(v.duration) || (isGd && _gdFileId === fileId ? Number(_gdVideoEl?.duration) || 0 : 0);
    if (!duration && isYt) { try { duration = Number(_ytPlayer?.getDuration?.()) || 0; } catch (e) {} }

    // 作り方 → 2枚目（どこから作るかによって聞くことが違う）。一括実行(preset)の時は聞かない。
    //   貼り付け  → 一覧を入れてもらう
    //   字幕/動画 → 細かさを選んでもらう
    // どれもキャンセルなら通信もしない。窓では「← 戻る」で作り方からやり直せる。
    let via, input = null, pickedGrain = preset?.grain;
    if (preset) {
      via = preset.via || (subs.length ? 'sub' : 'video');
      input = via === 'list' ? (preset.input || null) : null;
      if (via === 'list' && !input) return { ok: false, skipped: true };
      // 「字幕から」と指定されて字幕が無いときは、動画から検出へ倒さず、料金がかかる前にそう返す
      // （まとめて作る bulk.js が、飛ばすか・先に字幕を作るかを決める）
      if (via === 'sub' && !subs.length && isGd && !_gdSubLookup.has(fileId)) return { ok: false, error: _gdSubCantRead() };   // 探せなかっただけ（「無い」と言わない・v53.358）
      if (via === 'sub' && !subs.length) return { ok: false, skipped: true, noSub: true };
      // 「YouTubeのチャプターから」と指定されて無い（調べられない）ときも、そう返すだけ
      // （Google のログインを出す読み方へは倒さない。bulk.js が字幕からの検出へ回す）
      if (via === 'yt' && !(Array.isArray(ytPeek) && ytPeek.length)) return { ok: false, skipped: true, noYt: true };
    } else {
      for (;;) {
        curVia = null; job.phase = 'ask';
        head('どうやって作りますか？', '作り方');
        via = await _askChapterSource(btn, isYt, ytPeek, subs.length > 0);
        if (!via || job.cancelled) return { ok: false, skipped: true };
        curVia = via;
        if (via === 'list') {
          head('ブックマーク名と時間を入れてください', '貼り付け');
          input = await _chapListDialog();
          if (input === 'back') continue;
          if (!input) return { ok: false, skipped: true };
        }
        // 粒度が要るのは「検出」だけ。yt（公式の区切り）と list（入力どおり）は聞かない
        if (via !== 'list' && via !== 'yt') {
          head('どのくらい細かく区切りますか？', '細かさ');
          pickedGrain = await _chapGrainDialog(via, duration);
          if (pickedGrain === 'back') continue;
          if (!pickedGrain) return { ok: false, skipped: true };
        }
        break;
      }
    }

    // 動画そのものをAIに読ませる時の宛先。Driveはファイル、YouTubeはURLを渡す。
    const videoSrc = isGd
      ? { source: 'gdrive', gdFileId: fileId, accessToken: gdToken }
      : { source: 'youtube', ytId: _vYtId(v), durationSec: duration || 0 };


    // 字幕が無いまま「字幕から検出」を選んだら、ここで字幕を作ってから検出へ進む。
    //
    // 【変更禁止1】vpGenSubtitle は引数なしで呼ぶこと。
    // 以前ここで preset を渡したところ、preset は一括処理(bulk)の契約なので、
    // 言語メニューも確認ダイアログも「既存の別言語から翻訳で済ませる」判断も
    // まとめて一括用の挙動に差し替わり、「💬 字幕生成」を押した時と違う結果に
    // なった。そこから連鎖して字幕そのものを壊した。
    // 引数なし＝ボタンを押したのと完全に同じ処理。ここは薄い入口に徹する。
    // 一括実行(preset)は従来どおり字幕が無ければ video へ倒すので、ここには来ない。
    //
    // 【変更禁止2】この位置（＝聞くことを全部聞き終えたあと）から動かさないこと。
    // 以前は「元／細かさ」を聞く前にここで字幕を作っていた。すると
    //   源を選ぶ → 数分待つ → やっと細かさを聞かれる
    // となり、待たされた先でまた操作を求められる。しかも細かさでキャンセルすると、
    // 作った字幕の料金だけ払って何も残らない。
    // 質問は全部先、長い処理は全部あとにする。
    if (via === 'sub' && !subs.length && !preset) {
      // 窓では、字幕生成が聞く「何語で作るか」も同じ窓の中に出る（_askSubtitleLang）。答えたら作成中の表示へ
      head('字幕を何語で作りますか？', '字幕の言語');
      _flowWinNote('この動画には字幕がまだありません。先に字幕を作ってから、ブックマークを検出します。');
      _flowWin.onAsked = () => setBtn('⏳ 字幕を作成中…');
      const g = await window.vpGenSubtitle(id);
      _flowWin.onAsked = null;
      endBtn();
      if (job.cancelled) return { ok: false, skipped: true };
      // 中止・失敗の知らせは vpGenSubtitle 側が出している（二重に出さない）
      if (!g || !g.ok) return { ok: false, skipped: !!g?.skipped, error: g?.error };
      // Driveは作った直後の検索に出てこないことがあるので、空なら一度だけ待って引き直す。
      // それでも出なければ「失敗」ではない。字幕は保存できているので、そう伝える。
      subs = await findSubs();
      if (!subs.length) { await new Promise(r => setTimeout(r, 1500)); subs = await findSubs(); }
      if (!subs.length) return fail('字幕は作成できました。一覧にまだ出てこないので、もう一度「自動ブックマーク」を押してください');
    }

    // 2. 検出
    setBtn('⏳ 検出中…');
    const idToken   = await user.getIdToken();
    const ctxFields = { title: v.title || '', channel: v.ch || v.channel || '', playlist: v.pl || '' };

    // 字幕の文字起こしは「字幕から検出」と「表の位置合わせ」の両方で使う
    let cues = [], transcript = '', clipped = false;
    const loadTranscript = async () => {
      if (transcript) return transcript;
      const vtt = isGd ? await _chapGetVtt(fileId, gdToken, subs)
                       : (subs[0]?.srt ? _srtToVtt(subs[0].srt) : '');
      const tr = _vttToTranscript(vtt, CHAP_TR_MAX);
      cues = tr.cues; clipped = tr.clipped; transcript = tr.text;
      return transcript;
    };

    const post = async payload => {
      const res = await fetch('/api/ai-summary', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.summary) {
        throw new Error((d.error || ('HTTP ' + res.status)) + (d.detail ? `（${d.detail}）` : ''));
      }
      let parsed;
      try {
        parsed = JSON.parse(String(d.summary).replace(/^```[a-z]*\n?/i, '').replace(/\n?```\s*$/, '').trim());
      } catch (e) {
        console.warn('[chapters] JSON parse 失敗:', String(d.summary).slice(0, 300));
        throw new Error('検出結果を読み取れませんでした。もう一度お試しください');
      }
      if (d.usage) console.log('[chapters] tokens:', d.usage, '/ 概算 $', d.costUsd, '/ via:', d.via);
      return { parsed, d };
    };

    // 粒度はふつうを既定にし、確認ダイアログで変えられたらその粒度で検出し直す。
    // 表から作る場合は表のとおりに区切るので粒度は使わない。
    // メニューで選ばれた細かさを初期値にする（未指定なら設定画面の既定）
    let grainKey = _chapGrainKey(pickedGrain);
    // 説明の分量。一括(preset)は渡された値（無ければ short＝今までと同じ）、画面からは件数の画面で選んだもの
    const descKey = preset ? _chapDescKey(preset.desc || 'short') : _chapDescKey();
    let totalCost = 0;

    for (;;) {
      const grain    = _chapGrain(grainKey);
      // count＝選んだ件数（全体にまんべんなく）。maxCount は前の版のサーバー向けの写し
      const freeOpts = { count: grain.count, minSec: _chapMinSec(grain, duration), maxCount: grain.count, titleLen: grain.titleLen, desc: descKey };
      let chaps = [], cost = 0, noteSrc = '', warn = '', divs = [], why = null;

      if (via === 'yt') {
        // 2a-0. YouTubeに埋め込まれたチャプターをそのまま取り込む。AIも課金も通らない。
        setBtn('⏳ 取得中…');
        // メニューの前に読めていればそれを使う（同じ説明文。もう一度読まない・Googleのログインも出さない）
        const fetched = (ytPeek && ytPeek.length) ? ytPeek : await _ytFetchEmbeddedChapters(_vYtId(v));
        if (!fetched.length) return fail('この動画にはYouTubeのチャプターがありません');
        // 【データ】取れた時だけ書く。空で上書きすると、他の端末にある一覧まで消える
        v.ytChapters = fetched;
        window.debounceSave?.();
        // 公式の区切りは短い章も正解なので間引かない（貼り付けた一覧と同じ扱い）
        chaps   = _normalizeChapters(fetched.map(c => ({ time: c.t, label: c.label })),
                                     { duration, minSec: 0, maxCount: 200 });
        noteSrc = 'YouTubeのチャプター';
        if (!chaps.length) return fail('この動画にはYouTubeのチャプターがありません');

      } else if (via === 'list') {
        // 2a. 表を読む（動画も字幕も送らない）
        const r1 = await post({ idToken, mode: 'chapters', source: 'chapterlist',
                                listText: input.text, listImages: input.images });
        cost += Number(r1.d.costUsd) || 0;
        const conv = _chapListToChapters(r1.parsed?.items);
        if (!conv.titles.length) return fail('貼り付けた内容からブックマークを読み取れませんでした');

        if (conv.needAlign) {
          // 2b. 表に時刻が無い → 章立てを正解として、位置だけを字幕（無ければ動画）から探す
          setBtn('⏳ 位置合わせ中…');
          const chapOpts = { titles: conv.titles };
          const useSub = subs.length > 0 && !!(await loadTranscript());
          const r2 = useSub
            ? await post({ idToken, mode: 'chapters', source: 'transcript', transcript, chapOpts, ...ctxFields })
            : await post({ idToken, mode: 'chapters', ...videoSrc, chapOpts, ...ctxFields });
          cost += Number(r2.d.costUsd) || 0;
          const merged = _chapMergeAligned(conv.titles, r2.parsed?.items);
          chaps   = useSub ? _snapChapters(merged.chaps, cues) : merged.chaps;
          noteSrc = useSub ? '貼り付けた一覧 ＋ 字幕で位置合わせ' : '貼り付けた一覧 ＋ 動画で位置合わせ';
          if (merged.unknown) warn = `${merged.unknown}件は位置が特定できなかったため除きました`;
        } else {
          chaps   = conv.chaps;
          noteSrc = '貼り付けた一覧';
          if (conv.missing) warn = `${conv.missing}件は時刻が読み取れなかったため除きました`;
        }
        // 動画より後ろの時刻＝別の巻の目次を貼った可能性。落としたことを必ず伝える
        const over = duration ? chaps.filter(c => c.time > duration - 5).length : 0;
        if (over) warn = `${over}件は動画の長さを超えるため除きました（別の巻の目次かもしれません）`;
        // 公式の章立ては短い章も正解なので間引かない
        chaps = _normalizeChapters(chaps, { duration, minSec: 0, maxCount: 200 });

      } else if (via === 'sub') {
        if (!subs.length) throw new Error('字幕が見つかりません。先に「AI」の「字幕生成」で字幕を作ってください');
        if (!(await loadTranscript())) throw new Error('字幕を読み取れませんでした。先に「AI」の「字幕生成」で字幕を作ってください');
        const r = await post({ idToken, mode: 'chapters', source: 'transcript', transcript,
                               chapOpts: freeOpts, ...ctxFields });
        cost += Number(r.d.costUsd) || 0;
        why = { lines: transcript ? transcript.split('\n').length : 0 };
        chaps   = _snapChapters(_normalizeChapters(_chapItemsOf(r.parsed), { duration, minSec: _chapMinSec(grain, duration), maxCount: grain.count, stats: why, desc: descKey }), cues);
        divs    = _chapSections(_chapRoot(r.parsed)?.sections, chaps);
        noteSrc = '字幕から検出';
        if (clipped || r.d.clipped) warn = '字幕が長いため後半は読み取れていません';

      } else {
        const r = await post({ idToken, mode: 'chapters', ...videoSrc, chapOpts: freeOpts, ...ctxFields });
        cost += Number(r.d.costUsd) || 0;
        why = {};
        chaps   = _normalizeChapters(_chapItemsOf(r.parsed), { duration, minSec: _chapMinSec(grain, duration), maxCount: grain.count, stats: why, desc: descKey });
        divs    = _chapSections(_chapRoot(r.parsed)?.sections, chaps);
        noteSrc = '動画から検出';
      }

      totalCost += cost;
      // 0件のときは、どこで0件になったかを書く（「字幕あるのに」と言われても画面から理由が分からなかった v53.187）
      if (!chaps.length) {
        if (why) console.warn('[chapters] 0件:', JSON.stringify(why), '/ 動画の長さ', duration);
        return fail(_chapEmptyWhy(why, duration));
      }
      // 検出したチャプターが動画の終わりよりずっと手前で止まっていたら、黙って出さずにそう書く（v52.965）
      if (via !== 'list' && via !== 'yt' && duration >= 600) {
        const lastT = chaps[chaps.length - 1].time;
        if (lastT < duration * 0.8 && !warn) warn = `最後のブックマークが ${_formatTime(lastT)} です（動画は ${_formatTime(duration)}）。後半が検出できていない可能性があります`;
      }
      endBtn();

      // 3. 確認してから書き込む（粒度を変えられたら検出からやり直す）
      const bmAll    = (v.bookmarks || []);
      const starAuto  = bmAll.filter(b => b.auto === 'chapter' && b.star).length;   // 入れ替えでも残す（v52.981）
      const autoCount = bmAll.filter(b => b.auto === 'chapter').length - starAuto;
      const handCount = bmAll.length - autoCount - starAuto;
      const note = noteSrc + (totalCost ? ` · $${totalCost.toFixed(3)}` : '');
      // 窓を隠している間に終わったら、帯を「確認する」にして、開くまで待つ（勝手に入れない）
      if (job) {
        await _chapWaitShown();
        if (job.cancelled) return { ok: false, skipped: true };
        job.phase = 'ready';
        head('追加するブックマークを確かめてください', '確認');
        _chapBtnSync(id);
      }
      const sel = preset
        ? { chaps, withEnd: !!preset.withEnd, replaceAuto: !!preset.replaceAuto,
            replaceAll: !!preset.replaceAll,
            divs: divs.map(d => ({ time: chaps[d.at].time, label: d.label })) }
        : await _chapReviewDialog(chaps, {
            note, autoCount, handCount, starAuto, warn, divs,
            grain: grainKey, canRedo: via !== 'list' && via !== 'yt',
          });
      if (!sel) return { ok: false, skipped: true };
      if (sel.redo) { grainKey = _chapGrainKey(sel.grain); setBtn('⏳ 検出中…'); continue; }

      const res = _applyChapters(id, sel, duration);
      const added = res.added;
      if (!added && !res.divs) return fail('追加できるブックマークがありませんでした');
      if (!silent) window.toast?.(added
        ? `📑 ${added}件のブックマークを追加しました` + (res.divs ? `（仕切り${res.divs}本）` : '')
        : `📑 仕切りを${res.divs}本入れました`);
      return { ok: true, added, divs: res.divs, cost: totalCost };
    }
  } catch (e) {
    console.warn('[chapters] 検出失敗:', e);
    if (!silent && !job?.cancelled) window.toast?.('⚠️ ブックマークの検出に失敗: ' + (e?.message || e), job ? 9000 : undefined);
    return { ok: false, error: (e?.message || String(e)) };
  } finally {
    endBtn();
    // 窓・帯・ボタンを元に戻す（やめた後に別の作業が始まっていたら、そちらには触らない）
    if (job && _chapJob === job) { _chapJob = null; _flowWinClose(); }
    if (job) _chapBtnSync(id);
  }
};


// 起動時に ::cue スタイルを当て、設定画面のホストがあれば描いておく
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => { window.wkSubOptsRender?.(); });
} else {
  setTimeout(() => { window.wkSubOptsRender?.(); }, 0);
}

// ── 字幕設定パネル（設定画面と再生画面で同じ部品を使う）──────
// 設定変更 → 保存 → 再生中なら取得し直さず整形だけやり直して即反映。
function _gdSubReapply() {
  if (!_gdVideoEl || !_gdSubTracks.length) return;
  const video  = _gdVideoEl;
  const opts   = subOpts();
  const offset = _subOffsetGet(_gdFileId);
  const idx    = _gdSubIndex;
  const prev   = _gdSubTracks;

  // src の差し替えは再読み込みされないブラウザがあるため、<track> ごと作り直す
  for (const t of prev) { try { t.track.remove(); } catch(e) {} }
  for (const u of _gdSubBlobUrls) { try { URL.revokeObjectURL(u); } catch(e) {} }
  _gdSubBlobUrls = [];
  _gdSubTracks   = [];

  for (const t of prev) {
    if (!t.rawVtt) continue;
    const url = URL.createObjectURL(new Blob([_reflowVtt(t.rawVtt, opts, offset)], { type: 'text/vtt' }));
    _gdSubBlobUrls.push(url);
    const track = document.createElement('track');
    track.kind    = 'subtitles';
    track.label   = t.label;
    track.srclang = t.track.srclang || 'ja';
    track.src     = url;
    video.appendChild(track);
    _gdSubTracks.push({ id: t.id, label: t.label, name: t.name, track, rawVtt: t.rawVtt, url });
  }
  _gdSubBindFullscreen(video);
  setTimeout(() => _gdSubSelect(Math.min(idx, _gdSubTracks.length - 1)), 0);
}

window.wkSubOptSet = function(key, value) {
  const o = subOpts();
  if (typeof SUB_OPTS_DEFAULT[key] === 'number')       value = Number(value);
  else if (typeof SUB_OPTS_DEFAULT[key] === 'boolean') value = !!value;
  o[key] = value;
  _subOptsSave(o);
  _gdSubRenderCues();
  // 生成設定(gen*)は次回の生成にだけ効くので整形はやり直さない
  if (!/^gen/.test(key)) _subReapplyAll();
  window.wkSubOptsRender();
};

window.wkSubOptsReset = function() {
  try { localStorage.removeItem(SUB_OPTS_KEY); } catch(e) {}
  _gdSubRenderCues();
  _subReapplyAll();
  window.wkSubOptsRender();
  window.toast?.('字幕設定を既定値に戻しました');
};

const _escAttr = v => String(v).replace(/"/g, '&quot;');

function _subSeg(key, cur, choices) {
  return `<div style="display:flex;gap:4px;flex-wrap:wrap">` + choices.map(([v, label]) =>
    `<button type="button" onclick="wkSubOptSet('${key}',${typeof v === 'string' ? `'${v}'` : v})"
       style="padding:4px 10px;border-radius:7px;font-family:inherit;font-size:11px;font-weight:600;cursor:pointer;
              border:1.5px solid ${String(cur) === String(v) ? 'var(--accent,#6c8cff)' : 'var(--border)'};
              background:transparent;color:${String(cur) === String(v) ? 'var(--accent,#6c8cff)' : 'var(--text2)'}"
     >${label}</button>`).join('') + `</div>`;
}

function _subRange(key, cur, min, max, step, fmt) {
  return `<div style="display:flex;align-items:center;gap:8px">
    <input type="range" min="${min}" max="${max}" step="${step}" value="${_escAttr(cur)}"
      oninput="this.nextElementSibling.textContent=this.value${fmt ? `+'${fmt}'` : ''}"
      onchange="wkSubOptSet('${key}',this.value)"
      style="flex:1;accent-color:var(--accent,#6c8cff);min-width:110px">
    <span style="flex-shrink:0;min-width:44px;text-align:right;font-family:'DM Mono',monospace;font-size:11px;color:var(--text2)">${_escAttr(cur)}${fmt || ''}</span>
  </div>`;
}

// 「効いていない」を推測で潰さないための表示。
// 実際に当たっているCSSと、字幕が表示状態かをそのまま出す。
function _subCueDiag() {
  const o  = subOpts();
  // Drive（<video>＋track）と YouTube（自前オーバーレイ）で見るところが違う
  const yt = !_gdVideoEl && _ytSubTracks.length > 0;
  const el = yt ? (_ytSubHost() && _ytSubHost().querySelector('#vp-sub-overlay'))
                : (_gdContainer && _gdContainer.querySelector('#vp-sub-overlay'));
  const tt = _gdVideoEl && _gdVideoEl.textTracks;
  let active = 0, total = 0;
  if (yt) { total = _ytSubSources().length; active = _ytSubCur() ? 1 : 0; }
  else if (tt) { total = tt.length; for (let i = 0; i < tt.length; i++) if (tt[i].mode !== 'disabled') active++; }
  return `<div style="font-size:9.5px;color:var(--text3);line-height:1.7;font-family:'DM Mono',monospace;
      background:var(--surface2);border-radius:6px;padding:5px 7px">
      設定値 背景 ${_gdSubClamp(o.bgOpacity, 0, 1, 0.72)} ／ 文字 ${_gdSubClamp(o.fontScale, 0.3, 3, 1)}倍<br>
      表示欄 ${el ? el.childElementCount : 0}行 ／ 動画 ${yt ? 'YouTube' : (_gdVideoEl ? 'あり' : 'なし')}<br>
      字幕トラック ${total}本（有効 ${active}本）
    </div>`;
}

function _subRow(label, hint, control) {
  return `<div style="display:flex;flex-direction:column;gap:5px">
    <div><div style="font-size:12px;font-weight:600">${label}</div>
    ${hint ? `<div style="font-size:10.5px;color:var(--text3);margin-top:1px">${hint}</div>` : ''}</div>
    ${control}
  </div>`;
}

// scope: 'full'（設定画面・生成設定も出す）| 'player'（再生中・タイミング補正も出す）
function _subOptsHTML(scope) {
  const o   = subOpts();
  const sec = t => `<div style="font-size:10.5px;font-weight:700;color:var(--text3);letter-spacing:.06em;margin-top:4px">${t}</div>`;

  // パネルの一番上に置く断り書き。
  // ここの設定が効くのは WAZA KIMURA が作った字幕だけで、YouTube純正の字幕
  // （プレイヤーの中で描かれる）には一切効かない。同じ画面に両方の字幕が
  // 並んでいるので、書いておかないと「設定したのに変わらない」になる。
  let html = `<div style="background:var(--surface2);border-radius:8px;padding:7px 9px;
        font-size:10.5px;line-height:1.6;color:var(--text3);margin-bottom:2px">
      <b style="color:var(--text2)">これは WAZA KIMURA が作った字幕の設定です</b>
      <div>YouTube自体の字幕の設定ではありません</div>
    </div>`;

  // 【並び順】この動画のこと → 見た目 → 量と時間、の順に出す。
  // 開いて最初にやりたいのは「どの字幕を出すか」で、次が「読めるか（見た目）」。
  // 文字数や表示時間は詰めの設定なので後ろでいい。
  // 下の2つは端末ごとの共通設定（全動画に効く）なので、この動画のことより後ろに置く。
  const look = sec('見た目')
    + _subRow('文字サイズ', '', _subRange('fontScale', o.fontScale, 0.6, 2, 0.05, '倍'))
    + _subRow('背景の濃さ', '0で背景なし', _subRange('bgOpacity', o.bgOpacity, 0, 1, 0.02, ''))
    + _subRow('表示位置', '', _subSeg('position', o.position, [['bottom','画面下'],['top','画面上']]));
  const amount = sec('一度に出す量')
    + _subRow('1行の最大文字数（日本語）', '長いほど1行に詰め込む', _subRange('maxCharsJa', o.maxCharsJa, 8, 40, 1, '字'))
    + _subRow('1行の最大文字数（英語）', '', _subRange('maxCharsEn', o.maxCharsEn, 20, 80, 1, '字'))
    + _subRow('最大行数', '超えたぶんは時間を分けて次の字幕に送る', _subSeg('maxLines', o.maxLines, [[1,'1行'],[2,'2行'],[3,'3行']]))
    + _subRow('表示バランス', '上限文字数と区切りの良さは同時に守れないため、どちらを優先するか選びます',
        _subSeg('wrapMode', o.wrapMode, [['strict','文字数優先'],['balanced','バランス'],['natural','区切り優先']]))
    + sec('表示時間')
    + _subRow('最短表示', '一瞬で消えるのを防ぐ', _subRange('minDur', o.minDur, 0.4, 3, 0.1, '秒'))
    + _subRow('最長表示', '出しっぱなしを防ぐ', _subRange('maxDur', o.maxDur, 2, 15, 0.5, '秒'))
    + _subRow('短い字幕をまとめる', '細切れの字幕を隣とくっつけて読みやすくする', _subSeg('mergeShort', o.mergeShort, [[true,'まとめる'],[false,'そのまま']]));

  if (scope === 'player') {
    // 字幕を「選ぶ」のは ⚙メニューの仕事。ここには出さない（v52.916・オーナー
    // 「設定パネルで字幕選択がまた出てくるのはおかしい。二重に同じことを聞いている」）。
    // このパネルは、選んだ字幕を“どう見せるか”だけを扱う。
    // YouTube動画の生成字幕だけに出す操作（保存・削除）と、YouTube側の字幕の状況
    if (!_gdSubTracks.length && _ytSubTracks.length) {
      html += sec('この動画の字幕ファイル')
        + `<div style="display:flex;gap:6px;flex-wrap:wrap">${_ytSubTracks.map(t =>
                `<button type="button" onclick="wkYtSubSave('${_escAttr(t.lang)}')"
                   style="padding:4px 9px;border-radius:7px;border:1.5px solid var(--border);
                          background:transparent;color:var(--text2);font-family:inherit;
                          font-size:11px;font-weight:600;cursor:pointer">⬇ ${_escAttr(t.label)}を保存</button>`).join('')}</div>`
        + `<div style="display:flex;gap:6px;flex-wrap:wrap">${_ytSubTracks.map(t =>
                `<button type="button" onclick="wkYtSubDelete('${_escAttr(t.lang)}')"
                   style="padding:4px 9px;border-radius:7px;border:1.5px solid var(--red,#ef4444);
                          background:transparent;color:var(--red,#ef4444);font-family:inherit;
                          font-size:11px;font-weight:600;cursor:pointer">🗑 ${_escAttr(t.label)}を削除</button>`).join('')}</div>`
        + (_ytCcTracks.length
            ? `<div style="font-size:10.5px;color:var(--text3)">YouTubeの字幕はプレイヤー内部で表示されるため、下の見た目の設定は効きません</div>`
            // プレイヤーが「無い」と言っても、実際にはYouTubeの字幕から字幕を作れている
            // ことがある（一覧を返すAPIはあてにならない）。作れている以上この案内は嘘なので出さない。
            : _ytCcFound
            ? (_ytSubTracks.some(t => String(t.via || '').startsWith('yt:'))
                ? ''
                : `<div style="font-size:10.5px;color:var(--text3)">この動画にはYouTube側の字幕がありません</div>`)
            : _ytCcTries >= YT_CC_MAX_TRIES
            ? `<div style="font-size:10.5px;color:var(--text3)">YouTube側の字幕を取得できませんでした（コンソールで wkYtCcDiag() を実行すると原因が出ます）</div>`
            // 探している最中は何も出さない。ユーザーに求めることが無い実況を並べても、
            // 自前の字幕が出ている横で「探しています」と言い続けるだけで混乱のもとになる。
            : '')
        + `<div style="font-size:10.5px;color:var(--text3)">生成字幕を作り直すときは「AI」の「字幕生成」を押してください</div>`;
    }

    // Drive動画: 字幕ファイルそのもの（ゴミ箱へ移せる）
    if (_gdSubTracks.length) {
      html += sec('この動画の字幕ファイル')
        + _gdSubTracks.map((t, i) => `<div style="display:flex;align-items:center;gap:8px">
            <div style="flex:1;min-width:0">
              <div style="font-size:11.5px;font-weight:600">${t.label}</div>
              <div style="font-size:10px;color:var(--text3);word-break:break-all">${_escHtml(t.name || '')}</div>
            </div>
            <button type="button" onclick="wkSubDeleteFile(${i})" title="Driveのゴミ箱へ移動"
              style="flex-shrink:0;padding:4px 9px;border-radius:7px;border:1.5px solid var(--red,#ef4444);
                     background:transparent;color:var(--red,#ef4444);font-family:inherit;font-size:11px;
                     font-weight:700;cursor:pointer">🗑 ゴミ箱へ</button>
          </div>`).join('')
        + `<div style="font-size:10.5px;color:var(--text3)">動画本体は削除されません。Driveのゴミ箱から元に戻せます。</div>`;
    }
    const off = _subOffsetGet(_subCurKey());
    const btn = (label, fn, style) => `<button type="button" onclick="${fn}"
        style="padding:5px 10px;border-radius:7px;border:1.5px solid ${style || 'var(--border)'};
               background:transparent;color:${style || 'var(--text2)'};font-family:inherit;
               font-size:11px;font-weight:600;cursor:pointer">${label}</button>`;

    // 字幕ファイルそのものを触る操作。Drive動画のときだけ出す。
    // （以前は「ズレを直す」の欄の中に置いていたが、ズレ補正とは別のものなので残す）
    // 「翻訳だけやり直す」「字幕の点検」は v53.258 で消した（オーナー「読み直す、以外全部消して」）
    if (_gdSubTracks.length) {
      html += `<div style="display:flex;gap:6px;flex-wrap:wrap">
          ${btn('🔄 読み直す', 'wkSubReload()')}
        </div>`;
    }

    // ズレ補正の欄は廃止（v52.662・オーナー「いらない。削除して」）。
    // ずらす・伸ばすで直らないことは実測で分かっている（sub-timing-check の先頭を参照）。
    // 直し方は「最初から正しい時刻を得る」＝ YouTube側の字幕／音声認識で作り直すこと。
    //
    // ただし、前の版でこの端末に付けた補正が localStorage に残っていると、
    // 表示のたびに足され続ける。消す手段ごと隠すと直せなくなるので、
    // 掛かっているときだけ消すためのボタンを出す（±や「合わせる」は出さない）。
    if (off) {
      html += `<div style="background:rgba(239,68,68,.12);border:1.5px solid var(--red,#ef4444);
                     border-radius:8px;padding:8px 10px;display:flex;align-items:center;
                     justify-content:space-between;gap:8px;flex-wrap:wrap">
           <span style="font-size:11.5px;font-weight:700;line-height:1.5">
             ⚠ この動画には ${off > 0 ? '+' : ''}${off.toFixed(1)}秒 のタイミング補正が掛かっています</span>
           ${btn('補正を消す', 'wkSubOffsetReset()', 'var(--red,#ef4444)')}
         </div>`;
    }
  }

  html += look + amount + _subCueDiag();

  if (scope === 'full') {
    html += sec('生成の設定（変更すると再生成が必要 ＝ コストがかかります）')
      // v53.315 音声認識で効かない設定（エンジン・出力言語・起こし方・フィラー・画面内の文字）は出さない（オーナー「効かない設定は画面から外して」「AI に見せる方式も使わないから表示させない」）。
      // 文体と専門用語は、英語の字幕を日本語に訳すときに効くので残す。保存済みの値は消さない（読まれないだけ）
      + _subRow('文体', '英語の字幕を日本語に訳すときに使います', _subSeg('genStyle', o.genStyle, [['desu','ですます調'],['dearu','である調']]))
      + _subRow('専門用語', 'ガード/スイープ等の扱い（英語の字幕を日本語に訳すとき）', _subSeg('genTerms', o.genTerms, [['katakana','カタカナ'],['english','英語のまま'],['translate','訳す']]));
  }

  html += `<div style="display:flex;justify-content:flex-end;padding-top:4px">
    <button type="button" onclick="wkSubOptsReset()" style="padding:4px 12px;border-radius:7px;border:1.5px solid var(--border);background:transparent;color:var(--text3);font-family:inherit;font-size:11px;font-weight:600;cursor:pointer">既定値に戻す</button>
  </div>`;
  return `<div style="display:flex;flex-direction:column;gap:13px">${html}</div>`;
}

// 開いているパネル（設定画面・再生中ポップアップ）を描き直す
// 字幕ファイルをDriveのゴミ箱へ移す。
// 完全削除（files.delete）ではなく trashed:true にする。
// ユーザーの実データなので、取り返しがつく方向に倒す（Driveのゴミ箱から復元できる）。
// 対象は _gdSubTracks に載っている字幕ファイルだけで、動画本体には触れない。
// ── 字幕のズレ ──────────────────────────────────────────
// ずらす・伸ばすで直す仕組みは持たない（v52.662 で撤去）。
// 直らないことは実測で分かっている（tools/sub-timing-check.mjs の先頭）。
// 残っているのは、前の版で付けた補正を「消す」ことだけ。

// いま動いている版。PWAのキャッシュで古いままの端末があるため、
// 「直したのに変わらない」がキャッシュなのか不具合なのかを画面で切り分けられるようにする。
function _wkVer() {
  const m = String(document.title || '').match(/v\d+\.\d+/);
  return m ? m[0] : '';
}

// 前の版でこの端末に付いた補正を消す。付ける手段はもう無い。
window.wkSubOffsetReset = function() {
  _subOffsetSet(_subCurKey(), 0);
  _subReapplyAll();
  window.wkSubOptsRender();
  window.toast?.('タイミング補正をリセットしました');
};

// Driveから読み直す（他の端末で直した場合など）
// 実測の字幕(SRT)のキューを「文」にまとめる。
// AssemblyAI の /sentences と同じ役割を、既にあるファイルだけで行う。
// キューの本文が文末（. ? !）で終わったところで区切る。文の途中で終わる
// キューは次とつなげる。これで各かたまりは必ず「完結した文」になるので、
// 訳すときに次のかたまりから内容を借りる必要がない（＝ズレない）。
// 句読点が無い書き起こしで1つが巨大にならないよう、キュー数で上限を切る。
const SENT_MAX_CUES = 6;
function _sentencesFromCues(cues) {
  const groups = [];
  let cur = [];
  for (let i = 0; i < cues.length; i++) {
    cur.push(i);
    const t = String(cues[i].text || '').replace(/["'」』）\]]+$/, '').trim();
    const done = /[.!?…。！？]$/.test(t) || cur.length >= SENT_MAX_CUES;
    if (done) { groups.push(cur); cur = []; }
  }
  if (cur.length) groups.push(cur);
  return groups.map(idx => ({
    idx,
    text: idx.map(i => String(cues[i].text || '').replace(/\n/g, ' ').trim()).join(' ').replace(/\s+/g, ' '),
  }));
}

// 書き起こしをやり直さずに訳し直す中核。字幕生成（別の言語の字幕があるとき）から呼ぶ（v53.258 でボタンと点検の画面は消した）。
// 書き起こし(ASR)は課金されるが、そのやり直しが要らない場面のほうが多い。
// 訳し方・文字数・言語を変えたいだけなら、既にある原語の字幕を使い回せば
// 翻訳代（42分で $0.05 程度）だけで済む。書き起こし代 $0.105 を毎回払わない。
async function _retranslateFromSrt({ token, videoFileId, srcName, srcText, want, setBtn }) {
  const meta   = await _driveApiGet(`files/${encodeURIComponent(videoFileId)}?fields=parents`, token);
  const parent = meta?.parents?.[0];
  if (!parent) throw new Error('保存先フォルダを取得できませんでした');

  const base   = String(srcName || '').replace(/\.[a-z-]{2,5}\.srt$/i, '').replace(/\.srt$/i, '');
  const target = _subFileName(base, want);

  // 訳す部分は YouTube 側と共通（時刻は元の字幕のまま動かさない）
  const r = await _translateSrtText(srcText, want, setBtn);

  setBtn?.('⏳ 保存中…');
  const q   = `'${parent.replace(/'/g, "\\'")}' in parents and trashed=false and name='${target.replace(/'/g, "\\'")}'`;
  const dup = await _driveApiGet(`files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=5`, token);
  await _driveUploadText(token, { name: target, parentId: parent, text: r.srt, existingId: dup?.files?.[0]?.id });
  _gdSubLookup.delete(videoFileId);
  return { target, cost: r.cost, cues: r.cues, missing: r.missing };
}

window.wkSubReload = async function() {
  const token = window.getDriveTokenIfAvailable?.();
  if (!_gdVideoEl || !_gdFileId || !token) { window.toast?.('動画を再生してから押してください'); return; }
  _gdSubLookup.delete(_gdFileId);
  _gdContainer?.querySelector('#vp-sub-overlay')?.remove();
  await _gdSubReload(_gdFileId, token);
  window.wkSubOptsRender();
  window.toast?.('🔄 字幕を読み直しました');
};

window.wkSubDeleteFile = async function(idx) {
  const t = _gdSubTracks[idx];
  if (!t || !t.id) { window.toast?.('対象の字幕ファイルが特定できませんでした'); return; }

  const token = window.getDriveTokenIfAvailable?.();
  if (!token) { window.toast?.('Google Drive の認証が必要です。動画を一度再生してください。'); return; }

  if (!confirm(`「${t.name}」をDriveのゴミ箱に移動しますか？\n\n動画本体は削除されません。\nDriveのゴミ箱から元に戻せます。`)) return;

  try {
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(t.id)}?fields=id,trashed`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ trashed: true }),
      }
    );
    if (!res.ok) throw new Error(`Drive ${res.status}: ${(await res.text()).slice(0, 150)}`);
  } catch (e) {
    console.warn('[subtitle] 削除失敗:', e);
    window.toast?.('⚠️ 字幕の削除に失敗: ' + (e?.message || e));
    return;
  }

  // 表示中のトラックを外し、検出キャッシュも捨てる
  try { t.track.remove(); } catch(e) {}
  if (t.url) { try { URL.revokeObjectURL(t.url); } catch(e) {} }
  const ui = _gdSubBlobUrls.indexOf(t.url);
  if (ui >= 0) _gdSubBlobUrls.splice(ui, 1);
  _gdSubTracks.splice(idx, 1);
  if (_gdFileId) _gdSubLookup.delete(_gdFileId);

  if (!_gdSubTracks.length) {
    _gdSubIndex = -1;
    document.getElementById('vp-sub-ui')?.remove();
    window.wkSubOptsClose();
  } else {
    _gdSubSelect(Math.min(_gdSubIndex, _gdSubTracks.length - 1));
  }
  window.wkSubOptsRender();
  window.toast?.(`🗑 字幕をゴミ箱に移動しました（${t.name}）`);
};

window.wkSubOptsRender = function() {
  const host = document.getElementById('sub-opts-host');
  if (host) host.innerHTML = _subOptsHTML('full');
  const pop = document.getElementById('vp-sub-opts');
  if (pop) {
    const body = pop.querySelector('#vp-sub-opts-body');
    if (body) body.innerHTML = _subOptsHTML('player');
  }
};

// CCボタン長押し / 右クリックで出す調整パネル
// ポップアップを画面内に収める。
// 高さを決め打ちしていると項目数や画面サイズで見切れるので、
// DOMに入れたあと実寸を測ってから位置を決める。
// アンカーの下に入らなければ上に出し、どちらにも入らなければ縮めてスクロールさせる。
function _fitPopup(el, anchorEl, opts) {
  const o = opts || {};
  const gap = 6, margin = 8;
  // 表示の大きさ（body.style.zoom）で割り戻す（v53.034。index.html の wkZoomK）
  const k = window.wkZoomK?.() || 1;
  const vh = window.innerHeight / k, vw = window.innerWidth / k;
  const r0 = anchorEl?.getBoundingClientRect();
  const r  = r0 && { top: r0.top / k, bottom: r0.bottom / k, left: r0.left / k, right: r0.right / k };

  let h = el.offsetHeight;
  const below = r ? (vh - r.bottom - gap - margin) : (vh - margin * 2);
  const above = r ? (r.top - gap - margin) : 0;

  let top;
  if (r && h <= below)      top = r.bottom + gap;          // 下に入る
  else if (r && h <= above) top = r.top - gap - h;         // 上に入る
  else {
    // どちらにも入らない: 広い側に出し、高さを詰めてスクロールさせる
    const space = Math.max(below, above, 140);
    el.style.maxHeight = space + 'px';
    el.style.overflowY = 'auto';
    h = Math.min(el.offsetHeight, space);
    top = (r && above > below) ? (r.top - gap - h) : (r ? r.bottom + gap : margin);
  }
  el.style.top = Math.max(margin, Math.min(top, vh - h - margin)) + 'px';

  if (o.alignRight) return;   // 右寄せ指定のものは横位置を触らない
  const w = el.offsetWidth;
  // anchorRight: 押したボタンの右端に合わせる（画面の右端ではない）。
  // ⚙メニューと同じ場所に出したいときに使う。画面の端に飛ぶと別物が出たように見える。
  const left = r ? (o.anchorRight ? r.right - w : r.left) : margin;
  el.style.left  = Math.max(margin, Math.min(left, vw - w - margin)) + 'px';
  el.style.right = 'auto';
}

// 外を押したら閉じる役。画面を覆う透明な板は置かない（下記 _gdSubOpenPanel の説明）。
let _subOptsOutside = null;
let _subOptsKey     = null;

// 字幕の見た目のパネルを閉じる。外を押す役・Escの役も必ず一緒に外す。
window.wkSubOptsClose = function() {
  document.getElementById('vp-sub-opts')?.remove();
  // 前の版が置いていた透明な板が残っていたら、ここで片付ける
  document.getElementById('vp-sub-opts-bg')?.remove();
  if (_subOptsOutside) {
    document.removeEventListener('click',       _subOptsOutside, true);
    document.removeEventListener('pointerdown', _subOptsOutside, true);
    _subOptsOutside = null;
  }
  if (_subOptsKey) { document.removeEventListener('keydown', _subOptsKey, true); _subOptsKey = null; }
};

function _gdSubOpenPanel(anchorEl) {
  window.wkSubOptsClose();

  // 【画面を覆う透明な板は置かない】（v52.945）
  // v52.944 まで、外を押したら閉じるために #vp-sub-opts-bg という
  // position:fixed / inset:0 / z-index:10000 / background:transparent の板を
  // 画面全体に敷いていた。これが残ると、見えないのに全部のタップを食う。
  // 実際、このパネルを開いたままAndroidの戻る（popstate）で動画パネルを閉じると
  // 板だけが残り、開き直したあとスキップ（◀30s 等）が1つも押せなくなっていた
  // （本物の index.html で再現: 押せないボタン 8/8・JSエラーなし・画面には何も出ない）。
  // 閉じる役は ⚙メニュー（vpTogMoreMenu）と同じやり方＝document の捕捉リスナーにする。
  // こちらは残っても何も覆わないので、同じ壊れ方をしない。

  const pop = document.createElement('div');
  pop.id = 'vp-sub-opts';
  // 画面全体を暗くする代わりに、パネル自身で視認性を確保する（不透明な面色＋太枠＋強い影）。
  pop.style.cssText = 'position:fixed;z-index:10001;background:var(--surface,#222);border:2px solid var(--accent,#6c8cff);'
    + 'border-radius:12px;box-shadow:0 14px 48px rgba(0,0,0,.75);'
    + 'width:min(340px,calc(100vw - 24px));'
    + 'max-height:min(76vh,560px);overflow-y:auto;padding:0 14px 12px;'
    + 'top:0;left:0;visibility:hidden';
  pop.innerHTML = `<div style="position:sticky;top:0;background:var(--surface,#222);padding:11px 0 9px;margin-bottom:2px;
        border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;z-index:1">
      <div style="font-size:12px;font-weight:700">字幕の見た目</div>
      <button type="button" onclick="wkSubOptsClose()"
        style="background:none;border:none;color:var(--text3);font-size:16px;cursor:pointer;padding:0 4px;line-height:1">✕</button>
    </div>
    <div id="vp-sub-opts-body">${_subOptsHTML('player')}</div>`;
  pop.addEventListener('click',       e => e.stopPropagation());
  pop.addEventListener('mousedown',   e => e.stopPropagation());
  pop.addEventListener('pointerdown', e => e.stopPropagation());   // パネル内のタップで閉じない
  document.body.appendChild(pop);
  _fitPopup(pop, anchorEl, { anchorRight: true });
  pop.style.visibility = '';

  // 外を押したら閉じる（⚙メニューと同じ作り）。押した先のボタンは普通に効く。
  _subOptsOutside = (ev) => {
    if (pop.contains(ev.target)) return;
    if (anchorEl && anchorEl.contains && anchorEl.contains(ev.target)) return;
    window.wkSubOptsClose();
  };
  setTimeout(() => {
    if (!_subOptsOutside) return;
    document.addEventListener('click',       _subOptsOutside, true);
    document.addEventListener('pointerdown', _subOptsOutside, true);
  }, 0);

  _subOptsKey = (e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    window.wkSubOptsClose();
  };
  document.addEventListener('keydown', _subOptsKey, true);
}

function _showGDriveAuthUI(container, fileId, onAuth) {
  container.innerHTML = `
    <div style="width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;background:#000;padding:20px;box-sizing:border-box">
      <div style="color:var(--text3);font-size:13px;text-align:center;line-height:1.6">Googleドライブの動画を再生するには認証が必要です</div>
      <button id="gd-auth-play-btn" style="padding:10px 28px;background:var(--accent);color:var(--on-accent);border:none;border-radius:8px;cursor:pointer;font-size:14px;font-weight:600;font-family:inherit">
        Googleで認証して再生
      </button>
      <div id="gd-auth-msg" style="color:var(--red,#f66);font-size:11px;text-align:center;line-height:1.7;max-width:360px"></div>
    </div>`;
  const btn = container.querySelector('#gd-auth-play-btn');
  const msg = container.querySelector('#gd-auth-msg');
  if (btn) btn.onclick = async () => {
    if (msg) msg.textContent = '';
    btn.textContent = '認証中...';
    btn.disabled = true;
    const token = await window.ensureDriveToken?.();
    if (token) {
      if (onAuth) { onAuth(token); return; }
      _createGDriveVideoEl(container, fileId, token);
      return;
    }
    // 失敗の理由を必ず画面に出す。出さないと「押しても何も起きない」ようにしか見えない
    btn.textContent = '認証に失敗しました。再試行';
    btn.disabled = false;
    if (msg) msg.textContent = window.getDriveAuthError?.() || '';
  };
}
window._showGDriveAuthUI = _showGDriveAuthUI;

function _onGDriveVideoError(container, fileId) {
  _gdVideoEl = null;
  _stopTimeDisplay();
  container.innerHTML = `
    <div style="width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;background:#000;padding:20px;box-sizing:border-box">
      <div style="color:var(--red,#f66);font-size:13px;text-align:center">再生に失敗しました</div>
      <div style="color:var(--text3);font-size:11px;text-align:center;line-height:1.6">認証の期限切れか、ファイルへのアクセス権がない可能性があります</div>
      <button id="gd-retry-btn" style="padding:10px 28px;background:var(--accent);color:var(--on-accent);border:none;border-radius:8px;cursor:pointer;font-size:14px;font-weight:600;font-family:inherit">再認証して再生</button>
      <a href="https://drive.google.com/file/d/${fileId}/view" target="_blank"
         style="color:var(--text2);font-size:11px;text-decoration:underline">Driveで開く</a>
      <div id="gd-auth-msg" style="color:var(--red,#f66);font-size:11px;text-align:center;line-height:1.7;max-width:360px"></div>
    </div>`;
  const btn = container.querySelector('#gd-retry-btn');
  const msg = container.querySelector('#gd-auth-msg');
  if (btn) btn.onclick = async () => {
    if (msg) msg.textContent = '';
    btn.textContent = '認証中...';
    btn.disabled = true;
    window.clearDriveToken?.();
    const token = await window.ensureDriveToken?.();
    if (token) { _createGDriveVideoEl(container, fileId, token); return; }
    btn.textContent = '認証に失敗しました。再試行';
    btn.disabled = false;
    if (msg) msg.textContent = window.getDriveAuthError?.() || '';
  };
}

// emb URLからYouTube video IDを抽出
function _extractYtId(emb) {
  const m = emb.match(/embed\/([^?&]+)/);
  return m ? m[1] : null;
}

export function togPlayerByCard(el) {
  const card = el.closest('.card');
  if (!card) return;
  openVPanel(card.dataset.id);
}

export function togPlayer(id)    { openVPanel(id); }
export function _closePlayer(id) { closeVPanel(); }

export function togVpDrawer(id) {
  const drawer  = document.getElementById('drawer-' + id);
  const editBtn = document.getElementById('vedit-' + id);
  if (!drawer) return;
  const isOpen = drawer.classList.contains('show');
  if (isOpen) {
    drawer.classList.remove('show');
    if (editBtn) editBtn.classList.remove('open');
  } else {
    drawer.innerHTML = buildDrawerHTML(id);
    drawer.classList.add('show');
    if (editBtn) editBtn.classList.add('open');
  }
}

export function buildDrawerHTML(id) {
  const v = (window.videos||[]).find(v => v.id === id);
  if (!v) return '';

  // 1つの箱（vp-info-ID）にまとめる: ⚙ の引き出しの「タグ・情報」がこの箱をそのまま中へ移して見せる（v53.138。同じ部品を2つ作らない）
  // v53.141: 動画パネルではチャンネル・プレイリストとタグを1つの欄（見出し .vp-info-hd・中身 .vp-info-body）。⚙ の「タグ・情報」の中では見出しを出さず中身はいつも開く
  return `<div class="vp-info-blk" id="vp-info-${id}">
    <div class="vp-info-body">
    <div class="fsec">
      <div class="fsec-title">チャンネル・プレイリスト</div>
      <div class="vp-row">
        <span class="vp-lbl">チャンネル</span>
      <div class="vp-dd-wrap">
        <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">
          ${v.channel ? `<span class="chip active" id="vp-ch-badge-${id}" onclick="vpJumpToChannel('${id}')" style="cursor:pointer" title="タップしてチャンネルに絞り込む">${v.channel}</span>` : ''}
          ${v.pt === 'gdrive' ? `<div class="chip" style="border-style:dashed" onclick="vpTogChannelDd('${id}')">${v.channel ? '✎ 変更' : '＋ チャンネルを選ぶ'}</div>` : ''}
        </div>
        ${v.pt === 'gdrive' ? `<div class="vp-dd" id="vp-dd-ch-${id}" style="display:none">
          <input class="vp-dd-search" placeholder="検索・新規追加..."
            oninput="vpRenderChannelDdList('${id}',this.value)"
            onkeydown="if(event.key==='Enter'&&this.value.trim()){vpSetChannel('${id}',this.value.trim());event.preventDefault();}if(event.key==='Escape'){this.closest('.vp-dd').style.display='none';}">
          <div class="vp-dd-list" id="vp-dd-list-ch-${id}"></div>
        </div>` : ''}
      </div>
    </div>
    <div class="vp-row">
      <span class="vp-lbl">プレイリスト</span>
      <div class="vp-dd-wrap">
        <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center">
          <span class="chip active" id="vp-pl-badge-${id}" onclick="vpJumpToPlaylist('${id}')" style="cursor:pointer" title="タップしてプレイリストに絞り込む">${v.pl||'未分類'}</span>
          <div class="chip" style="border-style:dashed" onclick="vpTogPlNameDd('${id}')">✎ 変更・検索</div>
        </div>
        <div class="vp-dd" id="vp-dd-plname-${id}" style="display:none">
          <input class="vp-dd-search" placeholder="検索・新規追加..."
            oninput="vpRenderPlNameDdList('${id}',this.value)"
            onkeydown="if(event.key==='Enter'&&this.value.trim()){vpSetPlName('${id}',this.value.trim());event.preventDefault();}if(event.key==='Escape'){this.closest('.vp-dd').style.display='none';}">
          <div class="vp-dd-list" id="vp-dd-list-plname-${id}"></div>
        </div>
        <div style="display:flex;gap:5px;flex-wrap:wrap">
          <button class="vp-pl-btn" onclick="openVpPlaylistOp('${id}','move')">↪ 移動</button>
          <button class="vp-pl-btn" onclick="openVpPlaylistOp('${id}','copy')">⧉ コピー</button>
          <button class="vp-pl-btn vp-pl-btn-del" onclick="vpRemoveFromPl('${id}')">✕ 削除</button>
        </div>
      </div>
    </div>
    </div>
    ${window.vpV4SectionHTML?.(id) || ''}
    </div>

    <div style="padding:8px 0 0;display:flex;gap:8px">
      <button id="vp-notes-row-${id}" onclick="window.notesAddVideo?.('${id}')"
        style="flex:1;padding:8px;border-radius:8px;border:1px solid var(--border);
               background:transparent;color:var(--accent);font-size:12px;
               font-weight:700;cursor:pointer">
        📓 Notes に追加
      </button>
    </div>
    <div style="padding:6px 0 0;display:flex;gap:8px">
      <button onclick="if(confirm('アーカイブしますか？'))vpArchive('${id}')"
        style="flex:1;padding:8px;border-radius:8px;border:1px solid var(--border);
               background:transparent;color:var(--text2);font-size:12px;
               font-weight:700;cursor:pointer">
        📦 アーカイブ
      </button>
      <button onclick="vpTagReset('${id}')"
        style="flex:1;padding:8px;border-radius:8px;border:1px solid var(--border);
               background:transparent;color:var(--text2);font-size:12px;
               font-weight:700;cursor:pointer">
        🔄 タグリセット
      </button>
    </div>
    <div id="vp-autosave-${id}" style="text-align:center;font-size:10px;color:var(--text3);opacity:0;transition:opacity .3s;padding:4px 0 8px;letter-spacing:.5px;">✓ 自動保存済み</div>
  </div>`;
}

// ── Playlist operations ──
let _vpPlOp = null;

export function openVpPlaylistOp(id, mode) {
  const v = (window.videos||[]).find(v => v.id===id); if (!v) return;
  _vpPlOp = {id, mode};
  resetVpPlModal();
  const title = document.getElementById('vpPlOvTitle');
  const desc  = document.getElementById('vpPlOvDesc');
  const list  = document.getElementById('vpPlOvList');
  const inp   = document.getElementById('vpPlOvNew');
  title.textContent = mode==='move' ? '↪ プレイリストに移動' : '⧉ プレイリストにコピー';
  desc.textContent  = mode==='move' ? '現在：「' + v.pl + '」→ 移動先を選んでください' : '「' + v.pl + '」からコピーして追加';
  inp.value = '';
  const pls = [...new Set((window.videos||[]).filter(x => !x.archived).map(x => x.pl))]
    .filter(p => mode==='move' ? p!==v.pl : true).sort();
  list.innerHTML = '';
  if (!pls.length) {
    list.innerHTML = '<div style="font-size:11px;color:var(--text3);padding:4px">他のプレイリストがありません</div>';
  } else {
    pls.forEach(p => {
      const btn = document.createElement('button');
      btn.style.cssText = 'width:100%;text-align:left;padding:7px 10px;border-radius:6px;border:1.5px solid var(--border);background:var(--surface2);color:var(--text);font-size:12px;cursor:pointer;font-family:inherit;';
      btn.textContent = p;
      btn.onmouseover = () => { btn.style.borderColor='var(--accent)'; btn.style.color='var(--accent)'; };
      btn.onmouseout  = () => { btn.style.borderColor='var(--border)';  btn.style.color='var(--text)'; };
      btn.onclick = () => vpPlOvConfirm(p);
      list.appendChild(btn);
    });
  }
  const ov = document.getElementById('vpPlOv');
  document.body.appendChild(ov);
  ov.classList.add('open');
}

export function vpPlOvConfirm(targetPl) {
  if (!_vpPlOp || !targetPl.trim()) return;
  const {id, mode} = _vpPlOp;
  const v = (window.videos||[]).find(v => v.id===id); if (!v) return;
  if (mode==='move') {
    const oldPl = v.pl;
    v.pl = targetPl.trim();
    updateVpPlBadge(id, v.pl);
    window.toast(`↪ 「${oldPl}」→「${v.pl}」に移動しました`);
  } else {
    const copy = JSON.parse(JSON.stringify(v));
    copy.id = v.id + '_copy_' + Date.now();
    copy.pl = targetPl.trim();
    window.videos.push(copy);
    window.toast(`⧉ 「${copy.pl}」にコピーしました`);
  }
  window.closeOv?.('vpPlOv');
  window.AF?.();
}

export function vpPlOvConfirmNew() {
  const val = document.getElementById('vpPlOvNew').value.trim();
  if (!val) { window.toast('プレイリスト名を入力してください'); return; }
  vpPlOvConfirm(val);
}

export function vpRemoveFromPl(id) {
  const v = (window.videos||[]).find(v => v.id===id); if (!v) return;
  const old = v.pl;
  v.pl = '未分類';
  updateVpPlBadge(id, v.pl);
  window.toast(`✕ 「${old}」から削除（未分類に移動）`);
  window.AF?.();
}

export function updateVpPlBadge(id, newPl) {
  const badge = document.getElementById('vp-pl-badge-' + id);
  if (badge) badge.textContent = newPl;
}

// ── Channel 単一値ドロップダウン ──
// サイドバーのopenSbPopupと同じフルハイト・フィックスドパネル方式で統一
function _vpOpenDd(dd) {
  // ── DD を画面中央縦・右寄せで表示 ──
  const wrap  = dd.closest('.vp-dd-wrap');
  const maxH  = Math.min(window.innerHeight * 0.585, 600);
  const ddRight = wrap
    ? Math.max(8, window.innerWidth - wrap.getBoundingClientRect().right)
    : 12;

  dd.style.position    = 'fixed';
  dd.style.top         = '50%';
  dd.style.transform   = 'translateY(-50%)';
  dd.style.bottom      = 'auto';
  dd.style.right       = ddRight + 'px';
  dd.style.left        = 'auto';
  dd.style.width       = 'min(360px, 92vw)';
  dd.style.maxHeight   = maxH + 'px';
  dd.style.zIndex      = '500';
  dd.style.display     = 'flex';
  dd.style.flexDirection = 'column';
  dd.style.overflow    = 'hidden';

  // ── 閉じる (×) ボタン ──
  // DD は position:fixed なので iframe 内クリックが届かず、外クリックで閉じられない。
  // VPanel・SR VP 共通で × ボタンを付け、常に離脱できるようにする。
  dd.querySelector('.vp-dd-x')?.remove();
  const xBtn = document.createElement('button');
  xBtn.className = 'vp-dd-x';
  xBtn.textContent = '✕';
  xBtn.style.cssText = [
    'position:absolute', 'top:7px', 'right:8px',
    'background:none', 'border:none',
    'color:var(--text3)', 'font-size:14px', 'line-height:1',
    'cursor:pointer', 'padding:3px 5px',
    'border-radius:4px', 'z-index:1', 'font-family:inherit',
  ].join(';');
  xBtn.onmouseenter = () => { xBtn.style.color = 'var(--text)'; xBtn.style.background = 'var(--surface2)'; };
  xBtn.onmouseleave = () => { xBtn.style.color = 'var(--text3)'; xBtn.style.background = 'none'; };
  xBtn.onclick = ev => { ev.stopPropagation(); dd.style.display = 'none'; };
  dd.appendChild(xBtn);
  // × ボタンと重ならないよう search input の右 padding を確保
  const searchInp = dd.querySelector('.vp-dd-search');
  if (searchInp) searchInp.style.paddingRight = '34px';

  // リスト部分を残り高さいっぱいに
  const list = dd.querySelector('.vp-dd-list');
  if (list) {
    list.style.flex      = '1';
    list.style.minHeight = '0';
    list.style.maxHeight = 'none';
    list.style.overflowY = 'auto';
  }

  // ── 画面の左右にはみ出していたら、中に収める（v53.076・オーナーのスマホで「動画を追加」のタグのメニューが左に見切れた）──
  // 右の位置は「＋」の入っている枠の右端に合わせているが、動画を追加する画面ではその枠が「＋」のチップ1個ぶんの幅しかなく、
  // 左寄りにあるので、メニュー（幅 360px まで）が画面の左へはみ出していた。出した後で実際の位置を測って直す
  // （測った値は表示の大きさ zoom を掛けた後の値なので、倍率で割り戻す）。
  const k = (window.wkZoomK && window.wkZoomK()) || 1;
  const r = dd.getBoundingClientRect();
  const M = 8;
  let shift = 0;                                   // 右へ動かす量（画面上の px）
  if (r.width > window.innerWidth - M * 2) dd.style.width = Math.floor((window.innerWidth - M * 2) / k) + 'px';
  const r2 = dd.getBoundingClientRect();
  if (r2.left < M) shift = M - r2.left;
  else if (r2.right > window.innerWidth - M) shift = (window.innerWidth - M) - r2.right;
  if (shift) dd.style.right = (parseFloat(dd.style.right) - shift / k) + 'px';
}
// vpanel-v4.js 等の非モジュールスクリプトから参照できるよう公開
window._vpOpenDd = _vpOpenDd;

export function vpTogChannelDd(id) {
  const dd = document.getElementById('vp-dd-ch-' + id);
  if (!dd) return;
  const isOpen = dd.style.display !== 'none' && dd.style.display !== '';
  document.querySelectorAll('.vp-dd').forEach(d => d.style.display = 'none');
  if (isOpen) return;
  _vpOpenDd(dd);
  const inp = dd.querySelector('.vp-dd-search');
  if (inp) inp.value = '';
  vpRenderChannelDdList(id, '');
}

function _getAlphaGroup(str) {
  if (!str) return '#';
  const c = str[0];
  const code = c.charCodeAt(0);
  // Hiragana
  if (code >= 0x3041 && code <= 0x3096) {
    const hGroups = [['あ','い','う','え','お'],['か','き','く','け','こ','が','ぎ','ぐ','げ','ご'],['さ','し','す','せ','そ','ざ','じ','ず','ぜ','ぞ'],['た','ち','つ','て','と','だ','ぢ','づ','で','ど'],['な','に','ぬ','ね','の'],['は','ひ','ふ','へ','ほ','ば','び','ぶ','べ','ぼ','ぱ','ぴ','ぷ','ぺ','ぽ'],['ま','み','む','め','も'],['や','ゆ','よ'],['ら','り','る','れ','ろ'],['わ','を','ん']];
    const labels = ['あ行','か行','さ行','た行','な行','は行','ま行','や行','ら行','わ行'];
    for (let i = 0; i < hGroups.length; i++) { if (hGroups[i].includes(c)) return labels[i]; }
  }
  // Katakana: convert to hiragana range
  if (code >= 0x30A1 && code <= 0x30F6) {
    const h = String.fromCharCode(code - 0x60);
    return _getAlphaGroup(h);
  }
  // A-Z
  if (/[A-Za-z]/.test(c)) return c.toUpperCase();
  // Other (kanji etc.)
  return c;
}

function _buildDdAlphaHTML(items, countMap, onclickFn) {
  const groups = {};
  items.forEach(item => {
    const g = _getAlphaGroup(item);
    if (!groups[g]) groups[g] = [];
    groups[g].push(item);
  });
  // Sort: A-Z first, then Japanese rows, then others
  const sortedKeys = Object.keys(groups).sort((a, b) => {
    const isAlphaA = /^[A-Z]$/.test(a), isAlphaB = /^[B-Z]$/.test(b);
    if (isAlphaA && !isAlphaB) return -1;
    if (!isAlphaA && isAlphaB) return 1;
    return a.localeCompare(b, 'ja');
  });
  return sortedKeys.map(g =>
    `<div class="vp-dd-alpha-hd">${g}</div>` +
    groups[g].map(item => {
      const cnt = countMap[item] || 0;
      return `<div class="vp-dd-item" onclick="${onclickFn(item)}">${item}<span class="vp-dd-cnt">${cnt}本</span></div>`;
    }).join('')
  ).join('');
}

export function vpRenderChannelDdList(id, q) {
  const list = document.getElementById('vp-dd-list-ch-' + id);
  if (!list) return;
  const v = (window.videos||[]).find(v => v.id === id);
  const isGdrive = v?.pt === 'gdrive';
  const videos = window.videos || [];
  const chMap = {};
  videos.forEach(vid => { if (vid.channel) chMap[vid.channel] = (chMap[vid.channel]||0) + 1; });
  const allChannels = Object.keys(chMap).sort((a,b) => a.localeCompare(b, 'ja'));

  if (q.trim()) {
    const ql = q.toLowerCase();
    const filtered = allChannels.filter(c => c.toLowerCase().includes(ql));
    const isNew = isGdrive && !allChannels.some(c => c.toLowerCase() === ql);
    list.innerHTML = filtered.map(c =>
      `<div class="vp-dd-item" onclick="vpSetChannel('${id}','${c.replace(/'/g,"\\'")}')">${c}<span class="vp-dd-cnt">${chMap[c]||0}本</span></div>`
    ).join('') + (isNew ? `<div class="vp-dd-new" onclick="vpSetChannel('${id}','${q.trim().replace(/'/g,"\\'")}')">＋「${q.trim()}」を新規追加</div>` : '');
    return;
  }

  // maxHeight は _vpOpenDd で設定済みのため上書きしない
  const recents = (window._recentChannels||[]).filter(c => chMap[c]).slice(0, 5);
  const recentHTML = recents.length ? `
    <div class="vp-dd-sec-hd">🕐 最近みた</div>
    ${recents.map(c => `<div class="vp-dd-item vp-dd-item-recent" onclick="vpSetChannel('${id}','${c.replace(/'/g,"\\'")}')">${c}<span class="vp-dd-cnt">${chMap[c]||0}本</span></div>`).join('')}
    <div class="vp-dd-sec-div"></div>
  ` : '';

  const alphaHTML = _buildDdAlphaHTML(allChannels, chMap, c => `vpSetChannel('${id}','${c.replace(/'/g,"\\'")}')`);
  const countSorted = [...allChannels].sort((a,b) => (chMap[b]||0)-(chMap[a]||0));
  const countHTML = countSorted.map(c =>
    `<div class="vp-dd-item" onclick="vpSetChannel('${id}','${c.replace(/'/g,"\\'")}')">${c}<span class="vp-dd-cnt">${chMap[c]||0}本</span></div>`
  ).join('');

  list.innerHTML = recentHTML +
    `<div class="vp-dd-sec-hd" style="padding-bottom:0">全チャンネル</div>
    <div class="vp-dd-subtabs">
      <div class="vp-dd-subtab on" onclick="vpDdSubtab(event,'vp-dd-sub-ch-alpha-${id}','vp-dd-sub-ch-count-${id}')">ABC / あいうえお順</div>
      <div class="vp-dd-subtab" onclick="vpDdSubtab(event,'vp-dd-sub-ch-count-${id}','vp-dd-sub-ch-alpha-${id}')">件数順</div>
    </div>
    <div class="vp-dd-subpanel on" id="vp-dd-sub-ch-alpha-${id}">${alphaHTML}</div>
    <div class="vp-dd-subpanel" id="vp-dd-sub-ch-count-${id}">${countHTML}</div>
    ${isGdrive ? `<div class="vp-dd-new" onclick="this.closest('.vp-dd').querySelector('.vp-dd-search').focus()">＋ 新規（検索欄に入力してEnter）</div>` : ''}`;
}

export function vpSetChannel(id, val) {
  const v = (window.videos||[]).find(v => v.id === id); if (!v) return;
  v.channel = val;
  // 最近みた履歴を更新
  if (!window._recentChannels) window._recentChannels = [];
  window._recentChannels = [val, ...window._recentChannels.filter(c => c !== val)].slice(0, 10);
  const badge = document.getElementById('vp-ch-badge-' + id);
  if (badge) { badge.textContent = val; }
  else {
    const chipsRow = document.querySelector(`#vp-dd-ch-${id}`)?.closest('.vp-dd-wrap')?.querySelector('div[style*="display:flex"]');
    if (chipsRow) {
      const chip = document.createElement('span');
      chip.className = 'chip active'; chip.id = 'vp-ch-badge-' + id;
      chip.textContent = val;
      chipsRow.insertBefore(chip, chipsRow.firstChild);
    }
  }
  const trigger = document.querySelector(`[onclick="vpTogChannelDd('${id}')"]`);
  if (trigger) trigger.textContent = '✎ 変更';
  const dd = document.getElementById('vp-dd-ch-' + id);
  if (dd) dd.style.display = 'none';
  window.debounceSave?.();
  window.toast?.('チャンネルを「' + val + '」に設定');
}

// ── Playlist 名前変更ドロップダウン ──
export function vpTogPlNameDd(id) {
  const dd = document.getElementById('vp-dd-plname-' + id);
  if (!dd) return;
  const isOpen = dd.style.display !== 'none' && dd.style.display !== '';
  document.querySelectorAll('.vp-dd').forEach(d => d.style.display = 'none');
  if (isOpen) return;
  _vpOpenDd(dd);
  const inp = dd.querySelector('.vp-dd-search');
  if (inp) inp.value = '';
  vpRenderPlNameDdList(id, '');
}

export function vpRenderPlNameDdList(id, q) {
  const list = document.getElementById('vp-dd-list-plname-' + id);
  if (!list) return;
  const videos = window.videos || [];
  const plMap = {};
  videos.forEach(vid => { if (vid.pl) plMap[vid.pl] = (plMap[vid.pl]||0) + 1; });
  const allPls = Object.keys(plMap).sort((a,b) => a.localeCompare(b, 'ja'));

  if (q.trim()) {
    const ql = q.toLowerCase();
    const filtered = allPls.filter(p => p.toLowerCase().includes(ql));
    const isNew = !allPls.some(p => p.toLowerCase() === ql);
    list.innerHTML = filtered.map(p =>
      `<div class="vp-dd-item" onclick="vpSetPlName('${id}','${p.replace(/'/g,"\\'")}')">${p}<span class="vp-dd-cnt">${plMap[p]||0}本</span></div>`
    ).join('') + (isNew ? `<div class="vp-dd-new" onclick="vpSetPlName('${id}','${q.trim().replace(/'/g,"\\'")}')">＋「${q.trim()}」を新規追加</div>` : '');
    return;
  }

  // maxHeight は _vpOpenDd で設定済みのため上書きしない
  const recents = (window._recentPlaylists||[]).filter(p => plMap[p]).slice(0, 5);
  const recentHTML = recents.length ? `
    <div class="vp-dd-sec-hd">🕐 最近みた</div>
    ${recents.map(p => `<div class="vp-dd-item vp-dd-item-recent" onclick="vpSetPlName('${id}','${p.replace(/'/g,"\\'")}')">${p}<span class="vp-dd-cnt">${plMap[p]||0}本</span></div>`).join('')}
    <div class="vp-dd-sec-div"></div>
  ` : '';

  const alphaHTML = _buildDdAlphaHTML(allPls, plMap, p => `vpSetPlName('${id}','${p.replace(/'/g,"\\'")}')`);
  const countSorted = [...allPls].sort((a,b) => (plMap[b]||0)-(plMap[a]||0));
  const countHTML = countSorted.map(p =>
    `<div class="vp-dd-item" onclick="vpSetPlName('${id}','${p.replace(/'/g,"\\'")}')">${p}<span class="vp-dd-cnt">${plMap[p]||0}本</span></div>`
  ).join('');

  list.innerHTML = recentHTML +
    `<div class="vp-dd-sec-hd" style="padding-bottom:0">全プレイリスト</div>
    <div class="vp-dd-subtabs">
      <div class="vp-dd-subtab on" onclick="vpDdSubtab(event,'vp-dd-sub-pl-alpha-${id}','vp-dd-sub-pl-count-${id}')">ABC / あいうえお順</div>
      <div class="vp-dd-subtab" onclick="vpDdSubtab(event,'vp-dd-sub-pl-count-${id}','vp-dd-sub-pl-alpha-${id}')">件数順</div>
    </div>
    <div class="vp-dd-subpanel on" id="vp-dd-sub-pl-alpha-${id}">${alphaHTML}</div>
    <div class="vp-dd-subpanel" id="vp-dd-sub-pl-count-${id}">${countHTML}</div>
    <div class="vp-dd-new" onclick="this.closest('.vp-dd').querySelector('.vp-dd-search').focus()">＋ 新規（検索欄に入力してEnter）</div>`;
}

export function vpSetPlName(id, val) {
  const v = (window.videos||[]).find(v => v.id === id); if (!v) return;
  v.pl = val;
  // 最近みた履歴を更新
  if (!window._recentPlaylists) window._recentPlaylists = [];
  window._recentPlaylists = [val, ...window._recentPlaylists.filter(p => p !== val)].slice(0, 10);
  const badge = document.getElementById('vp-pl-badge-' + id);
  if (badge) badge.textContent = val;
  const dd = document.getElementById('vp-dd-plname-' + id);
  if (dd) dd.style.display = 'none';
  window.AF?.(); window.debounceSave?.();
  window.toast?.('プレイリストを「' + val + '」に変更');
}

export function vpDdSubtab(event, showId, hideId) {
  const show = document.getElementById(showId);
  const hide = document.getElementById(hideId);
  if (show) show.classList.add('on');
  if (hide) hide.classList.remove('on');
  // Update tab styles
  const tabs = event.target.closest('.vp-dd-subtabs');
  if (tabs) {
    tabs.querySelectorAll('.vp-dd-subtab').forEach(t => t.classList.remove('on'));
    event.target.classList.add('on');
  }
}

// ── GDrive タイトル編集 ──
export function vpEditTitle(id) {
  const v = (window.videos||[]).find(v => v.id === id); if (!v) return;
  const area = document.getElementById('vpanel-title-area'); if (!area) return;
  const titleDiv = document.getElementById('vp-title-text-' + id); if (!titleDiv) return;
  const orig = v.title || '';
  titleDiv.style.display = 'none';
  const editBtn = document.getElementById('vp-title-edit-btn');
  if (editBtn) editBtn.style.display = 'none';
  const inp = document.createElement('input');
  inp.id = 'vp-title-inp-' + id;
  inp.value = orig;
  inp.style.cssText = 'flex:1;font-size:12px;font-weight:700;border:1.5px solid var(--accent);border-radius:6px;padding:3px 6px;outline:none;font-family:inherit;color:var(--text);background:var(--surface);min-width:0';
  const finish = (save) => {
    inp.onblur = null;
    if (save) {
      vpSaveTitle(id); // GDrive rename + toast + DOM cleanup を委譲
    } else {
      inp.remove();
      titleDiv.style.display = '';
      if (editBtn) editBtn.style.display = '';
      titleDiv.textContent = orig;
    }
  };
  inp.onblur = () => finish(true);
  inp.onkeydown = e => {
    if (e.key === 'Enter') { finish(true); }
    else if (e.key === 'Escape') { inp.onblur = null; finish(false); }
  };
  titleDiv.parentNode.insertBefore(inp, titleDiv);
  inp.focus({ preventScroll: true }); inp.select();
}

// ── タイトル編集で、字幕ファイルの名前も一緒に変える（v52.976・オーナー決定 B）──
// 字幕は「動画と同じフォルダの、動画と同じ名前の .srt/.vtt」で探している（_gdFindSubtitleFiles）。
// 動画の名前だけ変えると探せなくなる（2026-11-08 実物: 動画「05 ダックアンダーからのフィニッシュ」/ 字幕「05.ja.srt」）。
// 名前を変える前に今の名前で字幕を探し、動画の名前を変えた後で、見つかった字幕の名前を新しい名前に合わせる。
// 【データ】Drive に書くのは字幕ファイルの「名前」だけ。中身・印・ほかのファイルには触らない。
//   ・この動画の字幕として見つかったもの（画面に出るのと同じ探し方）だけ
//   ・字幕の名前が動画の名前と同じ（か、その頭）のものだけ。後ろに別の文字が付いた字幕（05-part2 等）は触らない
//   ・同じフォルダに同じ名前のファイルがあれば変えない（ほかのファイルと名前が重ならない）
//   ・動画の名前の変更に失敗したら、字幕の名前も変えない
async function _gdSubRenamePlan(fileId) {
  const token = window.getDriveTokenIfAvailable?.();
  if (!token) return null;
  const meta    = await _driveApiGet(`files/${encodeURIComponent(fileId)}?fields=name,parents`, token);
  const parent  = meta?.parents?.[0];
  const oldBase = String(meta?.name || '').replace(/\.[^.]+$/, '');
  if (!parent || !oldBase) return null;
  _gdSubLookup.delete(fileId);
  const subs  = await _gdFindSubtitleFiles(fileId, token);
  const nbase = _gdSubNorm(oldBase);
  const items = [];
  for (const f of subs) {
    const ext   = (GD_SUB_EXT_RE.exec(f.name) || [''])[0];
    const { stem } = _gdSubStem(f.name.slice(0, f.name.length - ext.length));
    const ns = _gdSubNorm(stem);
    if (!ns || !(ns === nbase || nbase.startsWith(ns))) continue;
    items.push({ id: f.id, name: f.name, suffix: f.name.slice(stem.length) });   // 例: 「.ja.srt」「.srt」
  }
  return { parent, items };
}
async function _gdSubRenameApply(plan, newTitle) {
  const out = { done: 0, skipped: 0, failed: 0 };
  const token = window.getDriveTokenIfAvailable?.();
  // 探すときと同じ形（拡張子らしい末尾を除いたもの）に揃える＝変えた後もこの名前で見つかる
  const newBase = String(newTitle).replace(/\.[^.]+$/, '');
  for (const it of (plan?.items || [])) {
    const target = newBase + it.suffix;
    if (!newBase || target === it.name) continue;
    try {
      const q = `'${plan.parent.replace(/'/g, "\\'")}' in parents and trashed=false and name='${target.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
      const dup = token ? await _driveApiGet(`files?q=${encodeURIComponent(q)}&fields=files(id)&pageSize=1`, token) : null;
      if (!dup || (dup.files || []).length) { out.skipped++; continue; }   // 確かめられない・同じ名前がある → 変えない
      await window.renameGdFile(it.id, target);
      out.done++;
    } catch (e) {
      console.warn('[字幕の名前] 変えられませんでした:', it.name, e?.message || e);
      out.failed++;
    }
  }
  return out;
}

export async function vpSaveTitle(id) {
  const v = (window.videos||[]).find(v => v.id === id); if (!v) return;
  const inp = document.getElementById('vp-title-inp-' + id); if (!inp) return;
  const newTitle = inp.value.trim();
  if (!newTitle) { window.toast?.('タイトルを入力してください'); return; }
  // ローカル更新
  v.title = newTitle;
  window.debounceSave?.();
  window.AF?.();
  // タイトル表示を更新して編集モード終了
  const titleDiv = document.getElementById('vp-title-text-' + id);
  if (titleDiv) { titleDiv.textContent = newTitle; titleDiv.style.display = ''; }
  inp.remove();
  const editBtn = document.getElementById('vp-title-edit-btn');
  if (editBtn) editBtn.style.display = '';
  // タイトルバーも更新
  const panelTitle = document.querySelector('.vp-panel-title');
  if (panelTitle) panelTitle.textContent = newTitle;
  // GDrive API でファイル名を変更
  if (v.pt === 'gdrive') {
    const fileId = v.id.replace('gd-', '');
    // 字幕は「動画と同じ名前」で探すので、名前を変える前に今の名前で探しておく（v52.976・オーナー決定 B）
    const subPlan = await _gdSubRenamePlan(fileId).catch(e => { console.warn('[字幕の名前] 探せませんでした:', e?.message || e); return null; });
    try {
      await window.renameGdFile?.(fileId, newTitle);
    } catch(e) {
      console.warn('Drive rename failed:', e);
      window.toast?.('✅ タイトルを変更しました（Drive上のファイル名は未変更: ' + e.message + '）');
      return;   // 動画の名前が変わっていなければ、字幕の名前も変えない
    }
    const sub = subPlan ? await _gdSubRenameApply(subPlan, newTitle) : { done: 0, skipped: 0, failed: 0 };
    _gdSubLookup.delete(fileId);
    if (sub.done && _gdFileId === fileId) {
      const token = window.getDriveTokenIfAvailable?.();
      if (token) _gdSubReload(fileId, token).catch(() => {});
    }
    window.toast?.('✅ タイトルを変更しました（Drive上のファイル名も更新）'
      + (sub.done ? `／字幕${sub.done}件の名前も変更` : '')
      + (sub.failed || sub.skipped ? `／字幕${sub.failed + sub.skipped}件は名前を変えられませんでした` : ''),
      (sub.failed || sub.skipped) ? 7000 : undefined);
  } else {
    window.toast?.('✅ タイトルを変更しました');
  }
}

document.addEventListener('click', function(e) {
  // 各DDごとに「そのDDのwrap内クリックか」を個別判定（グローバル .vp-dd-wrap チェックは誤り）
  document.querySelectorAll('.vp-dd').forEach(d => {
    if (d.style.display === 'none') return;
    if (d.contains(e.target)) return;                    // DD内クリック → 閉じない
    const wrap = d.closest('.vp-dd-wrap');
    if (wrap && wrap.contains(e.target)) return;         // 同じwrap内クリック → 閉じない
    d.style.display = 'none';
  });
});

export function vpTogWatch(id, el) {
  const v = (window.videos||[]).find(v => v.id===id); if (!v) return;
  v.watched = !v.watched;
  el.className = 'chip' + (v.watched ? ' active' : '');
  el.textContent = v.watched ? '視聴済み' : '未視聴';
  autoSaveVp(id);
}




export function vpSetShare(id, val, el) {
  const v = (window.videos||[]).find(v => v.id===id); if (!v) return;
  v.shared = val;
  const row = document.getElementById('vp-share-' + id);
  if (row) row.querySelectorAll('.vp-chip').forEach((c, i) => {
    c.className = 'vp-chip' + (i === val ? ' on-s0' : '');
  });
  autoSaveVp(id);
}

// メモはリッチテキスト（HTML）として保存。
// vp-memo は contenteditable div（VPanel）または textarea（yt-search 等）の両方がある。
// メモの欄が div（書式つき）か textarea（yt-search の古い形）か。編集できるかどうか（isContentEditable）では見分けない：
// 閲覧モード（v53.273）の div は編集できないが、中身は div の HTML のまま。textarea と取り違えると el.value（無い）を読んでしまう
const _memoIsDiv = el => !!el && el.tagName !== 'TEXTAREA';
export function vpSaveMemo(id) {
  const v = (window.videos||[]).find(v => v.id===id); if (!v) return;
  const el = document.getElementById('vp-memo-' + id);
  if (!el) return;
  if (_memoIsDiv(el)) {
    const html = el.innerHTML.trim();
    // テキストもタイムスタンプも画像も無ければ空に正規化（<br>だけ等を残さない）
    // 画像だけのメモ（再生位置が取れない時に貼った等）を空で上書きしない
    v.memo = (el.textContent.trim() === '' && !/ts-link|snap-ref/.test(html)) ? '' : html;
  } else {
    v.memo = el.value.trim(); // textarea（yt-search 等）
  }
  autoSaveVp(id);
}

// ── タイムスタンプリンク（スタイルは style.css の .ts-link） ──
function _fmtSec(sec) {
  const h = Math.floor(sec/3600), m = Math.floor((sec%3600)/60), s = sec%60;
  const p = n => String(n).padStart(2,'0');
  return h>0 ? `${h}:${p(m)}:${p(s)}` : `${m}:${p(s)}`;
}
function _tsLinkHtml(sec, label) {
  return `<a class="ts-link" contenteditable="false" data-sec="${sec}">▶ ${label}</a>`;
}

// メモ文字列 → 表示用HTML。既存プレーンテキスト（[M:SS]含む）も互換変換する。
// AI要約の見出しを本文と見分けられるようにする。
// モデルは「箇条書きは行頭に - 」の指示を見出しにも当てはめてしまい、
//   - ◾️手順とディテール          ← 大見出し
//   - **背骨がねじれることのデメリット** ← 小見出し
// のどちらも本文と同じ見た目で並んでいた。行頭の「- 」と記号を落として、
// 見出しだけ別の書式にする。判定は変換前の生テキストに対して行う
// （**→<b> に変えた後だと、行全体が見出しかどうかを見分けにくい）。
const MEMO_TS = String.raw`\[\d{1,2}:\d{2}(?::\d{2})?\]`;
const MEMO_BIG_RE = new RegExp(String.raw`^\s*(?:[-•・]\s*)?(?:◾️|◾|■)\s*(.+?)\s*$`);
// 小見出し＝行の中身が **…** だけの行。時刻は前後どちらに付いていてもよい。
const MEMO_SUB_RE = new RegExp(
  String.raw`^\s*(?:[-•・]\s*)?(${MEMO_TS})?\s*\*\*(.+?)\*\*\s*(${MEMO_TS})?\s*$`);

function _memoHeading(raw) {
  const b = raw.match(MEMO_BIG_RE);
  if (b) return { cls: 'memo-h', text: b[1] };
  const m = raw.match(MEMO_SUB_RE);
  if (m) return { cls: 'memo-h2', text: [m[1], m[2], m[3]].filter(Boolean).join(' ') };
  return null;
}

// 行ごとに組み立てる。inline は1行ぶんのテキストをHTMLに変える関数。
// 見出しはブロックなので後ろに <br> を足さない（余白の二重化を防ぐ）。
function _memoLinesToHtml(raw, inline) {
  const lines = String(raw).split('\n');
  return lines.map((ln, i) => {
    const h = _memoHeading(ln);
    if (h) return `<div class="${h.cls}">${inline(h.text)}</div>`;
    return inline(ln) + (i < lines.length - 1 ? '<br>' : '');
  }).join('');
}

function _memoToHtml(memo) {
  if (!memo) return '';
  // すでにリッチHTML（タグを含む）ならそのまま使う
  if (/<(a|b|i|u|br|div|span|strong|em|p)\b[^>]*>/i.test(memo)) return memo;
  // プレーンテキスト → エスケープ + タイムスタンプリンク + 改行
  const esc = s => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const inline = t => esc(t)
    .replace(/\[(\d{1,2}):(\d{2})(?::(\d{2}))?\]/g, (m,a,b,c) => {
      const sec = c!=null ? (+a*3600 + +b*60 + +c) : (+a*60 + +b);
      const label = c!=null ? `${a}:${b}:${c}` : `${a}:${b}`;
      return _tsLinkHtml(sec, label);
    })
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');  // **強調** → 太字
  return _memoLinesToHtml(memo, inline);
}

// メモ内の ts-link / snap-ref にクリックハンドラを再付与
// contenteditable の中にある「押すための要素」（タイムスタンプ・画像）を、
// 入力欄にフォーカスを渡さずに押せるようにする。
//   ・PC   : mousedown を止めれば caret が移らない＝フォーカスされない
//   ・iOS  : タップでキーボードが出てしまうので、押した直後に blur して引っ込める
// touchstart は止めない（止めると click 自体が発火しなくなる端末がある）。
function _tapWithoutFocus(el, handler) {
  el.addEventListener('mousedown', (e) => e.preventDefault());
  el.onclick = (e) => {
    e.preventDefault();
    const host = el.closest('[contenteditable="true"]');
    if (host && document.activeElement === host) { try { host.blur(); } catch(_) {} }
    handler(e);
  };
}

// 挿入のあと、入力欄からフォーカスを外す。
// 挿入そのものには focus が要る（caret の位置に入れるため）が、そのままだと
// iOS でキーボードが立ち上がる。押した人は「入れたい」だけで「書きたい」とは
// 限らないので、入れ終わったら手を離す。書きたければメモをタップすればよい。
function _blurMemo(el) {
  try { if (el && document.activeElement === el) el.blur(); } catch(_) {}
}

function _bindTsLinks(container) {
  if (!container) return;
  container.querySelectorAll('a.ts-link').forEach(el => {
    const sec = parseInt(el.dataset.sec);
    if (isNaN(sec)) return;
    el.contentEditable = 'false';
    // 区間のリンク（data-end つき・v53.267 解説ノート（Opus））: その区間をくり返す。
    // 何度押しても切れず、押すたびに頭からくり返す（v53.357・オーナー「ループを超えてそのまま先まで再生される」。
    // 前はもう一度押すと解除＝動画は止まらないので先まで流れ、リンクの見た目も同じで気づけなかった）。やめるのは「🔁 ON」の行
    const end = parseFloat(el.dataset.end);
    if (!isNaN(end) && end > sec) {
      _tapWithoutFocus(el, () => {
        const K = window._vpDrillKit;
        if (K?.loop) { K.loop(sec, end); K.play?.(); } else _seekTo(sec);
      });
      return;
    }
    _tapWithoutFocus(el, () => _seekTo(sec));
  });
  // スナップショットサムネ → クリックで既存ライトボックス（フル画質）
  container.querySelectorAll('img.snap-ref').forEach(el => {
    el.contentEditable = 'false';
    const snapId = el.dataset.snapId;
    _tapWithoutFocus(el, () => {
      if (snapId && window.snapOpenLightboxById) window.snapOpenLightboxById(snapId);
    });
  });
}

// ── スナップショットサムネ（メモ埋め込み用） ──
function _thumbHtml(snapId, sec, dataUrl, layout) {
  const base = 'border-radius:4px;cursor:pointer;border:1px solid #ddd';
  if (layout === 'block') {
    return `<img class="snap-ref" contenteditable="false" data-snap-id="${snapId}" data-sec="${sec}" src="${dataUrl}" style="${base};display:block;max-width:220px;width:100%;height:auto;margin:4px 0">`;
  }
  return `<img class="snap-ref" contenteditable="false" data-snap-id="${snapId}" data-sec="${sec}" src="${dataUrl}" style="${base};height:34px;width:56px;object-fit:cover;flex-shrink:0;margin-top:1px">`;
}

// ── 画像の行: ▶時刻 ＋ サムネ ＋ その画像のメモ ──
// 行の「メモ」（.snap-cap）に書いた文は、同じ画像のスナップショットのメモ（拡大表示の下の欄）へ
// そのまま写す。拡大表示の側で直した文もこちらへ写す。同じ絵の説明を2回書かせないため。
// 写すのは「その欄を書き換えた時」だけ。開いた時・保存した時に一括で合わせることはしない
// （別の端末で書いた方を、こちらの古い方で上書きしないため）。
const _CAP_ZW = '\u200B';   // 空の欄にカーソルを置くための目印。写す時は取り除く
function _shotRowHtml(snapId, sec, thumbDataUrl) {
  const tsHtml = sec == null ? '' : _tsLinkHtml(sec, _fmtSec(sec)) + '&nbsp;';
  return `<div style="margin:4px 0">${tsHtml}${_thumbHtml(snapId, sec ?? '', thumbDataUrl, 'inline')}&nbsp;`
    + `<span class="snap-cap" data-snap-id="${snapId}">${_CAP_ZW}</span></div>`;
}
// 画像の行を入れる前に、カーソルが既存の画像の行の中（その画像のメモ欄・サムネの後ろ）にあれば、その行のすぐ後ろへ出す（v53.120）。
// 入れた直後はカーソルが前の画像のメモ欄（.snap-cap・幅に上限のある inline-block）にあるので、続けて撮ると
// 新しい行がその欄の中に入り、時刻・サムネ・メモ欄が1つずつ改行されていた（オーナーの Android の画面。
// デスクトップの Chrome では欄の外に分けて入るが、サムネの直後にカーソルがあると欄だけが前の行に残った）。
// カーソルがメモの外なら、メモの最後に入れる。
// メモの中の最後のカーソルの位置を覚える（v53.356・オーナー「スクショ挿入はメモの一番下に入る。今カーソルがある位置に」）。
// 🖼 は窓（撮る／選ぶ）・画面共有の選択・ファイルの選択を挟むので、入れる時点ではカーソルがメモから外れている。
// 前はその時点で外れていたらメモの最後に入れていた。編集できる状態のメモの中の位置だけを覚える（画面の中だけ・保存しない）。
document.addEventListener('selectionchange', () => {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return;
  const n = sel.anchorNode; if (!n) return;
  const el = (n.nodeType === 1 ? n : n.parentElement)?.closest?.('[id^="vp-memo-"]');
  if (!el || el.tagName !== 'DIV' || !el.isContentEditable) return;
  el._wkCaret = sel.getRangeAt(0).cloneRange();
});
// 入れる位置: 今のカーソルがメモの中ならそれ、無ければ最後に覚えた位置（まだ文書にあるもの）。どちらも無ければ null
function _memoCaretOf(memoEl) {
  const sel = window.getSelection();
  if (sel && sel.rangeCount && memoEl.contains(sel.anchorNode) && sel.anchorNode !== memoEl) return sel.getRangeAt(0).cloneRange();
  const r = memoEl._wkCaret;
  if (r && r.startContainer && r.startContainer.isConnected && memoEl.contains(r.startContainer)) return r.cloneRange();
  if (sel && sel.rangeCount && sel.anchorNode === memoEl) return sel.getRangeAt(0).cloneRange();
  return null;
}
// 覚えた位置にカーソルを戻す（focus() でカーソルが先頭・最後に動くため、focus の後に呼ぶ）
function _memoCaretPut(memoEl, r) {
  if (!r || !r.startContainer?.isConnected || !memoEl.contains(r.startContainer)) return;
  const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
}
function _shotCaretOut(memoEl) {
  const sel = window.getSelection();
  const n = sel.rangeCount ? sel.getRangeAt(0).startContainer : null;
  const r = document.createRange();
  if (!n || !memoEl.contains(n) || n === memoEl) {
    if (!n || !memoEl.contains(n)) { r.selectNodeContents(memoEl); r.collapse(false); sel.removeAllRanges(); sel.addRange(r); }
    return;
  }
  let top = n; while (top.parentNode && top.parentNode !== memoEl) top = top.parentNode;
  const el = n.nodeType === 1 ? n : n.parentElement;
  const inRow = !!el?.closest?.('.snap-cap') || (top.nodeType === 1 && !!top.querySelector?.('img.snap-ref'));
  if (!inRow) return;
  r.setStartAfter(top); r.collapse(true);
  sel.removeAllRanges(); sel.addRange(r);
}
// 画像の行を差し込む。差し込む間だけ画像の行を前の並べ方（flex でない）に戻す（v53.132）。
// 画像の行は見た目のために横並び（flex）にしたが、そのままだと Chrome は行の後ろのカーソルを行の中へ寄せ、新しい行が前の行の中に入る
function _shotInsert(memoEl, html) {
  memoEl.classList.add('snap-ins');
  try { document.execCommand('insertHTML', false, html); }
  finally { memoEl.classList.remove('snap-ins'); }
}
// 入れた行のメモ欄にカーソルを置く（そのまま説明を打てる）
function _focusShotCap(memoEl, snapId) {
  const cap = memoEl.querySelector(`.snap-cap[data-snap-id="${snapId}"]`);
  if (!cap) return;
  memoEl.focus();
  const r = document.createRange();
  r.selectNodeContents(cap); r.collapse(false);
  const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
}
// 画像の行の「その画像のメモ」= サムネの後ろから、改行（または次の画像・次の段落）までに書いた文字全部（v52.946）。
// 点線の欄（.snap-cap）の中だけを見ていたので、サムネと欄のすき間をクリックして打つと文字が欄の外に入り、
// 拡大表示へ写らなかった（オーナーの画面で再現）。欄の外に入った文字も同じ画像のメモとして扱う。
// 改行より後ろは別のメモなので触らない（拡大表示で直したときに消さないため）。
function _shotSeg(img) {
  const seg = [];
  for (let n = img.nextSibling; n; n = n.nextSibling) {
    if (n.nodeType === 1) {
      const t = n.tagName;
      if (t === 'BR' || t === 'DIV' || t === 'P' || n.matches?.('img.snap-ref, a.ts-link')) break;
    }
    seg.push(n);
  }
  return seg;
}
function _segText(seg) {
  return seg.map(n => n.nodeType === 1 ? (n.innerText ?? n.textContent ?? '') : n.textContent).join('')
    .replace(/\u200B/g, '').replace(/\u00A0/g, ' ').replace(/\s+$/, '').replace(/^\s+/, '');
}
function _shotImg(el, snapId) {
  return el && el.querySelector(`img.snap-ref[data-snap-id="${snapId}"]`);
}
// メモ欄の入力 → いま書いている行のメモだけをスナップショットへ写す
function _mirrorCapFromMemo(el) {
  const sel = window.getSelection();
  const node = sel && sel.anchorNode;
  if (!node || !el.contains(node)) return;
  for (const img of el.querySelectorAll('img.snap-ref[data-snap-id]')) {
    const seg = _shotSeg(img);
    if (seg.some(n => n === node || (n.nodeType === 1 && n.contains(node)))) {
      window.snapSetMemo?.(img.dataset.snapId, _segText(seg));
      return;
    }
  }
}
// 拡大表示を開いたとき用: その画像の行に書いてある文字（行が無ければ ''）
window._snapRowText = function(videoId, snapId) {
  const img = _shotImg(document.getElementById('vp-memo-' + videoId), snapId);
  return img ? _segText(_shotSeg(img)) : '';
};
// 拡大表示でスナップショットのメモを直した → 開いているメモの同じ画像の行へ写す
// 書き換えるのはその行のサムネの後ろ〜改行まで（欄の外に入っていた文字もまとめて点線の欄に入れ直す）
window._onSnapMemoEdit = function(videoId, snapId, text) {
  const el = document.getElementById('vp-memo-' + videoId);
  if (!_memoIsDiv(el)) return;
  const img = _shotImg(el, snapId);
  if (!img) return;                                  // この画像の行が無ければ何もしない（勝手に足さない）
  const seg = _shotSeg(img);
  if (_segText(seg) === (text || '').trim()) return;
  // 点線の欄があればそれを使い回す（無ければ作る）。欄の外に入っていた文字は外して、欄の中に入れ直す
  let cap = seg.find(n => n.nodeType === 1 && n.matches?.('.snap-cap'));
  if (!cap) { cap = document.createElement('span'); cap.className = 'snap-cap'; cap.dataset.snapId = snapId; }
  cap.textContent = text || _CAP_ZW;
  seg.forEach(n => { if (n !== cap) n.remove(); });
  img.after(document.createTextNode('\u00A0'), cap);
  vpSaveMemo(videoId);
};

// ── Google Drive 動画の指定秒をキャプチャ ──
// 同一オリジン（/api/drive プロキシ）配信なので canvas キャプチャ可能
// 返り値: { fullBlob（スナップショット用・高画質）, thumbDataUrl（メモ埋め込み用・小型） }
// シーク後、新フレームが実際に描画されるまで待つ（seeked直後は前フレームのままのことが多い）
function _waitForPresentedFrame(video, timeoutMs = 700) {
  return new Promise((resolve) => {
    let done = false;
    const fin = () => { if (done) return; done = true; resolve(); };
    if (typeof video.requestVideoFrameCallback === 'function') {
      try { video.requestVideoFrameCallback(() => fin()); } catch(e) { fin(); }
    } else {
      // 非対応環境: ダブルrAF + 小休止で代替
      requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(fin, 90)));
    }
    setTimeout(fin, timeoutMs); // 保険（フレームコールバックが来ない場合）
  });
}

// フレームの簡易シグネチャ（16x16 グレースケール）。連続重複の検出に使う。
function _frameSignature(video) {
  try {
    const N = 16;
    const c = document.createElement('canvas');
    c.width = N; c.height = N;
    const ctx = c.getContext('2d');
    ctx.drawImage(video, 0, 0, N, N);
    const d = ctx.getImageData(0, 0, N, N).data;
    const sig = new Uint8Array(N * N);
    for (let i = 0, j = 0; i < d.length; i += 4, j++) {
      sig[j] = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) | 0;
    }
    return sig;
  } catch (e) { return null; }
}
// 2フレームの平均輝度差（0–255）。小さいほど似ている。
function _sigDiff(a, b) {
  if (!a || !b || a.length !== b.length) return 255;
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return s / a.length;
}

async function _captureGdFrame(sec, videoEl) {
  const video = videoEl || _gdVideoEl;
  if (!video) return null;
  await new Promise((resolve) => {
    let done = false;
    const fin = () => { if (done) return; done = true; video.removeEventListener('seeked', fin); resolve(); };
    video.addEventListener('seeked', fin);
    try { video.currentTime = sec; } catch(e) { fin(); }
    setTimeout(fin, 2500); // seeked が来ない場合の保険
  });
  // seeked 後、実フレームが描画されるまで待ってから撮影（重複・前フレーム取得を防止）
  await _waitForPresentedFrame(video);
  const w = video.videoWidth, h = video.videoHeight;
  if (!w || !h) return null;
  try {
    const fc = document.createElement('canvas');
    const fs = Math.min(1, 1280 / Math.max(w, h));
    fc.width = Math.round(w*fs); fc.height = Math.round(h*fs);
    fc.getContext('2d').drawImage(video, 0, 0, fc.width, fc.height);
    const fullBlob = await new Promise(r => fc.toBlob(r, 'image/jpeg', 0.6));
    const tc = document.createElement('canvas');
    const ts = Math.min(1, 320 / Math.max(w, h));
    tc.width = Math.round(w*ts); tc.height = Math.round(h*ts);
    tc.getContext('2d').drawImage(video, 0, 0, tc.width, tc.height);
    const thumbDataUrl = tc.toDataURL('image/jpeg', 0.5);
    const sig = _frameSignature(video);
    return { fullBlob, thumbDataUrl, sig };
  } catch(e) { console.warn('[captureGdFrame]', e); return null; }
}

// メモ欄を初期化（HTML流し込み + リンクbind）
// ── メモの閲覧モード／編集モード（v53.273・オーナー「メモは閲覧モードと編集モードでわけて」）──
// 開いたときは閲覧モード（欄を押しても書き込みにならない・キーボードが出ない・書式の道具は出さない）。
// 「✎ 編集」で編集モード（今までと同じ）・「✔ 完了」で閲覧モードに戻る（戻るときに今の中身を保存＝欄を離れたときと同じ）。
// ⏱・🖼・写真をメモに は書き込む操作なので、押すと編集モードになる。
// モードは画面の中だけ（保存しない・メモの中身に何も足さない）。パネルを閉じる・ほかの動画を開くと閲覧モードから。
// メモの文字の大きさ（2026-12-12・オーナー「フォントサイズを調整するボタンつけて」）。Memo の見出しの A− / A＋。
// この端末だけ（localStorage wk_memoFz）・メモの中身は変えない（CSS の --mfz を変えるだけ）
const _MEMO_FZ = [0.85, 1, 1.15, 1.3, 1.5, 1.75, 2];
let _memoFz = (() => { try { const v = +localStorage.getItem('wk_memoFz'); return _MEMO_FZ.includes(v) ? v : 1; } catch (_) { return 1; } })();
function _memoFzApply() {
  document.documentElement.style.setProperty('--mfz', String(_memoFz));
  document.querySelectorAll('.vp-memo-fz').forEach(w => {
    w.title = 'メモの文字の大きさ ' + Math.round(_memoFz * 100) + '%';
    const m = w.querySelector('[data-fz="-1"]'), p = w.querySelector('[data-fz="1"]');
    if (m) m.disabled = _memoFz <= _MEMO_FZ[0]; if (p) p.disabled = _memoFz >= _MEMO_FZ[_MEMO_FZ.length - 1];
  });
}
function _memoFzBtns() {
  setTimeout(_memoFzApply, 0);
  return `<span class="vp-memo-fz" onclick="event.stopPropagation()"><button type="button" data-fz="-1" onclick="wkMemoFz(-1)" title="メモの文字を小さく" aria-label="メモの文字を小さく">A−</button><button type="button" data-fz="1" onclick="wkMemoFz(1)" title="メモの文字を大きく" aria-label="メモの文字を大きく">A＋</button></span>`;
}
window.wkMemoFz = function (d) {
  const i = _MEMO_FZ.indexOf(_memoFz); _memoFz = _MEMO_FZ[Math.max(0, Math.min(_MEMO_FZ.length - 1, i + d))];
  try { localStorage.setItem('wk_memoFz', String(_memoFz)); } catch (_) {}
  _memoFzApply();
};
_memoFzApply();
let _memoEditId = null;
// 装飾モード（v53.341・オーナー決定「閲覧 → 編集 → 装飾 をボタン1つで回す」）: 書き換えられる欄のまま、
// キーボードを出さない（inputmode="none"）。文字を長押しで選んで、道具で色・線を付けるだけ。文字を打つ・消すは止める。
let _memoDecoId = null;
// ボタンは今のモードの名前（▾ 閲覧／編集／装飾）。押すと「▾ 表示」と同じ小さなメニュー（.memo-fol-pop）で選ぶ（v53.348・オーナー「装飾、編集、閲覧の切り替えがわかりにくい。表示、とおなじにして」）。
// 前（v53.341）は押すたびに 閲覧 → 編集 → 装飾 と回り、文字が「次にすること（✎ 編集・🖍 装飾へ・✔ 完了）」だったので、今どのモードかが分からなかった。
const _memoModeOf = id => _memoEditId !== id ? 'view' : _memoDecoId === id ? 'deco' : 'edit';
const _MEMO_MODES = [
  ['view', '閲覧', '読むだけ。押しても書き換わらない'],
  ['edit', '編集', '文字を打つ・直す（キーボードが出る）'],
  ['deco', '装飾', 'キーボードを出さずに、文字を選んで色や線だけ付ける'],
];
const _memoBtnLbl = id => { const m = _MEMO_MODES.find(x => x[0] === _memoModeOf(id)); return ['▾ ' + m[1], 'メモのモードを選ぶ（閲覧・編集・装飾）']; };
function _memoEditBtn(id) {
  const on = _memoEditId === id, [t, ti] = _memoBtnLbl(id);
  return `<button id="vp-memo-edit-${id}" class="vp-memo-edit-btn${on ? ' on' : ''}${_memoDecoId === id ? ' deco' : ''}" onclick="event.stopPropagation();vpMemoModeMenu('${id}', this)" title="${ti}">${t}</button>`;
}
let _memoModePop = null;
function _memoModePopClose() { if (_memoModePop) { _memoModePop.el.remove(); document.removeEventListener('pointerdown', _memoModePop.off, true); _memoModePop = null; } }
window.vpMemoModeSet = function (id, m) {
  if (m === 'view') window.vpMemoEdit(id, false);
  else if (m === 'edit') { if (_memoEditId === id && _memoDecoId === id) { _memoDecoId = null; _memoModeApply(id); } else window.vpMemoEdit(id, true); }
  else if (m === 'deco' && _memoDecoId !== id) window.vpMemoDeco(id);
};
window.vpMemoModeMenu = function (id, btn) {
  if (_memoModePop) { _memoModePopClose(); return; }
  const el = document.createElement('div');
  el.id = 'vp-memo-mode-pop'; el.className = 'memo-fol-pop';
  const draw = () => { const cm = _memoModeOf(id); el.innerHTML = '<div class="mfp-q">モード</div><div class="mfp-list">' + _MEMO_MODES.map(([m, t, d]) => `<button type="button" data-m="${m}" class="${cm === m ? 'on' : ''}">${t}<small>${d}</small></button>`).join('') + '</div>'; };
  draw(); document.body.appendChild(el);
  _memoModePop = { el };
  window.wkPopPlace(el, btn);
  el.addEventListener('pointerdown', e => e.preventDefault());   // 押してもメモのカーソル・選んだ文字を外さない
  el.addEventListener('click', e => {
    const b = e.target.closest('button[data-m]'); if (!b) return;
    e.stopPropagation(); window.vpMemoModeSet(id, b.dataset.m); _memoModePopClose();
  });
  _memoModePop.off = e => { if (!e.target.closest('#vp-memo-mode-pop') && !e.target.closest('#vp-memo-edit-' + id)) _memoModePopClose(); };
  setTimeout(() => _memoModePop && document.addEventListener('pointerdown', _memoModePop.off, true), 0);
};
function _memoDecoGuard(e) {   // 装飾モードの間は文字を打つ・消す・貼る・落とすを止める（色・線と元に戻すは通す）
  const el = e.currentTarget; if (!el || !el.classList.contains('vp-memo-deco')) return;
  const t = e.inputType || '';
  if (e.type === 'beforeinput' && (/^format/.test(t) || /^history/.test(t))) return;
  e.preventDefault();
}
function _memoModeApply(id) {
  const el = document.getElementById('vp-memo-' + id);
  if (!el || el.tagName === 'TEXTAREA') return;
  const on = _memoEditId === id, deco = on && _memoDecoId === id;
  el.contentEditable = on ? 'true' : 'false';
  if (deco) el.setAttribute('inputmode', 'none'); else el.removeAttribute('inputmode');
  el.classList.toggle('vp-memo-deco', deco);
  if (!el._decoG) { el._decoG = 1; ['beforeinput', 'paste', 'drop'].forEach(k => el.addEventListener(k, _memoDecoGuard)); }
  const hd = el.closest('.vp-row')?.querySelector('.vp-memo-stickyhead');
  hd?.classList.toggle('vp-memo-ed', on); hd?.classList.toggle('vp-memo-deco', deco);
  const b = document.getElementById('vp-memo-edit-' + id);
  if (b) { const [t, ti] = _memoBtnLbl(id); b.classList.toggle('on', on); b.classList.toggle('deco', deco); b.textContent = t; b.title = ti; }
}
window.vpMemoEdit = function (id, on) {
  const el = document.getElementById('vp-memo-' + id);
  if (!on && _memoEditId === id && el) { clearTimeout(el._t); el._t = null; vpSaveMemo(id); }   // 打っている途中の分を保存してから閉じる
  _memoEditId = on ? id : (_memoEditId === id ? null : _memoEditId);
  if (_memoDecoId === id) _memoDecoId = null;   // 編集・閲覧に入ったら装飾は終わり（⏱・↻・写真も文字を入れるので編集に）
  _memoModeApply(id);
  if (on && el) { window.wkVpFoldOpen?.('memo'); }
  if (!on && el && document.activeElement === el) { try { el.blur(); } catch (_) {} }
};
window.vpMemoDeco = function (id) {
  const el = document.getElementById('vp-memo-' + id);
  if (_memoEditId !== id) window.vpMemoEdit(id, true);
  if (el) { clearTimeout(el._t); el._t = null; vpSaveMemo(id); }
  _memoDecoId = id;
  if (el && document.activeElement === el) { try { el.blur(); } catch (_) {} }   // 出ているキーボードを閉じる
  _memoModeApply(id);
  window.toast?.('🖍 装飾モード：文字を長押しして選び、道具で色や線を付けます（キーボードは出ません）');
};
// 前の回す形の窓口（呼ぶ所が残っても壊れないよう残す）: 閲覧 → 編集 → 装飾 → 閲覧
window.vpMemoEditToggle = id => _memoEditId !== id ? window.vpMemoEdit(id, true) : _memoDecoId !== id ? window.vpMemoDeco(id) : window.vpMemoEdit(id, false);
window.vpMemoEditing = id => _memoEditId === id;
function _initMemoEditor(id, memo) {
  const el = document.getElementById('vp-memo-' + id);
  if (!el) return;
  _memoModeApply(id);
  try { el.innerHTML = _memoToHtml(memo||''); _bindTsLinks(el); }
  catch(e) { console.warn('[memoInit]', e); el.textContent = memo||''; }
  _bindMemoImagePaste(el, id);
}

// ── メモ欄に画像を直接貼る／落とす ──
// コピーした画像（PCのスクショ・スマホで長押し→コピー）を、🖼 から選んだのと同じ形で
// メモに入れる（スナップショットに保存＋小さいサムネ）。
// ここで止めないと、document の貼り付け受け口（snapshot-editor）がスナップショット欄にだけ入れてしまい、
// メモには何も入らない。文字が一緒に入っている貼り付けは、これまでどおり文字として貼る。
function _clipImageFiles(dt) {
  if (!dt) return [];
  const files = [];
  for (const it of Array.from(dt.items || [])) {
    if (it.kind === 'file' && it.type?.startsWith('image/')) { const f = it.getAsFile(); if (f) files.push(f); }
  }
  if (!files.length) for (const f of Array.from(dt.files || [])) if (f.type?.startsWith('image/')) files.push(f);
  return files;
}
function _bindMemoImagePaste(el, id) {
  if (el._imgPasteBound) return;
  el._imgPasteBound = true;
  const take = (e, dt) => {
    const files = _clipImageFiles(dt);
    if (!files.length) return false;
    if (e.type === 'paste' && (dt.getData?.('text/plain') || '').trim()) return false;   // 文字の貼り付けは文字として
    e.preventDefault();
    e.stopPropagation();                     // スナップショット欄だけに入るのを止める
    const sel = window.getSelection();
    const range = (sel && sel.rangeCount && el.contains(sel.getRangeAt(0).startContainer))
      ? sel.getRangeAt(0).cloneRange() : null;
    _insertImageFilesToMemo(id, files.slice(0, MEMO_PASTE_MAX), { range });
    if (files.length > MEMO_PASTE_MAX) window.toast?.(`画像は一度に${MEMO_PASTE_MAX}枚までです`);
    return true;
  };
  el.addEventListener('paste', e => take(e, e.clipboardData));
  el.addEventListener('dragover', e => {
    if (Array.from(e.dataTransfer?.types || []).includes('Files')) e.preventDefault();
  });
  el.addEventListener('drop', e => take(e, e.dataTransfer));
  el.addEventListener('input', () => _mirrorCapFromMemo(el));
  // 写真の説明（.snap-cap）の中で改行したら、説明を終えて写真の行の下にふつうの行を作る（v53.162・オーナー「コメントいれるとおかしくなった」）。
  // ブラウザに任せると、説明の欄（同じ写真の id）ごと次の行に複製され、続けて打った文がその写真の2つ目の説明になって
  // 行の並びが崩れていた。Android のキーボードは Enter の keydown を送らないことがあるので beforeinput で受ける。
  el.addEventListener('beforeinput', e => {
    if (e.isComposing || (e.inputType !== 'insertParagraph' && e.inputType !== 'insertLineBreak')) return;
    const sel = window.getSelection(); if (!sel?.rangeCount) return;
    const n = sel.getRangeAt(0).startContainer, en = n.nodeType === 1 ? n : n.parentElement;
    if (!en?.closest?.('.snap-cap') || !el.contains(en)) return;
    let row = en; while (row.parentNode && row.parentNode !== el) row = row.parentNode;
    if (row.parentNode !== el) return;
    e.preventDefault();
    const line = document.createElement('div'); line.appendChild(document.createElement('br'));
    row.after(line);
    const r = document.createRange(); r.setStart(line, 0); r.collapse(true); sel.removeAllRanges(); sel.addRange(r);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const MEMO_PASTE_MAX = 5;

// メモ欄ツールバー（書式 + 現在位置タイムスタンプ挿入）
const _MEMO_COLORS_TEXT = ['#e53935','#f57c00','#f1c40f','#388e3c','#1976d2','#7b1fa2','#e91e63'];
const _MEMO_COLORS_HL   = ['#fff176','#a5d6a7','#90caf9','#ffcc80','#f48fb1','#b2dfdb','#e1bee7'];

function _memoPalHTML(id, type, colors, resetCmd, resetArg) {
  const swatches = colors.map(c =>
    `<span onmousedown="event.preventDefault()"
      onclick="vpMemoColor('${id}','${type === 'text' ? 'fore' : 'hilite'}','${c}');vpMemoPalClose('${id}','${type}')"
      class="vp-memo-swatch" style="background:${c}"></span>`).join('');
  return `<div class="vp-memo-pal" id="vp-memo-pal-${type}-pop-${id}" style="display:none">
    <div class="vp-memo-pal-inner">
      ${swatches}
      <span onmousedown="event.preventDefault()"
        onclick="document.execCommand('${resetCmd}',false,'${resetArg}');vpSaveMemo('${id}');vpMemoPalClose('${id}','${type}')"
        class="vp-memo-swatch vp-memo-swatch-reset">✕</span>
    </div>
  </div>`;
}

const _MEMO_SIZES = [
  { size: 2, px: 9  },
  { size: 3, px: 12 },
  { size: 4, px: 15 },
  { size: 6, px: 20 },
];

function _memoToolbarHTML(id) {
  const btn = (cmd, label, extra='') =>
    `<button onmousedown="event.preventDefault()" onclick="vpMemoFmt('${id}','${cmd}')"
      class="vp-memo-tb-btn" ${extra}>${label}</button>`;

  const sizePicker = `
    <div class="vp-memo-pal-wrap" id="vp-memo-pal-size-${id}">
      <button onmousedown="event.preventDefault()" onclick="vpMemoPalToggle('${id}','size')"
        class="vp-memo-tb-btn vp-memo-pal-btn" title="文字サイズ"
        style="font-weight:700;font-size:13px;min-width:24px">A</button>
      <div class="vp-memo-pal" id="vp-memo-pal-size-pop-${id}" style="display:none">
        <div class="vp-memo-pal-inner" style="gap:4px">
          ${_MEMO_SIZES.map(s =>
            `<button onmousedown="event.preventDefault()"
              onclick="vpMemoSize('${id}',${s.size});vpMemoPalClose('${id}','size')"
              class="vp-memo-tb-btn" style="font-weight:700;font-size:${s.px}px;line-height:1;min-width:${s.px+8}px;padding:2px 4px">A</button>`
          ).join('')}
        </div>
      </div>
    </div>`;

  const textColorPicker = `
    <div class="vp-memo-pal-wrap" id="vp-memo-pal-text-${id}">
      <button onmousedown="event.preventDefault()" onclick="vpMemoPalToggle('${id}','text')"
        class="vp-memo-tb-btn vp-memo-pal-btn" title="文字色"
        style="font-weight:900;font-size:13px;min-width:24px;color:#e53935;text-shadow:0 0 0 #e53935">T</button>
      ${_memoPalHTML(id,'text',_MEMO_COLORS_TEXT,'foreColor','inherit')}
    </div>`;

  const hlPicker = `
    <div class="vp-memo-pal-wrap" id="vp-memo-pal-hl-${id}">
      <button onmousedown="event.preventDefault()" onclick="vpMemoPalToggle('${id}','hl')"
        class="vp-memo-tb-btn vp-memo-pal-btn" title="蛍光ペン"
        style="font-weight:900;font-size:13px;min-width:24px;background:#fffde7;color:#888;border-color:rgba(0,0,0,.10)">M</button>
      ${_memoPalHTML(id,'hl',_MEMO_COLORS_HL,'hiliteColor','transparent')}
    </div>`;

  return `<div class="vp-memo-toolbar">
    <div class="vp-memo-tb-row">
      <button onmousedown="event.preventDefault()" onclick="vpMemoUndo('${id}')"
        class="vp-memo-tb-btn" title="元に戻す" style="font-size:15px">↶</button>
      <button onmousedown="event.preventDefault()" onclick="vpMemoRedo('${id}')"
        class="vp-memo-tb-btn" title="やり直し" style="font-size:15px">↷</button>
      <span class="vp-memo-tb-sep"></span>
      ${btn('bold','<b>B</b>')}${btn('italic','<i>I</i>')}${btn('underline','<u>U</u>')}${btn('strikeThrough','<s style="font-size:10px">S</s>')}
      <span class="vp-memo-tb-sep"></span>
      ${sizePicker}
      <span class="vp-memo-tb-sep"></span>
      ${textColorPicker}${hlPicker}
      <span class="vp-memo-tb-sep"></span>
      <button onmousedown="event.preventDefault()" onclick="vpMemoResetColor('${id}')"
        class="vp-memo-tb-btn" title="すべての書式をリセット" style="font-size:10px;color:var(--text3)">✕</button>
      <span class="vp-memo-tb-sep"></span>
      <button onmousedown="event.preventDefault()" onclick="vpMemoClear('${id}')"
        class="vp-memo-tb-btn" title="メモを全て削除"
        style="border-color:#f0a8a8;color:#c02020">🗑</button>
      <span class="vp-memo-tb-sep"></span>
      <button onmousedown="event.preventDefault()" onclick="vpMemoHelp(event)"
        class="vp-memo-tb-btn" title="各ボタンの説明"
        style="font-weight:800;color:var(--accent)">?</button>
    </div>
  </div>`;
}

// ── 解説を大きく（v53.200・mock-ainote.html の B）。CSS のクラスを付けるだけ（要素は動かさない・何も保存しない） ──
let _noteFocusPrevW = null;
function _vpNoteFocus(on) {
  const inner = document.getElementById('vpanelInner');
  if (!inner || inner.classList.contains('vp-note-focus') === !!on) return;
  if (on) _vpBigCancel();
  inner.classList.toggle('vp-note-focus', !!on);
  window.wkVpTabs?.sync(true);
  const left = document.getElementById('vpanel-left-col');
  if (left) {
    if (on) { _noteFocusPrevW = left.style.width; left.style.width = '40%'; }
    else { left.style.width = _noteFocusPrevW || ''; _noteFocusPrevW = null; }
  }
  const id = window.openVPanelId;
  const btn = id && document.getElementById('vp-note-full-' + id);
  if (btn) { btn.textContent = on ? '閉じる' : '⛶'; btn.title = on ? '解説を元の大きさに戻す' : '解説を大きく表示（動画はそのまま）'; }
  if (on) { const w = document.getElementById('vpanel-edit-wrap'); if (w) w.scrollTop = 0; const rc = document.getElementById('vpanel-right-col'); if (rc) rc.scrollTop = 0; }
}
window.vpNoteFocusToggle = function() {
  window.wkVpFoldOpen?.('note');
  const inner = document.getElementById('vpanelInner');
  _vpNoteFocus(!inner?.classList.contains('vp-note-focus'));
};

// メモ書式ツールバー各ボタンのヘルプポップアップ（三点メニュー風）
window.vpMemoHelp = function(e) {
  if (e) e.stopPropagation();
  const existing = document.getElementById('vp-memo-help-menu');
  if (existing) { existing.remove(); return; } // トグル
  const btn = (e && e.currentTarget) || null;

  const items = [
    { ic: '🖼',                                                  label: '画像を入れる',   sub: 'いまの画面を撮る／端末の画像から選ぶ。コピーした画像はメモに直接貼り付けてもOK。メモには小さく入り、タップで拡大' },
    { ic: '<span style="font-size:15px">↶</span>',              label: '元に戻す',       sub: '直前の編集を取り消す' },
    { ic: '<span style="font-size:15px">↷</span>',              label: 'やり直し',       sub: '取り消した編集をやり直す' },
    { ic: '<b>B</b>',                                            label: '太字',          sub: '選択した文字を太字にする' },
    { ic: '<i>I</i>',                                            label: '斜体',          sub: '選択した文字を斜体にする' },
    { ic: '<u>U</u>',                                            label: '下線',          sub: '選択した文字に下線を引く' },
    { ic: '<s>S</s>',                                            label: '取り消し線',     sub: '選択した文字に取り消し線を引く' },
    { ic: '<b>A</b>',                                            label: '文字サイズ',     sub: '文字の大きさを4段階で変える' },
    { ic: '<b style="color:#e53935">T</b>',                      label: '文字色',         sub: '文字の色を変える' },
    { ic: '<b style="background:#fff176;color:#555;padding:0 3px;border-radius:2px">M</b>', label: '蛍光ペン', sub: '文字に蛍光ペン（ハイライト）を引く' },
    { ic: '✕',                                                   label: '書式リセット',   sub: '選択範囲の書式をすべて消す' },
    { ic: '⏱',                                                  label: 'タイムスタンプ', sub: 'ボタンを押したときの時間に移動できるリンクをメモに挿入' },
    { ic: '🗑',                                                  label: 'メモを全て削除', sub: 'このメモの内容をすべて消す（確認あり）' },
  ];

  const menu = document.createElement('div');
  menu.id = 'vp-memo-help-menu';
  menu.className = 'vp-search-menu';
  menu.style.paddingTop = '34px';

  let onOutside;
  const closeMenu = () => {
    menu.remove();
    document.removeEventListener('click', onOutside, true);
    document.removeEventListener('pointerdown', onOutside, true);
  };

  const closeBtn = document.createElement('button');
  closeBtn.className = 'vp-more-close';
  closeBtn.textContent = '閉じる ✕';
  closeBtn.onclick = (ev) => { ev.stopPropagation(); closeMenu(); };
  menu.appendChild(closeBtn);

  const title = document.createElement('div');
  title.style.cssText = 'font-size:11px;font-weight:800;color:var(--text3);letter-spacing:.4px;padding:2px 10px 8px;text-transform:uppercase';
  title.textContent = 'メモ書式ボタンの説明';
  menu.appendChild(title);

  for (const it of items) {
    const row = document.createElement('div');
    row.className = 'vp-smenu-item';
    row.style.cursor = 'default';
    row.innerHTML = `
      <div class="vp-smenu-icon" style="font-size:13px">${it.ic}</div>
      <div class="vp-smenu-texts">
        <div class="vp-smenu-label">${it.label}</div>
        <div class="vp-smenu-sub">${it.sub}</div>
      </div>`;
    menu.appendChild(row);
  }

  if (btn) _positionMenu(menu, btn);
  else { menu.style.position = 'fixed'; menu.style.left = '50%'; menu.style.top = '20%'; menu.style.transform = 'translateX(-50%)'; menu.style.zIndex = '10005'; document.body.appendChild(menu); }

  onOutside = (ev) => { if (!menu.contains(ev.target) && ev.target !== btn) closeMenu(); };
  // タップだと click が出ない/遅れる場面がある（動画のネイティブコントロール上、
  // 指が少し動いたタップなど）。pointerdown はマウス・タッチ・ペン共通で出る。
  setTimeout(() => {
    document.addEventListener('click', onOutside, true);
    document.addEventListener('pointerdown', onOutside, true);
  }, 0);
};

// メモ編集の元に戻す/やり直し（contenteditable のブラウザ標準履歴を利用）
window.vpMemoUndo = function(id) {
  const el = document.getElementById('vp-memo-' + id);
  if (!el || !el.isContentEditable) return;
  el.focus();
  document.execCommand('undo');
  vpSaveMemo(id);
};
window.vpMemoRedo = function(id) {
  const el = document.getElementById('vp-memo-' + id);
  if (!el || !el.isContentEditable) return;
  el.focus();
  document.execCommand('redo');
  vpSaveMemo(id);
};

// メモ本文を全削除（確認あり）。ユーザー明示操作のみ。
window.vpMemoClear = function(id) {
  const el = document.getElementById('vp-memo-' + id);
  if (!el) return;
  const isEmpty = _memoIsDiv(el)
    ? (el.textContent.trim() === '' && !/ts-link/.test(el.innerHTML))
    : (el.value.trim() === '');
  if (isEmpty) return;
  if (!confirm('このメモを全て削除しますか？')) return;
  if (_memoIsDiv(el)) el.innerHTML = '';
  else el.value = '';
  vpSaveMemo(id);
};

window.vpMemoPalToggle = function(id, type) {
  const pop = document.getElementById(`vp-memo-pal-${type}-pop-${id}`);
  if (!pop) return;
  const isOpen = pop.style.display !== 'none';
  document.querySelectorAll('.vp-memo-pal').forEach(el => { el.style.display = 'none'; });
  if (!isOpen) pop.style.display = 'block';
};

window.vpMemoPalClose = function(id, type) {
  const pop = document.getElementById(`vp-memo-pal-${type}-pop-${id}`);
  if (pop) pop.style.display = 'none';
};

window.vpSeek = function(id, secs) { _seekTo(secs); };

// ── 検索VPanel（yt-search.js）等、後からbindできない場所向けのフック ──
window._vpMemoToolbarHTML = (id) => _memoToolbarHTML(id);
// メモHTML（ts-link に onclick をインライン付与。bind不要で動く静的版）
window._vpMemoToHtmlStatic = function(memo) {
  if (!memo) return '';
  const inj = sec => ` onmousedown="event.preventDefault()"`
    + ` onclick="event.preventDefault();this.closest('[contenteditable=&quot;true&quot;]')?.blur();window.vpSeek&&window.vpSeek(null,${sec})"`;
  if (/<(a|b|i|u|br|div|span|strong|em|p)\b[^>]*>/i.test(memo)) {
    // 保存済みリッチHTML: data-sec を持つ ts-link に onclick を補う
    return memo.replace(/<a class="ts-link"([^>]*?)data-sec="(\d+)"([^>]*)>/g,
      (m, a, sec, b) => `<a class="ts-link"${a}data-sec="${sec}"${b}${inj(sec)}>`);
  }
  const esc = s => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const inline = t => esc(t)
    .replace(/\[(\d{1,2}):(\d{2})(?::(\d{2}))?\]/g, (m,a,b,c) => {
      const sec = c!=null ? (+a*3600 + +b*60 + +c) : (+a*60 + +b);
      const lb = c!=null ? `${a}:${b}:${c}` : `${a}:${b}`;
      return `<a class="ts-link" contenteditable="false" data-sec="${sec}"${inj(sec)}>▶ ${lb}</a>`;
    })
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');  // **強調** → 太字
  return _memoLinesToHtml(memo, inline);
};

// 表示中のプレイヤー要素を返す。
// スマホは #vpanel-iframe-container、PCは #vp-panel-yt-player とidが違うため、
// 決め打ちで引くと片方のレイアウトで必ず外れる（字幕の見た目が効かない不具合の原因でもあった）。
// GDrive再生中は実際に使ったコンテナを、それ以外は表示されている方を選ぶ。
function _vpPlayerEl() {
  if (_gdContainer && _gdContainer.isConnected) return _gdContainer;
  for (const id of ['vpanel-iframe-container', 'vp-panel-yt-player']) {
    const el = document.getElementById(id);
    if (!el) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 10 && r.height > 10) return el;
  }
  return null;
}

// 現在のタブ画面をキャプチャ（getDisplayMedia）→ 動画プレイヤー部分を自動クロップ
async function _captureScreenFrame() {
  // キャプチャ前に動画プレイヤーの位置を記録
  const playerEl = _vpPlayerEl();
  const playerRect = playerEl?.getBoundingClientRect();

  // 字幕のCC/⚙ボタンは操作用の飾りなので写り込ませない（字幕そのものは残す）
  const subUi = document.getElementById('vp-sub-ui');
  const subUiDisp = subUi ? subUi.style.display : null;
  if (subUi) subUi.style.display = 'none';

  let stream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 1, displaySurface: 'browser' },
      audio: false,
      selfBrowserSurface: 'include',
      preferCurrentTab: true
    });
  } catch (e) {
    if (subUi) subUi.style.display = subUiDisp || '';   // 共有をキャンセルした時に隠したままにしない
    throw e;
  }
  try {
    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    await new Promise((res, rej) => {
      video.onloadedmetadata = () => video.play().then(res).catch(rej);
      setTimeout(rej, 5000);
    });
    // メタデータが来ても、最初のフレームが届くまで videoWidth は 0 のことがある。
    // 0 のまま撮ると 0×0 のキャンバスになり、toBlob が null を返して
    // 「タイムスタンプだけ入って終わり」に見える。実寸が入るまで待つ。
    for (let i = 0; i < 20 && !(video.videoWidth > 0 && video.videoHeight > 0); i++) {
      await new Promise(r => setTimeout(r, 100));
    }
    await new Promise(r => setTimeout(r, 120));

    const capW = video.videoWidth, capH = video.videoHeight;
    if (!capW || !capH) { console.warn('[snapNow] 画面の映像が 0×0 のまま届かなかった'); return null; }
    const fc = document.createElement('canvas');
    fc.width = capW; fc.height = capH;
    fc.getContext('2d').drawImage(video, 0, 0);

    // キャプチャ解像度とブラウザ座標系のスケール比を算出
    const scaleX = capW / window.innerWidth;
    const scaleY = capH / window.innerHeight;

    // 動画プレイヤー領域をクロップ
    let srcCanvas = fc;
    if (playerRect && playerRect.width > 10 && playerRect.height > 10) {
      const sx = Math.max(0, Math.round(playerRect.left * scaleX));
      const sy = Math.max(0, Math.round(playerRect.top  * scaleY));
      const sw = Math.round(playerRect.width  * scaleX);
      const sh = Math.round(playerRect.height * scaleY);
      // 切り出し範囲が画面からはみ出していたら、クロップせず画面全体を使う
      // （0サイズのキャンバスになると toBlob が null を返して無言で失敗する）
      if (sw > 0 && sh > 0 && sx + sw <= capW + 2 && sy + sh <= capH + 2) {
        const cc = document.createElement('canvas');
        cc.width = sw; cc.height = sh;
        cc.getContext('2d').drawImage(fc, sx, sy, sw, sh, 0, 0, sw, sh);
        srcCanvas = cc;
      } else {
        console.warn('[snapNow] プレイヤーの位置が画面の外。切り出さずに全体を撮る', { sx, sy, sw, sh, capW, capH });
      }
    }

    const fullBlob = await new Promise(r => srcCanvas.toBlob(r, 'image/jpeg', 0.9));
    if (!fullBlob) console.warn('[snapNow] 画像の書き出しに失敗（toBlob が null）', { w: srcCanvas.width, h: srcCanvas.height });

    // サムネ（幅320px以内に縮小）
    const tc = document.createElement('canvas');
    const scale = Math.min(1, 320 / srcCanvas.width);
    tc.width = Math.round(srcCanvas.width * scale);
    tc.height = Math.round(srcCanvas.height * scale);
    tc.getContext('2d').drawImage(srcCanvas, 0, 0, tc.width, tc.height);
    const thumbDataUrl = tc.toDataURL('image/jpeg', 0.75);

    return { fullBlob, thumbDataUrl };
  } finally {
    stream.getTracks().forEach(t => t.stop());
    if (subUi) subUi.style.display = subUiDisp || '';
  }
}

// ── 画像をメモに入れる（🖼）─────────────────────────────────
// 入口を1つにして、中で2つに分ける:
//   1. いまの画面を撮る … 画面キャプチャが要る。スマホには API が無いので押せない
//   2. 端末の画像から選ぶ … どの端末でも使える（スマホはスクショを選ぶ）
// メモに入る画像はインライン（小さいサムネ）だけ。タップでフル画質が開く。
// 大きい画像はスマホで邪魔になるので、大きいブロック表示はやめた（2026-09-20）。

// この端末・この動画で「いまの画面」を撮れるか
function _canShootNow(v) {
  if (v?.pt === 'gdrive' && _gdVideoEl) return true;          // 同一オリジンの<video>から直接
  return !!navigator.mediaDevices?.getDisplayMedia;            // それ以外は画面共有が要る
}

// 選んだ画像ファイル → 保存用（最大1280px）と、メモ用サムネ（最大320px）
async function _imageFileToShot(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => rej(new Error('画像を読み込めませんでした'));
      im.src = url;
    });
    const draw = (maxPx, quality) => {
      const s = Math.min(1, maxPx / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width  = Math.max(1, Math.round(img.naturalWidth  * s));
      c.height = Math.max(1, Math.round(img.naturalHeight * s));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return { canvas: c, quality };
    };
    const full = draw(1280, 0.85);
    const fullBlob = await new Promise(r => full.canvas.toBlob(r, 'image/jpeg', full.quality));
    const thumb = draw(320, 0.7);
    return { fullBlob, thumbDataUrl: thumb.canvas.toDataURL('image/jpeg', thumb.quality) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

// 端末の画像を1枚選ばせる。選ばなければ null。
function _pickImageFile() {
  return new Promise(resolve => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = 'image/*';
    inp.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.appendChild(inp);
    let done = false;
    const fin = (f) => { if (done) return; done = true; try { inp.remove(); } catch(e) {} resolve(f); };
    inp.onchange = () => fin(inp.files && inp.files[0] ? inp.files[0] : null);
    // キャンセルは change が来ないブラウザがあるので、復帰時に一度だけ見る
    window.addEventListener('focus', () => setTimeout(() => fin(null), 1500), { once: true });
    inp.click();
  });
}

// 入口。どちらにするか選ばせる。
window.vpMemoInsertImage = function(id) {
  window.vpMemoEdit?.(id, true);   // 書き込む操作なので編集モードに（v53.273）
  window.wkVpFoldOpen?.('memo');
  const v = (window.videos || []).find(x => x.id === id);
  const canShoot = _canShootNow(v);
  const ov = document.createElement('div');
  ov.id = 'vp-img-ov';
  ov.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:16px';
  const close = () => { try { document.body.removeChild(ov); } catch(e) {} };
  ov.onclick = (e) => { if (e.target === ov) close(); };
  const btnCss = (on) => `display:flex;align-items:center;gap:9px;width:100%;text-align:left;padding:11px 12px;margin-bottom:8px;`
    + `border-radius:9px;font-family:inherit;border:1px solid var(--border);background:var(--surface2);color:var(--text);`
    + (on ? 'cursor:pointer' : 'opacity:.45;cursor:default');
  ov.innerHTML = `<div style="background:var(--surface);color:var(--text);border-radius:12px;padding:16px;max-width:320px;width:100%;box-shadow:var(--shadow-lg)">
      <div style="font-size:14px;font-weight:700;margin-bottom:10px">🖼 画像をメモに入れる</div>
      <button id="vp-img-shot" ${canShoot ? '' : 'disabled'} style="${btnCss(canShoot)}">
        <span style="font-size:16px">📸</span>
        <span><span style="display:block;font-size:12.5px;font-weight:700">いまの画面を撮る</span>
          <span style="display:block;font-size:10.5px;color:var(--text3);margin-top:2px;line-height:1.5">${
            canShoot ? '再生中のフレームをそのまま入れる' : 'この端末では画面を撮れません（スマホは非対応）'}</span></span>
      </button>
      <button id="vp-img-pick" style="${btnCss(true)}">
        <span style="font-size:16px">🖼</span>
        <span><span style="display:block;font-size:12.5px;font-weight:700">端末の画像から選ぶ</span>
          <span style="display:block;font-size:10.5px;color:var(--text3);margin-top:2px;line-height:1.5">スマホで撮ったスクリーンショットもここから</span></span>
      </button>
      <button id="vp-img-cancel" style="width:100%;margin-top:4px;padding:8px;background:none;border:none;color:var(--text3);font-size:12px;font-family:inherit;cursor:pointer">キャンセル</button>
    </div>`;
  document.body.appendChild(ov);
  ov.querySelector('#vp-img-cancel').onclick = close;
  const shotBtn = ov.querySelector('#vp-img-shot');
  if (canShoot) shotBtn.onclick = () => { close(); window.vpMemoSnapNow(id); };   // 押したのと同じ処理を呼ぶ
  ov.querySelector('#vp-img-pick').onclick = () => { close(); _insertLocalImage(id); };
};

// 端末の画像をメモに入れる。再生位置が分かるならタイムスタンプも一緒に付ける。
async function _insertLocalImage(id) {
  const memoEl = document.getElementById('vp-memo-' + id);
  if (!memoEl) { window.toast?.('メモ欄が見つかりませんでした（パネルを開き直してください）'); return; }
  const file = await _pickImageFile();
  if (!file) return;                                   // 選ばなかった
  if (!file.type.startsWith('image/')) { window.toast?.('画像ファイルを選んでください'); return; }
  await _insertImageFilesToMemo(id, [file], {});
}

// 画像ファイルをメモに入れる（🖼 から選んだ時・貼り付け・ドロップの共通）。
// opts.range    … 入れる位置（貼り付けた時のカーソル）。縮小を待つ間に動いても元の位置に入れる
async function _insertImageFilesToMemo(id, files, opts = {}) {
  const memoEl = document.getElementById('vp-memo-' + id);
  if (!memoEl) { window.toast?.('メモ欄が見つかりませんでした（パネルを開き直してください）'); return; }
  if (!window.snapAddBlob) { window.toast?.('スナップショットの保存先が使えません'); return; }
  const btn = document.getElementById('vp-img-btn-' + id);
  const orig = btn ? btn.textContent : '';
  if (btn) { btn.disabled = true; btn.textContent = '⏳'; }
  const at = opts.range || _memoCaretOf(memoEl);   // 縮小・保存を待つ前のカーソルの位置（v53.356）
  try {
    const sec = _getCurrentTime();
    const rows = [];
    for (const file of files) {
      const shot = await _imageFileToShot(file);
      if (!shot.fullBlob) { window.toast?.('画像を読み込めませんでした'); continue; }
      const snapId = await window.snapAddBlob(id, shot.fullBlob, sec ?? null, '');
      rows.push({ snapId, html: _shotRowHtml(snapId, sec, shot.thumbDataUrl) });
    }
    if (!rows.length) return;
    memoEl.focus();
    _memoCaretPut(memoEl, at);
    _shotCaretOut(memoEl);   // 前の画像の行の中には入れない（v53.120）
    _shotInsert(memoEl, rows.map(r => r.html).join(''));
    _bindTsLinks(memoEl);
    vpSaveMemo(id);
    _focusShotCap(memoEl, rows[0].snapId);        // すぐ説明を書けるように、最初の画像のメモ欄へ
    const snapSec = document.getElementById('vp-snap-section-' + id);
    if (snapSec && window.initSnapshotSection) window.initSnapshotSection(id, snapSec);
    window.toast?.('🖼 画像をメモに入れました');
  } catch (e) {
    console.error('[insertImage]', e);
    window.toast?.('⚠️ 画像を入れられませんでした');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = orig || '🖼'; }
  }
}

window.vpMemoSnapNow = async function(id) {
  window.vpMemoEdit?.(id, true);   // 書き込む操作なので編集モードに（v53.273）
  window.wkVpFoldOpen?.('memo');
  // 「押しても何も起きない」と言われたときに、どこで止まったかが分かるようにする。
  // 黙って return する枝を残さない（無言の終了が一番たちが悪い）。
  const _v0 = (window.videos||[]).find(x => x.id === id);
  console.log('[snapNow] 押された', {
    id, 位置: _getCurrentTime(), メモ欄: !!document.getElementById('vp-memo-' + id),
    種別: _v0?.pt, GDrive動画要素: !!_gdVideoEl,
    画面共有API: !!navigator.mediaDevices?.getDisplayMedia, 保存先: !!window.snapAddBlob,
  });
  const sec = _getCurrentTime();
  if (sec == null) { window.toast?.('動画を再生してからスクショしてください'); return; }
  const btn = document.getElementById(`vp-img-btn-${id}`);
  if (btn) { btn.disabled = true; btn.textContent = '⏳'; }
  try {
    const v = _v0;
    const memoEl = document.getElementById('vp-memo-' + id);
    if (!memoEl) { window.toast?.('メモ欄が見つかりませんでした（パネルを開き直してください）'); return; }
    const label = _fmtSec(sec);
    const tsHtml = _tsLinkHtml(sec, label);
    const at = _memoCaretOf(memoEl);   // 撮る前（画面共有の選択の前）のカーソルの位置（v53.356）

    // GDriveは直接キャプチャ、それ以外はgetDisplayMedia（画面キャプチャ）
    let cap = null;
    if (_gdVideoEl && v?.pt === 'gdrive') {
      cap = await _captureGdFrame(sec);
    } else if (navigator.mediaDevices?.getDisplayMedia) {
      window.toast?.('「このタブ」または「このウィンドウ」を選択してください');
      cap = await _captureScreenFrame();
    } else {
      console.warn('[snapNow] この端末には画面共有API（getDisplayMedia）がない');
    }

    if (cap?.fullBlob && window.snapAddBlob) {
      const snapId = await window.snapAddBlob(id, cap.fullBlob, sec, '');
      memoEl.focus();
      _memoCaretPut(memoEl, at);
      _shotCaretOut(memoEl);   // 前の画像の行の中には入れない（v53.120）
      _shotInsert(memoEl, _shotRowHtml(snapId, sec, cap.thumbDataUrl));
      _bindTsLinks(memoEl);
      vpSaveMemo(id);
      _focusShotCap(memoEl, snapId);
      const snapSec = document.getElementById('vp-snap-section-' + id);
      if (snapSec && window.initSnapshotSection) window.initSnapshotSection(id, snapSec);
      window.toast?.('📸 スクショをメモに追加しました');
    } else {
      // キャプチャ不可（モバイル等）→ タイムスタンプのみ
      memoEl.focus();
      _memoCaretPut(memoEl, at);
      _shotCaretOut(memoEl);
      document.execCommand('insertHTML', false, `<span>${tsHtml}&nbsp;</span>`);
      _bindTsLinks(memoEl);
      vpSaveMemo(id);
      _blurMemo(memoEl);
      window.toast?.(!navigator.mediaDevices?.getDisplayMedia
        ? '📍 タイムスタンプを挿入しました（この端末は画面キャプチャに対応していません）'
        : !window.snapAddBlob
        ? '📍 タイムスタンプを挿入しました（スナップショットの保存先が使えません）'
        : '📍 タイムスタンプを挿入しました（画面を撮れませんでした。コンソールの [snapNow] を見てください）', 7000);
    }
  } catch(e) {
    if (e.name === 'NotAllowedError') {
      window.toast?.('キャンセルしました');
    } else {
      console.error('[vpMemoSnapNow]', e);
      window.toast?.('⚠️ キャプチャに失敗しました');
    }
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = '🖼'; }
  }
};

window.vpMemoFmt = function(id, cmd) {
  const el = document.getElementById('vp-memo-' + id);
  if (!el) return;
  el.focus();
  try { document.execCommand(cmd, false, null); } catch(e) {}
  vpSaveMemo(id);
};

window.vpMemoColor = function(id, type, color) {
  const el = document.getElementById('vp-memo-' + id);
  if (!el) return;
  el.focus();
  try {
    document.execCommand(type === 'hilite' ? 'hiliteColor' : 'foreColor', false, color);
  } catch(e) {}
  vpSaveMemo(id);
};

window.vpMemoResetColor = function(id) {
  const el = document.getElementById('vp-memo-' + id);
  if (!el) return;
  el.focus();
  try {
    document.execCommand('foreColor', false, 'inherit');
    document.execCommand('hiliteColor', false, 'transparent');
    document.execCommand('removeFormat', false, null);
  } catch(e) {}
  vpSaveMemo(id);
};

window.vpMemoSize = function(id, size) {
  const el = document.getElementById('vp-memo-' + id);
  if (!el) return;
  el.focus();
  try { document.execCommand('fontSize', false, String(size)); } catch(e) {}
  vpSaveMemo(id);
};

window.vpMemoInsertTs = function(id) {
  window.wkVpFoldOpen?.('memo');
  window.vpMemoEdit(id, true);   // 書き込む操作なので編集モードに（v53.273）
  const sec = _getCurrentTime();
  if (sec == null) { window.toast?.('動画を再生してから挿入してください'); return; }
  const el = document.getElementById('vp-memo-' + id);
  if (!el) return;
  el.focus();
  const link = document.createElement('a');
  link.className = 'ts-link';
  link.dataset.sec = sec;
  link.contentEditable = 'false';
  link.textContent = `▶ ${_fmtSec(sec)}`;
  link.onclick = (e) => { e.preventDefault(); _seekTo(sec); };
  const sel = window.getSelection();
  if (sel && sel.rangeCount && el.contains(sel.anchorNode)) {
    const range = sel.getRangeAt(0);
    range.deleteContents();
    const sp1 = document.createTextNode(' ');
    range.insertNode(sp1); range.setStartAfter(sp1);
    range.insertNode(link); range.setStartAfter(link);
    const sp2 = document.createTextNode(' ');
    range.insertNode(sp2); range.setStartAfter(sp2);
    range.collapse(true);
    sel.removeAllRanges(); sel.addRange(range);
  } else {
    el.appendChild(document.createTextNode(' '));
    el.appendChild(link);
    el.appendChild(document.createTextNode(' '));
  }
  vpSaveMemo(id);
  _blurMemo(el);
};

// メモにループのリンクを入れる（v53.340・オーナー「ループのリンクを入れる機能を作って」）。
// 押した時点のカーソルの位置を覚え、ループを作るのと同じカード（wkDrillCardFor）で区間を決める。保存でその位置にリンクを入れる。
// 書くのはメモ（v.memo）だけ。ループ（Picks）には書かない。やめたら何も変えない。
// 解説ノート（div.op-note）の中なら、ほかのループのリンクと同じ形（op-chip）にし、手で直した印 data-op-ed を付ける
// （開いたときのまとめ直しで区間を書き換えない・⋯ で直す／ループに追加 が効く）
window.vpMemoInsertLoop = function (id) {
  window.wkVpFoldOpen?.('memo');
  window.vpMemoEdit(id, true);
  const el = document.getElementById('vp-memo-' + id);
  if (!el) return;
  if (typeof window.wkDrillCardFor !== 'function') { window.toast?.('ループのカードを開けませんでした'); return; }
  const sel = window.getSelection();
  const at = (sel && sel.rangeCount && el.contains(sel.anchorNode)) ? sel.getRangeAt(0).cloneRange() : null;
  const now = _getCurrentTime();
  const a = Math.max(0, Math.round(Number(now) || 0));
  window.wkDrillCardFor({
    vid: id, title: '', a, b: a + 15, head: 'メモにループのリンクを入れる',
    onSave: r => {
      if (!(r.b > r.a)) return;
      const cur = document.getElementById('vp-memo-' + id);
      if (!cur) { window.toast?.('メモが開いていないので入れませんでした', 6000); return; }
      window.vpMemoEdit(id, true);
      const nm = /^\d+:\d{2}(?::\d{2})?〜$/.test(r.title) ? '' : String(r.title || '').trim();
      let rg = at && at.startContainer && at.startContainer.isConnected && cur.contains(at.startContainer) ? at : null;
      const inNote = rg && (rg.startContainer.nodeType === 1 ? rg.startContainer : rg.startContainer.parentElement)?.closest?.('.op-note');
      const link = document.createElement('a');
      link.className = inNote ? 'ts-link ts-loop op-chip' : 'ts-link ts-loop';
      link.contentEditable = 'false';
      link.setAttribute('data-sec', String(Math.round(r.a)));
      link.setAttribute('data-end', String(Math.round(r.b)));
      const span = _fmtSec(Math.round(r.a)) + '–' + _fmtSec(Math.round(r.b));
      if (inNote) {
        link.setAttribute('data-op-ed', '1');
        const bEl = document.createElement('b'); bEl.textContent = span; link.appendChild(bEl);
        if (nm) { link.appendChild(document.createTextNode(' ')); const sp = document.createElement('span'); sp.textContent = nm; link.appendChild(sp); }
      } else {
        link.textContent = '↻ ' + span + (nm ? ' ' + nm : '');
      }
      if (rg) {
        rg.deleteContents();
        const s1 = document.createTextNode(' '); rg.insertNode(s1); rg.setStartAfter(s1);
        rg.insertNode(link); rg.setStartAfter(link);
        const s2 = document.createTextNode(' '); rg.insertNode(s2);
      } else {
        cur.appendChild(document.createTextNode(' ')); cur.appendChild(link); cur.appendChild(document.createTextNode(' '));
        window.toast?.('カーソルの位置が分からなかったので、メモの最後に入れました', 5000);
      }
      _bindTsLinks(cur);
      vpSaveMemo(id);
      _blurMemo(cur);
      window.toast?.('✔ ループのリンクを入れました', 3000);
    },
  });
};

// GDrive動画から指定秒のフレームを撮影しスナップショット登録。shotMap{sec:{snapId,thumbDataUrl}}を返す。
// 要約・分岐で共通利用（同じ撮影ロジックを2箇所に持たないため一本化）。btnがあれば進捗表示。
// 一括処理ではVPanelが開いていないため _gdVideoEl が無い。
// 撮影用に同じ /api/drive プロキシから隠しの <video> を作って渡す。
// （同一オリジン配信なので canvas が汚染されず、そのままキャプチャできる）
async function _makeOffscreenGdVideo(fileId, token) {
  const v = document.createElement('video');
  v.src = `/api/drive?fileId=${encodeURIComponent(fileId)}&token=${encodeURIComponent(token)}`;
  v.muted = true;
  v.preload = 'auto';
  v.setAttribute('playsinline', '');
  // 一部ブラウザはDOMに無い要素をデコードしないため、見えない形で入れておく
  v.style.cssText = 'position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
  document.body.appendChild(v);
  const ok = await new Promise(resolve => {
    let done = false;
    const fin = (val) => { if (done) return; done = true; resolve(val); };
    v.addEventListener('loadedmetadata', () => fin(true), { once: true });
    v.addEventListener('error', () => fin(false), { once: true });
    setTimeout(() => fin(false), 20000);   // 読み込めない動画で止まらないための保険
  });
  if (!ok || !v.videoWidth) { try { v.remove(); } catch(e) {} return null; }
  return v;
}

export function autoSaveVp(id) {
  window.debounceSave?.();
  const ind = document.getElementById('vp-autosave-' + id);
  if (ind) {
    ind.style.opacity = '1';
    clearTimeout(ind._t);
    ind._t = setTimeout(() => { ind.style.opacity = '0'; }, 1200);
  }
}

export function vpSave(id) {
  const v = (window.videos||[]).find(v => v.id===id); if (!v) return;
  const el = document.getElementById('vp-memo-' + id);
  if (el) {
    if (_memoIsDiv(el)) {
      const html = el.innerHTML.trim();
      v.memo = (el.textContent.trim() === '' && !/ts-link/.test(html)) ? '' : html;
    } else {
      v.memo = el.value.trim();
    }
  }
  window.AF?.();
  window.debounceSave?.();
}

// ── PC Side Panel ──
let panelId = null;
let _panelDragging = false;
let _panelStartX = 0;
let _panelStartW = 0;

export function _openPanel(id, emb, ext, plat) {
  document.removeEventListener('click', _closePanelOutside);

  panelId = id;
  const v = (window.videos||[]).find(v => v.id===id); if (!v) return;
  let panel = document.getElementById('vp-panel');
  if (!panel) {
    panel = document.createElement('div');
    panel.id = 'vp-panel';
    panel.className = 'vp-panel';
    document.body.appendChild(panel);
  }

  const autoplayEl = document.getElementById('setting-autoplay');
  const autoplay = autoplayEl ? autoplayEl.checked : true;

  // 前の動画の字幕（オーバーレイと描画ループ）を必ず落としてから作り直す。
  // 残したままだと、次の動画の上に前の字幕を描き続ける。
  _ytSubDetach();

  // まずは動画領域とヘッダーだけ最小構築 → プレイヤー起動を最優先
  panel.innerHTML = `
    <div class="vp-panel-resizer" id="vpResizer"></div>
    <div class="vp-panel-video">
      <div id="vp-panel-yt-player"></div>
    </div>
    <div id="vp-panel-skip-${id}"></div>
    <div id="vp-panel-ab-${id}"></div>
    <div class="vp-panel-header">
      <div class="vp-panel-title">${v.title}</div>
      <div class="vp-panel-close" onclick="closePanel()">✕</div>
    </div>
    <div class="vp-panel-body" id="vp-panel-body-${id}"></div>
  `;

  // パネル表示 → コンテナが正しい 16:9 サイズを得る
  panel.classList.add('show');
  const ma = document.querySelector('.main-area');
  if (ma) { ma.classList.add('panel-open'); ma.style.marginRight = panel.offsetWidth + 'px'; }
  if (window.openPlayer) _closePlayer(window.openPlayer);
  window.openPlayer = id;

  // YT.Player 初期化（PC用）: この時点で placeholder div は CSS で 16:9 サイズ確定済
  if (plat === 'yt') {
    const ytId = _extractYtId(emb);
    if (ytId) {
      _initYTPlayer('vp-panel-yt-player', ytId, autoplay, () => {});
      _ytSubAttach(ytId);   // 字幕があれば重ねる
    }
  } else if (plat === 'x') {
    const host = document.getElementById('vp-panel-yt-player');
    if (host) host.outerHTML = `<iframe src="${emb}" allowfullscreen allow="autoplay;encrypted-media" style="background:#fff"></iframe>`;
  } else if (plat === 'gd') {
    const fileIdMatch = emb.match(/\/d\/([^/]+)\//);
    const fileId = fileIdMatch ? fileIdMatch[1] : '';
    const playerDiv = document.getElementById('vp-panel-yt-player');
    if (playerDiv && fileId) _playGDriveVideo(playerDiv, fileId);
  } else {
    // Vimeo
    const src = autoplay ? (emb.includes('?') ? emb + '&autoplay=1' : emb + '?autoplay=1') : emb;
    const playerDiv = document.getElementById('vp-panel-yt-player');
    if (playerDiv) playerDiv.innerHTML = `<iframe src="${src}" allowfullscreen allow="autoplay;encrypted-media"></iframe>`;
  }

  _initPanelResizer(panel);
  panel.onclick = function(e) { e.stopPropagation(); };
  setTimeout(function() { document.addEventListener('click', _closePanelOutside); }, 0);

  // 周辺 UI (skip/AB/チャプター/ブックマーク/メモ/snapshot/drawer) は遅延構築
  // → プレイヤー iframe のネットワーク取得とレンダリングを邪魔しない
  setTimeout(() => {
    if (panelId !== id) return; // 切り替わっていたらスキップ
    const skip = document.getElementById('vp-panel-skip-' + id);
    if (skip) skip.outerHTML = _skipBtnsHTML().replace('class="vp-skip-row"', 'class="vp-skip-row" style="display:flex;gap:5px;flex-wrap:wrap;padding:6px 12px;border-bottom:1px solid var(--border)"');
    const ab = document.getElementById('vp-panel-ab-' + id);
    if (ab) ab.outerHTML = _abBarHTML();
    const body = document.getElementById('vp-panel-body-' + id);
    if (!body) return;
    body.innerHTML = `
      ${_bookmarkSectionHTML(id)}
      <div class="vp-row" style="margin-top:8px;padding:0 2px">
        <div class="vp-memo-stickyhead">
          <span class="vp-lbl">Memo<button id="vp-ts-btn-${id}" onclick="vpMemoInsertTs('${id}')" title="いまの再生位置をメモに入れる" style="margin-left:8px;font-size:12px;padding:2px 9px;border-radius:6px;border:1px solid #a8c0f0;background:transparent;color:#2050c0;font-weight:700;cursor:pointer;vertical-align:middle">⏱</button><button id="vp-loop-btn-${id}" onclick="vpMemoInsertLoop('${id}')" title="区間をくり返すループのリンクをメモに入れる" style="margin-left:6px;font-size:12px;padding:2px 9px;border-radius:6px;border:1px solid #8fd0a8;background:transparent;color:#1d8a4f;font-weight:700;cursor:pointer;vertical-align:middle">↻</button><button id="vp-img-btn-${id}" onclick="vpMemoInsertImage('${id}')" title="画像をメモに入れる" style="margin-left:6px;font-size:12px;padding:2px 9px;border-radius:6px;border:1px solid var(--border);background:transparent;color:var(--text2);cursor:pointer;vertical-align:middle">🖼</button>${_memoFzBtns()}${_memoEditBtn(id)}</span>
          ${_memoToolbarHTML(id)}
        </div>
        <div class="vp-memo" id="vp-memo-${id}" contenteditable="${_memoEditId === id}"
          onblur="vpSaveMemo('${id}')"
          oninput="clearTimeout(this._t);this._t=setTimeout(()=>vpSaveMemo('${id}'),800)"></div>
      </div>
      <div id="vp-snap-section-${id}"></div>
      ${buildDrawerHTML(id)}
    `;
    _initMemoEditor(id, v?.memo||'');
    if (window.initSnapshotSection) {
      window.initSnapshotSection(id, document.getElementById('vp-snap-section-' + id));
    }
  }, 0);
}

function _initPanelResizer(panel) {
  const resizer = document.getElementById('vpResizer');
  if (!resizer) return;

  function startDrag(x) {
    _panelDragging = true;
    _panelStartX = x;
    _panelStartW = panel.offsetWidth;
    document.body.style.userSelect = 'none';
    resizer.style.background = 'var(--accent)';
  }
  function doDrag(x) {
    if (!_panelDragging) return;
    const MIN_W = 280, MAX_W = Math.floor(window.innerWidth * 0.6);
    const newW = Math.max(MIN_W, Math.min(MAX_W, _panelStartW - (x - _panelStartX)));
    panel.style.width = newW + 'px';
    const ma = document.querySelector('.main-area');
    if (ma && ma.classList.contains('panel-open')) ma.style.marginRight = newW + 'px';
  }
  function endDrag() {
    if (!_panelDragging) return;
    _panelDragging = false;
    document.body.style.userSelect = '';
    resizer.style.background = '';
    document.removeEventListener('click', _closePanelOutside);
    setTimeout(function() { document.addEventListener('click', _closePanelOutside); }, 200);
  }

  resizer.addEventListener('mousedown', function(e) { e.stopPropagation(); e.preventDefault(); startDrag(e.clientX); });
  document.addEventListener('mousemove', function(e) { doDrag(e.clientX); });
  document.addEventListener('mouseup', endDrag);
  resizer.addEventListener('touchstart', function(e) { e.stopPropagation(); e.preventDefault(); startDrag(e.touches[0].clientX); }, {passive: false});
  document.addEventListener('touchmove', function(e) { if (_panelDragging) { e.preventDefault(); doDrag(e.touches[0].clientX); } }, {passive: false});
  document.addEventListener('touchend', endDrag);
}

export function _closePanelOutside() {
  document.removeEventListener('click', _closePanelOutside);
  closePanel();
}

export function closePanel() {
  document.removeEventListener('click', _closePanelOutside);
  try {
    _ytSubDetach();
    // YTプレイヤーを停止
    if (_ytPlayer && _ytPlayerReady) {
      try { _ytPlayer.stopVideo(); } catch(e) {}
    }
    if (window.cleanupSnapshots) { try { window.cleanupSnapshots(); } catch(e) {} }
    const panel = document.getElementById('vp-panel');
    if (panel) { panel.classList.remove('show'); }
    const ma2 = document.querySelector('.main-area');
    if (ma2) { ma2.classList.remove('panel-open'); ma2.style.marginRight = ''; }
    window.openPlayer = null;
    panelId = null;
  } catch(e) { console.warn('closePanel error:', e); }
}

// ── アーカイブ ──
export function vpArchive(id) {
  const v = (window.videos||[]).find(v => v.id===id); if (!v) return;
  v.archived = true;
  window.debounceSave?.();
  window.closeVPanel?.();
  window.AF?.();
  window.toastUndo?.('📦 アーカイブしました', () => { v.archived = false; window.AF?.(); window.debounceSave?.(); });
}
window.vpArchive = vpArchive;

// ── タグリセット（属性選択ポップアップ） ──
// タグリセット: 1本ぶん。グループの並び・確かめ・取り消しは js/tag-ops.js（まとめて編集と共通。段階4）。
// 1本だけなので、バックアップの保存は既定でオフ（取り消しで戻せる）
export function vpTagReset(id) {
  if (!window.wkTagOps) { window.toast?.('タグリセットを読み込めませんでした'); return; }
  window.wkTagOps.openReset([id]);
}
window.vpTagReset = vpTagReset;

// ── キーボードショートカット（VPanel表示中のみ） ──
document.addEventListener('keydown', (e) => {
  // VPanelが開いていなければ無視
  if (!window.openVPanelId) return;
  // input/textarea/select にフォーカス中は無視
  const tag = (document.activeElement?.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
  // contenteditable要素にフォーカス中も無視
  if (document.activeElement?.isContentEditable) return;

  const key = e.key;

  if (key === 'Escape') {
    e.preventDefault();
    closeVPanel();
    return;
  }

  // f（お気に入り）のキーは v52.876 で廃止（お気に入りは普通のタグになった）

  if (key === 'j' || key === 'k') {
    e.preventDefault();
    const list = _vpOrderList();
    if (!list || !list.length) return;
    const curId = window.openVPanelId;
    const idx = list.findIndex(v => v.id === curId);
    if (idx === -1) return;
    const nextIdx = key === 'j' ? idx + 1 : idx - 1;
    if (nextIdx < 0 || nextIdx >= list.length) return;
    openVPanel(list[nextIdx].id);
    return;
  }
});


export function initVpanelState() {
  Object.defineProperty(window, 'openVPanelId', {
    get: () => _openVPanelId,
    set: v  => { _openVPanelId = v; },
    configurable: true
  });
}
let _openVPanelId = null;

// ── Search VP 統合: プライベート関数を window に公開 ──
window._vpLoopSectionHTML      = () => _loopSectionHTML();
window._vpBookmarkSectionHTML  = (id) => _bookmarkSectionHTML(id);

// ── ドリル（js/drills.js）が使う窓口（v52.989） ──
// 再生位置を読む・飛ぶ・速度・反転だけ。動画のデータには触らない。
window._vpDrillKit = {
  now() {   // 秒（小数あり）。取れなければ null
    if (window._srVpOpen) return null;
    try {
      if (_gdVideoEl) return _gdIntendedTime !== null ? _gdIntendedTime : (isNaN(_gdVideoEl.currentTime) ? null : _gdVideoEl.currentTime);
      if (_vmPlayer) return _vmCurTime;
      if (_ytPlayer && _ytPlayerReady) { const t = _ytPlayer.getCurrentTime(); return isFinite(t) ? t : null; }
    } catch(e) {}
    return null;
  },
  seek: (sec) => _seekTo(sec),
  duration: (id) => _getDurationSec(id),
  // 再生を止める（v53.178・Picks の連続再生が最後まで行ったとき。前は Drive の <video> しか止めておらず、YouTube はそのまま流れ続けた）
  repeat: () => _vpRepeat,   // 'off' | 'list' | 'one'（⚙ のリピート。Picks の区間の流し方が読む・v53.179）
  cycleRepeat: () => vpCycleRepeat(),
  // 再生を始める（v53.260・解説ノートの区間の札を押したら、頭を出すだけでなく流す）
  play() { try { if (_gdVideoEl) { const p = _gdVideoEl.play(); p?.catch?.(() => {}); } else if (_vmPlayer) _vmPlayer.play?.(); else if (_ytPlayer && _ytPlayerReady) _ytPlayer.playVideo(); } catch (e) {} },
  pause() { try { if (_gdVideoEl) _gdVideoEl.pause(); else if (_vmPlayer) _vmPlayer.pause?.(); else if (_ytPlayer && _ytPlayerReady) _ytPlayer.pauseVideo(); } catch (e) {} },
  // 保存したループ（ドリル）を動画パネルでくり返す（v53.115）。ループ再生のバー（_ab）と同じ仕組み・同じ止め方（バーの ✕）。
  // 反転・速度は変えない（区間だけ）。動画のデータには書かない
  loop(a, b) {
    if (!(b > a)) return;
    _ab.a = a; _ab.b = b; _ab.loop = true; _ab.setMode = null;
    clearInterval(_ab.timer);
    _seekTo(a);
    _ab.hold = false;
    _ab.timer = setInterval(_abTick, 200);
    _abRefresh();
  },
  loopStop() { if (!_ab.loop) return; _ab.loop = false; clearInterval(_ab.timer); _ab.timer = null; _abRefresh(); },
  loopState: () => ({ on: !!_ab.loop, a: _ab.a, b: _ab.b }),
  getRate: () => _vpGetRate(),
  setRate: (r) => window.vpSetRate(r),
  mirrored: () => !!window._vpMirrored,
  setMirror(on) { if (!!window._vpMirrored !== !!on) window.vpToggleMirror(); },
  fmt: (s) => _formatTime(Math.floor(Math.max(0, s))),
  // 動画1本の字幕（v52.995・オーナー「ドリル動画に字幕がでてこない」）。読むだけ・どこにも書かない。
  // 動画パネルと同じ所から同じ形で読む: YouTube はこのアプリが作った字幕（_ytSubFetch）、Drive は動画と同じ名前の字幕ファイル。
  // 整形（折り返し・最短/最長・ずれの補正）も動画パネルと同じ _reflowVtt を通す。選ぶ言語も動画パネルの選び方を優先する。
  // 返すのは {tracks:[{label, cues:[{start,end,text}]}], pick, opts}。字幕が無い・読めないときは tracks が空（理由は why）。
  async subCues(v) {
    // v52.996: 字幕が2つ以上あれば全部返す（tracks）。pick は動画パネルで選んでいる字幕の番号（無ければ 0）
    if (!v) return null;
    const o = subOpts();
    const yt = _vYtId(v);
    if (yt) {
      const list = _ytSubList(await _ytSubFetch(yt));
      if (!list.length) return { tracks: [], why: 'none' };
      const pref = _ytSubPref();
      const off = _subOffsetGet(yt);
      const tracks = list.map(t => ({ label: t.label, cues: _parseVtt(_reflowVtt(_srtToVtt(t.srt), o, off)) }));
      const pi = pref.startsWith('gen:') ? list.findIndex(x => 'gen:' + x.lang === pref) : -1;
      return { tracks, pick: Math.max(0, pi), opts: o };
    }
    if (v.pt === 'gdrive') {
      const fileId = String(v.id || '').replace(/^gd-/, '');
      const token = window.getDriveTokenIfAvailable?.();
      if (!fileId || !token) return { tracks: [], why: 'auth' };
      const cands = await _gdFindSubtitleFiles(fileId, token);
      if (!cands.length) return { tracks: [], why: 'none' };
      const off = _subOffsetGet(fileId);
      const loaded = await Promise.all(cands.map(async c => {
        try {
          const res = await fetch(`/api/drive?fileId=${encodeURIComponent(c.id)}&token=${encodeURIComponent(token)}`);
          if (!res.ok) return null;
          const vtt = _srtToVtt(_gdSubDecode(await res.arrayBuffer()));
          _gdSubRefineLabel(c, vtt);
          return { label: c.label, cues: _parseVtt(_reflowVtt(vtt, o, off)) };
        } catch (e) { return null; }
      }));
      const tracks = loaded.filter(Boolean);
      if (!tracks.length) return { tracks: [], why: 'fetch' };
      const pi = tracks.findIndex(t => t.label === _gdSubPref());
      return { tracks, pick: Math.max(0, pi), opts: o };
    }
    return { tracks: [], why: 'none' };
  },
};

// ── AI ボタン（js/vp-ai.js・v53.024）が使う読み出し口 ──
// 読むだけ。字幕の有無は、自動チャプターの「字幕から検出」・字幕生成の上書きの判定と同じ探し方
// （Drive＝同じフォルダの字幕ファイル、YouTube＝このアプリが作った字幕）で見る。
// 返り値 { ok:true, labels:[…] } / { ok:false, why:'login'|'drive'|'error'|'none' }。
// 「確かめられなかった」を「字幕なし」と言わない（v52.988 の教訓）。
window._vpAiKit = {
  async subsOf(id) {
    const v = (window.videos || []).find(x => x.id === id);
    if (!v) return { ok: false, why: 'none' };
    if (!window._firebaseCurrentUser?.()) return { ok: false, why: 'login' };
    try {
      if (v.pt === 'gdrive') {
        const token = window.getDriveTokenIfAvailable?.();
        if (!token) return { ok: false, why: 'drive' };
        const fileId = (v.id || '').replace(/^gd-/, '');
        const found = await _gdFindSubtitleFiles(fileId, token).catch(() => []);
        if (!_gdSubLookup.has(fileId)) return { ok: false, why: 'error' };
        return { ok: true, labels: [...new Set(found.map(f => f.label || f.name))] };
      }
      const ytId = _vYtId(v);
      if (!ytId) return { ok: false, why: 'none' };
      const doc = await _ytSubFetch(ytId, true);
      if (!_ytSubDocs.has(ytId)) return { ok: false, why: 'error' };
      return { ok: true, labels: _ytSubList(doc).map(t => t.label) };
    } catch (e) { return { ok: false, why: 'error' }; }
  },
  // 自動チャプターの作業（同時に1つ）。{ id, phase:'ask'|'run'|'ready', start } か null
  chapJob: () => (_chapJob && !_chapJob.cancelled) ? { id: _chapJob.id, phase: _chapJob.phase, start: _chapJob.start } : null,
  // YouTube のチャプター（開いた時点で調べたもの）。配列・null（調べられない）・undefined（まだ）
  ytChaps(id) { const v = (window.videos || []).find(x => x.id === id); const yt = _vYtId(v); return yt ? _ytChapCache.get(yt) : null; },
  isOwner: () => window._firebaseCurrentUser?.()?.email === 'okujournal@gmail.com',
};

// ── メモの要約の表示（js/vp-memo-sum-ui.js）が使う読み出し口 ──
// 読むだけ（再生位置・時刻の書き方）。AI がメモに書き足す口（appendMemo・insertMemoAfter）と要約の窓（vp-sum-range.js）は
// v53.199 で無くした（オーナー決定「今後 AI にはメモには一切触らせない」「要約っていう概念はなくなります」）。
// すでにメモに入っている要約は消さない（開閉・再生中の印は今までどおり）。
// ── 解説ノート（js/vp-ainote.js）が使う読み出し口。読むだけ・再生位置を動かすだけ ──
// 解説ノートの場面写真（v53.228）: Drive の動画から指定秒のコマを canvas で取る。見えない <video> は今までの撮影と同じ /api/drive（_makeOffscreenGdVideo）
async function _noteGrab(video, sec, maxSide) {
  if (!video) return null;
  if (sec != null) {
    if (!video._wkKicked) { video._wkKicked = true; try { await video.play(); video.pause(); } catch (e) {} }   // 一度デコードさせる（見えない <video> は seek だけでは黒いことがある）
    await new Promise(resolve => {
      let done = false;
      const fin = () => { if (done) return; done = true; video.removeEventListener('seeked', fin); resolve(); };
      video.addEventListener('seeked', fin);
      try { video.currentTime = sec; } catch (e) { fin(); }
      setTimeout(fin, 4000);
    });
    await _waitForPresentedFrame(video);
  }
  const w = video.videoWidth, h = video.videoHeight; if (!w || !h) return null;
  try {
    const s = Math.min(1, (maxSide || 512) / Math.max(w, h));
    const c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s);
    c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
    return c;
  } catch (e) { console.warn('[noteGrab]', e); return null; }
}
window._vpNoteKit = {
  transcript: (v, gdToken) => _subTranscriptOf(v, gdToken),
  seek: sec => _seekTo(sec), nowSec: () => _getCurrentTime(), fmtSec: s => _fmtSec(s),
  isYt: v => !!_vYtId(v),
  gdVideo: (v, token) => _makeOffscreenGdVideo(String(v.id || '').replace(/^gd-/, ''), token),
  grab: (video, sec, maxSide) => _noteGrab(video, sec, maxSide),
  // 動画パネルで再生中のコマ（その動画を開いているときだけ）。{ canvas, t }
  liveGrab: async (v, maxSide) => {
    const fid = String(v?.id || '').replace(/^gd-/, '');
    if (!_gdVideoEl || _gdFileId !== fid) return null;
    const t = Number(_gdVideoEl.currentTime); const canvas = await _noteGrab(_gdVideoEl, null, maxSide);
    return canvas ? { canvas, t } : null;
  },
};
// ── 解説ノート（Opus）へ送る（v53.265・オーナーだけ・オーナー決定 2026-12-12「Opus の解説ノートは自分専用。API は使わずアーティファクトで作る。探し方は WAZA のライブラリから」）──
// 動画パネルで開いている動画の字幕・ブックマーク・仕切りを1つの JSON にして、オーナーの Google ドライブの
// マイドライブ直下の決まった1ファイル（OPUS_NOTE_FILE）に上書きし、解説ノート（Opus）のページを開く。
// ページは Google Drive のコネクタでこのファイルを読み、範囲を選んで Opus（Claude のプランの中・API ではない）で解説ノートを作る。
// 【データ】書くのはこの1ファイルだけ。動画・メモ・ブックマーク・Firestore・localStorage には何も書かない（読むだけ）。
//   Drive の認証が無いときは、同じ JSON をクリップボードにコピーしてページを開く（ページの「貼り付ける」に貼る）。
const OPUS_NOTE_FILE = 'WAZA_解説ノート依頼.json';
const OPUS_NOTE_URL = 'https://claude.ai/artifact/6jSFUC6KuyAA9QF8A4bFUg';
// 置き場所はマイドライブ直下のフォルダ「WAZA_解説ノート」（v53.315・2026-12-18 オーナー「解説メモの保存場所、ここじゃこまる」）。
// 前はマイドライブ直下に依頼・結果のファイルが並んでいた。フォルダが無ければ作る（2つあれば先に作った方）。
// 前の場所（直下）にある WAZA_解説ノート… のファイルは、見つけたらフォルダへ移す（移すだけ・中身と名前は変えない・消さない）。
// ページ（アーティファクト）は依頼のファイルを名前でドライブ全体から探すので、フォルダに入っていても読める。
// ページがまだ直下に書いた結果も、取り込みは名前でドライブ全体から探すので入る。その後の片付け（_opusTidy）でフォルダへ移る。
const OPUS_DIR = 'WAZA_解説ノート';
let _opusDirId = '';
async function _opusDirOf(token) {
  if (_opusDirId) return _opusDirId;
  const H = { Authorization: `Bearer ${token}` };
  const q = encodeURIComponent(`name='${OPUS_DIR}' and mimeType='application/vnd.google-apps.folder' and 'root' in parents and trashed=false`);
  const res = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,createdTime)&orderBy=createdTime&pageSize=10`, { headers: H });
  if (!res.ok) throw new Error(`Drive を読めませんでした (${res.status})`);
  const f = ((await res.json()).files || [])[0];
  if (f && f.id) return (_opusDirId = f.id);
  const c = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, H),
    body: JSON.stringify({ name: OPUS_DIR, mimeType: 'application/vnd.google-apps.folder', parents: ['root'] }) });
  if (!c.ok) throw new Error(`フォルダ「${OPUS_DIR}」を作れませんでした (${c.status})`);
  return (_opusDirId = (await c.json()).id || '');
}
async function _opusMoveIn(token, fid, dir) {
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fid)}?addParents=${encodeURIComponent(dir)}&removeParents=root&fields=id`,
    { method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: '{}' });
  return r.ok;
}
async function _opusNoteFileId(token, name) {
  const H = { Authorization: `Bearer ${token}` }, nm = (name || OPUS_NOTE_FILE).replace(/'/g, "\\'");
  const dir = await _opusDirOf(token);
  const find = async parent => {
    const q = encodeURIComponent(`name='${nm}' and '${parent}' in parents and trashed=false`);
    const res = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&pageSize=1`, { headers: H });
    if (!res.ok) throw new Error(`Drive を読めませんでした (${res.status})`);
    return ((await res.json()).files || [])[0]?.id || '';
  };
  const inDir = await find(dir); if (inDir) return inDir;
  const old = await find('root');                 // 前の場所（直下）にあれば、フォルダへ移して同じファイルを使う
  if (old) await _opusMoveIn(token, old, dir);
  return old;
}
// 直下に残っている WAZA_解説ノート… のファイル（依頼・結果・取込済_）をフォルダへ移す。読むのは直下の一覧だけ・移すだけ。
// 取り込みの後に呼ぶ（ページが直下に書いた結果も、取り込んだ後でフォルダへ入る）。2分に1回まで
let _opusTidyAt = 0, _opusTidyT = null;
function _opusTidySoon(ms) { clearTimeout(_opusTidyT); _opusTidyT = setTimeout(() => { _opusTidy().catch(e => console.warn('[opusnote] フォルダへ移せませんでした', e)); }, ms == null ? 8000 : ms); }
async function _opusTidy(force) {
  if (!window._vpAiKit?.isOwner?.()) return 0;
  if (!force && Date.now() - _opusTidyAt < 120000) return 0;
  const token = window.getDriveTokenIfAvailable?.(); if (!token) return 0;
  _opusTidyAt = Date.now();
  const H = { Authorization: `Bearer ${token}` };
  const q = encodeURIComponent(`'root' in parents and mimeType != 'application/vnd.google-apps.folder' and trashed=false`);
  let all = [], tok = '';
  for (let pg = 0; pg < 20; pg++) {
    const res = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=nextPageToken,files(id,name)&pageSize=1000` + (tok ? `&pageToken=${encodeURIComponent(tok)}` : ''), { headers: H });
    if (!res.ok) return 0;
    const d = await res.json(); all = all.concat(d.files || []); tok = d.nextPageToken || ''; if (!tok) break;
  }
  const mine = all.filter(f => /^(取込済_)?WAZA_解説ノート/.test(String(f.name || '')));
  if (!mine.length) return 0;
  const dir = await _opusDirOf(token);
  let n = 0; for (const f of mine) if (await _opusMoveIn(token, f.id, dir)) n++;
  if (n) console.log(`[opusnote] フォルダ「${OPUS_DIR}」へ ${n}件 移しました`);
  return n;
}
window._opusTidy = _opusTidy;
// ── 読み込んだトラックを Drive に残す（v53.342・オーナー「一回読み込んだトラックを違う解説ノートを作るときにまた読み込むのは手間。Google ドライブに保存」・決定 1B 2A）──
// 送るたびに、1本ずつの読み込み結果（字幕1行ずつ・講師の上下・ブックマーク・仕切り）をフォルダ「WAZA_解説ノート」の
// 「WAZA_解説ノート読み込み_<動画>.json」に上書きで残し、一覧「WAZA_解説ノート読み込み一覧.json」にその動画の行を足す（ほかの動画の行は消さない）。
// 一覧には頼み方の文も入れる（2つのアーティファクトが WAZA から送らずに、保存したトラックから作るため）。
// 次に送るとき、字幕が前と同じ（字幕の文字の SHA-256 が同じ）なら、保存した講師の上下を使う（映像を調べ直さない＝Gemini を呼ばない）。
// 字幕とブックマーク・仕切りは毎回新しく読む（決定 2A）。字幕を作り直したら字幕の文字が変わるので、講師の上下も調べ直す。
// 【データ】書くのは Drive のこの2種類のファイルだけ。動画・メモ・ブックマーク・Firestore には書かない。
//   一覧は読めたときだけ書き足す（読めない・形が違うときは書かない＝ほかの動画の行を空で上書きしない）。
const OPUS_TRACK_PREFIX = 'WAZA_解説ノート読み込み_';
const OPUS_TRACK_INDEX = 'WAZA_解説ノート読み込み一覧.json';
const _opusSaved = new WeakMap();
async function _opusSigOf(s) {
  try { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(s || ''))); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); } catch (_) { return ''; }
}
async function _opusFindIn(token, dir, name) {
  const q = encodeURIComponent(`name='${String(name).replace(/'/g, "\\'")}' and '${dir}' in parents and trashed=false`);
  const res = await fetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&orderBy=modifiedTime desc&pageSize=1`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Drive を読めませんでした (${res.status})`);
  return ((await res.json()).files || [])[0]?.id || '';
}
async function _opusReadJson(token, fid) {
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fid)}?alt=media`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Drive を読めませんでした (${res.status})`);
  return JSON.parse(await res.text());
}
const _opusTrackName = vid => OPUS_TRACK_PREFIX + _opusKey(vid) + '.json';
async function _opusTrackLoad(token, vid) {
  const fid = await _opusFindIn(token, await _opusDirOf(token), _opusTrackName(vid));
  if (!fid) return { fid: '', data: null };
  let data = null; try { data = await _opusReadJson(token, fid); } catch (_) {}
  return { fid, data: data && data.kind === 'waza-ainote-track' && data.vid === vid ? data : null };
}
async function _opusTrackSave(token, pack, sig, fid) {
  const rec = Object.assign({}, pack, { kind: 'waza-ainote-track', v: 1, subSig: sig, savedAt: new Date().toISOString() });
  delete rec.prompt; delete rec.next;
  const r = await _driveUploadText(token, { name: _opusTrackName(pack.vid), parentId: await _opusDirOf(token), text: JSON.stringify(rec), existingId: fid || '' });
  const lines = String(pack.transcript || '').split('\n').filter(Boolean).length;
  return { vid: pack.vid, fid: (r && r.id) || fid || '', title: pack.title, channel: pack.channel, playlist: pack.playlist, dur: pack.dur,
    at: rec.savedAt, lines, bms: (pack.bookmarks || []).length, divs: (pack.dividers || []).length, roles: pack.roles && pack.roles.src === 'video' ? 'video' : 'none' };
}
// 一覧に足す。metas: _opusTrackSave の返事。prompts: { opus, next } か { theme, pick, outline, write }（あるものだけ入れ替える）
async function _opusIndexPut(token, metas, prompts) {
  metas = (metas || []).filter(m => m && m.vid && m.fid);
  if (!metas.length && !prompts) return false;
  const dir = await _opusDirOf(token);
  const fid = await _opusFindIn(token, dir, OPUS_TRACK_INDEX);
  let cur = { kind: 'waza-ainote-tracks', v: 1, items: {}, prompts: {} };
  if (fid) {
    let got = null; try { got = await _opusReadJson(token, fid); } catch (e) { console.warn('[opusnote] 一覧を読めないので書きません', e); return false; }
    if (!got || got.kind !== 'waza-ainote-tracks' || typeof got.items !== 'object' || !got.items) { console.warn('[opusnote] 一覧の形が違うので書きません'); return false; }
    cur = got; if (!cur.prompts || typeof cur.prompts !== 'object') cur.prompts = {};
  }
  for (const m of metas) cur.items[m.vid] = m;
  for (const [k, t] of Object.entries(prompts || {})) if (t) cur.prompts[k] = t;
  cur.at = new Date().toISOString();
  await _driveUploadText(token, { name: OPUS_TRACK_INDEX, parentId: dir, text: JSON.stringify(cur), existingId: fid });
  return true;
}
// 1本ぶんの依頼（字幕・講師の上下・ブックマーク・仕切り）。1本のとき（vpOpusNoteSend）と一括（vpOpusNoteSendBulk）が同じものを使う（v53.299）。
// 読むだけ（動画のデータには書かない）。字幕が無ければ e.noSub で投げる
// 続きの頼み方の文（長い動画で返事が途中で切れたとき、ページが続きを頼むのに使う・v53.343）。読めなければ入れない（ページは前と同じで、切れた所までになる）
async function _opusNextTpl() {
  try { const r = await fetch('/prompts/ainote-opus-next.txt', { cache: 'no-store' }); const t = r.ok ? await r.text() : ''; return t.includes('{{from}}') && t.includes('{{done}}') ? t : ''; } catch (_) { return ''; }
}
async function _opusPackOf(v, gdToken, promptTpl) {
  const id = v.id;
  const tr = await _subTranscriptOf(v, gdToken);
  const num = x => Math.max(0, Math.round(Number(x) || 0));
  // 字幕は1行ごとの時刻つきで全文（v53.275・オーナーの依頼文「まとめた塊の時刻にしない」）。
  // _subTranscriptOf の text は近い行を10秒・140字までまとめた塊なので、ここでは元の行（cues）から作り直す
  let lines = (tr.cues || []).map(c => { const t = String(c.text || '').replace(/<[^>]*>/g, '').replace(/\s*\n\s*/g, ' ').trim(); return t ? `[${_chapFmt(c.start)}] ${t}` : ''; }).filter(Boolean).join('\n');
  if (!lines) lines = tr.text;
  const clipped = !!tr.clipped;
  // 前に保存した読み込み結果（v53.342）。字幕が同じなら講師の上下はそれを使う
  const sig = await _opusSigOf(lines);
  let saved = { fid: '', data: null };
  if (gdToken) { try { saved = await _opusTrackLoad(gdToken, id); } catch (e) { console.warn('[opusnote] 保存した読み込み結果を読めませんでした', e); } }
  const reuse = !!(sig && saved.data && saved.data.subSig === sig && saved.data.roles && saved.data.roles.src === 'video');
  // 講師が上か下か（映像から・Drive の動画だけ・v53.263 と同じ処理）。料金は Gemini の1回ぶん。取れなければ理由を書いて渡す
  let roles = { src: 'none', why: v.pt === 'gdrive' ? '' : 'YouTube の動画は映像から取れません' };
  if (reuse) { roles = saved.data.roles; console.log('[opusnote] 講師の上下は保存したものを使います（字幕が前と同じ）'); }
  else if (v.pt === 'gdrive' && gdToken) {
    try {
      const u = window._firebaseCurrentUser?.();
      const res = await fetch('/api/ai-summary', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: await u.getIdToken(), mode: 'chapters', source: 'ainote2', step: 'vrole', gdFileId: (v.id || '').replace(/^gd-/, ''), accessToken: gdToken }) });
      const d = await res.json().catch(() => ({}));
      const segs = Array.isArray(d && d.json && d.json.segments) ? d.json.segments : [];
      if (segs.length) { roles = { src: 'video', instructor: String(d.json.instructor || ''), partner: String(d.json.partner || ''), segments: segs.slice(0, 400).map(x => ({ t: String(x.t || ''), e: String(x.e || ''), position: String(x.position || ''), see: String(x.see || '').slice(0, 80) })) }; console.log('[opusnote] 講師の上下:', segs.length, '区間 / $', d.costUsd); }
      else roles.why = '映像から取れませんでした' + (d && d.error ? `（${String(d.error).slice(0, 80)}）` : '');
    } catch (e) { roles.why = '映像から取れませんでした（' + String(e?.message || e).slice(0, 80) + '）'; }
  }
  const pack = {
    kind: 'waza-ainote-request', v: 2, at: new Date().toISOString(), prompt: promptTpl,
    vid: v.id, title: v.title || '', channel: v.ch || v.channel || '', playlist: v.pl || '',
    dur: num(v.duration || v.dur || 0),
    bookmarks: _getBookmarks(id).map(b => ({ t: num(b.time), label: String(b.label || ''), note: String(b.note || ''), star: b.star === true ? 1 : (Number(b.star) || 0) })).sort((a, b) => a.t - b.t),
    dividers: _divList(v).filter(d => d && isFinite(Number(d.time))).map(d => ({ t: num(d.time), label: String(d.label || '') })).sort((a, b) => a.t - b.t),
    transcript: lines, clipped, roles,
  };
  if (gdToken) {
    try { _opusSaved.set(pack, await _opusTrackSave(gdToken, pack, sig, saved.fid)); }
    catch (e) { console.warn('[opusnote] 読み込み結果を保存できませんでした', e); }
  }
  return pack;
}
window.vpOpusNoteSend = async function (id) {
  const v = (window.videos || []).find(x => x.id === id);
  let say = m => { window.toast?.(m, 7000); return { ok: false, error: m }; };
  if (!window._vpAiKit?.isOwner?.()) return say('この機能はオーナーだけです');
  if (!v || (!_vYtId(v) && v.pt !== 'gdrive')) return say('YouTube または Google Drive の動画のみ対応しています');
  const gdToken = window.getDriveTokenIfAvailable?.() || null;
  if (v.pt === 'gdrive' && !gdToken) return say('Google Drive の認証が必要です。動画を一度再生してください。');
  // スマホ（指で触る端末）は先に窓を開かない（2026-12-13・オーナー「スマホのブラウザから Claude の Artifacts が立ち上がらない」）。
  // claude.ai は /artifact/* を Claude アプリで開くリンクとして登録している（assetlinks.json・apple-app-site-association）。
  // Chrome（Android）がリンクをアプリに渡すのは、指で押したその瞬間に始まった移動だけ（押してから15秒以内）。
  // 先に開いた空の窓を、字幕・映像・ドライブの準備（数十秒）の後でプログラムが移すと、アプリにも渡らずブラウザでも開かず、
  // 窓が最初の文のまま残っていた。スマホは準備ができたら「ページを開く」を出し、それを押した瞬間に開く（押した操作なのでアプリに渡る）。
  // PC は今までどおり（押した瞬間に窓を開き、準備ができたらページへ）。
  // v53.302: PC のブラウザも同じ（オーナー「単一のトラックはブラウザで開いたとき、次の画面からアーティファクトまで行かなかった。一括だと行ける。直せ」）。
  // 一括は準備の後に「ページを開く」を押して開く＝押した操作の中の window.open なので開けた。1本のときは押した瞬間に空の窓を開き、
  // 準備の後でプログラムがその窓をページへ移していたが、そこで止まっていた（なぜ止まるのかは未確認）。押して開く形にそろえる
  const touch = true;
  // スマホの知らせは字幕生成と同じ左下の帯（wkAiJobs）に出す（2026-12-13・オーナー「メッセージウィンドウはもっと控えめに。字幕作成と同じ仕様で」）。
  // 帯の「ページを開く」を押すと、押した操作の中で window.open する（Claude アプリに渡る）
  const J = touch ? window.wkAiJobs : null;
  if (J) J.set('opus', { phase: 'run', head: '解説ノート（Opus）へ送る準備中', label: '', title: v.title || '', start: Date.now(), go: '', onGo: null });
  const say0 = say;
  say = m => { if (J) J.set('opus', { phase: 'fail', head: '解説ノート（Opus）へ送れませんでした', label: m, title: v.title || '', go: '' }); return say0(m); };
  // ポップアップを止められないよう、押した瞬間に窓だけ開いておく（読み込みが終わったらページへ）
  const win = touch ? null : window.open('about:blank', '_blank');
  // 待つ間の窓が真っ白だと、何も起きていないように見えて閉じてしまう（v53.276・オーナー「ボタンを押してもアーティファクトに届かない」。
  // v53.275 で講師の上下を映像から調べる待ち（数十秒）がこの窓を開いた後に入り、真っ白の時間が長くなった）。何をしているかを書いておく
  const winSay = (m) => { try { if (win && !win.closed) { win.document.title = '解説ノート（Opus）へ送っています'; win.document.body.style.cssText = 'font:16px/1.7 system-ui,sans-serif;padding:24px;color:#222;background:#fff;white-space:pre-wrap'; win.document.body.textContent = m; } } catch (_) {} };
  winSay('WAZA から字幕を読んでいます…\nこのタブは閉じないでください。準備ができたら自動で解説ノート（Opus）のページに切り替わります。');
  let promptTpl = '';
  try { const pr = await fetch('/prompts/ainote-opus.txt', { cache: 'no-store' }); if (pr.ok) promptTpl = await pr.text(); } catch (_) {}
  if (!promptTpl || !promptTpl.includes('{{roles}}') || !promptTpl.includes('{{transcript}}')) { try { win?.close(); } catch (_) {} return say('頼み方の文（prompts/ainote-opus.txt）を読めませんでした。再読み込みしてからもう一度押してください'); }
  let pack;
  try { pack = await _opusPackOf(v, gdToken, promptTpl); }
  catch (e) { try { win?.close(); } catch (_) {} return say(e && e.noSub ? '字幕がありません。先に「AI」の「字幕生成」で字幕を作ってください' : '字幕を読めませんでした: ' + (e?.message || e)); }
  const nextTpl = await _opusNextTpl(); if (nextTpl) pack.next = nextTpl;
  const text = JSON.stringify(pack);
  let how = '';
  if (gdToken) {
    try { const existingId = await _opusNoteFileId(gdToken); await _driveUploadText(gdToken, { name: OPUS_NOTE_FILE, parentId: await _opusDirOf(gdToken), text, existingId }); how = 'drive'; _opusTidySoon(); }
    catch (e) { console.warn('[opusnote] Drive に書けませんでした', e); }
    try { await _opusIndexPut(gdToken, [_opusSaved.get(pack)], { opus: promptTpl, next: nextTpl }); } catch (e) { console.warn('[opusnote] 読み込みの一覧に書けませんでした', e); }
  }
  if (!how) { try { await navigator.clipboard.writeText(text); how = 'clip'; } catch (_) {} }
  if (!how) { try { win?.close(); } catch (_) {} return say('送れませんでした（Drive にもクリップボードにも書けませんでした）'); }
  // 待っている間に窓が閉じられていたら（または開けなかったら）、押して開くボタンを出す（押した操作から開くので止められない）。
  // 前は閉じた窓にページを読ませようとして何も起きず、知らせも出なかった
  const msgDone = how === 'drive' ? '解説ノート（Opus）のページへ送りました。ページで「WAZA から読み込む」を押してください'
    : '字幕をコピーしました。解説ノート（Opus）のページの「貼り付ける」に貼ってください';
  let opened = false;
  if (win && !win.closed) { try { win.location.href = OPUS_NOTE_URL; opened = true; } catch (_) {} }
  if (opened) window.toast?.(msgDone, 7000);
  else if (J) J.set('opus', { phase: 'done', head: how === 'drive' ? '解説ノート（Opus）へ送りました' : '字幕をコピーしました', label: how === 'drive' ? '' : 'ページの「貼り付ける」に貼ってください',
    title: v.title || '', go: 'ページを開く', onGo: () => window.open(OPUS_NOTE_URL, '_blank'), ttl: 120000 });
  else if (window.toastUndo) {
    window.toastUndo(msgDone.replace(/。.*$/, '。'), () => window.open(OPUS_NOTE_URL, '_blank'), 'ページを開く');
    try { const t = document.getElementById('toast'); clearTimeout(t._tid); t._tid = setTimeout(() => t.classList.remove('show'), touch ? 120000 : 30000); } catch (_) {}
  } else { window.open(OPUS_NOTE_URL, '_blank'); window.toast?.(msgDone, 7000); }
  _opusMarkSent();
  return { ok: true, how, pack };
};
// ── 一括で送る（v53.299・オーナー「複数トラックを一括で解説できるように」「今と同じようにトラックごとに選べるように」・決定 2B「字幕の無い動画は先に字幕を作る」）──
// まとめて編集の「📘 解説ノート（Opus）へ一括で送る」から。1本ずつ _opusPackOf（1本のときと同じ中身）を作り、
// 同じ依頼のファイル（OPUS_NOTE_FILE）に { kind, v:3, prompt, items:[…] } として1回だけ書く。範囲はページでトラックごとに選ぶ。
// 字幕が無い動画は makeSub のとき、字幕の一括生成と同じ呼び方（vpGenSubtitle・対話なし・既存の字幕には触らない）で作ってから読む。
// 【データ】書くのは依頼のファイル（と字幕を作ったときの字幕ファイル）だけ。動画・メモ・ブックマークには書かない。
// テーマで解説ノート（v53.312・オーナー「トラック横断で1つの解説ノートを作る機能」「ユーザーが解説のテーマを作るから、それに沿った内容を」）:
// o.theme のときは同じ1本ずつの中身（_opusPackOf）を、別の依頼のファイル（OPUS_THEME_FILE）に { kind:'waza-ainote-theme-request', v:2, pick, outline, write, items } で書く。
// 頼み方の文は3つ（v53.346・場面の形）: prompts/ainote-theme-pick.txt（場面を選んで解説を書く）・ainote-theme-outline.txt（まとまりに分ける）・ainote-theme-write.txt（違う動画の同じ話をまとめる）。テーマはページで書く。ページは別のアーティファクト（OPUS_THEME_URL）
const OPUS_THEME_FILE = 'WAZA_解説ノートテーマ依頼.json';
const OPUS_THEME_URL = 'https://claude.ai/artifact/KT6GyvFpnBUVo63Q1hamQ5';
window.vpOpusNoteSendBulk = async function (ids, o) {
  o = o || {};
  const step = o.onStep || (() => {});
  if (!window._vpAiKit?.isOwner?.()) return { ok: false, error: 'この機能はオーナーだけです' };
  let gdToken = window.getDriveTokenIfAvailable?.() || null;
  const TH = !!o.theme, tplName = TH ? 'ainote-theme-pick.txt' : 'ainote-opus.txt', keys = TH ? ['{{theme}}', '{{videos}}'] : ['{{roles}}', '{{transcript}}'];
  let promptTpl = '';
  try { const pr = await fetch('/prompts/' + tplName, { cache: 'no-store' }); if (pr.ok) promptTpl = await pr.text(); } catch (_) {}
  if (!promptTpl || !keys.every(k => promptTpl.includes(k))) return { ok: false, error: `頼み方の文（prompts/${tplName}）を読めませんでした。再読み込みしてからもう一度押してください` };
  // テーマ: ページは3段で作る。3つの文がそろわなければ送らない（ページは場面の形の文でなければ作らない）
  const more = {};
  if (TH) {
    for (const [k, f] of [['pick', 'ainote-theme-pick.txt'], ['outline', 'ainote-theme-outline.txt'], ['write', 'ainote-theme-write.txt']]) {
      try { const r = await fetch('/prompts/' + f, { cache: 'no-store' }); const t = r.ok ? await r.text() : ''; if (t.includes('{{theme}}') && t.includes('{{videos}}')) more[k] = t; } catch (_) {}
    }
    if (!more.pick || !more.outline || !more.write) return { ok: false, error: '頼み方の文（prompts/ainote-theme-pick.txt・ainote-theme-outline.txt・ainote-theme-write.txt）を読めませんでした。再読み込みしてからもう一度押してください' };
  }
  const items = [], skipped = [], metas = []; let cost = 0, made = 0, stopped = false;
  for (let i = 0; i < ids.length; i++) {
    if (o.aborted && o.aborted()) break;
    const v = (window.videos || []).find(x => x.id === ids[i]); if (!v) continue;
    const name = v.title || v.id;
    if (!_vYtId(v) && v.pt !== 'gdrive') { skipped.push({ name, why: 'YouTube・Google Drive の動画ではありません' }); continue; }
    // 認証が切れていたら止まって待つ（o.gate＝一括の窓・v53.358）。待った後は新しい鍵を使う
    if ((v.pt === 'gdrive' || gdToken) && o.gate) { step(i, name, 'pack'); if (!(await o.gate(v))) { stopped = true; break; } gdToken = window.getDriveTokenIfAvailable?.() || null; }
    if (v.pt === 'gdrive' && !gdToken) { skipped.push({ name, why: 'Google Drive の認証がありません' }); continue; }
    step(i, name, 'pack');
    let pack = null, err = null;
    try { pack = await _opusPackOf(v, gdToken, promptTpl); } catch (e) { err = e; }
    if (!pack && err && err.noSub && o.makeSub) {
      step(i, name, 'sub');
      const r = await window.vpGenSubtitle?.(v.id, { subLang: o.subLang || 'ja', srcLang: o.srcLang || 'ja', silent: true, existing: 'skip' });
      cost += Number(r?.cost) || 0;
      if (r?.ok) {
        made++; step(i, name, 'pack');
        for (let k = 0; k < 2 && !pack; k++) {   // Drive は作った直後の検索に出てこないことがあるので、一度だけ待って読み直す
          if (k) await new Promise(res => setTimeout(res, 1500));
          try { pack = await _opusPackOf(v, gdToken, promptTpl); err = null; } catch (e) { err = e; }
        }
      } else err = { message: '字幕を作れませんでした' + (r?.error ? `（${r.error}）` : '') };
    }
    // 途中で認証が切れた → 止まってから同じ動画をやり直す。字幕は読めたが、講師の上下・読み込み結果の保存の前に切れたときも同じ
    // （保存できていない＝_opusSaved に無い。そのまま進むと、講師の上下が欠けたまま送れた扱いになる）
    if (gdToken && o.gate && o.dead && !(pack && _opusSaved.get(pack)) && await o.dead()) { i--; continue; }
    if (!pack) { skipped.push({ name, why: err && err.noSub ? '字幕がありません' : String((err && err.message) || err || '不明') }); continue; }
    delete pack.prompt;   // 頼み方の文は全体に1つだけ入れる
    items.push(pack); metas.push(_opusSaved.get(pack));
  }
  // 認証の窓で「中止する」を押したら、送らずに終わる（もう一度窓を出さない・切れた鍵のまま書きに行かない。前の依頼のファイルもそのまま）
  const halt = () => ({ ok: false, stopped: true, error: items.length ? `読み終えた${items.length}本も、まだ送っていません` : '', skipped, cost, made });
  if (stopped) return halt();
  if (!items.length) return { ok: false, error: '送れる動画がありませんでした', skipped, cost, made };
  if (gdToken && o.gate) { if (!(await o.gate(null))) return halt(); gdToken = window.getDriveTokenIfAvailable?.() || gdToken; }   // 依頼のファイルを書く前にも確かめる
  const nextTpl = TH ? '' : await _opusNextTpl();
  const text = JSON.stringify(TH ? { kind: 'waza-ainote-theme-request', v: 2, at: new Date().toISOString(), pick: more.pick, outline: more.outline, write: more.write, items }
    : { kind: 'waza-ainote-request', v: 3, at: new Date().toISOString(), prompt: promptTpl, next: nextTpl || undefined, items });
  const fname = TH ? OPUS_THEME_FILE : OPUS_NOTE_FILE;
  let how = '';
  if (gdToken) {
    try { const existingId = await _opusNoteFileId(gdToken, fname); await _driveUploadText(gdToken, { name: fname, parentId: await _opusDirOf(gdToken), text, existingId }); how = 'drive'; _opusTidySoon(); }
    catch (e) { console.warn('[opusnote] Drive に書けませんでした', e); }
    try { await _opusIndexPut(gdToken, metas, TH ? { pick: more.pick, outline: more.outline, write: more.write } : { opus: promptTpl, next: nextTpl }); } catch (e) { console.warn('[opusnote] 読み込みの一覧に書けませんでした', e); }
  }
  if (!how) { try { await navigator.clipboard.writeText(text); how = 'clip'; } catch (_) {} }
  if (!how) return { ok: false, error: '送れませんでした（Drive にもクリップボードにも書けませんでした）', skipped, cost, made };
  _opusMarkSent();
  return { ok: true, how, n: items.length, skipped, cost, made, url: TH ? OPUS_THEME_URL : OPUS_NOTE_URL };
};
// ── 解説ノート（Opus）の結果をメモに入れる（v53.266・オーナー決定 2026-12-12「WAZA に自動で入れるようにして」「解説、ではなくメモ」）──
// 解説ノート（Opus）のページは、作った解説を Google ドライブのマイドライブ直下に「WAZA_解説ノート結果_<動画>_<時刻>.json」として書く。
// 動画パネルを開いたとき・WAZA の画面に戻ってきたとき、その動画の分を探して、メモの最後に足す。
// 【データ】書くのは v.memo だけ・**今のメモの最後に足すだけ**（今のメモは消さない・書き換えない。プレーンテキストのメモは表示と同じ形の HTML に直してから足す）。
//   同じファイルを二度入れないよう、足した部分に data-opus="<ファイルid>" の印を付け、メモにその印があれば入れない（印はメモと一緒に全端末に届く）。
//   入れたファイルは名前の頭に「取込済_」を付ける（Drive に書くのは名前だけ・消さない）。メモに入力中は入れない（次に開いた・戻ったとき）。
// 2026-12-07 の「AI にはメモに一切触らせない」（v53.199）の例外。オーナーがこの1つだけをメモに入れると決めた。
const OPUS_RESULT_PREFIX = 'WAZA_解説ノート結果_';
// 場面の形（form:'scene'）の作り直しを置くときの名前（v53.345）。v53.342 までの版は場面の形を前の描き方で入れてしまい、同じループが並ぶ。
// 開きっぱなしの古い版からは見えない名前で置き、この版からは結果のファイルと同じに扱う（_opusListResults で読み替える）
const OPUS_SCENE_PREFIX = 'WAZA_解説ノート場面_';
const _opusBusy = new Set();
const _opusKey = id => String(id || '').replace(/[^\w-]/g, '_').slice(0, 120);
function _opusSec(x) { const m = String(x == null ? '' : x).match(/(?:(\d{1,2}):)?(\d{1,3}):(\d{2})(?!\d)/); return m ? Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null; }
// 文の中の時刻を押せるようにする。「1:17〜1:28」のような区間はくり返しの札（↻）、1つだけの時刻は飛ぶ（▶）
function _opusLoopHtml(a, b) {
  return `<a class="ts-link ts-loop" contenteditable="false" data-sec="${a}" data-end="${b}">↻ ${_fmtSec(a)}–${_fmtSec(b)}</a>`;
}
function _opusInline(s) {
  const e = String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return e.replace(/(\d{1,2}:\d{2})(?!\d)(?:\s*[〜~～–—-]\s*(\d{1,2}:\d{2})(?!\d))?/g, (m, x, y) => {
    const a = _opusSec(x), b = y ? _opusSec(y) : null;
    if (a == null) return m;
    return b != null && b > a ? _opusLoopHtml(a, b) : _tsLinkHtml(a, _fmtSec(a));
  });
}
// 長い段落を、1〜2文ずつの短い段落に分ける（文の区切り＝。！？）
function _opusParas(s) {
  const sent = String(s == null ? '' : s).split(/(?<=[。！？])/).map(x => x.trim()).filter(Boolean);
  const out = []; let cur = '', n = 0;
  sent.forEach(x => { if (cur && (n >= 2 || (cur + x).length > 90)) { out.push(cur); cur = ''; n = 0; } cur += x; n++; });
  if (cur) out.push(cur);
  return out;
}
// 解説（ページが返す形: title・lead・map・sections[{type,name,trig,why,steps,points,ng,check,…}]）→ メモに足す HTML（v53.267）
// 見た目は前の ✨要約 と同じ部品（.memo-sum-*）: 題・全体の説明・番号つきの見出し（最初は閉じている・▾ で開閉）・行（右の ⋯）。
// 手順・要点・よくある失敗の行の頭は、その区間のくり返しの札（↻ はじめ–おわり）。終わりが無ければ ▶ 時刻。
// photos[i] = { snapId, t, thumb } … そのパートの場面写真（Drive の動画だけ・v53.228 と同じ選び方）
function _opusMemoHtml(item, fid, photos) {
  const e = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const n = item && item.note || {}; const L = [];
  const head = (a, b) => { const x = _opusSec(a), y = _opusSec(b); return x == null ? '' : (y != null && y > x ? _opusLoopHtml(x, y) : _tsLinkHtml(x, _fmtSec(x))) + '&nbsp;'; };
  const row = (x, pre) => Array.isArray(x) ? `<div class="memo-sum-it">${head(x[1], x[2])}${pre || ''}${_opusInline(x[0])}</div>`
    : x && typeof x === 'object' ? `<div class="memo-sum-it">${head(x.t, x.e)}${pre || ''}${_opusInline(x.text)}</div>`
    : x ? `<div class="memo-sum-it">${pre || ''}${_opusInline(x)}</div>` : '';
  const lb = s => `<div class="memo-sum-lb">${e(s)}</div>`;
  const paras = s => _opusParas(s).map(p => `<div class="memo-sum-tx">${_opusInline(p)}</div>`).join('');
  // {{…}}＝講師が言っていない AI の補足（点線の下線）・**…**＝強調（ページと同じ印）
  const mark = s => _opusInline(s).replace(/\{\{([\s\S]+?)\}\}/g, '<span class="memo-add">$1</span>').replace(/\*\*([\s\S]+?)\*\*/g, '<b>$1</b>');
  const cells = r => (Array.isArray(r) ? r : r && r.c || []).map(e);
  // 表（2026-12-12・オーナー「これなんだよ、表のつもり？」）: 前は1行ずつ「A ｜ B」の文で並べていた。本物の表にする。
  // 見出しと一緒に開閉するよう、表は .memo-sum-tx の箱1つの中に入れる（メモの直下の子1つ）
  const table = t => !(t && Array.isArray(t.rows) && t.rows.length) ? '' : `<div class="memo-sum-tx"><table class="memo-tbl">`
    + (Array.isArray(t.cols) && t.cols.length ? `<thead><tr>${cells(t.cols).map(c => `<th>${c}</th>`).join('')}</tr></thead>` : '')
    + `<tbody>${t.rows.map(r => `<tr>${cells(r).map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  // 場面の区間は1つずつ改行（2026-12-12・オーナー「毎回改行しろ」。前は1行に続けて並べていた）
  const chips = arr => (Array.isArray(arr) ? arr : []).filter(c => Array.isArray(c) && _opusSec(c[0]) != null).map(c => `<div class="memo-sum-tx memo-clip">${head(c[0], c[1])}${e(c[2] || '')}</div>`).join('');
  const TY = { theory: '理論', procedure: '手順', live: '実戦', drill: 'ドリル' };
  const rg = [item.a != null && item.b != null ? `${_fmtSec(item.a)}–${_fmtSec(item.b)}` : '', item.label || '', 'Opus'].filter(Boolean).join(' · ');
  L.push(`<div class="memo-sum-t" data-opus="${e(fid)}">📘 ${e(n.title || '解説（Opus）')}<span class="memo-sum-rg">${e(rg)}</span></div>`);
  if (n.lead) L.push(`<div class="memo-sum-ov">${mark(n.lead)}</div>`);
  // 立ち位置・実演の回（v53.274・オーナーが比べた参考の解説ノートと同じ）
  if (n.who) L.push(`<div class="memo-sum-tx">${mark(n.who)}</div>`);
  if (Array.isArray(n.runs) && n.runs.length) L.push(chips(n.runs));
  if (/\{\{/.test(JSON.stringify(n))) L.push(`<div class="memo-sum-tx"><span class="memo-add">点線の下線</span>は、講師が言っていない AI の補足です。</div>`);
  // 表（2つ以上を比べるときだけ・v53.271）
  if (n.table) L.push(table(n.table));
  const S = Array.isArray(n.sections) ? n.sections : [];
  if (n.map && S.some(x => x && x.trig)) S.forEach((x, i) => x && x.trig && L.push(`<div class="memo-sum-tx">${_opusInline(x.trig)} → ${i + 1}. ${e(x.name)}</div>`));
  S.forEach((x, i) => {
    if (!x || typeof x !== 'object') return;
    const t0 = _opusSec(x.shot);
    L.push(`<div class="memo-sum-ch" data-opus-s="${e(fid)}:${e(item.a ?? '')}:${i}"><span class="memo-sum-no" contenteditable="false">${i + 1}</span>${e(x.name)}${TY[x.type] ? `（${TY[x.type]}）` : ''}${t0 == null ? '' : _tsLinkHtml(t0, _fmtSec(t0))}</div>`);
    const ph = photos && photos[i];
    if (ph) L.push(`<div class="memo-sum-tx">${_thumbHtml(ph.snapId, ph.t, ph.thumb, 'block')}</div>`);
    if (x.trig) L.push(lb('使う場面') + paras(x.trig));
    // 本文（v53.274）: 段落は \n で分かれて来る。段落の中は分けない（{{…}} の印を切らないため）
    if (x.body) L.push(String(x.body).split(/\n+/).map(t => t.trim()).filter(Boolean).map(t => `<div class="memo-sum-tx">${mark(t)}</div>`).join('') + table(x.table));
    if (x.happened) L.push(lb('何が起きたか') + paras(x.happened));
    if (x.principle) L.push(lb('どの原則か') + paras(x.principle));
    if (x.why) L.push(lb('なぜ') + paras(x.why));
    const steps = Array.isArray(x.steps) ? x.steps : [];
    if (steps.length) L.push(lb('手順') + steps.map((y, k) => row(y, `${k + 1}. `)).join(''));
    const pts = Array.isArray(x.points) ? x.points : [];
    if (pts.length) L.push(lb('要点') + pts.map(y => row(y)).join(''));
    if (x.how) L.push(lb('やり方') + paras(x.how)); if (x.reps) L.push(lb('回数') + paras(x.reps)); if (x.focus) L.push(lb('意識する点') + paras(x.focus));
    // 場面の区間（v53.271・元の見本と同じ: 1〜2個・中身の分かる短いラベル）
    if (Array.isArray(x.clips) && x.clips.length) L.push(chips(x.clips));
    // ng は前の形が [["文",a,b],…]・今の形が ["文",a,b]（1つだけ）
    const ng = !x.ng ? [] : Array.isArray(x.ng) ? (typeof x.ng[0] === 'string' ? [x.ng] : x.ng) : [x.ng];
    if (ng.length) L.push(lb('よくある失敗') + ng.map(y => row(y, '✕ ')).join(''));
  });
  // ノート全体に1回だけ付くもの（v53.271）。見出しに時刻が無いので写真は入らない
  // v53.272 で外した失敗の一覧・理解チェックは、v53.275 のオーナーの依頼文の形（pitfalls [[失敗,開始,終了]]・check [[問い,答え]]）に入っているので出す
  const strs = y => (Array.isArray(y) ? y : y ? [y] : []).map(z => Array.isArray(z) ? String(z[0] || '') : String(z || '')).filter(Boolean);
  const tail = (name, body) => body && L.push(`<div class="memo-sum-ch">${e(name)}</div>` + body);
  tail('全体を通しての共通点', strs(n.common).map(y => `<div class="memo-sum-it">・${_opusInline(y)}</div>`).join(''));
  tail('講師が挙げた失敗', (Array.isArray(n.pitfalls) ? n.pitfalls : []).map(y => Array.isArray(y) ? y : [String(y || '')]).filter(y => y[0]).map(y => `<div class="memo-sum-it">${head(y[1], y[2])}✕ ${mark(y[0])}</div>`).join(''));
  tail('理解チェック', (Array.isArray(n.check) ? n.check : []).map(q => Array.isArray(q) ? q : q && typeof q === 'object' ? [q.q, q.a] : null).filter(q => q && q[0]).map(q => `<div class="memo-sum-tx">Q. ${mark(q[0])}<br>A. ${mark(q[1] || '')}</div>`).join(''));
  // 字幕で聞き取れていなかった所（v53.274・v53.275 から名前は unclear）: 音声認識の崩れをどう読んだか
  tail('字幕で聞き取れていなかった所', (Array.isArray(n.unclear) && n.unclear.length ? n.unclear : Array.isArray(n.unk) ? n.unk : []).filter(Array.isArray).map(u => `<div class="memo-sum-it">${head(u[0])}「${e(u[1])}」→ ${e(u[2])}</div>`).join(''));
  return L.length > 1 ? '<div><br></div>' + L.join('') : '';
}
// v53.266 で入れた形（1行ずつの div・文の中の時刻は文字のまま）。前に入った解説を見つけて置き換えるときだけ使う
function _opusMemoHtmlV1(item, fid) {
  const e = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const n = item && item.note || {}; const L = [];
  const ts = x => { const t = _opusSec(x); return t == null ? '' : ' ' + _tsLinkHtml(t, _fmtSec(t)); };
  const line = x => Array.isArray(x) ? e(x[0]) + ts(x[1]) : x && typeof x === 'object' ? e(x.text) + ts(x.t) : e(x);
  const TY = { theory: '理論', procedure: '手順', live: '実戦', drill: 'ドリル' };
  L.push(`<div class="memo-opus-h" data-opus="${e(fid)}"><b>📘 ${e(n.title || '解説（Opus）')}</b>${item.label ? `（${e(item.label)}）` : ''}</div>`);
  if (n.lead) L.push(`<div>${e(n.lead)}</div>`);
  const S = Array.isArray(n.sections) ? n.sections : [];
  if (n.map && S.some(x => x && x.trig)) { L.push('<div><b>判断の地図</b></div>'); S.forEach((x, i) => x && x.trig && L.push(`<div>${e(x.trig)} → ${i + 1}. ${e(x.name)}</div>`)); }
  S.forEach((x, i) => {
    if (!x || typeof x !== 'object') return;
    L.push(`<div><b>${i + 1}. ${e(x.name)}</b>${TY[x.type] ? `（${TY[x.type]}）` : ''}${ts(x.shot)}</div>`);
    if (x.trig) L.push(`<div>使う場面：${e(x.trig)}</div>`);
    if (x.happened) L.push(`<div>何が起きたか：${e(x.happened)}</div>`);
    if (x.principle) L.push(`<div>どの原則か：${e(x.principle)}</div>`);
    if (x.why) L.push(`<div>なぜ：${e(x.why)}</div>`);
    (Array.isArray(x.steps) ? x.steps : []).forEach((y, k) => L.push(`<div>${k + 1}. ${line(y)}</div>`));
    (Array.isArray(x.points) ? x.points : []).forEach(y => L.push(`<div>・${line(y)}</div>`));
    if (x.how) L.push(`<div>やり方：${e(x.how)}</div>`); if (x.reps) L.push(`<div>回数：${e(x.reps)}</div>`); if (x.focus) L.push(`<div>意識する点：${e(x.focus)}</div>`);
    (Array.isArray(x.ng) ? x.ng : x.ng ? [x.ng] : []).forEach(y => L.push(`<div>✕ ${line(y)}</div>`));
    (Array.isArray(x.check) ? x.check : []).forEach(q => q && L.push(`<div>Q. ${e(q.q)}</div><div>A. ${e(q.a)}</div>`));
  });
  return L.length > 1 ? '<div><br></div>' + L.join('') : '';
}
// 前に v53.266 の形で入った解説の、メモの中の範囲（要素の並び）。作ったときのままのときだけ返す（手で直していたら null＝触らない）
function _opusOldRun(memoEl, pack, fid) {
  const first = [...memoEl.children].find(c => c.matches?.('.memo-opus-h') && c.dataset.opus === fid);
  if (!first) return null;
  const tpl = document.createElement('div');
  tpl.innerHTML = (Array.isArray(pack.items) ? pack.items : []).map(it => _opusMemoHtmlV1(it, fid)).join('');
  const want = [...tpl.children];
  if (want.length && want[0].matches('.memo-opus-h') === false) want.shift();   // 先頭の空行（<div><br></div>）は無くてもよい
  const norm = el => (el.textContent || '').replace(/[\s​ ]+/g, ' ').trim();
  const kids = [...memoEl.children]; const i0 = kids.indexOf(first);
  const run = kids.slice(i0, i0 + want.length);
  if (run.length !== want.length || run.some((el, k) => norm(el) !== norm(want[k]) || el.tagName !== want[k].tagName)) return null;
  const pre = kids[i0 - 1];
  if (pre && pre.tagName === 'DIV' && !norm(pre) && pre.children.length === 1 && pre.firstElementChild.tagName === 'BR') run.unshift(pre);
  return run;
}
// 場面写真（Drive の動画だけ・v53.228 と同じ決まり）。文字をメモに入れた後で、見出しごとに1枚ずつ選んで見出しのすぐ下に足す（v53.268）。
// 対象はメモの中の解説ノート（Opus）の見出し（.memo-sum-ch[data-opus-s]）のうち、まだ写真を試していないもの（data-opus-ph が無い）。
// 入れたら見出しに data-opus-ph="1"（その後に写真を手で消しても入れ直さない）。動画を読めない・撮れないときは印を付けない（次に開いたとき試す）。
const _opusShotBusy = new Set(), _opusShotTried = new Set();
// 解説ノート（Opus）の見出しの一覧（メモの直下の要素の並びから）。v53.267 で入った見出しには data-opus-s が無いので、
// 題（.memo-sum-t[data-opus]）の後ろの何番目の見出しか（ファイルid#番号）で見分ける（v53.270）
function _opusHeads(root) {
  const out = []; let fid = null, k = 0;
  for (const el of root.children) {
    if (el.matches('.memo-sum-t')) { fid = el.dataset.opus || null; k = 0; continue; }
    if (fid && el.matches('.memo-sum-ch')) out.push({ h: el, key: el.dataset.opusS || `${fid}#${k++}` });
    // 今の形（2026-12-12）のブロック: パート（.op-sec[data-shot]）ごとに1枚。写真は見出しのすぐ下・済みの印はパートに付ける
    if (el.matches('.op-note[data-opus]')) [...el.children].forEach((s, j) => {
      const h = s.matches('.op-sec[data-shot]') && s.querySelector(':scope > .op-h2');
      if (h) out.push({ h, mark: s, v2: true, sec: parseInt(s.dataset.shot), key: `${el.dataset.opus}#s${j}` });
    });
  }
  return out;
}
function _opusShotTodo(v) {
  const box = document.createElement('div'); box.innerHTML = _memoToHtml(v.memo || '');
  return _opusHeads(box).filter(x => !(x.mark || x.h).hasAttribute('data-opus-ph')).map(({ h, key, mark, v2, sec: s2 }) => {
    if (v2) return { key, sec: s2, v2, s: { name: h.textContent.trim(), why: [...mark.querySelectorAll(':scope > .op-p')].map(p => p.textContent.trim()).join('').slice(0, 1500), steps: [], points: [] } };
    const a = h.querySelector('a.ts-link[data-sec]'); const sec = a ? parseInt(a.dataset.sec) : NaN;
    const body = [], pts = [];
    for (let n = h.nextElementSibling; n && !n.matches('.memo-sum-ch, .memo-sum-t'); n = n.nextElementSibling) {
      if (n.matches('.memo-sum-tx')) body.push(n.textContent.trim()); else if (n.matches('.memo-sum-it')) pts.push({ text: n.textContent.replace(/^[▶↻][^\s]*\s*/, '').trim() });
    }
    const name = [...h.childNodes].filter(x => !(x.nodeType === 1 && x.matches('.memo-sum-no, a.ts-link'))).map(x => x.textContent).join('').trim();
    return { key, sec, s: { name, why: body.join('').slice(0, 1500), steps: [], points: pts } };
  }).filter(x => isFinite(x.sec) && !_opusShotTried.has(v.id + '|' + x.key));
}
async function _opusShots(id, token) {
  const v = (window.videos || []).find(x => x.id === id);
  const pick = window._wkAiNoteKit?.pickShot, mk = window._vpNoteKit?.gdVideo;
  if (!v || v.pt !== 'gdrive' || _opusShotBusy.has(id)) return { n: 0 };
  const todo = _opusShotTodo(v); if (!todo.length) return { n: 0 };
  // 知らせは字幕生成と同じ左下の帯（kind opusph・v53.295・オーナー「このメッセージもうざい」。前は画面の真ん中の大きなお知らせ）。
  // 「元に戻す」の帯が出ている間は進み具合を出さない（帯が2つになると「元に戻す」が一覧の中に隠れるため）。最後の知らせはそれが消えてから
  const J = window.wkAiJobs, t0 = Date.now(), HEAD = '解説ノート（Opus）の写真を選んでいます';
  const run = label => { if (!_opusUndoUp()) J?.set('opusph', { phase: 'run', head: HEAD, label, title: '', start: t0, go: '', onGo: null }); };
  const say = m => J?.set('opusph', { phase: 'fail', head: '解説ノート（Opus）の写真を入れられませんでした', label: m, title: '', go: '' });
  if (!pick || !mk) { say('写真を選ぶ部品が読み込めていません（再読み込みしてください）'); return { n: 0, error: 'kit' }; }
  _opusShotBusy.add(id);
  let vel = null, n = 0, k = 0;
  try {
    run(`${todo.length}か所・動画を読み込んでいます`);
    vel = await mk(v, token).catch(() => null);
    if (!vel) { say('動画を読み込めなかったので、写真を入れられませんでした（次に開いたときにもう一度試します）'); return { n: 0, error: 'video' }; }
    let miss = 0, stop = '', waitSaid = false;
    const dur = Number(vel.duration) || Number(v.duration) || 0;
    for (const t of todo) {
      if (window.openVPanelId !== id) { stop = 'closed'; break; }   // パネルを閉じた・ほかの動画にした → 残りは次に開いたとき
      ++k; run(`${k}/${todo.length}`);
      let r = null; try { r = await pick(vel, t.sec, dur, t.s); } catch (e) { console.warn('[opusnote] 写真:', e); }
      _opusShotTried.add(id + '|' + t.key);
      if (!r || !r.canvas) { miss++; continue; }
      const c = r.canvas, tc = document.createElement('canvas'), sc = Math.min(1, 320 / Math.max(c.width, c.height));
      tc.width = Math.round(c.width * sc); tc.height = Math.round(c.height * sc); tc.getContext('2d').drawImage(c, 0, 0, tc.width, tc.height);
      const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.75)); if (!blob) continue;
      // 入れるのは、その動画のパネルが開いていて、メモに入力していないとき（入力中は終わるまで待つ）
      let cur = null;
      for (;;) {
        if (window.openVPanelId !== id) break;
        cur = document.getElementById('vp-memo-' + id);
        if (cur && !cur.contains(document.activeElement)) break;
        if (!waitSaid) { waitSaid = true; run('メモの入力が終わったら（メモの外を押したら）入れます'); }
        cur = null; await _opusWait(1500);
      }
      if (!cur || !window.snapAddBlob) { stop = cur ? 'snap' : 'closed'; if (cur) say('スナップショットの保存先が使えないので、写真を入れられませんでした'); break; }
      const find = root => _opusHeads(root).find(x => x.key === t.key) || null;
      const box = document.createElement('div'); box.innerHTML = _memoToHtml(v.memo || '');
      const f = find(box); if (!f || (f.mark || f.h).hasAttribute('data-opus-ph')) continue;   // 見出しを消した・もう入っている
      let snapId = null; try { snapId = await window.snapAddBlob(id, blob, r.t, ''); } catch (_) {}
      if (!snapId) continue;
      const row = `<div class="${t.v2 ? 'op-shot' : 'memo-sum-tx'}">${_thumbHtml(snapId, r.t, tc.toDataURL('image/jpeg', 0.5), 'block')}</div>`;
      (f.mark || f.h).setAttribute('data-opus-ph', '1'); f.h.insertAdjacentHTML('afterend', row);
      v.memo = box.innerHTML;   // 見出しの印と写真の行を足しただけ（ほかの行は変えない）
      const ch = find(cur); if (ch) { (ch.mark || ch.h).setAttribute('data-opus-ph', '1'); ch.h.insertAdjacentHTML('afterend', row); }
      _bindTsLinks(cur); autoSaveVp(id); n++;
    }
    if (n) { const ss = document.getElementById('vp-snap-section-' + id); if (ss && window.initSnapshotSection) window.initSnapshotSection(id, ss); }
    if (stop === 'closed') J?.clear('opusph');
    else if (stop !== 'snap') { for (let w = 0; w < 40 && _opusUndoUp(); w++) await _opusWait(1000); J?.set('opusph', { phase: 'done', head: `解説ノート（Opus）の写真を${n}枚入れました`, label: miss ? `${miss}か所はコマを撮れませんでした` : '', title: '', go: '', ttl: 20000 }); }
    return { n, miss };
  } finally {
    if (vel) { try { vel.pause(); vel.removeAttribute('src'); vel.load(); vel.remove(); } catch (_) {} }
    _opusShotBusy.delete(id);
  }
}
const _opusWait = ms => new Promise(r => setTimeout(r, ms));
const _opusUndoUp = () => !!(window.wkAiJobs?.get('opus')?.undo || document.querySelector('#toast.show .toast-undo-btn'));
// 写真の行（.op-shot）と写真済みの印を除いたメモ（元に戻すとき、後から入った写真だけの違いは「メモが変わった」に数えない）
function _opusNoShots(x) {
  const d = document.createElement('div'); d.innerHTML = _memoToHtml(x || '');
  d.querySelectorAll('.op-note .op-shot').forEach(n => n.remove()); d.querySelectorAll('.op-note [data-opus-ph]').forEach(n => n.removeAttribute('data-opus-ph'));
  return d.innerHTML;
}
// 前に入った解説ノート（Opus）の、表と場面の区間の見た目だけを今の形に直す（2026-12-12・オーナー「表のつもり？」「毎回改行しろ」）。
// 対象は題（.memo-sum-t[data-opus]）から次の題までの、AI が入れた行（.memo-sum-tx）だけ。文字は1文字も消さない・変えない（並べ方だけ）:
//   ① 「A ｜ B」の行が続く所 → 本物の表（先頭が <b> だけの行は見出しの行）。リンク・写真のある行は対象にしない
//   ② 1行に並んだ場面の区間（行の頭が時刻の札・札と札のあいだが「&nbsp;&nbsp;」）→ 札ごとに1行
// 何か直したら true
// 同じループを1つのノートに2回出さない（v53.343・2026-12-23 オーナー「同じループを何度も何度も出すな。1回の解説で終わらせろ」）。
// xs: [{ a, b, k（動画の印・無ければ同じ動画）, keep（手で直したもの＝必ず残す） }]。残すものの番号の Set を返す。
// 長いものから順に残し、自分の半分以上がもう残したループに入っているものは出さない（同じ長さなら先に出てくる方を残す）
function _opusUniqLoops(xs) {
  const kept = new Set(), by = new Map();
  xs.map((x, i) => ({ x, i })).sort((p, q) => (q.x.keep ? 1 : 0) - (p.x.keep ? 1 : 0) || (q.x.b - q.x.a) - (p.x.b - p.x.a) || p.i - q.i).forEach(({ x, i }) => {
    const k = x.k == null ? '' : String(x.k); if (!by.has(k)) by.set(k, []);
    const iv = by.get(k); let cov = 0, at = x.a;
    iv.slice().sort((p, q) => p.a - q.a).forEach(y => { const s = Math.max(at, y.a), e = Math.min(x.b, y.b); if (e > s) { cov += e - s; at = e; } });
    if (!x.keep && cov >= (x.b - x.a) / 2) return;
    kept.add(i); iv.push({ a: x.a, b: x.b });
  });
  return kept;
}
// 解説ノート（Opus）のループのまとめ方。
// v53.321 は「ループが短過ぎる」を直すのに、ノート全部のパートの区間を2分までつなぎ、どのパートのリンクもその大きな区間に書き換えていた。
// 実物18本で同じループが4〜9個ずつ並んだ（12分30秒の動画で32個のうち中身は7種類）。いまは
//   ① つなぐのは同じパートの中だけ（間が10秒以内・2分まで。名前は2つまで＋ほかN件）。ほかのパートの区間には広げない
//   ② ノート全体で同じループは1回だけ（_opusUniqLoops）。前に広げられたノートも、開いたときに2つ目からを消す
// 対象はパート（.op-sec）の札だけ＝実演の回の札は、パートに同じ区間があるときだけ消す。2分を超える札・手で直した札（data-op-ed）は書き換えない。
// 手で直していないブロック（入れたときの指紋のまま）は指紋も今の形にする＝作り直しで入れ替わる。変えたら true
function _opusMergeLoops(root) {
  let any = false;
  const blocks = root.matches && root.matches('.op-note') ? [root] : [...root.querySelectorAll('.op-note')];
  blocks.forEach(bk => {
    if (bk.classList.contains('op-theme')) return;
    let ch = false;
    const fpOk = bk.dataset.opusFp && bk.dataset.opusFp === _opusFp(bk);
    const rng = a => { const x = Number(a.dataset.sec), y = Number(a.dataset.end); return isFinite(x) && isFinite(y) && y > x ? { a: x, b: y } : null; };
    const all = () => [...bk.querySelectorAll('.op-sec a.op-chip.ts-loop[data-sec][data-end]')];
    const drop = a => { const box = a.parentNode; a.remove(); if (box.matches('.op-chips') && !box.querySelector('a')) box.remove(); ch = true; };
    const groups = new Map();
    all().forEach((el, i) => {
      const r = rng(el); if (!r || r.b - r.a > 120 || el.hasAttribute('data-op-ed')) return;
      const key = el.closest('.op-ngl') || el.closest('.op-sec'); if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ el, i, a: r.a, b: r.b });
    });
    groups.forEach(g => {
      const out = [];
      g.sort((p, q) => p.a - q.a || p.b - q.b).forEach(x => { const l = out[out.length - 1]; if (l && x.a - l.b <= 10 && Math.max(l.b, x.b) - l.a <= 120) { l.b = Math.max(l.b, x.b); l.xs.push(x); } else out.push({ a: x.a, b: x.b, xs: [x] }); });
      out.filter(c => c.xs.length > 1).forEach(c => {
        const labs = []; c.xs.forEach(x => { const t = (x.el.querySelector('span')?.textContent || '').trim(); if (t && !labs.includes(t)) labs.push(t); });
        const one = c.xs.reduce((p, q) => q.i < p.i ? q : p).el;
        c.xs.forEach(x => { if (x.el !== one) drop(x.el); });
        one.dataset.sec = c.a; one.dataset.end = c.b; ch = true;
        one.innerHTML = `<b>${_fmtSec(c.a)}–${_fmtSec(c.b)}</b>` + (labs.length ? ` <span>${labs.slice(0, 2).join(' ／ ').replace(/&/g, '&amp;').replace(/</g, '&lt;')}${labs.length > 2 ? ` ほか${labs.length - 2}件` : ''}</span>` : '');
      });
    });
    const els = all().filter(rng), kept = _opusUniqLoops(els.map(el => Object.assign(rng(el), { keep: el.hasAttribute('data-op-ed') })));
    els.forEach((el, i) => { if (!kept.has(i)) drop(el); });
    const now = new Set(all().map(el => el.dataset.sec + '_' + el.dataset.end));
    [...bk.querySelectorAll(':scope > .op-chips a.op-chip.ts-loop[data-sec][data-end]:not([data-op-ed])')].forEach(el => { if (now.has(el.dataset.sec + '_' + el.dataset.end)) drop(el); });
    if (ch) { any = true; if (fpOk) bk.setAttribute('data-opus-fp', _opusFp(bk)); }
  });
  return any;
}
// パートの最後にまとまっているループのリンクを、その場面を説明している段落のすぐ後ろへ移す（v53.323・オーナー「文章の塊のあとにループの塊、
// これじゃあつながりがわかんねーじゃん。説明のあとに対応する動画のリンク」「オーダーノートも同じ仕様にしろ」）。
// 段落はリンクの名前と言葉（2文字ずつ）がいちばん重なるもの（同じなら前の方）。重なりが無いリンクは今の場所のまま。
// 前に入った解説ノートは、開いたときに1回（入力中でないとき）。手で直していないブロックは指紋も今の形にする（_opusMergeLoops と同じ）
const _opusBg = t => { const x = String(t || '').replace(/[\s、。・／\/（）()「」『』〜~\-–—:：,.!?！？]/g, ''), o = new Set(); for (let i = 0; i < x.length - 1; i++) o.add(x.slice(i, i + 2)); return o; };
function _opusPlaceLoops(root) {
  let any = false;
  const blocks = root.matches && root.matches('.op-note') ? [root] : [...root.querySelectorAll('.op-note')];
  blocks.forEach(bk => {
    if (bk.classList.contains('op-theme') || bk.dataset.opForm === 'scene') return;
    const fpOk = bk.dataset.opusFp && bk.dataset.opusFp === _opusFp(bk);
    let ch = false;
    bk.querySelectorAll(':scope > .op-sec:not(.op-ng)').forEach(sec => {
      const ps = [...sec.querySelectorAll(':scope > .op-p')]; if (!ps.length) return;
      const bgs = ps.map(p => _opusBg(p.textContent));
      const tails = [...sec.querySelectorAll(':scope > .op-chips')].filter(g => !(g.previousElementSibling && g.previousElementSibling.matches('.op-p')));
      tails.forEach(g => [...g.querySelectorAll(':scope > a.op-chip')].forEach(a => {
        const lb = _opusBg(a.querySelector('span')?.textContent || ''); if (!lb.size) return;
        let best = -1, bs = 0; bgs.forEach((B, i) => { let n = 0; lb.forEach(x => { if (B.has(x)) n++; }); if (n > bs) { bs = n; best = i; } });
        if (best < 0) return;
        const p = ps[best]; let box = p.nextElementSibling;
        if (!(box && box.matches('.op-chips'))) { box = document.createElement('div'); box.className = 'op-chips'; p.after(box); }
        box.appendChild(a); ch = true;
      }));
      tails.forEach(g => { if (!g.querySelector('a')) g.remove(); });
    });
    if (ch) { any = true; if (fpOk) bk.setAttribute('data-opus-fp', _opusFp(bk)); }
  });
  return any;
}
function _opusUpgradeOld(root) {
  let ch = false, inOpus = false;
  const kids = [...root.children];
  const isTblRow = el => el.matches('.memo-sum-tx') && !el.querySelector('table, a, img') && / ｜ /.test(el.textContent)
    && (el.children.length === 0 || (el.children.length === 1 && el.firstElementChild.tagName === 'B' && el.firstElementChild.textContent === el.textContent));
  for (let i = 0; i < kids.length; i++) {
    const el = kids[i];
    if (el.matches('.memo-sum-t')) { inOpus = !!el.dataset.opus; continue; }
    if (!inOpus || el.parentNode !== root) continue;
    if (isTblRow(el)) {
      const run = [el]; while (i + 1 < kids.length && isTblRow(kids[i + 1])) run.push(kids[++i]);
      const cell = (s, tag) => `<${tag}>${s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</${tag}>`;
      const row = (x, tag) => `<tr>${x.textContent.split(' ｜ ').map(s => cell(s, tag)).join('')}</tr>`;
      const hd = run[0].children.length === 1 ? run.shift() : null;
      if (!run.length) continue;
      const box = document.createElement('div'); box.className = 'memo-sum-tx';
      box.innerHTML = `<table class="memo-tbl">${hd ? `<thead>${row(hd, 'th')}</thead>` : ''}<tbody>${run.map(x => row(x, 'td')).join('')}</tbody></table>`;
      (hd || run[0]).before(box); (hd ? [hd, ...run] : run).forEach(x => x.remove()); ch = true; continue;
    }
    if (el.matches('.memo-sum-tx') && !el.classList.contains('memo-clip')) {
      const nodes = [...el.childNodes]; const links = nodes.filter(n => n.nodeType === 1 && n.matches('a.ts-link'));
      if (links.length < 2 || nodes[0] !== links[0]) continue;
      // 札の前の文字が「&nbsp;&nbsp;」で終わっていること（前の形の区切り）。段落の中の時刻は対象にしない
      if (!links.slice(1).every(a => { const p = a.previousSibling; return p && p.nodeType === 3 && /  $/.test(p.textContent); })) continue;
      const lines = []; nodes.forEach(n => { if (n.nodeType === 1 && n.matches('a.ts-link')) lines.push([]); lines[lines.length - 1].push(n); });
      lines.forEach(ns => { const d = document.createElement('div'); d.className = 'memo-sum-tx memo-clip';
        const last = ns[ns.length - 1]; if (last && last.nodeType === 3) last.textContent = last.textContent.replace(/ +$/, '');
        ns.forEach(n => d.appendChild(n)); el.before(d); });
      el.remove(); ch = true;
    }
  }
  return ch;
}
// ── 解説ノート（Opus）の今の形（今の決定 2026-12-12）──
// ページが返す形: title／lead／who／runs／sections（name・shot・body・table・clips）／pitfalls／check／unclear（時刻は "m:ss" の文字）。
// メモには、ひとまとまりのブロック（div.op-note）1つとして描く。見た目の見本はオーナーが渡したラッソーXの解説ノートのページ。
// 時刻はここで秒に直す。動画の長さより後ろ・終わりが始まりより前の区間は、札（押せる時刻）を出さない（文は残す）。
// 場面写真は入れない。shot は札にしない（【メモへの描き方】に shot は無い）。
function _opusRange(a, b, dur) {
  const x = _opusSec(a); if (x == null) return null;
  const y = b == null || b === '' ? null : _opusSec(b);
  if (dur && x > dur) return null;
  if (y != null && (y < x || (dur && y > dur))) return null;
  return { a: x, b: y };
}
// ブロックの中身の指紋（手で直したかどうかを見分ける）。文字だけを見る（開閉・空白の違いは見ない）
function _opusFp(el) {
  const s = (el.textContent || '').replace(/[\s ​]+/g, '');
  let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36) + '.' + s.length;
}
function _opusNoteV2Html(pack, item, fid, opt) {
  const o = opt || {};
  const e = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const n = item && item.note || {};
  const dur = Number(item.dur || pack.dur) || 0;
  let dropped = 0;
  // {{…}}＝講師が言っていない AI の補足（点線の下線・かっこは出さない）・**…**＝強調
  const mark = s => e(s).replace(/\{\{([\s\S]+?)\}\}/g, '<span class="memo-add">$1</span>').replace(/\*\*([\s\S]+?)\*\*/g, '<b>$1</b>');
  const chip = (a, b, label) => {
    const r = _opusRange(a, b, dur);
    if (!r) { if (_opusSec(a) != null) dropped++; return ''; }   // 時刻として読めたのに出さなかったものだけ数える
    const loop = r.b != null && r.b > r.a;
    return `<a class="ts-link${loop ? ' ts-loop' : ''} op-chip" contenteditable="false" data-sec="${r.a}"${loop ? ` data-end="${r.b}"` : ''}><b>${_fmtSec(r.a)}${loop ? '–' + _fmtSec(r.b) : ''}</b>${label ? ` <span>${e(label)}</span>` : ''}</a>`;
  };
  const chips = arr => { const h = (Array.isArray(arr) ? arr : []).filter(Array.isArray).map(c => chip(c[0], c[1], c[2])).join(''); return h ? `<div class="op-chips">${h}</div>` : ''; };
  const cells = r => (Array.isArray(r) ? r : r && Array.isArray(r.c) ? r.c : []).map(c => mark(c));
  const table = t => !(t && Array.isArray(t.rows) && t.rows.length) ? '' : `<div class="op-tblw"><table class="memo-tbl op-tbl">`
    + (Array.isArray(t.cols) && t.cols.some(c => String(c || '').trim()) ? `<thead><tr>${cells(t.cols).map(c => `<th>${c}</th>`).join('')}</tr></thead>` : '')
    + `<tbody>${t.rows.map(r => `<tr>${cells(r).map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const paras = s => String(s == null ? '' : s).split(/\n+/).map(t => t.trim()).filter(Boolean).map(t => `<div class="op-p">${mark(t)}</div>`).join('');
  const L = [];
  const secs0 = (Array.isArray(n.sections) ? n.sections : []).filter(s => s && typeof s === 'object');
  const scene = n.form === 'scene' || secs0.some(s => 'chapter' in s || 'core' in s);   // 場面の形（下の 5a）
  // 1. 題  2. lead  3. who  4. runs（場面の形では出さない＝同じループが場面にもある）
  L.push(`<div class="op-h1">📘 ${e(n.title || '解説ノート（Opus）')}</div>`);
  if (n.lead) L.push(`<div class="op-lead">${paras(n.lead)}</div>`);
  if (n.who) { const w = String(n.who).replace(/^\s*この動画の立ち位置[：:]\s*/, ''); L.push(`<div class="op-who">この動画の立ち位置：${mark(w)}</div>`); }
  if (!scene && Array.isArray(n.runs) && n.runs.length) L.push(chips(n.runs));
  if (/\{\{[\s\S]+?\}\}/.test(JSON.stringify(n))) L.push(`<div class="op-legend"><span class="memo-add">点線の下線</span>は、講師が言っていない AI の補足です。</div>`);
  // 5a. 場面の形（v53.343・頼み方の文が "form":"scene" を返させる・オーナー「この形で」「基本は時系列」2026-12-23）:
  // 動画が主役・文は補完。動画の順に、1つの場面＝解説1つ＋ループ1つ。離れた所で同じ話をしていれば、最初の場面にループが2つ以上並ぶことがある。
  // AI が順番を崩しても・同じ区間を2回返しても、ここで直す: 場面は始まりの時刻の順に並べる／中身の半分以上が前に出たループは出さない／
  // 重なりが残れば後ろのループの始まりを前のループの終わりにそろえる。リンクには手で直した印と同じ data-op-ed を付ける＝前の版のアプリが開いても区間を広げない
  if (scene) {
    const secs = secs0.map((s, i) => {
      const cs = (Array.isArray(s.clips) ? s.clips : []).filter(Array.isArray).map(c => { const r = _opusRange(c[0], c[1], dur); if (!r && _opusSec(c[0]) != null) dropped++; return r; }).filter(r => r && r.b != null && r.b > r.a).sort((p, q) => p.a - q.a);
      const j = []; cs.forEach(c => { const l = j[j.length - 1]; if (l && c.a - l.b <= 10) l.b = Math.max(l.b, c.b); else j.push({ a: c.a, b: c.b }); });
      return { s, cs: j, i };
    });
    // ループの無い場面は、shot の時刻、それも無ければ前の場面のすぐ後ろ
    let at = 0; secs.forEach(x => { const sh = x.cs[0] ? x.cs[0].a : _opusSec(x.s.shot); x.at = sh == null ? at : sh; at = x.at; });
    secs.sort((p, q) => p.at - q.at || p.i - q.i);
    const flat = secs.flatMap(x => x.cs), kept = _opusUniqLoops(flat), ok = new Set(flat.filter((_, i) => kept.has(i)));
    let end = 0; [...ok].sort((p, q) => p.a - q.a).forEach(c => { if (c.a < end) c.a = end; if (c.b <= c.a) ok.delete(c); else end = Math.max(end, c.b); });
    const len = d => (d >= 60 ? Math.floor(d / 60) + '分' : '') + (d % 60 || d < 60 ? (d % 60) + '秒' : '');
    let chap = '';
    secs.forEach(({ s, cs }) => {
      const c0 = String(s.chapter || '').trim(); if (c0 && c0 !== chap) { chap = c0; L.push(`<div class="op-ch">${e(c0)}</div>`); }
      const sh = _opusRange(s.shot, null, dur) || cs[0], lk = cs.filter(c => ok.has(c)).map(c => `<a class="ts-link ts-loop op-chip" contenteditable="false" data-op-ed="1" data-sec="${c.a}" data-end="${c.b}"><b>${_fmtSec(c.a)}–${_fmtSec(c.b)}</b> <i class="op-len">${len(c.b - c.a)}</i></a>`).join('');
      L.push(`<div class="op-sec${s.core === true ? ' op-core' : ''}"${sh ? ` data-shot="${sh.a}"` : ''}><div class="op-h2">${e(s.name || '')}</div>${s.core === true ? '<div class="op-core-l">この動画の中心</div>' : ''}${paras(s.body)}${table(s.table)}${lk ? `<div class="op-chips">${lk}</div>` : ''}</div>`);
    });
  }
  // 5. パートごとに: name・body（段落のまま）・table・clips（全部）
  if (!scene) (Array.isArray(n.sections) ? n.sections : []).forEach(s => {
    if (!s || typeof s !== 'object') return;
    // 場面写真は後から入れる（_opusShots・Drive の動画だけ）。どこから選ぶかの時刻を data-shot に持つ（動画の長さの外なら持たない）
    const sh = _opusRange(s.shot, null, dur);
    // ループのリンクは、その場面を説明している段落のすぐ後ろ（v53.323・オーナー「オーダーノートも同じ仕様にしろ。横断ノート」＝テーマの解説ノートと同じ）。
    // 4つ目の欄に段落の番号（1から）があればそこ。無いもの（前の版の返事）はパートの最後に置いて、_opusPlaceLoops が言葉の重なりで段落の後ろへ移す
    const ps = String(s.body == null ? '' : s.body).split(/\n+/).map(t => t.trim()).filter(Boolean);
    const cl = (Array.isArray(s.clips) ? s.clips : []).filter(Array.isArray);
    const pi = c => { const k = parseInt(String(c[3] == null ? '' : c[3]).replace(/[^\d]/g, ''), 10); return k >= 1 && k <= ps.length ? k - 1 : -1; };
    L.push(`<div class="op-sec"${sh ? ` data-shot="${sh.a}"` : ''}><div class="op-h2">${e(s.name || '')}</div>${ps.map((t, i) => `<div class="op-p">${mark(t)}</div>${chips(cl.filter(c => pi(c) === i))}`).join('')}${table(s.table)}${chips(cl.filter(c => pi(c) < 0))}</div>`);
  });
  // 6. 講師が挙げた失敗（空なら見出しごと出さない）
  const pits = (Array.isArray(n.pitfalls) ? n.pitfalls : []).map(x => Array.isArray(x) ? x : [String(x || '')]).filter(x => String(x[0] || '').trim());
  if (pits.length) L.push(`<div class="op-sec op-ng"><div class="op-h2">講師が挙げた失敗</div>${pits.map(x => `<div class="op-ngl">${mark(x[0])}${scene ? '' : chip(x[1], x[2])}</div>`).join('')}</div>`);
  // 7. 理解チェック（答えは開くと見える）
  const cks = (Array.isArray(n.check) ? n.check : []).map(q => Array.isArray(q) ? q : q && typeof q === 'object' ? [q.q, q.a] : null).filter(q => q && String(q[0] || '').trim());
  if (cks.length) L.push(`<div class="op-sec"><div class="op-h2">理解チェック</div>${cks.map(q => `<details class="op-q"><summary>${mark(q[0])}</summary><div class="op-p">${mark(q[1] || '')}</div></details>`).join('')}</div>`);
  // 8. 字幕で聞き取れていなかった所（空なら出さない）
  const unk = (Array.isArray(n.unclear) ? n.unclear : []).filter(Array.isArray);
  if (unk.length) L.push(`<div class="op-sec"><div class="op-h2">字幕で聞き取れていなかった所</div><div class="op-tblw"><table class="memo-tbl op-tbl op-unk"><thead><tr><th>時刻</th><th>字幕の言葉</th><th>どう読んだか</th></tr></thead><tbody>${unk.map(u => { const c = chip(u[0], null); return `<tr><td>${c || (_opusSec(u[0]) == null ? e(u[0] || '') : '')}</td><td>${e(u[1] || '')}</td><td>${mark(u[2] || '')}</td></tr>`; }).join('')}</tbody></table></div></div>`);
  // 9. 最後に小さく: モデル・作った日時・料金（と時間・トークン）
  const at = item.at || pack.at; let when = '';
  try { when = at ? new Date(at).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) + '（日本時間）' : ''; } catch (_) {}
  const whole = !(item.a > 0) && item.b == null;
  const ft = [
    whole ? '' : `範囲 ${_fmtSec(Number(item.a) || 0)}–${item.b != null ? _fmtSec(Number(item.b)) : '最後'}${item.label ? '（' + e(item.label) + '）' : ''}`,
    `モデル ${e(item.model || '不明')}${item.effort ? '・考える量 ' + e(item.effort) : ''}`,
    when ? `作成 ${e(when)}` : '',
    '料金 Claude のプランの使用量に含まれます（1回ごとのトークン数・料金はページから分かりません）',
    item.sec != null ? `かかった時間 ${Number(item.sec) || 0}秒` : '',
    item.inChars ? `渡した文 ${Number(item.inChars)}文字・返事 ${Number(item.outChars) || 0}文字` : '',
    o.tplMatch === true ? '頼み方の文 prompts/ainote-opus.txt と一致' : o.tplMatch === false ? '頼み方の文 今の prompts/ainote-opus.txt と違う' : '',
    item.parts > 1 ? `${Number(item.parts)}回に分けて作成` : '',
    item.truncated ? '返事が長さの上限で途中まで' : '',
    dropped ? `動画の長さの外などで出さなかった時刻 ${dropped}` : '',
  ].filter(Boolean).join('・');
  L.push(`<div class="op-ft">${ft}</div>`);
  return `<div class="op-note" data-opus="${e(fid)}" data-opus-vid="${e(pack.vid || '')}" data-opus-r="${_opusRKey(item)}"${scene ? ' data-op-form="scene"' : ''}>${L.join('')}</div>`;
}
// 範囲の印（同じ動画でも範囲ごとに別のブロック。作り直しは同じ範囲のブロックだけ入れ替える）。印の無い前のブロックは動画全体
const _opusRKey = it => `${Math.round(Number(it && it.a) || 0)}_${it && it.b != null ? Math.round(Number(it.b)) : 'end'}`;
const _opusRStart = rk => { const n = parseInt(String(rk || '').split('_')[0], 10); return isFinite(n) ? n : 0; };
const _opusSameR = (c, vid, rk) => c.matches('.op-note') && c.dataset.opusVid === vid && (c.dataset.opusR || '0_end') === rk;
async function _opusSha(t) {
  try { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(t))); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); } catch (_) { return ''; }
}
// 今の形のブロックをメモに入れる。memoEl はメモ（v.memo を読んだもの）。作り直し＝同じ動画の前のブロックで、入れたときのまま（指紋が同じ）のものだけ入れ替える。
// 手で直してあるブロックは残し、新しいものは最後に足す。返り値 { how: 'replace'|'add', kept }
function _opusPutBlock(memoEl, html, vid) {
  const tpl = document.createElement('div'); tpl.innerHTML = html;
  const nb = tpl.firstElementChild; if (!nb) return null;
  _opusMergeLoops(nb); _opusPlaceLoops(nb); nb.setAttribute('data-opus-fp', _opusFp(nb));
  const rk = nb.dataset.opusR || '0_end';
  const olds = [...memoEl.children].filter(c => _opusSameR(c, vid, rk));
  const same = olds.filter(c => c.dataset.opusFp && c.dataset.opusFp === _opusFp(c));
  if (same.length) { same[0].replaceWith(nb); same.slice(1).forEach(c => c.remove()); return { how: 'replace', kept: olds.length - same.length }; }
  if (memoEl.lastElementChild && !memoEl.lastElementChild.matches('.op-note')) memoEl.insertAdjacentHTML('beforeend', '<div><br></div>');
  memoEl.appendChild(nb);
  return { how: 'add', kept: olds.length };
}
// パートの写真を手で差し替える（v53.228 の「この場面をサムネにする」と同じ: 動画パネルで再生中のコマ・Drive の動画だけ・オーナーだけ）。
// 入れるのはそのパートの見出しのすぐ下の .op-shot だけ（前の写真の行があれば置き換える・無ければ足す）。前のスナップショットは消さない。
// 直後の「元に戻す」は、そのパートの写真が今入れたままのときだけ前の写真（無ければ写真なし）に戻す。メモに入力中は入れない。
async function _opusSetShot(id, h2) {
  const v = (window.videos || []).find(x => x.id === id);
  if (!v || v.pt !== 'gdrive' || !window._vpAiKit?.isOwner?.()) return { ok: false };
  const secEl = h2 && h2.closest('.op-sec'), nEl = secEl && secEl.closest('.op-note');
  if (!secEl || !nEl) return { ok: false };
  const fid = nEl.dataset.opus, j = [...nEl.children].indexOf(secEl);
  const g = await window._vpNoteKit?.liveGrab?.(v, 960);
  if (!g || !g.canvas) { window.toast?.('今のコマを撮れませんでした。動画を一度再生してから押してください', 6000); return { ok: false }; }
  const c = g.canvas, tc = document.createElement('canvas'), sc = Math.min(1, 320 / Math.max(c.width, c.height));
  tc.width = Math.round(c.width * sc); tc.height = Math.round(c.height * sc); tc.getContext('2d').drawImage(c, 0, 0, tc.width, tc.height);
  const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.75));
  const t = Math.round(Number(g.t) * 10) / 10;
  let snapId = null; try { snapId = blob && window.snapAddBlob ? await window.snapAddBlob(id, blob, t, '') : null; } catch (_) {}
  if (!snapId) { window.toast?.('写真を保存できませんでした（解説が作り直されたか、通信に失敗しました）', 7000); return { ok: false }; }
  const cur = document.getElementById('vp-memo-' + id);
  if (window.openVPanelId !== id || !cur || cur.contains(document.activeElement)) { window.toast?.('メモに入力中なので入れませんでした', 6000); return { ok: false }; }
  const find = root => { const n = [...root.children].find(x => x.matches('.op-note') && x.dataset.opus === fid && x.dataset.opusVid === id); const s = n && n.children[j]; return s && s.matches('.op-sec') ? s : null; };
  const box = document.createElement('div'); box.innerHTML = _memoToHtml(v.memo || '');
  const s = find(box), h = s && s.querySelector(':scope > .op-h2');
  if (!h) { window.toast?.('写真を保存できませんでした（解説が作り直されたか、通信に失敗しました）', 7000); return { ok: false }; }
  const old = s.querySelector(':scope > .op-shot'), prev = old ? old.outerHTML : null;
  const row = `<div class="op-shot">${_thumbHtml(snapId, t, tc.toDataURL('image/jpeg', 0.5), 'block')}</div>`;
  if (old) old.outerHTML = row; else h.insertAdjacentHTML('afterend', row);
  s.setAttribute('data-opus-ph', '1');
  v.memo = box.innerHTML; cur.innerHTML = v.memo; _bindTsLinks(cur); autoSaveVp(id);
  const back = () => {
    const c0 = document.getElementById('vp-memo-' + id);
    if (c0 && c0.contains(document.activeElement)) { window.toast?.('メモに入力中なので戻せませんでした', 6000); return; }
    const b2 = document.createElement('div'); b2.innerHTML = _memoToHtml(v.memo || '');
    const s2 = find(b2), now = s2 && s2.querySelector(':scope > .op-shot img.snap-ref');
    if (!now || now.dataset.snapId !== String(snapId)) { window.toast?.('戻せませんでした（その後に変わっています）', 6000); return; }
    const sh = s2.querySelector(':scope > .op-shot');
    if (prev) sh.outerHTML = prev; else sh.remove();
    v.memo = b2.innerHTML; if (c0) { c0.innerHTML = v.memo; _bindTsLinks(c0); }
    autoSaveVp(id); window.toast?.('↩ 前の写真に戻しました', 4000);
  };
  (window.toastUndo || window.toast)?.('📷 このパートの写真を変えました', back, '元に戻す');
  return { ok: true, snapId, t };
}
window.vpOpusSetShot = _opusSetShot;
// 解説メモのループのリンクを直す（v53.334・オーナー決定 mock-opus-loop-edit.html の A「ループを作るのと同じカード」）。
// 書くのは押したリンク1つの data-sec・data-end・見える文字（時刻と名前）と、手で直した印 data-op-ed だけ。メモのほかは1文字も変えない。
// 印があるリンクは、開いたときのまとめ直し（_opusMergeLoops）で区間を書き換えない。文字が変わるので、このブロックは手で直したもの扱い（作り直しで入れ替わらない）。
// 保存の直後は「元に戻す」（そのリンクが今も直したときのままなら前の区間・名前・印に戻す）
function _opusLoopEdit(id, chip) {
  const v = (window.videos || []).find(x => x.id === id), nEl = chip && chip.closest('.op-note');
  if (!v || !nEl) return;
  const fid = nEl.dataset.opus, chips = n => [...n.querySelectorAll('a.op-chip.ts-loop[data-sec][data-end]')];
  const j = chips(nEl).indexOf(chip); if (j < 0) return;
  const st = c => ({ sec: c.getAttribute('data-sec'), end: c.getAttribute('data-end'), html: c.innerHTML, ed: c.getAttribute('data-op-ed') });
  const was = st(chip), name = (chip.querySelector('span')?.textContent || chip.closest('.op-sec')?.querySelector('.op-h2')?.textContent || '').trim();
  const find = root => { const n = [...root.querySelectorAll('.op-note')].find(x => x.dataset.opus === fid && x.dataset.opusVid === id); return n ? chips(n)[j] || null : null; };
  const same = (c, x) => c && c.getAttribute('data-sec') === x.sec && c.getAttribute('data-end') === x.end && c.innerHTML === x.html;
  const apply = (from, to, msg) => {
    const cur = document.getElementById('vp-memo-' + id);
    if (cur && cur.contains(document.activeElement)) { window.toast?.('メモに入力中なので書き換えませんでした', 6000); return false; }
    const box = document.createElement('div'); box.innerHTML = _memoToHtml(v.memo || '');
    const c = find(box);
    if (!same(c, from)) { window.toast?.(msg, 6000); return false; }
    c.setAttribute('data-sec', to.sec); c.setAttribute('data-end', to.end); c.innerHTML = to.html;
    if (to.ed) c.setAttribute('data-op-ed', to.ed); else c.removeAttribute('data-op-ed');
    v.memo = box.innerHTML;
    if (cur && window.openVPanelId === id) { cur.innerHTML = v.memo; _bindTsLinks(cur); }
    autoSaveVp(id); return true;
  };
  window.wkDrillCardFor?.({
    vid: id, title: name, a: Number(was.sec), b: Number(was.end), head: '解説のループを直す',
    onSave: r => {
      if (!(r.b > r.a)) return;
      const nm = String(r.title || '').trim();
      const e = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const to = { sec: String(r.a), end: String(r.b), html: `<b>${_fmtSec(Math.round(r.a))}–${_fmtSec(Math.round(r.b))}</b>${nm ? ` <span>${e(nm)}</span>` : ''}`, ed: '1' };
      if (!apply(was, to, '書き換えられませんでした（解説が作り直されたか、その後に変わっています）')) return;
      const back = () => { if (apply(to, was, '戻せませんでした（その後に変わっています）')) window.toast?.('↩ 前のループに戻しました', 4000); };
      (window.toastUndo || window.toast)?.('✔ 解説のループを直しました', back, '元に戻す');
    },
  });
}
window.vpOpusLoopEdit = _opusLoopEdit;
window._vpOpusKit = { merge: _opusMergeLoops, place: _opusPlaceLoops, uniq: _opusUniqLoops, html: _opusMemoHtml, htmlV1: _opusMemoHtmlV1, shots: _opusShots, upgrade: _opusUpgradeOld, v2: _opusNoteV2Html, put: _opusPutBlock, fp: _opusFp };   // 検査で使う
// 結果のファイル1つぶんを、メモ（v.memo）にどう入れるかを決める（v53.299 で切り出し。開いている動画も、開いていない動画の取り込みも同じ決まり）。
// 書かない（返すだけ）: { how: 'add'|'insert'|'replace', kept, memo: 入れた後のメモ, tail: 'add' のとき最後に足した HTML }。入れるものが無ければ null。
// 決まり: 今のメモは消さない・書き換えない。最後に足す／範囲の開始の順の位置に差し込む（v53.298）／同じ範囲で入れたときのままのブロックだけ入れ替える
function _opusMerge(v, id, pack, fid, tplSha) {
  const its = pack.items.filter(it => it && it.note);
  const blocks = its.map(it => _opusNoteV2Html(pack, it, fid, { tplMatch: tplSha && it.tplSha ? it.tplSha === tplSha : null }));
  if (!blocks.length) return null;
  const base = _memoToHtml(v.memo || '');
  const box = document.createElement('div'); box.innerHTML = base;
  let how = 'add', kept = 0, addHtml = '';
  for (const [i, b] of blocks.entries()) {
    const rk = (b.match(/data-opus-r="([^"]*)"/) || [])[1] || '0_end';
    // 結果に replaces（この範囲の前のノートの代わり・例 ["0_750"]）が書いてあれば、その範囲のブロックも同じ所で入れ替える（v53.344）。
    // 範囲つきで作ったノートの隣に全体のノートを足すと、同じ話とループが2つ並ぶため。書いていない結果（ふだんの作成）は今までどおり同じ範囲だけ。手で直したブロックは残す
    for (const c of [...box.children]) {
      if (![].concat(its[i].replaces || []).some(r => r !== rk && _opusSameR(c, id, r))) continue;
      if (c.dataset.opusFp && c.dataset.opusFp === _opusFp(c)) c.dataset.opusR = rk; else kept++;
    }
    const hasOld = [...box.children].some(c => _opusSameR(c, id, rk) && c.dataset.opusFp && c.dataset.opusFp === _opusFp(c));
    if (hasOld) { const r = _opusPutBlock(box, b, id); how = 'replace'; kept += r ? r.kept : 0; }
    else {
      const t = document.createElement('div'); t.innerHTML = b; const nb = t.firstElementChild; _opusMergeLoops(nb); _opusPlaceLoops(nb); nb.setAttribute('data-opus-fp', _opusFp(nb));
      kept += [...box.children].filter(c => _opusSameR(c, id, rk)).length;
      // 範囲の開始の順に並べる（v53.298・オーナー決定 A）: 同じ動画の解説ブロックのうち、開始がこれより後のいちばん前のものの直前に入れる。
      // 無ければ今までどおり最後に足す。間にある自分のメモの行は動かさない（ブロックを1つ差し込むだけ）。範囲の印の無い前のブロックは動画全体＝開始 0
      const st = _opusRStart(rk), later = [...box.children].find(c => c.matches('.op-note') && c.dataset.opusVid === id && _opusRStart(c.dataset.opusR || '0_end') > st);
      if (later) { later.before(nb); if (how === 'add') how = 'insert'; }
      else addHtml += nb.outerHTML;
    }
  }
  if (how === 'replace' || how === 'insert') {   // 入れ替え・差し込んだブロックの外は、元の並びのまま（ほかの行は触らない）
    if (addHtml) box.insertAdjacentHTML('beforeend', addHtml);
    return { how, kept, memo: box.innerHTML, tail: '' };
  }
  // 今のメモの文字列はそのまま、最後に足すだけ
  const sp = base.trim() && !(box.lastElementChild && box.lastElementChild.matches('.op-note')) ? '<div><br></div>' : '';
  return { how, kept, memo: base + sp + addHtml, tail: sp + addHtml };
}
window.vpOpusNoteImport = async function (id) {
  if (!id || _opusBusy.has(id) || !window._vpAiKit?.isOwner?.()) return { ok: false, skipped: true };
  const v = (window.videos || []).find(x => x.id === id); if (!v) return { ok: false, skipped: true };
  const box0 = document.createElement('div'); box0.innerHTML = _memoToHtml(v.memo || '');
  // 前に入った解説の表・場面の区間の見た目を今の形に（文字は変えない・Drive は要らない）。パネルが開いていて入力中でないときだけ
  { const cur0 = document.getElementById('vp-memo-' + id);
    if (window.openVPanelId === id && cur0 && !cur0.contains(document.activeElement) && (_opusUpgradeOld(box0) | _opusMergeLoops(box0) | _opusPlaceLoops(box0))) {
      v.memo = box0.innerHTML; cur0.innerHTML = v.memo; _bindTsLinks(cur0); autoSaveVp(id);
      window.toast?.('📘 解説ノート（Opus）の表・場面の区間・ループを見やすい形に直しました', 6000);
    } }
  const olds =[...new Set([...box0.querySelectorAll(':scope > .memo-opus-h[data-opus]')].map(x => x.dataset.opus))];
  const token = window.getDriveTokenIfAvailable?.();
  if (!token) {   // 黙って何もしないと、なぜ前の形のままか分からない
    if (olds.length) window.toast?.('📘 解説ノート（Opus）を新しい形に直すには、Google ドライブの認証が要ります（動画を一度再生すると出る「Googleで認証」から）', 8000);
    return { ok: false, skipped: true, reason: 'token' };
  }
  const el = document.getElementById('vp-memo-' + id);
  if (el && el.contains(document.activeElement)) return { ok: false, skipped: true };   // 入力中は始めない（次に開いた・戻ったとき）
  _opusBusy.add(id);
  try {
    const H = { Authorization: `Bearer ${token}` };
    const jobs = [];
    // ① まだ入れていない結果のファイル
    const ls = await _opusListResults(H);
    if (!ls.ok) { console.warn('[opusnote] Drive を読めませんでした', ls.status); _opusErr('解説ノート（Opus）の結果を読めませんでした', _opusDriveWhy(ls.status)); return { ok: false, error: 'Drive ' + ls.status }; }
    ls.files.filter(f => String(f.name || '').startsWith(OPUS_RESULT_PREFIX + _opusKey(id) + '_'))
      .forEach(f => { if (!String(v.memo || '').includes(`data-opus="${f.id}"`)) jobs.push({ fid: f.id, name: f.name, old: false }); });
    // ② v53.266 の形で入っている解説（読みにくい形）。作ったときのままなら新しい形に置き換える
    olds.forEach(fid => jobs.push({ fid, old: true }));
    let added = 0, redone = 0, kept = 0, failed = 0, tplSha, undoMsg = '', undoFn = null;
    const renames = [];
    for (const job of jobs) {
      const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(job.fid)}?alt=media`, { headers: H });
      if (!r.ok) { failed++; console.warn('[opusnote] 結果のファイルを読めませんでした', job.fid, r.status); continue; }
      let pack = null; try { pack = JSON.parse(await r.text()); } catch (_) {}
      if (!pack || pack.kind !== 'waza-ainote-result' || pack.vid !== id || !Array.isArray(pack.items)) { failed++; continue; }
      // メモに入れるのは、その動画のパネルが開いていて、メモに入力していないときだけ（入力中なら止めて、次に開いた・戻ったときに続ける）
      const cur = document.getElementById('vp-memo-' + id);
      if (window.openVPanelId !== id || !cur || cur.contains(document.activeElement)) break;
      // 今の形（今の決定 2026-12-12）: ひとまとまりのブロックとして最後に足す。作り直しは前に AI が足したブロック（入れたときのまま）だけ入れ替える
      if (!job.old && (pack.v === 2 || pack.items.some(it => it && it.fmt === 2))) {
        if (tplSha === undefined) { tplSha = ''; try { const pr = await fetch('/prompts/ainote-opus.txt', { cache: 'no-store' }); if (pr.ok) tplSha = await _opusSha(await pr.text()); } catch (_) {} }
        const before = v.memo || '';
        const mg = _opusMerge(v, id, pack, job.fid, tplSha);
        if (!mg) { failed++; continue; }
        const how = mg.how, kept = mg.kept;
        v.memo = mg.memo;
        if (how === 'add') cur.insertAdjacentHTML('beforeend', mg.tail); else cur.innerHTML = v.memo;
        _bindTsLinks(cur); autoSaveVp(id);
        if (how === 'replace') redone++; else added++;
        const after = v.memo;
        const undo = () => {
          if (v.memo !== after && _opusNoShots(v.memo) !== _opusNoShots(after)) { window.toast?.('その後にメモが変わったので、元に戻せません（今のメモのままです）', 6000); return; }
          v.memo = before; const c2 = document.getElementById('vp-memo-' + id);
          if (c2) { c2.innerHTML = _memoToHtml(before); _bindTsLinks(c2); }
          autoSaveVp(id); window.toast?.('解説ノート（Opus）を入れる前のメモに戻しました', 5000);
        };
        undoMsg = (how === 'replace' ? '📘 前に入れた解説ノート（Opus）を新しいものに入れ替えました' : how === 'insert' ? '📘 解説ノート（Opus）を範囲の順の位置に入れました' : '📘 解説ノート（Opus）をメモの最後に入れました')
          + (kept ? `（手で直してあった前の解説ノート${kept}件はそのまま残しています）` : '');
        undoFn = undo;
        renames.push(job);
        continue;
      }
      // メモの正は v.memo（画面のメモは同じものを表示しているだけ）。v.memo の上で足す・置き換える
      let box = null, run = null;
      if (job.old) { box = document.createElement('div'); box.innerHTML = _memoToHtml(v.memo || ''); run = _opusOldRun(box, pack, job.fid); if (!run) { kept++; continue; } }   // 手で直してある → 触らない
      const html = pack.items.map(it => _opusMemoHtml(it, job.fid)).filter(Boolean).join('');
      if (!html) continue;
      if (run) {   // 前の形で入れた分（作ったときのまま）だけを新しい形に置き換える。ほかの行は1文字も変えない
        run[0].insertAdjacentHTML('beforebegin', html); run.forEach(x => x.remove());
        v.memo = box.innerHTML; cur.innerHTML = v.memo; redone++;
      } else {     // 今のメモの最後に足すだけ（今のメモは消さない・書き換えない）
        v.memo = _memoToHtml(v.memo || '') + html; cur.insertAdjacentHTML('beforeend', html); added++;
      }
      _bindTsLinks(cur);
      autoSaveVp(id);
      // 入れたファイルは名前の頭に「取込済_」（名前だけ・消さない。印があるので名前を変えられなくても二度は入らない）
      if (!job.old) renames.push(job);
    }
    _opusRenameAfterSave(renames, H);   // 「取込済_」はクラウドに保存できてから（v53.306）
    if (undoFn && window.wkAiJobs) {   // 書いた直後は元に戻せる（今の決定 2026-12-12）。字幕生成と同じ左下の帯に20秒（v53.294・オーナー「長い間消えなくてうざい」）
      const m = undoMsg.replace(/^📘 /, '');
      window.wkAiJobs.set('opus', { phase: 'done', head: m, label: '', title: '', go: '元に戻す', goOnly: true, undo: true, onGo: undoFn, ttl: 20000 });
    } else if (undoFn && window.toastUndo) {
      window.toastUndo(undoMsg, undoFn, '元に戻す');
    } else {
      if (added) window.toast?.(`📘 解説ノート（Opus）をメモに入れました（${added}件）`, 6000);
      if (redone) window.toast?.(`📘 前の形で入っていた解説ノート（Opus）を新しい形に直しました（${redone}件）`, 6000);
    }
    if (kept) window.toast?.(`📘 手で直してある解説ノート（Opus）${kept}件は、前の形のまま残しました`, 8000);
    if (failed) _opusErr(`解説ノート（Opus）の結果のファイルを${failed}件読めませんでした`, '');
    _opusPendingSoon();
    // 写真は文字を入れた後で（終わるまで待たない）
    const shots = _opusShots(id, token).catch(e => console.warn('[opusnote] 写真:', e));
    return { ok: true, added, redone, kept, failed, shots };
  } catch (e) { console.warn('[opusnote] 取り込めませんでした', e); _opusErr('解説ノート（Opus）を取り込めませんでした', e?.message || String(e)); return { ok: false, error: e?.message || String(e) }; }
  finally { _opusBusy.delete(id); }
};
// 取り込んだ結果のファイルに「取込済_」を付けるのは、動画（メモ）をクラウドに保存できたと分かってから（v53.306）。
// 2026-12-16、一括で作った11本のうち8本が、名前だけ「取込済_」になってメモに残らなかった（メモに入れた直後に名前を変え、
// その後の保存が届かなかった＝ほかの端末の更新で止まった・読み直しで捨てられた 等。どれだったかは未確認）。
// 保存できなければ名前は変えない＝次に開いたとき・戻ってきたときにもう一度入れる（メモに入った印 data-opus があれば二度は入らない）。
async function _opusRenameAfterSave(list, H) {
  if (!list.length) return;
  let ok = false;
  try { ok = window.wkSaveNow ? await window.wkSaveNow() : false; } catch (_) {}
  if (!ok) { console.warn('[opusnote] 保存できなかったので、結果のファイルの名前は変えません（次にまた入れます）', list.map(j => j.name)); return; }
  for (const j of list) {
    fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(j.fid)}?fields=id`, { method: 'PATCH', headers: Object.assign({ 'Content-Type': 'application/json' }, H), body: JSON.stringify({ name: '取込済_' + j.name }) }).catch(() => {});
  }
}
// ── 開いていない動画の分も取り込む（v53.299・オーナー決定 3B「開いていない動画にも、結果が届いた時点でメモに入れる」）──
// 一括で送ると、解説は何本もの動画に届く。動画パネルで開いている動画は今までどおり vpOpusNoteImport。それ以外の動画は、ここで
// v.memo に入れる（決まりは開いている動画と同じ _opusMerge＝今のメモは消さない・書き換えない・最後に足す／範囲の順の位置／同じ範囲で入れたときのままのブロックだけ入れ替え）。
// 【データ】書くのは各動画の v.memo だけ。クラウドの動画を読み終えた後だけ動く（読む前の控えに足すと、届いた版で捨てられてファイルの名前だけ「取込済_」になる）。
//   前の形（v53.266〜283）の解説の置き換え・写真は、その動画を開いたとき（vpOpusNoteImport）に今までどおり。
//   直後の帯の「元に戻す」は、その後にメモが変わっていない動画だけ戻す。
// 結果のファイルの一覧（v53.311）。前は「名前に WAZA_解説ノート結果_ を含む」を古い順に1ページ（100本／200本）だけ読んでいたので、
// 取込済_ のファイルも数に入り、たまって100本を超えると新しく作った結果が一覧に入らず、取り込まれなかった
// （2026-12-17・オーナー「また作った解説ノートが読まれてない」。ドライブに約129本・未取込の 1h-uE3… は古い順で約120番目）。
// いまは取込済_ のファイルを検索で外し（取り込みの対象外なのは前と同じ）、続きのページも全部読む。読むだけ・ドライブに書かない。
// ドライブを読む。鍵が切れていたら（401）画面を出さずに取り直して1回だけ読み直す（v53.321・2026-12-18 オーナーの画面「解説ノート（Opus）の結果を読めませんでした Google ドライブの返事 401」）。
// H の鍵も新しいものに書き換える＝この後の読み込みも新しい鍵で読む。取り直せなければ 401 のまま返す
async function _opusDriveFetch(url, H) {
  let res = await fetch(url, { headers: H });
  if (res.status === 401 && window.refreshDriveTokenSilently) {
    const t = await window.refreshDriveTokenSilently();
    if (t) { H.Authorization = `Bearer ${t}`; res = await fetch(url, { headers: H }); }
  }
  return res;
}
const _opusDriveWhy = st => st === 401 ? 'Google ドライブの認証が切れています。動画を一度再生すると出る「Googleで認証」からつなぎ直すと、続きを取り込みます' : `Google ドライブの返事 ${st}`;
async function _opusListResults(H) {
  const q = encodeURIComponent(`(name contains '${OPUS_RESULT_PREFIX}' or name contains '${OPUS_SCENE_PREFIX}') and not name contains '取込済_' and trashed=false`);
  const files = []; let tok = '';
  for (let i = 0; i < 20; i++) {
    const res = await _opusDriveFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=nextPageToken,files(id,name,modifiedTime)&pageSize=100&orderBy=modifiedTime` + (tok ? `&pageToken=${encodeURIComponent(tok)}` : ''), H);
    if (!res.ok) return { ok: false, status: res.status, files };
    const j = await res.json();
    (j.files || []).forEach(f => files.push(String(f.name || '').startsWith(OPUS_SCENE_PREFIX) ? { ...f, name: OPUS_RESULT_PREFIX + f.name.slice(OPUS_SCENE_PREFIX.length) } : f));
    tok = j.nextPageToken || ''; if (!tok) break;
  }
  return { ok: true, files };
}
// ── 取り込めなかったとき・取り込み待ちを画面に出す（v53.310・2026-12-17 オーナー「二度と起こらないために」→ 決定「両方入れて」）──
// 前は理由をコンソールにしか出さず、入らなかったことも分からなかった。どちらも左下の帯（wkAiJobs）に出す。読むだけ・ドライブにもメモにも書かない。
//   opuserr  … 入らなかった理由（ドライブを読めない・ファイルを読めない・認証が無い）。✕ で消すまで出す
//   opuswait … まだ取り込んでいない結果の件数（その動画がライブラリにあり、メモに入れた印が無いもの）。「取り込む」でもう一度試す。0件になれば消す
// 「元に戻す」の帯が出ている間は出さない（帯が2つになると「元に戻す」が一覧の中に隠れるため）。消えてから出す（40秒まで待つ）
async function _opusAfterUndo(fn) { for (let w = 0; w < 40 && _opusUndoUp(); w++) await _opusWait(1000); fn(); }
function _opusErr(head, label) {
  console.warn('[opusnote]', head, label || '');
  _opusAfterUndo(() => window.wkAiJobs?.set('opuserr', { phase: 'fail', head, label: label || '', title: '', go: '' }));
}
// この端末で送った時刻（localStorage・この端末だけ・送ったときに書くだけ）。認証が無くて取り込めないとき、最近送っていれば理由を出す（送っていない端末では出さない）
function _opusMarkSent() { try { localStorage.setItem('wk_opusSentAt', String(Date.now())); } catch (_) {} }
function _opusNoTokenSay() {
  if (!window._vpAiKit?.isOwner?.() || window.getDriveTokenIfAvailable?.()) return;
  let at = 0; try { at = Number(localStorage.getItem('wk_opusSentAt')) || 0; } catch (_) {}
  if (!at || Date.now() - at > 24 * 3600 * 1000) return;
  _opusErr('Google ドライブの認証が切れているので、解説ノート（Opus）の結果を取り込めません', '動画を再生して「Googleで認証」を押すと取り込みます');
}
let _opusPendT = null;
function _opusPendingSoon() { clearTimeout(_opusPendT); _opusPendT = setTimeout(() => { _opusPendingCheck().catch(e => console.warn('[opusnote] 取り込み待ちを数えられませんでした', e)); }, 2500); }
async function _opusPendingCheck() {
  if (!window._vpAiKit?.isOwner?.() || _opusAllBusy || _opusBusy.size) return;
  const token = window.getDriveTokenIfAvailable?.(); if (!token) return;
  const ls = await _opusListResults({ Authorization: `Bearer ${token}` }); if (!ls.ok) return;
  const byKey = new Map((window.videos || []).map(v => [_opusKey(v.id), v]));
  const wait = [];
  ls.files.forEach(f => {
    const name = String(f.name || ''); if (!name.startsWith(OPUS_RESULT_PREFIX)) return;
    const v = byKey.get(name.slice(OPUS_RESULT_PREFIX.length).replace(/_\d+\.json$/, ''));
    if (v && !String(v.memo || '').includes(`data-opus="${f.id}"`)) wait.push(v);
  });
  const J = window.wkAiJobs; if (!J) return;
  if (!wait.length) { J.clear('opuswait'); return; }
  const titles = [...new Set(wait.map(v => v.title || v.id))];
  const retry = async () => { if (window.openVPanelId) await window.vpOpusNoteImport?.(window.openVPanelId); await window.vpOpusNoteImportAll?.(); };
  _opusAfterUndo(() => J.set('opuswait', { phase: 'fail', head: `解説ノート（Opus）の取り込み待ち ${wait.length}件`, label: titles.slice(0, 2).join(' / ') + (titles.length > 2 ? ' ほか' : ''), title: '', go: '取り込む', goOnly: true, onGo: retry }));
}
window._opusPendingCheck = _opusPendingCheck;
let _opusAllBusy = false;
window.vpOpusNoteImportAll = async function () {
  if (_opusAllBusy || !window._vpAiKit?.isOwner?.()) return { ok: false, skipped: true };
  if (window._wkVideosReady && !window._wkVideosReady()) return { ok: false, skipped: true, reason: 'videos' };
  const token = window.getDriveTokenIfAvailable?.(); if (!token) return { ok: false, skipped: true, reason: 'token' };
  _opusAllBusy = true;
  try {
    const H = { Authorization: `Bearer ${token}` };
    const ls = await _opusListResults(H);
    if (!ls.ok) { _opusErr('解説ノート（Opus）の結果を読めませんでした', _opusDriveWhy(ls.status)); return { ok: false, error: 'Drive ' + ls.status }; }
    const byKey = new Map((window.videos || []).map(v => [_opusKey(v.id), v]));
    const files = ls.files.filter(f => String(f.name || '').startsWith(OPUS_RESULT_PREFIX));
    let tplSha;
    const done = [], failed = [], renames = [];
    for (const f of files) {
      const key = String(f.name).slice(OPUS_RESULT_PREFIX.length).replace(/_\d+\.json$/, '');
      const v = byKey.get(key);
      if (!v || v.id === window.openVPanelId || _opusBusy.has(v.id)) continue;   // 開いている動画は vpOpusNoteImport の受け持ち
      if (String(v.memo || '').includes(`data-opus="${f.id}"`)) continue;          // 入れた印がある＝入れてある
      const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(f.id)}?alt=media`, { headers: H });
      if (!r.ok) { failed.push(v.title || v.id); console.warn('[opusnote] 結果のファイルを読めませんでした', f.id, r.status); continue; }
      let pack = null; try { pack = JSON.parse(await r.text()); } catch (_) {}
      if (!pack || pack.kind !== 'waza-ainote-result' || pack.vid !== v.id || !Array.isArray(pack.items) || !(pack.v === 2 || pack.items.some(it => it && it.fmt === 2))) { failed.push(v.title || v.id); continue; }
      if (tplSha === undefined) { tplSha = ''; try { const pr = await fetch('/prompts/ainote-opus.txt', { cache: 'no-store' }); if (pr.ok) tplSha = await _opusSha(await pr.text()); } catch (_) {} }
      if (v.id === window.openVPanelId) continue;   // 読んでいる間に開いた
      const before = v.memo || '';
      const mg = _opusMerge(v, v.id, pack, f.id, tplSha);
      if (!mg) { failed.push(v.title || v.id); continue; }
      v.memo = mg.memo;
      done.push({ v, before, after: v.memo });
      renames.push({ fid: f.id, name: f.name });
    }
    if (done.length) {
      window.AF?.();
      _opusRenameAfterSave(renames, H);   // 「取込済_」はクラウドに保存できてから（v53.306）
      const n = new Set(done.map(x => x.v.id)).size;
      const undo = () => {
        let back = 0, stay = 0;
        // 後に入れたものから戻す（同じ動画に2つ入っていても、入れる前のメモに戻る）
        [...done].reverse().forEach(x => { if (x.v.memo === x.after) { x.v.memo = x.before; back++; } else stay++; });
        if (back) { window.debounceSave?.(); window.AF?.(); }
        window.toast?.(stay ? `${back}件を戻しました（その後にメモが変わった${stay}件はそのままです）` : '解説ノート（Opus）を入れる前のメモに戻しました', 6000);
      };
      const m = `解説ノート（Opus）を${n}本の動画のメモに入れました`;
      if (window.wkAiJobs) window.wkAiJobs.set('opus', { phase: 'done', head: m, label: '', title: '', go: '元に戻す', goOnly: true, undo: true, onGo: undo, ttl: 20000 });
      else window.toast?.('📘 ' + m, 6000);
    }
    if (failed.length) _opusErr(`解説ノート（Opus）の結果のファイルを${failed.length}件読めませんでした`, failed.slice(0, 3).join(' / '));
    _opusPendingSoon();
    return { ok: true, added: done.length, failed: failed.length };
  } catch (e) { console.warn('[opusnote] まとめて取り込めませんでした', e); _opusErr('解説ノート（Opus）を取り込めませんでした', e?.message || String(e)); return { ok: false, error: e?.message || String(e) }; }
  finally { _opusAllBusy = false; _opusTidySoon(); }
};
// ページから WAZA に戻ってきたとき（別のタブ・アプリから）に、開いている動画の分を取り込む（開いていない動画の分も v53.299）
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  _opusNoTokenSay();
  if (window.openVPanelId) window.vpOpusNoteImport?.(window.openVPanelId);
  setTimeout(() => window.vpOpusNoteImportAll?.(), 1500);
  setTimeout(() => window.vpOpusThemeImportAll?.(), 2500);
});
// 起動したときにも1回（クラウドの動画を読み終えるまで待つ・2分まで）
{ let n = 0; const t = setInterval(() => { n++; if (n > 24) { clearInterval(t); _opusNoTokenSay(); return; }
    if (!window._vpAiKit?.isOwner?.() || (window._wkVideosReady && !window._wkVideosReady()) || !window.getDriveTokenIfAvailable?.()) return;
    clearInterval(t); window.vpOpusNoteImportAll?.(); }, 5000); }
{ let n = 0; const t = setInterval(() => { n++; if (n > 24) { clearInterval(t); return; }
    if (!window._vpAiKit?.isOwner?.() || !window._wkNotesReady?.() || !window.getDriveTokenIfAvailable?.()) return;
    clearInterval(t); window.vpOpusThemeImportAll?.(); }, 5000); }

// ── テーマで解説ノート（v53.312）の結果を Notes に新しいノートとして入れる ──
// ページ（OPUS_THEME_URL）は作ったノートを「WAZA_解説ノートテーマ結果_<時刻>.json」としてマイドライブ直下に書く。
// WAZA は起動したとき・画面に戻ったときに探し、1ファイルにつき Notes に新しいノートを1つ足す（フォルダなし・ブロック type:'opus' が1つ）。
// 【データ】書くのは Notes に足す新しいノート1つだけ（今あるノート・動画・メモには触らない）。
//   クラウドのノートを読み終えるまで入れない（_wkNotesReady）。同じファイルのブロックがもうあれば入れない（ブロックの fid）。
//   ファイルの名前に「取込済_」を付けるのは、ノートをクラウドに保存できてから（v53.306 と同じ守り。保存できなければ次にもう一度入れる）。
//   前の版のアプリは type:'opus' のブロックを描かないだけで、ノートを保存しても消さない（ブロックはそのまま持ち回る）。
//   作り直しの結果には、入れ替える前の結果の fid が replaces（配列）に書いてある（v53.346）。そのブロックが入っているノートがあれば、
//   新しいノートを足さずにそのブロックだけを入れ替える（notes.js の _notesOpusReplace・元に戻せる）。手でループを直してあれば入れ替えずに新しいノートを足す。
//   どのノートにも無ければ（消したノート）入れない
const OPUS_THEME_PREFIX = 'WAZA_解説ノートテーマ結果_';
// 場面の形（form:'scene'）の結果の名前（v53.346）。場面の形を描けない前の版が開きっぱなしでも拾わないように、別の名前で置く（OPUS_SCENE_PREFIX と同じ考え方）
const OPUS_THEME_SCENE_PREFIX = 'WAZA_解説ノートテーマ場面_';
let _opusThemeBusy = false;
function _opusThemeHas(fid) {
  const all = [...(window._notesGetRoot?.() || []), ...((window._notesGetData?.() || []).flatMap(f => f.notes || []))];
  return all.some(n => (n.blocks || []).some(b => b && b.type === 'opus' && b.fid === fid));
}
window.vpOpusThemeImportAll = async function () {
  if (_opusThemeBusy || !window._vpAiKit?.isOwner?.()) return { ok: false, skipped: true };
  if (!window._wkNotesReady?.()) return { ok: false, skipped: true, reason: 'notes' };
  const token = window.getDriveTokenIfAvailable?.(); if (!token) return { ok: false, skipped: true, reason: 'token' };
  _opusThemeBusy = true;
  try {
    const H = { Authorization: `Bearer ${token}` };
    // 「取込済_」は検索で外し、100件を超えたら続きのページも読む（v53.309 の解説ノート（Opus）の取り込みと同じ）
    const q = encodeURIComponent(`(name contains '${OPUS_THEME_PREFIX}' or name contains '${OPUS_THEME_SCENE_PREFIX}') and not name contains '取込済_' and trashed=false`);
    let all = [], tok = '';
    for (let pg = 0; pg < 20; pg++) {
      const res = await _opusDriveFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=nextPageToken,files(id,name,modifiedTime)&pageSize=100&orderBy=modifiedTime` + (tok ? `&pageToken=${encodeURIComponent(tok)}` : ''), H);
      if (!res.ok) { _opusErr('テーマの解説ノートを読めませんでした', _opusDriveWhy(res.status)); return { ok: false, error: 'Drive ' + res.status }; }
      const d = await res.json(); all = all.concat(d.files || []); tok = d.nextPageToken || ''; if (!tok) break;
    }
    const files = all.filter(f => String(f.name || '').startsWith(OPUS_THEME_PREFIX) || String(f.name || '').startsWith(OPUS_THEME_SCENE_PREFIX));
    const added = [], swapped = [], renames = []; let failed = 0, kept = 0;
    for (const f of files) {
      if (_opusThemeHas(f.id)) continue;   // 入れてある（保存の後で名前を変えられなかった分）
      const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(f.id)}?alt=media`, { headers: H });
      if (!r.ok) { failed++; continue; }
      let pack = null; try { pack = JSON.parse(await r.text()); } catch (_) {}
      const it = pack && pack.item;
      if (!pack || pack.kind !== 'waza-ainote-theme-result' || !Array.isArray(pack.tracks) || !it || !it.note || !Array.isArray(it.note.sections)) { failed++; continue; }
      const block = { type: 'opus', fid: f.id, theme: String(pack.theme || ''), tracks: pack.tracks.map(t => ({ n: Number(t.n) || 0, vid: String(t.vid || ''), title: String(t.title || ''), dur: Number(t.dur) || 0, ranges: Array.isArray(t.ranges) ? t.ranges : [] })),
        note: it.note, model: it.model || '', effort: it.effort || '', sec: Number(it.sec) || 0, at: it.at || pack.at || '', inChars: Number(it.inChars) || 0, outChars: Number(it.outChars) || 0, truncated: !!it.truncated, tplSha: it.tplSha || '' };
      const name = String(it.note.title || pack.theme || 'テーマの解説ノート').slice(0, 200);
      const rep = (Array.isArray(pack.replaces) ? pack.replaces : []).map(String).filter(Boolean);
      if (rep.length) {
        const r2 = window._notesOpusReplace?.(rep, block, name); if (!r2) { failed++; continue; }
        swapped.push(...r2.done); kept += r2.edited;
        if (r2.done.length || !r2.edited) { renames.push({ fid: f.id, name: f.name }); continue; }   // 入れ替えた・もう消したノート（戻さない）
      }
      const id = window._notesCreateNote?.({ name, blocks: [block] });
      if (!id) { failed++; continue; }
      added.push({ id, name }); renames.push({ fid: f.id, name: f.name });
    }
    if (renames.length) {
      const ok = !added.length && !swapped.length ? true : window._notesSaveNow ? await window._notesSaveNow() : false;
      if (ok) for (const j of renames) fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(j.fid)}?fields=id`, { method: 'PATCH', headers: Object.assign({ 'Content-Type': 'application/json' }, H), body: JSON.stringify({ name: '取込済_' + j.name }) }).catch(() => {});
      else console.warn('[opustheme] ノートを保存できなかったので、結果のファイルの名前は変えません（次にまた入れます）');
      if (swapped.length) {
        const m = `テーマの解説ノートを${swapped.length}つ、新しい形に入れ替えました`;
        const undo = () => { const n = swapped.map(d => d.undo()).filter(Boolean).length; window.toast?.(n ? `テーマの解説ノートを${n}つ、前の形に戻しました` : '元に戻せませんでした（その後に変わっています）', 5000); };
        if (window.wkAiJobs) window.wkAiJobs.set('opusph', { phase: 'done', head: m, label: '', title: '', go: '元に戻す', goOnly: true, onGo: undo, ttl: 60000 });
        else window.toast?.('🧩 ' + m, 8000);
      }
      if (kept) window.toast?.(`テーマの解説ノート${kept}つは、ループを手で直してあるので残し、新しい形のものを別のノートで入れました`, 9000);
      const head = !added.length ? '' : added.length === 1 ? `テーマの解説ノート「${added[0].name}」を Notes に入れました` : `テーマの解説ノートを${added.length}つ Notes に入れました`;
      const open = () => window._notesOpenNote?.(added[added.length - 1].id);
      if (head && window.wkAiJobs) window.wkAiJobs.set('opus', { phase: 'done', head, label: '', title: '', go: '開く', goOnly: true, onGo: open, ttl: 30000 });
      else if (head) window.toast?.('🧩 ' + head, 8000);
    }
    if (failed) window.toast?.(`🧩 テーマの解説ノートの結果のファイルを${failed}件読めませんでした`, 8000);
    return { ok: true, added: added.length, swapped: swapped.length, failed };
  } catch (e) { console.warn('[opustheme] 取り込めませんでした', e); return { ok: false, error: e?.message || String(e) }; }
  finally { _opusThemeBusy = false; _opusTidySoon(); }
};
// Notes の type:'opus' のブロックを描く（読むだけ・notes.js の _blockHTML から呼ばれる）。見た目はメモの解説ノート（.op-note）と同じ。
// 区間の札は動画の番号つき。押すとその動画を動画パネルで開き、その区間をくり返す
// 目次（v53.322〜）。v53.327 から Notes の上の帯（ヘッダー）の「📑 目次」に置く（オーナー「スクロールしたら目次なくなってんじゃん。ヘッダーにおけよ」）。
// ノートの中の目次（.op-toc）は描かない。押すとブックマークの ⚙ と同じ小さなメニュー（.memo-fol-pop）でパートの一覧・いま読んでいるパートに印。
// 選ぶとそのパートへ飛んで閉じる。読むだけ・ノートの中身には書かない
const _opTocNote = () => document.querySelector('#notesContent .op-note.op-theme');
// 場面の形のノート（v53.346）は、まとまりの見出し（.op-part・.op-ch）も目次に出す
const _opTocSecs = note => [...note.querySelectorAll(':scope > .op-part, :scope > .op-ch, :scope > .op-sec')];
const _opTocName = s => ((s.matches('.op-sec') ? s.querySelector('.op-h2') : s)?.textContent || '').replace(/\s+/g, ' ').trim();
function _opTocCur(note) {
  const sc = note.closest('.notes-content'); const lim = (sc ? sc.getBoundingClientRect().top : 0) + 60;
  let cur = -1; _opTocSecs(note).forEach((s, i) => { if (s.getBoundingClientRect().top <= lim) cur = i; }); return cur;
}
window.wkOpTocGo = i => {
  const note = _opTocNote(), sec = note && _opTocSecs(note)[i]; if (!sec) return;
  document.getElementById('note-toc-pop')?.remove();
  const sc = sec.closest('.notes-content') || document.scrollingElement, k = window.wkZoomK?.() || 1;
  const off = (sec.getBoundingClientRect().top - sc.getBoundingClientRect().top) / k - 8;
  sc.scrollTo({ top: sc.scrollTop + off, behavior: 'smooth' });
};
window.wkOpTocMenu = function (btn) {
  let pop = document.getElementById('note-toc-pop');
  if (pop) { pop.remove(); return; }
  const note = _opTocNote(); if (!note) return;
  const secs = _opTocSecs(note), cur = _opTocCur(note), scn = secs.some(x => !x.matches('.op-sec'));
  const e = x => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  pop = document.createElement('div'); pop.id = 'note-toc-pop'; pop.className = 'memo-fol-pop';
  pop.innerHTML = `<div class="mfp-q">目次</div><div class="mfp-list">${secs.map((s, i) => `<button type="button" data-toc="${i}" class="${[i === cur ? 'on' : '', !scn ? '' : s.matches('.op-part') ? 'toc-p' : s.matches('.op-ch') ? 'toc-c' : 'toc-s'].filter(Boolean).join(' ')}">${e(_opTocName(s))}</button>`).join('')}</div>`;
  pop.addEventListener('click', ev => { const b = ev.target.closest('[data-toc]'); if (b) window.wkOpTocGo(Number(b.dataset.toc)); });
  document.body.appendChild(pop);
  const k = window.wkZoomK ? window.wkZoomK() : 1, r = btn.getBoundingClientRect();
  const vw = innerWidth / k, vh = innerHeight / k, w = Math.min(pop.offsetWidth, vw - 16);
  let left = Math.max(8, Math.min(r.right / k - w, vw - w - 8)), top = r.bottom / k + 6;
  pop.style.left = left + 'px'; pop.style.top = top + 'px'; pop.style.maxWidth = (vw - 16) + 'px'; pop.style.maxHeight = (vh - top - 8) + 'px'; pop.style.overflowY = 'auto';
  pop.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  setTimeout(() => document.addEventListener('pointerdown', function off(ev) { if (!pop.contains(ev.target) && !btn.contains(ev.target)) { pop.remove(); document.removeEventListener('pointerdown', off, true); } }, true), 0);
};
// 使った動画の本数は、ループが出ている動画で数える（読んだだけで、テーマに合う場面が無かった動画は「使った」に入れない）
function _opTrkSum(n, tracks) {
  const u = new Set((n.sections || []).flatMap(s => (s.clips || []).map(c => String(c[0])))), k = tracks.filter(t => u.has(String(t.n))).length;
  return k && k < tracks.length ? `使った動画 ${k}本（読んだ ${tracks.length}本のうち。残りにはテーマに合う場面がありませんでした）` : `使った動画 ${tracks.length}本`;
}
window._opusThemeHtml = function (b) {
  const e = x => String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const n = (b && b.note) || {}, tracks = Array.isArray(b && b.tracks) ? b.tracks : [];
  const tr = k => tracks.find(t => String(t.n) === String(k == null ? '' : k).replace(/[^\d]/g, ''));
  const mark = x => e(x).replace(/\{\{([\s\S]+?)\}\}/g, '<span class="memo-add">$1</span>').replace(/\*\*([\s\S]+?)\*\*/g, '<b>$1</b>');
  const paras = x => String(x == null ? '' : x).split(/\n+/).map(t => t.trim()).filter(Boolean).map(t => `<div class="op-p">${mark(t)}</div>`).join('');
  let dropped = 0;
  // 手で直したループ（v53.336・ブロックの loopEd・key は描いた区間）と、ループに追加済みの印（ループの保存を読むだけ）
  const ed = b && b.loopEd && typeof b.loopEd === 'object' ? b.loopEd : {};
  const dl = (window.wkDrills?.list?.() || []);
  const looped = (vid, a, b2) => dl.some(d => d && d.vid === vid && ((Math.abs(Number(d.srcA) - a) < 0.05 && Math.abs(Number(d.srcB) - b2) < 0.05) || (Math.abs(d.a - a) < 0.5 && Math.abs(d.b - b2) < 0.5)));
  const len = d => { d = Math.round(d); return (d >= 60 ? Math.floor(d / 60) + '分' : '') + (d % 60 || d < 60 ? (d % 60) + '秒' : ''); };
  const chip = (k, a, bb, label, withLen) => {
    const t = tr(k), r0 = t ? _opusRange(a, bb, t.dur) : null;
    if (!r0) { if (_opusSec(a) != null) dropped++; return ''; }
    const loop = r0.b != null && r0.b > r0.a;
    if (!loop) return `<a class="op-chip" contenteditable="false" onclick="event.stopPropagation();window.vpOpusThemeClip('${e(t.vid)}',${r0.a},null,this)"><b>${t.n}</b> <b>${_fmtSec(r0.a)}</b>${label ? ` <span>${e(label)}</span>` : ''}</a>`;
    const key = `${t.vid}|${r0.a}|${r0.b}`, o = ed[key] && Number(ed[key].b) > Number(ed[key].a) ? ed[key] : null;
    const r = o ? { a: Number(o.a), b: Number(o.b) } : r0, lab = o && o.t != null ? String(o.t) : label;
    const lp = looped(t.vid, r.a, r.b) || (o && looped(t.vid, r0.a, r0.b));
    return `<a class="op-chip${lp ? ' op-looped' : ''}" contenteditable="false" data-vid="${e(t.vid)}" data-sec="${r.a}" data-end="${r.b}" data-key="${e(key)}"${o ? ' data-op-ed="1"' : ''} onclick="event.stopPropagation();if(this.getBoundingClientRect().right-event.clientX<30)return window.vpOpusThemeMore(this);window.vpOpusThemeClip('${e(t.vid)}',${r.a},${r.b},this)"><b>${t.n}</b> <b>${_fmtSec(Math.round(r.a))}–${_fmtSec(Math.round(r.b))}</b>${withLen ? ` <i class="op-len">${len(r.b - r.a)}</i>` : ''}${lab ? ` <span>${e(lab)}</span>` : ''}</a>`;
  };
  // 札は、同じパートの中で講師が続けて話している所を1つにつなぐ（間が10秒以内・2分まで）。ほかのパートの区間には広げない。
  // 同じループはノート全体で1回だけ（v53.343・オーナー「同じループを何度も何度も出すな」。v53.321 はノート全部の区間をつなぎ、
  // どのパートの札もその大きな区間に書き換えていたので、同じループが何個も並んでいた）。描くときだけ・保存されたノートは変えない。終わりが始まりより前の区間は始まりだけで読む
  const _clipArr = c => { if (!Array.isArray(c)) return null; const k = String(c[0] == null ? '' : c[0]).replace(/[^\d]/g, ''), a = _opusSec(c[1]); if (a == null) return null; const b0 = _opusSec(c[2]); return { k, a, b: b0 != null && b0 > a ? b0 : a }; };
  const sceneBy = new Map(), hide = new Set();   // パート（clips の配列・失敗は1行ずつ）→ そのパートの場面
  {
    const flat = [];
    const add = (own, cs) => {
      const by = new Map(); cs.forEach(c => { const x = _clipArr(c); if (x) { if (!by.has(x.k)) by.set(x.k, []); by.get(x.k).push(x); } });
      const res = new Map();
      by.forEach((xs, k) => {
        const out = [];
        xs.sort((p, q) => p.a - q.a || p.b - q.b).forEach(x => { const l = out[out.length - 1]; if (l && x.a - l.b <= 10 && Math.max(l.b, x.b) - l.a <= 120) l.b = Math.max(l.b, x.b); else out.push({ k, a: x.a, b: x.b }); });
        res.set(k, out); flat.push(...out.filter(s => s.b > s.a));
      });
      sceneBy.set(own, res);
    };
    (Array.isArray(n.sections) ? n.sections : []).forEach(x => { if (x && Array.isArray(x.clips)) add(x.clips, x.clips); });
    (Array.isArray(n.pitfalls) ? n.pitfalls : []).forEach(x => { if (Array.isArray(x)) add(x, [[x[1], x[2], x[3]]]); });
    const edited = s => { const t = tr(s.k), o = t && ed[`${t.vid}|${s.a}|${s.b}`]; return !!o; };
    const kept = _opusUniqLoops(flat.map(s => ({ a: s.a, b: s.b, k: s.k, keep: edited(s) })));
    flat.forEach((s, i) => { if (!kept.has(i)) hide.add(s); });
  }
  const sceneOf = (x, own) => ((sceneBy.get(own) || new Map()).get(x.k) || []).find(s => x.a >= s.a && x.a <= s.b) || x;
  // pOf（あれば）: 札をどの段落の後ろに置くか（0 から・-1＝パートの最後）。同じ場面にまとめた札は、いちばん前の段落に置く
  const joinClips = (arr, pOf, own) => {
    const res = [], at = new Map(), pmin = (q, p) => p < 0 ? q : q < 0 ? p : Math.min(q, p);
    (Array.isArray(arr) ? arr : []).filter(Array.isArray).forEach(c => {
      const p = pOf ? pOf(c) : -1;
      const x = _clipArr(c); if (!x) { res.push({ raw: c, p }); return; }
      const s = sceneOf(x, own || arr); if (hide.has(s)) return;
      const key = x.k + '|' + s.a + '|' + s.b, lab = String(c[3] || '').trim();
      if (!at.has(key)) { at.set(key, { k: x.k, a: s.a, b: s.b, labels: [], p }); res.push(at.get(key)); }
      const r = at.get(key); r.p = pmin(r.p, p); if (lab && !r.labels.includes(lab)) r.labels.push(lab);
    });
    return res.map(x => x.raw ? x.raw.slice(0, 4).concat(x.p) : [x.k, _fmtSec(x.a), x.b > x.a ? _fmtSec(x.b) : '', x.labels.slice(0, 2).join(' ／ ') + (x.labels.length > 2 ? ` ほか${x.labels.length - 2}件` : ''), x.p]);
  };
  // 札は、その場面を説明している段落のすぐ後ろに置く（v53.322・オーナー「文章の塊のあとにループの塊、これじゃあつながりがわかんねーじゃん。
  // 説明のあとに対応する動画のリンク、にするべきだろ」「今後はそうやって出力されるようにしろ」）。
  // 5つ目の欄に段落の番号（1 から）があればそれ（v53.322 から頼み方で書かせる）。無い前のノートは、札の動画の番号を「動画N」と書いている段落の中から、
  // 札の名前といちばん言葉が重なる段落（同じなら前の方）。どの段落にも「動画N」が無ければ、言葉の重なりだけで選び、重なりも無ければパートの最後（今まで）。
  // 描くときだけ・保存されたノートは変えない
  const _bg = t => { const x = String(t || '').replace(/[\s、。・／\/（）()「」『』〜~\-–—:：,.!?！？]/g, ''), o = new Set(); for (let i = 0; i < x.length - 1; i++) o.add(x.slice(i, i + 2)); return o; };
  const paraOf = ps => {
    const bgs = ps.map(_bg), txt = ps.map(t => String(t));
    return c => {
      const nn = parseInt(String(c[4] == null ? '' : c[4]).replace(/[^\d]/g, ''), 10);
      if (nn >= 1 && nn <= ps.length) return nn - 1;
      if (!ps.length) return -1;
      const k = String(c[0] == null ? '' : c[0]).replace(/[^\d]/g, ''), lb = _bg(c[3]);
      const score = i => { let s = 0; lb.forEach(g => { if (bgs[i].has(g)) s++; }); return s; };
      const re = k ? new RegExp('動画\\s*' + k + '(?!\\d)') : null;
      let cand = re ? txt.map((t, i) => re.test(t) ? i : -1).filter(i => i >= 0) : [];
      const any = !cand.length; if (any) cand = txt.map((_, i) => i);
      let best = -1, bs = -1; cand.forEach(i => { const s = score(i); if (s > bs) { bs = s; best = i; } });
      return any && bs <= 0 ? -1 : best;
    };
  };
  const chips = arr => { const h = joinClips(arr).map(c => chip(c[0], c[1], c[2], c[3])).join(''); return h ? `<div class="op-chips">${h}</div>` : ''; };
  const cells = r => (Array.isArray(r) ? r : r && Array.isArray(r.c) ? r.c : []).map(c => mark(c));
  const table = t => !(t && Array.isArray(t.rows) && t.rows.length) ? '' : `<div class="op-tblw"><table class="memo-tbl op-tbl">`
    + (Array.isArray(t.cols) && t.cols.some(c => String(c || '').trim()) ? `<thead><tr>${cells(t.cols).map(c => `<th>${c}</th>`).join('')}</tr></thead>` : '')
    + `<tbody>${t.rows.map(r => `<tr>${cells(r).map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  // 見出しの★（v53.350・オーナーだけ）。保存は drills.js の hstars（ノートには書かない）。区間はその見出しの最初のループ
  const hsBtn = (name, t, a, bb) => {
    if (!window.wkIsOwner?.() || !window.wkHsId || !t || a == null || !b || !b.fid) return '';
    const key = `n|${b.fid}|${String(name || '').trim()}`, id = window.wkHsId(key), cnt = window.wkHsGet(id);
    return `<button type="button" class="op-hs${cnt ? ' on' : ''}${cnt > 1 ? ' m' : ''}" contenteditable="false" data-hs="${e(id)}" data-key="${e(key)}" data-vid="${e(t.vid)}" data-a="${Number(a)}" data-b="${bb != null && Number(bb) > Number(a) ? Number(bb) : Number(a) + 30}" data-fid="${e(b.fid)}" data-t="${e(String(name || '').trim())}" title="★を付ける（押すたびに ★1 → ★2 → ★3 → 外す）・★ Picks で見返せます" data-s="${cnt ? '★'.repeat(cnt) : '☆'}" onclick="event.stopPropagation();window.wkHsNoteTap(this)"></button>`;   // 印は CSS で描く（見出しの文字＝目次・名前に混ざらない）
  };
  const L = [];
  L.push(`<div class="op-h1">🧩 ${e(n.title || 'テーマの解説ノート')}</div>`);
  if (b.theme) L.push(`<div class="op-legend">テーマ：${e(b.theme)}</div>`);
  // 札を押したときの動画の見せ方（v53.314・オーナー「設定はノートのヘッダーにも置いて」）。Settings ＞ 再生設定 と同じ値（この端末だけ）
  // 動画の見せ方の切り替えは Notes の上の帯（#nVideoViewBtn・v53.317）。v53.314 はここ（ノートの中）に置いていた
  const scene = n.form === 'scene';   // 場面の形（下）。使った動画の一覧は閉じておく（どの動画かはループの横に出る）
  const trk = !tracks.length ? '' : `<div class="op-who">${tracks.map(t => `<div><b>${t.n}</b> <a class="op-trk" onclick="event.stopPropagation();window.vpOpusThemeClip('${e(t.vid)}',${Number((t.ranges && t.ranges[0] && t.ranges[0].a) || 0)},null,this)">${e(t.title || t.vid)}</a>${(t.ranges || []).some(r => !(r.a === 0 && r.b == null)) ? ` <span style="color:var(--text3)">（${(t.ranges || []).map(r => e(r.label || '')).join('、')}）</span>` : ''}</div>`).join('')}</div>`;
  if (trk) L.push(scene ? `<details class="op-q op-trks"><summary>${_opTrkSum(n, tracks)}</summary>${trk}</details>` : trk);
  if (n.lead) L.push(`<div class="op-lead">${paras(n.lead)}</div>`);
  if (n.who) L.push(`<div class="op-who">立ち位置：${mark(n.who)}</div>`);
  if (/\{\{[\s\S]+?\}\}/.test(JSON.stringify(n))) L.push(`<div class="op-legend"><span class="memo-add">点線の下線</span>は、講師が言っていない AI の補足です。</div>`);
  // 目次は Notes の上の帯（#nTocBtn・v53.327）。ノートの中には描かない
  // 場面の形（v53.346・オーナー「テーマもおなじように」＝メモの解説ノートと同じ: 1つの場面＝解説1つ＋ループ1つ・題に技の名前・動画の順）。
  // AI やページが順番を崩しても・同じ区間を2回返しても、ここで直す（保存は変えない）:
  //   part（いちばん大きな区切り）は書いてある順・まとまり（chapter）は先に出てくる順・まとまりの中は動画の番号 → 時刻の順／
  //   ノート全体で、中身の半分以上が前に出たループは出さない／同じ動画で重なりが残れば、後ろのループの始まりを前のループの終わりにそろえる。
  //   違う動画で同じ話をしている場面は1つの解説にまとめてあり、2つ目からのループは「ほかの所の同じ話」の下に並べる
  if (scene) {
    const nv = k => { const t = tr(k); return t ? Number(t.n) || 0 : 0; };
    const its = (Array.isArray(n.sections) ? n.sections : []).filter(x => x && typeof x === 'object').map((x, i) => {
      const by = new Map(); (Array.isArray(x.clips) ? x.clips : []).filter(Array.isArray).forEach(c => { const t = tr(c[0]), r = t ? _opusRange(c[1], c[2], t.dur) : null;
        if (!r) { if (_opusSec(c[1]) != null) dropped++; return; } if (r.b != null && r.b > r.a) { if (!by.has(nv(c[0]))) by.set(nv(c[0]), []); by.get(nv(c[0])).push({ k: nv(c[0]), a: r.a, b: r.b }); } });
      const cs = []; [...by.keys()].sort((p, q) => p - q).forEach(k => { const j = []; by.get(k).sort((p, q) => p.a - q.a).forEach(c => { const l = j[j.length - 1]; if (l && c.a - l.b <= 10) l.b = Math.max(l.b, c.b); else j.push(c); }); cs.push(...j); });
      return { x, i, cs, part: String(x.part || '').trim(), ch: String(x.chapter || '').trim() };
    });
    let at = 0; its.forEach(y => { y.at = y.cs[0] ? y.cs[0].k * 1e6 + y.cs[0].a : at; at = y.at; });   // ループの無い場面は、前の場面のすぐ後ろ
    const parts = [...new Set(its.map(y => y.part))], first = new Map();
    its.forEach(y => { const k = y.part + '\n' + y.ch; first.set(k, Math.min(first.has(k) ? first.get(k) : Infinity, y.at)); });
    its.sort((p, q) => parts.indexOf(p.part) - parts.indexOf(q.part) || first.get(p.part + '\n' + p.ch) - first.get(q.part + '\n' + q.ch) || (p.ch === q.ch ? 0 : p.ch < q.ch ? -1 : 1) || p.at - q.at || p.i - q.i);
    const flat = its.flatMap(y => y.cs), kept = _opusUniqLoops(flat), ok = new Set(flat.filter((_, i) => kept.has(i))), end = new Map();
    [...ok].sort((p, q) => p.a - q.a).forEach(c => { const e0 = end.get(c.k) || 0; if (c.a < e0) c.a = e0; if (c.b <= c.a) ok.delete(c); else end.set(c.k, c.b); });
    let part = '', ch = '';
    its.forEach(({ x, cs, part: p, ch: c }) => {
      if (p && p !== part) { L.push(`<div class="op-part">${e(p)}</div>`); ch = ''; }
      if (c && c !== ch) L.push(`<div class="op-ch">${e(c)}</div>`);
      part = p; ch = c;
      const lk = cs.filter(z => ok.has(z)).map(z => chip(z.k, _fmtSec(z.a), _fmtSec(z.b), (tr(z.k) || {}).title || '', true));
      const z0 = cs.find(z => ok.has(z)) || cs[0];
      L.push(`<div class="op-sec"><div class="op-h2">${hsBtn(x.name, z0 && tr(z0.k), z0 && z0.a, z0 && z0.b)}${e(x.name || '')}</div>${paras(x.body)}${table(x.table)}${lk.length ? `<div class="op-chips">${lk[0]}</div>` : ''}${lk.length > 1 ? `<div class="op-more-l">ほかの所の同じ話</div><div class="op-chips">${lk.slice(1).join('')}</div>` : ''}</div>`);
    });
  }
  if (!scene) (Array.isArray(n.sections) ? n.sections : []).forEach(x => {
    if (!x || typeof x !== 'object') return;
    const ps = String(x.body == null ? '' : x.body).split(/\n+/).map(t => t.trim()).filter(Boolean);
    const cs = joinClips(x.clips, paraOf(ps)), at = i => { const h = cs.filter(c => c[4] === i).map(c => chip(c[0], c[1], c[2], c[3])).join(''); return h ? `<div class="op-chips">${h}</div>` : ''; };
    const c0 = cs.find(c => !Array.isArray(c) || c.length < 5 ? false : _opusSec(c[1]) != null);
    L.push(`<div class="op-sec"><div class="op-h2">${c0 ? hsBtn(x.name, tr(c0[0]), _opusSec(c0[1]), _opusSec(c0[2])) : ''}${e(x.name || '')}</div>${ps.map((t, i) => `<div class="op-p">${mark(t)}</div>${at(i)}`).join('')}${table(x.table)}${at(-1)}</div>`);
  });
  const pits = (!scene && Array.isArray(n.pitfalls) ? n.pitfalls : []).map(x => Array.isArray(x) ? x : [String(x || '')]).filter(x => String(x[0] || '').trim());
  if (pits.length) L.push(`<div class="op-sec op-ng"><div class="op-h2">講師が挙げた失敗</div>${pits.map(x => { const c = joinClips([[x[1], x[2], x[3], '']], null, x)[0]; return `<div class="op-ngl">${mark(x[0])}${c ? chip(c[0], c[1], c[2]) : ''}</div>`; }).join('')}</div>`);
  const cks = (!scene && Array.isArray(n.check) ? n.check : []).map(q => Array.isArray(q) ? q : q && typeof q === 'object' ? [q.q, q.a] : null).filter(q => q && String(q[0] || '').trim());
  if (cks.length) L.push(`<div class="op-sec"><div class="op-h2">理解チェック</div>${cks.map(q => `<details class="op-q"><summary>${mark(q[0])}</summary><div class="op-p">${mark(q[1] || '')}</div></details>`).join('')}</div>`);
  const unk = (Array.isArray(n.unclear) ? n.unclear : []).filter(Array.isArray);
  if (unk.length) L.push(`<div class="op-sec"><div class="op-h2">字幕で聞き取れていなかった所</div><div class="op-tblw"><table class="memo-tbl op-tbl op-unk"><thead><tr><th>動画・時刻</th><th>字幕の言葉</th><th>どう読んだか</th></tr></thead><tbody>${unk.map(u => { const c = chip(u[0], u[1], null); return `<tr><td>${c || e((u[0] || '') + ' ' + (u[1] || ''))}</td><td>${e(u[2] || '')}</td><td>${mark(u[3] || '')}</td></tr>`; }).join('')}</tbody></table></div></div>`);
  let when = ''; try { when = b.at ? new Date(b.at).toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) + '（日本時間）' : ''; } catch (_) {}
  L.push(`<div class="op-ft">${[`モデル ${e(b.model || '不明')}${b.effort ? '・考える量 ' + e(b.effort) : ''}`, when ? `作成 ${e(when)}` : '', '料金 Claude のプランの使用量に含まれます（トークン数・料金はページから分かりません）', b.sec ? `かかった時間 ${Number(b.sec)}秒` : '', b.inChars ? `渡した文 ${Number(b.inChars)}文字・返事 ${Number(b.outChars) || 0}文字` : '', b.truncated ? '返事が長さの上限で途中まで' : '', dropped ? `動画の長さの外などで出さなかった時刻 ${dropped}` : ''].filter(Boolean).join('・')}</div>`);
  return `<div class="op-note op-theme" data-user-text="1">${L.join('')}</div>`;
};
// Notes のテーマの解説ノートの見出しの★（v53.350）。押すと ★1 → ★2 → ★3 → 外す。ノートは書き換えず、ボタンの印だけ付け直す
window.wkHsNoteTap = function (btn) {
  const d = btn.dataset, n = window.wkHsCycle?.({ key: d.key, src: 'note', vid: d.vid, a: Number(d.a), b: Number(d.b), title: d.t, fid: d.fid });
  if (n === 1) window.toast?.('★を付けました（★ Picks で見返せます・押すたびに ★2 → ★3 → 外す）');
  window.wkHsNoteSync();
};
window.wkHsNoteSync = function () {
  document.querySelectorAll('button.op-hs[data-hs]').forEach(b => { const n = window.wkHsGet?.(b.dataset.hs) || 0, t = n ? '★'.repeat(n) : '☆';
    if (b.dataset.s !== t) b.dataset.s = t; b.classList.toggle('on', n > 0); b.classList.toggle('m', n > 1); });
};
// 札を押したとき: その動画を動画パネルで開いて、区間をくり返す（Picks のループを開くのと同じ道）
window.vpOpusThemeClip = function (vid, a, b, el) {
  if (!(window.videos || []).some(v => v.id === vid)) { window.toast?.('元の動画がライブラリにありません'); return; }
  // v53.313: Notes の中で押したら、設定で選んだ見せ方（右に再生の段／札の下／右下に小さく・js/drills.js）で開く。
  // ここで再生できない動画（Vimeo・X）は今までどおり動画パネル
  if (el && el.closest && el.closest('#notesTab') && window.wkNoteDock && window.wkNoteDock(vid, a, b, el)) return;
  const K = () => window._vpDrillKit;
  const go = () => { const k = K(); if (!k) return; if (b != null && b > a && k.loop) k.loop(a, b); else { k.loopStop?.(); k.seek?.(a); } window.wkLoopsRefresh?.(); };
  if (window.openVPanelId === vid && K()) { K().seek?.(a); return go(); }
  (window.vpOpenAt || window.openVPanel)?.(vid, a);
  let n = 0; const iv = setInterval(() => {
    if (++n > 40) { clearInterval(iv); return; }
    if (window.openVPanelId !== vid || !K()) return;
    clearInterval(iv); setTimeout(() => { if (window.openVPanelId === vid) go(); }, 600);
  }, 150);
};
// テーマで解説ノートのループのリンクの ⋯（v53.336・メモの解説ノートと同じメニュー・同じカード）。
// 直す・追加はどちらも動画パネルのカードで行うので、その動画を開いてからカードを出す（一覧の「区間を直す」wkDrillEdit と同じ待ち方）
function _opusWithPanel(vid, a, fn) {
  if (!(window.videos || []).some(v => v.id === vid)) { window.toast?.('元の動画がライブラリにありません'); return; }
  if (window.openVPanelId === vid && window._vpDrillKit) return fn();
  (window.vpOpenAt || window.openVPanel)?.(vid, a);
  let n = 0; const iv = setInterval(() => {
    if (++n > 40) { clearInterval(iv); return; }
    if (window.openVPanelId !== vid || !window._vpDrillKit) return;
    clearInterval(iv); setTimeout(() => { if (window.openVPanelId === vid) fn(); }, 600);
  }, 150);
}
window.vpOpusThemeMore = function (c) {
  const wrap = c.closest('[data-note-id]'), bk = wrap && wrap.getAttribute('data-note-id');
  const nIdx = wrap ? Number(wrap.getAttribute('data-idx')) : -1;
  const vid = c.dataset.vid, a = Number(c.dataset.sec), b = Number(c.dataset.end), key = c.dataset.key;
  const name = (c.querySelector('span')?.textContent || '').trim();
  window.wkOpLoopMenu?.(c, { name, a, b, note: true,
    edit: () => {
      const fid = window._notesOpusFidAt?.(bk, nIdx); if (!fid) { window.toast?.('このノートを読めませんでした'); return; }
      _opusWithPanel(vid, a, () => window.wkDrillCardFor?.({ vid, title: name, a, b, head: '解説のループを直す', onSave: r => {
        if (!(r.b > r.a)) return;
        const ed = window._notesOpusLoopGet?.(bk, fid, key) || null;
        const val = { a: r.a, b: r.b, t: String(r.title || '').trim(), at: Date.now() };
        if (!window._notesOpusLoopSet?.(bk, fid, key, val, ed)) { window.toast?.('書き換えられませんでした（ノートがその後に変わっています）', 6000); return; }
        (window.toastUndo || window.toast)?.('✔ 解説のループを直しました', () => {
          if (window._notesOpusLoopSet?.(bk, fid, key, ed, val)) window.toast?.('↩ 前のループに戻しました', 4000);
          else window.toast?.('戻せませんでした（その後に変わっています）', 6000);
        }, '元に戻す');
      } }));
    },
    add: () => _opusWithPanel(vid, a, () => window.wkDrillFromOpus?.(vid, a, b, name)),
  });
};
window._vpSumKit = {
  nowSec: () => _getCurrentTime(),
  fmtSec: (s) => _fmtSec(s),
};

// ── チャンネル/プレイリスト → ライブラリジャンプ ──
window.vpJumpToChannel = function(id) {
  const v = (window.videos||[]).find(x => x.id === id);
  if (!v || !v.channel) return;
  const name = v.channel;
  window.showConf?.('🔍 チャンネルを表示', `チャンネル「${name}」を表示しますか？`, () => {
    window._vpJumpClosing = true;
    window.closeVPanel?.();
    window.switchTab?.('home');
    const f = window.filters;
    if (f) { f.channel.clear(); f.channel.add(name); }
    if (window.orgFilters) { window.orgFilters.channel.clear(); window.orgFilters.channel.add(name); }
    window._libViewMode === 'org' ? window.renderOrg?.() : window.AF?.();
  });
};

window.vpJumpToPlaylist = function(id) {
  const v = (window.videos||[]).find(x => x.id === id);
  if (!v) return;
  const name = v.pl;
  if (!name) return;
  window.showConf?.('🔍 プレイリストを表示', `プレイリスト「${name}」を表示しますか？`, () => {
    window._vpJumpClosing = true;
    window.closeVPanel?.();
    window.switchTab?.('home');
    const f = window.filters;
    if (f) { f.playlist.clear(); f.playlist.add(name); }
    if (window.orgFilters) { window.orgFilters.playlist.clear(); window.orgFilters.playlist.add(name); }
    window._libViewMode === 'org' ? window.renderOrg?.() : window.AF?.();
  });
};

// ══════════════════════════════════════════════════════
// Vパネル → サーチ 遷移メニュー
// ══════════════════════════════════════════════════════
window.vpTogSearchMenu = function(e, id) {
  e.stopPropagation();
  const existing = document.getElementById('vp-search-menu');
  if (existing) { existing.remove(); return; }

  const v = (window.videos || []).find(x => x.id === id);
  if (!v) return;

  const btn = document.getElementById('vp-search-btn') || document.getElementById('vp-more-btn');
  if (!btn) return;

  const tags = window.tagRegistry?.allTagValues ? window.tagRegistry.allTagValues(v)
    : [...new Set([...(v.tb||[]), ...(v.cat||[]), ...(v.pos||[]), ...(v.tags||[])])].filter(Boolean);
  const channel = v.channel || '';

  // ── メニュー要素を構築 ──
  const menu = document.createElement('div');
  menu.id = 'vp-search-menu';
  menu.className = 'vp-search-menu';

  // ── 内容を描画（layer: 'main' | 'tags'）──
  function renderMain() {
    menu.innerHTML = '';
    if (channel) {
      const ci = _menuItem(`<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M21 6.5c0-1.38-1.12-2.5-2.5-2.5h-13C4.12 4 3 5.12 3 6.5v11C3 18.88 4.12 20 5.5 20h13c1.38 0 2.5-1.12 2.5-2.5v-11zm-2.5 11h-13c-.28 0-.5-.22-.5-.5V9h14v8c0 .28-.22.5-.5.5zm-5.5-5l-4 3V9l4 3z"/></svg>`, 'このチャンネルを検索', channel);
      ci.onclick = () => { menu.remove(); _vpGoSearch(channel); };
      menu.appendChild(ci);
    }
    if (tags.length) {
      const ti = _menuItem(`<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M21.41 11.58l-9-9C12.05 2.22 11.55 2 11 2H4c-1.1 0-2 .9-2 2v7c0 .55.22 1.05.59 1.42l9 9c.36.37.86.58 1.41.58s1.05-.21 1.41-.58l7-7c.37-.36.59-.86.59-1.42 0-.55-.23-1.06-.59-1.42zM5.5 7C4.67 7 4 6.33 4 5.5S4.67 4 5.5 4 7 4.67 7 5.5 6.33 7 5.5 7z"/></svg>`, '関連技を検索', 'タグから選ぶ', true);
      ti.onclick = () => renderTags();
      menu.appendChild(ti);
    }
    _positionMenu(menu, btn);
  }

  function renderTags() {
    menu.innerHTML = '';
    // 戻るボタン
    const back = document.createElement('div');
    back.className = 'vp-smenu-back';
    back.innerHTML = `<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/></svg> 戻る`;
    back.onclick = renderMain;
    menu.appendChild(back);

    const div = document.createElement('div');
    div.className = 'vp-smenu-divider';
    menu.appendChild(div);

    tags.forEach(tag => {
      const row = document.createElement('div');
      row.className = 'vp-smenu-tag-row';
      row.innerHTML = `<span class="vp-smenu-tag-pill">${tag}</span>`;
      row.onclick = () => { menu.remove(); _vpGoSearch(tag); };
      menu.appendChild(row);
    });

    const div2 = document.createElement('div');
    div2.className = 'vp-smenu-divider';
    menu.appendChild(div2);

    const other = document.createElement('div');
    other.className = 'vp-smenu-other';
    other.innerHTML = `<svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" style="flex-shrink:0;opacity:0.5"><path d="M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/></svg><span>その他のキーワードで検索…</span>`;
    other.onclick = () => { menu.remove(); _vpGoSearchFree(); };
    menu.appendChild(other);

    _positionMenu(menu, btn);
  }

  renderMain();
  document.body.appendChild(menu);

  // 外クリックで閉じる
  const onOutside = (ev) => {
    if (!menu.contains(ev.target) && ev.target !== btn) {
      menu.remove();
      document.removeEventListener('click', onOutside, true);
      document.removeEventListener('pointerdown', onOutside, true);
    }
  };
  // タップだと click が出ない/遅れる場面がある（動画のネイティブコントロール上、
  // 指が少し動いたタップなど）。pointerdown はマウス・タッチ・ペン共通で出る。
  setTimeout(() => {
    document.addEventListener('click', onOutside, true);
    document.addEventListener('pointerdown', onOutside, true);
  }, 0);
};

// ⚙メニューの中の「字幕」のかたまりを描く（開いたままでも描き直せるように関数にする）
function _subMenuBlock(box, closeMenu) {
  box.innerHTML = '';
  const list = _subChoices();
  const cur  = list.find(c => c.on && c.key !== 'off');
  const ccSvg = `<span style="font-size:10px;font-weight:800;letter-spacing:-.3px">CC</span>`;
  const gearSvg = `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M19.14 12.94a7.07 7.07 0 0 0 0-1.88l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.03 7.03 0 0 0-1.62-.94l-.36-2.54a.5.5 0 0 0-.5-.42h-3.84a.5.5 0 0 0-.5.42l-.36 2.54c-.59.24-1.13.56-1.62.94l-2.39-.96a.5.5 0 0 0-.6.22L2.67 8.84a.5.5 0 0 0 .12.64l2.03 1.58a7.07 7.07 0 0 0 0 1.88l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32c.13.22.39.3.6.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.04.24.25.42.5.42h3.84c.25 0 .46-.18.5-.42l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .6-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58zM12 15.6A3.6 3.6 0 1 1 12 8.4a3.6 3.6 0 0 1 0 7.2z"/></svg>`;

  // 字幕のところだけ枠で囲う（v52.916・オーナー「どこが字幕の設定パートなのか
  // パッと見で分かりづらい」）。メニューの他の項目と地続きに見えないようにする。
  const grp = document.createElement('div');
  grp.className = 'vp-sub-group';
  box.appendChild(grp);

  const head = document.createElement('div');
  head.className = 'vp-sub-head';
  head.innerHTML = `<span class="ic">${ccSvg}</span><span class="t">字幕</span>`
    + `<span class="now">${_escHtml(cur ? _subChoiceLabel(cur)
          : (_ytCcWanted ? 'YouTubeの字幕' : 'オフ'))}</span>`;
  grp.appendChild(head);

  // アプリの字幕のかたまり（選択肢＋見た目の調整）。ここだけが見た目を変えられる。
  const mine = document.createElement('div');
  mine.className = 'vp-sub-mine';
  grp.appendChild(mine);

  // 字幕の通し番号（オーナー「字幕には全部番号を付けろよ」）。
  // 【ここで宣言する】下の YouTube の行でも使う。else の中で宣言していたため、
  // YouTube動画では「no は未定義」で例外になり、⚙メニューが丸ごと開かなくなった（v52.943）。
  let no = 0;
  if (list.length <= 1) {
    const none = document.createElement('div');
    none.className = 'vp-sub-none';
    none.textContent = 'まだこの動画の字幕はありません';
    mine.appendChild(none);
  } else {
    // 出ているものは番号の丸が塗られる＝選択の印も兼ねる。
    for (const c of list) {
      if (c.key === 'off') continue;   // 「字幕なし」の行は置かない（もう一度押せば消える）
      if (c.src === 'yt') continue;    // YouTube本体の字幕は下の欄に出す
      no++;
      const row = document.createElement('div');
      row.className = 'vp-sub-pick' + (c.on ? ' on' : '');
      // 選ぶところ（行の大部分）
      const hit = document.createElement('button');
      hit.type = 'button';
      hit.className = 'hit';
      hit.innerHTML = `<span class="mk">${no}</span>
        <span class="tx"><span class="nm">${_escHtml(_subChoiceLabel(c))}</span>
        ${c.note ? `<span class="nt">${_escHtml(c.note)}</span>` : ''}</span>`;
      hit.onclick = (ev) => { ev.stopPropagation(); window.wkSubPick(c.key); };
      row.appendChild(hit);
      // 右端の ⚙ ＝ この字幕の見た目を調整（オーナー指示）。
      // YouTube本体の行には付かないので、調整できる／できないが見た目で分かる。
      const cog = document.createElement('button');
      cog.type = 'button';
      cog.className = 'cog';
      cog.title = '字幕の見た目を調整';
      cog.innerHTML = gearSvg;
      cog.onclick = (ev) => {
        ev.stopPropagation();
        const anchor = document.getElementById('vp-more-btn') || document.body;
        closeMenu();
        _gdSubOpenPanel(anchor);
      };
      row.appendChild(cog);
      mine.appendChild(row);
    }
  }

  // YouTube本体の字幕も、アプリの字幕と同じ見た目・同じ入れ物に並べる
  // （v52.944・オーナー「表示デザインが違うのが気になる。統一するべき」）。
  // 違いは「⚙ が付かない（見た目を変えられない）」ことだけ。
  if (_vpCurrentPlat === 'yt') {
    // 一覧が取れているときは、その言語ぶんだけ行を出す。取れていなければ1行。
    const ytList = list.filter(c => c.src === 'yt');
    const mkYt = (label, note, on, onClick) => {
      no++;
      const row = document.createElement('div');
      row.className = 'vp-sub-pick vp-sub-ytcc' + (on ? ' on' : '');   // 見た目は同じ・印だけ
      const hit = document.createElement('button');
      hit.type = 'button';
      hit.className = 'hit';
      hit.innerHTML = `<span class="mk">${no}</span>
        <span class="tx"><span class="nm">${_escHtml(label)}</span>
        ${note ? `<span class="nt">${_escHtml(note)}</span>` : ''}</span>`;
      hit.onclick = (ev) => { ev.stopPropagation(); closeMenu(); onClick(); };
      row.appendChild(hit);
      mine.appendChild(row);
    };
    if (ytList.length) {
      for (const c of ytList) {
        mkYt('YouTube字幕', `${c.name} · ${c.note}`, c.on, () => window.wkSubPick(c.key));
      }
    } else {
      mkYt('YouTube字幕', _ytCcWanted ? (_ytCcCurInfo() || '表示中') : '', _ytCcWanted,
           () => window.wkYtCcToggle());
    }
  }

  // 状態（オーナーのときだけ）。推測せずに原因を見るための行。
  if (window.wkIsOwner?.() && _vpCurrentPlat === 'yt') {
    const d = document.createElement('div');
    d.className = 'vp-sub-state';
    d.textContent = _subStateLine();
    grp.appendChild(d);
  }
}

function _escHtml(v) {
  return String(v == null ? '' : v).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
}

function _menuItem(iconHtml, label, sub, hasArrow = false) {
  const el = document.createElement('div');
  el.className = 'vp-smenu-item';
  el.innerHTML = `
    <div class="vp-smenu-icon">${iconHtml}</div>
    <div class="vp-smenu-texts">
      <div class="vp-smenu-label">${label}</div>
      ${sub ? `<div class="vp-smenu-sub">${sub}</div>` : ''}
    </div>
    ${hasArrow ? `<svg class="vp-smenu-arrow" viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><path d="M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z"/></svg>` : ''}
  `;
  return el;
}

// ── ⚙ の引き出し（v53.118・オーナー決定 mock-vp-drawer.html）──────────────
// 字幕／再生／残す／AI／その他 を1つの引き出しにまとめた。描くのは js/vp-drawer.js。
// ここは「押したら何をするか」「いまの状態」だけを渡す窓口（中身は今までのボタンと同じ関数を呼ぶ）。
// ショートカット（⚙ の右に4つまで）も同じ窓口を通る＝引き出しで押したのと同じ動き。
const _vpActSvg = {
  repeat: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>`,
};
window._vpActKit = {
  plat: () => _vpCurrentPlat,
  inLib: id => (window.videos || []).some(x => x.id === id),   // ライブラリにある動画か（残す＝その動画のデータに書くもの）
  // 各項目のいまの状態: { on, st（小さな説明・状態があるときだけ）, off（押せない）, why（押せない理由） }
  state(k, id) {
    const v = (window.videos || []).find(x => x.id === id);
    const hasAB = _ab.a != null && _ab.b != null && _ab.loop;
    switch (k) {
      case 'rep':  return { on: _vpRepeat !== 'off', st: _vpRepeat === 'list' ? 'リスト全体' : _vpRepeat === 'one' ? 'この動画のみ' : '' };
      case 'shuf': return { on: !!_vpShuffle, st: _vpShuffle ? 'オン' : '' };
      case 'mir':  return { on: !!window._vpMirrored, st: window._vpMirrored ? 'オン' : '' };
      case 'bm':   return { on: false, st: hasAB ? 'ループ区間' : '' };
      case 'loop': { const arm = !!window.wkDrillTapArmed?.(id); return { on: arm, st: arm ? '終わりで押す' : '' }; }
      case 'ts':   return { on: false, st: '' };
      case 'shot': { const ok = _canShootNow(v); return { on: false, st: '', off: !ok, why: ok ? '' : 'この端末では YouTube の画面を撮れません（画面共有が無いため）' }; }
      case 'list': return { on: false, st: '', off: !(window.cvPickListFor && v) };
      case 'drv':  return { on: false, st: '', off: !(id || '').startsWith('gd-') };
      case 'srch': case 'ttl': case 'info': return { on: false, st: '' };
    }
    return { on: false, st: '' };
  },
  // 押したとき。戻り値 true＝引き出しは開いたまま（状態の切り替え）
  run(k, id, anchor) {
    switch (k) {
      case 'rep':  vpCycleRepeat(); return true;
      case 'shuf': vpToggleShuffle(); return true;
      case 'mir':  window.vpToggleMirror?.(); return true;
      case 'bm':   { const hasAB = _ab.a != null && _ab.b != null && _ab.loop; hasAB ? vpAddAbBm(id) : vpAddBm(id); return false; }
      case 'loop': window.wkDrillTap?.(id); return false;
      case 'ts':   window.vpMemoInsertTs?.(id); return false;
      case 'shot': {
        const v = (window.videos || []).find(x => x.id === id);
        if (!_canShootNow(v)) { window.toast?.('この端末では YouTube の画面を撮れません'); return true; }
        window.vpMemoSnapNow?.(id); return false;
      }
      case 'srch': window.vpTogSearchMenu?.({ stopPropagation() {}, currentTarget: anchor, target: anchor }, id); return false;
      case 'ttl':  vpEditTitle(id); return false;
      case 'list': if (window.cvPickListFor) window.cvPickListFor([id], anchor); return false;
      case 'drv':  { const f = (id || '').replace(/^gd-/, ''); if ((id || '').startsWith('gd-')) window.open(`https://drive.google.com/file/d/${f}/view`, '_blank', 'noopener'); return false; }
    }
    return false;
  },
  // 再生速度（X の埋め込みは速度を制御できないので出さない）
  rates: () => (_vpCurrentPlat === 'x' ? [] : VP_RATES.slice()),
  rate: () => _vpGetRate(),
  rateLabel: r => _vpRateLabel(r),
  setRate: r => window.vpSetRate(r),
  // 字幕のかたまり（今までの ⚙ の字幕と同じもの）
  subBlock: (box, close) => {
    window.wkSubMenuSync = () => _subMenuBlock(box, close);   // 字幕が後から見つかったら描き直す
    _subMenuBlock(box, close);
  },
  // AI のかたまりを出すか（今までの AI ボタンと同じ決まり: Drive の動画と YouTube の動画）
  hasAi(id) { const v = (window.videos || []).find(x => x.id === id); return v?.pt === 'gdrive' || !!_vYtId(v); },
};
window.vpTogMoreMenu = function(e, id) {
  e?.stopPropagation?.();
  // 押したボタンのそばに出す（YouTube検索の動画パネルの ••• からも呼ばれる）
  const a = e?.currentTarget && e.currentTarget.isConnected ? e.currentTarget : document.getElementById('vp-more-btn');
  window.wkVpDrawerToggle?.(id, a);
};

function _positionMenu(menu, anchor) {
  menu.style.position = 'fixed';
  menu.style.zIndex   = '10005';  // #vpanel は fc-overlay open時にz-index:10000になる
  menu.style.visibility = 'hidden';
  const k   = window.wkZoomK?.() || 1;   // 表示の大きさで割り戻す（v53.034）
  const vw  = window.innerWidth / k;
  const vh  = window.innerHeight / k;
  const pad = 8;

  // 先にmax-heightを設定してからDOMに追加・計測（スマホ横長対応）
  const maxH = Math.floor(vh * 0.82) - pad;
  menu.style.maxHeight = maxH + 'px';
  menu.style.overflowY = 'auto';
  document.body.appendChild(menu);

  const r0  = anchor.getBoundingClientRect();
  const r   = { top: r0.top / k, bottom: r0.bottom / k, left: r0.left / k, right: r0.right / k };
  const mw  = menu.offsetWidth  || 220;
  const mh  = menu.offsetHeight || 100;

  // 左右（右端クリッピング防止）
  let left = r.right - mw;
  if (left + mw > vw - pad) left = vw - mw - pad;
  if (left < pad) left = pad;

  // 上下: まず上方向、入らなければ下方向、それでも溢れたら上端固定
  let top = r.top - mh - 6;
  if (top < pad) top = r.bottom + 6;
  if (top + mh > vh - pad) top = Math.max(pad, vh - mh - pad);

  menu.style.top  = top + 'px';
  menu.style.left = left + 'px';
  menu.style.visibility = '';
}

function _vpGoSearch(query) {
  if (typeof window.switchTab === 'function') window.switchTab('search');
  setTimeout(() => {
    if (typeof window.ytSrSetQuery === 'function') window.ytSrSetQuery(query);
  }, 80);
}

function _vpGoSearchFree() {
  if (typeof window.switchTab === 'function') window.switchTab('search');
  setTimeout(() => {
    const inp = document.getElementById('yt-sr-input');
    if (inp) { inp.value = ''; inp.focus(); }
  }, 80);
}

// 検査（tools/bm-divider-check.mjs）が自動チャプターの確認画面と書き込みを直接踏むための入口。画面からは使わない
export const _chapDivTest = { review: _chapReviewDialog, divAuto: _divAutoDialog, apply: _applyChapters, sections: _chapSections, indexed: _divFromIndexed, refresh: _refreshBmList, nowSync: _bmNowSync };
