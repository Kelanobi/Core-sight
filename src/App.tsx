import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Activity, Cpu, Gauge, HardDrive, MemoryStick, Network, RefreshCw, Search } from "lucide-react";
import { diskTotal, formatBytes, formatPercent, loadActivitySnapshot, processTypeLabel, systemSignals } from "./activity";
import { ActivitySnapshot, ProcessInfo, ProcessType, SortKey } from "./types";
import { Timeline } from "./Timeline";

type MetricKey = "cpu" | "memory" | "processes";
type ChangeEvent = {
  app: string;
  kind: "CPU" | "Memory" | "Disk";
  value: string;
  detail: string;
  weight: number;
  at: number;
  tone: "active" | "hot" | "memory" | "disk";
};

const filters: Array<{ type: ProcessType | "startup"; label: string }> = [
  { type: "user-app", label: "User apps" },
  { type: "background", label: "Background" },
  { type: "windows-system", label: "Windows system" },
  { type: "startup", label: "Startup apps" },
  { type: "unknown", label: "Unknown" }
];

const sortOptions: Array<{ key: SortKey; label: string }> = [
  { key: "cpu", label: "Highest CPU" },
  { key: "memory", label: "Highest memory" },
  { key: "disk", label: "Highest disk" },
  { key: "network", label: "Highest network" }
];

export function App() {
  const [snapshot, setSnapshot] = useState<ActivitySnapshot | null>(null);
  const [history, setHistory] = useState<ActivitySnapshot[]>([]);
  const [coreHistory, setCoreHistory] = useState<number[][]>([]);
  const [changes, setChanges] = useState<ChangeEvent[]>([]);
  const previousGroupsRef = useRef<Map<string, GroupedProcess>>(new Map());
  const [sortKey, setSortKey] = useState<SortKey>("cpu");
  const [activeFilters, setActiveFilters] = useState<Set<string>>(new Set(["user-app", "background"]));
  const [query, setQuery] = useState("");
  const [selectedMetric, setSelectedMetric] = useState<MetricKey>("cpu");
  const [selectedProcess, setSelectedProcess] = useState<ProcessInfo | null>(null);
  const [now, setNow] = useState(new Date());
  const [loading, setLoading] = useState(true);

  async function refresh() {
    setLoading(true);
    const next = await loadActivitySnapshot();
    setSnapshot(next);
    setHistory((items) => [...items, next].filter((item) => next.capturedAt - item.capturedAt <= 60 * 60 * 1000));
    setCoreHistory((items) => [...items, next.perCoreCpu].slice(-120));
    setLoading(false);
  }

  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const visibleProcesses = useMemo(() => {
    if (!snapshot) return [];
    const normalizedQuery = query.trim().toLowerCase();
    const filtered = snapshot.processes.filter((process) => {
      const filterMatch =
        activeFilters.size === 0 ||
        activeFilters.has(process.processType) ||
        (activeFilters.has("startup") && process.isStartup);
      const queryMatch =
        normalizedQuery.length === 0 ||
        process.displayName.toLowerCase().includes(normalizedQuery) ||
        process.name.toLowerCase().includes(normalizedQuery) ||
        process.explanation.toLowerCase().includes(normalizedQuery);
      return filterMatch && queryMatch;
    });

    return filtered.sort((a, b) => metricValue(b, sortKey) - metricValue(a, sortKey));
  }, [activeFilters, query, snapshot, sortKey]);

  const grouped = useMemo(() => groupProcesses(visibleProcesses), [visibleProcesses]);
  const memoryPressure = snapshot && snapshot.totalMemoryBytes > 0 ? (snapshot.usedMemoryBytes / snapshot.totalMemoryBytes) * 100 : 0;
  const signals = snapshot ? systemSignals(snapshot) : [];

  useEffect(() => {
    if (!grouped.length) return;
    const nowMs = Date.now();
    const previousGroups = previousGroupsRef.current;
    const detected: ChangeEvent[] = [];

    for (const group of grouped) {
      const previous = previousGroups.get(group.displayName);
      if (!previous) continue;
      const cpuDelta = group.cpuUsage - previous.cpuUsage;
      const memoryDelta = group.memoryBytes - previous.memoryBytes;
      const diskDelta = diskTotal(group) - diskTotal(previous);

      if (cpuDelta >= 4) {
        detected.push({
          app: group.displayName,
          kind: "CPU",
          value: `+${formatPercent(cpuDelta)}`,
          detail: `${formatPercent(group.cpuUsage)} now`,
          weight: cpuDelta,
          at: nowMs,
          tone: cpuDelta > 18 ? "hot" : "active"
        });
      } else if (memoryDelta >= 80 * 1024 * 1024) {
        detected.push({
          app: group.displayName,
          kind: "Memory",
          value: `+${formatBytes(memoryDelta)}`,
          detail: `${formatBytes(group.memoryBytes)} now`,
          weight: memoryDelta / (80 * 1024 * 1024),
          at: nowMs,
          tone: "memory"
        });
      } else if (diskDelta >= 1_000_000) {
        detected.push({
          app: group.displayName,
          kind: "Disk",
          value: `+${formatBytes(diskDelta)}`,
          detail: "recent activity",
          weight: diskDelta / 1_000_000,
          at: nowMs,
          tone: "disk"
        });
      }
    }

    previousGroupsRef.current = new Map(grouped.map((group) => [group.displayName, group]));
    setChanges((items) =>
      [...detected, ...items]
        .filter((event) => nowMs - event.at < 90_000)
        .sort((a, b) => b.weight - a.weight)
        .slice(0, 6)
    );
  }, [grouped]);

  return (
    <main className="app-shell">
      <header className="topbar">
        <h1>Core Insight</h1>
        <div className="header-actions">
          <div className="clock">
            <strong>{now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</strong>
            <span>{now.toLocaleDateString([], { weekday: "short", day: "2-digit", month: "short", year: "numeric" })}</span>
          </div>
          <button className="icon-button" onClick={refresh} title="Refresh activity">
            <RefreshCw size={18} className={loading ? "spin" : ""} />
          </button>
        </div>
      </header>

      <section className="metrics-strip" aria-label="System summary">
        <Metric
          active={selectedMetric === "cpu"}
          color={usageColor(snapshot?.totalCpuUsage ?? 0)}
          fill={snapshot?.totalCpuUsage ?? 0}
          onClick={() => setSelectedMetric("cpu")}
          icon={<Cpu size={18} />}
          label="CPU"
          value={snapshot ? formatPercent(snapshot.totalCpuUsage) : "--"}
        />
        <Metric
          active={selectedMetric === "memory"}
          color={usageColor(memoryPressure)}
          fill={memoryPressure}
          onClick={() => setSelectedMetric("memory")}
          icon={<MemoryStick size={18} />}
          label="Memory"
          value={snapshot ? formatPercent(memoryPressure) : "--"}
          detail={snapshot ? `${formatBytes(snapshot.usedMemoryBytes)} / ${formatBytes(snapshot.totalMemoryBytes)}` : ""}
        />
        <Metric
          active={selectedMetric === "processes"}
          color="#8a5cf6"
          fill={Math.min(100, ((snapshot?.processCount ?? 0) / 350) * 100)}
          onClick={() => setSelectedMetric("processes")}
          icon={<Activity size={18} />}
          label="Running tasks"
          value={snapshot ? String(snapshot.processCount) : "--"}
          detail="processes"
        />
      </section>

      <WhatChanged changes={changes} now={now.getTime()} />
      <CpuCores cores={snapshot?.perCoreCpu ?? []} history={coreHistory} />

      <section className="insight-band">
        <div className="fan-panel">
          <div className="section-title">
            <Gauge size={20} />
            <h2>{signals.some((signal) => signal.kind === "hot") ? "Fan likely caused by" : "System signals"}</h2>
          </div>
          <div className="reason-list">
            {signals.map((signal) => (
              <p key={signal.text}>{signal.text}</p>
            ))}
          </div>
        </div>

        <ActivityMap groups={grouped.slice(0, 7)} totalMemory={snapshot?.totalMemoryBytes ?? 1} onSelect={setSelectedProcess} />
      </section>

      <section className="controls-row">
        <div className="searchbox">
          <Search size={17} />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search processes or explanations" />
        </div>
        <div className="segmented">
          {sortOptions.map((option) => (
            <button key={option.key} className={sortKey === option.key ? "active" : ""} onClick={() => setSortKey(option.key)}>
              {option.label}
            </button>
          ))}
        </div>
      </section>

      <section className="filter-row" aria-label="Process filters">
        {filters.map((filter) => (
          <label key={filter.type} className="check-pill">
            <input
              type="checkbox"
              checked={activeFilters.has(filter.type)}
              onChange={() => {
                setActiveFilters((current) => {
                  const next = new Set(current);
                  if (next.has(filter.type)) next.delete(filter.type);
                  else next.add(filter.type);
                  return next;
                });
              }}
            />
            <span>{filter.label}</span>
          </label>
        ))}
      </section>

      <section className="content-grid">
        <ProcessTable processes={visibleProcesses.slice(0, 40)} onSelect={setSelectedProcess} />
        <Timeline history={history} windowSize="15" onWindowChange={() => undefined} onSelect={setSelectedProcess} />
      </section>

      {selectedProcess ? <ProcessDrawer process={selectedProcess} onClose={() => setSelectedProcess(null)} /> : null}
    </main>
  );
}

function Metric({
  active,
  color,
  fill,
  icon,
  label,
  value,
  detail,
  onClick
}: {
  active: boolean;
  color: string;
  fill: number;
  icon: ReactNode;
  label: string;
  value: string;
  detail?: string;
  onClick: () => void;
}) {
  return (
    <button className={`metric ${active ? "active" : ""}`} style={{ "--tile-color": color, "--tile-fill": `${Math.min(100, fill)}%` } as CSSProperties} onClick={onClick} type="button">
      <div className="metric-icon">{icon}</div>
      <div>
        <span>{label}</span>
        <strong>{value}</strong>
        {detail ? <small>{detail}</small> : null}
      </div>
    </button>
  );
}

function WhatChanged({ changes, now }: { changes: ChangeEvent[]; now: number }) {
  const tones = {
    active: ["#dbeafe", "#1d4ed8"],
    hot: ["#fee2e2", "#991b1b"],
    memory: ["#dcfce7", "#166534"],
    disk: ["#ffedd5", "#9a3412"]
  };

  return (
    <section className="panel change-strip">
      <div className="section-title">
        <h2>What changed</h2>
      </div>
      <div className="change-grid">
        {changes.length === 0 ? (
          <div className="change-card">
            <strong>Steady</strong>
            <span>No notable jumps in the last moment.</span>
          </div>
        ) : (
          changes.slice(0, 3).map((event) => {
            const [bg, text] = tones[event.tone];
            const seconds = Math.max(1, Math.round((now - event.at) / 1000));
            return (
              <div className="change-card" key={`${event.app}-${event.kind}-${event.at}`}>
                <span className="change-pill" style={{ "--change-bg": bg, "--change-text": text } as CSSProperties}>
                  {event.kind} {event.value}
                </span>
                <strong>{event.app}</strong>
                <span>{event.detail} - {seconds}s ago</span>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}

function CpuCores({ cores, history }: { cores: number[]; history: number[][] }) {
  return (
    <section className="panel cpu-panel">
      <div className="section-title">
        <h2>CPU cores</h2>
      </div>
      <div className="core-layout">
        <div className="core-bars">
          {cores.map((value, index) => (
            <div className="core-bar" key={index}>
              <strong>C{index + 1}</strong>
              <span className="core-track">
                <span className="core-fill" style={{ height: `${Math.max(2, value)}%`, "--core-color": usageColor(value) } as CSSProperties} />
              </span>
              <span>{formatPercent(value)}</span>
            </div>
          ))}
        </div>
        <CoreHistory history={history} />
      </div>
      <div className="legend">
        <span>Each bar = one logical core now</span>
        <span>Each line = one core over time</span>
      </div>
    </section>
  );
}

function CoreHistory({ history }: { history: number[][] }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    const rect = canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.floor(rect.width * ratio));
    canvas.height = Math.max(1, Math.floor(rect.height * ratio));
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, rect.width, rect.height);
    context.fillStyle = "#08111f";
    context.fillRect(0, 0, rect.width, rect.height);

    context.strokeStyle = "rgba(255,255,255,0.08)";
    for (let y = 0; y <= 4; y += 1) {
      const gy = (rect.height / 4) * y;
      context.beginPath();
      context.moveTo(0, gy);
      context.lineTo(rect.width, gy);
      context.stroke();
    }

    const colors = ["#38bdf8", "#a78bfa", "#22c55e", "#f97316", "#f43f5e", "#eab308", "#14b8a6", "#60a5fa", "#fb7185", "#84cc16", "#c084fc", "#facc15", "#2dd4bf", "#f87171"];
    const latest = history.length > 0 ? history[history.length - 1] : [];
    const coreCount = latest.length;
    for (let core = 0; core < coreCount; core += 1) {
      context.beginPath();
      context.strokeStyle = colors[core % colors.length];
      context.lineWidth = core === 0 ? 2 : 1.4;
      history.forEach((sample, index) => {
        const x = rect.width - (history.length - 1 - index) * (rect.width / 119);
        const y = rect.height - ((sample[core] || 0) / 100) * rect.height;
        if (index === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      });
      context.stroke();
    }

    context.fillStyle = "rgba(255,255,255,0.72)";
    context.font = "11px Inter, system-ui, sans-serif";
    context.fillText("100%", 8, 14);
    context.fillText("now", rect.width - 32, rect.height - 10);
  }, [history]);

  return <canvas className="core-history" ref={canvasRef} />;
}

type GroupedProcess = ProcessInfo & { count: number; children: ProcessInfo[] };

function groupProcesses(processes: ProcessInfo[]): GroupedProcess[] {
  const groups = new Map<string, GroupedProcess>();
  for (const process of processes) {
    const current = groups.get(process.displayName);
    if (!current) {
      groups.set(process.displayName, { ...process, count: 1, children: [process] });
      continue;
    }
    current.cpuUsage += process.cpuUsage;
    current.memoryBytes += process.memoryBytes;
    current.diskReadBytes += process.diskReadBytes;
    current.diskWriteBytes += process.diskWriteBytes;
    current.networkScore += process.networkScore;
    current.gpuUsage = Math.max(current.gpuUsage, process.gpuUsage);
    current.count += 1;
    current.children.push(process);
  }
  return [...groups.values()].sort((a, b) => b.cpuUsage + b.memoryBytes / 1e9 + diskTotal(b) / 2e7 - (a.cpuUsage + a.memoryBytes / 1e9 + diskTotal(a) / 2e7));
}

function ActivityMap({ groups, totalMemory, onSelect }: { groups: GroupedProcess[]; totalMemory: number; onSelect: (process: ProcessInfo) => void }) {
  return (
    <div className="wave-panel">
      <div className="section-title">
        <h2>Activity map</h2>
      </div>
      <div className="activity-map">
        {groups.map((group) => {
          const memoryPercent = (group.memoryBytes / Math.max(1, totalMemory)) * 100;
          const diskPercent = Math.min(100, diskTotal(group) / 1_000_000);
          const score = Math.round(Math.min(100, group.cpuUsage * 0.55 + memoryPercent * 0.3 + diskPercent * 0.15));
          const impact = impactLevel(score);
          return (
            <button className="activity-card" key={group.displayName} style={{ "--impact-bg": impact.bg, "--impact-text": impact.text } as CSSProperties} onClick={() => onSelect(group.children[0])} type="button">
              <span className="activity-name">
                <strong>{group.displayName}</strong>
                <small>{group.count > 1 ? `${group.count} processes` : group.name}</small>
              </span>
              <span className="activity-meters">
                <Meter label="CPU" percent={group.cpuUsage} value={formatPercent(group.cpuUsage)} active={group.cpuUsage > 0.5} />
                <Meter label="RAM" percent={memoryPercent} value={formatBytes(group.memoryBytes)} active={memoryPercent > 1} />
                <Meter label="Disk" percent={diskPercent} value={formatBytes(diskTotal(group))} active={diskTotal(group) > 100_000} />
              </span>
              <span className="activity-impact">
                <span>Impact</span>
                <strong>{impact.label}</strong>
              </span>
            </button>
          );
        })}
      </div>
      <div className="legend">
        <span>Green = low</span>
        <span>Amber = medium</span>
        <span>Red = high</span>
        <span>Impact = overall pressure</span>
      </div>
    </div>
  );
}

function Meter({ label, percent, value, active }: { label: string; percent: number; value: string; active: boolean }) {
  return (
    <span className="meter-line">
      <span>{label}</span>
      <span className="meter-track">
        <span className={`meter-fill ${active ? "active" : ""}`} style={{ width: `${Math.max(2, Math.min(100, percent))}%`, "--meter-color": usageColor(percent) } as CSSProperties} />
      </span>
      <span>{value}</span>
    </span>
  );
}

function ProcessTable({ processes, onSelect }: { processes: ProcessInfo[]; onSelect: (process: ProcessInfo) => void }) {
  return (
    <div className="table-panel">
      <div className="section-title">
        <h2>What's running</h2>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Type</th>
              <th>CPU</th>
              <th>Memory</th>
              <th>Disk</th>
              <th>Network</th>
              <th>GPU</th>
            </tr>
          </thead>
          <tbody>
            {processes.map((process) => (
              <tr key={`${process.pid}-${process.name}`} className="clickable-row" onClick={() => onSelect(process)}>
                <td>
                  <strong>{process.displayName}</strong>
                  <small>{process.name} - PID {process.pid}</small>
                </td>
                <td>
                  <span className={`type-badge ${process.processType}`}>{processTypeLabel(process.processType)}</span>
                </td>
                <td>{formatPercent(process.cpuUsage)}</td>
                <td>{formatBytes(process.memoryBytes)}</td>
                <td>
                  <HardDrive size={14} />
                  {formatBytes(diskTotal(process))}
                </td>
                <td>
                  <Network size={14} />
                  {process.networkScore.toFixed(1)}
                </td>
                <td>{formatPercent(process.gpuUsage)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ProcessDrawer({ process, onClose }: { process: ProcessInfo; onClose: () => void }) {
  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="process-drawer" onClick={(event) => event.stopPropagation()}>
        <button className="drawer-close" onClick={onClose} type="button" title="Close">
          x
        </button>
        <span className={`type-badge ${process.processType}`}>{processTypeLabel(process.processType)}</span>
        <h2>{process.displayName}</h2>
        <p className="drawer-subtitle">{process.name}</p>
        <p className="drawer-explain">{process.explanation}</p>

        <div className="drawer-stats">
          <DetailStat label="CPU" value={formatPercent(process.cpuUsage)} />
          <DetailStat label="Memory" value={formatBytes(process.memoryBytes)} />
          <DetailStat label="Disk" value={formatBytes(diskTotal(process))} />
          <DetailStat label="Network" value={process.networkScore.toFixed(1)} />
          <DetailStat label="GPU" value={formatPercent(process.gpuUsage)} />
          <DetailStat label="Startup" value={process.isStartup ? "Yes" : "No"} />
        </div>

        <div className="path-box">
          <span>Path</span>
          <p>{process.executable || "Not available"}</p>
        </div>
      </aside>
    </div>
  );
}

function DetailStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function metricValue(process: ProcessInfo, sortKey: SortKey) {
  if (sortKey === "memory") return process.memoryBytes;
  if (sortKey === "disk") return diskTotal(process);
  if (sortKey === "network") return process.networkScore;
  return process.cpuUsage;
}

function usageColor(percent: number) {
  if (percent >= 80) return "#dc2626";
  if (percent >= 55) return "#f59e0b";
  if (percent >= 25) return "#2f6df6";
  return "#10b981";
}

function impactLevel(score: number) {
  if (score >= 80) return { label: "Critical", bg: "#fee2e2", text: "#991b1b" };
  if (score >= 55) return { label: "High", bg: "#ffedd5", text: "#9a3412" };
  if (score >= 25) return { label: "Medium", bg: "#dbeafe", text: "#1d4ed8" };
  return { label: "Low", bg: "#dcfce7", text: "#166534" };
}
