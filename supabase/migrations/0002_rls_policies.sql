-- CafeScape — Migration 0002: RBAC Helper Functions & Row Level Security (RLS) Policies
-- Zero-trust model: every role check reads public.profiles (never JWT user_metadata supplied by clients).

-- ---------------------------------------------------------------------------
-- 1. SECURITY DEFINER Helper Functions (locked search_path)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS public.user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p.role
  FROM public.profiles p
  WHERE p.id = auth.uid()
    AND p.is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(public.current_user_role() = 'admin', false);
$$;

CREATE OR REPLACE FUNCTION public.is_owner_or_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(public.current_user_role() IN ('owner', 'admin'), false);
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
  );
$$;

REVOKE ALL ON FUNCTION public.current_user_role() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_owner_or_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.owns_cafe(UUID) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_owner_or_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.owns_cafe(UUID) TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. Enable RLS on All 19 Tables
-- ---------------------------------------------------------------------------
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cafes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cafe_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cafe_menus ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cafe_facilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.review_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.favourites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offer_redemptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cafe_analytics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.search_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crowd_observations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_actions ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 3. RLS Policies
-- ---------------------------------------------------------------------------

-- 1. profiles
CREATE POLICY "profiles_select_self_or_admin"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (id = auth.uid() OR public.is_admin());

CREATE POLICY "profiles_update_self_or_admin"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid() OR public.is_admin())
  WITH CHECK (id = auth.uid() OR public.is_admin());

-- 2. cafes (public reads approved only; owners manage own; admins manage all)
CREATE POLICY "cafes_select_public_approved"
  ON public.cafes FOR SELECT
  TO anon, authenticated
  USING (
    verification_status = 'approved'
    OR owner_id = auth.uid()
    OR public.is_admin()
  );

CREATE POLICY "cafes_insert_owner_or_admin"
  ON public.cafes FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_admin()
    OR (public.current_user_role() = 'owner' AND owner_id = auth.uid() AND verification_status = 'pending')
  );

CREATE POLICY "cafes_update_own_or_admin"
  ON public.cafes FOR UPDATE
  TO authenticated
  USING (public.owns_cafe(id) OR public.is_admin())
  WITH CHECK (public.owns_cafe(id) OR public.is_admin());

CREATE POLICY "cafes_delete_admin_only"
  ON public.cafes FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- 3. cafe_photos
CREATE POLICY "cafe_photos_select_visible"
  ON public.cafe_photos FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.cafes c
      WHERE c.id = cafe_id
        AND (c.verification_status = 'approved' OR c.owner_id = auth.uid() OR public.is_admin())
    )
  );

CREATE POLICY "cafe_photos_manage_own_or_admin"
  ON public.cafe_photos FOR ALL
  TO authenticated
  USING (public.owns_cafe(cafe_id) OR public.is_admin())
  WITH CHECK (public.owns_cafe(cafe_id) OR public.is_admin());

-- 4. menu_categories
CREATE POLICY "menu_categories_select_visible"
  ON public.menu_categories FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.cafes c
      WHERE c.id = cafe_id
        AND (c.verification_status = 'approved' OR c.owner_id = auth.uid() OR public.is_admin())
    )
  );

CREATE POLICY "menu_categories_manage_own_or_admin"
  ON public.menu_categories FOR ALL
  TO authenticated
  USING (public.owns_cafe(cafe_id) OR public.is_admin())
  WITH CHECK (public.owns_cafe(cafe_id) OR public.is_admin());

-- 5. cafe_menus
CREATE POLICY "cafe_menus_select_visible"
  ON public.cafe_menus FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.cafes c
      WHERE c.id = cafe_id
        AND (c.verification_status = 'approved' OR c.owner_id = auth.uid() OR public.is_admin())
    )
  );

CREATE POLICY "cafe_menus_manage_own_or_admin"
  ON public.cafe_menus FOR ALL
  TO authenticated
  USING (public.owns_cafe(cafe_id) OR public.is_admin())
  WITH CHECK (public.owns_cafe(cafe_id) OR public.is_admin());

-- 6. cafe_facilities
CREATE POLICY "cafe_facilities_select_visible"
  ON public.cafe_facilities FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.cafes c
      WHERE c.id = cafe_id
        AND (c.verification_status = 'approved' OR c.owner_id = auth.uid() OR public.is_admin())
    )
  );

CREATE POLICY "cafe_facilities_manage_own_or_admin"
  ON public.cafe_facilities FOR ALL
  TO authenticated
  USING (public.owns_cafe(cafe_id) OR public.is_admin())
  WITH CHECK (public.owns_cafe(cafe_id) OR public.is_admin());

-- 7. reviews
CREATE POLICY "reviews_select_published_or_involved"
  ON public.reviews FOR SELECT
  TO anon, authenticated
  USING (
    status = 'published'
    OR user_id = auth.uid()
    OR public.owns_cafe(cafe_id)
    OR public.is_admin()
  );

CREATE POLICY "reviews_insert_authenticated_own"
  ON public.reviews FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND status = 'published'
    AND EXISTS (SELECT 1 FROM public.cafes c WHERE c.id = cafe_id AND c.verification_status = 'approved')
  );

CREATE POLICY "reviews_update_own_or_admin"
  ON public.reviews FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid() OR public.is_admin())
  WITH CHECK (
    (user_id = auth.uid() AND status = 'published')
    OR public.is_admin()
  );

CREATE POLICY "reviews_delete_own_or_admin"
  ON public.reviews FOR DELETE
  TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

-- 8. review_responses
CREATE POLICY "review_responses_select_public"
  ON public.review_responses FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "review_responses_manage_owner_or_admin"
  ON public.review_responses FOR ALL
  TO authenticated
  USING (public.owns_cafe(cafe_id) OR public.is_admin())
  WITH CHECK (
    (public.owns_cafe(cafe_id) AND responder_id = auth.uid())
    OR public.is_admin()
  );

-- 9. favourites
CREATE POLICY "favourites_manage_own"
  ON public.favourites FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- 10. offers
CREATE POLICY "offers_select_active_or_owner_admin"
  ON public.offers FOR SELECT
  TO anon, authenticated
  USING (
    (status = 'active' AND starts_at <= now() AND ends_at > now()
     AND EXISTS (SELECT 1 FROM public.cafes c WHERE c.id = cafe_id AND c.verification_status = 'approved'))
    OR public.owns_cafe(cafe_id)
    OR public.is_admin()
  );

CREATE POLICY "offers_manage_owner_or_admin"
  ON public.offers FOR ALL
  TO authenticated
  USING (public.owns_cafe(cafe_id) OR public.is_admin())
  WITH CHECK (public.owns_cafe(cafe_id) OR public.is_admin());

-- 11. offer_redemptions
CREATE POLICY "offer_redemptions_select_involved"
  ON public.offer_redemptions FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.owns_cafe(cafe_id) OR public.is_admin());

CREATE POLICY "offer_redemptions_insert_own_active_offer"
  ON public.offer_redemptions FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.offers o
      WHERE o.id = offer_id
        AND o.cafe_id = offer_redemptions.cafe_id
        AND o.status = 'active'
        AND o.starts_at <= now()
        AND o.ends_at > now()
    )
  );

CREATE POLICY "offer_redemptions_admin_manage"
  ON public.offer_redemptions FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 12. notifications
CREATE POLICY "notifications_select_own"
  ON public.notifications FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

CREATE POLICY "notifications_update_own_read_at"
  ON public.notifications FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid() OR public.is_admin())
  WITH CHECK (user_id = auth.uid() OR public.is_admin());

CREATE POLICY "notifications_insert_admin_only"
  ON public.notifications FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

-- 13. user_preferences
CREATE POLICY "user_preferences_manage_own"
  ON public.user_preferences FOR ALL
  TO authenticated
  USING (user_id = auth.uid() OR public.is_admin())
  WITH CHECK (user_id = auth.uid() OR public.is_admin());

-- 14. cafe_analytics
CREATE POLICY "cafe_analytics_select_owner_or_admin"
  ON public.cafe_analytics FOR SELECT
  TO authenticated
  USING (public.owns_cafe(cafe_id) OR public.is_admin());

CREATE POLICY "cafe_analytics_write_admin_only"
  ON public.cafe_analytics FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 15. search_history
CREATE POLICY "search_history_manage_own"
  ON public.search_history FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- 16. reports
CREATE POLICY "reports_select_own_or_admin"
  ON public.reports FOR SELECT
  TO authenticated
  USING (reporter_id = auth.uid() OR public.is_admin());

CREATE POLICY "reports_insert_authenticated_own"
  ON public.reports FOR INSERT
  TO authenticated
  WITH CHECK (reporter_id = auth.uid() AND status = 'open');

CREATE POLICY "reports_update_admin_only"
  ON public.reports FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 17. loyalty_transactions (read own; server/admin writes only)
CREATE POLICY "loyalty_select_own_or_admin"
  ON public.loyalty_transactions FOR SELECT
  TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

CREATE POLICY "loyalty_insert_admin_only"
  ON public.loyalty_transactions FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin());

-- 18. crowd_observations
CREATE POLICY "crowd_observations_select_public"
  ON public.crowd_observations FOR SELECT
  TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.cafes c
      WHERE c.id = cafe_id AND c.verification_status = 'approved'
    )
    OR public.owns_cafe(cafe_id)
    OR public.is_admin()
  );

CREATE POLICY "crowd_observations_insert_own"
  ON public.crowd_observations FOR INSERT
  TO authenticated
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "crowd_observations_delete_own_or_admin"
  ON public.crowd_observations FOR DELETE
  TO authenticated
  USING (user_id = auth.uid() OR public.is_admin());

-- 19. admin_actions (append-only; admin read & insert only)
CREATE POLICY "admin_actions_select_admin_only"
  ON public.admin_actions FOR SELECT
  TO authenticated
  USING (public.is_admin());

CREATE POLICY "admin_actions_insert_admin_only"
  ON public.admin_actions FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin() AND admin_id = auth.uid());
