-- CafeScape — Optional Development Seed (Run AFTER creating your first owner account via Supabase Auth)
-- NO credentials or hardcoded admin passwords are included here.
-- Replace <OWNER_PROFILE_UUID> with a real user id from `SELECT id FROM public.profiles LIMIT 1;`.

/*
INSERT INTO public.cafes (
  owner_id, slug, name, description, locality, address, pin_code,
  latitude, longitude, price_for_two_inr, categories, verification_status
) VALUES
  (
    '<OWNER_PROFILE_UUID>',
    'half-light-coffee-roasters',
    'Half Light Coffee Roasters',
    'Sandstone courtyard, Ratnagiri Estate V60 pour-overs, and calm work tables shaded by mature neem trees.',
    'C-Scheme',
    'Plot 23, Bhagwan Das Road, C-Scheme, Jaipur 302001',
    '302001',
    26.9082,
    75.8045,
    550,
    ARRAY['Specialty Coffee', 'Work Friendly', 'Aesthetic Cafés'],
    'approved'
  ),
  (
    '<OWNER_PROFILE_UUID>',
    'curious-life-roastery',
    'Curious Life Roastery',
    'Small-batch espresso bar with acoustic corners, single-origin flights, and fiber Wi-Fi for deep focus.',
    'Bani Park',
    'C-54, Sarojini Marg, Bani Park, Jaipur 302016',
    '302016',
    26.9241,
    75.7952,
    500,
    ARRAY['Specialty Coffee', 'Study Friendly', 'Quiet Spaces'],
    'approved'
  )
ON CONFLICT (slug) DO NOTHING;
*/
