package handlers

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/nilbyte/somma/backend/internal/middleware"
	"github.com/nilbyte/somma/backend/internal/models"
	"github.com/nilbyte/somma/backend/internal/money"
)

type upsertBudgetDto struct {
	Name            string  `json:"name"`
	CategoryID      *string `json:"categoryId"`
	AllocatedAmount float64 `json:"allocatedAmount"`
	Notes           *string `json:"notes"`
}

func (d *upsertBudgetDto) validate() error {
	if strings.TrimSpace(d.Name) == "" {
		return errors.New("nome do orçamento é obrigatório")
	}
	if len(strings.TrimSpace(d.Name)) > 120 {
		return errors.New("nome deve ter até 120 caracteres")
	}
	if d.AllocatedAmount < 0 {
		return errors.New("valor alocado deve ser maior ou igual a zero")
	}
	return nil
}

func budgetResponse(plan models.Budget, spentCents int64) map[string]any {
	remaining := plan.AllocatedAmountCents - spentCents
	progress := 0.0
	if plan.AllocatedAmountCents > 0 {
		progress = float64(spentCents) / float64(plan.AllocatedAmountCents) * 100
	}

	return map[string]any{
		"id":                   plan.ID,
		"userId":               plan.UserID,
		"name":                 plan.Name,
		"categoryId":           plan.CategoryID,
		"allocatedAmount":      money.ToReais(plan.AllocatedAmountCents),
		"allocatedAmountCents": plan.AllocatedAmountCents,
		"spent":                money.ToReais(spentCents),
		"spentCents":           spentCents,
		"remaining":            money.ToReais(remaining),
		"remainingCents":       remaining,
		"progress":             progress,
		"notes":                plan.Notes,
		"isActive":             plan.IsActive,
		"deletedAt":            plan.DeletedAt,
		"createdAt":            plan.CreatedAt.Format(time.RFC3339),
		"updatedAt":            plan.UpdatedAt.Format(time.RFC3339),
	}
}

// ListBudgets lista os envelopes de orçamento do mês atual (ou geral) com o cálculo de gastos reais
func (h *Handler) ListBudgets(w http.ResponseWriter, r *http.Request) {
	claims, ok := middleware.ClaimsFromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	// Calcula os gastos do mês corrente (ano e mês da requisição ou agora em Brasília)
	now := time.Now().In(brt)
	startOfMonth := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, brt)
	startOfNextMonth := startOfMonth.AddDate(0, 1, 0)

	// Busca os orçamentos ativos do usuário com gasto no mês corrente
	// Um lançamento conta para o orçamento se t.budget_id = b.id OU t.category_id = b.category_id
	rows, err := h.db.Query(r.Context(), `
		SELECT b.id, b.user_id, b.name, b.category_id, b.allocated_amount_cents, b.notes, b.is_active, b.deleted_at, b.created_at, b.updated_at,
		       COALESCE((
		           SELECT SUM(t.amount_cents)
		           FROM transactions t
		           WHERE t.user_id = b.user_id
		             AND t.is_active = true
		             AND t.deleted_at IS NULL
		             AND t.status <> 'CANCELED'
		             AND t.is_transfer = false
		             AND t.is_invoice_payment = false
		             AND (t.type = 'EXPENSE' OR t.kind = 'CREDIT')
		             AND t.date >= $2 AND t.date < $3
		             AND (
		                 t.budget_id = b.id
		                 OR (b.category_id IS NOT NULL AND t.category_id = b.category_id)
		             )
		       ), 0) AS spent_cents
		FROM budgets b
		WHERE b.user_id = $1
		  AND b.is_active = true
		ORDER BY b.name ASC
	`, claims.UserID, startOfMonth, startOfNextMonth)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "falha ao listar orçamentos")
		return
	}
	defer rows.Close()

	result := make([]any, 0)
	for rows.Next() {
		var plan models.Budget
		var spentCents int64
		if err := rows.Scan(
			&plan.ID, &plan.UserID, &plan.Name, &plan.CategoryID, &plan.AllocatedAmountCents, &plan.Notes, &plan.IsActive,
			&plan.DeletedAt, &plan.CreatedAt, &plan.UpdatedAt, &spentCents,
		); err != nil {
			writeError(w, http.StatusInternalServerError, "falha ao ler orçamentos")
			return
		}
		result = append(result, budgetResponse(plan, spentCents))
	}

	writeJSON(w, http.StatusOK, result)
}

func (h *Handler) CreateBudget(w http.ResponseWriter, r *http.Request) {
	claims, ok := middleware.ClaimsFromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	var dto upsertBudgetDto
	if err := json.NewDecoder(r.Body).Decode(&dto); err != nil {
		writeError(w, http.StatusBadRequest, "corpo da requisição inválido")
		return
	}
	if err := dto.validate(); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	var plan models.Budget
	err := h.db.QueryRow(r.Context(), `
		INSERT INTO budgets (user_id, name, category_id, allocated_amount_cents, notes, is_active)
		VALUES ($1, $2, $3, $4, $5, true)
		RETURNING id, user_id, name, category_id, allocated_amount_cents, notes, is_active, deleted_at, created_at, updated_at
	`, claims.UserID, strings.TrimSpace(dto.Name), dto.CategoryID, money.ToCents(dto.AllocatedAmount), dto.Notes).Scan(
		&plan.ID, &plan.UserID, &plan.Name, &plan.CategoryID, &plan.AllocatedAmountCents, &plan.Notes, &plan.IsActive,
		&plan.DeletedAt, &plan.CreatedAt, &plan.UpdatedAt,
	)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "falha ao criar orçamento")
		return
	}

	writeJSON(w, http.StatusCreated, budgetResponse(plan, 0))
}

func (h *Handler) UpdateBudget(w http.ResponseWriter, r *http.Request) {
	claims, ok := middleware.ClaimsFromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	id := r.PathValue("id")

	var dto upsertBudgetDto
	if err := json.NewDecoder(r.Body).Decode(&dto); err != nil {
		writeError(w, http.StatusBadRequest, "corpo da requisição inválido")
		return
	}
	if err := dto.validate(); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	now := time.Now().In(brt)
	startOfMonth := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, brt)
	startOfNextMonth := startOfMonth.AddDate(0, 1, 0)

	var plan models.Budget
	err := h.db.QueryRow(r.Context(), `
		UPDATE budgets
		SET name = $1,
		    category_id = $2,
		    allocated_amount_cents = $3,
		    notes = $4,
		    is_active = true,
		    deleted_at = NULL,
		    updated_at = NOW()
		WHERE id = $5 AND user_id = $6
		RETURNING id, user_id, name, category_id, allocated_amount_cents, notes, is_active, deleted_at, created_at, updated_at
	`, strings.TrimSpace(dto.Name), dto.CategoryID, money.ToCents(dto.AllocatedAmount), dto.Notes, id, claims.UserID).Scan(
		&plan.ID, &plan.UserID, &plan.Name, &plan.CategoryID, &plan.AllocatedAmountCents, &plan.Notes, &plan.IsActive,
		&plan.DeletedAt, &plan.CreatedAt, &plan.UpdatedAt,
	)
	if err != nil {
		writeError(w, http.StatusNotFound, "orçamento não encontrado")
		return
	}

	var spentCents int64
	_ = h.db.QueryRow(r.Context(), `
		SELECT COALESCE(SUM(t.amount_cents), 0)
		FROM transactions t
		WHERE t.user_id = $1
		  AND t.is_active = true
		  AND t.deleted_at IS NULL
		  AND t.status <> 'CANCELED'
		  AND t.is_transfer = false
		  AND t.is_invoice_payment = false
		  AND (t.type = 'EXPENSE' OR t.kind = 'CREDIT')
		  AND t.date >= $2 AND t.date < $3
		  AND (
		      t.budget_id = $4
		      OR ($5::text IS NOT NULL AND t.category_id = $5)
		  )
	`, claims.UserID, startOfMonth, startOfNextMonth, plan.ID, plan.CategoryID).Scan(&spentCents)

	writeJSON(w, http.StatusOK, budgetResponse(plan, spentCents))
}

func (h *Handler) DeleteBudget(w http.ResponseWriter, r *http.Request) {
	claims, ok := middleware.ClaimsFromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	id := r.PathValue("id")

	tag, err := h.db.Exec(r.Context(), `
		UPDATE budgets
		SET is_active = false, deleted_at = NOW(), updated_at = NOW()
		WHERE id = $1 AND user_id = $2
	`, id, claims.UserID)
	if err != nil || tag.RowsAffected() == 0 {
		writeError(w, http.StatusNotFound, "orçamento não encontrado")
		return
	}

	w.WriteHeader(http.StatusNoContent)
}
