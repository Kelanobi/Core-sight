import { ActivitySnapshot, ProcessInfo } from "./types";

const names = [
  ["MsMpEng.exe", "Windows Defender", "security", "Windows Defender checking files for malware."],
  ["Code.exe", "Visual Studio Code", "user-app", "Visual Studio Code window, extension host, or language tool."],
  ["OneDrive.exe", "OneDrive", "background", "OneDrive syncing files between this laptop and the cloud."],
  ["SearchIndexer.exe", "Windows Search Indexer", "windows-system", "Windows Search building an index so file searches are faster."],
  ["msedge.exe", "Microsoft Edge", "user-app", "Web browser tab, extension, or helper process."],
  ["svchost.exe", "Windows Service Host", "windows-system", "Windows service host. Many built-in Windows services run inside it."],
  ["Teams.exe", "Microsoft Teams", "background", "Microsoft Teams keeping chat, calls, or notifications ready."],
  ["dwm.exe", "Desktop Window Manager", "windows-system", "Desktop Window Manager drawing windows, animations, and monitor effects."],
  ["UnknownHelper.exe", "Unknown Helper", "unknown", "No built-in explanation yet. Check the file path and publisher before changing anything."]
] as const;

export function demoSnapshot(seed = Date.now()): ActivitySnapshot {
  const phase = seed / 1200;
  const memoryPulse = 0.55 + Math.max(0, Math.sin(phase / 2)) * 0.24;
  const processes: ProcessInfo[] = names.map(([name, displayName, processType, explanation], index) => {
    const pulse = Math.max(0, Math.sin(phase + index * 0.8));
    const cpuUsage = Math.round((pulse * (index === 0 ? 44 : 22) + 2 + index) * 10) / 10;
    const memoryBytes = (180 + index * 92 + pulse * 350) * 1024 * 1024;
    const diskReadBytes = Math.round((index % 3 === 0 ? 7_500_000 : 650_000) * pulse);
    const diskWriteBytes = Math.round((index % 2 === 0 ? 5_600_000 : 380_000) * pulse);

    return {
      pid: 3200 + index,
      name,
      displayName,
      executable: `C:\\Program Files\\${name.replace(".exe", "")}\\${name}`,
      cpuUsage,
      memoryBytes,
      diskReadBytes,
      diskWriteBytes,
      networkScore: index === 2 || index === 4 || index === 6 ? 2 + pulse * 8 : pulse,
      gpuUsage: index === 4 || index === 7 ? Math.round(pulse * 20) : 0,
      processType,
      explanation,
      isStartup: index === 2 || index === 6
    };
  });

  return {
    capturedAt: seed,
    totalCpuUsage: Math.min(100, processes.reduce((sum, item) => sum + item.cpuUsage, 0) / 2.3),
    perCoreCpu: Array.from({ length: 14 }, (_, index) =>
      Math.max(0, Math.min(100, 12 + Math.sin(phase * 1.8 + index) * 10 + Math.random() * 18))
    ),
    usedMemoryBytes: memoryPulse * 16 * 1024 * 1024 * 1024,
    totalMemoryBytes: 16 * 1024 * 1024 * 1024,
    processCount: processes.length + 126,
    processes
  };
}
