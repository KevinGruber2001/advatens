package server

import (
	"sync"
	"time"
)

// rateLimiter allows each key a number of events per time window. It lives
// in memory, so a restart forgets what it counted; that is fine for a limit
// whose job is to stop someone from flooding others with mail.
type rateLimiter struct {
	mu     sync.Mutex
	max    int
	window time.Duration
	events map[string][]time.Time
}

func newRateLimiter(max int, window time.Duration) *rateLimiter {
	return &rateLimiter{max: max, window: window, events: map[string][]time.Time{}}
}

// allow reports whether key may do one more thing now, and counts it if so.
func (l *rateLimiter) allow(key string, now time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()

	recent := l.events[key][:0]
	for _, at := range l.events[key] {
		if now.Sub(at) < l.window {
			recent = append(recent, at)
		}
	}
	allowed := len(recent) < l.max
	if allowed {
		recent = append(recent, now)
	}
	if len(recent) == 0 {
		delete(l.events, key)
	} else {
		l.events[key] = recent
	}
	return allowed
}
