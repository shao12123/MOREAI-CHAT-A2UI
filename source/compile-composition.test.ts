import { describe, expect, it } from 'vitest';
import { getValue, MessageProcessor, NodeResolver } from '@a2ui/web_core/v1_0';
import type { Message } from '@/types/conversation';

import { groupConsecutiveThinkMessages, parseMessagesToView } from '../message-view-model';
import { chatCatalog, CHAT_A2UI_CATALOG_ID } from './catalog';
import { compileA2uiComposition, composeChatA2ui } from './compile-composition';

const stats = {
  fallback: '两项都已完成。',
  nodes: [
    { component: 'Stat', label: '打开', value: '12', tone: 'accent' },
    { component: 'Callout', title: '结论', body: '没有落后项。' },
  ],
};

const regions = {
  fallback: '北区高于南区。',
  nodes: [
    {
      component: 'Chart',
      type: 'bar',
      title: '两区对比',
      unit: '万',
      categories: ['北区', '南区'],
      series: [{ name: '金额', values: [12, 9] }],
    },
    {
      component: 'DataTable',
      columns: [{ key: 'region', label: '地区' }],
      rows: [{ region: '北区' }, { region: '南区' }],
    },
  ],
};

function componentNames(json: string): string[] {
  const surface = compileA2uiComposition(json);
  const update = surface?.messages.find((message) => 'updateComponents' in message);
  if (!update || !('updateComponents' in update)) return [];
  return update.updateComponents.components.map((component) => String(component.component));
}

describe('a2ui composition', () => {
  it('keeps only the components the model selected', () => {
    expect(componentNames(JSON.stringify(stats))).toEqual(['Stat', 'Callout', 'Column']);
    expect(componentNames(JSON.stringify(regions))).toEqual(['Chart', 'DataTable', 'Column']);
  });

  it('draws a pie when the model asks for a share, and keeps the other new blocks', () => {
    const reply = {
      fallback: '华东占一半。',
      nodes: [
        {
          component: 'PieChart',
          title: '地区占比',
          donut: true,
          slices: [
            { label: '华东', value: 50 },
            { label: '华南', value: 30 },
            { label: '其他', value: 20 },
          ],
        },
        {
          component: 'LineChart',
          categories: ['一月', '二月'],
          series: [{ name: '销售额', values: [10, 12] }],
        },
        { component: 'StatGroup', items: [{ label: '合计', value: '100', delta: '+8' }] },
        { component: 'Timeline', items: [{ title: '复盘', time: 'Q4', detail: '已完成' }] },
      ],
    };
    const surface = compileA2uiComposition(JSON.stringify(reply));
    const update = surface?.messages.find((message) => 'updateComponents' in message);
    if (!update || !('updateComponents' in update)) throw new Error('missing components');
    const names = update.updateComponents.components.map((item) => item.component);
    expect(names).toEqual(['Chart', 'Chart', 'StatGroup', 'Timeline', 'Column']);
    const charts = update.updateComponents.components.filter((item) => item.component === 'Chart');
    expect(charts[0]).toMatchObject({ type: 'pie', donut: true });
    expect(charts[1]).toMatchObject({ type: 'line' });
    const processor = new MessageProcessor([chatCatalog]);
    expect(processor.processMessagesWithErrors(surface?.messages ?? []).map((error) => error.error.message)).toEqual(
      [],
    );
    processor.dispose();
  });

  it('places real image urls in the reply and drops a script url', () => {
    const reply = {
      fallback: '两张实拍。',
      nodes: [
        { component: 'Image', url: 'https://example.com/one.jpg', alt: '外观', caption: '正面' },
        {
          component: 'ImageGrid',
          columns: 2,
          items: [{ url: 'https://example.com/two.jpg', caption: '侧面' }, { url: 'https://example.com/three.jpg' }],
        },
        { component: 'Image', url: 'javascript:alert(1)', alt: '不要' },
      ],
    };
    const surface = compileA2uiComposition(JSON.stringify(reply));
    const update = surface?.messages.find((message) => 'updateComponents' in message);
    if (!update || !('updateComponents' in update)) throw new Error('missing components');
    expect(update.updateComponents.components.map((item) => item.component)).toEqual(['Image', 'ImageGrid', 'Column']);
    const processor = new MessageProcessor([chatCatalog]);
    expect(processor.processMessagesWithErrors(surface?.messages ?? []).map((error) => error.error.message)).toEqual(
      [],
    );
    const root = processor.getSurface('chat-a2ui');
    expect(root?.dataModel.get('/image_2/url')).toBe('https://example.com/one.jpg');
    expect(root?.dataModel.get('/imagegrid_3/items')).toEqual([
      { url: 'https://example.com/two.jpg', caption: '侧面' },
      { url: 'https://example.com/three.jpg' },
    ]);
    processor.dispose();
  });

  it('keeps image size, allocation bars, scales, and an eleven-image grid', () => {
    const reply = {
      fallback: '先看图和占比。',
      nodes: [
        { component: 'Image', url: 'https://example.com/logo.jpg', alt: '标志', size: 'avatar' },
        { component: 'Image', url: 'https://example.com/thumb.jpg', alt: '缩略图', size: 'small' },
        {
          component: 'ImageGrid',
          columns: 3,
          items: Array.from({ length: 11 }, (_, index) => ({ url: `https://example.com/${index + 1}.jpg` })),
        },
        {
          component: 'AllocationBar',
          title: '持仓',
          items: [
            { label: '股票', value: 60 },
            { label: '债券', value: 40 },
          ],
        },
        {
          component: 'Scale',
          title: '情绪',
          steps: 5,
          startLabel: '低落',
          endLabel: '高涨',
        },
      ],
    };
    const surface = compileA2uiComposition(JSON.stringify(reply));
    const update = surface?.messages.find((message) => 'updateComponents' in message);
    if (!update || !('updateComponents' in update)) throw new Error('missing components');
    expect(update.updateComponents.components.map((item) => item.component)).toEqual([
      'Image',
      'Image',
      'ImageGrid',
      'AllocationBar',
      'Scale',
      'Column',
    ]);
    expect(update.updateComponents.components[0]).toMatchObject({ size: 'avatar' });
    expect(update.updateComponents.components[1]).toMatchObject({ size: 'small' });
    const processor = new MessageProcessor([chatCatalog]);
    expect(processor.processMessagesWithErrors(surface?.messages ?? []).map((error) => error.error.message)).toEqual(
      [],
    );
    const root = processor.getSurface('chat-a2ui');
    expect(root?.dataModel.get('/imagegrid_4/items')).toHaveLength(11);
    expect(root?.dataModel.get('/allocationbar_5/items')).toEqual([
      { label: '股票', value: 60 },
      { label: '债券', value: 40 },
    ]);
    expect(root?.dataModel.get('/scale_6/startLabel')).toBe('低落');
    processor.dispose();

    const tooMany = {
      fallback: '图太多。',
      nodes: [
        {
          component: 'ImageGrid',
          items: Array.from({ length: 13 }, (_, index) => ({ url: `https://example.com/${index + 1}.jpg` })),
        },
      ],
    };
    expect(compileA2uiComposition(JSON.stringify(tooMany))).toBeUndefined();
  });

  it('renders a model reply that uses callout text inside a json fence', () => {
    const reply = {
      fallback: '仅华北区未达标。',
      nodes: [
        {
          component: 'Column',
          gap: 16,
          children: [
            { component: 'Heading', level: 2, text: '本季度各地区销售额与目标对比' },
            {
              component: 'Callout',
              tone: 'warning',
              title: '未达标地区：华北',
              text: '华北区实际销售额 365 万元，未达到 400 万元目标。',
            },
            {
              component: 'Grid',
              columns: 3,
              children: [{ component: 'Stat', label: '四区总销售额', value: '1,660 万元', delta: '总目标 1,620 万元' }],
            },
          ],
        },
      ],
    };
    const composed = composeChatA2ui(`\`\`\`json\n${JSON.stringify(reply)}\n\`\`\``, undefined);
    expect(composed.body).toBe('');
    expect(componentNames(JSON.stringify(reply))).toEqual(['Heading', 'Callout', 'Stat', 'Grid', 'Column']);

    const processor = new MessageProcessor([chatCatalog]);
    const errors = processor.processMessagesWithErrors(composed.a2ui?.messages ?? []);
    expect(errors.map((error) => error.error.message)).toEqual([]);
    const surface = processor.getSurface('chat-a2ui');
    expect(surface?.componentsModel.get('root')?.type).toBe('Column');
    expect(surface?.componentsModel.get('heading_2')?.type).toBe('Heading');
    expect(surface?.dataModel.get('/heading_2/text')).toBe('本季度各地区销售额与目标对比');
    if (!surface) return;
    const resolver = new NodeResolver(surface);
    expect(getValue(resolver.rootNode)?.type).toBe('Column');
    resolver.dispose();
    processor.dispose();
  });

  it('renders nodes that use type as the component name', () => {
    const reply = {
      fallback: '华南未达标。',
      nodes: [
        {
          type: 'Column',
          gap: 3,
          children: [
            {
              type: 'Heading',
              eyebrow: '季度业绩对比（虚拟数据）',
              text: '四个地区销售额与目标对比',
              subtitle: '单位：万元',
            },
            {
              type: 'Chart',
              title: '各地区销售额 vs 目标',
              unit: '万元',
              categories: ['华东', '华北', '华南', '西部'],
              series: [
                { name: '实际销售额', values: [520, 410, 340, 295] },
                { name: '目标', values: [480, 400, 420, 280] },
              ],
            },
          ],
        },
      ],
    };
    const composed = composeChatA2ui(`已整理。\n\n\`\`\`json\n${JSON.stringify(reply)}\n\`\`\``, undefined);
    expect(composed.body).toBe('已整理。');
    expect(componentNames(JSON.stringify(reply))).toEqual(['Heading', 'Chart', 'Column']);
    const processor = new MessageProcessor([chatCatalog]);
    const errors = processor.processMessagesWithErrors(composed.a2ui?.messages ?? []);
    expect(errors.map((error) => error.error.message)).toEqual([]);
    expect(processor.getSurface('chat-a2ui')?.dataModel.get('/chart_3/unit')).toBe('万元');
    processor.dispose();

    const collapsed = `{"fallback":"华南未达标","nodes":[{"type":"Column","children":[{"type":"Heading","text":"对比"},{"type":"Chart","type":"bar","categories":["华东","华南"],"series":[{"name":"实际","values":[520,340]}]}]}]}`;
    expect(componentNames(collapsed)).toEqual(['Heading', 'Chart', 'Column']);
  });

  it('follows a different model tree instead of one fixed layout', () => {
    const onlyCallout = {
      fallback: '三项都已完成。',
      nodes: [{ component: 'Callout', title: '进度', text: '没有未完成项。' }],
    };
    expect(componentNames(JSON.stringify(onlyCallout))).toEqual(['Callout', 'Column']);
    expect(componentNames(JSON.stringify(regions))).toEqual(['Chart', 'DataTable', 'Column']);
  });

  it('keeps the recognized components when the model adds an unknown one', () => {
    const broken = {
      nodes: [
        { component: 'Stat', label: '打开', value: '1' },
        { component: 'Pie', type: 'pie' },
      ],
    };
    expect(componentNames(JSON.stringify(broken))).toEqual(['Stat', 'Column']);
  });

  it('keeps markdown and surfaces in the order the model wrote them', () => {
    const reply = [
      '先看各地区占比。',
      '```a2ui',
      JSON.stringify({
        fallback: '华东占一半。',
        nodes: [
          {
            component: 'PieChart',
            slices: [
              { label: '华东', value: 50 },
              { label: '华南', value: 50 },
            ],
          },
        ],
      }),
      '```',
      '再看四个月的变化。',
      '```a2ui',
      JSON.stringify({
        fallback: '四月最高。',
        nodes: [
          {
            component: 'LineChart',
            categories: ['一月', '二月'],
            series: [{ name: '访问', values: [12, 18] }],
          },
        ],
      }),
      '```',
      '结论写在最后。',
    ].join('\n');
    const messages: Message[] = [
      { id: 1, type: 'user', stage: 'user_content', timestamp: '10:00', message: '看看这些数' },
      { id: 2, type: 'assistant', stage: 'complete', status: 'completed', timestamp: '10:01', message: reply },
    ];
    const view = parseMessagesToView(messages);
    const assistant = view.find((item) => item.messageType === 'common' && item.type === 'assistant');
    expect(assistant?.messageType).toBe('common');
    if (assistant?.messageType !== 'common') return;
    expect(assistant.a2uiParts?.map((part) => part.kind)).toEqual(['markdown', 'a2ui', 'markdown', 'a2ui', 'markdown']);
    expect(assistant.a2uiParts?.[0]?.text).toContain('先看各地区占比');
    expect(assistant.a2uiParts?.[2]?.text).toContain('再看四个月的变化');
    expect(assistant.a2uiParts?.[4]?.text).toContain('结论写在最后');
    expect(assistant.content.includes('```')).toBe(false);
  });

  it('draws a temperature chart from a json fence and hides a block that cannot be drawn', () => {
    const chart = {
      fallback: '北京这几天最高温在 0 到 3 度。',
      nodes: [
        {
          component: 'Card',
          title: '北京近期气温走势',
          children: [
            {
              component: 'LineChart',
              categories: ['12/18', '12/19', '12/20'],
              series: [{ name: '最高温', values: ['0℃', '1℃', '3℃'] }],
            },
          ],
        },
      ],
    };
    const drawn = composeChatA2ui(`先看气温。\n\n\`\`\`json\n${JSON.stringify(chart)}\n\`\`\``, undefined);
    expect(drawn.body).toBe('先看气温。');
    expect(drawn.parts?.some((part) => part.kind === 'a2ui')).toBe(true);
    expect(drawn.body.includes('component')).toBe(false);

    const broken = `结论在图表前面。\n\n\`\`\`json\n{"fallback":"只保留这句结论。","nodes":[{"component":"Grid","columns":9,"children":[{"component":"Text","text":"不会出现"}],},]}\n\`\`\``;
    const hidden = composeChatA2ui(broken, undefined);
    expect(hidden.body).toContain('结论在图表前面');
    expect(hidden.body).toContain('只保留这句结论。');
    expect(hidden.body.includes('```')).toBe(false);
    expect(hidden.body.includes('"component"')).toBe(false);
  });

  it('removes the fence from the reply and keeps the surrounding sentence', () => {
    const reply = `先看结果。\n\n\`\`\`a2ui\n${JSON.stringify(stats)}\n\`\`\``;
    const composed = composeChatA2ui(reply, undefined);
    expect(composed.body).toBe('先看结果。');
    expect(composed.a2ui?.surfaceId).toBe('chat-a2ui');
  });

  it('shows the composed surface on the assistant message', () => {
    const messages: Message[] = [
      {
        id: 1,
        type: 'user',
        stage: 'user_content',
        timestamp: '10:00',
        message: '对比北区和南区',
      },
      {
        id: 2,
        type: 'assistant',
        stage: 'complete',
        status: 'completed',
        timestamp: '10:01',
        message: `\`\`\`a2ui\n${JSON.stringify(regions)}\n\`\`\``,
      },
    ];
    const view = parseMessagesToView(messages);
    const assistant = view.find((item) => item.messageType === 'common' && item.type === 'assistant');
    expect(assistant?.messageType).toBe('common');
    if (assistant?.messageType !== 'common') return;
    expect(assistant.content).toBe('');
    expect(assistant.a2ui?.messages.some((message) => 'updateComponents' in message)).toBe(true);
  });

  it('still shows the surface after empty replies are removed from the turn', () => {
    const fence = `\`\`\`a2ui\n${JSON.stringify(stats)}\n\`\`\``;
    const messages: Message[] = [
      {
        id: 1,
        type: 'user',
        stage: 'user_content',
        timestamp: '10:00',
        message: '对比打开次数',
      },
      {
        id: 2,
        type: 'assistant',
        stage: 'complete',
        status: 'completed',
        timestamp: '10:01',
        message: fence,
      },
    ];
    const view = groupConsecutiveThinkMessages(parseMessagesToView(messages));
    const assistant = view.find((item) => item.messageType === 'common' && item.type === 'assistant');
    expect(assistant?.messageType).toBe('common');
    if (assistant?.messageType !== 'common') return;
    expect(assistant.a2ui?.messages.some((message) => 'updateComponents' in message)).toBe(true);
    expect(assistant.content).toBe('');
  });

  it('replaces the streamed protocol text with the surface', () => {
    const fence = `\`\`\`a2ui\n${JSON.stringify(regions)}\n\`\`\``;
    const messages: Message[] = [
      {
        id: 1,
        type: 'user',
        stage: 'user_content',
        timestamp: '10:00',
        message: '对比北区和南区',
      },
      {
        id: 2,
        type: 'system',
        stage: 'ai_delta',
        status: 'completed',
        timestamp: '10:01',
        message: fence,
      },
      {
        id: 3,
        type: 'system',
        stage: 'complete',
        status: 'completed',
        timestamp: '10:01',
        message: fence,
      },
    ];
    const view = groupConsecutiveThinkMessages(parseMessagesToView(messages));
    const replies = view.filter((item) => item.messageType === 'common' && item.type !== 'user');
    expect(replies.some((item) => item.messageType === 'common' && item.a2ui)).toBe(true);
    expect(replies.every((item) => item.messageType === 'common' && !item.content.includes('```'))).toBe(true);
  });

  it('keeps the surface when the completed reply has already dropped the streamed fence', () => {
    const prose = '已为您整理本季度销售复盘：';
    const fence = `${prose}\n\n\`\`\`a2ui\n${JSON.stringify(regions)}\n\`\`\``;
    const stored = composeChatA2ui(fence, undefined).a2ui;
    const messages: Message[] = [
      {
        id: 1,
        type: 'user',
        stage: 'user_content',
        timestamp: '16:43',
        message: '做一份销售复盘',
      },
      {
        id: 2,
        type: 'system',
        stage: 'ai_delta',
        status: 'completed',
        timestamp: '16:44',
        message: fence,
      },
      {
        id: 3,
        type: 'assistant',
        stage: 'complete',
        status: 'completed',
        timestamp: '16:44',
        message: prose,
        content: { a2ui: stored, response: prose },
      },
    ];
    const view = parseMessagesToView(messages);
    const replies = view.filter((item) => item.messageType === 'common' && item.type !== 'user');
    expect(replies).toHaveLength(1);
    const reply = replies[0];
    expect(reply?.messageType).toBe('common');
    if (reply?.messageType !== 'common') return;
    expect(reply.content).toBe(prose);
    expect(reply.content.includes('```')).toBe(false);
    expect(reply.a2ui?.surfaceId).toBe('chat-a2ui');
    expect(reply.a2ui?.messages.some((message) => 'updateComponents' in message)).toBe(true);
  });

  it('uses the stored surface when the streamed fence is cut off', () => {
    const prose = '已为您整理本季度销售复盘：';
    const fence = `${prose}\n\n\`\`\`a2ui\n${JSON.stringify(regions)}\n\`\`\``;
    const stored = composeChatA2ui(fence, undefined).a2ui;
    const messages: Message[] = [
      {
        id: 1,
        type: 'user',
        stage: 'user_content',
        timestamp: '16:43',
        message: '做一份销售复盘',
      },
      {
        id: 2,
        type: 'system',
        stage: 'ai_delta',
        status: 'completed',
        timestamp: '16:44',
        message: fence.slice(0, 80),
      },
      {
        id: 3,
        type: 'assistant',
        stage: 'complete',
        status: 'completed',
        timestamp: '16:44',
        message: prose,
        content: { a2ui: stored, response: prose },
      },
    ];
    const view = parseMessagesToView(messages);
    const replies = view.filter((item) => item.messageType === 'common' && item.type !== 'user');
    expect(replies).toHaveLength(1);
    const reply = replies[0];
    expect(reply?.messageType).toBe('common');
    if (reply?.messageType !== 'common') return;
    expect(reply.content).toBe(prose);
    expect(reply.a2ui?.surfaceId).toBe('chat-a2ui');
  });

  it('renders a stored surface whose outer id is column-1', () => {
    const stored = {
      surfaceId: 'chat-a2ui',
      fallback: '华北未达标。',
      messages: [
        { version: '1.0' as const, createSurface: { surfaceId: 'chat-a2ui', catalogId: CHAT_A2UI_CATALOG_ID } },
        {
          version: '1.0' as const,
          updateDataModel: {
            surfaceId: 'chat-a2ui',
            path: '/',
            value: {
              'heading-2': { text: '四个地区' },
              'chart-3': {
                title: '销售额',
                unit: '万元',
                categories: ['华东'],
                series: [{ name: '实际', values: [520] }],
              },
            },
          },
        },
        {
          version: '1.0' as const,
          updateComponents: {
            surfaceId: 'chat-a2ui',
            components: [
              { id: 'heading-2', component: 'Heading', text: { '@path': '/heading-2/text' } },
              {
                id: 'chart-3',
                component: 'Chart',
                type: 'bar',
                title: { '@path': '/chart-3/title' },
                unit: { '@path': '/chart-3/unit' },
                categories: { '@path': '/chart-3/categories' },
                series: { '@path': '/chart-3/series' },
              },
              { id: 'column-1', component: 'Column', gap: 3, children: ['heading-2', 'chart-3'] },
            ],
          },
        },
      ],
    };
    const composed = composeChatA2ui('已按地区整理。', stored);
    const processor = new MessageProcessor([chatCatalog]);
    const errors = processor.processMessagesWithErrors(composed.a2ui?.messages ?? []);
    expect(errors.map((error) => error.error.message)).toEqual([]);
    const surface = processor.getSurface('chat-a2ui');
    expect(surface?.componentsModel.get('root')?.type).toBe('Column');
    expect(surface?.dataModel.get('/heading_2/text')).toBe('四个地区');
    expect(surface?.dataModel.get('/chart_3/unit')).toBe('万元');
    processor.dispose();
  });

  it('nests row, card and tabs when the model chooses that layout', () => {
    const reply = {
      fallback: '西南未达标。',
      nodes: [
        {
          component: 'Row',
          distribution: 'spaceBetween',
          children: [
            {
              component: 'Card',
              title: '对比',
              children: [
                {
                  component: 'Chart',
                  categories: ['华东', '西南'],
                  series: [{ name: '实际', values: [1280, 520] }],
                  unit: '万元',
                },
              ],
            },
            {
              component: 'Tabs',
              tabs: [
                { label: '进度', children: [{ component: 'Progress', label: '西南', value: 80, tone: 'negative' }] },
                {
                  label: '名单',
                  children: [
                    {
                      component: 'List',
                      items: [{ title: '西南区', detail: '差 130 万', badge: '未达标', tone: 'negative' }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    expect(componentNames(JSON.stringify(reply))).toEqual(['Chart', 'Card', 'Progress', 'List', 'Tabs', 'Row']);
    const surface = compileA2uiComposition(JSON.stringify(reply));
    const processor = new MessageProcessor([chatCatalog]);
    const errors = processor.processMessagesWithErrors(surface?.messages ?? []);
    expect(errors.map((error) => error.error.message)).toEqual([]);
    expect(processor.getSurface('chat-a2ui')?.componentsModel.get('root')?.type).toBe('Row');
    processor.dispose();
  });

  it('unwraps a lone card so the surface is not framed twice', () => {
    const titled = {
      fallback: '先看气温。',
      nodes: [
        {
          component: 'Card',
          title: '北京近期气温走势',
          children: [{ component: 'Text', text: '最高温在 0 到 3 度。' }],
        },
      ],
    };
    expect(componentNames(JSON.stringify(titled))).toEqual(['Text', 'Section']);

    const plain = {
      fallback: '先看结论。',
      nodes: [
        {
          component: 'Card',
          children: [{ component: 'Callout', title: '结论', text: '先看结构。' }],
        },
      ],
    };
    expect(componentNames(JSON.stringify(plain))).toEqual(['Callout', 'Column']);
  });

  it('prefers the stored surface over a leftover fence', () => {
    const stored = compileA2uiComposition(JSON.stringify(stats));
    const composed = composeChatA2ui(`\`\`\`a2ui\n${JSON.stringify(regions)}\n\`\`\``, stored);
    expect(composed.a2ui?.fallback).toBe('两项都已完成。');
  });

  it('compiles button and choice follow-up text', () => {
    const reply = {
      fallback: '先选一个约束。',
      nodes: [
        {
          component: 'Choice',
          title: '风险偏好',
          options: [{ label: '稳健', send: '按稳健偏好继续' }, '进取'],
        },
        { component: 'Button', label: '生成方案', send: '生成我的投资方案' },
      ],
    };
    expect(componentNames(JSON.stringify(reply))).toEqual(['Choice', 'Button', 'Column']);
    const surface = compileA2uiComposition(JSON.stringify(reply));
    const processor = new MessageProcessor([chatCatalog]);
    expect(processor.processMessagesWithErrors(surface?.messages ?? []).map((error) => error.error.message)).toEqual([]);
    processor.dispose();
  });

  it('renders a closed fence while streaming and hides an unclosed one', () => {
    const closed = `先看对比。\n\n\`\`\`a2ui\n${JSON.stringify(regions)}\n\`\`\``;
    const open = `${closed}\n\n\`\`\`a2ui\n{"fallback":"还在写"`;
    const streamed = (message: string): Message[] => [
      { id: 1, type: 'user', stage: 'user_content', timestamp: '10:00', message: '对比两区' },
      { id: 2, type: 'system', stage: 'ai_delta', status: 'running', timestamp: '10:01', message },
    ];
    const closedView = parseMessagesToView(streamed(closed));
    const closedReply = closedView.find((item) => item.messageType === 'common' && item.type !== 'user');
    expect(closedReply?.messageType).toBe('common');
    if (closedReply?.messageType !== 'common') return;
    expect(closedReply.a2uiParts?.some((part) => part.kind === 'a2ui')).toBe(true);
    expect(closedReply.a2uiParts?.every((part) => part.kind !== 'markdown' || !part.text.includes('```'))).toBe(true);

    const openView = parseMessagesToView(streamed(open));
    const openReply = openView.find((item) => item.messageType === 'common' && item.type !== 'user');
    expect(openReply?.messageType).toBe('common');
    if (openReply?.messageType !== 'common') return;
    expect(openReply.a2uiParts?.some((part) => part.kind === 'a2ui')).toBe(true);
    expect(openReply.a2uiParts?.every((part) => part.kind !== 'markdown' || !part.text.includes('```a2ui'))).toBe(true);
    expect(openReply.a2uiParts?.some((part) => part.kind === 'markdown' && part.text.includes('"fallback"'))).toBe(false);
  });
});
