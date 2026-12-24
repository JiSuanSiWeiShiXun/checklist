package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

// An allow-list, not a copy of the private document. No IDs, checks or moving history.
type item struct {
	Title    string `json:"title"`
	Note     string `json:"note,omitempty"`
	Group    bool   `json:"isGroup,omitempty"`
	Children []item `json:"children,omitempty"`
}
type snapshot struct {
	Title       string `json:"title"`
	Name        string `json:"name,omitempty"`
	Description string `json:"description,omitempty"`
	Items       []item `json:"items"`
}

func (s service) share(w http.ResponseWriter, r *http.Request, user string) {
	var in struct {
		List        snapshot
		Notes       bool
		Code, Epoch string
	}
	if !read(w, r, &in) {
		return
	}
	rawName := in.List.Name
	if utf8.RuneCountInString(rawName) > 40 || strings.IndexFunc(rawName, func(r rune) bool { return unicode.IsControl(r) || r == 0x2028 || r == 0x2029 }) >= 0 {
		w.WriteHeader(400)
		return
	}
	in.List.Name = strings.TrimSpace(rawName)
	if !in.Notes {
		in.List.Description = ""
	}
	text := []string{in.List.Title}
	if in.List.Name != "" {
		text = append(text, in.List.Name)
	}
	text = append(text, in.List.Description)
	var walk func([]item, int) bool
	walk = func(items []item, depth int) bool {
		if depth > 64 {
			return false
		}
		for i := range items {
			node := &items[i]
			if !in.Notes {
				node.Note = ""
			}
			text = append(text, node.Title, node.Note)
			if !walk(node.Children, depth+1) {
				return false
			}
		}
		return true
	}
	if in.List.Title == "" || !walk(in.List.Items, 0) {
		w.WriteHeader(400)
		return
	}
	content := strings.Join(text, "\n")
	raw, _ := json.Marshal(in.List)
	if len(raw) > maxList || utf8.RuneCountInString(content) > 2500 {
		w.WriteHeader(413)
		return
	}
	ctx := r.Context()
	// Serialize preparation per account, including the bounded moderation call:
	// a second picker can reuse the first result without consuming another check.
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		w.WriteHeader(503)
		return
	}
	defer tx.Rollback()
	var size int
	var id string
	err = tx.QueryRowContext(ctx, "SELECT 1 FROM cloud_lists WHERE owner_id=$1 AND epoch=$2 FOR UPDATE", user, in.Epoch).Scan(&size)
	if err == sql.ErrNoRows {
		w.WriteHeader(410)
		return
	}
	if err != nil || tx.QueryRowContext(ctx, `SELECT coalesce(sum(octet_length(snapshot::text)),0),
     coalesce(min(id) FILTER (WHERE snapshot::text=$2 AND expires_at>now()+interval '719 hours 55 minutes'),'')
     FROM cloud_shares WHERE owner_id=$1 AND expires_at>now()`, user, string(raw)).Scan(&size, &id) != nil {
		w.WriteHeader(503)
		return
	}
	if id == "" {
		if size+len(raw) > maxTotal {
			w.WriteHeader(507)
			return
		}
		if !s.check(ctx, in.Code, content) {
			w.WriteHeader(422)
			return
		}
		id = rand.Text()
		if _, err = tx.ExecContext(ctx, "INSERT INTO cloud_shares(id,owner_id,snapshot) VALUES ($1,$2,$3)", id, user, string(raw)); err != nil || tx.Commit() != nil {
			w.WriteHeader(503)
			return
		}
	}
	json.NewEncoder(w).Encode(map[string]string{"id": id, "name": in.List.Name})
}
func (s service) open(w http.ResponseWriter, r *http.Request) {
	var raw []byte
	id := r.PathValue("id")
	if len(id) != 26 || strings.Trim(id, "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567") != "" {
		w.WriteHeader(404)
		return
	}
	err := s.db.QueryRowContext(r.Context(), "SELECT snapshot FROM cloud_shares WHERE id=$1 AND expires_at>now()", id).Scan(&raw)
	if err == sql.ErrNoRows {
		w.WriteHeader(404)
		return
	}
	if err != nil {
		w.WriteHeader(503)
		return
	}
	w.Write(raw)
}

// WeChat requires the sender's recent OpenID for msgSecCheck v2. Obtain it
// with a separate one-use code. Neither it nor the app token enters storage.
func checkText(ctx context.Context, code, text string) bool {
	app := os.Getenv("QINGDAN_WX_APPID")
	secret := os.Getenv("QINGDAN_WX_SECRET")
	if app == "" || secret == "" || code == "" {
		return false
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	type reply struct {
		Errcode     int
		OpenID      string
		AccessToken string `json:"access_token"`
		Result      struct{ Suggest string }
	}
	client := http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	call := func(path string, body any) reply {
		b, _ := json.Marshal(body)
		method := "POST"
		if body == nil {
			method = "GET"
			b = nil
		}
		req, err := http.NewRequestWithContext(ctx, method, "https://api.weixin.qq.com/"+path, bytes.NewReader(b))
		if err != nil {
			return reply{}
		}
		req.Header.Set("Content-Type", "application/json")
		res, err := client.Do(req)
		if err != nil {
			return reply{}
		}
		defer res.Body.Close()
		var out reply
		if res.StatusCode != 200 || json.NewDecoder(io.LimitReader(res.Body, 16384)).Decode(&out) != nil || out.Errcode != 0 {
			return reply{}
		}
		return out
	}
	openid := call("sns/jscode2session?"+url.Values{"appid": {app}, "secret": {secret}, "js_code": {code}, "grant_type": {"authorization_code"}}.Encode(), nil).OpenID
	if openid == "" {
		return false
	}
	token := call("cgi-bin/stable_token", map[string]string{"grant_type": "client_credential", "appid": app, "secret": secret}).AccessToken
	if token == "" {
		return false
	}
	return call("wxa/msg_sec_check?access_token="+url.QueryEscape(token), map[string]any{"content": text, "version": 2, "scene": 4, "openid": openid}).Result.Suggest == "pass"
}
