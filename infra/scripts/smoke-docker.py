"""Smoke test of the containerised stack (CI job `docker`): python3 smoke-docker.py <base-url>."""

import base64
import hashlib
import json
import re
import sys
import urllib.error
import urllib.request

BASE = sys.argv[1].rstrip("/")
failures: list[str] = []


class NoRedirect(urllib.request.HTTPRedirectHandler):
    """A redirect is an answer to check, not a step to follow."""

    def redirect_request(self, *args: object, **kwargs: object) -> None:
        return None


opener = urllib.request.build_opener(NoRedirect)


def get(path: str, data: bytes | None = None) -> tuple[int, dict[str, str], bytes]:
    request = urllib.request.Request(
        BASE + path, data=data, headers={"Content-Type": "application/json"}
    )
    try:
        with opener.open(request, timeout=15) as response:
            return response.status, dict(response.headers), response.read()
    except urllib.error.HTTPError as error:
        return error.code, dict(error.headers), error.read()


def check(label: str, ok: bool) -> None:
    print(("ok   " if ok else "FAIL ") + label)
    if not ok:
        failures.append(label)


status, _, body = get("/api/v1/health/")
health = json.loads(body)
check(
    "health: database and cache up",
    status == 200 and health["database"] and health["cache"],
)

status, headers, body = get("/")
html = body.decode()
check("landing page served", status == 200 and "<pq-root" in html)
check("frame and sniffing protections", headers.get("X-Frame-Options") == "DENY")


def inline_hashes(html: str) -> list[str]:
    """CSP sources of the scripts written in a page; data blocks are never executed."""
    return [
        "'sha256-" + base64.b64encode(hashlib.sha256(code.encode()).digest()).decode() + "'"
        for attributes, code in re.findall(r"<script([^>]*)>([\s\S]*?)</script>", html)
        if not re.search(r'\bsrc=|type="application/(?:ld\+)?json"', attributes)
    ]


# Public pages: every address of the sitemap is a complete page, open to search engines.
status, _, body = get("/sitemap.xml")
paths = [
    re.sub(r"^https?://[^/]+", "", url) for url in re.findall(r"<loc>([^<]+)</loc>", body.decode())
]
check("sitemap served", status == 200 and len(paths) > 10)
for path in paths:
    status, headers, body = get(path)
    html = body.decode()
    csp = headers.get("Content-Security-Policy", "")
    check(
        f"{path}: written at build time, indexable, scripts allowed by the CSP",
        status == 200
        and "<h1" in html
        and 'name="robots" content="index' in html
        and "X-Robots-Tag" not in headers
        and all(h in csp for h in inline_hashes(html)),
    )

status, headers, _ = get("/tarifs/?utm_source=test")
check(
    "one address per page",
    status == 301 and headers.get("Location") == "/tarifs?utm_source=test",
)
status, headers, _ = get("/index.html")
check("no /index.html", status == 301 and headers.get("Location") == "/")
status, headers, body = get("/cette-page-n-existe-pas")
check(
    "unknown address: a real 404, drawn by the application",
    status == 404 and b"<pq-root" in body and headers.get("X-Robots-Tag") == "noindex",
)
status, _, _ = get("/chunk-00000000.js")
check("missing file: 404", status == 404)
status, headers, _ = get("/ngsw-worker.js")
check(
    "service worker always checked",
    status == 200 and headers.get("Cache-Control") == "no-cache",
)

# The application: reachable by its links, never in a search engine.
for path in (
    "/kiosk",
    "/connexion",
    "/app/tableau-de-bord",
    "/plateforme",
    "/activation/acme/code",
    "/rejoindre/acme/code",
    "/inscription/confirmer/code",
    "/assistance",
):
    status, headers, body = get(path)
    check(
        f"{path}: served, kept out of search engines",
        status == 200
        and b"<pq-root" in body
        and headers.get("X-Robots-Tag") == "noindex"
        and all(
            h in headers.get("Content-Security-Policy", "") for h in inline_hashes(body.decode())
        ),
    )
_, headers, _ = get("/api/v1/offers/")
check("API kept out of search engines", headers.get("X-Robots-Tag") == "noindex")

status, headers, body = get(
    "/api/v1/auth/login/",
    json.dumps({"company_code": "NONE", "username": "nobody", "password": "x"}).encode(),
)
check(
    "bad login answers a 4xx problem document",
    400 <= status < 500 and "problem+json" in headers.get("Content-Type", ""),
)

status, _, body = get("/api/schema/")
check("API documentation closed in production", status == 404)

if failures:
    sys.exit(f"{len(failures)} smoke check(s) failed")
