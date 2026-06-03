# Core Insight

Core Insight is a Windows activity monitor designed to make background system activity easier to understand. It shows what is running, how hard each CPU core is working, what changed recently, and which apps are creating system pressure.

The project is currently a desktop-app prototype built with Tauri, React, TypeScript, and Rust. A browser preview is included for rapid UI iteration.

## Highlights

- Live CPU, memory, process, disk, network, and GPU signals where available.
- Per-core CPU bars and per-core history graph.
- "What changed" cards for recent CPU, memory, and disk jumps.
- Grouped activity map for apps such as Codex, Chrome, Edge, Teams, and OneDrive.
- "What's running" table with sortable process details.
- System signals that avoid claiming the fan is on unless current load suggests it.
- Safe-by-default design: observe and explain, no process termination.

## Preview Status

The included `preview.html` and `server.py` provide a local live preview using Python and `psutil`. This preview is useful for validating the UI and product direction before final desktop packaging.

Preview data is live, but it is not expected to match Task Manager exactly. The final desktop app should use the Rust/Tauri backend and native Windows counters for more accurate real-time data.

## Architecture

```text
Core Insight
├─ React + TypeScript UI
├─ Tauri desktop shell
├─ Rust system-monitoring backend
├─ sysinfo for CPU, memory, process, and disk data
└─ Windows counters / PowerShell enrichment for GPU, network, and startup signals
```

## Activity Map

The activity map groups related helper processes into app-level cards.

- CPU, RAM, and Disk each have a meter.
- Green means low, blue means active, amber means elevated, red means high.
- Impact summarizes combined pressure as Low, Medium, High, or Critical.

## Requirements

- Windows 10/11
- Node.js 20 or newer
- Rust stable
- Microsoft WebView2 Runtime
- Windows build tools required by Tauri

## Development

Install dependencies:

```powershell
npm install
```

Run the web UI:

```powershell
npm run dev
```

Run the desktop app:

```powershell
npm run tauri:dev
```

Build the desktop app:

```powershell
npm run tauri:build
```

Run the local Python preview:

```powershell
python -m pip install psutil
python server.py
```

Then open:

```text
http://127.0.0.1:1420/preview.html
```

## Current Limitations

- The Python preview is live but not Task Manager-identical.
- GPU and deep network attribution are best handled in the final desktop backend.
- Process explanations are curated and should expand over time.
- The app is observe-only; ending or disabling processes is intentionally out of scope for now.

## Roadmap

- Native Windows counter integration for Task Manager-grade accuracy.
- Better app grouping using parent/child process relationships and publisher metadata.
- Signed/unknown process checks.
- Optional tray mode.
- Packaged Windows installer.

## License

MIT
