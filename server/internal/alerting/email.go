package alerting

import (
	"context"
	"errors"
	"fmt"

	"server/internal/mail"
	"server/internal/users"
)

// Mailer sends one email. *mail.SMTP is the real one.
type Mailer interface {
	Send(ctx context.Context, to string, msg mail.Message) error
}

// AddressBook returns the email address alerts for a user go to.
// users.Clerk is the real one.
type AddressBook interface {
	PrimaryEmail(ctx context.Context, userID string) (string, error)
}

// EmailSender is the Sender for the "email" channel: it looks up the
// member's address and hands the message to the mailer.
type EmailSender struct {
	mailer    Mailer
	addresses AddressBook
}

func NewEmailSender(mailer Mailer, addresses AddressBook) *EmailSender {
	return &EmailSender{mailer: mailer, addresses: addresses}
}

func (e *EmailSender) Send(ctx context.Context, userID string, msg Message) error {
	to, err := e.addresses.PrimaryEmail(ctx, userID)
	if errors.Is(err, users.ErrNoEmail) {
		return fmt.Errorf("%w: %v", ErrPermanent, err)
	}
	if err != nil {
		return err
	}
	err = e.mailer.Send(ctx, to, mail.Message{Subject: msg.Subject, Body: msg.Body})
	if errors.Is(err, mail.ErrInvalidMessage) {
		return fmt.Errorf("%w: %v", ErrPermanent, err)
	}
	return err
}
