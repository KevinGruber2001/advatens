package server

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	db "server/internal/db/sqlc"
)

var (
	testOrchardID = uuid.MustParse("11111111-1111-1111-1111-111111111111")
	testStationID = uuid.MustParse("22222222-2222-2222-2222-222222222222")
)

// fakeQueries holds one orchard with one station. members maps user ID to
// role on that orchard. Methods the handlers under test don't call are left
// to the embedded nil interface and panic if reached.
type fakeQueries struct {
	db.Querier
	members map[string]db.OrchardRole
	// locales is the language each user reported, by user ID.
	locales map[string]string
	writes  []string
}

func (f *fakeQueries) SetUserLocale(_ context.Context, arg db.SetUserLocaleParams) error {
	if f.locales == nil {
		f.locales = map[string]string{}
	}
	f.locales[arg.UserID] = arg.Locale
	return nil
}

func (f *fakeQueries) FirstUserLocale(_ context.Context, userIDs []string) (string, error) {
	for _, id := range userIDs {
		if locale, ok := f.locales[id]; ok {
			return locale, nil
		}
	}
	return "", nil
}

func (f *fakeQueries) GetOrchardRole(_ context.Context, arg db.GetOrchardRoleParams) (db.OrchardRole, error) {
	role, ok := f.members[arg.UserID]
	if arg.OrchardID != testOrchardID || !ok {
		return "", pgx.ErrNoRows
	}
	return role, nil
}

func (f *fakeQueries) GetStationRole(_ context.Context, arg db.GetStationRoleParams) (db.OrchardRole, error) {
	role, ok := f.members[arg.UserID]
	if arg.ID != testStationID || !ok {
		return "", pgx.ErrNoRows
	}
	return role, nil
}

func (f *fakeQueries) orchard() db.Orchard { return db.Orchard{ID: testOrchardID, Name: "North Slope"} }
func (f *fakeQueries) station() db.Station {
	return db.Station{ID: testStationID, OrchardID: testOrchardID, Name: "Row 3", DeviceID: "0011223344556677"}
}

func (f *fakeQueries) ListOrchardsForUser(_ context.Context, userID string) ([]db.ListOrchardsForUserRow, error) {
	role, ok := f.members[userID]
	if !ok {
		return nil, nil
	}
	return []db.ListOrchardsForUserRow{{Orchard: f.orchard(), Role: role}}, nil
}

func (f *fakeQueries) ListStationsByOrchards(context.Context, []uuid.UUID) ([]db.Station, error) {
	return []db.Station{f.station()}, nil
}

func (f *fakeQueries) GetOrchardById(context.Context, uuid.UUID) (db.Orchard, error) {
	return f.orchard(), nil
}

func (f *fakeQueries) UpdateOrchard(context.Context, db.UpdateOrchardParams) (db.Orchard, error) {
	f.writes = append(f.writes, "UpdateOrchard")
	return f.orchard(), nil
}

func (f *fakeQueries) DeleteOrchard(context.Context, uuid.UUID) error {
	f.writes = append(f.writes, "DeleteOrchard")
	return nil
}

func (f *fakeQueries) ListStationsByOrchard(context.Context, uuid.UUID) ([]db.Station, error) {
	return []db.Station{f.station()}, nil
}

func (f *fakeQueries) CreateStation(context.Context, db.CreateStationParams) (db.Station, error) {
	f.writes = append(f.writes, "CreateStation")
	return f.station(), nil
}

func (f *fakeQueries) GetStationById(context.Context, uuid.UUID) (db.Station, error) {
	return f.station(), nil
}

func (f *fakeQueries) UpdateStation(context.Context, db.UpdateStationParams) (db.Station, error) {
	f.writes = append(f.writes, "UpdateStation")
	return f.station(), nil
}

func (f *fakeQueries) MarkStationDeletePending(context.Context, uuid.UUID) error {
	f.writes = append(f.writes, "MarkStationDeletePending")
	return nil
}

func (f *fakeQueries) SetStationLocation(_ context.Context, arg db.SetStationLocationParams) (db.Station, error) {
	f.writes = append(f.writes, "SetStationLocation")
	station := f.station()
	station.Latitude, station.Longitude, station.LocationAccuracyM = &arg.Latitude, &arg.Longitude, arg.LocationAccuracyM
	return station, nil
}

func (f *fakeQueries) ClearStationLocation(context.Context, uuid.UUID) (int64, error) {
	f.writes = append(f.writes, "ClearStationLocation")
	return 1, nil
}

func (f *fakeQueries) GetMeasurementsHourly(context.Context, db.GetMeasurementsHourlyParams) ([]db.GetMeasurementsHourlyRow, error) {
	return nil, nil
}

type noopNudger struct{}

func (noopNudger) Nudge() {}

const testUserHeader = "X-Test-User"

// newTestRouter serves the real handlers behind the real access check; only
// Clerk is replaced, by a header naming the caller.
func newTestRouter(queries *fakeQueries) *gin.Engine {
	return routerFor(Server{queries: queries, sync: noopNudger{}, alerts: fakeAlerts{}, users: &fakeUsers{}})
}

func routerFor(s Server) *gin.Engine {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(func(c *gin.Context) {
		if user := c.GetHeader(testUserHeader); user != "" {
			c.Set(UserIDKey, user)
		}
	})
	RegisterHandlers(r, NewHandler(s))
	return r
}

func do(r *gin.Engine, method, path, body, user string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	if user != "" {
		req.Header.Set(testUserHeader, user)
	}
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	return rec
}

func TestAccessByRole(t *testing.T) {
	members := map[string]db.OrchardRole{
		"viewer":  db.OrchardRoleViewer,
		"manager": db.OrchardRoleManager,
		"owner":   db.OrchardRoleOwner,
	}
	callers := []string{"stranger", "viewer", "manager", "owner"}

	orchardPath := "/orchards/" + testOrchardID.String()
	stationPath := "/stations/" + testStationID.String()

	tests := []struct {
		name, method, path, body string
		// expected status per caller, in the order of callers above
		want [4]int
	}{
		{"get orchard", "GET", orchardPath, "", [4]int{404, 200, 200, 200}},
		{"rename orchard", "PATCH", orchardPath, `{"name":"South Slope"}`, [4]int{404, 403, 200, 200}},
		{"delete orchard", "DELETE", orchardPath, "", [4]int{404, 403, 403, 204}},
		{"list stations", "GET", orchardPath + "/stations", "", [4]int{404, 200, 200, 200}},
		{"create station", "POST", "/stations", fmt.Sprintf(`{"orchard_id":%q,"name":"Row 4"}`, testOrchardID), [4]int{404, 403, 201, 201}},
		{"get station", "GET", stationPath, "", [4]int{404, 200, 200, 200}},
		{"rename station", "PATCH", stationPath, `{"name":"Row 5"}`, [4]int{404, 403, 200, 200}},
		{"delete station", "DELETE", stationPath, "", [4]int{404, 403, 204, 204}},
		{"set station location", "PUT", stationPath + "/location", `{"latitude":46.6094,"longitude":11.1527,"accuracy_m":4.5}`, [4]int{404, 403, 200, 200}},
		{"clear station location", "DELETE", stationPath + "/location", "", [4]int{404, 403, 204, 204}},
		{"get metrics", "GET", "/metrics?metric_type=temperature&station_id=" + testStationID.String(), "", [4]int{404, 200, 200, 200}},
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

func TestUnknownResourceLooksLikeNoAccess(t *testing.T) {
	queries := &fakeQueries{members: map[string]db.OrchardRole{"owner": db.OrchardRoleOwner}}
	r := newTestRouter(queries)

	missing := do(r, "GET", "/orchards/"+uuid.NewString(), "", "owner")
	noAccess := do(r, "GET", "/orchards/"+testOrchardID.String(), "", "stranger")

	if missing.Code != http.StatusNotFound || noAccess.Code != http.StatusNotFound {
		t.Fatalf("status missing=%d noAccess=%d, want 404 for both", missing.Code, noAccess.Code)
	}
	if missing.Body.String() != noAccess.Body.String() {
		t.Errorf("responses differ, so orchard IDs can be probed:\n%s\n%s", missing.Body, noAccess.Body)
	}
}

func TestUnauthenticatedIsRejected(t *testing.T) {
	r := newTestRouter(&fakeQueries{})

	for _, path := range []string{"/orchards", "/orchards/" + testOrchardID.String()} {
		if rec := do(r, "GET", path, "", ""); rec.Code != http.StatusUnauthorized {
			t.Errorf("GET %s without a user: status = %d, want 401", path, rec.Code)
		}
	}
}

func TestListOrchardsIsScopedToCallerAndCarriesRole(t *testing.T) {
	queries := &fakeQueries{members: map[string]db.OrchardRole{"viewer": db.OrchardRoleViewer}}
	r := newTestRouter(queries)

	var got []Orchard
	rec := do(r, "GET", "/orchards", "", "viewer")
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatalf("decode: %v (body: %s)", err, rec.Body)
	}
	if len(got) != 1 || got[0].Role != OrchardRoleViewer {
		t.Errorf("viewer sees %+v, want the one orchard with role viewer", got)
	}

	rec = do(r, "GET", "/orchards", "", "stranger")
	if body := strings.TrimSpace(rec.Body.String()); rec.Code != 200 || body != "[]" {
		t.Errorf("stranger: status = %d body = %s, want 200 []", rec.Code, body)
	}
}

// A new endpoint must not ship without someone deciding who may call it.
func TestEveryOperationHasAPolicy(t *testing.T) {
	api := reflect.TypeOf((*StrictServerInterface)(nil)).Elem()
	for i := 0; i < api.NumMethod(); i++ {
		if _, ok := policies[api.Method(i).Name]; !ok {
			t.Errorf("operation %s has no entry in policies", api.Method(i).Name)
		}
	}
	if len(policies) != api.NumMethod() {
		t.Errorf("policies has %d entries for %d operations: remove stale ones", len(policies), api.NumMethod())
	}
}

func TestOperationWithoutPolicyIsRejected(t *testing.T) {
	called := false
	next := func(*gin.Context, any) (any, error) {
		called = true
		return nil, nil
	}

	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	c.Set(UserIDKey, "owner")

	Server{queries: &fakeQueries{}}.authorize(next, "SomeFutureOperation")(c, nil)

	if called || rec.Code != http.StatusForbidden {
		t.Errorf("handler called = %v, status = %d; want not called and 403", called, rec.Code)
	}
}
