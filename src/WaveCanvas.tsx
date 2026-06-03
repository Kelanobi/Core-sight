import { useEffect, useRef } from "react";
import { diskTotal } from "./activity";
import { ProcessInfo } from "./types";

const colors = ["#2f6df6", "#0f9f8f", "#e15b3f", "#8a5cf6", "#d29b19", "#d94f91", "#1b8f3a", "#536170"];

export function WaveCanvas({ processes, onSelect }: { processes: ProcessInfo[]; onSelect: (process: ProcessInfo) => void }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hitRowsRef = useRef<Array<{ top: number; bottom: number; process: ProcessInfo }>>([]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    let frame = 0;
    let animation = 0;

    function resize() {
      const rect = canvas.getBoundingClientRect();
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.floor(rect.width * ratio));
      canvas.height = Math.max(1, Math.floor(rect.height * ratio));
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    }

    function draw() {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      context.clearRect(0, 0, width, height);
      context.fillStyle = "#f8fafc";
      context.fillRect(0, 0, width, height);

      const rowHeight = height / Math.max(1, processes.length);
      hitRowsRef.current = [];

      processes.forEach((process, index) => {
        const top = rowHeight * index;
        const y = top + rowHeight / 2;
        const left = 150;
        const right = width - 24;
        const trackWidth = Math.max(120, right - left);
        const cpuWidth = Math.max(5, Math.min(trackWidth, trackWidth * (process.cpuUsage / 100)));
        const memoryRadius = Math.max(4, Math.min(16, 4 + process.memoryBytes / (900 * 1024 * 1024)));
        const diskLevel = Math.min(1, diskTotal(process) / 50_000_000);
        const networkTicks = Math.min(8, Math.round(process.networkScore));
        const color = colors[index % colors.length];

        hitRowsRef.current.push({ top, bottom: top + rowHeight, process });
        context.fillStyle = index % 2 === 0 ? "#ffffff" : "#f3f6fb";
        roundedRect(context, 8, top + 3, width - 16, rowHeight - 6, 8);
        context.fill();

        context.fillStyle = "#182230";
        context.font = "12px Inter, system-ui, sans-serif";
        context.fillText(process.displayName.slice(0, 19), 18, y - 2);
        context.fillStyle = "#6b7788";
        context.font = "10px Inter, system-ui, sans-serif";
        context.fillText(`${process.cpuUsage.toFixed(process.cpuUsage >= 10 ? 0 : 1)}% CPU`, 18, y + 13);

        context.fillStyle = "#e6edf6";
        roundedRect(context, left, y - 8, trackWidth, 16, 8);
        context.fill();

        context.fillStyle = color;
        roundedRect(context, left, y - 8, cpuWidth, 16, 8);
        context.fill();

        context.fillStyle = "#ffffff";
        context.globalAlpha = 0.75;
        const offset = (frame * (1 + diskLevel * 5)) % 28;
        for (let x = left + offset; x < left + cpuWidth; x += 28) {
          context.fillRect(x, y - 2, 12, 4);
        }
        context.globalAlpha = 1;

        context.beginPath();
        context.fillStyle = "#182230";
        context.arc(right - 78, y, memoryRadius, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = "#ffffff";
        context.font = "10px Inter, system-ui, sans-serif";
        context.fillText("M", right - 82, y + 3);

        context.strokeStyle = "#0f9f8f";
        context.lineWidth = 2;
        for (let tick = 0; tick < networkTicks; tick += 1) {
          const x = right - 42 + tick * 5;
          context.beginPath();
          context.moveTo(x, y - 8);
          context.lineTo(x, y + 8);
          context.stroke();
        }
      });

      frame += 1;
      animation = requestAnimationFrame(draw);
    }

    resize();
    draw();
    window.addEventListener("resize", resize);
    return () => {
      window.removeEventListener("resize", resize);
      cancelAnimationFrame(animation);
    };
  }, [processes]);

  return (
    <canvas
      className="wave-canvas"
      ref={canvasRef}
      aria-label="Process activity map"
      onClick={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        const y = event.clientY - rect.top;
        const hit = hitRowsRef.current.find((row) => y >= row.top && y <= row.bottom);
        if (hit) onSelect(hit.process);
      }}
    />
  );
}

function roundedRect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  const r = Math.min(radius, width / 2, height / 2);
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + width, y, x + width, y + height, r);
  context.arcTo(x + width, y + height, x, y + height, r);
  context.arcTo(x, y + height, x, y, r);
  context.arcTo(x, y, x + width, y, r);
  context.closePath();
}
