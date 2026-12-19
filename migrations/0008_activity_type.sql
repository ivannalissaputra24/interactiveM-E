ALTER TABLE activities ADD COLUMN activity_type TEXT NOT NULL DEFAULT 'facilitation' CHECK (activity_type IN ('facilitation','assessment','game'));
