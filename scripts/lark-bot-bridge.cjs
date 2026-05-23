#!/usr/bin/env node
"use strict";

const { spawn } = require("node:child_process");
const fs = require("node:fs/promises");
const path = require("node:path");
const readline = require("node:readline");
const candidates = require("../src/candidates.js");

const ROOT = path.resolve(__dirname, "..");
const STATE_PATH = path.join(ROOT, "data", "calendar-state.json");
const EVENT_KEY = "im.message.receive_v1";

function argValue(name, fallback) {
  const index = process.argv.indexOf(name);
  if (index >= 0 && process.argv[index + 1]) return process.argv[index + 1];
  return fallback;
}

function hasArg(name) {
  return process.argv.includes(name);
}

function makeId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function todayText() {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-");
}

async function readState() {
  try {
    const raw = await fs.readFile(STATE_PATH, "utf8");
    const state = JSON.parse(raw);
    state.events = Array.isArray(state.events) ? state.events : [];
    state.timeBlocks = Array.isArray(state.timeBlocks) ? state.timeBlocks : [];
    state.tasks = Array.isArray(state.tasks) ? state.tasks : [];
    state.candidates = Array.isArray(state.candidates) ? state.candidates : [];
    state.opportunities = Array.isArray(state.opportunities) ? state.opportunities : [];
    state.review = state.review || { done: "", stuck: "", tomorrow: "" };
    state.selectedDate = state.selectedDate || todayText();
    return state;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return {
      selectedDate: todayText(),
      focus: "",
      events: [],
      timeBlocks: [],
      tasks: [],
      candidates: [],
      opportunities: [],
      review: { done: "", stuck: "", tomorrow: "" }
    };
  }
}

async function writeState(state) {
  await fs.mkdir(path.dirname(STATE_PATH), { recursive: true });
  await fs.writeFile(STATE_PATH, `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

function eventText(event) {
  return String((event && (event.content || event.text || event.message || event.body)) || "").trim();
}

function stripBotMentions(text) {
  return String(text || "")
    .replace(/@Codex\s*调用\s*飞书\s*CLI/gi, "")
    .replace(/@[\w.\-\u4e00-\u9fa5]{1,32}/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function hasCalendarSignal(text) {
  return /(?:\d{1,2}\s*(?:点|[:：.．])|明天|明晚|后天|今天|今晚|周[一二三四五六日天]|星期[一二三四五六日天]|下周|会议|开会|面试|沟通|出去玩)/.test(
    String(text || "")
  );
}

function shouldFetchContext(event, text) {
  if (!event || !event.chat_id) return false;
  const stripped = stripBotMentions(text);
  return /@/.test(text) || stripped.length < 4 || !hasCalendarSignal(stripped);
}

function candidateKey(candidate) {
  const item = candidate && candidate.event ? candidate.event : {};
  return [
    candidate && candidate.externalSource ? candidate.externalSource : "",
    candidate && candidate.action ? candidate.action : "",
    candidate && candidate.matchId ? candidate.matchId : "",
    item.title || "",
    item.start || "",
    item.end || "",
    candidate && candidate.sourceText ? candidate.sourceText : ""
  ]
    .join("|")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function normalizeEventCandidate(candidate, event, sourceText) {
  const text = eventText(event);
  const normalized = Object.assign({}, candidate, {
    id: makeId("cand"),
    externalSource: "飞书机器人",
    source: `飞书机器人 · ${event.chat_type || "消息"} · ${event.sender_id || "unknown"}`,
    sourceText: candidate.sourceText || sourceText || text,
    larkEventId: event.event_id || "",
    larkMessageId: event.message_id || event.id || "",
    larkChatId: event.chat_id || "",
    createdAt: new Date().toISOString()
  });

  if (normalized.event) {
    normalized.event = Object.assign(
      {
        type: "event",
        location: "",
        people: "",
        tag: "会议",
        notes: "",
        source: "candidate",
        createdBy: "assistant"
      },
      normalized.event
    );
    if (!normalized.event.id) normalized.event.id = makeId("evt");
  }

  return normalized;
}

function runLarkCliJson(args) {
  return new Promise((resolve, reject) => {
    const child = spawnLarkCli(args);
    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code) {
        reject(new Error((stderr || `lark-cli exited with code ${code}`).trim()));
        return;
      }

      try {
        const parsed = JSON.parse(stdout);
        if (parsed && parsed.ok === false) {
          reject(new Error(JSON.stringify(parsed.error || parsed)));
          return;
        }
        resolve(parsed);
      } catch (error) {
        reject(error.message && error.message.startsWith("{") ? error : new Error(`lark-cli returned non-json output: ${stdout.slice(0, 160)}`));
      }
    });

    if (child.stdin) child.stdin.end();
  });
}

function messagesFromResult(result) {
  if (Array.isArray(result && result.messages)) return result.messages;
  if (Array.isArray(result && result.items)) return result.items;
  if (Array.isArray(result && result.data && result.data.messages)) return result.data.messages;
  if (Array.isArray(result && result.data && result.data.items)) return result.data.items;
  return [];
}

function messageSenderId(message) {
  const sender = (message && message.sender) || {};
  return (
    message.sender_id ||
    sender.id ||
    sender.open_id ||
    sender.user_id ||
    (sender.sender_id && (sender.sender_id.open_id || sender.sender_id.user_id || sender.sender_id.union_id)) ||
    ""
  );
}

function messageText(message) {
  const content = message && (message.content || message.text || message.body);
  if (typeof content !== "string") return "";

  try {
    const parsed = JSON.parse(content);
    if (typeof parsed.text === "string") return parsed.text.trim();
    if (typeof parsed.content === "string") return parsed.content.trim();
  } catch (error) {
    // The shortcut usually returns already-rendered text, so non-JSON is expected.
  }

  return content.trim();
}

function messageTime(message) {
  const value = (message && (message.create_time || message.created_at || message.timestamp)) || "";
  const numeric = Number(value);
  if (Number.isFinite(numeric) && numeric > 0) return numeric;

  const normalized = String(value).replace(" ", "T");
  const parsed = Date.parse(normalized.length === 16 ? `${normalized}:00+08:00` : normalized);
  return Number.isFinite(parsed) ? parsed : 0;
}

async function recentContextText(event) {
  if (!event || !event.chat_id) return "";

  const result = await recentChatMessages(event.chat_id);

  const currentId = event.message_id || event.id || "";
  const currentSender = event.sender_id || "";
  const currentTime = messageTime(event);
  const messages = messagesFromResult(result).sort((left, right) => messageTime(right) - messageTime(left));

  for (const message of messages) {
    if ((message.message_id || message.id) === currentId) continue;
    if (currentSender && messageSenderId(message) && messageSenderId(message) !== currentSender) continue;

    const createdAt = messageTime(message);
    if (currentTime && createdAt && createdAt > currentTime) continue;
    if (currentTime && createdAt && currentTime - createdAt > 15 * 60 * 1000) continue;

    const text = messageText(message);
    if (!text || !hasCalendarSignal(text) || stripBotMentions(text).length < 4) continue;
    return text;
  }

  return "";
}

async function recentChatMessages(chatId) {
  const baseArgs = [
    "im",
    "+chat-messages-list",
    "--chat-id",
    chatId,
    "--sort",
    "desc",
    "--page-size",
    "8",
    "--format",
    "json"
  ];
  const errors = [];

  for (const identity of ["bot", "user"]) {
    try {
      const result = await runLarkCliJson(baseArgs.concat(["--as", identity]));
      console.log(`[lark-bot] context lookup with ${identity}: ok`);
      return result;
    } catch (error) {
      errors.push(`${identity}: ${error.message}`);
      console.warn(`[lark-bot] context lookup with ${identity} failed: ${error.message}`);
    }
  }

  throw new Error(errors.join(" | "));
}

async function handleEvent(event) {
  const text = eventText(event);
  if (!text) {
    return { added: 0, skipped: 0, reason: "empty" };
  }

  const state = await readState();
  let extractionText = text;
  let found = candidates.extract(extractionText, { state, date: state.selectedDate || todayText() });

  if (!found.length && shouldFetchContext(event, text)) {
    try {
      const contextText = await recentContextText(event);
      if (contextText) {
        extractionText = contextText;
        found = candidates.extract(extractionText, { state, date: state.selectedDate || todayText() });
      }
    } catch (error) {
      console.warn(`[lark-bot] context lookup failed: ${error.message}`);
    }
  }

  found = found.map((candidate) => normalizeEventCandidate(candidate, event, extractionText));

  if (!found.length) {
    return { added: 0, skipped: 0, reason: "no-candidates" };
  }

  const keys = new Set(state.candidates.map(candidateKey));
  const next = found.filter((candidate) => {
    const key = candidateKey(candidate);
    if (keys.has(key)) return false;
    keys.add(key);
    return true;
  });

  if (!next.length) {
    return { added: 0, skipped: found.length, reason: "duplicate" };
  }

  state.candidates = next.concat(state.candidates);
  await writeState(state);
  return { added: next.length, skipped: found.length - next.length, reason: "ok" };
}

function parseEventLine(line) {
  try {
    return JSON.parse(line);
  } catch (error) {
    console.warn(`[lark-bot] skip invalid event line: ${line.slice(0, 120)}`);
    return null;
  }
}

function cliArgs() {
  const args = ["event", "consume", EVENT_KEY, "--as", "bot"];
  const timeout = argValue("--timeout", null);
  const maxEvents = argValue("--max-events", null);
  if (timeout) args.push("--timeout", timeout);
  if (maxEvents) args.push("--max-events", maxEvents);
  if (hasArg("--dry-run")) args.push("--timeout", "1s");
  return args;
}

function spawnLarkCli(args) {
  if (process.platform !== "win32") {
    return spawn("lark-cli", args, {
      cwd: ROOT,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true
    });
  }

  return spawn(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", "lark-cli.cmd"].concat(args), {
    cwd: ROOT,
    stdio: ["pipe", "pipe", "pipe"],
    windowsHide: true
  });
}

async function main() {
  const args = cliArgs();
  console.log(`[lark-bot] listening with: lark-cli ${args.join(" ")}`);
  console.log(`[lark-bot] writing candidates to: ${STATE_PATH}`);

  const child = spawnLarkCli(args);

  const stdout = readline.createInterface({ input: child.stdout });
  stdout.on("line", (line) => {
    const event = parseEventLine(line);
    if (!event) return;
    handleEvent(event)
      .then((result) => {
        console.log(
          `[lark-bot] message=${event.message_id || event.id || "unknown"} result=${result.reason} added=${result.added} skipped=${result.skipped}`
        );
      })
      .catch((error) => {
        console.error(`[lark-bot] failed to process event: ${error.message}`);
      });
  });

  child.stderr.on("data", (chunk) => {
    process.stderr.write(chunk);
  });

  child.on("exit", (code) => {
    process.exitCode = code || 0;
  });
}

main().catch((error) => {
  console.error(`[lark-bot] ${error.message}`);
  process.exitCode = 1;
});
