// Package users looks people up in Clerk, where accounts live. The database
// only stores Clerk user IDs; names and email addresses are read from Clerk
// when they are needed.
package users

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/clerk/clerk-sdk-go/v2"
	"github.com/clerk/clerk-sdk-go/v2/user"
)

// ErrNoEmail means the user is gone or has no email address.
var ErrNoEmail = errors.New("user has no email address")

// Profile is what the app shows of another user.
type Profile struct {
	Name  string
	Email string
}

// Clerk reads users through the Clerk Backend API. It relies on
// clerk.SetKey having been called.
type Clerk struct{}

// PrimaryEmail returns the address a user's mail goes to.
func (Clerk) PrimaryEmail(ctx context.Context, userID string) (string, error) {
	u, err := user.Get(ctx, userID)
	if err != nil {
		var apiErr *clerk.APIErrorResponse
		if errors.As(err, &apiErr) && apiErr.HTTPStatusCode == 404 {
			return "", fmt.Errorf("%w: user %s no longer exists", ErrNoEmail, userID)
		}
		return "", fmt.Errorf("clerk user lookup: %w", err)
	}
	if address := primaryEmail(u); address != "" {
		return address, nil
	}
	return "", fmt.Errorf("%w: user %s", ErrNoEmail, userID)
}

// VerifiedEmails returns every address the user has proven to own, in
// lowercase. Invites are matched against these.
func (Clerk) VerifiedEmails(ctx context.Context, userID string) ([]string, error) {
	u, err := user.Get(ctx, userID)
	if err != nil {
		return nil, fmt.Errorf("clerk user lookup: %w", err)
	}
	return verifiedEmails(u), nil
}

// IDsByEmail returns the users who have proven to own an address.
func (Clerk) IDsByEmail(ctx context.Context, email string) ([]string, error) {
	email = strings.ToLower(email)
	list, err := user.List(ctx, &user.ListParams{EmailAddresses: []string{email}})
	if err != nil {
		return nil, fmt.Errorf("clerk user lookup: %w", err)
	}
	var ids []string
	for _, u := range list.Users {
		for _, verified := range verifiedEmails(u) {
			if verified == email {
				ids = append(ids, u.ID)
				break
			}
		}
	}
	return ids, nil
}

// Profiles returns name and email of the given users. Users that no longer
// exist are missing from the result.
func (Clerk) Profiles(ctx context.Context, userIDs []string) (map[string]Profile, error) {
	profiles := make(map[string]Profile, len(userIDs))
	// Clerk returns at most 500 users per request.
	const batch = 100
	for start := 0; start < len(userIDs); start += batch {
		ids := userIDs[start:min(start+batch, len(userIDs))]
		params := &user.ListParams{UserIDs: ids}
		params.Limit = clerk.Int64(int64(len(ids)))
		list, err := user.List(ctx, params)
		if err != nil {
			return nil, fmt.Errorf("clerk user lookup: %w", err)
		}
		for _, u := range list.Users {
			profiles[u.ID] = Profile{Name: displayName(u), Email: primaryEmail(u)}
		}
	}
	return profiles, nil
}

func primaryEmail(u *clerk.User) string {
	if u.PrimaryEmailAddressID != nil {
		for _, address := range u.EmailAddresses {
			if address.ID == *u.PrimaryEmailAddressID {
				return address.EmailAddress
			}
		}
	}
	if len(u.EmailAddresses) > 0 {
		return u.EmailAddresses[0].EmailAddress
	}
	return ""
}

func verifiedEmails(u *clerk.User) []string {
	var emails []string
	for _, address := range u.EmailAddresses {
		if address.Verification != nil && address.Verification.Status == "verified" {
			emails = append(emails, strings.ToLower(address.EmailAddress))
		}
	}
	return emails
}

func displayName(u *clerk.User) string {
	var parts []string
	for _, part := range []*string{u.FirstName, u.LastName} {
		if part != nil && strings.TrimSpace(*part) != "" {
			parts = append(parts, strings.TrimSpace(*part))
		}
	}
	return strings.Join(parts, " ")
}
