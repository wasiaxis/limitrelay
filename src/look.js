// How the widget and its windows look: what a person chose, kept in one small file.
import path from 'node:path';
import { readJson, stateDir, writeJson } from './core.js';

export const ACCENTS = { blue: [66, 133, 244], green: [30, 158, 98], purple: [137, 87, 229], orange: [224, 122, 40], pink: [219, 68, 140], graphite: [110, 116, 128] };
export const CHOICES = {
  clock: ['shown', 'hidden'], // the time and date at the top of the drop-down
  tools: ['shown', 'hidden'], // the focus timer and task list under it
  figures: ['used', 'left'], // used is what the terminal, the panel and the AIs themselves show
  theme: ['system', 'light', 'dark'],
  accent: Object.keys(ACCENTS),
  layout: ['tall', 'wide', 'compact', 'tiles', 'rings', 'mini'],
  order: ['most room', 'least room', 'name'],
  links: ['shown', 'hidden'],
  accounts: ['in use', 'all'],
  border: ['relay', 'code', 'pulse', 'none'], // macOS and Windows
  icon: ['bars', 'ring', 'battery', 'badge', 'dot', 'none'], // beside the clock; bars show each limit
  text: ['limit and percent', 'percent', 'both limits', 'name and percent', 'none'],
  place: ['left', 'right'], // Windows taskbar: beside the weather, or beside the clock
};
const file = () => path.join(stateDir(), 'look.json');

/** "#f80", "ff8800" and "#FF8800" all mean the same; null when it is no colour code. */
export function hex(text) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(text).trim());
  if (!m) return null;
  return `#${(m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1]).toLowerCase()}`;
}
/** A named accent or a colour code, as red, green and blue. */
export const rgbOf = (accent) => ACCENTS[accent] ?? [1, 3, 5].map((i) => parseInt(accent.slice(i, i + 2), 16));
const fits = (key, value) => CHOICES[key].includes(value) || (key === 'accent' && typeof value === 'string' && value === hex(value));

export function look() {
  const saved = readJson(file(), {});
  const chosen = Object.fromEntries(Object.entries(CHOICES).map(([k, all]) => [k, fits(k, saved[k]) ? saved[k] : all[0]]));
  // whose figure sits beside the clock: the chat in use, the lowest, the highest, or one card
  return { ...chosen, shows: typeof saved.shows === 'string' && saved.shows ? saved.shows : 'in use', hidden: Array.isArray(saved.hidden) ? saved.hidden : [] };
}

export function setLook(key, value) {
  if (key === 'accent') value = hex(value) ?? value;
  if (!CHOICES[key] || !fits(key, value)) throw new Error(`${key} can be: ${CHOICES[key]?.join(', ') ?? Object.keys(CHOICES).join(', ')}${key === 'accent' ? ', or a code such as #ff8800' : ''}`);
  writeJson(file(), { ...look(), [key]: value });
}

export const showInBar = (id) => writeJson(file(), { ...look(), shows: id });

export function toggleCard(id) {
  const { hidden, ...rest } = look();
  writeJson(file(), { ...rest, hidden: hidden.includes(id) ? hidden.filter((h) => h !== id) : [...hidden, id] });
}

export const reset = () => writeJson(file(), {});
