const assert = require("node:assert/strict");

const obsidian = require("../src/obsidian.js");

const state = {
  selectedDate: "2026-05-22",
  focus: "先处理 RA 沟通材料",
  events: [
    {
      id: "evt-ra",
      type: "event",
      title: "王老师 RA 沟通",
      start: "2026-05-22T15:00:00",
      end: "2026-05-22T15:45:00",
      location: "线上",
      people: "王老师",
      tag: "RA沟通",
      notes: "准备项目总结"
    }
  ],
  timeBlocks: [
    {
      id: "blk-resume",
      type: "timeBlock",
      title: "改 RA 简历版本",
      start: "2026-05-22T13:00:00",
      end: "2026-05-22T14:30:00",
      tag: "求职",
      lockLevel: "locked"
    }
  ],
  tasks: [
    {
      id: "tsk-paper",
      title: "整理王老师论文链接",
      priority: "medium",
      estimatedMinutes: 45,
      tag: "RA",
      status: "planned"
    }
  ],
  opportunities: [
    {
      id: "opp-hr",
      title: "某公司产品实习 HR 回复你了",
      source: "Gmail",
      receivedAt: "2026-05-22T12:20:00",
      status: "unread"
    }
  ],
  review: {
    done: "RA 沟通材料准备完整。",
    stuck: "简历 bullet 还是偏长。",
    tomorrow: "先处理产品实习岗回复。"
  }
};

const markdown = obsidian.buildDailyMarkdown(state, "2026-05-22");

assert.match(markdown, /^## Codex 日历助手/);
assert.match(markdown, /13:00-14:30 \[时间块\] 改 RA 简历版本 · #求职 · 锁定/);
assert.match(markdown, /15:00-15:45 \[事件\] 王老师 RA 沟通 · 线上 · 王老师 · #RA沟通/);
assert.match(markdown, /备注：准备项目总结/);
assert.match(markdown, /- \[ \] 整理王老师论文链接 · #RA · 中优先级 · 45 分钟 · 规划中/);
assert.match(markdown, /某公司产品实习 HR 回复你了 · Gmail · 12:20/);
assert.equal(obsidian.dateTitle("2026-05-22"), "2026年5月22日");

console.log("obsidian.test.cjs passed");
