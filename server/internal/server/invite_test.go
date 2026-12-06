package server

import (
	"context"
	"fmt"
	"testing"

	"github.com/google/uuid"
)

// These tests run the sharing endpoints against a real database (see
// alert_test.go); Clerk and the mail relay are faked.

func emailOf(user string) string { return user + "@example.com" }

// directory is a fake Clerk in which every given user has verified one
// address, emailOf(user).
func directory(users ...string) *fakeUsers {
	d := &fakeUsers{emails: map[string][]string{}}
	for _, user := range users {
		d.emails[user] = []string{emailOf(user)}
	}
	return d
}

func (a testAPI) invite(owner, email, role string, orchards ...Orchard) InviteResult {
	a.t.Helper()
	body := InviteCreate{Email: email, Role: InvitableRole(role)}
	for _, orchard := range orchards {
		body.OrchardIds = append(body.OrchardIds, orchard.Id)
	}
	var result InviteResult
	a.call(owner, "POST", "/invites", body, 200, &result)
	return result
}

func (a testAPI) myInvites(user string) []MyInvite {
	a.t.Helper()
	var invites []MyInvite
	a.call(user, "GET", "/me/invites", nil, 200, &invites)
	return invites
}

func (a testAPI) people(owner string, orchardID uuid.UUID) OrchardPeople {
	a.t.Helper()
	var people OrchardPeople
	a.call(owner, "GET", membersPath(orchardID), nil, 200, &people)
	return people
}

func (a testAPI) orchards(user string) []Orchard {
	a.t.Helper()
	var orchards []Orchard
	a.call(user, "GET", "/orchards", nil, 200, &orchards)
	return orchards
}

func membersPath(orchardID uuid.UUID) string { return fmt.Sprintf("/orchards/%s/members", orchardID) }
func memberPath(orchardID uuid.UUID, user string) string {
	return fmt.Sprintf("/orchards/%s/members/%s", orchardID, user)
}

func answer(orchards ...uuid.UUID) InviteAnswer { return InviteAnswer{OrchardIds: orchards} }

func TestInviteToSomeOrchards(t *testing.T) {
	owner, anna, ben := newUser(), newUser(), newUser()
	mailer := &fakeMailer{}
	a := newAPI(t, Config{Users: directory(owner, anna, ben), Mailer: mailer, AppBaseURL: "https://app.example.com"})
	north, south, west := a.createOrchard(owner), a.createOrchard(owner), a.createOrchard(owner)

	// Two of the owner's three orchards, one mail.
	result := a.invite(owner, "  "+emailOf(anna)+" ", "manager", north, south)
	if len(result.InvitedOrchardIds) != 2 || len(result.SkippedOrchardIds) != 0 || !result.EmailSent {
		t.Fatalf("invite result = %+v", result)
	}
	if len(mailer.sent) != 1 || mailer.sent[0].to != emailOf(anna) {
		t.Fatalf("mails sent = %+v, want one to the invited address", mailer.sent)
	}

	// The owner sees it as pending; nothing is shared yet.
	if people := a.people(owner, north.Id); len(people.Members) != 1 || len(people.Invites) != 1 ||
		people.Invites[0].Email != emailOf(anna) || people.Invites[0].Role != InvitableRoleManager {
		t.Errorf("people before accepting = %+v", people)
	}
	a.call(anna, "GET", "/orchards/"+north.Id.String(), nil, 404, nil)

	// Only the invited address sees the invites.
	invites := a.myInvites(anna)
	if len(invites) != 2 || invites[0].Role != InvitableRoleManager ||
		invites[0].InvitedBy == nil || *invites[0].InvitedBy != emailOf(owner) {
		t.Fatalf("anna's invites = %+v", invites)
	}
	if got := a.myInvites(ben); len(got) != 0 {
		t.Errorf("ben sees %d invites meant for anna", len(got))
	}

	// Someone else cannot accept them, and naming an orchard without an
	// invite grants nothing.
	a.call(ben, "POST", "/me/invites/accept", answer(north.Id, south.Id), 204, nil)
	a.call(anna, "POST", "/me/invites/accept", answer(west.Id), 204, nil)
	if got := len(a.orchards(ben)) + len(a.orchards(anna)); got != 0 {
		t.Fatalf("%d orchards were shared without a matching invite", got)
	}

	// Anna accepts one and declines the other.
	a.call(anna, "POST", "/me/invites/accept", answer(north.Id), 204, nil)
	a.call(anna, "POST", "/me/invites/decline", answer(south.Id), 204, nil)

	orchards := a.orchards(anna)
	if len(orchards) != 1 || orchards[0].Id != north.Id || orchards[0].Role != OrchardRoleManager {
		t.Fatalf("anna's orchards = %+v, want north as manager", orchards)
	}
	if rules := a.rules(anna, north.Id); len(rules) != 5 {
		t.Errorf("anna starts with %d alert rules, want the 5 defaults", len(rules))
	}
	if got := a.myInvites(anna); len(got) != 0 {
		t.Errorf("%d invites left after answering both", len(got))
	}
	people := a.people(owner, north.Id)
	if len(people.Members) != 2 || len(people.Invites) != 0 {
		t.Fatalf("people after accepting = %+v", people)
	}
	if m := people.Members[0]; m.Role != OrchardRoleOwner || m.Email == nil || *m.Email != emailOf(owner) {
		t.Errorf("first member = %+v, want the owner with their address", m)
	}
	if people := a.people(owner, south.Id); len(people.Members) != 1 || len(people.Invites) != 0 {
		t.Errorf("south after declining = %+v", people)
	}
	// As a manager anna still cannot see who else has access.
	a.call(anna, "GET", membersPath(north.Id), nil, 403, nil)
}

func TestInviteSkipsPeopleWhoAlreadyHaveAccess(t *testing.T) {
	owner, anna := newUser(), newUser()
	mailer := &fakeMailer{}
	a := newAPI(t, Config{Users: directory(owner, anna), Mailer: mailer})
	north, south := a.createOrchard(owner), a.createOrchard(owner)

	a.invite(owner, emailOf(anna), "viewer", north)
	a.call(anna, "POST", "/me/invites/accept", answer(north.Id), 204, nil)

	// "All orchards" for someone who already has one of them.
	result := a.invite(owner, emailOf(anna), "viewer", north, south)
	if len(result.InvitedOrchardIds) != 1 || result.InvitedOrchardIds[0] != south.Id ||
		len(result.SkippedOrchardIds) != 1 || result.SkippedOrchardIds[0] != north.Id {
		t.Fatalf("invite result = %+v, want south invited and north skipped", result)
	}

	// Inviting again changes the pending role instead of adding a second invite.
	a.invite(owner, emailOf(anna), "manager", south)
	if people := a.people(owner, south.Id); len(people.Invites) != 1 || people.Invites[0].Role != InvitableRoleManager {
		t.Errorf("south invites = %+v, want one as manager", people.Invites)
	}

	// The owner inviting themself, or only people who already have access:
	// nothing to do, no mail.
	sentBefore := len(mailer.sent)
	if result := a.invite(owner, emailOf(owner), "viewer", north); len(result.InvitedOrchardIds) != 0 || result.EmailSent {
		t.Errorf("owner invited themself: %+v", result)
	}
	if len(mailer.sent) != sentBefore {
		t.Error("a mail went out although nobody was invited")
	}
}

func TestOnlyTheOwnerInvites(t *testing.T) {
	owner, manager, stranger := newUser(), newUser(), newUser()
	a := newAPI(t, Config{Users: directory(owner, manager, stranger)})
	mine, theirs := a.createOrchard(owner), a.createOrchard(stranger)
	a.addMember(mine.Id, manager, "manager")

	body := InviteCreate{Email: "new@example.com", Role: InvitableRoleViewer, OrchardIds: []uuid.UUID{mine.Id}}
	a.call(manager, "POST", "/invites", body, 404, nil)
	a.call(stranger, "POST", "/invites", body, 404, nil)

	// One orchard of someone else in the list: nothing is invited at all.
	body.OrchardIds = []uuid.UUID{mine.Id, theirs.Id}
	a.call(owner, "POST", "/invites", body, 404, nil)
	if people := a.people(owner, mine.Id); len(people.Invites) != 0 {
		t.Errorf("%d invites were written by refused requests", len(people.Invites))
	}
}

func TestManageMembers(t *testing.T) {
	owner, anna, ben := newUser(), newUser(), newUser()
	a := newAPI(t, Config{Users: directory(owner, anna, ben)})
	orchard := a.createOrchard(owner)
	other := a.createOrchard(owner)

	a.invite(owner, emailOf(anna), "viewer", orchard)
	a.invite(owner, emailOf(ben), "viewer", orchard)
	a.call(anna, "POST", "/me/invites/accept", answer(orchard.Id), 204, nil)

	// Change a role.
	a.call(owner, "PUT", memberPath(orchard.Id, anna), OrchardMemberUpdate{Role: InvitableRoleManager}, 204, nil)
	if got := a.orchards(anna); len(got) != 1 || got[0].Role != OrchardRoleManager {
		t.Errorf("anna's orchards after the role change = %+v", got)
	}
	a.call(owner, "PUT", memberPath(orchard.Id, ben), OrchardMemberUpdate{Role: InvitableRoleManager}, 404, nil)

	// Revoke ben's pending invite; it must be addressed through its own orchard.
	invites := a.people(owner, orchard.Id).Invites
	if len(invites) != 1 {
		t.Fatalf("pending invites = %+v, want ben's", invites)
	}
	a.call(owner, "DELETE", fmt.Sprintf("/orchards/%s/invites/%s", other.Id, invites[0].Id), nil, 404, nil)
	a.call(owner, "DELETE", fmt.Sprintf("/orchards/%s/invites/%s", orchard.Id, invites[0].Id), nil, 204, nil)
	if got := a.myInvites(ben); len(got) != 0 {
		t.Errorf("ben still sees %d revoked invites", len(got))
	}

	// Remove anna: her access and her alert rules are gone.
	a.call(owner, "DELETE", memberPath(orchard.Id, anna), nil, 204, nil)
	a.call(anna, "GET", "/orchards/"+orchard.Id.String(), nil, 404, nil)
	var rules int
	if err := a.pool.QueryRow(context.Background(),
		"SELECT count(*) FROM alert_rule WHERE orchard_id = $1 AND user_id = $2", orchard.Id, anna).Scan(&rules); err != nil {
		t.Fatal(err)
	}
	if rules != 0 {
		t.Errorf("%d alert rules of the removed member are left", rules)
	}
	a.call(owner, "DELETE", memberPath(orchard.Id, anna), nil, 404, nil)

	// The owner stays.
	a.call(owner, "DELETE", memberPath(orchard.Id, owner), nil, 400, nil)
	a.call(owner, "POST", fmt.Sprintf("/orchards/%s/leave", orchard.Id), nil, 400, nil)
}

func TestLeaveOrchard(t *testing.T) {
	owner, anna := newUser(), newUser()
	a := newAPI(t, Config{Users: directory(owner, anna)})
	orchard := a.createOrchard(owner)
	a.invite(owner, emailOf(anna), "viewer", orchard)
	a.call(anna, "POST", "/me/invites/accept", answer(orchard.Id), 204, nil)

	a.call(anna, "POST", fmt.Sprintf("/orchards/%s/leave", orchard.Id), nil, 204, nil)
	if got := a.orchards(anna); len(got) != 0 {
		t.Errorf("anna still has %d orchards after leaving", len(got))
	}
	if people := a.people(owner, orchard.Id); len(people.Members) != 1 {
		t.Errorf("members after anna left = %+v", people.Members)
	}
}

// An address that is on an account but was never verified must not claim
// an invite: fakeUsers only knows verified addresses, so an account without
// any sees nothing.
func TestInviteNeedsAVerifiedAddress(t *testing.T) {
	owner, unverified := newUser(), newUser()
	a := newAPI(t, Config{Users: directory(owner)})
	orchard := a.createOrchard(owner)
	a.invite(owner, emailOf(unverified), "viewer", orchard)

	if got := a.myInvites(unverified); len(got) != 0 {
		t.Errorf("account without a verified address sees %d invites", len(got))
	}
	a.call(unverified, "POST", "/me/invites/accept", answer(orchard.Id), 204, nil)
	if got := a.orchards(unverified); len(got) != 0 {
		t.Error("account without a verified address accepted an invite")
	}
}
