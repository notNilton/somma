CREATE TABLE IF NOT EXISTS budget_categories (
    budget_id TEXT NOT NULL REFERENCES budgets(id) ON DELETE CASCADE,
    category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (budget_id, category_id)
);

CREATE INDEX IF NOT EXISTS idx_budget_categories_category_id ON budget_categories(category_id);

-- Migra categorias existentes da coluna category_id para a nova tabela n:m
INSERT INTO budget_categories (budget_id, category_id)
SELECT id, category_id FROM budgets
WHERE category_id IS NOT NULL
ON CONFLICT DO NOTHING;
