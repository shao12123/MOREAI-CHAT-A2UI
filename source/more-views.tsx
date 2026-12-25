/**
 * 对话目录里后加的一块组件，对应 A2UI 组件页里适合放进回复的那些。
 * 饼图、折线、面积不在这里另画，编译时收成 Chart 的 type。
 */
/* eslint-disable react-refresh/only-export-components */
import { Fragment, useContext, useState, type ReactNode } from 'react';
import { z } from 'zod';

import { createComponentImplementation } from '@a2ui/react';
import { CommonSchemas } from '@a2ui/web_core/v1_0';

import { Avatar, AvatarFallback, AvatarImage } from '@/components/avatar';
import { Button } from '@/components/button';
import { cn } from '@/lib/utils';

import { A2uiActionContext } from './action-context';
import { A2uiImageGallery, type A2uiGalleryImage } from './image-gallery';

function textOf(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function numberOf(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return undefined;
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

function records(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object' && !Array.isArray(item),
  );
}

const toneSchema = z.enum(['positive', 'negative', 'accent', 'neutral']).optional();

const ALERT_BOX = {
  positive: 'bg-success/10',
  negative: 'bg-destructive/10',
  accent: 'bg-brand/10',
  neutral: 'bg-muted/40',
} as const;

const SectionApi = {
  name: 'Section',
  schema: z.object({
    title: CommonSchemas.DynamicString,
    eyebrow: CommonSchemas.DynamicString.optional(),
    description: CommonSchemas.DynamicString.optional(),
    children: CommonSchemas.ChildList,
  }),
};

export const SectionView = createComponentImplementation(SectionApi, ({ props, buildChild }) => (
  <section className="min-w-0">
    {textOf(props.eyebrow) ? <div className="text-bodySmall text-muted-foreground">{textOf(props.eyebrow)}</div> : null}
    <h3 className="text-bodyLarge mt-0.5 font-medium">{textOf(props.title)}</h3>
    {textOf(props.description) ? (
      <p className="text-bodySmall text-muted-foreground mt-1">{textOf(props.description)}</p>
    ) : null}
    <div className="mt-3 flex flex-col gap-3">
      <ChildList items={props.children} buildChild={buildChild} />
    </div>
  </section>
));

const AccordionApi = {
  name: 'Accordion',
  schema: z.object({ items: CommonSchemas.DynamicValue }),
};

export const AccordionView = createComponentImplementation(AccordionApi, ({ props }) => {
  const items = records(props.items).flatMap((item) => {
    const title = textOf(item.title);
    const text = textOf(item.text);
    return title && text ? [{ title, text }] : [];
  });
  const [open, setOpen] = useState(0);
  if (items.length === 0) return null;
  return (
    <div className="divide-border min-w-0 divide-y">
      {items.map((item, index) => (
        <div key={`${item.title}-${index}`}>
          <button
            type="button"
            className="text-bodyMedium flex w-full items-center justify-between gap-3 py-2 text-left font-medium"
            aria-expanded={open === index}
            onClick={() => setOpen(open === index ? -1 : index)}
          >
            {item.title}
            <span className="text-muted-foreground text-bodySmall">{open === index ? '−' : '+'}</span>
          </button>
          {open === index ? <p className="text-bodySmall text-muted-foreground pb-3">{item.text}</p> : null}
        </div>
      ))}
    </div>
  );
});

const QuoteApi = {
  name: 'Quote',
  schema: z.object({
    text: CommonSchemas.DynamicString,
    attribution: CommonSchemas.DynamicString.optional(),
  }),
};

export const QuoteView = createComponentImplementation(QuoteApi, ({ props }) => (
  <blockquote className="border-brand min-w-0 border-l-2 pl-3">
    <p className="text-bodyMedium">{textOf(props.text)}</p>
    {textOf(props.attribution) ? (
      <footer className="text-bodySmall text-muted-foreground mt-1">{textOf(props.attribution)}</footer>
    ) : null}
  </blockquote>
));

const CodeBlockApi = {
  name: 'CodeBlock',
  schema: z.object({
    code: CommonSchemas.DynamicString,
    language: CommonSchemas.DynamicString.optional(),
  }),
};

export const CodeBlockView = createComponentImplementation(CodeBlockApi, ({ props }) => (
  <pre className="bg-muted/50 min-w-0 overflow-x-auto rounded-[14px] px-3 py-3">
    {textOf(props.language) ? (
      <div className="text-bodySmall text-muted-foreground mb-1">{textOf(props.language)}</div>
    ) : null}
    <code className="text-bodySmall font-mono whitespace-pre">{textOf(props.code)}</code>
  </pre>
));

const AlertApi = {
  name: 'Alert',
  schema: z.object({
    title: CommonSchemas.DynamicString,
    text: CommonSchemas.DynamicString,
    tone: toneSchema,
  }),
};

export const AlertView = createComponentImplementation(AlertApi, ({ props }) => {
  const tone =
    props.tone === 'positive' || props.tone === 'negative' || props.tone === 'accent' ? props.tone : 'neutral';
  return (
    <div className={cn('min-w-0 rounded-[14px] px-3 py-3', ALERT_BOX[tone])}>
      <div className="text-bodyMedium font-medium">{textOf(props.title)}</div>
      <p className="text-bodySmall mt-1">{textOf(props.text)}</p>
    </div>
  );
});

const StatGroupApi = {
  name: 'StatGroup',
  schema: z.object({ items: CommonSchemas.DynamicValue }),
};

export const StatGroupView = createComponentImplementation(StatGroupApi, ({ props }) => {
  const items = records(props.items).flatMap((item) => {
    const label = textOf(item.label);
    const value = textOf(item.value);
    return label && value ? [{ label, value, delta: textOf(item.delta) }] : [];
  });
  if (items.length === 0) return null;
  return (
    <div className="grid min-w-0 gap-3 sm:grid-cols-2">
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <div className="text-bodySmall text-muted-foreground">{item.label}</div>
          <div className="text-bodyLarge mt-0.5 font-medium">{item.value}</div>
          {item.delta ? <div className="text-bodySmall text-brand mt-0.5">{item.delta}</div> : null}
        </div>
      ))}
    </div>
  );
});

const KeyValueListApi = {
  name: 'KeyValueList',
  schema: z.object({ items: CommonSchemas.DynamicValue }),
};

export const KeyValueListView = createComponentImplementation(KeyValueListApi, ({ props }) => {
  const items = records(props.items).flatMap((item) => {
    const label = textOf(item.label);
    const value = textOf(item.value);
    return label && value ? [{ label, value }] : [];
  });
  if (items.length === 0) return null;
  return (
    <dl className="divide-border min-w-0 divide-y">
      {items.map((item) => (
        <div key={item.label} className="flex items-baseline justify-between gap-3 py-2">
          <dt className="text-bodySmall text-muted-foreground max-w-[45%] shrink-0">{item.label}</dt>
          <dd className="text-bodyMedium min-w-0 text-right font-medium">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
});

const TagListApi = {
  name: 'TagList',
  schema: z.object({ tags: CommonSchemas.DynamicValue }),
};

export const TagListView = createComponentImplementation(TagListApi, ({ props }) => {
  const tags = Array.isArray(props.tags) ? props.tags.map((item) => textOf(item)).filter(Boolean) : [];
  if (tags.length === 0) return null;
  return (
    <div className="flex min-w-0 flex-wrap gap-2">
      {tags.map((tag) => (
        <span
          key={tag}
          className="a2ui-tag bg-[var(--badge-severity-default-bg)] text-[var(--badge-severity-default-fg)]"
        >
          {tag}
        </span>
      ))}
    </div>
  );
});

const TimelineApi = {
  name: 'Timeline',
  schema: z.object({ items: CommonSchemas.DynamicValue }),
};

export const TimelineView = createComponentImplementation(TimelineApi, ({ props }) => {
  const items = records(props.items).flatMap((item) => {
    const title = textOf(item.title);
    return title ? [{ title, time: textOf(item.time), detail: textOf(item.detail) }] : [];
  });
  if (items.length === 0) return null;
  return (
    <ol className="min-w-0 list-none">
      {items.map((item, index) => (
        <li key={`${item.title}-${index}`} className="flex min-w-0 gap-3">
          <div className="flex w-3 shrink-0 flex-col items-center">
            <span className="bg-brand mt-1.5 size-2 rounded-full" />
            {index < items.length - 1 ? <span className="bg-border mt-1 w-px flex-1" /> : null}
          </div>
          <div className={cn('min-w-0', index < items.length - 1 ? 'pb-3' : null)}>
            {item.time ? <div className="text-bodySmall text-muted-foreground">{item.time}</div> : null}
            <div className="text-bodyMedium font-medium">{item.title}</div>
            {item.detail ? <p className="text-bodySmall text-muted-foreground mt-0.5">{item.detail}</p> : null}
          </div>
        </li>
      ))}
    </ol>
  );
});

const ComparisonTableApi = {
  name: 'ComparisonTable',
  schema: z.object({
    options: CommonSchemas.DynamicValue,
    rows: CommonSchemas.DynamicValue,
    highlight: z.number().optional(),
  }),
};

export const ComparisonTableView = createComponentImplementation(ComparisonTableApi, ({ props }) => {
  const options = Array.isArray(props.options) ? props.options.map((item) => textOf(item)).filter(Boolean) : [];
  const rows = records(props.rows).flatMap((row) => {
    const feature = textOf(row.feature);
    const values = Array.isArray(row.values) ? row.values.map((item) => textOf(item)) : [];
    return feature && values.length === options.length ? [{ feature, values }] : [];
  });
  if (options.length === 0 || rows.length === 0) return null;
  return (
    <div className="min-w-0 overflow-x-auto">
      <table className="w-full min-w-[280px] border-collapse text-left">
        <thead>
          <tr>
            <th className="text-bodySmall text-muted-foreground py-2 pr-3 font-medium" />
            {options.map((option, index) => (
              <th
                key={option}
                className={cn(
                  'text-bodySmall py-2 pr-3 font-medium',
                  props.highlight === index ? 'text-brand' : 'text-muted-foreground',
                )}
              >
                {option}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.feature} className="border-border border-t">
              <th className="text-bodySmall py-2 pr-3 font-medium">{row.feature}</th>
              {row.values.map((value, index) => (
                <td key={`${row.feature}-${options[index]}`} className="text-bodySmall py-2 pr-3">
                  {value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
});

const RadialProgressApi = {
  name: 'RadialProgress',
  schema: z.object({
    label: CommonSchemas.DynamicString,
    value: CommonSchemas.DynamicNumber,
    caption: CommonSchemas.DynamicString.optional(),
  }),
};

export const RadialProgressView = createComponentImplementation(RadialProgressApi, ({ props }) => {
  const value = Math.max(0, Math.min(100, numberOf(props.value) ?? 0));
  const radius = 28;
  const circumference = 2 * Math.PI * radius;
  const dash = (value / 100) * circumference;
  return (
    <div className="flex min-w-0 items-center gap-3">
      <svg width="72" height="72" viewBox="0 0 72 72" aria-hidden="true">
        <circle cx="36" cy="36" r={radius} fill="none" className="stroke-muted" strokeWidth="6" />
        <circle
          cx="36"
          cy="36"
          r={radius}
          fill="none"
          className="stroke-brand"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circumference}`}
          transform="rotate(-90 36 36)"
        />
        <text x="36" y="40" textAnchor="middle" className="fill-foreground text-[12px] font-medium">
          {Math.round(value)}
        </text>
      </svg>
      <div className="min-w-0">
        <div className="text-bodyMedium font-medium">{textOf(props.label)}</div>
        {textOf(props.caption) ? (
          <div className="text-bodySmall text-muted-foreground mt-0.5">{textOf(props.caption)}</div>
        ) : null}
      </div>
    </div>
  );
});

const RatingApi = {
  name: 'Rating',
  schema: z.object({
    label: CommonSchemas.DynamicString,
    value: CommonSchemas.DynamicNumber,
    count: CommonSchemas.DynamicNumber.optional(),
  }),
};

export const RatingView = createComponentImplementation(RatingApi, ({ props }) => {
  const value = Math.max(0, Math.min(5, numberOf(props.value) ?? 0));
  const count = numberOf(props.count);
  return (
    <div className="min-w-0">
      <div className="text-bodySmall text-muted-foreground">{textOf(props.label)}</div>
      <div className="mt-1 flex items-center gap-2">
        <span className="text-bodyMedium tracking-wide" aria-label={`${value} / 5`}>
          {'★★★★★'.slice(0, Math.round(value))}
          <span className="text-muted-foreground">{'★★★★★'.slice(Math.round(value))}</span>
        </span>
        <span className="text-bodySmall font-medium">{value.toFixed(1)}</span>
        {count !== undefined ? <span className="text-bodySmall text-muted-foreground">{count} 条</span> : null}
      </div>
    </div>
  );
});

const SparklineApi = {
  name: 'Sparkline',
  schema: z.object({
    label: CommonSchemas.DynamicString,
    value: CommonSchemas.DynamicString.optional(),
    values: CommonSchemas.DynamicValue,
  }),
};

export const SparklineView = createComponentImplementation(SparklineApi, ({ props }) => {
  const values = Array.isArray(props.values)
    ? props.values.filter((item): item is number => typeof item === 'number' && Number.isFinite(item))
    : [];
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * 96;
      const y = 28 - ((value - min) / span) * 24;
      return `${x},${y}`;
    })
    .join(' ');
  return (
    <div className="flex min-w-0 items-center gap-3">
      <div className="min-w-0">
        <div className="text-bodySmall text-muted-foreground">{textOf(props.label)}</div>
        {textOf(props.value) ? <div className="text-bodyLarge font-medium">{textOf(props.value)}</div> : null}
      </div>
      <svg width="96" height="32" viewBox="0 0 96 32" className="shrink-0" aria-hidden="true">
        <polyline fill="none" className="stroke-brand" strokeWidth="2" points={points} />
      </svg>
    </div>
  );
});

const GaugeApi = {
  name: 'Gauge',
  schema: z.object({
    label: CommonSchemas.DynamicString,
    value: CommonSchemas.DynamicNumber,
    min: CommonSchemas.DynamicNumber.optional(),
    max: CommonSchemas.DynamicNumber.optional(),
    caption: CommonSchemas.DynamicString.optional(),
  }),
};

export const GaugeView = createComponentImplementation(GaugeApi, ({ props }) => {
  const min = numberOf(props.min) ?? 0;
  const max = numberOf(props.max) ?? 100;
  const raw = numberOf(props.value) ?? min;
  const ratio = max > min ? Math.max(0, Math.min(1, (raw - min) / (max - min))) : 0;
  const angle = Math.PI * (1 - ratio);
  const x = 36 + 28 * Math.cos(angle);
  const y = 40 - 28 * Math.sin(angle);
  return (
    <div className="min-w-0">
      <div className="text-bodySmall text-muted-foreground">{textOf(props.label)}</div>
      <div className="relative mt-1 h-[72px] w-[120px]">
        <svg width="120" height="72" viewBox="0 0 72 48" className="absolute inset-0" aria-hidden="true">
          <path d="M8 40 A28 28 0 0 1 64 40" fill="none" className="stroke-border" strokeWidth="6" strokeLinecap="round" />
          <path
            d={`M8 40 A28 28 0 0 1 ${x} ${y}`}
            fill="none"
            className="stroke-brand"
            strokeWidth="6"
            strokeLinecap="round"
          />
        </svg>
        <div className="text-bodyLarge absolute inset-x-0 bottom-0 text-center font-medium">{textOf(props.value)}</div>
      </div>
      {textOf(props.caption) ? (
        <div className="text-bodySmall text-muted-foreground mt-0.5">{textOf(props.caption)}</div>
      ) : null}
    </div>
  );
});

function displayImageUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2000) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  try {
    const url = new URL(trimmed);
    return url.protocol === 'http:' || url.protocol === 'https:' ? trimmed : '';
  } catch {
    return '';
  }
}

const IMAGE_PREVIEW_COUNT = 4;

function imageSizeOf(value: unknown): 'default' | 'small' | 'avatar' {
  if (value === 'small' || value === 'avatar') return value;
  return 'default';
}

function ChatPicture({
  url,
  alt,
  caption,
  size = 'default',
  badge,
  overlay,
  onOpen,
}: {
  url: string;
  alt: string;
  caption: string;
  size?: 'default' | 'small' | 'avatar' | 'tile';
  badge?: string;
  overlay?: string;
  onOpen?: () => void;
}) {
  const [hidden, setHidden] = useState(false);
  if (!url || hidden) return null;
  const picture =
    size === 'avatar' ? (
      <Avatar className="size-10">
        <AvatarImage src={url} alt={alt || caption} className="object-cover" onError={() => setHidden(true)} />
        <AvatarFallback>{(alt || caption || '图').slice(0, 1)}</AvatarFallback>
      </Avatar>
    ) : (
      <img
        src={url}
        alt={alt || caption}
        loading="lazy"
        onError={() => setHidden(true)}
        className={
          size === 'small'
            ? 'bg-muted size-24 shrink-0 rounded-[14px] object-cover'
            : size === 'tile'
              ? 'bg-muted aspect-square w-full rounded-[14px] border border-[var(--component-border)] object-cover'
              : 'bg-muted max-h-[28rem] w-full rounded-[16px] object-contain'
        }
      />
    );
  return (
    <figure className={size === 'default' || size === 'tile' ? 'min-w-0' : 'w-fit min-w-0 shrink-0'}>
      <button
        type="button"
        className="relative block max-w-full cursor-zoom-in overflow-hidden rounded-[inherit] border-0 bg-transparent p-0"
        onClick={onOpen}
        aria-label={overlay || alt || caption || '查看大图'}
      >
        {picture}
        {overlay ? (
          <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-[14px] bg-black/45 text-white">
            <span className="text-bodyLarge font-semibold">{badge}</span>
            <span className="text-bodySmall">{overlay}</span>
          </span>
        ) : badge ? (
          <span className="absolute right-2 bottom-2 rounded-full bg-black/65 px-2 py-0.5 text-xs text-white">
            {badge}
          </span>
        ) : null}
      </button>
      {caption && size === 'default' ? (
        <figcaption className="text-bodySmall text-muted-foreground mt-2">{caption}</figcaption>
      ) : null}
    </figure>
  );
}

function useImageGallery(images: A2uiGalleryImage[]) {
  const [index, setIndex] = useState<number | null>(null);
  return {
    openAt: (next: number) => setIndex(next),
    gallery:
      index === null ? null : (
        <A2uiImageGallery
          images={images}
          index={index}
          onClose={() => setIndex(null)}
          onIndexChange={setIndex}
        />
      ),
  };
}

const ImageApi = {
  name: 'Image',
  schema: z.object({
    url: CommonSchemas.DynamicString,
    alt: CommonSchemas.DynamicString.optional(),
    caption: CommonSchemas.DynamicString.optional(),
    size: z.enum(['default', 'small', 'avatar']).optional(),
  }),
};

export const ImageView = createComponentImplementation(ImageApi, ({ props }) => {
  const image = {
    url: displayImageUrl(props.url),
    alt: textOf(props.alt),
    caption: textOf(props.caption),
  };
  const gallery = useImageGallery(image.url ? [image] : []);
  return (
    <>
      <ChatPicture
        url={image.url}
        alt={image.alt}
        caption={image.caption}
        size={imageSizeOf(props.size)}
        onOpen={() => gallery.openAt(0)}
      />
      {gallery.gallery}
    </>
  );
});

const ImageGridApi = {
  name: 'ImageGrid',
  schema: z.object({
    items: CommonSchemas.DynamicValue,
    columns: z.union([z.literal(2), z.literal(3), z.literal(4)]).optional(),
  }),
};

export const ImageGridView = createComponentImplementation(ImageGridApi, ({ props }) => {
  const items = records(props.items).flatMap((item) => {
    const url = displayImageUrl(item.url);
    if (!url) return [];
    return [{ url, alt: textOf(item.alt), caption: textOf(item.caption) }];
  });
  const [expanded, setExpanded] = useState(false);
  const gallery = useImageGallery(items);
  if (items.length === 0) return null;
  const collapsed = items.length > IMAGE_PREVIEW_COUNT && !expanded;
  const visible = collapsed ? items.slice(0, IMAGE_PREVIEW_COUNT) : items;
  const extra = items.length - IMAGE_PREVIEW_COUNT;
  return (
    <>
      <div className="flex min-w-0 flex-col items-start gap-2">
        <div className="grid w-full min-w-0 grid-cols-4 gap-1">
          {visible.map((item, index) => {
            const moreTile = collapsed && index === IMAGE_PREVIEW_COUNT - 1;
            return (
              <ChatPicture
                key={`${item.url}-${index}`}
                url={item.url}
                alt={item.alt}
                caption={item.caption}
                size="tile"
                badge={moreTile ? `+${extra}` : undefined}
                overlay={moreTile ? '查看全部' : undefined}
                onOpen={() => (moreTile ? setExpanded(true) : gallery.openAt(index))}
              />
            );
          })}
        </div>
        {expanded && items.length > IMAGE_PREVIEW_COUNT ? (
          <Button type="button" variant="ghost" onClick={() => setExpanded(false)}>
            收起图片
          </Button>
        ) : null}
      </div>
      {gallery.gallery}
    </>
  );
});

const ALLOCATION_COLORS = ['bg-brand', 'bg-success', 'bg-warning', 'bg-destructive', 'bg-muted-foreground'] as const;

const AllocationBarApi = {
  name: 'AllocationBar',
  schema: z.object({
    title: CommonSchemas.DynamicString.optional(),
    items: CommonSchemas.DynamicValue,
  }),
};

export const AllocationBarView = createComponentImplementation(AllocationBarApi, ({ props }) => {
  const items = records(props.items).flatMap((item) => {
    const label = textOf(item.label);
    const value = numberOf(item.value);
    return label && value !== undefined && value > 0 ? [{ label, value }] : [];
  });
  const total = items.reduce((sum, item) => sum + item.value, 0);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  if (items.length === 0 || total <= 0) return null;
  return (
    <div className="min-w-0">
      {textOf(props.title) ? <div className="text-bodyMedium mb-2 font-medium">{textOf(props.title)}</div> : null}
      <div className="py-1.5" onMouseLeave={() => setActiveIndex(null)}>
        <div className="bg-muted flex h-2.5 overflow-hidden rounded-full">
          {items.map((item, index) => (
            <span
              key={`${item.label}-${index}`}
              className={cn(
                'h-full min-w-1 transition-opacity',
                ALLOCATION_COLORS[index % ALLOCATION_COLORS.length],
                activeIndex !== null && activeIndex !== index ? 'opacity-35' : 'opacity-100',
              )}
              style={{ width: `${(item.value / total) * 100}%` }}
              onMouseEnter={() => setActiveIndex(index)}
            />
          ))}
        </div>
      </div>
      <ul className="mt-0.5 space-y-1">
        {items.map((item, index) => (
          <li
            key={`${item.label}-${index}`}
            className={cn(
              '-mx-1.5 flex items-center justify-between gap-3 rounded-md px-1.5 py-0.5 transition-colors',
              activeIndex === index ? 'bg-brand/10' : 'bg-transparent',
              activeIndex !== null && activeIndex !== index ? 'opacity-40' : 'opacity-100',
            )}
          >
            <span className="text-bodySmall flex min-w-0 items-center gap-2">
              <span className={cn('size-2 shrink-0 rounded-full', ALLOCATION_COLORS[index % ALLOCATION_COLORS.length])} />
              <span className={cn('truncate', activeIndex === index && 'font-medium')}>{item.label}</span>
            </span>
            <span className="text-bodySmall font-medium tabular-nums">{Math.round((item.value / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
});

const SCALE_COLORS = [
  'bg-muted',
  'bg-success/30',
  'bg-warning/40',
  'bg-brand/20',
  'bg-brand/30',
  'bg-destructive/20',
  'bg-destructive/30',
] as const;

const ScaleApi = {
  name: 'Scale',
  schema: z.object({
    title: CommonSchemas.DynamicString.optional(),
    steps: CommonSchemas.DynamicNumber.optional(),
    startLabel: CommonSchemas.DynamicString.optional(),
    endLabel: CommonSchemas.DynamicString.optional(),
    startCaption: CommonSchemas.DynamicString.optional(),
    endCaption: CommonSchemas.DynamicString.optional(),
  }),
};

export const ScaleView = createComponentImplementation(ScaleApi, ({ props }) => {
  const raw = numberOf(props.steps) ?? 5;
  const steps = Math.min(7, Math.max(3, Math.round(raw)));
  return (
    <div className="min-w-0">
      {textOf(props.title) ? <div className="text-bodyMedium mb-2 font-medium">{textOf(props.title)}</div> : null}
      {textOf(props.startLabel) || textOf(props.endLabel) ? (
        <div className="text-bodySmall text-muted-foreground mb-2 flex justify-between gap-3">
          <span>{textOf(props.startLabel)}</span>
          <span>{textOf(props.endLabel)}</span>
        </div>
      ) : null}
      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${steps}, minmax(0, 1fr))` }}>
        {Array.from({ length: steps }, (_, index) => (
          <div
            key={index}
            className={cn(
              'text-bodyMedium flex h-12 items-center justify-center rounded-[14px] font-medium',
              SCALE_COLORS[index % SCALE_COLORS.length],
            )}
          >
            {index + 1}
          </div>
        ))}
      </div>
      {textOf(props.startCaption) || textOf(props.endCaption) ? (
        <div className="text-bodySmall text-muted-foreground mt-2 flex justify-between gap-3">
          <span>{textOf(props.startCaption)}</span>
          <span>{textOf(props.endCaption)}</span>
        </div>
      ) : null}
    </div>
  );
});

const ButtonApi = {
  name: 'Button',
  schema: z.object({
    label: CommonSchemas.DynamicString,
    send: CommonSchemas.DynamicString.optional(),
  }),
};

export const ButtonView = createComponentImplementation(ButtonApi, ({ props }) => {
  const action = useContext(A2uiActionContext);
  const label = textOf(props.label);
  const send = textOf(props.send) || label;
  if (!label) return null;
  return (
    <Button
      type="button"
      className="self-start"
      disabled={action.disabled || !action.onSend}
      onClick={() => action.onSend?.(send)}
    >
      {label}
    </Button>
  );
});

const ChoiceApi = {
  name: 'Choice',
  schema: z.object({
    title: CommonSchemas.DynamicString.optional(),
    options: CommonSchemas.DynamicValue,
  }),
};

export const ChoiceView = createComponentImplementation(ChoiceApi, ({ props }) => {
  const action = useContext(A2uiActionContext);
  const options = records(props.options).flatMap((item) => {
    const label = textOf(item.label);
    if (!label) return [];
    return [{ label, send: textOf(item.send) || label }];
  });
  if (options.length === 0) return null;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      {textOf(props.title) ? <p className="text-bodyMedium font-medium">{textOf(props.title)}</p> : null}
      <div className="flex min-w-0 flex-wrap gap-2">
        {options.map((item) => (
          <Button
            key={item.send}
            type="button"
            variant="outline"
            disabled={action.disabled || !action.onSend}
            onClick={() => action.onSend?.(item.send)}
          >
            {item.label}
          </Button>
        ))}
      </div>
    </div>
  );
});
