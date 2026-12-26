import { expect, test } from "bun:test"
import type { Plugin } from "@opencode/plugin/tui"
import plugin from "../src/tui"

async function setup(options: Record<string, unknown> = {}) {
  const standaloneModels: string[] = []
  const listeners = new Map<string, (event: { data: { sessionID: string } }) => void>()
  const prediction = Promise.withResolvers<string>()
  let accept: () => unknown = () => false
  let signal: AbortSignal | undefined
  const editor = {
    traits: { role: "prompt" },
    placeholder: "",
    plainText: "",
    visualCursor: { visualCol: 1, visualRow: 1 },
    width: 80,
    x: 0,
    y: 0,
    cursorOffset: 1,
    getTextRange: () => "",
    setText: (text: string) => {
      editor.plainText = text
    },
    gotoBufferEnd: () => {},
  }
  const empty = { list: () => [] }
  const context = {
    options,
    storage: { store: (_key: string, { initial }: { initial: object }) => [initial, () => {}] },
    ui: { slot: () => () => {}, router: { current: () => ({ type: "session", sessionID: "s" }) } },
    renderer: { currentFocusedEditor: editor },
    keymap: {
      layer: (build: () => { commands: { id: string; run: () => unknown }[] }) => {
        for (const command of build().commands) if (command.id === "autosuggestions.accept") accept = command.run
      },
    },
    location: { directory: "/repo" },
    data: {
      location: { model: { list: () => [{ providerID: "test", id: "mini", enabled: true }] } },
      session: {
        get: () => ({}),
        pending: empty,
        permission: empty,
        form: empty,
        message: {
          sync: async () => {},
          list: () => [
            {
              type: "assistant",
              content: [{ type: "text", text: "Done" }],
              model: { providerID: "test", id: "model" },
            },
          ],
        },
      },
      on: (name: string, listener: () => void) => {
        listeners.set(name, listener)
        return () => {}
      },
    },
    client: {
      experimental: {
        generate: {
          text: async ({ model }: { model: { id: string } }) => {
            standaloneModels.push(model.id)
            return { text: "agregá tests" }
          },
        },
      },
      session: {
        generate: async (input: { sessionID: string }, options: { signal: AbortSignal }) => {
          if (input.sessionID !== "s") throw new Error("wrong session")
          signal = options.signal
          return { text: await prediction.promise }
        },
      },
    },
  }
  const cleanup = await plugin.setup(context as unknown as Plugin.Context)
  const emit = (event: string) => listeners.get(`session.execution.${event}`)?.({ data: { sessionID: "s" } })
  emit("succeeded")
  await Bun.sleep(0)
  return {
    editor,
    standaloneModels,
    accept,
    cleanup,
    signal,
    emit,
    resolve: async () => {
      prediction.resolve("dale, hacelo")
      await Bun.sleep(0)
    },
  }
}

test("a late session prediction completes a one-character draft on Tab", async () => {
  const app = await setup()
  try {
    app.editor.plainText = "d"
    await Bun.sleep(100)
    await app.resolve()
    expect(app.editor.plainText).toBe("d")
    app.accept()
    expect(app.editor.plainText).toBe("dale, hacelo")
  } finally {
    await app.cleanup?.()
  }
})

test("a new turn invalidates even a prediction that ignores cancellation", async () => {
  const app = await setup()
  try {
    app.emit("started")
    expect(app.signal?.aborted).toBe(true)
    await app.resolve()
    expect(app.accept()).toBe(false)
    expect(app.editor.plainText).toBe("")
  } finally {
    await app.cleanup?.()
  }
})

test("opting out uses the standalone model for follow-ups", async () => {
  const app = await setup({ sessionFollowUps: false })
  try {
    expect(app.signal).toBeUndefined()
    expect(app.standaloneModels).toEqual(["mini"])
    app.accept()
    expect(app.editor.plainText).toBe("agregá tests")
  } finally {
    await app.cleanup?.()
  }
})

test("unrelated drafts still use the selected autocomplete model", async () => {
  const app = await setup({ model: "test/pinned", autocompleteDelay: 0 })
  try {
    expect(app.signal).toBeDefined()
    await app.resolve()
    app.editor.plainText = "agregá"
    await Bun.sleep(150)
    expect(app.standaloneModels).toEqual(["pinned"])
    app.accept()
    expect(app.editor.plainText).toBe("agregá tests")
  } finally {
    await app.cleanup?.()
  }
})
