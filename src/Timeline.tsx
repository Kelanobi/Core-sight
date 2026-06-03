import { formatPercent } from "./activity";
import { ActivitySnapshot, ProcessInfo, TimelineWindow } from "./types";
import type { CSSProperties } from "react";

export function Timeline({
  history,
  windowSize,
  onWindowChange,
  onSelect
}: {
  history: ActivitySnapshot[];
  windowSize: TimelineWindow;
  onWindowChange: (value: TimelineWindow) => void;
  onSelect: (process: ProcessInfo) => void;
}) {
  const latest = history.length > 0 ? history[history.length - 1].capturedAt : Date.now();
  const windowMs = Number(windowSize) * 60 * 1000;
  const visible = history.filter((snapshot) => latest - snapshot.capturedAt <= windowMs);
  const spikes = visible
    .flatMap((snapshot) =>
      snapshot.processes.slice(0, 8).map((process) => ({
        at: snapshot.capturedAt,
        name: process.displayName,
        process,
        cpu: process.cpuUsage,
        disk: process.diskReadBytes + process.diskWriteBytes,
        gpu: process.gpuUsage
      }))
    )
    .sort((a, b) => b.cpu + b.gpu + b.disk / 1_000_000 - (a.cpu + a.gpu + a.disk / 1_000_000))
    .slice(0, 7);

  return (
    <div className="timeline-panel">
      <div className="section-title split">
        <h2>Spike timeline</h2>
        <div className="mini-tabs">
          {(["5", "15", "60"] as const).map((value) => (
            <button key={value} className={windowSize === value ? "active" : ""} onClick={() => onWindowChange(value)} type="button">
              {value}m
            </button>
          ))}
        </div>
      </div>

      <div className="timeline-bars">
        {visible.map((snapshot, index) => {
          const top = snapshot.processes[0];
          const height = Math.max(8, Math.min(100, snapshot.totalCpuUsage));
          return (
            <div className="timeline-column" key={snapshot.capturedAt}>
              <div className="bar" style={{ height: `${height}%`, "--bar-color": equalizerColor(height) } as CSSProperties} title={top ? `${top.displayName}: ${formatPercent(top.cpuUsage)}` : "No sample"} />
              <span>{index === visible.length - 1 ? "now" : ""}</span>
            </div>
          );
        })}
      </div>

      <div className="spike-list">
        {spikes.map((spike, index) => (
          <button key={`${spike.at}-${spike.name}-${index}`} className="spike-item" onClick={() => onSelect(spike.process)} type="button">
            <strong>{spike.name}</strong>
            <span>{formatPercent(spike.cpu)} CPU</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function equalizerColor(percent: number) {
  if (percent >= 75) return "#dc2626";
  if (percent >= 50) return "#f59e0b";
  if (percent >= 20) return "#2f6df6";
  return "#10b981";
}
