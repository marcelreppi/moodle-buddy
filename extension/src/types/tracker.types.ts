import { SupportedPage } from "./extension.types"

export interface BasePayload {
  browser: "firefox" | "chrome"
  // Missing if a Firefox user chose to send no browser ID
  browserId?: string
  dev: boolean
  version: string
}

export interface EventPayloadData {
  event: string
  url: string
  eventData: Record<string, unknown>
}
export type EventPayload = BasePayload & EventPayloadData

export interface DownloadPayloadData {
  fileCount: number
  byteCount: number
  errorCount: number
  interruptCount: number
  addCount: number
  removeCount: number
  // Number of interrupted files per interruption reason of the browser
  interruptReasons?: Record<string, number>
}
export type DownloadPayload = BasePayload & DownloadPayloadData

export interface PagePayloadData {
  content: string
  page: SupportedPage
  url: string
}
export type PagePayload = BasePayload & PagePayloadData

export interface FeedbackPayloadData {
  subject: string
  content: string
}
export type FeedbackPayload = BasePayload & FeedbackPayloadData

export interface MoodleDiagnostics {
  moodleGeneration?: "3.x" | "4.0-4.3" | "4.4-4.5" | "5.0+"
  moodleTheme?: string
  courseFormat?: string
}

export interface LogPayloadData extends MoodleDiagnostics {
  errorMessage: string
  page?: SupportedPage
  url?: string
  fileName?: string
}
export type LogPayload = BasePayload & LogPayloadData

export type AdditionalPayloadData =
  EventPayloadData | DownloadPayloadData | PagePayloadData | FeedbackPayloadData | LogPayloadData

export type Payload = EventPayload | DownloadPayload | PagePayload | FeedbackPayload | LogPayload
