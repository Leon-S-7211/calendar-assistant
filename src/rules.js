(function () {
  "use strict";

  var DAY_START = 6 * 60;
  var DAY_END = 24 * 60;

  function pad(value) {
    return String(value).padStart(2, "0");
  }

  function isoDate(iso) {
    return String(iso).slice(0, 10);
  }

  function timeText(iso) {
    var date = new Date(iso);
    return pad(date.getHours()) + ":" + pad(date.getMinutes());
  }

  function toMinutes(iso) {
    var date = new Date(iso);
    return date.getHours() * 60 + date.getMinutes();
  }

  function withDateAndTime(dateText, timeTextValue) {
    return dateText + "T" + timeTextValue + ":00";
  }

  function overlaps(a, b) {
    return new Date(a.start) < new Date(b.end) && new Date(b.start) < new Date(a.end);
  }

  function isTimelineItem(item) {
    return item.type === "event" || item.type === "timeBlock";
  }

  function classifyPair(proposed, existing) {
    if (proposed.type === "event" && existing.type === "event") {
      return {
        level: "block",
        title: "外部事件互撞",
        recommendation: "展示两个承诺并让用户选择，助手不能替你删掉其中一个。"
      };
    }

    if (proposed.type === "event" && existing.type === "timeBlock") {
      var locked = existing.lockLevel === "locked";
      return {
        level: locked ? "block" : "warn",
        title: locked ? "事件撞上锁定时间块" : "事件撞上时间块",
        recommendation: locked
          ? "默认仍建议优先处理外部事件，但需要你明确选择是否移动锁定时间块。"
          : "推荐保留事件，并把时间块移动到最近空档。"
      };
    }

    if (proposed.type === "timeBlock" && existing.type === "event") {
      return {
        level: "warn",
        title: "时间块撞上外部事件",
        recommendation: "推荐把时间块安排到事件之后的最近空档。"
      };
    }

    return {
      level: "warn",
      title: "时间块重叠",
      recommendation: "默认不静默重叠，推荐移动、缩短或拆分其中一个时间块。"
    };
  }

  function strongerLevel(left, right) {
    var order = { none: 0, info: 1, warn: 2, block: 3 };
    return order[left] > order[right] ? left : right;
  }

  function detectConflicts(items, proposed, options) {
    var ignoreId = options && options.ignoreId;
    var sameDayItems = items.filter(function (item) {
      return (
        isTimelineItem(item) &&
        item.id !== ignoreId &&
        isoDate(item.start) === isoDate(proposed.start) &&
        overlaps(item, proposed)
      );
    });

    if (!sameDayItems.length) {
      return {
        level: "none",
        conflicts: [],
        summary: "没有发现时间冲突。",
        recommendation: ""
      };
    }

    var level = "info";
    var conflicts = sameDayItems.map(function (item) {
      var pair = classifyPair(proposed, item);
      level = strongerLevel(level, pair.level);
      return {
        item: item,
        level: pair.level,
        title: pair.title,
        recommendation: pair.recommendation
      };
    });

    return {
      level: level,
      conflicts: conflicts,
      summary: buildSummary(proposed, conflicts),
      recommendation: conflicts[0].recommendation
    };
  }

  function buildSummary(proposed, conflicts) {
    var first = conflicts[0].item;
    return (
      timeText(first.start) +
      "-" +
      timeText(first.end) +
      " 已有：" +
      first.title +
      "；你正在安排：" +
      timeText(proposed.start) +
      "-" +
      timeText(proposed.end) +
      " " +
      proposed.title
    );
  }

  function findNearestGap(items, dateText, startMinutes, durationMinutes) {
    var busy = items
      .filter(function (item) {
        return isTimelineItem(item) && isoDate(item.start) === dateText;
      })
      .map(function (item) {
        return { start: toMinutes(item.start), end: toMinutes(item.end) };
      })
      .sort(function (a, b) {
        return a.start - b.start;
      });

    var cursor = Math.max(DAY_START, startMinutes);

    for (var index = 0; index < busy.length; index += 1) {
      var slot = busy[index];
      if (cursor + durationMinutes <= slot.start) {
        return minutesToRange(dateText, cursor, durationMinutes);
      }
      cursor = Math.max(cursor, slot.end);
    }

    if (cursor + durationMinutes <= DAY_END) {
      return minutesToRange(dateText, cursor, durationMinutes);
    }

    return null;
  }

  function minutesToRange(dateText, startMinutes, durationMinutes) {
    var endMinutes = startMinutes + durationMinutes;
    return {
      start: withDateAndTime(dateText, pad(Math.floor(startMinutes / 60)) + ":" + pad(startMinutes % 60)),
      end: withDateAndTime(dateText, pad(Math.floor(endMinutes / 60)) + ":" + pad(endMinutes % 60))
    };
  }

  function densityCopy(count) {
    if (count > 5) return "TMD终于结束了";
    if (count >= 3) return "你真厉害！";
    if (count >= 1) return "今天也非常棒哦";
    return "享受！！！！！";
  }

  function defaultPlanTab(now) {
    return now.getHours() >= 21 ? "review" : "plan";
  }

  window.CalendarRules = {
    detectConflicts: detectConflicts,
    findNearestGap: findNearestGap,
    densityCopy: densityCopy,
    defaultPlanTab: defaultPlanTab,
    isoDate: isoDate,
    timeText: timeText,
    toMinutes: toMinutes,
    withDateAndTime: withDateAndTime
  };
})();
