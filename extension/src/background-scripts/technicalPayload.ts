import { EventPayloadData, LogPayloadData } from "types"

const URL_REGEX = /\b[a-z][a-z\d+.-]*:\/\/\S+/gi
const REMOVED_URL = "[URL]"

/** Returns the event without anything that tells which websites the user visits. */
export function toTechnicalEvent({ event, eventData }: EventPayloadData): EventPayloadData {
  const { defaultMoodleURL: _defaultMoodleURL, ...technicalEventData } = eventData
  return { event, url: "", eventData: technicalEventData }
}

/** Returns the error without anything that tells which websites the user visits. */
export function toTechnicalLog(log: LogPayloadData): LogPayloadData {
  const { errorMessage, page, moodleGeneration, courseFormat } = log
  return {
    errorMessage: errorMessage.replace(URL_REGEX, REMOVED_URL),
    page,
    moodleGeneration,
    courseFormat,
  }
}
