package alerting

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"github.com/google/uuid"

	"server/internal/i18n"
)

const sendTimeout = 30 * time.Second

// notify tells the owner of an incident's rule that it fired or resolved, on
// the channels that rule names. reading is the measurement that caused the
// change; nil for offline incidents.
//
// The incident is already saved when this runs. Delivery happens in the
// background and is retried in memory only: a message still being retried is
// lost if the server restarts, but the incident stays visible in the app.
func (s *Service) notify(ctx context.Context, eventID uuid.UUID, reading *Reading) {
	if len(s.senders) == 0 {
		return
	}
	detail, err := s.queries.GetAlertEventDetail(ctx, eventID)
	if err != nil {
		slog.Error("alerting: loading incident for notification failed", "event_id", eventID, "error", err)
		return
	}
	msg := render(detail, reading, s.appBaseURL)

	for _, channel := range detail.Channels {
		sender, ok := s.senders[channel]
		if !ok {
			continue
		}
		s.deliveries.Add(1)
		go func() {
			defer s.deliveries.Done()
			s.deliver(sender, channel, detail.UserID, msg)
		}()
	}
}

// deliver sends one message, trying again after each of retryDelays.
func (s *Service) deliver(sender Sender, channel, userID string, msg Message) {
	for attempt := 0; ; attempt++ {
		ctx, cancel := context.WithTimeout(context.Background(), sendTimeout)
		err := sender.Send(ctx, userID, msg)
		cancel()
		if err == nil {
			return
		}
		if errors.Is(err, ErrPermanent) || attempt >= len(s.retryDelays) {
			slog.Error("alerting: notification not delivered",
				"channel", channel, "user_id", userID, "subject", msg.Subject, "attempts", attempt+1, "error", err)
			return
		}
		slog.Warn("alerting: delivery failed, retrying",
			"channel", channel, "user_id", userID, "retry_in", s.retryDelays[attempt], "error", err)
		time.Sleep(s.retryDelays[attempt])
	}
}

// SendTest delivers a test message to the user right away and reports the
// actual error, so they can check that a channel reaches them.
func (s *Service) SendTest(ctx context.Context, userID, channel string) error {
	sender, ok := s.senders[channel]
	if !ok {
		return ErrChannelUnavailable
	}
	locale, err := s.queries.FirstUserLocale(ctx, []string{userID})
	if err != nil {
		// The test still goes out, in English.
		slog.Warn("alerting: reading the language of a user failed", "user_id", userID, "error", err)
	}
	sendCtx, cancel := context.WithTimeout(ctx, sendTimeout)
	defer cancel()
	return sender.Send(sendCtx, userID, testMessage(locale))
}

func testMessage(locale string) Message {
	p := i18n.Printer(locale)
	return Message{
		Subject: p.Sprintf("[AgriNode] Test notification"),
		Body: p.Sprintf("This is a test notification from AgriNode.") + "\n\n" +
			p.Sprintf("If you can read this, alerts sent to this channel will reach you.") + "\n",
	}
}
