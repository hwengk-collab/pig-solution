-- ============================================================================
--  돈가랩(DongaLab) · 「🐷 전국 돼지 자랑」 Supabase 스키마 (2026-12-24)
--  파일: docs/supabase-pig-brag-schema.sql
-- ----------------------------------------------------------------------------
--  ▶ 사용법
--    1) Supabase 대시보드 → 왼쪽 메뉴 SQL Editor → New query
--    2) 이 파일 **전체**를 붙여넣고 Run (한 번만 실행하면 끝)
--    3) Project Settings(또는 Connect) → API 에서 Project URL 과 anon public key 를
--       복사해 brag-config.js 의 supabaseUrl · supabaseAnonKey 에 넣고 배포
--
--  ▶ 안전성
--    · 여러 번 실행해도 안전합니다(idempotent).
--    · 프론트엔드에는 anon 키만 넣습니다. service_role 키는 절대 넣지 마세요.
--    · gen_random_uuid() 는 Postgres 13+ 기본 내장 함수입니다(Supabase 내장).
--
--  ▶ 무엇을 만드나
--    1. public.brag_posts   — 자랑 게시글 (한 줄 자랑 40자 엄격 제한)
--    2. public.brag_likes   — 좋아요 기록 (브라우저 랜덤 ID 해시, 중복 방지)
--    3. public.toggle_brag_like() — 좋아요 토글 RPC (원자적 카운트 증감)
--    4. storage 버킷 pig-brag — 사진 공개 읽기 / 익명 업로드(image/*, 5MB 이하)
--    5. RLS 정책 — 누구나 읽기(노출 글만)·쓰기(검증 통과 시만), 수정·삭제는 운영자만
--    6. Realtime 발행 등록 — 새 글·좋아요 수 변화를 실시간으로 받아 보기
-- ============================================================================


-- ============================================================================
-- 1) 게시글 테이블 : public.brag_posts
-- ============================================================================
create table if not exists public.brag_posts (
  id                  uuid primary key default gen_random_uuid(),

  -- 비식별 농장 별명 (기본 '익명 농가', 1~20자)
  nickname            text not null default '익명 농가'
                      check (char_length(btrim(nickname)) between 1 and 20),

  -- 선택: 시·도 단위 지역 (예: '경기', '충남')
  region              text
                      check (region is null or region in (
                        '서울','부산','대구','인천','광주','대전','울산','세종',
                        '경기','강원','충북','충남','전북','전남','경북','경남','제주'
                      )),

  -- 한 줄 자랑 — 40자 엄격 제한
  caption             text not null
                      check (char_length(caption) between 1 and 40
                             and char_length(btrim(caption)) between 1 and 40),

  -- Storage pig-brag 버킷 공개 URL
  image_url           text not null
                      check (char_length(image_url) between 10 and 500),

  -- 좋아요 수 — RPC toggle_brag_like() 로만 변경됩니다
  likes_count         integer not null default 0
                      check (likes_count >= 0),

  -- 실시간 즉시 노출(true). 운영자가 문제 글을 발견하면 false 로 숨김
  is_approved         boolean not null default true,

  -- 방역·동물복지·비식별 동의 체크(항상 true 인 글만 저장)
  checked_biosecurity boolean not null default true,

  created_at          timestamptz not null default now()
);

comment on table  public.brag_posts is '돈가랩 「전국 돼지 자랑」 게시글';
comment on column public.brag_posts.nickname is '비식별 농장 별명 (1~20자, 기본 익명 농가)';
comment on column public.brag_posts.region is '시·도 단위 지역 (선택)';
comment on column public.brag_posts.caption is '한 줄 자랑 (1~40자 엄격 제한)';
comment on column public.brag_posts.image_url is 'Storage pig-brag 버킷 공개 URL';
comment on column public.brag_posts.likes_count is '좋아요 수 (toggle_brag_like RPC 로만 증감)';
comment on column public.brag_posts.is_approved is '노출 여부 (기본 true 즉시 노출, 운영자가 false 로 숨김)';
comment on column public.brag_posts.checked_biosecurity is '방역·동물복지·비식별 동의 체크 여부';

create index if not exists brag_posts_created_at_idx
  on public.brag_posts (created_at desc);
create index if not exists brag_posts_likes_count_idx
  on public.brag_posts (likes_count desc);
-- 노출 글만 골라 최신순으로 읽을 때 쓰는 부분 인덱스
create index if not exists brag_posts_approved_created_idx
  on public.brag_posts (created_at desc) where is_approved = true;


-- ============================================================================
-- 2) 좋아요 기록 테이블 : public.brag_likes (중복 좋아요 방지)
--    · voter_hash = 브라우저 localStorage 에 저장한 랜덤 ID 의 SHA-256 해시
--    · (post_id, voter_hash) 기본키 → 한 브라우저는 한 글에 한 번만 좋아요
-- ============================================================================
create table if not exists public.brag_likes (
  post_id    uuid not null references public.brag_posts(id) on delete cascade,
  voter_hash text not null check (char_length(voter_hash) between 16 and 128),
  created_at timestamptz not null default now(),
  primary key (post_id, voter_hash)
);

comment on table  public.brag_likes is '전국 돼지 자랑 좋아요 기록 (post_id + 브라우저 해시 중복 방지)';
comment on column public.brag_likes.voter_hash is '브라우저 로컬 랜덤 ID 의 해시 (개인 식별 정보 없음)';

-- 글 삭제 시 좋아요는 cascade 로 함께 정리됨. post_id 조회는 기본키(post_id, …)가 커버.


-- ============================================================================
-- 3) 원자적 좋아요 토글 RPC : public.toggle_brag_like(p_post_id, p_voter_hash)
--    · security definer : brag_likes 는 익명 직접 접근이 막혀 있으므로 이 함수만 통로
--    · 게시글 행을 for update 로 잠가 동시에 눌러도 likes_count 가 어긋나지 않음
--    · 반환: { "liked": true|false, "likes_count": 숫자 }
-- ============================================================================
create or replace function public.toggle_brag_like(p_post_id uuid, p_voter_hash text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hash     text := btrim(coalesce(p_voter_hash, ''));
  v_liked    boolean := false;
  v_likes    integer;
begin
  if p_post_id is null then
    raise exception 'invalid_parameters' using errcode = '22023';
  end if;
  if char_length(v_hash) not between 16 and 128 then
    raise exception 'invalid_voter_hash' using errcode = '22023';
  end if;

  -- 노출 중인 글만 좋아요 가능 + 행 잠금(같은 글의 동시 토글을 순서대로 처리)
  select b.likes_count into v_likes
    from public.brag_posts b
   where b.id = p_post_id and b.is_approved = true
     for update;

  if not found then
    raise exception 'post_not_found' using errcode = 'P0002';
  end if;

  -- 이미 좋아요 했으면 취소(한 번 더 누르면 unlike)
  delete from public.brag_likes l
   where l.post_id = p_post_id and l.voter_hash = v_hash;

  if found then
    v_liked := false;
    update public.brag_posts
       set likes_count = greatest(likes_count - 1, 0)
     where id = p_post_id
    returning likes_count into v_likes;
  else
    insert into public.brag_likes (post_id, voter_hash)
    values (p_post_id, v_hash)
    on conflict (post_id, voter_hash) do nothing;

    v_liked := true;
    if found then
      update public.brag_posts
         set likes_count = likes_count + 1
       where id = p_post_id
      returning likes_count into v_likes;
    end if;
  end if;

  return jsonb_build_object('liked', v_liked, 'likes_count', coalesce(v_likes, 0));
end;
$$;

comment on function public.toggle_brag_like(uuid, text) is
  '전국 돼지 자랑 좋아요 토글 — 중복 방지 + likes_count 원자적 증감, {liked, likes_count} 반환';

-- 함수 실행 권한: 로그인 없는 anon 과 로그인 사용자에게만 허용
revoke all on function public.toggle_brag_like(uuid, text) from public;
grant execute on function public.toggle_brag_like(uuid, text) to anon, authenticated;


-- ============================================================================
-- 4) 행 수준 보안(RLS)
--    · brag_posts : 누구나 노출 글 SELECT / 누구나 검증 통과 INSERT
--                   UPDATE·DELETE 정책 없음 → 익명 차단 (운영자는 SQL Editor·service_role)
--    · brag_likes : 정책 없음 + 테이블 권한 회수 → 직접 읽기·쓰기 전면 차단,
--                   toggle_brag_like() RPC 로만 동작
-- ============================================================================
alter table public.brag_posts enable row level security;
alter table public.brag_likes enable row level security;

-- 테이블 권한을 최소화: brag_posts 는 읽기·추가만, 나머지는 회수
revoke all on table public.brag_posts from anon, authenticated;
grant select, insert on table public.brag_posts to anon, authenticated;
revoke all on table public.brag_likes from anon, authenticated;

drop policy if exists "brag_posts_public_read" on public.brag_posts;
create policy "brag_posts_public_read"
  on public.brag_posts
  for select
  to anon, authenticated
  using (is_approved = true);

drop policy if exists "brag_posts_public_insert" on public.brag_posts;
create policy "brag_posts_public_insert"
  on public.brag_posts
  for insert
  to anon, authenticated
  with check (
    is_approved = true
    and checked_biosecurity = true
    and likes_count = 0
    and char_length(caption) between 1 and 40
    and char_length(btrim(caption)) >= 1
    and char_length(btrim(nickname)) between 1 and 20
    and (region is null or region in (
      '서울','부산','대구','인천','광주','대전','울산','세종',
      '경기','강원','충북','충남','전북','전남','경북','경남','제주'
    ))
    -- 사진은 이 프로젝트의 pig-brag 버킷 공개 URL 만 허용
    and image_url ~ '^https://[^[:space:]]+/storage/v1/object/public/pig-brag/.+$'
  );

-- (UPDATE / DELETE 정책은 만들지 않습니다 = 익명 차단)


-- ============================================================================
-- 5) Storage 버킷 : pig-brag
--    · public read, 익명 업로드 허용, image/* 만, 파일당 5MB 이하
--    · 업로드 경로는 uploads/YYYY/MM/<시각>-<랜덤>.jpg (프론트 brag.js 가 생성)
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'pig-brag', 'pig-brag', true, 5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
  set name               = excluded.name,
      public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "pig_brag_storage_read" on storage.objects;
create policy "pig_brag_storage_read"
  on storage.objects
  for select
  to anon, authenticated
  using (bucket_id = 'pig-brag');

drop policy if exists "pig_brag_storage_insert" on storage.objects;
create policy "pig_brag_storage_insert"
  on storage.objects
  for insert
  to anon, authenticated
  with check (
    bucket_id = 'pig-brag'
    and lower(storage.extension(name)) in ('jpg', 'jpeg', 'png', 'webp', 'gif')
    and coalesce(metadata->>'mimetype', '') in ('image/jpeg', 'image/png', 'image/webp', 'image/gif')
  );

-- (UPDATE / DELETE 정책 없음 → 익명은 사진을 덮어쓰거나 지울 수 없습니다. 운영자만 가능)


-- ============================================================================
-- 6) Realtime — 새 자랑·좋아요 수 변화를 게시판에 바로 반영
--    · RLS 가 켜진 표를 실시간으로 받으려면 replica identity full 이 필요
--    · supabase_realtime 발행에 brag_posts 를 추가(이미 있으면 조용히 넘어감)
-- ============================================================================
alter table public.brag_posts replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.brag_posts;
    exception
      when duplicate_object then
        null; -- 이미 등록되어 있음
    end;
  end if;
end
$$;


-- ============================================================================
-- 끝. 여기까지 Run 하면 서버 준비 완료입니다.
-- 아래는 선택 사항(주석 처리됨) — 필요할 때 주석을 풀어 실행하세요.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- (선택 1) 초기 예시 데이터 4건 — 화면이 비어 보이지 않게 할 때 한 번만 실행
--   사진은 돈가랩 기사에 이미 쓰는 공개 이미지 URL 을 빌려 왔습니다.
--   실제 운영을 시작할 때는 SQL Editor 에서 지우면 됩니다(아래 선택 3).
-- ----------------------------------------------------------------------------
/*
insert into public.brag_posts
  (id, nickname, region, caption, image_url, likes_count, is_approved, checked_biosecurity, created_at)
values
  ('0b7a0c11-1111-4111-8111-000000000001', '안성아재',     '경기', '우리 1번방 맏형, 출하 1등급 84% 찍었어요!',
   'https://dongalab.kr/images/art-krei-june-outlook.jpg',      24, true, true, now() - interval '2 days'),
  ('0b7a0c11-1111-4111-8111-000000000002', '홍성 풀빵이',  '충남', '이유 후 첫 사료 시간, 22마리 다 건강해요!',
   'https://dongalab.kr/images/art-winter-farm-checklist.jpg',  19, true, true, now() - interval '3 days'),
  ('0b7a0c11-1111-4111-8111-000000000003', '평택 순정이',  '경기', '이표 단 순정이, 오늘도 잘 먹고 푹 잤어요.',
   'https://dongalab.kr/images/art-anseong-fmd-december.jpg',   15, true, true, now() - interval '1 day'),
  ('0b7a0c11-1111-4111-8111-000000000004', '나주 호박고구마', '전남', '자돈방 40마리, 붙어 잠드는 모습 좀 보세요!',
   'https://dongalab.kr/images/art-krei-september-outlook.jpg', 11, true, true, now() - interval '5 hours')
on conflict (id) do nothing;
*/


-- ----------------------------------------------------------------------------
-- (선택 2) 운영자용 — 문제 게시글 숨기기 / 되살리기 / 삭제 (SQL Editor 에서만)
--   ※ 익명 사용자는 아래 UPDATE·DELETE 권한이 없습니다.
-- ----------------------------------------------------------------------------
/*
-- 숨기기 (목록·집계에서 사라짐, 데이터는 보존)
update public.brag_posts set is_approved = false where id = '<게시글 uuid>';

-- 되살리기
update public.brag_posts set is_approved = true  where id = '<게시글 uuid>';

-- 완전 삭제 (좋아요 기록은 cascade 로 함께 삭제)
delete from public.brag_posts where id = '<게시글 uuid>';

-- 사진 파일 삭제 (Storage → pig-brag → uploads 폴더에서도 지울 수 있음)
delete from storage.objects where bucket_id = 'pig-brag' and name = 'uploads/YYYY/MM/<파일명>.jpg';
*/


-- ----------------------------------------------------------------------------
-- (선택 3) 예시 데이터 지우기
-- ----------------------------------------------------------------------------
/*
delete from public.brag_posts
 where id in (
   '0b7a0c11-1111-4111-8111-000000000001',
   '0b7a0c11-1111-4111-8111-000000000002',
   '0b7a0c11-1111-4111-8111-000000000003',
   '0b7a0c11-1111-4111-8111-000000000004'
 );
*/


-- ----------------------------------------------------------------------------
-- (선택 4) 설정 확인용 한 줄 점검
-- ----------------------------------------------------------------------------
/*
-- 테이블·RLS
select relname, relrowsecurity from pg_class where relname in ('brag_posts', 'brag_likes');

-- 정책 목록
select policyname, tablename, cmd, roles from pg_policies
 where schemaname in ('public', 'storage') and (tablename in ('brag_posts', 'brag_likes', 'objects'))
 order by tablename, policyname;

-- 버킷
select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'pig-brag';
*/
