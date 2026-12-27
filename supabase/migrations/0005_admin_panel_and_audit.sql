-- CafeScape — Migration 0005: Admin Panel Reference Tables, Strict Admin RPCs & Immutable Audit Logging
-- Every administrative mutation checks public.is_admin() server-side inside PostgreSQL and writes an
-- immutable record to public.admin_actions identifying who performed the operation.

-- ---------------------------------------------------------------------------
-- 1. Admin-Managed Taxonomy Tables: cafe_categories & jaipur_localities
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cafe_categories (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL UNIQUE CHECK (char_length(trim(name)) >= 2 AND char_length(name) <= 80),
  slug        TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  description TEXT NOT NULL DEFAULT '',
  icon_name   TEXT NOT NULL DEFAULT 'coffee',
  sort_order  INTEGER NOT NULL DEFAULT 0,
  is_active   BOOLEAN NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.jaipur_localities (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL UNIQUE CHECK (char_length(trim(name)) >= 2 AND char_length(name) <= 80),
  slug        TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  pin_code    TEXT NOT NULL CHECK (pin_code ~ '^302[0-9]{3}$'),
  description TEXT NOT NULL DEFAULT '',
  latitude    DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN 26.5 AND 27.3),
  longitude   DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN 75.4 AND 76.2),
  is_active   BOOLEAN NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_cafe_categories_updated_at ON public.cafe_categories;
CREATE TRIGGER trg_cafe_categories_updated_at
  BEFORE UPDATE ON public.cafe_categories
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_jaipur_localities_updated_at ON public.jaipur_localities;
CREATE TRIGGER trg_jaipur_localities_updated_at
  BEFORE UPDATE ON public.jaipur_localities
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.cafe_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.jaipur_localities ENABLE ROW LEVEL SECURITY;

-- Public read for active reference taxonomy; admins read all and write
CREATE POLICY "cafe_categories_public_read"
  ON public.cafe_categories FOR SELECT
  TO anon, authenticated
  USING (is_active = true OR public.is_admin());

CREATE POLICY "cafe_categories_admin_write"
  ON public.cafe_categories FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE POLICY "jaipur_localities_public_read"
  ON public.jaipur_localities FOR SELECT
  TO anon, authenticated
  USING (is_active = true OR public.is_admin());

CREATE POLICY "jaipur_localities_admin_write"
  ON public.jaipur_localities FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ---------------------------------------------------------------------------
-- 2. Admin-Only Authorized RPCs (reject customers & owners; append admin_actions)
-- ---------------------------------------------------------------------------

-- 2a. Review, approve, reject, request corrections, suspend, or restore café listings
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

  SELECT * INTO v_row FROM public.cafes WHERE id = p_cafe_id;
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

-- 2b. Toggle featured status for an approved listing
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
  RETURNING name INTO v_name;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Café listing not found.';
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

-- 2c. Moderate a customer review
CREATE OR REPLACE FUNCTION public.admin_moderate_review(
  p_review_id UUID,
  p_status public.review_status,
  p_reason TEXT DEFAULT ''
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_clean_reason TEXT := trim(COALESCE(p_reason, ''));
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: administrator authorization required.';
  END IF;

  UPDATE public.reviews
  SET status = p_status
  WHERE id = p_review_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Review not found.';
  END IF;

  INSERT INTO public.admin_actions (admin_id, action_type, target_table, target_id, reason, metadata)
  VALUES (
    auth.uid(),
    'moderate_review',
    'reviews',
    p_review_id,
    v_clean_reason,
    jsonb_build_object('new_status', p_status)
  );
END;
$$;

-- 2d. Resolve or dismiss a moderation report
CREATE OR REPLACE FUNCTION public.admin_resolve_report(
  p_report_id UUID,
  p_status public.report_status,
  p_note TEXT DEFAULT ''
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_clean_note TEXT := trim(COALESCE(p_note, ''));
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: administrator authorization required.';
  END IF;

  UPDATE public.reports
  SET
    status = p_status,
    resolved_by = auth.uid(),
    resolution_note = NULLIF(v_clean_note, ''),
    resolved_at = now()
  WHERE id = p_report_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Report not found.';
  END IF;

  INSERT INTO public.admin_actions (admin_id, action_type, target_table, target_id, reason, metadata)
  VALUES (
    auth.uid(),
    'resolve_report',
    'reports',
    p_report_id,
    v_clean_note,
    jsonb_build_object('new_status', p_status)
  );
END;
$$;

-- 2e. Moderate a café offer
CREATE OR REPLACE FUNCTION public.admin_moderate_offer(
  p_offer_id UUID,
  p_status public.offer_status,
  p_reason TEXT DEFAULT ''
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_code TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: administrator authorization required.';
  END IF;

  UPDATE public.offers
  SET status = p_status
  WHERE id = p_offer_id
  RETURNING code INTO v_code;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Offer not found.';
  END IF;

  INSERT INTO public.admin_actions (admin_id, action_type, target_table, target_id, reason, metadata)
  VALUES (
    auth.uid(),
    'moderate_offer',
    'offers',
    p_offer_id,
    trim(COALESCE(p_reason, '')),
    jsonb_build_object('offer_code', v_code, 'new_status', p_status)
  );
END;
$$;

-- 2f. Suspend or reactivate a customer or owner account (prevents self-lockout)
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
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: administrator authorization required.';
  END IF;

  IF p_user_id = auth.uid() AND NOT p_is_active THEN
    RAISE EXCEPTION 'Administrators cannot suspend their own account.';
  END IF;

  UPDATE public.profiles
  SET is_active = p_is_active
  WHERE id = p_user_id
  RETURNING email INTO v_email;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'User profile not found.';
  END IF;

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

-- 2g. Real platform-wide analytics (actual database counts only)
CREATE OR REPLACE FUNCTION public.admin_get_platform_analytics()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_pending_cafes INTEGER;
  v_approved_cafes INTEGER;
  v_rejected_cafes INTEGER;
  v_suspended_cafes INTEGER;
  v_total_customers INTEGER;
  v_total_owners INTEGER;
  v_open_reports INTEGER;
  v_published_reviews INTEGER;
  v_flagged_reviews INTEGER;
  v_active_offers INTEGER;
  v_total_redemptions INTEGER;
  v_total_favourites INTEGER;
  v_cafes_by_locality JSONB;
  v_cafes_by_status JSONB;
  v_monthly_verifications JSONB;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: administrator authorization required.';
  END IF;

  SELECT COUNT(*)::INTEGER INTO v_pending_cafes FROM public.cafes WHERE verification_status = 'pending';
  SELECT COUNT(*)::INTEGER INTO v_approved_cafes FROM public.cafes WHERE verification_status = 'approved';
  SELECT COUNT(*)::INTEGER INTO v_rejected_cafes FROM public.cafes WHERE verification_status = 'rejected';
  SELECT COUNT(*)::INTEGER INTO v_suspended_cafes FROM public.cafes WHERE verification_status = 'suspended';

  SELECT COUNT(*)::INTEGER INTO v_total_customers FROM public.profiles WHERE role = 'customer';
  SELECT COUNT(*)::INTEGER INTO v_total_owners FROM public.profiles WHERE role = 'owner';

  SELECT COUNT(*)::INTEGER INTO v_open_reports FROM public.reports WHERE status IN ('open', 'in_review');
  SELECT COUNT(*)::INTEGER INTO v_published_reviews FROM public.reviews WHERE status = 'published';
  SELECT COUNT(*)::INTEGER INTO v_flagged_reviews FROM public.reviews WHERE status = 'flagged';

  SELECT COUNT(*)::INTEGER INTO v_active_offers FROM public.offers WHERE status = 'active' AND ends_at > now();
  SELECT COUNT(*)::INTEGER INTO v_total_redemptions FROM public.offer_redemptions WHERE status = 'redeemed';
  SELECT COUNT(*)::INTEGER INTO v_total_favourites FROM public.favourites;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('locality', x.locality, 'count', x.cnt) ORDER BY x.cnt DESC), '[]'::jsonb)
  INTO v_cafes_by_locality
  FROM (
    SELECT locality, COUNT(*)::INTEGER AS cnt
    FROM public.cafes
    GROUP BY locality
    ORDER BY cnt DESC
    LIMIT 10
  ) x;

  SELECT jsonb_build_array(
    jsonb_build_object('status', 'Pending', 'count', v_pending_cafes),
    jsonb_build_object('status', 'Approved', 'count', v_approved_cafes),
    jsonb_build_object('status', 'Rejected', 'count', v_rejected_cafes),
    jsonb_build_object('status', 'Suspended', 'count', v_suspended_cafes)
  ) INTO v_cafes_by_status;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'label', m.label,
    'value', m.approved_cnt,
    'secondary', m.rejected_cnt
  ) ORDER BY m.month_start ASC), '[]'::jsonb)
  INTO v_monthly_verifications
  FROM (
    SELECT
      date_trunc('month', a.created_at) AS month_start,
      to_char(date_trunc('month', a.created_at), 'Mon YY') AS label,
      COUNT(*) FILTER (WHERE a.action_type = 'approve_cafe')::INTEGER AS approved_cnt,
      COUNT(*) FILTER (WHERE a.action_type IN ('reject_cafe', 'request_cafe_corrections'))::INTEGER AS rejected_cnt
    FROM public.admin_actions a
    WHERE a.target_table = 'cafes'
      AND a.created_at >= now() - INTERVAL '6 months'
    GROUP BY 1, 2
  ) m;

  RETURN jsonb_build_object(
    'pendingCafes', v_pending_cafes,
    'approvedCafes', v_approved_cafes,
    'rejectedCafes', v_rejected_cafes,
    'suspendedCafes', v_suspended_cafes,
    'totalCustomers', v_total_customers,
    'totalOwners', v_total_owners,
    'openReports', v_open_reports,
    'publishedReviews', v_published_reviews,
    'flaggedReviews', v_flagged_reviews,
    'activeOffers', v_active_offers,
    'totalRedemptions', v_total_redemptions,
    'totalFavourites', v_total_favourites,
    'cafesByLocality', v_cafes_by_locality,
    'cafesByStatus', v_cafes_by_status,
    'monthlyVerifications', v_monthly_verifications
  );
END;
$$;

-- Restrict RPC execution strictly to authenticated callers (and internal is_admin() rejects non-admins)
REVOKE ALL ON FUNCTION public.admin_review_cafe_listing(UUID, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_set_cafe_featured(UUID, BOOLEAN) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_moderate_review(UUID, public.review_status, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_resolve_report(UUID, public.report_status, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_moderate_offer(UUID, public.offer_status, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_set_user_active(UUID, BOOLEAN, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_get_platform_analytics() FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.admin_review_cafe_listing(UUID, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_cafe_featured(UUID, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_moderate_review(UUID, public.review_status, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_resolve_report(UUID, public.report_status, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_moderate_offer(UUID, public.offer_status, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_set_user_active(UUID, BOOLEAN, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_platform_analytics() TO authenticated;
