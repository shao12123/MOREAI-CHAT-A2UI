/**
 * A2UI 布局组件：Row、Card、List、Tabs，以及 Text、Badge、Progress、Divider。
 * 和 Column、Grid 一样由模型决定要不要用、怎么嵌套，这里不提供固定版式。
 */
/* eslint-disable react-refresh/only-export-components */
import { Fragment, useState, type ReactNode } from 'react';
import { z } from 'zod';

import { createComponentImplementation } from '@a2ui/react';
import { CommonSchemas } from '@a2ui/web_core/v1_0';

import { Card, CardContent } from '@/components/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/tabs';
import { cn } from '@/lib/utils';

const GAP = {
  1: 'gap-1',
  2: 'gap-2',
  3: 'gap-3',
  4: 'gap-4',
} as const;

const ALIGN = {
  start: 'items-start',
  center: 'items-center',
  end: 'items-end',
  stretch: 'items-stretch',
} as const;

const DISTRIBUTE = {
  start: 'justify-start',
  center: 'justify-center',
  end: 'justify-end',
  spaceBetween: 'justify-between',
} as const;

type Tone = 'positive' | 'negative' | 'accent' | 'neutral';

const TONE_TEXT = {
  positive: 'text-success',
  negative: 'text-destructive',
  accent: 'text-brand',
  neutral: 'text-muted-foreground',
} as const;

const BADGE_TONE = {
  positive: 'bg-[var(--badge-status-done-bg)] text-[var(--badge-status-done-fg)]',
  negative: 'bg-[var(--badge-severity-p0-bg)] text-[var(--badge-severity-p0-fg)]',
  accent: 'bg-[var(--badge-severity-p2-bg)] text-[var(--badge-severity-p2-fg)]',
  neutral: 'bg-[var(--badge-severity-default-bg)] text-[var(--badge-severity-default-fg)]',
} as const;

function textOf(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function toneOf(value: unknown): Tone {
  if (value === 'positive' || value === 'negative' || value === 'accent' || value === 'neutral') return value;
  return 'neutral';
}

function gapClass(value: unknown): string {
  if (value === 1 || value === 2 || value === 3 || value === 4) return GAP[value];
  return GAP[4];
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

export function stackClass(
  direction: 'row' | 'column',
  gap: unknown,
  alignment: unknown,
  distribution: unknown,
): string {
  const align =
    alignment === 'start' || alignment === 'center' || alignment === 'end' || alignment === 'stretch'
      ? ALIGN[alignment]
      : 'items-stretch';
  const distribute =
    distribution === 'start' || distribution === 'center' || distribution === 'end' || distribution === 'spaceBetween'
      ? DISTRIBUTE[distribution]
      : 'justify-start';
  return cn('flex min-w-0', direction === 'row' ? 'flex-row flex-wrap' : 'flex-col', gapClass(gap), align, distribute);
}

const alignmentSchema = z.enum(['start', 'center', 'end', 'stretch']).optional();
const distributionSchema = z.enum(['start', 'center', 'end', 'spaceBetween']).optional();
const toneSchema = z.enum(['positive', 'negative', 'accent', 'neutral']).optional();

const RowApi = {
  name: 'Row',
  schema: z.object({
    children: CommonSchemas.ChildList,
    gap: CommonSchemas.DynamicNumber.optional(),
    alignment: alignmentSchema,
    distribution: distributionSchema,
  }),
};

export const RowView = createComponentImplementation(RowApi, ({ props, buildChild }) => (
  <div className={stackClass('row', props.gap, props.alignment, props.distribution)}>
    <ChildList items={props.children} buildChild={buildChild} />
  </div>
));

const CardApi = {
  name: 'Card',
  schema: z.object({
    children: CommonSchemas.ChildList,
    title: CommonSchemas.DynamicString.optional(),
  }),
};

export const CardView = createComponentImplementation(CardApi, ({ props, buildChild }) => (
  <Card className="a2ui-card min-w-0 flex-1 gap-0 rounded-[16px] border-[var(--component-border)] bg-[var(--bg-color-container)] py-4 shadow-[var(--a2ui-shadow-card)]">
    <CardContent className="px-4">
      {textOf(props.title) ? <div className="text-bodyMedium mb-3 font-medium">{textOf(props.title)}</div> : null}
      <div className="flex min-w-0 flex-col gap-3">
        <ChildList items={props.children} buildChild={buildChild} />
      </div>
    </CardContent>
  </Card>
));

interface ListItem {
  title: string;
  detail: string;
  badge: string;
  tone: Tone;
}

function readItems(value: unknown): ListItem[] {
  if (!Array.isArray(value)) return [];
  const items: ListItem[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const title = textOf(record.title);
    if (!title) continue;
    items.push({
      title,
      detail: textOf(record.detail),
      badge: textOf(record.badge),
      tone: toneOf(record.tone),
    });
  }
  return items;
}

const ListApi = {
  name: 'List',
  schema: z.object({
    children: CommonSchemas.ChildList.optional(),
    items: CommonSchemas.DynamicValue.optional(),
  }),
};

export const ListView = createComponentImplementation(ListApi, ({ props, buildChild }) => {
  const items = readItems(props.items);
  if (items.length > 0) {
    return (
      <ul className="divide-border min-w-0 divide-y">
        {items.map((item, index) => (
          <li key={`${item.title}-${index}`} className="flex items-start justify-between gap-3 py-2">
            <div className="min-w-0">
              <div className="text-bodyMedium">{item.title}</div>
              {item.detail ? <div className="text-bodySmall text-muted-foreground mt-0.5">{item.detail}</div> : null}
            </div>
            {item.badge ? (
              <span className={cn('text-bodySmall shrink-0 font-medium', TONE_TEXT[item.tone])}>{item.badge}</span>
            ) : null}
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <ChildList items={props.children} buildChild={buildChild} />
    </div>
  );
});

interface TabPane {
  label: string;
  children: unknown;
}

function readTabs(value: unknown): TabPane[] {
  if (!Array.isArray(value)) return [];
  const tabs: TabPane[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    const label = textOf(record.label);
    if (!label) continue;
    tabs.push({ label, children: record.children });
  }
  return tabs;
}

const TabsApi = {
  name: 'Tabs',
  schema: z.object({
    tabs: z
      .array(
        z.object({
          label: z.string(),
          children: CommonSchemas.ChildList,
        }),
      )
      .min(1)
      .max(4),
  }),
};

export const TabsView = createComponentImplementation(TabsApi, ({ props, buildChild }) => {
  const tabs = readTabs(props.tabs);
  const [active, setActive] = useState(0);
  const index = active < tabs.length ? active : 0;
  const current = tabs[index];
  if (!current) return null;
  return (
    <Tabs
      className="min-w-0"
      value={String(index)}
      onValueChange={(value) => {
        const next = Number(value);
        if (Number.isInteger(next)) setActive(next);
      }}
    >
      <TabsList className="mb-3 h-9 max-w-full flex-wrap">
        {tabs.map((tab, tabIndex) => (
          <TabsTrigger key={`${tab.label}-${tabIndex}`} value={String(tabIndex)} className="text-bodySmall px-3">
            {tab.label}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value={String(index)}>
        <ChildList items={current.children} buildChild={buildChild} />
      </TabsContent>
    </Tabs>
  );
});

const DividerApi = {
  name: 'Divider',
  schema: z.object({}),
};

export const DividerView = createComponentImplementation(DividerApi, () => (
  <hr className="border-border my-1 border-0 border-t" />
));

const TextApi = {
  name: 'Text',
  schema: z.object({
    text: CommonSchemas.DynamicString,
    variant: z.enum(['body', 'caption']).optional(),
  }),
};

export const TextView = createComponentImplementation(TextApi, ({ props }) => (
  <p className={props.variant === 'caption' ? 'text-bodySmall text-muted-foreground' : 'text-bodyMedium'}>
    {textOf(props.text)}
  </p>
));

const BadgeApi = {
  name: 'Badge',
  schema: z.object({
    text: CommonSchemas.DynamicString,
    tone: toneSchema,
  }),
};

export const BadgeView = createComponentImplementation(BadgeApi, ({ props }) => (
  <span className={cn('a2ui-tag', BADGE_TONE[toneOf(props.tone)])}>{textOf(props.text)}</span>
));

const ProgressApi = {
  name: 'Progress',
  schema: z.object({
    label: CommonSchemas.DynamicString,
    value: CommonSchemas.DynamicNumber,
    max: CommonSchemas.DynamicNumber.optional(),
    caption: CommonSchemas.DynamicString.optional(),
    tone: toneSchema,
  }),
};

export const ProgressView = createComponentImplementation(ProgressApi, ({ props }) => {
  const max = typeof props.max === 'number' && props.max > 0 ? props.max : 100;
  const value = typeof props.value === 'number' && Number.isFinite(props.value) ? props.value : 0;
  const percent = Math.min(100, Math.max(0, (value / max) * 100));
  const tone = toneOf(props.tone);
  return (
    <div className="min-w-0 flex-1">
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <span className="text-bodyMedium min-w-0">{textOf(props.label)}</span>
        <span className={cn('text-bodySmall shrink-0 font-medium', TONE_TEXT[tone])}>{textOf(props.value)}</span>
      </div>
      <div className="bg-muted h-1.5 overflow-hidden rounded-full">
        <div
          className={cn(
            'h-full rounded-full',
            tone === 'negative'
              ? 'bg-destructive'
              : tone === 'neutral'
                ? 'bg-muted-foreground'
                : tone === 'positive'
                  ? 'bg-success'
                  : 'bg-brand',
          )}
          style={{ width: `${percent}%` }}
        />
      </div>
      {textOf(props.caption) ? (
        <div className="text-bodySmall text-muted-foreground mt-1">{textOf(props.caption)}</div>
      ) : null}
    </div>
  );
});
