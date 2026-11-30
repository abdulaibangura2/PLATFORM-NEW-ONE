-- Additive commerce storage. Existing products, identities and auth are retained.
CREATE TABLE IF NOT EXISTS marketplace.cart_items (
 customer_id text NOT NULL REFERENCES marketplace.profiles(user_id),
 product_id uuid NOT NULL REFERENCES marketplace.products(id),
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 10000),
 updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(customer_id,product_id)
);
-- No rates are seeded: business approval/configuration is required.
CREATE TABLE IF NOT EXISTS marketplace.delivery_policy (
 id boolean PRIMARY KEY DEFAULT true CHECK(id),
 revision uuid NOT NULL, active boolean NOT NULL,
 charge_basis text NOT NULL CHECK(charge_basis IN ('seller','listing','order')),
 product_fee_mode text NOT NULL CHECK(product_fee_mode IN ('replace','add')),
 discount_percent numeric(5,2) NOT NULL CHECK(discount_percent BETWEEN 0 AND 100),
 discount_min_quantity integer NOT NULL CHECK(discount_min_quantity>=2),
 combine_sellers boolean NOT NULL, eligible_categories jsonb NOT NULL,
 zones jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS marketplace.delivery_quotes (
 id uuid PRIMARY KEY, customer_id text NOT NULL REFERENCES marketplace.profiles(user_id),
 fingerprint text NOT NULL, snapshot jsonb NOT NULL,
 expires_at timestamptz NOT NULL DEFAULT now()+interval '10 minutes', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS delivery_quotes_customer_idx ON marketplace.delivery_quotes(customer_id,created_at DESC);
CREATE TABLE IF NOT EXISTS marketplace.orders (
 id uuid PRIMARY KEY, customer_id text NOT NULL REFERENCES marketplace.profiles(user_id),
 idempotency_key uuid NOT NULL, quote_id uuid NOT NULL UNIQUE REFERENCES marketplace.delivery_quotes(id),
 request_hash text NOT NULL, status text NOT NULL DEFAULT 'pending_payment' CHECK(status IN ('pending_payment','cancelled')),
 payment_status text NOT NULL DEFAULT 'unpaid' CHECK(payment_status='unpaid'),
 address jsonb NOT NULL, subtotal numeric(20,2) NOT NULL CHECK(subtotal>=0),
 delivery_fee numeric(20,2) NOT NULL CHECK(delivery_fee>=0),
 delivery_discount numeric(20,2) NOT NULL CHECK(delivery_discount BETWEEN 0 AND delivery_fee),
 total numeric(20,2) NOT NULL CHECK(total=subtotal+delivery_fee-delivery_discount),
 delivery_rule jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), cancelled_at timestamptz,
 UNIQUE(customer_id,idempotency_key)
);
CREATE INDEX IF NOT EXISTS orders_customer_idx ON marketplace.orders(customer_id,created_at DESC,id);
CREATE TABLE IF NOT EXISTS marketplace.order_sellers (
 order_id uuid NOT NULL REFERENCES marketplace.orders(id), seller_id text NOT NULL REFERENCES marketplace.profiles(user_id),
 seller_name text NOT NULL, status text NOT NULL DEFAULT 'pending_payment' CHECK(status IN ('pending_payment','cancelled')),
 subtotal numeric(20,2) NOT NULL CHECK(subtotal>=0),
 delivery_fee numeric(20,2) NOT NULL CHECK(delivery_fee>=0), delivery_discount numeric(20,2) NOT NULL CHECK(delivery_discount BETWEEN 0 AND delivery_fee),
 commission numeric(20,2) NOT NULL CHECK(commission>=0), seller_earnings numeric(20,2) NOT NULL CHECK(seller_earnings=subtotal-commission),
 cancelled_at timestamptz, PRIMARY KEY(order_id,seller_id)
);
CREATE INDEX IF NOT EXISTS order_sellers_owner_idx ON marketplace.order_sellers(seller_id,order_id);
CREATE TABLE IF NOT EXISTS marketplace.order_items (
 id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES marketplace.orders(id),
 seller_id text NOT NULL, product_id uuid NOT NULL REFERENCES marketplace.products(id),
 product_snapshot jsonb NOT NULL, quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 10000),
 unit_price numeric(18,2) NOT NULL CHECK(unit_price>0), subtotal numeric(20,2) NOT NULL CHECK(subtotal=unit_price*quantity),
 stock_restored boolean NOT NULL DEFAULT false,
 FOREIGN KEY(order_id,seller_id) REFERENCES marketplace.order_sellers(order_id,seller_id), UNIQUE(order_id,product_id)
);
