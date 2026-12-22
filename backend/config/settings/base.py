"""Settings shared by every environment. Values come from the environment (.env)."""

from datetime import timedelta
from pathlib import Path
from typing import Any

import environ

BASE_DIR = Path(__file__).resolve().parent.parent.parent

env = environ.Env()
environ.Env.read_env(BASE_DIR.parent / ".env", overwrite=False)

SECRET_KEY = env("DJANGO_SECRET_KEY")
DEBUG = env.bool("DJANGO_DEBUG", default=False)
ALLOWED_HOSTS: list[str] = env.list("DJANGO_ALLOWED_HOSTS", default=[])
APP_VERSION = env("APP_VERSION", default="1.0.0")

INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    # Third party
    "rest_framework",
    "drf_spectacular",
    "corsheaders",
    "channels",
    "django_celery_beat",
    "rest_framework_simplejwt.token_blacklist",
    "django_otp",
    "django_otp.plugins.otp_totp",
    "axes",
    # PointQR
    "common",
    "apps.system",
    "apps.tenancy",
    "apps.accounts",
    "apps.audit",
    "apps.organization",
    "apps.schedules",
    "apps.kiosks",
    "apps.attendance",
    "apps.requests_app",
    "apps.notifications",
    "apps.reports",
    "apps.billing",
    "apps.control",
]

AUTH_USER_MODEL = "accounts.User"
AUTHENTICATION_BACKENDS = [
    "axes.backends.AxesStandaloneBackend",
    "django.contrib.auth.backends.ModelBackend",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    # Request rate, errors and response time for the Control Center (cache counters).
    "apps.control.metrics.MetricsMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    # Opens the request transaction and sets app.current_tenant (ADR-0004, ADR-0011).
    "apps.tenancy.middleware.TenantMiddleware",
    # Traceability: every change made through the API is in the audit trail.
    "apps.audit.middleware.ActivityMiddleware",
    "apps.control.maintenance.MaintenanceMiddleware",
    "apps.tenancy.guard.SupportAccessMiddleware",
    "apps.tenancy.guard.SubscriptionGuardMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
    "axes.middleware.AxesMiddleware",
]

# --- Multi-tenancy ------------------------------------------------------------------------------
TENANT_BASE_DOMAINS: list[str] = env.list(
    "TENANT_BASE_DOMAINS", default=["pointqr.ci", "localhost"]
)
FIELD_ENCRYPTION_KEY = env("FIELD_ENCRYPTION_KEY", default="")

# --- Authentication (ENF-09 to ENF-11) ----------------------------------------------------------
SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=15),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=7),
    "ROTATE_REFRESH_TOKENS": True,
    "BLACKLIST_AFTER_ROTATION": True,
    "UPDATE_LAST_LOGIN": False,
    "USER_ID_FIELD": "id",
    "USER_ID_CLAIM": "user_id",
    "AUTH_HEADER_TYPES": ("Bearer",),
}
REFRESH_COOKIE_SECURE = env.bool("REFRESH_COOKIE_SECURE", default=not DEBUG)
AXES_FAILURE_LIMIT = 5
AXES_COOLOFF_TIME = timedelta(minutes=15)
# Trying again while locked does not start the 15 minutes over: the announced time is the real one.
AXES_RESET_COOL_OFF_ON_FAILURE_DURING_LOCKOUT = False
# An account is locked for the address that fails, not for its owner elsewhere. Locking by IP alone
# would lock a whole office behind one NAT address; IPs are rate-limited by DRF.
AXES_LOCKOUT_PARAMETERS = [["username", "ip_address"]]
AXES_CLIENT_IP_CALLABLE = "common.request.client_ip"
#: Failures on one account from all addresses together (same delay): guessing from many addresses.
ACCOUNT_FAILURE_LIMIT = 50
# W001: names of generated enums only; the schema itself is validated in CI.
SILENCED_SYSTEM_CHECKS = ["axes.W006", "drf_spectacular.W001"]
AXES_RESET_ON_SUCCESS = True
AXES_USERNAME_FORM_FIELD = "username"
AXES_VERBOSE = False
AXES_LOCKOUT_CALLABLE = "apps.accounts.lockout.lockout_response"
OTP_TOTP_ISSUER = "PointQR"

ROOT_URLCONF = "config.urls"
ASGI_APPLICATION = "config.asgi.application"
WSGI_APPLICATION = "config.wsgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

# --- Database -----------------------------------------------------------------------------------
DATABASES = {"default": env.db("DATABASE_URL")}
# Transactions are opened by TenantMiddleware (ADR-0011), not ATOMIC_REQUESTS.
# Under ASGI, persistent per-thread connections pile up until Postgres refuses clients (seen in
# the R10 load test): a psycopg pool is used instead. Tenant settings are transaction-local
# (set_config(..., true)), so a pooled connection never leaks one company's scope (ADR-0012).
DATABASES["default"]["CONN_MAX_AGE"] = 0
if env.bool("DB_POOL", default=True):
    DATABASES["default"].setdefault("OPTIONS", {})["pool"] = {
        "min_size": env.int("DB_POOL_MIN", default=2),
        "max_size": env.int("DB_POOL_MAX", default=10),
        "timeout": env.int("DB_POOL_TIMEOUT", default=10),
    }
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# --- Passwords (ENF-09) -------------------------------------------------------------------------
PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.Argon2PasswordHasher",
    "django.contrib.auth.hashers.PBKDF2PasswordHasher",
]
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {
        "NAME": "django.contrib.auth.password_validation.MinimumLengthValidator",
        "OPTIONS": {"min_length": 10},
    },
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

# --- I18N / time (RG-01: server time, company timezone applied in services) --------------------
LANGUAGE_CODE = "fr"
LANGUAGES = [("fr", "Français"), ("en", "English")]
TIME_ZONE = "Africa/Abidjan"
USE_I18N = True
USE_TZ = True

MEDIA_ROOT = BASE_DIR / "media"
#: Where the daily database dumps are (mounted read-only in production) — Control Center.
BACKUP_DIR = env("BACKUP_MOUNT", default="/backups")
MEDIA_URL = "/media/"
FILE_UPLOAD_MAX_MEMORY_SIZE = 5 * 1024 * 1024

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

# --- REST framework -----------------------------------------------------------------------------
REST_FRAMEWORK = {
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_AUTHENTICATION_CLASSES": ["apps.accounts.authentication.PointQRJWTAuthentication"],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PARSER_CLASSES": ["rest_framework.parsers.JSONParser"],
    "TEST_REQUEST_DEFAULT_FORMAT": "json",
    "EXCEPTION_HANDLER": "common.exceptions.problem_exception_handler",
    "DEFAULT_FILTER_BACKENDS": [
        "rest_framework.filters.SearchFilter",
        "rest_framework.filters.OrderingFilter",
    ],
    "DEFAULT_PAGINATION_CLASS": "common.pagination.StandardPagination",
    "PAGE_SIZE": 50,
    "DEFAULT_THROTTLE_RATES": {
        "anon": "60/min",
        "auth": "20/min",
        "signup": env("SIGNUP_RATE", default="5/hour"),
        # A whole team joins from one office address, two calls each (8-character codes).
        "join": env("JOIN_RATE", default="600/hour"),
        "recovery": env("RECOVERY_RATE", default="10/hour"),
        "support": env("SUPPORT_RATE", default="10/hour"),
        "contact": env("CONTACT_RATE", default="5/hour"),
        "refresh": "60/min",
        "checkin_device": "12/min",
        "checkin_ip": env("CHECKIN_IP_RATE", default="600/min"),
        "kiosk": "1200/min",
    },
}

#: /api/docs/ and /api/schema/: on in development, off in production unless asked for.
API_DOCS_ENABLED = env.bool("API_DOCS_ENABLED", default=DEBUG)

SPECTACULAR_SETTINGS = {
    "TITLE": "PointQR API",
    "DESCRIPTION": "API de pointage par QR code dynamique — « Le pointage qui ne ment pas. »",
    "VERSION": APP_VERSION,
    "SERVE_INCLUDE_SCHEMA": False,
    "SCHEMA_PATH_PREFIX": r"/api/v[0-9]+",
    "COMPONENT_SPLIT_REQUEST": True,
    "ENUM_NAME_OVERRIDES": {
        "HealthStatusEnum": ["ok", "degraded"],
        "CompanyStatusEnum": "apps.tenancy.models.Company.Status",
        "SubscriptionStatusEnum": "apps.tenancy.models.Subscription.Status",
        "AgentStatusEnum": "apps.organization.models.Agent.Status",
        "DeviceRequestStatusEnum": "apps.organization.models.DeviceChangeRequest.Status",
        "RoleEnum": "apps.accounts.models.Role",
        "DirectionEnum": "apps.attendance.models.Direction",
        "RequestKindEnum": "apps.requests_app.models.Request.Kind",
        "RequestCategoryEnum": "apps.requests_app.models.Request.Category",
        "ReportKindEnum": "apps.reports.models.ReportJob.Kind",
        "NotificationKindEnum": "apps.notifications.models.Notification.Kind",
        "PaymentKindEnum": "apps.billing.models.Payment.Kind",
        "AddOnKindEnum": "apps.billing.models.AddOn.Kind",
        "PaymentMethodEnum": "apps.billing.models.Payment.Method",
        "PaymentStatusEnum": "apps.billing.models.Payment.Status",
    },
}

# --- CORS: frontend origin only -----------------------------------------------------------------
CORS_ALLOWED_ORIGINS: list[str] = env.list("CORS_ALLOWED_ORIGINS", default=[])
CORS_ALLOWED_ORIGIN_REGEXES: list[str] = env.list("CORS_ALLOWED_ORIGIN_REGEXES", default=[])
CORS_ALLOW_CREDENTIALS = True
CSRF_TRUSTED_ORIGINS: list[str] = env.list("CSRF_TRUSTED_ORIGINS", default=[])

# --- Redis, Channels, Celery --------------------------------------------------------------------
REDIS_URL = env("REDIS_URL", default="redis://redis:6379/0")
# Cache (replay protection SET NX, throttling): Redis protocol, database 1.
CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.redis.RedisCache",
        "LOCATION": env("CACHE_URL", default=REDIS_URL.rsplit("/", 1)[0] + "/1"),
        "KEY_PREFIX": "pointqr",
    }
}
CHANNEL_LAYERS = {
    "default": {
        "BACKEND": "channels_redis.pubsub.RedisPubSubChannelLayer",
        "CONFIG": {"hosts": [REDIS_URL]},
    },
}
CELERY_BROKER_URL = env("CELERY_BROKER_URL", default=REDIS_URL)
CELERY_RESULT_BACKEND = env("CELERY_RESULT_BACKEND", default=REDIS_URL)
CELERY_TASK_ACKS_LATE = True
CELERY_TASK_TIME_LIMIT = 300
CELERY_TIMEZONE = TIME_ZONE
CELERY_BEAT_SCHEDULER = "django_celery_beat.schedulers:DatabaseScheduler"


def _beat_schedule() -> dict[str, Any]:
    from celery.schedules import crontab

    return {
        # RG-04: absences become final at the end of the working day.
        "close-day": {"task": "attendance.close_day", "schedule": crontab(hour=23, minute=30)},
        # RG-05: entries without exit become incomplete after midnight.
        "missing-exits": {
            "task": "attendance.missing_exits",
            "schedule": crontab(hour=0, minute=20),
        },
        # RG-15: the same two outcomes for shifts that end the next morning (night teams).
        "close-late-shifts": {
            "task": "attendance.close_late_shifts",
            "schedule": crontab(minute=40),
        },
        # EF-27: alert managers 30 minutes after the expected arrival.
        # EF-38: scheduled reports, checked every hour (day, hour and period set per schedule).
        "reports-due": {"task": "reports.send_due", "schedule": crontab(minute=5)},
        # RG-24, RG-25, RG-29: trial end, grace, read only and 80 % warnings, every morning.
        "subscription-watch": {
            "task": "tenancy.subscription_watch",
            "schedule": crontab(hour=6, minute=0),
        },
        # RG-30: inactive free spaces are warned, then archived 30 days later.
        "archive-inactive": {
            "task": "tenancy.archive_inactive",
            "schedule": crontab(hour=6, minute=30),
        },
        # ENF-04: GPS minimisation and retention, every night.
        "retention-purge": {
            "task": "reports.retention_purge",
            "schedule": crontab(hour=2, minute=0),
        },
        "absence-alerts": {
            "task": "attendance.absence_alerts",
            "schedule": crontab(minute="*/15", hour="5-12"),
        },
        # Morning (before arrival) and evening (end of day) push reminders to scan.
        "scan-reminders": {
            "task": "attendance.scan_reminders",
            "schedule": crontab(minute="*/15"),
        },
        # ADR-0022: pending Mobile Money payments whose webhook is late or lost.
        "check-pending-payments": {
            "task": "billing.check_pending_payments",
            "schedule": crontab(minute="*/5"),
        },
    }


CELERY_BEAT_SCHEDULE = _beat_schedule()
DEFAULT_FROM_EMAIL = env("DEFAULT_FROM_EMAIL", default="PointQR <no-reply@pointqr.ci>")
#: Where the « Aide » and contact forms are delivered (the PointQR team's mailbox).
SUPPORT_EMAIL = env("SUPPORT_EMAIL", default="")
# Public address of the web application, used in the links sent by e-mail (EF-09 invitations).
FRONTEND_URL = env("FRONTEND_URL", default="http://localhost:4200").rstrip("/")

# Web Push (notifications on the phone or the computer, app closed). Generate the pair with
# ``python manage.py vapid_keys``; without it, notifications stay in the app only.
VAPID_PUBLIC_KEY = env("VAPID_PUBLIC_KEY", default="")
VAPID_PRIVATE_KEY = env("VAPID_PRIVATE_KEY", default="")
#: Push services of the browsers (Chrome and derived, Firefox, Safari, Edge): the only addresses
#: notifications are sent to. A leading dot means any host of the domain.
PUSH_SERVICES = env.list(
    "PUSH_SERVICES",
    default=[
        "fcm.googleapis.com",
        "android.googleapis.com",
        "jmt17.google.com",
        ".push.services.mozilla.com",
        ".push.apple.com",
        ".notify.windows.com",
    ],
)
VAPID_SUBJECT = env("VAPID_SUBJECT", default="mailto:support@pointqr.tech")
#: Validity of an agent activation link, in days.
ACTIVATION_DAYS = env.int("ACTIVATION_DAYS", default=7)
# Self sign-up (EF-50, EF-51, ADR-0018).
SIGNUP_ENABLED = env.bool("SIGNUP_ENABLED", default=True)
# Days a new company administrator may sign in before enrolling the second factor (0 = never).
MFA_GRACE_DAYS = env.int("MFA_GRACE_DAYS", default=7)
SIGNUP_CONFIRM_HOURS = env.int("SIGNUP_CONFIRM_HOURS", default=48)
#: Offer tried for free during the 14 days that follow the sign-up (RG-29), then « gratuit ».
SIGNUP_TRIAL_OFFER = env("SIGNUP_TRIAL_OFFER", default="business")
SIGNUP_TRIAL_DAYS = env.int("SIGNUP_TRIAL_DAYS", default=14)
#: Versions of the legal texts shown at sign-up; a new version is recorded on new sign-ups only.
TERMS_VERSION = env("TERMS_VERSION", default="2026-12")
DPA_VERSION = env("DPA_VERSION", default="2026-12")

# Billing (EF-61 to EF-63, RG-31, ADR-0021). Prices are HT; VAT is added on the invoice.
VAT_RATE = env.float("VAT_RATE", default=18.0)  # to be confirmed by the accountant (§11)
EXTRA_SITE_MONTHLY_PRICE = env.int("EXTRA_SITE_MONTHLY_PRICE", default=10000)
#: One agent above the offer's limit, until the next offer is worth it (no threshold effect).
EXTRA_AGENT_MONTHLY_PRICE = env.int("EXTRA_AGENT_MONTHLY_PRICE", default=1000)
PIONEER_DISCOUNT_PERCENT = env.int("PIONEER_DISCOUNT_PERCENT", default=30)
#: "" (transfer only), "sandbox" (local simulation), "webhook" (generic signed callbacks) or
#: "jeko" (ADR-0025, the provider in production) or "feexpay" (ADR-0022).
PAYMENT_PROVIDER = env("PAYMENT_PROVIDER", default="")
PAYMENT_CHECKOUT_URL = env("PAYMENT_CHECKOUT_URL", default="")
PAYMENT_WEBHOOK_SECRET = env("PAYMENT_WEBHOOK_SECRET", default="")
#: FeexPay: sandbox by default; production is https://api-v2.feexpay.me with live keys.
FEEXPAY_API_URL = env("FEEXPAY_API_URL", default="https://sandbox-api.feexpay.me")
FEEXPAY_API_KEY = env("FEEXPAY_API_KEY", default="")
FEEXPAY_SHOP_ID = env("FEEXPAY_SHOP_ID", default="")
#: Secret of the webhook URL (fxp_whsec_…), shown once in the FeexPay dashboard.
FEEXPAY_WEBHOOK_SECRET = env("FEEXPAY_WEBHOOK_SECRET", default="")
#: Jèko Partner API (business.jeko.africa → Paramètres → API & Webhooks). No sandbox: tests use
#: a dedicated store. ``manage.py jeko_stores`` checks the keys and lists the store ids.
JEKO_API_URL = env("JEKO_API_URL", default="https://api.jeko.africa")
JEKO_API_KEY = env("JEKO_API_KEY", default="")
JEKO_API_KEY_ID = env("JEKO_API_KEY_ID", default="")
JEKO_STORE_ID = env("JEKO_STORE_ID", default="")
#: Secret of the store's webhook, shown once when the webhook is created.
JEKO_WEBHOOK_SECRET = env("JEKO_WEBHOOK_SECRET", default="")
#: Direct mode: the payer's number goes to the operator at once (no Jèko page in between).
JEKO_DIRECT = env.bool("JEKO_DIRECT", default=True)
#: Shown on the transfer instructions and on the invoices.
BANK_TRANSFER_DETAILS = env(
    "BANK_TRANSFER_DETAILS",
    default="Coordonnées bancaires communiquées par l'équipe PointQR sur demande.",
)
INVOICE_ISSUER = env(
    "INVOICE_ISSUER",
    default="PointQR · Abidjan, Côte d'Ivoire · RCCM et NCC à compléter",
)

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {"plain": {"format": "%(asctime)s %(levelname)s %(name)s %(message)s"}},
    "handlers": {"console": {"class": "logging.StreamHandler", "formatter": "plain"}},
    "root": {"handlers": ["console"], "level": env("LOG_LEVEL", default="INFO")},
}
