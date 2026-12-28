/** @jsxImportSource @opentui/solid */
import type { Plugin } from "@opencode/plugin/tui"
import type { BoxRenderable } from "@opentui/core"
import { createSignal, Show } from "solid-js"

export interface GhostText {
  readonly x: number
  readonly y: number
  readonly text: string
}

/**
 * Draws ghost text at a screen position, on a layer above the prompt. The textarea cannot draw text after the
 * cursor, and inserting real text would be sent on Enter, so suggestions are drawn here instead.
 *
 * GhostText positions are screen cells, but an absolutely positioned box is placed relative to its parent: the
 * `app` slot renders inside the main column, which starts after the vertical session tabs. The parent's screen
 * offset is subtracted on every show, so the tabs column cannot shift the ghost text to the right.
 */
export function createOverlay(context: Plugin.Context) {
  const [ghost, setGhost] = createSignal<GhostText>()
  let box: BoxRenderable | undefined
  let parent = { x: 0, y: 0 }
  let drawn: GhostText | undefined

  const parentOffset = () => {
    const owner = box && !box.isDestroyed ? box.parent : undefined
    if (owner) parent = { x: owner.screenX, y: owner.screenY }
    return parent
  }

  const unregister = context.ui.slot({
    append: "app",
    render: () => (
      <Show when={ghost()}>
        {(current) => (
          <box
            position="absolute"
            left={current().x}
            top={current().y}
            height={1}
            zIndex={1000}
            ref={(renderable: BoxRenderable) => {
              box = renderable
            }}
          >
            <text wrapMode="none" fg={context.theme.text.muted}>
              {current().text}
            </text>
          </box>
        )}
      </Show>
    ),
  })
  return {
    show(next: GhostText) {
      const offset = parentOffset()
      const placed: GhostText = { x: next.x - offset.x, y: next.y - offset.y, text: next.text }
      if (drawn?.x === placed.x && drawn.y === placed.y && drawn.text === placed.text) return
      drawn = placed
      setGhost(placed)
    },
    hide() {
      drawn = undefined
      if (ghost()) setGhost(undefined)
    },
    dispose: unregister,
  }
}
