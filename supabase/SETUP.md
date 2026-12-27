# CafeScape — Supabase Database & Authentication Setup Guide

Follow these steps to connect your live Supabase PostgreSQL database, Supabase Auth, Storage, and Row Level Security policies.

## 1. Create a Supabase Project
1. Go to [supabase.com](https://supabase.com) and create a new project (choose a close region such as **Mumbai `ap-south-1`** for Jaipur latency).
2. From **Project Settings → API**, copy:
   - **Project URL** (`VITE_SUPABASE_URL`)
   - **Anon public key** (`VITE_SUPABASE_ANON_KEY`)
   - Keep the **`service_role` key strictly server-side** (FastAPI backend only). Never place it in `.env`, frontend code, or Git.

## 2. Configure Frontend Environment Variables
Create a local `.env` file from `.env.example`:

```bash
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-public-anon-key>
```

## 3. Run SQL Migrations (In Exact Order)
In **Supabase Dashboard → SQL Editor**, execute each file in order:
1. `supabase/migrations/0001_initial_schema.sql` — enums, all 19 tables, PK/FK constraints, indexes, `updated_at` triggers, signup & role-escalation protection triggers.
2. `supabase/migrations/0002_rls_policies.sql` — `SECURITY DEFINER` RBAC helpers and Row Level Security policies on all 19 tables.
3. `supabase/migrations/0003_storage_buckets.sql` — `cafe-photos` (public read, owner-scoped write) and `verification-docs` (private owner + admin only).
4. `supabase/migrations/0004_owner_portal_hardening.sql` — applicant pending submissions, auto-promotion trigger, resubmission RPC, engagement RPC, Storage UUID check.
5. `supabase/migrations/0005_admin_panel_and_audit.sql` — admin taxonomy tables, admin RPCs, audit logging.
6. `supabase/migrations/0006_geospatial_discovery.sql` — PostGIS `location` column, GiST index, `cafes_within_radius` RPC.
7. `supabase/migrations/0007_security_and_integrity_fixes.sql` — `anon` function grants, `is_active_user()`, KYC column protection, resubmission trigger fix, moderation bypass guards, composite FKs, atomic `redeem_offer` / `set_cafe_cover_photo` RPCs, and ILIKE wildcard escaping.

## 4. Configure Supabase Auth URLs & Email Verification
In **Authentication → Providers → Email**:
- Enable **Confirm email** (email verification required before full account access).
- Set **Minimum password length** to `8`.

In **Authentication → URL Configuration**:
- **Site URL**: `http://localhost:3000` (or your deployed production origin).
- **Redirect URLs**:
  - `http://localhost:3000/auth/callback`
  - `http://localhost:3000/reset-password`
  - Add matching production HTTPS URLs before launch.

## 5. Promote Your First Admin / Owner (SQL Editor Only)
All new signups are automatically assigned `role = 'customer'` by the `handle_new_user()` trigger regardless of any metadata passed by the client. Promote trusted accounts strictly through the Supabase SQL Editor (which runs as a privileged DB role):

```sql
-- Promote your verified account to admin
UPDATE public.profiles
SET role = 'admin'
WHERE email = 'your-admin-email@example.com';

-- Promote a café owner account
UPDATE public.profiles
SET role = 'owner'
WHERE email = 'owner-email@example.com';
```

## 6. Security & RLS Verification Checklist
- [ ] Signing up with `data: { role: 'admin' }` still creates `profiles.role = 'customer'`.
- [ ] Customer calling `UPDATE public.profiles SET role = 'admin'` raises a Forbidden exception.
- [ ] Customer cannot read another user's `favourites`, `notifications`, `search_history`, `user_preferences`, or `loyalty_transactions`.
- [ ] Owner A cannot modify `cafes`, `cafe_menus`, `cafe_photos`, or `offers` belonging to Owner B.
- [ ] Owner cannot change `cafes.verification_status` from `'pending'` to `'approved'`.
- [ ] Non-admin cannot read or insert into `admin_actions`, and even admins cannot `UPDATE` or `DELETE` audit entries.
- [ ] Unauthenticated requests to `/owner` or `/admin` redirect to `/login`.
