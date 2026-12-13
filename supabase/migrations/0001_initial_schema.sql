-- Migration: 0001_initial_schema
-- Description: Create core enums, tables, indexes, and Supabase Realtime publication for Family Trivia Arena.

-- 1. Enums
CREATE TYPE public.game_mode_type AS ENUM (
    'territories',
    'bomb',
    'monsters',
    'map_race'
);

CREATE TYPE public.room_status AS ENUM (
    'lobby',
    'active',
    'duel',
    'champion_duel',
    'finished'
);

CREATE TYPE public.age_group_type AS ENUM (
    'kids',
    'teens',
    'adults'
);

CREATE TYPE public.question_type AS ENUM (
    'text',
    'emoji',
    'action'
);

-- 2. Tables
CREATE TABLE public.rooms (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    code varchar(4) NOT NULL UNIQUE,
    game_mode public.game_mode_type NOT NULL,
    status public.room_status NOT NULL DEFAULT 'lobby',
    settings_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
    state_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.teams (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
    name varchar(100) NOT NULL,
    color varchar(32) NOT NULL,
    score int NOT NULL DEFAULT 0
);

CREATE TABLE public.players (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
    team_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,
    auth_user_id uuid NOT NULL,
    nickname varchar(50) NOT NULL,
    avatar varchar(64) NOT NULL,
    age_group public.age_group_type NOT NULL,
    is_host boolean NOT NULL DEFAULT false
);

CREATE TABLE public.questions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    age_group public.age_group_type NOT NULL,
    type public.question_type NOT NULL,
    prompt text NOT NULL,
    options jsonb NOT NULL DEFAULT '[]'::jsonb,
    correct_answer varchar(255) NOT NULL DEFAULT ''
);

CREATE TABLE public.round_turns (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
    question_id uuid REFERENCES public.questions(id) ON DELETE SET NULL,
    is_duel boolean NOT NULL DEFAULT false,
    challenger_id uuid NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    opponent_id uuid REFERENCES public.players(id) ON DELETE SET NULL,
    winner_team_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,
    winner_player_id uuid REFERENCES public.players(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Indexes
CREATE INDEX idx_teams_room_id ON public.teams(room_id);

CREATE INDEX idx_players_room_id ON public.players(room_id);
CREATE INDEX idx_players_team_id ON public.players(team_id);
CREATE INDEX idx_players_auth_user_id ON public.players(auth_user_id);

CREATE INDEX idx_questions_age_group_type ON public.questions(age_group, type);

CREATE INDEX idx_round_turns_room_id ON public.round_turns(room_id);
CREATE INDEX idx_round_turns_question_id ON public.round_turns(question_id);
CREATE INDEX idx_round_turns_challenger_id ON public.round_turns(challenger_id);
CREATE INDEX idx_round_turns_opponent_id ON public.round_turns(opponent_id);
CREATE INDEX idx_round_turns_winner_team_id ON public.round_turns(winner_team_id);
CREATE INDEX idx_round_turns_winner_player_id ON public.round_turns(winner_player_id);

-- 4. Realtime Publication
ALTER PUBLICATION supabase_realtime ADD TABLE public.rooms;
ALTER PUBLICATION supabase_realtime ADD TABLE public.teams;
ALTER PUBLICATION supabase_realtime ADD TABLE public.players;
