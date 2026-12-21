"""Test settings: fast hashing, in-memory channel layer, eager Celery."""

import os

os.environ.setdefault("DJANGO_SECRET_KEY", "test-only-secret-key-not-for-production")
os.environ.setdefault("DATABASE_URL", "postgres://pointqr:pointqr@localhost:5432/pointqr")

from .base import *

DEBUG = False
API_DOCS_ENABLED = True  # the published schema is tested, with or without a developer's .env
ALLOWED_HOSTS = ["testserver", "localhost", ".localhost"]
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]  # fast hashing, tests only
CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
CHANNEL_LAYERS = {"default": {"BACKEND": "channels.layers.InMemoryChannelLayer"}}
CELERY_TASK_ALWAYS_EAGER = True
CELERY_TASK_EAGER_PROPAGATES = True

# Second-factor throttling waits between attempts; tests assert codes, not timing.
OTP_TOTP_THROTTLE_FACTOR = 0
# Async tests (WebSocket) run queries in worker threads: never keep their connections open.
DATABASES["default"]["CONN_MAX_AGE"] = 0
# The test runner creates/destroys its database: plain connections, no pool.
DATABASES["default"].get("OPTIONS", {}).pop("pool", None)
import tempfile  # noqa: E402
from pathlib import Path  # noqa: E402

MEDIA_ROOT = Path(tempfile.mkdtemp(prefix="pointqr-test-media-"))
EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"

# A developer's own .env (real payment keys, real mailbox) never leaks into the tests: each test
# that needs a provider or a team mailbox sets it explicitly.
PAYMENT_PROVIDER = ""
JEKO_API_KEY = JEKO_API_KEY_ID = JEKO_STORE_ID = JEKO_WEBHOOK_SECRET = ""
FEEXPAY_API_KEY = FEEXPAY_SHOP_ID = FEEXPAY_WEBHOOK_SECRET = ""
SUPPORT_EMAIL = ""
