/**
 * MCP Task Bridge — Recent Folders Manager
 * ==========================================
 * Tracks recently opened project folders.
 * Stored as a simple JSON file in userData.
 */

import { app } from "electron";
import fs from "node:fs";
import path from "node:path";

const RECENT_FILE = path.join(app.getPath("userData"), "recent-folders.json");
const MAX_RECENT = 10;

interface RecentEntry {
  path: string;
  name: string;
  openedAt: string; // ISO 8601
}

function loadRecent(): RecentEntry[] {
  try {
    if (fs.existsSync(RECENT_FILE)) {
      return JSON.parse(fs.readFileSync(RECENT_FILE, "utf-8"));
    }
  } catch { /* ignore */ }
  return [];
}

function saveRecent(entries: RecentEntry[]): void {
  try {
    fs.mkdirSync(path.dirname(RECENT_FILE), { recursive: true });
    fs.writeFileSync(RECENT_FILE, JSON.stringify(entries, null, 2), "utf-8");
  } catch { /* ignore */ }
}

/**
 * Add a folder path to the recent list.
 * Moves it to the top if already present.
 */
export function addRecentFolder(folderPath: string): void {
  const entries = loadRecent().filter((e) => e.path !== folderPath);
  entries.unshift({
    path: folderPath,
    name: path.basename(folderPath),
    openedAt: new Date().toISOString(),
  });
  saveRecent(entries.slice(0, MAX_RECENT));

  // Update OS-level recent documents (Windows/macOS)
  app.addRecentDocument(folderPath);
}

/**
 * Get the list of recently opened folders.
 */
export function getRecentFolders(): RecentEntry[] {
  return loadRecent();
}

/**
 * Clear the recent folders list.
 */
export function clearRecentFolders(): void {
  saveRecent([]);
  app.clearRecentDocuments();
}
