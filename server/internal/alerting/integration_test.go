package alerting

import (
	"context"
	"errors"
	"os"
	"sort"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	db "server/internal/db/sqlc"
	"server/internal/migrate"
)

// These tests need a real TimescaleDB, so they only run when
// ALERTING_TEST_DATABASE_URL points at one, for example:
//
//	docker run -d --rm --name alerting-test -e POSTGRES_PASSWORD=test \
//	    -p 127.0.0.1:55433:5432 timescale/timescaledb:2.28.3-pg15
//	ALERTING_TEST_DATABASE_URL='postgres://postgres:test@127.0.0.1:55433/postgres?sslmode=disable' \
//	    go test ./internal/alerting/ ./internal/server/
//
// They only ever touch the orchard they create themselves.

type sentMessage struct {
	userID  string
	subject string
}

type fakeSender struct {
	mu       sync.Mutex
	sent     []sentMessage
	attempts int
	// failures is how many sends fail before one succeeds; err is what they
	// fail with.
	failures int
	err      error
}

func (f *fakeSender) Send(_ context.Context, userID string, msg Message) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.attempts++
	if f.attempts <= f.failures {
		return f.err
	}
	f.sent = append(f.sent, sentMessage{userID: userID, subject: msg.Subject})
	return nil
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

type fixture struct {
	t       *testing.T
	ctx     context.Context
	pool    *pgxpool.Pool
	queries *db.Queries
	svc     *Service
	sender  *fakeSender
	orchard db.Orchard
	owner   string
	station db.Station
	rules   map[string]db.AlertRule // the owner's rules, by name
}

func newFixture(t *testing.T) *fixture {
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

	sender := &fakeSender{}
	f := &fixture{
		t:       t,
		ctx:     ctx,
		pool:    pool,
		queries: db.New(pool),
		sender:  sender,
		owner:   "user_test_" + uuid.NewString(),
		svc: New(pool, Config{
			Senders:    map[string]Sender{ChannelEmail: sender},
			AppBaseURL: "https://app.example",
		}),
	}
	f.svc.retryDelays = []time.Duration{time.Millisecond, time.Millisecond}

	created, err := f.queries.CreateOrchard(ctx, db.CreateOrchardParams{Name: "Test orchard", UserID: f.owner})
	if err != nil {
		t.Fatal(err)
	}
	f.orchard = db.Orchard(created)
	t.Cleanup(func() { _ = f.queries.DeleteOrchard(ctx, f.orchard.ID) })

	f.station, err = f.queries.CreateStation(ctx, db.CreateStationParams{
		Name:      "North",
		DeviceID:  strings.ReplaceAll(uuid.NewString(), "-", "")[:16],
		OrchardID: f.orchard.ID,
	})
	if err != nil {
		t.Fatal(err)
	}

	rules, err := f.queries.ListAlertRulesForUser(ctx, db.ListAlertRulesForUserParams{OrchardID: f.orchard.ID, UserID: f.owner})
	if err != nil {
		t.Fatal(err)
	}
	f.rules = map[string]db.AlertRule{}
	for _, r := range rules {
		f.rules[r.Name] = r
	}
	return f
}

func (f *fixture) uplink(metric db.MetricType, value float64, at time.Time) {
	f.svc.Evaluate(f.ctx, f.station, []Reading{{Metric: metric, Value: value, Time: at}})
}

// delivered waits for the sends in flight and returns what went out since
// the last call, as "subject" lines sorted for a stable comparison.
func (f *fixture) delivered() []string {
	sent := f.take()
	subjects := make([]string, len(sent))
	for i, m := range sent {
		subjects[i] = m.subject
	}
	sort.Strings(subjects)
	return subjects
}

func (f *fixture) take() []sentMessage {
	f.svc.deliveries.Wait()
	f.sender.mu.Lock()
	defer f.sender.mu.Unlock()
	sent := f.sender.sent
	f.sender.sent = nil
	return sent
}

// openIncidents returns the names of the rules with an open incident on the
// fixture's station, sorted.
func (f *fixture) openIncidents() []string {
	f.t.Helper()
	rows, err := f.pool.Query(f.ctx, `
		SELECT r.name FROM alert_event e
		JOIN alert_rule r ON r.id = e.rule_id
		WHERE e.station_id = $1 AND e.resolved_at IS NULL
		ORDER BY r.name`, f.station.ID)
	if err != nil {
		f.t.Fatal(err)
	}
	defer rows.Close()
	var names []string
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			f.t.Fatal(err)
		}
		names = append(names, name)
	}
	return names
}

func (f *fixture) updateRule(rule db.AlertRule) {
	f.t.Helper()
	if _, err := f.queries.UpdateAlertRule(f.ctx, db.UpdateAlertRuleParams{
		ID: rule.ID, Name: rule.Name, MetricType: rule.MetricType, Comparison: rule.Comparison,
		Threshold: rule.Threshold, OfflineMinutes: rule.OfflineMinutes, Channels: rule.Channels, Enabled: rule.Enabled,
	}); err != nil {
		f.t.Fatal(err)
	}
}

func expect[T comparable](t *testing.T, what string, got, want []T) {
	t.Helper()
	if len(got) != len(want) {
		t.Fatalf("%s = %v, want %v", what, got, want)
	}
	for i := range got {
		if got[i] != want[i] {
			t.Fatalf("%s = %v, want %v", what, got, want)
		}
	}
}

func TestNewOrchardHasDefaultRules(t *testing.T) {
	f := newFixture(t)
	want := []string{"Battery low", "Frost", "Low temperature", "Soil too dry", "Station offline"}
	var got []string
	for name, rule := range f.rules {
		got = append(got, name)
		if !rule.Enabled || len(rule.Channels) != 1 || rule.Channels[0] != ChannelEmail || rule.UserID != f.owner {
			t.Errorf("default rule %q = %+v", name, rule)
		}
	}
	sort.Strings(got)
	expect(t, "default rules", got, want)
}

func TestThresholdLifecycle(t *testing.T) {
	f := newFixture(t)
	now := time.Now()

	f.uplink(db.MetricTypeTemperature, 5, now)
	expect(t, "notifications while fine", f.delivered(), nil)

	// Below 3 °C: the low-temperature rule fires, once.
	f.uplink(db.MetricTypeTemperature, 2, now)
	expect(t, "notifications at 2 °C", f.delivered(), []string{"[AgriNode] Low temperature at North"})
	f.uplink(db.MetricTypeTemperature, 1.5, now)
	expect(t, "notifications on the next cold reading", f.delivered(), nil)

	// Below 0 °C: frost fires on top.
	f.uplink(db.MetricTypeTemperature, -1, now)
	expect(t, "notifications at -1 °C", f.delivered(), []string{"[AgriNode] Frost at North"})
	expect(t, "open incidents", f.openIncidents(), []string{"Frost", "Low temperature"})

	// 3.2 °C clears frost, but is inside the hysteresis band of the 3 °C rule.
	f.uplink(db.MetricTypeTemperature, 3.2, now)
	expect(t, "notifications at 3.2 °C", f.delivered(), []string{"[AgriNode] Resolved: Frost at North"})
	expect(t, "open incidents", f.openIncidents(), []string{"Low temperature"})

	f.uplink(db.MetricTypeTemperature, 4, now)
	expect(t, "notifications at 4 °C", f.delivered(), []string{"[AgriNode] Resolved: Low temperature at North"})
	expect(t, "open incidents", f.openIncidents(), nil)
}

// Notifications are written in the language their reader uses the app in.
func TestNotificationsFollowTheReadersLanguage(t *testing.T) {
	f := newFixture(t)
	if err := f.queries.SetUserLocale(f.ctx, db.SetUserLocaleParams{UserID: f.owner, Locale: "de"}); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _, _ = f.pool.Exec(f.ctx, `DELETE FROM user_locale WHERE user_id = $1`, f.owner) })

	f.uplink(db.MetricTypeTemperature, -1, time.Now())
	expect(t, "notifications at -1 °C", f.delivered(),
		[]string{"[AgriNode] Frost an Station North", "[AgriNode] Low temperature an Station North"})

	if err := f.svc.SendTest(f.ctx, f.owner, ChannelEmail); err != nil {
		t.Fatal(err)
	}
	expect(t, "test notification", f.delivered(), []string{"[AgriNode] Testbenachrichtigung"})

	// Someone who never opened the app in a language gets English.
	if err := f.svc.SendTest(f.ctx, "user_test_"+uuid.NewString(), ChannelEmail); err != nil {
		t.Fatal(err)
	}
	expect(t, "test notification without a language", f.delivered(), []string{"[AgriNode] Test notification"})
}

func TestEditedThresholdApplies(t *testing.T) {
	f := newFixture(t)
	now := time.Now()

	// "For this orchard I need to act earlier": frost already at 5 °C.
	frost := f.rules["Frost"]
	five := 5.0
	frost.Threshold = &five
	f.updateRule(frost)

	f.uplink(db.MetricTypeTemperature, 4, now)
	expect(t, "notifications at 4 °C", f.delivered(), []string{"[AgriNode] Frost at North"})
}

func TestStaleReadingsAreNotEvaluated(t *testing.T) {
	f := newFixture(t)
	old := time.Now().Add(-2 * time.Hour)

	f.uplink(db.MetricTypeTemperature, -5, old)
	expect(t, "notifications for a replayed reading", f.delivered(), nil)
	expect(t, "open incidents", f.openIncidents(), nil)

	station, err := f.queries.GetStationById(f.ctx, f.station.ID)
	if err != nil {
		t.Fatal(err)
	}
	if !station.LastSeenAt.Valid || station.LastSeenAt.Time.Sub(old).Abs() > time.Second {
		t.Errorf("last_seen_at = %v, want %v", station.LastSeenAt, old)
	}
}

func TestDisabledAndMutedRules(t *testing.T) {
	f := newFixture(t)
	now := time.Now()

	// Switched off: nothing is recorded or sent.
	low := f.rules["Low temperature"]
	low.Enabled = false
	f.updateRule(low)
	// No channel: recorded, but not sent.
	frost := f.rules["Frost"]
	frost.Channels = []string{}
	f.updateRule(frost)

	f.uplink(db.MetricTypeTemperature, -1, now)
	expect(t, "notifications", f.delivered(), nil)
	expect(t, "open incidents", f.openIncidents(), []string{"Frost"})
}

func TestEveryMemberHasTheirOwnRules(t *testing.T) {
	f := newFixture(t)
	now := time.Now()

	// A second member who wants to hear about cold nights earlier.
	member := "user_test_member_" + uuid.NewString()
	if _, err := f.pool.Exec(f.ctx,
		"INSERT INTO orchard_member (orchard_id, user_id, role) VALUES ($1, $2, 'viewer')", f.orchard.ID, member); err != nil {
		t.Fatal(err)
	}
	below, six := ComparisonBelow, 6.0
	if _, err := f.queries.CreateAlertRule(f.ctx, db.CreateAlertRuleParams{
		OrchardID: f.orchard.ID, UserID: member, Name: "Getting cold", Kind: KindThreshold,
		MetricType: db.NullMetricType{MetricType: db.MetricTypeTemperature, Valid: true},
		Comparison: &below, Threshold: &six, Channels: []string{ChannelEmail}, Enabled: true,
	}); err != nil {
		t.Fatal(err)
	}

	// 5 °C breaks only the member's rule.
	f.uplink(db.MetricTypeTemperature, 5, now)
	expect(t, "notifications at 5 °C", f.take(), []sentMessage{{member, "[AgriNode] Getting cold at North"}})

	// 2 °C breaks only the owner's: the member's incident is already open.
	f.uplink(db.MetricTypeTemperature, 2, now)
	expect(t, "notifications at 2 °C", f.take(), []sentMessage{{f.owner, "[AgriNode] Low temperature at North"}})

	// Someone who is not a member cannot have rules here.
	if _, err := f.queries.CreateAlertRule(f.ctx, db.CreateAlertRuleParams{
		OrchardID: f.orchard.ID, UserID: "user_test_stranger", Name: "Not mine", Kind: KindThreshold,
		MetricType: db.NullMetricType{MetricType: db.MetricTypeTemperature, Valid: true},
		Comparison: &below, Threshold: &six, Channels: []string{}, Enabled: true,
	}); err == nil {
		t.Error("created a rule for a non-member")
	}

	// Leaving the orchard takes the member's rules and incidents along.
	if _, err := f.pool.Exec(f.ctx,
		"DELETE FROM orchard_member WHERE orchard_id = $1 AND user_id = $2", f.orchard.ID, member); err != nil {
		t.Fatal(err)
	}
	expect(t, "open incidents after the member left", f.openIncidents(), []string{"Low temperature"})
}

func TestOfflineLifecycle(t *testing.T) {
	f := newFixture(t)
	now := time.Now()

	// A station that has never reported is not deployed yet, not offline.
	f.svc.checkOffline(f.ctx, now)
	expect(t, "notifications before the first uplink", f.delivered(), nil)

	// Last heard two hours ago; the default rule allows 60 minutes.
	f.uplink(db.MetricTypeTemperature, 10, now.Add(-2*time.Hour))
	f.svc.checkOffline(f.ctx, now)
	expect(t, "notifications once silent", f.delivered(), []string{"[AgriNode] Station offline at North"})
	f.svc.checkOffline(f.ctx, now.Add(time.Minute))
	expect(t, "notifications on the next check", f.delivered(), nil)

	// It reports again.
	f.uplink(db.MetricTypeTemperature, 10, now.Add(2*time.Minute))
	f.svc.checkOffline(f.ctx, now.Add(3*time.Minute))
	expect(t, "notifications once back", f.delivered(), []string{"[AgriNode] Resolved: Station offline at North"})
	expect(t, "open incidents", f.openIncidents(), nil)
}

func TestDeliveryIsRetriedInMemory(t *testing.T) {
	t.Run("succeeds on a later attempt", func(t *testing.T) {
		f := newFixture(t)
		f.sender.failures, f.sender.err = 2, errors.New("relay unreachable")
		f.uplink(db.MetricTypeTemperature, 2, time.Now())
		expect(t, "notifications", f.delivered(), []string{"[AgriNode] Low temperature at North"})
		if f.sender.attempts != 3 {
			t.Errorf("attempts = %d, want 3", f.sender.attempts)
		}
	})

	t.Run("gives up after the last retry", func(t *testing.T) {
		f := newFixture(t)
		f.sender.failures, f.sender.err = 100, errors.New("relay unreachable")
		f.uplink(db.MetricTypeTemperature, 2, time.Now())
		expect(t, "notifications", f.delivered(), nil)
		if want := len(f.svc.retryDelays) + 1; f.sender.attempts != want {
			t.Errorf("attempts = %d, want %d", f.sender.attempts, want)
		}
		// The incident is recorded even though nobody could be told.
		expect(t, "open incidents", f.openIncidents(), []string{"Low temperature"})
	})

	t.Run("does not retry a permanent failure", func(t *testing.T) {
		f := newFixture(t)
		f.sender.failures, f.sender.err = 100, ErrPermanent
		f.uplink(db.MetricTypeTemperature, 2, time.Now())
		expect(t, "notifications", f.delivered(), nil)
		if f.sender.attempts != 1 {
			t.Errorf("attempts = %d, want 1", f.sender.attempts)
		}
	})
}
