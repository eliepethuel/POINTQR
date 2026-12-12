from django.db import migrations

#: The append-only tables also let the deletion of a whole company through, and only its own
#: rows: ``app.company_purge`` holds the id of the company being deleted (transaction-local).
CHECKIN_GUARD = """
CREATE OR REPLACE FUNCTION pointqr_checkin_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND OLD.company_id IS NOT NULL
     AND OLD.company_id::text = coalesce(current_setting('app.company_purge', true), '') THEN
    RETURN OLD;
  END IF;
  -- Only the retention job (ENF-04) may touch check-ins, and only to remove raw GPS
  -- or delete rows past the retention period. Everything else is refused (RG-12).
  IF coalesce(current_setting('app.retention_purge', true), '') = 'on' THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    IF NEW.latitude IS NULL AND NEW.longitude IS NULL
       AND ROW(NEW.id, NEW.agent_id, NEW.effective_ts, NEW.server_ts, NEW.direction, NEW.result,
               NEW.refusal_code, NEW.corrects_id)
           IS NOT DISTINCT FROM
           ROW(OLD.id, OLD.agent_id, OLD.effective_ts, OLD.server_ts, OLD.direction, OLD.result,
               OLD.refusal_code, OLD.corrects_id) THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'table % is append-only (% refused)', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'insufficient_privilege';
END
$$;

CREATE OR REPLACE FUNCTION pointqr_audit_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND OLD.company_id IS NOT NULL
     AND OLD.company_id::text = coalesce(current_setting('app.company_purge', true), '') THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'table % is append-only (% refused)', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'insufficient_privilege';
END
$$;
DROP TRIGGER IF EXISTS pq_append_only ON audit_auditlog;
CREATE TRIGGER pq_append_only BEFORE UPDATE OR DELETE ON audit_auditlog
  FOR EACH ROW EXECUTE FUNCTION pointqr_audit_guard();
"""

REVERSE = """
CREATE OR REPLACE FUNCTION pointqr_checkin_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF coalesce(current_setting('app.retention_purge', true), '') = 'on' THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    IF NEW.latitude IS NULL AND NEW.longitude IS NULL
       AND ROW(NEW.id, NEW.agent_id, NEW.effective_ts, NEW.server_ts, NEW.direction, NEW.result,
               NEW.refusal_code, NEW.corrects_id)
           IS NOT DISTINCT FROM
           ROW(OLD.id, OLD.agent_id, OLD.effective_ts, OLD.server_ts, OLD.direction, OLD.result,
               OLD.refusal_code, OLD.corrects_id) THEN
      RETURN NEW;
    END IF;
  END IF;
  RAISE EXCEPTION 'table % is append-only (% refused)', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'insufficient_privilege';
END
$$;
DROP TRIGGER IF EXISTS pq_append_only ON audit_auditlog;
CREATE TRIGGER pq_append_only BEFORE UPDATE OR DELETE ON audit_auditlog
  FOR EACH ROW EXECUTE FUNCTION pointqr_forbid_change();
DROP FUNCTION IF EXISTS pointqr_audit_guard();
"""


class Migration(migrations.Migration):
    """Deleting a company from the PointQR console (append-only rows of that company only)."""

    dependencies = [
        ("tenancy", "0009_alter_company_status"),
        ("attendance", "0010_alter_checkin_refusal_code"),
        ("audit", "0002_rls"),
    ]

    operations = [migrations.RunSQL(CHECKIN_GUARD, REVERSE)]
