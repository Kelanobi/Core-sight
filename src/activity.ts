import { invoke } from "@tauri-apps/api/core";
import { ActivitySnapshot, ProcessInfo } from "./types";
import { demoSnapshot } from "./data";

export async function loadActivitySnapshot(): Promise<ActivitySnapshot> {
  try {
    return await invoke<ActivitySnapshot>("get_activity_snapshot");
  } catch {
    return demoSnapshot();
  }
}

export function diskTotal(process: ProcessInfo): number {
  return process.diskReadBytes + process.diskWriteBytes;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

export function formatPercent(value: number): string {
  return `${Math.max(0, value).toFixed(value >= 10 ? 0 : 1)}%`;
}

export function processTypeLabel(type: ProcessInfo["processType"]): string {
  const labels = {
    "user-app": "User app",
    background: "Background",
    "windows-system": "Windows system",
    security: "Security",
    unknown: "Unknown"
  };
  return labels[type];
}

export function systemSignals(snapshot: ActivitySnapshot): Array<{ kind: "hot" | "calm"; text: string }> {
  const sortedCpu = [...snapshot.processes].sort((a, b) => b.cpuUsage - a.cpuUsage);
  const sortedDisk = [...snapshot.processes].sort((a, b) => diskTotal(b) - diskTotal(a));
  const sortedGpu = [...snapshot.processes].sort((a, b) => b.gpuUsage - a.gpuUsage);
  const memoryPressure = snapshot.totalMemoryBytes > 0 ? (snapshot.usedMemoryBytes / snapshot.totalMemoryBytes) * 100 : 0;
  const maxCore = snapshot.perCoreCpu.length > 0 ? Math.max(...snapshot.perCoreCpu) : snapshot.totalCpuUsage;
  const reasons: Array<{ kind: "hot" | "calm"; text: string }> = [];

  if ((snapshot.totalCpuUsage >= 45 || maxCore >= 75) && sortedCpu[0]) {
    reasons.push({ kind: "hot", text: `${sortedCpu[0].displayName} is the top CPU user right now (${formatPercent(sortedCpu[0].cpuUsage)}).` });
  }
  if (memoryPressure >= 80) {
    reasons.push({ kind: "hot", text: `Memory pressure is high (${formatPercent(memoryPressure)} used).` });
  }
  if (sortedDisk[0] && diskTotal(sortedDisk[0]) > 1_000_000) {
    reasons.push({ kind: "hot", text: `${sortedDisk[0].displayName} is active on disk (${formatBytes(diskTotal(sortedDisk[0]))} in the last sample).` });
  }
  if (sortedGpu[0]?.gpuUsage > 10) {
    reasons.push({ kind: "hot", text: `${sortedGpu[0].displayName} is using the GPU (${formatPercent(sortedGpu[0].gpuUsage)}).` });
  }
  return reasons.length > 0
    ? reasons
    : [
        { kind: "calm", text: `CPU is ${formatPercent(snapshot.totalCpuUsage)} and memory is ${formatPercent(memoryPressure)} used.` },
        { kind: "calm", text: "No strong fan trigger is visible right now." },
        { kind: "calm", text: "If the fan is on, it may be cooling from earlier activity or charging heat." }
      ];
}
