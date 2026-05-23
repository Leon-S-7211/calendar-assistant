(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
    return;
  }

  root.CalendarGmail = factory();
})(typeof window !== "undefined" ? window : globalThis, function () {
  "use strict";

  var DEFAULT_QUERY = [
    "newer_than:30d",
    "(RA OR \"research assistant\" OR 实习 OR internship OR intern OR 面试 OR interview OR HR OR 教授 OR 老师)"
  ].join(" ");

  var SIGNALS = [
    /RA/i,
    /research assistant/i,
    /internship/i,
    /\bintern\b/i,
    /interview/i,
    /\bHR\b/i,
    /professor/i,
    /offer/i,
    /invitation/i,
    /实习/,
    /面试/,
    /教授/,
    /老师/,
    /导师/,
    /机会/,
    /回复/,
    /邀请/,
    /沟通/
  ];

  function headerValue(message, name) {
    var headers = (((message || {}).payload || {}).headers || []);
    var lower = String(name || "").toLowerCase();
    var found = headers.find(function (header) {
      return String(header.name || "").toLowerCase() === lower;
    });
    return found ? String(found.value || "").trim() : "";
  }

  function cleanSender(from) {
    return String(from || "")
      .replace(/<[^>]+>/g, "")
      .trim()
      .replace(/^"|"$/g, "");
  }

  function receivedAt(message) {
    var internalDate = Number(message && message.internalDate);
    if (Number.isFinite(internalDate) && internalDate > 0) return new Date(internalDate).toISOString();

    var dateHeader = headerValue(message, "Date");
    var parsed = Date.parse(dateHeader);
    if (Number.isFinite(parsed)) return new Date(parsed).toISOString();

    return new Date().toISOString();
  }

  function isOpportunityText(text) {
    return SIGNALS.some(function (pattern) {
      return pattern.test(text);
    });
  }

  function buildOpportunity(message) {
    if (!message || !message.id) return null;

    var subject = headerValue(message, "Subject") || "Gmail 机会回复";
    var from = cleanSender(headerValue(message, "From"));
    var snippet = String(message.snippet || "").trim();
    var haystack = [subject, from, snippet].join("\n");

    if (!isOpportunityText(haystack)) return null;

    return {
      id: "opp-gmail-" + message.id,
      gmailMessageId: message.id,
      gmailThreadId: message.threadId || "",
      title: "恭喜！！" + subject,
      source: from ? "Gmail · " + from : "Gmail",
      receivedAt: receivedAt(message),
      status: "unread",
      snippet: snippet,
      createdAt: new Date().toISOString()
    };
  }

  function buildOpportunities(messages) {
    return (Array.isArray(messages) ? messages : []).map(buildOpportunity).filter(Boolean);
  }

  return {
    DEFAULT_QUERY: DEFAULT_QUERY,
    headerValue: headerValue,
    cleanSender: cleanSender,
    isOpportunityText: isOpportunityText,
    buildOpportunity: buildOpportunity,
    buildOpportunities: buildOpportunities
  };
});
