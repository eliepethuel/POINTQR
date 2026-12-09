"""Four company roles (ADR-0016): main administrator, secondary administrator, agent (+ kiosk)."""

import django.contrib.postgres.fields
from django.db import migrations, models

MAPPING = """
UPDATE accounts_user SET roles = (
  SELECT coalesce(array_agg(DISTINCT r ORDER BY r), '{}')
  FROM unnest(
    array_replace(array_replace(roles, 'company_admin', 'admin'), 'hr', 'admin')
    || CASE
         WHEN roles && ARRAY['manager', 'auditor']::varchar[] AND agent_id IS NULL
         THEN ARRAY['admin']::varchar[] ELSE ARRAY[]::varchar[] END
    || CASE
         WHEN roles && ARRAY['manager', 'auditor']::varchar[] AND agent_id IS NOT NULL
         THEN ARRAY['agent']::varchar[] ELSE ARRAY[]::varchar[] END
  ) AS r
  WHERE r NOT IN ('manager', 'auditor')
)
WHERE company_id = %(company)s
"""

OWNER = """
UPDATE accounts_user SET roles = array_append(array_remove(roles, 'admin'), 'owner')
WHERE id = (
  SELECT id FROM accounts_user
  WHERE company_id = %(company)s AND is_active
  ORDER BY ('admin' = ANY(roles)) DESC, created_at
  LIMIT 1
)
"""


def forwards(apps, schema_editor):
    """Company by company, inside its row level security scope (FORCE RLS applies here too)."""
    with schema_editor.connection.cursor() as cursor:
        cursor.execute("SELECT id FROM tenancy_company")
        for (company,) in cursor.fetchall():
            cursor.execute("SELECT set_config('app.current_tenant', %s, true)", [str(company)])
            cursor.execute(MAPPING, {"company": company})
            cursor.execute(OWNER, {"company": company})
        cursor.execute("SELECT set_config('app.current_tenant', '', true)")


class Migration(migrations.Migration):
    dependencies = [
        ("accounts", "0004_activation_invite"),
        ("organization", "0003_rls"),
        ("tenancy", "0002_remove_approval_levels"),
    ]

    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
