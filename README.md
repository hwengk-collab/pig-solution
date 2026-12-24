# 돈가랩 (DongaLab) — 양돈 전문 뉴스룸

> 숫자와 현장으로 읽는 한돈 시황 · 수급 · 방역

외부에 공개할 수 있는 **정적 뉴스룸/매거진 웹사이트**(HTML · CSS · JavaScript)입니다.
서버가 필요 없고, 폴더를 그대로 무료 호스팅에 올리면 바로 주소가 생깁니다.
기사·시장 지표·제휴 상품·광고 슬롯은 모두 `data.js` 한 파일에 분리돼 있어, 매일/매주 원고만 갈아끼우면 사이트가 자동으로 바뀝니다.

정식 사이트 필수 페이지(`about.html` · `privacy.html` · `contact.html`)와 검색 노출 파일(`robots.txt` · `sitemap.xml`), GA4 · canonical 자동 주입이 포함돼 있습니다. `python3 tmp/pigsolution-color-build/build.py` 를 실행하면 `data.js` 의 `site.*` 설정에 따라 이 파일들이 자동으로 갱신됩니다. (아래 4-4 참고)

- 발행 일정: **매주 월요일 07:00 정기 업데이트 · 긴급 방역·이동제한 이슈 수시 속보**
- 호수 기준: 창간 2026-06-01(제1호) · 격주(14일) 단위 자동 계산 · **제 15 호(2026.12.14 — 12.27)** · 2026년 12월 22일
- 구성: 상단 속보 바(`site.breaking`, 최근 7일 이내 방역 관련 active 항목이 있을 때만 표시) · 이번 호 기사 10편(제15호, 해외 소식 4편 포함) + 아카이브 18편(제1~14호, 총 28편), 시장 지표 바(5), 지표 스냅샷(4), KREI 월별 전망 차트, 최근 7일 타임라인, 사이드바 속보 이력, 현장의 도구 · 추천 용품 9종(제휴 슬림 카드 3×3), 애드센스 자리 2곳, 뉴스레터 구독 폼(Google Apps Script · 비공개 Google 스프레드시트 실연결), 기사 대표 사진 6장(`images/`)
- 외부 의존성: **IBM Plex Sans KR** 웹폰트(Google Fonts, 400·500·600·700)를 모든 페이지 `<head>`에서 불러와 한글·영문·숫자 전부에 전면 적용합니다. 로드 전·오프라인에서는 Helvetica → 맑은 고딕 → Apple SD Gothic Neo → Noto Sans KR → Arial 순으로 폴백합니다.

---

## 1. 파일 구조

```
pig-solution/
├── index.html    화면 뼈대(헤더·속보 바·본문 컨테이너·기사 읽기 뷰·푸터). 상단 주석에 커스터마이징 안내
├── about.html    사이트 소개 (창간일·발행 일정·법정전염병 속보 운영 원칙·출처 검증 기준·편집자/운영자 안내)
├── privacy.html  개인정보처리방침 (쿠키·GA4·Google AdSense 맞춤형 광고·뉴스레터 구독 이메일·외부 링크 책임 고지·시행일 2026-12-23)
├── contact.html  문의·제보 (기사 제보·오타/정정 요청·B2B 협찬·광고·제휴 안내, 공개 이메일 준비 상태)
├── styles.css    고대비 모던 뉴스 테마 · 속보 바 · 정적 페이지 레이아웃 · PC/태블릿/모바일 반응형 · 인쇄 스타일
├── data.js       ★ 모든 콘텐츠와 설정 (브랜드명, 속보 site.breaking, 발행 안내, 시장 지표, 기사, 제휴 상품, 광고, 뉴스레터, GA4·도메인·연락 이메일)
├── app.js        렌더링 · 속보 바/속보 이력 · 카테고리/호수 필터 · 검색 · 기사 읽기 뷰(공유·인쇄·메일·글자 크기) · 자동 호수 계산
├── robots.txt    검색 로봇 안내 (build.py 자동 생성 · Sitemap 줄 포함)
├── sitemap.xml   사이트맵 (build.py 자동 생성 · 홈 + 정적 3페이지 + 전 기사 URL)
├── images/       기사별 대표 사진 28장 (art-<기사ID>.jpg) · 출처 CREDITS.md · 로고/파비콘
└── README.md     이 문서
```

- HTML `<head>` 의 `<!-- canonical (build.py auto) start ~ end -->` · `<!-- GA4 (build.py auto) start ~ end -->` 블록과 본문의 `<!--EMAIL_BOX:START-->`, `<!--EMAIL:INLINE-->`, `<!--EMAIL:LINK-->` 자리는 `build.py` 가 관리합니다. 직접 고치지 말고 `data.js → site.*` 값을 바꾼 뒤 `build.py` 를 다시 실행하세요.

함께 제공되는 파일

- `pig-solution-mvp.zip` — 위 폴더 전체의 압축본(배포용)
- `pig-solution-preview.html` — CSS·JS·데이터·기사 사진 6장(base64 JPEG)을 한 파일에 담은 **단일 HTML 미리보기**(폰에서 파일 하나만 눌러서 확인할 때 사용)

### 로컬에서 바로 보기

- `index.html`을 더블클릭하면 열립니다. (인터넷이 없으면 IBM Plex Sans KR 대신 시스템 폰트로 폴백되어 정상 표시)
- 로컬 서버로 확인하려면: `python3 -m http.server 8000` 실행 후 `http://localhost:8000` 접속

---

## 2. 1분 무료 배포

### 방법 A — GitHub Pages (추천)

1. GitHub에 새 저장소(Public)를 만듭니다. 예: `pig-solution`
2. 저장소 화면에서 **Add file → Upload files** 를 누르고, 이 폴더 안의 배포 파일 전체(`index.html`, `about.html`, `privacy.html`, `contact.html`, `styles.css`, `data.js`, `app.js`, `robots.txt`, `sitemap.xml`, `README.md`, `images/`)를 한꺼번에 올린 뒤 **Commit changes**
3. 저장소 **Settings → Pages** 에서 Source를 `Deploy from a branch`, Branch를 `main` / `/ (root)` 로 선택하고 **Save**
4. 1~2분 뒤 `https://<아이디>.github.io/pig-solution/` 주소로 열립니다. (저장소 이름을 `<아이디>.github.io`로 하면 주소가 `https://<아이디>.github.io/` 바로 됩니다)

### 방법 B — Netlify Drop (가장 빠름, 계정만 있으면 30초)

1. <https://app.netlify.com/drop> 에 접속
2. `pig-solution` 폴더를 페이지 위로 **끌어다 놓기**
3. `https://<랜덤이름>.netlify.app` 주소가 바로 생성됩니다. Site settings에서 이름을 `pig-solution` 등으로 바꾸면 주소도 바뀝니다.

### 방법 C — Vercel / Cloudflare Pages

- **Vercel**: New Project → 저장소(GitHub) 연결 또는 폴더 업로드 → Framework Preset `Other`, Build command·Output directory 비워 두고 Deploy
- **Cloudflare Pages**: Workers & Pages → Create → Pages → Direct Upload(폴더 업로드) 또는 Git 연결. Build command 없음, 출력 디렉터리 `.`

> 도메인을 쓰려면: 구입한 도메인(예: `dongalab.kr`)의 DNS에서 CNAME을 호스팅 주소로 연결하고 저장소 루트에 `CNAME` 파일을 둔 뒤, `data.js → site.canonicalBase` 를 `https://dongalab.kr` 로 바꿔 `build.py` 를 다시 실행합니다. HTTPS 인증서는 무료로 자동 발급됩니다.

### 배포 후 할 일 체크리스트

- [ ] `data.js → site.canonicalBase` 에 정식 도메인(`https://dongalab.kr`) 입력 후 `build.py` 실행 → `sitemap.xml`·`robots.txt`·`canonical` 자동 전환 + 저장소 루트에 `CNAME` 파일 추가
- [ ] `data.js → site.gaMeasurementId` 에 GA4 측정 ID(`G-…`) 입력 후 `build.py` 실행 → 모든 페이지 `<head>` 에 `gtag.js` 자동 주입
- [ ] `data.js → site.contactEmail` 에 공개 이메일 입력 후 `build.py` 실행 → 문의·개인정보처리방침 페이지·푸터의 "준비 중" 안내가 실제 주소로 교체됨
- [ ] `data.js → site.name / nameEn / tagline` 최종 확인, `index.html`·`about.html`·`privacy.html`·`contact.html` 의 `<title>`·`og:title`·`meta description` 도 같은 이름으로 유지
- [ ] 제휴 링크 연결 후 `products[].url`, `products[].placeholder` 수정
- [ ] 애드센스 승인 후 광고 코드 삽입
- [x] 뉴스레터 구독 폼 — Google Apps Script + 비공개 Google 스프레드시트 실연결 (4-3 참고)

---

## 3. 콘텐츠 교체 — `data.js` 만 수정

### 3-1. 브랜드·제호

```js
site: {
  name: '돈가랩',
  nameEn: 'DongaLab',
  tagline: '숫자와 현장으로 읽는 한돈 시황 · 수급 · 방역',
  edition: '제 15 호',            // 표시용 기본값 — 화면의 호수는 launchDate·issueIntervalDays 로 자동 계산
  launchDate: '2026-06-01',       // 창간일 (제1호 발행일)
  issueIntervalDays: 14,          // 호수 계산 단위(14일 = 격주 2주) — 주간 업데이트와 함께 호수는 2주 단위로 올라갑니다
  scheduleLabel: '창간 2026.06.01 · 격주(2주) 호수',
  publishSchedule: '매주 월요일 07:00 정기 업데이트 · 긴급 방역·이동제한 이슈 수시 속보',  // 상단 바·푸터 공통 문구
  publishedAt: '2026-12-22T07:00:00+09:00',
  updatedLabel: '2026년 12월 22일 18:00 기준',
  contactEmail: '',               // 공개 이메일. 빈 값 = 미확정 → 문의·방침 페이지에 "준비 중" 안내
  canonicalBase: '',              // 정식 도메인 연결 후 'https://dongalab.kr' 입력 → sitemap·robots·canonical 자동 전환
  futureDomain: 'dongalab.kr',    // 정식 도메인 메모 (robots.txt 주석 예시에 사용)
  gaMeasurementId: '',            // GA4 측정 ID (예: 'G-XXXXXXXXXX'). 비어 있으면 gtag.js 미주입
  heroId: '2027-donga-outlook',   // 이번 호 헤드라인 기사 id
  breaking: [                     // 속보 (아래 3-5 참고)
    {
      id: 'brk-20261221-yongin', active: true, badge: '방역 속보', date: '2026-12-22 07:00',
      title: '경기 용인 구제역 일시이동중지(24h) 기간 종료…24일까지 전국 일제 집중소독 주간',
      articleId: 'yongin-fmd-disinfection-week'
    }
  ]
}
```

- **자동 호수**: `getIssueNumber(dateStr)` 가 `launchDate` 를 제1호로 두고 `issueIntervalDays` 단위로 호수를 계산합니다. `2026-06-01` → 제1호, `2026-12-22` → 제15호(2026.12.14 — 12.27). 상단 바(`제 15 호 · 창간 2026.06.01 · 격주(2주) 호수`), 기사 카드·읽기 뷰 메타(`제15호`), 호수별 보기 드롭다운, 푸터가 모두 이 계산값을 씁니다. 발행일만 바꾸면 호수는 자동으로 따라갑니다.
- **주간 발행 + 격주 호수**: 정기 업데이트는 **매주 월요일 07:00**에 하고, 호수(제15호 등)는 `issueIntervalDays: 14` 기준으로 2주에 한 번 올라갑니다. 두 주에 걸쳐 같은 호수 안에서 주간 업데이트가 이뤄지는 구조입니다.

- 마스트헤드의 큰 제호, 푸터, 브라우저 탭 제목 등은 `data.js`를 따라갑니다.
- `index.html` 의 `<title>`, `og:title`, `meta description`, 파비콘(`link rel="icon"`), 마스트헤드의 로고 SVG 글자는 직접 수정합니다. 로고는 원+돼지 얼굴 형태의 단순 SVG라 색상 코드만 바꿔도 분위기가 달라집니다.
- 정적 페이지(`about.html`·`privacy.html`·`contact.html`)의 머리글·푸터 문구는 HTML 에 직접 적혀 있습니다. 브랜드명을 다시 바꾸면 이 세 페이지와 `README.md` 도 함께 바꿔 주세요.

### 3-2. 상단 시장 지표 바 · 스냅샷 · 타임라인

- `ticker.items[]` — `label`(지표명), `value`(값), `delta`(등락 표기), `dir`(`up`=레드 포인트 / `down`=파랑 / `flat`=회색), `sub`(기준일·설명)
- `snapshot[]` — 히어로 아래 4칸 (`sub`에는 `<span class="up">` 같은 간단한 HTML 사용 가능)
- `kreiForecast` — 히어로 데이터 차트. `rows`에 `{ m:'1월', low:5200, high:5400, tone:'accent', flag:'저점' }` 형식으로 넣으면 밴드가 자동으로 그려집니다. `min`·`max`·`ticks`로 가로축 범위를 정합니다.
- `timeline[]` — 사이드바 "최근 7일 · 다음 일정". `state`는 `''` / `'now'`(강조) / `'next'`(예정), `cat`은 색상 연동용 섹션 id(`market` / `imports` / `processing` / `disease` / `field` / `global`)

### 3-3. 기사 추가·교체

`articles` 배열에 기사를 추가합니다. 맨 앞에 새 기사를 넣고 `site.heroId`를 그 기사의 `id`로 바꾸면 헤드라인이 됩니다.

```js
{
  id: 'my-article-id',            // URL 해시에 쓰임 (#article/my-article-id)
  category: 'market',             // categories 의 id 중 하나
  kicker: '2027년 전망',
  image: 'images/art-my-article-id.jpg',        // 카드 썸네일·헤드라인 사진·읽기 뷰 커버 (생략 가능)
  imageAlt: '사진 설명',
  imageCaption: '사진: 촬영자 / Pexels — 설명',   // 캡션에 촬영자·출처 표기 (무료 스톡 사진은 images/CREDITS.md 에도 기록)
  imageCredit: '촬영자 / Pexels',               // (선택) 구조화된 출처 메타
  imageSource: 'https://www.pexels.com/photo/...', // (선택) 원본 사진 페이지
  title: '기사 제목',
  dek: '한두 문장 요약(카드와 기사 상단에 표시)',
  byline: '돈가랩 편집국', desk: '시황 데스크',
  origin: { outlet: 'pig333', date: '2026-12-17', url: 'https://...', title: '원문 제목' }, // (선택) 해외 기사 번역·요약 — 카드·읽기 뷰에 '원문: 매체 (날짜)' + 링크 표시
  publishedAt: '2026-12-23T07:00:00+09:00',  // 이 날짜로 호수가 자동 계산됨
  tags: ['KREI', '도매가격'],
  keyFacts: [ { label: '연평균 전망', value: '5,750~5,950원' } ], // 카드에 붙는 숫자 칩(선택)
  related: ['sensor', 'irthermo'],   // (참고용) 관련 상품 id
  body: [ ...블록... ],
  sources: [ { name: '출처 이름', url: 'https://...' } ]
}
```

**본문 블록(`body`) 종류**

| type | 예시 | 설명 |
|---|---|---|
| `p` | `{ type:'p', text:'<strong>굵게</strong> 쓸 수 있습니다.' }` | 문단. `<strong>`, `<a href="…">` 같은 간단한 인라인 HTML 허용 |
| `h2` | `{ type:'h2', text:'소제목' }` | 소제목 |
| `stats` | `{ type:'stats', items:[{ value:'43,600톤', label:'10월 재고', sub:'평년 +67%' }] }` | 숫자 카드 묶음 |
| `table` | `{ type:'table', caption:'표 제목', head:['월','전망'], rows:[['1월','5,200~5,400']], align:['left','num'], note:'자료: …' }` | 표. `align`에 `'num'`을 넣으면 오른쪽 정렬 |
| `callout` | `{ type:'callout', label:'본지 분석', title:'제목', text:'설명', tone:'accent' }` | 강조 상자. `tone:'accent'`는 레드 포인트 강조 |
| `list` | `{ type:'list', ordered:true, items:['항목1','항목2'] }` | 목록 |
| `quote` | `{ type:'quote', text:'인용문', by:'출처' }` | 인용 |
| `checklist` | `{ type:'checklist', id:'fmd-2026-12-24', title:'점검표', note:'…', items:['항목1', …] }` | 체크박스 점검표(체크 상태는 독자 브라우저에만 저장) |
| `affiliate` | `{ type:'affiliate', products:['sensor','irthermo'], title:'이 기사와 함께 보는 현장 용품', desc:'…' }` | 본문 중간 제휴 추천 상자 |

- 섹션은 `categories`에서 추가/수정합니다. (`id`는 영문 소문자 권장)
- 기사 하단의 "출처 및 참고자료"는 `sources` 배열로 자동 생성됩니다. **URL은 실제 링크만 넣고, 타사 기사 문장을 그대로 옮기지 마세요.** (공개 통계·확인된 사실을 근거로 새로 작성)
- **해외 소식(`category: 'global'`)**: 외국 매체 기사를 번역·요약할 때 `origin`에 원문 매체·날짜·URL을 넣습니다. 카드와 읽기 뷰 부제 아래에 `원문: 매체 (날짜)`가 표시되고, 읽기 뷰에서는 원문 링크를 누를 수 있습니다. 원문 전문을 전재하지 말고 핵심 사실·수치를 한국어로 새로 정리하고, `sources`에 원문과 근거 자료를 함께 남기세요.

### 3-4. 매주 월요일 07:00 정기 업데이트 순서 (추천)

> 정기 업데이트는 **매주 월요일 07:00**, 긴급 방역·이동제한 이슈가 있으면 **수시로 속보**를 올립니다.

1. `ticker.items`의 값·등락·기준일 갱신
2. `snapshot`·`kreiForecast`·`timeline` 숫자 갱신
3. `articles` 맨 앞에 새 기사 추가 → `site.heroId` 변경
4. 오래된 기사는 남겨 두면 검색·아카이브가 쌓입니다. (사이트가 무거워지면 30~50편 단위로 정리)
5. `site.publishedAt`, `site.updatedLabel` 갱신 → 호수는 `launchDate`·`issueIntervalDays` 기준으로 자동 계산 (필요하면 `site.edition` 도 함께 수정)
6. 지난 속보 중 끝난 이슈는 `site.breaking[].active` 를 `false` 로 바꿔 상단 바에서 내림 (이력에는 남음)
7. `auctions` 배열(시설·자산 동향 코너) 갱신 — 진행 중인 공개 공고만 게재(매각 완료·취하 제외), 상호·소유자/채무자 실명·상세 지번 금지, 지도 좌표(lat/lng)는 시·군 중심 기준. `site.auctions.updatedAt`·`updatedLabel` 도 함께 갱신. 각 항목의 리포트 필드: `teaserUrl`(무료 1장 요약 PDF 경로, 예: `files/teaser-2025타경42450.pdf` — **유료 10p 리포트 PDF는 공개 저장소에 올리지 않음**), `reportStatus`(`ready` 정상·문의 / `updating` 변동 확인으로 수정 중·판매 일시정지 / `closed` 낙찰·취하 종료), `reportNotice`(updating·closed일 때 표시 문구), `changeLog`(`[{ date, summary }]` — 카드 하단 접이식 ‘변경 내역’에 이전→변경 내용 노출)
8. `python3 tmp/pigsolution-color-build/build.py` 실행 → `sitemap.xml`·`robots.txt`·canonical·GA4·연락 이메일 자리 갱신 + `pig-solution-preview.html`·`pig-solution-mvp.zip` 재생성 → `downloads/pig-solution/` 을 배포(GitHub Pages 등)에 반영

### 3-5. 속보(breaking) 추가 · 끄기

상단 속보 바는 `data.js → site.breaking` 배열만 보고 그립니다. **최근 7일(168시간, KST) 이내 · 방역 관련 · `active !== false` 항목만 게재되며, 하나도 없으면 자동으로 숨겨집니다(여백 없음).**

**① 속보 올리기** — `site.breaking` 맨 위에 한 항목을 추가하고 `active: true` 로 둡니다.

```js
breaking: [
  {
    id: 'brk-20261223-asf',            // 고유 id (임의 문자열)
    active: true,                      // true = 상단 속보 바에 게재 / false = 이력에만 보관
    badge: '이동제한',                  // '방역 속보' · '이동제한' · '구제역' · 'ASF' · '긴급 시황' 등
    date: '2026-12-23 06:30',          // 'YYYY-MM-DD HH:MM' (한국시간) 또는 ISO 형식
    title: '경기 안성 구제역 의심 신고…24시까지 우제류 이동제한 발령',
    articleId: 'yongin-fmd-disinfection-week'   // 클릭 시 열 기사 id (이미 있는 기사 id 를 연결)
  }
]
```

- **클릭 동작**: `articleId` 에 해당하는 기사를 기사 읽기 뷰(모달)로 엽니다. `articleId` 가 없거나 찾지 못하면 제목만 표시되고 링크는 걸리지 않습니다.
- **최근 7일 필터**: 항목의 `date` 가 현재 시각(KST) 기준 7일(168시간)을 넘기면 `active: true` 여도 상단 바에서 자동으로 내려갑니다(사이드바 이력에는 남고 '게재 중' 표시만 해제). `badge`·`id`·`title` 에 방역 관련 키워드(구제역·ASF·이동제한·소독 등)가 없는 항목도 바에 게재하지 않습니다.
- **여러 건 동시 게재**: 게재 조건을 만족하는 항목이 2건 이상이면 날짜 최신순으로 1건씩 보여 주고, 바 오른쪽의 `‹ 1 / 2 ›` 버튼으로 넘겨 봅니다.
- **속보 이력**: `active` 여부와 상관없이 모든 `breaking` 항목이 사이드바 맨 위 **'속보 이력'** 카드에 최신순으로 나옵니다. (상단 바에 실제로 게재 중인 항목에만 '게재 중' 표시)
- **끄기**: 해당 항목의 `active` 를 `false` 로 바꾸거나 배열에서 삭제합니다. (게재 항목이 0건이면 상단 바가 `hidden` / `display: none` 으로 사라지고 빈 여백도 남지 않습니다)
- **반영**: `data.js` 수정 후 `build.py` 로 `preview.html`·`mvp.zip` 을 재빌드하면 바로 상단 속보 바에 뜹니다.
- **새 속보 글을 따로 쓸 때**: `articles` 에 새 기사를 쓰고(제목·본문·`publishedAt`), `breaking[].articleId` 를 그 기사의 `id` 로 연결합니다. `publishedAt` 날짜에 따라 호수가 자동 계산됩니다.

---

## 4. 수익화 설정

### 4-1. 제휴 링크 (쿠팡 파트너스 등)

1. 쿠팡 파트너스(또는 이용 중인 제휴 프로그램)에 가입하고, 상품별 **제휴 링크**를 발급받습니다.
2. `data.js → products` 에서 해당 상품을 찾아 아래처럼 바꿉니다.

```js
{
  id: 'sensor',
  name: '축사 무선 온습도 데이터로거',
  // …설명·포인트는 그대로…
  url: 'https://link.coupang.com/a/XXXXXXXX',   // ← 발급받은 실제 제휴 링크
  placeholder: false,                            // ← false 로 변경
  note: '쿠팡 파트너스 · 가격·재고는 판매처 기준'
}
```

- `placeholder: true` 인 동안에는 카드에 **"제휴 링크 연결 예정"** 칩이 보이고, 클릭하면 "연결 예정" 안내만 뜹니다. **가짜 링크나 없는 가격을 실제처럼 적지 마세요.**
- `placeholder: false` 로 바꾸면 새 창으로 열리고 `rel="sponsored noopener"` 가 자동으로 붙습니다.
- 가격을 적고 싶다면 판매처·제휴 프로그램 정책(가격 표시 제한, 변경 시 재표기 의무 등)을 확인하세요. 기본 설정은 "가격·재고는 연결 시점의 판매처 정보를 따릅니다" 안내만 둡니다.

**공정위 대가성 고지(필수)**

`data.js → disclosure` 에 있습니다. 제휴 링크를 연결한 뒤에도 `enabled: true` 를 유지하세요.

```js
disclosure: {
  enabled: true,
  text: '이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받을 수 있습니다.',
  placeholderNote: '현재는 샘플 화면으로 제휴 링크가 연결되지 않았습니다. 링크 연결 시 이 고지 문구를 그대로 노출합니다.'
}
```

- 실제 링크를 연결한 뒤에는 `placeholderNote: ''` 로 비워 샘플 안내 문구를 숨기세요.
- 고지 문구는 **용품 섹션 상단·하단, 기사 본문 제휴 상자 하단**에 자동으로 들어가도록 되어 있습니다.
- 쿠팡 파트너스 외 다른 제휴(네이버 쇼핑 커넥트 등)를 쓸 때는 해당 프로그램이 요구하는 문구로 `text`를 바꾸세요.

### 4-2. 구글 애드센스

1. 사이트를 먼저 배포하고, 애드센스에 사이트를 등록·승인받습니다. (심사 중에는 코드를 넣어 두는 것이 일반적입니다)
2. `index.html` 의 `</head>` 직전에 있는 주석을 풀고 `ca-pub-XXXXXXXXXXXXXXXX` 을 본인 퍼블리셔 ID로 바꿉니다.

```html
<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-XXXXXXXXXXXXXXXX" crossorigin="anonymous"></script>
```

3. 애드센스에서 광고 단위를 만들어 코드를 복사한 뒤 `data.js → ads` 에 붙입니다.

```js
ads: {
  enabled: true,
  sidebar: {
    size: '300 × 250',
    note: '사이드바 광고 영역',
    html: '<ins class="adsbygoogle" style="display:block;width:300px;height:250px" data-ad-client="ca-pub-…" data-ad-slot="1234567890"></ins><script>(adsbygoogle = window.adsbygoogle || []).push({});</script>'
  },
  feed: {
    size: '가로 배너 (반응형)',
    note: '피드 중간 광고 영역',
    html: '<ins class="adsbygoogle" style="display:block" data-ad-client="ca-pub-…" data-ad-slot="1234567890" data-ad-format="auto" data-full-width-responsive="true"></ins><script>(adsbygoogle = window.adsbygoogle || []).push({});</script>'
  }
}
```

- `enabled: true` 전까지는 깔끔한 점선 프레임(광고 자리 표시)만 나옵니다.
- 광고 위치: **본문 피드 중간(반응형 배너)**, **사이드바(300×250)** 두 곳입니다. 광고가 기사 읽기를 방해하지 않도록 배치했습니다.
- 애드센스 정책상 필요한 경우(예: EEA·영국 이용자) 쿠키 동의 안내(CMP)가 필요할 수 있으니, 승인 후 애드센스 안내를 확인하세요.

### 4-3. 뉴스레터 구독 — Google Apps Script + 비공개 Google 스프레드시트

아침 시황 뉴스레터 구독 폼은 입력한 이메일을 **비공개 Google 스프레드시트**에 실제로 저장합니다.

- **저장**: 구독자 명단은 Google 스프레드시트 `돈가랩_아침시황_구독자`(비공개)의 `A 이메일 · B 구독일시 · C 상태 · D 유입경로 · E 메모` 열에 기록됩니다.
- **접수**: Google Apps Script 웹 앱(`doPost`, 원본 `docs/newsletter-apps-script.js`)이 이메일 형식을 검증하고 신규·중복 여부를 판별해 `{ ok, duplicate, message, error }` JSON으로 응답합니다.
- **연결**: `data.js → site.newsletterEndpoint` 의 배포 URL(`https://script.google.com/macros/s/…/exec`)로 `app.js` 의 `#nl-form` 이 `{ email, source }` 를 POST하고, 응답에 따라 `data.js → newsletter.*Message` 의 신규·중복·오류·전송 중 안내를 표시합니다.
- **수신거부**: `contact@dongalab.kr` 으로 '구독해지' 회신을 받으면 시트에서 삭제합니다. (`privacy.html` 02.다·04 안내와 같은 내용)
- 스크립트를 수정한 뒤에는 Apps Script에서 **배포 → 배포 관리 → 새 버전으로 수정** 해야 같은 URL에 반영됩니다.

### 4-4. 정식 도메인 · GA4 · 공개 이메일 (build.py 자동 반영)

`python3 tmp/pigsolution-color-build/build.py` 는 `downloads/pig-solution/` 를 읽어 `sitemap.xml`·`robots.txt`·모든 HTML 의 `<head>` 블록·연락 이메일 자리를 자동으로 갱신합니다. 사람이 직접 고칠 곳은 `data.js → site.*` 값뿐입니다.

| 설정 (`data.js → site.*`) | 값이 비었을 때 | 값을 넣으면 |
|---|---|---|
| `canonicalBase` | GitHub Pages 주소(`https://hwengk-collab.github.io/pig-solution`) 기준 | `sitemap.xml`·`robots.txt` 의 Sitemap 줄·모든 페이지의 `<link rel="canonical">`/`og:url` 이 새 주소로 바뀜 |
| `gaMeasurementId` | gtag.js 미주입 (외부 요청 0건) | 모든 HTML `<head>` 에 표준 GA4 `gtag.js` 스니펫 자동 주입 |
| `contactEmail` | 문의 페이지 "공개 연락 이메일 — 아직 확정되지 않았습니다" 안내, 개인정보처리방침 `[공개 이메일 설정 예정]`, 푸터 "문의·제보 (이메일 준비 중)" | 문의 페이지·개인정보처리방침·푸터의 `EMAIL_BOX` / `EMAIL_INLINE` / `EMAIL_LINK` 자리가 `mailto:` 링크로 교체됨 |

- **sitemap.xml**: 홈(`/`) · `about.html` · `privacy.html` · `contact.html` · `articles` 전 기사(`/#article/<id>`)를 자동 생성합니다. 기사를 추가하면 다음 `build.py` 실행 때 URL 도 자동으로 늘어납니다.
- **robots.txt**: 현재 `canonicalBase` 기준 Sitemap 줄을 넣고, `futureDomain`(현재 `dongalab.kr`)을 주석 예시로 남깁니다.
- **정식 도메인 연결 순서**: ① 가비아에서 `dongalab.kr` 구매 → ② GitHub 저장소 루트에 `CNAME` 파일(`dongalab.kr`) 추가 → ③ 가비아 DNS (루트 A 레코드 `185.199.108.153`·`185.199.109.153`·`185.199.110.153`·`185.199.111.153` / `www` CNAME → `hwengk-collab.github.io`) 설정 → ④ `data.js → site.canonicalBase = 'https://dongalab.kr'` 입력 후 `build.py` 실행 → `tmp/pig-solution-deploy` 에 반영. (도메인이 붙기 전에는 `CNAME` 파일을 넣지 마세요. 지금 라이브 주소가 깨집니다.)
- **애드센스 승인 후**: `index.html` 의 `</head>` 직전 주석을 풀고 `ca-pub-…` 를 채운 뒤 `data.js → ads.enabled: true`. 승인 심사에는 `about.html`·`privacy.html`·`contact.html` 도 쓰이므로, 필요하면 같은 애드센스 스크립트를 세 페이지 `<head>` 에도 넣으세요.

---

## 5. 디자인 참고 메모

- **주제별 고유 색상(카테고리)**: 섹션 내비·카드 뱃지·헤드라인 태그·읽기 뷰 섹션 라벨·부제 액센트 바·타임라인 태그가 같은 `data-cat` 색을 공유합니다. `전체 #111827` / `시황·돈가 #1D4ED8` / `수입·재고 #0F766E` / `육가공·유통 #6D28D9` / `질병·방역 #C83E2B` / `현장 가이드 #B45309` / `해외 소식 #3730A3` (연배경 `#F3F4F6`·`#EFF6FF`·`#F0FDFA`·`#F5F3FF`·`#FEF2F2`·`#FFFBEB`·`#EEF2FF`, 모두 4.5:1 이상 대비 — 해외 소식은 연배경 대비 8.9:1 이상). `styles.css` 의 `[data-cat="…"]` 블록에서 바꿉니다.
- **색**: 깨끗한 화이트 배경 `#FFFFFF`, 카드 `#FFFFFF`, 서브 섹션·카드 구분용 연한 쿨그레이 `#F4F5F7`, 진한 차콜 텍스트 `#111827`, 보조 텍스트 `#374151`, 메타·보조 설명 `#4B5563`, 선명한 그레이 테두리 `#D1D5DB`(강조 테두리 `#94A3B8`), 딥 그린 `#0B5D3B`(브랜드·상단 바), 더 짙은 그린 `#063B25`(지표 바·푸터), 강렬한 레드 포인트 `#C83E2B`(강조·등락·CTA·속보). `styles.css` 맨 위 `:root` 변수만 바꾸면 전체 배색이 바뀝니다.
- **마스트헤드 배너**: 2026-12-24 v12(`images/banner-dongalab-v12.png`, 1198×334) — 가운데 `돈가랩 / DongaLab` 로고 글씨와 오른쪽 위 말린 꼬리는 원본 그대로 두고, 양쪽 돼지를 68%로 줄여 상하 여백을 슬림하게 트림했습니다. PC 표시 높이 88px(약 316px 폭), 모바일 64px. 7개 페이지의 `.brand-logo` 가 모두 이 파일을 씁니다.
- **상단 섹션 내비**: 7개 카테고리(활성 탭은 딥 그린 `#154B33` 글자 + 2px 밑줄) + 우측 진입 탭 3개 — `전국 돼지 자랑`(따뜻한 테라코타 `#FFF4EC`/`#C2552D`/`#9A3D12`), `월간 리포트`(딥 네이비 `#1E3A5F`/흰 글자), `시설·자산 동향`(시그니처 딥 그린 `#154B33`/흰 글자). 1120px 이하에서는 우측 호수 메타(`.catnav-note`)를 숨겨 7개 카테고리와 탭 3개가 한 줄에 다 들어갑니다.
- **컴팩트 뉴스 리스트**: 2026-12-24 `돼지와사람`식으로 피드 카드를 개편 — 4면 박스·큰 사진 대신 제목(최대 2줄, 600) → [작은 4:3 썸네일 | 담백한 요약 3줄(13.5px, `#374151`)] 구조와 하단 1px 실선만으로 구분합니다(PC 2열, 모바일 1열). 번호·카테고리 배지·팩트 칩·날짜 줄은 목록에서 숨깁니다.
- **속보 바**: 시장 지표 바 바로 위에 놓이는 1줄 바. 왼쪽 고대비 레드(`#C83E2B`) `속보` 태그 + 뱃지 + 제목 + 날짜(데스크톱), 모바일에서는 뱃지·날짜 한 줄 + 제목 2줄 클램프. `active: true` 가 없으면 요소가 `hidden` 이 되고 바로 아래 시장 지표 바가 원래 간격으로 올라옵니다.
- **타이포**: 2026-12-24부터 제목·본문 모두 **IBM Plex Sans KR**로 통일했습니다(Google Fonts 400·500·600·700, `styles.css`의 `--font-serif`, `--font-sans` 맨 앞 + 각 페이지 `<head>`의 `<link>`). 제목(히어로·카드·읽기 뷰·섹션)은 **600**, 본문·요약은 400~500, 줄간격 1.65~1.7로 가독성과 대비를 올렸습니다. 숫자는 `tabular-nums`로 자리를 맞춰 표·지표에서 흔들리지 않습니다.
- **모던 뉴스 위계**: 제호 → 섹션 내비 → 시장 지표 바 → 헤드라인(제목 + 대표 사진 + 데이터 차트) → 지표 스냅샷 → 컴팩트 뉴스 리스트(제목 → 작은 썸네일 + 요약, 하단 1px 실선, PC 2열·모바일 1열) → 사이드바(타임라인·구독·편집 원칙) → 현장 용품 → 푸터. 읽기 뷰는 굵은 제목(800) → 왼쪽 액센트 바 부제 → 작성자·등록일·호수 + 아이콘 툴바(공유·인쇄·메일·글자 크기 +/−) → 커버 사진 → 본문.
- **AI 티 방지 원칙**: 이모지·"한 줄 요약"식 상투구·느낌표 남발 없이, 숫자와 기준일, 출처 링크, 잠정치 표시를 중심으로 씁니다. 새 기사를 쓸 때도 같은 원칙을 유지하세요.
- **접근성/편의**: 건너뛰기 링크, 키보드 `Esc`로 기사 닫기, `/` 또는 `Ctrl/Cmd+K`로 검색 포커스, 읽기 뷰 글자 크기 3단계(브라우저에 저장), 체크리스트 상태 저장, 인쇄용 스타일.
- **검색·링크**: `#article/<id>` 형태의 주소로 기사 하나를 바로 공유할 수 있고, 읽기 뷰의 "링크 복사" 버튼이 이 주소를 복사합니다. `#feed?cat=imports` 처럼 섹션 주소, `#feed?issue=14` 처럼 호수 주소도 공유 가능합니다.

---

## 6. 콘텐츠·법적 주의

- **사실 확인**: 모든 수치는 발표 기관의 잠정치일 수 있습니다. 기사에 기준일과 "잠정" 여부를 적고, 원문 출처 링크를 `sources`에 남기세요.
- **저작권**: 타 언론사·기관 보도문을 그대로 전재하지 말고, 공개 통계와 확인된 사실을 근거로 새로 작성합니다. 표·차트를 인용할 때는 출처를 표기하세요.
- **투자·출하 판단**: 전망 기사는 참고 정보이며 투자 권유가 아닙니다. 사이트 푸터에 면책 문구가 들어가 있습니다 (`data.js → footer.legal`).
- **겸직·이해충돌**: 본업(사료 영업 등)과 사이트의 제휴·광고 활동이 회사 정책상 문제가 없는지 한 번 확인해 두는 것이 안전합니다. 특정 제품 추천은 광고임을 분명히 표시하고, 거래처·농가 정보 같은 비공개 정보는 절대 싣지 마세요.

---

## 7. 문제 해결

| 증상 | 확인할 것 |
|---|---|
| 기사 목록이 안 보임 | `data.js` 문법 오류(쉼표·따옴표) 확인. 브라우저 개발자도구 Console에 오류가 표시됩니다 |
| 글꼴이 다르게 보임 | 기본은 Google Fonts의 **IBM Plex Sans KR**입니다. 차단된 환경이면 Helvetica → 맑은 고딕 → Apple SD Gothic Neo → Noto Sans KR → Arial 순으로 폴백됩니다(정상). 스택을 바꾸려면 각 페이지 `<head>`의 폰트 `<link>`와 `styles.css`의 `--font-serif`, `--font-sans`를 함께 수정 |
| 한글 줄바꿈이 어색함 | 문단은 단어 단위로 줄바꿈되도록 `word-break: keep-all`이 적용돼 있습니다. 긴 URL은 자동으로 끊깁니다 |
| 제휴 상품 클릭 시 "연결 예정"만 뜸 | `products[].placeholder` 가 `true` 입니다. `url`을 넣고 `false`로 바꾸세요 |
| 광고 자리에 점선 상자만 보임 | 정상입니다. `ads.enabled: true` 와 `ads.*.html` 을 넣으면 실제 광고로 바뀝니다 |

문의·정정 제보: `data.js → site.contactEmail`
