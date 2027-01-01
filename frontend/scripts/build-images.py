"""Screens of the public pages (public/site): python scripts/build-images.py <captures folder>.

The captures come from the real application with a fictitious company; they stay in the studio
folder, outside the repository. Two widths, AVIF (ffmpeg) and WebP (Pillow).
"""

import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

STUDIO = Path(sys.argv[1])
OUT = Path(__file__).parent.parent / "public" / "site"
SHOTS = {
    "tableau-de-bord": ("audiovisuel/02-bibliotheque/captures/dashboard/tableau-de-bord.png", (640, 1280)),
    "borne-qr": ("audiovisuel/02-bibliotheque/captures/attendance/borne-qr-1.png", (640, 1280)),
    "pointages": ("audiovisuel/02-bibliotheque/captures/attendance/pointages.png", (640, 1280)),
    "demandes": ("audiovisuel/02-bibliotheque/captures/other/demandes.png", (640, 1280)),
    "horaires": ("audiovisuel/02-bibliotheque/captures/schedules/horaires.png", (640, 1280)),
    "rapports": ("audiovisuel/02-bibliotheque/captures/reports/rapports.png", (640, 1280)),
    "export-paie": ("marketing/videos/captures/documents-exportes/paie.png", (640, 1280)),
    "telephone-confirmation": ("audiovisuel/02-bibliotheque/captures/mobile/agent-confirmation.png", (390, 780)),
}

OUT.mkdir(parents=True, exist_ok=True)
for name, (source, widths) in SHOTS.items():
    original = Image.open(STUDIO / source).convert("RGB")
    for width in widths:
        height = round(original.height * width / original.width)
        image = original.resize((width, height), Image.LANCZOS)
        image.save(OUT / f"{name}-{width}.webp", quality=80, method=6)
        with tempfile.TemporaryDirectory() as folder:
            png = Path(folder) / "shot.png"
            image.save(png)
            subprocess.run(
                ["ffmpeg", "-v", "error", "-y", "-i", png, "-c:v", "libaom-av1", "-still-picture", "1",
                 "-crf", "30", "-cpu-used", "4", "-pix_fmt", "yuv420p", OUT / f"{name}-{width}.avif"],
                check=True,
            )  # fmt: skip
        print(name, width, height)
