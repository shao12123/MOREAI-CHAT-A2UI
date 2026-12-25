/**
 * MoreAI 对话里的内容组件。布局组件在 layout.tsx。
 * genui 只编译正文里的少量标签，没有独立数据模型，也没有 Chart / DataTable，所以这里按 A2UI 目录另画。
 * 目录项由 A2UI 工厂创建，不是函数组件，刷新规则按文件豁免。
 */
/* eslint-disable react-refresh/only-export-components */
import { Fragment, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useTheme } from 'next-themes';
import { z } from 'zod';
import type { EChartsCoreOption } from 'echarts/core';

import { createComponentImplementation } from '@a2ui/react';
import { CommonSchemas } from '@a2ui/web_core/v1_0';

import { EChartView } from '@/components/charts/echart-view';
import { cn } from '@/lib/utils';
import { getOverviewChartTheme } from '@/pages/Dashboard/Overview/charts/overview-echart-options';

import { stackClass } from './layout';

const GAP = {
  1: 'gap-1',
  2: 'gap-2',
  3: 'gap-3',
  4: 'gap-4',
} as const;

function gapClass(value: unknown): string {
  if (value === 1 || value === 2 || value === 3 || value === 4) return GAP[value];
  return GAP[4];
}

function textOf(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function childId(child: unknown): string | null {
  if (typeof child === 'string' && child.trim()) return child;
  if (child && typeof child === 'object' && 'id' in child) {
    const id = (child as { id: unknown }).id;
    if (typeof id === 'string' && id.trim()) return id;
  }
  return null;
}

function ChildList({ items, buildChild }: { items: unknown; buildChild: (id: string) => ReactNode }) {
  if (!Array.isArray(items)) return null;
  return (
    <>
      {items.map((child) => {
        const id = childId(child);
        if (!id) return null;
        return <Fragment key={id}>{buildChild(id)}</Fragment>;
      })}
    </>
  );
}

const ColumnApi = {
  name: 'Column',
  schema: z.object({
    children: CommonSchemas.ChildList,
    gap: CommonSchemas.DynamicNumber.optional(),
    alignment: z.enum(['start', 'center', 'end', 'stretch']).optional(),
    distribution: z.enum(['start', 'center', 'end', 'spaceBetween']).optional(),
  }),
};

export const ColumnView = createComponentImplementation(ColumnApi, ({ props, buildChild }) => (
  <div className={stackClass('column', props.gap, props.alignment, props.distribution)}>
    <ChildList items={props.children} buildChild={buildChild} />
  </div>
));

const GridApi = {
  name: 'Grid',
  schema: z.object({
    children: CommonSchemas.ChildList,
    columns: CommonSchemas.DynamicNumber,
    gap: CommonSchemas.DynamicNumber.optional(),
  }),
};

export const GridView = createComponentImplementation(GridApi, ({ props, buildChild }) => {
  const min = props.columns >= 4 ? '11rem' : '16rem';
  return (
    <div
      className={cn('grid min-w-0', gapClass(props.gap))}
      style={{ gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, ${min}), 1fr))` }}
    >
      <ChildList items={props.children} buildChild={buildChild} />
    </div>
  );
});

const HeadingApi = {
  name: 'Heading',
  schema: z.object({
    text: CommonSchemas.DynamicString,
    eyebrow: CommonSchemas.DynamicString.optional(),
    subtitle: CommonSchemas.DynamicString.optional(),
  }),
};

export const HeadingView = createComponentImplementation(HeadingApi, ({ props }) => (
  <div className="min-w-0">
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <h2 className="a2ui-title-large min-w-0">{textOf(props.text)}</h2>
      {textOf(props.eyebrow) ? (
        <span className="text-bodySmall text-muted-foreground">{textOf(props.eyebrow)}</span>
      ) : null}
    </div>
    {textOf(props.subtitle) ? (
      <p className="text-bodySmall text-muted-foreground mt-1">{textOf(props.subtitle)}</p>
    ) : null}
  </div>
));

const TONE = {
  positive: 'text-success',
  negative: 'text-destructive',
  accent: 'text-brand',
  neutral: 'text-muted-foreground',
} as const;

type Tone = keyof typeof TONE;

function toneOf(value: unknown): Tone {
  if (value === 'positive' || value === 'negative' || value === 'accent' || value === 'neutral') return value;
  return 'neutral';
}

const StatApi = {
  name: 'Stat',
  schema: z.object({
    label: CommonSchemas.DynamicString,
    value: CommonSchemas.DynamicString,
    delta: CommonSchemas.DynamicString.optional(),
    caption: CommonSchemas.DynamicString.optional(),
    tone: z.enum(['positive', 'negative', 'accent', 'neutral']).optional(),
  }),
};

export const StatView = createComponentImplementation(StatApi, ({ props }) => (
  <div className="min-w-0">
    <div className="text-bodySmall text-muted-foreground">{textOf(props.label)}</div>
    <div className="a2ui-title-large mt-1">{textOf(props.value)}</div>
    {textOf(props.delta) ? (
      <div className={cn('text-bodySmall mt-1 font-medium', TONE[toneOf(props.tone)])}>{textOf(props.delta)}</div>
    ) : null}
    {textOf(props.caption) ? (
      <div className="text-bodySmall text-muted-foreground mt-0.5">{textOf(props.caption)}</div>
    ) : null}
  </div>
));

interface ChartSeries {
  name: string;
  values: number[];
}

function readCategories(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

function readSeries(value: unknown): ChartSeries[] {
  if (!Array.isArray(value)) return [];
  const series: ChartSeries[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const name = textOf(record.name);
    if (!name || !Array.isArray(record.values)) continue;
    const values = record.values.filter(
      (point): point is number => typeof point === 'number' && Number.isFinite(point),
    );
    if (values.length === 0 || values.length !== record.values.length) continue;
    series.push({ name, values });
  }
  return series;
}

function formatAxis(value: number, unit: string): string {
  if (unit === '$' || unit === 'USD') return `$${value}`;
  if (!unit) return String(value);
  return `${value}${unit}`;
}

function barOption(
  categories: string[],
  series: ChartSeries[],
  colors: string[],
  theme: ReturnType<typeof getOverviewChartTheme>,
  narrow: boolean,
  unit: string,
): EChartsCoreOption {
  return {
    color: colors,
    animationDuration: 400,
    tooltip: {
      trigger: 'axis',
      backgroundColor: theme.tooltipBg,
      borderColor: theme.tooltipBorder,
      borderWidth: 1,
      textStyle: { color: theme.tooltipText, fontSize: 12 },
    },
    legend: { show: false },
    grid: { left: 4, right: 8, top: 12, bottom: narrow ? 8 : 0, containLabel: true },
    xAxis: {
      type: 'category',
      data: categories,
      axisTick: { show: false },
      axisLine: { lineStyle: { color: theme.axisLine } },
      axisLabel: { color: theme.axisText, fontSize: 11, interval: 0, rotate: narrow ? 28 : 0 },
    },
    yAxis: {
      type: 'value',
      axisLabel: {
        color: theme.axisText,
        fontSize: 11,
        formatter: (value: number) => formatAxis(value, unit),
      },
      splitLine: { lineStyle: { color: theme.splitLine } },
    },
    series: series.map((item) => ({
      name: item.name,
      type: 'bar',
      data: item.values,
      barMaxWidth: 16,
      itemStyle: { borderRadius: [3, 3, 0, 0] },
    })),
  };
}

function lineOption(
  categories: string[],
  series: ChartSeries[],
  colors: string[],
  theme: ReturnType<typeof getOverviewChartTheme>,
  unit: string,
  area: boolean,
): EChartsCoreOption {
  return {
    color: colors,
    animationDuration: 400,
    tooltip: {
      trigger: 'axis',
      backgroundColor: theme.tooltipBg,
      borderColor: theme.tooltipBorder,
      borderWidth: 1,
      textStyle: { color: theme.tooltipText, fontSize: 12 },
    },
    legend: { show: false },
    grid: { left: 4, right: 8, top: 12, bottom: 0, containLabel: true },
    xAxis: {
      type: 'category',
      data: categories,
      axisTick: { show: false },
      axisLine: { lineStyle: { color: theme.axisLine } },
      axisLabel: { color: theme.axisText, fontSize: 11 },
    },
    yAxis: {
      type: 'value',
      axisLabel: {
        color: theme.axisText,
        fontSize: 11,
        formatter: (value: number) => formatAxis(value, unit),
      },
      splitLine: { lineStyle: { color: theme.splitLine } },
    },
    series: series.map((item) => ({
      name: item.name,
      type: 'line',
      data: item.values,
      smooth: true,
      showSymbol: categories.length < 8,
      areaStyle: area ? { opacity: 0.16 } : undefined,
    })),
  };
}

function pieOption(
  categories: string[],
  values: number[],
  colors: string[],
  theme: ReturnType<typeof getOverviewChartTheme>,
  donut: boolean,
): EChartsCoreOption {
  return {
    color: colors,
    animationDuration: 400,
    tooltip: {
      trigger: 'item',
      backgroundColor: theme.tooltipBg,
      borderColor: theme.tooltipBorder,
      borderWidth: 1,
      textStyle: { color: theme.tooltipText, fontSize: 12 },
    },
    series: [
      {
        type: 'pie',
        radius: donut ? ['48%', '72%'] : '72%',
        data: categories.map((name, index) => ({ name, value: values[index] ?? 0 })),
        label: { color: theme.axisText, fontSize: 11 },
      },
    ],
  };
}

const CHART_TYPES = ['bar', 'line', 'area', 'pie'] as const;
type ChartType = (typeof CHART_TYPES)[number];

function chartTypeOf(value: unknown): ChartType {
  if (value === 'line' || value === 'area' || value === 'pie' || value === 'bar') return value;
  return 'bar';
}

const ChartApi = {
  name: 'Chart',
  schema: z.object({
    type: z.enum(CHART_TYPES).optional(),
    donut: z.boolean().optional(),
    title: CommonSchemas.DynamicString.optional(),
    subtitle: CommonSchemas.DynamicString.optional(),
    categories: CommonSchemas.DynamicValue,
    series: CommonSchemas.DynamicValue,
    unit: CommonSchemas.DynamicString.optional(),
  }),
};

export const ChartView = createComponentImplementation(ChartApi, ({ props }) => {
  const { resolvedTheme } = useTheme();
  const theme = useMemo(() => getOverviewChartTheme(), [resolvedTheme]);
  const sectionRef = useRef<HTMLElement>(null);
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const observer = new ResizeObserver(() => setNarrow(section.clientWidth < 520));
    observer.observe(section);
    return () => observer.disconnect();
  }, []);
  const categories = readCategories(props.categories);
  const series = readSeries(props.series);
  const colors = [theme.brand, theme.success, theme.cyan, theme.error];
  const unit = textOf(props.unit);
  const chartType = chartTypeOf(props.type);
  if (categories.length === 0 || series.length === 0) return null;
  const option =
    chartType === 'pie'
      ? pieOption(categories, series[0]?.values ?? [], colors, theme, props.donut === true)
      : chartType === 'line' || chartType === 'area'
        ? lineOption(categories, series, colors, theme, unit, chartType === 'area')
        : barOption(categories, series, colors, theme, narrow, unit);
  return (
    <section
      ref={sectionRef}
      className="min-w-0"
      aria-label={textOf(props.title) || `${chartType} chart`}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <div className="min-w-0">
          {textOf(props.title) ? <div className="text-bodyMedium font-medium">{textOf(props.title)}</div> : null}
          {textOf(props.subtitle) ? (
            <div className="text-bodySmall text-muted-foreground">{textOf(props.subtitle)}</div>
          ) : null}
        </div>
        <div className="text-bodySmall text-muted-foreground flex flex-wrap gap-3">
          {series.map((item, index) => (
            <span key={item.name} className="inline-flex items-center gap-2">
              <span className="size-2 rounded-sm" style={{ backgroundColor: colors[index % colors.length] }} />
              {item.name}
            </span>
          ))}
        </div>
      </div>
      <EChartView option={option} height={chartType === 'pie' ? 240 : narrow ? 240 : 220} />
    </section>
  );
});

interface TableColumn {
  key: string;
  label: string;
}

function readColumns(value: unknown): TableColumn[] {
  if (!Array.isArray(value)) return [];
  const columns: TableColumn[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const key = textOf(record.key);
    const label = textOf(record.label);
    if (!key || !label) continue;
    columns.push({ key, label });
  }
  return columns;
}

function readRows(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object' && !Array.isArray(item),
  );
}

const DataTableApi = {
  name: 'DataTable',
  schema: z.object({
    title: CommonSchemas.DynamicString.optional(),
    columns: CommonSchemas.DynamicValue,
    rows: CommonSchemas.DynamicValue,
  }),
};

export const DataTableView = createComponentImplementation(DataTableApi, ({ props }) => {
  const columns = readColumns(props.columns);
  const rows = readRows(props.rows);
  if (columns.length === 0) return null;
  return (
    <div className="min-w-0">
      {textOf(props.title) ? <div className="text-bodyMedium mb-2 font-medium">{textOf(props.title)}</div> : null}
      <div className="max-w-full overflow-x-auto">
        <table className="w-full table-fixed border-collapse text-left">
          <thead>
            <tr className="border-border border-b">
              {columns.map((column) => (
                <th
                  key={column.key}
                  className="text-bodySmall text-muted-foreground py-2 pr-3 font-medium [overflow-wrap:anywhere]"
                >
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={`${textOf(row[columns[0]?.key])}-${index}`} className="border-border border-b last:border-0">
                {columns.map((column) => (
                  <td key={column.key} className="text-bodySmall py-2 pr-3 [overflow-wrap:anywhere]">
                    {textOf(row[column.key])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
});

const CalloutApi = {
  name: 'Callout',
  schema: z.object({
    title: CommonSchemas.DynamicString,
    body: CommonSchemas.DynamicString,
  }),
};

export const CalloutView = createComponentImplementation(CalloutApi, ({ props }) => (
  <div className="bg-muted min-w-0 rounded-[14px] px-3 py-3">
    <div className="text-bodyMedium font-medium">{textOf(props.title)}</div>
    <p className="text-bodySmall text-muted-foreground mt-1">{textOf(props.body)}</p>
  </div>
));

const CaptionApi = {
  name: 'Caption',
  schema: z.object({
    text: CommonSchemas.DynamicString,
  }),
};

export const CaptionView = createComponentImplementation(CaptionApi, ({ props }) => (
  <p className="text-bodySmall text-muted-foreground">{textOf(props.text)}</p>
));
