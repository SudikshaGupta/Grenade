ALTER TABLE profiles ADD COLUMN IF NOT EXISTS avatar_style text NOT NULL DEFAULT 'ember';
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS avatar_updated_at timestamptz;
DO $$ BEGIN
  ALTER TABLE profiles ADD CONSTRAINT profiles_avatar_style_check CHECK (avatar_style IN ('ember','orbit','raven'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
