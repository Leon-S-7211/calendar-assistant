(function (root, factory) {
  "use strict";

  if (typeof module === "object" && module.exports) {
    module.exports = factory();
    return;
  }

  root.CalendarObsidian = factory();
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  function pad(value) {
    return String(value).padStart(2, "0");
  }

  function isoDate(iso) {
    return String(iso || "").slice(0, 10);
  }

  function parseDate(dateText) {
    var parts = String(dateText).split("-").map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function dateTitle(dateText) {
    var date = parseDate(dateText);
    return date.getFullYear() + "年" + (date.getMonth() + 1) + "月" + date.getDate() + "日";
  }

  function timeText(iso) {
    var date = new Date(iso);
    return pad(date.getHours()) + ":" + pad(date.getMinutes());
  }

  function cleanInline(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }

  function cleanBlock(value) {
    return String(value || "").trim();
  }

  function tagText(tag) {
    var clean = cleanInline(tag);
    return clean ? "#" + clean.replace(/\s+/g, "") : "";
  }

  function priorityText(priority) {
    if (priority === "high") return "高优先级";
    if (priority === "low") return "低优先级";
    return "中优先级";
  }

  function statusText(status) {
    if (status === "done") return "已完成";
    if (status === "scheduled") return "已安排";
    return "规划中";
  }

  function timelineItems(state, dateText) {
    return []
      .concat(state.events || [], state.timeBlocks || [])
      .filter(function (item) {
        return isoDate(item.start) === dateText;
      })
      .sort(function (a, b) {
        return new Date(a.start) - new Date(b.start);
      });
  }

  function timelineLine(item) {
    var type = item.type === "event" ? "事件" : "时间块";
    var meta = [cleanInline(item.location), cleanInline(item.people), tagText(item.tag)]
      .filter(Boolean)
      .join(" · ");
    var lock = item.type === "timeBlock" && item.lockLevel === "locked" ? " · 锁定" : "";
    var suffix = meta || lock ? " · " + [meta, lock.replace(/^ · /, "")].filter(Boolean).join(" · ") : "";
    var line =
      "- " +
      timeText(item.start) +
      "-" +
      timeText(item.end) +
      " [" +
      type +
      "] " +
      cleanInline(item.title) +
      suffix;
    var notes = cleanInline(item.notes);
    return notes ? line + "\n  - 备注：" + notes : line;
  }

  function taskLine(task) {
    var checked = task.status === "done" ? "[x]" : "[ ]";
    var meta = [
      tagText(task.tag),
      priorityText(task.priority),
      task.estimatedMinutes ? task.estimatedMinutes + " 分钟" : "",
      statusText(task.status)
    ]
      .filter(Boolean)
      .join(" · ");
    return "- " + checked + " " + cleanInline(task.title) + (meta ? " · " + meta : "");
  }

  function opportunityLine(opportunity) {
    var parts = [cleanInline(opportunity.source), opportunity.receivedAt ? timeText(opportunity.receivedAt) : ""].filter(Boolean);
    return "- " + cleanInline(opportunity.title) + (parts.length ? " · " + parts.join(" · ") : "");
  }

  function blockOrEmpty(value) {
    var clean = cleanBlock(value);
    return clean || "没有记录。";
  }

  function listOrEmpty(items, formatter) {
    if (!items.length) return "- 无";
    return items.map(formatter).join("\n");
  }

  function buildDailyMarkdown(state, dateText) {
    var safeState = state || {};
    var items = timelineItems(safeState, dateText);
    var tasks = (safeState.tasks || []).slice();
    var opportunities = (safeState.opportunities || []).filter(function (item) {
      return item.status !== "done";
    });
    var review = safeState.review || {};

    return [
      "## Codex 日历助手",
      "",
      "### 时间轴",
      listOrEmpty(items, timelineLine),
      "",
      "### 规划",
      "**今日重点**：" + (cleanInline(safeState.focus) || "没有记录。"),
      "",
      listOrEmpty(tasks, taskLine),
      "",
      "### 复盘",
      "**完成了什么**",
      "",
      blockOrEmpty(review.done),
      "",
      "**哪里卡住**",
      "",
      blockOrEmpty(review.stuck),
      "",
      "**明天第一件事**",
      "",
      blockOrEmpty(review.tomorrow),
      "",
      "### 机会提醒",
      listOrEmpty(opportunities, opportunityLine),
      ""
    ].join("\n");
  }

  return {
    buildDailyMarkdown: buildDailyMarkdown,
    dateTitle: dateTitle
  };
});
