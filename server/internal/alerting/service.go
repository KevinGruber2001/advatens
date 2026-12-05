// Package alerting turns measurements into notifications.
//
// A rule (alert_rule) is one member's alert for one orchard: "when this
// happens here, tell me there". When a reading breaks a rule, an incident
// (alert_event) is opened for that rule and station and the rule's owner is
// told on the rule's channels. When the reading recovers the incident is
// resolved and they are told again. The open incident is what stops a mail
// on every 15-minute uplink.
//
//	service.go   wiring and the minute ticker
//	evaluate.go  readings and silent stations -> incidents
//	decide.go    the comparison itself
//	notify.go    incident -> message -> the rule's channels, with retries
//	message.go   the text of a notification
//	email.go     the email channel
package alerting

import (
	"context"
	"errors"
	"log/slog"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	db "server/internal/db/sqlc"
)

const (
	ChannelEmail = "email"

	KindThreshold = "threshold"
	KindOffline   = "offline"

	ComparisonBelow = "below"
	ComparisonAbove = "above"

	// MinOfflineMinutes is the shortest silence an offline rule may ask for:
	// stations report every 15 minutes, so anything shorter than two missed
	// uplinks would fire on ordinary radio loss.
	MinOfflineMinutes = 30
)

var (
	// ErrPermanent marks a delivery failure that retrying cannot fix (for
	// example a user without an email address). Senders wrap it.
	ErrPermanent = errors.New("permanent delivery failure")
	// ErrChannelUnavailable is returned when a channel has no configured sender.
	ErrChannelUnavailable = errors.New("notification channel is not configured")
)

// Sender delivers a message to one user over one channel. It resolves the
// user's address itself (email address, push subscriptions, ...), so the
// rest of the package only deals in user IDs. A new channel is one more
// Sender.
type Sender interface {
	Send(ctx context.Context, userID string, msg Message) error
}

// Reading is one measurement from an uplink.
type Reading struct {
	Metric db.MetricType
	Value  float64
	Time   time.Time
}

const (
	offlineInterval = time.Minute
	// offlineGrace delays the first offline check after startup: the MQTT
	// session replays uplinks queued during downtime, and those have to
	// refresh last_seen_at before any station is declared offline.
	offlineGrace = 2 * time.Minute
)

type Config struct {
	// Senders by channel name. A rule's channel without a sender is skipped;
	// the incident is still recorded and visible in the app.
	Senders map[string]Sender
	// AppBaseURL is the public frontend URL used for links in messages.
	AppBaseURL string
}

type Service struct {
	queries    *db.Queries
	senders    map[string]Sender
	appBaseURL string

	// retryDelays is the wait before each further delivery attempt.
	retryDelays []time.Duration
	// deliveries tracks sends in flight, so tests can wait for them.
	deliveries sync.WaitGroup
}

func New(pool *pgxpool.Pool, cfg Config) *Service {
	senders := cfg.Senders
	if senders == nil {
		senders = map[string]Sender{}
	}
	return &Service{
		queries:     db.New(pool),
		senders:     senders,
		appBaseURL:  strings.TrimRight(cfg.AppBaseURL, "/"),
		retryDelays: []time.Duration{30 * time.Second, 2 * time.Minute},
	}
}

// Run checks once a minute for stations that went silent, until ctx is
// cancelled. Threshold rules need no loop: Evaluate runs on every uplink.
func (s *Service) Run(ctx context.Context) {
	ticker := time.NewTicker(offlineInterval)
	defer ticker.Stop()
	started := time.Now()

	for {
		select {
		case <-ctx.Done():
			slog.Info("alerting stopped")
			return
		case now := <-ticker.C:
			if now.Sub(started) >= offlineGrace {
				s.checkOffline(ctx, now)
			}
		}
	}
}
