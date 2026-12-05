package alerting

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/tls"
	"encoding/hex"
	"errors"
	"fmt"
	"mime"
	"mime/quotedprintable"
	"net"
	"net/mail"
	"net/smtp"
	"strconv"
	"strings"
	"time"

	"github.com/clerk/clerk-sdk-go/v2"
	"github.com/clerk/clerk-sdk-go/v2/user"
)

// SMTPConfig describes the relay alert emails are sent through. Any provider
// with an SMTP endpoint works (Resend, Brevo, Postmark, ...), which keeps the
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

// AddressResolver returns the email address alerts for a user go to.
type AddressResolver func(ctx context.Context, userID string) (string, error)

// EmailSender is the Sender for the "email" channel.
type EmailSender struct {
	cfg     SMTPConfig
	from    *mail.Address
	resolve AddressResolver
}

func NewEmailSender(cfg SMTPConfig, resolve AddressResolver) (*EmailSender, error) {
	if cfg.Host == "" {
		return nil, errors.New("smtp host is required")
	}
	if cfg.Port == 0 {
		cfg.Port = 587
	}
	from, err := mail.ParseAddress(cfg.From)
	if err != nil {
		return nil, fmt.Errorf("invalid sender address %q: %w", cfg.From, err)
	}
	return &EmailSender{cfg: cfg, from: from, resolve: resolve}, nil
}

func (e *EmailSender) Send(ctx context.Context, userID string, msg Message) error {
	to, err := e.resolve(ctx, userID)
	if err != nil {
		return err
	}
	raw, err := buildEmail(e.from, to, msg, time.Now())
	if err != nil {
		return fmt.Errorf("%w: %v", ErrPermanent, err)
	}
	return e.deliver(ctx, to, raw)
}

func (e *EmailSender) deliver(ctx context.Context, to string, raw []byte) error {
	addr := net.JoinHostPort(e.cfg.Host, strconv.Itoa(e.cfg.Port))
	tlsConfig := &tls.Config{ServerName: e.cfg.Host, MinVersion: tls.VersionTLS12}
	dialer := &net.Dialer{Timeout: 10 * time.Second}

	// Port 465 speaks TLS from the first byte; every other port starts in
	// plain text and upgrades with STARTTLS below.
	implicitTLS := e.cfg.Port == 465
	var conn net.Conn
	var err error
	if implicitTLS {
		conn, err = (&tls.Dialer{NetDialer: dialer, Config: tlsConfig}).DialContext(ctx, "tcp", addr)
	} else {
		conn, err = dialer.DialContext(ctx, "tcp", addr)
	}
	if err != nil {
		return fmt.Errorf("smtp connect: %w", err)
	}
	if deadline, ok := ctx.Deadline(); ok {
		_ = conn.SetDeadline(deadline)
	}

	client, err := smtp.NewClient(conn, e.cfg.Host)
	if err != nil {
		conn.Close()
		return fmt.Errorf("smtp handshake: %w", err)
	}
	defer client.Close()

	if !implicitTLS {
		if ok, _ := client.Extension("STARTTLS"); ok {
			if err := client.StartTLS(tlsConfig); err != nil {
				return fmt.Errorf("smtp starttls: %w", err)
			}
		} else if e.cfg.Username != "" {
			return errors.New("smtp server does not offer STARTTLS; refusing to send credentials in plain text")
		}
	}
	if e.cfg.Username != "" {
		if err := client.Auth(smtp.PlainAuth("", e.cfg.Username, e.cfg.Password, e.cfg.Host)); err != nil {
			return fmt.Errorf("smtp auth: %w", err)
		}
	}
	if err := client.Mail(e.from.Address); err != nil {
		return fmt.Errorf("smtp mail from: %w", err)
	}
	if err := client.Rcpt(to); err != nil {
		return fmt.Errorf("smtp rcpt to: %w", err)
	}
	w, err := client.Data()
	if err != nil {
		return fmt.Errorf("smtp data: %w", err)
	}
	if _, err := w.Write(raw); err != nil {
		return fmt.Errorf("smtp write: %w", err)
	}
	if err := w.Close(); err != nil {
		return fmt.Errorf("smtp send: %w", err)
	}
	return client.Quit()
}

// buildEmail renders a plain-text RFC 5322 message.
func buildEmail(from *mail.Address, to string, msg Message, now time.Time) ([]byte, error) {
	// Header injection guard: none of these may contain a line break.
	if strings.ContainsAny(to, "\r\n") || strings.ContainsAny(msg.Subject, "\r\n") {
		return nil, errors.New("line break in email header")
	}
	id := make([]byte, 16)
	if _, err := rand.Read(id); err != nil {
		return nil, err
	}
	domain := "localhost"
	if at := strings.LastIndex(from.Address, "@"); at >= 0 {
		domain = from.Address[at+1:]
	}

	var buf bytes.Buffer
	fmt.Fprintf(&buf, "From: %s\r\n", from.String())
	fmt.Fprintf(&buf, "To: %s\r\n", (&mail.Address{Address: to}).String())
	fmt.Fprintf(&buf, "Subject: %s\r\n", mime.QEncoding.Encode("utf-8", msg.Subject))
	fmt.Fprintf(&buf, "Date: %s\r\n", now.Format(time.RFC1123Z))
	fmt.Fprintf(&buf, "Message-ID: <%s@%s>\r\n", hex.EncodeToString(id), domain)
	buf.WriteString("MIME-Version: 1.0\r\n")
	buf.WriteString("Content-Type: text/plain; charset=utf-8\r\n")
	buf.WriteString("Content-Transfer-Encoding: quoted-printable\r\n")
	// Tells mail servers this is automated, so they don't answer it with
	// out-of-office replies.
	buf.WriteString("Auto-Submitted: auto-generated\r\n")
	buf.WriteString("\r\n")

	qp := quotedprintable.NewWriter(&buf)
	if _, err := qp.Write([]byte(strings.ReplaceAll(msg.Body, "\n", "\r\n"))); err != nil {
		return nil, err
	}
	if err := qp.Close(); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

// ClerkEmail resolves a user's primary email address through the Clerk
// Backend API. Clerk has already verified it, so alerting needs no
// verification flow of its own. It relies on clerk.SetKey having been called.
func ClerkEmail(ctx context.Context, userID string) (string, error) {
	u, err := user.Get(ctx, userID)
	if err != nil {
		var apiErr *clerk.APIErrorResponse
		if errors.As(err, &apiErr) && apiErr.HTTPStatusCode == 404 {
			return "", fmt.Errorf("%w: user %s no longer exists", ErrPermanent, userID)
		}
		return "", fmt.Errorf("clerk user lookup: %w", err)
	}
	if u.PrimaryEmailAddressID != nil {
		for _, address := range u.EmailAddresses {
			if address.ID == *u.PrimaryEmailAddressID {
				return address.EmailAddress, nil
			}
		}
	}
	if len(u.EmailAddresses) > 0 {
		return u.EmailAddresses[0].EmailAddress, nil
	}
	return "", fmt.Errorf("%w: user %s has no email address", ErrPermanent, userID)
}
