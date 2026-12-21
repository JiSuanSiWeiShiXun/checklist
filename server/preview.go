package main

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"maps"
	"strconv"
	"strings"
	"time"
)

// Restarting the process invalidates outstanding previews. The per-owner
// transaction lock protects the event watermark until the action commits.
var previewSecret = func() []byte { b := make([]byte, 32); rand.Read(b); return b }()

func (a *service) guarded(action string, m obj, apply func() obj) obj {
	a.authorize(false, true)
	preview, confirmed := flag(m, "dry_run"), flag(m, "confirm")
	token := str(m, "preview_token")
	if preview == confirmed || (!preview && token == "") || (preview && token != "") {
		fail(400, "confirmation_required")
	}
	args := maps.Clone(m)
	for _, k := range []string{"preview_token", "dry_run", "confirm"} {
		delete(args, k)
	}
	delete(m, "preview_token")
	var watermark int64
	must(a.QueryRowContext(a.ctx, `SELECT coalesce(max(seq),0) FROM events WHERE owner_id=$1`, a.OwnerID).Scan(&watermark))
	sign := func(id string) string {
		mac := hmac.New(sha256.New, previewSecret)
		mac.Write(encode([]any{id, a.OwnerID, a.token, a.via, action, args, watermark}))
		return id + "." + hex.EncodeToString(mac.Sum(nil))
	}
	if preview {
		id := fmt.Sprintf("%d.%s", time.Now().Add(5*time.Minute).Unix(), a.operation)
		proof := sign(id)
		out := apply()
		out["preview_token"] = proof
		return out
	}
	parts := strings.Split(token, ".")
	expiry, err := strconv.ParseInt(parts[0], 10, 64)
	if len(parts) != 3 || err != nil || time.Now().Unix() >= expiry || !hmac.Equal([]byte(token), []byte(sign(parts[0]+"."+parts[1]))) {
		fail(409, "preview_stale")
	}
	return apply()
}
