package users

import (
	"reflect"
	"testing"

	"github.com/clerk/clerk-sdk-go/v2"
)

func address(id, email, status string) *clerk.EmailAddress {
	a := &clerk.EmailAddress{ID: id, EmailAddress: email}
	if status != "" {
		a.Verification = &clerk.Verification{Status: status}
	}
	return a
}

func TestVerifiedEmails(t *testing.T) {
	u := &clerk.User{EmailAddresses: []*clerk.EmailAddress{
		address("1", "Anna@Example.com", "verified"),
		address("2", "pending@example.com", "unverified"),
		address("3", "unchecked@example.com", ""),
	}}
	// An address someone merely typed in must not claim an invite.
	if got, want := verifiedEmails(u), []string{"anna@example.com"}; !reflect.DeepEqual(got, want) {
		t.Errorf("verifiedEmails = %v, want %v", got, want)
	}
}

func TestPrimaryEmailAndName(t *testing.T) {
	primary, first, last := "2", " Anna ", "Pichler"
	u := &clerk.User{
		FirstName: &first, LastName: &last, PrimaryEmailAddressID: &primary,
		EmailAddresses: []*clerk.EmailAddress{address("1", "old@example.com", "verified"), address("2", "anna@example.com", "verified")},
	}
	if got := primaryEmail(u); got != "anna@example.com" {
		t.Errorf("primaryEmail = %q", got)
	}
	if got := displayName(u); got != "Anna Pichler" {
		t.Errorf("displayName = %q", got)
	}
	if got := displayName(&clerk.User{}); got != "" {
		t.Errorf("displayName without a name = %q", got)
	}
}
