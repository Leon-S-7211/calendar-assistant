(function () {
  "use strict";

  window.CalendarSeed = {
    selectedDate: "2026-05-22",
    focus: "",
    events: [
      {
        id: "evt-quiz",
        type: "event",
        title: "算法课 Quiz",
        start: "2026-05-22T09:30:00",
        end: "2026-05-22T10:20:00",
        location: "教学楼 B203",
        people: "课程组",
        tag: "课程",
        source: "manual",
        createdBy: "user"
      },
      {
        id: "evt-ra",
        type: "event",
        title: "王老师 RA 沟通",
        start: "2026-05-22T15:00:00",
        end: "2026-05-22T15:45:00",
        location: "线上 · 腾讯会议",
        people: "王老师",
        tag: "RA沟通",
        notes: "准备一页项目总结，不需要太正式。",
        source: "manual",
        createdBy: "user"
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
        lockLevel: "soft",
        linkedTaskId: "tsk-resume"
      },
      {
        id: "blk-interview",
        type: "timeBlock",
        title: "面试准备",
        start: "2026-05-22T17:00:00",
        end: "2026-05-22T18:00:00",
        tag: "实习",
        lockLevel: "locked",
        linkedTaskId: "tsk-interview"
      }
    ],
    tasks: [],
    commonTasks: [],
    longTasks: [
      {
        id: "lng-ai-products",
        type: "research",
        title: "持续追踪 AI 产品机会",
        cadence: "weekly",
        nextStep: "整理 3 条值得进一步研究的产品线索",
        progress: 20,
        status: "active",
        createdAt: "2026-05-22T09:00:00",
        lastMovedAt: ""
      }
    ],
    opportunities: [],
    review: {
      done: "RA 沟通材料准备完整，Quiz 没有拖到晚上。",
      stuck: "简历 bullet 还是偏长，明天需要继续压缩。",
      tomorrow: "先处理产品实习岗回复，再整理 Obsidian Daily Note。"
    }
  };
})();
