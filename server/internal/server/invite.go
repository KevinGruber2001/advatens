package server

import (
	"context"
	"log"
	netmail "net/mail"
	"strings"
	"time"

	"github.com/google/uuid"

	db "server/internal/db/sqlc"
	"server/internal/i18n"
	"server/internal/mail"
)

// An invite is a pending membership for an email address. It carries no
// secret: it belongs to whoever signs in with that address, which Clerk has
// verified. So the handlers here always start from the caller's verified
// addresses, never from an address the client sends.

const (
	maxInviteOrchards = 100
	inviteMailTimeout = 15 * time.Second
)

// normalizeEmail returns the address in the form invites are stored and
// matched in, or false if it is not a plain email address.
func normalizeEmail(raw string) (string, bool) {
	email := strings.ToLower(strings.TrimSpace(raw))
	if len(email) > 254 {
		return "", false
	}
	parsed, err := netmail.ParseAddress(email)
	// "Anna <anna@example.com>" parses too, but is not what we store.
	if err != nil || parsed.Address != email {
		return "", false
	}
	return email, true
}

// orchardIDs returns the IDs without duplicates, or false if there are none
// or too many.
func orchardIDs(ids []uuid.UUID) ([]uuid.UUID, bool) {
	seen := make(map[uuid.UUID]bool, len(ids))
	unique := make([]uuid.UUID, 0, len(ids))
	for _, id := range ids {
		if !seen[id] {
			seen[id] = true
			unique = append(unique, id)
		}
	}
	return unique, len(unique) > 0 && len(unique) <= maxInviteOrchards
}

func (s Server) CreateInvites(ctx context.Context, request CreateInvitesRequestObject) (CreateInvitesResponseObject, error) {
	userID, ok := userIDFromContext(ctx)
	if !ok {
		return CreateInvites401JSONResponse(errorResponse(401, Unauthorized, "unauthorized")), nil
	}

	email, valid := normalizeEmail(request.Body.Email)
	if !valid {
		return CreateInvites400JSONResponse(errorResponse(400, InvalidEmail, "enter a valid email address")), nil
	}
	role, valid := invitableRole(request.Body.Role)
	if !valid {
		return CreateInvites400JSONResponse(errorResponse(400, InvalidRequest, "role must be viewer or manager")), nil
	}
	ids, valid := orchardIDs(request.Body.OrchardIds)
	if !valid {
		return CreateInvites400JSONResponse(errorResponse(400, InvalidRequest, "choose between 1 and 100 orchards")), nil
	}

	// This endpoint is not behind a per-orchard check (it names several), so
	// it checks here that the caller owns every orchard. Anything else looks
	// like an orchard that does not exist.
	owned, err := s.queries.ListOwnedOrchards(ctx, db.ListOwnedOrchardsParams{UserID: userID, OrchardIds: ids})
	if err != nil {
		log.Printf("error checking orchards of user %s: %v", userID, err)
		return nil, err
	}
	if len(owned) != len(ids) {
		return CreateInvites404JSONResponse(errorResponse(404, NotFound, "orchard not found")), nil
	}

	// Someone who already has access is not invited again.
	memberIDs, err := s.users.IDsByEmail(ctx, email)
	if err != nil {
		log.Printf("error looking up the invited address for user %s: %v", userID, err)
		return CreateInvites502JSONResponse(errorResponse(502, UserLookupFailed, "the invitation could not be checked, try again")), nil
	}
	if memberIDs == nil {
		memberIDs = []string{}
	}

	invited, err := s.queries.CreateInvites(ctx, db.CreateInvitesParams{
		Email:         email,
		Role:          role,
		InvitedBy:     userID,
		OrchardIds:    ids,
		MemberUserIds: memberIDs,
	})
	if err != nil {
		log.Printf("error creating invites of user %s: %v", userID, err)
		return nil, err
	}

	result := InviteResult{InvitedOrchardIds: invited, SkippedOrchardIds: []uuid.UUID{}}
	if result.InvitedOrchardIds == nil {
		result.InvitedOrchardIds = []uuid.UUID{}
	}
	wasInvited := make(map[uuid.UUID]bool, len(invited))
	for _, id := range invited {
		wasInvited[id] = true
	}
	for _, id := range ids {
		if !wasInvited[id] {
			result.SkippedOrchardIds = append(result.SkippedOrchardIds, id)
		}
	}

	if len(invited) > 0 {
		// The mail is written in the language of the invited person if they
		// have an account that told us, else in the inviter's.
		locale, err := s.queries.FirstUserLocale(ctx, append(memberIDs, userID))
		if err != nil {
			log.Printf("error reading the language for an invitation of user %s: %v", userID, err)
		}
		result.EmailSent = s.sendInviteMail(ctx, locale, userID, email, request.Body.Role, len(invited))
	}
	return CreateInvites200JSONResponse(result), nil
}

// sendInviteMail tells the invited address about the invite and reports
// whether the mail went out. A failure is not an error for the caller: the
// invite is saved and waits in the app either way.
func (s Server) sendInviteMail(ctx context.Context, locale, inviterID, to string, role InvitableRole, orchards int) bool {
	if s.mailer == nil {
		return false
	}
	// The mail names the inviter by their verified address rather than by a
	// name, and does not name the orchards: nothing in it is free text an
	// inviter could use to send a message of their own.
	inviter := ""
	if profiles, err := s.users.Profiles(ctx, []string{inviterID}); err != nil {
		log.Printf("error looking up inviter %s: %v", inviterID, err)
	} else {
		inviter = profiles[inviterID].Email
	}

	ctx, cancel := context.WithTimeout(ctx, inviteMailTimeout)
	defer cancel()
	if err := s.mailer.Send(ctx, to, inviteMessage(locale, inviter, to, role, orchards, s.appBaseURL)); err != nil {
		// The detail (SMTP host, provider reply) stays in the server log.
		log.Printf("error sending invitation mail for user %s: %v", inviterID, err)
		return false
	}
	return true
}

// inviteMessage writes the invitation mail in the given language.
func inviteMessage(locale, inviter, to string, role InvitableRole, orchards int, appBaseURL string) mail.Message {
	p := i18n.Printer(locale)

	// One whole sentence per case, so each can be translated as one.
	var subject, invited string
	switch {
	case orchards > 1 && inviter != "":
		subject = p.Sprintf("[AgriNode] You are invited to %d orchards", orchards)
		invited = p.Sprintf("%s invited you to %d orchards on AgriNode.", inviter, orchards)
	case orchards > 1:
		subject = p.Sprintf("[AgriNode] You are invited to %d orchards", orchards)
		invited = p.Sprintf("Someone invited you to %d orchards on AgriNode.", orchards)
	case inviter != "":
		subject = p.Sprintf("[AgriNode] You are invited to an orchard")
		invited = p.Sprintf("%s invited you to an orchard on AgriNode.", inviter)
	default:
		subject = p.Sprintf("[AgriNode] You are invited to an orchard")
		invited = p.Sprintf("Someone invited you to an orchard on AgriNode.")
	}
	can := p.Sprintf("As viewer you can see the stations and their readings.")
	if role == InvitableRoleManager {
		can = p.Sprintf("As manager you can see the stations and their readings, and change the orchard and its stations.")
	}

	var body strings.Builder
	body.WriteString(invited + " " + can + "\n\n")
	if appBaseURL != "" {
		body.WriteString(p.Sprintf("To accept, sign in with this email address (%s):", to) + "\n")
		body.WriteString(strings.TrimRight(appBaseURL, "/") + "\n\n")
	} else {
		body.WriteString(p.Sprintf("To accept, sign in with this email address (%s).", to) + "\n\n")
	}
	body.WriteString(p.Sprintf("If you did not expect this, you can ignore this email.") + "\n")

	return mail.Message{Subject: subject, Body: body.String()}
}

func (s Server) GetMyInvites(ctx context.Context, _ GetMyInvitesRequestObject) (GetMyInvitesResponseObject, error) {
	userID, ok := userIDFromContext(ctx)
	if !ok {
		return GetMyInvites401JSONResponse(errorResponse(401, Unauthorized, "unauthorized")), nil
	}
	emails, err := s.users.VerifiedEmails(ctx, userID)
	if err != nil {
		log.Printf("error looking up addresses of user %s: %v", userID, err)
		return GetMyInvites502JSONResponse(errorResponse(502, UserLookupFailed, "your invitations could not be looked up, try again")), nil
	}
	if len(emails) == 0 {
		return GetMyInvites200JSONResponse{}, nil
	}

	rows, err := s.queries.ListInvitesForEmails(ctx, db.ListInvitesForEmailsParams{Emails: emails, UserID: userID})
	if err != nil {
		log.Printf("error listing invites of user %s: %v", userID, err)
		return nil, err
	}
	if len(rows) == 0 {
		return GetMyInvites200JSONResponse{}, nil
	}

	// Who sent them is nice to know, but not worth failing over.
	inviterIDs := make([]string, 0, len(rows))
	for _, row := range rows {
		inviterIDs = append(inviterIDs, row.InvitedBy)
	}
	inviters, err := s.users.Profiles(ctx, inviterIDs)
	if err != nil {
		log.Printf("error looking up inviters for user %s: %v", userID, err)
	}

	out := make(GetMyInvites200JSONResponse, len(rows))
	for i, row := range rows {
		out[i] = MyInvite{OrchardId: row.OrchardID, OrchardName: row.OrchardName, Role: InvitableRole(row.Role)}
		if inviter := inviters[row.InvitedBy].Email; inviter != "" {
			out[i].InvitedBy = &inviter
		}
	}
	return out, nil
}

func (s Server) AcceptMyInvites(ctx context.Context, request AcceptMyInvitesRequestObject) (AcceptMyInvitesResponseObject, error) {
	userID, ok := userIDFromContext(ctx)
	if !ok {
		return AcceptMyInvites401JSONResponse(errorResponse(401, Unauthorized, "unauthorized")), nil
	}
	ids, valid := orchardIDs(request.Body.OrchardIds)
	if !valid {
		return AcceptMyInvites400JSONResponse(errorResponse(400, InvalidRequest, "choose between 1 and 100 orchards")), nil
	}
	emails, err := s.users.VerifiedEmails(ctx, userID)
	if err != nil {
		log.Printf("error looking up addresses of user %s: %v", userID, err)
		return AcceptMyInvites502JSONResponse(errorResponse(502, UserLookupFailed, "your invitations could not be looked up, try again")), nil
	}
	if len(emails) == 0 {
		return AcceptMyInvites204Response{}, nil
	}

	// Orchards without an invite for one of these addresses are ignored, so
	// the IDs in the request cannot grant anything by themselves.
	if _, err := s.queries.AcceptInvites(ctx, db.AcceptInvitesParams{Emails: emails, OrchardIds: ids, UserID: userID}); err != nil {
		log.Printf("error accepting invites of user %s: %v", userID, err)
		return nil, err
	}
	return AcceptMyInvites204Response{}, nil
}

func (s Server) DeclineMyInvites(ctx context.Context, request DeclineMyInvitesRequestObject) (DeclineMyInvitesResponseObject, error) {
	userID, ok := userIDFromContext(ctx)
	if !ok {
		return DeclineMyInvites401JSONResponse(errorResponse(401, Unauthorized, "unauthorized")), nil
	}
	ids, valid := orchardIDs(request.Body.OrchardIds)
	if !valid {
		return DeclineMyInvites400JSONResponse(errorResponse(400, InvalidRequest, "choose between 1 and 100 orchards")), nil
	}
	emails, err := s.users.VerifiedEmails(ctx, userID)
	if err != nil {
		log.Printf("error looking up addresses of user %s: %v", userID, err)
		return DeclineMyInvites502JSONResponse(errorResponse(502, UserLookupFailed, "your invitations could not be looked up, try again")), nil
	}
	if len(emails) == 0 {
		return DeclineMyInvites204Response{}, nil
	}

	if err := s.queries.DeclineInvites(ctx, db.DeclineInvitesParams{Emails: emails, OrchardIds: ids}); err != nil {
		log.Printf("error declining invites of user %s: %v", userID, err)
		return nil, err
	}
	return DeclineMyInvites204Response{}, nil
}
