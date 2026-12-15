package handlers

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/nilbyte/somma/backend/internal/middleware"
)

type createTokenRequest struct {
	Name          string `json:"name"`
	ExpiresInDays int    `json:"expiresInDays"`
}

type apiTokenResponse struct {
	ID         string  `json:"id"`
	Name       string  `json:"name"`
	Prefix     string  `json:"prefix"`
	Token      string  `json:"token,omitempty"`
	LastUsedAt *string `json:"lastUsedAt,omitempty"`
	ExpiresAt  *string `json:"expiresAt,omitempty"`
	CreatedAt  string  `json:"createdAt"`
}

func generateRawAPIToken() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return middleware.APITokenPrefix + hex.EncodeToString(b), nil
}

// CreateAPIToken handles POST /api/v1/tokens and returns the plaintext token once.
func (h *Handler) CreateAPIToken(w http.ResponseWriter, r *http.Request) {
	claims, ok := middleware.ClaimsFromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	var req createTokenRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	name := strings.TrimSpace(req.Name)
	if name == "" {
		writeError(w, http.StatusBadRequest, "name is required")
		return
	}
	if len(name) > 120 {
		writeError(w, http.StatusBadRequest, "name must be at most 120 characters")
		return
	}
	if req.ExpiresInDays < 0 || req.ExpiresInDays > 3650 {
		writeError(w, http.StatusBadRequest, "expiresInDays must be between 0 and 3650")
		return
	}

	rawToken, err := generateRawAPIToken()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to generate api token")
		return
	}
	prefix := rawToken[:12]
	hash := middleware.HashAPIToken(rawToken)

	var expiresAt *time.Time
	if req.ExpiresInDays > 0 {
		t := time.Now().UTC().Add(time.Duration(req.ExpiresInDays) * 24 * time.Hour)
		expiresAt = &t
	}

	var id string
	var createdAt time.Time
	err = h.db.QueryRow(r.Context(), `
		INSERT INTO api_tokens (user_id, name, token_prefix, token_hash, expires_at)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id, created_at
	`, claims.UserID, name, prefix, hash, expiresAt).Scan(&id, &createdAt)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create api token")
		return
	}

	resp := apiTokenResponse{
		ID:        id,
		Name:      name,
		Prefix:    prefix,
		Token:     rawToken,
		CreatedAt: createdAt.Format(time.RFC3339),
	}
	if expiresAt != nil {
		s := expiresAt.Format(time.RFC3339)
		resp.ExpiresAt = &s
	}

	writeJSON(w, http.StatusCreated, resp)
}

// ListAPITokens handles GET /api/v1/tokens (never exposes hashes or raw tokens).
func (h *Handler) ListAPITokens(w http.ResponseWriter, r *http.Request) {
	claims, ok := middleware.ClaimsFromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	rows, err := h.db.Query(r.Context(), `
		SELECT id, name, token_prefix, last_used_at, expires_at, created_at
		FROM api_tokens
		WHERE user_id = $1 AND revoked_at IS NULL
		ORDER BY created_at DESC
	`, claims.UserID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list api tokens")
		return
	}
	defer rows.Close()

	items := []apiTokenResponse{}
	for rows.Next() {
		var item apiTokenResponse
		var lastUsed, expires *time.Time
		var created time.Time
		if err := rows.Scan(&item.ID, &item.Name, &item.Prefix, &lastUsed, &expires, &created); err != nil {
			writeError(w, http.StatusInternalServerError, "failed to scan api token")
			return
		}
		item.CreatedAt = created.Format(time.RFC3339)
		if lastUsed != nil {
			s := lastUsed.Format(time.RFC3339)
			item.LastUsedAt = &s
		}
		if expires != nil {
			s := expires.Format(time.RFC3339)
			item.ExpiresAt = &s
		}
		items = append(items, item)
	}

	writeJSON(w, http.StatusOK, map[string]any{"items": items})
}

// RevokeAPIToken handles DELETE /api/v1/tokens/{id}.
func (h *Handler) RevokeAPIToken(w http.ResponseWriter, r *http.Request) {
	claims, ok := middleware.ClaimsFromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	tag, err := h.db.Exec(r.Context(), `
		UPDATE api_tokens
		SET revoked_at = NOW()
		WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL
	`, r.PathValue("id"), claims.UserID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to revoke api token")
		return
	}
	if tag.RowsAffected() == 0 {
		writeError(w, http.StatusNotFound, "api token not found")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
