/* Job Time Tracker - pure logic, no DOM. Works in the browser and in Node. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.TrackerCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function emptyState() {
    return { version: 1, jobs: [], entries: [], running: null };
  }

  function cleanName(value, field) {
    const s = String(value == null ? "" : value).trim();
    if (!s) throw new Error(field + " is required");
    if (s.length > 80) throw new Error(field + " is too long (max 80 characters)");
    return s;
  }

  function parseRate(value) {
    if (value === "" || value == null) return 0;
    const n = Number(String(value).replace(",", "."));
    if (!Number.isFinite(n) || n < 0) throw new Error("Hourly rate must be a positive number");
    return Math.round(n * 100) / 100;
  }

  function addJob(state, name, client, rate) {
    const job = { id: uid(), name: cleanName(name, "Job name"), client: String(client || "").trim().slice(0, 80), rate: parseRate(rate) };
    state.jobs.push(job);
    return job;
  }

  function removeJob(state, jobId) {
    if (state.running && state.running.jobId === jobId) state.running = null;
    state.jobs = state.jobs.filter((j) => j.id !== jobId);
    state.entries = state.entries.filter((e) => e.jobId !== jobId);
  }

  function startTimer(state, jobId, now) {
    if (!state.jobs.some((j) => j.id === jobId)) throw new Error("Unknown job");
    if (state.running) throw new Error("A timer is already running. Stop it first.");
    state.running = { jobId: jobId, startedAt: now == null ? Date.now() : now };
    return state.running;
  }

  function stopTimer(state, note, now) {
    if (!state.running) throw new Error("No timer is running");
    const end = now == null ? Date.now() : now;
    const entry = {
      id: uid(),
      jobId: state.running.jobId,
      start: state.running.startedAt,
      end: Math.max(end, state.running.startedAt),
      note: String(note || "").trim().slice(0, 200),
    };
    state.entries.push(entry);
    state.running = null;
    return entry;
  }

  function addManualEntry(state, jobId, dateStr, minutes, note) {
    if (!state.jobs.some((j) => j.id === jobId)) throw new Error("Unknown job");
    const mins = Number(String(minutes).replace(",", "."));
    if (!Number.isFinite(mins) || mins <= 0) throw new Error("Minutes must be greater than 0");
    if (mins > 24 * 60) throw new Error("A single entry cannot exceed 24 hours");
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ""));
    if (!m) throw new Error("Date must be YYYY-MM-DD");
    const start = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 9, 0, 0, 0).getTime();
    if (Number.isNaN(start)) throw new Error("Invalid date");
    const entry = { id: uid(), jobId: jobId, start: start, end: start + Math.round(mins * 60000), note: String(note || "").trim().slice(0, 200) };
    state.entries.push(entry);
    return entry;
  }

  function removeEntry(state, entryId) {
    state.entries = state.entries.filter((e) => e.id !== entryId);
  }

  function durationMs(entry) {
    return Math.max(0, entry.end - entry.start);
  }

  function formatDuration(ms) {
    const totalMinutes = Math.round(ms / 60000);
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    return h + "h " + String(m).padStart(2, "0") + "m";
  }

  function hours(ms) {
    return Math.round((ms / 3600000) * 100) / 100;
  }

  function summary(state) {
    return state.jobs.map(function (job) {
      const ms = state.entries.filter((e) => e.jobId === job.id).reduce((acc, e) => acc + durationMs(e), 0);
      const h = hours(ms);
      return { jobId: job.id, name: job.name, client: job.client, ms: ms, hours: h, rate: job.rate, value: Math.round(h * job.rate * 100) / 100 };
    });
  }

  function csvEscape(value) {
    const s = String(value == null ? "" : value);
    return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function localDate(ts) {
    const d = new Date(ts);
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function localTime(ts) {
    const d = new Date(ts);
    return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  }

  function toCSV(state) {
    const jobs = {};
    state.jobs.forEach((j) => (jobs[j.id] = j));
    const rows = [["date", "start", "end", "job", "client", "minutes", "hours", "note"]];
    state.entries
      .slice()
      .sort((a, b) => a.start - b.start)
      .forEach(function (e) {
        const job = jobs[e.jobId] || { name: "", client: "" };
        const ms = durationMs(e);
        rows.push([localDate(e.start), localTime(e.start), localTime(e.end), job.name, job.client, Math.round(ms / 60000), hours(ms).toFixed(2), e.note]);
      });
    return rows.map((r) => r.map(csvEscape).join(",")).join("\n") + "\n";
  }

  function serialize(state) {
    return JSON.stringify(state);
  }

  function deserialize(text) {
    if (!text) return emptyState();
    try {
      const data = JSON.parse(text);
      const s = emptyState();
      if (Array.isArray(data.jobs)) s.jobs = data.jobs.filter((j) => j && j.id && typeof j.name === "string");
      if (Array.isArray(data.entries)) s.entries = data.entries.filter((e) => e && e.id && Number.isFinite(e.start) && Number.isFinite(e.end));
      if (data.running && data.running.jobId && Number.isFinite(data.running.startedAt)) s.running = data.running;
      return s;
    } catch (e) {
      return emptyState();
    }
  }

  return {
    emptyState: emptyState,
    addJob: addJob,
    removeJob: removeJob,
    startTimer: startTimer,
    stopTimer: stopTimer,
    addManualEntry: addManualEntry,
    removeEntry: removeEntry,
    durationMs: durationMs,
    formatDuration: formatDuration,
    hours: hours,
    summary: summary,
    toCSV: toCSV,
    serialize: serialize,
    deserialize: deserialize,
    localDate: localDate,
  };
});
