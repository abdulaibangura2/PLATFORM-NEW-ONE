-- Reviewed against live information_schema on 2026-10-23.
-- Additive only: no existing users, sessions, products, OTP or neon_auth tables altered.
CREATE TABLE IF NOT EXISTS marketplace.api_migrations (
 version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS marketplace.role_assignments (
 user_id text PRIMARY KEY REFERENCES marketplace.profiles(user_id),
 role text NOT NULL CHECK (role='admin'),
 granted_at timestamptz NOT NULL DEFAULT now(),
 granted_by text NOT NULL
);
CREATE TABLE IF NOT EXISTS marketplace.seller_applications (
 id uuid PRIMARY KEY,
 user_id text UNIQUE NOT NULL REFERENCES marketplace.profiles(user_id),
 business_name text NOT NULL CHECK (length(business_name) BETWEEN 2 AND 160),
 phone text NOT NULL, address text NOT NULL DEFAULT '', description text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
 submitted_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 reviewed_at timestamptz, reviewed_by text REFERENCES marketplace.profiles(user_id),
 review_reason text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS seller_applications_status_idx ON marketplace.seller_applications(status,submitted_at);
CREATE TABLE IF NOT EXISTS marketplace.activity_events (
 id uuid PRIMARY KEY, actor_id text NOT NULL REFERENCES marketplace.profiles(user_id),
 kind text NOT NULL, record_id text NOT NULL, details jsonb NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS activity_events_created_idx ON marketplace.activity_events(created_at DESC);
CREATE TABLE IF NOT EXISTS marketplace.notifications (
 id uuid PRIMARY KEY, recipient_id text REFERENCES marketplace.profiles(user_id),
 audience text NOT NULL CHECK (audience IN ('admin','user')),
 event_id uuid NOT NULL REFERENCES marketplace.activity_events(id),
 title text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((audience='admin' AND recipient_id IS NULL) OR (audience='user' AND recipient_id IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS marketplace.notification_reads (
 notification_id uuid NOT NULL REFERENCES marketplace.notifications(id),
 user_id text NOT NULL REFERENCES marketplace.profiles(user_id),
 read_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(notification_id,user_id)
);
