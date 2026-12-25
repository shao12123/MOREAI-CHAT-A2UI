/**
 * 固定的 Q3 地区销售仪表盘。
 * 数字彼此对齐：四区实际收入合计 48.2，目标合计 46.0，达成率 104.8%。这是样例，不是报表。
 */
import type { AgentToRendererMessage } from '@a2ui/web_core/v1_0';

import { CHAT_A2UI_CATALOG_ID } from './catalog';

export const Q3_SALES_SURFACE_ID = 'q3-sales-demo';

const path = (pointer: string) => ({ '@path': pointer }) as const;

export const q3SalesFallback =
  'Q3 Sales Performance by Region. Global revenue reached $48.2M, up 14.8% YoY. Target attainment is 104.8%. APAC is the fastest growing region.';

export const q3SalesMessages = [
  {
    version: '1.0',
    createSurface: {
      surfaceId: Q3_SALES_SURFACE_ID,
      catalogId: CHAT_A2UI_CATALOG_ID,
    },
  },
  {
    version: '1.0',
    updateDataModel: {
      surfaceId: Q3_SALES_SURFACE_ID,
      path: '/',
      value: {
        heading: {
          text: 'Q3 Sales Performance by Region',
          eyebrow: 'Executive Dashboard',
          subtitle: 'Global revenue reached $48.2M, up 14.8% YoY driven by APAC and Europe expansion',
        },
        stats: [
          {
            label: 'Total Q3 Revenue',
            value: '$48.2M',
            delta: '+14.8%',
            caption: 'vs $42.0M Q3 prior year',
            tone: 'positive',
          },
          {
            label: 'Target Attainment',
            value: '104.8%',
            delta: '+4.8%',
            caption: 'Target $46.0M',
            tone: 'positive',
          },
          {
            label: 'Fastest Growing',
            value: 'APAC',
            delta: '+28.4%',
            caption: '$11.3M total sales',
            tone: 'accent',
          },
          {
            label: 'Blended Gross Margin',
            value: '58.2%',
            delta: '-1.6%',
            caption: '-160 bps YoY',
            tone: 'negative',
          },
        ],
        chart: {
          title: 'Regional Performance vs Plan',
          subtitle: 'Actual revenue vs target, in millions USD',
          categories: ['North America', 'Europe', 'APAC', 'Latin America'],
          series: [
            { name: 'Actual', values: [16.4, 12.8, 11.3, 7.7] },
            { name: 'Target', values: [16.0, 12.2, 8.8, 9.0] },
          ],
        },
        table: {
          title: 'Regional breakdown',
          columns: [
            { key: 'region', label: 'Region' },
            { key: 'revenue', label: 'Q3 Revenue' },
            { key: 'target', label: 'Target' },
            { key: 'yoy', label: 'YoY' },
          ],
          rows: [
            { region: 'North America', revenue: '$16.4M', target: '$16.0M', yoy: '+6.2%' },
            { region: 'Europe', revenue: '$12.8M', target: '$12.2M', yoy: '+9.1%' },
            { region: 'APAC', revenue: '$11.3M', target: '$8.8M', yoy: '+28.4%' },
            { region: 'Latin America', revenue: '$7.7M', target: '$9.0M', yoy: '-4.1%' },
          ],
        },
        callout: {
          title: 'Regional insights',
          body: 'APAC led overall momentum with 28.4% YoY growth. Latin America finished at $7.7M, below its $9.0M target.',
        },
        caption:
          'Illustrative sample for this demo. The regional figures add up to the headline totals and are not a live report.',
      },
    },
  },
  {
    version: '1.0',
    updateComponents: {
      surfaceId: Q3_SALES_SURFACE_ID,
      components: [
        {
          id: 'root',
          component: 'Column',
          gap: 4,
          children: ['heading', 'kpis', 'chart', 'table', 'callout', 'caption'],
        },
        {
          id: 'heading',
          component: 'Heading',
          text: path('/heading/text'),
          eyebrow: path('/heading/eyebrow'),
          subtitle: path('/heading/subtitle'),
        },
        {
          id: 'kpis',
          component: 'Grid',
          columns: 4,
          gap: 3,
          children: ['revenue', 'attainment', 'growth', 'margin'],
        },
        {
          id: 'revenue',
          component: 'Stat',
          label: path('/stats/0/label'),
          value: path('/stats/0/value'),
          delta: path('/stats/0/delta'),
          caption: path('/stats/0/caption'),
          tone: 'positive',
        },
        {
          id: 'attainment',
          component: 'Stat',
          label: path('/stats/1/label'),
          value: path('/stats/1/value'),
          delta: path('/stats/1/delta'),
          caption: path('/stats/1/caption'),
          tone: 'positive',
        },
        {
          id: 'growth',
          component: 'Stat',
          label: path('/stats/2/label'),
          value: path('/stats/2/value'),
          delta: path('/stats/2/delta'),
          caption: path('/stats/2/caption'),
          tone: 'accent',
        },
        {
          id: 'margin',
          component: 'Stat',
          label: path('/stats/3/label'),
          value: path('/stats/3/value'),
          delta: path('/stats/3/delta'),
          caption: path('/stats/3/caption'),
          tone: 'negative',
        },
        {
          id: 'chart',
          component: 'Chart',
          type: 'bar',
          unit: '$',
          title: path('/chart/title'),
          subtitle: path('/chart/subtitle'),
          categories: path('/chart/categories'),
          series: path('/chart/series'),
        },
        {
          id: 'table',
          component: 'DataTable',
          title: path('/table/title'),
          columns: path('/table/columns'),
          rows: path('/table/rows'),
        },
        {
          id: 'callout',
          component: 'Callout',
          title: path('/callout/title'),
          body: path('/callout/body'),
        },
        {
          id: 'caption',
          component: 'Caption',
          text: path('/caption'),
        },
      ],
    },
  },
] satisfies AgentToRendererMessage[];
