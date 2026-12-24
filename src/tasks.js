// A short list of things to do, kept on this computer. A task can be handed to the AI with the most room.
import path from 'node:path';
import { readJson, stateDir, writeJson } from './core.js';

const file = () => path.join(stateDir(), 'tasks.json');
const store = (list) => writeJson(file(), list);

/** Open tasks first, oldest first. */
export const load = () => readJson(file(), []).sort((a, b) => Boolean(a.done) - Boolean(b.done) || a.id - b.id);

export function find(id) {
  const task = load().find((t) => t.id === Number(id));
  if (!task) throw new Error(`no task ${id ?? ''}`);
  return task;
}

export function add(words) {
  const text = [words].flat().join(' ').replace(/\s+/g, ' ').trim();
  if (!text) throw new Error('use: limitrelay task add "what to do"');
  const list = load();
  const id = list.reduce((max, t) => Math.max(max, t.id), 0) + 1;
  store([...list, { id, text }]);
  return `Added task ${id}.`;
}

/** Marks a task done, or open again. */
export function toggle(id) {
  const { done } = find(id);
  store(load().map((t) => (t.id === Number(id) ? { ...t, done: !done } : t)));
  return `Task ${id} is ${done ? 'open again' : 'done'}.`;
}

export function remove(id) {
  find(id);
  store(load().filter((t) => t.id !== Number(id)));
  return `Removed task ${id}.`;
}

export function clear() {
  store(load().filter((t) => !t.done));
  return 'Removed the finished tasks.';
}

export const show = () => load().map((t) => `${String(t.id).padStart(3)}  ${t.done ? '✓' : '○'}  ${t.text}`).join('\n') || 'No tasks. Add one: limitrelay task add "what to do"';
