export { prepareOutgoingMedia } from '@/telegram/delivery/rich-media/rich-media-parser'
export { extractAskBlocks, extractTaskBlocks, extractWidgetBlocks } from '@/telegram/delivery/rich-media/widget-block-parser'
export type {
  IOutgoingDocument,
  IOutgoingPhoto,
  IPreparedOutgoingMedia,
} from '@/telegram/delivery/rich-media/rich-media-parser'
export type { IExtractedWidget, IExtractedWidgetsResult } from '@/telegram/delivery/rich-media/widget-block-parser'
