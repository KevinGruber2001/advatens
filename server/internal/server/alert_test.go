package server

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"server/internal/alerting"
	"server/internal/migrate"
)

// These tests (and those in invite_test.go) run the endpoints against a real
// TimescaleDB, behind the real access check. See internal/alerting/integration_test.go for how to
// start a database; without ALERTING_TEST_DATABASE_URL they are skipped.
type testAPI struct {
	t    *testing.T
	r    *gin.Engine
	pool *pgxpool.Pool
}

func newAlertAPI(t *testing.T) testAPI {
	t.Helper()
	return newAPI(t, Config{})
}

// newAPI serves the real handlers on the test database. Sync and Alerts are
// filled in when cfg leaves them out.
func newAPI(t *testing.T, cfg Config) testAPI {
	t.Helper()
	pool := testPool(t)
	if cfg.Sync == nil {
		cfg.Sync = noopNudger{}
	}
	if cfg.Alerts == nil {
		// No SMTP relay: alerting.Config{} has no senders.
		cfg.Alerts = alerting.New(pool, alerting.Config{})
	}
	if cfg.Users == nil {
		cfg.Users = &fakeUsers{}
	}
	return testAPI{t: t, r: routerFor(NewServer(pool, cfg)), pool: pool}
}

// testPool connects to the test database and migrates it, or skips the test
// when ALERTING_TEST_DATABASE_URL is not set.
func testPool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	url := os.Getenv("ALERTING_TEST_DATABASE_URL")
	if url == "" {
		t.Skip("ALERTING_TEST_DATABASE_URL not set")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	if err := migrateTestDB(ctx, pool); err != nil {
		t.Fatal(err)
	}
	return pool
}

// migrateTestDB prepares the test database. Go runs test packages in
// parallel and more than one of them uses this database, so setup is
// serialized with an advisory lock.
func migrateTestDB(ctx context.Context, pool *pgxpool.Pool) error {
	conn, err := pool.Acquire(ctx)
	if err != nil {
		return err
	}
	defer conn.Release()
	const lockID = 727001
	if _, err := conn.Exec(ctx, "SELECT pg_advisory_lock($1)", lockID); err != nil {
		return err
	}
	defer func() { _, _ = conn.Exec(context.Background(), "SELECT pg_advisory_unlock($1)", lockID) }()
	if _, err := conn.Exec(ctx, "CREATE EXTENSION IF NOT EXISTS timescaledb"); err != nil {
		return err
	}
	return migrate.Migrate(pool)
}

// call sends a request as user, checks the status and decodes the response
// into out (nil to ignore it).
func (a testAPI) call(user, method, path string, body any, wantStatus int, out any) {
	a.t.Helper()
	payload := ""
	if body != nil {
		raw, err := json.Marshal(body)
		if err != nil {
			a.t.Fatal(err)
		}
		payload = string(raw)
	}
	rec := do(a.r, method, path, payload, user)
	if rec.Code != wantStatus {
		a.t.Fatalf("%s %s as %s: status = %d, want %d (body: %s)", method, path, user, rec.Code, wantStatus, rec.Body)
	}
	if out != nil {
		if err := json.Unmarshal(rec.Body.Bytes(), out); err != nil {
			a.t.Fatalf("%s %s: decode: %v (body: %s)", method, path, err, rec.Body)
		}
	}
}

func (a testAPI) createOrchard(owner string) Orchard {
	a.t.Helper()
	var orchard Orchard
	a.call(owner, "POST", "/orchards", OrchardCreate{Name: "Test orchard"}, 201, &orchard)
	a.t.Cleanup(func() {
		_, _ = a.pool.Exec(context.Background(), "DELETE FROM orchard WHERE id = $1", orchard.Id)
	})
	return orchard
}

// addMember makes someone a member directly, skipping the invite.
func (a testAPI) addMember(orchardID uuid.UUID, user, role string) {
	a.t.Helper()
	if _, err := a.pool.Exec(context.Background(),
		"INSERT INTO orchard_member (orchard_id, user_id, role) VALUES ($1, $2, $3)", orchardID, user, role); err != nil {
		a.t.Fatal(err)
	}
}

func (a testAPI) rules(user string, orchardID uuid.UUID) []AlertRule {
	a.t.Helper()
	var rules []AlertRule
	a.call(user, "GET", rulesPath(orchardID), nil, 200, &rules)
	return rules
}

func newUser() string                      { return "user_" + uuid.NewString() }
func rulesPath(orchardID uuid.UUID) string { return fmt.Sprintf("/orchards/%s/alert-rules", orchardID) }
func rulePath(ruleID uuid.UUID) string     { return fmt.Sprintf("/alert-rules/%s", ruleID) }

func inputOf(rule AlertRule) AlertRuleInput {
	return AlertRuleInput{
		Name: rule.Name, Kind: rule.Kind, MetricType: rule.MetricType, Comparison: rule.Comparison,
		Threshold: rule.Threshold, OfflineMinutes: rule.OfflineMinutes, Channels: rule.Channels, Enabled: rule.Enabled,
	}
}

func TestNewOrchardGetsDefaultRules(t *testing.T) {
	a := newAlertAPI(t)
	owner := newUser()
	orchard := a.createOrchard(owner)

	rules := a.rules(owner, orchard.Id)
	if len(rules) != 5 {
		t.Fatalf("new orchard has %d rules, want the 5 defaults", len(rules))
	}
	for _, rule := range rules {
		if !rule.Enabled || len(rule.Channels) != 1 || rule.Channels[0] != Email {
			t.Errorf("default rule %q: enabled=%v channels=%v", rule.Name, rule.Enabled, rule.Channels)
		}
	}
}

func TestEditAndAddRules(t *testing.T) {
	a := newAlertAPI(t)
	owner := newUser()
	orchard := a.createOrchard(owner)

	// "For this orchard I need to act earlier": frost already at 5 °C,
	// shown in the app only.
	var frost AlertRule
	for _, rule := range a.rules(owner, orchard.Id) {
		if rule.Name == "Frost" {
			frost = rule
		}
	}
	edit := inputOf(frost)
	five := 5.0
	edit.Threshold = &five
	edit.Channels = []NotificationChannel{}
	var updated AlertRule
	a.call(owner, "PUT", rulePath(frost.Id), edit, 200, &updated)
	if *updated.Threshold != 5 || len(updated.Channels) != 0 {
		t.Errorf("updated rule = %+v", updated)
	}

	// The kind of a rule is fixed.
	hour := 60
	offline := AlertRuleInput{Name: "Frost", Kind: Offline, OfflineMinutes: &hour, Channels: []NotificationChannel{}, Enabled: true}
	a.call(owner, "PUT", rulePath(frost.Id), offline, 400, nil)

	// A custom rule.
	metric, above, thirty := MetricTypeTemperature, Above, 30.0
	custom := AlertRuleInput{
		Name: "Heat", Kind: Threshold, MetricType: &metric, Comparison: &above, Threshold: &thirty,
		Channels: []NotificationChannel{Email}, Enabled: true,
	}
	var created AlertRule
	a.call(owner, "POST", rulesPath(orchard.Id), custom, 201, &created)
	if got := len(a.rules(owner, orchard.Id)); got != 6 {
		t.Errorf("%d rules after adding one, want 6", got)
	}
	a.call(owner, "POST", rulesPath(orchard.Id), AlertRuleInput{Name: "x", Kind: Threshold}, 400, nil)

	a.call(owner, "DELETE", rulePath(created.Id), nil, 204, nil)
	if got := len(a.rules(owner, orchard.Id)); got != 5 {
		t.Errorf("%d rules after deleting it, want 5", got)
	}

	// No SMTP relay is configured in this test server.
	a.call(owner, "POST", "/me/notifications/test", TestNotification{Channel: Email}, 400, nil)
}

func TestRulesBelongToOneMember(t *testing.T) {
	a := newAlertAPI(t)
	owner, member, stranger := newUser(), newUser(), newUser()
	orchard := a.createOrchard(owner)
	a.addMember(orchard.Id, member, "viewer")
	ownersRule := a.rules(owner, orchard.Id)[0]
	edit := inputOf(ownersRule)
	edit.Name = "Renamed"

	// Someone outside the orchard can't tell its rules exist.
	a.call(stranger, "GET", rulesPath(orchard.Id), nil, 404, nil)
	a.call(stranger, "POST", rulesPath(orchard.Id), edit, 404, nil)
	a.call(stranger, "PUT", rulePath(ownersRule.Id), edit, 404, nil)

	// A member added directly has no rules yet (an invited one starts with
	// the defaults, see invite_test.go). They cannot see or touch the
	// owner's, and can add their own even as a viewer.
	if got := len(a.rules(member, orchard.Id)); got != 0 {
		t.Errorf("member sees %d rules before adding any", got)
	}
	a.call(member, "PUT", rulePath(ownersRule.Id), edit, 404, nil)
	a.call(member, "DELETE", rulePath(ownersRule.Id), nil, 404, nil)
	var mine AlertRule
	a.call(member, "POST", rulesPath(orchard.Id), edit, 201, &mine)

	// And the owner cannot touch the member's.
	a.call(owner, "DELETE", rulePath(mine.Id), nil, 404, nil)
	if got := len(a.rules(owner, orchard.Id)); got != 5 {
		t.Errorf("owner sees %d rules, want their own 5", got)
	}
	if got := a.rules(member, orchard.Id); len(got) != 1 || got[0].Name != "Renamed" {
		t.Errorf("member's rules = %+v", got)
	}
}
