from typing import Any

from celery import shared_task

from apps.tenancy.scoping import in_tenant

from . import push
from .models import Notification


@shared_task(name="notifications.push", ignore_result=True)
@in_tenant
def push_task(company_id: Any, notification_ids: list[str]) -> int:
    return sum(push.send(n) for n in Notification.objects.filter(id__in=notification_ids))
