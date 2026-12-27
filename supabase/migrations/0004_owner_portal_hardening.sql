-- CafeScape — Migration 0004: Owner Portal Verification Workflow, Engagement RPC & Upload Hardening
-- Ensures new listings stay pending until admin approval, upgrades submitter to 'owner' only on approval,
-- exposes aggregate engagement counts without leaking customer PII, and hardens Storage UUID path checks.

-- ---------------------------------------------------------------------------
-- 1. Allow authenticated users to submit a NEW café listing strictly as 'pending'
--    (Admin must approve before it becomes visible or promotes the submitter to 'owner'.)
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "cafes_insert_owner_or_admin" ON public.cafes;
CREATE POLICY "cafes_insert_pending_applicant_or_admin"
  ON public.cafes FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_admin()
    OR (
      owner_id = auth.uid()
      AND verification_status = 'pending'
      AND is_featured = false
      AND verified_by IS NULL
      AND verified_at IS NULL
    )
  );

-- ---------------------------------------------------------------------------
-- 2. Automatically promote 'customer' -> 'owner' ONLY when an admin approves a listing
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.promote_owner_on_cafe_approval()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.verification_status = 'approved'
     AND (OLD.verification_status IS DISTINCT FROM 'approved') THEN
    UPDATE public.profiles
    SET role = 'owner'
    WHERE id = NEW.owner_id
      AND role = 'customer'
      AND is_active = true;

    INSERT INTO public.notifications (user_id, category, title, message, link_path)
    VALUES (
      NEW.owner_id,
      'verification',
      'Café listing approved',
      format('"%s" is now live on CafeScape Jaipur.', NEW.name),
      '/owner'
    );
  ELSIF NEW.verification_status = 'rejected'
        AND (OLD.verification_status IS DISTINCT FROM 'rejected') THEN
    INSERT INTO public.notifications (user_id, category, title, message, link_path)
    VALUES (
      NEW.owner_id,
      'verification',
      'Café listing needs updates',
      format('"%s" was not approved yet. Review the note and resubmit.', NEW.name),
      '/owner/profile'
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_cafes_promote_owner_on_approval ON public.cafes;
CREATE TRIGGER trg_cafes_promote_owner_on_approval
  AFTER UPDATE OF verification_status ON public.cafes
  FOR EACH ROW
  EXECUTE FUNCTION public.promote_owner_on_cafe_approval();

-- ---------------------------------------------------------------------------
-- 3. Controlled resubmission RPC (owner can move ONLY their own 'rejected' listing -> 'pending')
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.resubmit_cafe_for_verification(p_cafe_id UUID)
RETURNS public.cafes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.cafes;
BEGIN
  SELECT * INTO v_row FROM public.cafes WHERE id = p_cafe_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Café listing not found.';
  END IF;

  IF v_row.owner_id <> auth.uid() AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: you do not own this café listing.';
  END IF;

  IF v_row.verification_status <> 'rejected' THEN
    RAISE EXCEPTION 'Only rejected listings can be resubmitted for verification.';
  END IF;

  UPDATE public.cafes
  SET
    verification_status = 'pending',
    rejection_reason = NULL,
    verified_by = NULL,
    verified_at = NULL
  WHERE id = p_cafe_id
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.resubmit_cafe_for_verification(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resubmit_cafe_for_verification(UUID) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. Privacy-safe Owner Engagement RPC (real recorded counts only; no customer PII)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_owner_cafe_engagement(p_cafe_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_favourites_count INTEGER := 0;
  v_review_count INTEGER := 0;
  v_unanswered_reviews INTEGER := 0;
  v_rating_avg NUMERIC(3, 2) := 0;
  v_redemptions_count INTEGER := 0;
  v_active_offers_count INTEGER := 0;
  v_profile_views INTEGER := 0;
  v_map_clicks INTEGER := 0;
  v_offer_clicks INTEGER := 0;
  v_search_hits INTEGER := 0;
  v_rating_breakdown JSONB;
  v_daily_series JSONB;
  v_recent_redemptions JSONB;
BEGIN
  IF NOT (public.owns_cafe(p_cafe_id) OR public.is_admin()) THEN
    RAISE EXCEPTION 'Forbidden: you do not have access to analytics for this café.';
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_favourites_count
  FROM public.favourites f
  WHERE f.cafe_id = p_cafe_id;

  SELECT
    COUNT(*)::INTEGER,
    COALESCE(ROUND(AVG(r.rating)::NUMERIC, 2), 0.00)
  INTO v_review_count, v_rating_avg
  FROM public.reviews r
  WHERE r.cafe_id = p_cafe_id AND r.status = 'published';

  SELECT COUNT(*)::INTEGER INTO v_unanswered_reviews
  FROM public.reviews r
  LEFT JOIN public.review_responses rr ON rr.review_id = r.id
  WHERE r.cafe_id = p_cafe_id AND r.status = 'published' AND rr.id IS NULL;

  SELECT COUNT(*)::INTEGER INTO v_redemptions_count
  FROM public.offer_redemptions ored
  WHERE ored.cafe_id = p_cafe_id AND ored.status = 'redeemed';

  SELECT COUNT(*)::INTEGER INTO v_active_offers_count
  FROM public.offers o
  WHERE o.cafe_id = p_cafe_id AND o.status = 'active' AND o.ends_at > now();

  SELECT
    COALESCE(SUM(a.profile_views), 0)::INTEGER,
    COALESCE(SUM(a.map_clicks), 0)::INTEGER,
    COALESCE(SUM(a.offer_clicks), 0)::INTEGER,
    COALESCE(SUM(a.search_hits), 0)::INTEGER
  INTO v_profile_views, v_map_clicks, v_offer_clicks, v_search_hits
  FROM public.cafe_analytics a
  WHERE a.cafe_id = p_cafe_id
    AND a.metric_date >= CURRENT_DATE - INTERVAL '30 days';

  SELECT COALESCE(jsonb_agg(jsonb_build_object('rating', b.star, 'count', b.cnt) ORDER BY b.star DESC), '[]'::jsonb)
  INTO v_rating_breakdown
  FROM (
    SELECT s.star, COUNT(r.id)::INTEGER AS cnt
    FROM generate_series(1, 5) AS s(star)
    LEFT JOIN public.reviews r
      ON r.cafe_id = p_cafe_id AND r.status = 'published' AND r.rating = s.star
    GROUP BY s.star
  ) b;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'date', to_char(a.metric_date, 'YYYY-MM-DD'),
    'label', to_char(a.metric_date, 'DD Mon'),
    'profileViews', a.profile_views,
    'favouritesAdded', a.favourites_added,
    'mapClicks', a.map_clicks,
    'offerClicks', a.offer_clicks,
    'searchHits', a.search_hits
  ) ORDER BY a.metric_date ASC), '[]'::jsonb)
  INTO v_daily_series
  FROM public.cafe_analytics a
  WHERE a.cafe_id = p_cafe_id
    AND a.metric_date >= CURRENT_DATE - INTERVAL '30 days';

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'offerId', o.id,
    'code', o.code,
    'title', o.title,
    'status', o.status,
    'redemptionCount', COALESCE(rc.cnt, 0)
  ) ORDER BY o.created_at DESC), '[]'::jsonb)
  INTO v_recent_redemptions
  FROM public.offers o
  LEFT JOIN (
    SELECT offer_id, COUNT(*)::INTEGER AS cnt
    FROM public.offer_redemptions
    WHERE status = 'redeemed'
    GROUP BY offer_id
  ) rc ON rc.offer_id = o.id
  WHERE o.cafe_id = p_cafe_id;

  RETURN jsonb_build_object(
    'favouritesCount', v_favourites_count,
    'reviewCount', v_review_count,
    'unansweredReviews', v_unanswered_reviews,
    'ratingAvg', v_rating_avg,
    'redemptionsCount', v_redemptions_count,
    'activeOffersCount', v_active_offers_count,
    'profileViews30d', v_profile_views,
    'mapClicks30d', v_map_clicks,
    'offerClicks30d', v_offer_clicks,
    'searchHits30d', v_search_hits,
    'ratingBreakdown', v_rating_breakdown,
    'dailySeries', v_daily_series,
    'offerStats', v_recent_redemptions
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_owner_cafe_engagement(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_owner_cafe_engagement(UUID) TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. Storage path hardening: verify folder prefix matches strict UUID regex before cast
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "cafe_photos_bucket_owner_insert" ON storage.objects;
CREATE POLICY "cafe_photos_bucket_owner_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'cafe-photos'
    AND (storage.foldername(name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND (
      public.is_admin()
      OR public.owns_cafe(((storage.foldername(name))[1])::uuid)
    )
  );

DROP POLICY IF EXISTS "cafe_photos_bucket_owner_delete" ON storage.objects;
CREATE POLICY "cafe_photos_bucket_owner_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'cafe-photos'
    AND (storage.foldername(name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND (
      public.is_admin()
      OR public.owns_cafe(((storage.foldername(name))[1])::uuid)
    )
  );

DROP POLICY IF EXISTS "verification_docs_delete_own_folder" ON storage.objects;
CREATE POLICY "verification_docs_delete_own_folder"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'verification-docs'
    AND (
      public.is_admin()
      OR (storage.foldername(name))[1] = auth.uid()::text
    )
  );
