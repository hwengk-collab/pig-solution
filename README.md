# 돈가랩 (DongaLab)

> 숫자와 현장으로 읽는 한돈 시황 · 수급 · 방역

**돈가랩(DongaLab)** 은 돼지 경락단가, 수입·재고, 육가공·유통, 질병·방역, 현장 점검, 해외 양돈 소식을 숫자와 1차 출처 중심으로 정리하는 양돈 전문 온라인 매거진입니다.

- 사이트: <https://dongalab.kr>
- RSS 피드: <https://dongalab.kr/rss.xml>
- 이메일: <contact@dongalab.kr>
- 유튜브: [@dongalab](https://www.youtube.com/@dongalab)

사이트는 서버 없이 동작하는 정적 웹사이트(HTML · CSS · JavaScript)이며, GitHub Pages 로 배포합니다. 기사·시장 지표·제휴 상품·광고 슬롯은 `data.js` 한 파일에 분리되어 있고, 정적 빌드가 이를 읽어 기사별 정적 페이지와 검색엔진용 파일을 자동으로 생성합니다.

## 발행 일정

- **주간 정기 리포트** — 월요일 07:00
- **마감 시황·카드뉴스 메일** — 평일 18:00
- **월간 리포트** — 매월 10일 (5장 PDF · PPTX)
- **속보** — 법정전염병 확진·방역 조치 등 긴급 이슈가 확인되면 수시 게재

호수는 창간일(2026.06.01)을 제1호로 삼아 격주(14일) 단위로 올라갑니다.

## 페이지 구성

| 경로 | 설명 |
|---|---|
| `index.html` | 홈 — 이번 호 헤드라인, 기사 피드, 시장 지표, 시설·자산 동향, 현장의 도구, 구독 폼 |
| `article/<id>.html` | 기사별 정적 페이지 (기사 본문 · 출처 · 관련 기사 · NewsArticle 구조화 데이터) |
| `daily.html` | 평일 18:00 마감 시황 — 당일 경락단가와 방역·수급 요약, 카드뉴스 이미지 |
| `monthly.html` | 매월 10일 월간 시장 리포트 — 5장 PDF · PPTX 다운로드 및 미리보기 |
| `brag.html` | 전국 돼지 자랑 — 양돈인 사진 참여 게시판 |
| `about.html` · `privacy.html` · `terms.html` · `contact.html` | 소개 · 개인정보처리방침 · 이용약관·면책 고지 · 문의·제보 |
| `rss.xml` | 최신 기사 RSS 2.0 피드 (최대 30건) |
| `sitemap.xml` · `robots.txt` | 검색엔진용 사이트맵과 크롤링 안내 |
| `ads.txt` | 광고 판매처 인증 파일 |

## 파일 구조

```
.
├── index.html          홈 (기사 목록 · 필터 · 기사 읽기 뷰)
├── article/            기사별 정적 페이지 (data.js 의 articles 로 생성)
├── daily.html          평일 18:00 마감 시황
├── monthly.html        월간 시장 리포트
├── brag.html           전국 돼지 자랑
├── about.html · privacy.html · terms.html · contact.html
├── styles.css          공통 스타일 (신문형 레이아웃 · 반응형 · 인쇄)
├── data.js             모든 콘텐츠와 설정
├── app.js              홈 렌더링 · 검색 · 필터 · 기사 읽기 뷰
├── rss.xml             RSS 2.0 피드 (자동 생성)
├── sitemap.xml         사이트맵 (자동 생성)
├── robots.txt          검색 로봇 안내 (자동 생성)
├── ads.txt             광고 판매처 인증
├── images/             기사 이미지 · 로고 · 카드뉴스 · 리포트 미리보기 (출처: images/CREDITS.md)
├── files/              월간 리포트 PDF·PPTX, 시설·자산 동향 무료 요약 PDF
└── docs/               보조 자료
```

## 콘텐츠 구조 (`data.js`)

`window.PIG_SOLUTION` 객체 하나에 사이트의 모든 콘텐츠와 설정이 들어 있습니다.

| 키 | 내용 |
|---|---|
| `site` | 브랜드명·발행 일정·연락 이메일·도메인·GA4 측정 ID·속보(`breaking`)·시설·자산 동향 메타 |
| `categories` | 섹션 목록 (시황·돈가, 수입·재고, 육가공·유통, 질병·방역, 현장 가이드, 해외 소식) |
| `ticker` · `snapshot` · `kreiForecast` · `timeline` | 시장 지표 바, 지표 스냅샷, 전망 차트, 최근 일정 |
| `articles` | 기사 배열 — `id`, `category`, `title`, `dek`, `publishedAt`, `tags`, `body`(블록), `sources` 등 |
| `products` · `disclosure` | 제휴 상품과 대가성 고지 문구 |
| `auctions` | 시설·자산 동향 — 시·군 단위 비식별 법원 경매 공고 |
| `newsletter` · `editorNote` · `footer` | 구독 폼 문구, 편집국 노트, 푸터 안내 |

### 기사 본문 블록 (`articles[].body`)

| type | 설명 |
|---|---|
| `p` | 문단 (`<strong>`, `<a>` 등 간단한 인라인 HTML 허용) |
| `h2` | 소제목 |
| `stats` | 숫자 카드 묶음 (`items: [{ value, label, sub }]`) |
| `table` | 표 (`caption`, `head`, `rows`, `align`, `bold`, `note`) |
| `callout` | 강조 상자 (`label`, `title`, `text`, `tone`) |
| `quote` | 인용문 (`text`, `by`) |
| `list` | 목록 (`items`, `ordered`) |
| `checklist` | 점검표 (`id`, `title`, `note`, `items`) |
| `affiliate` | 본문 중간 제휴 추천 상자 (정적 기사 페이지에서는 하단 안내로 대체) |

기사를 추가하거나 고치면 빌드 시 `article/<id>.html`, `rss.xml`, `sitemap.xml` 이 함께 갱신됩니다.

## 정적 빌드

빌드는 `data.js` 의 `site.*` 설정과 `articles` 를 읽어 다음을 자동 생성·갱신합니다.

- `article/<id>.html` — 기사별 정적 페이지 (`<title>`, `meta description`, `canonical`, Open Graph, `NewsArticle` JSON-LD, GA4, AdSense)
- `rss.xml` — 최신 기사 최대 30건의 RSS 2.0 피드
- `sitemap.xml` — 정적 페이지 10개 + 기사별 정적 URL
- `robots.txt` — `Sitemap:` 줄 포함
- 각 페이지 `<head>` 의 `canonical` / `og:url` / GA4 스니펫과 공개 연락 이메일 자리

`data.js` 만 수정하고 빌드 스크립트를 실행하면 위 파일들이 한 번에 갱신됩니다.

## 편집 원칙

- 공개 통계와 기관 발표 등 누구나 확인할 수 있는 1차 자료를 근거로 기사를 작성하고, 기사 하단에 출처 링크를 표시합니다.
- 수치는 발표 시점의 잠정치일 수 있으며, 투자·출하·경영 판단의 최종 책임은 독자에게 있습니다.
- 광고·제휴 콘텐츠는 기사와 구분해 표시하고, 제휴 링크에는 경제적 대가를 받을 수 있다는 사실을 고지합니다.
- 시설·자산 동향은 상호·실명·상세 지번 없이 시·군 단위로만 정리하며, 공식 법원 공고 링크만 연결합니다.
- 타 언론사·기관 보도문을 그대로 전재하지 않고, 확인된 사실과 공개 수치를 바탕으로 새로 작성합니다.

## 문의·정정

기사 제보, 오타·정정 요청, 광고·제휴 문의는 <contact@dongalab.kr> 로 보내 주십시오.

---

© 2026 돈가랩 (DongaLab)
