export type ProcessType =
  | "user-app"
  | "background"
  | "windows-system"
  | "security"
  | "unknown";

export type ProcessInfo = {
  pid: number;
  name: string;
  displayName: string;
  executable: string;
  cpuUsage: number;
  memoryBytes: number;
  diskReadBytes: number;
  diskWriteBytes: number;
  networkScore: number;
  gpuUsage: number;
  processType: ProcessType;
  explanation: string;
  isStartup: boolean;
};

export type ActivitySnapshot = {
  capturedAt: number;
  totalCpuUsage: number;
  perCoreCpu: number[];
  usedMemoryBytes: number;
  totalMemoryBytes: number;
  processCount: number;
  processes: ProcessInfo[];
};

export type SortKey = "cpu" | "memory" | "disk" | "network";
export type TimelineWindow = "5" | "15" | "60";
