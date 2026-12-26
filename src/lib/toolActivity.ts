import type { HistoryToolKey } from '../types';

const RECENT_KEY = 'understandme_recent_tools';
const FAV_KEY = 'understandme_favorite_tools';
const EVENT_NAME = 'understandme_tool_activity';

function readList(key: string): HistoryToolKey[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is HistoryToolKey => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeList(key: string, items: HistoryToolKey[]) {
  try {
    localStorage.setItem(key, JSON.stringify(items));
    window.dispatchEvent(new CustomEvent(EVENT_NAME));
  } catch {
    // ignore storage errors
  }
}

export function getRecentTools(): HistoryToolKey[] {
  return readList(RECENT_KEY).slice(0, 8);
}

export function recordRecentTool(tool: HistoryToolKey) {
  const existing = readList(RECENT_KEY).filter((t) => t !== tool);
  writeList(RECENT_KEY, [tool, ...existing].slice(0, 8));
}

export function getFavoriteTools(): HistoryToolKey[] {
  return readList(FAV_KEY).slice(0, 20);
}

export function toggleFavoriteTool(tool: HistoryToolKey): HistoryToolKey[] {
  const existing = readList(FAV_KEY);
  const next = existing.includes(tool) ? existing.filter((t) => t !== tool) : [tool, ...existing].slice(0, 20);
  writeList(FAV_KEY, next);
  return next;
}

export function setFavoriteToolsLocal(tools: HistoryToolKey[]) {
  writeList(FAV_KEY, Array.from(new Set(tools)).slice(0, 20));
}

export function subscribeToolActivity(cb: () => void): () => void {
  window.addEventListener(EVENT_NAME, cb);
  return () => window.removeEventListener(EVENT_NAME, cb);
}
