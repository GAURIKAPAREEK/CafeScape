-- CafeScape — Migration 0007: Security, RLS, Integrity & RPC Hardening
-- Idempotent forward migration addressing strict senior code review findings.
-- Run after 0001..0006.

-- ---------------------------------------------------------------------------
-- 1. Active-user helper & GRANT EXECUTE to anon so RLS never throws 42501
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_active_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.owns_cafe(p_cafe_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.cafes c
    WHERE c.id = p_cafe_id
      AND c.owner_id = auth.uid()
      AND public.is_active_user()
  );
$$;

REVOKE ALL ON FUNCTION public.is_active_user() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_user_role() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_owner_or_admin() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.owns_cafe(UUID) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_active_user() TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Enforce is_active_user() on mutating policies (suspended JWTs blocked)
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "cafes_insert_pending_applicant_or_admin" ON public.cafes;
CREATE POLICY "cafes_insert_pending_applicant_or_admin"
  ON public.cafes FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_admin()
    OR (
      public.is_active_user()
      AND owner_id = auth.uid()
      AND verification_status = 'pending'
      AND is_featured = false
      AND verified_by IS NULL
      AND verified_at IS NULL
    )
  );

DROP POLICY IF EXISTS "favourites_manage_own" ON public.favourites;
CREATE POLICY "favourites_manage_own"
  ON public.favourites FOR ALL
  TO authenticated
  USING (user_id = auth.uid() AND public.is_active_user())
  WITH CHECK (user_id = auth.uid() AND public.is_active_user());

DROP POLICY IF EXISTS "reviews_insert_authenticated_own" ON public.reviews;
CREATE POLICY "reviews_insert_authenticated_own"
  ON public.reviews FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.is_active_user()
    AND status = 'published'
    AND EXISTS (SELECT 1 FROM public.cafes c WHERE c.id = cafe_id AND c.verification_status = 'approved')
  );

-- Prevent users from un-hiding/un-removing/un-flagging moderated reviews
DROP POLICY IF EXISTS "reviews_update_own_or_admin" ON public.reviews;
CREATE POLICY "reviews_update_own_or_admin"
  ON public.reviews FOR UPDATE
  TO authenticated
  USING ((user_id = auth.uid() AND public.is_active_user() AND status = 'published') OR public.is_admin())
  WITH CHECK ((user_id = auth.uid() AND public.is_active_user() AND status = 'published') OR public.is_admin());

DROP POLICY IF EXISTS "reviews_delete_own_or_admin" ON public.reviews;
CREATE POLICY "reviews_delete_own_or_admin"
  ON public.reviews FOR DELETE
  TO authenticated
  USING ((user_id = auth.uid() AND public.is_active_user()) OR public.is_admin());

DROP POLICY IF EXISTS "reports_insert_authenticated_own" ON public.reports;
CREATE POLICY "reports_insert_authenticated_own"
  ON public.reports FOR INSERT
  TO authenticated
  WITH CHECK (reporter_id = auth.uid() AND public.is_active_user() AND status = 'open');

DROP POLICY IF EXISTS "crowd_observations_insert_own" ON public.crowd_observations;
CREATE POLICY "crowd_observations_insert_own"
  ON public.crowd_observations FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.is_active_user()
    AND EXISTS (SELECT 1 FROM public.cafes c WHERE c.id = cafe_id AND c.verification_status = 'approved')
  );

DROP POLICY IF EXISTS "crowd_observations_delete_own_or_admin" ON public.crowd_observations;
CREATE POLICY "crowd_observations_delete_own_or_admin"
  ON public.crowd_observations FOR DELETE
  TO authenticated
  USING ((user_id = auth.uid() AND public.is_active_user()) OR public.is_admin());

DROP POLICY IF EXISTS "search_history_manage_own" ON public.search_history;
CREATE POLICY "search_history_manage_own"
  ON public.search_history FOR ALL
  TO authenticated
  USING (user_id = auth.uid() AND public.is_active_user())
  WITH CHECK (user_id = auth.uid() AND public.is_active_user());

DROP POLICY IF EXISTS "user_preferences_manage_own" ON public.user_preferences;
CREATE POLICY "user_preferences_manage_own"
  ON public.user_preferences FOR ALL
  TO authenticated
  USING ((user_id = auth.uid() AND public.is_active_user()) OR public.is_admin())
  WITH CHECK ((user_id = auth.uid() AND public.is_active_user()) OR public.is_admin());

-- ---------------------------------------------------------------------------
-- 3. Restrict sensitive compliance/KYC columns on public.cafes from anon
--    + SECURITY DEFINER visibility helper so child RLS policies never read owner_id as anon
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_cafe_visible(p_cafe_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.cafes c
    WHERE c.id = p_cafe_id
      AND (
        c.verification_status = 'approved'
        OR c.owner_id = auth.uid()
        OR public.is_admin()
      )
  );
$$;

REVOKE ALL ON FUNCTION public.is_cafe_visible(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_cafe_visible(UUID) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.is_cafe_approved(p_cafe_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.cafes c
    WHERE c.id = p_cafe_id AND c.verification_status = 'approved'
  );
$$;

REVOKE ALL ON FUNCTION public.is_cafe_approved(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_cafe_approved(UUID) TO anon, authenticated;

REVOKE SELECT ON public.cafes FROM anon;
GRANT SELECT (
  id, slug, name, description, locality, address, pin_code,
  latitude, longitude, location, phone, website_url, opening_hours,
  price_for_two_inr, categories, rating_avg, review_count,
  verification_status, is_featured, created_at, updated_at
) ON public.cafes TO anon;

-- Replace child SELECT policies referencing cafes.owner_id directly
DROP POLICY IF EXISTS "cafe_photos_select_visible" ON public.cafe_photos;
CREATE POLICY "cafe_photos_select_visible"
  ON public.cafe_photos FOR SELECT TO anon, authenticated
  USING (public.is_cafe_visible(cafe_id));

DROP POLICY IF EXISTS "menu_categories_select_visible" ON public.menu_categories;
CREATE POLICY "menu_categories_select_visible"
  ON public.menu_categories FOR SELECT TO anon, authenticated
  USING (public.is_cafe_visible(cafe_id));

DROP POLICY IF EXISTS "cafe_menus_select_visible" ON public.cafe_menus;
CREATE POLICY "cafe_menus_select_visible"
  ON public.cafe_menus FOR SELECT TO anon, authenticated
  USING (public.is_cafe_visible(cafe_id));

DROP POLICY IF EXISTS "cafe_facilities_select_visible" ON public.cafe_facilities;
CREATE POLICY "cafe_facilities_select_visible"
  ON public.cafe_facilities FOR SELECT TO anon, authenticated
  USING (public.is_cafe_visible(cafe_id));

DROP POLICY IF EXISTS "offers_select_active_or_owner_admin" ON public.offers;
CREATE POLICY "offers_select_active_or_owner_admin"
  ON public.offers FOR SELECT TO anon, authenticated
  USING (
    (status = 'active' AND starts_at <= now() AND ends_at > now() AND public.is_cafe_approved(cafe_id))
    OR public.owns_cafe(cafe_id)
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "crowd_observations_select_public" ON public.crowd_observations;
CREATE POLICY "crowd_observations_select_public"
  ON public.crowd_observations FOR SELECT TO anon, authenticated
  USING (public.is_cafe_approved(cafe_id) OR public.owns_cafe(cafe_id) OR public.is_admin());

-- ---------------------------------------------------------------------------
-- 4. Fix owner resubmission RPC vs protect_cafe_verification_fields trigger
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.protect_cafe_verification_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_role public.user_role;
BEGIN
  IF current_setting('role', true) = 'service_role' OR auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT role INTO v_caller_role
  FROM public.profiles
  WHERE id = auth.uid() AND is_active = true;

  -- Allow controlled transition strictly from resubmit_cafe_for_verification()
  IF TG_OP = 'UPDATE'
     AND current_setting('cafescape.allow_resubmit', true) = 'true'
     AND OLD.verification_status = 'rejected'
     AND NEW.verification_status = 'pending'
     AND NEW.owner_id = OLD.owner_id
     AND NEW.is_featured = OLD.is_featured THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' AND COALESCE(v_caller_role::TEXT, '') <> 'admin' THEN
    NEW.verification_status := 'pending';
    NEW.verified_by := NULL;
    NEW.verified_at := NULL;
    NEW.is_featured := false;
    NEW.owner_id := auth.uid();
  END IF;

  IF TG_OP = 'UPDATE' AND COALESCE(v_caller_role::TEXT, '') <> 'admin' THEN
    IF NEW.verification_status IS DISTINCT FROM OLD.verification_status
       OR NEW.verified_by IS DISTINCT FROM OLD.verified_by
       OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
       OR NEW.is_featured IS DISTINCT FROM OLD.is_featured
       OR NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
      RAISE EXCEPTION 'Forbidden: only authorized administrators can change verification status, featured state, or owner.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.resubmit_cafe_for_verification(p_cafe_id UUID)
RETURNS public.cafes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.cafes;
BEGIN
  IF NOT public.is_active_user() THEN
    RAISE EXCEPTION 'Forbidden: account is inactive.';
  END IF;

  SELECT * INTO v_row FROM public.cafes WHERE id = p_cafe_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Café listing not found.';
  END IF;

  IF v_row.owner_id <> auth.uid() AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: you do not own this café listing.';
  END IF;

  IF v_row.verification_status <> 'rejected' THEN
    RAISE EXCEPTION 'Only rejected listings can be resubmitted for verification.';
  END IF;

  PERFORM set_config('cafescape.allow_resubmit', 'true', true);
  UPDATE public.cafes
  SET
    verification_status = 'pending',
    rejection_reason = NULL,
    verified_by = NULL,
    verified_at = NULL
  WHERE id = p_cafe_id
  RETURNING * INTO v_row;
  PERFORM set_config('cafescape.allow_resubmit', '', true);

  RETURN v_row;
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. Prevent owners from un-flagging admin-flagged offers & cap % discount
-- ---------------------------------------------------------------------------
DO $$ BEGIN
  ALTER TABLE public.offers
    ADD CONSTRAINT chk_offers_percentage_max_100
    CHECK (discount_type <> 'percentage' OR discount_value <= 100) NOT VALID;
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;

CREATE OR REPLACE FUNCTION public.protect_flagged_offers()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_setting('role', true) = 'service_role' OR public.is_admin() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' AND NEW.status = 'flagged' THEN
    NEW.status := 'draft';
  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'flagged' AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'Forbidden: flagged offers can only be modified by an administrator.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_offers_protect_flagged ON public.offers;
CREATE TRIGGER trg_offers_protect_flagged
  BEFORE INSERT OR UPDATE ON public.offers
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_flagged_offers();

-- ---------------------------------------------------------------------------
-- 6. Cross-tenant composite FKs on review_responses and cafe_menus
-- ---------------------------------------------------------------------------
DO $$ BEGIN
  ALTER TABLE public.reviews ADD CONSTRAINT uq_reviews_id_cafe UNIQUE (id, cafe_id);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE public.review_responses
    ADD CONSTRAINT fk_review_responses_review_cafe
    FOREIGN KEY (review_id, cafe_id) REFERENCES public.reviews(id, cafe_id) ON DELETE CASCADE NOT VALID;
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE public.menu_categories ADD CONSTRAINT uq_menu_categories_id_cafe UNIQUE (id, cafe_id);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE public.cafe_menus
    ADD CONSTRAINT fk_cafe_menus_cat_cafe
    FOREIGN KEY (menu_category_id, cafe_id) REFERENCES public.menu_categories(id, cafe_id)
    ON DELETE SET NULL (menu_category_id) NOT VALID;
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;

-- ---------------------------------------------------------------------------
-- 7. Atomic offer redemption RPC enforcing max_redemptions & parent approval
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "offer_redemptions_insert_own_active_offer" ON public.offer_redemptions;

CREATE OR REPLACE FUNCTION public.redeem_offer(p_offer_id UUID)
RETURNS public.offer_redemptions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_offer public.offers;
  v_cafe_status public.verification_status;
  v_existing public.offer_redemptions;
  v_used INTEGER;
  v_row public.offer_redemptions;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_active_user() THEN
    RAISE EXCEPTION 'Forbidden: active authenticated account required.';
  END IF;

  SELECT * INTO v_offer FROM public.offers WHERE id = p_offer_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Offer not found.';
  END IF;

  SELECT verification_status INTO v_cafe_status FROM public.cafes WHERE id = v_offer.cafe_id;
  IF v_cafe_status <> 'approved' THEN
    RAISE EXCEPTION 'Offer is not available for an unapproved café.';
  END IF;

  IF v_offer.status <> 'active' OR v_offer.starts_at > now() OR v_offer.ends_at <= now() THEN
    RAISE EXCEPTION 'This offer is not currently active.';
  END IF;

  SELECT * INTO v_existing
  FROM public.offer_redemptions
  WHERE offer_id = p_offer_id AND user_id = auth.uid();
  IF FOUND THEN
    RETURN v_existing;
  END IF;

  IF v_offer.max_redemptions IS NOT NULL THEN
    SELECT COUNT(*)::INTEGER INTO v_used
    FROM public.offer_redemptions
    WHERE offer_id = p_offer_id AND status = 'redeemed';
    IF v_used >= v_offer.max_redemptions THEN
      RAISE EXCEPTION 'This offer has reached its maximum redemption limit.';
    END IF;
  END IF;

  INSERT INTO public.offer_redemptions (offer_id, user_id, cafe_id, status)
  VALUES (p_offer_id, auth.uid(), v_offer.cafe_id, 'redeemed')
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.redeem_offer(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.redeem_offer(UUID) TO authenticated;

-- ---------------------------------------------------------------------------
-- 8. Lock notifications updates strictly to read_at for non-admins
-- ---------------------------------------------------------------------------
REVOKE UPDATE ON public.notifications FROM authenticated;
GRANT UPDATE (read_at) ON public.notifications TO authenticated;

-- ---------------------------------------------------------------------------
-- 9. Privacy-safe public author display names for published reviews (capped at 200 IDs)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_public_author_names(p_user_ids UUID[])
RETURNS TABLE (user_id UUID, full_name TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p.id AS user_id, p.full_name
  FROM public.profiles p
  WHERE p.id = ANY(p_user_ids[1:200])
    AND EXISTS (
      SELECT 1 FROM public.reviews r
      WHERE r.user_id = p.id
        AND (r.status = 'published' OR public.is_admin() OR public.owns_cafe(r.cafe_id))
    );
$$;

REVOKE ALL ON FUNCTION public.get_public_author_names(UUID[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_author_names(UUID[]) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- 10. Atomic cover photo swap RPC
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_cafe_cover_photo(p_cafe_id UUID, p_photo_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT (public.owns_cafe(p_cafe_id) OR public.is_admin()) THEN
    RAISE EXCEPTION 'Forbidden: you do not own this café listing.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.cafe_photos WHERE id = p_photo_id AND cafe_id = p_cafe_id) THEN
    RAISE EXCEPTION 'Photo not found for this café.';
  END IF;

  UPDATE public.cafe_photos SET is_cover = false WHERE cafe_id = p_cafe_id AND is_cover = true;
  UPDATE public.cafe_photos SET is_cover = true WHERE id = p_photo_id AND cafe_id = p_cafe_id;
END;
$$;

REVOKE ALL ON FUNCTION public.set_cafe_cover_photo(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_cafe_cover_photo(UUID, UUID) TO authenticated;

-- ---------------------------------------------------------------------------
-- 11. Harden admin RPCs & audit log TRUNCATE privilege
-- ---------------------------------------------------------------------------
REVOKE TRUNCATE ON public.admin_actions FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_cafe_featured(
  p_cafe_id UUID,
  p_is_featured BOOLEAN
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_name TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: administrator authorization required.';
  END IF;

  UPDATE public.cafes
  SET is_featured = p_is_featured
  WHERE id = p_cafe_id
    AND (NOT p_is_featured OR verification_status = 'approved')
  RETURNING name INTO v_name;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Approved café listing not found (only approved cafés can be featured).';
  END IF;

  INSERT INTO public.admin_actions (admin_id, action_type, target_table, target_id, reason, metadata)
  VALUES (
    auth.uid(),
    CASE WHEN p_is_featured THEN 'feature_cafe' ELSE 'unfeature_cafe' END,
    'cafes',
    p_cafe_id,
    '',
    jsonb_build_object('cafe_name', v_name, 'is_featured', p_is_featured)
  );
END;
$$;

-- Tighten 'restored' transition in admin_review_cafe_listing
CREATE OR REPLACE FUNCTION public.admin_review_cafe_listing(
  p_cafe_id UUID,
  p_decision TEXT,
  p_note TEXT DEFAULT ''
)
RETURNS public.cafes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.cafes;
  v_clean_note TEXT := trim(COALESCE(p_note, ''));
  v_next_status public.verification_status;
  v_action_type TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: administrator authorization required.';
  END IF;

  SELECT * INTO v_row FROM public.cafes WHERE id = p_cafe_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Café listing not found.';
  END IF;

  CASE p_decision
    WHEN 'approved' THEN
      v_next_status := 'approved';
      v_action_type := 'approve_cafe';
    WHEN 'rejected' THEN
      IF char_length(v_clean_note) < 5 THEN
        RAISE EXCEPTION 'A rejection reason (at least 5 characters) is required.';
      END IF;
      v_next_status := 'rejected';
      v_action_type := 'reject_cafe';
    WHEN 'correction_requested' THEN
      IF char_length(v_clean_note) < 5 THEN
        RAISE EXCEPTION 'Specify what corrections the owner should make (at least 5 characters).';
      END IF;
      v_next_status := 'rejected';
      v_action_type := 'request_cafe_corrections';
    WHEN 'suspended' THEN
      IF char_length(v_clean_note) < 5 THEN
        RAISE EXCEPTION 'A suspension reason (at least 5 characters) is required.';
      END IF;
      v_next_status := 'suspended';
      v_action_type := 'suspend_cafe';
    WHEN 'restored' THEN
      IF v_row.verification_status NOT IN ('rejected', 'suspended') THEN
        RAISE EXCEPTION 'Only rejected or suspended listings can be restored.';
      END IF;
      v_next_status := 'approved';
      v_action_type := 'restore_cafe';
    ELSE
      RAISE EXCEPTION 'Invalid decision "%".', p_decision;
  END CASE;

  UPDATE public.cafes
  SET
    verification_status = v_next_status,
    verified_by = auth.uid(),
    verified_at = CASE WHEN v_next_status = 'approved' THEN now() ELSE verified_at END,
    is_featured = CASE WHEN v_next_status <> 'approved' THEN false ELSE is_featured END,
    rejection_reason = CASE
      WHEN v_next_status IN ('rejected', 'suspended') THEN v_clean_note
      ELSE NULL
    END
  WHERE id = p_cafe_id
  RETURNING * INTO v_row;

  INSERT INTO public.admin_actions (admin_id, action_type, target_table, target_id, reason, metadata)
  VALUES (
    auth.uid(),
    v_action_type,
    'cafes',
    p_cafe_id,
    v_clean_note,
    jsonb_build_object('cafe_name', v_row.name, 'decision', p_decision, 'new_status', v_next_status)
  );

  IF p_decision IN ('suspended', 'correction_requested') THEN
    INSERT INTO public.notifications (user_id, category, title, message, link_path)
    VALUES (
      v_row.owner_id,
      'verification',
      CASE WHEN p_decision = 'suspended' THEN 'Listing suspended' ELSE 'Corrections requested for listing' END,
      format('"%s": %s', v_row.name, v_clean_note),
      '/owner/profile'
    );
  END IF;

  RETURN v_row;
END;
$$;

-- ---------------------------------------------------------------------------
-- 12. Escape ILIKE wildcards in cafes_within_radius
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cafes_within_radius(
  p_lat DOUBLE PRECISION,
  p_lng DOUBLE PRECISION,
  p_radius_km DOUBLE PRECISION DEFAULT 15,
  p_locality TEXT DEFAULT NULL,
  p_query TEXT DEFAULT NULL,
  p_category TEXT DEFAULT NULL,
  p_max_price INTEGER DEFAULT NULL,
  p_min_rating NUMERIC DEFAULT NULL,
  p_include_unverified BOOLEAN DEFAULT false,
  p_limit INTEGER DEFAULT 100
)
RETURNS TABLE (
  id UUID,
  slug TEXT,
  name TEXT,
  description TEXT,
  locality TEXT,
  address TEXT,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  price_for_two_inr INTEGER,
  categories TEXT[],
  rating_avg NUMERIC,
  review_count INTEGER,
  verification_status public.verification_status,
  opening_hours JSONB,
  distance_km DOUBLE PRECISION
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
AS $$
DECLARE
  v_origin geography;
  v_radius_m DOUBLE PRECISION;
  v_safe_limit INTEGER;
  v_loc_pattern TEXT;
  v_q_pattern TEXT;
BEGIN
  IF p_lat IS NULL OR p_lng IS NULL
     OR p_lat < 26.50 OR p_lat > 27.30
     OR p_lng < 75.40 OR p_lng > 76.20 THEN
    RAISE EXCEPTION 'Search origin must be within the Jaipur service area (lat 26.50..27.30, lng 75.40..76.20).';
  END IF;

  v_radius_m := GREATEST(0.5, LEAST(COALESCE(p_radius_km, 15), 80)) * 1000.0;
  v_safe_limit := GREATEST(1, LEAST(COALESCE(p_limit, 100), 250));
  v_origin := ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography;

  IF p_locality IS NOT NULL AND trim(p_locality) <> '' THEN
    v_loc_pattern := '%' || replace(replace(replace(trim(p_locality), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  END IF;
  IF p_query IS NOT NULL AND trim(p_query) <> '' THEN
    v_q_pattern := '%' || replace(replace(replace(trim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  END IF;

  RETURN QUERY
  SELECT
    c.id,
    c.slug,
    c.name,
    c.description,
    c.locality,
    c.address,
    c.latitude,
    c.longitude,
    c.price_for_two_inr,
    c.categories,
    c.rating_avg,
    c.review_count,
    c.verification_status,
    c.opening_hours,
    ROUND((ST_Distance(c.location, v_origin) / 1000.0)::numeric, 2)::double precision AS distance_km
  FROM public.cafes c
  WHERE c.location IS NOT NULL
    AND ST_DWithin(c.location, v_origin, v_radius_m)
    AND (
      c.verification_status = 'approved'
      OR (
        p_include_unverified = true
        AND public.is_cafe_visible(c.id)
      )
    )
    AND (v_loc_pattern IS NULL OR c.locality ILIKE v_loc_pattern ESCAPE '\')
    AND (
      v_q_pattern IS NULL
      OR c.name ILIKE v_q_pattern ESCAPE '\'
      OR c.locality ILIKE v_q_pattern ESCAPE '\'
      OR c.description ILIKE v_q_pattern ESCAPE '\'
    )
    AND (p_category IS NULL OR trim(p_category) = '' OR c.categories @> ARRAY[trim(p_category)])
    AND (p_max_price IS NULL OR c.price_for_two_inr <= p_max_price)
    AND (p_min_rating IS NULL OR c.rating_avg >= p_min_rating)
  ORDER BY distance_km ASC, c.rating_avg DESC
  LIMIT v_safe_limit;
END;
$$;

-- ---------------------------------------------------------------------------
-- 13. Require is_active_user() on verification-docs Storage mutations
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "verification_docs_insert_own_folder" ON storage.objects;
CREATE POLICY "verification_docs_insert_own_folder"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'verification-docs'
    AND public.is_active_user()
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS "verification_docs_delete_own_folder" ON storage.objects;
CREATE POLICY "verification_docs_delete_own_folder"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'verification-docs'
    AND (
      public.is_admin()
      OR (public.is_active_user() AND (storage.foldername(name))[1] = auth.uid()::text)
    )
  );

-- ---------------------------------------------------------------------------
-- 14. Prevent admins from suspending other administrator accounts
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_set_user_active(
  p_user_id UUID,
  p_is_active BOOLEAN,
  p_reason TEXT DEFAULT ''
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_email TEXT;
  v_target_role public.user_role;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: administrator authorization required.';
  END IF;

  IF p_user_id = auth.uid() AND NOT p_is_active THEN
    RAISE EXCEPTION 'Administrators cannot suspend their own account.';
  END IF;

  SELECT email, role INTO v_email, v_target_role
  FROM public.profiles
  WHERE id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User profile not found.';
  END IF;

  IF v_target_role = 'admin' AND NOT p_is_active THEN
    RAISE EXCEPTION 'Administrator accounts cannot be suspended from the console.';
  END IF;

  UPDATE public.profiles
  SET is_active = p_is_active
  WHERE id = p_user_id;

  INSERT INTO public.admin_actions (admin_id, action_type, target_table, target_id, reason, metadata)
  VALUES (
    auth.uid(),
    CASE WHEN p_is_active THEN 'reactivate_user' ELSE 'suspend_user' END,
    'profiles',
    p_user_id,
    trim(COALESCE(p_reason, '')),
    jsonb_build_object('email', v_email, 'is_active', p_is_active)
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 15. Validate added constraints against existing rows (safe if data is clean)
-- ---------------------------------------------------------------------------
DO $$ BEGIN
  ALTER TABLE public.offers VALIDATE CONSTRAINT chk_offers_percentage_max_100;
EXCEPTION WHEN check_violation THEN
  RAISE NOTICE 'Skipped VALIDATE CONSTRAINT chk_offers_percentage_max_100 due to existing invalid row(s).';
END $$;

DO $$ BEGIN
  ALTER TABLE public.review_responses VALIDATE CONSTRAINT fk_review_responses_review_cafe;
EXCEPTION WHEN foreign_key_violation THEN
  RAISE NOTICE 'Skipped VALIDATE CONSTRAINT fk_review_responses_review_cafe due to existing orphan row(s).';
END $$;

DO $$ BEGIN
  ALTER TABLE public.cafe_menus VALIDATE CONSTRAINT fk_cafe_menus_cat_cafe;
EXCEPTION WHEN foreign_key_violation THEN
  RAISE NOTICE 'Skipped VALIDATE CONSTRAINT fk_cafe_menus_cat_cafe due to existing orphan row(s).';
END $$;

-- ---------------------------------------------------------------------------
-- 16. Explicitly revoke EXECUTE from anon on owner/admin/auth-only RPCs
--     (Supabase default privileges grant EXECUTE to anon directly, not just PUBLIC)
-- ---------------------------------------------------------------------------
REVOKE EXECUTE ON FUNCTION public.admin_review_cafe_listing(UUID, TEXT, TEXT) FROM anon;
REVOKE EXECUTE ON FUNCTION public.admin_set_cafe_featured(UUID, BOOLEAN) FROM anon;
REVOKE EXECUTE ON FUNCTION public.admin_moderate_review(UUID, public.review_status, TEXT) FROM anon;
REVOKE EXECUTE ON FUNCTION public.admin_resolve_report(UUID, public.report_status, TEXT) FROM anon;
REVOKE EXECUTE ON FUNCTION public.admin_moderate_offer(UUID, public.offer_status, TEXT) FROM anon;
REVOKE EXECUTE ON FUNCTION public.admin_set_user_active(UUID, BOOLEAN, TEXT) FROM anon;
REVOKE EXECUTE ON FUNCTION public.admin_get_platform_analytics() FROM anon;
REVOKE EXECUTE ON FUNCTION public.resubmit_cafe_for_verification(UUID) FROM anon;
REVOKE EXECUTE ON FUNCTION public.get_owner_cafe_engagement(UUID) FROM anon;
REVOKE EXECUTE ON FUNCTION public.redeem_offer(UUID) FROM anon;
REVOKE EXECUTE ON FUNCTION public.set_cafe_cover_photo(UUID, UUID) FROM anon;
