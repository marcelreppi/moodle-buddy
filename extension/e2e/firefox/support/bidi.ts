interface PendingCommand {
  resolve: (result: any) => void
  reject: (error: Error) => void
}

/** A connection to Firefox through WebDriver BiDi, https://w3c.github.io/webdriver-bidi/ */
export class BidiConnection {
  private lastCommandId = 0
  private pendingCommands = new Map<number, PendingCommand>()

  private constructor(private socket: WebSocket) {
    socket.addEventListener("message", ({ data }) => this.onMessage(JSON.parse(String(data))))
    socket.addEventListener("close", () => this.rejectPendingCommands())
  }

  static async connect(url: string): Promise<BidiConnection> {
    const socket = new WebSocket(url)
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener("open", () => resolve())
      socket.addEventListener("error", () => reject(new Error(`Could not connect to ${url}`)))
    })
    return new BidiConnection(socket)
  }

  async send(method: string, params: Record<string, unknown> = {}): Promise<any> {
    const id = ++this.lastCommandId
    return new Promise((resolve, reject) => {
      this.pendingCommands.set(id, { resolve, reject })
      this.socket.send(JSON.stringify({ id, method, params }))
    })
  }

  private onMessage(message: any): void {
    const command = this.pendingCommands.get(message.id)
    if (command === undefined) return

    this.pendingCommands.delete(message.id)
    if (message.type === "error") {
      command.reject(new Error(`${message.error}: ${message.message}`))
    } else {
      command.resolve(message.result)
    }
  }

  private rejectPendingCommands(): void {
    for (const command of this.pendingCommands.values()) {
      command.reject(new Error("Firefox closed the connection"))
    }
    this.pendingCommands.clear()
  }
}
