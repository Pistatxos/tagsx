"""Alcance de «Revisar» en la web (etiquetas.js + revision.js), con node y un DOM simulado.

Regresión de 0.1.1: con A y B cambiados y solo C (sin cambios) marcado, se revisaban A y B.
Ahora, con selección, solo se revisan los marcados con cambios (si no hay ninguno, el botón se
deshabilita); sin selección, todo. Tras un conflicto se revisan otra vez los mismos recursos."""
import os
import shutil
import subprocess

import pytest

AQUI = os.path.dirname(os.path.abspath(__file__))
ARNES = os.path.join(AQUI, "js", "revision_harness.js")
NODE = shutil.which("node")

pytestmark = pytest.mark.skipif(not NODE, reason="hace falta node para probar el JavaScript de la web")


def _escenarios():
    if not NODE:
        return ["sin_node"]
    salida = subprocess.run([NODE, ARNES, "--lista"], capture_output=True, text=True, check=True)
    return salida.stdout.split()


@pytest.mark.parametrize("escenario", _escenarios())
def test_alcance_de_revisar(escenario):
    r = subprocess.run([NODE, ARNES, escenario], capture_output=True, text=True, timeout=30)
    assert r.returncode == 0 and r.stdout.strip() == "ok", r.stderr or r.stdout
