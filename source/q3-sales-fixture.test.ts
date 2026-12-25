import { describe, expect, it } from 'vitest';
import { MessageProcessor } from '@a2ui/web_core/v1_0';

import catalogDocument from './catalog.json';
import { chatCatalog } from './catalog';
import { q3SalesMessages, Q3_SALES_SURFACE_ID } from './q3-sales-fixture';

describe('q3 sales a2ui fixture', () => {
  it('registers the same components the catalog document lists', () => {
    expect(chatCatalog.id).toBe(catalogDocument.catalogId);
    expect([...chatCatalog.components.keys()].sort()).toEqual(Object.keys(catalogDocument.components).sort());
  });

  it('builds a surface whose headline and regional totals stay consistent', () => {
    const processor = new MessageProcessor([chatCatalog]);
    const errors = processor.processMessagesWithErrors(q3SalesMessages);
    expect(errors.map((error) => error.error.message)).toEqual([]);

    const surface = processor.getSurface(Q3_SALES_SURFACE_ID);
    expect(surface?.componentsModel.get('root')?.type).toBe('Column');
    expect(surface?.dataModel.get('/heading/text')).toBe('Q3 Sales Performance by Region');

    const actual = surface?.dataModel.get<number[]>('/chart/series/0/values') ?? [];
    const target = surface?.dataModel.get<number[]>('/chart/series/1/values') ?? [];
    const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
    expect(Number(sum(actual).toFixed(1))).toBe(48.2);
    expect(Number(sum(target).toFixed(1))).toBe(46);
    processor.dispose();
  });
});
