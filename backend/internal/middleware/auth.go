package middleware

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"strings"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
)

type contextKey string

const (
	claimsKey         contextKey = "claims"
	sessionCookieName            = "somma_session"
	APITokenPrefix               = "smm_"
)

// HashAPIToken returns the hex-encoded SHA-256 hash of a raw personal access token.
func HashAPIToken(raw string) string {
	sum := sha256.Sum256([]byte(raw))
	return hex.EncodeToString(sum[:])
}

type AuthClaims struct {
	UserID string
	Email  string
	JTI    string
}

func Auth(jwtKey []byte, db *pgxpool.Pool) func(http.HandlerFunc) http.HandlerFunc {
	return func(next http.HandlerFunc) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			tokenStr, ok := tokenFromRequest(r)
			if !ok {
				http.Error(w, `{"error":"missing session"}`, http.StatusUnauthorized)
				return
			}

			// Personal Access Token (e.g. MCP / automation clients)
			if strings.HasPrefix(tokenStr, APITokenPrefix) {
				if db == nil {
					http.Error(w, `{"error":"api tokens unavailable"}`, http.StatusUnauthorized)
					return
				}
				var tokenID, userID, email string
				err := db.QueryRow(r.Context(), `
					SELECT t.id, u.id, u.email
					FROM api_tokens t
					JOIN users u ON u.id = t.user_id
					WHERE t.token_hash = $1
					  AND t.revoked_at IS NULL
					  AND (t.expires_at IS NULL OR t.expires_at > NOW())
				`, HashAPIToken(tokenStr)).Scan(&tokenID, &userID, &email)
				if err != nil {
					http.Error(w, `{"error":"invalid or expired api token"}`, http.StatusUnauthorized)
					return
				}
				_, _ = db.Exec(r.Context(), `UPDATE api_tokens SET last_used_at = NOW() WHERE id = $1`, tokenID)
				ac := AuthClaims{
					UserID: userID,
					Email:  email,
					JTI:    "pat:" + tokenID,
				}
				next(w, r.WithContext(context.WithValue(r.Context(), claimsKey, ac)))
				return
			}

			token, err := jwt.Parse(tokenStr, func(t *jwt.Token) (any, error) {
				if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
					return nil, jwt.ErrSignatureInvalid
				}
				return jwtKey, nil
			})
			if err != nil || !token.Valid {
				http.Error(w, `{"error":"invalid session"}`, http.StatusUnauthorized)
				return
			}

			claims, ok := token.Claims.(jwt.MapClaims)
			if !ok {
				http.Error(w, `{"error":"invalid session claims"}`, http.StatusUnauthorized)
				return
			}

			userID, ok := claims["sub"].(string)
			if !ok || userID == "" {
				http.Error(w, `{"error":"invalid session claims"}`, http.StatusUnauthorized)
				return
			}
			email, ok := claims["email"].(string)
			if !ok || email == "" {
				http.Error(w, `{"error":"invalid session claims"}`, http.StatusUnauthorized)
				return
			}

			jti, _ := claims["jti"].(string)
			if jti == "" {
				http.Error(w, `{"error":"invalid session claims"}`, http.StatusUnauthorized)
				return
			}

			// Verify token has not been revoked
			if db != nil {
				var revoked bool
				err := db.QueryRow(r.Context(), `
					SELECT EXISTS(SELECT 1 FROM revoked_tokens WHERE jti = $1)
				`, jti).Scan(&revoked)
				if err != nil || revoked {
					http.Error(w, `{"error":"session revoked"}`, http.StatusUnauthorized)
					return
				}
			}

			ac := AuthClaims{
				UserID: userID,
				Email:  email,
				JTI:    jti,
			}

			ctx := context.WithValue(r.Context(), claimsKey, ac)
			next(w, r.WithContext(ctx))
		}
	}
}

func ClaimsFromContext(ctx context.Context) (AuthClaims, bool) {
	claims, ok := ctx.Value(claimsKey).(AuthClaims)
	return claims, ok
}

func tokenFromRequest(r *http.Request) (string, bool) {
	header := r.Header.Get("Authorization")
	if strings.HasPrefix(header, "Bearer ") {
		tokenStr := strings.TrimPrefix(header, "Bearer ")
		if tokenStr != "" {
			return tokenStr, true
		}
	}

	cookie, err := r.Cookie(sessionCookieName)
	if err == nil && cookie.Value != "" {
		return cookie.Value, true
	}

	return "", false
}

// GenerateJTI returns a new UUID to be used as a JWT ID.
func GenerateJTI() (string, error) {
	id, err := uuid.NewRandom()
	if err != nil {
		return "", err
	}
	return id.String(), nil
}
