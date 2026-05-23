#!/usr/bin/env node
"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const http = require("node:http");
const https = require("node:https");
const path = require("node:path");
const candidates = require("../src/candidates.js");

const ROOT = path.resolve(__dirname, "..");
const STATE_PATH = path.join(ROOT, "data", "calendar-state.json");
const DEFAULT_PORT = 8788;

function argValue(name, fallback) {
  const index = process.argv.indexOf(name);
  if (index >= 0 && process.argv[index + 1]) return process.argv[index + 1];
  return fallback;
}

function config() {
  return {
    port: Number(argValue("--port", process.env.WECHAT_KF_PORT || DEFAULT_PORT)) || DEFAULT_PORT,
    corpId: argValue("--corp-id", process.env.WECHAT_KF_CORP_ID || ""),
    secret: argValue("--secret", process.env.WECHAT_KF_SECRET || ""),
    token: argValue("--token", process.env.WECHAT_KF_TOKEN || ""),
    aesKey: argValue("--aes-key", process.env.WECHAT_KF_AES_KEY || ""),
    openKfid: argValue("--open-kfid", process.env.WECHAT_KF_OPEN_KFID || "")
  };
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

function normalizeCandidate(candidate, message) {
  const text = String((message && message.text) || "").trim();
  const normalized = Object.assign({}, candidate, {
    id: makeId("cand"),
    externalSource: "微信客服",
    source: `微信客服 · ${message && message.from ? message.from : "客户消息"}`,
    sourceText: candidate.sourceText || text,
    wechatMessageId: (message && message.messageId) || "",
    wechatOpenKfid: (message && message.openKfid) || "",
    wechatExternalUserId: (message && message.externalUserId) || "",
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

async function addMessagesToCandidates(messages) {
  const state = await readState();
  const extracted = [];

  for (const message of messages) {
    const text = String((message && message.text) || "").trim();
    if (!text) continue;
    candidates
      .extract(text, { state, date: state.selectedDate || todayText() })
      .forEach((candidate) => extracted.push(normalizeCandidate(candidate, message)));
  }

  if (!extracted.length) return { added: 0, skipped: 0, reason: "no-candidates" };

  const keys = new Set(state.candidates.map(candidateKey));
  const next = extracted.filter((candidate) => {
    const key = candidateKey(candidate);
    if (keys.has(key)) return false;
    keys.add(key);
    return true;
  });

  if (!next.length) return { added: 0, skipped: extracted.length, reason: "duplicate" };

  state.candidates = next.concat(state.candidates);
  await writeState(state);
  return { added: next.length, skipped: extracted.length - next.length, reason: "ok" };
}

function xmlValue(xml, name) {
  const pattern = new RegExp(`<${name}><!\\[CDATA\\[([\\s\\S]*?)\\]\\]></${name}>|<${name}>([\\s\\S]*?)</${name}>`);
  const match = String(xml || "").match(pattern);
  return match ? String(match[1] || match[2] || "").trim() : "";
}

function signature(token, timestamp, nonce, encrypted) {
  return crypto.createHash("sha1").update([token, timestamp, nonce, encrypted].sort().join("")).digest("hex");
}

function verifySignature(query, encrypted, cfg) {
  if (!cfg.token) throw new Error("WECHAT_KF_TOKEN 未配置。");
  const expected = signature(cfg.token, query.searchParams.get("timestamp") || "", query.searchParams.get("nonce") || "", encrypted);
  const actual = query.searchParams.get("msg_signature") || query.searchParams.get("signature") || "";
  if (expected !== actual) throw new Error("微信客服回调签名校验失败。");
}

function pkcs7Unpad(buffer) {
  const pad = buffer[buffer.length - 1];
  if (pad < 1 || pad > 32) return buffer;
  return buffer.slice(0, buffer.length - pad);
}

function decryptWechat(encrypted, cfg) {
  if (!cfg.aesKey) throw new Error("WECHAT_KF_AES_KEY 未配置。");
  const key = Buffer.from(`${cfg.aesKey}=`, "base64");
  if (key.length !== 32) throw new Error("WECHAT_KF_AES_KEY 必须是 43 位 EncodingAESKey。");

  const decipher = crypto.createDecipheriv("aes-256-cbc", key, key.slice(0, 16));
  decipher.setAutoPadding(false);
  const decrypted = pkcs7Unpad(Buffer.concat([decipher.update(encrypted, "base64"), decipher.final()]));
  const messageLength = decrypted.readUInt32BE(16);
  return decrypted.slice(20, 20 + messageLength).toString("utf8");
}

function requestJson(method, url, body) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const payload = body ? Buffer.from(JSON.stringify(body), "utf8") : null;
    const request = https.request(
      {
        method,
        hostname: parsed.hostname,
        path: `${parsed.pathname}${parsed.search}`,
        headers: payload
          ? {
              "content-type": "application/json",
              "content-length": payload.length
            }
          : undefined
      },
      (response) => {
        let text = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          text += chunk;
        });
        response.on("end", () => {
          try {
            const parsedBody = JSON.parse(text);
            if (parsedBody.errcode && parsedBody.errcode !== 0) {
              reject(new Error(`${parsedBody.errcode}: ${parsedBody.errmsg || "wechat api error"}`));
              return;
            }
            resolve(parsedBody);
          } catch (error) {
            reject(new Error(`微信接口返回非 JSON：${text.slice(0, 160)}`));
          }
        });
      }
    );
    request.on("error", reject);
    if (payload) request.write(payload);
    request.end();
  });
}

async function accessToken(cfg) {
  if (!cfg.corpId || !cfg.secret) throw new Error("WECHAT_KF_CORP_ID / WECHAT_KF_SECRET 未配置。");
  const result = await requestJson(
    "GET",
    `https://qyapi.weixin.qq.com/cgi-bin/gettoken?corpid=${encodeURIComponent(cfg.corpId)}&corpsecret=${encodeURIComponent(cfg.secret)}`
  );
  if (!result.access_token) throw new Error("微信接口没有返回 access_token。");
  return result.access_token;
}

async function syncKfMessages(token, cfg) {
  const access = await accessToken(cfg);
  const body = {
    token,
    limit: 100
  };
  if (cfg.openKfid) body.open_kfid = cfg.openKfid;
  return requestJson("POST", `https://qyapi.weixin.qq.com/cgi-bin/kf/sync_msg?access_token=${encodeURIComponent(access)}`, body);
}

function messagesFromSync(result) {
  return (Array.isArray(result && result.msg_list) ? result.msg_list : [])
    .map((message) => {
      const msgtype = message.msgtype || message.msg_type || "";
      const text =
        msgtype === "text"
          ? (message.text && message.text.content) || message.content || ""
          : msgtype === "voice"
            ? (message.voice && message.voice.recognition) || ""
            : "";
      return {
        text: String(text || "").trim(),
        messageId: message.msgid || message.message_id || "",
        openKfid: message.open_kfid || "",
        externalUserId: message.external_userid || "",
        from: message.origin || message.external_userid || "客户消息"
      };
    })
    .filter((message) => message.text);
}

function messagesFromJson(payload) {
  const rows = Array.isArray(payload && payload.messages) ? payload.messages : [payload];
  return rows
    .map((message) => ({
      text: String((message && (message.text || message.content || message.message || message.body)) || "").trim(),
      messageId: String((message && (message.messageId || message.msgid || message.id)) || "").trim(),
      openKfid: String((message && (message.openKfid || message.open_kfid)) || "").trim(),
      externalUserId: String((message && (message.externalUserId || message.external_userid || message.from)) || "").trim(),
      from: String((message && (message.from || message.sender || message.external_userid)) || "调试消息").trim()
    }))
    .filter((message) => message.text);
}

async function readBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1024 * 1024) reject(new Error("请求体过大。"));
    });
    request.on("end", () => resolve(body));
    request.on("error", reject);
  });
}

function send(response, status, payload, contentType) {
  const body = typeof payload === "string" ? payload : JSON.stringify(payload, null, 2);
  response.writeHead(status, { "content-type": contentType || "application/json; charset=utf-8" });
  response.end(body);
}

async function handlePost(request, response, cfg) {
  const url = new URL(request.url, `http://${request.headers.host || "127.0.0.1"}`);
  const raw = await readBody(request);
  const contentType = request.headers["content-type"] || "";
  let messages = [];

  if (contentType.includes("application/json")) {
    messages = messagesFromJson(JSON.parse(raw));
  } else {
    const encrypted = xmlValue(raw, "Encrypt");
    let plainXml = raw;
    if (encrypted) {
      verifySignature(url, encrypted, cfg);
      plainXml = decryptWechat(encrypted, cfg);
    }

    if (xmlValue(plainXml, "Event") === "kf_msg_or_event" && xmlValue(plainXml, "Token")) {
      const synced = await syncKfMessages(xmlValue(plainXml, "Token"), cfg);
      messages = messagesFromSync(synced);
    } else if (xmlValue(plainXml, "Content")) {
      messages = [
        {
          text: xmlValue(plainXml, "Content"),
          messageId: xmlValue(plainXml, "MsgId"),
          from: xmlValue(plainXml, "FromUserName")
        }
      ];
    }
  }

  const result = await addMessagesToCandidates(messages);
  send(response, 200, Object.assign({ ok: true, received: messages.length }, result));
}

function handleGet(request, response, cfg) {
  const url = new URL(request.url, `http://${request.headers.host || "127.0.0.1"}`);
  if (url.pathname === "/health") {
    send(response, 200, {
      ok: true,
      service: "wechat-kf-bridge",
      callbackPath: "/wechat/kf",
      hasOfficialConfig: Boolean(cfg.corpId && cfg.secret && cfg.token && cfg.aesKey)
    });
    return;
  }

  if (url.pathname === "/wechat/kf" && url.searchParams.get("echostr")) {
    const echostr = url.searchParams.get("echostr") || "";
    verifySignature(url, echostr, cfg);
    send(response, 200, decryptWechat(echostr, cfg), "text/plain; charset=utf-8");
    return;
  }

  send(response, 200, {
    ok: true,
    service: "wechat-kf-bridge",
    postJsonExample: {
      text: "明天下午3点和 Kennedy 开会，用 Zoom"
    }
  });
}

function main() {
  const cfg = config();
  const server = http.createServer((request, response) => {
    Promise.resolve()
      .then(() => {
        const url = new URL(request.url, `http://${request.headers.host || "127.0.0.1"}`);
        if (request.method === "GET") return handleGet(request, response, cfg);
        if (request.method === "POST" && url.pathname === "/wechat/kf") return handlePost(request, response, cfg);
        send(response, 404, { ok: false, error: "not found" });
      })
      .catch((error) => {
        console.error(`[wechat-kf] ${error.message}`);
        send(response, 500, { ok: false, error: error.message });
      });
  });

  server.listen(cfg.port, "127.0.0.1", () => {
    console.log(`[wechat-kf] listening on http://127.0.0.1:${cfg.port}/wechat/kf`);
    console.log(`[wechat-kf] writing candidates to: ${STATE_PATH}`);
    if (!(cfg.corpId && cfg.secret && cfg.token && cfg.aesKey)) {
      console.log("[wechat-kf] official callback config incomplete; JSON debug POST still works.");
    }
  });
}

if (require.main === module) {
  main();
}

module.exports = {
  decryptWechat,
  messagesFromJson,
  messagesFromSync,
  signature
};
