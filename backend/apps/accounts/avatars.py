"""Profile photos for every account (agent, administrator, PointQR team).

The picture is re-encoded on the server: orientation fixed, centre-cropped to a square, 512 px,
WebP without metadata (no GPS from the phone). It is served through a long-lived signed link
(no token needed in an <img>); a new photo gets a new link, so caches never show the old one.
"""

import io
import uuid
from typing import Any

from django.core import signing
from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.http import Http404, HttpResponse
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.audit.services import record
from common.exceptions import DomainError

from .models import User
from .permissions import support_access_id

SALT = "pointqr.avatar"
MAX_AGE = 60 * 60 * 24 * 365  # the link is replaced whenever the photo changes
MAX_BYTES = 8 * 1024 * 1024
SIZE = 512  # sharp when the photo is opened in large


def avatar_url(user: Any) -> str | None:
    path = getattr(user, "avatar", "")
    if not path:
        return None
    token = signing.dumps({"p": path}, salt=SALT, compress=True)
    return f"/api/v1/avatars/?t={token}"


def _square_webp(raw: bytes) -> bytes:
    from PIL import Image, ImageOps, UnidentifiedImageError

    try:
        with Image.open(io.BytesIO(raw)) as image:
            image.load()
            picture = ImageOps.exif_transpose(image).convert("RGB")
    except (UnidentifiedImageError, OSError) as exc:
        raise DomainError("Image illisible : choisissez une photo JPEG, PNG ou WebP.") from exc
    picture = ImageOps.fit(picture, (SIZE, SIZE), Image.Resampling.LANCZOS)
    out = io.BytesIO()
    picture.save(out, "WEBP", quality=85, method=4)
    return out.getvalue()


def set_avatar(user: User, upload: Any, *, request: Any = None) -> User:
    if upload.size > MAX_BYTES:
        raise DomainError("Photo trop lourde : 8 Mo au maximum.", code="too_large")
    data = _square_webp(upload.read())
    folder = str(user.company_id or "plateforme")
    path = default_storage.save(f"avatars/{folder}/{uuid.uuid4().hex}.webp", ContentFile(data))
    old = user.avatar
    User.objects.filter(pk=user.pk).update(avatar=path)
    user.avatar = path
    if old:
        default_storage.delete(old)
    record("profile.avatar_changed", user, actor=user, request=request)
    return user


def remove_avatar(user: User, *, request: Any = None) -> User:
    if user.avatar:
        default_storage.delete(user.avatar)
        User.objects.filter(pk=user.pk).update(avatar="")
        user.avatar = ""
        record("profile.avatar_removed", user, actor=user, request=request)
    return user


class AvatarUploadSerializer(serializers.Serializer[Any]):
    photo = serializers.ImageField()


class AvatarSerializer(serializers.Serializer[Any]):
    avatar_url = serializers.CharField(allow_null=True)


class AvatarView(APIView):
    """The signed-in person's own photo: send a new one, or go back to the initials."""

    parser_classes = [MultiPartParser, FormParser]

    def _guard(self, request: Request) -> None:
        if support_access_id(request):
            raise DomainError(
                "Accès support en lecture seule.", code="support_read_only", status_code=403
            )

    @extend_schema(
        operation_id="auth_avatar_upload",
        request={"multipart/form-data": AvatarUploadSerializer},
        responses=AvatarSerializer,
        tags=["auth"],
    )
    def post(self, request: Request) -> Response:
        self._guard(request)
        data = AvatarUploadSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        user = set_avatar(request.user, data.validated_data["photo"], request=request._request)  # type: ignore[arg-type]
        return Response({"avatar_url": avatar_url(user)})

    @extend_schema(operation_id="auth_avatar_delete", responses=AvatarSerializer, tags=["auth"])
    def delete(self, request: Request) -> Response:
        self._guard(request)
        remove_avatar(request.user, request=request._request)  # type: ignore[arg-type]
        return Response({"avatar_url": None})


class AvatarFileView(APIView):
    """Serves a photo from its signed link (shown inline, cached by the browser)."""

    authentication_classes: list[Any] = []
    permission_classes = [AllowAny]

    @extend_schema(
        operation_id="avatars_file",
        parameters=[OpenApiParameter("t", str, required=True)],
        responses={(200, "image/webp"): bytes},
    )
    def get(self, request: Request) -> HttpResponse:
        try:
            data = signing.loads(request.query_params.get("t", ""), salt=SALT, max_age=MAX_AGE)
        except signing.BadSignature as exc:
            raise Http404 from exc
        path = str(data.get("p", ""))
        if not path.startswith("avatars/") or not default_storage.exists(path):
            raise Http404
        with default_storage.open(path, "rb") as fh:
            response = HttpResponse(fh.read(), content_type="image/webp")
        response["Cache-Control"] = "private, max-age=604800, immutable"
        return response
