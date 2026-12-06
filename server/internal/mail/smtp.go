// Package mail sends plain-text email through an SMTP relay. Alert
// notifications and orchard invitations both go out through it. The SMTP
// conversation itself is left to the go-mail library.
package mail

import (
	"context"
	"errors"
	"fmt"

	gomail "github.com/wneessen/go-mail"
)

// ErrInvalidMessage means the message itself cannot be sent, so trying again
// is pointless.
var ErrInvalidMessage = errors.New("invalid email message")

// Message is one plain-text email.
type Message struct {
	Subject string
	Body    string
}

// SMTPConfig describes the relay emails are sent through. Any provider with
// an SMTP endpoint works (Resend, Brevo, Postmark, ...), which keeps the
// provider a deployment choice rather than a code dependency.
type SMTPConfig struct {
	Host     string
	Port     int
	Username string
	Password string
	// From is the sender, either "alerts@example.com" or
	// "AgriNode <alerts@example.com>".
	From string
}

// SMTP sends messages through one relay.
type SMTP struct {
	host    string
	from    string
	options []gomail.Option
}

func NewSMTP(cfg SMTPConfig) (*SMTP, error) {
	if cfg.Host == "" {
		return nil, errors.New("smtp host is required")
	}
	if cfg.Port == 0 {
		cfg.Port = 587
	}
	if err := gomail.NewMsg().From(cfg.From); err != nil {
		return nil, fmt.Errorf("invalid sender address %q: %w", cfg.From, err)
	}

	options := []gomail.Option{gomail.WithPort(cfg.Port)}
	switch {
	case cfg.Port == 465:
		// Port 465 speaks TLS from the first byte.
		options = append(options, gomail.WithSSL())
	case cfg.Username != "":
		// Credentials are never sent over a connection that is not encrypted.
		options = append(options, gomail.WithTLSPolicy(gomail.TLSMandatory))
	default:
		options = append(options, gomail.WithTLSPolicy(gomail.TLSOpportunistic))
	}
	if cfg.Username != "" {
		options = append(options,
			gomail.WithSMTPAuth(gomail.SMTPAuthPlain),
			gomail.WithUsername(cfg.Username),
			gomail.WithPassword(cfg.Password),
		)
	}

	// Building a client once reports a bad configuration at startup instead
	// of on the first mail.
	if _, err := gomail.NewClient(cfg.Host, options...); err != nil {
		return nil, fmt.Errorf("invalid smtp configuration: %w", err)
	}
	return &SMTP{host: cfg.Host, from: cfg.From, options: options}, nil
}

// Send delivers msg to one address. It makes a single attempt; retrying is
// up to the caller.
func (s *SMTP) Send(ctx context.Context, to string, msg Message) error {
	m, err := s.build(to, msg)
	if err != nil {
		return fmt.Errorf("%w: %v", ErrInvalidMessage, err)
	}
	// A client holds one connection, so every send gets its own.
	client, err := gomail.NewClient(s.host, s.options...)
	if err != nil {
		return err
	}
	return client.DialAndSendWithContext(ctx, m)
}

func (s *SMTP) build(to string, msg Message) (*gomail.Msg, error) {
	m := gomail.NewMsg()
	if err := m.From(s.from); err != nil {
		return nil, err
	}
	if err := m.To(to); err != nil {
		return nil, err
	}
	m.Subject(msg.Subject)
	m.SetDate()
	m.SetMessageID()
	// Tells mail servers this is automated, so they don't answer it with
	// out-of-office replies.
	m.SetGenHeader("Auto-Submitted", "auto-generated")
	m.SetBodyString(gomail.TypeTextPlain, msg.Body)
	return m, nil
}
