"""Convierte CHROMA_diapositivas.pdf en PPTX (cada diapositiva como imagen a 1920×1080) con el guion en las notas.

Uso: python docs/diapositivas/a_pptx.py   (después de construir.py)
"""
from __future__ import annotations

import re
import subprocess
import sys
import tempfile
from pathlib import Path

from pptx import Presentation
from pptx.util import Emu

sys.stdout.reconfigure(encoding="utf-8")
AQUI = Path(__file__).resolve().parent
PDF = AQUI / "CHROMA_diapositivas.pdf"
PDFTOPPM = r"C:\texlive\2026\bin\windows\pdftoppm.exe"


def notas_por_diapositiva(guion: str) -> dict[int, list[str]]:
    """Asigna cada bloque «### …» del guion a las diapositivas que menciona («Diapositivas 9 y 10», «Diapositiva 8»)."""
    out: dict[int, list[str]] = {}
    for bloque in re.split(r"\n(?=### )", guion):
        cab = bloque.splitlines()[0] if bloque.startswith("### ") else ""
        m = re.search(r"[Dd]iapositivas?\s+([\d ,yo–-]+)", cab)
        if not m:
            continue
        nums: set[int] = set()
        for a, b in re.findall(r"(\d+)\s*[–-]\s*(\d+)", m.group(1)):
            nums.update(range(int(a), int(b) + 1))
        nums.update(int(x) for x in re.findall(r"\d+", m.group(1)))
        texto = re.sub(r"[*`]", "", bloque.replace("### ", "")).strip()
        for n in nums:
            out.setdefault(n, []).append(texto)
    return out


def main() -> None:
    notas = notas_por_diapositiva((AQUI / "GUION.md").read_text(encoding="utf-8"))
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run([PDFTOPPM, "-png", "-scale-to-x", "1920", "-scale-to-y", "1080", str(PDF), str(Path(tmp) / "d")], check=True)
        imgs = sorted(Path(tmp).glob("d-*.png"), key=lambda p: int(p.stem.split("-")[1]))
        prs = Presentation()
        prs.slide_width, prs.slide_height = Emu(12192000), Emu(6858000)  # 16:9
        for k, img in enumerate(imgs, 1):
            s = prs.slides.add_slide(prs.slide_layouts[6])
            s.shapes.add_picture(str(img), 0, 0, width=prs.slide_width, height=prs.slide_height)
            if k in notas:
                s.notes_slide.notes_text_frame.text = "\n\n".join(notas[k])
        destino = AQUI / "CHROMA_diapositivas.pptx"
        prs.save(destino)
    print(f"PPTX  {destino} · {len(imgs)} diapositivas · notas en {sorted(notas)}")


if __name__ == "__main__":
    main()
