package main

import (
	"context"
	"database/sql"
	_ "embed"
	"fmt"

	"github.com/google/uuid"
)

//go:embed verify_restore.sql
var restoreChecks string

// Only on the disposable drill database. Connect with the actual credentials,
// not SET ROLE on the administrator connection.
func (admin server) verifyRestore() {
	app, issuer := connect("app"), connect("issuer")
	defer app.pool.Close()
	defer issuer.pool.Close()
	for _, s := range []server{app, issuer} {
		_, err := s.pool.Exec(restoreChecks)
		must(err)
	}
	a, b := uuid.New(), uuid.New()
	issuer.probeIsolation(a, b, true)
	// Separate sessions cannot see uncommitted parent rows. Only these two
	// FK fixtures live outside the rolled-back probes; remove before counting.
	_, err := admin.pool.Exec(`INSERT INTO users(owner_id,keycloak_sub) VALUES($1,$1),($2,$2)`, a, b)
	must(err)
	defer func() {
		_, err := admin.pool.Exec(`DELETE FROM users WHERE owner_id IN ($1,$2)`, a, b)
		must(err)
	}()
	app.probeIsolation(a, b, false)
}

func (s server) probeIsolation(a, b uuid.UUID, issuer bool) {
	tx := s.begin(context.Background(), a)
	defer tx.Rollback()
	table, update := "items", "name='verified'"
	if issuer {
		table, update = "access_tokens", "revoked_at=now()"
	}
	for _, owner := range []uuid.UUID{a, b} {
		setProbeOwner(tx, owner)
		if issuer {
			_, err := tx.Exec(`INSERT INTO users(owner_id,keycloak_sub) VALUES($1,$1)`, owner)
			must(err)
			_, err = tx.Exec(`INSERT INTO access_tokens(owner_id,id,digest,expires_at,channel,privilege)
                VALUES($1,gen_random_uuid(),'probe',now(),'rest','read')`, owner)
			must(err)
		} else {
			_, err := tx.Exec(`INSERT INTO items(owner_id,id,name) VALUES($1,gen_random_uuid(),'probe')`, owner)
			must(err)
		}
	}
	for _, owner := range []uuid.UUID{a, b} {
		setProbeOwner(tx, owner)
		for _, target := range []uuid.UUID{a, b} {
			want := int64(0)
			if target == owner {
				want = 1
			}
			var n int64
			must(tx.QueryRow(`SELECT count(*) FROM `+table+` WHERE owner_id=$1`, target).Scan(&n))
			res, err := tx.Exec(`UPDATE `+table+` SET `+update+` WHERE owner_id=$1`, target)
			must(err)
			changed, err := res.RowsAffected()
			must(err)
			if changed != want || n != want {
				panic(fmt.Sprintf("%s isolation probe failed: read %d, wrote %d, expected %d", table, n, changed, want))
			}
		}
	}
	must(tx.Rollback())
}

func setProbeOwner(tx *sql.Tx, owner uuid.UUID) {
	_, err := tx.Exec(`SELECT set_config('app.owner_id',$1,true)`, owner.String())
	must(err)
}
