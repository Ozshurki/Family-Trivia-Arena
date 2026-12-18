-- Migration: 0004_add_scavenger_game_mode
-- Description: Add 'scavenger' game mode to public.game_mode_type enum.

ALTER TYPE public.game_mode_type ADD VALUE IF NOT EXISTS 'scavenger';
