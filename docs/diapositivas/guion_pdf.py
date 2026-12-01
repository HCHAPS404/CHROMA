"""GUION.md → GUION.pdf (A4, legible para imprimir o leer en el celular). Uso: python docs/diapositivas/guion_pdf.py"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import markdown

sys.stdout.reconfigure(encoding="utf-8")
AQUI = Path(__file__).resolve().parent
EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
fuente = AQUI / "fuentes" / "inter-latin-wght-normal.woff2"
fuente = fuente if fuente.exists() else None
cuerpo = markdown.markdown((AQUI / "GUION.md").read_text(encoding="utf-8"), extensions=["tables", "sane_lists"])
css = f"""
@font-face {{ font-family: Inter; src: url('{fuente.as_uri() if fuente else ''}'); font-weight: 100 900; }}
@page {{ size: A4; margin: 16mm 16mm 18mm; @bottom-right {{ content: counter(page); }} }}
body {{ font-family: Inter, 'Segoe UI', sans-serif; font-size: 10.5pt; line-height: 1.45; color: #111827; }}
h1 {{ font-size: 20pt; margin: 0 0 4pt; letter-spacing: -0.01em; }}
h2 {{ font-size: 13.5pt; margin: 18pt 0 6pt; padding-bottom: 3pt; border-bottom: 1.5pt solid #0d9488; color: #0f172a; break-after: avoid; }}
h3 {{ font-size: 11.5pt; margin: 14pt 0 4pt; color: #0f766e; break-after: avoid; }}
p, li {{ margin: 3pt 0; }}
ul, ol {{ padding-left: 16pt; }}
code {{ font-family: Consolas, monospace; font-size: 9pt; background: #f1f5f9; padding: 0 2pt; border-radius: 2pt; }}
table {{ border-collapse: collapse; width: 100%; margin: 6pt 0 10pt; font-size: 9.5pt; break-inside: auto; }}
th {{ text-align: left; background: #f1f5f9; font-weight: 600; }}
th, td {{ border-bottom: 0.6pt solid #cbd5e1; padding: 4pt 6pt; vertical-align: top; }}
tr {{ break-inside: avoid; }}
strong {{ color: #0f172a; }}
"""
html = AQUI / "GUION.html"
html.write_text(f"<!doctype html><html lang='es'><meta charset='utf-8'><title>Guion CHROMA</title><style>{css}</style><body>{cuerpo}</body></html>", encoding="utf-8")
pdf = AQUI / "GUION.pdf"
subprocess.run([EDGE, "--headless=new", "--disable-gpu", f"--print-to-pdf={pdf}", "--no-pdf-header-footer", html.as_uri()], check=True,
               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=120)
print("PDF  ", pdf)
