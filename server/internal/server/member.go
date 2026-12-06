package server

import (
	"context"
	"log"

	db "server/internal/db/sqlc"
)

// Who has access to an orchard. Only the owner sees and changes this (see
// policies in authz.go); any member can give up their own access.

func (s Server) GetOrchardPeople(ctx context.Context, request GetOrchardPeopleRequestObject) (GetOrchardPeopleResponseObject, error) {
	members, err := s.queries.ListOrchardMembers(ctx, request.OrchardId)
	if err != nil {
		log.Printf("error listing members of orchard %s: %v", request.OrchardId, err)
		return nil, err
	}
	invites, err := s.queries.ListOrchardInvites(ctx, request.OrchardId)
	if err != nil {
		log.Printf("error listing invites of orchard %s: %v", request.OrchardId, err)
		return nil, err
	}

	// The database only has user IDs; names and addresses come from Clerk.
	ids := make([]string, len(members))
	for i, member := range members {
		ids[i] = member.UserID
	}
	profiles, err := s.users.Profiles(ctx, ids)
	if err != nil {
		log.Printf("error looking up members of orchard %s: %v", request.OrchardId, err)
		return GetOrchardPeople502JSONResponse(errorResponse(502, UserLookupFailed, "the members could not be looked up, try again")), nil
	}

	out := OrchardPeople{
		Members: make([]OrchardMember, len(members)),
		Invites: make([]OrchardInvite, len(invites)),
	}
	for i, member := range members {
		out.Members[i] = OrchardMember{UserId: member.UserID, Role: OrchardRole(member.Role)}
		if profile, ok := profiles[member.UserID]; ok {
			if profile.Name != "" {
				out.Members[i].Name = &profile.Name
			}
			if profile.Email != "" {
				out.Members[i].Email = &profile.Email
			}
		}
	}
	for i, invite := range invites {
		out.Invites[i] = OrchardInvite{
			Id:        invite.ID,
			Email:     invite.Email,
			Role:      InvitableRole(invite.Role),
			CreatedAt: invite.CreatedAt.Time,
		}
	}
	return GetOrchardPeople200JSONResponse(out), nil
}

func (s Server) UpdateOrchardMember(ctx context.Context, request UpdateOrchardMemberRequestObject) (UpdateOrchardMemberResponseObject, error) {
	userID, ok := userIDFromContext(ctx)
	if !ok {
		return UpdateOrchardMember401JSONResponse(errorResponse(401, Unauthorized, "unauthorized")), nil
	}
	role, valid := invitableRole(request.Body.Role)
	if !valid {
		return UpdateOrchardMember400JSONResponse(errorResponse(400, InvalidRequest, "role must be viewer or manager")), nil
	}
	// Only the owner gets here, so a request about the caller is about the owner.
	if request.UserId == userID {
		return UpdateOrchardMember400JSONResponse(errorResponse(400, OwnerRoleFixed, "the owner's role cannot be changed")), nil
	}

	changed, err := s.queries.UpdateOrchardMemberRole(ctx, db.UpdateOrchardMemberRoleParams{
		OrchardID: request.OrchardId,
		UserID:    request.UserId,
		Role:      role,
	})
	if err != nil {
		log.Printf("error changing role of %s on orchard %s: %v", request.UserId, request.OrchardId, err)
		return nil, err
	}
	if changed == 0 {
		return UpdateOrchardMember404JSONResponse(errorResponse(404, NotFound, "member not found")), nil
	}
	return UpdateOrchardMember204Response{}, nil
}

func (s Server) RemoveOrchardMember(ctx context.Context, request RemoveOrchardMemberRequestObject) (RemoveOrchardMemberResponseObject, error) {
	userID, ok := userIDFromContext(ctx)
	if !ok {
		return RemoveOrchardMember401JSONResponse(errorResponse(401, Unauthorized, "unauthorized")), nil
	}
	if request.UserId == userID {
		return RemoveOrchardMember400JSONResponse(errorResponse(400, OwnerCannotBeRemoved, "the owner cannot be removed; delete the orchard instead")), nil
	}

	removed, err := s.queries.DeleteOrchardMember(ctx, db.DeleteOrchardMemberParams{
		OrchardID: request.OrchardId,
		UserID:    request.UserId,
	})
	if err != nil {
		log.Printf("error removing %s from orchard %s: %v", request.UserId, request.OrchardId, err)
		return nil, err
	}
	if removed == 0 {
		return RemoveOrchardMember404JSONResponse(errorResponse(404, NotFound, "member not found")), nil
	}
	return RemoveOrchardMember204Response{}, nil
}

func (s Server) LeaveOrchard(ctx context.Context, request LeaveOrchardRequestObject) (LeaveOrchardResponseObject, error) {
	userID, ok := userIDFromContext(ctx)
	if !ok {
		return LeaveOrchard401JSONResponse(errorResponse(401, Unauthorized, "unauthorized")), nil
	}
	role, err := orchardRoleFromContext(ctx)
	if err != nil {
		return nil, err
	}
	if role == db.OrchardRoleOwner {
		return LeaveOrchard400JSONResponse(errorResponse(400, OwnerCannotLeave, "the owner cannot leave; delete the orchard instead")), nil
	}

	if _, err := s.queries.DeleteOrchardMember(ctx, db.DeleteOrchardMemberParams{
		OrchardID: request.OrchardId,
		UserID:    userID,
	}); err != nil {
		log.Printf("error removing %s from orchard %s: %v", userID, request.OrchardId, err)
		return nil, err
	}
	return LeaveOrchard204Response{}, nil
}

func (s Server) RevokeOrchardInvite(ctx context.Context, request RevokeOrchardInviteRequestObject) (RevokeOrchardInviteResponseObject, error) {
	revoked, err := s.queries.DeleteOrchardInvite(ctx, db.DeleteOrchardInviteParams{
		ID:        request.InviteId,
		OrchardID: request.OrchardId,
	})
	if err != nil {
		log.Printf("error revoking invite %s of orchard %s: %v", request.InviteId, request.OrchardId, err)
		return nil, err
	}
	if revoked == 0 {
		return RevokeOrchardInvite404JSONResponse(errorResponse(404, NotFound, "invite not found")), nil
	}
	return RevokeOrchardInvite204Response{}, nil
}

// invitableRole maps the roles that can be handed out to database terms.
func invitableRole(role InvitableRole) (db.OrchardRole, bool) {
	switch role {
	case InvitableRoleViewer:
		return db.OrchardRoleViewer, true
	case InvitableRoleManager:
		return db.OrchardRoleManager, true
	}
	return "", false
}
