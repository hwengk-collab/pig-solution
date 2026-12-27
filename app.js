/* ==========================================================================
   돈가랩 (DongaLab) — app.js
   data.js 의 내용을 받아 목록·기사 읽기 뷰·검색·필터를 그립니다.
   콘텐츠를 바꿀 때는 data.js 만 수정하면 됩니다.
   ========================================================================== */
(function () {
  'use strict';

  var DATA = window.PIG_SOLUTION;
  if (!DATA || !DATA.site) { return; }

  var state = { cat: 'all', q: '', issue: 'all', view: 'home' };
  var lastFocus = null;
  var currentArticleId = null;
  var searchTimer = null;
  var toastTimer = null;

  /* ------------------------------------------------------------------ utils */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function stripHtml(s) { return String(s || '').replace(/<[^>]*>/g, ' '); }
  function num(n) { return Number(n).toLocaleString('en-US'); }

  function lsGet(k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) { /* 저장 불가 환경 무시 */ } }

  var KST_FMT = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short'
  });

  function kstParts(iso) {
    var o = {};
    KST_FMT.formatToParts(new Date(iso)).forEach(function (p) { o[p.type] = p.value; });
    return o;
  }
  function fmtDateTime(iso) {
    var p = kstParts(iso);
    return p.year + '.' + p.month + '.' + p.day + ' ' + p.hour + ':' + p.minute;
  }
  function fmtDate(iso) {
    var p = kstParts(iso);
    return p.year + '.' + p.month + '.' + p.day;
  }
  function fmtLongDate(iso) {
    var p = kstParts(iso);
    return p.year + '년 ' + Number(p.month) + '월 ' + Number(p.day) + '일 ' + p.weekday + '요일';
  }
  function fmtMonthDay(iso) {
    var p = kstParts(iso);
    return Number(p.month) + '월 ' + Number(p.day) + '일';
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  /* ------------------------------------------------------------------ issue (창간일 · 격주 자동 호수)
     site.launchDate(2026-06-01)를 제1호로, issueIntervalDays(14일) 단위로 호수를 계산한다. */
  var DAY_MS = 86400000;
  function launchMs() {
    return Date.parse((DATA.site.launchDate || '2026-06-01') + 'T00:00:00+09:00');
  }
  function issueInterval() { return Number(DATA.site.issueIntervalDays) || 14; }
  function getIssueNumber(dateStr) {
    var t = Date.parse(dateStr);
    if (isNaN(t)) { t = Date.now(); }
    var diff = Math.floor((t - launchMs()) / DAY_MS);
    return Math.max(1, Math.floor(diff / issueInterval()) + 1);
  }
  function latestIssue() { return getIssueNumber(DATA.site.publishedAt); }
  function issueLabel(n) { return '제 ' + n + ' 호'; }
  function issueRange(n) {
    var s = launchMs() + (n - 1) * issueInterval() * DAY_MS;
    return { start: s, end: s + (issueInterval() - 1) * DAY_MS };
  }
  function issueRangeLabel(n) {
    var r = issueRange(n);
    var a = kstParts(new Date(r.start).toISOString());
    var b = kstParts(new Date(r.end).toISOString());
    return a.year + '.' + a.month + '.' + a.day + ' — ' + (a.month === b.month ? b.day : b.month + '.' + b.day);
  }

  /* ------------------------------------------------------------------ icons */
  var SVG_OPEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
  var ICONS = {
    'arrow-right': SVG_OPEN + '<path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    'chevron-left': SVG_OPEN + '<path d="M15 5l-7 7 7 7"/></svg>',
    'share': SVG_OPEN + '<path d="M12 15V4"/><path d="M8 7.5 12 3.5l4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>',
    'print': SVG_OPEN + '<path d="M6 9V4h12v5"/><path d="M6 17H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="7" rx="1"/></svg>',
    'mail': SVG_OPEN + '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 6.5 8.5 6.5 8.5-6.5"/></svg>',
    'plus': SVG_OPEN + '<path d="M12 5v14M5 12h14"/></svg>',
    'minus': SVG_OPEN + '<path d="M5 12h14"/></svg>',
    'info': SVG_OPEN + '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.6v.01"/></svg>',
    'link': SVG_OPEN + '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
    'tag': SVG_OPEN + '<path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1.4 1.4 0 0 1 0 2l-6.2 6.2a1.4 1.4 0 0 1-2 0z"/><circle cx="8" cy="8" r="1.4" fill="currentColor" stroke="none"/></svg>',
    'ico-thermo': SVG_OPEN + '<path d="M10 13.6V5.2a2 2 0 1 1 4 0v8.4a4 4 0 1 1-4 0Z"/><path d="M12 9.2v7.4"/><path d="M17.5 5.5c1.4 1.2 2.5 2.6 2.5 4.3a2.5 2.5 0 0 1-5 0"/></svg>',
    'ico-temp': SVG_OPEN + '<path d="M3.5 8.5h10.2a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H3.5z"/><path d="M15.7 11.4l4.8-2v5.2l-4.8-2"/><path d="M7.2 11v2"/><path d="M8.6 5.5V4M5.8 6.4 4.9 5.5M11.4 6.4l.9-.9"/></svg>',
    'ico-spray': SVG_OPEN + '<path d="M8.5 8.5h6V19a1.2 1.2 0 0 1-1.2 1.2H9.7A1.2 1.2 0 0 1 8.5 19z"/><path d="M10.2 8.5V5.2h2.6v3.3"/><path d="M16.2 5.5h3.3M16.2 8.5h3.3M17.2 11.5h2.3"/><path d="M11 12.5h1"/></svg>',
    'ico-boot': SVG_OPEN + '<path d="M8 4.2v8.3l-3 3.8a1.9 1.9 0 0 0 1.4 3.2h9.9a1.8 1.8 0 0 0 1.8-1.8v-2.1l-4.6-2.1V4.2z"/><path d="M8 16.2h11"/><path d="M8 9.6h4.5"/></svg>',
    'ico-shield': SVG_OPEN + '<path d="M12 3l7 2.8v5.1c0 4.4-2.8 7.9-7 9.9-4.2-2-7-5.5-7-9.9V5.8z"/><path d="M9 11.8l2.1 2.1 4-4"/></svg>',
    'ico-coverall': SVG_OPEN + '<path d="M8.2 4.3 12 6.2l3.8-1.9 3 2.9-2 2.8v9.7H7.2V10L5.2 7.2z"/><path d="M12 6.4v13.3"/><path d="M9.3 12.8h1.4M13.3 12.8h1.4"/></svg>',
    'ico-paddle': SVG_OPEN + '<path d="M3.5 20.5 13.5 10.5"/><rect x="13" y="4" width="10" height="7" rx="1.8" transform="rotate(-45 18 7.5)"/><path d="M15.6 10.6h3.1"/></svg>'
  };
  function icon(name) { return ICONS[name] || ''; }

  /* ------------------------------------------------------------------ data helpers */
  function catLabel(id) {
    for (var i = 0; i < DATA.categories.length; i++) {
      if (DATA.categories[i].id === id) { return DATA.categories[i].label; }
    }
    return id;
  }
  function getArticle(id) {
    for (var i = 0; i < DATA.articles.length; i++) {
      if (DATA.articles[i].id === id) { return DATA.articles[i]; }
    }
    return null;
  }
  function articleIndex(id) {
    for (var i = 0; i < DATA.articles.length; i++) {
      if (DATA.articles[i].id === id) { return i; }
    }
    return -1;
  }
  /* 정적 기사 페이지 경로 (article/<id>.html) — 카드·이전/다음·공유 링크의 기본 주소.
     기존 #article/<id> 해시 주소도 syncFromHash 에서 계속 열립니다. */
  function articlePath(id) { return 'article/' + encodeURIComponent(id) + '.html'; }
  function articleUrl(id) {
    var base = baseUrl().replace(/[^\/]*$/, '');
    return base + articlePath(id);
  }
  function getProduct(id) {
    for (var i = 0; i < (DATA.products || []).length; i++) {
      if (DATA.products[i].id === id) { return DATA.products[i]; }
    }
    var picks = (DATA.affiliatePicks && DATA.affiliatePicks.items) || [];
    for (var j = 0; j < picks.length; j++) {
      if (picks[j].id === id) { return picks[j]; }
    }
    return null;
  }
  function blockText(b) {
    if (!b) { return ''; }
    switch (b.type) {
      case 'p': case 'h2': return stripHtml(b.text);
      case 'stats': return (b.items || []).map(function (s) { return s.value + ' ' + s.label + ' ' + (s.sub || ''); }).join(' ');
      case 'table': return [b.caption || '', (b.head || []).join(' '), (b.rows || []).map(function (r) { return r.join(' '); }).join(' '), b.note || ''].join(' ');
      case 'callout': return [b.label, b.title, stripHtml(b.text)].join(' ');
      case 'quote': return [stripHtml(b.text), b.by || ''].join(' ');
      case 'list': case 'checklist': return (b.items || []).join(' ');
      case 'affiliate': return [b.title, b.desc].join(' ');
      default: return '';
    }
  }
  function plainText(a) {
    return [a.title, a.dek, a.kicker, (a.tags || []).join(' '), catLabel(a.category), (a.origin ? a.origin.outlet + ' ' + a.origin.date : ''), (a.body || []).map(blockText).join(' ')].join(' ');
  }
  function readMinutes(a) {
    var len = (a.dek || '').length + (a.body || []).map(blockText).join(' ').length;
    return Math.max(2, Math.round(len / 480));
  }

  /* ------------------------------------------------------------------ toast */
  function toast(msg) {
    var el = $('#toast');
    if (!el) { return; }
    el.textContent = msg;
    el.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('is-visible'); }, 2600);
  }

  /* ------------------------------------------------------------------ issue select */
  function issueCounts() {
    var m = {};
    DATA.articles.forEach(function (a) {
      var n = getIssueNumber(a.publishedAt);
      m[n] = (m[n] || 0) + 1;
    });
    return m;
  }
  function renderIssueSelect() {
    var sel = $('#issue-select');
    if (!sel) { return; }
    var counts = issueCounts();
    var latest = latestIssue();
    var html = '<option value="all">전체 호수 · ' + DATA.articles.length + '편</option>';
    for (var n = latest; n >= 1; n--) {
      html += '<option value="' + n + '">제' + n + '호 (' + issueRangeLabel(n).replace(' — ', '~') + ') · ' + (counts[n] || 0) + '편</option>';
    }
    sel.innerHTML = html;
    sel.value = state.issue;
    updateIssueMeta();
  }
  function updateIssueMeta() {
    var el = $('#issue-range');
    if (!el) { return; }
    if (state.issue !== 'all') {
      el.textContent = '제' + state.issue + '호 · ' + issueRangeLabel(Number(state.issue)) + ' 발행';
    } else {
      el.textContent = '창간 ' + (DATA.site.launchDate || '2026-06-01').replace(/-/g, '.') + ' · 격주(2주) 호수 · 월요일 07:00 주간 정기 리포트 · 통권 제' + latestIssue() + '호';
    }
    var sel = $('#issue-select');
    if (sel && sel.value !== state.issue) { sel.value = state.issue; }
  }

  /* ------------------------------------------------------------------ nav */
  function renderNav() {
    var list = $('#cat-list');
    if (!list) { return; }
    var meta = auctionInfo();
    var aucOn = state.view === 'auctions';
    list.innerHTML = DATA.categories.map(function (c) {
      var active = !aucOn && state.cat === c.id;
      var href = c.id === 'all' ? '#feed' : '#feed?cat=' + encodeURIComponent(c.id);
      return '<a class="cat-btn' + (active ? ' is-active' : '') + '" data-cat="' + esc(c.id) + '" href="' + href + '"' +
        (active ? ' aria-current="true"' : '') + '>' + esc(c.label) + '</a>';
    }).join('');
    /* 시설·자산 동향 코너 탭 (해시 #auctions 뷰) — 모바일은 기존 컴팩트 텍스트, PC(1024px+)는 넓은 2줄 메인 코너 버튼 */
    var aucBtn = $('#cat-auc-btn');
    if (aucBtn) {
      if (meta.title) {
        aucBtn.hidden = false;
        aucBtn.innerHTML = '<span class="auc-tab-copy"><span class="auc-tab-kicker">' + esc(meta.tabLabel || '전국 지도 · 법원 경매 공고') + '</span><span class="auc-tab-title">' + esc(meta.title) + '</span></span><span class="auc-tab-arrow" aria-hidden="true">→</span>';
        aucBtn.classList.toggle('is-active', aucOn);
        if (aucOn) { aucBtn.setAttribute('aria-current', 'true'); } else { aucBtn.removeAttribute('aria-current'); }
      } else {
        aucBtn.hidden = true;
      }
    }
  }

  /* ------------------------------------------------------------------ ticker */
  function renderTicker() {
    var el = $('#ticker');
    if (!el) { return; }
    var t = DATA.ticker;
    var items = t.items.map(function (it) {
      return '<div class="ticker-item">' +
        '<span class="ticker-k">' + esc(it.label) + '</span>' +
        '<span class="ticker-v-row"><span class="ticker-v">' + esc(it.value) + '</span>' +
          '<span class="ticker-delta ' + esc(it.dir || 'flat') + '">' + esc(it.delta) + '</span></span>' +
        '<span class="ticker-sub">' + esc(it.sub) + '</span>' +
      '</div>';
    }).join('');
    el.innerHTML = '<div class="ticker-head"><span class="ticker-label">' + esc(t.label) + '</span><span class="ticker-date">' + esc(t.dateLabel) + '</span></div>' +
      '<div class="ticker-list" tabindex="0" aria-label="시장 지표 목록">' + items + '</div>';
  }

  /* ------------------------------------------------------------------ breaking (속보)
     data.js → site.breaking : 최근 7일(168시간, KST) 이내 · 방역 관련 · active !== false 항목만
     상단 속보 바에 게재한다. 0개면 바 자체를 숨긴다(hidden + 내용 비움 → 여백 0).
     여러 건이면 날짜 최신순으로 1건씩 넘겨 봅니다 (1 / N). */
  var breakingIndex = 0;
  var BREAKING_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

  function breakingDateMs(s) {
    if (!s) { return 0; }
    var str = String(s).trim();
    /* 날짜만 있으면 한국시간(KST) 00:00 으로 해석 */
    var dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
    if (dm) { return Date.parse(dm[1] + '-' + dm[2] + '-' + dm[3] + 'T00:00:00+09:00'); }
    var m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(str);
    if (m) { return Date.parse(m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5] + ':' + (m[6] || '00') + '+09:00'); }
    var t = Date.parse(str);
    return isNaN(t) ? 0 : t;
  }
  /* 방역 관련 속보인지 — badge·id·title 에 방역/질병 키워드가 있는지 */
  function breakingIsQuarantine(b) {
    var s = [b.badge || '', b.id || '', b.title || ''].join(' ');
    return /방역|구제역|아프리카돼지열병|ASF|CSF|PRRS|돼지열병|이동\s*(?:제한|중지)|집중\s*소독|소독|백신|격리|살처분|위기경보|질병/.test(s);
  }
  /* 상단 속보 바 게재 조건: active !== false · 최근 7일(168시간) 이내 · 방역 관련 */
  function breakingIsLive(b, nowMs) {
    if (!b || !b.title || b.active === false) { return false; }
    var t = breakingDateMs(b.date || b.publishedAt || b.at);
    if (!t) { return false; }
    var now = (typeof nowMs === 'number') ? nowMs : Date.now();
    var age = now - t;
    return age >= 0 && age <= BREAKING_WINDOW_MS && breakingIsQuarantine(b);
  }
  function breakingAll() {
    return (DATA.site.breaking || []).filter(function (b) { return b && b.title; })
      .slice()
      .sort(function (a, b) { return breakingDateMs(b.date) - breakingDateMs(a.date); });
  }
  function breakingActive(nowMs) {
    return breakingAll().filter(function (b) { return breakingIsLive(b, nowMs); });
  }
  function fmtBreakingDate(s) {
    var t = breakingDateMs(s);
    if (!t) { return String(s || ''); }
    var p = kstParts(new Date(t).toISOString());
    return p.year + '.' + p.month + '.' + p.day + ' ' + p.hour + ':' + p.minute;
  }
  function breakingHref(b) {
    if (!b.articleId) { return null; }
    var a = getArticle(b.articleId);
    return a ? articlePath(a.id) : null;
  }

  function renderBreakingBar() {
    var el = $('#breaking');
    if (!el) { return; }
    var items = breakingActive();
    if (!items.length) {
      el.hidden = true;
      el.innerHTML = '';
      return;
    }
    var n = items.length;
    breakingIndex = ((breakingIndex % n) + n) % n;
    var b = items[breakingIndex];
    var href = breakingHref(b);
    var inner =
      '<span class="breaking-tag"><span class="breaking-dot" aria-hidden="true"></span>속보</span>' +
      '<span class="breaking-content">' +
        (b.badge ? '<span class="breaking-badge">' + esc(b.badge) + '</span>' : '') +
        '<span class="breaking-title">' + esc(b.title) + '</span>' +
        '<span class="breaking-date">' + esc(fmtBreakingDate(b.date)) + '</span>' +
      '</span>' +
      (href ? '<span class="breaking-arrow" aria-hidden="true">' + icon('arrow-right') + '</span>' : '');
    var main = href
      ? '<a class="breaking-main" href="' + esc(href) + '" aria-label="' + esc('속보 기사 읽기 — ' + b.title) + '">' + inner + '</a>'
      : '<div class="breaking-main is-static">' + inner + '</div>';
    var pager = '';
    if (n > 1) {
      pager = '<span class="breaking-pager">' +
        '<button type="button" class="breaking-page" data-breaking-step="-1" aria-label="이전 속보">' + icon('chevron-left') + '</button>' +
        '<span class="breaking-count" aria-live="polite">' + (breakingIndex + 1) + ' / ' + n + '</span>' +
        '<button type="button" class="breaking-page" data-breaking-step="1" aria-label="다음 속보">' + icon('arrow-right') + '</button>' +
      '</span>';
    }
    el.innerHTML = main + pager;
    el.hidden = false;
  }

  function breakingHistoryHTML() {
    var list = breakingAll();
    if (!list.length) { return ''; }
    var rows = list.map(function (b) {
      var href = breakingHref(b);
      var live = breakingIsLive(b);
      var head = '<span class="bh-top">' +
          '<span class="bh-badge' + (live ? '' : ' is-past') + '">' + esc(b.badge || '속보') + '</span>' +
          (live ? '<span class="bh-live">게재 중</span>' : '') +
          '<span class="bh-date">' + esc(fmtBreakingDate(b.date)) + '</span>' +
        '</span>' +
        '<span class="bh-title">' + esc(b.title) + '</span>';
      return '<li class="bh-item' + (live ? ' is-active' : '') + '">' +
        (href
          ? '<a class="bh-link" href="' + esc(href) + '">' + head + '</a>'
          : '<span class="bh-link is-static">' + head + '</span>') +
      '</li>';
    }).join('');
    return '<section class="widget breaking-history reveal" id="breaking-history" aria-labelledby="bh-title">' +
      '<h2 class="widget-title" id="bh-title">속보 이력 <span>긴급 방역·이동제한</span></h2>' +
      '<ol class="bh-list">' + rows + '</ol>' +
    '</section>';
  }

  /* ------------------------------------------------------------------ chart */
  /* KREI 2027년 월별 돼지 도매가격 전망 — X축 월(1~12월) · Y축 원/kg.
     중간값 꺾은선 + 하한~상한 연한 딥그린 음영 밴드 + 저점(2월)·고점(9월) 레드 강조.
     SVG 는 컨테이너의 실제 픽셀 폭에 맞춰 그리므로 모바일에서도 글자가 작아지지 않는다. */
  var forecastRO = null;
  var forecastRaf = 0;

  function estTextWidth(s, fs) {
    var w = 0;
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (ch >= '0' && ch <= '9') { w += fs * 0.56; }
      else if (ch === ',' || ch === '.') { w += fs * 0.28; }
      else if (ch === '~') { w += fs * 0.62; }
      else if (ch === ' ') { w += fs * 0.3; }
      else { w += fs * 1.0; }
    }
    return w;
  }

  function forecastSVG(width) {
    var c = DATA.kreiForecast;
    var rows = (c && c.rows) || [];
    var n = rows.length;
    if (!n) { return ''; }

    var w = Math.max(240, Math.round(width));
    var tier = w >= 760 ? 'lg' : (w >= 460 ? 'md' : 'sm');
    /* 2026-12-24: 세로 여백을 30~35% 줄여 슬림하게(H 258→162 · 288→188 · 312→210).
       대신 1~12월 모든 점에 중간값 라벨을 올리고 연평균 기준선을 넣어 정보 밀도를 높였다. */
    var padL = tier === 'lg' ? 46 : (tier === 'md' ? 38 : 32);
    var padR = tier === 'lg' ? 14 : (tier === 'md' ? 12 : 8);
    var padT = tier === 'lg' ? 30 : (tier === 'md' ? 28 : 26);
    var padB = tier === 'lg' ? 26 : (tier === 'md' ? 24 : 22);
    var H = tier === 'lg' ? 210 : (tier === 'md' ? 188 : 162);
    var plotW = w - padL - padR;
    var plotH = H - padT - padB;
    var slot = plotW / n;
    var fsAxis = tier === 'lg' ? 10 : (tier === 'md' ? 9.2 : 8.2);
    var fsX = tier === 'lg' ? 10.5 : (tier === 'md' ? 9.8 : 8.6);
    var fsVal = tier === 'lg' ? 10.4 : (tier === 'md' ? 9.4 : 8.5);
    var fsFlag = tier === 'lg' ? 9.6 : (tier === 'md' ? 9 : 8.1);
    var fsAvg = tier === 'lg' ? 9.8 : (tier === 'md' ? 9 : 8.2);
    var dotR = tier === 'lg' ? 3.4 : (tier === 'md' ? 3 : 2.6);
    var dotAcc = tier === 'lg' ? 5.2 : (tier === 'md' ? 4.6 : 4.2);
    var compact = tier === 'sm';   /* 좁은 화면: 5,300 → 5.3 (천원 단위 축약) */

    function kNum(v) {
      var s = (v / 1000).toFixed(2);
      if (s.charAt(s.length - 1) === '0') { s = s.slice(0, -1); }
      return s;
    }
    function midText(v) { return compact ? kNum(v) : num(v); }
    function rangeText(a, b) { return compact ? (kNum(a) + '~' + kNum(b)) : (num(a) + '~' + num(b)); }

    var lo = (c.min != null) ? c.min : 4500;
    var hi = (c.max != null) ? c.max : 7100;
    var span = hi - lo;
    function yOf(v) { return padT + ((hi - v) / span) * plotH; }
    function xOf(i) { return padL + (i + 0.5) * slot; }

    var xs = rows.map(function (_, i) { return xOf(i); });
    var lows = rows.map(function (r) { return yOf(r.low); });
    var highs = rows.map(function (r) { return yOf(r.high); });
    var mids = rows.map(function (r) { return yOf((r.low + r.high) / 2); });
    var g = [];
    var k;

    /* Y축 눈금 + 가로 그리드 */
    (c.ticks || []).forEach(function (tv) {
      var y = yOf(tv);
      g.push('<line class="fc-grid" x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (w - padR) + '" y2="' + y.toFixed(1) + '"/>');
      g.push('<text class="fc-axis" x="' + (padL - 6) + '" y="' + (y + fsAxis * 0.34).toFixed(1) + '" font-size="' + fsAxis + '" text-anchor="end">' + num(tv) + '</text>');
    });
    g.push('<line class="fc-base" x1="' + padL + '" y1="' + (padT + plotH) + '" x2="' + (w - padR) + '" y2="' + (padT + plotH) + '"/>');
    if (compact) {
      g.push('<text class="fc-unit" x="2" y="' + (padT - 15) + '" font-size="' + fsAxis + '" text-anchor="start">원/kg · 점 옆 숫자 = 천원</text>');
    } else {
      g.push('<text class="fc-unit" x="' + (padL - 6) + '" y="' + (padT - 14) + '" font-size="' + fsAxis + '" text-anchor="end">원/kg</text>');
    }

    /* 하한~상한 음영 밴드 */
    var bandPts = [];
    for (k = 0; k < n; k++) { bandPts.push(xs[k].toFixed(1) + ',' + lows[k].toFixed(1)); }
    for (k = n - 1; k >= 0; k--) { bandPts.push(xs[k].toFixed(1) + ',' + highs[k].toFixed(1)); }
    g.push('<path class="fc-band" d="M' + bandPts.join(' L') + ' Z"/>');

    /* 2027 연평균 기준선 (5,750~5,950 중간 5,850) */
    var avg = (c.avg != null) ? c.avg : 5850;
    var yAvg = yOf(avg);
    g.push('<line class="fc-avg" x1="' + padL + '" y1="' + yAvg.toFixed(1) + '" x2="' + (w - padR) + '" y2="' + yAvg.toFixed(1) + '"/>');

    /* 중간값 꺾은선 */
    var lineD = 'M' + xs.map(function (x, i) { return x.toFixed(1) + ',' + mids[i].toFixed(1); }).join(' L');
    g.push('<path class="fc-line" d="' + lineD + '"/>');

    /* 점 · 값 라벨 · X축 월
       라벨은 꺾은선·점·연평균선·다른 라벨과 겹치지 않는 자리(위 → 아래 → 우상 → 좌상 → 우하 → 좌하)를 골라 배치한다. */
    var xBase = padT + plotH + (tier === 'sm' ? 12 : (tier === 'md' ? 14 : 15));
    var xTop = xBase - fsX * 0.85;
    var linePts = [];
    for (k = 0; k < n; k++) { linePts.push({ x: xs[k], y: mids[k] }); }
    var dotPts = rows.map(function (r, i) {
      var accent = r.tone === 'accent' || !!r.flag;
      return { x: xs[i], y: mids[i], r: accent ? dotAcc : dotR };
    });
    var placed = [];

    /* 연평균 라벨(기준선 왼쪽 위 · y축 눈금과 떨어뜨려) — 다른 값 라벨이 겹치지 않게 먼저 자리를 잡는다 */
    var avgText = c.avgLabel || ('연평균 ' + num(avg));
    var avgW = estTextWidth(avgText, fsAvg);
    var avgLabelX = padL + 22;
    var avgLabelY = yAvg - 4.5;
    placed.push({ L: avgLabelX - 1, T: avgLabelY - fsAvg * 0.82, R: avgLabelX + avgW + 2, B: avgLabelY + fsAvg * 0.22 });

    function segRectHit(x1, y1, x2, y2, L, T, R, B) {
      if ((x1 >= L && x1 <= R && y1 >= T && y1 <= B) || (x2 >= L && x2 <= R && y2 >= T && y2 <= B)) { return true; }
      var t0 = 0, t1 = 1, dx = x2 - x1, dy = y2 - y1;
      var tests = [[-dx, x1 - L], [dx, R - x1], [-dy, y1 - T], [dy, B - y1]];
      for (var s = 0; s < 4; s++) {
        var p = tests[s][0], q = tests[s][1];
        if (p === 0) { if (q < 0) { return false; } }
        else {
          var tt = q / p;
          if (p < 0) { if (tt > t1) { return false; } if (tt > t0) { t0 = tt; } }
          else { if (tt < t0) { return false; } if (tt < t1) { t1 = tt; } }
        }
      }
      return t0 <= t1;
    }

    function boxFree(L, T, R, B) {
      if (L < padL - 4 || R > w - 3 || T < 2 || B > xTop - 3) { return false; }
      if (T - 0.5 < yAvg && B + 0.5 > yAvg) { return false; }
      var s, j;
      for (s = 0; s < linePts.length - 1; s++) {
        if (segRectHit(linePts[s].x, linePts[s].y, linePts[s + 1].x, linePts[s + 1].y, L - 1.5, T - 1.5, R + 1.5, B + 1.5)) { return false; }
      }
      for (j = 0; j < dotPts.length; j++) {
        var d = dotPts[j];
        var nx = Math.min(Math.max(d.x, L), R), ny = Math.min(Math.max(d.y, T), B);
        if ((nx - d.x) * (nx - d.x) + (ny - d.y) * (ny - d.y) < (d.r + 1.2) * (d.r + 1.2)) { return false; }
      }
      for (j = 0; j < placed.length; j++) {
        var q = placed[j];
        if (L - 2 < q.R && R + 2 > q.L && T - 2 < q.B && B + 2 > q.T) { return false; }
      }
      return true;
    }

    var dotsOut = [], labelsOut = [];
    labelsOut.push('<text class="fc-avg-label" x="' + avgLabelX + '" y="' + avgLabelY.toFixed(1) + '" font-size="' + fsAvg + '">' + esc(avgText) + '</text>');
    rows.forEach(function (r, i) {
      var x = xs[i], y = mids[i];
      var accent = r.tone === 'accent' || !!r.flag;
      var mid = (r.low + r.high) / 2;
      var range = rangeText(r.low, r.high);
      var tip = r.m + ' 전망 ' + num(r.low) + '~' + num(r.high) + '원' + (r.flag ? ' (' + r.flag + ')' : '');
      dotsOut.push('<circle class="fc-dot' + (accent ? ' is-accent' : '') + '" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (accent ? dotAcc : dotR) + '"><title>' + esc(tip) + '</title></circle>');

      if (accent) {
        var below = y > padT + plotH * 0.5;   /* 저점은 점 아래, 고점은 점 위 */
        if (compact) {
          /* 좁은 화면: '4.95~5.15 저점' 한 줄 (천원 축약) */
          var one = range + (r.flag ? ' ' + r.flag : '');
          var ow = estTextWidth(one, fsVal) * 1.04;
          var ocx = Math.min(Math.max(x, ow / 2 + 3), w - ow / 2 - 3);
          var oby = below ? (y + dotAcc + 4 + fsVal) : (y - dotAcc - 5);
          placed.push({ L: ocx - ow / 2, T: oby - fsVal * 0.82, R: ocx + ow / 2, B: oby + fsVal * 0.22 });
          labelsOut.push('<text class="fc-label is-accent" x="' + ocx.toFixed(1) + '" y="' + oby.toFixed(1) + '" font-size="' + fsVal + '" text-anchor="middle">' + esc(one) + '</text>');
        } else {
          var rw = estTextWidth(range, fsVal) * 1.06;
          var fw = estTextWidth(r.flag || '', fsFlag);
          var cx = Math.min(Math.max(x, Math.max(rw, fw) / 2 + 4), w - Math.max(rw, fw) / 2 - 4);
          var rangeBase, flagBase;
          if (below) { rangeBase = y + dotAcc + 4 + fsVal; flagBase = rangeBase + fsFlag + 2; }
          else { rangeBase = y - dotAcc - 5; flagBase = rangeBase - fsFlag - 2; }
          var rL = cx - rw / 2, rR = cx + rw / 2, rT = rangeBase - fsVal * 0.82, rB = rangeBase + fsVal * 0.22;
          var fT = flagBase - fsFlag * 0.82, fB = flagBase + fsFlag * 0.22;
          if (below) { placed.push({ L: Math.min(rL, cx - fw / 2), R: Math.max(rR, cx + fw / 2), T: rT, B: fB }); }
          else { placed.push({ L: Math.min(rL, cx - fw / 2), R: Math.max(rR, cx + fw / 2), T: fT, B: rB }); }
          labelsOut.push('<text class="fc-label is-accent" x="' + cx.toFixed(1) + '" y="' + rangeBase.toFixed(1) + '" font-size="' + fsVal + '" text-anchor="middle">' + esc(range) + '</text>');
          if (r.flag) {
            labelsOut.push('<text class="fc-flag" x="' + cx.toFixed(1) + '" y="' + flagBase.toFixed(1) + '" font-size="' + fsFlag + '" text-anchor="middle">' + esc(r.flag) + '</text>');
          }
        }
      } else {
        /* 1~12월 모든 점에 중간값 라벨 */
        var txt = midText(mid);
        var lw = estTextWidth(txt, fsVal);
        var cands = [
          { cx: x, by: y - dotR - 5 },                          /* 위 */
          { cx: x, by: y + dotR + 5 + fsVal },                  /* 아래 */
          { cx: x + dotR + 5 + lw / 2, by: y - dotR - 3 },      /* 우상 */
          { cx: x - dotR - 5 - lw / 2, by: y - dotR - 3 },      /* 좌상 */
          { cx: x + dotR + 5 + lw / 2, by: y + dotR + 3 + fsVal }, /* 우하 */
          { cx: x - dotR - 5 - lw / 2, by: y + dotR + 3 + fsVal }  /* 좌하 */
        ];
        var chosen = null;
        for (var ci = 0; ci < cands.length; ci++) {
          var cL = cands[ci].cx - lw / 2, cR = cands[ci].cx + lw / 2;
          var cT = cands[ci].by - fsVal * 0.82, cB = cands[ci].by + fsVal * 0.22;
          if (boxFree(cL, cT, cR, cB)) { chosen = { cx: cands[ci].cx, by: cands[ci].by, L: cL, T: cT, R: cR, B: cB }; break; }
        }
        if (!chosen) {
          var fcx = Math.min(Math.max(x, lw / 2 + 4), w - lw / 2 - 4);
          var fby = y - dotR - 5;
          chosen = { cx: fcx, by: fby, L: fcx - lw / 2, T: fby - fsVal * 0.82, R: fcx + lw / 2, B: fby + fsVal * 0.22 };
        }
        placed.push(chosen);
        labelsOut.push('<text class="fc-label" x="' + chosen.cx.toFixed(1) + '" y="' + chosen.by.toFixed(1) + '" font-size="' + fsVal + '" text-anchor="middle">' + esc(txt) + '</text>');
      }

      var xLabel = slot >= 20 ? r.m : String(i + 1);
      labelsOut.push('<text class="fc-x" x="' + x.toFixed(1) + '" y="' + xBase + '" font-size="' + fsX + '" text-anchor="middle">' + esc(xLabel) + '</text>');
    });

    var aria = c.title + '. ' + rows.map(function (r) {
      return r.m + ' ' + num(r.low) + '~' + num(r.high) + '원' + (r.flag ? ' ' + r.flag : '');
    }).join(', ') + '. ' + (c.highlightNote || '') + ' 연평균 ' + num(avg) + '원 기준선.';
    return '<svg class="fc-svg" viewBox="0 0 ' + w + ' ' + H + '" width="100%" height="' + H + '" role="img" aria-label="' + esc(aria) + '" focusable="false">' + g.join('') + dotsOut.join('') + labelsOut.join('') + '</svg>';
  }

  function paintForecastChart() {
    var host = document.getElementById('krei-chart');
    if (!host) { return; }
    var w = Math.round(host.clientWidth || 0);
    if (!w) {
      var card = host.parentNode;
      w = (card && card.clientWidth) ? Math.round(card.clientWidth - 44) : 560;
    }
    w = Math.max(240, w);
    if (host.getAttribute('data-w') === String(w) && host.firstChild) { return; }
    host.innerHTML = forecastSVG(w);
    host.setAttribute('data-w', String(w));
  }

  function mountForecastChart() {
    paintForecastChart();
    if (forecastRO) { forecastRO.disconnect(); forecastRO = null; }
    var host = document.getElementById('krei-chart');
    if (!host || typeof ResizeObserver === 'undefined') { return; }
    forecastRO = new ResizeObserver(function () {
      if (forecastRaf) { window.cancelAnimationFrame(forecastRaf); }
      forecastRaf = window.requestAnimationFrame(function () {
        forecastRaf = 0;
        paintForecastChart();
      });
    });
    forecastRO.observe(host);
  }

  function chartHTML() {
    var c = DATA.kreiForecast;
    /* 2026-12-24: 숫자 중간에서 줄이 바뀌지 않게 호흡(·) 단위로 nowrap 묶음 */
    var noteParts = String(c.highlightNote || '').split(' · ').filter(Boolean).map(function (p) {
      return '<span class="nw">' + esc(p) + '</span>';
    }).join(' · ');
    return '<figure class="chart-card" aria-labelledby="chart-title">' +
      '<div class="chart-head"><div>' +
        '<figcaption class="chart-title" id="chart-title">' + esc(c.title) + '</figcaption>' +
        '<p class="chart-sub">' + esc(c.subtitle) + '</p>' +
      '</div></div>' +
      '<div class="chart-legend">' +
        '<span class="legend-item"><span class="legend-swatch is-line"></span>월별 중간값</span>' +
        '<span class="legend-item"><span class="legend-swatch is-band"></span>하한~상한 전망 범위</span>' +
        '<span class="legend-item"><span class="legend-swatch is-dot"></span>저점·고점</span>' +
        '<span class="legend-item"><span class="legend-swatch is-avg"></span>연평균 ' + esc(num(c.avg != null ? c.avg : 5850)) + ' 기준선</span>' +
      '</div>' +
      '<div class="fc-wrap" id="krei-chart" data-fc-chart></div>' +
      '<p class="chart-foot">' +
        '<span class="cf-line"><span class="nw">자료: <a href="' + esc(c.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(c.sourceName) + '</a></span></span>' +
        '<span class="cf-line cf-note">' + noteParts + '</span>' +
        (c.slaughterNote ? '<span class="cf-line cf-slaughter">' + esc(c.slaughterNote) + '</span>' : '') +
      '</p>' +
    '</figure>';
  }

  /* ------------------------------------------------------------------ hero */
  function metaRowHTML(a) {
    return '<span class="who">' + esc(a.byline) + '</span><span class="meta-dot"></span>' +
      '<span>' + fmtDateTime(a.publishedAt) + '</span><span class="meta-dot"></span>' +
      '<span>' + a.desk + '</span><span class="meta-dot"></span>' +
      '<span>' + readMinutes(a) + '분 읽기</span>';
  }

  function heroPhotoHTML(a) {
    if (!a || !a.image) { return ''; }
    return '<figure class="hero-photo reveal">' +
      '<img src="' + esc(a.image) + '" alt="' + esc(a.imageAlt || a.title) + '" width="1344" height="756" fetchpriority="high" decoding="async">' +
      (a.imageCaption ? '<figcaption>' + esc(a.imageCaption) + '</figcaption>' : '') +
    '</figure>';
  }

  function renderHero() {
    var el = $('#hero');
    if (!el) { return; }
    var a = getArticle(DATA.site.heroId) || DATA.articles[0];
    if (!a) { el.innerHTML = ''; return; }
    el.innerHTML = '<div class="hero-copy reveal">' +
        '<p class="eyebrow" data-cat="' + esc(a.category) + '"><span class="eyebrow-cat">' + esc(catLabel(a.category)) + '</span><span class="sep">/</span><span>' + esc(a.kicker) + '</span><span class="sep">/</span><span>이번 호 헤드라인</span></p>' +
        '<h1 class="hero-title"><a href="' + esc(articlePath(a.id)) + '">' + esc(a.title) + '</a></h1>' +
        '<p class="hero-dek">' + esc(a.dek) + '</p>' +
        '<div class="meta-row">' + metaRowHTML(a) + '</div>' +
        '<div class="hero-actions">' +
          '<a class="btn btn-primary" href="' + esc(articlePath(a.id)) + '">기사 전체 읽기 ' + icon('arrow-right') + '</a>' +
          '<a class="btn btn-ghost" href="#feed">이번 호 기사 목록</a>' +
        '</div>' +
      '</div>' +
      heroPhotoHTML(a) +
      '<div class="hero-figure reveal">' + chartHTML() + '</div>';
    mountForecastChart();
  }

  /* ------------------------------------------------------------------ snapshot */
  function renderSnapshot() {
    var el = $('#snapshot');
    if (!el) { return; }
    el.innerHTML = (DATA.snapshot || []).map(function (s) {
      return '<div class="snap-card' + (s.accent ? ' is-accent' : '') + '">' +
        '<p class="snap-k">' + esc(s.label) + '</p>' +
        '<p class="snap-v">' + esc(s.value) + '</p>' +
        '<p class="snap-sub">' + s.sub + '</p>' +
        /* 모바일 전용 1×4 미니 카드 (데스크톱에서는 숨김) */
        '<div class="snap-mini">' +
          '<p class="sm-k">' + esc(s.shortLabel || s.label) + '</p>' +
          '<p class="sm-v">' + esc(s.shortValue || s.value) + '</p>' +
          (s.shortSub ? '<p class="sm-s">' + esc(s.shortSub) + '</p>' : '') +
        '</div>' +
      '</div>';
    }).join('');
  }

  /* ------------------------------------------------------------------ ads */
  /* 쿠팡 파트너스 임시 광고 배너 (data.js → ads.mode:'coupang' / adSlots[].type:'coupang')
     애드센스 코드가 생기면 ads.enabled=true + slot.html(또는 adSlots[].html)만 넣으면 그쪽이 우선 렌더된다. */
  function adProductList(ids) {
    var out = [];
    (ids || []).forEach(function (id) {
      var i, p = null;
      var ps = DATA.products || [];
      for (i = 0; i < ps.length && !p; i++) { if (ps[i].id === id) { p = ps[i]; } }
      if (!p) {
        var picks = (DATA.affiliatePicks && DATA.affiliatePicks.items) || [];
        for (i = 0; i < picks.length && !p; i++) { if (picks[i].id === id) { p = picks[i]; } }
      }
      if (p && !p.placeholder && p.url) { out.push(p); }
    });
    return out;
  }
  function coupangDisclosureLine() {
    var a = DATA.ads || {};
    var d = DATA.disclosure || {};
    var text = a.coupangDisclosure || d.text || '';
    if (!text) { return ''; }
    return '<p class="cp-disclosure">' + icon('info') + '<span>' + esc(text) + '</span></p>';
  }
  function coupangBannerHTML(c, variant) {
    if (!c) { return ''; }
    var list = adProductList(c.items);
    if (!list.length) { return ''; }
    var items = list.map(function (p) {
      return '<a class="cp-ad-item" href="' + esc(p.url) + '" target="_blank" rel="noopener noreferrer sponsored" data-ad-product="' + esc(p.id) + '">' +
        (p.image ? '<span class="cp-ad-thumb"><img src="' + esc(p.image) + '" alt="' + esc(p.alt || p.name) + '" width="880" height="550" loading="lazy" decoding="async"></span>' : '') +
        '<span class="cp-ad-info">' +
          '<span class="cp-ad-name">' + esc(p.name) + '</span>' +
          '<span class="cp-ad-meta">' + esc(p.tag || p.badge || '') + '</span>' +
        '</span>' +
        (variant === 'feed' ? '<span class="cp-ad-go" aria-hidden="true">→</span>' : '') +
      '</a>';
    }).join('');
    var cta = '';
    if (variant === 'side' && c.ctaLabel) {
      cta = '<a class="cp-ad-cta" href="' + esc(c.ctaHref || list[0].url) + '" target="_blank" rel="noopener noreferrer sponsored"><span>' + esc(c.ctaLabel) + '</span><span class="cp-ad-arrow" aria-hidden="true">→</span></a>';
    }
    return '<div class="cp-ad-head">' +
        '<div class="cp-ad-head-copy">' +
          (c.eyebrow ? '<p class="cp-ad-eyebrow">' + esc(c.eyebrow) + '</p>' : '') +
          (c.title ? '<p class="cp-ad-title">' + esc(c.title) + '</p>' : '') +
        '</div>' +
        '<span class="cp-ad-tag">' + esc(c.label || 'AD') + '</span>' +
      '</div>' +
      '<div class="cp-ad-list">' + items + '</div>' +
      cta +
      coupangDisclosureLine();
  }

  function adHTML(name, extraClass) {
    var cfg = DATA.ads || {};
    var slot = cfg[name] || {};
    if (cfg.enabled && slot.html) {
      return '<div class="ad is-live ' + extraClass + '" role="complementary" aria-label="광고">' + slot.html + '</div>';
    }
    if (cfg.mode === 'coupang' && slot.coupang) {
      var cp = coupangBannerHTML(slot.coupang, name === 'sidebar' ? 'side' : 'feed');
      if (cp) {
        return '<div class="cp-ad ' + extraClass + '" role="complementary" aria-label="쿠팡 파트너스 추천 광고">' + cp + '</div>';
      }
    }
    return '<div class="ad ' + extraClass + '" role="complementary" aria-label="광고 영역">' +
      '<span class="ad-tag">AD</span>' +
      '<span class="ad-size">' + esc(slot.size || '광고') + '</span>' +
      '<span class="ad-note">' + esc(slot.note || '광고 영역') + '</span>' +
    '</div>';
  }

  /* 2026-12-24: 광고·협찬 슬롯(data.js → adSlots). enabled !== true 면 아무것도 그리지 않는다. */
  function adSlotHTML(name, extraClass) {
    var slots = DATA.adSlots || {};
    var s = slots[name];
    if (!s || s.enabled !== true) { return ''; }
    if (!s.html && s.type === 'coupang' && s.coupang) {
      var cp = coupangBannerHTML(s.coupang, 'slot');
      return cp
        ? '<aside class="cp-ad ' + (extraClass || '') + '" role="complementary" aria-label="쿠팡 파트너스 추천 광고">' + cp + '</aside>'
        : '';
    }
    var body = '';
    if (s.html) {
      body = s.html;
    } else if (s.title || s.subtitle || s.image) {
      var inner = (s.image
          ? '<img class="ad-slot-img" src="' + esc(s.image) + '" alt="" loading="lazy" decoding="async">'
          : '') +
        '<span class="ad-slot-copy">' +
          '<span class="ad-slot-title">' + esc(s.title || '') + '</span>' +
          (s.subtitle ? '<span class="ad-slot-sub">' + esc(s.subtitle) + '</span>' : '') +
        '</span>';
      body = s.href
        ? '<a class="ad-slot-link" href="' + esc(s.href) + '" target="_blank" rel="noopener noreferrer sponsored">' + inner + '</a>'
        : '<div class="ad-slot-link">' + inner + '</div>';
    } else {
      return '';
    }
    return '<aside class="ad-slot ' + (extraClass || '') + '" role="complementary" aria-label="광고">' +
      '<span class="ad-slot-tag">' + esc(s.label || 'AD') + '</span>' + body +
    '</aside>';
  }

  /* ------------------------------------------------------------------ feed */
  function cardHTML(a, featured) {
    var idx = articleIndex(a.id) + 1;
    var facts = (a.keyFacts || []).map(function (f) {
      return '<span class="card-fact">' + esc(f.label) + ' <b>' + esc(f.value) + '</b></span>';
    }).join('');
    var hasMedia = !!a.image;
    var cls = 'card' + (featured ? ' card-featured' : '') + (hasMedia ? ' card-has-media' : '') + ' reveal';
    var media = hasMedia
      ? '<span class="card-media"><img src="' + esc(a.image) + '" alt="' + esc(a.imageAlt || a.title) + '" width="1344" height="756" loading="lazy" decoding="async"></span>'
      : '';
    return '<a class="' + cls + '" href="' + esc(articlePath(a.id)) + '">' +
      media +
      '<span class="card-inner">' +
      '<span class="card-top">' +
        '<span class="card-meta">' +
          '<span class="card-cat cat-tag" data-cat="' + esc(a.category) + '">' + esc(catLabel(a.category)) + '</span>' +
          '<span class="card-kicker">' + esc(a.kicker) + '</span>' +
        '</span>' +
        '<span class="card-num">' + pad2(idx) + '</span>' +
      '</span>' +
      '<h3 class="card-title">' + esc(a.title) + '</h3>' +
      '<p class="card-dek">' + esc(a.dek) + '</p>' +
      (a.origin ? '<p class="card-origin" data-cat="' + esc(a.category) + '">원문: ' + esc(a.origin.outlet) + ' (' + esc(a.origin.date) + ') · 번역·요약</p>' : '') +
      (facts ? '<span class="card-facts">' + facts + '</span>' : '') +
      '<span class="card-foot"><span>' + fmtDate(a.publishedAt) + ' · ' + readMinutes(a) + '분 읽기</span>' +
        '<span class="card-arrow">' + icon('arrow-right') + '</span></span>' +
      '</span>' +
    '</a>';
  }

  function filteredArticles() {
    var q = state.q.toLowerCase();
    return DATA.articles.filter(function (a) {
      if (state.cat !== 'all' && a.category !== state.cat) { return false; }
      if (state.issue !== 'all' && getIssueNumber(a.publishedAt) !== Number(state.issue)) { return false; }
      if (!q) { return true; }
      return plainText(a).toLowerCase().indexOf(q) !== -1;
    });
  }

  function renderFeed() {
    var feed = $('#feed');
    var bar = $('#result-bar');
    if (!feed || !bar) { return; }

    /* 2026-12-23: 기본값인 최신 호수에서는 히어로·스냅샷을 그대로 보여 주고 최신 호 기사만 목록에 담는다.
       다른 호수·섹션·검색어가 걸리면 기존처럼 필터 결과 보기(active)로 처리한다. */
    var latestNo = latestIssue();
    var issueNo = state.issue !== 'all' ? Number(state.issue) : null;
    var active = state.cat !== 'all' || !!state.q || (issueNo !== null && issueNo !== latestNo);
    var heroSection = $('#hero-section');
    if (heroSection) { heroSection.hidden = active; }

    var list, featuredId = null;
    if (active) {
      list = filteredArticles();
    } else {
      list = DATA.articles.filter(function (a) {
        if (issueNo !== null && getIssueNumber(a.publishedAt) !== issueNo) { return false; }
        return a.id !== DATA.site.heroId;
      });
      featuredId = list.length ? list[0].id : null;
    }

    /* 결과 안내 바 */
    if (active) {
      var parts = [];
      if (state.q) { parts.push('‘<strong>' + esc(state.q) + '</strong>’ 검색'); }
      if (state.cat !== 'all') { parts.push('섹션 <strong>' + esc(catLabel(state.cat)) + '</strong>'); }
      if (state.issue !== 'all') { parts.push('호수 <strong>제' + esc(state.issue) + '호</strong>'); }
      bar.innerHTML = '<div class="result-bar"' + (state.cat !== 'all' ? ' data-cat="' + esc(state.cat) + '"' : '') + '><span>' + parts.join(' · ') + ' — <strong>' + list.length + '건</strong></span>' +
        '<button class="link-btn" type="button" data-reset>전체 기사 보기</button></div>';
    } else {
      bar.innerHTML = '';
    }

    /* 카드 + 피드 광고 */
    if (!list.length) {
      feed.innerHTML = '<div class="empty-state"><strong>검색 결과가 없습니다.</strong>다른 검색어를 입력하시거나 ‘전체 기사 보기’를 눌러 주세요.</div>';
    } else {
      var cards = list.map(function (a) { return cardHTML(a, a.id === featuredId); });
      if (cards.length >= 3) {
        /* 2026-12-24 컴팩트 리스트(PC 2열·모바일 1열): 첫 2줄(4건) 뒤에 피드 광고를 끼워 넣어 양쪽 열이 빈칸 없이 채워지게 한다 */
        cards.splice(Math.min(4, cards.length), 0, adHTML('feed', 'ad-feed'));
      }
      feed.innerHTML = cards.join('');
      /* 2열 피드에서 기사 수가 홅수이면 마지막 기사 1건을 2열 전체로 펼쳐 오른쪽 빈칸을 막는다 */
      var feedCards = feed.querySelectorAll('.card');
      if (feedCards.length && feedCards.length % 2 === 1) {
        feedCards[feedCards.length - 1].classList.add('is-last-odd');
      }
    }

    /* 개수 표시 */
    var count = $('#feed-count');
    if (count) {
      if (active) {
        count.textContent = '결과 ' + list.length + '편';
      } else if (issueNo === latestNo) {
        var latestCount = DATA.articles.filter(function (a) { return getIssueNumber(a.publishedAt) === latestNo; }).length;
        count.textContent = issueLabel(latestNo) + ' ' + latestCount + '편';
      } else {
        count.textContent = '전체 ' + DATA.articles.length + '편 · ' + fmtDate(DATA.site.publishedAt) + ' 발행';
      }
    }
    var sub = $('#feed-sub');
    if (sub) { sub.textContent = active ? '' : (fmtMonthDay(DATA.site.publishedAt) + ' · ' + issueLabel(latestIssue())); }

    updateIssueMeta();
    observeReveal();
    if (active) { bar.scrollIntoView({ block: 'nearest' }); }
  }

  /* ------------------------------------------------------------------ sidebar */
  function timelineHTML() {
    return (DATA.timeline || []).map(function (t) {
      var cls = 'timeline-item' + (t.state ? ' is-' + t.state : '');
      var cat = t.cat || '';
      var tag = cat ? '<span class="tl-cat cat-tag" data-cat="' + esc(cat) + '">' + esc(catLabel(cat)) + '</span>' : '';
      var href = t.href || t.url || (t.articleId && getArticle(t.articleId) ? articlePath(t.articleId) : '');
      var ext = /^https?:/i.test(href) ? ' target="_blank" rel="noopener noreferrer"' : '';
      var catAttr = cat ? ' data-cat="' + esc(cat) + '"' : '';
      var inner = '<span class="timeline-date">' + esc(t.date) + '</span>' +
        '<span class="timeline-text">' + tag + esc(t.text) + '</span>';
      if (href) {
        return '<li class="' + cls + '"' + catAttr + '>' +
          '<a class="tl-link" href="' + esc(href) + '"' + ext + '>' + inner + '<span class="tl-arrow" aria-hidden="true">→</span></a>' +
        '</li>';
      }
      return '<li class="' + cls + '"' + catAttr + '>' +
        '<span class="tl-row">' + inner + '</span>' +
      '</li>';
    }).join('');
  }

  function renderSidebar() {
    var el = $('#sidebar');
    if (!el) { return; }
    var nl = DATA.newsletter;
    var en = DATA.editorNote;
    var site = DATA.site || {};

    el.innerHTML =
      breakingHistoryHTML() +

      '<section class="widget reveal" aria-labelledby="tl-title">' +
        '<h2 class="widget-title" id="tl-title">최근 7일 · 다음 일정 <span>한돈 캘린더</span></h2>' +
        '<ol class="timeline">' + timelineHTML() + '</ol>' +
      '</section>' +

      adHTML('sidebar', 'ad-side reveal') +

      '<section class="widget newsletter reveal" id="newsletter" aria-labelledby="nl-title">' +
        '<h2 class="widget-title" id="nl-title">' + esc(nl.title) + ' <span>' + esc(nl.badge || '') + '</span></h2>' +
        '<p class="nl-desc">' + esc(nl.desc) + '</p>' +
        '<form class="nl-form" id="nl-form" novalidate>' +
          '<label class="sr-only" for="nl-email">이메일 주소</label>' +
          '<input class="nl-input" id="nl-email" type="email" name="email" inputmode="email" autocomplete="email" placeholder="' + esc(nl.placeholder) + '" required>' +
          '<button class="nl-btn" type="submit">' + esc(nl.button) + '</button>' +
        '</form>' +
        '<p class="nl-msg" id="nl-msg" role="status" aria-live="polite" hidden></p>' +
        '<p class="nl-note">' + esc(nl.note) + '</p>' +
      '</section>' +

      /* 유튜브 슬림 배너 (2026-12-25): 마감 시황 메일 카드 바로 아래 — 1줄 신문형 실선 카드 */
      (site.youtubeUrl
        ? '<a class="yt-slim reveal" href="' + esc(site.youtubeUrl) + '" target="_blank" rel="noopener noreferrer" aria-label="돈가랩 유튜브 채널(' + esc(site.youtubeHandle || '@dongalab') + ') 새 창에서 열기">' +
            '<svg class="yt-slim-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31.4 31.4 0 0 0 0 12a31.4 31.4 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31.4 31.4 0 0 0 24 12a31.4 31.4 0 0 0-.5-5.8z" fill="#CC0000"/><path d="M9.6 15.6V8.4L15.8 12z" fill="#FFFFFF"/></svg>' +
            '<span class="yt-slim-title">돈가랩 유튜브 · ' + esc(site.youtubeHandle || '@dongalab') + '</span>' +
            '<span class="yt-slim-go">보러 가기 <span aria-hidden="true">↗</span></span>' +
          '</a>'
        : '') +

      '<section class="widget editor-note reveal" id="editor-note" aria-labelledby="en-title">' +
        '<h2 class="widget-title" id="en-title">' + esc(en.title) + ' <span>출처 원칙</span></h2>' +
        en.paragraphs.map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('') +
      '</section>';
  }

  /* 편집국 노트 위치: PC(1024px+)는 참고 사이트 위 전체 폭 슬림 스트립, 1023px 이하는 사이드바 하단 그대로.
     같은 노드 1개를 옮기므로 어느 폭에서도 편집국 노트는 정확히 1개만 보인다. */
  var editorNoteMq = window.matchMedia ? window.matchMedia('(min-width: 1024px)') : null;
  function placeEditorNote() {
    var en = $('#editor-note');
    var strip = $('#editor-strip-inner') || $('#editor-strip');
    var sidebar = $('#sidebar');
    if (!en) { return; }
    if (editorNoteMq && editorNoteMq.matches && strip) {
      if (en.parentNode !== strip) { strip.appendChild(en); }
    } else if (sidebar && en.parentNode !== sidebar) {
      sidebar.appendChild(en);
    }
  }

  /* ------------------------------------------------------------------ tools (affiliate) */
  function disclosureHTML(isBottom) {
    var d = DATA.disclosure || {};
    if (!d.enabled) { return ''; }
    return '<div class="disclosure' + (isBottom ? ' is-bottom' : '') + '" role="note">' + icon('info') +
      '<div><strong>대가성 고지</strong> — ' + esc(d.text) +
      (d.placeholderNote ? '<span class="note">' + esc(d.placeholderNote) + '</span>' : '') +
      '</div></div>';
  }

  /* 현장의 도구 · 추천 용품 (2026-12-25 통합) — 방한 추천템 3종 + 방역·점검 용품 6종 = 9종
     같은 크기 슬림 카드 3열 × 3줄. PC(1024px+)는 #content-tools, 1023px 이하는 #tools 섹션에만 렌더한다. */
  function unifiedToolsItems() {
    var w = DATA.affiliatePicks || {};
    var items = [];
    (w.enabled === false ? [] : (w.items || [])).forEach(function (p) { items.push(p); });
    (DATA.products || []).forEach(function (p) { items.push(p); });
    return items;
  }

  function unifiedCardHTML(p, ctaLabel) {
    var linkAttrs = p.placeholder ? '' : ' target="_blank" rel="sponsored noopener"';
    var media = p.image
      ? '<a class="pt-media" href="' + esc(p.url) + '" data-product="' + esc(p.id) + '"' + linkAttrs + ' aria-label="' + esc(p.name) + ' 쿠팡에서 보기">' +
          '<img class="pt-photo" src="' + esc(p.image) + '" alt="' + esc(p.alt || p.name) + '" width="880" height="550" loading="lazy" decoding="async">' +
        '</a>'
      : '';
    return '<article class="pt-card reveal">' +
      media +
      '<div class="pt-body">' +
        '<h3 class="pt-name"><a href="' + esc(p.url) + '"' + linkAttrs + ' data-product="' + esc(p.id) + '">' + esc(p.name) + '</a></h3>' +
        '<p class="pt-sum">' + esc(p.short || p.summary) + '</p>' +
        '<div class="pt-foot">' +
          '<a class="pt-cta" href="' + esc(p.url) + '" data-product="' + esc(p.id) + '"' + linkAttrs + '>' + esc(ctaLabel || '쿠팡에서 보기') + '</a>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function unifiedToolsHTML(idSuffix) {
    var items = unifiedToolsItems();
    if (!items.length) { return ''; }
    var sec = DATA.toolsSection || {};
    var sfx = idSuffix || '';
    var ctaLabel = sec.ctaLabel || '쿠팡에서 보기';
    var countPrefix = sec.countPrefix || '용품';
    var note = sec.note || DATA.productsNote || '';
    return '<div class="tools-compact"' + (sfx ? '' : ' id="winter-picks"') + ' role="region" aria-labelledby="ut-title' + esc(sfx) + '">' +
      '<div class="ut-head">' +
        '<div>' +
          '<p class="eyebrow">' + esc(sec.eyebrow || '현장의 도구 · 쿠팡 파트너스') + '</p>' +
          '<h2 class="ut-title" id="ut-title' + esc(sfx) + '">' + esc(sec.title || '현장의 도구 · 추천 용품') + '</h2>' +
        '</div>' +
        '<span class="ut-count">' + esc(countPrefix) + ' ' + items.length + '종</span>' +
      '</div>' +
      disclosureHTML(false) +
      '<div class="ut-grid">' + items.map(function (p) { return unifiedCardHTML(p, ctaLabel); }).join('') + '</div>' +
      (note ? '<p class="ut-note">' + esc(note) + '</p>' : '') +
    '</div>';
  }

  /* PC(1024px+): 좌측 메인 컬럼(#content-tools) · 1023px 이하: 하단 #tools 전체폭 섹션 (한 곳만 표시) */
  function renderToolsUnified() {
    var pc = $('#content-tools');
    if (pc) { pc.innerHTML = unifiedToolsHTML(''); }
    var mo = $('#tools');
    if (mo) { mo.innerHTML = '<div class="wrap">' + unifiedToolsHTML('-tools') + '</div>'; }
  }

  /* 함께 보는 참고 사이트 — 푸터 바로 위 전체 폭 슬림 바로가기 (광고·제휴 아님) */
  function renderRefs() {
    var el = $('#refs');
    var r = DATA.referenceSites;
    if (!el) { return; }
    if (!r || !(r.items || []).length) { el.hidden = true; return; }
    el.innerHTML = '<div class="wrap">' +
      '<div class="refs-head">' +
        '<div>' +
          '<p class="eyebrow">' + esc(r.eyebrow || '바로가기') + '</p>' +
          '<h2 class="refs-title" id="refs-title">' + esc(r.title || '함께 보는 참고 사이트') + '</h2>' +
        '</div>' +
        (r.note ? '<span class="refs-note">' + esc(r.note) + '</span>' : '') +
      '</div>' +
      '<ul class="refs-grid" aria-labelledby="refs-title">' + r.items.map(function (s) {
        return '<li><a class="ref-link" href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer" data-ref="' + esc(s.id || '') + '">' +
          '<span class="ref-name">' + esc(s.name) + '<span class="ref-go" aria-hidden="true">↗</span></span>' +
          '<span class="ref-desc">' + esc(s.desc) + '</span>' +
        '</a></li>';
      }).join('') + '</ul>' +
    '</div>';
  }

  /* #tools·#winter-picks 앵커: PC(1024px+)에서는 좌측 통합 블록(#content-tools)으로, 이하에서는 하단 #tools 섹션으로 */
  function toolsAnchorTarget() {
    var ct = $('#content-tools');
    if (ct && ct.offsetHeight > 0) { return ct; }
    var t = $('#tools');
    if (t && t.offsetHeight > 0) { return t; }
    return ct || t;
  }

  /* ------------------------------------------------------------------ footer */
  function renderFooter() {
    var el = $('#footer');
    if (!el) { return; }
    var f = DATA.footer;
    var s = DATA.site;
    el.innerHTML = '<div class="wrap footer-inner">' +
      '<div class="footer-grid">' +
        '<div class="footer-brand">' +
          '<p class="brand-name">' + esc(s.name) + '</p>' +
          '<p class="brand-en">' + esc(s.nameEn) + '</p>' +
          '<p>' + esc(f.about) + '</p>' +
          '<p class="footer-schedule">' + esc(s.publishSchedule || '월요일 07:00 주간 정기 리포트 · 평일 18:00 마감 시황·카드뉴스 메일 · 매월 10일 월간 리포트 · 긴급 방역 이슈 수시 속보') + '</p>' +
        '</div>' +
        '<div class="footer-col"><p class="footer-title">섹션</p><ul>' +
          f.colSections.map(function (l) { return '<li><a href="' + esc(l.href) + '">' + esc(l.label) + '</a></li>'; }).join('') +
        '</ul></div>' +
        '<div class="footer-col"><p class="footer-title">안내</p><ul>' +
          f.colGuide.map(function (l) { return '<li><a href="' + esc(l.href) + '">' + esc(l.label) + '</a></li>'; }).join('') +
        '</ul></div>' +
        '<div class="footer-col"><p class="footer-title">편집국</p><ul>' +
          (s.contactEmail
            ? '<li><a href="mailto:' + esc(s.contactEmail) + '">' + esc(s.contactEmail) + '</a></li>'
            : '<li><a href="contact.html">문의·제보</a> <span class="muted">(이메일 준비 중)</span></li>') +
          (s.youtubeUrl
            ? '<li><a class="footer-yt" href="' + esc(s.youtubeUrl) + '" target="_blank" rel="noopener noreferrer">유튜브 · ' + esc(s.youtubeHandle || '@dongalab') + ' <span aria-hidden="true">↗</span></a></li>'
            : '') +
          '<li class="muted">' + esc(s.tagline) + '</li>' +
          '<li class="muted">' + esc(s.updatedLabel) + '</li>' +
        '</ul></div>' +
      '</div>' +
      '<div class="footer-bottom">' +
        '<span>' + esc(s.copyright) + ' · ' + esc(issueLabel(latestIssue())) + ' · ' + esc(s.updatedLabel) + '</span>' +
        '<span class="footer-legal">' + esc(f.legal) + '</span>' +
      '</div>' +
    '</div>';
  }

  /* ------------------------------------------------------------------ reader */
  function tableHTML(b) {
    /* 2026-12-23: 표 정렬·구분선 옵션 지원 — align 'center', bold(열 배열), dividerBefore(구분선 넣을 열), pair(좌우 2쌍 표) */
    var boldCols = b.bold && b.bold.length ? b.bold : [0];
    var div = typeof b.dividerBefore === 'number' ? b.dividerBefore : -1;
    function cellCls(i, isHead) {
      var cls = [];
      if (b.align && b.align[i] === 'num') { cls.push('is-num'); }
      else if (b.align && b.align[i] === 'center') { cls.push('is-ctr'); }
      if (!isHead && boldCols.indexOf(i) !== -1) { cls.push('is-strong'); }
      if (div > 0 && i === div - 1) { cls.push('is-divider-prev'); }
      if (div > 0 && i === div) { cls.push('is-divider'); }
      return cls.length ? ' class="' + cls.join(' ') + '"' : '';
    }
    var head = '<tr>' + b.head.map(function (h, i) {
      return '<th scope="col"' + cellCls(i, true) + '>' + esc(h) + '</th>';
    }).join('') + '</tr>';
    var rows = b.rows.map(function (r) {
      return '<tr>' + r.map(function (c, i) {
        return '<td' + cellCls(i, false) + '>' + esc(c) + '</td>';
      }).join('') + '</tr>';
    }).join('');
    return '<figure class="r-table-wrap"><table class="r-table' + (b.pair ? ' is-pair' : '') + '">' +
      (b.caption ? '<caption>' + esc(b.caption) + '</caption>' : '') +
      '<thead>' + head + '</thead><tbody>' + rows + '</tbody></table>' +
      (b.note ? '<figcaption class="r-table-note">' + esc(b.note) + '</figcaption>' : '') +
    '</figure>';
  }

  function checklistHTML(b) {
    var saved = (lsGet('ps_chk_' + b.id) || '').split(',').filter(function (x) { return x !== ''; });
    var items = b.items.map(function (label, i) {
      var checked = saved.indexOf(String(i)) !== -1;
      return '<label class="r-check-item' + (checked ? ' is-done' : '') + '" for="chk-' + esc(b.id) + '-' + i + '">' +
        '<input class="r-check-input" type="checkbox" id="chk-' + esc(b.id) + '-' + i + '" data-chk="' + esc(b.id) + '" data-idx="' + i + '"' + (checked ? ' checked' : '') + '>' +
        '<span class="r-check-text">' + esc(label) + '</span>' +
      '</label>';
    }).join('');
    return '<div class="r-checklist" data-checklist="' + esc(b.id) + '">' +
      '<div class="r-checklist-head">' +
        '<p class="r-checklist-title">' + esc(b.title) + '</p>' +
        '<span class="r-checklist-progress">' + saved.length + ' / ' + b.items.length + ' 완료</span>' +
      '</div>' +
      (b.note ? '<p class="r-checklist-note">' + esc(b.note) + '</p>' : '') +
      '<div class="r-checklist-list">' + items + '</div>' +
    '</div>';
  }

  function productMiniHTML(p) {
    if (!p) { return ''; }
    var linkAttrs = p.placeholder ? '' : ' target="_blank" rel="sponsored noopener"';
    return '<a class="r-affiliate-item" href="' + esc(p.url) + '" data-product="' + esc(p.id) + '"' + linkAttrs + '>' +
      '<span class="r-affiliate-ico">' + icon(p.icon) + '</span>' +
      '<span class="r-affiliate-info">' +
        '<span class="r-affiliate-name">' + esc(p.name) + '</span>' +
        '<span class="r-affiliate-sub">' + esc(p.tag) + (p.placeholder ? ' · 제휴 링크 연결 예정' : '') + '</span>' +
      '</span>' +
      '<span class="r-affiliate-cta">' + (p.placeholder ? '연결 예정' : '보러 가기') + '</span>' +
    '</a>';
  }

  function affiliateBoxHTML(b) {
    var items = (b.products || []).map(function (pid) { return productMiniHTML(getProduct(pid)); }).join('');
    if (!items) { return ''; }
    var d = DATA.disclosure || {};
    return '<aside class="r-affiliate" aria-label="' + esc(b.title || '제휴 추천') + '">' +
      '<div class="r-affiliate-head">' +
        '<div><p class="r-affiliate-title">' + esc(b.title || '이 기사와 함께 보는 현장 용품') + '</p>' +
        (b.desc ? '<p class="r-affiliate-desc">' + esc(b.desc) + '</p>' : '') + '</div>' +
        '<span class="chip">광고 · 제휴</span>' +
      '</div>' +
      '<div class="r-affiliate-list">' + items + '</div>' +
      (d.enabled ? '<p class="r-affiliate-foot">' + (DATA.productsNote ? esc(DATA.productsNote) + '<br>' : '') + '대가성 고지: ' + esc(d.text) + '</p>' : '') +
    '</aside>';
  }

  function blockHTML(b) {
    switch (b.type) {
      case 'p':
        return '<p>' + b.text + '</p>';
      case 'h2':
        return '<h2 class="r-h2">' + esc(b.text) + '</h2>';
      case 'stats':
        return '<div class="r-stats">' + b.items.map(function (s) {
          return '<div class="r-stat"><p class="r-stat-v">' + esc(s.value) + '</p><p class="r-stat-k">' + esc(s.label) + '</p>' +
            (s.sub ? '<p class="r-stat-s">' + esc(s.sub) + '</p>' : '') + '</div>';
        }).join('') + '</div>';
      case 'table':
        return tableHTML(b);
      case 'callout':
        return '<aside class="r-callout' + (b.tone === 'accent' ? ' is-accent' : '') + '">' +
          '<span class="r-callout-label">' + esc(b.label) + '</span>' +
          '<p class="r-callout-title">' + esc(b.title) + '</p>' +
          '<p class="r-callout-text">' + b.text + '</p>' +
        '</aside>';
      case 'quote':
        return '<blockquote class="r-quote">' + b.text + (b.by ? '<cite>' + esc(b.by) + '</cite>' : '') + '</blockquote>';
      case 'list':
        var tag = b.ordered ? 'ol' : 'ul';
        return '<' + tag + ' class="r-list' + (b.ordered ? ' is-ordered' : '') + '">' +
          b.items.map(function (t) { return '<li>' + t + '</li>'; }).join('') + '</' + tag + '>';
      case 'checklist':
        return checklistHTML(b);
      case 'affiliate':
        return affiliateBoxHTML(b);
      default:
        return '';
    }
  }

  function sourcesHTML(a) {
    if (!a.sources || !a.sources.length) { return ''; }
    return '<section class="r-sources" aria-label="출처 및 참고자료">' +
      '<h3 class="r-sources-title">출처 및 참고자료</h3>' +
      '<ol class="r-sources-list">' + a.sources.map(function (s) {
        return '<li><span class="r-source-name">' + esc(s.name) + '</span>' +
          '<a class="r-source-link" href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.url) + '</a></li>';
      }).join('') + '</ol>' +
    '</section>';
  }

  function readerDisclosureHTML() {
    var d = DATA.disclosure || {};
    if (!d.enabled) { return ''; }
    return '<div class="r-disclosure"><p><strong>대가성 고지</strong> — ' + esc(d.text) + '</p>' +
      (d.placeholderNote ? '<p>' + esc(d.placeholderNote) + '</p>' : '') +
      '<p>이 기사는 공개 통계와 기관 발표를 토대로 작성했으며, 투자 권유가 아닙니다.</p></div>';
  }

  function readerNavHTML(a) {
    var i = articleIndex(a.id);
    var prev = i > 0 ? DATA.articles[i - 1] : null;
    var next = i < DATA.articles.length - 1 ? DATA.articles[i + 1] : null;
    var prevHtml = prev
      ? '<a class="r-nav-btn" href="' + esc(articlePath(prev.id)) + '"><span class="dir">이전 기사</span><span class="t">' + esc(prev.title) + '</span></a>'
      : '<span class="r-nav-btn is-empty" aria-hidden="true"></span>';
    var nextHtml = next
      ? '<a class="r-nav-btn is-next" href="' + esc(articlePath(next.id)) + '"><span class="dir">다음 기사</span><span class="t">' + esc(next.title) + '</span></a>'
      : '<span class="r-nav-btn is-empty" aria-hidden="true"></span>';
    return '<nav class="r-nav" aria-label="이전·다음 기사">' + prevHtml + nextHtml + '</nav>';
  }

  var FONT_ORDER = ['sm', 'md', 'lg'];
  function setFontSize(f) {
    if (FONT_ORDER.indexOf(f) === -1) { return; }
    lsSet('ps_font_size', f);
    var artEl = $('#reader-article');
    if (artEl) { artEl.setAttribute('data-font', f); }
    $all('[data-font]').forEach(function (b) {
      var on = b.getAttribute('data-font') === f;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    $all('[data-font-step]').forEach(function (b) {
      var dir = b.getAttribute('data-font-step');
      var off = (dir === 'down' && f === 'sm') || (dir === 'up' && f === 'lg');
      b.classList.toggle('is-disabled', off);
      b.setAttribute('aria-disabled', off ? 'true' : 'false');
    });
  }
  function stepFontSize(dir) {
    var cur = lsGet('ps_font_size') || 'md';
    if (FONT_ORDER.indexOf(cur) === -1) { cur = 'md'; }
    var i = FONT_ORDER.indexOf(cur) + (dir === 'up' ? 1 : -1);
    if (i < 0) { toast('이미 가장 작은 글자입니다.'); return; }
    if (i > FONT_ORDER.length - 1) { toast('이미 가장 큰 글자입니다.'); return; }
    setFontSize(FONT_ORDER[i]);
    toast(dir === 'up' ? '글자 크기를 키웠습니다.' : '글자 크기를 줄였습니다.');
  }

  /* 2026-12-25: 기사 하단 '주제별 현장 도구' 자동 매칭 — 기존 쿠팡 파트너스 9종 데이터만 재사용
     · 질병·방역(또는 제목·태그에 구제역·ASF·방역·소독) → 방역장화 · 방호복 · 연무기
     · 현장 가이드 · 시황·돈가 · 겨울/온습도 → 무선 온습도 데이터로거 · 아날로그 온습도계 · 핫팩
     · 그 외(수입·재고 · 육가공·유통 · 해외 소식 등) → 데이터로거 · 돼지 몰이채 · 기모 귀마개 */
  var ARTICLE_TOOL_SETS = {
    disease: ['boots', 'coverall', 'sprayer'],
    field: ['sensor', 'hygro', 'hotpack'],
    general: ['sensor', 'paddle', 'earmuffs']
  };
  var ARTICLE_TOOL_DISEASE_RE = /(구제역|아프리카돼지열병|ASF|방역|소독)/i;
  var ARTICLE_TOOL_WINTER_RE = /(겨울|온습도|환기|온도|습도)/;

  function articleToolIds(a) {
    var cat = a.category || '';
    var hay = [a.title || '', a.kicker || '', (a.tags || []).join(' ')].join(' ');
    if (cat === 'disease' || ARTICLE_TOOL_DISEASE_RE.test(hay)) { return ARTICLE_TOOL_SETS.disease; }
    if (cat === 'field' || cat === 'market' || ARTICLE_TOOL_WINTER_RE.test(hay)) { return ARTICLE_TOOL_SETS.field; }
    return ARTICLE_TOOL_SETS.general;
  }

  function articleToolsHTML(a) {
    var list = [];
    articleToolIds(a).forEach(function (id) {
      var p = getProduct(id);
      if (p && !p.placeholder && p.url) { list.push(p); }
    });
    if (!list.length) { return ''; }
    var d = DATA.disclosure || {};
    var dText = d.text || '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.';
    var note = DATA.productsNote || (DATA.toolsSection && DATA.toolsSection.note) || '';
    var cards = list.map(function (p) {
      var attrs = ' target="_blank" rel="sponsored noopener" data-product="' + esc(p.id) + '"';
      return '<article class="at-card">' +
        '<a class="at-media" href="' + esc(p.url) + '"' + attrs + ' aria-label="' + esc(p.name) + ' 쿠팡에서 보기">' +
          '<img class="at-photo" src="' + esc(p.image) + '" alt="' + esc(p.alt || p.name) + '" width="880" height="550" loading="lazy" decoding="async">' +
        '</a>' +
        '<div class="at-body">' +
          '<h3 class="at-name"><a href="' + esc(p.url) + '"' + attrs + '>' + esc(p.name) + '</a></h3>' +
          '<p class="at-sum">' + esc(p.short || p.summary || '') + '</p>' +
          '<div class="at-foot"><a class="at-cta" href="' + esc(p.url) + '"' + attrs + '>쿠팡에서 보기</a></div>' +
        '</div>' +
      '</article>';
    }).join('');
    return '<aside class="at-box" aria-label="이 기사와 함께 보는 현장 도구">' +
      '<div class="at-head">' +
        '<div>' +
          '<p class="at-eyebrow">현장의 도구 · 쿠팡 파트너스</p>' +
          '<p class="at-title">이 기사와 함께 보는 현장 도구</p>' +
        '</div>' +
        '<span class="at-tag">광고 · 제휴</span>' +
      '</div>' +
      '<p class="at-disclosure">' + icon('info') + '<span>' + esc(dText) + '</span></p>' +
      '<div class="at-grid">' + cards + '</div>' +
      (note ? '<p class="at-note">' + esc(note) + '</p>' : '') +
    '</aside>';
  }

  function renderReader(a) {
    var art = $('#reader-article');
    if (!art) { return; }
    var font = lsGet('ps_font_size') || 'md';
    if (FONT_ORDER.indexOf(font) === -1) { font = 'md'; }
    art.setAttribute('data-font', font);
    setFontSize(font);

    var site = DATA.site;
    var issueNo = getIssueNumber(a.publishedAt);
    var contact = (site.contactEmail || '').trim();
    var contactHref = contact ? ('mailto:' + contact) : 'contact.html';
    var contactLabel = contact || '문의·제보';
    var mailHref = contact
      ? 'mailto:' + contact +
          '?subject=' + encodeURIComponent('[돈가랩 문의] ' + a.title) +
          '&body=' + encodeURIComponent('기사 제목: ' + a.title + '\n기사 링크: ' + articleUrl(a.id) + '\n\n문의 내용을 적어 주세요.\n')
      : 'contact.html';

    var cover = a.image
      ? '<figure class="r-cover"><img src="' + esc(a.image) + '" alt="' + esc(a.imageAlt || a.title) + '" width="1344" height="756" decoding="async">' +
        (a.imageCaption ? '<figcaption>' + esc(a.imageCaption) + '</figcaption>' : '') + '</figure>'
      : '';

    var tagRow = '';
    if (a.tags && a.tags.length) {
      tagRow = '<p class="r-tags">' + a.tags.map(function (t) { return '<span class="r-tag">#' + esc(t) + '</span>'; }).join('') + '</p>';
    }

    var originLine = a.origin
      ? '<p class="r-origin"><span class="r-origin-label">원문</span><a class="r-origin-link" href="' + esc(a.origin.url) + '" target="_blank" rel="noopener noreferrer">' + esc(a.origin.outlet) + ' (' + esc(a.origin.date) + ')</a><span class="r-origin-note">번역·요약: 돈가랩 해외 데스크</span></p>'
      : '';

    var metaBar =
      '<div class="r-meta-bar">' +
        '<div class="r-meta-info">' +
          '<span class="r-meta-group">' +
            '<span class="r-author">편집국</span>' +
            '<a class="r-email" href="' + esc(contactHref) + '">' + esc(contactLabel) + '</a>' +
          '</span>' +
          '<span class="r-sep" aria-hidden="true">|</span>' +
          '<span class="r-meta-group">' +
            '<span class="r-date">등록 ' + fmtDateTime(a.publishedAt) + '</span>' +
            '<span class="r-sep" aria-hidden="true">|</span>' +
            '<span class="r-issue">제' + issueNo + '호</span>' +
          '</span>' +
        '</div>' +
        '<div class="r-tools" role="toolbar" aria-label="기사 도구">' +
          '<button type="button" class="r-tool" data-tool="share" aria-label="기사 링크 복사" title="공유 — 링크 복사">' + icon('share') + '</button>' +
          '<button type="button" class="r-tool" data-tool="print" aria-label="기사 인쇄" title="인쇄">' + icon('print') + '</button>' +
          '<a class="r-tool" data-tool="mail" href="' + esc(mailHref) + '" aria-label="' + esc(contact ? '이메일로 기사 문의' : '문의·제보 페이지 열기') + '" title="' + esc(contact ? '이메일 문의' : '문의·제보') + '">' + icon('mail') + '</a>' +
          '<span class="r-tool-divider" aria-hidden="true"></span>' +
          '<button type="button" class="r-tool r-tool-font" data-font-step="up" aria-label="글자 크게" title="글자 크게">' + icon('plus') + '</button>' +
          '<button type="button" class="r-tool r-tool-font" data-font-step="down" aria-label="글자 작게" title="글자 작게">' + icon('minus') + '</button>' +
        '</div>' +
      '</div>';

    art.setAttribute('data-cat', a.category);
    art.innerHTML =
      '<div class="r-cat-row"><span class="r-cat cat-tag" data-cat="' + esc(a.category) + '">' + esc(catLabel(a.category)) + '</span><span class="r-kicker">' + esc(a.kicker) + '</span></div>' +
      '<h1 class="r-title" id="reader-title">' + esc(a.title) + '</h1>' +
      '<p class="r-dek">' + esc(a.dek) + '</p>' +
      originLine +
      metaBar +
      cover +
      tagRow +
      /* 본문 안 수동 affiliate 블록(7개 기사)은 하단 자동 매칭 박스와 같은 상품이 겹쳐 상세 화면에서는 제외 */
      '<div class="r-body">' + (a.body || []).filter(function (b) { return b.type !== 'affiliate'; }).map(blockHTML).join('') + '</div>' +
      articleToolsHTML(a) +
      sourcesHTML(a) +
      readerDisclosureHTML() +
      readerNavHTML(a);
  }

  function openArticle(id) {
    var a = getArticle(id);
    if (!a) { return; }
    var reader = $('#reader');
    if (!reader) { return; }
    if (reader.hidden) { lastFocus = document.activeElement; }
    currentArticleId = id;
    renderReader(a);
    if (reader.hidden) {
      reader.hidden = false;
      document.body.classList.add('is-locked');
    }
    var scroll = $('#reader-scroll');
    if (scroll) { scroll.scrollTop = 0; }
    document.title = a.title + ' · ' + DATA.site.name;
    var backBtn = $('#reader-back');
    if (backBtn) { try { backBtn.focus({ preventScroll: true }); } catch (e) { backBtn.focus(); } }
  }

  function baseUrl() { return location.href.split('#')[0]; }
  function feedHash() {
    var parts = [];
    if (state.cat !== 'all') { parts.push('cat=' + encodeURIComponent(state.cat)); }
    /* 호수는 '전체 호수'(issue=all)와 '기본 최신 호수'(issue=N)를 주소에서도 구분한다 */
    parts.push('issue=' + encodeURIComponent(state.issue));
    return '#feed?' + parts.join('&');
  }
  function connectHash() {
    var h = feedHash();
    if (window.history && window.history.replaceState) {
      window.history.replaceState(null, '', baseUrl() + h);
    } else {
      location.hash = h;
    }
  }

  function closeReaderUI() {
    var reader = $('#reader');
    if (!reader || reader.hidden) { return; }
    reader.hidden = true;
    document.body.classList.remove('is-locked');
    currentArticleId = null;
    document.title = DATA.site.name + ' | ' + DATA.site.tagline;
    if (lastFocus && typeof lastFocus.focus === 'function') {
      try { lastFocus.focus({ preventScroll: true }); } catch (e) { lastFocus.focus(); }
    }
    lastFocus = null;
  }

  function closeReader() {
    var wasOpen = !$('#reader').hidden;
    closeReaderUI();
    if (wasOpen && /^#article\//.test(location.hash)) {
      if (window.history && window.history.replaceState) {
        window.history.replaceState(null, '', baseUrl() + feedHash());
      } else {
        location.hash = feedHash();
      }
      showView('home');
    }
  }

  /* ------------------------------------------------------------------ routing */
  function syncFromHash() {
    var hash = location.hash || '';
    var am = /^#article\/(.+)$/.exec(hash);
    if (am) {
      var id = decodeURIComponent(am[1]);
      if (getArticle(id)) { openArticle(id); return; }
    }
    if (!$('#reader').hidden) { closeReaderUI(); }

    /* 시설·자산 동향 뷰 (#auctions 또는 #auctions?region=시군) */
    if (/^#auctions(?:\?.*)?$/.test(hash)) {
      var rm = /[?&]region=([^&]+)/.exec(hash);
      auctionRegion = rm ? decodeURIComponent(rm[1]) : 'all';
      showView('auctions');
      return;
    }
    showView('home');

    var fm = /^#feed(?:\?([^#]*))?$/.exec(hash);
    /* 2026-12-23: 호수별 보기 기본값 = 최신 호수(하드코딩 없이 latestIssue() 로 자동 계산) */
    var defaultIssue = String(latestIssue());
    var cat = 'all';
    var issue = defaultIssue;
    if (fm) {
      var qs = fm[1] || '';
      var m = /(?:^|&)cat=([^&]+)/.exec(qs);
      cat = m ? decodeURIComponent(m[1]) : 'all';
      if (!DATA.categories.some(function (c) { return c.id === cat; })) { cat = 'all'; }
      var im = /(?:^|&)issue=([^&]+)/.exec(qs);
      if (im) {
        var iv = decodeURIComponent(im[1]);
        if (iv === 'all') { issue = 'all'; }
        else if (/^\d+$/.test(iv) && Number(iv) >= 1 && Number(iv) <= latestIssue()) { issue = String(Number(iv)); }
      }
    }
    if (cat !== state.cat || issue !== state.issue) {
      state.cat = cat;
      state.issue = issue;
      renderNav();
      renderFeed();
    }

    /* 일반 앵커(#tools·#newsletter·#editor-note)로 들어온 경우 렌더가 끝난 뒤 그 위치로 이동
       — PC에서 #tools 섹션은 숨김 대상이고 좌측 컴팩트 블록(#content-tools)이 그 자리를 대신한다. */
    if (!fm && hash) {
      var aid = hash.replace(/^#/, '');
      var anchorEl = (aid === 'tools' || aid === 'winter-picks') ? toolsAnchorTarget() : document.getElementById(aid);
      if (anchorEl) {
        try { anchorEl.scrollIntoView(); } catch (err) { anchorEl.scrollIntoView(true); }
      }
    }
  }

  /* ------------------------------------------------------------------ search */
  function applySearch(q) {
    state.q = (q || '').trim();
    var clear = $('#search-clear');
    if (clear) { clear.hidden = !state.q; }
    if (state.q && state.view === 'auctions') {
      if (window.history && window.history.replaceState) {
        window.history.replaceState(null, '', baseUrl() + feedHash());
      } else {
        location.hash = feedHash();
      }
      showView('home');
    }
    renderFeed();
  }

  /* ------------------------------------------------------------------ newsletter */
  var newsletterSending = false;
  function handleNewsletterSubmit(form) {
    var nl = DATA.newsletter || {};
    var input = form.querySelector('input[type="email"]') || $('#nl-email');
    var msg = (form.parentNode && form.parentNode.querySelector('.nl-msg')) || $('#nl-msg');
    var btn = form.querySelector('button[type="submit"]');
    if (!input || !msg || newsletterSending) { return; }
    var v = (input.value || '').trim();
    var valid = v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
    msg.hidden = false;
    msg.classList.toggle('is-error', !valid);
    if (!valid) {
      msg.textContent = nl.errorMessage || '이메일 주소를 확인해 주세요.';
      input.setAttribute('aria-invalid', 'true');
      return;
    }
    input.setAttribute('aria-invalid', 'false');
    var endpoint = (DATA.site.newsletterEndpoint || '').trim();
    if (!endpoint) {
      msg.classList.add('is-error');
      msg.textContent = nl.failureMessage || '지금은 구독 신청을 받을 수 없습니다.';
      return;
    }
    newsletterSending = true;
    var originalLabel = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.setAttribute('aria-busy', 'true'); btn.textContent = nl.sendingMessage || '등록 중...'; }
    msg.hidden = true;
    msg.textContent = '';
    form.setAttribute('aria-busy', 'true');
    fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({ email: v, source: nl.source || 'dongalab.kr 구독 폼' })
    }).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = JSON.parse(text); } catch (e) { /* JSON 응답이 아니면 오류로 처리 */ }
        if (!res.ok || !data || typeof data.ok !== 'boolean') { throw new Error('bad_response'); }
        return data;
      });
    }).then(function (data) {
      msg.hidden = false;
      msg.classList.toggle('is-error', data.ok !== true);
      if (data.ok === true) {
        msg.textContent = data.duplicate
          ? (nl.duplicateMessage || nl.successMessage || data.message)
          : (nl.successMessage || data.message);
        form.reset();
      } else {
        msg.textContent = (data.error === 'invalid_email' ? nl.errorMessage : '') || data.message || nl.failureMessage || nl.errorMessage;
        if (data.error === 'invalid_email') { input.setAttribute('aria-invalid', 'true'); }
      }
    }).catch(function () {
      msg.hidden = false;
      msg.classList.add('is-error');
      msg.textContent = nl.failureMessage || '일시적인 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.';
    }).then(function () {
      newsletterSending = false;
      form.removeAttribute('aria-busy');
      if (btn) {
        btn.disabled = false;
        btn.removeAttribute('aria-busy');
        btn.textContent = originalLabel || nl.button || '구독 신청';
      }
    });
  }

  /* ------------------------------------------------------------------ reveal */
  var revealObserver = null;
  var revealTimer = null;
  function revealAll() {
    $all('.reveal:not(.is-in)').forEach(function (el) { el.classList.add('is-in'); });
  }
  function observeReveal() {
    var items = $all('.reveal:not(.is-in)');
    if (!items.length) { return; }
    if (!('IntersectionObserver' in window)) {
      revealAll();
      return;
    }
    if (!revealObserver) {
      revealObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) {
            en.target.classList.add('is-in');
            revealObserver.unobserve(en.target);
          }
        });
      }, { rootMargin: '0px 0px -8% 0px', threshold: 0.04 });
    }
    items.forEach(function (el, i) {
      el.style.transitionDelay = Math.min(i * 40, 240) + 'ms';
      revealObserver.observe(el);
    });
    /* 화면 밖 콘텐츠도 일정 시간 뒤에는 항상 보이도록 보완(캡처·인쇄·스크롤 누락 대비) */
    clearTimeout(revealTimer);
    revealTimer = setTimeout(revealAll, 1000);
  }

  /* ------------------------------------------------------------------ 시설·자산 동향 (auctions)
     data.js → site.auctions(코너명·안내 문구·출처) + auctions[](공개 법원 매각 공고).
     · 담담·객관적 톤: 자극적·투기적 표현 금지
     · 비식별 원칙: 농장 상호·소유자/채무자 실명·상세 지번·연락처 없이 시·군 단위 지역만 표시
     · 지도: 내장 SVG(대한민국 시·도 경계) + 시·군 중심 좌표 마커 (외부 지도 CDN 없음) */
  var KR_MAP_VIEWBOX = '0 0 500 540';
  var KR_MAP_PROJ = { lon0: 124.6, lat1: 38.7, k: 0.8090169943749475, scale: 91.16001334060941, ox: 14.0, oy: 14.751962646293578 };
  var KR_PROVINCE_PATHS = {
    '제주특별자치도': 'M175.0,483.0 178.5,483.6 180.6,486.6 184.0,486.7 184.7,491.5 186.7,492.5 184.3,499.0 181.8,500.8 179.1,506.5 174.8,506.7 172.4,509.3 166.0,510.0 161.5,513.2 155.8,512.7 152.1,514.4 147.8,512.4 145.8,513.6 141.0,513.0 137.4,517.0 130.8,511.1 129.1,508.0 129.7,503.1 140.1,492.1 153.8,487.1 164.1,485.6 164.9,483.9Z',
    '경상남도': 'M267.4,359.7 269.9,364.1 269.6,367.8 266.7,366.3 262.6,366.6 262.1,364.2 265.4,359.7Z M257.2,357.2 259.8,360.1 257.4,363.9 261.5,370.1 264.2,367.5 269.4,368.6 269.1,375.5 266.8,377.9 261.7,378.8 261.2,372.6 257.8,373.7 258.5,376.4 256.5,377.7 252.8,375.1 254.0,373.4 250.6,365.3 255.4,357.6Z M315.1,348.7 318.2,350.7 316.2,354.2 318.6,357.2 318.3,360.1 316.3,362.4 317.6,363.7 319.1,362.3 319.7,364.4 316.7,366.9 319.5,371.2 314.6,369.3 314.6,371.9 312.0,373.9 315.3,376.2 310.9,376.7 311.6,378.0 309.9,379.6 307.7,378.2 309.6,376.5 307.5,375.9 304.6,371.6 308.0,370.4 307.5,365.7 303.0,369.8 299.7,363.6 303.8,359.3 310.1,361.3 308.1,357.2 312.6,355.7 312.9,354.2 310.7,353.6 311.4,351.5 312.6,350.6 313.1,353.4Z M292.3,296.6 297.8,294.1 302.2,294.1 303.7,290.1 304.5,295.5 309.7,299.4 313.4,297.8 322.9,300.7 324.0,298.7 327.9,297.9 332.2,294.2 337.3,296.9 338.9,295.8 340.2,296.3 340.1,299.0 336.5,301.2 338.3,304.1 346.5,307.2 349.0,311.4 353.1,312.3 354.9,315.0 352.9,319.4 351.5,320.3 349.6,319.1 346.9,324.2 339.6,327.4 338.5,331.0 330.1,332.8 328.8,337.1 323.5,337.9 327.0,342.6 324.1,344.2 316.8,342.8 315.7,338.7 313.8,340.4 310.2,339.1 308.1,333.2 306.6,335.5 311.9,346.2 307.5,347.6 304.3,342.1 303.2,343.5 300.9,342.6 299.0,345.8 293.0,347.9 293.6,349.1 297.7,347.6 297.9,346.0 300.5,346.5 299.7,348.6 302.0,351.0 299.1,353.5 297.3,352.9 295.9,361.9 296.8,363.5 298.2,360.0 299.5,362.6 298.3,366.3 296.1,367.5 297.5,368.1 297.0,372.4 294.9,374.0 292.9,369.2 289.9,368.0 291.4,366.9 292.6,368.2 294.0,364.8 286.9,361.2 291.1,360.6 289.5,357.4 287.0,358.2 285.8,361.0 284.5,360.3 284.8,358.4 282.7,357.5 279.4,358.1 279.8,362.0 273.9,361.0 269.0,358.8 267.1,356.3 268.7,354.3 268.6,350.8 266.8,349.3 265.5,350.1 266.0,353.0 263.6,354.3 262.0,353.4 261.1,354.5 259.6,351.1 257.8,356.1 249.1,357.8 247.6,354.8 249.2,350.8 247.8,347.7 242.4,342.9 242.4,340.5 237.0,335.2 236.1,328.4 233.7,324.2 236.9,322.0 236.2,319.0 240.0,314.3 240.4,311.5 238.0,310.2 239.3,308.0 234.5,300.8 237.5,296.0 236.9,293.8 239.9,287.6 239.9,283.1 244.2,279.6 246.1,275.4 253.2,273.3 256.6,268.9 256.4,270.9 258.7,271.0 259.9,274.3 263.8,274.2 265.8,276.8 270.1,275.7 274.1,277.4 274.4,280.4 276.1,280.7 279.8,286.4 279.8,289.9 277.0,290.9 277.0,292.7 282.3,293.9 282.9,292.5 284.2,293.7 287.5,292.6 291.1,293.8Z',
    '경상북도': 'M371.9,293.0 364.8,290.4 361.0,293.2 357.9,292.7 357.4,288.4 349.4,286.3 343.8,290.3 344.1,294.0 342.2,293.1 337.3,296.9 332.2,294.2 327.9,297.9 324.0,298.7 322.9,300.7 313.4,297.8 308.0,298.9 304.5,295.5 303.7,290.1 305.0,286.8 307.7,284.9 310.4,285.1 310.9,288.2 315.3,286.5 315.2,280.3 317.7,278.9 317.2,277.0 321.2,271.7 319.4,267.7 319.9,263.8 318.4,260.7 315.9,259.8 310.5,260.6 305.9,263.8 303.8,263.4 304.4,266.7 301.3,270.6 299.4,269.7 300.0,267.0 295.7,268.3 293.7,274.8 300.1,276.9 299.5,278.6 295.9,278.5 293.4,282.7 296.8,286.2 296.9,288.2 290.8,288.2 294.6,293.8 293.3,296.5 291.1,293.8 287.5,292.6 284.2,293.7 282.9,292.5 282.3,293.9 277.0,292.7 277.0,290.9 279.8,289.9 279.8,286.4 276.1,280.7 274.4,280.4 274.1,277.4 270.1,275.7 265.8,276.8 263.8,274.2 259.9,274.3 258.7,271.0 256.4,270.9 256.2,267.7 258.2,266.5 255.8,259.1 262.1,254.9 262.5,250.4 264.6,247.2 263.9,242.9 268.8,242.8 267.1,239.2 268.4,237.8 265.7,236.3 262.5,238.3 256.9,234.5 256.0,236.1 253.9,236.0 253.2,232.9 256.9,228.6 255.6,221.3 258.0,214.9 254.7,209.3 250.0,207.2 253.8,205.3 255.6,201.4 256.8,203.8 259.9,204.8 259.9,200.5 256.6,198.1 259.9,197.9 262.1,194.0 263.9,195.7 266.6,195.0 270.2,196.7 267.3,193.0 269.2,186.8 272.8,187.7 275.2,185.1 281.0,186.9 280.7,183.8 282.1,183.9 282.8,181.6 288.6,186.8 292.0,188.2 295.9,187.2 298.0,183.8 296.2,181.2 297.5,176.6 305.1,170.7 308.0,166.0 311.4,166.4 313.0,164.0 320.4,167.4 320.4,164.7 322.8,162.0 325.9,162.9 327.4,165.2 331.0,165.9 332.9,161.6 343.4,163.8 345.7,160.8 353.0,166.3 355.8,165.9 355.3,163.3 358.7,159.3 365.5,156.6 366.7,160.8 370.2,164.1 368.9,167.8 369.3,180.2 374.0,191.1 373.8,197.5 369.1,204.4 371.6,215.3 370.9,222.1 366.7,230.8 366.3,234.8 366.5,243.9 368.0,248.9 371.2,252.0 366.4,256.6 372.0,261.9 379.0,253.4 380.7,254.2 381.7,259.3 376.9,267.8 377.6,273.6Z M479.2,119.9 479.8,126.0 476.1,128.0 471.5,125.9 470.8,123.2Z',
    '전라남도': 'M157.9,427.1 160.5,428.0 160.0,430.3 156.1,432.5 154.6,431.0 155.4,428.0Z M166.2,425.7 167.7,426.6 166.3,433.4 163.7,430.2 165.2,428.2 164.1,427.1Z M183.2,423.8 185.6,427.6 184.9,429.4 182.6,429.7 179.9,427.6Z M159.3,422.1 162.8,423.8 162.9,427.0 160.7,427.8 157.8,426.3Z M120.4,414.4 123.3,415.4 124.4,418.2 119.5,417.6 118.9,415.9Z M179.3,411.3 183.6,413.2 182.6,415.2 179.7,416.3 178.7,414.0 174.9,413.6 175.5,411.8 176.6,413.1Z M193.7,409.2 197.9,410.8 198.3,413.0 194.8,413.5 191.6,410.8 191.9,409.2Z M167.9,406.8 171.4,409.2 172.6,414.2 174.2,415.0 173.4,416.8 168.6,416.8 165.3,413.1 164.5,408.7Z M187.1,405.9 185.1,411.1 181.1,409.5 182.7,406.7 186.1,407.9Z M179.0,403.2 181.3,407.9 175.8,408.8 174.4,411.2 173.7,406.5 175.5,404.0Z M225.3,400.5 228.5,400.8 230.8,402.6 230.6,404.4 227.5,405.9 227.4,404.0 224.7,402.0Z M207.6,398.5 208.5,400.2 206.9,404.1 200.4,404.2 198.4,401.0 200.4,398.9 201.2,400.3Z M225.0,393.7 226.5,394.6 225.2,397.0 228.2,398.4 224.5,399.9 225.0,397.7 223.2,396.2Z M245.8,393.1 249.9,398.5 248.1,399.1 244.7,396.5 243.8,394.4Z M135.9,389.8 139.8,391.4 140.1,393.1 142.3,393.7 145.6,397.5 144.4,403.1 140.6,406.5 137.0,407.3 136.8,409.0 130.2,411.3 127.3,410.7 124.0,405.3 130.5,397.7 136.2,394.6Z M122.4,385.6 125.6,389.8 125.0,392.9 121.0,395.2 120.8,391.9 123.3,390.8 120.9,388.0Z M121.0,383.4 120.2,387.4 122.2,390.3 118.8,392.1 118.1,385.9Z M128.3,382.0 131.0,383.1 131.5,385.9 129.3,387.3 126.8,387.0 125.4,384.5Z M76.3,379.6 78.0,380.3 76.5,383.1 74.2,386.7 72.6,386.2 73.0,381.8 74.1,379.8Z M246.4,376.6 249.5,379.5 248.4,381.4 250.6,389.7 249.1,390.1 243.5,386.7 247.1,380.6Z M115.1,376.9 118.5,378.7 118.0,381.1 114.9,383.7 111.2,381.7 111.1,378.7Z M123.4,372.5 129.4,374.4 131.9,377.9 126.2,381.3 122.4,378.1Z M117.2,370.1 117.3,374.2 113.1,374.9 113.1,377.7 109.6,377.3 109.2,373.7Z M130.0,370.3 130.3,374.0 124.7,372.6 124.8,371.2 128.9,368.4Z M125.9,363.0 128.5,366.4 124.8,370.8 121.7,366.0 125.0,365.9Z M139.3,359.4 142.7,361.9 141.4,362.3 141.3,365.0 143.7,364.7 144.8,366.2 143.8,369.2 141.9,368.9 142.1,366.1 134.2,366.0 138.2,364.4 139.7,362.0 138.1,360.5Z M122.0,358.2 125.1,361.3 123.7,364.8 121.1,365.7 117.2,364.6 118.4,360.2 121.7,359.6Z M245.5,357.1 245.6,358.5 249.0,360.0 249.0,362.7 247.1,360.9 243.1,360.3Z M133.2,353.6 134.4,354.2 131.8,360.1 131.3,357.2Z M127.3,349.8 130.1,351.0 131.2,353.6 129.0,358.0 126.5,356.8 127.2,352.2 124.6,352.2Z M129.3,339.2 126.8,341.7 126.1,346.7 120.9,346.8 121.0,343.0 126.1,339.3Z M233.7,324.2 236.1,328.4 237.0,335.2 242.4,340.5 242.4,342.9 247.8,347.7 249.2,350.8 247.2,355.4 238.4,362.7 236.7,360.0 234.7,359.7 236.5,362.1 234.6,363.7 238.6,367.8 242.7,365.1 248.3,365.1 246.5,376.4 243.1,377.8 239.7,374.6 237.2,379.5 238.4,384.6 233.2,384.8 231.8,380.7 234.7,374.4 232.2,369.9 229.8,369.7 230.9,367.7 228.2,363.8 226.0,366.5 220.7,368.3 222.1,369.5 220.3,370.9 220.5,374.5 218.7,375.9 220.0,378.6 224.5,380.1 224.3,382.3 226.4,382.2 228.5,389.5 227.0,390.8 220.2,390.5 223.1,393.1 220.7,397.5 215.5,400.3 216.1,402.9 214.9,403.3 210.9,399.5 212.0,398.1 210.1,396.2 205.5,395.0 201.2,395.8 199.4,393.6 203.8,389.2 203.9,386.3 205.9,384.4 206.5,386.2 207.9,384.8 209.6,378.7 211.7,377.9 211.8,382.1 214.4,382.8 215.8,378.9 215.0,374.9 212.7,376.9 210.4,376.8 208.7,373.5 204.5,380.4 200.6,379.5 190.7,387.5 191.8,388.3 189.9,391.5 190.3,394.3 188.1,395.1 189.4,399.1 186.5,402.7 182.1,401.9 182.8,404.4 175.7,401.0 175.9,391.5 174.3,388.5 173.3,398.5 171.1,402.9 163.0,406.8 161.9,413.9 155.6,416.3 155.7,410.6 152.9,410.8 153.6,406.7 155.5,405.7 151.2,402.5 151.3,395.0 149.1,392.9 147.0,393.9 145.4,392.2 140.6,391.8 140.0,389.7 138.0,389.1 138.4,386.1 136.2,382.9 139.5,374.0 142.1,376.2 142.6,382.0 145.2,387.1 149.4,389.7 142.8,380.9 146.1,376.8 144.4,376.2 145.4,373.6 150.5,372.1 150.0,370.6 147.0,372.1 144.1,371.3 147.4,365.8 146.1,362.3 147.2,360.4 146.5,355.8 145.3,355.0 144.4,358.9 142.7,360.1 139.1,355.5 140.0,353.6 142.0,355.0 143.9,353.5 142.8,352.1 146.1,350.0 145.5,348.0 143.3,348.8 141.6,344.3 139.6,348.0 136.6,347.5 137.6,348.9 136.3,351.2 134.1,350.2 133.8,347.1 129.3,346.2 129.7,342.9 131.5,342.0 134.6,343.3 136.4,339.4 141.4,340.1 142.8,338.6 142.1,344.0 144.5,345.8 146.7,345.3 146.8,349.3 149.9,347.2 149.9,344.6 151.3,344.0 148.3,342.5 142.5,334.8 140.0,336.1 139.3,331.6 141.3,329.3 141.2,326.1 145.3,324.4 148.5,313.3 152.7,313.6 152.9,317.2 155.8,320.4 156.6,324.3 161.0,324.5 160.2,322.8 161.9,321.7 165.0,323.2 166.6,320.3 169.0,320.4 171.3,318.0 172.6,311.3 178.3,308.0 184.1,312.1 186.2,316.3 189.5,315.5 189.0,313.4 193.7,309.9 194.7,313.0 193.4,316.8 196.3,319.0 194.6,323.3 199.7,325.0 203.6,322.0 207.0,323.5 207.6,321.6 210.4,323.9 213.7,324.7 217.4,323.0 219.5,324.7 223.0,319.5 225.9,318.9Z M184.3,328.7 176.8,332.4 173.1,331.0 173.7,329.1 171.7,329.4 170.3,333.0 168.1,332.7 166.1,334.8 166.9,336.9 165.6,337.3 165.4,341.3 172.0,342.6 174.8,347.5 177.8,347.5 180.5,345.2 185.4,344.1 187.6,345.7 190.2,343.7 192.7,337.1 191.3,335.2 189.3,335.3 186.1,329.4Z M148.6,376.1 146.8,376.1 146.0,377.9 150.8,379.1 152.2,383.4 152.7,381.5 157.4,383.8 156.4,379.0 154.2,376.5Z',
    '전라북도': 'M139.8,295.6 139.9,297.9 136.8,300.2 135.7,298.8Z M238.2,254.9 239.8,257.6 241.7,255.5 243.2,258.1 249.3,259.9 254.1,257.6 258.2,266.5 253.2,273.3 246.1,275.4 244.2,279.6 239.9,283.1 239.9,287.6 236.9,293.8 237.5,296.0 234.5,300.8 239.3,308.0 238.0,310.2 240.4,311.5 240.0,314.3 236.2,319.0 236.9,322.0 234.8,323.9 225.9,318.9 223.0,319.5 219.5,324.7 217.4,323.0 213.7,324.7 210.4,323.9 207.6,321.6 207.0,323.5 203.6,322.0 199.7,325.0 194.6,323.3 196.3,319.0 193.4,316.8 194.7,313.0 193.7,309.9 189.0,313.4 189.5,315.5 186.2,316.3 184.1,312.1 178.3,308.0 172.6,311.3 171.3,318.0 169.0,320.4 166.6,320.3 165.0,323.2 161.9,321.7 160.2,322.8 161.0,324.5 156.6,324.3 155.8,320.4 152.9,317.2 153.5,314.8 149.0,312.4 153.1,305.0 161.9,302.9 162.9,300.4 166.4,301.7 166.9,299.4 164.3,298.2 153.7,298.9 151.7,294.5 161.8,286.7 163.6,284.1 163.3,280.4 169.0,279.4 174.2,281.4 174.7,279.3 168.4,274.7 175.5,273.5 176.5,270.8 162.8,271.5 162.8,266.4 156.4,266.6 155.8,263.8 170.9,261.6 172.6,259.0 181.1,255.6 183.2,248.3 188.0,246.9 194.8,248.2 195.7,252.6 201.0,254.8 201.3,253.2 209.3,252.5 209.7,250.9 216.1,249.3 218.8,258.0 220.7,260.4 222.6,258.7 224.8,262.6 227.1,263.2 230.5,261.9 230.8,258.1 236.7,260.5Z',
    '충청남도': 'M144.0,205.3 146.8,208.1 146.7,213.8 149.5,223.0 148.3,224.2 144.7,223.8 141.5,218.5 140.3,207.8Z M184.4,178.7 190.8,175.9 196.6,175.6 199.5,172.5 201.8,172.6 211.1,177.9 213.9,180.4 213.7,182.5 216.0,183.2 215.7,185.4 220.8,188.7 221.5,192.1 216.0,192.5 216.3,194.4 212.2,198.2 203.2,194.3 201.0,196.7 203.3,199.3 202.6,205.9 205.4,208.2 203.8,214.5 206.0,220.9 210.2,223.9 212.0,223.4 209.6,235.3 216.3,243.9 218.7,236.3 221.3,241.7 223.8,243.5 225.6,240.8 230.3,238.5 235.2,241.3 234.7,249.0 238.2,254.9 236.7,260.5 230.8,258.1 230.5,261.9 224.8,262.6 222.6,258.7 220.7,260.4 218.8,258.0 216.1,249.3 209.7,250.9 209.3,252.5 201.3,253.2 201.0,254.8 195.7,252.6 194.8,248.2 188.0,246.9 183.2,248.3 181.1,255.6 172.6,259.0 171.6,261.1 166.1,260.2 166.6,258.3 164.0,256.1 164.1,252.7 159.9,248.5 158.7,249.3 155.2,247.3 157.4,243.2 156.5,239.3 157.7,237.1 154.5,231.5 158.1,229.4 152.8,226.2 154.1,222.2 153.1,214.1 150.4,207.8 152.5,205.9 151.1,204.1 151.4,200.6 150.0,200.3 148.7,206.4 144.3,204.0 144.0,200.2 142.5,200.2 143.6,204.0 139.0,207.9 138.4,200.7 136.8,199.7 137.4,195.0 132.0,199.7 127.0,200.2 128.2,197.0 130.0,195.7 132.7,196.8 133.7,195.3 129.6,192.1 127.4,195.7 124.9,190.7 127.9,189.2 129.1,185.8 128.1,184.6 131.7,183.7 132.8,179.1 135.7,178.1 133.7,180.9 135.3,182.4 137.3,180.6 139.0,176.4 138.4,173.2 140.1,172.4 139.7,177.1 141.0,179.8 139.1,184.3 140.8,184.7 138.1,186.6 142.3,186.6 141.3,183.1 144.2,183.6 144.2,181.2 147.6,178.4 145.5,175.1 142.0,173.7 141.4,170.6 148.8,168.6 152.7,172.8 153.3,171.6 150.9,167.7 154.2,164.0 164.6,170.2 169.4,170.0 175.0,172.1 178.7,182.6 184.7,180.0Z',
    '충청북도': 'M313.0,164.0 311.4,166.4 308.0,166.0 305.1,170.7 297.5,176.6 296.2,181.2 298.0,183.8 295.9,187.2 292.0,188.2 288.6,186.8 282.8,181.6 282.1,183.9 280.7,183.8 281.0,186.9 275.2,185.1 272.8,187.7 269.2,186.8 267.3,193.0 270.2,196.7 266.6,195.0 263.9,195.7 262.1,194.0 259.9,197.9 256.6,198.1 259.9,200.5 259.9,204.8 256.8,203.8 255.6,201.4 253.8,205.3 250.0,207.2 254.7,209.3 258.0,214.9 255.6,221.3 256.9,228.6 253.2,232.9 253.9,236.0 256.0,236.1 256.9,234.5 262.5,238.3 265.7,236.3 268.4,237.8 267.1,239.2 268.8,242.8 263.9,242.9 264.6,247.2 262.5,250.4 262.1,254.9 255.8,259.1 254.1,257.6 249.3,259.9 243.2,258.1 241.7,255.5 239.8,257.6 234.7,249.0 235.2,241.3 230.3,238.5 227.5,239.4 227.0,237.5 229.9,225.9 232.1,224.8 231.2,222.8 228.2,223.9 227.2,221.7 228.2,220.2 220.9,219.6 220.8,211.8 213.9,208.0 211.7,203.3 213.8,199.0 212.2,198.2 216.3,194.4 216.0,192.5 221.5,192.1 220.8,188.7 213.7,182.5 212.5,179.7 214.0,176.4 220.8,172.9 220.2,170.2 224.9,168.1 224.9,166.0 229.2,164.7 233.0,165.7 232.9,164.2 237.7,161.2 238.2,157.1 241.8,157.7 246.3,150.2 246.8,153.9 249.4,156.8 255.5,155.0 257.7,156.1 260.3,152.8 259.1,149.4 263.8,146.4 266.3,147.7 267.8,152.8 274.2,149.8 277.7,150.0 279.7,147.3 284.8,151.0 288.2,149.6 289.5,150.3 288.9,152.0 285.3,154.3 285.1,156.6 286.5,157.4 289.8,155.6 294.5,156.6 294.2,158.3 296.2,159.7 300.8,159.0 304.6,161.8Z',
    '강원도': 'M365.5,156.6 358.7,159.3 355.3,163.3 355.8,165.9 353.0,166.3 345.7,160.8 343.4,163.8 332.9,161.6 331.0,165.9 327.4,165.2 325.9,162.9 322.8,162.0 320.4,164.7 320.4,167.4 304.6,161.8 302.7,159.6 296.2,159.7 294.2,158.3 294.5,156.6 289.8,155.6 286.5,157.4 284.4,155.4 289.5,150.3 284.8,151.0 279.7,147.3 277.7,150.0 274.2,149.8 267.8,152.8 266.3,147.7 263.8,146.4 259.1,149.4 260.3,152.8 257.7,156.1 255.5,155.0 249.4,156.8 246.0,150.8 247.8,141.9 247.2,136.5 250.5,130.9 248.2,123.8 253.8,119.5 249.6,116.6 243.4,116.5 235.6,110.6 232.4,112.7 230.8,111.4 232.6,104.2 228.6,103.4 231.3,100.7 229.6,97.8 229.9,94.9 230.4,93.2 235.5,90.2 236.4,84.3 231.3,81.7 231.0,78.8 224.9,77.3 222.9,68.3 214.8,70.1 214.1,68.2 212.0,68.2 212.5,62.7 211.1,62.2 207.6,65.4 205.2,64.2 203.1,57.6 199.3,56.7 199.2,52.2 202.9,48.3 204.6,49.9 209.1,47.9 214.1,49.9 219.8,47.8 228.7,51.1 234.5,47.8 238.2,48.8 248.5,46.6 250.3,49.2 256.4,47.5 269.6,50.2 280.8,44.0 285.7,39.1 287.8,24.8 290.8,22.9 299.4,37.7 298.7,39.6 305.6,50.2 309.9,65.0 329.8,94.3 342.8,108.4 341.9,111.3 347.3,117.4 347.7,122.5 365.0,148.5 363.8,152.3Z',
    '경기도': 'M162.2,141.8 159.5,144.5 162.3,146.0 165.1,150.8 160.6,149.9 157.6,151.2 158.9,146.6 157.9,144.5Z M246.3,150.2 241.8,157.7 238.2,157.1 237.7,161.2 232.9,164.2 233.0,165.7 229.2,164.7 224.9,166.0 224.9,168.1 220.2,170.2 220.8,172.9 214.0,176.4 212.5,179.7 206.0,174.4 199.5,172.5 196.6,175.6 190.8,175.9 184.4,178.7 184.1,176.7 181.1,176.1 175.6,167.3 172.8,167.3 173.4,159.9 176.7,156.2 175.7,154.0 172.5,154.9 168.2,159.4 166.1,155.2 167.4,149.6 166.4,148.4 168.0,146.0 175.6,147.7 175.7,145.6 178.3,143.7 170.9,142.4 168.2,138.2 174.8,128.9 172.2,125.6 174.0,119.5 178.0,120.7 178.0,126.6 181.4,125.0 184.0,130.4 185.7,129.1 188.4,129.8 191.4,127.4 193.9,128.4 195.0,130.9 202.0,126.5 203.1,124.4 201.5,123.6 204.6,118.8 204.0,117.1 198.6,118.9 199.9,114.9 197.2,106.5 194.9,107.3 192.3,106.1 189.7,110.3 190.0,111.9 187.3,109.9 184.7,111.2 183.9,115.7 180.2,117.5 176.8,114.9 175.9,117.0 170.9,116.0 165.9,111.8 163.7,114.7 159.6,116.4 156.4,110.5 155.4,100.1 162.4,101.3 166.2,97.9 167.1,94.2 166.1,93.5 168.4,90.9 166.9,89.1 167.0,82.9 170.1,84.3 172.3,83.2 172.0,81.3 178.6,79.4 178.8,75.7 181.8,77.1 183.3,74.1 183.3,72.0 180.1,70.2 178.4,71.7 176.1,71.3 172.6,67.2 178.3,60.7 181.8,58.5 183.4,60.2 187.7,59.6 188.6,60.8 190.0,59.5 189.3,57.5 199.2,52.2 199.3,56.7 203.1,57.6 205.2,64.2 207.6,65.4 211.1,62.2 212.5,62.7 212.0,68.2 214.1,68.2 214.8,70.1 222.9,68.3 224.9,77.3 231.0,78.8 231.3,81.7 235.6,82.9 236.7,87.3 235.5,90.2 230.4,93.2 229.9,94.9 229.6,97.8 231.3,100.7 228.6,103.4 232.6,104.2 230.8,111.4 232.4,112.7 235.6,110.6 243.4,116.5 249.6,116.6 253.8,119.5 248.2,123.8 250.5,130.9 247.2,136.5 247.8,141.9Z',
    '세종특별자치시': 'M212.2,198.2 213.8,199.0 211.7,203.3 213.9,208.0 220.8,211.8 221.2,216.0 217.6,216.9 215.3,222.7 210.2,223.9 206.0,220.9 203.8,214.5 205.4,208.2 202.6,205.9 203.3,199.3 201.0,196.7 203.2,194.3Z',
    '울산광역시': 'M371.9,293.0 371.2,294.8 373.0,298.9 371.1,308.1 367.0,309.0 364.5,311.5 365.6,312.1 364.2,318.0 365.1,319.9 361.1,322.3 359.3,321.2 358.2,317.1 353.6,317.0 354.9,315.0 353.1,312.3 350.5,312.7 346.5,307.2 338.3,304.1 336.5,301.2 340.1,299.0 340.2,296.3 338.9,295.8 342.2,293.1 344.1,294.0 343.8,290.3 345.2,288.3 349.4,286.3 357.4,288.4 357.9,292.7 361.0,293.2 364.8,290.4Z',
    '대전광역시': 'M227.5,239.4 223.8,243.5 221.3,241.7 218.7,236.3 216.3,243.9 209.6,235.3 212.0,223.4 215.3,222.7 219.3,215.6 221.0,217.1 220.9,219.6 228.2,220.2 227.2,221.7 228.2,223.9 231.2,222.8 232.1,224.8 229.9,225.9 228.1,230.8Z',
    '광주광역시': 'M184.3,328.7 186.1,329.4 189.3,335.3 191.3,335.2 192.7,337.1 190.2,343.7 187.6,345.7 185.4,344.1 180.5,345.2 177.8,347.5 174.8,347.5 172.0,342.6 165.4,341.3 165.6,337.3 166.9,336.9 166.1,334.8 168.1,332.7 170.3,333.0 171.7,329.4 173.7,329.1 173.1,331.0 176.8,332.4Z',
    '인천광역시': 'M125.3,145.1 129.2,148.5 127.9,150.4 126.1,150.9 124.1,149.0Z M152.1,143.8 154.4,146.4 151.2,149.4 149.2,148.6 149.7,145.1Z M160.1,124.3 160.6,125.3 154.8,127.5 150.0,131.6 143.6,127.4 149.3,124.0 153.0,124.0 154.2,121.5Z M175.9,117.0 172.4,123.1 172.2,125.6 174.8,128.9 174.1,131.0 166.2,138.7 162.9,138.7 161.1,127.7 162.1,119.5 159.6,116.4 163.7,114.7 165.9,111.8 170.9,116.0Z M141.6,101.6 141.0,104.7 144.8,106.6 145.2,109.1 141.4,111.5 140.8,107.8 137.3,105.4 138.7,102.2Z M137.0,95.6 142.1,97.1 140.8,99.4 134.1,101.3 132.7,99.9 133.9,96.6Z M156.2,102.7 157.8,114.8 155.5,117.2 145.3,114.4 144.8,112.3 147.3,110.7 145.9,107.1 142.7,104.3 143.1,97.8 146.4,94.7 149.6,94.2 154.9,98.6Z M20.5,80.5 23.7,80.8 23.8,83.0 21.2,86.5 16.9,85.8 15.2,80.9Z',
    '대구광역시': 'M303.7,290.1 302.2,294.1 297.8,294.1 292.3,296.6 294.6,293.8 290.8,288.2 296.9,288.2 296.8,286.2 293.4,282.7 295.9,278.5 299.5,278.6 300.1,276.9 293.7,274.8 295.7,268.3 300.0,267.0 299.4,269.7 301.3,270.6 304.4,266.7 303.8,263.4 308.4,263.1 310.5,260.6 318.4,260.7 321.2,271.7 317.2,277.0 317.7,278.9 315.2,280.3 315.9,285.6 310.9,288.2 310.4,285.1 307.7,284.9 305.0,286.8Z',
    '부산광역시': 'M361.1,322.3 358.2,323.2 355.3,335.3 353.0,337.6 348.7,338.3 347.7,343.2 342.4,341.1 341.7,342.5 345.8,346.9 344.8,347.7 341.2,344.6 336.2,349.3 335.0,345.2 326.5,345.0 327.6,349.3 326.6,351.2 324.3,350.4 323.7,347.4 325.4,346.8 325.6,343.3 327.0,342.6 323.5,337.9 328.8,337.1 330.1,332.8 338.5,331.0 339.6,327.4 346.9,324.2 349.6,319.1 351.5,320.3 353.6,317.0 358.2,317.1 359.3,321.2Z',
    '서울특별시': 'M174.0,119.5 176.8,114.9 180.2,117.5 182.0,117.1 183.9,115.7 184.7,111.2 187.3,109.9 189.3,112.4 192.3,106.1 198.2,107.2 198.0,110.7 199.9,114.9 198.6,118.9 204.0,117.1 204.6,118.8 201.5,123.6 203.1,124.4 202.0,126.5 195.0,130.9 193.9,128.4 191.4,127.4 188.4,129.8 185.7,129.1 184.0,130.4 181.4,125.0 178.0,126.6 178.0,120.7Z'
  };
  var KR_PROVINCE_LABELS = [
    { name: '강원도', x: 286.7, y: 103.4 },
    { name: '충청북도', x: 252.5, y: 193.8 },
    { name: '전라북도', x: 202.2, y: 287.1 },
    { name: '전라남도', x: 187.9, y: 357.7 },
    { name: '경상북도', x: 319.6, y: 229.8 },
    { name: '경상남도', x: 283.9, y: 319.0 },
    { name: '제주', x: 158.2, y: 499.6 }
  ];
  var auctionRegion = 'all';
  var selectedAuctionId = null;

  function auctionInfo() { return (DATA.site && DATA.site.auctions) || {}; }
  function auctionList() {
    var list = (DATA.auctions || []).slice();
    list.sort(function (a, b) {
      var da = a.saleDate ? Date.parse(a.saleDate + 'T00:00:00+09:00') : Infinity;
      var db = b.saleDate ? Date.parse(b.saleDate + 'T00:00:00+09:00') : Infinity;
      return da === db ? 0 : (da < db ? -1 : 1);
    });
    return list;
  }
  function auctionById(id) {
    var list = DATA.auctions || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) { return list[i]; }
    }
    return null;
  }
  function fmtWon(won) {
    var n = Math.round(Number(won) || 0);
    var eok = Math.floor(n / 100000000);
    var man = Math.floor((n % 100000000) / 10000);
    if (eok > 0 && man > 0) { return eok.toLocaleString('ko-KR') + '억 ' + man.toLocaleString('ko-KR') + '만원'; }
    if (eok > 0) { return eok.toLocaleString('ko-KR') + '억원'; }
    return man.toLocaleString('ko-KR') + '만원';
  }
  function fmtSaleDate(iso) {
    if (!iso) { return '확인 필요'; }
    var d = new Date(iso + 'T00:00:00+09:00');
    var wd = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()] || '';
    return iso.replace(/-/g, '.') + (wd ? ' (' + wd + ')' : '');
  }
  function projectAuction(lat, lng) {
    var p = KR_MAP_PROJ;
    return {
      x: p.ox + (Number(lng) - p.lon0) * p.k * p.scale,
      y: p.oy + (p.lat1 - Number(lat)) * p.scale
    };
  }
  function svgTextWidth(s, fs) {
    var w = 0;
    String(s || '').split('').forEach(function (ch) {
      w += ch.charCodeAt(0) > 0x2000 ? fs : fs * 0.58;
    });
    return w;
  }
  function auctionRegions() {
    var seen = {}, out = [];
    auctionList().forEach(function (a) {
      if (!seen[a.sigungu]) { seen[a.sigungu] = { sigungu: a.sigungu, sido: a.sido, count: 0, auction: a }; out.push(seen[a.sigungu]); }
      seen[a.sigungu].count++;
    });
    return out;
  }
  function auctionStatusClass(t) {
    if (t === 'new') { return 'is-new'; }
    if (t === 'reauction') { return 'is-reauction'; }
    if (t === 'postponed') { return 'is-postponed'; }
    return 'is-failed';
  }
  function auctionFactHTML(dt, ddHtml) {
    return '<div class="auc-fact"><dt>' + esc(dt) + '</dt><dd>' + ddHtml + '</dd></div>';
  }
  function auctionFactsHTML(a) {
    var ratioTxt = a.ratio ? ' <span class="auc-ratio">(감정가의 ' + esc(a.ratio) + '%)</span>' : '';
    var failedTxt = a.failedCount > 0 ? esc(a.failedCount) + '회' : '없음 (신건)';
    var saleTxt = a.saleDate ? fmtSaleDate(a.saleDate) : (a.dateLabel || '확인 필요');
    return '<dl class="auc-facts">' +
      auctionFactHTML('관할 법원', esc(a.court)) +
      auctionFactHTML('사건번호', esc(a.caseNo)) +
      auctionFactHTML('시설·면적', esc(a.scale)) +
      auctionFactHTML('감정가', esc(fmtWon(a.appraisal))) +
      auctionFactHTML('최저매각가', '<b class="auc-min">' + esc(fmtWon(a.minPrice)) + '</b>' + ratioTxt) +
      auctionFactHTML('유찰 횟수', failedTxt) +
      auctionFactHTML('매각기일', '<b>' + esc(saleTxt) + '</b>') +
      auctionFactHTML('상태', esc(a.status || '')) +
    '</dl>';
  }
  function auctionSourceLinkHTML(a) {
    var meta = auctionInfo();
    return '<a class="auc-link" href="' + esc(meta.sourceUrl || 'https://www.courtauction.go.kr/') + '" target="_blank" rel="noopener noreferrer">' +
      esc(meta.sourceName || '대법원 법원경매정보') + '에서 ‘' + esc(a.caseNo) + '’ 검색 ↗</a>';
  }
  /* 리포트 상태: ready(정상·판매) / updating(변동 확인 → 수정 중·판매 일시정지) / closed(낙찰·취하 종료)
     · teaserUrl(무료 1장 티저 PDF)만 사이트에 배포. 유료 정식 리포트 PDF는 공개 저장소에 두지 않고
       외부 판매 페이지(reportUrl, 래피드)로 연결. reportUrl이 없으면 기존처럼 메일 문의 버튼.
     · changeLog: [{ date, summary }] → 카드 하단에 접이식 ‘변경 내역’ 노출 */
  function auctionReportHTML(a) {
    if (!a || !a.teaserUrl) { return ''; }
    var status = a.reportStatus || 'ready';
    var notice = a.reportNotice || '';
    var stateCls = status === 'updating' ? 'is-updating' : (status === 'closed' ? 'is-closed' : 'is-ready');
    var stateTxt;
    var teaserLabel = '무료 1장 요약 PDF';
    var inquiry;
    if (status === 'updating') {
      stateTxt = notice || '변동 사항 확인으로 수정 중 · 일시 판매 정지';
      teaserLabel = '무료 1장 요약 PDF (수정 전)';
      inquiry = '<span class="auc-btn auc-btn-report is-disabled" aria-disabled="true">심층 리포트 문의 (일시 정지)</span>';
    } else if (status === 'closed') {
      stateTxt = notice || '낙찰·취하로 종료된 물건입니다'; 
      teaserLabel = '무료 1장 요약 PDF (종료 시점)';
      inquiry = '<span class="auc-btn auc-btn-report is-disabled" aria-disabled="true">심층 리포트 판매 종료</span>';
    } else if (a.reportUrl) {
      var priceTxt = a.reportPrice ? ' (' + String(a.reportPrice).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '원)' : '';
      stateTxt = notice || ('정식 심층 리포트 판매 중' + priceTxt);
      inquiry = '<a class="auc-btn auc-btn-buy" href="' + esc(a.reportUrl) + '" target="_blank" rel="noopener noreferrer">정식 리포트 구매' + esc(priceTxt) + ' ↗</a>';
    } else {
      stateTxt = notice || '심층 리포트 초안 준비 · 문의 contact@dongalab.kr';
      inquiry = '<a class="auc-btn auc-btn-report" href="mailto:contact@dongalab.kr?subject=' + encodeURIComponent('[돈가랩] ' + a.caseNo + ' 심층 리포트 문의') + '">심층 리포트 문의</a>';
    }
    var changes = '';
    if (a.changeLog && a.changeLog.length) {
      var items = a.changeLog.map(function (c) {
        return '<li><span class="d">' + esc(c.date || '') + '</span> ' + esc(c.summary || '') + '</li>';
      }).join('');
      changes = '<details class="auc-changes"><summary>변경 내역 ' + a.changeLog.length + '건</summary><ul>' + items + '</ul></details>';
    }
    return '<div class="auc-report" data-report-status="' + esc(status) + '">' +
      '<div class="auc-report-top"><span class="auc-report-state ' + stateCls + '">' + esc(stateTxt) + '</span></div>' +
      '<div class="auc-report-actions">' +
        '<a class="auc-btn auc-btn-teaser' + (status === 'ready' ? '' : ' is-muted') + '" href="' + esc(a.teaserUrl) + '" target="_blank" rel="noopener noreferrer">' + teaserLabel + ' ↓</a>' +
        inquiry +
      '</div>' + changes +
    '</div>';
  }
  function auctionCardHTML(a) {
    var active = selectedAuctionId === a.id;
    return '<article class="auc-card' + (active ? ' is-active' : '') + '" data-auction-id="' + esc(a.id) + '">' +
      '<div class="auc-card-top">' +
        '<span class="auc-region">' + esc(a.sido + ' ' + a.sigungu) + '</span>' +
        '<span class="auc-status ' + auctionStatusClass(a.statusType) + '">' + esc(a.status) + '</span>' +
      '</div>' +
      '<h3 class="auc-card-title"><button type="button" class="auc-card-title-btn" data-auction-focus="' + esc(a.id) + '">' + esc(a.facility) + '</button></h3>' +
      auctionFactsHTML(a) +
      (a.note ? '<p class="auc-note">' + esc(a.note) + '</p>' : '') +
      auctionReportHTML(a) +
      '<div class="auc-card-foot">' +
        auctionSourceLinkHTML(a) +
        '<span class="auc-verified">' + esc((a.verifiedAt || '').replace(/-/g, '.')) + ' 확인</span>' +
      '</div>' +
    '</article>';
  }
  function auctionDotPositions(list) {
    var groups = {}, pos = {};
    list.forEach(function (a) { (groups[a.sigungu] = groups[a.sigungu] || []).push(a); });
    Object.keys(groups).forEach(function (sg) {
      var arr = groups[sg];
      arr.forEach(function (a, i) {
        var c = projectAuction(a.lat, a.lng);
        var dx = 0, dy = 0;
        if (arr.length > 1) {
          var ang = -Math.PI / 2 + i * (2 * Math.PI / arr.length);
          dx = Math.cos(ang) * 13;
          dy = Math.sin(ang) * 13;
        }
        pos[a.id] = { x: c.x + dx, y: c.y + dy, cx: c.x, cy: c.y, count: arr.length, index: i };
      });
    });
    return pos;
  }
  function renderAuctionDots() {
    var g = $('#auc-map-dots');
    if (!g) { return; }
    var list = auctionList();
    var pos = auctionDotPositions(list);
    var dots = list.map(function (a) {
      var p = pos[a.id];
      var active = selectedAuctionId === a.id;
      var dim = selectedAuctionId && !active;
      var cls = 'auc-dot' + (active ? ' is-active' : '') + (dim ? ' is-dim' : '');
      var r = 8 + (p.count > 1 ? 1.5 : 0);
      return '<g class="' + cls + '" data-auction-id="' + esc(a.id) + '" tabindex="0" role="button" aria-label="' +
        esc(a.sigungu + ' ' + a.caseNo + ' 공고 상세 보기') + '">' +
        '<circle class="auc-dot-hit" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="20"></circle>' +
        '<circle class="auc-dot-ring" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="' + (r + 4) + '"></circle>' +
        '<circle class="auc-dot-core" cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="' + r + '"></circle>' +
        (p.count > 1 && p.index === 0 ? '<text class="auc-dot-count" x="' + (p.cx + 12).toFixed(1) + '" y="' + (p.cy - 10).toFixed(1) + '">' + p.count + '</text>' : '') +
        (p.index === 0 ? '<text class="auc-dot-label" x="' + (p.cx + (a.mapDx || 10)).toFixed(1) + '" y="' + (p.cy + (a.mapDy || 4)).toFixed(1) + '" text-anchor="' + esc(a.mapAnchor || 'start') + '">' + esc(a.sigungu) + '</text>' : '') +
      '</g>';
    }).join('');
    var callout = '';
    var sel = selectedAuctionId ? auctionById(selectedAuctionId) : null;
    if (sel && pos[sel.id]) {
      var sp = pos[sel.id];
      var l1 = sel.caseNo;
      var l2 = '최저 ' + fmtWon(sel.minPrice) + (sel.ratio ? ' · ' + sel.ratio + '%' : '');
      var fs = 12.5;
      var tw = Math.max(svgTextWidth(l1, fs), svgTextWidth(l2, fs));
      var bw = Math.min(250, Math.max(96, tw + 22));
      var bh = 46;
      var bx = Math.min(500 - bw - 4, Math.max(4, sp.x - bw / 2));
      var by = sp.y - 18 - bh;
      if (by < 4) { by = sp.y + 18; }
      var tx = bx + bw / 2;
      callout = '<g class="auc-callout" pointer-events="none" aria-hidden="true">' +
        '<rect class="auc-callout-box" x="' + bx.toFixed(1) + '" y="' + by.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + bh + '" rx="7"></rect>' +
        '<text class="auc-callout-l1" x="' + tx.toFixed(1) + '" y="' + (by + 19).toFixed(1) + '" text-anchor="middle">' + esc(l1) + '</text>' +
        '<text class="auc-callout-l2" x="' + tx.toFixed(1) + '" y="' + (by + 36).toFixed(1) + '" text-anchor="middle">' + esc(l2) + '</text>' +
      '</g>';
    }
    g.innerHTML = dots + callout;
  }
  function renderAuctionDetail() {
    var el = $('#auction-detail');
    if (!el) { return; }
    var sel = selectedAuctionId ? auctionById(selectedAuctionId) : null;
    if (!sel) {
      var list = auctionList();
      var sidos = {};
      list.forEach(function (a) { sidos[a.sido] = (sidos[a.sido] || 0) + 1; });
      el.innerHTML = '<div class="auc-detail-empty">' +
        '<p class="auc-detail-empty-title">지도에서 시·군 마커를 누르면 공고 상세가 열립니다.</p>' +
        '<p class="auc-detail-empty-sub">아래 목록의 공고를 눌러도 같은 상세가 표시됩니다. 마커는 시·군 중심 위치 기준입니다.</p>' +
        '<p class="auc-sido-line">' + Object.keys(sidos).map(function (s) { return esc(s) + ' <b>' + sidos[s] + '</b>건'; }).join(' · ') + '</p>' +
        '</div>';
      return;
    }
    el.innerHTML = '<div class="auc-detail-card">' +
      '<div class="auc-card-top">' +
        '<span class="auc-region">' + esc(sel.sido + ' ' + sel.sigungu) + '</span>' +
        '<span class="auc-status ' + auctionStatusClass(sel.statusType) + '">' + esc(sel.status) + '</span>' +
      '</div>' +
      '<h3 class="auc-detail-title">' + esc(sel.facility) + '</h3>' +
      auctionFactsHTML(sel) +
      (sel.note ? '<p class="auc-note">' + esc(sel.note) + '</p>' : '') +
      auctionReportHTML(sel) +
      '<div class="auc-detail-foot">' +
        auctionSourceLinkHTML(sel) +
        '<button type="button" class="auc-clear" data-auction-clear="1">선택 해제</button>' +
      '</div>' +
    '</div>';
  }
  function applyAuctionListState() {
    $all('.auc-card').forEach(function (c) {
      c.classList.toggle('is-active', c.getAttribute('data-auction-id') === selectedAuctionId);
    });
    $all('.auc-chip').forEach(function (b) {
      var on = b.getAttribute('data-auction-region') === auctionRegion;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function renderAuctionList() {
    var wrap = $('#auction-list');
    if (!wrap) { return; }
    var all = auctionList();
    var list = auctionRegion === 'all' ? all : all.filter(function (a) { return a.sigungu === auctionRegion; });
    wrap.innerHTML = list.map(auctionCardHTML).join('');
    var cnt = $('#auction-count');
    if (cnt) { cnt.textContent = (auctionRegion === 'all' ? '전체 ' : auctionRegion + ' ') + list.length + '건'; }
    applyAuctionListState();
  }
  function setAuctionRegion(region) {
    var exists = region === 'all' || auctionRegions().some(function (r) { return r.sigungu === region; });
    if (!exists) { region = 'all'; }
    auctionRegion = region;
    if (selectedAuctionId) {
      var sel = auctionById(selectedAuctionId);
      if (sel && region !== 'all' && sel.sigungu !== region) {
        selectedAuctionId = null;
        renderAuctionDetail();
        renderAuctionDots();
      }
    }
    renderAuctionList();
    if (state.view === 'auctions' && window.history && window.history.replaceState) {
      window.history.replaceState(null, '', baseUrl() + '#auctions' + (region === 'all' ? '' : '?region=' + encodeURIComponent(region)));
    }
  }
  function selectAuction(id, opts) {
    opts = opts || {};
    var a = auctionById(id);
    if (!a) { return; }
    selectedAuctionId = id;
    var refilter = false;
    if (auctionRegion !== 'all' && auctionRegion !== a.sigungu) { auctionRegion = 'all'; refilter = true; }
    if (refilter) { renderAuctionList(); } else { applyAuctionListState(); }
    renderAuctionDots();
    renderAuctionDetail();
    if (opts.source === 'map') {
      var card = document.querySelector('.auc-card[data-auction-id="' + id + '"]');
      if (card) {
        try { card.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) { card.scrollIntoView(false); }
        card.classList.add('is-pulse');
        setTimeout(function () { card.classList.remove('is-pulse'); }, 1000);
      }
    } else if (opts.source === 'list') {
      var box = $('#auc-map-box');
      if (box) {
        try { box.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) { box.scrollIntoView(); }
      }
    }
  }
  function clearAuctionSelection() {
    selectedAuctionId = null;
    applyAuctionListState();
    renderAuctionDots();
    renderAuctionDetail();
  }
  function renderAuctions() {
    var root = $('#auctions-root');
    if (!root) { return; }
    var meta = auctionInfo();
    var list = auctionList();
    var title = meta.title || '시설·자산 동향';
    if (!list.length) {
      root.innerHTML = '<header class="auc-head">' +
          '<p class="auc-kicker">' + esc(meta.kicker || '') + '</p>' +
          '<h1 class="auc-title" id="auctions-title">' + esc(title) + '</h1>' +
          '<p class="auc-subtitle">' + esc(meta.subtitle || '') + '</p>' +
          (meta.updatedLabel ? '<p class="auc-updated">' + esc(meta.updatedLabel) + '</p>' : '') +
        '</header>' +
        '<div class="auc-disclaimer"><p>' + esc(meta.disclaimer || '') + '</p></div>' +
        '<p class="auc-empty">현재 게재된 공개 공고가 없습니다. 월요일 주간 정기 리포트 때 갱신합니다.</p>';
      return;
    }
    var regions = auctionRegions();
    var sidos = {};
    list.forEach(function (a) { sidos[a.sido] = (sidos[a.sido] || 0) + 1; });
    var sidoNames = Object.keys(sidos);
    var nextDate = null;
    list.forEach(function (a) { if (a.saleDate && (!nextDate || a.saleDate < nextDate)) { nextDate = a.saleDate; } });

    var provActive = {};
    list.forEach(function (a) { provActive[a.sido] = true; });
    var provHtml = Object.keys(KR_PROVINCE_PATHS).map(function (name) {
      return '<path class="auc-map-prov' + (provActive[name] ? ' is-active' : '') + '" d="' + KR_PROVINCE_PATHS[name] + '"><title>' + esc(name) + '</title></path>';
    }).join('');
    var labelHtml = KR_PROVINCE_LABELS.map(function (l) {
      return '<text class="auc-map-prov-label" x="' + l.x + '" y="' + l.y + '" text-anchor="middle">' + esc(l.name) + '</text>';
    }).join('');

    var chips = '<button type="button" class="auc-chip' + (auctionRegion === 'all' ? ' is-active' : '') + '" data-auction-region="all" aria-pressed="' + (auctionRegion === 'all' ? 'true' : 'false') + '">전체 <b>' + list.length + '</b></button>' +
      regions.map(function (r) {
        var on = auctionRegion === r.sigungu;
        return '<button type="button" class="auc-chip' + (on ? ' is-active' : '') + '" data-auction-region="' + esc(r.sigungu) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + esc(r.sigungu) + ' <b>' + r.count + '</b></button>';
      }).join('');
    var notesHtml = (meta.notes || []).map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('');

    root.innerHTML =
      '<header class="auc-head">' +
        '<p class="auc-kicker">' + esc(meta.kicker || '') + '</p>' +
        '<h1 class="auc-title" id="auctions-title">' + esc(title) + '</h1>' +
        '<p class="auc-subtitle">' + esc(meta.subtitle || '') + '</p>' +
        (meta.updatedLabel ? '<p class="auc-updated">' + esc(meta.updatedLabel) + '</p>' : '') +
      '</header>' +
      '<div class="auc-disclaimer"><p>' + esc(meta.disclaimer || '') + '</p></div>' +
      '<div class="auc-stats">' +
        '<div class="auc-stat"><b>' + list.length + '</b><span>게재 공고</span></div>' +
        '<div class="auc-stat"><b>' + sidoNames.length + '</b><span>시·도</span></div>' +
        '<div class="auc-stat"><b>' + regions.length + '</b><span>시·군</span></div>' +
        '<div class="auc-stat"><b>' + esc(nextDate ? nextDate.replace(/-/g, '.') : '확인 필요') + '</b><span>가장 이른 매각기일</span></div>' +
      '</div>' +
      '<div class="auc-map-layout">' +
        '<div class="auc-map-col">' +
          '<section class="auc-map-card" id="auc-map-box" aria-label="전국 양돈장·돈사 매각 공고 분포 지도">' +
            '<div class="auc-map-frame">' +
              '<svg class="auc-map-svg" viewBox="' + KR_MAP_VIEWBOX + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="전국 양돈장·돈사 법원 매각 공고 시·군 분포 지도">' +
                '<g class="auc-map-provs">' + provHtml + '</g>' +
                '<g class="auc-map-labels" aria-hidden="true">' + labelHtml + '</g>' +
                '<g class="auc-map-dots" id="auc-map-dots"></g>' +
              '</svg>' +
              '<span class="auc-map-stamp">시·군 중심 기준 · 실제 농장 위치 아님</span>' +
            '</div>' +
            '<div class="auc-map-under">' +
              '<div class="auc-chips" role="group" aria-label="지역 선택">' + chips + '</div>' +
              '<p class="auc-map-hint">마커를 누르면 공고 상세와 목록의 해당 항목이 열립니다.</p>' +
            '</div>' +
          '</section>' +
        '</div>' +
        '<div class="auc-main-col">' +
          '<section class="auc-detail" id="auction-detail" aria-live="polite" aria-label="선택한 공고 상세"></section>' +
          '<div class="auc-list-head">' +
            '<h2 class="sec-title">공고 목록 <small id="auction-count"></small></h2>' +
            '<span class="sec-note">매각기일 빠른 순 · 조사 기준 ' + esc((meta.updatedAt || '').slice(0, 10).replace(/-/g, '.')) + '</span>' +
          '</div>' +
          '<div class="auc-list" id="auction-list"></div>' +
        '</div>' +
      '</div>' +
      '<div class="auc-source"><h3>확인 안내</h3><ul>' + notesHtml + '</ul></div>';
    renderAuctionList();
    renderAuctionDots();
    renderAuctionDetail();
  }
  function renderAuctionEntry() {
    var el = $('#auc-entry');
    if (!el) { return; }
    var meta = auctionInfo();
    var list = DATA.auctions || [];
    if (!meta.title || !list.length) { el.hidden = true; return; }
    var regions = auctionRegions();
    el.innerHTML = '<a class="auc-entry" href="#auctions">' +
      '<span class="auc-entry-kicker">' + esc(meta.kicker || '') + '</span>' +
      '<span class="auc-entry-main"><strong>' + esc(meta.title) + '</strong><span>' + esc(meta.subtitle || '') + '</span></span>' +
      '<span class="auc-entry-meta">' + list.length + '건 · ' + regions.length + '개 시·군</span>' +
      '<span class="auc-entry-go">바로 보기 ' + icon('arrow-right') + '</span>' +
    '</a>';
  }
  function showView(view) {
    var home = $('#home-view');
    var aucView = $('#auctions-view');
    if (!home || !aucView) { state.view = 'home'; return; }
    var changed = state.view !== view;
    state.view = view;
    home.hidden = view === 'auctions';
    aucView.hidden = view !== 'auctions';
    if (view === 'auctions') {
      renderAuctions();
      document.title = (auctionInfo().title || '시설·자산 동향') + ' · ' + DATA.site.name;
    } else if (changed) {
      document.title = DATA.site.name + ' | ' + DATA.site.tagline;
    }
    if (changed) {
      renderNav();
      /* #tools·#newsletter 같은 일반 앵커로 돌아온 경우에는 그 위치로, 그 밖에는 맨 위로 */
      var h = location.hash || '';
      var anchorId = (h && !/^#(?:feed|auctions)(?:[?]|$)/.test(h) && !/^#article\//.test(h)) ? h.replace(/^#/, '') : '';
      var target = anchorId ? ((anchorId === 'tools' || anchorId === 'winter-picks') ? toolsAnchorTarget() : document.getElementById(anchorId)) : null;
      if (target) {
        try { target.scrollIntoView(); } catch (e) { target.scrollIntoView(true); }
      } else if (!anchorId) {
        try { window.scrollTo({ top: 0, behavior: 'auto' }); } catch (e) { window.scrollTo(0, 0); }
      }
    }
  }

  /* ------------------------------------------------------------------ events */
  function bindEvents() {
    /* 검색 */
    var form = $('#search-form');
    var input = $('#search-input');
    var clear = $('#search-clear');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        applySearch(input ? input.value : '');
        if (input) { input.blur(); }
      });
    }
    if (input) {
      input.addEventListener('input', function () {
        var clearBtn = $('#search-clear');
        if (clearBtn) { clearBtn.hidden = !input.value.trim(); }
        clearTimeout(searchTimer);
        searchTimer = setTimeout(function () { applySearch(input.value); }, 150);
      });
    }
    if (clear) {
      clear.addEventListener('click', function () {
        if (input) { input.value = ''; input.focus(); }
        applySearch('');
      });
    }

    /* 라우팅 */
    window.addEventListener('hashchange', syncFromHash);

    /* 문서 전역 클릭: 초기화 버튼, 제휴 상품, 목록 링크 */
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) { return; }

      /* #tools·#winter-picks 앵커: 화면 폭에 따라 보이는 통합 섹션(PC=#content-tools, 모바일=#tools)으로 이동 */
      var anchorLink = t.closest('a[href="#tools"], a[href="#winter-picks"]');
      if (anchorLink) {
        var toolsEl = toolsAnchorTarget();
        if (toolsEl) {
          e.preventDefault();
          try { toolsEl.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (err) { toolsEl.scrollIntoView(); }
          if (window.history && window.history.replaceState) { window.history.replaceState(null, '', anchorLink.getAttribute('href')); }
          return;
        }
      }

      if (t.closest('[data-reset]')) {
        if (input) { input.value = ''; }
        if (clear) { clear.hidden = true; }
        state.q = '';
        state.cat = 'all';
        state.issue = 'all';
        connectHash();
        renderNav();
        renderFeed();
        return;
      }

      /* 속보 바 넘기기 (active 속보가 2건 이상일 때) */
      var bstep = t.closest('[data-breaking-step]');
      if (bstep) {
        var bdir = Number(bstep.getAttribute('data-breaking-step')) || 0;
        breakingIndex += bdir;
        renderBreakingBar();
        var bAgain = document.querySelector('[data-breaking-step="' + (bdir > 0 ? '1' : '-1') + '"]');
        if (bAgain) { try { bAgain.focus({ preventScroll: true }); } catch (err) { bAgain.focus(); } }
        return;
      }

      /* 기사 읽기 뷰 상단 툴바 (공유·인쇄·이메일·글자 크기) */
      var stepBtn = t.closest('[data-font-step]');
      if (stepBtn) {
        stepFontSize(stepBtn.getAttribute('data-font-step'));
        return;
      }
      var toolBtn = t.closest('[data-tool]');
      if (toolBtn) {
        var tool = toolBtn.getAttribute('data-tool');
        if (tool === 'share') {
          var shareUrl = currentArticleId ? articleUrl(currentArticleId) : baseUrl();
          copyText(shareUrl, function (ok) {
            toast(ok ? '기사 링크가 복사되었습니다.' : '링크를 복사하지 못했습니다. 주소창의 주소를 복사해 주세요.');
          });
        } else if (tool === 'print') {
          toast('인쇄 창을 엽니다.');
          setTimeout(function () { try { window.print(); } catch (err) { /* 인쇄 불가 환경 무시 */ } }, 80);
        } else if (tool === 'mail') {
          toast('이메일 앱으로 문의 메일을 엽니다.');
          /* mailto 링크는 기본 동작(메일 앱 열기)을 그대로 둔다 */
          return;
        }
        return;
      }

      var prod = t.closest('[data-product]');
      if (prod) {
        var p = getProduct(prod.getAttribute('data-product'));
        if (p && p.placeholder) {
          e.preventDefault();
          toast('제휴 링크 연결 예정인 상품입니다.');
        }
        return;
      }

      if (t.closest('#reader-backdrop')) { closeReader(); }
    });

    /* 체크리스트 (기사 읽기 뷰 안) */
    var art = $('#reader-article');
    if (art) {
      art.addEventListener('change', function (e) {
        var cb = e.target;
        if (!cb || !cb.classList || !cb.classList.contains('r-check-input')) { return; }
        var wrap = cb.closest('.r-checklist');
        if (!wrap) { return; }
        var id = wrap.getAttribute('data-checklist');
        var boxes = $all('.r-check-input', wrap);
        var checked = [];
        boxes.forEach(function (b) {
          var item = b.closest('.r-check-item');
          if (item) { item.classList.toggle('is-done', b.checked); }
          if (b.checked) { checked.push(b.getAttribute('data-idx')); }
        });
        lsSet('ps_chk_' + id, checked.join(','));
        var prog = $('.r-checklist-progress', wrap);
        if (prog) { prog.textContent = checked.length + ' / ' + boxes.length + ' 완료'; }
      });
    }

    /* 뉴스레터 (구글 시트 웹 앱으로 실제 구독 접수) */
    document.addEventListener('submit', function (e) {
      var f = e.target;
      if (f && f.matches && f.matches('form.nl-form, #nl-form, [data-newsletter-form]')) {
        e.preventDefault();
        handleNewsletterSubmit(f);
      }
    });

    /* 기사 읽기 뷰 버튼 */
    var back = $('#reader-back');
    var close = $('#reader-close');
    var copy = $('#reader-copy');
    if (back) { back.addEventListener('click', closeReader); }
    if (close) { close.addEventListener('click', closeReader); }
    if (copy) {
      copy.addEventListener('click', function () {
        var url = currentArticleId ? articleUrl(currentArticleId) : baseUrl();
        copyText(url, function (ok) {
          toast(ok ? '기사 링크가 복사되었습니다.' : '링크를 복사하지 못했습니다. 주소창의 주소를 복사해 주세요.');
        });
      });
    }
    $all('[data-font]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setFontSize(btn.getAttribute('data-font'));
      });
    });

    /* 호수별 보기 드롭다운 */
    var issueSel = $('#issue-select');
    if (issueSel) {
      issueSel.addEventListener('change', function () {
        state.issue = issueSel.value;
        state.cat = 'all';
        connectHash();
        renderNav();
        renderFeed();
      });
    }

    /* 키보드 */
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !$('#reader').hidden) {
        e.preventDefault();
        closeReader();
      }
      if ((e.key === '/' || (e.key === 'k' && (e.metaKey || e.ctrlKey))) && $('#reader').hidden) {
        var tag = (document.activeElement && document.activeElement.tagName) || '';
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && input) {
          e.preventDefault();
          input.focus();
        }
      }
    });

    /* 시설·자산 동향: 마커·지역 칩·목록 카드 양방향 연동 */
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) { return; }
      if (t.closest('[data-auction-clear]')) {
        e.preventDefault();
        clearAuctionSelection();
        return;
      }
      var dot = t.closest('.auc-dot');
      if (dot && dot.getAttribute('data-auction-id')) {
        var dotId = dot.getAttribute('data-auction-id');
        /* 인접 시·군 마커가 가깝게 붙어 히트 영역이 겹칠 때는 클릭 지점에서 가장 가까운 마커를 선택 */
        var mapSvg = dot.closest('svg');
        if (mapSvg && mapSvg.createSVGPoint && typeof e.clientX === 'number') {
          try {
            var mapCtm = mapSvg.getScreenCTM();
            if (mapCtm) {
              var cpt = mapSvg.createSVGPoint();
              cpt.x = e.clientX; cpt.y = e.clientY;
              var svgPt = cpt.matrixTransform(mapCtm.inverse());
              var bestId = null, bestDist = Infinity;
              $all('#auc-map-dots .auc-dot').forEach(function (g) {
                var core = g.querySelector('.auc-dot-core');
                if (!core) { return; }
                var dx = Number(core.getAttribute('cx')) - svgPt.x;
                var dy = Number(core.getAttribute('cy')) - svgPt.y;
                var d2 = dx * dx + dy * dy;
                if (d2 < bestDist) { bestDist = d2; bestId = g.getAttribute('data-auction-id'); }
              });
              if (bestId) { dotId = bestId; }
            }
          } catch (err) { /* 좌표 변환 실패 시 기본 마커 선택 유지 */ }
        }
        selectAuction(dotId, { source: 'map' });
        return;
      }
      var chip = t.closest('.auc-chip');
      if (chip) {
        var reg = chip.getAttribute('data-auction-region');
        setAuctionRegion(reg === auctionRegion ? 'all' : reg);
        return;
      }
      var focusBtn = t.closest('[data-auction-focus]');
      if (focusBtn) {
        selectAuction(focusBtn.getAttribute('data-auction-focus'), { source: 'list' });
        return;
      }
      var card = t.closest('.auc-card');
      if (card && !t.closest('a') && !t.closest('details') && !t.closest('.auc-report')) {
        selectAuction(card.getAttribute('data-auction-id'), { source: 'list' });
        return;
      }
    });

    /* GA4 다운로드 이벤트: 경매 1장 무료 요약 PDF(.auc-btn-teaser) 클릭 — 사건번호별 이벤트 이름
       예) 2025타경42450 → dl_auc_2025_42450 (맞춤 측정기준 없이 기본 이벤트 보고서에서 파일별로 구분) */
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) { return; }
      var teaser = t.closest('a.auc-btn-teaser');
      if (!teaser || typeof window.gtag !== 'function') { return; }
      var href = (teaser.getAttribute('href') || '').split(/[?#]/)[0];
      var list = DATA.auctions || [];
      var a = null;
      for (var i = 0; i < list.length; i++) {
        var tu = String(list[i].teaserUrl || '').split(/[?#]/)[0];
        if (tu && (href === tu || href.slice(-tu.length) === tu)) { a = list[i]; break; }
      }
      var filePart = decodeURIComponent(href.split('/').pop() || '');
      var caseNo = a ? (a.caseNo || '') : filePart.replace(/^teaser-/i, '').replace(/\.pdf$/i, '');
      var evName = 'dl_auc_teaser';
      var mm = String(caseNo).match(/(\d{4})\D*(\d+)/);
      if (mm) {
        evName = 'dl_auc_' + mm[1] + '_' + mm[2];
      } else {
        var slug = String((a && a.id) || caseNo).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32);
        if (slug) { evName = 'dl_auc_' + slug; }
      }
      window.gtag('event', evName, {
        doc_kind: 'auction_teaser',
        file_name: filePart,
        auction_id: (a && a.id) || '',
        case_no: caseNo
      });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') { return; }
      var t = e.target;
      if (t && t.classList && t.classList.contains('auc-dot')) {
        e.preventDefault();
        selectAuction(t.getAttribute('data-auction-id'), { source: 'map' });
      }
    });

    /* 스티키 내비 그림자 */
    var nav = $('#catnav');
    if (nav) {
      var onScroll = function () {
        nav.classList.toggle('is-stuck', nav.getBoundingClientRect().top <= 0.5);
      };
      window.addEventListener('scroll', onScroll, { passive: true });
      onScroll();
    }
  }

  function copyText(text, cb) {
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        return ok;
      } catch (err) { return false; }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(
        function () { cb(true); },
        function () { cb(fallback()); }
      );
    } else {
      cb(fallback());
    }
  }

  /* ------------------------------------------------------------------ init */
  function init() {
    var s = DATA.site;
    var topDate = $('#topbar-date');
    var topEdition = $('#topbar-edition');
    var topLaunch = $('#topbar-launch');
    var topUpdated = $('#topbar-updated');
    var navNote = $('#catnav-note');
    var latest = latestIssue();
    /* 호수별 보기 초기 기본 선택값 = 최신 호수 (새 호수가 나오면 자동으로 그 호수) */
    state.issue = String(latest);
    if (topDate) { topDate.textContent = fmtLongDate(s.publishedAt); }
    if (topEdition) { topEdition.textContent = issueLabel(latest); }
    if (topLaunch) { topLaunch.textContent = s.scheduleLabel || ('창간 ' + (s.launchDate || '2026-06-01').replace(/-/g, '.') + ' · 격주(2주) 호수'); }
    var topSchedule = $('#topbar-schedule');
    if (topSchedule) { topSchedule.textContent = s.publishSchedule || '월요일 07:00 주간 정기 리포트 · 평일 18:00 마감 시황·카드뉴스 메일 · 매월 10일 월간 리포트 · 긴급 방역 이슈 수시 속보'; }
    if (topUpdated) { topUpdated.textContent = s.updatedLabel; }
    if (navNote) { navNote.textContent = '제' + latest + '호 · ' + issueRangeLabel(latest); }

    renderNav();
    renderIssueSelect();
    renderBreakingBar();
    renderTicker();
    renderHero();
    renderSnapshot();
    var homeStrip = $('#ad-home-top-strip');
    if (homeStrip) {
      var stripHTML = adSlotHTML('homeTopStrip', 'ad-slot-strip');
      if (stripHTML) { homeStrip.innerHTML = stripHTML; } else { homeStrip.parentNode.removeChild(homeStrip); }
    }
    renderFeed();
    renderToolsUnified();
    renderSidebar();
    renderRefs();
    placeEditorNote();
    if (editorNoteMq) {
      if (editorNoteMq.addEventListener) { editorNoteMq.addEventListener('change', placeEditorNote); }
      else if (editorNoteMq.addListener) { editorNoteMq.addListener(placeEditorNote); }
    }
    renderFooter();
    renderAuctionEntry();
    bindEvents();
    /* 다른 페이지(brag.html·monthly.html) 마스트헤드 검색창에서 넘어온 ?q= 검색어 처리 */
    if (location.search) {
      var qm = /[?&]q=([^&]*)/.exec(location.search);
      var q0 = qm ? decodeURIComponent(qm[1].replace(/\+/g, ' ')).trim() : '';
      if (q0) {
        var qInput = $('#search-input');
        if (qInput) { qInput.value = q0; }
        applySearch(q0);
        if (window.history && window.history.replaceState) {
          try { window.history.replaceState(null, '', baseUrl() + '#feed'); } catch (err) {}
        }
      }
    }
    observeReveal();
    syncFromHash();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
