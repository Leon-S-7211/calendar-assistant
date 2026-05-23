const assert = require("node:assert/strict");

const candidates = require("../src/candidates.js");

const state = {
  selectedDate: "2026-05-22",
  events: [
    {
      id: "evt-ra",
      type: "event",
      title: "王老师 RA 沟通",
      start: "2026-05-22T15:00:00",
      end: "2026-05-22T15:45:00",
      location: "线上",
      people: "王老师",
      tag: "RA沟通"
    }
  ]
};

const add = candidates.extract("明天下午3点和李老师 RA 沟通，地点：腾讯会议", {
  state,
  date: "2026-05-22"
});

assert.equal(add.length, 1);
assert.equal(add[0].action, "add");
assert.equal(add[0].event.start, "2026-05-23T15:00:00");
assert.equal(add[0].event.end, "2026-05-23T16:00:00");
assert.equal(add[0].event.location, "腾讯会议");
assert.equal(add[0].event.people, "李老师");
assert.equal(add[0].event.tag, "RA沟通");

const reschedule = candidates.extract("王老师 RA 沟通改到后天10:30", {
  state,
  date: "2026-05-22"
});

assert.equal(reschedule.length, 1);
assert.equal(reschedule[0].action, "reschedule");
assert.equal(reschedule[0].matchId, "evt-ra");
assert.equal(reschedule[0].event.id, "evt-ra");
assert.equal(reschedule[0].event.start, "2026-05-24T10:30:00");
assert.equal(reschedule[0].event.title, "王老师 RA 沟通");

const cancel = candidates.extract("王老师 RA 沟通取消了", {
  state,
  date: "2026-05-22"
});

assert.equal(cancel.length, 1);
assert.equal(cancel[0].action, "cancel");
assert.equal(cancel[0].matchId, "evt-ra");

assert.deepEqual(candidates.parseClock("晚上8点半到9点"), {
  startMinutes: 20 * 60 + 30,
  endMinutes: 21 * 60
});

const larkMessage = candidates.extract("王老师在周一晚上11.00开视频会议，有关RA", {
  state,
  date: "2026-05-23"
});

assert.equal(larkMessage.length, 1);
assert.equal(larkMessage[0].action, "add");
assert.equal(larkMessage[0].event.title, "王老师 RA视频会议");
assert.equal(larkMessage[0].event.start, "2026-05-25T23:00:00");
assert.equal(larkMessage[0].event.end, "2026-05-26T00:00:00");
assert.equal(larkMessage[0].event.location, "视频会议");
assert.equal(larkMessage[0].event.people, "王老师");
assert.equal(larkMessage[0].event.tag, "RA沟通");

const mentionMeeting = candidates.extract("@Codex 调用 飞书 CLI 今天晚上9.00我要和kennedy 开会,用zoom", {
  state,
  date: "2026-05-23"
});

assert.equal(mentionMeeting.length, 1);
assert.equal(mentionMeeting[0].event.title, "kennedy Zoom会议");
assert.equal(mentionMeeting[0].event.start, "2026-05-23T21:00:00");
assert.equal(mentionMeeting[0].event.location, "zoom");
assert.equal(mentionMeeting[0].event.people, "kennedy");
assert.equal(mentionMeeting[0].event.notes, "今天晚上9.00我要和kennedy 开会,用zoom");

const outing = candidates.extract("@Codex 调用 飞书 CLI 下午3点我要和邱天的出去玩", {
  state,
  date: "2026-05-23"
});

assert.equal(outing.length, 1);
assert.equal(outing[0].event.title, "邱天 出去玩");
assert.equal(outing[0].event.start, "2026-05-23T15:00:00");
assert.equal(outing[0].event.people, "邱天");
assert.equal(outing[0].event.tag, "生活");
assert.equal(outing[0].event.notes, "下午3点我要和邱天的出去玩");

console.log("candidates.test.cjs passed");
