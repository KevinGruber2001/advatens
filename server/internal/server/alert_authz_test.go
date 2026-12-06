package server

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	db "server/internal/db/sqlc"
)

var testRuleID = uuid.MustParse("33333333-3333-3333-3333-333333333333")

// The fake orchard of authz_test.go has one alert rule. It belongs to this
// member, who is only a viewer of the orchard.
const testRuleOwner = "viewer"

// fakeAlerts stands in for the alerting service.
type fakeAlerts struct{}

func (fakeAlerts) SendTest(context.Context, string, string) error { return nil }

func (f *fakeQueries) rule() db.AlertRule {
	below, threshold := "below", 3.0
	return db.AlertRule{
		ID: testRuleID, OrchardID: testOrchardID, UserID: testRuleOwner, Name: "Low temperature", Kind: "threshold",
		MetricType: db.NullMetricType{MetricType: db.MetricTypeTemperature, Valid: true},
		Comparison: &below, Threshold: &threshold, Channels: []string{"email"}, Enabled: true,
	}
}

func (f *fakeQueries) GetAlertRuleRole(_ context.Context, arg db.GetAlertRuleRoleParams) (db.OrchardRole, error) {
	role, ok := f.members[arg.UserID]
	if arg.ID != testRuleID || arg.UserID != testRuleOwner || !ok {
		return "", pgx.ErrNoRows
	}
	return role, nil
}

func (f *fakeQueries) ListAlertRulesForUser(_ context.Context, arg db.ListAlertRulesForUserParams) ([]db.AlertRule, error) {
	if arg.UserID != testRuleOwner {
		return nil, nil
	}
	return []db.AlertRule{f.rule()}, nil
}

func (f *fakeQueries) GetAlertRule(context.Context, uuid.UUID) (db.AlertRule, error) {
	return f.rule(), nil
}

func (f *fakeQueries) ListAlertEventsForUser(context.Context, db.ListAlertEventsForUserParams) ([]db.ListAlertEventsForUserRow, error) {
	return nil, nil
}

func (f *fakeQueries) CreateAlertRule(context.Context, db.CreateAlertRuleParams) (db.AlertRule, error) {
	f.writes = append(f.writes, "CreateAlertRule")
	return f.rule(), nil
}

func (f *fakeQueries) UpdateAlertRule(context.Context, db.UpdateAlertRuleParams) (db.AlertRule, error) {
	f.writes = append(f.writes, "UpdateAlertRule")
	return f.rule(), nil
}

func (f *fakeQueries) DeleteAlertRule(context.Context, uuid.UUID) error {
	f.writes = append(f.writes, "DeleteAlertRule")
	return nil
}

// Every member has their own alert rules: any member may list and add
// theirs, and a rule can only be changed by the member it belongs to,
// whatever role anyone else has on the orchard.
func TestAlertAccess(t *testing.T) {
	members := map[string]db.OrchardRole{
		"viewer":  db.OrchardRoleViewer,
		"manager": db.OrchardRoleManager,
		"owner":   db.OrchardRoleOwner,
	}
	callers := []string{"stranger", "viewer", "manager", "owner"}

	rulesPath := "/orchards/" + testOrchardID.String() + "/alert-rules"
	rulePath := "/alert-rules/" + testRuleID.String()
	ruleBody := `{"name":"Act early","kind":"threshold","metric_type":"temperature","comparison":"below","threshold":5,"channels":["email"],"enabled":true}`

	tests := []struct {
		name, method, path, body string
		// expected status per caller, in the order of callers above
		want [4]int
	}{
		{"list own rules", "GET", rulesPath, "", [4]int{404, 200, 200, 200}},
		{"list own incidents", "GET", "/orchards/" + testOrchardID.String() + "/alerts", "", [4]int{404, 200, 200, 200}},
		{"add a rule", "POST", rulesPath, ruleBody, [4]int{404, 201, 201, 201}},
		{"edit the viewer's rule", "PUT", rulePath, ruleBody, [4]int{404, 200, 404, 404}},
		{"delete the viewer's rule", "DELETE", rulePath, "", [4]int{404, 204, 404, 404}},
		{"send a test", "POST", "/me/notifications/test", `{"channel":"email"}`, [4]int{204, 204, 204, 204}},
	}

	for _, tt := range tests {
		for i, caller := range callers {
			t.Run(tt.name+" as "+caller, func(t *testing.T) {
				queries := &fakeQueries{members: members}
				rec := do(newTestRouter(queries), tt.method, tt.path, tt.body, caller)

				if rec.Code != tt.want[i] {
					t.Fatalf("status = %d, want %d (body: %s)", rec.Code, tt.want[i], rec.Body)
				}
				if rec.Code >= 400 && len(queries.writes) > 0 {
					t.Errorf("request was denied but still wrote: %v", queries.writes)
				}
			})
		}
	}
}

func TestAlertEndpointsNeedAUser(t *testing.T) {
	r := newTestRouter(&fakeQueries{})
	if rec := do(r, "GET", "/orchards/"+testOrchardID.String()+"/alert-rules", "", ""); rec.Code != 401 {
		t.Errorf("listing rules without a user: status = %d, want 401", rec.Code)
	}
	if rec := do(r, "POST", "/me/notifications/test", `{"channel":"email"}`, ""); rec.Code != 401 {
		t.Errorf("test notification without a user: status = %d, want 401", rec.Code)
	}
}

func TestValidateRule(t *testing.T) {
	metric, below, five, hour, tooShort := MetricTypeTemperature, Below, 5.0, 60, 10
	email := []NotificationChannel{Email}
	threshold := AlertRuleInput{Name: "Act early", Kind: Threshold, MetricType: &metric, Comparison: &below, Threshold: &five, Channels: email}
	offline := AlertRuleInput{Name: "Offline", Kind: Offline, OfflineMinutes: &hour, Channels: email}

	valid := map[string]AlertRuleInput{
		"threshold rule":       threshold,
		"offline rule":         offline,
		"rule without channel": {Name: "Silent", Kind: Offline, OfflineMinutes: &hour, Channels: []NotificationChannel{}},
	}
	for name, in := range valid {
		if _, problem := validateRule(in); problem != "" {
			t.Errorf("%s: rejected with %q", name, problem)
		}
	}

	with := func(in AlertRuleInput, change func(*AlertRuleInput)) AlertRuleInput {
		change(&in)
		return in
	}
	invalid := map[string]AlertRuleInput{
		"name too short":                   with(threshold, func(in *AlertRuleInput) { in.Name = "x" }),
		"threshold rule without threshold": with(threshold, func(in *AlertRuleInput) { in.Threshold = nil }),
		"threshold rule with minutes":      with(threshold, func(in *AlertRuleInput) { in.OfflineMinutes = &hour }),
		"offline rule without minutes":     with(offline, func(in *AlertRuleInput) { in.OfflineMinutes = nil }),
		"offline rule under 30 minutes":    with(offline, func(in *AlertRuleInput) { in.OfflineMinutes = &tooShort }),
		"offline rule with a threshold":    with(offline, func(in *AlertRuleInput) { in.Threshold = &five }),
		"unknown kind":                     with(offline, func(in *AlertRuleInput) { in.Kind = "weekly" }),
		"unknown channel":                  with(offline, func(in *AlertRuleInput) { in.Channels = []NotificationChannel{"fax"} }),
	}
	for name, in := range invalid {
		if _, problem := validateRule(in); problem == "" {
			t.Errorf("%s: accepted", name)
		}
	}

	// A channel named twice is stored once.
	twice := with(offline, func(in *AlertRuleInput) { in.Channels = []NotificationChannel{Email, Email} })
	if fields, _ := validateRule(twice); len(fields.channels) != 1 {
		t.Errorf("channels = %v, want one", fields.channels)
	}
}
