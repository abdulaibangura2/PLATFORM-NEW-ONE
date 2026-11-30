-- Preserve profile creation dates from Neon Auth where they are available.
-- Older profiles without a matching provider timestamp remain NULL rather than
-- being assigned a misleading migration date.
ALTER TABLE marketplace.profiles ADD COLUMN IF NOT EXISTS created_at timestamptz;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'neon_auth' AND table_name = 'user' AND column_name = 'createdAt'
    ) THEN
        EXECUTE 'UPDATE marketplace.profiles AS p
            SET created_at = u."createdAt"
            FROM neon_auth."user" AS u
            WHERE u.id::text = p.user_id AND p.created_at IS NULL';
    END IF;
END
$$;

ALTER TABLE marketplace.profiles ALTER COLUMN created_at SET DEFAULT now();
CREATE INDEX IF NOT EXISTS profiles_created_at_idx ON marketplace.profiles(created_at DESC);
