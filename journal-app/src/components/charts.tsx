// 轻量 SVG 图表：折线（心情/精力，同一 1–5 刻度）与柱状（睡眠）。带悬停提示。
import { useRef, useState } from 'preact/hooks';
import { friendlyDate } from '../lib/dates';

const W = 640;
const PAD = { l: 26, r: 34, t: 12, b: 24 };

interface Series {
  name: string;
  color: string; // CSS 变量
  values: (number | undefined)[];
}

function useHover(n: number) {
  const ref = useRef<SVGSVGElement>(null);
  const [idx, setIdx] = useState<number | null>(null);
  const onMove = (e: PointerEvent) => {
    const svg = ref.current;
    if (!svg || n === 0) return;
    const rect = svg.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W;
    const step = (W - PAD.l - PAD.r) / Math.max(1, n - 1);
    setIdx(Math.max(0, Math.min(n - 1, Math.round((x - PAD.l) / step))));
  };
  return { ref, idx, onMove, onLeave: () => setIdx(null) };
}

function xLabels(dates: string[]): number[] {
  const n = dates.length;
  if (n <= 7) return dates.map((_, i) => i);
  const k = n <= 31 ? 7 : 6;
  return Array.from({ length: k }, (_, i) => Math.round((i * (n - 1)) / (k - 1)));
}
const short = (d: string) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;

export function LineChart({ dates, series, height = 190, min = 1, max = 5 }: { dates: string[]; series: Series[]; height?: number; min?: number; max?: number }) {
  const n = dates.length;
  const { ref, idx, onMove, onLeave } = useHover(n);
  const x = (i: number) => PAD.l + (n <= 1 ? 0 : (i * (W - PAD.l - PAD.r)) / (n - 1));
  const y = (v: number) => PAD.t + ((max - v) * (height - PAD.t - PAD.b)) / (max - min);
  const markers = n <= 31;
  return (
    <div class="chart">
      <svg ref={ref} viewBox={`0 0 ${W} ${height}`} onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={onLeave} role="img" aria-label="心情与精力趋势">
        {[1, 2, 3, 4, 5].map((v) => (
          <g>
            <line class="grid" x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} />
            <text class="axis-label" x={PAD.l - 8} y={y(v) + 4} text-anchor="end">
              {v}
            </text>
          </g>
        ))}
        {xLabels(dates).map((i) => (
          <text class="axis-label" x={x(i)} y={height - 6} text-anchor="middle">
            {short(dates[i])}
          </text>
        ))}
        {idx !== null && <line x1={x(idx)} x2={x(idx)} y1={PAD.t} y2={height - PAD.b} stroke="var(--muted)" stroke-dasharray="3 3" />}
        {series.map((s) => {
          let d = '';
          let pen = false;
          s.values.forEach((v, i) => {
            if (v === undefined) return (pen = false);
            d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
            pen = true;
          });
          const lastI = s.values.map((v, i) => (v === undefined ? -1 : i)).filter((i) => i >= 0).pop();
          return (
            <g>
              <path d={d} fill="none" stroke={s.color} stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
              {s.values.map((v, i) =>
                v !== undefined && (markers || i === idx) ? (
                  <circle cx={x(i)} cy={y(v)} r={i === idx ? 5 : 3.5} fill={s.color} stroke="var(--card)" stroke-width="2" />
                ) : null,
              )}
              {lastI !== undefined && (
                <text x={x(lastI) + 8} y={y(s.values[lastI]!) + 4} font-size="11" fill="var(--text-2)">
                  {s.name}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {idx !== null && (
        <div class="tip" style={`left:${(x(idx) / W) * 100}%;top:${(PAD.t / height) * 100}%`}>
          <b>{friendlyDate(dates[idx])}</b>
          {series.map((s) => (
            <div>
              {s.name}：{s.values[idx] ?? '—'}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function BarChart({ dates, values, color, unit, height = 150 }: { dates: string[]; values: (number | undefined)[]; color: string; unit: string; height?: number }) {
  const n = dates.length;
  const { ref, idx, onMove, onLeave } = useHover(n);
  const max = Math.max(10, ...values.filter((v): v is number => v !== undefined));
  const step = (W - PAD.l - PAD.r) / Math.max(1, n - 1);
  const bw = Math.max(2, Math.min(22, step - 2));
  const x = (i: number) => PAD.l + i * step;
  const y = (v: number) => PAD.t + ((max - v) * (height - PAD.t - PAD.b)) / max;
  const ticks = [0, 4, 8].filter((t) => t <= max);
  return (
    <div class="chart">
      <svg ref={ref} viewBox={`0 0 ${W} ${height}`} onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={onLeave} role="img" aria-label="睡眠时长">
        {ticks.map((t) => (
          <g>
            <line class="grid" x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} />
            <text class="axis-label" x={PAD.l - 8} y={y(t) + 4} text-anchor="end">
              {t}
            </text>
          </g>
        ))}
        <line x1={PAD.l} x2={W - PAD.r} y1={y(7)} y2={y(7)} stroke="var(--muted)" stroke-dasharray="4 4" />
        <text class="axis-label" x={W - PAD.r + 4} y={y(7) + 4}>
          7h
        </text>
        {values.map((v, i) => {
          if (v === undefined || v <= 0) return null;
          const top = y(v);
          const bottom = y(0);
          const r = Math.min(4, bw / 2);
          const x0 = x(i) - bw / 2;
          return (
            <path
              d={`M${x0},${bottom}V${top + r}Q${x0},${top} ${x0 + r},${top}H${x0 + bw - r}Q${x0 + bw},${top} ${x0 + bw},${top + r}V${bottom}Z`}
              fill={color}
              opacity={idx === null || idx === i ? 1 : 0.55}
            />
          );
        })}
        {xLabels(dates).map((i) => (
          <text class="axis-label" x={x(i)} y={height - 6} text-anchor="middle">
            {short(dates[i])}
          </text>
        ))}
      </svg>
      {idx !== null && (
        <div class="tip" style={`left:${(x(idx) / W) * 100}%;top:${(PAD.t / height) * 100}%`}>
          <b>{friendlyDate(dates[idx])}</b>
          <div>{values[idx] !== undefined ? `${values[idx]} ${unit}` : '未记录'}</div>
        </div>
      )}
    </div>
  );
}
