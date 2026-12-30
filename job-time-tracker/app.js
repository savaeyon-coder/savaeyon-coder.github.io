/* Job Time Tracker - UI wiring. */
(function () {
  "use strict";
  var C = window.TrackerCore;
  var KEY = "job-time-tracker:v1";
  var state = C.deserialize(safeGet());

  function safeGet() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function save() { try { localStorage.setItem(KEY, C.serialize(state)); } catch (e) { msg("Could not save to local storage."); } }
  function $(id) { return document.getElementById(id); }
  function msg(text) { $("message").textContent = text || ""; }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function money(n) { return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

  function jobOptions(select) {
    var current = select.value;
    select.innerHTML = state.jobs.map(function (j) {
      return '<option value="' + esc(j.id) + '">' + esc(j.name) + (j.client ? " - " + esc(j.client) : "") + "</option>";
    }).join("");
    if (state.jobs.some(function (j) { return j.id === current; })) select.value = current;
  }

  function renderJobs() {
    var el = $("jobs");
    if (!state.jobs.length) { el.innerHTML = '<p class="empty">No jobs yet. Add your first job above.</p>'; return; }
    el.innerHTML = "<table><thead><tr><th>Job</th><th>Client</th><th class=\"num\">Rate/h</th><th></th></tr></thead><tbody>" +
      state.jobs.map(function (j) {
        return "<tr><td>" + esc(j.name) + "</td><td>" + esc(j.client) + "</td><td class=\"num\">" + (j.rate ? money(j.rate) : "-") +
          "</td><td><button class=\"danger\" data-del-job=\"" + esc(j.id) + "\">Delete</button></td></tr>";
      }).join("") + "</tbody></table>";
  }

  function renderSummary() {
    var rows = C.summary(state);
    var el = $("summary");
    if (!rows.length) { el.innerHTML = '<p class="empty">Nothing to summarise yet.</p>'; return; }
    var totalH = 0, totalV = 0;
    var body = rows.map(function (r) {
      totalH += r.hours; totalV += r.value;
      return "<tr><td>" + esc(r.name) + "</td><td>" + esc(r.client) + "</td><td class=\"num\">" + C.formatDuration(r.ms) +
        "</td><td class=\"num\">" + r.hours.toFixed(2) + "</td><td class=\"num\">" + (r.rate ? money(r.value) : "-") + "</td></tr>";
    }).join("");
    el.innerHTML = "<table><thead><tr><th>Job</th><th>Client</th><th class=\"num\">Time</th><th class=\"num\">Hours</th><th class=\"num\">Value</th></tr></thead><tbody>" +
      body + "</tbody><tfoot><tr><th>Total</th><th></th><th></th><th class=\"num\">" + totalH.toFixed(2) + "</th><th class=\"num\">" + money(totalV) + "</th></tr></tfoot></table>";
  }

  function renderEntries() {
    var el = $("entries");
    if (!state.entries.length) { el.innerHTML = '<p class="empty">No time entries yet.</p>'; return; }
    var jobs = {};
    state.jobs.forEach(function (j) { jobs[j.id] = j; });
    var list = state.entries.slice().sort(function (a, b) { return b.start - a.start; });
    el.innerHTML = "<table><thead><tr><th>Date</th><th>Job</th><th class=\"num\">Duration</th><th>Note</th><th></th></tr></thead><tbody>" +
      list.map(function (e) {
        var j = jobs[e.jobId] || { name: "?" };
        return "<tr><td>" + C.localDate(e.start) + "</td><td>" + esc(j.name) + "</td><td class=\"num\">" + C.formatDuration(C.durationMs(e)) +
          "</td><td>" + esc(e.note) + "</td><td><button class=\"danger\" data-del-entry=\"" + esc(e.id) + "\">Delete</button></td></tr>";
      }).join("") + "</tbody></table>";
  }

  function renderTimer() {
    var running = !!state.running;
    $("start-btn").disabled = running || !state.jobs.length;
    $("stop-btn").disabled = !running;
    $("timer-job").disabled = running;
    if (running) {
      $("timer-job").value = state.running.jobId;
      var s = Math.max(0, Math.floor((Date.now() - state.running.startedAt) / 1000));
      $("elapsed").textContent = Math.floor(s / 3600) + "h " + String(Math.floor(s / 60) % 60).padStart(2, "0") + "m " + String(s % 60).padStart(2, "0") + "s";
    } else {
      $("elapsed").textContent = "0h 00m 00s";
    }
  }

  function render() {
    jobOptions($("timer-job"));
    jobOptions($("manual-job"));
    renderJobs();
    renderSummary();
    renderEntries();
    renderTimer();
  }

  function guard(fn) {
    return function (ev) {
      try { msg(""); fn(ev); save(); render(); }
      catch (e) { msg(e.message); }
    };
  }

  $("job-form").addEventListener("submit", guard(function (ev) {
    ev.preventDefault();
    C.addJob(state, $("job-name").value, $("job-client").value, $("job-rate").value);
    ev.target.reset();
  }));

  $("start-btn").addEventListener("click", guard(function () { C.startTimer(state, $("timer-job").value); }));
  $("stop-btn").addEventListener("click", guard(function () { C.stopTimer(state, $("timer-note").value); $("timer-note").value = ""; }));

  $("manual-form").addEventListener("submit", guard(function (ev) {
    ev.preventDefault();
    C.addManualEntry(state, $("manual-job").value, $("manual-date").value, $("manual-minutes").value, $("manual-note").value);
    $("manual-minutes").value = ""; $("manual-note").value = "";
  }));

  document.addEventListener("click", function (ev) {
    var t = ev.target;
    if (t.dataset && t.dataset.delJob) {
      var job = state.jobs.filter(function (j) { return j.id === t.dataset.delJob; })[0];
      if (job && confirm('Delete job "' + job.name + '" and all its time entries?')) { C.removeJob(state, job.id); save(); render(); }
    }
    if (t.dataset && t.dataset.delEntry) { C.removeEntry(state, t.dataset.delEntry); save(); render(); }
  });

  function download(filename, text, type) {
    var blob = new Blob([text], { type: type });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 0);
  }

  $("export-csv").addEventListener("click", function () { download("time-entries.csv", C.toCSV(state), "text/csv;charset=utf-8"); });
  $("export-json").addEventListener("click", function () { download("job-time-tracker-backup.json", JSON.stringify(state, null, 2), "application/json"); });
  $("import-json").addEventListener("change", function (ev) {
    var file = ev.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      var restored = C.deserialize(String(reader.result));
      if (!restored.jobs.length && !restored.entries.length) { msg("This file does not look like a backup."); return; }
      if (confirm("Replace current data with this backup?")) { state = restored; save(); render(); msg(""); }
    };
    reader.readAsText(file);
    ev.target.value = "";
  });

  $("manual-date").value = C.localDate(Date.now());
  setInterval(renderTimer, 1000);
  render();
})();
