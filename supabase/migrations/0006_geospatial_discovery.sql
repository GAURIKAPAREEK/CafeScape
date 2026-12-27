-- CafeScape — Migration 0006: Geospatial Discovery (PostGIS + GiST Indexing)
-- Target: Supabase PostgreSQL 15+
-- Service area: Jaipur, Rajasthan, India (Central, North, South, East, West & Outer Jaipur)
-- Bounds: Latitude 26.50..27.30 N, Longitude 75.40..76.20 E

CREATE EXTENSION IF NOT EXISTS postgis;

-- ---------------------------------------------------------------------------
-- 1. Geography column on public.cafes synced automatically from lat/lng
-- ---------------------------------------------------------------------------
ALTER TABLE public.cafes
  ADD COLUMN IF NOT EXISTS location geography(Point, 4326);

UPDATE public.cafes
SET location = ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography
WHERE location IS NULL
  AND latitude BETWEEN 26.50 AND 27.30
  AND longitude BETWEEN 75.40 AND 76.20;

CREATE OR REPLACE FUNCTION public.sync_cafe_location()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.latitude IS NULL OR NEW.longitude IS NULL
     OR NEW.latitude < 26.50 OR NEW.latitude > 27.30
     OR NEW.longitude < 75.40 OR NEW.longitude > 76.20 THEN
    RAISE EXCEPTION 'Coordinates must be within Jaipur service area (lat 26.50..27.30, lng 75.40..76.20).';
  END IF;
  NEW.location := ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326)::geography;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_cafe_location ON public.cafes;
CREATE TRIGGER trg_sync_cafe_location
  BEFORE INSERT OR UPDATE OF latitude, longitude ON public.cafes
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_cafe_location();

-- ---------------------------------------------------------------------------
-- 2. Geospatial & Free-Text Locality Indexes
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_cafes_location_gist
  ON public.cafes USING GIST (location);

CREATE INDEX IF NOT EXISTS idx_cafes_locality_lower
  ON public.cafes (lower(locality));

-- Optional index for active localities table if present (created in migration 0005)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'jaipur_localities'
  ) THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_jaipur_localities_name_lower ON public.jaipur_localities (lower(name))';
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 3. Geospatial Radius Search RPC (ST_DWithin + ST_Distance)
--    Strictly returns approved listings to public callers.
--    Admins (or owners for their own rows) may opt into include_unverified.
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
BEGIN
  IF p_lat IS NULL OR p_lng IS NULL
     OR p_lat < 26.50 OR p_lat > 27.30
     OR p_lng < 75.40 OR p_lng > 76.20 THEN
    RAISE EXCEPTION 'Search origin must be within the Jaipur service area (lat 26.50..27.30, lng 75.40..76.20).';
  END IF;

  v_radius_m := GREATEST(0.5, LEAST(COALESCE(p_radius_km, 15), 80)) * 1000.0;
  v_safe_limit := GREATEST(1, LEAST(COALESCE(p_limit, 100), 250));
  v_origin := ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography;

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
        AND (c.owner_id = auth.uid() OR public.is_admin())
      )
    )
    AND (
      p_locality IS NULL OR trim(p_locality) = ''
      OR c.locality ILIKE '%' || trim(p_locality) || '%'
    )
    AND (
      p_query IS NULL OR trim(p_query) = ''
      OR c.name ILIKE '%' || trim(p_query) || '%'
      OR c.locality ILIKE '%' || trim(p_query) || '%'
      OR c.description ILIKE '%' || trim(p_query) || '%'
    )
    AND (
      p_category IS NULL OR trim(p_category) = ''
      OR c.categories @> ARRAY[trim(p_category)]
    )
    AND (
      p_max_price IS NULL OR c.price_for_two_inr <= p_max_price
    )
    AND (
      p_min_rating IS NULL OR c.rating_avg >= p_min_rating
    )
  ORDER BY distance_km ASC, c.rating_avg DESC
  LIMIT v_safe_limit;
END;
$$;

GRANT EXECUTE ON FUNCTION public.cafes_within_radius(
  DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, TEXT, TEXT, TEXT, INTEGER, NUMERIC, BOOLEAN, INTEGER
) TO anon, authenticated;
