const assert = require("node:assert/strict");

global.window = {};
require("../src/rules.js");

const rules = global.window.CalendarRules;

const existingEvent = {
  id: "evt-ra",
  type: "event",
  title: "王老师 RA 沟通",
  start: "2026-05-22T15:00:00",
  end: "2026-05-22T16:00:00"
};

const existingBlock = {
  id: "blk-resume",
  type: "timeBlock",
  title: "改简历",
  start: "2026-05-22T14:00:00",
  end: "2026-05-22T16:00:00",
  lockLevel: "soft"
};

const hardConflict = rules.detectConflicts([existingEvent], {
  id: "evt-hr",
  type: "event",
  title: "HR 面试",
  start: "2026-05-22T15:00:00",
  end: "2026-05-22T16:00:00"
});

assert.equal(hardConflict.level, "block");
assert.match(hardConflict.summary, /已有：王老师 RA 沟通/);

const eventVsBlock = rules.detectConflicts([existingBlock], {
  id: "evt-hr",
  type: "event",
  title: "HR 面试",
  start: "2026-05-22T15:00:00",
  end: "2026-05-22T16:00:00"
});

assert.equal(eventVsBlock.level, "warn");
assert.match(eventVsBlock.recommendation, /保留事件/);

const taskGap = rules.findNearestGap([existingEvent, existingBlock], "2026-05-22", 14 * 60, 60);

assert.deepEqual(taskGap, {
  start: "2026-05-22T16:00:00",
  end: "2026-05-22T17:00:00"
});

assert.equal(rules.densityCopy(0), "享受！！！！！");
assert.equal(rules.densityCopy(2), "今天也非常棒哦");
assert.equal(rules.densityCopy(4), "你真厉害！");
assert.equal(rules.densityCopy(6), "TMD终于结束了");

console.log("rules.test.cjs passed");
