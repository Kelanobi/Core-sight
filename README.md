# Core Insight

Core Insight is a friendly Windows activity monitor prototype. It helps users understand what is running in the background when a laptop feels busy.

## Features

- Shows running apps and processes with CPU, memory, disk, network, and GPU signals.
- Classifies processes as user apps, background apps, Windows system processes, security processes, or unknown.
- Explains common Windows processes in plain English, including `MsMpEng.exe`, `OneDrive.exe`, `SearchIndexer.exe`, and `svchost.exe`.
- Shows system signals without claiming the fan is on unless current load suggests it.
- Shows per-core CPU bars and per-core CPU history.
- Highlights recent changes such as CPU, memory, or disk jumps.
- Provides a grouped activity map and a sortable "What's running" table.
- Filters by user apps, background apps, Windows system processes, startup apps, and unknown processes.
- Shows a timeline of recent activity spikes over the last 5, 15, and 60 minutes.
- Uses a safe observe-only design. The prototype does not kill, suspend, or disable processes.

## Current Prototype

The browser preview is served by `server.py` and uses `psutil` for local live data. It is useful for validating product direction and UI behavior before moving the design into the Tauri desktop app.

Real in the preview:

- system CPU and per-core CPU
- memory usage
- process list and grouped app activity
- Codex/OpenAI process grouping
- recent change detection

Limited in the preview:

- GPU usage
- deep network activity
- exact Task Manager parity
- true native Windows performance counter timing

## Activity Map

Each visible app group is drawn as a compact activity card:

- CPU, RAM, and Disk each have their own meter.
- Color shows intensity: green is low, blue is active, amber is elevated, red is high.
- Impact summarizes combined pressure as Low, Medium, High, or Critical.

The map is meant to be glanceable. The table remains the source of precise numbers.

## System Monitoring

The Rust backend uses the `sysinfo` crate for process, CPU, memory, and per-process disk deltas. On Windows it also attempts to enrich samples with PowerShell commands:

- `Get-NetTCPConnection` estimates per-process network activity from established connections.
- `Get-Counter '\GPU Engine(*)\Utilization Percentage'` estimates per-process GPU usage when Windows exposes those counters.
- `Get-CimInstance Win32_StartupCommand` flags startup processes.

If those Windows counters are unavailable, Core Insight safely shows zero or fallback values for those fields.

## Development

Install prerequisites:

- Node.js 20 or newer
- Rust stable
- Microsoft WebView2 Runtime
- Windows build tools required by Tauri

Install dependencies:

```powershell
npm install
```

Run the web UI only:

```powershell
npm run dev
```

Run as a desktop app:

```powershell
npm run tauri:dev
```

Build:

```powershell
npm run tauri:build
```

## Notes

The React UI falls back to demo data if it is opened outside Tauri, which makes layout work possible in a browser. Live process data is provided by the Tauri command `get_activity_snapshot`.

This prototype intentionally observes and explains only. A future "end process" feature should require a confirmation dialog, process identity details, and clear warnings before any action is taken.
