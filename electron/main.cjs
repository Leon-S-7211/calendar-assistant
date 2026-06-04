const path = require("node:path");
const fsSync = require("node:fs");
const fs = require("node:fs/promises");
const http = require("node:http");
const { spawn } = require("node:child_process");
const { app, BrowserWindow, ipcMain, screen, dialog, Menu, Tray, nativeImage, shell } = require("electron");
const gmail = require("../src/gmail.js");

const STATE_FILE_NAME = "calendar-state.json";
const SETTINGS_FILE_NAME = "calendar-settings.json";
const BACKUP_DIR_NAME = "backups";
const WINDOW_STATE_FILE_NAME = "window-state.json";
const STARTUP_SHORTCUT_NAME = "Codex日历助手.lnk";
const PROJECT_DATA_DIR = path.join(__dirname, "..", "data");
const ELECTRON_USER_DATA_DIR = path.join(PROJECT_DATA_DIR, "electron-user-data");
const ELECTRON_SESSION_DATA_DIR = path.join(PROJECT_DATA_DIR, "electron-session");
const ELECTRON_CACHE_DIR = path.join(PROJECT_DATA_DIR, "electron-cache");
const ELECTRON_LOGS_DIR = path.join(PROJECT_DATA_DIR, "electron-logs");
const ELECTRON_CRASH_DIR = path.join(PROJECT_DATA_DIR, "electron-crashes");
const OBSIDIAN_BLOCK_START = "<!-- Codex Calendar Assistant: start -->";
const OBSIDIAN_BLOCK_END = "<!-- Codex Calendar Assistant: end -->";
const DEFAULT_OPENROUTER_MODEL = "deepseek/deepseek-v4-flash";
const OPENROUTER_CHAT_URL = "https://openrouter.ai/api/v1/chat/completions";
const GMAIL_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GMAIL_API_URL = "https://gmail.googleapis.com/gmail/v1/users/me";
const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
const GMAIL_AUTH_TIMEOUT_MS = 2 * 60 * 1000;
const AIHOT_API_BASE = "https://aihot.virxact.com/api/public/items";
const AIHOT_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 aihot-skill/0.2.0 codex-calendar-assistant/0.1.0";
const AIHOT_CATEGORIES = new Set(["ai-models", "ai-products", "industry", "paper", "tip"]);
const WINDOW_MARGIN = 22;
const WINDOW_MODES = {
  collapsed: { width: 18, height: 104 },
  expanded: { width: 1240, height: 860 }
};
let mainWindow = null;
let tray = null;
let stateWatcher = null;
let stateWatchTimer = null;
let larkBridgeProcess = null;
let windowMode = "collapsed";
const DEV_LOG_PATH = path.join(PROJECT_DATA_DIR, "electron-main.log");

function prepareElectronStorage() {
  [
    PROJECT_DATA_DIR,
    ELECTRON_USER_DATA_DIR,
    ELECTRON_SESSION_DATA_DIR,
    ELECTRON_CACHE_DIR,
    ELECTRON_LOGS_DIR,
    ELECTRON_CRASH_DIR
  ].forEach((dir) => fsSync.mkdirSync(dir, { recursive: true }));

  app.setPath("userData", ELECTRON_USER_DATA_DIR);
  app.setPath("sessionData", ELECTRON_SESSION_DATA_DIR);
  app.setPath("logs", ELECTRON_LOGS_DIR);
  app.setPath("crashDumps", ELECTRON_CRASH_DIR);
  app.commandLine.appendSwitch("disk-cache-dir", ELECTRON_CACHE_DIR);
}

function devLog(message) {
  const line = `[${new Date().toISOString()}] ${message}\n`;
  fs.appendFile(DEV_LOG_PATH, line, "utf8").catch(() => {});
}

function stateFilePath() {
  return path.join(PROJECT_DATA_DIR, STATE_FILE_NAME);
}

function legacyStateFilePath() {
  return path.join(app.getPath("userData"), STATE_FILE_NAME);
}

function windowStateFilePath() {
  return path.join(PROJECT_DATA_DIR, WINDOW_STATE_FILE_NAME);
}

function settingsFilePath() {
  return path.join(PROJECT_DATA_DIR, SETTINGS_FILE_NAME);
}

function defaultSettings() {
  return {
    obsidian: {
      vaultPath: "",
      dailyNotesDir: "Daily Notes"
    },
    ai: {
      provider: "openrouter",
      openRouterApiKey: "",
      model: DEFAULT_OPENROUTER_MODEL
    },
    notifications: {
      doNotDisturb: false
    },
    system: {
      launchAtLogin: false
    },
    gmail: {
      clientId: "",
      clientSecret: "",
      refreshToken: "",
      query: gmail.DEFAULT_QUERY,
      lastSyncAt: "",
      lastSyncStats: {
        scanned: 0,
        matched: 0,
        added: 0,
        updated: 0,
        lastError: ""
      }
    }
  };
}

function normalizeSettings(settings) {
  const obsidian = (settings && settings.obsidian) || {};
  const ai = (settings && settings.ai) || {};
  const notifications = (settings && settings.notifications) || {};
  const system = (settings && settings.system) || {};
  const gmailSettings = (settings && settings.gmail) || {};
  const gmailStats = gmailSettings.lastSyncStats || {};
  return {
    obsidian: {
      vaultPath: String(obsidian.vaultPath || "").trim(),
      dailyNotesDir: String(obsidian.dailyNotesDir || "").trim()
    },
    ai: {
      provider: "openrouter",
      openRouterApiKey: String(ai.openRouterApiKey || "").trim(),
      model: String(ai.model || DEFAULT_OPENROUTER_MODEL).trim() || DEFAULT_OPENROUTER_MODEL
    },
    notifications: {
      doNotDisturb: Boolean(notifications.doNotDisturb)
    },
    system: {
      launchAtLogin: Boolean(system.launchAtLogin)
    },
    gmail: {
      clientId: String(gmailSettings.clientId || "").trim(),
      clientSecret: String(gmailSettings.clientSecret || "").trim(),
      refreshToken: String(gmailSettings.refreshToken || "").trim(),
      query: String(gmailSettings.query || gmail.DEFAULT_QUERY).trim() || gmail.DEFAULT_QUERY,
      lastSyncAt: String(gmailSettings.lastSyncAt || "").trim(),
      lastSyncStats: {
        scanned: Number(gmailStats.scanned) || 0,
        matched: Number(gmailStats.matched) || 0,
        added: Number(gmailStats.added) || 0,
        updated: Number(gmailStats.updated) || 0,
        lastError: String(gmailStats.lastError || "").trim()
      }
    }
  };
}

function loginItemOptions() {
  const options = { path: process.execPath };
  if (process.defaultApp) {
    options.args = [app.getAppPath()];
  }
  return options;
}

function windowsStartupShortcutPath() {
  if (process.platform !== "win32") return "";
  return path.join(
    app.getPath("appData"),
    "Microsoft",
    "Windows",
    "Start Menu",
    "Programs",
    "Startup",
    STARTUP_SHORTCUT_NAME
  );
}

function hasWindowsStartupShortcut() {
  const shortcutPath = windowsStartupShortcutPath();
  return Boolean(shortcutPath && fsSync.existsSync(shortcutPath));
}

function removeWindowsStartupShortcut() {
  const shortcutPath = windowsStartupShortcutPath();
  if (!shortcutPath || !fsSync.existsSync(shortcutPath)) return;
  fsSync.unlinkSync(shortcutPath);
}

function getLaunchAtLoginState(fallback) {
  try {
    const status = app.getLoginItemSettings(loginItemOptions());
    const hasStartupShortcut = hasWindowsStartupShortcut();
    return {
      available: true,
      launchAtLogin: Boolean(status.openAtLogin || hasStartupShortcut),
      wasOpenedAtLogin: Boolean(status.wasOpenedAtLogin),
      startupShortcutPath: hasStartupShortcut ? windowsStartupShortcutPath() : ""
    };
  } catch (error) {
    return {
      available: false,
      launchAtLogin: Boolean(fallback),
      wasOpenedAtLogin: false,
      error: error.message
    };
  }
}

function withRuntimeSystemSettings(settings) {
  const normalized = normalizeSettings(settings);
  const launchStatus = getLaunchAtLoginState(normalized.system.launchAtLogin);
  normalized.system.launchAtLogin = launchStatus.launchAtLogin;
  return normalized;
}

async function readStateFile() {
  try {
    const raw = await fs.readFile(stateFilePath(), "utf8");
    return JSON.parse(raw);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  try {
    const raw = await fs.readFile(legacyStateFilePath(), "utf8");
    const legacyState = JSON.parse(raw);
    await writeStateFile(legacyState);
    return legacyState;
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

async function readSettingsFile() {
  try {
    const raw = await fs.readFile(settingsFilePath(), "utf8");
    return withRuntimeSystemSettings(JSON.parse(raw));
  } catch (error) {
    if (error.code === "ENOENT") return withRuntimeSystemSettings(defaultSettings());
    throw error;
  }
}

async function writeSettingsFile(settings) {
  const normalized = withRuntimeSystemSettings(settings);
  await fs.mkdir(PROJECT_DATA_DIR, { recursive: true });
  await fs.writeFile(settingsFilePath(), JSON.stringify(normalized, null, 2), "utf8");
  return normalized;
}

async function setLaunchAtLogin(enabled) {
  app.setLoginItemSettings({
    ...loginItemOptions(),
    openAtLogin: Boolean(enabled)
  });

  if (!enabled) removeWindowsStartupShortcut();

  const launchStatus = getLaunchAtLoginState(Boolean(enabled));
  const settings = await readSettingsFile();
  settings.system.launchAtLogin = launchStatus.launchAtLogin;
  const saved = await writeSettingsFile(settings);

  return {
    ok: true,
    available: launchStatus.available,
    launchAtLogin: saved.system.launchAtLogin,
    wasOpenedAtLogin: launchStatus.wasOpenedAtLogin
  };
}


async function writeStateFile(state) {
  await fs.mkdir(PROJECT_DATA_DIR, { recursive: true });
  await fs.writeFile(stateFilePath(), JSON.stringify(state, null, 2), "utf8");
  return { ok: true, path: stateFilePath() };
}

function broadcastStateChange() {
  if (!mainWindow || mainWindow.isDestroyed()) return;

  readStateFile()
    .then((state) => {
      if (!mainWindow || mainWindow.isDestroyed() || !state) return;
      mainWindow.webContents.send("calendar-store:external-change", {
        state,
        path: stateFilePath(),
        changedAt: new Date().toISOString()
      });
    })
    .catch((error) => {
      devLog(`calendar-store:external-change failed ${error.message}`);
    });
}

function scheduleStateBroadcast() {
  if (stateWatchTimer) clearTimeout(stateWatchTimer);
  stateWatchTimer = setTimeout(() => {
    stateWatchTimer = null;
    broadcastStateChange();
  }, 160);
}

function startStateWatcher() {
  if (stateWatcher) return;
  fsSync.mkdirSync(PROJECT_DATA_DIR, { recursive: true });
  try {
    stateWatcher = fsSync.watch(PROJECT_DATA_DIR, (eventType, fileName) => {
      if (String(fileName || "") !== STATE_FILE_NAME) return;
      devLog(`calendar-store:watch ${eventType}`);
      scheduleStateBroadcast();
    });
    stateWatcher.on("error", (error) => {
      devLog(`calendar-store:watch error ${error.message}`);
    });
  } catch (error) {
    devLog(`calendar-store:watch start failed ${error.message}`);
  }
}

function stopStateWatcher() {
  if (stateWatchTimer) clearTimeout(stateWatchTimer);
  stateWatchTimer = null;
  if (stateWatcher) stateWatcher.close();
  stateWatcher = null;
}

function appendLarkBridgeLog(message) {
  fs.appendFile(path.join(PROJECT_DATA_DIR, "lark-bot-bridge.electron.log"), message, "utf8").catch(() => {});
}

function startLarkBridge() {
  if (larkBridgeProcess) return;

  const scriptPath = path.join(__dirname, "..", "scripts", "lark-bot-bridge.cjs");
  larkBridgeProcess = spawn("node", [scriptPath], {
    cwd: path.join(__dirname, ".."),
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true
  });

  devLog(`lark-bridge:start pid=${larkBridgeProcess.pid}`);
  larkBridgeProcess.stdout.on("data", (chunk) => appendLarkBridgeLog(chunk.toString()));
  larkBridgeProcess.stderr.on("data", (chunk) => appendLarkBridgeLog(chunk.toString()));
  larkBridgeProcess.on("exit", (code, signal) => {
    devLog(`lark-bridge:exit code=${code} signal=${signal || ""}`);
    larkBridgeProcess = null;
  });
  larkBridgeProcess.on("error", (error) => {
    devLog(`lark-bridge:error ${error.message}`);
    larkBridgeProcess = null;
  });
}

function stopLarkBridge() {
  if (!larkBridgeProcess) return;
  larkBridgeProcess.kill();
  larkBridgeProcess = null;
}

function backupFilePath() {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  return path.join(PROJECT_DATA_DIR, BACKUP_DIR_NAME, `calendar-state-${stamp}.json`);
}

async function exportBackup(state) {
  const targetPath = backupFilePath();
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.writeFile(targetPath, JSON.stringify(state, null, 2), "utf8");
  return { ok: true, path: targetPath };
}

function assertInside(parentPath, childPath) {
  const relative = path.relative(parentPath, childPath);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error("Daily Notes 目录必须位于 Obsidian Vault 内。");
  }
}

function resolveDailyNotePath(settings, dateText) {
  const normalized = normalizeSettings(settings);
  const vaultPath = path.resolve(normalized.obsidian.vaultPath);
  const dailyNotesDir = normalized.obsidian.dailyNotesDir;

  if (!normalized.obsidian.vaultPath) {
    throw new Error("请先选择 Obsidian Vault。");
  }

  if (dailyNotesDir && path.isAbsolute(dailyNotesDir)) {
    throw new Error("Daily Notes 目录请填写相对路径。");
  }

  const targetDir = path.resolve(vaultPath, dailyNotesDir || ".");
  assertInside(vaultPath, targetDir);
  return path.join(targetDir, `${dateText}.md`);
}

function mergeObsidianBlock(existing, markdown, dateText) {
  const block = `${OBSIDIAN_BLOCK_START}\n${String(markdown || "").trimEnd()}\n${OBSIDIAN_BLOCK_END}\n`;
  const start = existing.indexOf(OBSIDIAN_BLOCK_START);
  const end = start >= 0 ? existing.indexOf(OBSIDIAN_BLOCK_END, start) : -1;

  if (start >= 0 && end >= 0) {
    const before = existing.slice(0, start).trimEnd();
    const after = existing.slice(end + OBSIDIAN_BLOCK_END.length).trimStart();
    return (before ? before + "\n\n" : "") + block + (after ? "\n" + after : "");
  }

  const trimmed = existing.trimEnd();
  if (trimmed) return trimmed + "\n\n" + block;
  return `# ${dateText}\n\n${block}`;
}

async function syncObsidianDay(payload) {
  const settings = normalizeSettings(payload && payload.settings ? payload.settings : await readSettingsFile());
  const dateText = String(payload && payload.date ? payload.date : "").slice(0, 10);

  if (!dateText) throw new Error("缺少要同步的日期。");
  if (!payload || !payload.markdown) throw new Error("缺少要同步的 Markdown 内容。");

  const targetPath = resolveDailyNotePath(settings, dateText);
  let existing = "";

  try {
    existing = await fs.readFile(targetPath, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  await fs.writeFile(targetPath, mergeObsidianBlock(existing, payload.markdown, dateText), "utf8");
  await writeSettingsFile(settings);
  return { ok: true, path: targetPath, settings };
}

async function openObsidianDay(payload) {
  const settings = normalizeSettings(payload && payload.settings ? payload.settings : await readSettingsFile());
  const dateText = String(payload && payload.date ? payload.date : "").slice(0, 10);
  if (!dateText) throw new Error("缺少要打开的日期。");
  const targetPath = resolveDailyNotePath(settings, dateText);
  await fs.mkdir(path.dirname(targetPath), { recursive: true });
  try {
    await fs.access(targetPath);
  } catch (error) {
    await fs.writeFile(targetPath, `# ${dateText}\n\n`, "utf8");
  }
  const result = await shell.openPath(targetPath);
  if (result) throw new Error(result);
  return { ok: true, path: targetPath };
}

function slimEvent(event) {
  return {
    id: event.id,
    title: event.title,
    start: event.start,
    end: event.end,
    location: event.location || "",
    people: event.people || "",
    tag: event.tag || "",
    notes: event.notes || ""
  };
}

function aiSystemPrompt() {
  return [
    "你是 Codex日历助手的候选事件识别器。",
    "只输出 JSON，不要输出解释、Markdown 或代码块。",
    "从用户给的聊天/邮件文本中识别日历变更候选。",
    "候选只允许三类 action：add、reschedule、cancel。",
    "新增 add 必须给 event；改期 reschedule 必须给 matchId 和 event；取消 cancel 必须给 matchId。",
    "event 字段必须包含 type=event、title、start、end、location、people、tag、notes。",
    "start/end 使用本地 ISO 字符串，例如 2026-05-22T15:00:00。",
    "无法确定时间或无法匹配原事件时，不要生成该候选。",
    "不要替用户确认，所有输出都只是候选。"
  ].join("\n");
}

function aiUserPrompt(payload) {
  const state = payload.state || {};
  const events = Array.isArray(state.events) ? state.events.map(slimEvent) : [];
  return JSON.stringify(
    {
      today: payload.date || state.selectedDate || new Date().toISOString().slice(0, 10),
      selectedDate: state.selectedDate,
      existingEvents: events,
      sourceText: payload.text,
      outputShape: [
        {
          action: "add | reschedule | cancel",
          sourceText: "原文片段",
          matchId: "改期或取消时填写已有事件 id",
          matchTitle: "改期或取消时填写已有事件标题",
          summary: "一句中文摘要",
          event: {
            type: "event",
            title: "事件标题",
            start: "YYYY-MM-DDTHH:mm:ss",
            end: "YYYY-MM-DDTHH:mm:ss",
            location: "地点，未知则空字符串",
            people: "人物，未知则空字符串",
            tag: "标签",
            notes: "原文或备注",
            source: "candidate",
            createdBy: "assistant"
          }
        }
      ]
    },
    null,
    2
  );
}

function parseJsonFromModel(content) {
  const text = String(content || "").trim();
  try {
    return JSON.parse(text);
  } catch (_error) {
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced) return JSON.parse(fenced[1]);

    const firstArray = text.indexOf("[");
    const lastArray = text.lastIndexOf("]");
    if (firstArray >= 0 && lastArray > firstArray) {
      return JSON.parse(text.slice(firstArray, lastArray + 1));
    }

    const firstObject = text.indexOf("{");
    const lastObject = text.lastIndexOf("}");
    if (firstObject >= 0 && lastObject > firstObject) {
      const parsed = JSON.parse(text.slice(firstObject, lastObject + 1));
      return Array.isArray(parsed.candidates) ? parsed.candidates : parsed;
    }

    throw _error;
  }
}

function normalizeAiCandidate(candidate) {
  const action = candidate && candidate.action;
  if (!["add", "reschedule", "cancel"].includes(action)) return null;

  const normalized = {
    action,
    sourceText: String(candidate.sourceText || "").trim(),
    matchId: candidate.matchId || null,
    matchTitle: candidate.matchTitle || "",
    summary: String(candidate.summary || "").trim()
  };

  if (action === "cancel") {
    return normalized.matchId ? normalized : null;
  }

  const event = candidate.event || {};
  if (!event.title || !event.start || !event.end) return null;
  normalized.event = {
    type: "event",
    title: String(event.title || "").trim(),
    start: String(event.start || "").slice(0, 19),
    end: String(event.end || "").slice(0, 19),
    location: String(event.location || "").trim(),
    people: String(event.people || "").trim(),
    tag: String(event.tag || "会议").trim(),
    notes: String(event.notes || normalized.sourceText || "").trim(),
    source: "candidate",
    createdBy: "assistant"
  };

  if (action === "reschedule" && !normalized.matchId) return null;
  return normalized;
}

async function extractCandidatesWithOpenRouter(payload) {
  const settings = normalizeSettings(await readSettingsFile());
  const apiKey = settings.ai.openRouterApiKey;
  if (!apiKey) throw new Error("请先在数据 / 设置里填写 OpenRouter API Key。");
  if (!payload || !String(payload.text || "").trim()) throw new Error("缺少要识别的文本。");

  const response = await fetch(OPENROUTER_CHAT_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://codex-calendar-assistant.local",
      "X-Title": "Codex日历助手"
    },
    body: JSON.stringify({
      model: settings.ai.model || DEFAULT_OPENROUTER_MODEL,
      temperature: 0.1,
      max_tokens: 3000,
      messages: [
        { role: "system", content: aiSystemPrompt() },
        { role: "user", content: aiUserPrompt(payload) }
      ]
    })
  });

  const body = await response.text();
  if (!response.ok) {
    throw new Error(`OpenRouter 请求失败：${response.status} ${body.slice(0, 160)}`);
  }

  const json = JSON.parse(body);
  const content = json && json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content;
  const parsed = parseJsonFromModel(content);
  const candidates = (Array.isArray(parsed) ? parsed : parsed.candidates || [])
    .map(normalizeAiCandidate)
    .filter(Boolean);

  return {
    provider: "openrouter",
    model: settings.ai.model,
    candidates
  };
}

async function requestGoogleToken(params) {
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params).toString()
  });
  const body = await response.text();
  if (!response.ok) {
    throw new Error(`Google token 请求失败：${response.status} ${body.slice(0, 180)}`);
  }
  return JSON.parse(body);
}

async function exchangeGmailCode(code, redirectUri, settings) {
  const gmailSettings = normalizeSettings(settings).gmail;
  if (!gmailSettings.clientId || !gmailSettings.clientSecret) {
    throw new Error("请先填写 Gmail OAuth Client ID 和 Client Secret。");
  }

  return requestGoogleToken({
    client_id: gmailSettings.clientId,
    client_secret: gmailSettings.clientSecret,
    code,
    redirect_uri: redirectUri,
    grant_type: "authorization_code"
  });
}

async function refreshGmailAccessToken(settings) {
  const gmailSettings = normalizeSettings(settings).gmail;
  if (!gmailSettings.clientId || !gmailSettings.clientSecret) {
    throw new Error("请先填写 Gmail OAuth Client ID 和 Client Secret。");
  }
  if (!gmailSettings.refreshToken) {
    throw new Error("请先完成 Gmail 授权。");
  }

  const token = await requestGoogleToken({
    client_id: gmailSettings.clientId,
    client_secret: gmailSettings.clientSecret,
    refresh_token: gmailSettings.refreshToken,
    grant_type: "refresh_token"
  });
  if (!token.access_token) throw new Error("Google 没有返回 access token。");
  return token.access_token;
}

function callbackHtml(status, message) {
  return [
    "<!doctype html><meta charset=\"utf-8\" />",
    "<title>Codex日历助手 Gmail 授权</title>",
    "<body style=\"font-family:system-ui,sans-serif;padding:32px;line-height:1.6;background:#fbfbf7;color:#1f241f\">",
    `<h1 style=\"font-size:20px\">${status}</h1>`,
    `<p>${message}</p>`,
    "</body>"
  ].join("");
}

async function startGmailAuth() {
  const settings = await readSettingsFile();
  const gmailSettings = settings.gmail;
  if (!gmailSettings.clientId || !gmailSettings.clientSecret) {
    throw new Error("请先填写并保存 Gmail OAuth Client ID 和 Client Secret。");
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    let timeout = null;
    const server = http.createServer(async (request, response) => {
      const url = new URL(request.url, "http://127.0.0.1");
      if (url.pathname !== "/oauth2callback") {
        response.writeHead(404);
        response.end("Not found");
        return;
      }

      const code = url.searchParams.get("code");
      const error = url.searchParams.get("error");
      if (error || !code) {
        response.writeHead(400, { "Content-Type": "text/html;charset=utf-8" });
        response.end(callbackHtml("授权没有完成", error || "Google 没有返回授权码。"));
        finish(() => reject(new Error(error || "Google 没有返回授权码。")));
        return;
      }

      try {
        const address = server.address();
        const redirectUri = `http://127.0.0.1:${address.port}/oauth2callback`;
        const token = await exchangeGmailCode(code, redirectUri, settings);
        if (!token.refresh_token && !settings.gmail.refreshToken) {
          throw new Error("Google 没有返回 refresh token，请确认授权请求包含离线访问并重新授权。");
        }

        settings.gmail.refreshToken = token.refresh_token || settings.gmail.refreshToken;
        const saved = await writeSettingsFile(settings);
        response.writeHead(200, { "Content-Type": "text/html;charset=utf-8" });
        response.end(callbackHtml("Gmail 授权完成", "可以回到 Codex日历助手同步 Gmail 机会提醒。"));
        finish(() => resolve({ ok: true, settings: saved }));
      } catch (authError) {
        response.writeHead(500, { "Content-Type": "text/html;charset=utf-8" });
        response.end(callbackHtml("授权失败", authError.message || "请回到应用重试。"));
        finish(() => reject(authError));
      }
    });

    function finish(callback) {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      server.close(() => callback());
    }

    server.listen(0, "127.0.0.1", async () => {
      try {
        const address = server.address();
        const redirectUri = `http://127.0.0.1:${address.port}/oauth2callback`;
        const authUrl = new URL(GMAIL_AUTH_URL);
        authUrl.searchParams.set("client_id", gmailSettings.clientId);
        authUrl.searchParams.set("redirect_uri", redirectUri);
        authUrl.searchParams.set("response_type", "code");
        authUrl.searchParams.set("scope", GMAIL_SCOPE);
        authUrl.searchParams.set("access_type", "offline");
        authUrl.searchParams.set("prompt", "consent");
        await shell.openExternal(authUrl.toString());
      } catch (error) {
        finish(() => reject(error));
      }
    });

    server.on("error", (error) => finish(() => reject(error)));
    timeout = setTimeout(() => {
      finish(() => reject(new Error("Gmail 授权超时，请重新点击授权。")));
    }, GMAIL_AUTH_TIMEOUT_MS);
  });
}

async function gmailFetchJson(pathname, accessToken, searchParams) {
  const url = new URL(GMAIL_API_URL + pathname);
  Object.entries(searchParams || {}).forEach(([key, value]) => {
    if (Array.isArray(value)) {
      value.forEach((entry) => url.searchParams.append(key, entry));
      return;
    }
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
  });

  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  const body = await response.text();
  if (!response.ok) {
    throw new Error(`Gmail API 请求失败：${response.status} ${body.slice(0, 180)}`);
  }
  return JSON.parse(body);
}

async function syncGmailOpportunities(payload) {
  const settings = await readSettingsFile();
  const gmailSettings = settings.gmail;
  const accessToken = await refreshGmailAccessToken(settings);
  const maxResults = Math.min(Math.max(Number(payload && payload.maxResults) || 20, 1), 50);
  const query = String((payload && payload.query) || gmailSettings.query || gmail.DEFAULT_QUERY).trim();
  const list = await gmailFetchJson("/messages", accessToken, { q: query, maxResults });
  const refs = Array.isArray(list.messages) ? list.messages : [];
  const messages = [];

  for (const ref of refs) {
    const message = await gmailFetchJson(`/messages/${encodeURIComponent(ref.id)}`, accessToken, {
      format: "metadata",
      metadataHeaders: ["Subject", "From", "Date"]
    });
    messages.push(message);
  }

  const opportunities = gmail.buildOpportunities(messages);
  settings.gmail.query = query;
  settings.gmail.lastSyncAt = new Date().toISOString();
  settings.gmail.lastSyncStats = {
    scanned: refs.length,
    matched: opportunities.length,
    added: 0,
    updated: 0,
    lastError: ""
  };
  const saved = await writeSettingsFile(settings);
  return {
    ok: true,
    scanned: refs.length,
    opportunities,
    settings: saved
  };
}

async function readWindowState() {
  try {
    const raw = await fs.readFile(windowStateFilePath(), "utf8");
    return JSON.parse(raw);
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

async function writeWindowState(bounds) {
  await fs.mkdir(PROJECT_DATA_DIR, { recursive: true });
  await fs.writeFile(
    windowStateFilePath(),
    JSON.stringify({ x: bounds.x, y: bounds.y, updatedAt: new Date().toISOString() }, null, 2),
    "utf8"
  );
}

function normalizeAihotPayload(input) {
  const payload = input || {};
  const mode = payload.mode === "all" ? "all" : "selected";
  const take = Math.min(100, Math.max(1, Number(payload.take) || 50));
  const category = String(payload.category || "").trim();
  const q = String(payload.q || "").trim().slice(0, 200);
  const hours = Math.min(24 * 7, Math.max(1, Number(payload.hours) || 24 * 7));
  return {
    mode,
    take,
    category: AIHOT_CATEGORIES.has(category) ? category : "",
    q: q.length >= 2 ? q : "",
    since: new Date(Date.now() - hours * 60 * 60 * 1000).toISOString()
  };
}

async function fetchAihotItems(payload) {
  const normalized = normalizeAihotPayload(payload);
  const url = new URL(AIHOT_API_BASE);
  url.searchParams.set("mode", normalized.mode);
  url.searchParams.set("take", String(normalized.take));
  url.searchParams.set("since", normalized.since);
  if (normalized.category) url.searchParams.set("category", normalized.category);
  if (normalized.q) url.searchParams.set("q", normalized.q);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(url, {
      headers: {
        "User-Agent": AIHOT_USER_AGENT,
        Accept: "application/json"
      },
      signal: controller.signal
    });
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (error) {
      throw new Error("AI HOT 返回内容不是有效 JSON。");
    }
    if (!response.ok) {
      throw new Error((data && data.error) || `AI HOT 请求失败：${response.status}`);
    }
    return {
      fetchedAt: new Date().toISOString(),
      mode: normalized.mode,
      category: normalized.category,
      q: normalized.q,
      since: normalized.since,
      count: Number(data && data.count) || 0,
      items: Array.isArray(data && data.items) ? data.items : []
    };
  } finally {
    clearTimeout(timer);
  }
}

function registerIpc() {
  ipcMain.handle("calendar-store:load", readStateFile);
  ipcMain.handle("calendar-store:save", async (_event, state) => writeStateFile(state));
  ipcMain.handle("calendar-store:meta", async () => ({
    mode: "electron-json",
    path: stateFilePath()
  }));
  ipcMain.handle("calendar-store:export-backup", async (_event, state) => exportBackup(state));
  ipcMain.handle("calendar-settings:load", readSettingsFile);
  ipcMain.handle("calendar-settings:save", async (_event, settings) => writeSettingsFile(settings));
  ipcMain.handle("calendar-system:get-launch-at-login", async () => getLaunchAtLoginState(false));
  ipcMain.handle("calendar-system:set-launch-at-login", async (_event, enabled) => setLaunchAtLogin(enabled));
  ipcMain.handle("ai:extract-candidates", async (_event, payload) => extractCandidatesWithOpenRouter(payload));
  ipcMain.handle("aihot:items", async (_event, payload) => fetchAihotItems(payload));
  ipcMain.handle("shell:open-external", async (_event, url) => {
    const target = String(url || "");
    if (!/^https?:\/\//i.test(target)) return { ok: false };
    await shell.openExternal(target);
    return { ok: true };
  });
  ipcMain.handle("gmail:start-auth", startGmailAuth);
  ipcMain.handle("gmail:sync-opportunities", async (_event, payload) => syncGmailOpportunities(payload));
  ipcMain.handle("obsidian:choose-vault", async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const result = await dialog.showOpenDialog(win, {
      title: "选择 Obsidian Vault",
      properties: ["openDirectory", "createDirectory"]
    });

    if (result.canceled || !result.filePaths.length) {
      return { canceled: true };
    }

    const settings = await readSettingsFile();
    settings.obsidian.vaultPath = result.filePaths[0];
    const saved = await writeSettingsFile(settings);
    return { canceled: false, path: result.filePaths[0], settings: saved };
  });
  ipcMain.handle("obsidian:sync-day", async (_event, payload) => syncObsidianDay(payload));
  ipcMain.handle("obsidian:open-day", async (_event, payload) => openObsidianDay(payload));
  ipcMain.handle("calendar-window:set-expanded", async (event, expanded) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return { ok: false };
    await placeWindow(win, expanded ? "expanded" : "collapsed");
    return { ok: true, mode: expanded ? "expanded" : "collapsed" };
  });
  ipcMain.handle("calendar-window:move-collapsed-by", async (event, delta) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return { ok: false };
    const bounds = win.getBounds();
    const area = workArea();
    const next = constrainBounds({
      width: WINDOW_MODES.collapsed.width,
      height: WINDOW_MODES.collapsed.height,
      x: area.x + area.width - WINDOW_MODES.collapsed.width,
      y: bounds.y + Math.round(Number(delta.dy) || 0)
    });
    win.setBounds(next, false);
    await writeWindowState(next);
    return { ok: true, bounds: next };
  });
  ipcMain.handle("calendar-window:close", (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return { ok: false };
    win.close();
    return { ok: true };
  });
}

function workArea() {
  const display = screen.getPrimaryDisplay();
  return display.workArea;
}

function constrainBounds(bounds) {
  const area = workArea();
  const maxX = area.x + area.width - bounds.width;
  const maxY = area.y + area.height - bounds.height;

  return {
    width: bounds.width,
    height: bounds.height,
    x: Math.min(Math.max(bounds.x, area.x), maxX),
    y: Math.min(Math.max(bounds.y, area.y), maxY)
  };
}

function bottomRightBounds(mode) {
  const area = workArea();
  const size = WINDOW_MODES[mode];

  if (mode === "collapsed") {
    return {
      width: size.width,
      height: size.height,
      x: area.x + area.width - size.width,
      y: area.y + Math.round((area.height - size.height) / 2)
    };
  }

  return {
    width: size.width,
    height: size.height,
    x: area.x + area.width - size.width - WINDOW_MARGIN,
    y: area.y + area.height - size.height - WINDOW_MARGIN
  };
}

async function collapsedBounds() {
  const stored = await readWindowState();
  const size = WINDOW_MODES.collapsed;
  const area = workArea();
  if (stored && Number.isFinite(stored.x) && Number.isFinite(stored.y)) {
    return constrainBounds({
      width: size.width,
      height: size.height,
      x: area.x + area.width - size.width,
      y: stored.y
    });
  }
  return bottomRightBounds("collapsed");
}

async function expandedBoundsFromCollapsed() {
  const collapsed = await collapsedBounds();
  const size = WINDOW_MODES.expanded;
  const area = workArea();
  return constrainBounds({
    width: size.width,
    height: size.height,
    x: area.x + area.width - size.width - WINDOW_MARGIN,
    y: collapsed.y + Math.round((collapsed.height - size.height) / 2)
  });
}

async function placeWindow(win, mode) {
  windowMode = mode;
  win.setBounds(mode === "expanded" ? await expandedBoundsFromCollapsed() : await collapsedBounds(), true);
  applyWindowLayer(win, mode);
}

function applyWindowLayer(win, mode) {
  if (!win || win.isDestroyed()) return;
  win.setAlwaysOnTop(true, mode === "expanded" ? "floating" : "normal");
  win.setVisibleOnAllWorkspaces(false);
}

function collapseOnBlur(win) {
  if (!win || win.isDestroyed() || windowMode !== "expanded") return;
  devLog("window:blur-collapse");
  win.webContents.send("calendar-window:tray-set-open", false);
  placeWindow(win, "collapsed").catch((error) => devLog(`window:blur-collapse failed ${error.message}`));
}

function trayImage() {
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">',
    '<rect width="32" height="32" rx="8" fill="#08796d"/>',
    '<circle cx="17" cy="16" r="9" fill="#fbfbf7"/>',
    '<circle cx="21" cy="13" r="9" fill="#08796d"/>',
    '<circle cx="23" cy="23" r="3" fill="#d5584c"/>',
    "</svg>"
  ].join("");
  return nativeImage.createFromDataURL("data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg));
}

async function ensureMainWindow() {
  if (mainWindow && !mainWindow.isDestroyed()) return mainWindow;
  await createWindow();
  return mainWindow;
}

async function sendTrayOpen(open) {
  const win = await ensureMainWindow();
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  win.webContents.send("calendar-window:tray-set-open", Boolean(open));
}

function createTray() {
  if (tray) return;

  tray = new Tray(trayImage());
  tray.setToolTip("Codex日历助手");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: "展开助手",
        click: () => sendTrayOpen(true)
      },
      {
        label: "收起为右侧细条",
        click: () => sendTrayOpen(false)
      },
      { type: "separator" },
      {
        label: "退出助手",
        click: () => app.quit()
      }
    ])
  );
  tray.on("click", () => sendTrayOpen(true));
}

async function createWindow() {
  devLog("createWindow:start");
  const bounds = await collapsedBounds();
  mainWindow = new BrowserWindow({
    ...bounds,
    frame: false,
    transparent: true,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  applyWindowLayer(mainWindow, "collapsed");

  mainWindow.on("closed", () => {
    devLog("window:closed");
    mainWindow = null;
  });

  mainWindow.webContents.on("did-finish-load", () => devLog("webContents:did-finish-load"));
  mainWindow.on("blur", () => collapseOnBlur(mainWindow));
  mainWindow.webContents.on("did-fail-load", (_event, code, description) => {
    devLog(`webContents:did-fail-load ${code} ${description}`);
  });
  mainWindow.webContents.on("render-process-gone", (_event, details) => {
    devLog(`webContents:render-process-gone ${JSON.stringify(details)}`);
  });

  mainWindow.loadFile(path.join(__dirname, "..", "src", "index.html"));
}

prepareElectronStorage();

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  devLog("app:second-instance-quit");
  app.quit();
} else {
  app.on("second-instance", () => {
    devLog("app:second-instance-focus");
    sendTrayOpen(true);
  });

  app.whenReady().then(() => {
    devLog("app:ready");
    registerIpc();
    startStateWatcher();
    startLarkBridge();
    createTray();
    createWindow();
  });

  app.on("window-all-closed", () => {
    devLog("app:window-all-closed");
    if (process.platform !== "darwin") app.quit();
  });

  app.on("activate", () => {
    devLog("app:activate");
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });

  app.on("before-quit", () => devLog("app:before-quit"));
  app.on("will-quit", () => {
    stopStateWatcher();
    stopLarkBridge();
    devLog("app:will-quit");
  });
}
