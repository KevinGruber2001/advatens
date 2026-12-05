package server

import (
	"context"
	"fmt"
	"log"
	"net/http"
	"regexp"

	"github.com/google/uuid"

	db "server/internal/db/sqlc"
)

// Land parcels are "123" or "123/4"; building parcels carry a leading dot.
var parcelNumber = regexp.MustCompile(`^\.?\d+(/\d+)?$`)

// parcelColumns splits an optional parcel into its two nullable columns, checking its form.
// Whether the parcel exists is not checked here: the client looks it up in the province's geodata.
func parcelColumns(parcel *Parcel) (municipality *int32, number *string, err error) {
	if parcel == nil {
		return nil, nil, nil
	}
	if parcel.Municipality < 1 || len(parcel.Number) > 16 || !parcelNumber.MatchString(parcel.Number) {
		return nil, nil, fmt.Errorf("parcel needs a cadastral municipality code and a number like 464 or 464/2")
	}
	return &parcel.Municipality, &parcel.Number, nil
}

func badRequest(err error) Error {
	code, message := http.StatusBadRequest, err.Error()
	return Error{Code: &code, Message: &message}
}

func (s Server) GetOrchards(ctx context.Context, request GetOrchardsRequestObject) (GetOrchardsResponseObject, error) {

	userId, ok := userIDFromContext(ctx)
	if !ok {
		return GetOrchards401JSONResponse{}, nil
	}

	orchards, err := s.queries.ListOrchardsForUser(ctx, userId)
	if err != nil {
		log.Printf("Error listing orchards for user %s: %v", userId, err)
		return nil, err
	}

	orchardIds := make([]uuid.UUID, len(orchards))
	for i, row := range orchards {
		orchardIds[i] = row.Orchard.ID
	}

	stations, err := s.queries.ListStationsByOrchards(ctx, orchardIds)
	if err != nil {
		log.Printf("Error listing stations for user %s: %v", userId, err)
		return nil, err
	}

	stationsByOrchard := make(map[uuid.UUID][]Station)
	for _, station := range stations {
		stationsByOrchard[station.OrchardID] = append(stationsByOrchard[station.OrchardID], StationToDomain(station))
	}

	domainOrchards := make([]Orchard, len(orchards))
	for i, row := range orchards {
		domainOrchards[i] = OrchardToDomain(row.Orchard, row.Role)
		orchardStations := stationsByOrchard[row.Orchard.ID]
		if orchardStations == nil {
			orchardStations = []Station{}
		}
		domainOrchards[i].Stations = &orchardStations
	}

	return GetOrchards200JSONResponse(domainOrchards), nil
}

func (s Server) GetOrchard(ctx context.Context, request GetOrchardRequestObject) (GetOrchardResponseObject, error) {

	role, err := orchardRoleFromContext(ctx)
	if err != nil {
		return nil, err
	}

	orchard, err := s.queries.GetOrchardById(ctx, request.OrchardId)

	if err != nil {
		log.Printf("Error getting orchard %s: %v", request.OrchardId, err)
		return nil, err
	}
	return GetOrchard200JSONResponse(OrchardToDomain(orchard, role)), nil
}

func (s Server) CreateOrchard(ctx context.Context, request CreateOrchardRequestObject) (CreateOrchardResponseObject, error) {

	userId, ok := userIDFromContext(ctx)
	if !ok {
		return CreateOrchard401JSONResponse{}, nil
	}

	// Validate input
	if len(request.Body.Name) < 2 || len(request.Body.Name) > 32 {
		log.Printf("Invalid orchard name length: %d characters", len(request.Body.Name))
		return nil, fmt.Errorf("orchard name must be between 2 and 32 characters")
	}

	municipality, number, err := parcelColumns(request.Body.Parcel)
	if err != nil {
		return CreateOrchard400JSONResponse(badRequest(err)), nil
	}

	orchard, err := s.queries.CreateOrchard(ctx, db.CreateOrchardParams{
		Name:               request.Body.Name,
		UserID:             userId,
		ParcelMunicipality: municipality,
		ParcelNumber:       number,
	})

	if err != nil {
		log.Printf("Error creating orchard for user %s: %v", userId, err)
		return nil, err
	}

	return CreateOrchard201JSONResponse(OrchardToDomain(db.Orchard(orchard), db.OrchardRoleOwner)), nil
}

func (s Server) UpdateOrchard(ctx context.Context, request UpdateOrchardRequestObject) (UpdateOrchardResponseObject, error) {

	role, err := orchardRoleFromContext(ctx)
	if err != nil {
		return nil, err
	}

	// Validate input
	if request.Body.Name != nil && (len(*request.Body.Name) < 2 || len(*request.Body.Name) > 32) {
		log.Printf("Invalid orchard name length: %d characters", len(*request.Body.Name))
		return nil, fmt.Errorf("orchard name must be between 2 and 32 characters")
	}

	municipality, number, err := parcelColumns(request.Body.Parcel)
	if err != nil {
		return UpdateOrchard400JSONResponse(badRequest(err)), nil
	}

	orchard, err := s.queries.UpdateOrchard(ctx, db.UpdateOrchardParams{
		ID:                 request.OrchardId,
		Name:               request.Body.Name,
		ParcelMunicipality: municipality,
		ParcelNumber:       number,
	})

	if err != nil {
		log.Printf("Error updating orchard %s: %v", request.OrchardId, err)
		return nil, err
	}

	return UpdateOrchard200JSONResponse(OrchardToDomain(orchard, role)), nil
}

func (s Server) DeleteOrchard(ctx context.Context, request DeleteOrchardRequestObject) (DeleteOrchardResponseObject, error) {

	err := s.queries.DeleteOrchard(ctx, request.OrchardId)

	if err != nil {
		log.Printf("Error deleting orchard %s: %v", request.OrchardId, err)
		return nil, err
	}

	return DeleteOrchard204Response{}, nil
}
