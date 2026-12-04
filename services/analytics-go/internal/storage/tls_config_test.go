package storage

import "testing"

func TestTLSConfigDefaultsToEffectiveHost(t *testing.T) {
	t.Setenv("ANALYTICS_GO_DB_SSL_DISABLE", "")
	t.Setenv("DB_TLS_SERVERNAME", "")
	t.Setenv("DB_CA_CERT", "")
	t.Setenv("DB_CA_PATH", "")
	cfg, err := buildTLSConfig("localhost")
	if err != nil {
		t.Fatal(err)
	}
	if cfg.ServerName != "localhost" || cfg.InsecureSkipVerify {
		t.Fatal("verified hostname required")
	}
}

func TestTLSConfigExplicitHostname(t *testing.T) {
	t.Setenv("ANALYTICS_GO_DB_SSL_DISABLE", "")
	t.Setenv("DB_TLS_SERVERNAME", "db.internal")
	t.Setenv("DB_CA_CERT", "")
	t.Setenv("DB_CA_PATH", "")
	cfg, err := buildTLSConfig("127.0.0.1")
	if err != nil {
		t.Fatal(err)
	}
	if cfg.ServerName != "db.internal" || cfg.InsecureSkipVerify {
		t.Fatal("configured verified hostname required")
	}
}

func TestTLSCannotBeDisabledForRequiredDatabase(t *testing.T) {
	t.Setenv("ANALYTICS_GO_DB_SSL_DISABLE", "1")
	t.Setenv("ANALYTICS_GO_REQUIRE_DB", "1")
	if _, err := buildTLSConfig("localhost"); err == nil {
		t.Fatal("TLS bypass accepted")
	}
}
