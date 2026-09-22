-- Pragati Medical Store: single-shop MySQL 8+ database schema
CREATE DATABASE IF NOT EXISTS pragati_medical_store
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE pragati_medical_store;

CREATE TABLE IF NOT EXISTS shops (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  name VARCHAR(160) NOT NULL,
  owner_name VARCHAR(160) NOT NULL,
  email VARCHAR(190), mobile VARCHAR(20), whatsapp VARCHAR(20),
  address TEXT, city VARCHAR(120), state VARCHAR(120), pin VARCHAR(12), gstin VARCHAR(32), drug_license_no VARCHAR(64),
  opening_time VARCHAR(30), closing_time VARCHAR(30), weekly_holiday VARCHAR(40),
  pharmacy_registration_no VARCHAR(100), pharmacist_name VARCHAR(160), pharmacist_registration_no VARCHAR(100), pharmacist_qualification VARCHAR(255), license_validity DATE,
  invoice_prefix VARCHAR(20) NOT NULL DEFAULT 'INV',
  sales_return_prefix VARCHAR(20) NOT NULL DEFAULT 'SR',
  purchase_return_prefix VARCHAR(20) NOT NULL DEFAULT 'PR',
  upi_id VARCHAR(160), low_stock_limit INT NOT NULL DEFAULT 10,
  expiry_alert_days INT NOT NULL DEFAULT 60,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS users (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  shop_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(160) NOT NULL, email VARCHAR(190) NOT NULL,
  username VARCHAR(120), mobile VARCHAR(20), password_hash VARCHAR(255) NOT NULL,
  role ENUM('ADMIN','MANAGER','STAFF') NOT NULL DEFAULT 'STAFF', active BOOLEAN NOT NULL DEFAULT TRUE,
  account_status VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
  deletion_requested_at DATETIME NULL, deletion_scheduled_at DATETIME NULL, deactivated_at DATETIME NULL,
  permissions_json TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_user_email (email),
  CONSTRAINT fk_user_shop FOREIGN KEY (shop_id) REFERENCES shops(id)
);

CREATE TABLE IF NOT EXISTS pharmacy_qualifications (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  shop_id BIGINT UNSIGNED NOT NULL, user_id BIGINT UNSIGNED NOT NULL,
  qualification VARCHAR(255) NOT NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_pharmacy_qualification (shop_id,user_id,qualification),
  CONSTRAINT fk_pharmacy_qualification_shop FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE,
  CONSTRAINT fk_pharmacy_qualification_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL,
  expires_at DATETIME NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_auth_token (token_hash),
  INDEX ix_auth_expiry (expires_at),
  CONSTRAINT fk_auth_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS medicine_categories (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  shop_id BIGINT UNSIGNED NOT NULL, name VARCHAR(120) NOT NULL,
  UNIQUE KEY uq_category (shop_id,name),
  CONSTRAINT fk_category_shop FOREIGN KEY (shop_id) REFERENCES shops(id)
);

CREATE TABLE IF NOT EXISTS medicines (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  shop_id BIGINT UNSIGNED NOT NULL, category_id BIGINT UNSIGNED NULL,
  name VARCHAR(200) NOT NULL, batch_no VARCHAR(80), mfg_date DATE, expiry_date DATE,
  unit VARCHAR(40) NOT NULL DEFAULT 'Tablet', packaging_size VARCHAR(80), packaging_unit VARCHAR(40),
  quantity DECIMAL(12,2) NOT NULL DEFAULT 0, reorder_level DECIMAL(12,2) NOT NULL DEFAULT 0,
  purchase_rate DECIMAL(12,2) NOT NULL DEFAULT 0, mrp DECIMAL(12,2) NOT NULL DEFAULT 0,
  selling_rate DECIMAL(12,2) NOT NULL DEFAULT 0, gst_percent DECIMAL(5,2) NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX ix_medicine_stock (shop_id,name,batch_no),
  INDEX ix_medicine_expiry (shop_id,expiry_date),
  CONSTRAINT fk_medicine_shop FOREIGN KEY (shop_id) REFERENCES shops(id),
  CONSTRAINT fk_medicine_category FOREIGN KEY (category_id) REFERENCES medicine_categories(id)
);

CREATE TABLE IF NOT EXISTS stock_locations (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  shop_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(160) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_stock_location (shop_id,name),
  INDEX ix_stock_location_shop (shop_id,active),
  CONSTRAINT fk_stock_location_shop FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS customers (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, shop_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(160) NOT NULL, mobile VARCHAR(20), address TEXT, doctor_name VARCHAR(160),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX ix_customer_search (shop_id,name,mobile), CONSTRAINT fk_customer_shop FOREIGN KEY (shop_id) REFERENCES shops(id)
);

CREATE TABLE IF NOT EXISTS suppliers (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, shop_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(160) NOT NULL, mobile VARCHAR(20), address TEXT, gstin VARCHAR(32),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX ix_supplier_search (shop_id,name,mobile), CONSTRAINT fk_supplier_shop FOREIGN KEY (shop_id) REFERENCES shops(id)
);

CREATE TABLE IF NOT EXISTS purchases (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, shop_id BIGINT UNSIGNED NOT NULL,
  supplier_id BIGINT UNSIGNED NULL, order_no VARCHAR(48) NOT NULL, supplier_invoice_no VARCHAR(80),
  purchase_date DATE NOT NULL, payment_mode VARCHAR(30) NOT NULL DEFAULT 'Cash',
  total_amount DECIMAL(12,2) NOT NULL DEFAULT 0, paid_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  item_discount_amount DECIMAL(12,2) NOT NULL DEFAULT 0, subtotal_discount_percent DECIMAL(5,2) NOT NULL DEFAULT 0, subtotal_discount_amount DECIMAL(12,2) NOT NULL DEFAULT 0, gst_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  status ENUM('DRAFT','RECEIVED','CANCELLED') NOT NULL DEFAULT 'RECEIVED', created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_purchase_number (shop_id,order_no), CONSTRAINT fk_purchase_shop FOREIGN KEY (shop_id) REFERENCES shops(id),
  CONSTRAINT fk_purchase_supplier FOREIGN KEY (supplier_id) REFERENCES suppliers(id)
);

CREATE TABLE IF NOT EXISTS purchase_items (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, purchase_id BIGINT UNSIGNED NOT NULL, medicine_id BIGINT UNSIGNED NULL,
  medicine_name VARCHAR(200) NOT NULL, batch_no VARCHAR(80), expiry_date DATE, quantity DECIMAL(12,2) NOT NULL,
  unit VARCHAR(40), purchase_rate DECIMAL(12,2) NOT NULL, selling_rate DECIMAL(12,2) NOT NULL,
  mrp DECIMAL(12,2) NOT NULL DEFAULT 0, discount_received_percent DECIMAL(5,2) NOT NULL DEFAULT 0, discount_received_amount DECIMAL(12,2) NOT NULL DEFAULT 0, amount DECIMAL(12,2) NOT NULL,
  CONSTRAINT fk_purchase_item_purchase FOREIGN KEY (purchase_id) REFERENCES purchases(id) ON DELETE CASCADE,
  CONSTRAINT fk_purchase_item_medicine FOREIGN KEY (medicine_id) REFERENCES medicines(id)
);

CREATE TABLE IF NOT EXISTS invoices (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, shop_id BIGINT UNSIGNED NOT NULL, customer_id BIGINT UNSIGNED NULL,
  invoice_no VARCHAR(48) NOT NULL, invoice_date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  payment_mode VARCHAR(30) NOT NULL DEFAULT 'Cash', payment_status ENUM('PAID','PARTIAL','DUE') NOT NULL DEFAULT 'PAID',
  subtotal DECIMAL(12,2) NOT NULL DEFAULT 0, discount_amount DECIMAL(12,2) NOT NULL DEFAULT 0, subtotal_discount_percent DECIMAL(5,2) NOT NULL DEFAULT 0, subtotal_discount_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  cgst_amount DECIMAL(12,2) NOT NULL DEFAULT 0, sgst_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  igst_amount DECIMAL(12,2) NOT NULL DEFAULT 0, round_off DECIMAL(12,2) NOT NULL DEFAULT 0,
  grand_total DECIMAL(12,2) NOT NULL DEFAULT 0, paid_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  balance_amount DECIMAL(12,2) NOT NULL DEFAULT 0, prescription_no VARCHAR(80), doctor_name VARCHAR(160),
  status ENUM('COMPLETED','CANCELLED') NOT NULL DEFAULT 'COMPLETED', created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_invoice_number (shop_id,invoice_no), INDEX ix_invoice_date (shop_id,invoice_date),
  CONSTRAINT fk_invoice_shop FOREIGN KEY (shop_id) REFERENCES shops(id), CONSTRAINT fk_invoice_customer FOREIGN KEY (customer_id) REFERENCES customers(id)
);

CREATE TABLE IF NOT EXISTS invoice_items (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, invoice_id BIGINT UNSIGNED NOT NULL, medicine_id BIGINT UNSIGNED NULL,
  medicine_name VARCHAR(200) NOT NULL, batch_no VARCHAR(80), expiry_date DATE, quantity DECIMAL(12,2) NOT NULL,
  unit VARCHAR(40), mrp DECIMAL(12,2) NOT NULL DEFAULT 0, rate DECIMAL(12,2) NOT NULL,
  discount_percent DECIMAL(5,2) NOT NULL DEFAULT 0, gst_percent DECIMAL(5,2) NOT NULL DEFAULT 0, amount DECIMAL(12,2) NOT NULL,
  CONSTRAINT fk_invoice_item_invoice FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE,
  CONSTRAINT fk_invoice_item_medicine FOREIGN KEY (medicine_id) REFERENCES medicines(id)
);

CREATE TABLE IF NOT EXISTS returns (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, shop_id BIGINT UNSIGNED NOT NULL,
  return_no VARCHAR(48) NOT NULL, return_type ENUM('SALE','PURCHASE') NOT NULL,
  reference_id BIGINT UNSIGNED NOT NULL, return_date DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reason TEXT, return_amount DECIMAL(12,2) NOT NULL DEFAULT 0, revised_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_return_number (shop_id,return_no), CONSTRAINT fk_return_shop FOREIGN KEY (shop_id) REFERENCES shops(id)
);

CREATE TABLE IF NOT EXISTS return_items (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, return_id BIGINT UNSIGNED NOT NULL, medicine_id BIGINT UNSIGNED NULL, source_item_id BIGINT UNSIGNED NULL,
  medicine_name VARCHAR(200) NOT NULL, batch_no VARCHAR(80), quantity DECIMAL(12,2) NOT NULL,
  rate DECIMAL(12,2) NOT NULL, amount DECIMAL(12,2) NOT NULL,
  CONSTRAINT fk_return_item_return FOREIGN KEY (return_id) REFERENCES returns(id) ON DELETE CASCADE,
  CONSTRAINT fk_return_item_medicine FOREIGN KEY (medicine_id) REFERENCES medicines(id)
);

CREATE TABLE IF NOT EXISTS expenses_income (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, shop_id BIGINT UNSIGNED NOT NULL,
  entry_type ENUM('EXPENSE','INCOME') NOT NULL, title VARCHAR(200) NOT NULL, amount DECIMAL(12,2) NOT NULL,
  entry_date DATE NULL, notes TEXT, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX ix_finance_date (shop_id,entry_date), CONSTRAINT fk_finance_shop FOREIGN KEY (shop_id) REFERENCES shops(id)
);

CREATE TABLE IF NOT EXISTS finance_categories (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, shop_id BIGINT UNSIGNED NOT NULL,
  entry_type ENUM('EXPENSE','INCOME') NOT NULL, name VARCHAR(100) NOT NULL, active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_finance_category (shop_id,entry_type,name), INDEX ix_finance_category_shop (shop_id,entry_type),
  CONSTRAINT fk_finance_category_shop FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS finance_settlements (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, shop_id BIGINT UNSIGNED NOT NULL, finance_id BIGINT UNSIGNED NOT NULL,
  amount DECIMAL(12,2) NOT NULL, payment_mode ENUM('CASH','UPI','CARD','BANK','CREDIT') NOT NULL,
  settled_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, reference_no VARCHAR(80) NULL, notes TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX ix_finance_settlement (shop_id,finance_id),
  CONSTRAINT fk_finance_settlement_shop FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE,
  CONSTRAINT fk_finance_settlement_finance FOREIGN KEY (finance_id) REFERENCES expenses_income(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS support_tickets (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, ticket_no VARCHAR(48) NOT NULL,
  sender_email VARCHAR(190), subject VARCHAR(255) NOT NULL, problem_details TEXT NOT NULL,
  status ENUM('OPEN','IN_PROGRESS','RESOLVED','CLOSED') NOT NULL DEFAULT 'OPEN',
  resolution_notes TEXT, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, resolved_at DATETIME NULL,
  UNIQUE KEY uq_ticket_number (ticket_no)
);

CREATE TABLE IF NOT EXISTS activity_logs (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, shop_id BIGINT UNSIGNED NOT NULL, user_id BIGINT UNSIGNED NULL,
  action VARCHAR(100) NOT NULL, entity_type VARCHAR(60), entity_id BIGINT UNSIGNED NULL, details JSON,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX ix_activity (shop_id,created_at),
  CONSTRAINT fk_activity_shop FOREIGN KEY (shop_id) REFERENCES shops(id), CONSTRAINT fk_activity_user FOREIGN KEY (user_id) REFERENCES users(id)
);

INSERT INTO shops (id,name,owner_name,invoice_prefix,sales_return_prefix,purchase_return_prefix)
VALUES (1,'Pragati Medical Store','Ashwani Upadhyay','INV','SR','PR')
ON DUPLICATE KEY UPDATE name=VALUES(name);

-- Extended profile and settings fields used by the current frontend.
DROP PROCEDURE IF EXISTS add_column_if_missing;
DELIMITER //
CREATE PROCEDURE add_column_if_missing(IN p_table_name VARCHAR(64), IN p_column_name VARCHAR(64), IN p_column_definition TEXT)
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = DATABASE() AND table_name = p_table_name AND column_name = p_column_name
  ) THEN
    SET @statement = CONCAT('ALTER TABLE `', p_table_name, '` ADD COLUMN `', p_column_name, '` ', p_column_definition);
    PREPARE statement_to_run FROM @statement;
    EXECUTE statement_to_run;
    DEALLOCATE PREPARE statement_to_run;
  END IF;
END//
DELIMITER ;

CALL add_column_if_missing('shops', 'pharmacy_registration_no', 'VARCHAR(80) NULL');
CALL add_column_if_missing('shops', 'pharmacist_name', 'VARCHAR(160) NULL');
CALL add_column_if_missing('shops', 'pharmacist_registration_no', 'VARCHAR(80) NULL');
CALL add_column_if_missing('shops', 'pharmacist_qualification', 'VARCHAR(120) NULL');
CALL add_column_if_missing('shops', 'license_expiry_date', 'DATE NULL');
CALL add_column_if_missing('shops', 'city', 'VARCHAR(100) NULL');
CALL add_column_if_missing('shops', 'state', 'VARCHAR(100) NULL');
CALL add_column_if_missing('shops', 'pin_code', 'VARCHAR(12) NULL');
CALL add_column_if_missing('shops', 'opening_hours', 'VARCHAR(100) NULL');
CALL add_column_if_missing('shops', 'weekly_holiday', 'VARCHAR(40) NULL');
CALL add_column_if_missing('shops', 'profile_photo_url', 'VARCHAR(500) NULL');
CALL add_column_if_missing('shops', 'pin', 'VARCHAR(12) NULL');
CALL add_column_if_missing('shops', 'opening_time', 'VARCHAR(30) NULL');
CALL add_column_if_missing('shops', 'closing_time', 'VARCHAR(30) NULL');
CALL add_column_if_missing('shops', 'license_validity', 'DATE NULL');
CALL add_column_if_missing('users', 'username', 'VARCHAR(120) NULL');

CALL add_column_if_missing('shops', 'default_discount_percent', 'DECIMAL(5,2) NOT NULL DEFAULT 0');
CALL add_column_if_missing('users', 'profile_photo_url', 'VARCHAR(500) NULL');
CALL add_column_if_missing('users', 'last_login_at', 'DATETIME NULL');
CALL add_column_if_missing('users', 'security_question', 'VARCHAR(255) NULL');
CALL add_column_if_missing('users', 'security_answer_hash', 'VARCHAR(255) NULL');
CALL add_column_if_missing('customers', 'prescription_no', 'VARCHAR(80) NULL');
CALL add_column_if_missing('customers', 'email', 'VARCHAR(190) NULL');
CALL add_column_if_missing('customers', 'gstin', 'VARCHAR(32) NULL');
CALL add_column_if_missing('customers', 'active', 'BOOLEAN NOT NULL DEFAULT TRUE');
CALL add_column_if_missing('suppliers', 'email', 'VARCHAR(190) NULL');
CALL add_column_if_missing('suppliers', 'drug_license_no', 'VARCHAR(64) NULL');
CALL add_column_if_missing('suppliers', 'active', 'BOOLEAN NOT NULL DEFAULT TRUE');
CALL add_column_if_missing('expenses_income', 'category', 'VARCHAR(100) NULL');
CALL add_column_if_missing('expenses_income', 'payment_mode', 'VARCHAR(30) NULL');
CALL add_column_if_missing('expenses_income', 'reference_no', 'VARCHAR(80) NULL');
CALL add_column_if_missing('expenses_income', 'party_name', 'VARCHAR(190) NULL');
CALL add_column_if_missing('expenses_income', 'party_type', 'VARCHAR(20) NULL');
CALL add_column_if_missing('expenses_income', 'party_id', 'BIGINT UNSIGNED NULL');
CALL add_column_if_missing('expenses_income', 'attachment_url', 'VARCHAR(700) NULL');
DROP PROCEDURE add_column_if_missing;

SET @has_username_index = (SELECT COUNT(*) FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'users' AND index_name = 'uq_user_username');
SET @username_index_sql = IF(@has_username_index = 0, 'CREATE UNIQUE INDEX uq_user_username ON users (username)', 'SELECT 1');
PREPARE username_index_statement FROM @username_index_sql;
EXECUTE username_index_statement;
DEALLOCATE PREPARE username_index_statement;

CREATE TABLE IF NOT EXISTS payment_transactions (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, shop_id BIGINT UNSIGNED NOT NULL,
  invoice_id BIGINT UNSIGNED NULL, purchase_id BIGINT UNSIGNED NULL,
  transaction_type ENUM('SALE','PURCHASE','SALE_RETURN','PURCHASE_RETURN','DUE_PAYMENT') NOT NULL,
  payment_mode ENUM('CASH','UPI','CARD','CREDIT','BANK') NOT NULL,
  amount DECIMAL(12,2) NOT NULL, payment_status ENUM('PENDING','PAID','FAILED','REFUNDED') NOT NULL DEFAULT 'PAID',
  provider_reference VARCHAR(160), paid_at DATETIME NULL, notes TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX ix_payment_lookup (shop_id,transaction_type,created_at),
  CONSTRAINT fk_payment_shop FOREIGN KEY (shop_id) REFERENCES shops(id),
  CONSTRAINT fk_payment_invoice FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE,
  CONSTRAINT fk_payment_purchase FOREIGN KEY (purchase_id) REFERENCES purchases(id)
);

CREATE TABLE IF NOT EXISTS stock_movements (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, shop_id BIGINT UNSIGNED NOT NULL, medicine_id BIGINT UNSIGNED NOT NULL,
  movement_type ENUM('OPENING','PURCHASE','SALE','SALE_RETURN','PURCHASE_RETURN','ADJUSTMENT','EXPIRED','DELETED') NOT NULL,
  quantity_in DECIMAL(12,2) NOT NULL DEFAULT 0, quantity_out DECIMAL(12,2) NOT NULL DEFAULT 0,
  balance_after DECIMAL(12,2) NOT NULL, reference_type VARCHAR(40), reference_id BIGINT UNSIGNED NULL,
  notes TEXT, created_by BIGINT UNSIGNED NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX ix_stock_movement (shop_id,medicine_id,created_at),
  CONSTRAINT fk_movement_shop FOREIGN KEY (shop_id) REFERENCES shops(id),
  CONSTRAINT fk_movement_medicine FOREIGN KEY (medicine_id) REFERENCES medicines(id),
  CONSTRAINT fk_movement_user FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS notification_preferences (
  shop_id BIGINT UNSIGNED PRIMARY KEY,
  low_stock_enabled BOOLEAN NOT NULL DEFAULT TRUE, expiry_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  sales_enabled BOOLEAN NOT NULL DEFAULT TRUE, purchase_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  due_reminder_enabled BOOLEAN NOT NULL DEFAULT TRUE, updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_preference_shop FOREIGN KEY (shop_id) REFERENCES shops(id)
);

CREATE TABLE IF NOT EXISTS due_reminder_logs (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  shop_id BIGINT UNSIGNED NOT NULL,
  customer_id BIGINT UNSIGNED NULL,
  invoice_reference VARCHAR(80) NULL,
  channel ENUM('SMS','WHATSAPP') NOT NULL,
  recipient VARCHAR(32) NOT NULL,
  message TEXT NOT NULL,
  status ENUM('SENT','FAILED') NOT NULL,
  provider VARCHAR(40) NOT NULL,
  provider_reference VARCHAR(255) NULL,
  error_message TEXT NULL,
  sent_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX ix_due_reminder_shop (shop_id,sent_at),
  INDEX ix_due_reminder_customer (shop_id,customer_id),
  CONSTRAINT fk_due_reminder_shop FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE,
  CONSTRAINT fk_due_reminder_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS reminder_templates (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT,
  shop_id BIGINT UNSIGNED NOT NULL,
  channel ENUM('SMS','WHATSAPP') NOT NULL,
  template_html MEDIUMTEXT NOT NULL,
  updated_by BIGINT UNSIGNED NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_reminder_template_shop_channel (shop_id,channel),
  CONSTRAINT fk_reminder_template_shop FOREIGN KEY (shop_id) REFERENCES shops(id) ON DELETE CASCADE,
  CONSTRAINT fk_reminder_template_user FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, shop_id BIGINT UNSIGNED NOT NULL, user_id BIGINT UNSIGNED NULL,
  notification_type ENUM('PROFILE','LOW_STOCK','EXPIRY','SALE','PURCHASE','DUE','SYSTEM','TICKET') NOT NULL,
  title VARCHAR(200) NOT NULL, message TEXT NOT NULL, entity_type VARCHAR(60), entity_id BIGINT UNSIGNED NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX ix_notification_unread (shop_id,is_read,created_at),
  CONSTRAINT fk_notification_shop FOREIGN KEY (shop_id) REFERENCES shops(id),
  CONSTRAINT fk_notification_user FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS documents (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, shop_id BIGINT UNSIGNED NOT NULL,
  document_type ENUM('GSTIN','DRUG_LICENSE','PHARMACY_REGISTRATION','OWNER_ID','OTHER') NOT NULL,
  file_name VARCHAR(255) NOT NULL, file_url VARCHAR(700) NOT NULL, file_mime_type VARCHAR(100),
  verification_status ENUM('PENDING','VERIFIED','REJECTED') NOT NULL DEFAULT 'PENDING',
  expiry_date DATE NULL, uploaded_by BIGINT UNSIGNED NULL, uploaded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_document_shop FOREIGN KEY (shop_id) REFERENCES shops(id),
  CONSTRAINT fk_document_user FOREIGN KEY (uploaded_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS deleted_records (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, shop_id BIGINT UNSIGNED NOT NULL,
  entity_type ENUM('MEDICINE','CUSTOMER','SUPPLIER','INVOICE','PURCHASE','RETURN','EXPENSE','INCOME','DOCUMENT','PAYMENT','STOCK_MOVEMENT','STOCK_TRANSFER','DAMAGE') NOT NULL,
  entity_id BIGINT UNSIGNED NULL, display_name VARCHAR(255) NOT NULL, record_snapshot JSON NOT NULL,
  deleted_by BIGINT UNSIGNED NULL, deleted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL, restored_at DATETIME NULL, permanently_deleted_at DATETIME NULL,
  deleted_from VARCHAR(255) NULL, original_location VARCHAR(255) NULL, deletion_batch_id VARCHAR(80) NULL,
  INDEX ix_deleted_expiry (shop_id,expires_at),
  CONSTRAINT fk_deleted_shop FOREIGN KEY (shop_id) REFERENCES shops(id),
  CONSTRAINT fk_deleted_user FOREIGN KEY (deleted_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS ticket_messages (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, ticket_id BIGINT UNSIGNED NOT NULL,
  sender_type ENUM('SHOP','DEVELOPER','SYSTEM') NOT NULL, sender_email VARCHAR(190),
  message TEXT NOT NULL, email_delivery_status ENUM('NOT_SENT','DRAFTED','SENT','FAILED') NOT NULL DEFAULT 'NOT_SENT',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_ticket_message FOREIGN KEY (ticket_id) REFERENCES support_tickets(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS app_settings (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, shop_id BIGINT UNSIGNED NOT NULL,
  setting_key VARCHAR(120) NOT NULL, setting_value JSON NOT NULL, updated_by BIGINT UNSIGNED NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_shop_setting (shop_id,setting_key),
  CONSTRAINT fk_setting_shop FOREIGN KEY (shop_id) REFERENCES shops(id),
  CONSTRAINT fk_setting_user FOREIGN KEY (updated_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS app_state (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, shop_id BIGINT UNSIGNED NOT NULL,
  state_key VARCHAR(255) NOT NULL, state_value JSON NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_app_state (shop_id,state_key),
  CONSTRAINT fk_app_state_shop FOREIGN KEY (shop_id) REFERENCES shops(id)
);

CREATE TABLE IF NOT EXISTS login_sessions (
  id BIGINT UNSIGNED PRIMARY KEY AUTO_INCREMENT, user_id BIGINT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL, ip_address VARCHAR(64), user_agent VARCHAR(500),
  expires_at DATETIME NOT NULL, revoked_at DATETIME NULL, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_session_token (token_hash), INDEX ix_session_user (user_id,expires_at),
  CONSTRAINT fk_session_user FOREIGN KEY (user_id) REFERENCES users(id)
);
