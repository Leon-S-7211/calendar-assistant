const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("codexCalendarStore", {
  load: () => ipcRenderer.invoke("calendar-store:load"),
  save: (state) => ipcRenderer.invoke("calendar-store:save", state),
  meta: () => ipcRenderer.invoke("calendar-store:meta"),
  exportBackup: (state) => ipcRenderer.invoke("calendar-store:export-backup", state),
  onExternalChange: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on("calendar-store:external-change", listener);
    return () => ipcRenderer.removeListener("calendar-store:external-change", listener);
  }
});

contextBridge.exposeInMainWorld("codexCalendarObsidian", {
  loadSettings: () => ipcRenderer.invoke("calendar-settings:load"),
  saveSettings: (settings) => ipcRenderer.invoke("calendar-settings:save", settings),
  chooseVault: () => ipcRenderer.invoke("obsidian:choose-vault"),
  syncDay: (payload) => ipcRenderer.invoke("obsidian:sync-day", payload),
  openDay: (payload) => ipcRenderer.invoke("obsidian:open-day", payload)
});

contextBridge.exposeInMainWorld("codexCalendarAI", {
  extractCandidates: (payload) => ipcRenderer.invoke("ai:extract-candidates", payload)
});

contextBridge.exposeInMainWorld("codexCalendarAIHot", {
  items: (payload) => ipcRenderer.invoke("aihot:items", payload),
  openExternal: (url) => ipcRenderer.invoke("shell:open-external", url)
});

contextBridge.exposeInMainWorld("codexCalendarGmail", {
  startAuth: () => ipcRenderer.invoke("gmail:start-auth"),
  syncOpportunities: (payload) => ipcRenderer.invoke("gmail:sync-opportunities", payload)
});

contextBridge.exposeInMainWorld("codexCalendarSystem", {
  getLaunchAtLogin: () => ipcRenderer.invoke("calendar-system:get-launch-at-login"),
  setLaunchAtLogin: (enabled) => ipcRenderer.invoke("calendar-system:set-launch-at-login", Boolean(enabled))
});

contextBridge.exposeInMainWorld("codexCalendarWindow", {
  setExpanded: (expanded) => ipcRenderer.invoke("calendar-window:set-expanded", Boolean(expanded)),
  moveCollapsedBy: (dx, dy) => ipcRenderer.invoke("calendar-window:move-collapsed-by", { dx, dy }),
  close: () => ipcRenderer.invoke("calendar-window:close"),
  onTraySetOpen: (callback) => {
    ipcRenderer.on("calendar-window:tray-set-open", (_event, open) => callback(Boolean(open)));
  }
});
