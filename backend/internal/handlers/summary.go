package handlers

import (
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/nilbyte/somma/backend/internal/middleware"
	"github.com/nilbyte/somma/backend/internal/money"
)

type summaryAccount struct {
	ID           string  `json:"id"`
	Name         string  `json:"name"`
	Type         string  `json:"type"`
	Balance      float64 `json:"balance"`
	BalanceCents int64   `json:"balanceCents"`
}

type summaryCard struct {
	ID                  string  `json:"id"`
	Name                string  `json:"name"`
	AccountID           *string `json:"accountId,omitempty"`
	CreditLimit         float64 `json:"creditLimit"`
	UsedLimit           float64 `json:"usedLimit"`
	AvailableLimit      float64 `json:"availableLimit"`
	ClosingDay          int16   `json:"closingDay"`
	DueDay              int16   `json:"dueDay"`
}

type summaryCategoryTotal struct {
	CategoryID   *string `json:"categoryId,omitempty"`
	CategoryName string  `json:"categoryName"`
	Total        float64 `json:"total"`
	TotalCents   int64   `json:"totalCents"`
}

type summaryResponse struct {
	Month             string                 `json:"month"`
	From              string                 `json:"from"`
	To                string                 `json:"to"`
	TotalBalance      float64                `json:"totalBalance"`
	TotalBalanceCents int64                  `json:"totalBalanceCents"`
	Income            float64                `json:"income"`
	Expense           float64                `json:"expense"`
	CreditSpending    float64                `json:"creditSpending"`
	Saving            float64                `json:"saving"`
	Net               float64                `json:"net"`
	Accounts          []summaryAccount       `json:"accounts"`
	Cards             []summaryCard          `json:"cards"`
	ExpensesByCategory []summaryCategoryTotal `json:"expensesByCategory"`
}

func parseSummaryMonth(raw string) (time.Time, time.Time, string, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		now := time.Now().In(brt)
		start := time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, brt)
		return start, start.AddDate(0, 1, 0), start.Format("2006-01"), nil
	}
	t, err := time.ParseInLocation("2006-01", raw, brt)
	if err != nil {
		return time.Time{}, time.Time{}, "", fmt.Errorf("month must be YYYY-MM")
	}
	start := time.Date(t.Year(), t.Month(), 1, 0, 0, 0, 0, brt)
	return start, start.AddDate(0, 1, 0), raw, nil
}

// GetSummary handles GET /api/v1/summary?month=YYYY-MM with real calculated balances,
// credit card usage, and monthly income/expense breakdown by category.
func (h *Handler) GetSummary(w http.ResponseWriter, r *http.Request) {
	claims, ok := middleware.ClaimsFromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	monthStart, monthEnd, monthLabel, err := parseSummaryMonth(r.URL.Query().Get("month"))
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	userUUID, err := stringToUUID(claims.UserID)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid user id in claims")
		return
	}

	// 1. Active accounts with calculated balances
	dbAccounts, err := h.queries.ListAccountsByUserID(r.Context(), userUUID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load accounts")
		return
	}
	balances, err := h.accountBalances(r.Context(), userUUID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to calculate account balances")
		return
	}

	accounts := make([]summaryAccount, 0, len(dbAccounts))
	var totalBalanceCents int64
	for _, a := range dbAccounts {
		bal := balances[a.ID]
		totalBalanceCents += bal
		accounts = append(accounts, summaryAccount{
			ID:           a.ID,
			Name:         a.Name,
			Type:         a.Type,
			Balance:      money.ToReais(bal),
			BalanceCents: bal,
		})
	}

	// 2. Active credit cards with live limit calculation
	cardRows, err := h.db.Query(r.Context(), cardSelect+` WHERE c.user_id = $1 AND c.is_active ORDER BY c.name ASC`, claims.UserID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to load cards")
		return
	}
	defer cardRows.Close()

	cards := []summaryCard{}
	for cardRows.Next() {
		c, err := scanCard(cardRows)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "failed to scan card")
			return
		}
		usedCents := c.CreditLimitCents - c.AvailableLimitCents
		if usedCents < 0 {
			usedCents = 0
		}
		cards = append(cards, summaryCard{
			ID:             c.ID,
			Name:           c.Name,
			AccountID:      c.AccountID,
			CreditLimit:    c.CreditLimit,
			UsedLimit:      money.ToReais(usedCents),
			AvailableLimit: c.AvailableLimit,
			ClosingDay:     c.ClosingDay,
			DueDay:         c.DueDay,
		})
	}

	// 3. Monthly totals (excluding invoice payments to avoid double-counting credit purchases)
	var incomeCents, expenseCents, creditCents, savingCents int64
	err = h.db.QueryRow(r.Context(), `
		SELECT
			COALESCE(SUM(CASE WHEN type = 'INCOME' THEN amount_cents ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN type = 'EXPENSE' AND kind <> 'CREDIT' AND NOT is_invoice_payment AND kind <> 'SAVING' THEN amount_cents ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN kind = 'CREDIT' THEN amount_cents ELSE 0 END), 0),
			COALESCE(SUM(CASE WHEN kind = 'SAVING' THEN amount_cents ELSE 0 END), 0)
		FROM transactions
		WHERE user_id = $1
		  AND is_active = TRUE
		  AND deleted_at IS NULL
		  AND status <> 'CANCELED'
		  AND date >= $2
		  AND date < $3
	`, claims.UserID, monthStart, monthEnd).Scan(&incomeCents, &expenseCents, &creditCents, &savingCents)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to calculate monthly totals")
		return
	}

	// 4. Monthly spending by category (debit/pix + credit, excluding invoice payments)
	catRows, err := h.db.Query(r.Context(), `
		SELECT t.category_id, COALESCE(c.name, 'Sem categoria') AS category_name, COALESCE(SUM(t.amount_cents), 0) AS total_cents
		FROM transactions t
		LEFT JOIN categories c ON c.id = t.category_id
		WHERE t.user_id = $1
		  AND t.is_active = TRUE
		  AND t.deleted_at IS NULL
		  AND t.status <> 'CANCELED'
		  AND t.type = 'EXPENSE'
		  AND NOT t.is_invoice_payment
		  AND t.kind <> 'SAVING'
		  AND t.date >= $2
		  AND t.date < $3
		GROUP BY t.category_id, COALESCE(c.name, 'Sem categoria')
		ORDER BY total_cents DESC
	`, claims.UserID, monthStart, monthEnd)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to aggregate expenses by category")
		return
	}
	defer catRows.Close()

	byCategory := []summaryCategoryTotal{}
	for catRows.Next() {
		var item summaryCategoryTotal
		if err := catRows.Scan(&item.CategoryID, &item.CategoryName, &item.TotalCents); err != nil {
			writeError(w, http.StatusInternalServerError, "failed to scan category total")
			return
		}
		item.Total = money.ToReais(item.TotalCents)
		byCategory = append(byCategory, item)
	}

	totalOutCents := expenseCents + creditCents
	writeJSON(w, http.StatusOK, summaryResponse{
		Month:              monthLabel,
		From:               monthStart.Format(time.DateOnly),
		To:                 monthEnd.AddDate(0, 0, -1).Format(time.DateOnly),
		TotalBalance:       money.ToReais(totalBalanceCents),
		TotalBalanceCents:  totalBalanceCents,
		Income:             money.ToReais(incomeCents),
		Expense:            money.ToReais(expenseCents),
		CreditSpending:     money.ToReais(creditCents),
		Saving:             money.ToReais(savingCents),
		Net:                money.ToReais(incomeCents - totalOutCents),
		Accounts:           accounts,
		Cards:              cards,
		ExpensesByCategory: byCategory,
	})
}
