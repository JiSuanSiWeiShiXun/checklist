package main

import (
	"context"
	"errors"
	"net/http"
	"os"
	"os/signal"
	"sync"
	"syscall"
	"time"
)

func (p principal) authorize(read, confirm bool) {
	switch p.Privilege.String {
	case "confirm":
		return
	case "write":
		if !confirm {
			return
		}
	case "read":
		if read {
			return
		}
	}
	fail(403, "scope_denied")
}

type bucket struct {
	at     time.Time
	tokens float64
}
type limiter struct {
	sync.Mutex
	byKey map[string]bucket
}

func newLimiter() *limiter { return &limiter{byKey: map[string]bucket{}} }

// One process-wide bucket before authentication, then one per verified owner.
// Client-supplied proxy headers are not trusted.
func (l *limiter) allow(key string, rate, burst float64) bool {
	l.Lock()
	defer l.Unlock()
	now := time.Now()
	b, ok := l.byKey[key]
	if !ok {
		if len(l.byKey) >= 4096 {
			for k, v := range l.byKey {
				if now.Sub(v.at) > time.Minute {
					delete(l.byKey, k)
				}
			}
			if len(l.byKey) >= 4096 {
				return false
			}
		}
		b = bucket{now, burst}
	}
	b.tokens = min(burst, b.tokens+rate*now.Sub(b.at).Seconds())
	b.at = now
	allowed := b.tokens >= 1
	if allowed {
		b.tokens--
	}
	l.byKey[key] = b
	return allowed
}
func (s server) serve() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	h := http.Server{Addr: ":8080", Handler: s.handler(), ReadHeaderTimeout: 4 * time.Second, ReadTimeout: 12 * time.Second, WriteTimeout: 25 * time.Second, IdleTimeout: 45 * time.Second, MaxHeaderBytes: 32 << 10}
	done := make(chan error, 1)
	go func() { done <- h.ListenAndServe() }()
	select {
	case err := <-done:
		return err
	case <-ctx.Done():
		drain, cancel := context.WithTimeout(context.Background(), 28*time.Second)
		defer cancel()
		if err := h.Shutdown(drain); err != nil {
			h.Close()
			return err
		}
		if err := <-done; !errors.Is(err, http.ErrServerClosed) {
			return err
		}
		return nil
	}
}
