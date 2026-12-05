"""Builds the published Executa archive for the current platform.

    python tools/build_executa.py            # → dist/rag-estatuto-<version>-<platform>.tar.gz (.zip on Windows)

Steps: PyInstaller one-file binary of `rag_estatuto_plugin.py` (standard library only, so nothing
else to bundle) → smoke test over stdio (describe + a keyword-only search) → archive with the
layout Anna's Agent expects:

    manifest.json            entrypoint, data dir, permissions
    bin/rag-estatuto[.exe]
    data/embeddings_cache.bin   precomputed chunk vectors, exposed to the binary as $EXECUTA_DATA

Needs `pip install pyinstaller`. Used by .github/workflows/anna-executa.yml on every platform.
"""

from __future__ import annotations

import json
import os
import platform
import shutil
import subprocess
import sys
import tarfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EXECUTA_DIR = ROOT / "executas" / "rag-estatuto"
DIST = ROOT / "dist"
NAME = "rag-estatuto"  # archive name


def binary_name() -> str:
    """The Agent looks for the executable under the server-minted tool_id
    (`<install>/bin/<tool_id>`), not under `executable_name`, so the binary is named after
    `published_tool_id` from executa.json (falls back to NAME before the first publish)."""
    ex = json.loads((EXECUTA_DIR / "executa.json").read_text())
    return ex.get("published_tool_id") or NAME


def platform_key() -> str:
    system = {"Darwin": "darwin", "Linux": "linux", "Windows": "windows"}[platform.system()]
    machine = platform.machine().lower()
    arch = {"x86_64": "x86_64", "amd64": "x86_64", "arm64": "arm64", "aarch64": "aarch64"}.get(machine, machine)
    if system == "darwin" and arch == "aarch64":
        arch = "arm64"
    if system == "linux" and arch == "arm64":
        arch = "aarch64"
    return f"{system}-{arch}"


def build_binary(work: Path, exe_name: str) -> Path:
    subprocess.run(
        [
            sys.executable, "-m", "PyInstaller", "--onefile", "--clean", "--noconfirm",
            "--name", exe_name,
            "--paths", str(EXECUTA_DIR),
            "--hidden-import", "estatuto_chunks",
            "--hidden-import", "eval_questions",
            "--distpath", str(work / "bin"),
            "--workpath", str(work / "build"),
            "--specpath", str(work),
            str(EXECUTA_DIR / "rag_estatuto_plugin.py"),
        ],
        check=True,
    )
    exe = work / "bin" / (exe_name + (".exe" if sys.platform == "win32" else ""))
    if not exe.exists():
        raise SystemExit(f"PyInstaller did not produce {exe}")
    return exe


def smoke_test(exe: Path, data_dir: Path) -> None:
    """describe + a search with no host embeddings (keyword fallback): proves the binary starts,
    finds its bundled chunks and answers JSON-RPC over stdio."""
    requests = [
        {"jsonrpc": "2.0", "id": 1, "method": "describe"},
        {"jsonrpc": "2.0", "id": 2, "method": "invoke",
         "params": {"tool": "ping", "arguments": {}, "context": {}}},
    ]
    payload = "".join(json.dumps(r) + "\n" for r in requests)
    env = {**os.environ, "EXECUTA_DATA": str(data_dir)}
    out = subprocess.run([str(exe)], input=payload, capture_output=True, text=True, timeout=120, env=env)
    lines = [json.loads(line) for line in out.stdout.splitlines() if line.strip()]
    by_id = {m.get("id"): m for m in lines}
    tools = [t["name"] for t in by_id[1]["result"]["tools"]]
    assert "search" in tools, f"describe did not list search: {tools}"
    assert by_id[2]["result"]["data"]["chunks"] > 400, by_id[2]
    print(f"smoke test ok: tools={tools}, chunks={by_id[2]['result']['data']['chunks']}")


def main() -> None:
    version = json.loads((EXECUTA_DIR / "executa.json").read_text())["version"]
    key = platform_key()
    work = DIST / f"work-{key}"
    shutil.rmtree(work, ignore_errors=True)
    exe_name = binary_name()
    exe = build_binary(work, exe_name)

    stage = DIST / f"{NAME}-{version}-{key}"
    shutil.rmtree(stage, ignore_errors=True)
    (stage / "bin").mkdir(parents=True)
    (stage / "data").mkdir()
    shutil.copy2(exe, stage / "bin" / exe.name)
    shutil.copy2(EXECUTA_DIR / "embeddings_cache.bin", stage / "data" / "embeddings_cache.bin")
    (stage / "manifest.json").write_text(json.dumps({
        "name": exe_name,
        "executable_name": exe_name,
        "version": version,
        "runtime": {
            "binary": {
                "entrypoint": {
                    "default": f"bin/{exe_name}",
                    "windows-x86_64": f"bin/{exe_name}.exe",
                    "windows-arm64": f"bin/{exe_name}.exe",
                },
                "data_dirs": ["data"],
                "permissions": {f"bin/{exe_name}": "0o755"},
            }
        },
    }, indent=2) + "\n")

    smoke_test(stage / "bin" / exe.name, stage / "data")

    if key.startswith("windows"):
        archive = DIST / f"{stage.name}.zip"
        with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as zf:
            for f in sorted(stage.rglob("*")):
                zf.write(f, f.relative_to(stage))
    else:
        archive = DIST / f"{stage.name}.tar.gz"
        with tarfile.open(archive, "w:gz") as tf:
            for f in sorted(stage.iterdir()):
                tf.add(f, arcname=f.name)
    print(f"built {archive} ({archive.stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
