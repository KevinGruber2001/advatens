package server

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"regexp"

	"github.com/google/uuid"

	db "server/internal/db/sqlc"
	"server/internal/geodata"
)

// Land parcels are "123" or "123/4"; building parcels carry a leading dot.
var parcelNumber = regexp.MustCompile(`^\.?\d+(/\d+)?$`)

var errInvalidParcel = errors.New("malformed parcel")

// orchardLocation is an orchard's parcel and the plot found for it, as stored.
// It is all nil when the request carried no parcel.
type orchardLocation struct {
	municipality *int32
	number       *string
	outline      []byte
	area         *float64
}

// locate checks an optional parcel and looks up its plot in the province's
// geodata, so the outline is stored once instead of fetched on every view.
func (s Server) locate(ctx context.Context, parcel *Parcel) (orchardLocation, error) {
	if parcel == nil {
		return orchardLocation{}, nil
	}
	if parcel.Municipality < 1 || len(parcel.Number) > 16 || !parcelNumber.MatchString(parcel.Number) {
		return orchardLocation{}, errInvalidParcel
	}
	plot, err := s.plots.FindPlot(ctx, parcel.Municipality, parcel.Number)
	if err != nil {
		return orchardLocation{}, err
	}
	outline, err := json.Marshal(plot.Outline)
	if err != nil {
		return orchardLocation{}, err
	}
	return orchardLocation{&parcel.Municipality, &parcel.Number, outline, plot.Area}, nil
}

// locateFailure is the answer for a parcel that could not be located: 400 when
// the parcel is the problem, 503 when the province's service is.
func locateFailure(err error, parcel *Parcel) Error {
	switch {
	case errors.Is(err, errInvalidParcel):
		return errorResponse(http.StatusBadRequest, ParcelNumberInvalid, "Parcel numbers look like 464 or 464/2.")
	case errors.Is(err, geodata.ErrNoParcel):
		return errorResponse(http.StatusBadRequest, ParcelNotFound, fmt.Sprintf("No parcel %s in that municipality.", parcel.Number))
	case errors.Is(err, geodata.ErrNoPlot):
		return errorResponse(http.StatusBadRequest, ParcelWithoutPlot, "That parcel has no cultivated plot in the farm register.")
	}
	log.Printf("Error looking up parcel %d %s: %v", parcel.Municipality, parcel.Number, err)
	return errorResponse(http.StatusServiceUnavailable, GeodataUnavailable, "The provincial geodata service did not answer. Please try again.")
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

	location, err := s.locate(ctx, request.Body.Parcel)
	if err != nil {
		failure := locateFailure(err, request.Body.Parcel)
		if *failure.Code == http.StatusBadRequest {
			return CreateOrchard400JSONResponse(failure), nil
		}
		return CreateOrchard503JSONResponse(failure), nil
	}

	orchard, err := s.queries.CreateOrchard(ctx, db.CreateOrchardParams{
		Name:               request.Body.Name,
		UserID:             userId,
		ParcelMunicipality: location.municipality,
		ParcelNumber:       location.number,
		PlotOutline:        location.outline,
		PlotArea:           location.area,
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

	location, err := s.locate(ctx, request.Body.Parcel)
	if err != nil {
		failure := locateFailure(err, request.Body.Parcel)
		if *failure.Code == http.StatusBadRequest {
			return UpdateOrchard400JSONResponse(failure), nil
		}
		return UpdateOrchard503JSONResponse(failure), nil
	}

	orchard, err := s.queries.UpdateOrchard(ctx, db.UpdateOrchardParams{
		ID:                 request.OrchardId,
		Name:               request.Body.Name,
		ParcelMunicipality: location.municipality,
		ParcelNumber:       location.number,
		PlotOutline:        location.outline,
		PlotArea:           location.area,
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
