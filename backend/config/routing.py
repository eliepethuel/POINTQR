"""WebSocket routes."""

from django.urls import URLPattern, URLResolver, path

from apps.attendance.consumers import DashboardConsumer

websocket_urlpatterns: list[URLPattern | URLResolver] = [
    path("ws/live/", DashboardConsumer.as_asgi()),
    # Pages loaded before the rename keep their socket until they reload.
    path("ws/dashboard/", DashboardConsumer.as_asgi()),
]
