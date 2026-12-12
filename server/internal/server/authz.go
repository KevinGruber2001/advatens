package server

import (
	"context"
	"errors"
	"log"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	db "server/internal/db/sqlc"
)

const orchardRoleKey = "orchardRole"

var roleRank = map[db.OrchardRole]int{
	db.OrchardRoleViewer:  1,
	db.OrchardRoleManager: 2,
	db.OrchardRoleOwner:   3,
}

type resourceKind int

const (
	// The handler scopes its own query to the caller; no role is needed.
	callerScoped resourceKind = iota
	orchardResource
	stationResource
	alertRuleResource
)

// policy is what a request must satisfy before its handler runs: the caller
// needs at least minRole on the orchard the request targets (directly, or
// through one of its stations or one of the caller's own alert rules).
type policy struct {
	kind    resourceKind
	minRole db.OrchardRole
	id      func(request any) uuid.UUID
}

// policies is keyed by operation ID. An operation without an entry is
// rejected, so a new endpoint is closed until someone decides who may call it.
var policies = map[string]policy{
	"GetOrchards":   {kind: callerScoped},
	"CreateOrchard": {kind: callerScoped},

	"GetOrchard": {orchardResource, db.OrchardRoleViewer, func(r any) uuid.UUID {
		return r.(GetOrchardRequestObject).OrchardId
	}},
	"UpdateOrchard": {orchardResource, db.OrchardRoleManager, func(r any) uuid.UUID {
		return r.(UpdateOrchardRequestObject).OrchardId
	}},
	"DeleteOrchard": {orchardResource, db.OrchardRoleOwner, func(r any) uuid.UUID {
		return r.(DeleteOrchardRequestObject).OrchardId
	}},
	"GetStationsByOrchard": {orchardResource, db.OrchardRoleViewer, func(r any) uuid.UUID {
		return r.(GetStationsByOrchardRequestObject).OrchardId
	}},
	"GetOrchardForecast": {orchardResource, db.OrchardRoleViewer, func(r any) uuid.UUID {
		return r.(GetOrchardForecastRequestObject).OrchardId
	}},
	"CreateStation": {orchardResource, db.OrchardRoleManager, func(r any) uuid.UUID {
		return r.(CreateStationRequestObject).Body.OrchardId
	}},

	"GetStation": {stationResource, db.OrchardRoleViewer, func(r any) uuid.UUID {
		return r.(GetStationRequestObject).StationId
	}},
	"UpdateStation": {stationResource, db.OrchardRoleManager, func(r any) uuid.UUID {
		return r.(UpdateStationRequestObject).StationId
	}},
	"DeleteStation": {stationResource, db.OrchardRoleManager, func(r any) uuid.UUID {
		return r.(DeleteStationRequestObject).StationId
	}},
	// Where a station stands is part of setting it up, like its name.
	"SetStationLocation": {stationResource, db.OrchardRoleManager, func(r any) uuid.UUID {
		return r.(SetStationLocationRequestObject).StationId
	}},
	"ClearStationLocation": {stationResource, db.OrchardRoleManager, func(r any) uuid.UUID {
		return r.(ClearStationLocationRequestObject).StationId
	}},
	"GetMetrics": {stationResource, db.OrchardRoleViewer, func(r any) uuid.UUID {
		return r.(GetMetricsRequestObject).Params.StationId
	}},

	// Every member has their own alert rules for an orchard, so being a
	// member is enough to read and add them. A rule itself can only be
	// reached by the member it belongs to (see GetAlertRuleRole).
	"GetAlertRules": {orchardResource, db.OrchardRoleViewer, func(r any) uuid.UUID {
		return r.(GetAlertRulesRequestObject).OrchardId
	}},
	"GetAlertEvents": {orchardResource, db.OrchardRoleViewer, func(r any) uuid.UUID {
		return r.(GetAlertEventsRequestObject).OrchardId
	}},
	"CreateAlertRule": {orchardResource, db.OrchardRoleViewer, func(r any) uuid.UUID {
		return r.(CreateAlertRuleRequestObject).OrchardId
	}},
	"UpdateAlertRule": {alertRuleResource, db.OrchardRoleViewer, func(r any) uuid.UUID {
		return r.(UpdateAlertRuleRequestObject).RuleId
	}},
	"DeleteAlertRule": {alertRuleResource, db.OrchardRoleViewer, func(r any) uuid.UUID {
		return r.(DeleteAlertRuleRequestObject).RuleId
	}},
	"SendTestNotification": {kind: callerScoped},

	// Who has access to an orchard is the owner's business. CreateInvites
	// names several orchards at once, so its handler checks that the caller
	// owns each of them. The /me/invites operations only ever touch invites
	// for the caller's own verified email addresses.
	"CreateInvites": {kind: callerScoped},
	"GetOrchardPeople": {orchardResource, db.OrchardRoleOwner, func(r any) uuid.UUID {
		return r.(GetOrchardPeopleRequestObject).OrchardId
	}},
	"UpdateOrchardMember": {orchardResource, db.OrchardRoleOwner, func(r any) uuid.UUID {
		return r.(UpdateOrchardMemberRequestObject).OrchardId
	}},
	"RemoveOrchardMember": {orchardResource, db.OrchardRoleOwner, func(r any) uuid.UUID {
		return r.(RemoveOrchardMemberRequestObject).OrchardId
	}},
	"RevokeOrchardInvite": {orchardResource, db.OrchardRoleOwner, func(r any) uuid.UUID {
		return r.(RevokeOrchardInviteRequestObject).OrchardId
	}},
	"LeaveOrchard": {orchardResource, db.OrchardRoleViewer, func(r any) uuid.UUID {
		return r.(LeaveOrchardRequestObject).OrchardId
	}},
	"SetMyLocale":      {kind: callerScoped},
	"GetMyInvites":     {kind: callerScoped},
	"AcceptMyInvites":  {kind: callerScoped},
	"DeclineMyInvites": {kind: callerScoped},
}

// NewHandler wires the server behind the access check. Use this rather than
// NewStrictHandler directly, which would serve every operation unchecked.
func NewHandler(s Server) ServerInterface {
	return NewStrictHandler(s, []StrictMiddlewareFunc{s.authorize})
}

func (s Server) authorize(next StrictHandlerFunc, operationID string) StrictHandlerFunc {
	p, known := policies[operationID]

	return func(c *gin.Context, request any) (any, error) {
		deny := func(status int, key ErrorKey, message string) (any, error) {
			c.AbortWithStatusJSON(status, errorResponse(status, key, message))
			return nil, nil
		}

		userID, ok := userIDFromContext(c)
		if !ok {
			return deny(http.StatusUnauthorized, Unauthorized, "unauthorized")
		}
		if !known {
			log.Printf("authz: no access policy for operation %s, rejecting", operationID)
			return deny(http.StatusForbidden, Forbidden, "forbidden")
		}
		if p.kind == callerScoped {
			return next(c, request)
		}

		var role db.OrchardRole
		var err error
		switch p.kind {
		case orchardResource:
			role, err = s.queries.GetOrchardRole(c, db.GetOrchardRoleParams{
				OrchardID: p.id(request),
				UserID:    userID,
			})
		case stationResource:
			role, err = s.queries.GetStationRole(c, db.GetStationRoleParams{
				ID:     p.id(request),
				UserID: userID,
			})
		case alertRuleResource:
			role, err = s.queries.GetAlertRuleRole(c, db.GetAlertRuleRoleParams{
				ID:     p.id(request),
				UserID: userID,
			})
		}
		// Not a member and no such resource look the same to the caller, so
		// IDs of other people's orchards, stations and alert rules can't
		// be probed.
		if errors.Is(err, pgx.ErrNoRows) {
			return deny(http.StatusNotFound, NotFound, "not found")
		}
		if err != nil {
			return nil, err
		}
		if roleRank[role] < roleRank[p.minRole] {
			return deny(http.StatusForbidden, Forbidden, "your role on this orchard does not permit this")
		}

		c.Set(orchardRoleKey, role)
		return next(c, request)
	}
}

// orchardRoleFromContext returns the role the access check resolved for the
// orchard this request targets.
func orchardRoleFromContext(ctx context.Context) (db.OrchardRole, error) {
	role, ok := ctx.Value(orchardRoleKey).(db.OrchardRole)
	if !ok {
		return "", errors.New("no orchard role on context: handler is not behind the access check")
	}
	return role, nil
}
