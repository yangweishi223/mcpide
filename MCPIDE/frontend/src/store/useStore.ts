import { create } from "zustand";

import type { TreeNode, HealthData } from "../services/api";



export interface OpenTab {

  path: string;

  content: string;

  dirty: boolean;

  binary: boolean;

}



export interface ChatMessage {

  id: string;

  role: "user" | "assistant" | "pending" | "stalled";

  content: string;

  taskId?: string;

  time: string;

}



interface AppState {

  // Sidebar

  sidebarView: "explorer" | "search" | "agent";

  sidebarOpen: boolean;

  setSidebarView: (v: "explorer" | "search" | "agent") => void;

  toggleSidebar: () => void;



  // Workspace

  workspacePath: string | null;

  tree: TreeNode[];

  setWorkspace: (p: string, tree: TreeNode[]) => void;

  setTree: (t: TreeNode[]) => void;



  // Editor tabs

  tabs: OpenTab[];

  activeTab: string | null;

  openFile: (path: string, content: string, binary?: boolean) => void;

  closeTab: (path: string) => void;

  setActiveTab: (path: string) => void;

  updateTabContent: (path: string, content: string) => void;

  markTabClean: (path: string) => void;



  // Chat / Agent

  messages: ChatMessage[];

  addMessage: (msg: ChatMessage) => void;

  updateMessage: (id: string, patch: Partial<ChatMessage>) => void;

  clearMessages: () => void;



  // Bottom panel

  bottomPanel: "agent" | "terminal";

  bottomPanelOpen: boolean;

  setBottomPanel: (p: "agent" | "terminal") => void;

  toggleBottomPanel: () => void;



  // Health

  health: HealthData | null;

  setHealth: (h: HealthData) => void;


  // Error reporting

  lastError: string | null;

  setLastError: (err: string | null) => void;

}



export const useStore = create<AppState>((set) => ({

  sidebarView: "explorer",

  sidebarOpen: true,

  setSidebarView: (v) => set({ sidebarView: v, sidebarOpen: true }),

  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),



  workspacePath: null,

  tree: [],

  setWorkspace: (p, tree) => set({ workspacePath: p, tree }),

  setTree: (t) => set({ tree: t }),



  tabs: [],

  activeTab: null,

  openFile: (path, content, binary = false) =>

    set((s) => {

      const exists = s.tabs.find((t) => t.path === path);

      if (exists) return { activeTab: path };

      return { tabs: [...s.tabs, { path, content, dirty: false, binary }], activeTab: path };

    }),

  closeTab: (path) =>

    set((s) => {

      const tabs = s.tabs.filter((t) => t.path !== path);

      let activeTab = s.activeTab;

      if (activeTab === path) {

        activeTab = tabs.length ? tabs[tabs.length - 1].path : null;

      }

      return { tabs, activeTab };

    }),

  setActiveTab: (path) => set({ activeTab: path }),

  updateTabContent: (path, content) =>

    set((s) => ({

      tabs: s.tabs.map((t) => (t.path === path ? { ...t, content, dirty: true } : t)),

    })),

  markTabClean: (path) =>

    set((s) => ({

      tabs: s.tabs.map((t) => (t.path === path ? { ...t, dirty: false } : t)),

    })),



  messages: [],

  addMessage: (msg) => set((s) => ({ messages: [...s.messages, msg] })),

  updateMessage: (id, patch) =>

    set((s) => ({

      messages: s.messages.map((m) => (m.id === id ? { ...m, ...patch } : m)),

    })),

  clearMessages: () => set({ messages: [] }),



  bottomPanel: "agent",

  bottomPanelOpen: true,

  setBottomPanel: (p) => set({ bottomPanel: p, bottomPanelOpen: true }),

  toggleBottomPanel: () => set((s) => ({ bottomPanelOpen: !s.bottomPanelOpen })),



  health: null,

  setHealth: (h) => set({ health: h }),


  lastError: null,

  setLastError: (err) => set({ lastError: err }),

}));

