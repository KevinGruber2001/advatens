package server

import (
	"encoding/json"
	"log"

	db "server/internal/db/sqlc"
)

// OrchardToDomain takes the caller's role alongside the orchard: the role is
// per user, so it is not part of the orchard row.
func OrchardToDomain(orchard db.Orchard, role db.OrchardRole) Orchard {
	domain := Orchard{
		Id:   orchard.ID,
		Name: orchard.Name,
		Role: OrchardRole(role),
	}
	if orchard.ParcelMunicipality != nil && orchard.ParcelNumber != nil {
		domain.Parcel = &Parcel{Municipality: *orchard.ParcelMunicipality, Number: *orchard.ParcelNumber}
	}
	if orchard.PlotOutline != nil {
		var outline [][]float64
		if err := json.Unmarshal(orchard.PlotOutline, &outline); err != nil {
			log.Printf("Orchard %s has an unreadable plot outline: %v", orchard.ID, err)
		} else {
			domain.Plot = &Plot{Outline: outline, Area: orchard.PlotArea}
		}
	}
	return domain
}

func StationToDomain(station db.Station) Station {
	return Station{
		DeviceId:  station.DeviceID,
		Id:        station.ID,
		Name:      station.Name,
		OrchardId: station.OrchardID,
		Location:  stationLocation(station),
	}
}

// stationLocation returns nil for a station that has not been placed yet.
// The table constrains latitude and longitude to be set together.
func stationLocation(station db.Station) *StationLocation {
	if station.Latitude == nil || station.Longitude == nil {
		return nil
	}
	return &StationLocation{
		Latitude:  *station.Latitude,
		Longitude: *station.Longitude,
		AccuracyM: station.LocationAccuracyM,
	}
}

// StationToCredentials includes the generated AppKey — only ever call this
// for the create-station response; every other endpoint uses StationToDomain
// so the key is not re-exposed after creation.
func StationToCredentials(station db.Station) StationCredentials {
	appKey := ""
	if station.AppKey != nil {
		appKey = *station.AppKey
	}
	return StationCredentials{
		Id:        station.ID,
		OrchardId: station.OrchardID,
		Name:      station.Name,
		DeviceId:  station.DeviceID,
		AppEui:    stationAppEUI,
		AppKey:    appKey,
	}
}
