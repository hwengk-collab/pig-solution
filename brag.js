/* ==========================================================================
   돈가랩 · 🐷 전국 돼지 자랑 — brag.js (2026-12-24)
   --------------------------------------------------------------------------
   · Supabase 테이블 public.brag_posts / Storage 버킷 pig-brag /
     RPC public.toggle_brag_like 를 사용합니다. (스키마: docs/supabase-pig-brag-schema.sql)
   · 연결 상태에 따라 화면이 절대 비거나 에러로 멈추지 않습니다.
       live    : 실시간 서버 연결됨 (실시간 구독 + 45초 폴링 보조)
       pending : 키는 있는데 테이블·버킷이 아직 없음 → 예시 데이터 미리 보기 + "서버 준비 중" 안내,
                 15초마다 자동 재확인 → 준비되면 새로고침 없이 바로 live 로 전환
       error   : 네트워크·키 오류 → 예시 데이터 + "다시 시도" 버튼, 30초마다 자동 재시도
       demo    : brag-config.js 값이 비어 있음 → 예시 데이터 데모 모드
       loading : 첫 연결 확인 중
   · 외부 스크립트는 Supabase JS v2 CDN 한 개만 씁니다.
   ========================================================================== */
(function () {
  'use strict';

  /* ------------------------------------------------------------------ 설정 */
  var CFG = window.BRAG_CONFIG || {};
  var URL_ = String(CFG.supabaseUrl || '').trim().replace(/\/+$/, '');
  var KEY_ = String(CFG.supabaseAnonKey || '').trim();
  var HAS_KEYS = /^https:\/\/[a-z0-9.-]+$/i.test(URL_) && KEY_.length >= 20;
  var BUCKET = String(CFG.bucket || 'pig-brag').trim() || 'pig-brag';
  var SDK_URL = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';

  var MAX_CAPTION = 40;
  var MAX_NICK = 20;
  var MAX_UPLOAD_BYTES = 5 * 1024 * 1024;   // Storage 버킷 제한
  var MAX_INPUT_BYTES = 25 * 1024 * 1024;   // 원본 사진 상한 (이 이상은 선택 단계에서 안내)
  var MAX_EDGE = 1280;                      // 압축 후 최대 가로 폭(px)
  var JPEG_QUALITY = 0.82;                  // 압축 품질
  var FETCH_LIMIT = 500;
  var DEFAULT_NICK = '익명 농가';
  var CONTACT_EMAIL = 'contact@dongalab.kr';
  var LS_VOTER = 'dongalab_brag_voter_v1';
  var LS_LIKED = 'dongalab_brag_liked_v1';
  var KST_MS = 9 * 3600 * 1000;
  var DAY_MS = 24 * 3600 * 1000;
  var POLL_PENDING_MS = 15000;
  var POLL_LIVE_MS = 45000;
  var POLL_ERROR_MS = 30000;

  var HEART_PATH = 'M12 20.3c-.3 0-.6-.1-.8-.3C7 16.4 3.5 13.2 3.5 9.4 3.5 6.7 5.6 4.6 8.2 4.6c1.4 0 2.8.7 3.8 1.9 1-1.2 2.4-1.9 3.8-1.9 2.6 0 4.7 2.1 4.7 4.8 0 3.8-3.5 7-7.7 10.6-.2.2-.5.3-.8.3z';
  var CROWN_PATH = 'M3 8.2l4.3 3.3L12 4.2l4.7 7.3L21 8.2l-1.7 10.1H4.7L3 8.2z';
  var heartSvg = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + HEART_PATH + '"/></svg>';

  /* ------------------------------------------------------------------ 상태 */
  var state = {
    mode: HAS_KEYS ? 'loading' : 'demo',
    tab: 'week',
    posts: [],
    liked: loadLiked(),
    pendingLikes: {},
    banner: null,
    client: null,
    channel: null,
    fetching: null,
    pollTimer: null,
    refreshTimer: null,
    sdkPromise: null
  };

  /* ------------------------------------------------------------------ DOM */
  function $(id) { return document.getElementById(id); }
  var podiumSec = $('podium-sec'), podiumEl = $('podium'), gridEl = $('grid'), feedSec = $('feed-sec');
  var podiumTitleText = $('podium-title-text'), podiumNote = $('podium-note');
  var feedTitleText = $('feed-title-text'), feedNote = $('feed-note'), feedPanel = $('feed-panel');
  var emptyEl = $('empty-state'), emptyText = $('empty-text');
  var tabs = Array.prototype.slice.call(document.querySelectorAll('.tab'));
  var modal = $('upload-modal'), form = $('upload-form'), doneEl = $('upload-done');
  var fileInput = $('up-photo'), dropzone = $('dropzone'), dzEmpty = $('dz-empty'), dzPhoto = $('dz-photo');
  var dzImg = $('dz-img'), dzName = $('dz-name'), dzSize = $('dz-size');
  var regionEl = $('up-region'), aliasEl = $('up-alias'), bragEl = $('up-brag'), counterEl = $('brag-count');
  var chkBio = $('chk-bio'), chkAnon = $('chk-anon'), submitBtn = $('up-submit');
  var uploadErrorEl = $('upload-error'), toastEl = $('toast');

  var selected = { blob: null, url: null, name: '', originalBytes: 0, width: 0, height: 0, busy: false, token: 0 };
  var formBusy = false;
  var lastFocus = null;
  var toastTimer = null;
  var voterMem = null;
  var voterHashCache = {};

  /* ------------------------------------------------------------------ 유틸 */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(n) { return Number(n || 0).toLocaleString('ko-KR'); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function kb(bytes) {
    if (bytes >= 1048576) return (bytes / 1048576).toFixed(1) + ' MB';
    return Math.max(1, Math.round(bytes / 1024)) + ' KB';
  }
  function randomHex(bytes) {
    var arr = new Uint8Array(bytes);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(arr);
    else for (var i = 0; i < bytes; i++) arr[i] = Math.floor(Math.random() * 256);
    var out = '';
    for (var j = 0; j < arr.length; j++) out += (arr[j] < 16 ? '0' : '') + arr[j].toString(16);
    return out;
  }
  function safeStoreGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function safeStoreSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* private mode */ } }
  function loadLiked() {
    try {
      var raw = JSON.parse(safeStoreGet(LS_LIKED) || '[]');
      var map = {};
      if (Array.isArray(raw)) raw.forEach(function (id) { if (typeof id === 'string') map[id] = true; });
      return map;
    } catch (e) { return {}; }
  }
  function saveLiked() {
    try {
      var ids = Object.keys(state.liked).filter(function (k) { return state.liked[k]; }).slice(-500);
      safeStoreSet(LS_LIKED, JSON.stringify(ids));
    } catch (e) { /* ignore */ }
  }
  function safeImageUrl(u) {
    var s = String(u || '').trim();
    if (/^https:\/\//i.test(s) || /^http:\/\//i.test(s)) return s;
    if (/^images\//.test(s) || /^\.\//.test(s)) return s;
    if (/^data:image\/(jpeg|png|webp|gif);base64,/i.test(s)) return s;
    return '';
  }
  function cssSafeId(id) { return String(id).replace(/["\\]/g, ''); }

  /* ------------------------------------------- 시간: 주간·월간 기준은 한국 시각(KST) */
  function kstDate(ms) { return new Date(ms + KST_MS); }
  function startOfWeekKst(nowMs) {
    var s = kstDate(nowMs);
    var back = (s.getUTCDay() + 6) % 7; // 월요일 시작
    return Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate() - back) - KST_MS;
  }
  function startOfMonthKst(nowMs) {
    var s = kstDate(nowMs);
    return Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), 1) - KST_MS;
  }
  function fmtMD(ms) {
    var s = kstDate(ms);
    return (s.getUTCMonth() + 1) + '.' + s.getUTCDate();
  }
  function fmtMonth(ms) {
    return (kstDate(ms).getUTCMonth() + 1) + '월';
  }
  function koreanToday() {
    var days = ['일', '월', '화', '수', '목', '금', '토'];
    var s = kstDate(Date.now());
    return s.getUTCFullYear() + '년 ' + (s.getUTCMonth() + 1) + '월 ' + s.getUTCDate() + '일 ' + days[s.getUTCDay()] + '요일';
  }

  /* ------------------------------------------------------------------ 예시 데이터 */
  function demoSample() {
    var now = Date.now();
    var H = 3600 * 1000;
    var rows = [
      { id: 'sample-1', nickname: '안성아재', region: '경기', caption: '우리 1번방 맏형, 출하 1등급 84% 찍었어요!', image_url: 'images/art-krei-june-outlook.jpg', likes_count: 412, created_at: now - 5 * H },
      { id: 'sample-2', nickname: '홍성 풀빵이', region: '충남', caption: '이유 후 첫 사료 시간, 22마리 다 건강해요!', image_url: 'images/art-winter-farm-checklist.jpg', likes_count: 356, created_at: now - 1 * DAY_MS - 2 * H },
      { id: 'sample-3', nickname: '평택 순정이', region: '경기', caption: '이표 단 순정이, 오늘도 잘 먹고 푹 잤어요.', image_url: 'images/art-anseong-fmd-december.jpg', likes_count: 301, created_at: now - 2 * DAY_MS - 3 * H },
      { id: 'sample-4', nickname: '나주 호박고구마', region: '전남', caption: '자돈방 40마리, 붙어 잠드는 모습 좀 보세요!', image_url: 'images/art-krei-september-outlook.jpg', likes_count: 287, created_at: now - 3 * DAY_MS },
      { id: 'sample-5', nickname: '청주 햇살', region: '충북', caption: '햇살 드는 돈방, 오늘 환기 상태 최고예요!', image_url: 'images/art-october-average-5860.jpg', likes_count: 244, created_at: now - 1 * DAY_MS - 6 * H },
      { id: 'sample-6', nickname: '홍천 산골', region: '강원', caption: '산바람 맞고 자란 녀석들, 다 모여 있네요.', image_url: 'images/art-september-average-6686.jpg', likes_count: 198, created_at: now - 8 * DAY_MS },
      { id: 'sample-7', nickname: '당진 구름이', region: '충남', caption: '출하 전날, 마지막 사진 한 장 남겨 봐요.', image_url: 'images/art-september-after-chuseok.jpg', likes_count: 176, created_at: now - 10 * DAY_MS },
      { id: 'sample-8', nickname: '이천 바닥지기', region: '경기', caption: '새로 닦은 돈사 바닥, 우리 돼지들 만족 100점!', image_url: 'images/article-guide.jpg', likes_count: 155, created_at: now - 15 * DAY_MS }
    ];
    return rows.map(normalizePost);
  }
  function normalizePost(r) {
    var ts = (typeof r.created_at === 'number') ? r.created_at : (Date.parse(r.created_at || '') || Date.now());
    return {
      id: String(r.id),
      nickname: String(r.nickname || DEFAULT_NICK).trim() || DEFAULT_NICK,
      region: r.region ? String(r.region).trim() : '',
      caption: String(r.caption || ''),
      image_url: String(r.image_url || ''),
      likes_count: Math.max(0, parseInt(r.likes_count, 10) || 0),
      created_at: new Date(ts).toISOString(),
      _ts: ts
    };
  }

  /* ------------------------------------------------------------------ 배너 · 상태 표시 */
  function setBanner(type, title, text, action) {
    state.banner = { type: type, title: title, text: text, action: action || null };
    renderBanner();
  }
  function hideBanner() {
    state.banner = null;
    renderBanner();
  }
  function renderBanner() {
    var el = $('mode-banner');
    if (!el) return;
    var b = state.banner;
    if (!b) { el.hidden = true; el.innerHTML = ''; return; }
    el.className = 'mode-banner is-' + b.type;
    el.hidden = false;
    el.innerHTML = '<span class="mb-dot" aria-hidden="true"></span>' +
      '<span class="mb-text"><b>' + esc(b.title) + '</b>' + esc(b.text) + '</span>' +
      (b.action === 'retry' ? '<button class="mb-btn" type="button" data-banner-retry>다시 시도</button>' : '');
  }
  function renderChip() {
    var chip = $('mode-chip');
    if (!chip) return;
    var live = state.mode === 'live';
    chip.classList.toggle('is-live', live);
    if (live) chip.textContent = '실시간 연결됨';
    else if (state.mode === 'loading') chip.textContent = '연결 확인 중';
    else chip.textContent = '예시 데이터';
  }
  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('is-visible'); }, 3400);
  }

  /* ------------------------------------------------------------------ Supabase 연결 */
  function loadSdk() {
    if (window.supabase && typeof window.supabase.createClient === 'function') return Promise.resolve();
    if (state.sdkPromise) return state.sdkPromise;
    state.sdkPromise = new Promise(function (resolve, reject) {
      var existing = document.querySelector('script[data-brag-sdk]');
      if (existing) {
        existing.addEventListener('load', function () { resolve(); });
        existing.addEventListener('error', function () { state.sdkPromise = null; reject(new Error('sdk_load_failed')); });
        return;
      }
      var s = document.createElement('script');
      s.src = SDK_URL;
      s.async = true;
      s.setAttribute('data-brag-sdk', '1');
      s.onload = function () {
        if (window.supabase && typeof window.supabase.createClient === 'function') resolve();
        else { state.sdkPromise = null; reject(new Error('sdk_load_failed')); }
      };
      s.onerror = function () { state.sdkPromise = null; reject(new Error('sdk_load_failed')); };
      document.head.appendChild(s);
    });
    return state.sdkPromise;
  }

  function classifyFetchError(err) {
    var msg = String((err && (err.message || err.error_description || err.details || err.hint)) || err || '');
    var code = err && err.code ? String(err.code) : '';
    if (code === 'PGRST205' || code === '42P01' || /could not find the table|does not exist|schema cache/i.test(msg)) return { needsSetup: true, kind: 'missing_table' };
    if (code === 'PGRST202' || /could not find the function/i.test(msg)) return { needsSetup: true, kind: 'missing_function' };
    if (/bucket not found/i.test(msg)) return { needsSetup: true, kind: 'missing_bucket' };
    return { needsSetup: false, kind: 'other' };
  }

  function fetchPosts() {
    return state.client
      .from('brag_posts')
      .select('id,nickname,region,caption,image_url,likes_count,created_at')
      .eq('is_approved', true)
      .order('created_at', { ascending: false })
      .limit(FETCH_LIMIT);
  }

  function refresh(opts) {
    opts = opts || {};
    if (!state.client) return Promise.resolve();
    if (state.fetching) return state.fetching;
    var p = fetchPosts().then(function (res) {
      state.fetching = null;
      if (res && res.error) { onFetchError(res.error, opts); return; }
      state.posts = (res && res.data ? res.data : []).map(normalizePost);
      if (state.mode !== 'live') { enterLive(); return; }
      if (state.banner && state.banner.type === 'warn') hideBanner();
      renderAll();
    }, function (err) {
      state.fetching = null;
      onFetchError(err, opts);
    });
    state.fetching = p;
    return p;
  }

  function onFetchError(err, opts) {
    opts = opts || {};
    var info = classifyFetchError(err);
    if (typeof console !== 'undefined' && console.warn) console.warn('[전국 돼지 자랑] 서버 요청 실패', err);

    if (state.mode === 'pending' || state.mode === 'error') {
      if (opts.manual) {
        if (info.needsSetup) {
          setBanner('pending', '실시간 게시판 서버를 준비하고 있어요', ' — 지금은 예시 데이터 미리 보기예요. SQL 설정이 끝나면 새로고침 없이 자동으로 연결돼요.');
        } else {
          setBanner('warn', '아직 연결되지 않아요', ' — 잠시 후 다시 시도해 주세요. 지금은 예시 데이터를 보여 드려요.', 'retry');
        }
      }
      return; // 다음 자동 재시도 주기에 다시 확인
    }
    if (state.mode === 'live') {
      setBanner('warn', '서버와 연결이 잠시 원활하지 않아요', ' — 자동으로 다시 연결하고 있어요. 보고 있던 자랑은 그대로 볼 수 있어요.');
      return;
    }
    // loading
    if (info.needsSetup) enterPending();
    else enterError();
  }

  function enterLoading() {
    state.mode = 'loading';
    renderAll();
    loadSdk().then(function () {
      state.client = window.supabase.createClient(URL_, KEY_, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
      });
      return refresh({ initial: true });
    }).catch(function (err) {
      if (typeof console !== 'undefined' && console.warn) console.warn('[전국 돼지 자랑] SDK/연결 초기화 실패', err);
      enterError();
    });
  }

  function enterLive() {
    state.mode = 'live';
    hideBanner();
    renderAll();
    startRealtime();
    startPolling(POLL_LIVE_MS);
  }

  function enterPending() {
    if (state.mode === 'pending') return;
    state.mode = 'pending';
    state.posts = demoSample();
    setBanner('pending', '실시간 게시판 서버를 준비하고 있어요', ' — 지금은 예시 데이터 미리 보기예요. SQL 설정이 끝나면 자동으로 연결되고, 사진 올리기도 그때부터 열려요.');
    renderAll();
    startPolling(POLL_PENDING_MS);
  }

  function enterError() {
    state.mode = 'error';
    state.posts = demoSample();
    setBanner('warn', '실시간 서버에 연결하지 못했어요', ' — 잠시 후 다시 시도해 주세요. 지금은 예시 데이터를 보여 드려요.', 'retry');
    renderAll();
    startPolling(POLL_ERROR_MS);
  }

  function retryConnection() {
    if (!HAS_KEYS) return;
    if (!state.client) {
      setBanner('pending', '실시간 게시판에 연결하는 중이에요', ' 잠시만 기다려 주세요.');
      enterLoading();
      return;
    }
    if (state.mode === 'live') { refresh({ manual: true }); return; }
    setBanner('pending', '다시 연결하는 중이에요', ' 잠시만 기다려 주세요.');
    refresh({ manual: true });
  }

  function startPolling(ms) {
    if (state.pollTimer) clearInterval(state.pollTimer);
    state.pollTimer = setInterval(function () {
      if (document.hidden) return;
      refresh();
    }, ms);
  }

  function scheduleRefresh(delay) {
    if (state.refreshTimer) clearTimeout(state.refreshTimer);
    state.refreshTimer = setTimeout(function () { state.refreshTimer = null; refresh(); }, delay || 400);
  }

  function startRealtime() {
    if (!state.client || state.channel) return;
    try {
      state.channel = state.client
        .channel('brag_posts_feed')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'brag_posts' }, function () {
          scheduleRefresh(500);
        })
        .subscribe(function (status) {
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            if (typeof console !== 'undefined' && console.warn) console.warn('[전국 돼지 자랑] 실시간 채널 상태:', status, '(폴링으로 계속 갱신)');
          }
        });
    } catch (e) {
      if (typeof console !== 'undefined' && console.warn) console.warn('[전국 돼지 자랑] 실시간 구독 생략', e);
    }
  }

  /* ------------------------------------------------------------------ 정렬 · 렌더 */
  function findPost(id) {
    for (var i = 0; i < state.posts.length; i++) if (state.posts[i].id === id) return state.posts[i];
    return null;
  }
  function byLikesThenNewest(a, b) {
    return (b.likes_count - a.likes_count) || (b._ts - a._ts);
  }
  function visiblePosts() {
    var now = Date.now();
    var arr = state.posts.slice();
    if (state.tab === 'week') {
      var ws = startOfWeekKst(now);
      arr = arr.filter(function (p) { return p._ts >= ws; });
      arr.sort(byLikesThenNewest);
    } else if (state.tab === 'month') {
      var ms = startOfMonthKst(now);
      arr = arr.filter(function (p) { return p._ts >= ms; });
      arr.sort(byLikesThenNewest);
    } else {
      arr.sort(function (a, b) { return b._ts - a._ts; });
    }
    return arr;
  }

  function whoHtml(p) {
    return '<div class="who">' +
      (p.region ? '<span class="region">' + esc(p.region) + '</span>' : '') +
      '<span class="alias">' + esc(p.nickname) + '</span></div>';
  }
  function imgAlt(p) {
    return (p.region ? p.region + ' ' : '') + p.nickname + '의 돼지 자랑 사진';
  }
  function imgHtml(p, src, loading) {
    var u = safeImageUrl(p.image_url);
    if (!u) return '';
    return '<img src="' + esc(u) + '" alt="' + esc(imgAlt(p)) + '" loading="' + loading + '" ' +
      'onerror="this.onerror=null;this.style.display=\'none\';var w=this.parentNode;if(w){w.classList.add(\'img-error\');}">';
  }
  function likeBtn(p) {
    var pressed = !!state.liked[p.id];
    return '<button class="like-btn" type="button" data-like="' + esc(p.id) + '" aria-pressed="' + pressed + '" ' +
      'aria-label="' + esc(p.nickname) + ' 자랑에 좋아요">' + heartSvg +
      '<span class="like-count">' + num(p.likes_count) + '</span></button>';
  }
  function reportLink(p) {
    var subj = '[돈가랩 전국 돼지 자랑 신고] 게시물 ' + p.id;
    var body = '신고할 게시물 id: ' + p.id + '\n페이지: https://dongalab.kr/brag.html\n신고 사유: ';
    return '<a class="report-link" href="mailto:' + CONTACT_EMAIL + '?subject=' + encodeURIComponent(subj) + '&body=' + encodeURIComponent(body) + '" ' +
      'aria-label="이 게시물 신고하기 (' + esc(p.id) + ')">신고</a>';
  }
  function footRightHtml(p) {
    return '<span class="foot-right"><span class="date">' + esc(fmtMD(p._ts)) + '</span>' + reportLink(p) + '</span>';
  }
  function crownSvg() {
    return '<svg class="crown" viewBox="0 0 24 24" aria-hidden="true"><path d="' + CROWN_PATH + '" fill="#E8A800" stroke="#7A4E00" stroke-width="1.4" stroke-linejoin="round"/><circle cx="3" cy="7" r="1.6" fill="#E8A800" stroke="#7A4E00" stroke-width="1.1"/><circle cx="12" cy="3.4" r="1.6" fill="#E8A800" stroke="#7A4E00" stroke-width="1.1"/><circle cx="21" cy="7" r="1.6" fill="#E8A800" stroke="#7A4E00" stroke-width="1.1"/></svg>';
  }
  function podiumCard(p, rank) {
    return '<article class="podium-card" data-rank="' + rank + '" data-id="' + esc(p.id) + '">' +
      '<div class="p-photo">' +
        imgHtml(p, p.image_url, 'eager') +
        '<span class="rank-badge r' + rank + '">' + (rank === 1 ? crownSvg() : '') + rank + '위</span>' +
      '</div>' +
      '<div class="p-body">' +
        whoHtml(p) +
        '<p class="brag">' + esc(p.caption) + '</p>' +
        '<div class="p-foot">' + likeBtn(p) + footRightHtml(p) + '</div>' +
      '</div>' +
    '</article>';
  }
  function galleryCard(p, rank) {
    return '<article class="card" data-id="' + esc(p.id) + '">' +
      '<div class="c-photo">' +
        imgHtml(p, p.image_url, 'lazy') +
        (rank ? '<span class="rank-pill">' + rank + '위</span>' : '') +
      '</div>' +
      '<div class="c-body">' +
        whoHtml(p) +
        '<p class="brag">' + esc(p.caption) + '</p>' +
        '<div class="c-foot">' + likeBtn(p) + footRightHtml(p) + '</div>' +
      '</div>' +
    '</article>';
  }

  function renderTabs() {
    tabs.forEach(function (t) {
      var on = t.getAttribute('data-tab') === state.tab;
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
    });
    if (feedPanel) feedPanel.setAttribute('aria-labelledby', 'tab-' + state.tab);
  }

  function renderStatus() {
    renderChip();
    renderBanner();
  }

  function renderFeed() {
    var tab = state.tab;
    var now = Date.now();
    var totalEl = $('total-count');
    if (totalEl) totalEl.textContent = String(state.posts.length);
    var emptyBtn = emptyEl ? emptyEl.querySelector('.mini-upload') : null;

    if (state.mode === 'loading' && state.posts.length === 0) {
      podiumSec.hidden = true; feedSec.hidden = true;
      gridEl.innerHTML = ''; podiumEl.innerHTML = '';
      emptyEl.hidden = false;
      emptyText.innerHTML = '자랑을 불러오는 중…<small>잠시만 기다려 주세요.</small>';
      if (emptyBtn) emptyBtn.hidden = true;
      return;
    }
    if (emptyBtn) emptyBtn.hidden = false;

    var arr = visiblePosts();
    if (arr.length === 0) {
      podiumSec.hidden = true; feedSec.hidden = true;
      gridEl.innerHTML = ''; podiumEl.innerHTML = '';
      emptyEl.hidden = false;
      if (tab === 'week') {
        emptyText.innerHTML = '이번 주에 올라온 자랑이 아직 없어요.<small>사진 한 장과 40자 한 줄로 첫 자랑을 올려 주세요!</small>';
      } else if (tab === 'month') {
        emptyText.innerHTML = '이달에 올라온 자랑이 아직 없어요.<small>다른 탭에서 지난 자랑을 보거나 첫 자랑을 올려 주세요.</small>';
      } else {
        emptyText.innerHTML = '아직 올라온 자랑이 없어요.<small>사진 한 장과 40자 한 줄로 첫 자랑을 올려 주세요!</small>';
      }
      return;
    }
    emptyEl.hidden = true;

    if (tab === 'latest') {
      podiumSec.hidden = true;
      feedSec.hidden = false;
      feedTitleText.textContent = '최신 자랑';
      feedNote.textContent = arr.length + '건 · 방금 올라온 순';
      podiumEl.innerHTML = '';
      gridEl.innerHTML = arr.map(function (p) { return galleryCard(p, 0); }).join('');
      return;
    }

    var ws = startOfWeekKst(now);
    var ms = startOfMonthKst(now);
    if (tab === 'week') {
      podiumTitleText.textContent = '이번 주 TOP 3';
      podiumNote.textContent = fmtMD(ws) + ' – ' + fmtMD(ws + 6 * DAY_MS) + ' · 이번 주 좋아요 순';
      feedTitleText.textContent = '이번 주 다른 자랑';
    } else {
      podiumTitleText.textContent = '이달의 TOP 3';
      podiumNote.textContent = fmtMonth(ms) + ' · 이달 좋아요 순';
      feedTitleText.textContent = '이달의 다른 자랑';
    }

    if (arr.length >= 3) {
      var top = arr.slice(0, 3), rest = arr.slice(3);
      podiumSec.hidden = false;
      podiumEl.innerHTML = top.map(function (p, i) { return podiumCard(p, i + 1); }).join('');
      if (rest.length === 0) {
        feedSec.hidden = true;
        gridEl.innerHTML = '';
      } else {
        feedSec.hidden = false;
        feedNote.textContent = rest.length + '건';
        gridEl.innerHTML = rest.map(function (p, i) { return galleryCard(p, i + 4); }).join('');
      }
    } else {
      // 글이 3건 미만이면 포디엄 대신 갤러리로만 보여 줍니다.
      podiumSec.hidden = true;
      podiumEl.innerHTML = '';
      feedSec.hidden = false;
      feedTitleText.textContent = tab === 'week' ? '이번 주 자랑' : '이달의 자랑';
      feedNote.textContent = arr.length + '건';
      gridEl.innerHTML = arr.map(function (p, i) { return galleryCard(p, i + 1); }).join('');
    }
  }

  function renderAll() {
    renderTabs();
    renderFeed();
    renderStatus();
  }

  /* ------------------------------------------------------------------ 탭 */
  function selectTab(tab) {
    if (state.tab === tab) return;
    state.tab = tab;
    renderTabs();
    renderFeed();
  }

  /* ------------------------------------------------------------------ 좋아요 (voter_hash) */
  function getVoterId() {
    var id = safeStoreGet(LS_VOTER);
    if (id && /^[a-f0-9]{32}$/.test(id)) return id;
    id = randomHex(16);
    safeStoreSet(LS_VOTER, id);
    return id;
  }
  function toHex(buf) {
    var arr = new Uint8Array(buf), out = '';
    for (var i = 0; i < arr.length; i++) out += (arr[i] < 16 ? '0' : '') + arr[i].toString(16);
    return out;
  }
  function getVoterHash() {
    var id = getVoterId();
    if (voterHashCache[id]) return Promise.resolve(voterHashCache[id]);
    // 개인 정보가 없는 브라우저 랜덤 ID → 가능하면 SHA-256 해시로 변환해 저장
    try {
      if (window.crypto && window.crypto.subtle && window.TextEncoder) {
        var data = new TextEncoder().encode('dongalab-brag:' + id);
        return window.crypto.subtle.digest('SHA-256', data).then(function (buf) {
          var h = toHex(buf);
          voterHashCache[id] = h;
          return h;
        }, function () { return id; });
      }
    } catch (e) { /* fall through */ }
    return Promise.resolve(id);
  }

  function updateLikeButtons(id, pop) {
    var p = findPost(id);
    if (!p) return;
    var sel = '.like-btn[data-like="' + cssSafeId(id) + '"]';
    var nodes = document.querySelectorAll(sel);
    Array.prototype.forEach.call(nodes, function (b) {
      b.setAttribute('aria-pressed', state.liked[id] ? 'true' : 'false');
      var c = b.querySelector('.like-count');
      if (c) c.textContent = num(p.likes_count);
      if (pop) {
        b.classList.remove('pop');
        void b.offsetWidth;
        b.classList.add('pop');
      }
    });
  }

  function toggleLike(id) {
    var p = findPost(id);
    if (!p || state.pendingLikes[id]) return;
    var prevLiked = !!state.liked[id];
    var prevCount = p.likes_count;

    // 낙관적 반영(클릭 즉시)
    var nextLiked = !prevLiked;
    state.liked[id] = nextLiked;
    p.likes_count = Math.max(0, prevCount + (nextLiked ? 1 : -1));
    saveLiked();
    updateLikeButtons(id, true);

    if (state.mode !== 'live' || !state.client) return; // 예시·준비 중 모드에서는 이 브라우저에서만 토글

    state.pendingLikes[id] = true;
    getVoterHash().then(function (hash) {
      return state.client.rpc('toggle_brag_like', { p_post_id: id, p_voter_hash: hash });
    }).then(function (res) {
      if (res && res.error) throw res.error;
      var data = (res && res.data) || {};
      var latest = findPost(id);
      if (latest && typeof data.likes_count === 'number') latest.likes_count = Math.max(0, data.likes_count);
      if (typeof data.liked === 'boolean') state.liked[id] = data.liked;
      saveLiked();
      updateLikeButtons(id, false);
      if (typeof data.liked === 'boolean' && data.liked !== nextLiked) {
        // 서버 기준 상태가 달랐다면 목록 순서를 다시 계산
        renderFeed();
      }
    }).catch(function (err) {
      if (typeof console !== 'undefined' && console.warn) console.warn('[전국 돼지 자랑] 좋아요 실패', err);
      state.liked[id] = prevLiked;
      var cur = findPost(id);
      if (cur) cur.likes_count = prevCount;
      saveLiked();
      updateLikeButtons(id, false);
      var info = classifyFetchError(err);
      if (info.needsSetup) {
        // 서버 설정이 사라진 경우: 상태를 다시 확인하도록 유도
        refresh({ manual: true });
        toast('좋아요를 서버에 저장하지 못했어요. 잠시 후 다시 시도해 주세요.');
      } else {
        toast('좋아요 처리에 실패했어요. 잠시 후 다시 시도해 주세요.');
      }
    }).then(function () {
      delete state.pendingLikes[id];
    });
  }

  /* ------------------------------------------------------------------ 이미지 압축 (Canvas) */
  function loadImageFromFile(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () { URL.revokeObjectURL(url); resolve(img); };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('사진을 읽지 못했어요. JPG·PNG 사진을 골라 주세요.')); };
      img.src = url;
    });
  }
  function compressImage(file) {
    return loadImageFromFile(file).then(function (img) {
      var sw = img.naturalWidth || img.width, sh = img.naturalHeight || img.height;
      if (!sw || !sh) throw new Error('사진 크기를 확인할 수 없어요. 다른 사진을 골라 주세요.');
      var ratio = Math.min(1, MAX_EDGE / sw);
      var w = Math.max(1, Math.round(sw * ratio)), h = Math.max(1, Math.round(sh * ratio));
      var canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      var ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('이 브라우저에서는 사진을 압축할 수 없어요.');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, w, h);
      ctx.imageSmoothingEnabled = true;
      if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, w, h);
      return new Promise(function (resolve) {
        canvas.toBlob(function (blob) {
          resolve({ blob: blob, width: w, height: h, originalBytes: file.size, error: (!blob ? '사진 변환에 실패했어요. 다른 사진으로 시도해 주세요.' : null) });
        }, 'image/jpeg', JPEG_QUALITY);
      });
    });
  }

  /* ------------------------------------------------------------------ 업로드 모달 */
  function showUploadError(msg) {
    if (!uploadErrorEl) return;
    uploadErrorEl.textContent = msg;
    uploadErrorEl.hidden = false;
  }
  function hideUploadError() {
    if (!uploadErrorEl) return;
    uploadErrorEl.hidden = true;
    uploadErrorEl.textContent = '';
  }
  function updateCounter() {
    var len = bragEl.value.length;
    counterEl.textContent = len + ' / ' + MAX_CAPTION;
    counterEl.classList.toggle('is-warn', len >= 35 && len <= MAX_CAPTION);
    counterEl.classList.toggle('is-over', len > MAX_CAPTION);
  }
  function validate() {
    var len = bragEl.value.length;
    var ok = !!(selected.blob && !selected.busy) &&
      !!regionEl.value &&
      bragEl.value.trim().length >= 1 && len <= MAX_CAPTION &&
      chkBio.checked && chkAnon.checked &&
      !formBusy;
    submitBtn.disabled = !ok;
    submitBtn.textContent = formBusy ? '올리는 중…' : '올리기';
  }
  function clearPhoto() {
    selected.token++;
    if (selected.url) { try { URL.revokeObjectURL(selected.url); } catch (e) { /* ignore */ } }
    selected.blob = null; selected.url = null; selected.name = '';
    selected.originalBytes = 0; selected.width = 0; selected.height = 0; selected.busy = false;
    try { dzImg.removeAttribute('src'); } catch (e) { /* ignore */ }
    dzEmpty.hidden = false;
    dzPhoto.hidden = true;
    dropzone.classList.remove('has-photo', 'is-drag');
    try { fileInput.value = ''; } catch (e) { /* ignore */ }
    validate();
  }
  function setPhoto(file) {
    hideUploadError();
    if (!file) return;
    if (!/^image\//i.test(file.type || '')) { showUploadError('이미지 파일(JPG·PNG)만 올릴 수 있어요.'); return; }
    if (!file.size) { showUploadError('빈 파일은 올릴 수 없어요.'); return; }
    if (file.size > MAX_INPUT_BYTES) { showUploadError('사진이 너무 커요. 25MB 이하 사진을 골라 주세요.'); return; }

    var token = ++selected.token;
    selected.busy = true;
    selected.blob = null;
    if (selected.url) { try { URL.revokeObjectURL(selected.url); } catch (e) { /* ignore */ } }
    selected.url = URL.createObjectURL(file);
    dzImg.src = selected.url;
    dzName.textContent = file.name || '사진';
    dzSize.textContent = '사진을 압축하는 중… (' + kb(file.size) + ')';
    dzEmpty.hidden = true; dzPhoto.hidden = false;
    dropzone.classList.add('has-photo');
    validate();

    compressImage(file).then(function (out) {
      if (token !== selected.token) return;
      selected.busy = false;
      if (!out || !out.blob) {
        clearPhoto();
        showUploadError((out && out.error) || '사진을 변환하지 못했어요. 다른 사진으로 시도해 주세요.');
        return;
      }
      if (out.blob.size > MAX_UPLOAD_BYTES) {
        clearPhoto();
        showUploadError('압축 후에도 사진이 5MB 를 넘어요. 더 작은 사진을 골라 주세요.');
        return;
      }
      selected.blob = out.blob;
      selected.width = out.width; selected.height = out.height;
      selected.originalBytes = file.size;
      selected.name = file.name || 'photo.jpg';
      if (selected.url) { try { URL.revokeObjectURL(selected.url); } catch (e) { /* ignore */ } }
      selected.url = URL.createObjectURL(out.blob);
      dzImg.src = selected.url;
      dzSize.textContent = kb(file.size) + ' → ' + kb(out.blob.size) + ' · ' + out.width + '×' + out.height + ' (자동 압축 완료)';
      validate();
    }).catch(function (err) {
      if (token !== selected.token) return;
      selected.busy = false;
      clearPhoto();
      showUploadError((err && err.message) || '사진을 읽지 못했어요. JPG·PNG 사진을 골라 주세요.');
    });
  }

  function resetForm() {
    try { form.reset(); } catch (e) { /* ignore */ }
    formBusy = false;
    clearPhoto();
    hideUploadError();
    form.hidden = false;
    doneEl.hidden = true;
    updateCounter();
    validate();
  }
  function openModal() {
    lastFocus = document.activeElement;
    resetForm();
    modal.hidden = false;
    document.body.classList.add('modal-open');
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { modal.classList.add('open'); });
    });
    var closeBtn = modal.querySelector('.modal-close');
    if (closeBtn) closeBtn.focus();
  }
  function closeModal() {
    modal.classList.remove('open');
    document.body.classList.remove('modal-open');
    window.setTimeout(function () {
      modal.hidden = true;
      resetForm();
    }, 200);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }

  function buildUploadPath() {
    var s = kstDate(Date.now());
    var ym = s.getUTCFullYear() + '/' + pad2(s.getUTCMonth() + 1);
    return 'uploads/' + ym + '/' + Date.now().toString(36) + '-' + randomHex(6) + '.jpg';
  }

  function friendlySubmitError(err) {
    var msg = String((err && (err.message || err.error_description || err.details)) || err || '');
    var code = err && err.code ? String(err.code) : '';
    var status = err && err.statusCode ? String(err.statusCode) : '';
    if (/row-level security|violates check constraint|violates row-level/i.test(msg)) return '입력 내용을 확인해 주세요. 한 줄 자랑은 40자 이내, 체크 항목은 모두 동의해야 해요.';
    if (/bucket not found/i.test(msg)) return '사진 저장소가 아직 준비되지 않았어요. 잠시 후 다시 시도해 주세요.';
    if (/payload too large|exceeded the maximum|too large|maximum allowed size/i.test(msg) || status === '413') return '사진 용량이 5MB 를 넘어요. 다른 사진으로 시도해 주세요.';
    if (/mime type|invalid mime/i.test(msg)) return '이미지 파일(JPG·PNG)만 올릴 수 있어요.';
    if (/failed to fetch|networkerror|load failed|network request failed/i.test(msg)) return '네트워크 연결을 확인한 뒤 다시 시도해 주세요.';
    if (code === 'PGRST205' || /could not find the table/i.test(msg)) return '서버 준비 중이에요. 잠시 후 다시 시도해 주세요.';
    if (/invalid api key|no api key|jwt|apikey/i.test(msg)) return '서버 연결 설정을 확인해야 해요. 운영자에게 알려 주세요.';
    return '등록에 실패했어요. 잠시 후 다시 시도해 주세요.';
  }

  function showDone(nickname, isLive) {
    $('done-msg').innerHTML = '‘' + esc(nickname) + '’님의 자랑이 ' +
      (isLive ? '등록됐어요.<br>지금 바로 <b>전국 돼지 자랑</b>에 보여요.'
              : '예시 미리보기에 추가됐어요.<br>실시간 서버에 연결되면 바로 게시돼요.');
    $('done-sub').textContent = isLive
      ? '많은 분이 보는 글이에요. 얼굴·농장 위치 같은 개인 정보가 없는지 한 번 더 확인해 주세요.'
      : '데모 모드에서는 실제 게시판에 저장되지 않습니다.';
    hideUploadError();
    form.hidden = true;
    doneEl.hidden = false;
  }

  function submitLive() {
    var nickname = (aliasEl.value.trim() || DEFAULT_NICK).slice(0, MAX_NICK);
    var region = regionEl.value;
    var caption = bragEl.value.trim().slice(0, MAX_CAPTION);
    var blob = selected.blob;
    if (!blob) return;
    var path = buildUploadPath();
    var client = state.client;
    var storage = client.storage.from(BUCKET);
    var uploaded = false;

    formBusy = true;
    validate();

    storage.upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false })
      .then(function (up) {
        if (up && up.error) throw up.error;
        uploaded = true;
        var pubUrl = '';
        try { pubUrl = storage.getPublicUrl(path).data.publicUrl; } catch (e) { /* ignore */ }
        if (!pubUrl) throw new Error('public_url_failed');
        return client.from('brag_posts').insert({
          nickname: nickname,
          region: region,
          caption: caption,
          image_url: pubUrl,
          likes_count: 0,
          is_approved: true,
          checked_biosecurity: true
        });
      })
      .then(function (ins) {
        if (ins && ins.error) throw ins.error;
        formBusy = false;
        validate();
        showDone(nickname, true);
        state.tab = 'latest';
        renderTabs();
        scheduleRefresh(0);
      })
      .catch(function (err) {
        if (typeof console !== 'undefined' && console.warn) console.warn('[전국 돼지 자랑] 업로드 실패', err);
        if (uploaded) { try { Promise.resolve(storage.remove([path])).catch(function () {}); } catch (e) { /* ignore */ } }
        formBusy = false;
        validate();
        showUploadError(friendlySubmitError(err));
      });
  }

  function blobToDataUrl(blob) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result)); };
      fr.onerror = function () { reject(new Error('read_failed')); };
      fr.readAsDataURL(blob);
    });
  }

  function submitDemo() {
    var nickname = (aliasEl.value.trim() || DEFAULT_NICK).slice(0, MAX_NICK);
    var region = regionEl.value;
    var caption = bragEl.value.trim().slice(0, MAX_CAPTION);
    var blob = selected.blob;
    if (!blob) return;
    formBusy = true;
    validate();
    blobToDataUrl(blob).then(function (dataUrl) {
      var now = Date.now();
      state.posts.unshift(normalizePost({
        id: 'demo-' + now, nickname: nickname, region: region, caption: caption,
        image_url: dataUrl, likes_count: 0, created_at: now
      }));
      formBusy = false;
      validate();
      state.tab = 'latest';
      renderTabs();
      renderFeed();
      showDone(nickname, false);
    }).catch(function () {
      formBusy = false;
      validate();
      showUploadError('미리보기 등록에 실패했어요. 다시 시도해 주세요.');
    });
  }

  function onSubmit(e) {
    e.preventDefault();
    if (submitBtn.disabled || formBusy) return;
    hideUploadError();
    if (state.mode === 'live') { submitLive(); return; }
    if (state.mode === 'demo') { submitDemo(); return; }
    if (state.mode === 'pending' || state.mode === 'loading') {
      showUploadError('지금은 실시간 서버를 준비하고 있어요. 준비가 끝나면 바로 올릴 수 있어요.');
      return;
    }
    showUploadError('지금은 서버에 연결되지 않아 등록할 수 없어요. 잠시 후 다시 시도해 주세요.');
  }

  /* ------------------------------------------------------------------ 이벤트 */
  function onClick(e) {
    var t = e.target;
    if (!t || !t.closest) return;
    var openBtn = t.closest('[data-open-upload]');
    if (openBtn) { openModal(); return; }
    var closeBtn = t.closest('[data-close-upload]');
    if (closeBtn) { closeModal(); return; }
    var likeEl = t.closest('.like-btn');
    if (likeEl) { toggleLike(likeEl.getAttribute('data-like')); return; }
    var retryBtn = t.closest('[data-banner-retry]');
    if (retryBtn) { retryConnection(); return; }
  }

  function bindEvents() {
    document.addEventListener('click', onClick);

    tabs.forEach(function (t) {
      t.addEventListener('click', function () { selectTab(t.getAttribute('data-tab')); });
      t.addEventListener('keydown', function (e) {
        var i = tabs.indexOf(t), n = null;
        if (e.key === 'ArrowRight') n = tabs[(i + 1) % tabs.length];
        else if (e.key === 'ArrowLeft') n = tabs[(i - 1 + tabs.length) % tabs.length];
        else if (e.key === 'Home') n = tabs[0];
        else if (e.key === 'End') n = tabs[tabs.length - 1];
        if (n) { e.preventDefault(); selectTab(n.getAttribute('data-tab')); n.focus(); }
      });
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modal && !modal.hidden) closeModal();
    });

    fileInput.addEventListener('change', function () {
      if (fileInput.files && fileInput.files[0]) setPhoto(fileInput.files[0]);
    });
    ['dragenter', 'dragover'].forEach(function (ev) {
      dropzone.addEventListener(ev, function (e) { e.preventDefault(); dropzone.classList.add('is-drag'); });
    });
    ['dragleave', 'dragend'].forEach(function (ev) {
      dropzone.addEventListener(ev, function () { dropzone.classList.remove('is-drag'); });
    });
    dropzone.addEventListener('drop', function (e) {
      e.preventDefault();
      dropzone.classList.remove('is-drag');
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) setPhoto(f);
    });

    bragEl.addEventListener('input', function () { updateCounter(); validate(); });
    [regionEl, aliasEl, chkBio, chkAnon].forEach(function (el) {
      el.addEventListener('input', validate);
      el.addEventListener('change', validate);
    });
    form.addEventListener('submit', onSubmit);

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      if (state.client && (state.mode === 'live' || state.mode === 'pending' || state.mode === 'error')) refresh();
    });
  }

  /* ------------------------------------------------------------------ 시작 */
  function start() {
    var dateEl = $('topbar-date');
    if (dateEl) dateEl.textContent = koreanToday();
    bindEvents();
    updateCounter();
    validate();

    if (!HAS_KEYS) {
      state.mode = 'demo';
      state.posts = demoSample();
      setBanner('info', '실시간 서버 연결 준비 중', ' 지금은 예시 데이터로 화면을 보여 드려요. 사진 올리기·좋아요는 이 브라우저에서만 동작합니다.');
      renderAll();
      return;
    }
    renderAll();      // 로딩 상태 표시
    enterLoading();   // SDK 로드 → 첫 조회 → live / pending / error 자동 판별
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
