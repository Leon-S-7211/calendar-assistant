(async function () {
  "use strict";

  var STORAGE_KEY = "codex-calendar-assistant:v1";
  var SETTINGS_KEY = "codex-calendar-assistant:settings:v1";
  var DEFAULT_AI_MODEL = "deepseek/deepseek-v4-flash";
  var DEFAULT_GMAIL_QUERY =
    'newer_than:30d (RA OR "research assistant" OR 实习 OR internship OR intern OR 面试 OR interview OR HR OR 教授 OR 老师)';
  var TIMELINE_START = 6 * 60;
  var TIMELINE_END = 24 * 60;
  var TIMELINE_SPAN = TIMELINE_END - TIMELINE_START;
  var rules = window.CalendarRules;
  var obsidian = window.CalendarObsidian;
  var candidateRules = window.CalendarCandidates;
  var VIEW_DEFS = [
    {
      id: "month",
      title: "月度节奏",
      label: "查看月度节奏",
      icon: "icon-month",
      kicker: function () {
        return monthTitle(state.selectedDate);
      }
    },
    {
      id: "today",
      title: "今日时间轴",
      label: "查看今日时间轴",
      icon: "icon-today",
      kicker: function () {
        return formatDateTitle(state.selectedDate);
      }
    },
    {
      id: "plan",
      title: "规划 / 复盘",
      label: "查看规划复盘",
      icon: "icon-plan",
      kicker: function () {
        return activePlanTab === "review" ? "21:00 后默认" : "今天还没绑定时间的事";
      }
    },
    {
      id: "candidates",
      title: "候选确认",
      label: "查看候选确认",
      icon: "icon-candidates",
      kicker: function () {
        var count = candidateItems().length;
        return count ? count + " 条待确认" : "粘贴上下文后识别";
      }
    },
    {
      id: "data",
      title: "数据 / 设置",
      label: "查看数据设置",
      icon: "icon-data",
      kicker: function () {
        return storageMeta.mode === "electron-json" ? "桌面本地 JSON" : "浏览器预览数据";
      }
    }
  ];
  var state = ensureState(await loadState());
  var storageMeta = await loadStorageMeta();
  var settings = await loadSettings();
  var activeView = "today";
  var activePlanTab = rules.defaultPlanTab(new Date());
  var editing = null;
  var editingDraft = null;
  var editingCandidateId = null;
  var editingDeleteOnly = false;
  var deleteArmed = false;
  var resetArmed = false;
  var candidateConfirmArmed = null;
  var viewButtons = {};
  var swipeState = null;
  var suppressViewClick = false;
  var suppressTaskClick = false;
  var timelineDrag = null;
  var taskDrag = null;
  var launcherDrag = null;
  var launcherHoverTimer = null;

  var els = {
    launcher: document.getElementById("launcher"),
    launcherTime: document.getElementById("launcherTime"),
    launcherNext: document.getElementById("launcherNext"),
    launcherAlert: document.getElementById("launcherAlert"),
    shell: document.getElementById("calendar-panel"),
    panelKicker: document.getElementById("panelKicker"),
    panelTitle: document.getElementById("panelTitle"),
    viewNav: document.getElementById("viewNav"),
    quickAddButton: document.getElementById("quickAddButton"),
    closePanelButton: document.getElementById("closePanelButton"),
    todayView: document.getElementById("todayView"),
    monthView: document.getElementById("monthView"),
    planView: document.getElementById("planView"),
    timeAxis: document.getElementById("timeAxis"),
    timelineCanvas: document.getElementById("timelineCanvas"),
    opportunityStrip: document.getElementById("opportunityStrip"),
    monthGrid: document.getElementById("monthGrid"),
    monthSide: document.getElementById("monthSide"),
    candidateInput: document.getElementById("candidateInput"),
    candidateSource: document.getElementById("candidateSource"),
    extractCandidatesButton: document.getElementById("extractCandidatesButton"),
    confirmSafeCandidatesButton: document.getElementById("confirmSafeCandidatesButton"),
    clearCandidatesButton: document.getElementById("clearCandidatesButton"),
    candidateList: document.getElementById("candidateList"),
    planTabButton: document.getElementById("planTabButton"),
    reviewTabButton: document.getElementById("reviewTabButton"),
    planPane: document.getElementById("planPane"),
    reviewPane: document.getElementById("reviewPane"),
    storageMode: document.getElementById("storageMode"),
    storagePath: document.getElementById("storagePath"),
    dataStats: document.getElementById("dataStats"),
    exportDataButton: document.getElementById("exportDataButton"),
    resetDataButton: document.getElementById("resetDataButton"),
    quitAppButton: document.getElementById("quitAppButton"),
    notificationStatus: document.getElementById("notificationStatus"),
    doNotDisturbToggle: document.getElementById("doNotDisturbToggle"),
    systemStatus: document.getElementById("systemStatus"),
    launchAtLoginRow: document.getElementById("launchAtLoginRow"),
    launchAtLoginToggle: document.getElementById("launchAtLoginToggle"),
    obsidianStatus: document.getElementById("obsidianStatus"),
    obsidianPath: document.getElementById("obsidianPath"),
    obsidianDailyDir: document.getElementById("obsidianDailyDir"),
    chooseObsidianButton: document.getElementById("chooseObsidianButton"),
    syncCurrentButton: document.getElementById("syncCurrentButton"),
    openObsidianDayButton: document.getElementById("openObsidianDayButton"),
    aiStatus: document.getElementById("aiStatus"),
    openRouterKey: document.getElementById("openRouterKey"),
    openRouterModel: document.getElementById("openRouterModel"),
    saveAiSettingsButton: document.getElementById("saveAiSettingsButton"),
    gmailStatus: document.getElementById("gmailStatus"),
    gmailClientId: document.getElementById("gmailClientId"),
    gmailClientSecret: document.getElementById("gmailClientSecret"),
    gmailQuery: document.getElementById("gmailQuery"),
    gmailLastSync: document.getElementById("gmailLastSync"),
    saveGmailSettingsButton: document.getElementById("saveGmailSettingsButton"),
    authorizeGmailButton: document.getElementById("authorizeGmailButton"),
    syncGmailButton: document.getElementById("syncGmailButton"),
    disconnectGmailButton: document.getElementById("disconnectGmailButton"),
    focusInput: document.getElementById("focusInput"),
    taskInput: document.getElementById("taskInput"),
    addTaskButton: document.getElementById("addTaskButton"),
    commonTaskTitle: document.getElementById("commonTaskTitle"),
    commonTaskTag: document.getElementById("commonTaskTag"),
    commonTaskMinutes: document.getElementById("commonTaskMinutes"),
    addCommonTaskButton: document.getElementById("addCommonTaskButton"),
    commonTaskList: document.getElementById("commonTaskList"),
    taskList: document.getElementById("taskList"),
    doneReview: document.getElementById("doneReview"),
    stuckReview: document.getElementById("stuckReview"),
    tomorrowReview: document.getElementById("tomorrowReview"),
    syncButton: document.getElementById("syncButton"),
    dialog: document.getElementById("editorDialog"),
    editorForm: document.getElementById("editorForm"),
    closeEditorButton: document.getElementById("closeEditorButton"),
    cancelEditorButton: document.getElementById("cancelEditorButton"),
    editorKicker: document.getElementById("editorKicker"),
    editorTitle: document.getElementById("editorTitle"),
    itemTitle: document.getElementById("itemTitle"),
    itemType: document.getElementById("itemType"),
    itemDate: document.getElementById("itemDate"),
    itemStart: document.getElementById("itemStart"),
    itemEnd: document.getElementById("itemEnd"),
    itemLocation: document.getElementById("itemLocation"),
    itemPeople: document.getElementById("itemPeople"),
    itemTag: document.getElementById("itemTag"),
    itemLock: document.getElementById("itemLock"),
    itemNotes: document.getElementById("itemNotes"),
    conflictPanel: document.getElementById("conflictPanel"),
    forceRow: document.getElementById("forceRow"),
    forceConflict: document.getElementById("forceConflict"),
    saveItemButton: document.getElementById("saveItemButton"),
    deleteItemButton: document.getElementById("deleteItemButton"),
    toast: document.getElementById("toast")
  };

  async function loadState() {
    try {
      if (window.codexCalendarStore) {
        var electronState = await window.codexCalendarStore.load();
        if (electronState) return electronState;

        var fallbackState = loadBrowserState();
        window.codexCalendarStore.save(fallbackState).catch(function (error) {
          console.warn("初始化本地 JSON 数据失败。", error);
        });
        return fallbackState;
      }

      return loadBrowserState();
    } catch (error) {
      console.warn("读取本地数据失败，使用种子数据。", error);
      return cloneSeed();
    }
  }

  function loadBrowserState() {
    try {
      var stored = localStorage.getItem(STORAGE_KEY);
      if (stored) return JSON.parse(stored);
    } catch (error) {
      console.warn("读取本地数据失败，使用种子数据。", error);
    }
    return cloneSeed();
  }

  function saveState() {
    if (window.codexCalendarStore) {
      window.codexCalendarStore.save(state).catch(function (error) {
        console.warn("保存本地 JSON 数据失败。", error);
        showToast("保存到本地 JSON 失败，请稍后重试。");
      });
      return;
    }

    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function candidateIdentity(candidate) {
    var item = candidate && candidate.event ? candidate.event : {};
    return [
      candidate && candidate.id ? candidate.id : "",
      candidate && candidate.larkMessageId ? candidate.larkMessageId : "",
      candidate && candidate.externalSource ? candidate.externalSource : "",
      candidate && candidate.action ? candidate.action : "",
      item.title || "",
      item.start || "",
      item.end || "",
      candidate && candidate.sourceText ? candidate.sourceText : ""
    ].join("|");
  }

  function externalCandidateDelta(nextState) {
    var current = new Set(candidateItems().map(candidateIdentity));
    return (nextState.candidates || []).filter(function (candidate) {
      return !current.has(candidateIdentity(candidate));
    }).length;
  }

  function handleExternalStoreChange(payload) {
    if (!payload || !payload.state) return;
    var nextState = ensureState(payload.state);
    var addedCandidates = externalCandidateDelta(nextState);
    state = nextState;

    if (addedCandidates) {
      activeView = "candidates";
      setShellOpen(true);
      candidateConfirmArmed = null;
    }

    render();
    if (addedCandidates) {
      showToast("飞书机器人识别到 " + addedCandidates + " 条候选，请确认后写入时间轴。");
    }
  }

  function cloneSeed() {
    return JSON.parse(JSON.stringify(window.CalendarSeed));
  }

  function ensureState(input) {
    var next = input || cloneSeed();
    next.events = Array.isArray(next.events) ? next.events : [];
    next.timeBlocks = Array.isArray(next.timeBlocks) ? next.timeBlocks : [];
    next.tasks = Array.isArray(next.tasks) ? next.tasks : [];
    next.commonTasks = Array.isArray(next.commonTasks) ? next.commonTasks : [];
    next.candidates = Array.isArray(next.candidates) ? next.candidates : [];
    next.opportunities = Array.isArray(next.opportunities) ? next.opportunities : [];
    next.opportunities = next.opportunities.filter(function (item) {
      return !isDemoOpportunity(item);
    });
    next.review = next.review || { done: "", stuck: "", tomorrow: "" };
    next.selectedDate = next.selectedDate || toDateText(new Date());
    return next;
  }

  async function loadStorageMeta() {
    if (window.codexCalendarStore) {
      try {
        return await window.codexCalendarStore.meta();
      } catch (error) {
        console.warn("读取存储信息失败。", error);
      }
    }

    return {
      mode: "browser-localStorage",
      path: STORAGE_KEY
    };
  }

  async function loadSettings() {
    try {
      if (window.codexCalendarObsidian) {
        return normalizeSettings(await window.codexCalendarObsidian.loadSettings());
      }

      var stored = localStorage.getItem(SETTINGS_KEY);
      if (stored) return normalizeSettings(JSON.parse(stored));
    } catch (error) {
      console.warn("读取设置失败，使用默认设置。", error);
    }

    return normalizeSettings();
  }

  async function saveSettings() {
    settings = normalizeSettings(settings);

    if (window.codexCalendarObsidian) {
      settings = normalizeSettings(await window.codexCalendarObsidian.saveSettings(settings));
      return settings;
    }

    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    return settings;
  }

  function normalizeSettings(input) {
    var obsidianSettings = (input && input.obsidian) || {};
    var aiSettings = (input && input.ai) || {};
    var notificationSettings = (input && input.notifications) || {};
    var systemSettings = (input && input.system) || {};
    var gmailSettings = (input && input.gmail) || {};
    var gmailStats = gmailSettings.lastSyncStats || {};
    var hasDailyDir = Object.prototype.hasOwnProperty.call(obsidianSettings, "dailyNotesDir");

    return {
      obsidian: {
        vaultPath: String(obsidianSettings.vaultPath || "").trim(),
        dailyNotesDir: hasDailyDir ? String(obsidianSettings.dailyNotesDir || "").trim() : "Daily Notes"
      },
      ai: {
        provider: "openrouter",
        openRouterApiKey: String(aiSettings.openRouterApiKey || "").trim(),
        model: String(aiSettings.model || DEFAULT_AI_MODEL).trim() || DEFAULT_AI_MODEL
      },
      notifications: {
        doNotDisturb: Boolean(notificationSettings.doNotDisturb)
      },
      system: {
        launchAtLogin: Boolean(systemSettings.launchAtLogin)
      },
      gmail: {
        clientId: String(gmailSettings.clientId || "").trim(),
        clientSecret: String(gmailSettings.clientSecret || "").trim(),
        refreshToken: String(gmailSettings.refreshToken || "").trim(),
        query: String(gmailSettings.query || DEFAULT_GMAIL_QUERY).trim() || DEFAULT_GMAIL_QUERY,
        lastSyncAt: String(gmailSettings.lastSyncAt || "").trim(),
        lastSyncStats: {
          scanned: Number(gmailStats.scanned) || 0,
          matched: Number(gmailStats.matched) || 0,
          added: Number(gmailStats.added) || 0,
          updated: Number(gmailStats.updated) || 0,
          lastError: String(gmailStats.lastError || "").trim()
        }
      }
    };
  }

  function timelineItems() {
    return state.events.concat(state.timeBlocks).sort(function (a, b) {
      return new Date(a.start) - new Date(b.start);
    });
  }

  function selectedItems() {
    return timelineItems().filter(function (item) {
      return rules.isoDate(item.start) === state.selectedDate;
    });
  }

  function isStartedTimelineItem(item) {
    if (!item || !item.start) return false;
    var start = new Date(item.start).getTime();
    return Number.isFinite(start) && start <= Date.now();
  }

  function canDragTimelineItem(item) {
    return !isStartedTimelineItem(item);
  }

  function timelineStartMinutes(item) {
    return rules.toMinutes(item.start);
  }

  function timelineDurationMinutes(item) {
    var startTime = new Date(item.start).getTime();
    var endTime = new Date(item.end).getTime();
    if (Number.isFinite(startTime) && Number.isFinite(endTime) && endTime > startTime) {
      return Math.max(15, Math.round((endTime - startTime) / 60000));
    }

    var start = rules.toMinutes(item.start);
    var end = rules.toMinutes(item.end);
    if (end <= start) end += 24 * 60;
    return Math.max(15, end - start);
  }

  function earliestDragStartMinutes() {
    var now = new Date();
    if (!isLocalDate(now, state.selectedDate)) return TIMELINE_START;
    return clampMinutes(ceilSnapMinutes(now.getHours() * 60 + now.getMinutes()), TIMELINE_START, TIMELINE_END);
  }

  function candidateItems() {
    state.candidates = state.candidates || [];
    return state.candidates;
  }

  function setView(view) {
    activeView = view;
    document.querySelectorAll("[data-view]").forEach(function (viewNode) {
      viewNode.classList.toggle("active", viewNode.dataset.view === view);
    });
    Object.keys(viewButtons).forEach(function (key) {
      viewButtons[key].classList.toggle("active", key === view);
    });

    var viewDef = VIEW_DEFS.find(function (entry) {
      return entry.id === view;
    });
    els.panelTitle.textContent = viewDef.title;
    els.panelKicker.textContent = viewDef.kicker();
  }

  function setShellOpen(open) {
    els.shell.classList.toggle("is-open", open);
    document.body.classList.toggle("panel-open", open);
    els.launcher.setAttribute("aria-expanded", String(open));

    if (window.codexCalendarWindow) {
      window.codexCalendarWindow.setExpanded(open).catch(function (error) {
        console.warn("调整桌面窗口尺寸失败。", error);
      });
    }
  }

  function setViewFromSwipe(direction) {
    var index = VIEW_DEFS.findIndex(function (viewDef) {
      return viewDef.id === activeView;
    });
    if (index < 0) index = VIEW_DEFS.findIndex(function (viewDef) {
      return viewDef.id === "today";
    });

    var nextIndex = direction === "left" ? index - 1 : index + 1;
    if (nextIndex < 0 || nextIndex >= VIEW_DEFS.length) {
      showToast(direction === "left" ? "已经在最左侧视图。" : "已经在最右侧视图。");
      return;
    }

    setView(VIEW_DEFS[nextIndex].id);
  }

  function renderViewNav() {
    els.viewNav.innerHTML = "";
    viewButtons = {};
    VIEW_DEFS.forEach(function (viewDef) {
      var button = document.createElement("button");
      button.className = "icon-button " + viewDef.icon;
      button.type = "button";
      button.setAttribute("aria-label", viewDef.label);
      button.title = viewDef.label;
      button.addEventListener("click", function () {
        if (suppressViewClick) {
          suppressViewClick = false;
          return;
        }
        setView(viewDef.id);
      });
      els.viewNav.appendChild(button);
      viewButtons[viewDef.id] = button;
    });
  }

  function render() {
    renderLauncher();
    renderTimeline();
    renderOpportunity();
    renderMonth();
    renderCandidates();
    renderPlan();
    renderDataView();
    setPlanTab(activePlanTab);
    setView(activeView);
  }

  function renderLauncher() {
    var now = new Date();
    els.launcherTime.textContent = pad(now.getHours()) + ":" + pad(now.getMinutes());

    var next = selectedItems().find(function (item) {
      return new Date(item.start) > now && item.type === "event";
    });
    els.launcherNext.textContent = next
      ? rules.timeText(next.start) + " " + next.title + (next.location ? " · " + next.location : "")
      : "今天没有更多事件";

    var hasUnread = activeOpportunityItems().length > 0;
    var canInterrupt = hasUnread && !settings.notifications.doNotDisturb;
    els.launcherAlert.classList.toggle("active", canInterrupt);
    els.launcher.classList.toggle("has-alert", canInterrupt);
  }

  function renderTimeline() {
    els.timeAxis.innerHTML = "";
    els.timelineCanvas.innerHTML = "";

    for (var hour = TIMELINE_START / 60; hour <= TIMELINE_END / 60; hour += 2) {
      var tick = document.createElement("span");
      tick.style.top = minuteToTop(hour * 60) + "%";
      tick.textContent = pad(hour) + ":00";
      els.timeAxis.appendChild(tick);

      var mark = document.createElement("div");
      mark.className = "time-mark";
      mark.style.top = minuteToTop(hour * 60) + "%";
      els.timelineCanvas.appendChild(mark);
    }

    selectedItems().forEach(function (item) {
      var card = document.createElement("button");
      card.type = "button";
      card.className = "timeline-item " + item.type + " " + tagTone(item.tag);
      card.style.top = minuteToTop(timelineStartMinutes(item)) + "%";
      card.style.height = Math.max(48, minuteToHeight(timelineDurationMinutes(item))) + "px";
      var started = isStartedTimelineItem(item);
      var canDrag = canDragTimelineItem(item);
      if (started) card.classList.add("expired");
      if (canDrag) card.classList.add("draggable");
      card.title = started ? "时间已经开始，不能再拖动，只能双击后删除" : "双击编辑；拖动调整时间";
      card.innerHTML =
        '<span class="item-symbol"></span><span class="item-main"><strong></strong><em></em></span><time></time>';
      card.querySelector("strong").textContent = item.title;
      card.querySelector("em").textContent = buildMeta(item);
      card.querySelector("time").textContent = rules.timeText(item.start);
      card.addEventListener("dblclick", function () {
        openEditor(item);
      });
      if (canDrag) bindTimelineItemDrag(card, item);
      els.timelineCanvas.appendChild(card);
    });

    var now = new Date();
    if (rules.isoDate(now.toISOString()) === state.selectedDate || isLocalDate(now, state.selectedDate)) {
      var nowLine = document.createElement("div");
      nowLine.className = "now-line";
      nowLine.style.top = minuteToTop(now.getHours() * 60 + now.getMinutes()) + "%";
      els.timelineCanvas.appendChild(nowLine);
    }
  }

  function renderOpportunity() {
    var unread = activeOpportunityItems();
    els.todayView.classList.toggle("has-opportunity", Boolean(unread.length));
    els.opportunityStrip.classList.toggle("empty", !unread.length);

    if (!unread.length) {
      els.opportunityStrip.innerHTML = "";
      return;
    }

    els.opportunityStrip.innerHTML = unread
      .map(function (item) {
        return (
          '<article class="opportunity ' +
          (item.status === "read" ? "read" : "unread") +
          '" data-id="' +
          item.id +
          '"><span class="op-icon"></span><span class="op-copy"><strong>' +
          escapeHtml(item.title) +
          "</strong><em>" +
          escapeHtml(item.source) +
          " · 只占注意力，不占时间轴</em></span><span class=\"op-actions\"><button type=\"button\" data-action=\"task\">建任务</button><button type=\"button\" data-action=\"block\">安排 30 分钟</button><button type=\"button\" data-action=\"done\">收起</button></span></article>"
        );
      })
      .join("");

    bindOpportunityActions();
  }

  function activeOpportunityItems() {
    return state.opportunities.filter(function (item) {
      return item.status === "unread" && !isDemoOpportunity(item);
    });
  }

  function isDemoOpportunity(item) {
    return Boolean(item && item.id === "opp-hr" && String(item.title || "").indexOf("某公司产品实习") >= 0);
  }

  function bindOpportunityActions() {
    els.opportunityStrip.querySelectorAll("button[data-action]").forEach(function (actionButton) {
      actionButton.addEventListener("pointerdown", function (event) {
        event.stopPropagation();
      });
      actionButton.addEventListener("click", function (event) {
        event.preventDefault();
        event.stopPropagation();

        var card = actionButton.closest(".opportunity");
        var item = card ? findOpportunity(card.dataset.id) : null;
        if (!item) return;

        if (actionButton.dataset.action === "task") createTaskFromOpportunity(item);
        if (actionButton.dataset.action === "block") scheduleOpportunityBlock(item);
        if (actionButton.dataset.action === "done") dismissOpportunity(item);
      });
    });
  }

  function bindTimelineItemDrag(card, item) {
    card.title = "双击编辑；拖动调整时间";
    card.addEventListener("pointerdown", function (event) {
      if (event.button !== 0 || els.dialog.open) return;
      event.preventDefault();
      event.stopPropagation();

      var startMinutes = timelineStartMinutes(item);
      var duration = timelineDurationMinutes(item);
      var minStart = earliestDragStartMinutes();
      var maxStart = TIMELINE_END - duration;
      if (minStart > maxStart) {
        showToast("今天剩余时间放不下这个事项，只能删除或改到明天。");
        return;
      }

      timelineDrag = {
        id: item.id,
        pointerId: event.pointerId,
        card: card,
        startY: event.clientY,
        startMinutes: startMinutes,
        duration: duration,
        minStart: minStart,
        maxStart: maxStart,
        moved: false,
        draft: null
      };
      try {
        card.setPointerCapture(event.pointerId);
      } catch (error) {
        console.warn("时间轴拖动捕获指针失败，继续使用普通拖动。", error);
      }
      card.classList.add("drag-ready");
    });

    card.addEventListener("pointermove", function (event) {
      if (!timelineDrag || timelineDrag.pointerId !== event.pointerId || timelineDrag.id !== item.id) return;

      var dy = event.clientY - timelineDrag.startY;
      if (Math.abs(dy) > 4) {
        timelineDrag.moved = true;
        card.classList.add("dragging");
      }

      if (!timelineDrag.moved) return;

      var minutesDelta = snapMinutes((dy / els.timelineCanvas.clientHeight) * TIMELINE_SPAN);
      var nextStart = clampMinutes(timelineDrag.startMinutes + minutesDelta, timelineDrag.minStart, timelineDrag.maxStart);
      var nextEnd = nextStart + timelineDrag.duration;
      timelineDrag.draft = Object.assign({}, item, {
        start: rules.withDateAndTime(state.selectedDate, minutesToTimeValue(nextStart)),
        end: rules.withDateAndTime(state.selectedDate, minutesToTimeValue(nextEnd))
      });

      card.style.top = minuteToTop(nextStart) + "%";
      card.querySelector("time").textContent = minutesToTimeValue(nextStart);
      event.preventDefault();
    });

    card.addEventListener("pointerup", function (event) {
      if (!timelineDrag || timelineDrag.pointerId !== event.pointerId || timelineDrag.id !== item.id) return;
      finishTimelineDrag(event);
    });

    card.addEventListener("pointercancel", function (event) {
      if (!timelineDrag || timelineDrag.pointerId !== event.pointerId || timelineDrag.id !== item.id) return;
      timelineDrag = null;
      render();
    });
  }

  function finishTimelineDrag(event) {
    var drag = timelineDrag;
    timelineDrag = null;
    drag.card.classList.remove("drag-ready", "dragging");
    try {
      drag.card.releasePointerCapture(event.pointerId);
    } catch (error) {
      console.warn("时间轴拖动释放指针失败。", error);
    }

    if (!drag.moved || !drag.draft) return;

    var original = findTimelineItem(drag.id);
    if (!original) {
      render();
      showToast("这个事项已经不在时间轴上。");
      return;
    }

    if (isStartedTimelineItem(original)) {
      render();
      showToast("这个事项已经开始，不能再拖动，只能删除。");
      return;
    }

    var result = rules.detectConflicts(timelineItems(), drag.draft, { ignoreId: drag.id });
    if (result.level !== "none") {
      render();
      openEditor(drag.draft);
      showToast("拖动后发现冲突，需要你确认后才会保存。");
      return;
    }

    original.start = drag.draft.start;
    original.end = drag.draft.end;
    saveState();
    showToast("已移动到 " + rules.timeText(original.start) + "-" + rules.timeText(original.end) + "。");
    render();
  }

  function renderMonth() {
    var date = parseDate(state.selectedDate);
    var year = date.getFullYear();
    var month = date.getMonth();
    var first = new Date(year, month, 1);
    var startOffset = (first.getDay() + 6) % 7;
    var cursor = new Date(year, month, 1 - startOffset);
    var html = "";

    for (var index = 0; index < 42; index += 1) {
      var dateText = toDateText(cursor);
      var count = timelineItems().filter(function (item) {
        return rules.isoDate(item.start) === dateText;
      }).length;
      var muted = cursor.getMonth() !== month ? " muted" : "";
      var selected = dateText === state.selectedDate ? " selected" : "";
      var bars = buildDensityBars(count);
      html +=
        '<button class="month-day' +
        muted +
        selected +
        '" type="button" data-date="' +
        dateText +
        '"><span class="day-head">' +
        cursor.getDate() +
        (dateText === toDateText(new Date()) ? "<i>今</i>" : "") +
        '</span><span class="density">' +
        bars +
        '</span><strong>' +
        rules.densityCopy(count) +
        "</strong></button>";
      cursor.setDate(cursor.getDate() + 1);
    }

    els.monthGrid.innerHTML = html;
    els.monthGrid.querySelectorAll(".month-day").forEach(function (button) {
      button.addEventListener("click", function () {
        state.selectedDate = button.dataset.date;
        saveState();
        render();
      });
    });

    var items = selectedItems();
    els.monthSide.innerHTML =
      '<div class="month-side-head"><strong>' +
      formatDateTitle(state.selectedDate) +
      "</strong><span>" +
      items.length +
      " 个事件 / 时间块</span></div>" +
      '<div class="mini-list">' +
      (items.length
        ? items
            .map(function (item) {
              return (
                "<button type=\"button\" data-id=\"" +
                item.id +
                '"><time>' +
                rules.timeText(item.start) +
                "</time><span>" +
                escapeHtml(item.title) +
                "</span></button>"
              );
            })
            .join("")
        : '<p class="empty-copy">这天没有时间轴内容，但仍然可以写规划和复盘。</p>') +
      '</div><div class="side-meter"><span>当日文案</span><strong>' +
      rules.densityCopy(items.length) +
      "</strong></div>";

    els.monthSide.querySelectorAll("button[data-id]").forEach(function (button) {
      button.addEventListener("click", function () {
        var item = timelineItems().find(function (entry) {
          return entry.id === button.dataset.id;
        });
        if (item) openEditor(item);
      });
    });
  }

  function renderPlan() {
    els.focusInput.value = state.focus || "";
    els.doneReview.value = state.review.done || "";
    els.stuckReview.value = state.review.stuck || "";
    els.tomorrowReview.value = state.review.tomorrow || "";
    renderCommonTasks();

    els.taskList.innerHTML = state.tasks
      .map(function (task) {
        var status = task.status === "done" ? "done" : task.status === "scheduled" ? "scheduled" : "planned";
        return (
          '<article class="task-row ' +
          status +
          '" data-id="' +
          task.id +
          '"><label><input type="checkbox" ' +
          (task.status === "done" ? "checked" : "") +
          " /><span></span></label><button type=\"button\" class=\"task-main\"><strong>" +
          escapeHtml(task.title) +
          "</strong><em>" +
          escapeHtml(task.tag || "任务") +
          " · " +
          priorityText(task.priority) +
          " · " +
          task.estimatedMinutes +
          " 分钟</em></button><button class=\"schedule-command\" type=\"button\">安排</button></article>"
        );
      })
      .join("");

    els.taskList.querySelectorAll(".task-row").forEach(function (row) {
      var task = state.tasks.find(function (entry) {
        return entry.id === row.dataset.id;
      });
      row.querySelector("input").addEventListener("change", function (event) {
        task.status = event.target.checked ? "done" : "planned";
        saveState();
        render();
      });
      row.querySelector(".schedule-command").addEventListener("click", function () {
        scheduleTask(task);
      });
      row.querySelector(".task-main").addEventListener("click", function (event) {
        if (suppressTaskClick) {
          event.preventDefault();
          return;
        }
        showToast("任务默认留在规划页，只有安排到具体时段后才变成时间块。");
      });
      bindTaskDrag(row, task);
    });
  }

  function renderCommonTasks() {
    if (!state.commonTasks.length) {
      els.commonTaskList.innerHTML =
        '<div class="common-task-empty">还没有常用任务；先填写名称、标签和预计分钟数。</div>';
      return;
    }

    els.commonTaskList.innerHTML = state.commonTasks
      .map(function (task) {
        return (
          '<article class="common-task-row" data-id="' +
          task.id +
          '"><span><strong>' +
          escapeHtml(task.title) +
          "</strong><em>" +
          escapeHtml(task.tag || "任务") +
          " · " +
          (task.estimatedMinutes || 30) +
          ' 分钟</em></span><button class="use-common" type="button">加入今天</button><button class="delete-common" type="button" aria-label="删除常用任务">×</button></article>'
        );
      })
      .join("");

    els.commonTaskList.querySelectorAll(".common-task-row").forEach(function (row) {
      var task = state.commonTasks.find(function (entry) {
        return entry.id === row.dataset.id;
      });
      row.querySelector(".use-common").addEventListener("click", function () {
        addTaskFromTemplate(task);
      });
      row.querySelector(".delete-common").addEventListener("click", function () {
        state.commonTasks = state.commonTasks.filter(function (entry) {
          return entry.id !== row.dataset.id;
        });
        saveState();
        showToast("已删除常用任务。");
        render();
      });
    });
  }

  function bindTaskDrag(row, task) {
    if (!task || task.status === "done" || task.status === "scheduled") return;

    var handle = row.querySelector(".task-main");
    if (!handle) return;

    handle.addEventListener("pointerdown", function (event) {
      if (event.button !== 0 || els.dialog.open) return;

      taskDrag = {
        id: task.id,
        pointerId: event.pointerId,
        row: row,
        startX: event.clientX,
        startY: event.clientY,
        lastX: event.clientX,
        lastY: event.clientY,
        moved: false,
        ghost: null
      };

      document.addEventListener("pointermove", handleTaskDragMove);
      document.addEventListener("pointerup", finishTaskDrag);
      document.addEventListener("pointercancel", cancelTaskDrag);
    });
  }

  function handleTaskDragMove(event) {
    if (!taskDrag || taskDrag.pointerId !== event.pointerId) return;

    taskDrag.lastX = event.clientX;
    taskDrag.lastY = event.clientY;

    var dx = event.clientX - taskDrag.startX;
    var dy = event.clientY - taskDrag.startY;
    if (!taskDrag.moved && Math.hypot(dx, dy) > 6) {
      beginTaskDrag();
    }

    if (!taskDrag.moved) return;

    if (activeView !== "today") setView("today");
    updateTaskDragGhost(event.clientX, event.clientY);
    els.timelineCanvas.classList.toggle("drop-target", Boolean(dropMinutesFromPointer(event, taskDrag.id)));
    event.preventDefault();
  }

  function beginTaskDrag() {
    if (!taskDrag) return;

    var task = findTask(taskDrag.id);
    if (!task) return;

    taskDrag.moved = true;
    taskDrag.row.classList.add("dragging-source");
    taskDrag.ghost = document.createElement("div");
    taskDrag.ghost.className = "task-drag-ghost";
    taskDrag.ghost.innerHTML =
      "<strong>" +
      escapeHtml(task.title) +
      "</strong><span>" +
      taskDurationMinutes(task) +
      " 分钟</span>";
    document.body.appendChild(taskDrag.ghost);
  }

  function updateTaskDragGhost(x, y) {
    if (!taskDrag || !taskDrag.ghost) return;
    taskDrag.ghost.style.transform = "translate(" + (x + 14) + "px, " + (y + 12) + "px)";
  }

  function finishTaskDrag(event) {
    if (!taskDrag || taskDrag.pointerId !== event.pointerId) return;

    var drag = taskDrag;
    cleanupTaskDrag(drag.moved);

    if (!drag.moved) return;

    var task = findTask(drag.id);
    if (!task) {
      showToast("这个任务已经不在规划列表里。");
      return;
    }

    var startMinutes = dropMinutesFromPointer(event, task.id);
    if (startMinutes === null) {
      showToast("把任务拖到今日时间轴区域，就会按松手位置安排成时间块。");
      return;
    }

    var block = taskBlockFromDrop(task, startMinutes);
    var result = rules.detectConflicts(timelineItems(), block);
    if (result.level !== "none") {
      openEditor(block);
      showToast("任务拖入时间轴时发现冲突，需要你确认后才会写入。");
      return;
    }

    commitTaskBlock(task, block);
    activeView = "today";
    saveState();
    showToast("任务已按拖放位置安排为时间块，任务仍保留在规划页。");
    render();
  }

  function cancelTaskDrag(event) {
    if (!taskDrag || (event && taskDrag.pointerId !== event.pointerId)) return;
    cleanupTaskDrag(false);
  }

  function cleanupTaskDrag(suppressClick) {
    if (!taskDrag) return;

    document.removeEventListener("pointermove", handleTaskDragMove);
    document.removeEventListener("pointerup", finishTaskDrag);
    document.removeEventListener("pointercancel", cancelTaskDrag);
    if (taskDrag.row) taskDrag.row.classList.remove("dragging-source");
    if (taskDrag.ghost) taskDrag.ghost.remove();
    els.timelineCanvas.classList.remove("drop-target");
    taskDrag = null;

    if (suppressClick) {
      suppressTaskClick = true;
      window.setTimeout(function () {
        suppressTaskClick = false;
      }, 0);
    }
  }

  function dropMinutesFromPointer(event, taskId) {
    var task = findTask(taskId);
    if (!task) return null;

    var rect = els.timelineCanvas.getBoundingClientRect();
    if (!rect.height) return null;
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) {
      return null;
    }

    var raw = TIMELINE_START + ((event.clientY - rect.top) / rect.height) * TIMELINE_SPAN;
    var duration = taskDurationMinutes(task);
    return clampMinutes(snapMinutes(raw), TIMELINE_START, TIMELINE_END - duration);
  }

  function taskDurationMinutes(task) {
    return Math.min(TIMELINE_SPAN, Math.max(15, snapMinutes(Number(task.estimatedMinutes) || 30)));
  }

  function taskBlockFromDrop(task, startMinutes) {
    var duration = taskDurationMinutes(task);
    var endMinutes = Math.min(TIMELINE_END, startMinutes + duration);
    return {
      id: makeId("blk"),
      type: "timeBlock",
      title: task.title,
      start: rules.withDateAndTime(state.selectedDate, minutesToTimeValue(startMinutes)),
      end: rules.withDateAndTime(state.selectedDate, minutesToTimeValue(endMinutes)),
      tag: task.tag,
      lockLevel: "soft",
      linkedTaskId: task.id,
      source: "manual",
      createdBy: "user"
    };
  }

  function commitTaskBlock(task, block) {
    state.timeBlocks.push(block);
    markTaskScheduledWithBlock(task, block);
    state.selectedDate = rules.isoDate(block.start);
  }

  function markTaskScheduledWithBlock(task, block) {
    if (!task || !block) return;
    task.status = "scheduled";
    task.linkedTimeBlockIds = task.linkedTimeBlockIds || [];
    if (task.linkedTimeBlockIds.indexOf(block.id) === -1) task.linkedTimeBlockIds.push(block.id);
  }

  function findTask(id) {
    return state.tasks.find(function (task) {
      return task.id === id;
    });
  }

  function renderCandidates() {
    renderCandidateSourcePresets();
    var candidates = candidateItems();
    els.confirmSafeCandidatesButton.disabled = !candidates.length;
    els.clearCandidatesButton.disabled = !candidates.length;

    if (!candidates.length) {
      els.candidateList.innerHTML =
        '<div class="candidate-empty"><strong>没有待确认候选</strong><span>粘贴聊天或邮件内容后，助手只会生成建议；新增、改期、取消都要你确认后才会写入时间轴。</span></div>';
      return;
    }

    els.candidateList.innerHTML = candidates
      .map(function (candidate) {
        var item = candidateEvent(candidate);
        var conflict = candidateConflict(candidate, item);
        var armed = candidateConfirmArmed === candidate.id;
        var actionClass = candidate.action || "add";
        var badge = actionBadge(candidate.action);
        var confirm = armed ? "仍然确认" : confirmText(candidate.action);
        var meta = candidateMeta(candidate, item);
        var conflictHtml =
          conflict.level === "none"
            ? ""
            : '<div class="candidate-conflict ' +
              conflict.level +
              '">' +
              escapeHtml(conflict.summary + " " + conflict.recommendation) +
              "</div>";

        return (
          '<article class="candidate-card ' +
          actionClass +
          '" data-id="' +
          candidate.id +
          '"><div class="candidate-head"><span class="candidate-badge">' +
          badge +
          '</span><span><strong>' +
          escapeHtml(candidate.summary || candidateTitle(candidate, item)) +
          "</strong><em>" +
          escapeHtml(candidate.source || "手动文本") +
          " · 确认前不会写入</em></span></div><div class=\"candidate-meta\">" +
          meta +
          '</div><div class="candidate-source">' +
          escapeHtml(candidate.sourceText || "") +
          "</div>" +
          conflictHtml +
          '<div class="candidate-actions"><button class="confirm' +
          (armed ? " armed" : "") +
          '" type="button">' +
          confirm +
          '</button><button class="edit" type="button">' +
          (candidate.action === "cancel" ? "查看原事件" : "手动修改") +
          '</button><button class="ignore" type="button">忽略</button></div></article>'
        );
      })
      .join("");

    els.candidateList.querySelectorAll(".candidate-card").forEach(function (card) {
      var candidate = candidates.find(function (entry) {
        return entry.id === card.dataset.id;
      });
      card.querySelector(".confirm").addEventListener("click", function () {
        applyCandidate(candidate);
      });
      card.querySelector(".edit").addEventListener("click", function () {
        editCandidate(candidate);
      });
      card.querySelector(".ignore").addEventListener("click", function () {
        discardCandidate(candidate.id);
        saveState();
        showToast("已忽略这条候选。");
        render();
      });
    });
  }

  function renderCandidateSourcePresets() {
    document.querySelectorAll("[data-source-value]").forEach(function (button) {
      button.classList.toggle("active", button.dataset.sourceValue === els.candidateSource.value);
    });
  }

  function candidateEvent(candidate) {
    if (candidate.action === "cancel") {
      return findTimelineItem(candidate.matchId) || null;
    }

    var item = Object.assign({}, candidate.event || {});
    item.id = candidate.action === "reschedule" ? candidate.matchId : item.id || makeId("evt");
    item.type = "event";
    item.source = "candidate";
    item.createdBy = item.createdBy || "assistant";
    return item;
  }

  function candidateConflict(candidate, item) {
    if (!item || candidate.action === "cancel") {
      return {
        level: "none",
        summary: "",
        recommendation: ""
      };
    }

    return rules.detectConflicts(timelineItems(), item, {
      ignoreId: candidate.action === "reschedule" ? candidate.matchId : null
    });
  }

  function candidateMeta(candidate, item) {
    if (!item) {
      return '<span>原事件：未找到</span><span>动作：' + escapeHtml(actionName(candidate.action)) + "</span>";
    }

    var values = [
      "时间：" + rules.isoDate(item.start) + " " + rules.timeText(item.start) + "-" + rules.timeText(item.end),
      "地点：" + (item.location || "未提取"),
      "人物：" + (item.people || "未提取"),
      "标签：" + (item.tag || "未提取")
    ];

    if (candidate.action === "cancel") {
      values[0] = "原时间：" + rules.isoDate(item.start) + " " + rules.timeText(item.start);
    }

    return values
      .map(function (value) {
        return "<span>" + escapeHtml(value) + "</span>";
      })
      .join("");
  }

  function actionBadge(action) {
    if (action === "reschedule") return "改";
    if (action === "cancel") return "取";
    return "新";
  }

  function actionName(action) {
    if (action === "reschedule") return "改期";
    if (action === "cancel") return "取消";
    return "新增";
  }

  function confirmText(action) {
    if (action === "reschedule") return "确认改期";
    if (action === "cancel") return "确认取消";
    return "确认添加";
  }

  function candidateTitle(candidate, item) {
    if (candidate.action === "cancel") return "候选取消：" + (candidate.matchTitle || "原事件");
    if (candidate.action === "reschedule") return "候选改期：" + (candidate.matchTitle || (item && item.title) || "原事件");
    return "候选新增：" + (item && item.title ? item.title : "新事件");
  }

  function renderDataView() {
    var stats = [
      { label: "事件", value: state.events.length },
      { label: "时间块", value: state.timeBlocks.length },
      { label: "任务", value: state.tasks.length },
      { label: "候选", value: candidateItems().length }
    ];

    els.storageMode.textContent = storageMeta.mode === "electron-json" ? "Electron JSON" : "localStorage";
    els.storagePath.textContent =
      storageMeta.mode === "electron-json"
        ? storageMeta.path
        : "浏览器 localStorage · " + storageMeta.path;
    els.dataStats.innerHTML = stats
      .map(function (item) {
        return (
          '<div class="data-stat"><strong>' +
          item.value +
          "</strong><span>" +
          escapeHtml(item.label) +
          "</span></div>"
        );
      })
      .join("");

    var obsidianSettings = settings.obsidian;
    var hasVault = Boolean(obsidianSettings.vaultPath);
    els.obsidianStatus.textContent = hasVault ? "已连接" : window.codexCalendarObsidian ? "未配置" : "预览模式";
    els.obsidianPath.textContent = hasVault
      ? obsidianSettings.vaultPath
      : window.codexCalendarObsidian
        ? "未选择 Vault"
        : "浏览器预览会生成 Markdown 下载";
    els.obsidianDailyDir.value = obsidianSettings.dailyNotesDir;

    var aiSettings = settings.ai;
    var hasOpenRouter = Boolean(aiSettings.openRouterApiKey);
    els.aiStatus.textContent = hasOpenRouter && window.codexCalendarAI ? "OpenRouter" : window.codexCalendarAI ? "未配置" : "本地规则";
    els.openRouterKey.value = aiSettings.openRouterApiKey;
    els.openRouterModel.value = aiSettings.model || DEFAULT_AI_MODEL;

    els.doNotDisturbToggle.checked = settings.notifications.doNotDisturb;
    els.notificationStatus.textContent = settings.notifications.doNotDisturb ? "勿扰中" : "正常提醒";

    var hasSystemApi = Boolean(window.codexCalendarSystem);
    els.launchAtLoginToggle.checked = hasSystemApi && settings.system.launchAtLogin;
    els.launchAtLoginToggle.disabled = !hasSystemApi;
    els.launchAtLoginRow.classList.toggle("disabled", !hasSystemApi);
    els.systemStatus.textContent = hasSystemApi
      ? settings.system.launchAtLogin
        ? "已开启"
        : "手动启动"
      : "仅桌面版可用";

    var gmailSettings = settings.gmail;
    var hasGmailConfig = Boolean(gmailSettings.clientId && gmailSettings.clientSecret);
    var hasGmailToken = Boolean(gmailSettings.refreshToken);
    els.gmailStatus.textContent = hasGmailToken && window.codexCalendarGmail ? "已授权" : hasGmailConfig && window.codexCalendarGmail ? "待授权" : window.codexCalendarGmail ? "未配置" : "桌面模式可用";
    els.gmailClientId.value = gmailSettings.clientId;
    els.gmailClientSecret.value = gmailSettings.clientSecret;
    els.gmailQuery.value = gmailSettings.query || DEFAULT_GMAIL_QUERY;
    els.gmailLastSync.innerHTML = renderGmailSyncMeta(gmailSettings);

    els.resetDataButton.classList.toggle("armed", resetArmed);
    els.resetDataButton.querySelector("strong").textContent = resetArmed ? "确认重置" : "重置演示数据";
  }

  function renderGmailSyncMeta(gmailSettings) {
    var stats = gmailSettings.lastSyncStats || {};
    if (!gmailSettings.lastSyncAt) {
      return "尚未同步；同步只读取 Gmail 元数据和摘要，不会自动写入日历。";
    }

    var rows = [
      "上次同步：" + gmailSettings.lastSyncAt.replace("T", " ").slice(0, 16),
      "扫描 " + (stats.scanned || 0) + " 封 · 命中 " + (stats.matched || 0) + " 条 · 新增 " + (stats.added || 0) + " 条 · 更新 " + (stats.updated || 0) + " 条"
    ];
    if (stats.lastError) rows.push("最近错误：" + stats.lastError);
    return rows.map(escapeHtml).join("<br>");
  }

  function setPlanTab(tab) {
    activePlanTab = tab;
    els.planTabButton.classList.toggle("active", tab === "plan");
    els.reviewTabButton.classList.toggle("active", tab === "review");
    els.planPane.classList.toggle("active", tab === "plan");
    els.reviewPane.classList.toggle("active", tab === "review");
  }

  function openEditor(item, options) {
    editing = item ? { id: item.id, type: item.type } : null;
    editingDraft = item ? Object.assign({}, item) : null;
    editingCandidateId = options && options.candidateId ? options.candidateId : null;
    editingDeleteOnly = Boolean(item && !editingCandidateId && isStartedTimelineItem(item));
    deleteArmed = false;
    var data =
      item ||
      {
        id: null,
        type: "event",
        title: "",
        start: state.selectedDate + "T16:00:00",
        end: state.selectedDate + "T17:00:00",
        location: "",
        people: "",
        tag: "",
        lockLevel: "soft",
        notes: ""
      };

    els.editorKicker.textContent = editingCandidateId ? "候选确认" : item ? "双击进入" : "手动新增";
    els.editorTitle.textContent = editingCandidateId ? "修改候选事件" : data.type === "event" ? "编辑事件" : "编辑时间块";
    els.itemTitle.value = data.title || "";
    els.itemType.value = data.type;
    els.itemDate.value = rules.isoDate(data.start);
    els.itemStart.value = rules.timeText(data.start);
    els.itemEnd.value = rules.timeText(data.end);
    els.itemLocation.value = data.location || "";
    els.itemPeople.value = data.people || "";
    els.itemTag.value = data.tag || "";
    els.itemLock.value = data.lockLevel || "soft";
    els.itemNotes.value = data.notes || "";
    els.forceConflict.checked = false;
    resetDeleteButton();
    setEditorFieldsDisabled(editingDeleteOnly);
    els.saveItemButton.textContent = editingDeleteOnly ? "已结束" : editingCandidateId ? "确认并写入" : "保存";
    els.saveItemButton.disabled = editingDeleteOnly;
    els.deleteItemButton.style.visibility = !editingCandidateId && item && findTimelineItem(item.id) ? "visible" : "hidden";
    refreshConflictPanel();
    els.dialog.showModal();
  }

  function editorFields() {
    return [
      els.itemTitle,
      els.itemType,
      els.itemDate,
      els.itemStart,
      els.itemEnd,
      els.itemLocation,
      els.itemPeople,
      els.itemTag,
      els.itemLock,
      els.itemNotes,
      els.forceConflict
    ];
  }

  function setEditorFieldsDisabled(disabled) {
    editorFields().forEach(function (field) {
      field.disabled = disabled;
    });
  }

  function collectEditorItem() {
    var dateText = els.itemDate.value;
    var item = {
      id: editing ? editing.id : makeId(els.itemType.value === "event" ? "evt" : "blk"),
      type: els.itemType.value,
      title: els.itemTitle.value.trim(),
      start: rules.withDateAndTime(dateText, els.itemStart.value),
      end: rules.withDateAndTime(dateText, els.itemEnd.value),
      location: els.itemLocation.value.trim(),
      people: els.itemPeople.value.trim(),
      tag: els.itemTag.value.trim(),
      lockLevel: els.itemLock.value,
      notes: els.itemNotes.value.trim(),
      source: "manual",
      createdBy: "user"
    };
    var previous = editing ? findTimelineItem(editing.id) || editingDraft : null;
    if (previous) {
      ["linkedTaskId", "linkedOpportunityId"].forEach(function (key) {
        if (previous[key]) item[key] = previous[key];
      });
      if (previous.source) item.source = previous.source;
      if (previous.createdBy) item.createdBy = previous.createdBy;
    }
    return item;
  }

  function refreshConflictPanel() {
    if (deleteArmed) return;

    var item = collectEditorItem();
    var result = rules.detectConflicts(timelineItems(), item, { ignoreId: editing && editing.id });
    els.conflictPanel.className = "conflict-panel " + result.level;

    if (editingDeleteOnly) {
      els.conflictPanel.className = "conflict-panel block";
      els.conflictPanel.innerHTML = "<strong>时间已经过去</strong><p>已结束的任务不能再拖动或改时间，只能删除记录。</p>";
      els.forceRow.classList.remove("active");
      els.saveItemButton.disabled = true;
      return;
    }

    if (new Date(item.start) >= new Date(item.end)) {
      els.conflictPanel.className = "conflict-panel block";
      els.conflictPanel.innerHTML = "<strong>时间范围无效</strong><p>结束时间必须晚于开始时间。</p>";
      els.forceRow.classList.remove("active");
      els.saveItemButton.disabled = true;
      return;
    }

    if (result.level === "none") {
      els.conflictPanel.innerHTML = "<strong>没有发现时间冲突</strong><p>保存后会写入本地数据。</p>";
      els.forceRow.classList.remove("active");
      els.saveItemButton.disabled = false;
      return;
    }

    els.conflictPanel.innerHTML =
      "<strong>" +
      result.conflicts[0].title +
      "</strong><p>" +
      escapeHtml(result.summary) +
      "</p><p>" +
      escapeHtml(result.recommendation) +
      "</p>";
    els.forceRow.classList.add("active");
    els.saveItemButton.disabled = result.level !== "none" && !els.forceConflict.checked;
  }

  function saveEditor(event) {
    event.preventDefault();
    if (editingDeleteOnly) {
      showToast("已结束的任务不能修改，只能删除。");
      return;
    }
    var item = collectEditorItem();
    var wasCandidateEdit = Boolean(editingCandidateId);
    var result = rules.detectConflicts(timelineItems(), item, { ignoreId: editing && editing.id });
    if ((result.level === "warn" || result.level === "block") && !els.forceConflict.checked) {
      refreshConflictPanel();
      showToast("这个操作会改变时间轴，请先确认冲突处理。");
      return;
    }

    if (editing) removeTimelineItem(editing.id);
    if (item.type === "event") state.events.push(item);
    if (item.type === "timeBlock") state.timeBlocks.push(item);
    if (item.type === "timeBlock" && item.linkedTaskId) markTaskScheduledWithBlock(findTask(item.linkedTaskId), item);
    if (editingCandidateId) {
      discardCandidate(editingCandidateId);
      editingCandidateId = null;
    }
    editingDeleteOnly = false;
    editingDraft = null;
    state.selectedDate = rules.isoDate(item.start);
    saveState();
    els.dialog.close();
    showToast(wasCandidateEdit ? "候选已按修改后的内容写入时间轴。" : item.type === "event" ? "事件已保存。" : "时间块已保存。");
    render();
  }

  function scheduleTask(task) {
    var existingBlockId =
      task.linkedTimeBlockIds &&
      task.linkedTimeBlockIds.find(function (id) {
        return findTimelineItem(id);
      });
    if (task.status === "scheduled" && existingBlockId) {
      var existingBlock = findTimelineItem(existingBlockId);
      state.selectedDate = rules.isoDate(existingBlock.start);
      activeView = "today";
      showToast("这个任务已经安排过了，可以在时间轴里调整对应时间块。");
      render();
      return;
    }

    var range = rules.findNearestGap(timelineItems(), state.selectedDate, 14 * 60, task.estimatedMinutes || 30);
    if (!range) {
      showToast("今天没有找到足够空档，可以手动新建时间块并确认冲突。");
      return;
    }

    var block = {
      id: makeId("blk"),
      type: "timeBlock",
      title: task.title,
      start: range.start,
      end: range.end,
      tag: task.tag,
      lockLevel: "soft",
      linkedTaskId: task.id,
      source: "manual",
      createdBy: "user"
    };

    var result = rules.detectConflicts(timelineItems(), block);
    if (result.level !== "none") {
      openEditor(block);
      showToast("安排任务前发现冲突，需要你确认。");
      return;
    }

    commitTaskBlock(task, block);
    saveState();
    showToast("任务已安排为时间块，任务仍保留在规划页。");
    activeView = "today";
    render();
  }

  function findOpportunity(id) {
    return state.opportunities.find(function (opportunity) {
      return opportunity.id === id;
    });
  }

  function opportunityActionTitle(opportunity) {
    return String(opportunity.title || "处理机会提醒")
      .replace(/^恭喜[！!]{0,2}/, "")
      .replace(/^某/, "跟进某")
      .trim();
  }

  function createTaskFromOpportunity(opportunity) {
    if (opportunity.linkedTaskId) {
      var existingTask = state.tasks.find(function (task) {
        return task.id === opportunity.linkedTaskId;
      });

      if (existingTask) {
        opportunity.status = "read";
        activeView = "plan";
        activePlanTab = "plan";
        saveState();
        showToast("这条机会已经有任务了，已切到规划页。");
        render();
        return;
      }
    }

    var task = {
      id: makeId("tsk"),
      type: "task",
      title: opportunityActionTitle(opportunity),
      priority: "high",
      estimatedMinutes: 30,
      tag: "机会",
      status: "planned",
      linkedTimeBlockIds: [],
      linkedOpportunityId: opportunity.id
    };

    state.tasks.unshift(task);
    opportunity.status = "read";
    opportunity.linkedTaskId = task.id;
    activeView = "plan";
    activePlanTab = "plan";
    saveState();
    showToast("已把机会提醒转成任务，仍不会自动占用时间轴。");
    render();
  }

  function scheduleOpportunityBlock(opportunity) {
    var duration = 30;
    var range = rules.findNearestGap(timelineItems(), state.selectedDate, opportunityStartAnchor(), duration);
    var title = opportunityActionTitle(opportunity);

    if (!range) {
      opportunity.status = "read";
      saveState();
      openEditor({
        id: makeId("blk"),
        type: "timeBlock",
        title: title,
        start: rules.withDateAndTime(state.selectedDate, "16:30"),
        end: rules.withDateAndTime(state.selectedDate, "17:00"),
        tag: "机会",
        lockLevel: "soft",
        linkedOpportunityId: opportunity.id,
        source: "opportunity",
        createdBy: "user"
      });
      showToast("今天没有自动找到空档，已打开时间块编辑器。");
      return;
    }

    var block = {
      id: makeId("blk"),
      type: "timeBlock",
      title: title,
      start: range.start,
      end: range.end,
      tag: "机会",
      lockLevel: "soft",
      linkedOpportunityId: opportunity.id,
      source: "opportunity",
      createdBy: "user"
    };

    state.timeBlocks.push(block);
    opportunity.status = "read";
    opportunity.linkedTimeBlockId = block.id;
    syncOpportunityTaskWithBlock(opportunity, block);
    state.selectedDate = rules.isoDate(block.start);
    activeView = "today";
    saveState();
    showToast("已安排 30 分钟处理这条机会提醒。");
    render();
  }

  function syncOpportunityTaskWithBlock(opportunity, block) {
    if (!opportunity.linkedTaskId) return;

    var task = state.tasks.find(function (entry) {
      return entry.id === opportunity.linkedTaskId;
    });
    if (!task) return;

    task.status = "scheduled";
    task.linkedTimeBlockIds = task.linkedTimeBlockIds || [];
    if (task.linkedTimeBlockIds.indexOf(block.id) === -1) task.linkedTimeBlockIds.push(block.id);
  }

  function opportunityStartAnchor() {
    var now = new Date();
    if (!isLocalDate(now, state.selectedDate)) return 9 * 60;

    return clampMinutes(snapMinutes(now.getHours() * 60 + now.getMinutes() + 20), TIMELINE_START, TIMELINE_END - 30);
  }

  function dismissOpportunity(opportunity) {
    opportunity.status = "done";
    saveState();
    showToast("机会提醒已收起，不会进入时间轴。");
    render();
  }

  function removeTimelineItem(id) {
    state.events = state.events.filter(function (item) {
      return item.id !== id;
    });
    state.timeBlocks = state.timeBlocks.filter(function (item) {
      return item.id !== id;
    });
  }

  function findTimelineItem(id) {
    return timelineItems().find(function (item) {
      return item.id === id;
    });
  }

  function resetDeleteButton() {
    deleteArmed = false;
    els.deleteItemButton.textContent = "删除";
    els.deleteItemButton.classList.remove("armed");
  }

  function armDelete() {
    var item = editing && findTimelineItem(editing.id);
    if (!item) {
      els.dialog.close();
      showToast("这个草稿还没有写入时间轴，无需删除。");
      return;
    }

    deleteArmed = true;
    els.deleteItemButton.textContent = "确认删除";
    els.deleteItemButton.classList.add("armed");
    els.conflictPanel.className = "conflict-panel block";
    els.conflictPanel.innerHTML =
      "<strong>确认删除</strong><p>将从时间轴移除：" +
      escapeHtml(rules.timeText(item.start) + "-" + rules.timeText(item.end) + " " + item.title) +
      "。普通取消不会保留灰色记录。</p>";
    els.forceRow.classList.remove("active");
    els.saveItemButton.disabled = true;
    showToast("再点一次“确认删除”即可移除。");
  }

  function deleteEditingItem() {
    if (!editing) return;
    var item = findTimelineItem(editing.id);
    if (!item) {
      els.dialog.close();
      showToast("这个项目已经不在时间轴上。");
      render();
      return;
    }

    removeTimelineItem(editing.id);
    saveState();
    editingDeleteOnly = false;
    editingDraft = null;
    els.dialog.close();
    showToast("已从时间轴删除。普通取消不会保留灰色记录。");
    render();
  }

  function shouldIgnoreSwipeTarget(target) {
    if (target.closest(".view-nav .icon-button")) return false;

    return Boolean(
      target.closest(
        [
          "button",
          "input",
          "select",
          "textarea",
          "label",
          "dialog",
          "a",
          ".opportunity",
          ".task-row",
          ".data-card",
          ".candidate-card",
          ".timeline-item",
          ".icon-row"
        ].join(", ")
      )
    );
  }

  function bindSwipeNavigation() {
    els.shell.addEventListener("pointerdown", function (event) {
      if (els.dialog.open || shouldIgnoreSwipeTarget(event.target)) return;
      swipeState = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        time: Date.now()
      };
    });

    els.shell.addEventListener("pointerup", function (event) {
      if (!swipeState || swipeState.id !== event.pointerId) return;
      var dx = event.clientX - swipeState.x;
      var dy = event.clientY - swipeState.y;
      var elapsed = Date.now() - swipeState.time;
      swipeState = null;

      if (elapsed > 900 || Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
      if (event.target.closest(".view-nav .icon-button")) {
        suppressViewClick = true;
        window.setTimeout(function () {
          suppressViewClick = false;
        }, 0);
      }
      setViewFromSwipe(dx < 0 ? "left" : "right");
    });

    els.shell.addEventListener("pointercancel", function () {
      swipeState = null;
    });

    els.shell.addEventListener(
      "wheel",
      function (event) {
        if (els.dialog.open || shouldIgnoreSwipeTarget(event.target)) return;
        if (Math.abs(event.deltaX) < 42 || Math.abs(event.deltaX) < Math.abs(event.deltaY) * 1.2) return;
        event.preventDefault();
        setViewFromSwipe(event.deltaX > 0 ? "left" : "right");
      },
      { passive: false }
    );
  }

  function bindEvents() {
    bindLauncherDrag();
    els.closePanelButton.addEventListener("click", function () {
      setShellOpen(false);
    });
    els.quitAppButton.addEventListener("click", function () {
      if (window.codexCalendarWindow) {
        window.codexCalendarWindow.close().catch(function (error) {
          console.warn("关闭桌面助手失败。", error);
          showToast("关闭失败，请稍后重试。");
        });
        return;
      }

      setShellOpen(false);
      showToast("浏览器预览无法退出应用，已收起为小入口。");
    });
    els.quickAddButton.addEventListener("click", function () {
      openEditor(null);
    });
    els.planTabButton.addEventListener("click", function () {
      setPlanTab("plan");
    });
    els.reviewTabButton.addEventListener("click", function () {
      setPlanTab("review");
    });
    els.exportDataButton.addEventListener("click", exportData);
    els.resetDataButton.addEventListener("click", resetData);
    els.doNotDisturbToggle.addEventListener("change", saveNotificationSettingsFromForm);
    els.launchAtLoginToggle.addEventListener("change", saveSystemSettingsFromForm);
    els.extractCandidatesButton.addEventListener("click", extractCandidates);
    els.candidateSource.addEventListener("change", renderCandidateSourcePresets);
    document.querySelectorAll("[data-source-value]").forEach(function (button) {
      button.addEventListener("click", function () {
        els.candidateSource.value = button.dataset.sourceValue;
        renderCandidateSourcePresets();
        els.candidateInput.focus();
      });
    });
    els.confirmSafeCandidatesButton.addEventListener("click", applySafeCandidates);
    els.clearCandidatesButton.addEventListener("click", clearCandidates);
    els.saveAiSettingsButton.addEventListener("click", saveAiSettingsFromForm);
    els.saveGmailSettingsButton.addEventListener("click", saveGmailSettingsFromForm);
    els.authorizeGmailButton.addEventListener("click", authorizeGmail);
    els.syncGmailButton.addEventListener("click", syncGmailOpportunities);
    els.disconnectGmailButton.addEventListener("click", disconnectGmail);
    els.chooseObsidianButton.addEventListener("click", chooseObsidianVault);
    els.syncCurrentButton.addEventListener("click", syncSelectedDateToObsidian);
    els.openObsidianDayButton.addEventListener("click", openSelectedDateInObsidian);
    els.obsidianDailyDir.addEventListener("change", function () {
      settings.obsidian.dailyNotesDir = els.obsidianDailyDir.value.trim();
      saveSettings()
        .then(function () {
          renderDataView();
          showToast("Obsidian 目录设置已保存。");
        })
        .catch(function (error) {
          console.warn("保存 Obsidian 设置失败。", error);
          showToast("保存 Obsidian 设置失败。");
        });
    });
    els.addTaskButton.addEventListener("click", addTask);
    els.taskInput.addEventListener("keydown", function (event) {
      if (event.key === "Enter") addTask();
    });
    els.addCommonTaskButton.addEventListener("click", addCommonTask);
    els.commonTaskTitle.addEventListener("keydown", function (event) {
      if (event.key === "Enter") addCommonTask();
    });
    els.focusInput.addEventListener("change", function () {
      state.focus = els.focusInput.value;
      saveState();
    });
    [els.doneReview, els.stuckReview, els.tomorrowReview].forEach(function (textarea) {
      textarea.addEventListener("change", function () {
        state.review.done = els.doneReview.value;
        state.review.stuck = els.stuckReview.value;
        state.review.tomorrow = els.tomorrowReview.value;
        saveState();
      });
    });
    els.syncButton.addEventListener("click", syncSelectedDateToObsidian);
    els.editorForm.addEventListener("submit", saveEditor);
    els.dialog.addEventListener("close", function () {
      editingDraft = null;
    });
    els.closeEditorButton.addEventListener("click", function () {
      els.dialog.close();
    });
    els.cancelEditorButton.addEventListener("click", function () {
      els.dialog.close();
    });
    [
      els.itemTitle,
      els.itemType,
      els.itemDate,
      els.itemStart,
      els.itemEnd,
      els.itemLocation,
      els.itemPeople,
      els.itemTag,
      els.itemLock,
      els.itemNotes,
      els.forceConflict
    ].forEach(function (field) {
      field.addEventListener("input", handleEditorChange);
      field.addEventListener("change", handleEditorChange);
    });
    els.deleteItemButton.addEventListener("click", function () {
      if (!editing) return;
      if (!deleteArmed) {
        armDelete();
        return;
      }
      deleteEditingItem();
    });
    document.addEventListener("keydown", function (event) {
      if (els.dialog.open || shouldIgnoreKeyboardTarget(event.target)) return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        setViewFromSwipe("left");
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        setViewFromSwipe("right");
      }
      if (event.key === "Home") setView("today");
    });
    if (window.codexCalendarWindow && window.codexCalendarWindow.onTraySetOpen) {
      window.codexCalendarWindow.onTraySetOpen(function (open) {
        setShellOpen(open);
      });
    }
    if (window.codexCalendarStore && window.codexCalendarStore.onExternalChange) {
      window.codexCalendarStore.onExternalChange(handleExternalStoreChange);
    }
    bindSwipeNavigation();
  }

  function shouldIgnoreKeyboardTarget(target) {
    return Boolean(target && target.closest && target.closest("input, select, textarea, button, [contenteditable='true']"));
  }

  function bindLauncherDrag() {
    function scheduleOpenFromEdge() {
      if (els.shell.classList.contains("is-open") || launcherDrag) return;
      window.clearTimeout(launcherHoverTimer);
      launcherHoverTimer = window.setTimeout(function () {
        setShellOpen(true);
      }, 220);
    }

    els.launcher.addEventListener("mouseenter", scheduleOpenFromEdge);
    els.launcher.addEventListener("pointerenter", scheduleOpenFromEdge);

    els.launcher.addEventListener("mouseleave", function () {
      window.clearTimeout(launcherHoverTimer);
    });

    document.addEventListener("mousemove", function (event) {
      if (els.shell.classList.contains("is-open") || launcherDrag) return;
      if (event.clientX >= window.innerWidth - 28) {
        scheduleOpenFromEdge();
        return;
      }
      window.clearTimeout(launcherHoverTimer);
    });

    els.launcher.addEventListener("pointerdown", function (event) {
      if (els.shell.classList.contains("is-open")) return;
      window.clearTimeout(launcherHoverTimer);
      launcherDrag = {
        id: event.pointerId,
        startX: event.screenX,
        startY: event.screenY,
        lastX: event.screenX,
        lastY: event.screenY,
        moved: false
      };
      els.launcher.setPointerCapture(event.pointerId);
    });

    els.launcher.addEventListener("pointermove", function (event) {
      if (!launcherDrag || launcherDrag.id !== event.pointerId) return;

      var dx = event.screenX - launcherDrag.lastX;
      var dy = event.screenY - launcherDrag.lastY;
      var totalDx = event.screenX - launcherDrag.startX;
      var totalDy = event.screenY - launcherDrag.startY;

      if (Math.abs(totalDx) + Math.abs(totalDy) > 6) launcherDrag.moved = true;
      launcherDrag.lastX = event.screenX;
      launcherDrag.lastY = event.screenY;

      if (window.codexCalendarWindow && launcherDrag.moved) {
        window.codexCalendarWindow.moveCollapsedBy(0, dy).catch(function (error) {
          console.warn("移动入口失败。", error);
        });
      } else if (launcherDrag.moved) {
        movePreviewLauncherBy(dy);
      }
    });

    els.launcher.addEventListener("pointerup", function (event) {
      if (!launcherDrag || launcherDrag.id !== event.pointerId) return;
      var moved = launcherDrag.moved;
      launcherDrag = null;
      els.launcher.releasePointerCapture(event.pointerId);

      if (!moved) setShellOpen(true);
    });

    els.launcher.addEventListener("pointercancel", function () {
      launcherDrag = null;
    });
  }

  function movePreviewLauncherBy(dy) {
    var rect = els.launcher.getBoundingClientRect();
    var nextY = Math.min(Math.max(rect.y + dy, 8), window.innerHeight - rect.height - 8);
    els.launcher.style.top = nextY + "px";
    els.launcher.style.left = "auto";
    els.launcher.style.right = "auto";
    els.launcher.style.right = "0";
    els.launcher.style.bottom = "auto";
  }

  async function exportData() {
    if (window.codexCalendarStore && window.codexCalendarStore.exportBackup) {
      try {
        var result = await window.codexCalendarStore.exportBackup(state);
        showToast("备份已导出：" + result.path);
        return;
      } catch (error) {
        console.warn("导出备份失败。", error);
        showToast("导出备份失败，请稍后重试。");
        return;
      }
    }

    var blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    var link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "codex-calendar-backup-" + new Date().toISOString().slice(0, 10) + ".json";
    link.click();
    URL.revokeObjectURL(link.href);
    showToast("浏览器备份已生成下载。");
  }

  async function extractCandidates() {
    var text = els.candidateInput.value.trim();
    if (!text) {
      showToast("先粘贴一段聊天或邮件内容。");
      return;
    }

    var found = [];
    var source = "本地规则";

    if (window.codexCalendarAI && settings.ai.openRouterApiKey) {
      try {
        els.extractCandidatesButton.disabled = true;
        showToast("正在用 OpenRouter 识别候选...");
        var result = await window.codexCalendarAI.extractCandidates({
          text: text,
          date: state.selectedDate,
          state: state
        });
        found = (result.candidates || []).map(normalizeCandidateFromExtractor);
        source = "OpenRouter · " + (result.model || settings.ai.model);
      } catch (error) {
        console.warn("OpenRouter 识别失败，回退本地规则。", error);
        showToast("OpenRouter 识别失败，已回退本地规则。");
      } finally {
        els.extractCandidatesButton.disabled = false;
      }
    }

    if (!found.length) {
      found = candidateRules.extract(text, { state: state, date: state.selectedDate }).map(normalizeCandidateFromExtractor);
      source = "本地规则";
    }

    var sourceLabel = els.candidateSource.value;
    found = found.map(function (candidate) {
      if (candidate.event && !candidate.event.id) candidate.event.id = makeId("evt");
      return Object.assign({}, candidate, {
        id: makeId("cand"),
        externalSource: sourceLabel,
        source: sourceLabel + " · " + source,
        createdAt: new Date().toISOString()
      });
    });

    if (!found.length) {
      showToast("暂时没有识别到可确认的新增、改期或取消。");
      return;
    }

    var existingKeys = new Set(candidateItems().map(candidateDuplicateKey));
    var beforeDedupe = found.length;
    found = found.filter(function (candidate) {
      var key = candidateDuplicateKey(candidate);
      if (existingKeys.has(key)) return false;
      existingKeys.add(key);
      return true;
    });

    if (!found.length) {
      showToast("这段转发内容已经在候选列表里了。");
      return;
    }

    state.candidates = found.concat(candidateItems());
    candidateConfirmArmed = null;
    els.candidateInput.value = "";
    saveState();
    showToast("识别到 " + found.length + " 条候选" + (beforeDedupe > found.length ? "，已跳过重复项" : "") + "，请确认后写入。");
    render();
  }

  function candidateDuplicateKey(candidate) {
    var item = candidate && candidate.event ? candidate.event : {};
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

  function normalizeCandidateFromExtractor(candidate) {
    var normalized = Object.assign({}, candidate);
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
    }
    return normalized;
  }

  function saveAiSettingsFromForm() {
    settings.ai.openRouterApiKey = els.openRouterKey.value.trim();
    settings.ai.model = els.openRouterModel.value.trim() || DEFAULT_AI_MODEL;
    return saveSettings()
      .then(function () {
        renderDataView();
        showToast(settings.ai.openRouterApiKey ? "AI 设置已保存，候选识别会优先使用 OpenRouter。" : "AI 设置已保存，未填写 Key 时继续使用本地规则。");
      })
      .catch(function (error) {
        console.warn("保存 AI 设置失败。", error);
        showToast("保存 AI 设置失败。");
      });
  }

  function saveNotificationSettingsFromForm() {
    settings.notifications.doNotDisturb = els.doNotDisturbToggle.checked;
    saveSettings()
      .then(function () {
        renderLauncher();
        renderDataView();
        showToast(settings.notifications.doNotDisturb ? "勿扰模式已开启，小入口不再闪烁。" : "勿扰模式已关闭，重要提醒会点亮小入口。");
      })
      .catch(function (error) {
        console.warn("保存提醒设置失败。", error);
        showToast("保存提醒设置失败。");
      });
  }

  function saveSystemSettingsFromForm() {
    var requested = els.launchAtLoginToggle.checked;

    if (!window.codexCalendarSystem) {
      settings.system.launchAtLogin = false;
      renderDataView();
      showToast("开机自启动仅桌面版可用。");
      return;
    }

    window.codexCalendarSystem
      .setLaunchAtLogin(requested)
      .then(function (result) {
        settings.system.launchAtLogin = Boolean(result && result.launchAtLogin);
        renderDataView();
        showToast(settings.system.launchAtLogin ? "开机自启动已开启。" : "开机自启动已关闭。");
      })
      .catch(function (error) {
        console.warn("保存系统设置失败。", error);
        settings.system.launchAtLogin = !requested;
        renderDataView();
        showToast("保存系统设置失败，请稍后重试。");
      });
  }

  function saveGmailSettingsFromForm() {
    settings.gmail.clientId = els.gmailClientId.value.trim();
    settings.gmail.clientSecret = els.gmailClientSecret.value.trim();
    settings.gmail.query = els.gmailQuery.value.trim() || DEFAULT_GMAIL_QUERY;
    return saveSettings()
      .then(function () {
        renderDataView();
        showToast(settings.gmail.clientId && settings.gmail.clientSecret ? "Gmail 设置已保存，可以开始授权。" : "Gmail 设置已保存，授权前还需要 Client ID 和 Secret。");
      })
      .catch(function (error) {
        console.warn("保存 Gmail 设置失败。", error);
        showToast("保存 Gmail 设置失败。");
      });
  }

  async function authorizeGmail() {
    if (!window.codexCalendarGmail) {
      showToast("Gmail 授权只在 Electron 桌面模式可用。");
      return;
    }

    try {
      els.authorizeGmailButton.disabled = true;
      await saveGmailSettingsFromForm();
      showToast("正在打开 Google 授权页...");
      var result = await window.codexCalendarGmail.startAuth();
      settings = normalizeSettings(result.settings);
      renderDataView();
      showToast("Gmail 授权完成，可以同步机会提醒。");
    } catch (error) {
      console.warn("Gmail 授权失败。", error);
      showToast(error && error.message ? error.message : "Gmail 授权失败。");
    } finally {
      els.authorizeGmailButton.disabled = false;
    }
  }

  async function syncGmailOpportunities() {
    if (!window.codexCalendarGmail) {
      showToast("Gmail 同步只在 Electron 桌面模式可用。");
      return;
    }

    try {
      els.syncGmailButton.disabled = true;
      settings.gmail.query = els.gmailQuery.value.trim() || DEFAULT_GMAIL_QUERY;
      await saveSettings();
      showToast("正在同步 Gmail 重点回复...");
      var result = await window.codexCalendarGmail.syncOpportunities({
        query: settings.gmail.query,
        maxResults: 20
      });
      settings = normalizeSettings(result.settings);
      var merged = mergeOpportunities(result.opportunities || []);
      settings.gmail.lastSyncStats.added = merged.added;
      settings.gmail.lastSyncStats.updated = merged.updated;
      settings.gmail.lastSyncStats.lastError = "";
      await saveSettings();
      saveState();
      render();
      showToast("Gmail 扫描 " + result.scanned + " 封，新增 " + merged.added + " 条，更新 " + merged.updated + " 条。");
    } catch (error) {
      console.warn("Gmail 同步失败。", error);
      settings.gmail.lastSyncStats.lastError = error && error.message ? error.message : "Gmail 同步失败。";
      saveSettings()
        .then(renderDataView)
        .catch(function (saveError) {
          console.warn("保存 Gmail 错误状态失败。", saveError);
        });
      showToast(error && error.message ? error.message : "Gmail 同步失败。");
    } finally {
      els.syncGmailButton.disabled = false;
    }
  }

  function disconnectGmail() {
    settings.gmail.refreshToken = "";
    settings.gmail.lastSyncAt = "";
    settings.gmail.lastSyncStats = {
      scanned: 0,
      matched: 0,
      added: 0,
      updated: 0,
      lastError: ""
    };
    saveSettings()
      .then(function () {
        renderDataView();
        showToast("已清除本机 Gmail 授权。");
      })
      .catch(function (error) {
        console.warn("断开 Gmail 失败。", error);
        showToast("断开 Gmail 失败。");
      });
  }

  function mergeOpportunities(opportunities) {
    state.opportunities = Array.isArray(state.opportunities) ? state.opportunities : [];
    var existingMessages = new Set();
    var existingThreads = new Map();
    state.opportunities.forEach(function (item) {
      if (item.gmailMessageId) existingMessages.add(item.gmailMessageId);
      if (item.gmailThreadId) existingThreads.set(item.gmailThreadId, item);
      existingMessages.add(item.id);
    });
    var added = 0;
    var updated = 0;

    opportunities.forEach(function (opportunity) {
      var key = opportunity.gmailMessageId || opportunity.id;
      if (!key || existingMessages.has(key)) return;

      if (opportunity.gmailThreadId && existingThreads.has(opportunity.gmailThreadId)) {
        var existing = existingThreads.get(opportunity.gmailThreadId);
        existing.gmailMessageId = opportunity.gmailMessageId;
        existing.title = opportunity.title;
        existing.source = opportunity.source;
        existing.receivedAt = opportunity.receivedAt;
        existing.snippet = opportunity.snippet;
        existing.status = "unread";
        existing.updatedAt = new Date().toISOString();
        existingMessages.add(key);
        updated += 1;
        return;
      }

      state.opportunities.unshift(opportunity);
      existingMessages.add(key);
      if (opportunity.gmailThreadId) existingThreads.set(opportunity.gmailThreadId, opportunity);
      added += 1;
    });

    return { added: added, updated: updated };
  }

  function discardCandidate(id) {
    state.candidates = candidateItems().filter(function (candidate) {
      return candidate.id !== id;
    });
    if (candidateConfirmArmed === id) candidateConfirmArmed = null;
  }

  function clearCandidates() {
    var count = candidateItems().length;
    if (!count) return;
    state.candidates = [];
    candidateConfirmArmed = null;
    saveState();
    showToast("已清空 " + count + " 条候选。");
    render();
  }

  function applySafeCandidates() {
    var candidates = candidateItems().slice();
    var applied = 0;
    var blocked = 0;

    candidates.forEach(function (candidate) {
      var result = applyCandidateToState(candidate, { allowConflict: false });
      if (result.ok) applied += 1;
      else if (result.reason === "conflict") blocked += 1;
    });

    candidateConfirmArmed = null;
    if (applied) saveState();
    render();

    if (applied && blocked) {
      showToast("已确认 " + applied + " 条；" + blocked + " 条有冲突，保留给你单独确认。");
      return;
    }

    if (applied) {
      showToast("已确认 " + applied + " 条无冲突候选。");
      return;
    }

    showToast(blocked ? "没有可批量确认的无冲突候选。" : "没有待确认候选。");
  }

  function applyCandidateToState(candidate, options) {
    if (!candidate) return { ok: false, reason: "missing" };

    if (candidate.action === "cancel") {
      var cancelItem = findTimelineItem(candidate.matchId);
      if (!cancelItem) {
        discardCandidate(candidate.id);
        return { ok: true, reason: "stale" };
      }

      removeTimelineItem(candidate.matchId);
      discardCandidate(candidate.id);
      return { ok: true, item: cancelItem };
    }

    var item = candidateEvent(candidate);
    var conflict = candidateConflict(candidate, item);
    var allowConflict = options && options.allowConflict;

    if (conflict.level !== "none" && !allowConflict) {
      return { ok: false, reason: "conflict", conflict: conflict };
    }

    if (candidate.action === "reschedule") removeTimelineItem(candidate.matchId);
    state.events.push(item);
    state.selectedDate = rules.isoDate(item.start);
    discardCandidate(candidate.id);
    return { ok: true, item: item };
  }

  function applyCandidate(candidate) {
    if (!candidate) return;

    var dryRunItem = candidateEvent(candidate);
    var conflict = candidateConflict(candidate, dryRunItem);

    if (candidate.action !== "cancel" && conflict.level !== "none" && candidateConfirmArmed !== candidate.id) {
      candidateConfirmArmed = candidate.id;
      showToast("发现时间冲突，请再确认一次才会写入。");
      render();
      return;
    }

    var result = applyCandidateToState(candidate, { allowConflict: candidateConfirmArmed === candidate.id });
    candidateConfirmArmed = null;

    if (!result.ok) {
      showToast("这条候选暂时无法确认。");
      render();
      return;
    }

    saveState();
    if (candidate.action !== "cancel") activeView = "today";
    showToast(candidate.action === "cancel" ? "已确认取消，并从时间轴移除。" : candidate.action === "reschedule" ? "已确认改期。" : "已确认添加事件。");
    render();
  }

  function editCandidate(candidate) {
    if (!candidate) return;

    if (candidate.action === "cancel") {
      var existing = findTimelineItem(candidate.matchId);
      if (!existing) {
        showToast("原事件已经不在时间轴上。");
        return;
      }
      openEditor(existing);
      return;
    }

    openEditor(candidateEvent(candidate), { candidateId: candidate.id });
  }

  async function chooseObsidianVault() {
    if (!window.codexCalendarObsidian) {
      showToast("浏览器预览无法选择本地 Vault，同步时会生成 Markdown 下载。");
      return false;
    }

    try {
      settings.obsidian.dailyNotesDir = els.obsidianDailyDir.value.trim();
      await saveSettings();
      var result = await window.codexCalendarObsidian.chooseVault();

      if (!result || result.canceled) {
        showToast("未选择 Obsidian Vault。");
        return false;
      }

      settings = normalizeSettings(result.settings);
      renderDataView();
      showToast("Obsidian Vault 已设置。");
      return true;
    } catch (error) {
      console.warn("选择 Obsidian Vault 失败。", error);
      showToast("选择 Obsidian Vault 失败。");
      return false;
    }
  }

  async function syncSelectedDateToObsidian() {
    var markdown = obsidian.buildDailyMarkdown(state, state.selectedDate);

    if (!window.codexCalendarObsidian) {
      downloadMarkdown(markdown);
      showToast("已生成当天 Markdown。");
      return;
    }

    try {
      settings.obsidian.dailyNotesDir = els.obsidianDailyDir.value.trim();
      if (!settings.obsidian.vaultPath) {
        var picked = await chooseObsidianVault();
        if (!picked) return;
      } else {
        await saveSettings();
      }

      var result = await window.codexCalendarObsidian.syncDay({
        date: state.selectedDate,
        markdown: markdown,
        settings: settings
      });
      settings = normalizeSettings(result.settings);
      renderDataView();
      showToast("已同步到 Obsidian：" + result.path);
    } catch (error) {
      console.warn("同步 Obsidian 失败。", error);
      showToast(error && error.message ? error.message : "同步 Obsidian 失败。");
    }
  }

  async function openSelectedDateInObsidian() {
    if (!window.codexCalendarObsidian) {
      showToast("浏览器预览无法打开本地 Obsidian 文件。");
      return;
    }

    try {
      settings.obsidian.dailyNotesDir = els.obsidianDailyDir.value.trim();
      if (!settings.obsidian.vaultPath) {
        var picked = await chooseObsidianVault();
        if (!picked) return;
      } else {
        await saveSettings();
      }
      var result = await window.codexCalendarObsidian.openDay({
        date: state.selectedDate,
        settings: settings
      });
      showToast("已打开 Obsidian 笔记：" + result.path);
    } catch (error) {
      console.warn("打开 Obsidian 笔记失败。", error);
      showToast(error && error.message ? error.message : "打开 Obsidian 笔记失败。");
    }
  }

  function downloadMarkdown(markdown) {
    var blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    var link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = state.selectedDate + ".md";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  function resetData() {
    if (!resetArmed) {
      resetArmed = true;
      renderDataView();
      showToast("再点一次“确认重置”会恢复演示数据。");
      window.clearTimeout(resetData.timer);
      resetData.timer = window.setTimeout(function () {
        resetArmed = false;
        renderDataView();
      }, 4500);
      return;
    }

    window.clearTimeout(resetData.timer);
    resetArmed = false;
    state = ensureState(cloneSeed());
    saveState();
    activeView = "today";
    activePlanTab = rules.defaultPlanTab(new Date());
    showToast("已恢复为演示数据。");
    render();
  }

  function handleEditorChange() {
    if (deleteArmed) resetDeleteButton();
    refreshConflictPanel();
  }

  function addTask() {
    var title = els.taskInput.value.trim();
    if (!title) return;
    state.tasks.unshift({
      id: makeId("tsk"),
      type: "task",
      title: title,
      priority: "medium",
      estimatedMinutes: 30,
      tag: "任务",
      status: "planned",
      linkedTimeBlockIds: []
    });
    els.taskInput.value = "";
    saveState();
    showToast("任务已加入规划页，还没有进入时间轴。");
    render();
  }

  function addCommonTask() {
    var title = els.commonTaskTitle.value.trim();
    if (!title) return;
    state.commonTasks.unshift({
      id: makeId("tpl"),
      title: title,
      tag: els.commonTaskTag.value.trim() || "任务",
      priority: "medium",
      estimatedMinutes: Math.max(15, snapMinutes(Number(els.commonTaskMinutes.value) || 30))
    });
    els.commonTaskTitle.value = "";
    els.commonTaskTag.value = "";
    els.commonTaskMinutes.value = "";
    saveState();
    showToast("常用任务已保存，需要时可一键加入今天。");
    render();
  }

  function addTaskFromTemplate(template) {
    if (!template) return;
    state.tasks.unshift({
      id: makeId("tsk"),
      type: "task",
      title: template.title,
      priority: template.priority || "medium",
      estimatedMinutes: template.estimatedMinutes || 30,
      tag: template.tag || "任务",
      status: "planned",
      linkedTimeBlockIds: []
    });
    saveState();
    showToast("已把常用任务加入今天，还未绑定具体时间。");
    render();
  }

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.classList.add("active");
    window.clearTimeout(showToast.timer);
    showToast.timer = window.setTimeout(function () {
      els.toast.classList.remove("active");
    }, 2800);
  }

  function buildMeta(item) {
    var parts = [];
    if (item.location) parts.push(item.location);
    if (item.people && item.type === "event") parts.push(item.people);
    if (item.tag) parts.push(item.tag);
    if (item.type === "timeBlock") parts.push(item.lockLevel === "locked" ? "锁定时间块" : "时间块");
    return parts.join(" · ");
  }

  function buildDensityBars(count) {
    var html = "";
    var visible = Math.min(count, 6);
    for (var index = 0; index < visible; index += 1) {
      html += '<i style="height:' + (8 + index * 4) + 'px"></i>';
    }
    return html;
  }

  function minuteToTop(minutes) {
    return ((minutes - TIMELINE_START) / TIMELINE_SPAN) * 100;
  }

  function minuteToHeight(minutes) {
    return (minutes / TIMELINE_SPAN) * els.timelineCanvas.clientHeight;
  }

  function snapMinutes(minutes) {
    return Math.round(minutes / 15) * 15;
  }

  function ceilSnapMinutes(minutes) {
    return Math.ceil(minutes / 15) * 15;
  }

  function clampMinutes(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  function minutesToTimeValue(minutes) {
    return pad(Math.floor(minutes / 60)) + ":" + pad(minutes % 60);
  }

  function formatDateTitle(dateText) {
    var date = parseDate(dateText);
    return date.getFullYear() + "年" + (date.getMonth() + 1) + "月" + date.getDate() + "日";
  }

  function monthTitle(dateText) {
    var date = parseDate(dateText);
    return date.getFullYear() + "年" + (date.getMonth() + 1) + "月";
  }

  function parseDate(dateText) {
    var parts = dateText.split("-").map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function toDateText(date) {
    return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate());
  }

  function isLocalDate(date, dateText) {
    return toDateText(date) === dateText;
  }

  function pad(value) {
    return String(value).padStart(2, "0");
  }

  function makeId(prefix) {
    return prefix + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
  }

  function tagTone(tag) {
    if (/RA|课程/.test(tag || "")) return "jade";
    if (/面试|实习/.test(tag || "")) return "peony";
    if (/求职|任务/.test(tag || "")) return "iris";
    return "gold";
  }

  function priorityText(priority) {
    if (priority === "high") return "高优先级";
    if (priority === "low") return "低优先级";
    return "中优先级";
  }

  function escapeHtml(value) {
    return String(value || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  renderViewNav();
  bindEvents();
  render();
  setShellOpen(false);
  window.setInterval(renderLauncher, 30000);
})();
