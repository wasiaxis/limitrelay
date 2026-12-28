// The clock in the terminal panel. The panel says where it goes; bridge.py and bridge.cs keep it running, so that
// nothing has to be asked again every tick.
import { spawnSync } from 'node:child_process';
import { config } from './core.js';

/** Digits three lines high. The colon and the space are one and three wide. */
export const GLYPHS = {
  0: ['┏━┓', '┃ ┃', '┗━┛'], 1: ['  ╻', '  ┃', '  ╹'], 2: ['╺━┓', '┏━┛', '┗━╸'], 3: ['╺━┓', ' ━┫', '╺━┛'], 4: ['╻ ╻', '┗━┫', '  ╹'],
  5: ['┏━╸', '┗━┓', '╺━┛'], 6: ['┏━╸', '┣━┓', '┗━┛'], 7: ['╺━┓', '  ┃', '  ╹'], 8: ['┏━┓', '┣━┫', '┗━┛'], 9: ['┏━┓', '┗━┫', '╺━┛'],
  ':': ['╻', ' ', '╹'], ' ': ['   ', '   ', '   '],
};
/** Eight signs with a space between them, then two spaces and what stands beside them. */
export const BIG = { wide: 37, high: 3 };
const SMALL = { 12: 14, 24: 11 };

/** '12', '24' or null when it is off. */
export const style = () => (config().clock === 'off' ? null : String(config().clock) === '24' ? '24' : '12');
export const smallWide = () => (style() ? SMALL[style()] : 0);

/** What the bridges need: the line of the panel and the column it starts in, for this size of window. */
export const spot = (kind, line, col, cols, rows) => ({ kind, line, col, cols, rows, h24: style() === '24', glyphs: kind === 'big' ? GLYPHS : {} });

/** How wide the terminal is that this was started from, for a panel that is not told. Null where it cannot be known. */
export function terminalWide() {
  if (process.platform === 'win32') return null;
  const list = spawnSync('ps', ['-axo', 'pid=,ppid=,tty='], { encoding: 'utf8', timeout: 5000 }).stdout ?? '';
  const all = new Map(list.split('\n').map((l) => l.trim().split(/\s+/)).map(([pid, parent, tty]) => [Number(pid), { parent: Number(parent), tty }]));
  for (let at = all.get(process.pid), n = 0; at && n < 12; at = all.get(at.parent), n++) {
    if (!/^(tty|pts)[\w/]+$/.test(at.tty)) continue;
    const said = spawnSync('stty', [process.platform === 'darwin' ? '-f' : '-F', `/dev/${at.tty}`, 'size'], { encoding: 'utf8', timeout: 2000 }).stdout ?? '';
    return Number(said.trim().split(' ')[1]) || null;
  }
  return null;
}
