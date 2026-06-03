from __future__ import annotations

import json
import os
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

import psutil


ROOT = Path(__file__).resolve().parent
LAST_SAMPLE_TIME = time.time()
LAST_CPU_TIMES: dict[int, float] = {}
LAST_IO: dict[int, tuple[int, int]] = {}
CPU_COUNT = psutil.cpu_count() or 1
SNAPSHOT: dict[str, Any] | None = None
SNAPSHOT_LOCK = threading.Lock()
PROCESS_CACHE: list[tuple[psutil.Process, int, str, int]] = []
PROCESS_CACHE_REFRESHED_AT = 0.0
PROCESS_NAMES = {
    "codex.exe": ("Codex", "user-app", "Codex desktop app and local helper process."),
    "msmpeng.exe": ("Windows Defender", "security", "Windows Defender checking files for malware."),
    "onedrive.exe": ("OneDrive", "background", "OneDrive syncing files between this laptop and the cloud."),
    "searchindexer.exe": ("Windows Search Indexer", "windows-system", "Windows Search building an index so file searches are faster."),
    "svchost.exe": ("Windows Service Host", "windows-system", "Windows service host. Many built-in Windows services run inside it."),
    "dwm.exe": ("Desktop Window Manager", "windows-system", "Desktop Window Manager drawing windows, animations, and monitor effects."),
    "explorer.exe": ("File Explorer", "user-app", "Windows File Explorer and the desktop shell."),
    "runtimebroker.exe": ("Runtime Broker", "windows-system", "Windows component that brokers permissions for Store-style apps."),
    "teams.exe": ("Microsoft Teams", "background", "Microsoft Teams keeping chat, calls, or notifications ready."),
    "ms-teams.exe": ("Microsoft Teams", "background", "Microsoft Teams keeping chat, calls, or notifications ready."),
    "chrome.exe": ("Google Chrome", "user-app", "Web browser tab, extension, or helper process."),
    "msedge.exe": ("Microsoft Edge", "user-app", "Web browser tab, extension, or helper process."),
    "msedgewebview2.exe": ("WebView2 Runtime", "background", "Embedded browser view used by desktop apps."),
    "firefox.exe": ("Firefox", "user-app", "Web browser tab, extension, or helper process."),
    "code.exe": ("Visual Studio Code", "user-app", "Visual Studio Code window, extension host, or language tool."),
    "powershell.exe": ("Windows PowerShell", "user-app", "PowerShell command or script running in the background."),
    "pwsh.exe": ("PowerShell", "user-app", "PowerShell command or script running in the background."),
    "widgets.exe": ("Windows Widgets", "background", "Windows Widgets refreshing cards and notifications."),
    "backgroundtaskhost.exe": ("Background Task Host", "background", "Windows background task runner."),
    "phoneexperiencehost.exe": ("Phone Link", "background", "Phone Link connecting this laptop with a mobile device."),
}


def friendly_name(name: str) -> str:
    lower = name.lower()
    if lower in PROCESS_NAMES:
        return PROCESS_NAMES[lower][0]
    base = name[:-4] if lower.endswith(".exe") else name
    return " ".join(part[:1].upper() + part[1:] for part in base.replace("_", " ").replace("-", " ").split())


def classify(name: str, path: str) -> str:
    lower = name.lower()
    lower_path = path.lower()
    if lower in PROCESS_NAMES:
        return PROCESS_NAMES[lower][1]
    if "\\windows\\system32" in lower_path or "\\windows\\syswow64" in lower_path:
        return "windows-system"
    if "\\program files" in lower_path or "\\users\\" in lower_path:
        return "user-app"
    return "unknown"


def explanation(name: str) -> str:
    known = PROCESS_NAMES.get(name.lower())
    if known:
        return known[2]
    return "No built-in explanation yet. Check the file path and publisher before changing anything."


def parent_names_from_pid(pid: int, pid_to_parent: dict[int, int], pid_to_name: dict[int, str]) -> list[str]:
    names = []
    current_pid = pid
    for _ in range(4):
        parent_pid = pid_to_parent.get(current_pid)
        if not parent_pid:
            break
        names.append(pid_to_name.get(parent_pid, "").lower())
        current_pid = parent_pid
    return names


def app_identity(name: str, parents: list[str]) -> tuple[str, str, str]:
    lower = name.lower()
    if "codex.exe" in parents or lower == "codex.exe":
        return ("Codex", "user-app", "Codex desktop app and local helper process.")
    known = PROCESS_NAMES.get(lower)
    if known:
        return known
    return (friendly_name(name), "unknown", explanation(name))


def process_snapshot() -> dict[str, Any]:
    global LAST_SAMPLE_TIME, LAST_CPU_TIMES, LAST_IO, PROCESS_CACHE, PROCESS_CACHE_REFRESHED_AT

    now = time.time()
    elapsed = max(0.001, now - LAST_SAMPLE_TIME)
    net_counts: dict[int, int] = {}

    pid_to_name: dict[int, str] = {}
    pid_to_parent: dict[int, int] = {}

    if now - PROCESS_CACHE_REFRESHED_AT > 5:
        next_cache: list[tuple[psutil.Process, int, str, int]] = []
        for proc in psutil.process_iter(["pid", "ppid", "name"]):
            try:
                info = proc.info
                pid = info["pid"]
                name = info.get("name") or f"Process {pid}"
                ppid = info.get("ppid") or 0
                next_cache.append((proc, pid, name, ppid))
            except (psutil.AccessDenied, psutil.NoSuchProcess, psutil.ZombieProcess):
                continue
        PROCESS_CACHE = next_cache
        PROCESS_CACHE_REFRESHED_AT = now

    for _, pid, name, ppid in PROCESS_CACHE:
        pid_to_name[pid] = name
        pid_to_parent[pid] = ppid

    processes = []
    for proc, pid, name, _ in PROCESS_CACHE:
        try:
            if name.lower() == "system idle process":
                continue
            path = ""
            parents = parent_names_from_pid(pid, pid_to_parent, pid_to_name)
            display_name, identity_type, identity_explanation = app_identity(name, parents)
            memory = proc.memory_info().rss
            disk_read = 0
            disk_write = 0

            cpu_times = proc.cpu_times()
            total_cpu_time = cpu_times.user + cpu_times.system
            previous_cpu_time = LAST_CPU_TIMES.get(pid, total_cpu_time)
            cpu = max(0.0, min(100.0, ((total_cpu_time - previous_cpu_time) / elapsed) * 100.0 / CPU_COUNT))
            LAST_CPU_TIMES[pid] = total_cpu_time
            lower = name.lower()
            processes.append(
                {
                    "pid": pid,
                    "name": name,
                    "displayName": display_name,
                    "executable": path,
                    "cpuUsage": cpu,
                    "memoryBytes": memory,
                    "diskReadBytes": disk_read,
                    "diskWriteBytes": disk_write,
                    "networkScore": float(net_counts.get(pid, 0)),
                    "gpuUsage": 0.0,
                    "processType": identity_type if identity_type != "unknown" else classify(name, path),
                    "explanation": identity_explanation,
                    "isStartup": lower in {"onedrive.exe", "teams.exe", "ms-teams.exe"},
                }
            )
        except (psutil.AccessDenied, psutil.NoSuchProcess, psutil.ZombieProcess):
            continue

    live_pids = {item["pid"] for item in processes}
    LAST_CPU_TIMES = {pid: value for pid, value in LAST_CPU_TIMES.items() if pid in live_pids}
    LAST_SAMPLE_TIME = now

    processes.sort(key=lambda item: item["cpuUsage"], reverse=True)
    memory = psutil.virtual_memory()
    return {
        "capturedAt": int(time.time() * 1000),
        "totalCpuUsage": psutil.cpu_percent(interval=None),
        "perCoreCpu": psutil.cpu_percent(interval=None, percpu=True),
        "usedMemoryBytes": memory.used,
        "totalMemoryBytes": memory.total,
        "processCount": len(processes),
        "processes": processes,
    }


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def do_GET(self) -> None:
        if self.path.startswith("/api/snapshot"):
            with SNAPSHOT_LOCK:
                snapshot = SNAPSHOT
            if snapshot is None:
                memory = psutil.virtual_memory()
                snapshot = {
                    "capturedAt": int(time.time() * 1000),
                    "totalCpuUsage": psutil.cpu_percent(interval=None),
                    "perCoreCpu": psutil.cpu_percent(interval=None, percpu=True),
                    "usedMemoryBytes": memory.used,
                    "totalMemoryBytes": memory.total,
                    "processCount": 0,
                    "processes": [],
                }
            body = json.dumps(snapshot).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def log_message(self, format: str, *args: Any) -> None:
        return


if __name__ == "__main__":
    os.chdir(ROOT)
    psutil.cpu_percent(interval=None)
    for process in psutil.process_iter():
        try:
            process.cpu_percent(interval=None)
        except Exception:
            pass
    def sample_loop() -> None:
        global SNAPSHOT
        while True:
            try:
                next_snapshot = process_snapshot()
                with SNAPSHOT_LOCK:
                    SNAPSHOT = next_snapshot
            except Exception:
                pass
            time.sleep(0.1)

    threading.Thread(target=sample_loop, daemon=True).start()
    server = ThreadingHTTPServer(("127.0.0.1", 1420), Handler)
    print("Core Insight live preview: http://127.0.0.1:1420/preview.html")
    server.serve_forever()
