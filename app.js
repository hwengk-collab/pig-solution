/* ==========================================================================
   돈가랩 (DongaLab) — app.js
   data.js 의 내용을 받아 목록·기사 읽기 뷰·검색·필터를 그립니다.
   콘텐츠를 바꿀 때는 data.js 만 수정하면 됩니다.
   ========================================================================== */
(function () {
  'use strict';

  var DATA = window.PIG_SOLUTION;
  if (!DATA || !DATA.site) { return; }

  var state = { cat: 'all', q: '', issue: 'all' };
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
    'ico-coverall': SVG_OPEN + '<path d="M8.2 4.3 12 6.2l3.8-1.9 3 2.9-2 2.8v9.7H7.2V10L5.2 7.2z"/><path d="M12 6.4v13.3"/><path d="M9.3 12.8h1.4M13.3 12.8h1.4"/></svg>'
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
  function getProduct(id) {
    for (var i = 0; i < (DATA.products || []).length; i++) {
      if (DATA.products[i].id === id) { return DATA.products[i]; }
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
      el.textContent = '창간 ' + (DATA.site.launchDate || '2026-06-01').replace(/-/g, '.') + ' · 격주(2주) 호수 · 매주 월요일 07:00 정기 업데이트 · 통권 제' + latestIssue() + '호';
    }
    var sel = $('#issue-select');
    if (sel && sel.value !== state.issue) { sel.value = state.issue; }
  }

  /* ------------------------------------------------------------------ nav */
  function renderNav() {
    var list = $('#cat-list');
    if (!list) { return; }
    list.innerHTML = DATA.categories.map(function (c) {
      var active = state.cat === c.id;
      var href = c.id === 'all' ? '#feed' : '#feed?cat=' + encodeURIComponent(c.id);
      return '<a class="cat-btn' + (active ? ' is-active' : '') + '" data-cat="' + esc(c.id) + '" href="' + href + '"' +
        (active ? ' aria-current="true"' : '') + '>' + esc(c.label) + '</a>';
    }).join('');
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
     data.js → site.breaking : active:true 항목만 상단 속보 바에 게재 (0개면 바 숨김).
     여러 건이 active 이면 날짜 최신순으로 1건씩 넘겨 봅니다 (1 / N). */
  var breakingIndex = 0;

  function breakingDateMs(s) {
    if (!s) { return 0; }
    var str = String(s).trim();
    var m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/.exec(str);
    if (m) { return Date.parse(m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5] + ':00+09:00'); }
    var t = Date.parse(str);
    return isNaN(t) ? 0 : t;
  }
  function breakingAll() {
    return (DATA.site.breaking || []).filter(function (b) { return b && b.title; })
      .slice()
      .sort(function (a, b) { return breakingDateMs(b.date) - breakingDateMs(a.date); });
  }
  function breakingActive() {
    return breakingAll().filter(function (b) { return b.active === true; });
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
    return a ? '#article/' + a.id : null;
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
      var live = b.active === true;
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
    var padL = tier === 'lg' ? 48 : (tier === 'md' ? 40 : 34);
    var padR = tier === 'lg' ? 16 : (tier === 'md' ? 12 : 10);
    var padT = tier === 'lg' ? 48 : (tier === 'md' ? 44 : 38);
    var padB = tier === 'lg' ? 46 : (tier === 'md' ? 42 : 40);
    var H = tier === 'lg' ? 312 : (tier === 'md' ? 288 : 258);
    var plotW = w - padL - padR;
    var plotH = H - padT - padB;
    var slot = plotW / n;
    var fsAxis = tier === 'lg' ? 10 : (tier === 'md' ? 9.5 : 8.6);
    var fsX = tier === 'lg' ? 10.5 : (tier === 'md' ? 10 : 8.8);
    var fsVal = tier === 'lg' ? 10.6 : (tier === 'md' ? 9.6 : 9);
    var fsFlag = tier === 'lg' ? 9.8 : (tier === 'md' ? 9.2 : 8.6);
    var dotR = tier === 'lg' ? 3.6 : (tier === 'md' ? 3.2 : 2.8);
    var dotAcc = tier === 'lg' ? 5.4 : (tier === 'md' ? 4.8 : 4.4);
    /* 넓으면 모든 달의 전망 범위, 중간 폭이면 중간값, 좁으면 저점·고점만 라벨로 표시 */
    var mode = slot >= 74 ? 'range' : (slot >= 31 ? 'mid' : 'accent');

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
    g.push('<text class="fc-unit" x="' + (padL - 6) + '" y="' + (padT - 14) + '" font-size="' + fsAxis + '" text-anchor="end">원/kg</text>');

    /* 하한~상한 음영 밴드 */
    var bandPts = [];
    for (k = 0; k < n; k++) { bandPts.push(xs[k].toFixed(1) + ',' + lows[k].toFixed(1)); }
    for (k = n - 1; k >= 0; k--) { bandPts.push(xs[k].toFixed(1) + ',' + highs[k].toFixed(1)); }
    g.push('<path class="fc-band" d="M' + bandPts.join(' L') + ' Z"/>');

    /* 중간값 꺾은선 */
    var lineD = 'M' + xs.map(function (x, i) { return x.toFixed(1) + ',' + mids[i].toFixed(1); }).join(' L');
    g.push('<path class="fc-line" d="' + lineD + '"/>');

    /* 점 · 값 라벨 · X축 월
       라벨은 꺾은선·점·다른 라벨과 겹치지 않는 자리(위 → 아래 → 우상 → 좌상 → 우하 → 좌하)를
       골라 배치한다 — 내려가는 구간의 점 위에 올리면 선이 글자를 가로지르기 때문. */
    var xBase = padT + plotH + (tier === 'sm' ? 14 : 17);
    var xTop = xBase - fsX * 0.85;
    var linePts = [];
    for (k = 0; k < n; k++) { linePts.push({ x: xs[k], y: mids[k] }); }
    var dotPts = rows.map(function (r, i) {
      var accent = r.tone === 'accent' || !!r.flag;
      return { x: xs[i], y: mids[i], r: accent ? dotAcc : dotR };
    });
    var placed = [];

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
    rows.forEach(function (r, i) {
      var x = xs[i], y = mids[i];
      var accent = r.tone === 'accent' || !!r.flag;
      var mid = (r.low + r.high) / 2;
      var range = num(r.low) + '~' + num(r.high);
      var tip = r.m + ' 전망 ' + range + '원' + (r.flag ? ' (' + r.flag + ')' : '');
      dotsOut.push('<circle class="fc-dot' + (accent ? ' is-accent' : '') + '" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (accent ? dotAcc : dotR) + '"><title>' + esc(tip) + '</title></circle>');

      if (accent) {
        var tw = Math.max(estTextWidth(range, fsVal) * 1.06, estTextWidth(r.flag || '', fsFlag));
        var cx = Math.min(Math.max(x, tw / 2 + 4), w - tw / 2 - 4);
        var below = y > padT + plotH * 0.5;   /* 저점은 점 아래, 고점은 점 위 */
        var rw2 = estTextWidth(range, fsVal) * 1.06;
        var fw2 = estTextWidth(r.flag || '', fsFlag);
        var rangeBase, flagBase, rL, rR, rT, rB, fT, fB;
        if (below) {
          rangeBase = y + dotAcc + 4 + fsVal;
          flagBase = rangeBase + fsFlag + 2;
        } else {
          rangeBase = y - dotAcc - 5;
          flagBase = rangeBase - fsFlag - 2;
        }
        rL = cx - rw2 / 2; rR = cx + rw2 / 2; rT = rangeBase - fsVal * 0.82; rB = rangeBase + fsVal * 0.22;
        fT = flagBase - fsFlag * 0.82; fB = flagBase + fsFlag * 0.22;
        if (below) { placed.push({ L: Math.min(rL, cx - fw2 / 2), R: Math.max(rR, cx + fw2 / 2), T: rT, B: fB }); }
        else { placed.push({ L: Math.min(rL, cx - fw2 / 2), R: Math.max(rR, cx + fw2 / 2), T: fT, B: rB }); }
        labelsOut.push('<text class="fc-label is-accent" x="' + cx.toFixed(1) + '" y="' + rangeBase.toFixed(1) + '" font-size="' + fsVal + '" text-anchor="middle">' + esc(range) + '</text>');
        if (r.flag) {
          labelsOut.push('<text class="fc-flag" x="' + cx.toFixed(1) + '" y="' + flagBase.toFixed(1) + '" font-size="' + fsFlag + '" text-anchor="middle">' + esc(r.flag) + '</text>');
        }
      } else if (mode !== 'accent') {
        var txt = mode === 'range' ? range : num(mid);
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
    }).join(', ') + '. ' + (c.highlightNote || '');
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
    return '<figure class="chart-card" aria-labelledby="chart-title">' +
      '<div class="chart-head"><div>' +
        '<figcaption class="chart-title" id="chart-title">' + esc(c.title) + '</figcaption>' +
        '<p class="chart-sub">' + esc(c.subtitle) + '</p>' +
      '</div></div>' +
      '<div class="chart-legend">' +
        '<span class="legend-item"><span class="legend-swatch is-line"></span>월별 중간값</span>' +
        '<span class="legend-item"><span class="legend-swatch is-band"></span>하한~상한 전망 범위</span>' +
        '<span class="legend-item"><span class="legend-swatch is-dot"></span>저점·고점</span>' +
      '</div>' +
      '<div class="fc-wrap" id="krei-chart" data-fc-chart></div>' +
      '<p class="chart-foot">자료: <a href="' + esc(c.sourceUrl) + '" target="_blank" rel="noopener noreferrer">' + esc(c.sourceName) + '</a><br>' + esc(c.highlightNote) + '</p>' +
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
        '<h1 class="hero-title"><a href="#article/' + esc(a.id) + '">' + esc(a.title) + '</a></h1>' +
        '<p class="hero-dek">' + esc(a.dek) + '</p>' +
        '<div class="meta-row">' + metaRowHTML(a) + '</div>' +
        '<div class="hero-actions">' +
          '<a class="btn btn-primary" href="#article/' + esc(a.id) + '">기사 전체 읽기 ' + icon('arrow-right') + '</a>' +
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
      '</div>';
    }).join('');
  }

  /* ------------------------------------------------------------------ ads */
  function adHTML(name, extraClass) {
    var cfg = DATA.ads || {};
    var slot = cfg[name] || {};
    if (cfg.enabled && slot.html) {
      return '<div class="ad is-live ' + extraClass + '" role="complementary" aria-label="광고">' + slot.html + '</div>';
    }
    return '<div class="ad ' + extraClass + '" role="complementary" aria-label="광고 영역">' +
      '<span class="ad-tag">AD</span>' +
      '<span class="ad-size">' + esc(slot.size || '광고') + '</span>' +
      '<span class="ad-note">' + esc(slot.note || '광고 영역') + '</span>' +
    '</div>';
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
    return '<a class="' + cls + '" href="#article/' + esc(a.id) + '">' +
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
        /* 히어로 다음 첫 카드가 2칸을 차지하므로, 그 뒤 짝을 맞춰 광고를 끼워 넣는다 */
        cards.splice(featuredId ? 3 : 2, 0, adHTML('feed', 'ad-feed'));
      }
      feed.innerHTML = cards.join('');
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
      return '<li class="' + cls + '"' + (cat ? ' data-cat="' + esc(cat) + '"' : '') + '>' +
        '<span class="timeline-date">' + esc(t.date) + '</span>' +
        '<span class="timeline-text">' + tag + esc(t.text) + (t.sub ? '<small>' + esc(t.sub) + '</small>' : '') + '</span>' +
      '</li>';
    }).join('');
  }

  function renderSidebar() {
    var el = $('#sidebar');
    if (!el) { return; }
    var nl = DATA.newsletter;
    var en = DATA.editorNote;

    el.innerHTML =
      breakingHistoryHTML() +

      '<section class="widget reveal" aria-labelledby="tl-title">' +
        '<h2 class="widget-title" id="tl-title">최근 7일 · 다음 일정 <span>한돈 캘린더</span></h2>' +
        '<ol class="timeline">' + timelineHTML() + '</ol>' +
      '</section>' +

      adHTML('sidebar', 'ad ad-side reveal') +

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

      '<section class="widget editor-note reveal" id="editor-note" aria-labelledby="en-title">' +
        '<h2 class="widget-title" id="en-title">' + esc(en.title) + ' <span>출처 원칙</span></h2>' +
        en.paragraphs.map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('') +
      '</section>';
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

  function productCardHTML(p) {
    var points = (p.points || []).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('');
    var linkAttrs = p.placeholder ? '' : ' target="_blank" rel="sponsored noopener"';
    return '<article class="product reveal">' +
      '<div class="product-top">' +
        '<span class="product-icon">' + icon(p.icon) + '</span>' +
        '<span class="product-tag">' + esc(p.tag) + '</span>' +
      '</div>' +
      '<h3 class="product-name">' + esc(p.name) + '</h3>' +
      '<p class="product-sum">' + esc(p.summary) + '</p>' +
      '<ul class="product-points">' + points + '</ul>' +
      '<div class="product-foot">' +
        '<span class="product-note">' +
          (p.placeholder ? '<span class="chip">' + icon('tag') + '제휴 링크 연결 예정</span><br>' : '') +
          esc(p.note || '') +
        '</span>' +
        '<a class="btn btn-outline" href="' + esc(p.url) + '" data-product="' + esc(p.id) + '"' + linkAttrs + '>제품 정보 보기</a>' +
      '</div>' +
    '</article>';
  }

  function renderTools() {
    var el = $('#tools');
    if (!el) { return; }
    el.innerHTML = '<div class="wrap">' +
      '<div class="tools-head">' +
        '<div>' +
          '<p class="eyebrow">현장의 도구</p>' +
          '<h2 class="tools-title">축사 환경 점검과 방역 준비를 위한 용품</h2>' +
          '<p class="tools-sub">현장에서 자주 쓰는 계측·소독·보호 장비를 모았습니다. 제품을 누르면 쿠팡 파트너스 등 제휴 링크로 연결되며, 링크를 통한 구매 시 일정액의 수수료를 받을 수 있습니다. 가격과 재고는 연결 시점의 판매처 정보를 따릅니다.</p>' +
        '</div>' +
        '<span class="tools-count">제휴 후보 ' + (DATA.products || []).length + '종</span>' +
      '</div>' +
      disclosureHTML(false) +
      '<div class="tools-grid">' + (DATA.products || []).map(productCardHTML).join('') + '</div>' +
      disclosureHTML(true) +
    '</div>';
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
          '<p class="footer-schedule">' + esc(s.publishSchedule || '매주 월요일 07:00 정기 업데이트 · 긴급 방역·이동제한 이슈 수시 속보') + '</p>' +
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
        '<span class="r-affiliate-sub">' + esc(p.tag) + ' · ' + (p.placeholder ? '제휴 링크 연결 예정' : esc(p.note || '')) + '</span>' +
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
      (d.enabled ? '<p class="r-affiliate-foot">대가성 고지: ' + esc(d.text) + '</p>' : '') +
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
      ? '<a class="r-nav-btn" href="#article/' + esc(prev.id) + '"><span class="dir">이전 기사</span><span class="t">' + esc(prev.title) + '</span></a>'
      : '<span class="r-nav-btn is-empty" aria-hidden="true"></span>';
    var nextHtml = next
      ? '<a class="r-nav-btn is-next" href="#article/' + esc(next.id) + '"><span class="dir">다음 기사</span><span class="t">' + esc(next.title) + '</span></a>'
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
          '&body=' + encodeURIComponent('기사 제목: ' + a.title + '\n기사 링크: ' + baseUrl() + '#article/' + a.id + '\n\n문의 내용을 적어 주세요.\n')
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
      '<div class="r-body">' + (a.body || []).map(blockHTML).join('') + '</div>' +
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
  }

  /* ------------------------------------------------------------------ search */
  function applySearch(q) {
    state.q = (q || '').trim();
    var clear = $('#search-clear');
    if (clear) { clear.hidden = !state.q; }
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
          var shareUrl = baseUrl() + (currentArticleId ? '#article/' + encodeURIComponent(currentArticleId) : '');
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
        var url = baseUrl() + (currentArticleId ? '#article/' + encodeURIComponent(currentArticleId) : '');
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
    if (topSchedule) { topSchedule.textContent = s.publishSchedule || '매주 월요일 07:00 정기 업데이트 · 긴급 방역·이동제한 이슈 수시 속보'; }
    if (topUpdated) { topUpdated.textContent = s.updatedLabel; }
    if (navNote) { navNote.textContent = '제' + latest + '호 · ' + issueRangeLabel(latest); }

    renderNav();
    renderIssueSelect();
    renderBreakingBar();
    renderTicker();
    renderHero();
    renderSnapshot();
    renderFeed();
    renderSidebar();
    renderTools();
    renderFooter();
    bindEvents();
    observeReveal();
    syncFromHash();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
