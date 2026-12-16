"""Accounts of agents deleted before 1.9.10 kept their username (the e-mail): the person could
not join again with the invitation link. They get the same mark as now (« ~supprime-… »).

Row level security only lets a company's rows be updated inside that company, even for the
platform: the update runs once per company, with ``app.current_tenant`` set to it. (The first
version updated nothing for that reason; the one account concerned was fixed by hand.)
"""

from django.db import migrations

SQL = """
DO $$
DECLARE company record;
BEGIN
  PERFORM set_config('app.platform_admin', 'on', true);
  FOR company IN SELECT id, slug FROM tenancy_company LOOP
    PERFORM set_config('app.current_tenant', company.id::text, true);
    UPDATE accounts_user AS u
       SET username = u.username || '~supprime-' || substr(replace(u.id::text, '-', ''), 1, 8),
           login = company.slug || '/' || lower(u.username)
                   || '~supprime-' || substr(replace(u.id::text, '-', ''), 1, 8),
           email = ''
     WHERE u.company_id = company.id
       AND NOT u.is_active
       AND u.agent_id IS NULL
       AND u.roles = ARRAY['agent']::varchar(32)[]
       AND position('~supprime-' IN u.username) = 0;
  END LOOP;
  PERFORM set_config('app.current_tenant', '', true);
END $$;
"""


class Migration(migrations.Migration):
    dependencies = [("accounts", "0009_existing_team_accounts"), ("tenancy", "0013_pricing_rule")]

    operations = [migrations.RunSQL(SQL, migrations.RunSQL.noop)]
