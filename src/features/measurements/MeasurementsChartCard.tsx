import { LineChart as LineChartIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { calculateWeightMovingAverage7d } from '../../domain/calculations';
import {
  formatSpanishDateLabel,
  shiftDateKey,
} from '../../domain/logicalDate';
import type { BodyMeasurement } from '../../domain/types';

export type MeasurementPeriodKey =
  | '7d'
  | '15d'
  | '1m'
  | '3m'
  | '6m'
  | '1y'
  | 'all';

type MeasurementMetricKey =
  | 'weightKg'
  | 'bodyFatPct'
  | 'waistCm'
  | 'bicepsCm'
  | 'muscleMassKg'
  | 'skeletalMuscleKg'
  | 'bodyWaterPct'
  | 'visceralFat'
  | 'bmi'
  | 'bodyScore';

interface PeriodOption {
  key: MeasurementPeriodKey;
  label: string;
  days: number | null;
}

const PERIOD_OPTIONS: ReadonlyArray<PeriodOption> = [
  { key: '7d', label: 'Semana', days: 7 },
  { key: '15d', label: '15 días', days: 15 },
  { key: '1m', label: 'Mes', days: 30 },
  { key: '3m', label: '3 meses', days: 90 },
  { key: '6m', label: '6 meses', days: 180 },
  { key: '1y', label: 'Año', days: 365 },
  { key: 'all', label: 'Todo', days: null },
];

interface MetricConfig {
  key: MeasurementMetricKey;
  label: string;
  unit: string;
  color: string;
  /** True when going down is positive (e.g. weight, body fat, waist, visceral fat) */
  lowerIsBetter: boolean;
  alwaysShow: boolean;
  decimals: number;
}

const METRIC_CONFIGS: ReadonlyArray<MetricConfig> = [
  {
    key: 'weightKg',
    label: 'Peso',
    unit: 'kg',
    color: '#10b981',
    lowerIsBetter: true,
    alwaysShow: true,
    decimals: 1,
  },
  {
    key: 'bodyFatPct',
    label: '% Grasa',
    unit: '%',
    color: '#f59e0b',
    lowerIsBetter: true,
    alwaysShow: true,
    decimals: 1,
  },
  {
    key: 'waistCm',
    label: 'Cintura',
    unit: 'cm',
    color: '#38bdf8',
    lowerIsBetter: true,
    alwaysShow: true,
    decimals: 1,
  },
  {
    key: 'bicepsCm',
    label: 'Bíceps',
    unit: 'cm',
    color: '#a78bfa',
    lowerIsBetter: false,
    alwaysShow: true,
    decimals: 1,
  },
  {
    key: 'muscleMassKg',
    label: 'Masa musc.',
    unit: 'kg',
    color: '#34d399',
    lowerIsBetter: false,
    alwaysShow: false,
    decimals: 1,
  },
  {
    key: 'skeletalMuscleKg',
    label: 'Músc. esq.',
    unit: 'kg',
    color: '#2dd4bf',
    lowerIsBetter: false,
    alwaysShow: false,
    decimals: 1,
  },
  {
    key: 'bodyWaterPct',
    label: '% Agua',
    unit: '%',
    color: '#60a5fa',
    lowerIsBetter: false,
    alwaysShow: false,
    decimals: 1,
  },
  {
    key: 'visceralFat',
    label: 'Visceral',
    unit: '',
    color: '#fb7185',
    lowerIsBetter: true,
    alwaysShow: false,
    decimals: 1,
  },
  {
    key: 'bmi',
    label: 'IMC',
    unit: '',
    color: '#facc15',
    lowerIsBetter: true,
    alwaysShow: false,
    decimals: 1,
  },
  {
    key: 'bodyScore',
    label: 'Puntuación',
    unit: 'pts',
    color: '#4ade80',
    lowerIsBetter: false,
    alwaysShow: false,
    decimals: 0,
  },
];

interface ChartDatum {
  date: string;
  shortDate: string;
  value: number;
  ma7?: number;
}

interface MeasurementsChartCardProps {
  measurements: BodyMeasurement[];
  logicalToday: string;
}

function formatAxisDate(dateKey: string, period: MeasurementPeriodKey): string {
  const [y, m, d] = dateKey.split('-');
  if (!y || !m || !d) return dateKey;
  if (period === '1y' || period === 'all') {
    return `${d}/${m}/${y.slice(2)}`;
  }
  return `${d}/${m}`;
}

function getMetricValue(
  m: BodyMeasurement,
  metric: MeasurementMetricKey,
): number | undefined {
  if (metric === 'bodyFatPct') {
    return m.bodyFatPct ?? m.navyBodyFatPct;
  }
  const v = m[metric];
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

export function MeasurementsChartCard({
  measurements,
  logicalToday,
}: MeasurementsChartCardProps) {
  const [period, setPeriod] = useState<MeasurementPeriodKey>('1m');
  const [metric, setMetric] = useState<MeasurementMetricKey>('weightKg');

  const availableMetrics = useMemo(() => {
    return METRIC_CONFIGS.filter((cfg) => {
      if (cfg.alwaysShow) return true;
      return measurements.some((m) => getMetricValue(m, cfg.key) !== undefined);
    });
  }, [measurements]);

  const activeMetric =
    availableMetrics.find((m) => m.key === metric) ?? METRIC_CONFIGS[0];

  // Compute 7-day moving average across full history so window edges stay accurate
  const ma7Map = useMemo(() => {
    const maList = calculateWeightMovingAverage7d(measurements);
    const map = new Map<string, number>();
    for (const pt of maList) {
      map.set(pt.date, pt.movingAvg7d);
    }
    return map;
  }, [measurements]);

  // Deduplicate by date (keep latest createdAt per day) sorted chronologically
  const dailyMeasurements = useMemo(() => {
    const sorted = [...measurements].sort((a, b) => {
      const cmp = a.date.localeCompare(b.date);
      return cmp !== 0 ? cmp : a.createdAt.localeCompare(b.createdAt);
    });
    const byDate = new Map<string, BodyMeasurement>();
    for (const m of sorted) {
      byDate.set(m.date, m);
    }
    return Array.from(byDate.values()).sort((a, b) =>
      a.date.localeCompare(b.date),
    );
  }, [measurements]);

  const periodOption =
    PERIOD_OPTIONS.find((p) => p.key === period) ?? PERIOD_OPTIONS[2];

  const startDate = useMemo(() => {
    if (periodOption.days === null) return null;
    return shiftDateKey(logicalToday, -(periodOption.days - 1));
  }, [logicalToday, periodOption.days]);

  const chartData = useMemo<ChartDatum[]>(() => {
    const points: ChartDatum[] = [];
    for (const m of dailyMeasurements) {
      if (startDate && m.date < startDate) continue;
      const val = getMetricValue(m, activeMetric.key);
      if (val === undefined) continue;
      points.push({
        date: m.date,
        shortDate: formatAxisDate(m.date, period),
        value: Number(val.toFixed(2)),
        ma7:
          activeMetric.key === 'weightKg' ? ma7Map.get(m.date) : undefined,
      });
    }
    return points;
  }, [dailyMeasurements, startDate, activeMetric.key, period, ma7Map]);

  const hasAnyForMetric = useMemo(
    () =>
      dailyMeasurements.some(
        (m) => getMetricValue(m, activeMetric.key) !== undefined,
      ),
    [dailyMeasurements, activeMetric.key],
  );

  const summary = useMemo(() => {
    if (chartData.length === 0) return null;
    const first = chartData[0].value;
    const last = chartData[chartData.length - 1].value;
    const delta = Number((last - first).toFixed(2));
    const vals = chartData.map((d) => d.value);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    return { first, last, delta, min, max };
  }, [chartData]);

  const yDomain = useMemo<[number, number] | ['auto', 'auto']>(() => {
    if (chartData.length === 0) return ['auto', 'auto'];
    const allVals: number[] = [];
    for (const d of chartData) {
      allVals.push(d.value);
      if (d.ma7 !== undefined) allVals.push(d.ma7);
    }
    const min = Math.min(...allVals);
    const max = Math.max(...allVals);
    const span = max - min;
    const pad = span < 0.5 ? 0.5 : Number((span * 0.18).toFixed(2));
    return [
      Number(Math.max(0, min - pad).toFixed(1)),
      Number((max + pad).toFixed(1)),
    ];
  }, [chartData]);

  const unitSuffix = activeMetric.unit ? ` ${activeMetric.unit}` : '';
  const deltaPositiveGood =
    summary !== null
      ? activeMetric.lowerIsBetter
        ? summary.delta <= 0
        : summary.delta >= 0
      : true;

  const gradientId = `meas-grad-${activeMetric.key}`;

  return (
    <section className="rounded-2xl border border-zinc-800 bg-zinc-900/80 p-3.5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-sm font-bold text-zinc-100">
          <LineChartIcon className="h-4 w-4 text-emerald-400" />
          Evolución de medidas
        </h2>
        <span className="text-[11px] font-medium tabular-nums text-zinc-400">
          {chartData.length}{' '}
          {chartData.length === 1 ? 'registro' : 'registros'}
        </span>
      </div>

      {/* Time-Range Filter: Semana, 15 días, Mes, 3 meses, 6 meses, Año, Todo */}
      <div
        role="tablist"
        aria-label="Filtro de período de medidas"
        className="mt-2.5 flex flex-wrap gap-1 rounded-xl bg-zinc-950 p-1"
      >
        {PERIOD_OPTIONS.map((opt) => {
          const active = opt.key === period;
          return (
            <button
              key={opt.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setPeriod(opt.key)}
              className={`min-w-[calc(25%-0.25rem)] flex-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition-colors active:scale-95 ${
                active
                  ? 'bg-emerald-500 text-zinc-950'
                  : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Metric Selector Pills */}
      <div className="mt-2.5 flex gap-1.5 overflow-x-auto pb-1">
        {availableMetrics.map((m) => {
          const active = m.key === activeMetric.key;
          return (
            <button
              key={m.key}
              type="button"
              onClick={() => setMetric(m.key)}
              className={`flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                active
                  ? 'border-zinc-600 bg-zinc-800 text-zinc-50'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: m.color }}
              />
              {m.label}
            </button>
          );
        })}
      </div>

      {/* Period Stats Summary */}
      {summary && (
        <div className="mt-2.5 grid grid-cols-3 gap-1.5 text-center text-xs">
          <div className="rounded-xl bg-zinc-950 px-2 py-1.5">
            <span className="block text-[10px] text-zinc-400">Cambio</span>
            <p
              className={`text-xs font-extrabold tabular-nums ${
                summary.delta === 0
                  ? 'text-zinc-200'
                  : deltaPositiveGood
                    ? 'text-emerald-400'
                    : 'text-amber-400'
              }`}
            >
              {summary.delta > 0 ? '+' : ''}
              {summary.delta.toFixed(activeMetric.decimals)}
              {unitSuffix}
            </p>
          </div>
          <div className="rounded-xl bg-zinc-950 px-2 py-1.5">
            <span className="block text-[10px] text-zinc-400">Mínimo</span>
            <p className="text-xs font-bold tabular-nums text-zinc-100">
              {summary.min.toFixed(activeMetric.decimals)}
              {unitSuffix}
            </p>
          </div>
          <div className="rounded-xl bg-zinc-950 px-2 py-1.5">
            <span className="block text-[10px] text-zinc-400">Máximo</span>
            <p className="text-xs font-bold tabular-nums text-zinc-100">
              {summary.max.toFixed(activeMetric.decimals)}
              {unitSuffix}
            </p>
          </div>
        </div>
      )}

      {/* Chart Area */}
      {chartData.length === 0 ? (
        <div className="mt-3 flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-800 bg-zinc-950/60 px-4 py-7 text-center">
          <p className="text-xs font-medium text-zinc-400">
            Sin datos de {activeMetric.label.toLowerCase()} en{' '}
            {periodOption.label.toLowerCase()}.
          </p>
          {hasAnyForMetric && period !== 'all' && (
            <button
              type="button"
              onClick={() => setPeriod('all')}
              className="mt-2.5 rounded-lg bg-emerald-500/15 px-3 py-1.5 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/25"
            >
              Ver todo el historial
            </button>
          )}
        </div>
      ) : (
        <div className="mt-3">
          <div className="h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={chartData}
                margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
              >
                <defs>
                  <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                    <stop
                      offset="5%"
                      stopColor={activeMetric.color}
                      stopOpacity={0.32}
                    />
                    <stop
                      offset="95%"
                      stopColor={activeMetric.color}
                      stopOpacity={0.02}
                    />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  stroke="#27272a"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="shortDate"
                  stroke="#71717a"
                  tick={{ fill: '#a1a1aa', fontSize: 10 }}
                  tickLine={false}
                  axisLine={{ stroke: '#27272a' }}
                  minTickGap={18}
                />
                <YAxis
                  domain={yDomain}
                  stroke="#71717a"
                  tick={{ fill: '#a1a1aa', fontSize: 10 }}
                  tickLine={false}
                  axisLine={false}
                  width={48}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#09090b',
                    borderColor: '#27272a',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: '#fafafa',
                  }}
                  labelFormatter={(_label, payload) => {
                    const row = payload?.[0]?.payload as ChartDatum | undefined;
                    return row ? formatSpanishDateLabel(row.date) : '';
                  }}
                  formatter={(value, name) => {
                    const num =
                      typeof value === 'number' ? value : Number(value);
                    const formatted = Number.isFinite(num)
                      ? `${num.toFixed(activeMetric.decimals)}${unitSuffix}`
                      : '—';
                    if (name === 'ma7') {
                      return [formatted, 'Media móvil 7d'];
                    }
                    return [formatted, activeMetric.label];
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="value"
                  name={activeMetric.label}
                  stroke={activeMetric.color}
                  strokeWidth={2.5}
                  fill={`url(#${gradientId})`}
                  dot={{
                    r: chartData.length <= 20 ? 3.5 : 2,
                    fill: activeMetric.color,
                    stroke: '#09090b',
                    strokeWidth: 1.5,
                  }}
                  activeDot={{ r: 5, fill: activeMetric.color }}
                />
                {activeMetric.key === 'weightKg' && chartData.length >= 2 && (
                  <Line
                    type="monotone"
                    dataKey="ma7"
                    name="ma7"
                    stroke="#38bdf8"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                    dot={false}
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          {activeMetric.key === 'weightKg' && chartData.length >= 2 && (
            <div className="mt-1.5 flex items-center justify-center gap-4 text-[10px] text-zinc-400">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                Peso diario
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-0.5 w-3.5 border-t-2 border-dashed border-sky-400" />
                Media móvil 7d
              </span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
