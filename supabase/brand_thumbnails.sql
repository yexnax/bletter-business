-- BLETTER 비즈니스 — 대표 썸네일 이미지 저장소 (additive · 2026-12-24 적용)
-- 프로젝트: jpszwbjqcrklxsxahniy (Supabase)
--
-- 변경 사항
--   1) public.brand_inquiries.thumbnail_url text 컬럼 추가 (기존 데이터 유지, additive)
--   2) Storage 버킷 brand-thumbnails 생성
--      · public read (공개 URL 조회만 허용 — 목록 나열은 RLS SELECT 정책 없음으로 차단)
--      · file_size_limit 5MB (5242880), allowed_mime_types: image/jpeg, image/png, image/webp
--   3) storage.objects 정책: brand-thumbnails 버킷에 INSERT(anon, authenticated)만 허용
--      · SELECT / UPDATE / DELETE 정책 없음 → 덮어쓰기·삭제·목록 나열 차단
--      · 기존 lounge-images 버킷 정책은 건드리지 않음 (모든 정책 bucket_id = 'brand-thumbnails' 로 한정)
--   4) 프런트엔드에는 publishable(anon) 키만 사용 — service_role 등 비밀키 금지
--
-- Supabase Dashboard → SQL Editor 에서 그대로 실행한다 (재실행 안전).

-- 1) brand_inquiries.thumbnail_url (additive)
alter table public.brand_inquiries add column if not exists thumbnail_url text;

-- 2) Storage 버킷 (public read, 5MB, JPG/PNG/WEBP)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('brand-thumbnails', 'brand-thumbnails', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- 3) 업로드(INSERT) 정책만 허용 — anon / authenticated
drop policy if exists "brand_thumbnails_storage_insert_anon" on storage.objects;
create policy "brand_thumbnails_storage_insert_anon"
  on storage.objects for insert
  to anon, authenticated
  with check (bucket_id = 'brand-thumbnails');

-- SELECT / UPDATE / DELETE 정책은 만들지 않는다 (목록 나열·덮어쓰기·삭제 차단).
-- 공개 URL(/storage/v1/object/public/brand-thumbnails/...) 조회는 public 버킷으로 동작한다.
