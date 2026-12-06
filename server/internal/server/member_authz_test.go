package server

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"

	"github.com/google/uuid"

	db "server/internal/db/sqlc"
	"server/internal/mail"
	"server/internal/users"
)

var testInviteID = uuid.MustParse("44444444-4444-4444-4444-444444444444")

// fakeUsers stands in for Clerk: emails maps user ID to the addresses that
// user has verified. A user's ID doubles as their name.
type fakeUsers struct {
	emails map[string][]string
	err    error
}

func (f *fakeUsers) VerifiedEmails(_ context.Context, userID string) ([]string, error) {
	return f.emails[userID], f.err
}

func (f *fakeUsers) IDsByEmail(_ context.Context, email string) ([]string, error) {
	var ids []string
	for id, addresses := range f.emails {
		for _, address := range addresses {
			if address == email {
				ids = append(ids, id)
			}
		}
	}
	return ids, f.err
}

func (f *fakeUsers) Profiles(_ context.Context, userIDs []string) (map[string]users.Profile, error) {
	profiles := map[string]users.Profile{}
	for _, id := range userIDs {
		if addresses := f.emails[id]; len(addresses) > 0 {
			profiles[id] = users.Profile{Name: id, Email: addresses[0]}
		}
	}
	return profiles, f.err
}

// fakeMailer records what was sent; err makes sending fail.
type fakeMailer struct {
	sent []sentMail
	err  error
}

type sentMail struct {
	to  string
	msg mail.Message
}

func (f *fakeMailer) Send(_ context.Context, to string, msg mail.Message) error {
	if f.err != nil {
		return f.err
	}
	f.sent = append(f.sent, sentMail{to, msg})
	return nil
}

func (f *fakeQueries) ListOrchardMembers(context.Context, uuid.UUID) ([]db.ListOrchardMembersRow, error) {
	return []db.ListOrchardMembersRow{{UserID: "owner", Role: db.OrchardRoleOwner}, {UserID: "viewer", Role: db.OrchardRoleViewer}}, nil
}

func (f *fakeQueries) ListOrchardInvites(context.Context, uuid.UUID) ([]db.OrchardInvite, error) {
	return []db.OrchardInvite{{ID: testInviteID, OrchardID: testOrchardID, Email: "new@example.com", Role: db.OrchardRoleViewer}}, nil
}

func (f *fakeQueries) UpdateOrchardMemberRole(context.Context, db.UpdateOrchardMemberRoleParams) (int64, error) {
	f.writes = append(f.writes, "UpdateOrchardMemberRole")
	return 1, nil
}

func (f *fakeQueries) DeleteOrchardMember(context.Context, db.DeleteOrchardMemberParams) (int64, error) {
	f.writes = append(f.writes, "DeleteOrchardMember")
	return 1, nil
}

func (f *fakeQueries) DeleteOrchardInvite(context.Context, db.DeleteOrchardInviteParams) (int64, error) {
	f.writes = append(f.writes, "DeleteOrchardInvite")
	return 1, nil
}

func (f *fakeQueries) ListOwnedOrchards(_ context.Context, arg db.ListOwnedOrchardsParams) ([]db.ListOwnedOrchardsRow, error) {
	if f.members[arg.UserID] != db.OrchardRoleOwner {
		return nil, nil
	}
	var owned []db.ListOwnedOrchardsRow
	for _, id := range arg.OrchardIds {
		if id == testOrchardID {
			owned = append(owned, db.ListOwnedOrchardsRow{ID: id, Name: "North Slope"})
		}
	}
	return owned, nil
}

func (f *fakeQueries) CreateInvites(_ context.Context, arg db.CreateInvitesParams) ([]uuid.UUID, error) {
	f.writes = append(f.writes, "CreateInvites")
	return arg.OrchardIds, nil
}

func (f *fakeQueries) ListInvitesForEmails(context.Context, db.ListInvitesForEmailsParams) ([]db.ListInvitesForEmailsRow, error) {
	return nil, nil
}

func (f *fakeQueries) AcceptInvites(context.Context, db.AcceptInvitesParams) ([]uuid.UUID, error) {
	f.writes = append(f.writes, "AcceptInvites")
	return nil, nil
}

func (f *fakeQueries) DeclineInvites(context.Context, db.DeclineInvitesParams) error {
	f.writes = append(f.writes, "DeclineInvites")
	return nil
}

// Who has access to an orchard is the owner's business: nobody else can see
// the members, invite, change roles or remove people. Any member can leave.
func TestSharingAccess(t *testing.T) {
	members := map[string]db.OrchardRole{
		"viewer":  db.OrchardRoleViewer,
		"manager": db.OrchardRoleManager,
		"owner":   db.OrchardRoleOwner,
	}
	callers := []string{"stranger", "viewer", "manager", "owner"}

	orchardPath := "/orchards/" + testOrchardID.String()
	inviteBody := fmt.Sprintf(`{"email":"new@example.com","role":"viewer","orchard_ids":[%q]}`, testOrchardID)
	answerBody := fmt.Sprintf(`{"orchard_ids":[%q]}`, testOrchardID)

	tests := []struct {
		name, method, path, body string
		// expected status per caller, in the order of callers above
		want [4]int
	}{
		{"see who has access", "GET", orchardPath + "/members", "", [4]int{404, 403, 403, 200}},
		{"invite someone", "POST", "/invites", inviteBody, [4]int{404, 404, 404, 200}},
		{"change the viewer's role", "PUT", orchardPath + "/members/viewer", `{"role":"manager"}`, [4]int{404, 403, 403, 204}},
		{"remove the viewer", "DELETE", orchardPath + "/members/viewer", "", [4]int{404, 403, 403, 204}},
		{"revoke an invite", "DELETE", orchardPath + "/invites/" + testInviteID.String(), "", [4]int{404, 403, 403, 204}},
		{"leave", "POST", orchardPath + "/leave", "", [4]int{404, 204, 204, 400}},
		{"see own invites", "GET", "/me/invites", "", [4]int{200, 200, 200, 200}},
		{"accept own invites", "POST", "/me/invites/accept", answerBody, [4]int{204, 204, 204, 204}},
		{"decline own invites", "POST", "/me/invites/decline", answerBody, [4]int{204, 204, 204, 204}},
	}

	for _, tt := range tests {
		for i, caller := range callers {
			t.Run(tt.name+" as "+caller, func(t *testing.T) {
				queries := &fakeQueries{members: members}
				rec := do(newTestRouter(queries), tt.method, tt.path, tt.body, caller)

				if rec.Code != tt.want[i] {
					t.Fatalf("status = %d, want %d (body: %s)", rec.Code, tt.want[i], rec.Body)
				}
				if rec.Code >= 400 && len(queries.writes) > 0 {
					t.Errorf("request was denied but still wrote: %v", queries.writes)
				}
			})
		}
	}
}

// The owner is the one member that cannot be demoted or removed.
func TestOwnerStaysOwner(t *testing.T) {
	queries := &fakeQueries{members: map[string]db.OrchardRole{"owner": db.OrchardRoleOwner}}
	r := newTestRouter(queries)
	path := "/orchards/" + testOrchardID.String() + "/members/owner"

	if rec := do(r, "PUT", path, `{"role":"viewer"}`, "owner"); rec.Code != 400 {
		t.Errorf("demoting the owner: status = %d, want 400", rec.Code)
	}
	if rec := do(r, "DELETE", path, "", "owner"); rec.Code != 400 {
		t.Errorf("removing the owner: status = %d, want 400", rec.Code)
	}
	if rec := do(r, "PUT", "/orchards/"+testOrchardID.String()+"/members/viewer", `{"role":"owner"}`, "owner"); rec.Code != 400 {
		t.Errorf("making someone else owner: status = %d, want 400", rec.Code)
	}
	if len(queries.writes) > 0 {
		t.Errorf("wrote %v", queries.writes)
	}
}

func TestInviteInput(t *testing.T) {
	queries := &fakeQueries{members: map[string]db.OrchardRole{"owner": db.OrchardRoleOwner}}
	r := newTestRouter(queries)
	orchard := fmt.Sprintf("%q", testOrchardID)

	invalid := map[string]string{
		"no address":       `{"email":"","role":"viewer","orchard_ids":[` + orchard + `]}`,
		"not an address":   `{"email":"anna","role":"viewer","orchard_ids":[` + orchard + `]}`,
		"name and address": `{"email":"Anna <anna@example.com>","role":"viewer","orchard_ids":[` + orchard + `]}`,
		"two addresses":    `{"email":"a@example.com, b@example.com","role":"viewer","orchard_ids":[` + orchard + `]}`,
		"owner role":       `{"email":"anna@example.com","role":"owner","orchard_ids":[` + orchard + `]}`,
		"no orchards":      `{"email":"anna@example.com","role":"viewer","orchard_ids":[]}`,
	}
	for name, body := range invalid {
		if rec := do(r, "POST", "/invites", body, "owner"); rec.Code != 400 {
			t.Errorf("%s: status = %d, want 400 (body: %s)", name, rec.Code, rec.Body)
		}
	}

	// One orchard the caller owns plus one they don't: nothing is invited.
	mixed := fmt.Sprintf(`{"email":"anna@example.com","role":"viewer","orchard_ids":[%s,%q]}`, orchard, uuid.New())
	if rec := do(r, "POST", "/invites", mixed, "owner"); rec.Code != 404 {
		t.Errorf("orchard of someone else: status = %d, want 404", rec.Code)
	}
	if len(queries.writes) > 0 {
		t.Errorf("wrote %v", queries.writes)
	}
}

func TestNormalizeEmail(t *testing.T) {
	if got, ok := normalizeEmail("  Anna.Pichler@Example.COM "); !ok || got != "anna.pichler@example.com" {
		t.Errorf("normalizeEmail = %q, %v", got, ok)
	}
	for _, bad := range []string{"", "anna", "anna@", "@example.com", "a b@example.com", strings.Repeat("a", 250) + "@example.com"} {
		if got, ok := normalizeEmail(bad); ok {
			t.Errorf("normalizeEmail(%q) = %q, want it rejected", bad, got)
		}
	}
}

func TestInviteMessage(t *testing.T) {
	one := inviteMessage("en", "kevin@example.com", "anna@example.com", InvitableRoleViewer, 1, "https://app.example.com/")
	if one.Subject != "[AgriNode] You are invited to an orchard" {
		t.Errorf("subject = %q", one.Subject)
	}
	for _, want := range []string{"kevin@example.com invited you to an orchard", "As viewer", "(anna@example.com):\nhttps://app.example.com\n"} {
		if !strings.Contains(one.Body, want) {
			t.Errorf("body misses %q:\n%s", want, one.Body)
		}
	}

	// No inviter address, no app URL and no known language still make a
	// sensible mail.
	several := inviteMessage("", "", "anna@example.com", InvitableRoleManager, 3, "")
	if several.Subject != "[AgriNode] You are invited to 3 orchards" {
		t.Errorf("subject = %q", several.Subject)
	}
	for _, want := range []string{"Someone invited you to 3 orchards", "As manager", "change the orchard", "(anna@example.com).\n"} {
		if !strings.Contains(several.Body, want) {
			t.Errorf("body misses %q:\n%s", want, several.Body)
		}
	}
}

func TestInviteMessageIsTranslated(t *testing.T) {
	german := inviteMessage("de", "kevin@example.com", "anna@example.com", InvitableRoleManager, 3, "https://app.example.com")
	if german.Subject != "[AgriNode] Einladung zu 3 Obstanlagen" {
		t.Errorf("subject = %q", german.Subject)
	}
	for _, want := range []string{
		"kevin@example.com lädt zu 3 Obstanlagen auf AgriNode ein.",
		"Rolle: Verwalter",
		"Zum Annehmen mit dieser E-Mail-Adresse (anna@example.com) anmelden:\nhttps://app.example.com\n",
		"Kommt diese E-Mail unerwartet, kann sie ignoriert werden.",
	} {
		if !strings.Contains(german.Body, want) {
			t.Errorf("body misses %q:\n%s", want, german.Body)
		}
	}

	italian := inviteMessage("it", "", "anna@example.com", InvitableRoleViewer, 1, "")
	if italian.Subject != "[AgriNode] Invito a un frutteto" {
		t.Errorf("subject = %q", italian.Subject)
	}
	for _, want := range []string{
		"Qualcuno ti ha invitato a un frutteto su AgriNode.",
		"Come osservatore puoi vedere le stazioni",
		"Per accettare, accedi con questo indirizzo email (anna@example.com).\n",
	} {
		if !strings.Contains(italian.Body, want) {
			t.Errorf("body misses %q:\n%s", want, italian.Body)
		}
	}
}

// The invitation is written in the language of the invited person when they
// have an account that reported one, else in the inviter's, else in English.
func TestInviteMailLanguage(t *testing.T) {
	body := fmt.Sprintf(`{"email":"anna@example.com","role":"viewer","orchard_ids":[%q]}`, testOrchardID)
	accounts := &fakeUsers{emails: map[string][]string{"owner": {"kevin@example.com"}, "anna": {"anna@example.com"}}}

	for name, tt := range map[string]struct {
		locales map[string]string
		want    string
	}{
		"nobody told us":       {nil, "[AgriNode] You are invited to an orchard"},
		"the inviter's":        {map[string]string{"owner": "de"}, "[AgriNode] Einladung zu einer Obstanlage"},
		"the invited person's": {map[string]string{"owner": "de", "anna": "it"}, "[AgriNode] Invito a un frutteto"},
	} {
		queries := &fakeQueries{members: map[string]db.OrchardRole{"owner": db.OrchardRoleOwner}, locales: tt.locales}
		mailer := &fakeMailer{}
		rec := do(routerFor(Server{queries: queries, users: accounts, mailer: mailer}), "POST", "/invites", body, "owner")
		if rec.Code != 200 || len(mailer.sent) != 1 {
			t.Fatalf("%s: status = %d with %d mails (body: %s)", name, rec.Code, len(mailer.sent), rec.Body)
		}
		if got := mailer.sent[0].msg.Subject; got != tt.want {
			t.Errorf("%s: subject = %q, want %q", name, got, tt.want)
		}
	}
}

func TestSetMyLocale(t *testing.T) {
	queries := &fakeQueries{}
	r := newTestRouter(queries)

	if rec := do(r, "PUT", "/me/locale", `{"locale":"de"}`, "anna"); rec.Code != 204 {
		t.Fatalf("status = %d, want 204 (body: %s)", rec.Code, rec.Body)
	}
	if queries.locales["anna"] != "de" {
		t.Errorf("stored locales = %v, want anna in de", queries.locales)
	}

	if rec := do(r, "PUT", "/me/locale", `{"locale":"fr"}`, "anna"); rec.Code != 400 || !strings.Contains(rec.Body.String(), `"key":"invalid_request"`) {
		t.Errorf("unknown language: status = %d body = %s, want 400 invalid_request", rec.Code, rec.Body)
	}
	if rec := do(r, "PUT", "/me/locale", `{"locale":"de"}`, ""); rec.Code != 401 {
		t.Errorf("without a user: status = %d, want 401", rec.Code)
	}
	if queries.locales["anna"] != "de" || len(queries.locales) != 1 {
		t.Errorf("stored locales = %v, want only anna in de", queries.locales)
	}
}

func TestInviteMailFailureIsNotAnError(t *testing.T) {
	queries := &fakeQueries{members: map[string]db.OrchardRole{"owner": db.OrchardRoleOwner}}
	body := fmt.Sprintf(`{"email":"anna@example.com","role":"viewer","orchard_ids":[%q]}`, testOrchardID)

	for name, mailer := range map[string]*fakeMailer{"sent": {}, "failed": {err: errors.New("relay down")}} {
		r := routerFor(Server{queries: queries, users: &fakeUsers{}, mailer: mailer})
		rec := do(r, "POST", "/invites", body, "owner")
		wantSent := fmt.Sprintf(`"email_sent":%v`, name == "sent")
		if rec.Code != 200 || !strings.Contains(rec.Body.String(), wantSent) {
			t.Errorf("mail %s: status = %d body = %s, want 200 with %s", name, rec.Code, rec.Body, wantSent)
		}
	}
}
