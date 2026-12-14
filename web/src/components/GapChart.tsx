import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { HistoryRange, MarketState, Snapshot } from '@server/types';
import { formatBps, gapLabel, marketStateLabel } from '../format';
import styles from './GapChart.module.css';


const HEIGHT = 240;
const M = { top: 22, right: 64, bottom: 24, left: 40 };
const MAX_JOIN_GAP_SEC = 10 * 60;
const STEPS = [5, 10, 20, 25, 50, 100, 200, 500, 1000];
const KEY_JUMP = 12;
const MIN_TICK_SPACING_PX = 48;

const RANGE: Record<HistoryRange, { tickHours: number; tableEverySec: number; tableLabel: string; tick: Intl.DateTimeFormat; tip: Intl.DateTimeFormat }> = {
  '24h': {
    tickHours: 4,
    tableEverySec: 3600,
    tableLabel: 'Show hourly values as a table',
    tick: new Intl.DateTimeFormat(undefined, { hour: 'numeric' }),
    tip: new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }),
  },
  '7d': {
    tickHours: 24,
    tableEverySec: 6 * 3600,
    tableLabel: 'Show 6-hourly values as a table',
    tick: new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric' }),
    tip: new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }),
  },
};

const bpsText = (bps: number) => `${formatBps(bps)} bps`;

function timeTicks(fromSec: number, toSec: number, everyHours: number): number[] {
  const d = new Date(fromSec * 1000);
  d.setMinutes(0, 0, 0);
  while (d.getTime() / 1000 < fromSec || d.getHours() % everyHours !== 0) d.setHours(d.getHours() + 1);
  const ticks: number[] = [];
  for (; d.getTime() / 1000 <= toSec; d.setHours(d.getHours() + everyHours)) ticks.push(d.getTime() / 1000);
  return ticks;
}

function sessionRuns(points: Snapshot[]): { state: MarketState | null; from: number; to: number }[] {
  const runs: { state: MarketState | null; from: number; to: number }[] = [];
  for (let i = 0; i < points.length; i++) {
    const last = runs.at(-1);
    if (last && last.state === points[i].marketState) continue;
    if (last) last.to = points[i].ts;
    runs.push({ state: points[i].marketState, from: points[i].ts, to: points[i].ts });
  }
  const last = runs.at(-1);
  if (last) last.to = points[points.length - 1].ts;
  return runs;
}

function tableRows(points: Snapshot[], everySec: number): Snapshot[] {
  const rows: Snapshot[] = [];
  for (let i = points.length - 1; i >= 0; i--) {
    const prev = rows.at(-1);
    if (!prev || prev.ts - points[i].ts >= everySec) rows.push(points[i]);
  }
  return rows;
}

export function GapChart({ points, range }: { points: Snapshot[]; range: HistoryRange }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(wrap);
    return () => observer.disconnect();
  }, []);

  const cfg = RANGE[range];
  const values = points.flatMap((p) => (p.gapBps === null ? [] : [p.gapBps]));

  let lo = Math.min(0, ...values);
  let hi = Math.max(0, ...values);
  const step = STEPS.find((s) => (hi - lo) / s <= 5) ?? 2000;
  lo = Math.floor(lo / step) * step;
  hi = Math.ceil(hi / step) * step;
  if (hi === lo) hi = lo + step;

  const t0 = points[0].ts;
  const t1 = points[points.length - 1].ts;
  const plotW = Math.max(0, width - M.left - M.right);
  const x = (ts: number) => (t1 === t0 ? M.left + plotW / 2 : M.left + ((ts - t0) / (t1 - t0)) * plotW);
  const y = (v: number) => M.top + ((hi - v) / (hi - lo)) * (HEIGHT - M.top - M.bottom);

  let path = '';
  points.forEach((p, i) => {
    if (p.gapBps === null) return;
    const prev = points[i - 1];
    const joined = prev !== undefined && prev.gapBps !== null && p.ts - prev.ts <= MAX_JOIN_GAP_SEC;
    path += `${joined ? 'L' : 'M'}${x(p.ts).toFixed(1)},${y(p.gapBps).toFixed(1)}`;
  });

  let ticks = timeTicks(t0, t1, cfg.tickHours);
  if (ticks.length > 0 && plotW / ticks.length < MIN_TICK_SPACING_PX) ticks = ticks.filter((_, i) => i % 2 === 0);

  const gridValues: number[] = [];
  for (let v = lo; v <= hi; v += step) gridValues.push(v);

  const lastIndex = points.findLastIndex((p) => p.gapBps !== null);
  const last = points[lastIndex];
  const lastGap = values[values.length - 1];

  const show = (i: number) => setActive(Math.max(0, Math.min(points.length - 1, i)));
  const hide = () => setActive(null);

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ts = t0 + ((e.clientX - rect.left - M.left) / plotW) * (t1 - t0);
    let best = 0;
    for (let i = 1; i < points.length; i++) {
      if (Math.abs(points[i].ts - ts) < Math.abs(points[best].ts - ts)) best = i;
    }
    show(best);
  };

  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    const from = active ?? lastIndex;
    const jump = e.shiftKey ? KEY_JUMP : 1;
    if (e.key === 'ArrowLeft') show(from - jump);
    else if (e.key === 'ArrowRight') show(from + jump);
    else if (e.key === 'Home') show(0);
    else if (e.key === 'End') show(points.length - 1);
    else if (e.key === 'Escape') hide();
    else return;
    e.preventDefault();
  };

  const point = active === null ? null : points[active];
  let tipText = '';
  if (point) {
    const gap = point.gapBps === null ? 'no reference' : `${bpsText(point.gapBps)} · ${gapLabel(point.gapBps, point.gapKind)}`;
    tipText = `${cfg.tip.format(point.ts * 1000)} · ${marketStateLabel(point.marketState)} · ${gap}`;
  }

  const summary =
    `Line chart of the gap over the last ${range === '24h' ? '24 hours' : '7 days'}. ` +
    `Latest ${bpsText(lastGap)}. Range ${bpsText(Math.min(...values))} to ${bpsText(Math.max(...values))}. ` +
    'Use the left and right arrow keys to read values.';

  return (
    <>
      <div className={styles.wrap} ref={wrapRef}>
        {width > 0 && (
          <svg
            className={styles.chart}
            viewBox={`0 0 ${width} ${HEIGHT}`}
            width={width}
            height={HEIGHT}
            role="img"
            aria-label={summary}
            tabIndex={0}
            onPointerMove={onPointerMove}
            onPointerLeave={hide}
            onFocus={() => show(active ?? lastIndex)}
            onBlur={hide}
            onKeyDown={onKeyDown}
          >
            {sessionRuns(points)
              .filter((run) => run.state !== 'open')
              .map((run) => {
                const x0 = x(run.from);
                const bandW = Math.max(0, x(run.to) - x0);
                const label = marketStateLabel(run.state);
                const fits = label.length * 6.2 + 12 < bandW;
                return (
                  <g key={run.from}>
                    <rect className={styles.band} x={x0} y={M.top} width={bandW} height={HEIGHT - M.top - M.bottom} />
                    {fits && <text className={styles.bandLabel} x={x0 + 6} y={M.top - 8}>{label}</text>}
                  </g>
                );
              })}
            {gridValues.map((v) => (
              <g key={v}>
                <line className={v === 0 ? styles.zero : styles.gridLine} x1={M.left} x2={width - M.right} y1={y(v)} y2={y(v)} />
                <text className={styles.tick} x={M.left - 8} y={y(v) + 4} textAnchor="end">{v === 0 ? '0' : formatBps(v)}</text>
              </g>
            ))}
            {ticks.map((ts) => (
              <text key={ts} className={styles.tick} x={x(ts)} y={HEIGHT - 6} textAnchor="middle">{cfg.tick.format(ts * 1000)}</text>
            ))}
            <path className={styles.series} d={path} />
            <circle className={styles.dot} cx={x(last.ts)} cy={y(lastGap)} r={4} />
            <text className={styles.endLabel} x={x(last.ts) + 8} y={y(lastGap) + 4}>{bpsText(lastGap)}</text>
            {point && (
              <g>
                <line className={styles.cross} x1={x(point.ts)} x2={x(point.ts)} y1={M.top} y2={HEIGHT - M.bottom} />
                {point.gapBps !== null && <circle className={styles.dot} cx={x(point.ts)} cy={y(point.gapBps)} r={4} />}
              </g>
            )}
          </svg>
        )}
        {point && (
          <div
            className={styles.tip}
            aria-hidden="true"
            style={{
              left: Math.min(Math.max(x(point.ts), 120), width - 120),
              top: point.gapBps === null ? M.top : Math.max(0, y(point.gapBps) - 40),
            }}
          >
            {tipText}
          </div>
        )}
        <p className="sr-only" aria-live="polite">{tipText}</p>
      </div>

      <details className={styles.asTable}>
        <summary>{cfg.tableLabel}</summary>
        <table>
          <thead>
            <tr>
              <th scope="col">Time (your time)</th>
              <th scope="col">Session</th>
              <th scope="col" className="num">Gap</th>
            </tr>
          </thead>
          <tbody>
            {tableRows(points, cfg.tableEverySec).map((p) => (
              <tr key={p.ts}>
                <td className="mono">{cfg.tip.format(p.ts * 1000)}</td>
                <td>{marketStateLabel(p.marketState)}</td>
                <td className="num mono">{p.gapBps === null ? '—' : bpsText(p.gapBps)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}
