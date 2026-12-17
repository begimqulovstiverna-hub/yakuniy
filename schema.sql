-- Cloudflare D1 (SQLite) ma'lumotlar bazasi strukturasi
CREATE TABLE IF NOT EXISTS users (
    telegram_id INTEGER PRIMARY KEY,
    username TEXT,
    first_name TEXT,
    phone_number TEXT UNIQUE,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS subjects (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    description TEXT,
    price_uzs INTEGER NOT NULL,
    question_count INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS subscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    telegram_id INTEGER NOT NULL,
    subject_id TEXT NOT NULL,
    status TEXT DEFAULT 'pending', -- 'pending', 'paid'
    receipt_file_id TEXT,
    paid_at DATETIME,
    UNIQUE(telegram_id, subject_id),
    FOREIGN KEY (telegram_id) REFERENCES users(telegram_id),
    FOREIGN KEY (subject_id) REFERENCES subjects(id)
);

-- Dastlabki fanlar (Axborot tizimlari ikkita alohida modul sifatida)
INSERT OR IGNORE INTO subjects (id, title, description, price_uzs, question_count) VALUES
('tjm', 'Ta’lim, jamiyat, madaniyat', 'Yakuniy nazorat savollari banki', 15000, 160),
('it_300', 'Axborot tizimlari (1-qism: 300 talik)', 'Yakuniy nazorat savollari (300 ta)', 15000, 300),
('it_128', 'Axborot tizimlari (2-qism: 128 talik)', 'Oraliq va yakuniy nazorat savollari (128 ta)', 15000, 128),
('fan_4', '4-fan (Tez orada)', 'Yakuniy nazorat savollari', 15000, 0),
('fan_5', '5-fan (Tez orada)', 'Yakuniy nazorat savollari', 15000, 0);

CREATE TABLE IF NOT EXISTS users (
  telegram_id INTEGER PRIMARY KEY,
  username TEXT,
  first_name TEXT,
  phone_number TEXT UNIQUE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS subjects (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  price_uzs INTEGER NOT NULL,
  question_count INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id INTEGER NOT NULL,
  subject_id TEXT NOT NULL,
  status TEXT DEFAULT 'locked', -- 'locked', 'pending', 'paid'
  paid_at DATETIME,
  UNIQUE(telegram_id, subject_id)
);

CREATE TABLE IF NOT EXISTS orders (
  order_id TEXT PRIMARY KEY,
  telegram_id INTEGER NOT NULL,
  subject_id TEXT NOT NULL,
  amount_uzs INTEGER NOT NULL,
  provider TEXT NOT NULL, -- 'click', 'payme', 'stars', 'manual'
  status TEXT DEFAULT 'pending', -- 'pending', 'paid', 'cancelled'
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  paid_at DATETIME
);

INSERT OR IGNORE INTO subjects (id, title, description, price_uzs, question_count)
VALUES
  ('tjm', 'Ta’lim, jamiyat, madaniyat', 'Yakuniy nazorat savollari banki', 15000, 160),
  ('it_300', 'Axborot tizimlari (1-qism: 300 talik)', 'Yakuniy nazorat savollari (300 ta)', 15000, 300),
  ('it_128', 'Axborot tizimlari (2-qism: 128 talik)', 'Oraliq va yakuniy nazorat savollari (128 ta)', 15000, 128),
  ('fan_4', '4-fan (Tez orada)', 'Yakuniy nazorat savollari', 15000, 0),
  ('fan_5', '5-fan (Tez orada)', 'Yakuniy nazorat savollari', 15000, 0);
