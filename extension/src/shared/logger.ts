import pino from "pino"
import { isDev } from "./environment"

export default pino({
  level: isDev ? "debug" : "info",
})
