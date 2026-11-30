CREATE TABLE IF NOT EXISTS marketplace.account_restrictions (
 user_id text PRIMARY KEY REFERENCES marketplace.profiles(user_id), blocked boolean NOT NULL DEFAULT false,
 reason text NOT NULL DEFAULT '', updated_by text REFERENCES marketplace.profiles(user_id), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS marketplace.user_preferences (
 user_id text PRIMARY KEY REFERENCES marketplace.profiles(user_id), time_zone text NOT NULL DEFAULT 'Atlantic/Reykjavik',
 show_read_notifications boolean NOT NULL DEFAULT true, payment_preference text NOT NULL DEFAULT 'mobile'
 CHECK(payment_preference IN ('mobile','card','bank')), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS marketplace.platform_settings (
 id boolean PRIMARY KEY DEFAULT true CHECK(id), auction_creation_enabled boolean NOT NULL DEFAULT true,
 bidding_enabled boolean NOT NULL DEFAULT true, messaging_enabled boolean NOT NULL DEFAULT true,
 maintenance_mode boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO marketplace.platform_settings(id) VALUES(true) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS marketplace.addresses (
 id uuid PRIMARY KEY, user_id text NOT NULL REFERENCES marketplace.profiles(user_id), label text NOT NULL,
 name text NOT NULL, address text NOT NULL, area text NOT NULL, phone text NOT NULL,
 is_default boolean NOT NULL DEFAULT false, archived boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS addresses_default_idx ON marketplace.addresses(user_id) WHERE is_default AND NOT archived;
CREATE TABLE IF NOT EXISTS marketplace.saved_products (
 user_id text NOT NULL REFERENCES marketplace.profiles(user_id),product_id uuid NOT NULL REFERENCES marketplace.products(id),
 created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(user_id,product_id)
);
CREATE TABLE IF NOT EXISTS marketplace.auctions (
 id uuid PRIMARY KEY, seller_id text NOT NULL REFERENCES marketplace.profiles(user_id), product_id uuid NOT NULL REFERENCES marketplace.products(id),
 product_snapshot jsonb NOT NULL, starting_price numeric(18,2) NOT NULL CHECK(starting_price>0), increment numeric(18,2) NOT NULL CHECK(increment>0),
 starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL CHECK(ends_at>starts_at),
 status text NOT NULL DEFAULT 'published' CHECK(status IN ('published','hidden','closed','cancelled')),
 winner_id text REFERENCES marketplace.profiles(user_id), winning_amount numeric(18,2),
 stock_released boolean NOT NULL DEFAULT false, winner_order_id uuid UNIQUE REFERENCES marketplace.orders(id),
 submission_key uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),closed_at timestamptz,
 UNIQUE(seller_id,submission_key)
);
CREATE INDEX IF NOT EXISTS auctions_due_idx ON marketplace.auctions(ends_at) WHERE status IN ('published','hidden');
CREATE TABLE IF NOT EXISTS marketplace.auction_bids (
 id uuid PRIMARY KEY,auction_id uuid NOT NULL REFERENCES marketplace.auctions(id),bidder_id text NOT NULL REFERENCES marketplace.profiles(user_id),
 amount numeric(18,2) NOT NULL CHECK(amount>0),submission_key uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(auction_id,bidder_id,submission_key)
);
CREATE INDEX IF NOT EXISTS auction_bids_top_idx ON marketplace.auction_bids(auction_id,amount DESC,created_at,id);
ALTER TABLE marketplace.delivery_quotes ADD COLUMN IF NOT EXISTS auction_id uuid REFERENCES marketplace.auctions(id);
CREATE TABLE IF NOT EXISTS marketplace.conversations (
 id uuid PRIMARY KEY, customer_id text NOT NULL REFERENCES marketplace.profiles(user_id),seller_id text NOT NULL REFERENCES marketplace.profiles(user_id),
 product_id uuid REFERENCES marketplace.products(id),order_id uuid REFERENCES marketplace.orders(id),
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),CHECK(customer_id<>seller_id),
 CHECK((product_id IS NOT NULL AND order_id IS NULL) OR (order_id IS NOT NULL AND product_id IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS conversations_product_idx ON marketplace.conversations(customer_id,seller_id,product_id) WHERE product_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS conversations_order_idx ON marketplace.conversations(customer_id,seller_id,order_id) WHERE order_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS marketplace.messages (
 id uuid PRIMARY KEY, conversation_id uuid NOT NULL REFERENCES marketplace.conversations(id),sender_id text NOT NULL REFERENCES marketplace.profiles(user_id),
 body text NOT NULL,submission_key uuid NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(conversation_id,sender_id,submission_key)
);
CREATE TABLE IF NOT EXISTS marketplace.disputes (
 id uuid PRIMARY KEY,order_id uuid NOT NULL REFERENCES marketplace.orders(id),customer_id text NOT NULL REFERENCES marketplace.profiles(user_id),
 seller_id text NOT NULL REFERENCES marketplace.profiles(user_id),reason text NOT NULL,
 status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','responded','resolved','rejected')),
 response text NOT NULL DEFAULT '',resolution text NOT NULL DEFAULT '',reviewed_by text REFERENCES marketplace.profiles(user_id),
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(order_id,seller_id)
);
ALTER TABLE marketplace.notifications ADD COLUMN IF NOT EXISTS target jsonb NOT NULL DEFAULT '{}';
CREATE INDEX IF NOT EXISTS conversations_customer_idx ON marketplace.conversations(customer_id,updated_at DESC);
CREATE INDEX IF NOT EXISTS conversations_seller_idx ON marketplace.conversations(seller_id,updated_at DESC);
CREATE INDEX IF NOT EXISTS messages_conversation_idx ON marketplace.messages(conversation_id,created_at,id);
