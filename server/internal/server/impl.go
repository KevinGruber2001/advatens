package server

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	db "server/internal/db/sqlc"
	"server/internal/geodata"
	"server/internal/mail"
	"server/internal/users"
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

// Users is the account directory, as far as sharing orchards needs it. The
// database only knows user IDs; users.Clerk is the real directory.
type Users interface {
	// VerifiedEmails returns the addresses a user has proven to own, lowercase.
	VerifiedEmails(ctx context.Context, userID string) ([]string, error)
	// IDsByEmail returns the users who have proven to own an address.
	IDsByEmail(ctx context.Context, email string) ([]string, error)
	// Profiles returns name and email of users; unknown users are left out.
	Profiles(ctx context.Context, userIDs []string) (map[string]users.Profile, error)
}

// Mailer sends one email. *mail.SMTP is the real one.
type Mailer interface {
	Send(ctx context.Context, to string, msg mail.Message) error
}

// Config is what the server needs besides the database.
type Config struct {
	Sync   Nudger
	Alerts Alerts
	Users  Users
	// Mailer sends invitation emails. Nil when no SMTP relay is configured:
	// invites then only show up in the app.
	Mailer Mailer
	// AppBaseURL is where the frontend is served, for links in emails.
	AppBaseURL string
}

type Server struct {
	queries    db.Querier
	sync       Nudger
	plots      PlotFinder
	alerts     Alerts
	users      Users
	mailer     Mailer
	appBaseURL string
	// inviteLimit caps how many invitations one user can send per hour.
	inviteLimit *rateLimiter
}

func NewServer(dbPool *pgxpool.Pool, cfg Config) Server {
	return Server{
		queries:     db.New(dbPool),
		sync:        cfg.Sync,
		plots:       geodata.NewClient(),
		alerts:      cfg.Alerts,
		users:       cfg.Users,
		mailer:      cfg.Mailer,
		appBaseURL:  cfg.AppBaseURL,
		inviteLimit: newRateLimiter(maxInvitesPerHour, time.Hour),
	}
}
