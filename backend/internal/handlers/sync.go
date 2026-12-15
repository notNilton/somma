package handlers

import (
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/nilbyte/somma/backend/internal/database"
)

const internalSyncHeader = "X-Internal-Sync-Secret"

type syncRefuelingRequest struct {
	Email       string  `json:"email"`
	ExternalID  string  `json:"externalId"`
	Date        string  `json:"date"`
	AmountCents int64   `json:"amountCents"`
	VehicleName string  `json:"vehicleName"`
	Station     string  `json:"station"`
	FuelType    string  `json:"fuelType"`
	Liters      float64 `json:"liters"`
	CurrentKM   float64 `json:"currentKm"`
}

func buildRefuelingDescription(vehicleName, station string) string {
	parts := []string{"Abastecimento"}
	if v := strings.TrimSpace(vehicleName); v != "" {
		parts = append(parts, v)
	}
	if s := strings.TrimSpace(station); s != "" {
		parts = append(parts, s)
	}
	desc := strings.Join(parts, " · ")
	if len(desc) > 240 {
		return desc[:240]
	}
	return desc
}

func buildRefuelingNotes(fuelType string, liters, currentKM float64) string {
	parts := []string{"GearWolf"}
	if liters > 0 {
		parts = append(parts, strings.ReplaceAll(fmt.Sprintf("%.2f L", liters), ".", ","))
	}
	if f := strings.TrimSpace(fuelType); f != "" {
		parts = append(parts, f)
	}
	if currentKM > 0 {
		parts = append(parts, fmt.Sprintf("%.0f km", currentKM))
	}
	return strings.Join(parts, " · ")
}

// SyncRefueling atende POST /internal/sync/refueling: recebe um abastecimento recém-criado
// no GearWolf e, se existir uma conta no Somma com o mesmo e-mail, cria uma despesa pendente
// (sem conta/cartão definidos) para o usuário completar depois.
func (h *Handler) SyncRefueling(w http.ResponseWriter, r *http.Request) {
	if h.syncSecret == "" {
		writeError(w, http.StatusServiceUnavailable, "sync not configured")
		return
	}
	provided := r.Header.Get(internalSyncHeader)
	if subtle.ConstantTimeCompare([]byte(provided), []byte(h.syncSecret)) != 1 {
		writeError(w, http.StatusUnauthorized, "invalid sync secret")
		return
	}

	var req syncRefuelingRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	email := strings.TrimSpace(req.Email)
	externalID := strings.TrimSpace(req.ExternalID)
	if email == "" || externalID == "" || req.AmountCents <= 0 {
		writeError(w, http.StatusBadRequest, "email, externalId and positive amountCents are required")
		return
	}
	day, err := parseDay(req.Date)
	if err != nil {
		writeError(w, http.StatusBadRequest, "date must be YYYY-MM-DD")
		return
	}

	ctx := r.Context()
	var userID string
	err = h.db.QueryRow(ctx, `SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1`, email).Scan(&userID)
	if errors.Is(err, pgx.ErrNoRows) {
		writeJSON(w, http.StatusOK, map[string]any{"synced": false, "reason": "user_not_found"})
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to lookup user")
		return
	}

	dbTx, err := h.db.Begin(ctx)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to start transaction")
		return
	}
	defer dbTx.Rollback(ctx)

	// Idempotência: evita duplicar o mesmo abastecimento caso o envio seja repetido.
	var existingTxID *string
	err = dbTx.QueryRow(ctx,
		`SELECT transaction_id FROM import_fingerprints WHERE user_id = $1 AND fingerprint = $2`,
		userID, externalID,
	).Scan(&existingTxID)
	if err == nil {
		resp := map[string]any{"synced": false, "reason": "already_synced"}
		if existingTxID != nil {
			resp["transactionId"] = *existingTxID
		}
		writeJSON(w, http.StatusOK, resp)
		return
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusInternalServerError, "failed to check sync fingerprint")
		return
	}

	// Se o usuário já tiver uma categoria de combustível/transporte, pré-preenche.
	var categoryID *string
	var catID string
	err = dbTx.QueryRow(ctx, `
		SELECT id FROM categories
		WHERE user_id = $1 AND type = 'EXPENSE'
		  AND LOWER(name) IN ('combustível', 'combustivel', 'transporte', 'veículo', 'veiculo', 'carro')
		ORDER BY CASE
			WHEN LOWER(name) IN ('combustível', 'combustivel') THEN 0
			WHEN LOWER(name) = 'transporte' THEN 1
			ELSE 2
		END
		LIMIT 1`, userID).Scan(&catID)
	if err == nil && catID != "" {
		categoryID = &catID
	}

	notes := buildRefuelingNotes(req.FuelType, req.Liters, req.CurrentKM)
	qtx := h.queries.WithTx(dbTx)
	created, err := qtx.CreateLedgerTransaction(ctx, database.CreateLedgerTransactionParams{
		UserID:      userID,
		Type:        "EXPENSE",
		Kind:        "EXPENSE",
		Status:      "PENDING",
		AmountCents: req.AmountCents,
		Description: buildRefuelingDescription(req.VehicleName, req.Station),
		Date:        dayTimestamp(day),
		Notes:       optional(notes),
		CategoryID:  categoryID,
		AccountID:   nil,
		CardID:      nil,
	})
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create synced transaction")
		return
	}

	if _, err := dbTx.Exec(ctx,
		`INSERT INTO import_fingerprints (user_id, fingerprint, transaction_id) VALUES ($1, $2, $3)`,
		userID, externalID, created.ID,
	); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to record sync fingerprint")
		return
	}

	if err := dbTx.Commit(ctx); err != nil {
		writeError(w, http.StatusInternalServerError, "failed to commit synced transaction")
		return
	}

	writeJSON(w, http.StatusCreated, map[string]any{
		"synced":        true,
		"transactionId": created.ID,
	})
}
