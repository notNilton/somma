ALTER TABLE budgets
    ADD COLUMN IF NOT EXISTS category_id TEXT REFERENCES categories(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_budgets_category_id ON budgets(category_id);
