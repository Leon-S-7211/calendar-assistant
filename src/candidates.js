(function (root, factory) {
  "use strict";

  if (typeof module === "object" && module.exports) {
    module.exports = factory();
    return;
  }

  root.CalendarCandidates = factory();
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  var WEEKDAYS = {
    一: 1,
    二: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    日: 0,
    天: 0
  };

  function pad(value) {
    return String(value).padStart(2, "0");
  }

  function parseDate(dateText) {
    var parts = String(dateText).slice(0, 10).split("-").map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function addDays(date, days) {
    var next = new Date(date);
    next.setDate(next.getDate() + days);
    return next;
  }

  function toDateText(date) {
    return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate());
  }

  function withDateAndTime(dateText, minutes) {
    var date = parseDate(dateText);
    var normalized = minutes;
    while (normalized >= 24 * 60) {
      date = addDays(date, 1);
      normalized -= 24 * 60;
    }
    return toDateText(date) + "T" + pad(Math.floor(normalized / 60)) + ":" + pad(normalized % 60) + ":00";
  }

  function timeText(iso) {
    var date = new Date(iso);
    return pad(date.getHours()) + ":" + pad(date.getMinutes());
  }

  function isoDate(iso) {
    return String(iso || "").slice(0, 10);
  }

  function clean(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }

  function stripBotMentions(value) {
    return clean(
      String(value || "")
        .replace(/@Codex\s*调用\s*飞书\s*CLI/gi, "")
        .replace(/@[\w.\-\u4e00-\u9fa5]{1,32}/g, "")
    );
  }

  function splitSegments(text) {
    return String(text || "")
      .split(/\n+|[。；;]/)
      .map(clean)
      .filter(function (segment) {
        return segment.length >= 4;
      });
  }

  function actionFor(segment) {
    if (/取消|不用参加|不用去了|不去了|取消了|鸽了/.test(segment)) return "cancel";
    if (/改到|改在|改成|延期到|推迟到|挪到|换到|调整到|延到/.test(segment)) return "reschedule";
    return "add";
  }

  function dateFor(segment, baseDateText) {
    var base = parseDate(baseDateText);
    var exact = segment.match(/(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (exact) return exact[1] + "-" + pad(exact[2]) + "-" + pad(exact[3]);

    var monthDay = segment.match(/(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]?/);
    if (monthDay) return base.getFullYear() + "-" + pad(monthDay[1]) + "-" + pad(monthDay[2]);

    var nextWeekday = segment.match(/下周\s*([一二三四五六日天])/);
    if (nextWeekday) return weekdayDate(base, WEEKDAYS[nextWeekday[1]], true);

    var weekday = segment.match(/(?:这周|本周|周|星期|礼拜)\s*([一二三四五六日天])/);
    if (weekday) return weekdayDate(base, WEEKDAYS[weekday[1]], false);

    if (/后天/.test(segment)) return toDateText(addDays(base, 2));
    if (/明天|明晚/.test(segment)) return toDateText(addDays(base, 1));
    if (/今天|今晚|下午|上午|晚上|中午/.test(segment)) return toDateText(base);

    return toDateText(base);
  }

  function weekdayDate(base, targetDay, forceNextWeek) {
    var currentDay = base.getDay();
    var delta = targetDay - currentDay;
    if (delta < 0) delta += 7;
    if (forceNextWeek) delta += delta === 0 ? 7 : 7;
    return toDateText(addDays(base, delta));
  }

  function applyPeriod(hour, period) {
    if (/下午|晚上|今晚|明晚/.test(period || "") && hour < 12) return hour + 12;
    if (/中午/.test(period || "") && hour < 11) return hour + 12;
    return hour;
  }

  function parseClock(segment) {
    var colon = segment.match(/(上午|早上|中午|下午|晚上|今晚|明晚)?\s*(\d{1,2})[:：.．](\d{2})(?:\s*(?:-|~|到|至)\s*(上午|早上|中午|下午|晚上|今晚|明晚)?\s*(\d{1,2})[:：.．](\d{2}))?/);
    if (colon) {
      var startHour = applyPeriod(Number(colon[2]), colon[1]);
      var startMinute = Number(colon[3]);
      var endHour = colon[5] ? applyPeriod(Number(colon[5]), colon[4] || colon[1]) : null;
      var endMinute = colon[6] ? Number(colon[6]) : null;
      return rangeFromParts(startHour, startMinute, endHour, endMinute);
    }

    var point = segment.match(/(上午|早上|中午|下午|晚上|今晚|明晚)?\s*(\d{1,2})\s*点\s*(半|(\d{1,2})\s*分?)?(?:\s*(?:-|~|到|至)\s*(上午|早上|中午|下午|晚上|今晚|明晚)?\s*(\d{1,2})\s*点\s*(半|(\d{1,2})\s*分?)?)?/);
    if (!point) return null;

    var start = applyPeriod(Number(point[2]), point[1]);
    var startMinutes = point[3] === "半" ? 30 : Number(point[4] || 0);
    var end = point[6] ? applyPeriod(Number(point[6]), point[5] || point[1]) : null;
    var endMinutes = point[7] === "半" ? 30 : Number(point[8] || 0);
    return rangeFromParts(start, startMinutes, end, endMinutes);
  }

  function rangeFromParts(startHour, startMinute, endHour, endMinute) {
    var start = startHour * 60 + startMinute;
    var end = endHour === null || endHour === undefined ? start + 60 : endHour * 60 + endMinute;
    if (end <= start) end += 12 * 60;
    if (end <= start) end = start + 60;
    return { startMinutes: start, endMinutes: end };
  }

  function extractLocation(segment) {
    var explicit = segment.match(/(?:地点|地址|位置|会议室)[:：]\s*([^，。；;\n]+)/);
    if (explicit) return clean(explicit[1]);

    var known = segment.match(/(腾讯会议|飞书会议|视频会议|Zoom|线上|线下|Teams|Google Meet)/i);
    if (known) return clean(known[1]);

    var place = segment.match(/在\s*([^，。；;\n]{2,18}(?:楼|室|教室|会议室|咖啡|校区|图书馆))/);
    return place ? clean(place[1]) : "";
  }

  function extractPeople(segment) {
    var explicit = segment.match(/(?:人物|参会人|对象|对方)[:：]\s*([^，。；;\n]+)/);
    if (explicit) return clean(explicit[1]);

    var leadingPerson = segment.match(/^\s*([\u4e00-\u9fa5]{1,8}(?:老师|教授|同学)|HR)\s*(?:在|说|表示|确认)?/);
    if (leadingPerson && !/[0-9一二三四五六日天周星期礼拜上午下午晚上中午今明后和跟与约见找]/.test(leadingPerson[1])) {
      return clean(leadingPerson[1]);
    }

    var person = segment.match(/(?:和|跟|与|约|见|找)\s*([^，。；;\n]{2,12}?)(?:\s*(?:聊|沟通|开会|面试|吃饭|会议|出去玩|出游|逛街|喝咖啡)|$)/);
    return person ? clean(person[1]).replace(/\s*(RA|HR|实习|面试|课程)$/i, "").replace(/的$/, "") : "";
  }

  function inferTag(segment) {
    if (/RA|research|助研|老师|教授/i.test(segment)) return "RA沟通";
    if (/面试|HR|interview/i.test(segment)) return "面试";
    if (/实习|intern/i.test(segment)) return "实习";
    if (/Quiz|考试|课|课程|lecture/i.test(segment)) return "课程";
    if (/DDL|deadline|截止|提交/i.test(segment)) return "DDL";
    if (/简历|投递|求职/i.test(segment)) return "求职";
    if (/出去玩|出游|逛街|吃饭|喝咖啡/.test(segment)) return "生活";
    return "会议";
  }

  function extractTitle(segment, tag, action, people, location) {
    var title = stripBotMentions(segment)
      .replace(/(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})/g, "")
      .replace(/\d{1,2}\s*月\s*\d{1,2}\s*[日号]?/g, "")
      .replace(/后天|明天|明晚|今天|今晚|上午|早上|中午|下午|晚上|下周|这周|本周|星期[一二三四五六日天]|礼拜[一二三四五六日天]|周[一二三四五六日天]/g, "")
      .replace(/\d{1,2}[:：.．]\d{2}(?:\s*(?:-|~|到|至)\s*\d{1,2}[:：.．]\d{2})?/g, "")
      .replace(/\d{1,2}\s*点\s*(?:半|\d{1,2}\s*分?)?(?:\s*(?:-|~|到|至)\s*\d{1,2}\s*点\s*(?:半|\d{1,2}\s*分?)?)?/g, "")
      .replace(/改到|改在|改成|延期到|推迟到|挪到|换到|调整到|延到|取消了|取消|不用参加|不用去了|不去了|请|麻烦|记得|提醒我|帮我|需要|我要|我想|我准备|我打算/g, "")
      .replace(/有关|关于/g, "")
      .replace(/在(?=(开|聊|沟通|会议))/g, "")
      .replace(/开(?=(视频会议|会议))/g, "")
      .replace(/(?:用|使用)\s*(Zoom|zoom|腾讯会议|飞书会议|Teams|Google Meet)/g, "$1")
      .replace(/地点[:：][^，。；;]+|地址[:：][^，。；;]+|人物[:：][^，。；;]+|参会人[:：][^，。；;]+/g, "")
      .replace(/[，,。；;：:]/g, " ");

    title = clean(title);
    var activity = activityTitle(title, tag, location);
    if (people && activity) return clean(people + " " + activity);
    if (title.length > 24) title = title.slice(0, 24);
    if (title.length >= 3) return title;
    if (action === "cancel") return tag + "取消";
    if (action === "reschedule") return tag + "改期";
    return tag + "安排";
  }

  function activityTitle(title, tag, location) {
    var hasOnlineMeeting = /Zoom|腾讯会议|飞书会议|视频会议|Teams|Google Meet|线上/i.test(location || title);
    if (/出去玩|出游|逛街|吃饭|喝咖啡/.test(title)) {
      return clean((title.match(/(出去玩|出游|逛街|吃饭|喝咖啡)/) || [])[1] || "见面");
    }
    if (/面试|interview/i.test(title) || tag === "面试") return "面试";
    if (/RA|research|助研/i.test(title) || tag === "RA沟通") {
      return hasOnlineMeeting ? "RA视频会议" : "RA沟通";
    }
    if (/沟通|聊/.test(title)) return tag === "会议" ? "沟通" : tag;
    if (/会议|开会/.test(title) || hasOnlineMeeting) return hasOnlineMeeting ? "Zoom会议" : "会议";
    return "";
  }

  function allEvents(state) {
    return ((state && state.events) || []).filter(function (item) {
      return item.type === "event";
    });
  }

  function scoreMatch(segment, event) {
    var score = 0;
    var haystack = segment.toLowerCase();
    var title = clean(event.title).toLowerCase();
    if (title && haystack.indexOf(title) >= 0) score += 8;
    clean(event.title)
      .split(/\s+|·|-|_/)
      .filter(function (word) {
        return word.length >= 2;
      })
      .forEach(function (word) {
        if (haystack.indexOf(word.toLowerCase()) >= 0) score += 2;
      });

    if (event.tag && haystack.indexOf(String(event.tag).toLowerCase()) >= 0) score += 3;
    if (event.people && haystack.indexOf(String(event.people).toLowerCase()) >= 0) score += 2;
    if (event.location && haystack.indexOf(String(event.location).toLowerCase()) >= 0) score += 1;
    return score;
  }

  function findMatch(segment, state) {
    var ranked = allEvents(state)
      .map(function (event) {
        return { event: event, score: scoreMatch(segment, event) };
      })
      .sort(function (a, b) {
        return b.score - a.score;
      });

    return ranked.length && ranked[0].score >= 2 ? ranked[0].event : null;
  }

  function eventFromSegment(segment, dateText, clock, action) {
    var tag = inferTag(segment);
    var location = extractLocation(segment);
    var people = extractPeople(segment);
    var notes = stripBotMentions(segment);
    return {
      type: "event",
      title: extractTitle(segment, tag, action, people, location),
      start: withDateAndTime(dateText, clock.startMinutes),
      end: withDateAndTime(dateText, clock.endMinutes),
      location: location,
      people: people,
      tag: tag,
      notes: notes,
      source: "candidate",
      createdBy: "assistant"
    };
  }

  function summaryFor(action, event, match) {
    if (action === "cancel") {
      return match
        ? "候选取消：" + timeText(match.start) + " " + match.title
        : "候选取消：需要手动匹配原事件";
    }

    if (action === "reschedule") {
      return match
        ? "候选改期：" + match.title + " -> " + isoDate(event.start) + " " + timeText(event.start)
        : "候选改期：需要手动匹配原事件";
    }

    return "候选新增：" + isoDate(event.start) + " " + timeText(event.start) + " " + event.title;
  }

  function extract(text, options) {
    var state = (options && options.state) || {};
    var baseDate = (options && options.date) || state.selectedDate || new Date().toISOString().slice(0, 10);

    return splitSegments(text)
      .map(function (segment) {
        var action = actionFor(segment);
        var clock = parseClock(segment);
        var match = action === "add" ? null : findMatch(segment, state);

        if (action === "cancel") {
          if (!match) return null;
          return {
            action: "cancel",
            sourceText: segment,
            matchId: match.id,
            matchTitle: match.title,
            summary: summaryFor(action, null, match)
          };
        }

        if (!clock) return null;

        var dateText = dateFor(segment, baseDate);
        var event = eventFromSegment(segment, dateText, clock, action);

        if (action === "reschedule") {
          if (!match) return null;
          event = Object.assign({}, match, event, {
            id: match.id,
            title: match.title,
            notes: event.notes || match.notes || "",
            source: "candidate",
            createdBy: match.createdBy || "user"
          });
        }

        return {
          action: action,
          sourceText: segment,
          event: event,
          matchId: match && match.id,
          matchTitle: match && match.title,
          summary: summaryFor(action, event, match)
        };
      })
      .filter(Boolean);
  }

  return {
    extract: extract,
    parseClock: parseClock
  };
});
