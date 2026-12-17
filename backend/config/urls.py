from django.conf import settings
from django.urls import URLPattern, URLResolver, include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView
from rest_framework.routers import DefaultRouter

from apps.accounts import avatars as accounts_avatars
from apps.accounts import platform_users
from apps.accounts import profile as accounts_profile
from apps.accounts import self_checkin as accounts_self_checkin
from apps.accounts import views as accounts
from apps.attendance import days_views, me_views
from apps.attendance import views as attendance
from apps.audit import views as audit
from apps.billing import views as billing
from apps.control import views as control
from apps.kiosks import views as kiosks
from apps.notifications import views as notifications
from apps.organization import views as organization
from apps.reports import views as reports
from apps.requests_app import views as requests_views
from apps.schedules import views as schedules
from apps.tenancy import views as tenancy
from common.downloads import SignedDownloadView

router = DefaultRouter(trailing_slash=True)
router.register("users", accounts.UserViewSet, basename="user")
router.register("join-codes", accounts.JoinCodeViewSet, basename="join-code")
router.register("platform/team", accounts.TeamViewSet, basename="platform-team")
router.register("platform/users", platform_users.PlatformUserViewSet, basename="platform-user")
router.register("platform/invoices", billing.PlatformInvoiceViewSet, basename="platform-invoice")
router.register("platform/audit", audit.PlatformAuditLogViewSet, basename="platform-audit")
router.register("platform/tickets", control.PlatformTicketViewSet, basename="platform-ticket")
router.register("support/tickets", control.CompanyTicketViewSet, basename="support-ticket")
router.register(
    "platform/announcements", control.AnnouncementViewSet, basename="platform-announcement"
)
router.register("platform/webhooks", control.WebhookEventViewSet, basename="platform-webhook")
router.register("platform/partners", control.PartnerViewSet, basename="platform-partner")
router.register("platform/promo-codes", control.PromoCodeViewSet, basename="platform-promo")
router.register("platform/site-content", control.SiteContentViewSet, basename="platform-site")
router.register("billing/payments", billing.PaymentViewSet, basename="billing-payment")
router.register("billing/invoices", billing.InvoiceViewSet, basename="billing-invoice")
router.register("platform/payments", billing.PlatformPaymentViewSet, basename="platform-payment")
router.register("sites", organization.SiteViewSet, basename="site")
router.register("org-units", organization.OrgUnitViewSet, basename="org-unit")
router.register("agents", organization.AgentViewSet, basename="agent")
router.register("devices", organization.DeviceViewSet, basename="device")
router.register(
    "device-requests", organization.DeviceChangeRequestViewSet, basename="device-request"
)
router.register("kiosks", kiosks.KioskViewSet, basename="kiosk")
router.register("checkins", attendance.CheckInViewSet, basename="checkin")
router.register("workdays", days_views.WorkDayViewSet, basename="workday")
router.register("periods", days_views.PeriodViewSet, basename="period")
router.register("schedules", schedules.ScheduleViewSet, basename="schedule")
router.register("schedule-assignments", schedules.AssignmentViewSet, basename="schedule-assignment")
router.register("schedule-exceptions", schedules.ExceptionViewSet, basename="schedule-exception")
router.register("holidays", schedules.HolidayViewSet, basename="holiday")
router.register("notifications", notifications.NotificationViewSet, basename="notification")
router.register("requests", requests_views.RequestViewSet, basename="request")
router.register("audit-logs", audit.AuditLogViewSet, basename="audit-log")
router.register("reports", reports.ReportJobViewSet, basename="report")
router.register("report-schedules", reports.ReportScheduleViewSet, basename="report-schedule")
router.register("platform/companies", tenancy.CompanyViewSet, basename="platform-company")
router.register(
    "platform/subscriptions", tenancy.SubscriptionViewSet, basename="platform-subscription"
)
router.register("platform/offers", tenancy.OfferViewSet, basename="platform-offer")

auth_urls = [
    path("login/", accounts.LoginView.as_view(), name="login"),
    path("mfa/verify/", accounts.MfaVerifyView.as_view(), name="mfa-verify"),
    path("mfa/skip/", accounts.MfaSkipView.as_view(), name="mfa-skip"),
    path("mfa/setup/", accounts.MfaSetupView.as_view(), name="mfa-setup"),
    path("refresh/", accounts.RefreshView.as_view(), name="refresh"),
    path("logout/", accounts.LogoutView.as_view(), name="logout"),
    path("me/", accounts.MeView.as_view(), name="me"),
    path("profile/", accounts_profile.ProfileView.as_view(), name="profile"),
    path("profile/avatar/", accounts_avatars.AvatarView.as_view(), name="profile-avatar"),
    path(
        "profile/self-checkin/",
        accounts_self_checkin.SelfCheckinView.as_view(),
        name="profile-self-checkin",
    ),
    path("support/end/", accounts.SupportEndView.as_view(), name="support-end"),
    path("activation/", accounts.ActivationView.as_view(), name="activation"),
    path("password/forgot/", accounts.ForgotPasswordView.as_view(), name="password-forgot"),
    path("password/change/", accounts_profile.ChangePasswordView.as_view(), name="password-change"),
    path("join/", accounts.JoinView.as_view(), name="join"),
    path("join/confirm/", accounts.JoinConfirmView.as_view(), name="join-confirm"),
]

api_v1: list[URLPattern | URLResolver] = [
    path("", include("apps.system.urls")),
    path("auth/", include((auth_urls, "auth"))),
    path("settings/company/", tenancy.CompanySettingsView.as_view(), name="company-settings"),
    path("offers/", tenancy.PublicOffersView.as_view(), name="offers"),
    path("signup/", tenancy.SignupView.as_view(), name="signup"),
    path("signup/confirm/", tenancy.SignupConfirmView.as_view(), name="signup-confirm"),
    path("signup/legal/", tenancy.LegalVersionsView.as_view(), name="signup-legal"),
    path("subscription/", tenancy.MySubscriptionView.as_view(), name="subscription"),
    path(
        "subscription/history/",
        tenancy.MySubscriptionHistoryView.as_view(),
        name="subscription-history",
    ),
    path("platform/stats/", tenancy.PlatformStatsView.as_view(), name="platform-stats"),
    path("platform/overview/", tenancy.PlatformOverviewView.as_view(), name="platform-overview"),
    path("platform/search/", control.SearchView.as_view(), name="platform-search"),
    path(
        "platform/alerts/status/", control.AlertStatusView.as_view(), name="platform-alert-status"
    ),
    path("platform/alerts/history/", control.AlertHistoryView.as_view(), name="platform-alerts"),
    path("platform/monitoring/", control.MonitoringView.as_view(), name="platform-monitoring"),
    path("platform/backups/", control.BackupsView.as_view(), name="platform-backups"),
    path(
        "platform/integrations/", control.IntegrationsView.as_view(), name="platform-integrations"
    ),
    path(
        "platform/integrations/<str:key>/test/",
        control.IntegrationTestView.as_view(),
        name="platform-integration-test",
    ),
    path("platform/payment-stats/", control.PaymentStatsView.as_view(), name="platform-pay-stats"),
    path(
        "platform/payments/<uuid:pk>/recheck/",
        control.PaymentRecheckView.as_view(),
        name="platform-payment-recheck",
    ),
    path("platform/retention/", control.RetentionView.as_view(), name="platform-retention"),
    path(
        "platform/financial-report/",
        control.FinancialReportView.as_view(),
        name="platform-financial-report",
    ),
    path("platform/settings/", control.PlatformSettingsView.as_view(), name="platform-settings"),
    path("announcements/banners/", control.BannersView.as_view(), name="announcement-banners"),
    path("site-content/", control.PublicSiteContentView.as_view(), name="site-content"),
    path("avatars/", accounts_avatars.AvatarFileView.as_view(), name="avatar-file"),
    path("platform-status/", control.PublicStatusView.as_view(), name="platform-status"),
    path("platform/renewals/", tenancy.RenewalsView.as_view(), name="platform-renewals"),
    path("billing/quote/", billing.QuoteView.as_view(), name="billing-quote"),
    path("billing/addons/", billing.AddOnView.as_view(), name="billing-addons"),
    path("billing/webhook/", billing.WebhookView.as_view(), name="billing-webhook"),
    path("me/history/", me_views.MyHistoryView.as_view(), name="me-history"),
    path("me/export/", me_views.MyExportView.as_view(), name="me-export"),
    path("corrections/", me_views.CorrectionView.as_view(), name="corrections"),
    path("files/", SignedDownloadView.as_view(), name="files"),
    path("dashboard/today/", days_views.DashboardView.as_view(), name="dashboard-today"),
    path("kiosk/pair/", kiosks.KioskPairView.as_view(), name="kiosk-pair"),
    path("kiosk/heartbeat/", kiosks.KioskHeartbeatView.as_view(), name="kiosk-heartbeat"),
    path("kiosk/checkins/", kiosks.KioskCheckInView.as_view(), name="kiosk-checkin"),
    path("kiosk/checkins/batch/", kiosks.KioskBatchView.as_view(), name="kiosk-batch"),
    path("mobile/activate/", attendance.MobileActivateView.as_view(), name="mobile-activate"),
    path("mobile/status/", attendance.MobileStatusView.as_view(), name="mobile-status"),
    path("mobile/checkins/", attendance.MobileCheckInView.as_view(), name="mobile-checkin"),
    path(
        "mobile/personal-key/",
        attendance.MobilePersonalKeyView.as_view(),
        name="mobile-personal-key",
    ),
    path(
        "sites/<uuid:pk>/printed-qr/",
        attendance.SitePrintedQrView.as_view(),
        name="site-printed-qr",
    ),
    path("agents/<uuid:pk>/badge/", attendance.AgentBadgeView.as_view(), name="agent-badge"),
    path("", include(router.urls)),
]

urlpatterns: list[URLPattern | URLResolver] = [
    path("api/v1/", include((api_v1, "v1"))),
]
# The interactive documentation maps every route: development only, unless switched on.
if settings.API_DOCS_ENABLED:
    urlpatterns += [
        path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
        path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger-ui"),
    ]
