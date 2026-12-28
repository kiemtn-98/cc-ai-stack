-- Tells every copy of the API which list changed. PostgreSQL delivers it only when the transaction commits, and
-- whatever wrote the rows. The message names the list and holds no data: clients read it again through the API.
CREATE FUNCTION notify_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('app_events', TG_ARGV[0]);
  RETURN NULL;
END;
$$;

-- For another list: the same trigger on its table, with its own name.
CREATE TRIGGER "Item_notify" AFTER INSERT OR UPDATE OR DELETE ON "Item"
  FOR EACH STATEMENT EXECUTE FUNCTION notify_change('items');
