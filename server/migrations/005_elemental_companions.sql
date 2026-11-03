ALTER TABLE profiles DROP CONSTRAINT IF EXISTS profiles_avatar_style_check;

UPDATE profiles
SET avatar_style = CASE avatar_style
  WHEN 'orbit' THEN 'water'
  WHEN 'ember' THEN 'fire'
  WHEN 'raven' THEN 'wind'
  ELSE avatar_style
END
WHERE avatar_style IN ('orbit', 'ember', 'raven');

ALTER TABLE profiles ALTER COLUMN avatar_style SET DEFAULT 'fire';
ALTER TABLE profiles ADD CONSTRAINT profiles_avatar_style_check
  CHECK (avatar_style IN ('water', 'fire', 'earth', 'wind'));
