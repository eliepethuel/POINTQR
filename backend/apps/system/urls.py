from django.urls import path

from .support_views import ContactMessageView, SupportMessageView
from .views import HealthView

urlpatterns = [
    path("health/", HealthView.as_view(), name="health"),
    path("support/messages/", SupportMessageView.as_view(), name="support-message"),
    path("contact/", ContactMessageView.as_view(), name="contact-message"),
]
