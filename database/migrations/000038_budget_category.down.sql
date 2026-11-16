DROP INDEX IF EXISTS idx_budgets_category_id;
ALTER TABLE budgets DROP COLUMN IF EXISTS category_id;
