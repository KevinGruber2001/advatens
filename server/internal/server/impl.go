package server

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"

	db "server/internal/db/sqlc"
	"server/internal/geodata"
)

// UserIDKey is the gin context key under which the auth middleware stores the
// authenticated user's ID.
const UserIDKey = "userID"

func userIDFromContext(ctx context.Context) (string, bool) {
	id, ok := ctx.Value(UserIDKey).(string)
	return id, ok && id != ""
}

// Nudger triggers an immediate reconcile pass after a station write.
type Nudger interface {
	Nudge()
}

// PlotFinder looks up the cultivated plot a land-registry parcel lies on.
type PlotFinder interface {
	FindPlot(ctx context.Context, municipality int32, number string) (geodata.Plot, error)
}

type Server struct {
	queries db.Querier
	sync    Nudger
	plots   PlotFinder
	alerts  Alerts
}

func NewServer(dbPool *pgxpool.Pool, sync Nudger, alerts Alerts) Server {
	return Server{
		queries: db.New(dbPool),
		sync:    sync,
		plots:   geodata.NewClient(),
		alerts:  alerts,
	}
}
