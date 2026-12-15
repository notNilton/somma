package handlers

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestSyncRefuelingAuthAndValidation(t *testing.T) {
	t.Run("returns 503 when sync secret is not configured", func(t *testing.T) {
		h := &Handler{}
		req := httptest.NewRequest(http.MethodPost, "/internal/sync/refueling", bytes.NewBufferString(`{}`))
		rec := httptest.NewRecorder()
		h.SyncRefueling(rec, req)
		if rec.Code != http.StatusServiceUnavailable {
			t.Fatalf("expected 503, got %d", rec.Code)
		}
	})

	t.Run("returns 401 when sync secret does not match", func(t *testing.T) {
		h := &Handler{syncSecret: "top-secret"}
		req := httptest.NewRequest(http.MethodPost, "/internal/sync/refueling", bytes.NewBufferString(`{}`))
		req.Header.Set(internalSyncHeader, "wrong")
		rec := httptest.NewRecorder()
		h.SyncRefueling(rec, req)
		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("expected 401, got %d", rec.Code)
		}
	})

	t.Run("returns 400 for missing required fields", func(t *testing.T) {
		h := &Handler{syncSecret: "top-secret"}
		req := httptest.NewRequest(http.MethodPost, "/internal/sync/refueling", bytes.NewBufferString(`{"email":"a@b.com"}`))
		req.Header.Set(internalSyncHeader, "top-secret")
		rec := httptest.NewRecorder()
		h.SyncRefueling(rec, req)
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("expected 400, got %d", rec.Code)
		}
	})
}

func TestBuildRefuelingDescriptionAndNotes(t *testing.T) {
	if got := buildRefuelingDescription("Civic", "Posto Shell"); got != "Abastecimento · Civic · Posto Shell" {
		t.Fatalf("unexpected description: %q", got)
	}
	if got := buildRefuelingDescription("Civic", ""); got != "Abastecimento · Civic" {
		t.Fatalf("unexpected description: %q", got)
	}
	if got := buildRefuelingNotes("Gasolina", 40.5, 168920); got != "GearWolf · 40,50 L · Gasolina · 168920 km" {
		t.Fatalf("unexpected notes: %q", got)
	}
}
