-- BLETTER 비즈니스 — 광고주 캠페인 등록 신청 접수 테이블
-- 프로젝트: jpszwbjqcrklxsxahniy (Supabase) · 2026-12-23 적용
--
-- 보안 원칙
--   · RLS 활성화
--   · anon / authenticated 는 INSERT 만 허용 (SELECT / UPDATE / DELETE 권한 없음)
--   · INSERT 정책은 anon, authenticated 대상 with check (true)
--   · 프런트엔드에는 publishable(anon) 키만 사용 — service_role 등 비밀키 금지
--
-- Supabase Dashboard → SQL Editor 에서 그대로 실행한다.

create table if not exists public.brand_inquiries (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  status text not null default 'new',
  brand_name text not null,
  contact_name text,
  email text,
  phone text,
  channels text[] default '{}',
  campaign_type text,
  budget_text text,
  mission text,
  payload jsonb default '{}'::jsonb
);

-- 1) RLS 활성화
alter table public.brand_inquiries enable row level security;

-- 2) 권한: INSERT만 부여 (Supabase 기본 부여 권한을 모두 회수한 뒤 INSERT만)
revoke all on public.brand_inquiries from anon, authenticated;
grant insert on public.brand_inquiries to anon, authenticated;

-- 3) INSERT 정책만 허용 (SELECT / UPDATE / DELETE 정책 없음)
drop policy if exists "brand_inquiries_insert_anon" on public.brand_inquiries;
create policy "brand_inquiries_insert_anon"
  on public.brand_inquiries for insert
  to anon, authenticated
  with check (true);

-- 4) 대표 썸네일 이미지 URL (2026-12-24 additive — 버킷·Storage 정책은 brand_thumbnails.sql 참고)
alter table public.brand_inquiries add column if not exists thumbnail_url text;
