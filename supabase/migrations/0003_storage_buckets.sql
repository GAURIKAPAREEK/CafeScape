-- CafeScape — Migration 0003: Supabase Storage Buckets & Policies
-- 1. cafe-photos: public read, owners can upload/delete strictly inside their own cafe_id folder
-- 2. verification-docs: private bucket (FSSAI/GST docs), readable only by uploader owner and admins

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  (
    'cafe-photos',
    'cafe-photos',
    true,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
  ),
  (
    'verification-docs',
    'verification-docs',
    false,
    10485760,
    ARRAY['application/pdf', 'image/jpeg', 'image/png']
  )
ON CONFLICT (id) DO NOTHING;

-- Public read for approved café gallery photos
CREATE POLICY "cafe_photos_bucket_public_read"
  ON storage.objects FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'cafe-photos');

-- Owner writes strictly under <cafe_id>/<filename>
CREATE POLICY "cafe_photos_bucket_owner_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'cafe-photos'
    AND (
      public.is_admin()
      OR public.owns_cafe(((storage.foldername(name))[1])::uuid)
    )
  );

CREATE POLICY "cafe_photos_bucket_owner_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'cafe-photos'
    AND (
      public.is_admin()
      OR public.owns_cafe(((storage.foldername(name))[1])::uuid)
    )
  );

-- Private verification docs: owner uploads under <auth.uid()>/<filename>; owner & admins read
CREATE POLICY "verification_docs_select_owner_or_admin"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'verification-docs'
    AND (
      public.is_admin()
      OR (storage.foldername(name))[1] = auth.uid()::text
    )
  );

CREATE POLICY "verification_docs_insert_own_folder"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'verification-docs'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
