# Regenera cifras, tablas y gráficas desde los archivos de resultados y compila el artículo (pdflatex, dos pasadas).
# Uso: powershell -ExecutionPolicy Bypass -File docs\articulo\compilar.ps1 [-Etiquetas C:\datos\pdi-coca\etiquetas\final_0101.jsonl]
param([string]$Etiquetas = "C:\datos\pdi-coca\etiquetas\ultimo.jsonl")

$ErrorActionPreference = "Stop"
$py = "C:\datos\pdi-coca\.venv\Scripts\python.exe"
$tex = "C:\texlive\2026\bin\windows\pdflatex.exe"
$dir = $PSScriptRoot
$env:PYTHONIOENCODING = "utf-8"

Push-Location $dir
try {
    & $py "$dir\cifras.py" --etiquetas $Etiquetas
    if ($LASTEXITCODE -ne 0) { throw "cifras.py falló: no se compila con cifras viejas." }
    & $py "$dir\graficas.py"
    if ($LASTEXITCODE -ne 0) { throw "graficas.py falló." }
    foreach ($i in 1, 2) {
        & $tex -interaction=nonstopmode -halt-on-error CHROMA_IEEE.tex | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "pdflatex falló en la pasada $i (ver CHROMA_IEEE.log)." }
    }
    $log = Get-Content CHROMA_IEEE.log -Raw
    if ($log -match "undefined references|Citation .* undefined|Reference .* undefined") { Write-Warning "Hay referencias sin resolver (ver CHROMA_IEEE.log)." }
    $over = [regex]::Matches($log, "Overfull \\hbox \(([\d.]+)pt") | Where-Object { [double]$_.Groups[1].Value -gt 3 }
    if ($over) { Write-Warning "Overfull hbox mayores de 3 pt: $($over.Count)" }
    Write-Host "Listo: $dir\CHROMA_IEEE.pdf"
} finally {
    Pop-Location
}
