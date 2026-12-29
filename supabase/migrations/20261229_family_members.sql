BEGIN;

-- Family profiles table for Ingredia (user-owned, RLS-enforced)
CREATE TABLE IF NOT EXISTS public.family_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 80),
  age INTEGER NOT NULL CHECK (age >= 0 AND age <= 125),
  dietary_preference TEXT NOT NULL DEFAULT 'No preference' CHECK (char_length(trim(dietary_preference)) BETWEEN 1 AND 100),
  health_conditions TEXT[] NOT NULL DEFAULT '{}',
  allergies TEXT[] NOT NULL DEFAULT '{}',
  intolerances TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_family_members_user_id ON public.family_members(user_id);

CREATE OR REPLACE FUNCTION public.set_family_members_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.set_family_members_updated_at() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_family_members_updated_at ON public.family_members;
CREATE TRIGGER trg_family_members_updated_at
  BEFORE UPDATE ON public.family_members
  FOR EACH ROW
  EXECUTE FUNCTION public.set_family_members_updated_at();

ALTER TABLE public.family_members ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.family_members FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.family_members TO authenticated;

DROP POLICY IF EXISTS "Users can view own family members" ON public.family_members;
CREATE POLICY "Users can view own family members"
  ON public.family_members FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can insert own family members" ON public.family_members;
CREATE POLICY "Users can insert own family members"
  ON public.family_members FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can update own family members" ON public.family_members;
CREATE POLICY "Users can update own family members"
  ON public.family_members FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can delete own family members" ON public.family_members;
CREATE POLICY "Users can delete own family members"
  ON public.family_members FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

COMMIT;
