// OpenCode TUI plugin: LimitRelay's limits in the sidebar footer and on the home screen.
import { Plugin } from "@opencode/plugin/tui"
import { execFile } from "node:child_process"
import { readFileSync, readdirSync, statSync } from "node:fs"
import { homedir } from "node:os"
import path from "node:path"
import * as format from "./format.js"

let command = { node: "node", bin: "limitrelay" }
try {
  command = { ...command, ...JSON.parse(readFileSync(new URL("./command.json", import.meta.url), "utf8")) }
} catch {
  // Fall back to PATH when run from a copy without command.json.
}

const folder = process.env.LIMITRELAY_HOME || path.join(homedir(), ".limitrelay")

// changes whenever any window, project or terminal stores a new reading
function figures() {
  try {
    return readdirSync(folder).filter((n) => format.FIGURES.test(n)).map((n) => n + (statSync(path.join(folder, n), { throwIfNoEntry: false })?.mtimeMs ?? "")).join()
  } catch {
    return ""
  }
}

function cutoffs() {
  const file = path.join(folder, "config.json")
  try {
    const config = JSON.parse(readFileSync(file, "utf8"))
    return { warn: Number(config.warn) || 70, crit: Number(config.crit) || 90 }
  } catch {
    return { warn: 70, crit: 90 }
  }
}

export default Plugin.define({
  id: "limitrelay.limits",
  setup(context) {
    const [state, update] = context.storage.memory("state", { initial: { rows: [], loaded: false } })
    const limits = cutoffs()
    let disposed = false
    let busy = false
    let seen = ""
    let turn = null as number | null
    let at = 0

    const refresh = () => {
      if (busy || disposed) return
      busy = true
      seen = figures()
      at = Date.now()
      execFile(command.node, [command.bin, "statusline", "opencode"], { timeout: 45000, maxBuffer: 4 * 1024 * 1024, windowsHide: true }, (err, stdout) => {
        busy = false
        if (disposed) return
        if (err) return update((draft) => { draft.loaded = true })
        try {
          const rows = JSON.parse(stdout)
          turn = format.turn(rows)
          if (Array.isArray(rows)) update((draft) => { draft.rows = rows; draft.loaded = true })
        } catch {
          update((draft) => { draft.loaded = true })
        }
      })
    }

    const color = (pct) => {
      const level = format.tone(pct, limits.warn, limits.crit)
      return level === "error" ? context.theme.text.feedback.error.base
        : level === "warning" ? context.theme.text.feedback.warning.base
        : context.theme.text.base
    }

    function Sidebar() {
      return (
        <box flexDirection="column" gap={0}>
          <text fg={context.theme.hue.accent[500]}>LimitRelay</text>
          {(() => {
            const rows = format.activeRows(state.rows)
            return rows.length
              ? rows.map((row) => (
                <box flexDirection="row" gap={1}>
                  <text fg={context.theme.text.muted}>{format.clip(row.name)}</text>
                  {row.windows.map((w) => (
                    <text fg={color(w.pct)}>{`${w.tag} ${Math.round(w.pct)}%`}</text>
                  ))}
                </box>
              ))
              : <text fg={context.theme.text.muted}>{state.loaded ? "No limits reported yet" : "Reading limits…"}</text>
          })()}
        </box>
      )
    }

    function HomeStatus() {
      return (
        <text fg={context.theme.text.muted}>
          {(() => {
            const pick = format.best(state.rows)
            return pick ? `LimitRelay · ${format.clip(pick.name, 16)} ${Math.max(0, pick.left)}% left` : "LimitRelay"
          })()}
        </text>
      )
    }

    const disposers = [
      context.ui.slot({ append: "sidebar.footer", render: () => <Sidebar /> }),
      context.ui.slot({ append: "home.footer.status", render: () => <HomeStatus /> }),
    ]
    refresh()
    // at once when a reading is stored anywhere or a limit starts again, and every half minute
    const timer = setInterval(() => {
      if (figures() !== seen || (turn && Date.now() / 1000 > turn) || Date.now() - at >= 30000) refresh()
    }, 1000)

    return () => {
      disposed = true
      clearInterval(timer)
      for (const dispose of disposers) dispose()
    }
  },
})
