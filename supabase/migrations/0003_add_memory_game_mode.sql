-- Migration: 0003_add_memory_game_mode
-- Description: Add 'memory' game mode to public.game_mode_type enum.

ALTER TYPE public.game_mode_type ADD VALUE IF NOT EXISTS 'memory';
