package server

import (
	"context"
	"log"

	db "server/internal/db/sqlc"
	"server/internal/i18n"
)

// SetMyLocale remembers the language the caller reads the app in. Emails to
// them are written in it.
func (s Server) SetMyLocale(ctx context.Context, request SetMyLocaleRequestObject) (SetMyLocaleResponseObject, error) {
	userID, ok := userIDFromContext(ctx)
	if !ok {
		return SetMyLocale401JSONResponse(errorResponse(401, Unauthorized, "unauthorized")), nil
	}
	locale := string(request.Body.Locale)
	if !i18n.Supported(locale) {
		return SetMyLocale400JSONResponse(errorResponse(400, InvalidRequest, "locale must be en, de or it")), nil
	}
	if err := s.queries.SetUserLocale(ctx, db.SetUserLocaleParams{UserID: userID, Locale: locale}); err != nil {
		log.Printf("error saving the language of user %s: %v", userID, err)
		return nil, err
	}
	return SetMyLocale204Response{}, nil
}
