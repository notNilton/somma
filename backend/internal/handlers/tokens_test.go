package handlers

import (
	"strings"
	"testing"

	"github.com/nilbyte/somma/backend/internal/middleware"
)

func TestGenerateRawAPIToken(t *testing.T) {
	t1, err := generateRawAPIToken()
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	t2, err := generateRawAPIToken()
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if !strings.HasPrefix(t1, middleware.APITokenPrefix) {
		t.Fatalf("expected prefix %q, got %q", middleware.APITokenPrefix, t1)
	}
	if len(t1) != len(middleware.APITokenPrefix)+64 {
		t.Fatalf("expected length %d, got %d", len(middleware.APITokenPrefix)+64, len(t1))
	}
	if t1 == t2 {
		t.Fatalf("expected unique tokens")
	}
	if h := middleware.HashAPIToken(t1); len(h) != 64 {
		t.Fatalf("expected 64-char sha256 hex, got %d", len(h))
	}
}

func TestParseSummaryMonth(t *testing.T) {
	start, end, label, err := parseSummaryMonth("2026-12")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if label != "2026-12" {
		t.Fatalf("expected 2026-12, got %s", label)
	}
	if start.Format("2006-01-02") != "2026-12-01" || end.Format("2006-01-02") != "2027-01-01" {
		t.Fatalf("unexpected bounds: %s .. %s", start, end)
	}
	if _, _, _, err := parseSummaryMonth("invalid"); err == nil {
		t.Fatalf("expected error for invalid month")
	}
}
