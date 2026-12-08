-- 在庫アプリのテーブル
CREATE TABLE IF NOT EXISTS items (
  id         TEXT PRIMARY KEY,           -- JAN またはJAN未登録時の内部ID
  store      TEXT NOT NULL DEFAULT 'OakBar',
  category   TEXT NOT NULL DEFAULT 'shisha', -- shisha | supply
  kind       TEXT NOT NULL DEFAULT 'nic',    -- nic | non | dark | sup
  jan        TEXT NOT NULL DEFAULT '',
  brand      TEXT NOT NULL DEFAULT '',
  name       TEXT NOT NULL,
  stock      INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  sort_order REAL NOT NULL DEFAULT 9999,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS items_jan ON items(jan);

CREATE TABLE IF NOT EXISTS logs (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id     TEXT NOT NULL,
  jan         TEXT NOT NULL DEFAULT '',
  brand       TEXT NOT NULL DEFAULT '',
  name        TEXT NOT NULL DEFAULT '',
  store       TEXT NOT NULL DEFAULT 'OakBar',
  kind        TEXT NOT NULL,             -- in | out | adjust
  delta       INTEGER NOT NULL,
  stock_after INTEGER NOT NULL,
  at          INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS logs_at ON logs(at DESC);
