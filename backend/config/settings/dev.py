"""Native local development settings (ADR-0010)."""

from .base import *

DEBUG = env.bool("DJANGO_DEBUG", default=True)
ALLOWED_HOSTS = env.list("DJANGO_ALLOWED_HOSTS", default=["localhost", ".localhost", "127.0.0.1"])

# Files on the local disk; S3-compatible storage outside development (ADR-0009).
MEDIA_ROOT = BASE_DIR / "media"
MEDIA_URL = "/media/"

# E-mails are printed in the server console, unless EMAIL_URL is set (e.g. Brevo SMTP, to try
# real delivery from a workstation): then they really go out, as in production, and their links
# are also logged by the worker, so a flow is never blocked by an e-mail that does not arrive.
if env("EMAIL_URL", default=""):
    _email = env.email_url("EMAIL_URL")
    vars().update(_email)
    EMAIL_INNER_BACKEND = _email["EMAIL_BACKEND"]
    EMAIL_BACKEND = "common.mail.LinkLoggingBackend"
    # Optional second provider, as in production (common.mail.FailoverBackend).
    if env("EMAIL_FALLBACK_URL", default=""):
        EMAIL_FALLBACKS = [env.email_url("EMAIL_FALLBACK_URL")]
        EMAIL_PRIMARY_BACKEND = EMAIL_INNER_BACKEND
        EMAIL_INNER_BACKEND = "common.mail.FailoverBackend"
else:
    EMAIL_BACKEND = "django.core.mail.backends.console.EmailBackend"

# Garnet (local Redis protocol server, ADR-0010) never answers the EVALSHA of Celery's remote
# control channel: the worker would hang at start-up. Real Redis (CI, Docker) keeps it.
CELERY_WORKER_ENABLE_REMOTE_CONTROL = env.bool("CELERY_REMOTE_CONTROL", default=False)
