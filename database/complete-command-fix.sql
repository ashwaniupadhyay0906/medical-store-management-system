USE pragati_medical_store;

CREATE TABLE IF NOT EXISTS shop_settings (
  shop_id BIGINT UNSIGNED PRIMARY KEY,
  invoice_prefix VARCHAR(20) NOT NULL DEFAULT 'INV',
  sales_return_prefix VARCHAR(20) NOT NULL DEFAULT 'SR',
  purchase_return_prefix VARCHAR(20) NOT NULL DEFAULT 'PR',
  upi_id VARCHAR(160) NULL,
  customer_id_prefix VARCHAR(5) NOT NULL DEFAULT 'PM',
  customer_id_start_number INT UNSIGNED NOT NULL DEFAULT 1,
  customer_id_next_number INT UNSIGNED NOT NULL DEFAULT 1,
  supplier_id_prefix VARCHAR(5) NOT NULL DEFAULT 'SUP',
  supplier_id_start_number INT UNSIGNED NOT NULL DEFAULT 1,
  supplier_id_next_number INT UNSIGNED NOT NULL DEFAULT 1,
  low_stock INT NOT NULL DEFAULT 10,
  expiry_days INT NOT NULL DEFAULT 60,
  notify_low_stock BOOLEAN NOT NULL DEFAULT TRUE,
  notify_expiry BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_shop_settings_shop FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE
);

ALTER TABLE customers ADD COLUMN customer_id VARCHAR(32) NULL;
ALTER TABLE customers ADD COLUMN customer_type VARCHAR(30) NOT NULL DEFAULT 'Retail';
ALTER TABLE customers ADD COLUMN email VARCHAR(190) NULL;
ALTER TABLE customers ADD COLUMN city VARCHAR(120) NULL;
ALTER TABLE customers ADD COLUMN state VARCHAR(120) NULL;
ALTER TABLE customers ADD COLUMN pin VARCHAR(12) NULL;

ALTER TABLE suppliers ADD COLUMN supplier_id VARCHAR(32) NULL;
ALTER TABLE suppliers ADD COLUMN email VARCHAR(190) NULL;
ALTER TABLE suppliers ADD COLUMN city VARCHAR(120) NULL;
ALTER TABLE suppliers ADD COLUMN state VARCHAR(120) NULL;
ALTER TABLE suppliers ADD COLUMN pin VARCHAR(12) NULL;

ALTER TABLE users ADD COLUMN last_login_at DATETIME NULL;
ALTER TABLE users ADD COLUMN profile_photo_url VARCHAR(700) NULL;
ALTER TABLE users ADD COLUMN security_question_2 VARCHAR(255) NULL;
ALTER TABLE users ADD COLUMN security_answer_hash_2 TEXT NULL;
ALTER TABLE shops ADD COLUMN profile_photo_url VARCHAR(700) NULL;

-- Final durable session history tables used by Security & Password -> Active Sessions.
CREATE TABLE IF NOT EXISTS auth_session_meta (
  session_id BIGINT UNSIGNED PRIMARY KEY,
  ip_address VARCHAR(64) NOT NULL,
  browser VARCHAR(80) NOT NULL,
  device VARCHAR(80) NOT NULL,
  operating_system VARCHAR(80) NOT NULL,
  timezone VARCHAR(80) NULL,
  last_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_session_meta_session FOREIGN KEY (session_id) REFERENCES auth_sessions(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS auth_session_history (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  session_id BIGINT UNSIGNED NULL,
  started_at DATETIME NOT NULL,
  ended_at DATETIME NULL,
  end_reason VARCHAR(40) NULL,
  ip_address VARCHAR(64) NOT NULL,
  browser VARCHAR(80) NOT NULL,
  device VARCHAR(80) NOT NULL,
  operating_system VARCHAR(80) NOT NULL,
  timezone VARCHAR(80) NULL,
  INDEX ix_session_history_user (user_id, started_at),
  CONSTRAINT fk_session_history_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
