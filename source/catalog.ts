/**
 * 对话仪表盘的 A2UI 目录。
 * 组件实现在 components.tsx；这份目录只负责 id、协议版本和注册，供消息处理器按 catalogId 找组件。
 */
import { Catalog } from '@a2ui/web_core/v1_0';
import type { ReactCatalogComponent } from '@a2ui/react';

import catalogDocument from './catalog.json';
import {
  CalloutView,
  CaptionView,
  ChartView,
  ColumnView,
  DataTableView,
  GridView,
  HeadingView,
  StatView,
} from './components';
import { BadgeView, CardView, DividerView, ListView, ProgressView, RowView, TabsView, TextView } from './layout';
import {
  AccordionView,
  AlertView,
  AllocationBarView,
  ButtonView,
  ChoiceView,
  CodeBlockView,
  ComparisonTableView,
  GaugeView,
  ImageGridView,
  ImageView,
  KeyValueListView,
  QuoteView,
  RadialProgressView,
  RatingView,
  ScaleView,
  SectionView,
  SparklineView,
  StatGroupView,
  TagListView,
  TimelineView,
} from './more-views';

const CHAT_A2UI_COMPONENTS = [
  ColumnView,
  RowView,
  GridView,
  CardView,
  ListView,
  TabsView,
  DividerView,
  HeadingView,
  TextView,
  StatView,
  BadgeView,
  ProgressView,
  ChartView,
  DataTableView,
  CalloutView,
  CaptionView,
  SectionView,
  AccordionView,
  QuoteView,
  CodeBlockView,
  AlertView,
  StatGroupView,
  KeyValueListView,
  TagListView,
  TimelineView,
  ComparisonTableView,
  RadialProgressView,
  RatingView,
  SparklineView,
  GaugeView,
  ImageView,
  ImageGridView,
  AllocationBarView,
  ScaleView,
  ButtonView,
  ChoiceView,
];

export const CHAT_A2UI_CATALOG_ID = catalogDocument.catalogId;

export const chatCatalog = new Catalog<ReactCatalogComponent>(
  catalogDocument.catalogId,
  catalogDocument.protocolVersion,
  CHAT_A2UI_COMPONENTS,
);
