use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::process::Command;
use sysinfo::{CpuRefreshKind, MemoryRefreshKind, ProcessRefreshKind, RefreshKind, System};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ProcessInfo {
    pid: u32,
    name: String,
    display_name: String,
    executable: String,
    cpu_usage: f32,
    memory_bytes: u64,
    disk_read_bytes: u64,
    disk_write_bytes: u64,
    network_score: f32,
    gpu_usage: f32,
    process_type: String,
    explanation: String,
    is_startup: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ActivitySnapshot {
    captured_at: u64,
    total_cpu_usage: f32,
    per_core_cpu: Vec<f32>,
    used_memory_bytes: u64,
    total_memory_bytes: u64,
    process_count: usize,
    processes: Vec<ProcessInfo>,
}

#[tauri::command]
fn get_activity_snapshot() -> Result<ActivitySnapshot, String> {
    let mut system = System::new_with_specifics(
        RefreshKind::nothing()
            .with_cpu(CpuRefreshKind::everything())
            .with_memory(MemoryRefreshKind::everything())
            .with_processes(ProcessRefreshKind::everything()),
    );

    system.refresh_all();
    std::thread::sleep(std::time::Duration::from_millis(450));
    system.refresh_all();

    let network_scores = collect_network_scores();
    let gpu_usage = collect_gpu_usage();
    let startup_names = collect_startup_process_names();

    let mut processes = system
        .processes()
        .iter()
        .map(|(pid, process)| {
            let name = process.name().to_string_lossy().to_string();
            let lower_name = name.to_ascii_lowercase();
            let disk = process.disk_usage();
            let executable = process
                .exe()
                .map(|path| path.display().to_string())
                .unwrap_or_default();
            let process_type = classify_process(&lower_name, &executable);
            let display_name = display_process_name(&name, &lower_name);

            ProcessInfo {
                pid: pid.as_u32(),
                explanation: explain_process(&lower_name),
                is_startup: startup_names.contains(&lower_name),
                network_score: *network_scores.get(&pid.as_u32()).unwrap_or(&0.0),
                gpu_usage: *gpu_usage.get(&pid.as_u32()).unwrap_or(&0.0),
                name,
                display_name,
                executable,
                cpu_usage: process.cpu_usage(),
                memory_bytes: process.memory(),
                disk_read_bytes: disk.read_bytes,
                disk_write_bytes: disk.written_bytes,
                process_type,
            }
        })
        .collect::<Vec<_>>();

    processes.sort_by(|a, b| {
        b.cpu_usage
            .partial_cmp(&a.cpu_usage)
            .unwrap_or(std::cmp::Ordering::Equal)
    });

    Ok(ActivitySnapshot {
        captured_at: now_millis(),
        total_cpu_usage: system.global_cpu_usage(),
        per_core_cpu: system.cpus().iter().map(|cpu| cpu.cpu_usage()).collect(),
        used_memory_bytes: system.used_memory(),
        total_memory_bytes: system.total_memory(),
        process_count: processes.len(),
        processes,
    })
}

fn display_process_name(name: &str, lower_name: &str) -> String {
    match lower_name {
        "msmpeng.exe" => "Windows Defender".to_string(),
        "codex.exe" => "Codex".to_string(),
        "onedrive.exe" => "OneDrive".to_string(),
        "searchindexer.exe" => "Windows Search Indexer".to_string(),
        "svchost.exe" => "Windows Service Host".to_string(),
        "dwm.exe" => "Desktop Window Manager".to_string(),
        "explorer.exe" => "File Explorer".to_string(),
        "runtimebroker.exe" => "Runtime Broker".to_string(),
        "teams.exe" | "ms-teams.exe" => "Microsoft Teams".to_string(),
        "chrome.exe" => "Google Chrome".to_string(),
        "msedge.exe" => "Microsoft Edge".to_string(),
        "msedgewebview2.exe" => "WebView2 Runtime".to_string(),
        "firefox.exe" => "Firefox".to_string(),
        "powershell.exe" => "Windows PowerShell".to_string(),
        "pwsh.exe" => "PowerShell".to_string(),
        "code.exe" => "Visual Studio Code".to_string(),
        "widgets.exe" => "Windows Widgets".to_string(),
        "backgroundtaskhost.exe" => "Background Task Host".to_string(),
        "phoneexperiencehost.exe" => "Phone Link".to_string(),
        _ => friendly_from_executable(name),
    }
}

fn friendly_from_executable(name: &str) -> String {
    let without_extension = name
        .strip_suffix(".exe")
        .or_else(|| name.strip_suffix(".EXE"))
        .unwrap_or(name);

    without_extension
        .replace(['_', '-'], " ")
        .split_whitespace()
        .map(|part| {
            let mut chars = part.chars();
            match chars.next() {
                Some(first) => format!("{}{}", first.to_uppercase(), chars.as_str()),
                None => String::new(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

fn classify_process(lower_name: &str, executable: &str) -> String {
    let path = executable.to_ascii_lowercase();
    let security_names = ["msmpeng.exe", "securityhealthservice.exe", "nissrv.exe"];
    let system_names = [
        "svchost.exe",
        "system",
        "registry",
        "csrss.exe",
        "wininit.exe",
        "services.exe",
        "lsass.exe",
        "dwm.exe",
        "fontdrvhost.exe",
        "wudfhost.exe",
        "searchindexer.exe",
    ];
    let background_names = [
        "onedrive.exe",
        "teams.exe",
        "msedgewebview2.exe",
        "widgets.exe",
        "runtimebroker.exe",
        "backgroundtaskhost.exe",
        "phoneexperiencehost.exe",
    ];

    if lower_name == "codex.exe" {
        "user-app".to_string()
    } else if security_names.contains(&lower_name) {
        "security".to_string()
    } else if system_names.contains(&lower_name)
        || path.contains("\\windows\\system32")
        || path.contains("\\windows\\syswow64")
    {
        "windows-system".to_string()
    } else if background_names.contains(&lower_name) {
        "background".to_string()
    } else if path.contains("\\program files")
        || path.contains("\\program files (x86)")
        || path.contains("\\users\\")
    {
        "user-app".to_string()
    } else {
        "unknown".to_string()
    }
}

fn explain_process(lower_name: &str) -> String {
    match lower_name {
        "msmpeng.exe" => "Windows Defender checking files for malware.".to_string(),
        "codex.exe" => "Codex desktop app and local helper process.".to_string(),
        "onedrive.exe" => "OneDrive syncing files between this laptop and the cloud.".to_string(),
        "searchindexer.exe" => "Windows Search building an index so file searches are faster.".to_string(),
        "svchost.exe" => "Windows service host. Many built-in Windows services run inside it.".to_string(),
        "dwm.exe" => "Desktop Window Manager drawing windows, animations, and monitor effects.".to_string(),
        "explorer.exe" => "Windows File Explorer and the desktop shell.".to_string(),
        "runtimebroker.exe" => "Windows component that brokers permissions for Store-style apps.".to_string(),
        "teams.exe" | "ms-teams.exe" => "Microsoft Teams keeping chat, calls, or notifications ready.".to_string(),
        "chrome.exe" | "msedge.exe" | "firefox.exe" => "Web browser tab, extension, or helper process.".to_string(),
        "msedgewebview2.exe" => "Embedded browser view used by desktop apps.".to_string(),
        "powershell.exe" | "pwsh.exe" => "PowerShell command or script running in the background.".to_string(),
        "code.exe" => "Visual Studio Code window, extension host, or language tool.".to_string(),
        _ => "No built-in explanation yet. Check the file path and publisher before changing anything.".to_string(),
    }
}

fn collect_network_scores() -> HashMap<u32, f32> {
    let script = "Get-NetTCPConnection -State Established -ErrorAction SilentlyContinue | Group-Object OwningProcess | ForEach-Object { \"$($_.Name),$($_.Count)\" }";
    run_powershell(script)
        .lines()
        .filter_map(|line| {
            let mut parts = line.split(',');
            let pid = parts.next()?.trim().parse::<u32>().ok()?;
            let count = parts.next()?.trim().parse::<f32>().ok()?;
            Some((pid, count))
        })
        .collect()
}

fn collect_gpu_usage() -> HashMap<u32, f32> {
    let script = "Get-Counter '\\GPU Engine(*)\\Utilization Percentage' -ErrorAction SilentlyContinue | Select-Object -ExpandProperty CounterSamples | ForEach-Object { if ($_.InstanceName -match 'pid_(\\d+)') { \"$($Matches[1]),$([math]::Round($_.CookedValue,2))\" } }";
    let mut map = HashMap::new();
    for line in run_powershell(script).lines() {
        let mut parts = line.split(',');
        if let (Some(pid_text), Some(value_text)) = (parts.next(), parts.next()) {
            if let (Ok(pid), Ok(value)) = (
                pid_text.trim().parse::<u32>(),
                value_text.trim().parse::<f32>(),
            ) {
                *map.entry(pid).or_insert(0.0) += value;
            }
        }
    }
    map
}

fn collect_startup_process_names() -> HashSet<String> {
    let script = "Get-CimInstance Win32_StartupCommand -ErrorAction SilentlyContinue | ForEach-Object { Split-Path $_.Command -Leaf }";
    run_powershell(script)
        .lines()
        .map(|line| line.trim().trim_matches('"').to_ascii_lowercase())
        .filter(|line| !line.is_empty())
        .collect()
}

fn run_powershell(script: &str) -> String {
    Command::new("powershell")
        .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", script])
        .output()
        .ok()
        .and_then(|output| String::from_utf8(output.stdout).ok())
        .unwrap_or_default()
}

fn now_millis() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or_default()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![get_activity_snapshot])
        .run(tauri::generate_context!())
        .expect("error while running Core Insight");
}
