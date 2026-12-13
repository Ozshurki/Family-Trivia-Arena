-- Migration: 0002_rls_policies
-- Description: Enable RLS on all tables, enforce Server Authority, and block questions.correct_answer via Column-Level Security.

-- 1. Enable Row Level Security on all tables
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.round_turns ENABLE ROW LEVEL SECURITY;

-- 2. Reset privileges & enforce least-privilege grants
REVOKE ALL ON TABLE public.rooms FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.teams FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.players FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.questions FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.round_turns FROM PUBLIC, anon, authenticated;

-- Full access for .NET 9 backend (service_role)
GRANT ALL ON TABLE public.rooms TO service_role;
GRANT ALL ON TABLE public.teams TO service_role;
GRANT ALL ON TABLE public.players TO service_role;
GRANT ALL ON TABLE public.questions TO service_role;
GRANT ALL ON TABLE public.round_turns TO service_role;

-- Read-only access for authenticated players (Supabase Anonymous Auth)
GRANT SELECT ON TABLE public.rooms TO authenticated;
GRANT SELECT ON TABLE public.teams TO authenticated;
GRANT SELECT ON TABLE public.players TO authenticated;
GRANT SELECT ON TABLE public.round_turns TO authenticated;

-- Column-Level Security on questions: exclude correct_answer from authenticated role
GRANT SELECT (id, age_group, type, prompt, options) ON TABLE public.questions TO authenticated;

-- 3. Private helper function to avoid infinite recursion in RLS policies
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.is_room_member(p_room_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT (SELECT auth.uid()) IS NOT NULL
        AND EXISTS (
            SELECT 1
            FROM public.players p
            WHERE p.room_id = p_room_id
              AND p.auth_user_id = (SELECT auth.uid())
        );
$$;

REVOKE ALL ON FUNCTION private.is_room_member(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_room_member(uuid) TO authenticated, service_role;

-- 4. RLS Policies (SELECT for authenticated room members; mutations via .NET 9 service_role only)
CREATE POLICY "Room members can view their rooms"
    ON public.rooms
    FOR SELECT
    TO authenticated
    USING (private.is_room_member(id));

CREATE POLICY "Room members can view teams"
    ON public.teams
    FOR SELECT
    TO authenticated
    USING (private.is_room_member(room_id));

CREATE POLICY "Room members can view players"
    ON public.players
    FOR SELECT
    TO authenticated
    USING (
        auth_user_id = (SELECT auth.uid())
        OR private.is_room_member(room_id)
    );

CREATE POLICY "Room members can view round turns"
    ON public.round_turns
    FOR SELECT
    TO authenticated
    USING (private.is_room_member(room_id));

CREATE POLICY "Authenticated users can view question prompts"
    ON public.questions
    FOR SELECT
    TO authenticated
    USING ((SELECT auth.uid()) IS NOT NULL);
