export function formatTime(millis: number): string {
  return new Date(millis).toLocaleTimeString([], { hourCycle: "h23" })
}
