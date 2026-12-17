ALTER TABLE sessions ADD COLUMN experience_mode TEXT NOT NULL DEFAULT 'fgd' CHECK (experience_mode IN ('fgd','game'));
