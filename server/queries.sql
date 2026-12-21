-- name: Authenticate :one
SELECT u.*, a.channel, a.privilege FROM users u JOIN access_tokens a USING(owner_id)
WHERE a.owner_id=$1 AND a.id=$2 AND a.digest=$3 AND revoked_at IS NULL AND expires_at>now();

-- name: Token :exec
INSERT INTO access_tokens(owner_id,id,digest,expires_at,channel,privilege) VALUES($1,$2,$3,$4,$5,$6);

-- name: Revoke :execrows
UPDATE access_tokens SET revoked_at=now() WHERE owner_id=$1 AND id=$2;

-- name: SaveRequest :exec
INSERT INTO requests(owner_id,key,fingerprint,result) VALUES($1,$2,$3,$4);

-- name: GetRequest :one
SELECT * FROM requests WHERE owner_id=$1 AND key=$2;

-- name: Audit :exec
INSERT INTO events(owner_id,operation,entity,entity_id,action,before_row,after_row,via,actor_client) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9);

-- name: Changes :many
SELECT seq,entity,after_row,action FROM events WHERE owner_id=$1 AND seq>$2 ORDER BY seq LIMIT $3;
