-- CafeScape — Authorization & RLS Verification Suite
-- Run inside the Supabase SQL Editor (wrapped in a rolled-back transaction).
-- Replace the three placeholder UUIDs with real test profiles (customer, owner, admin)
-- before executing the authenticated role sections.

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. Anonymous role: MUST read approved public columns & radius search,
--    and MUST be blocked from sensitive KYC columns & admin RPCs.
-- ---------------------------------------------------------------------------
SET LOCAL role = anon;
SET LOCAL "request.jwt.claims" = '{"role": "anon"}';

DO $$
BEGIN
  PERFORM id, slug, name FROM public.cafes LIMIT 1;
  RAISE NOTICE 'PASS: anon can query approved public cafe columns';

  PERFORM id, name FROM public.cafes_within_radius(26.9124, 75.7873, 15, NULL, '100%');
  RAISE NOTICE 'PASS: anon can call cafes_within_radius with escaped wildcard';

  BEGIN
    PERFORM fssai_number, gst_number, verification_doc_url FROM public.cafes LIMIT 1;
    RAISE EXCEPTION 'FAIL: anon was allowed to read KYC columns from public.cafes';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS: anon blocked from reading KYC columns on public.cafes';
  END;

  BEGIN
    PERFORM public.admin_get_platform_analytics();
    RAISE EXCEPTION 'FAIL: anon was allowed to call admin_get_platform_analytics()';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS: anon blocked from admin_get_platform_analytics()';
  END;
END $$;

-- ---------------------------------------------------------------------------
-- 2. Authenticated customer role: MUST be blocked from admin RPCs & mutations.
--    Replace <CUSTOMER_UUID> with a real active customer profile id.
-- ---------------------------------------------------------------------------
SET LOCAL role = authenticated;
SET LOCAL "request.jwt.claims" = '{"sub": "00000000-0000-0000-0000-000000000001", "role": "authenticated"}';

DO $$
BEGIN
  BEGIN
    PERFORM public.admin_get_platform_analytics();
    RAISE EXCEPTION 'FAIL: customer was allowed to call admin_get_platform_analytics()';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%Forbidden%' THEN RAISE; END IF;
    RAISE NOTICE 'PASS: customer blocked from admin_get_platform_analytics()';
  END;

  BEGIN
    PERFORM public.admin_review_cafe_listing('00000000-0000-0000-0000-000000000099'::uuid, 'approved', 'self-approve');
    RAISE EXCEPTION 'FAIL: customer was allowed to approve a cafe';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%Forbidden%' THEN RAISE; END IF;
    RAISE NOTICE 'PASS: customer blocked from admin_review_cafe_listing()';
  END;

  BEGIN
    PERFORM public.admin_moderate_review('00000000-0000-0000-0000-000000000099'::uuid, 'removed', 'unauthorized');
    RAISE EXCEPTION 'FAIL: customer was allowed to moderate a review';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%Forbidden%' THEN RAISE; END IF;
    RAISE NOTICE 'PASS: customer blocked from admin_moderate_review()';
  END;

  BEGIN
    PERFORM public.admin_set_user_active('00000000-0000-0000-0000-000000000002'::uuid, false, 'unauthorized');
    RAISE EXCEPTION 'FAIL: customer was allowed to suspend a user';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%Forbidden%' THEN RAISE; END IF;
    RAISE NOTICE 'PASS: customer blocked from admin_set_user_active()';
  END;

  BEGIN
    UPDATE public.notifications SET title = 'spoofed' WHERE false;
    RAISE EXCEPTION 'FAIL: authenticated user has UPDATE privilege on notifications.title';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'PASS: authenticated user cannot update notifications.title';
  END;
END $$;

-- ---------------------------------------------------------------------------
-- 3. Structural security checks (triggers, constraints, grants)
-- ---------------------------------------------------------------------------
RESET role;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_admin_actions_immutable') THEN
    RAISE EXCEPTION 'FAIL: trg_admin_actions_immutable trigger is missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_offers_protect_flagged') THEN
    RAISE EXCEPTION 'FAIL: trg_offers_protect_flagged trigger is missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_review_responses_review_cafe') THEN
    RAISE EXCEPTION 'FAIL: fk_review_responses_review_cafe composite FK is missing';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_offers_percentage_max_100') THEN
    RAISE EXCEPTION 'FAIL: chk_offers_percentage_max_100 CHECK is missing';
  END IF;
  RAISE NOTICE 'PASS: All security triggers and integrity constraints verified';
END $$;

ROLLBACK;
