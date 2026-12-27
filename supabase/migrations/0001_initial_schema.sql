-- CafeScape — Migration 0001: Core Schema, Constraints, Indexes & Integrity Triggers
-- Target: Supabase PostgreSQL 15+
-- Covers all 19 core domain tables with strict PK/FK, CHECK constraints, timestamps, and role-escalation guards.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Domain Enums
-- ---------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.user_role AS ENUM ('customer', 'owner', 'admin');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.verification_status AS ENUM ('pending', 'approved', 'rejected', 'suspended');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.review_status AS ENUM ('published', 'flagged', 'hidden', 'removed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.offer_status AS ENUM ('draft', 'active', 'paused', 'flagged', 'expired');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.discount_type AS ENUM ('percentage', 'flat_inr', 'combo');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.report_target_type AS ENUM ('cafe', 'review', 'offer', 'user');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.report_status AS ENUM ('open', 'in_review', 'resolved', 'dismissed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.loyalty_tx_type AS ENUM ('earned_review', 'earned_checkin', 'earned_redemption', 'redeemed_reward', 'admin_adjustment');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.crowd_level AS ENUM ('quiet', 'moderate', 'busy', 'packed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.noise_level AS ENUM ('silent', 'low', 'conversational', 'loud');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.notification_category AS ENUM ('offer', 'review', 'verification', 'report', 'loyalty', 'system');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------------------------------------------------------------------------
-- 2. Shared Timestamp Trigger Helper
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. Core Tables (19 tables)
-- ---------------------------------------------------------------------------

-- 1. profiles (linked 1:1 with auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id                UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email             TEXT NOT NULL UNIQUE,
  full_name         TEXT NOT NULL CHECK (char_length(trim(full_name)) >= 2 AND char_length(full_name) <= 120),
  avatar_url        TEXT,
  phone             TEXT CHECK (phone IS NULL OR phone ~ '^\+?[0-9\s\-]{7,16}$'),
  city              TEXT NOT NULL DEFAULT 'Jaipur',
  role              public.user_role NOT NULL DEFAULT 'customer',
  is_active         BOOLEAN NOT NULL DEFAULT true,
  mfa_enrolled      BOOLEAN NOT NULL DEFAULT false,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. cafes
CREATE TABLE IF NOT EXISTS public.cafes (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id             UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  slug                 TEXT NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  name                 TEXT NOT NULL CHECK (char_length(trim(name)) >= 2 AND char_length(name) <= 160),
  description          TEXT NOT NULL DEFAULT '',
  locality             TEXT NOT NULL,
  address              TEXT NOT NULL,
  pin_code             TEXT CHECK (pin_code IS NULL OR pin_code ~ '^302[0-9]{3}$'),
  latitude             DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN 26.5 AND 27.3),
  longitude            DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN 75.4 AND 76.2),
  phone                TEXT,
  website_url          TEXT CHECK (website_url IS NULL OR website_url ~ '^https?://'),
  opening_hours        JSONB NOT NULL DEFAULT '{}'::jsonb,
  price_for_two_inr    INTEGER NOT NULL CHECK (price_for_two_inr > 0 AND price_for_two_inr <= 25000),
  categories           TEXT[] NOT NULL DEFAULT '{}',
  rating_avg           NUMERIC(3, 2) NOT NULL DEFAULT 0.00 CHECK (rating_avg BETWEEN 0 AND 5),
  review_count         INTEGER NOT NULL DEFAULT 0 CHECK (review_count >= 0),
  fssai_number         TEXT,
  gst_number           TEXT,
  verification_doc_url TEXT,
  verification_status  public.verification_status NOT NULL DEFAULT 'pending',
  verified_by          UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  verified_at          TIMESTAMPTZ,
  rejection_reason     TEXT,
  is_featured          BOOLEAN NOT NULL DEFAULT false,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. cafe_photos
CREATE TABLE IF NOT EXISTS public.cafe_photos (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cafe_id       UUID NOT NULL REFERENCES public.cafes(id) ON DELETE CASCADE,
  storage_path  TEXT NOT NULL,
  public_url    TEXT NOT NULL CHECK (public_url ~ '^https?://' OR public_url ~ '^/'),
  caption       TEXT NOT NULL DEFAULT '',
  photo_group   TEXT NOT NULL DEFAULT 'Interior' CHECK (photo_group IN ('Interior', 'Courtyard', 'Coffee Bar', 'Menu', 'Rooftop', 'Exterior')),
  is_cover      BOOLEAN NOT NULL DEFAULT false,
  sort_order    INTEGER NOT NULL DEFAULT 0,
  uploaded_by   UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. menu_categories
CREATE TABLE IF NOT EXISTS public.menu_categories (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cafe_id     UUID NOT NULL REFERENCES public.cafes(id) ON DELETE CASCADE,
  name        TEXT NOT NULL CHECK (char_length(trim(name)) >= 2 AND char_length(name) <= 80),
  sort_order  INTEGER NOT NULL DEFAULT 0,
  is_active   BOOLEAN NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (cafe_id, name)
);

-- 5. cafe_menus
CREATE TABLE IF NOT EXISTS public.cafe_menus (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cafe_id           UUID NOT NULL REFERENCES public.cafes(id) ON DELETE CASCADE,
  menu_category_id  UUID REFERENCES public.menu_categories(id) ON DELETE SET NULL,
  name              TEXT NOT NULL CHECK (char_length(trim(name)) >= 2 AND char_length(name) <= 120),
  description       TEXT NOT NULL DEFAULT '',
  price_inr         INTEGER NOT NULL CHECK (price_inr > 0 AND price_inr <= 20000),
  is_veg            BOOLEAN NOT NULL DEFAULT true,
  is_vegan          BOOLEAN NOT NULL DEFAULT false,
  is_signature      BOOLEAN NOT NULL DEFAULT false,
  is_available      BOOLEAN NOT NULL DEFAULT true,
  image_url         TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. cafe_facilities
CREATE TABLE IF NOT EXISTS public.cafe_facilities (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cafe_id       UUID NOT NULL REFERENCES public.cafes(id) ON DELETE CASCADE,
  facility_key  TEXT NOT NULL CHECK (char_length(trim(facility_key)) >= 2 AND char_length(facility_key) <= 64),
  label         TEXT NOT NULL CHECK (char_length(trim(label)) >= 2 AND char_length(label) <= 100),
  is_available  BOOLEAN NOT NULL DEFAULT true,
  notes         TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (cafe_id, facility_key)
);

-- 7. reviews
CREATE TABLE IF NOT EXISTS public.reviews (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cafe_id     UUID NOT NULL REFERENCES public.cafes(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rating      SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  title       TEXT CHECK (title IS NULL OR char_length(title) <= 120),
  comment     TEXT NOT NULL CHECK (char_length(trim(comment)) >= 5 AND char_length(comment) <= 2000),
  status      public.review_status NOT NULL DEFAULT 'published',
  visit_date  DATE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (cafe_id, user_id)
);

-- 8. review_responses
CREATE TABLE IF NOT EXISTS public.review_responses (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id     UUID NOT NULL UNIQUE REFERENCES public.reviews(id) ON DELETE CASCADE,
  cafe_id       UUID NOT NULL REFERENCES public.cafes(id) ON DELETE CASCADE,
  responder_id  UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  response_text TEXT NOT NULL CHECK (char_length(trim(response_text)) >= 3 AND char_length(response_text) <= 1500),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 9. favourites
CREATE TABLE IF NOT EXISTS public.favourites (
  user_id     UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  cafe_id     UUID NOT NULL REFERENCES public.cafes(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, cafe_id)
);

-- 10. offers
CREATE TABLE IF NOT EXISTS public.offers (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cafe_id          UUID NOT NULL REFERENCES public.cafes(id) ON DELETE CASCADE,
  code             TEXT NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9_-]{3,32}$'),
  title            TEXT NOT NULL CHECK (char_length(trim(title)) >= 3 AND char_length(title) <= 140),
  description      TEXT NOT NULL DEFAULT '',
  discount_type    public.discount_type NOT NULL DEFAULT 'percentage',
  discount_value   NUMERIC(10, 2) NOT NULL CHECK (discount_value > 0),
  min_spend_inr    INTEGER NOT NULL DEFAULT 0 CHECK (min_spend_inr >= 0),
  max_redemptions  INTEGER CHECK (max_redemptions IS NULL OR max_redemptions > 0),
  starts_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at          TIMESTAMPTZ NOT NULL,
  status           public.offer_status NOT NULL DEFAULT 'draft',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);

-- 11. offer_redemptions
CREATE TABLE IF NOT EXISTS public.offer_redemptions (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offer_id     UUID NOT NULL REFERENCES public.offers(id) ON DELETE RESTRICT,
  user_id      UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  cafe_id      UUID NOT NULL REFERENCES public.cafes(id) ON DELETE CASCADE,
  status       TEXT NOT NULL DEFAULT 'redeemed' CHECK (status IN ('redeemed', 'cancelled')),
  redeemed_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (offer_id, user_id)
);

-- 12. notifications
CREATE TABLE IF NOT EXISTS public.notifications (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category    public.notification_category NOT NULL DEFAULT 'system',
  title       TEXT NOT NULL CHECK (char_length(trim(title)) >= 2 AND char_length(title) <= 140),
  message     TEXT NOT NULL CHECK (char_length(trim(message)) >= 2 AND char_length(message) <= 600),
  link_path   TEXT CHECK (link_path IS NULL OR link_path ~ '^/'),
  read_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 13. user_preferences
CREATE TABLE IF NOT EXISTS public.user_preferences (
  user_id               UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  preferred_localities  TEXT[] NOT NULL DEFAULT '{}',
  preferred_vibes       TEXT[] NOT NULL DEFAULT '{}',
  max_budget_inr        INTEGER CHECK (max_budget_inr IS NULL OR max_budget_inr > 0),
  email_offers_opt_in   BOOLEAN NOT NULL DEFAULT true,
  review_reply_alerts   BOOLEAN NOT NULL DEFAULT true,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 14. cafe_analytics (daily rollups per café)
CREATE TABLE IF NOT EXISTS public.cafe_analytics (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cafe_id           UUID NOT NULL REFERENCES public.cafes(id) ON DELETE CASCADE,
  metric_date       DATE NOT NULL,
  profile_views     INTEGER NOT NULL DEFAULT 0 CHECK (profile_views >= 0),
  favourites_added  INTEGER NOT NULL DEFAULT 0 CHECK (favourites_added >= 0),
  map_clicks        INTEGER NOT NULL DEFAULT 0 CHECK (map_clicks >= 0),
  offer_clicks      INTEGER NOT NULL DEFAULT 0 CHECK (offer_clicks >= 0),
  search_hits       INTEGER NOT NULL DEFAULT 0 CHECK (search_hits >= 0),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (cafe_id, metric_date)
);

-- 15. search_history (private per authenticated user)
CREATE TABLE IF NOT EXISTS public.search_history (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  query_text    TEXT NOT NULL CHECK (char_length(query_text) <= 400),
  filters_json  JSONB NOT NULL DEFAULT '{}'::jsonb,
  result_count  INTEGER NOT NULL DEFAULT 0 CHECK (result_count >= 0),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 16. reports (moderation queue)
CREATE TABLE IF NOT EXISTS public.reports (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id      UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_type      public.report_target_type NOT NULL,
  target_id        UUID NOT NULL,
  reason           TEXT NOT NULL CHECK (char_length(trim(reason)) >= 5 AND char_length(reason) <= 200),
  details          TEXT NOT NULL DEFAULT '' CHECK (char_length(details) <= 2000),
  status           public.report_status NOT NULL DEFAULT 'open',
  resolved_by      UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolution_note  TEXT,
  resolved_at      TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 17. loyalty_transactions (ledger — server/admin writes only)
CREATE TABLE IF NOT EXISTS public.loyalty_transactions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  cafe_id       UUID REFERENCES public.cafes(id) ON DELETE SET NULL,
  points        INTEGER NOT NULL CHECK (points <> 0),
  tx_type       public.loyalty_tx_type NOT NULL,
  description   TEXT NOT NULL DEFAULT '',
  reference_id  UUID,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 18. crowd_observations (real-time busy/noise reports)
CREATE TABLE IF NOT EXISTS public.crowd_observations (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cafe_id      UUID NOT NULL REFERENCES public.cafes(id) ON DELETE CASCADE,
  user_id      UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  crowd_level  public.crowd_level NOT NULL,
  noise_level  public.noise_level NOT NULL,
  seats_open   SMALLINT CHECK (seats_open IS NULL OR seats_open >= 0),
  observed_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 19. admin_actions (append-only immutable audit log)
CREATE TABLE IF NOT EXISTS public.admin_actions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id      UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  action_type   TEXT NOT NULL CHECK (char_length(trim(action_type)) >= 3 AND char_length(action_type) <= 80),
  target_table  TEXT NOT NULL CHECK (char_length(trim(target_table)) >= 2 AND char_length(target_table) <= 80),
  target_id     UUID,
  reason        TEXT NOT NULL DEFAULT '',
  metadata      JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- 4. Indexes for Discovery, Filtering, Ownership & Moderation Queries
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);

CREATE INDEX IF NOT EXISTS idx_cafes_owner ON public.cafes(owner_id);
CREATE INDEX IF NOT EXISTS idx_cafes_locality_status ON public.cafes(locality, verification_status);
CREATE INDEX IF NOT EXISTS idx_cafes_approved_rating ON public.cafes(rating_avg DESC) WHERE verification_status = 'approved';
CREATE INDEX IF NOT EXISTS idx_cafes_categories_gin ON public.cafes USING GIN (categories);
CREATE INDEX IF NOT EXISTS idx_cafes_coords ON public.cafes(latitude, longitude);

CREATE INDEX IF NOT EXISTS idx_cafe_photos_cafe ON public.cafe_photos(cafe_id, sort_order);
CREATE UNIQUE INDEX IF NOT EXISTS idx_cafe_photos_single_cover ON public.cafe_photos(cafe_id) WHERE is_cover = true;

CREATE INDEX IF NOT EXISTS idx_menu_categories_cafe ON public.menu_categories(cafe_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_cafe_menus_cafe ON public.cafe_menus(cafe_id, is_available);
CREATE INDEX IF NOT EXISTS idx_cafe_menus_category ON public.cafe_menus(menu_category_id);

CREATE INDEX IF NOT EXISTS idx_cafe_facilities_cafe ON public.cafe_facilities(cafe_id);

CREATE INDEX IF NOT EXISTS idx_reviews_cafe_status ON public.reviews(cafe_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_user ON public.reviews(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_review_responses_cafe ON public.review_responses(cafe_id);

CREATE INDEX IF NOT EXISTS idx_favourites_cafe ON public.favourites(cafe_id);

CREATE INDEX IF NOT EXISTS idx_offers_cafe_status ON public.offers(cafe_id, status, ends_at);
CREATE INDEX IF NOT EXISTS idx_offer_redemptions_user ON public.offer_redemptions(user_id, redeemed_at DESC);
CREATE INDEX IF NOT EXISTS idx_offer_redemptions_cafe ON public.offer_redemptions(cafe_id);

CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications(user_id, created_at DESC) WHERE read_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_cafe_analytics_cafe_date ON public.cafe_analytics(cafe_id, metric_date DESC);

CREATE INDEX IF NOT EXISTS idx_search_history_user ON public.search_history(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_reports_status ON public.reports(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_reporter ON public.reports(reporter_id);

CREATE INDEX IF NOT EXISTS idx_loyalty_user_created ON public.loyalty_transactions(user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_crowd_cafe_observed ON public.crowd_observations(cafe_id, observed_at DESC);

CREATE INDEX IF NOT EXISTS idx_admin_actions_admin ON public.admin_actions(admin_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_actions_target ON public.admin_actions(target_table, target_id);

-- ---------------------------------------------------------------------------
-- 5. Attach updated_at Triggers to All 19 Tables
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'profiles', 'cafes', 'cafe_photos', 'menu_categories', 'cafe_menus',
    'cafe_facilities', 'reviews', 'review_responses', 'favourites', 'offers',
    'offer_redemptions', 'notifications', 'user_preferences', 'cafe_analytics',
    'search_history', 'reports', 'loyalty_transactions', 'crowd_observations',
    'admin_actions'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', t, t);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      t, t
    );
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 6. Security & Integrity Triggers
-- ---------------------------------------------------------------------------

-- Always create new auth signups with role = 'customer'. NEVER trust client metadata for role!
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_full_name TEXT;
BEGIN
  v_full_name := COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''), split_part(NEW.email, '@', 1));
  IF char_length(v_full_name) < 2 THEN
    v_full_name := 'CafeScape Explorer';
  END IF;

  INSERT INTO public.profiles (id, email, full_name, role)
  VALUES (NEW.id, NEW.email, left(v_full_name, 120), 'customer')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_preferences (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- Prevent privilege escalation on profiles (only service_role or active admin may change role / is_active)
CREATE OR REPLACE FUNCTION public.prevent_profile_privilege_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_role public.user_role;
BEGIN
  -- Allow trusted database/service_role sessions (e.g. Supabase SQL Editor / backend service key)
  IF current_setting('role', true) = 'service_role' OR auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT role INTO v_caller_role
  FROM public.profiles
  WHERE id = auth.uid() AND is_active = true;

  IF (NEW.role IS DISTINCT FROM OLD.role OR NEW.is_active IS DISTINCT FROM OLD.is_active OR NEW.mfa_enrolled IS DISTINCT FROM OLD.mfa_enrolled)
     AND COALESCE(v_caller_role::TEXT, '') <> 'admin' THEN
    RAISE EXCEPTION 'Forbidden: only authorized administrators can change account roles or status.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_no_escalation ON public.profiles;
CREATE TRIGGER trg_profiles_no_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_profile_privilege_escalation();

-- Prevent café owners from self-approving listings or reassigning ownership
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

DROP TRIGGER IF EXISTS trg_cafes_protect_verification ON public.cafes;
CREATE TRIGGER trg_cafes_protect_verification
  BEFORE INSERT OR UPDATE ON public.cafes
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_cafe_verification_fields();

-- Keep cafes.rating_avg and review_count consistent on review changes
CREATE OR REPLACE FUNCTION public.recompute_cafe_rating()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_cafe_id UUID;
BEGIN
  v_cafe_id := COALESCE(NEW.cafe_id, OLD.cafe_id);
  UPDATE public.cafes c
  SET
    rating_avg = COALESCE((SELECT ROUND(AVG(r.rating)::NUMERIC, 2) FROM public.reviews r WHERE r.cafe_id = v_cafe_id AND r.status = 'published'), 0.00),
    review_count = (SELECT COUNT(*) FROM public.reviews r WHERE r.cafe_id = v_cafe_id AND r.status = 'published')
  WHERE c.id = v_cafe_id;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_reviews_recompute_rating ON public.reviews;
CREATE TRIGGER trg_reviews_recompute_rating
  AFTER INSERT OR UPDATE OR DELETE ON public.reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.recompute_cafe_rating();

-- Make admin_actions strictly append-only (immutable audit trail)
CREATE OR REPLACE FUNCTION public.prevent_admin_action_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'admin_actions is an immutable append-only audit log.';
END;
$$;

DROP TRIGGER IF EXISTS trg_admin_actions_immutable ON public.admin_actions;
CREATE TRIGGER trg_admin_actions_immutable
  BEFORE UPDATE OR DELETE ON public.admin_actions
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_admin_action_mutation();
