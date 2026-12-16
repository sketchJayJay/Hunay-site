ALTER TABLE products ADD COLUMN unassigned_stock INTEGER NOT NULL DEFAULT 0 CHECK (unassigned_stock >= 0);
ALTER TABLE products ADD COLUMN stock_revision INTEGER NOT NULL DEFAULT 0;

CREATE TRIGGER products_track_stock_revision
AFTER UPDATE OF data, stock, active, unassigned_stock ON products
BEGIN
  UPDATE products SET stock_revision = OLD.stock_revision + 1 WHERE id = NEW.id;
END;
