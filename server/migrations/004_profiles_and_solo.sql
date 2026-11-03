ALTER TABLE profiles ADD COLUMN IF NOT EXISTS username text;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS profile_image text;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS profile_avatar_style text NOT NULL DEFAULT 'man';
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS profile_avatar_updated_at timestamptz;

UPDATE profiles
SET username = left(
  COALESCE(NULLIF(regexp_replace(lower(display_name), '[^a-z0-9_]+', '_', 'g'), ''), 'member'),
  11
) || '_' || right(replace(id::text, '-', ''), 8)
WHERE username IS NULL OR username = '';

ALTER TABLE profiles ALTER COLUMN username SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_lower_unique ON profiles (lower(username));

CREATE TABLE IF NOT EXISTS solo_problems (
  user_id uuid NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  problem_id uuid NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
  added_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  PRIMARY KEY(user_id, problem_id)
);
CREATE INDEX IF NOT EXISTS solo_problems_user_time ON solo_problems(user_id, added_at DESC);
