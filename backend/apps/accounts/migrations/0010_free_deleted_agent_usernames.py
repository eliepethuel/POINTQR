"""Accounts of agents deleted before 1.9.10 kept their username (the e-mail): the person could
not join again with the invitation link. They get the same mark as now (« ~supprime-… »)."""

from django.db import migrations

SQL = """
SELECT set_config('app.platform_admin', 'on', true);
UPDATE accounts_user AS u
   SET username = u.username || '~supprime-' || substr(replace(u.id::text, '-', ''), 1, 8),
       login = c.slug || '/' || lower(u.username)
               || '~supprime-' || substr(replace(u.id::text, '-', ''), 1, 8),
       email = ''
  FROM tenancy_company AS c
 WHERE c.id = u.company_id
   AND NOT u.is_active
   AND u.agent_id IS NULL
   AND u.roles = ARRAY['agent']::varchar(32)[]
   AND position('~supprime-' IN u.username) = 0;
"""


class Migration(migrations.Migration):
    dependencies = [("accounts", "0009_existing_team_accounts"), ("tenancy", "0013_pricing_rule")]

    operations = [migrations.RunSQL(SQL, migrations.RunSQL.noop)]
