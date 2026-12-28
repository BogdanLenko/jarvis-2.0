export { WidgetStateStore, generateWidgetId } from '@/telegram/widgets/store/WidgetStateStore'
export {
  DEFAULT_SURFACE_PITCH,
  DEFAULT_SURFACE_YAW,
  MAX_WIDGET_DATA_BYTES,
  MAX_WIDGET_QUERY_BYTES,
  WIDGET_EXPORT_PREFIX,
  WIDGET_SYNC_PREFIX,
  decodeCompactState,
  encodeCompactState,
  extractInitialState,
  formatCompactNumber,
  getStateKeys,
  parseWidgetQueryData,
} from '@/telegram/widgets/store/widget-state-codec'
export type { IParsedWidgetQuery } from '@/telegram/widgets/store/widget-state-codec'
