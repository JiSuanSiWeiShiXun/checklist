-- +goose Up
-- A soft-deleted box still owns its number. Do not silently resolve earlier
-- duplicates: a conflicting trial database must be reviewed before migration.
DROP INDEX box_code;
CREATE UNIQUE INDEX box_code ON boxes(owner_id, scene_id, code);

-- +goose StatementBegin
CREATE FUNCTION keep_box_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.owner_id, NEW.scene_id, NEW.id, NEW.code) IS DISTINCT FROM
     (OLD.owner_id, OLD.scene_id, OLD.id, OLD.code) THEN
    RAISE EXCEPTION 'immutable box identity' USING ERRCODE = '23514', CONSTRAINT = 'immutable_box_code';
  END IF;
  RETURN NEW;
END;
$$;
-- +goose StatementEnd
CREATE TRIGGER fixed_box_identity BEFORE UPDATE ON boxes
FOR EACH ROW EXECUTE FUNCTION keep_box_identity();

-- +goose Down
DROP TRIGGER fixed_box_identity ON boxes;
DROP FUNCTION keep_box_identity();
DROP INDEX box_code;
CREATE UNIQUE INDEX box_code ON boxes(owner_id, scene_id, code) WHERE deleted_at IS NULL;
