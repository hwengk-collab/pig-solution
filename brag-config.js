/* ==========================================================================
   돈가랩 · 🐷 전국 돼지 자랑 — Supabase 연결 설정 (brag-config.js)
   --------------------------------------------------------------------------
   · supabaseUrl / supabaseAnonKey : Supabase 프로젝트의 Project URL 과
     **Publishable key (sb_publishable_…)** 입니다. (anon public key 자리)
     → 이 값은 브라우저에 공개되어도 되는 키입니다. 데이터 보호는
       docs/supabase-pig-brag-schema.sql 의 RLS 정책이 담당합니다.
   · service_role / sb_secret_… 키는 **절대 여기에 넣지 마세요**.
   · 두 값이 비어 있으면 brag.js 가 자동으로 데모 모드(예시 데이터)로 동작합니다.
   · bucket : 사진을 저장하는 Supabase Storage 버킷 이름 (SQL 이 만들어 줌)
   ========================================================================== */
window.BRAG_CONFIG = {
  supabaseUrl: 'https://nfvicmfrkkacvyukpgox.supabase.co',
  supabaseAnonKey: 'sb_publishable_Dlw-iUP10yLPLXLI6mwQOg__Udjte6S',
  bucket: 'pig-brag'
};
