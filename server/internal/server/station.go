package server

import (
	"context"
	"errors"
	"log"
	"math"
	"net/http"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	db "server/internal/db/sqlc"
)

// errorResponse is the body of a failed request. The key names what went
// wrong for clients to translate; the message says it in English.
func errorResponse(code int, key ErrorKey, message string) Error {
	return Error{Code: &code, Key: &key, Message: &message}
}

func (s Server) CreateStation(ctx context.Context, request CreateStationRequestObject) (CreateStationResponseObject, error) {

	// Verify Orchard Exists
	orchard, err := s.queries.GetOrchardById(ctx, request.Body.OrchardId)
	if err != nil {
		log.Printf("error getting orchard: %v", err)
		return nil, err
	}

	appKey, err := generateAppKey()
	if err != nil {
		log.Printf("error generating app key: %v", err)
		return nil, err
	}

	// DevEUI collisions are astronomically unlikely (64 bits of randomness)
	// but the column is unique, so retry a few times rather than fail outright.
	const maxAttempts = 5
	var station db.Station
	for attempt := 0; attempt < maxAttempts; attempt++ {
		deviceID, genErr := generateDevEUI()
		if genErr != nil {
			log.Printf("error generating device EUI: %v", genErr)
			return nil, genErr
		}

		// The station is only written to the database here; the reconciler
		// provisions the ChirpStack device (and its keys) asynchronously.
		station, err = s.queries.CreateStation(ctx, db.CreateStationParams{
			Name:      request.Body.Name,
			DeviceID:  deviceID,
			OrchardID: orchard.ID,
			AppKey:    &appKey,
		})
		if err == nil {
			break
		}

		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) && pgErr.Code == "23505" {
			continue // DevEUI collision, try another
		}
		log.Printf("error creating station: %v", err)
		return nil, err
	}
	if err != nil {
		return nil, err
	}

	s.sync.Nudge()

	return CreateStation201JSONResponse(StationToCredentials(station)), nil
}

func (s Server) GetStationsByOrchard(ctx context.Context, request GetStationsByOrchardRequestObject) (GetStationsByOrchardResponseObject, error) {
	stations, err := s.queries.ListStationsByOrchard(ctx, request.OrchardId)

	if err != nil {
		return nil, err
	}

	domainStations := make([]Station, len(stations))

	for i, station := range stations {
		domainStations[i] = StationToDomain(station)
	}

	return GetStationsByOrchard200JSONResponse(domainStations), nil
}

func (s Server) GetStation(ctx context.Context, request GetStationRequestObject) (GetStationResponseObject, error) {

	station, err := s.queries.GetStationById(ctx, request.StationId)

	if err != nil {
		return nil, err
	}

	return GetStation200JSONResponse(StationToDomain(station)), nil
}

func (s Server) UpdateStation(ctx context.Context, request UpdateStationRequestObject) (UpdateStationResponseObject, error) {

	station, err := s.queries.UpdateStation(ctx, db.UpdateStationParams{
		ID:   request.StationId,
		Name: request.Body.Name,
	})

	if err != nil {
		return nil, err
	}

	s.sync.Nudge()

	return UpdateStation200JSONResponse(StationToDomain(station)), nil
}

func (s Server) DeleteStation(ctx context.Context, request DeleteStationRequestObject) (DeleteStationResponseObject, error) {

	// Soft-delete: the row is marked and hidden from reads immediately; the
	// reconciler removes the ChirpStack device and then the row itself.
	err := s.queries.MarkStationDeletePending(ctx, request.StationId)
	if err != nil {
		log.Printf("error deleting station: %v", err)
		return nil, err
	}

	s.sync.Nudge()

	return DeleteStation204Response{}, nil
}

// validateStationLocation checks the ranges the OpenAPI schema declares; the
// strict handler decodes the body but does not enforce them. Non-finite
// values are rejected too: JSON has no literal for them, but an overflowing
// number such as 1e999 decodes to +Inf.
func validateStationLocation(loc StationLocation) error {
	if math.IsNaN(loc.Latitude) || loc.Latitude < -90 || loc.Latitude > 90 {
		return errors.New("latitude must be between -90 and 90")
	}
	if math.IsNaN(loc.Longitude) || loc.Longitude < -180 || loc.Longitude > 180 {
		return errors.New("longitude must be between -180 and 180")
	}
	if loc.AccuracyM != nil && (math.IsNaN(*loc.AccuracyM) || math.IsInf(*loc.AccuracyM, 0) || *loc.AccuracyM < 0) {
		return errors.New("accuracy_m must be a non-negative number")
	}
	return nil
}

func (s Server) SetStationLocation(ctx context.Context, request SetStationLocationRequestObject) (SetStationLocationResponseObject, error) {
	if request.Body == nil {
		return SetStationLocation400JSONResponse(errorResponse(http.StatusBadRequest, InvalidRequest, "request body is required")), nil
	}
	if err := validateStationLocation(*request.Body); err != nil {
		return SetStationLocation400JSONResponse(errorResponse(http.StatusBadRequest, InvalidRequest, err.Error())), nil
	}

	// No Nudge: location lives only in our database, ChirpStack never sees it.
	station, err := s.queries.SetStationLocation(ctx, db.SetStationLocationParams{
		ID:                request.StationId,
		Latitude:          request.Body.Latitude,
		Longitude:         request.Body.Longitude,
		LocationAccuracyM: request.Body.AccuracyM,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return SetStationLocation404JSONResponse(errorResponse(http.StatusNotFound, NotFound, "station not found")), nil
	}
	if err != nil {
		log.Printf("error setting location of station %s: %v", request.StationId, err)
		return nil, err
	}

	return SetStationLocation200JSONResponse(StationToDomain(station)), nil
}

func (s Server) ClearStationLocation(ctx context.Context, request ClearStationLocationRequestObject) (ClearStationLocationResponseObject, error) {
	rows, err := s.queries.ClearStationLocation(ctx, request.StationId)
	if err != nil {
		log.Printf("error clearing location of station %s: %v", request.StationId, err)
		return nil, err
	}
	if rows == 0 {
		return ClearStationLocation404JSONResponse(errorResponse(http.StatusNotFound, NotFound, "station not found")), nil
	}

	return ClearStationLocation204Response{}, nil
}
