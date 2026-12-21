-- +goose Up
CREATE TABLE users (
 owner_id uuid PRIMARY KEY, keycloak_sub uuid UNIQUE NOT NULL,
 display_name text NOT NULL DEFAULT '', email text NOT NULL DEFAULT ''
);
CREATE TABLE access_tokens (
 owner_id uuid NOT NULL REFERENCES users, id uuid NOT NULL, digest bytea NOT NULL,
 expires_at timestamptz NOT NULL, revoked_at timestamptz, PRIMARY KEY(owner_id,id)
);
CREATE TABLE locations (
 owner_id uuid NOT NULL REFERENCES users, id uuid NOT NULL, parent_id uuid,
 name text NOT NULL CHECK(trim(name)<>'' AND name NOT LIKE '%/%'), sort int NOT NULL DEFAULT 0,
 address text CHECK(parent_id IS NULL OR address IS NULL), archived boolean NOT NULL DEFAULT false,
 version int NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz,
 PRIMARY KEY(owner_id,id), FOREIGN KEY(owner_id,parent_id) REFERENCES locations
);
CREATE UNIQUE INDEX location_path ON locations(owner_id,parent_id,name) NULLS NOT DISTINCT WHERE deleted_at IS NULL;
CREATE TABLE items (
 owner_id uuid NOT NULL REFERENCES users, id uuid NOT NULL, name text NOT NULL CHECK(trim(name)<>''),
 category text, brand text, model text, serial_no text, quantity int NOT NULL DEFAULT 1 CHECK(quantity>0), unit text,
 purchase_price_cents bigint CHECK(purchase_price_cents>=0), currency char(3) NOT NULL DEFAULT 'CNY' CHECK(currency ~ '^[A-Z]{3}$'),
 purchase_date date, purchase_channel text, warranty_until date, location_id uuid,
 status text NOT NULL DEFAULT 'in_use' CHECK(status IN ('in_use','stored','lent','sold','discarded','donated','lost')),
 condition text CHECK(condition IN ('new','good','worn','broken')), fragile boolean NOT NULL DEFAULT false, valuable boolean NOT NULL DEFAULT false,
 size_hint text CHECK(size_hint IN ('s','m','l','xl')), tags text[] NOT NULL DEFAULT '{}', notes text,
 version int NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz,
 PRIMARY KEY(owner_id,id), FOREIGN KEY(owner_id,location_id) REFERENCES locations
);
CREATE TABLE scenes (
 owner_id uuid NOT NULL REFERENCES users, id uuid NOT NULL, title text NOT NULL CHECK(trim(title)<>''), description text,
 type text NOT NULL, phase text NOT NULL, from_location_id uuid, to_location_id uuid, planned_date date, source_filter jsonb,
 pinned boolean NOT NULL DEFAULT false, archived boolean NOT NULL DEFAULT false, category_id text, category_name text,
 version int NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz, finished_at timestamptz, finalized_at timestamptz,
 CHECK((type='general' AND phase IN ('active','done')) OR (type='travel' AND phase IN ('packing','returning','done')) OR (type='move' AND phase IN ('sorting','packing','unpacking','done'))),
 PRIMARY KEY(owner_id,id), FOREIGN KEY(owner_id,from_location_id) REFERENCES locations, FOREIGN KEY(owner_id,to_location_id) REFERENCES locations
);
CREATE TABLE boxes (
 owner_id uuid NOT NULL, id uuid NOT NULL, scene_id uuid NOT NULL, code text NOT NULL CHECK(trim(code)<>''), label text, target_room text,
 fragile boolean NOT NULL DEFAULT false, sealed_at timestamptz, notes text,
 version int NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz,
 PRIMARY KEY(owner_id,id), UNIQUE(owner_id,scene_id,id), FOREIGN KEY(owner_id,scene_id) REFERENCES scenes
);
CREATE UNIQUE INDEX box_code ON boxes(owner_id,scene_id,code) WHERE deleted_at IS NULL;
CREATE TABLE scene_items (
 owner_id uuid NOT NULL, id uuid NOT NULL, scene_id uuid NOT NULL, item_id uuid, parent_id uuid, sort int NOT NULL DEFAULT 0,
 snapshot jsonb, title text NOT NULL CHECK(trim(title)<>''), quantity int NOT NULL DEFAULT 1 CHECK(quantity>0),
 decision text NOT NULL DEFAULT 'undecided' CHECK(decision IN ('undecided','keep','sell','discard','donate','give_away')),
 decision_note text, expected_price_cents bigint CHECK(expected_price_cents>=0), disposed_at timestamptz,
 pack_status text NOT NULL DEFAULT 'pending' CHECK(pack_status IN ('pending','packed','skipped')), box_id uuid, packed_at timestamptz,
 unpack_status text NOT NULL DEFAULT 'pending' CHECK(unpack_status IN ('pending','ok','damaged','missing','found_later')), unpack_note text, unpacked_at timestamptz,
 checked boolean NOT NULL DEFAULT false, collapsed boolean NOT NULL DEFAULT false, indeterminate boolean NOT NULL DEFAULT false,
 version int NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz, updated_via text NOT NULL,
 PRIMARY KEY(owner_id,id), UNIQUE(owner_id,scene_id,id), FOREIGN KEY(owner_id,scene_id) REFERENCES scenes,
 FOREIGN KEY(owner_id,item_id) REFERENCES items, FOREIGN KEY(owner_id,scene_id,parent_id) REFERENCES scene_items(owner_id,scene_id,id),
 FOREIGN KEY(owner_id,scene_id,box_id) REFERENCES boxes(owner_id,scene_id,id)
);
CREATE UNIQUE INDEX copied_once ON scene_items(owner_id,scene_id,item_id) WHERE deleted_at IS NULL;
CREATE TABLE events (
 seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users, operation uuid NOT NULL,
 entity text NOT NULL, entity_id uuid NOT NULL, action text NOT NULL, before_row jsonb, after_row jsonb NOT NULL,
 via text NOT NULL, actor_client uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), undone_by uuid
);
CREATE INDEX event_feed ON events(owner_id,seq);
CREATE TABLE requests (
 owner_id uuid NOT NULL REFERENCES users, key text NOT NULL, fingerprint text NOT NULL, result jsonb NOT NULL, PRIMARY KEY(owner_id,key)
);
-- +goose StatementBegin
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['users','access_tokens','locations','items','scenes','boxes','scene_items','events','requests'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY tenant ON %I USING (owner_id = nullif(current_setting(''app.owner_id'',true),'''')::uuid)',t);
  IF t IN ('users','access_tokens') THEN
   EXECUTE format('GRANT SELECT ON %I TO qingdan_app',t);
  ELSE
   EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO qingdan_app',t);
  END IF;
 END LOOP;
END $$;
-- +goose StatementEnd
REVOKE UPDATE ON events FROM qingdan_app;
GRANT UPDATE(undone_by) ON events TO qingdan_app;
-- +goose Down
DROP TABLE requests, events, scene_items, boxes, scenes, items, locations, access_tokens, users;
