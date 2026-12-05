"""Builds the published Executa archive for the current platform.

    python tools/build_executa.py            # → dist/rag-estatuto-<version>-<platform>.tar.gz (.zip on Windows)

Steps: PyInstaller one-file binary of `rag_estatuto_plugin.py` (standard library only) with the
precomputed chunk vectors embedded → smoke test over stdio from an empty folder → archive.

The archive follows Anna's official PyInstaller example (anna-executa-examples,
anna-app-publish.yml) exactly: a single executable at the archive root, named after the tool_id,
with no manifest.json, no bin/ and no data/ folder:

    tool-mmartinezvaras-rag-estatuto-xajks8rs[.exe]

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
    """The Agent looks for the executable under the server-minted tool_id, so the binary is named
    after `published_tool_id` from executa.json (falls back to NAME before the first publish)."""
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
            "--add-data", f"{EXECUTA_DIR / 'embeddings_cache.bin'}{os.pathsep}.",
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


def smoke_test(exe: Path, run_dir: Path) -> None:
    """describe + ping, run from an empty folder with no EXECUTA_* variables: proves the binary
    starts on its own, finds its embedded chunks and vectors and answers JSON-RPC over stdio."""
    requests = [
        {"jsonrpc": "2.0", "id": 1, "method": "describe"},
        {"jsonrpc": "2.0", "id": 2, "method": "invoke",
         "params": {"tool": "ping", "arguments": {}, "context": {}}},
    ]
    payload = "".join(json.dumps(r) + "\n" for r in requests)
    env = {k: v for k, v in os.environ.items() if not k.startswith("EXECUTA_")}
    out = subprocess.run([str(exe)], input=payload, capture_output=True, text=True, timeout=120, env=env,
                         cwd=run_dir)
    lines = [json.loads(line) for line in out.stdout.splitlines() if line.strip()]
    by_id = {m.get("id"): m for m in lines}
    tools = [t["name"] for t in by_id[1]["result"]["tools"]]
    assert "search" in tools, f"describe did not list search: {tools}"
    assert by_id[1]["result"]["name"] == binary_name(), by_id[1]["result"]["name"]
    assert by_id[2]["result"]["data"]["chunks"] > 400, by_id[2]
    assert by_id[2]["result"]["data"]["embeddings_cache"] is True, by_id[2]
    print(f"smoke test ok: tools={tools}, chunks={by_id[2]['result']['data']['chunks']}")


def archive_listing(archive: Path) -> list[str]:
    if archive.suffix == ".zip":
        with zipfile.ZipFile(archive) as zf:
            return zf.namelist()
    with tarfile.open(archive) as tf:
        return [f"{m.name} {oct(m.mode)}" for m in tf.getmembers()]


def main() -> None:
    version = json.loads((EXECUTA_DIR / "executa.json").read_text())["version"]
    key = platform_key()
    work = DIST / f"work-{key}"
    shutil.rmtree(work, ignore_errors=True)
    exe_name = binary_name()
    exe = build_binary(work, exe_name)

    run_dir = work / "smoke"
    run_dir.mkdir()
    smoke_test(exe, run_dir)

    # Single executable at the archive root, mode 0755, plain GNU tar (no PAX headers).
    stem = f"{NAME}-{version}-{key}"
    if key.startswith("windows"):
        archive = DIST / f"{stem}.zip"
        with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as zf:
            zf.write(exe, exe.name)
    else:
        archive = DIST / f"{stem}.tar.gz"
        with tarfile.open(archive, "w:gz", format=tarfile.GNU_FORMAT) as tf:
            info = tf.gettarinfo(str(exe), arcname=exe.name)
            info.mode = 0o755
            info.uid = info.gid = 0
            info.uname = info.gname = ""
            with open(exe, "rb") as fh:
                tf.addfile(info, fh)
    print("archive contents:", archive_listing(archive))
    print(f"built {archive} ({archive.stat().st_size / 1e6:.1f} MB)")


if __name__ == "__main__":
    main()
