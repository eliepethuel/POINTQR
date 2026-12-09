"""Accounts of the PointQR team created before the editor roles are super-administrators."""

from django.db import migrations

SQL = """
SELECT set_config('app.platform_admin', 'on', true);
UPDATE accounts_user SET platform_role = 'superadmin'
 WHERE is_superadmin AND company_id IS NULL AND platform_role = '';
"""


class Migration(migrations.Migration):
    dependencies = [("accounts", "0008_user_platform_role")]

    operations = [migrations.RunSQL(SQL, migrations.RunSQL.noop)]
