(() => {
  function dateInDays(days) {
    const date = new Date();
    date.setDate(date.getDate() + days);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  const labels = {
    schedule: "Medication schedule",
    confirmations: "Dose confirmation status",
    stock: "Medicine stock levels",
    appointments: "Appointment details",
    records: "Medical record details",
  };
  const state = {
    patient: { name: "Arun Sharma", nickname: "Arun", relationship: "Dad" },
    consent: ["schedule", "confirmations", "stock"],
    members: [
      { id: "maya", name: "Maya Sharma", email: "Signed in as you", role: "Primary caregiver", status: "active", initials: "MS", color: "peach" },
      { id: "rohan", name: "Rohan Sharma", email: "rohan@example.invalid", role: "Family member", status: "active", initials: "RS", color: "lilac" },
      { id: "priya", name: "Priya Sharma", email: "priya@example.invalid", role: "Secondary caregiver", status: "active", initials: "PS", color: "" },
      { id: "anita", name: "Anita Sharma", email: "anita@example.invalid", role: "Secondary caregiver", status: "pending", initials: "AS", color: "" },
    ],
    medicines: [
      { id: "vitamin-d3", name: "Vitamin D3", dose: "1 capsule", instructions: "After breakfast", times: ["08:00"], start: "2025-03-01", end: "", stock: 20, threshold: 7, unitsPerDose: 1, photo: "", active: true, color: "" },
      { id: "metformin", name: "Metformin", dose: "500 mg", instructions: "With lunch", times: ["13:00"], start: "2025-03-01", end: "", stock: 42, threshold: 10, unitsPerDose: 1, photo: "", active: true, color: "thumb-blue" },
      { id: "amlodipine", name: "Amlodipine", dose: "5 mg", instructions: "After dinner", times: ["20:00"], start: "2025-03-01", end: "", stock: 23, threshold: 7, unitsPerDose: 1, photo: "", active: true, color: "thumb-lilac" },
    ],
    medicineFilter: "active",
    doseEvents: {},
    scheduleVersions: {},
    scheduleHistory: {},
    history: [],
    reminderSettings: { graceMinutes: 30, notifyCaregivers: true, recipientIds: ["priya"] },
    caregiverAlerts: [],
    stockTransactions: [],
    stockAlerts: [],
    stockLowActive: {},
    stockAlertSettings: { notifyCaregivers: true, recipientIds: ["priya"] },
    appointments: [
      { id: "sample-visit", provider: "Dr. Meera Nair", clinic: "City Care Clinic", date: dateInDays(4), time: "10:30", location: "12 Lake Road, Bengaluru", notes: "Bring the current prescription.", reminder: "60", status: "scheduled" },
    ],
    records: [
      { id: "record-lab-sample", title: "Routine blood work", category: "Lab result", date: dateInDays(-18), provider: "City Care Diagnostics", notes: "Sample record — no document attached.", fileName: "", fileUrl: "" },
      { id: "record-visit-sample", title: "Cardiology visit summary", category: "Visit summary", date: dateInDays(-52), provider: "Dr. Meera Nair", notes: "Sample record — bring questions to the next visit.", fileName: "", fileUrl: "" },
    ],
    recordFilter: "all",
    recordSearch: "",
    appointmentFilter: "upcoming",
    appointmentReminderStatus: {},
    appointmentReminderLog: [],
    activityFilter: "all",
  };
  state.stockLowActive = Object.fromEntries(state.medicines.map((medicine) => [medicine.id, medicine.stock <= medicine.threshold]));

  const byId = (id) => document.getElementById(id);
  const memberList = byId("member-list");
  const countLabel = byId("member-count");
  const toast = byId("toast");
  let toastTimer;
  let editingMedicineId = null;
  let draftPhotoUrl = "";
  let stockAdjustMedicineId = null;
  let editingAppointmentId = null;
  const alertTimers = new Map();
  const escalationTimers = new Map();
  const appointmentTimers = new Map();

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  }

  function getDoseEvents() {
    const today = localToday();
    return state.medicines
      .filter((medicine) => medicine.active && medicine.start <= today && (!medicine.end || medicine.end >= today))
      .flatMap((medicine) => [...new Set(medicine.times)].map((time) => {
        const versionKey = `${medicine.id}:${today}:${time}`;
        const version = state.scheduleVersions[versionKey] || 0;
        const id = `${medicine.id}-${today}-${time}-v${version}`;
        const archivedReport = state.scheduleHistory[versionKey];
        if (!state.doseEvents[id] && archivedReport && ["reported_taken", "reported_not_taken"].includes(archivedReport.status)) {
          state.doseEvents[id] = { ...archivedReport };
        }
        return { id, date: today, time, scheduledAt: new Date(`${today}T${time}:00`), medicine };
      }))
      .sort((left, right) => left.time.localeCompare(right.time) || left.medicine.name.localeCompare(right.medicine.name));
  }

  function getDoseState(id) {
    if (!state.doseEvents[id]) state.doseEvents[id] = { status: "pending" };
    return state.doseEvents[id];
  }

  function displayTimestamp(timestamp) {
    if (!timestamp) return "";
    return new Date(timestamp).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }

  function addHistory(message, timestamp = new Date().toISOString()) {
    state.history.unshift({ message, timestamp, category: activityCategory(message) });
    state.history = state.history.slice(0, 100);
    renderReminderHistory();
    renderActivity();
  }

  function activityCategory(message) {
    if (/appointment|visit|provider/i.test(message)) return "Appointments";
    if (/medical record|prescription|lab result/i.test(message)) return "Records";
    if (/stock|refill|quantity|counted/i.test(message)) return "Stock";
    if (/consent|sharing|access|invitation|caregiver|family/i.test(message)) return "Family & consent";
    return "Medication";
  }

  function renderActivity() {
    const all = state.history.map((entry) => ({ ...entry, category: entry.category || activityCategory(entry.message) }));
    const filtered = all.filter((entry) => state.activityFilter === "all" || entry.category === state.activityFilter);
    byId("activity-count").textContent = filtered.length + " " + (filtered.length === 1 ? "activity" : "activities") + (filtered.length !== all.length ? " of " + all.length : "");
    const entries = filtered.map((entry) => {
      const date = new Date(entry.timestamp);
      const dateLabel = date.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
      return '<li class="activity-entry"><span class="activity-marker" aria-hidden="true"></span><div class="activity-entry-content"><div class="activity-entry-top"><span class="activity-category">' + escapeHTML(entry.category) + '</span><time datetime="' + escapeHTML(entry.timestamp) + '">' + escapeHTML(dateLabel) + '</time></div><p>' + escapeHTML(entry.message) + '</p></div></li>';
    });
    byId("activity-list").innerHTML = entries.length ? '<ol class="activity-timeline">' + entries.join("") + '</ol>' : '<div class="activity-empty"><strong>' + (all.length ? "No matching activity" : "Nothing here yet") + '</strong><p>' + (all.length ? "Choose another filter to see more activity." : "Medication reports, stock updates, appointment changes, and sharing updates will appear here.") + '</p></div>';
  }

  function renderReminderHistory() {
    const list = byId("reminder-history");
    if (!state.history.length) {
      list.innerHTML = '<p class="history-empty">No reminder activity yet. Reports and browser alert delivery will appear here.</p>';
      return;
    }
    list.innerHTML = `<ul class="history-list">${state.history.slice(0, 12).map((entry) => `<li><span class="history-dot" aria-hidden="true"></span><span>${escapeHTML(entry.message)}</span><time>${escapeHTML(displayTimestamp(entry.timestamp))}</time></li>`).join("")}</ul>`;
  }

  function eligibleCaregivers() {
    if (!state.consent.includes("confirmations")) return [];
    return state.members.filter((member) => member.id !== "maya" && member.status === "active" && ["Primary caregiver", "Secondary caregiver"].includes(member.role));
  }

  function renderFollowupSettings() {
    byId("grace-period").value = String(state.reminderSettings.graceMinutes);
    const recipients = eligibleCaregivers();
    const toggle = byId("caregiver-alert-toggle");
    toggle.checked = state.reminderSettings.notifyCaregivers;
    toggle.disabled = recipients.length === 0;
    byId("caregiver-recipients").innerHTML = recipients.length ? recipients.map((member) => `<label class="recipient-option"><input type="checkbox" name="caregiver-recipient" value="${escapeHTML(member.id)}" ${state.reminderSettings.recipientIds.includes(member.id) ? "checked" : ""} /><span>${escapeHTML(member.name)}</span></label>`).join("") : `<p class="recipient-empty">${state.consent.includes("confirmations") ? "No active caregiver is available for an alert." : "Caregiver alerts are unavailable because confirmation sharing is not currently approved."}</p>`;
    const selected = recipients.filter((member) => state.reminderSettings.recipientIds.includes(member.id));
    const alertCopy = !state.reminderSettings.notifyCaregivers ? "caregiver alerts are off" : selected.length ? `alert ${selected.length === 1 ? "goes" : "go"} to ${selected.map((member) => member.name).join(", ")}` : "no caregiver recipient is selected";
    byId("followup-state").textContent = `After ${state.reminderSettings.graceMinutes} minutes without a report, the dose stays “Unconfirmed”; ${alertCopy}. Settings only work while this preview stays open. No remote alert is sent.`;
  }

  function renderCaregiverAlerts() {
    const container = byId("caregiver-alerts");
    const openCount = state.caregiverAlerts.filter((alert) => !alert.resolvedAt).length;
    byId("alert-count").textContent = `${openCount} open · ${state.caregiverAlerts.length} total`;
    if (!state.caregiverAlerts.length) {
      container.innerHTML = '<p class="alerts-empty">No caregiver alerts yet. An alert appears here only after a dose remains unconfirmed for the grace period.</p>';
      return;
    }
    const visibleAlerts = [...state.caregiverAlerts].reverse().slice(0, 8);
    container.innerHTML = `<div class="caregiver-alert-list">${visibleAlerts.map((alert) => {
      const resolved = Boolean(alert.resolvedAt);
      const status = resolved ? `${escapeHTML(alert.resolution)} at ${escapeHTML(displayTimestamp(alert.resolvedAt))}` : alert.acknowledgedAt ? `Acknowledged by ${escapeHTML(alert.acknowledgedBy)} at ${escapeHTML(displayTimestamp(alert.acknowledgedAt))}` : `Sent at ${escapeHTML(displayTimestamp(alert.sentAt))} to ${escapeHTML(alert.recipientNames.join(", "))}`;
      const action = !resolved && !alert.acknowledgedAt ? `<button class="alert-ack" type="button" data-alert-ack="${escapeHTML(alert.id)}">Acknowledge</button>` : `<span class="alert-ack-status">${resolved ? "Resolved" : "Acknowledged"}</span>`;
      return `<article class="caregiver-alert-card ${resolved ? "is-resolved" : ""}" data-alert-id="${escapeHTML(alert.id)}"><span class="alert-symbol" aria-hidden="true">${resolved ? "✓" : "!"}</span><span class="alert-copy"><strong>${escapeHTML(alert.medicineName)} · Unconfirmed dose</strong><small>${status}</small></span>${action}</article>`;
    }).join("")}</div>`;
  }

  function eligibleStockCaregivers() {
    if (!state.consent.includes("stock")) return [];
    return state.members.filter((member) => member.id !== "maya" && member.status === "active" && ["Primary caregiver", "Secondary caregiver"].includes(member.role));
  }

  function renderStockUI() {
    const eligible = eligibleStockCaregivers();
    const toggle = byId("stock-alert-toggle");
    toggle.checked = state.stockAlertSettings.notifyCaregivers && eligible.length > 0;
    toggle.disabled = !eligible.length;
    byId("stock-recipients").innerHTML = eligible.length ? eligible.map((member) => `<label class="recipient-option"><input type="checkbox" name="stock-recipient" value="${escapeHTML(member.id)}" ${state.stockAlertSettings.recipientIds.includes(member.id) ? "checked" : ""} /><span>${escapeHTML(member.name)}</span></label>`).join("") : `<p class="recipient-empty">${state.consent.includes("stock") ? "No active caregiver is available for a refill alert." : "Caregiver refill alerts need Arun’s stock sharing consent."}</p>`;
    const alertContainer = byId("stock-alerts");
    if (!state.stockAlerts.length) {
      alertContainer.innerHTML = '<p class="stock-alert-empty">No refill alerts yet. Alerts appear when stock reaches the configured threshold.</p>';
    } else {
      const alerts = [...state.stockAlerts].reverse().slice(0, 6);
      alertContainer.innerHTML = `<div class="stock-alert-list">${alerts.map((alert) => {
        const resolved = Boolean(alert.resolvedAt);
        const status = resolved ? `${escapeHTML(alert.resolution)} at ${escapeHTML(displayTimestamp(alert.resolvedAt))}` : alert.acknowledgedAt ? `Acknowledged by ${escapeHTML(alert.acknowledgedBy)} at ${escapeHTML(displayTimestamp(alert.acknowledgedAt))}` : alert.recipientNames.length ? `Created at ${escapeHTML(displayTimestamp(alert.createdAt))} for ${escapeHTML(alert.recipientNames.join(", "))} · preview only` : `Low stock shown in this preview at ${escapeHTML(displayTimestamp(alert.createdAt))}; no caregiver recipient selected`;
        const action = !resolved && !alert.acknowledgedAt && alert.recipientNames.length ? `<button class="alert-ack" type="button" data-stock-alert-ack="${escapeHTML(alert.id)}">Acknowledge</button>` : `<span class="alert-ack-status">${resolved ? "Resolved" : alert.acknowledgedAt ? "Acknowledged" : "Local alert"}</span>`;
        return `<article class="stock-alert-card ${resolved ? "is-resolved" : ""}" data-stock-alert-id="${escapeHTML(alert.id)}"><span class="stock-alert-symbol" aria-hidden="true">${resolved ? "✓" : "!"}</span><span class="alert-copy"><strong>${escapeHTML(alert.medicineName)} is at or below its refill threshold</strong><small>${status}</small></span>${action}</article>`;
      }).join("")}</div>`;
    }
    const transactions = [...state.stockTransactions];
    byId("stock-transaction-count").textContent = `${transactions.length} ${transactions.length === 1 ? "transaction" : "transactions"}`;
    byId("stock-transactions").innerHTML = transactions.length ? `<ul class="stock-transaction-list">${transactions.map((transaction) => {
      const reason = transaction.delta === transaction.requestedDelta ? transaction.reason : `${transaction.reason} · ${Math.abs(transaction.requestedDelta)} requested; ${Math.abs(transaction.delta)} applied`;
      return `<li><span class="transaction-change ${transaction.delta < 0 ? "negative" : transaction.delta > 0 ? "positive" : "neutral"}">${transaction.delta > 0 ? "+" : ""}${transaction.delta}</span><span class="transaction-info"><strong>${escapeHTML(transaction.medicineName)} · ${escapeHTML(transaction.type)}</strong><small>${escapeHTML(reason)} · ${escapeHTML(transaction.actor)} · ${escapeHTML(displayTimestamp(transaction.timestamp))}</small></span><span class="transaction-totals">${transaction.previous} → ${transaction.next}</span></li>`;
    }).join("")}</ul>` : '<p class="stock-transaction-empty">Stock changes and dose report deductions will appear here.</p>';
  }

  function createStockAlert(medicine, timestamp = new Date().toISOString()) {
    const eligible = state.stockAlertSettings.notifyCaregivers
      ? eligibleStockCaregivers().filter((member) => state.stockAlertSettings.recipientIds.includes(member.id))
      : [];
    const alert = {
      id: `${medicine.id}-stock-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      medicineId: medicine.id,
      medicineName: medicine.name,
      createdAt: timestamp,
      recipientNames: eligible.map((member) => member.name),
      acknowledgedAt: "",
      acknowledgedBy: "",
      resolvedAt: "",
      resolution: "",
    };
    state.stockAlerts.push(alert);
    const text = alert.recipientNames.length ? `Refill alert created for ${medicine.name}; preview recipient: ${alert.recipientNames.join(", ")}.` : `Low-stock status recorded for ${medicine.name}; no caregiver alert was sent.`;
    addHistory(text, timestamp);
    if (alert.recipientNames.length) {
      showToast(`${medicine.name} reached its refill threshold. A caregiver preview alert was created.`);
      if ("Notification" in window && Notification.permission === "granted") {
        try { new Notification("Tablet Time · Refill reminder", { body: `${medicine.name} has ${medicine.stock} stock units, at or below its refill threshold.` }); } catch { /* The in-app alert remains available. */ }
      }
    }
    renderStockUI();
    return alert;
  }

  function resolveStockAlertsForMedicine(medicine, resolution, timestamp = new Date().toISOString()) {
    state.stockLowActive[medicine.id] = false;
    state.stockAlerts.forEach((alert) => {
      if (alert.medicineId === medicine.id && !alert.resolvedAt) {
        alert.resolvedAt = timestamp;
        alert.resolution = resolution;
        addHistory(`${medicine.name}: refill alert resolved — ${resolution.toLowerCase()}.`, timestamp);
      }
    });
  }

  function evaluateStockThreshold(medicine, previousStock, previousThreshold = medicine.threshold, timestamp = new Date().toISOString()) {
    const wasLow = previousStock <= previousThreshold;
    const isLow = medicine.stock <= medicine.threshold;
    if (!isLow) {
      resolveStockAlertsForMedicine(medicine, "Stock is above the refill threshold", timestamp);
      return;
    }
    if (!state.stockLowActive[medicine.id] && !wasLow) createStockAlert(medicine, timestamp);
    state.stockLowActive[medicine.id] = true;
  }

  function recordStockTransaction(medicine, requestedDelta, details = {}) {
    if (details.referenceId && state.stockTransactions.some((transaction) => transaction.referenceId === details.referenceId)) return null;
    const previous = medicine.stock;
    const previousThreshold = details.previousThreshold ?? medicine.threshold;
    const next = Math.max(0, previous + requestedDelta);
    const delta = next - previous;
    medicine.stock = next;
    const transaction = {
      id: `stock-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      referenceId: details.referenceId || "",
      medicineId: medicine.id,
      medicineName: medicine.name,
      previous,
      next,
      delta,
      requestedDelta,
      type: details.type || "Adjustment",
      reason: details.reason || "User-reported adjustment",
      actor: details.actor || "Maya Sharma",
      timestamp: details.timestamp || new Date().toISOString(),
    };
    state.stockTransactions.unshift(transaction);
    evaluateStockThreshold(medicine, previous, previousThreshold, transaction.timestamp);
    return transaction;
  }

  function appointmentDateTime(appointment) {
    return new Date(`${appointment.date}T${appointment.time}:00`);
  }

  function appointmentReminderAt(appointment) {
    if (appointment.reminder === "none") return null;
    return new Date(appointmentDateTime(appointment).getTime() - Number(appointment.reminder) * 60 * 1000);
  }

  function reminderPreferenceLabel(value) {
    return ({ "0": "At appointment time", "30": "30 minutes before", "60": "1 hour before", "1440": "1 day before", none: "No reminder" })[value] || "No reminder";
  }

  function renderAppointmentReminderLog() {
    const container = byId("appointment-reminder-log");
    if (!state.appointmentReminderLog.length) {
      container.innerHTML = '<p class="appointment-log-empty">No appointment reminders have fired in this preview.</p>';
      return;
    }
    container.innerHTML = `<ul class="history-list">${state.appointmentReminderLog.slice(0, 8).map((entry) => `<li><span class="history-dot" aria-hidden="true"></span><span>${escapeHTML(entry.message)} · ${escapeHTML(entry.channel)}</span><time>${escapeHTML(displayTimestamp(entry.timestamp))}</time></li>`).join("")}</ul>`;
  }

  function renderAppointments() {
    const now = Date.now();
    const historyView = state.appointmentFilter === "history";
    const upcoming = state.appointments.filter((appointment) => appointment.status === "scheduled" && appointmentDateTime(appointment).getTime() >= now);
    const pastAndCancelled = state.appointments.filter((appointment) => appointment.status === "cancelled" || appointmentDateTime(appointment).getTime() < now);
    const items = historyView ? [...pastAndCancelled].sort((a, b) => appointmentDateTime(b) - appointmentDateTime(a)) : [...upcoming].sort((a, b) => appointmentDateTime(a) - appointmentDateTime(b));
    byId("appointment-list-summary").textContent = `Appointments for ${state.patient.nickname || state.patient.name}`;
    byId("appointment-list-title").textContent = historyView ? "Past & cancelled visits" : "Upcoming visits";
    byId("appointment-list").innerHTML = items.length ? items.map((appointment) => {
      const start = appointmentDateTime(appointment);
      const reminderStatus = state.appointmentReminderStatus[appointment.id];
      const status = appointment.status === "cancelled" ? "Cancelled" : start.getTime() < now ? "Past" : "Upcoming";
      const statusClass = appointment.status === "cancelled" ? "cancelled" : start.getTime() < now ? "past" : "";
      const month = start.toLocaleDateString("en", { month: "short" }).toUpperCase();
      const day = start.toLocaleDateString("en", { day: "numeric" });
      const reminderCopy = reminderStatus ? `${reminderStatus.channel} reminder delivered at ${displayTimestamp(reminderStatus.sentAt)}` : `Reminder · ${reminderPreferenceLabel(appointment.reminder)}`;
      const actions = appointment.status === "scheduled" && start.getTime() >= now ? `<div class="appointment-card-actions"><button class="secondary-button" type="button" data-appointment-action="edit">Edit</button><button class="revoke-button" type="button" data-appointment-action="cancel">Cancel appointment</button></div>` : "";
      const location = appointment.location ? `<span><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M16 8.5c0 4.5-6 9-6 9s-6-4.5-6-9a6 6 0 1 1 12 0Z"/><circle cx="10" cy="8.5" r="2"/></svg>${escapeHTML(appointment.location)}</span>` : "";
      const notes = appointment.notes ? `<p class="appointment-note">${escapeHTML(appointment.notes)}</p>` : "";
      return `<article class="appointment-card" data-appointment-id="${escapeHTML(appointment.id)}"><span class="appointment-date-tile" aria-label="${escapeHTML(start.toLocaleDateString("en", { month: "long", day: "numeric", year: "numeric" }))}"><small>${month}</small><strong>${day}</strong></span><div class="appointment-main"><div class="appointment-titleline"><h3>${escapeHTML(appointment.provider)}</h3><span class="appointment-status ${statusClass}">${status}</span></div><p class="appointment-clinic">${escapeHTML(appointment.clinic || "Provider visit")}</p><div class="appointment-meta"><span><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.5"/><path d="M10 5.5V10l3 2"/></svg>${escapeHTML(formatTime(appointment.time))}</span>${location}</div>${notes}<span class="appointment-reminder-label">${escapeHTML(reminderCopy)}</span></div>${actions}</article>`;
    }).join("") : `<div class="appointment-empty"><strong>${historyView ? "No past or cancelled visits" : "No upcoming appointments"}</strong><p>${historyView ? "Past and cancelled visits will appear here." : "Add an appointment to keep the date and reminder details together."}</p></div>`;
    renderAppointmentReminderLog();
    scheduleAppointmentReminders();
  }

  function scheduleAppointmentReminders() {
    appointmentTimers.forEach((timer) => clearTimeout(timer));
    appointmentTimers.clear();
    const maxDelay = 2147480000;
    state.appointments.forEach((appointment) => {
      if (appointment.status !== "scheduled" || appointment.reminder === "none" || state.appointmentReminderStatus[appointment.id]) return;
      const dueAt = appointmentReminderAt(appointment)?.getTime();
      if (!dueAt || dueAt <= Date.now()) return;
      const armTimer = () => {
        const delay = dueAt - Date.now();
        const timer = setTimeout(() => {
          if (Date.now() < dueAt) { armTimer(); return; }
          deliverAppointmentReminder(appointment.id);
        }, Math.min(delay, maxDelay));
        appointmentTimers.set(appointment.id, timer);
      };
      armTimer();
    });
  }

  function deliverAppointmentReminder(appointmentId) {
    const appointment = state.appointments.find((item) => item.id === appointmentId);
    if (!appointment || appointment.status !== "scheduled" || state.appointmentReminderStatus[appointmentId]) return;
    const now = new Date();
    const message = `${appointment.provider} appointment · ${formatAppointmentDate(appointment.date)} at ${formatTime(appointment.time)}.`;
    let channel = "In-app";
    if ("Notification" in window && Notification.permission === "granted") {
      try {
        const notification = new Notification("Tablet Time · Appointment reminder", { body: message, tag: `appointment-${appointment.id}` });
        notification.onclick = () => { window.focus(); switchPage("appointments"); notification.close(); };
        channel = "Browser";
      } catch { channel = "In-app"; }
    }
    state.appointmentReminderStatus[appointmentId] = { sentAt: now.toISOString(), channel };
    state.appointmentReminderLog.unshift({ message, timestamp: now.toISOString(), channel });
    addHistory(`Appointment reminder shown for ${appointment.provider}.` , now.toISOString());
    showToast(message);
    renderAppointments();
  }

  function formatAppointmentDate(date) {
    const [year, month, day] = date.split("-").map(Number);
    return new Date(year, month - 1, day, 12).toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric" });
  }

  function renderDoseEvents() {
    const events = getDoseEvents();
    const eventContainer = byId("dose-events");
    byId("schedule-summary").textContent = `${events.length} ${events.length === 1 ? "reminder" : "reminders"} planned for ${state.patient.nickname || state.patient.name} today`;
    if (!events.length) {
      eventContainer.innerHTML = '<div class="medicine-empty"><strong>No doses scheduled today</strong><p>Active medicine entries with a schedule for today will appear here.</p></div>';
      return events;
    }
    eventContainer.innerHTML = events.map((event, index) => {
      const medicine = event.medicine;
      const doseState = getDoseState(event.id);
      const completed = doseState.status === "reported_taken";
      const reportedNotTaken = doseState.status === "reported_not_taken";
      const snoozed = doseState.status === "snoozed";
      const final = completed || reportedNotTaken;
      const notYetDue = event.scheduledAt.getTime() > Date.now();
      const statusText = completed ? "Reported taken" : reportedNotTaken ? "Reported not taken" : snoozed ? "Snoozed" : doseState.followupSent || doseState.status === "unconfirmed" ? "Unconfirmed" : notYetDue ? "Upcoming" : "Unconfirmed";
      const statusClass = completed ? "status-done" : reportedNotTaken ? "status-not-taken" : snoozed ? "status-snoozed" : doseState.followupSent || doseState.status === "unconfirmed" ? "status-unconfirmed" : "status-upcoming";
      const reportDetails = final ? `${completed ? "Report recorded" : "Not-taken report recorded"} at ${displayTimestamp(doseState.recordedAt)} by ${doseState.actor}` : snoozed ? `Reminder moved to ${displayTimestamp(doseState.snoozeUntil)} by ${doseState.actor}` : doseState.followupSent ? `Follow-up shown at ${displayTimestamp(doseState.followupAt)} · still unconfirmed` : doseState.deliveredAt ? `${doseState.deliveredVia === "browser" ? "Browser alert" : "In-app reminder"} appeared at ${displayTimestamp(doseState.deliveredAt)}` : `Scheduled for ${formatTime(event.time)}`;
      const actionButtons = final ? '<span class="report-saved">Report saved</span>' : `<button class="dose-action dose-action-primary" type="button" data-dose-action="report" aria-label="Record taken report for ${escapeHTML(medicine.name)}">Record taken</button>${snoozed ? '<button class="dose-action" type="button" data-dose-action="unsnooze">Cancel snooze</button>' : '<button class="dose-action" type="button" data-dose-action="snooze">Remind in 15 min</button>'}<button class="dose-action dose-action-subtle" type="button" data-dose-action="not-taken" aria-label="Mark ${escapeHTML(medicine.name)} as not taken">Not taken</button>`;
      const thumb = medicine.photo ? `<img src="${escapeHTML(medicine.photo)}" alt="" />` : `<span class="capsule ${escapeHTML(medicine.color === "thumb-blue" ? "capsule-blue" : medicine.color === "thumb-lilac" ? "capsule-lilac" : "")}"><i></i></span>`;
      const timelineStatus = completed ? "done" : snoozed ? "snoozed" : reportedNotTaken ? "not-taken" : doseState.followupSent || doseState.status === "unconfirmed" ? "unconfirmed" : "next";
      return `<div class="schedule-row dose-event-row ${completed ? "completed" : "upcoming"} ${index === events.length - 1 ? "last-row" : ""}" data-dose-id="${escapeHTML(event.id)}"><div class="time-col"><strong>${escapeHTML(formatTime(event.time).split(" ")[0])}</strong><span>${event.time.slice(0, 2) >= "12" ? "PM" : "AM"}</span></div><div class="timeline"><span class="timeline-dot ${timelineStatus}">${completed ? '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8 3 3 6-6"/></svg>' : ""}</span></div><div class="medicine-art ${escapeHTML(medicine.color === "thumb-blue" ? "art-blue" : medicine.color === "thumb-lilac" ? "art-lilac" : "art-peach")}">${thumb}</div><div class="medicine-info"><div class="medicine-title"><h3>${escapeHTML(medicine.name)}</h3><span class="status ${statusClass}"><span></span>${statusText}</span></div><p>${escapeHTML(medicine.dose)} ${medicine.instructions ? `· ${escapeHTML(medicine.instructions)}` : ""}</p><small>${escapeHTML(reportDetails)}${completed ? ` · Stock reduced by ${medicine.unitsPerDose || 1}` : ""}</small></div><div class="dose-actions">${actionButtons}</div></div>`;
    }).join("");
    return events;
  }

  function renderDashboard(scheduleAlerts = true) {
    const events = renderDoseEvents();
    const today = new Date();
    const todayLong = today.toLocaleDateString("en", { weekday: "long", month: "long", day: "numeric" });
    byId("today-date-text").textContent = todayLong.toUpperCase();
    byId("today-date-short").textContent = today.toLocaleDateString("en", { month: "short", day: "numeric" });
    byId("today-date-control").setAttribute("aria-label", `Currently showing today, ${todayLong}, ${today.getFullYear()}`);
    const takenCount = events.filter((event) => getDoseState(event.id).status === "reported_taken").length;
    const total = events.length;
    const percent = total ? Math.round((takenCount / total) * 100) : 0;
    byId("progress-count").innerHTML = `${takenCount}<span> / ${total}</span>`;
    byId("progress-caption").textContent = `${takenCount === 1 ? "dose" : "doses"} reported taken`;
    byId("progress-ring").setAttribute("aria-label", `${takenCount} of ${total} doses reported taken`);
    byId("progress-ring").style.background = `conic-gradient(#5daa87 0deg ${percent * 3.6}deg,#edf2ec ${percent * 3.6}deg 360deg)`;
    byId("progress-percent").innerHTML = `${percent}<small>%</small>`;

    const openEvents = events.filter((event) => !["reported_taken", "reported_not_taken"].includes(getDoseState(event.id).status));
    const futureEvents = openEvents.filter((event) => {
      const eventState = getDoseState(event.id);
      return (eventState.status === "snoozed" ? new Date(eventState.snoozeUntil) : event.scheduledAt).getTime() > Date.now();
    });
    const unconfirmedEvents = openEvents.filter((event) => getDoseState(event.id).followupSent || getDoseState(event.id).status === "unconfirmed");
    const next = unconfirmedEvents[0] || futureEvents[0] || openEvents[0];
    if (next) {
      const doseState = getDoseState(next.id);
      byId("next-time").innerHTML = `${escapeHTML(formatTime(next.time).split(" ")[0])} <span>${escapeHTML(formatTime(next.time).split(" ")[1])}</span>`;
      byId("next-med").innerHTML = `<span class="mini-pill" aria-hidden="true">●</span> ${escapeHTML(next.medicine.name)}${next.medicine.instructions ? ` · ${escapeHTML(next.medicine.instructions)}` : ""}`;
      const dueAt = doseState.status === "snoozed" ? new Date(doseState.snoozeUntil) : next.scheduledAt;
      const remaining = Math.max(0, Math.round((dueAt.getTime() - Date.now()) / 60000));
      byId("next-foot").innerHTML = `<span class="soft-dot"></span> ${doseState.status === "snoozed" ? `Remind again in ${remaining} min` : remaining ? `In about ${remaining} min` : "Awaiting a report"}`;
    } else {
      byId("next-time").textContent = "All set";
      byId("next-med").textContent = total ? "No remaining scheduled reports" : "No active medicines scheduled today";
      byId("next-foot").innerHTML = '<span class="soft-dot"></span> Nothing else scheduled today';
    }

    const lowStock = state.medicines.filter((medicine) => medicine.active && medicine.stock <= medicine.threshold);
    byId("stock-summary").textContent = lowStock.length ? `${lowStock.length} ${lowStock.length === 1 ? "medicine" : "medicines"} low` : "Looking good";
    byId("stock-tag").textContent = lowStock.length ? "Check stock" : "All stocked";
    byId("stock-tag").classList.toggle("stock-tag-low", lowStock.length > 0);
    byId("stock-caption").textContent = lowStock.length ? `${lowStock.map((medicine) => medicine.name).join(", ")} at or below refill threshold.` : "No refills needed right now.";
    renderReminderHistory();
    renderFollowupSettings();
    renderCaregiverAlerts();
    renderMedicines();
    if (scheduleAlerts) scheduleBrowserAlerts(events);
    scheduleEscalations(events);
  }

  function scheduleBrowserAlerts(events = getDoseEvents()) {
    alertTimers.forEach((timer) => clearTimeout(timer));
    alertTimers.clear();
    const browserAlertsAllowed = "Notification" in window && Notification.permission === "granted";
    events.forEach((event) => {
      const doseState = getDoseState(event.id);
      if (["reported_taken", "reported_not_taken"].includes(doseState.status)) return;
      const dueAt = doseState.status === "snoozed" ? new Date(doseState.snoozeUntil) : event.scheduledAt;
      const delay = dueAt.getTime() - Date.now();
      if (delay <= 0 || delay > 24 * 60 * 60 * 1000) return;
      const timer = setTimeout(() => deliverBrowserAlert(event, browserAlertsAllowed), delay);
      alertTimers.set(event.id, timer);
    });
  }

  function scheduleEscalations(events = getDoseEvents()) {
    escalationTimers.forEach((timer) => clearTimeout(timer));
    escalationTimers.clear();
    events.forEach((event) => {
      const doseState = getDoseState(event.id);
      if (["reported_taken", "reported_not_taken"].includes(doseState.status) || doseState.followupSent) return;
      const baseTime = doseState.status === "snoozed" ? new Date(doseState.snoozeUntil) : doseState.lastDueAt ? new Date(doseState.lastDueAt) : event.scheduledAt;
      const escalationAt = baseTime.getTime() + state.reminderSettings.graceMinutes * 60 * 1000;
      const timer = setTimeout(() => triggerFollowup(event), Math.max(0, escalationAt - Date.now()));
      escalationTimers.set(event.id, timer);
    });
  }

  function triggerFollowup(event) {
    const doseState = getDoseState(event.id);
    if (["reported_taken", "reported_not_taken"].includes(doseState.status) || doseState.followupSent) return;
    const now = new Date();
    doseState.status = "unconfirmed";
    doseState.followupSent = true;
    doseState.followupAt = now.toISOString();
    doseState.snoozeUntil = "";
    addHistory(`${event.medicine.name}: follow-up reminder shown; dose remains unconfirmed.`, now.toISOString());

    const recipients = state.reminderSettings.notifyCaregivers
      ? eligibleCaregivers().filter((member) => state.reminderSettings.recipientIds.includes(member.id))
      : [];
    if (recipients.length) {
      state.caregiverAlerts.push({
        id: event.id,
        doseEventId: event.id,
        medicineName: event.medicine.name,
        sentAt: now.toISOString(),
        recipientNames: recipients.map((member) => member.name),
        acknowledgedAt: "",
        acknowledgedBy: "",
        resolvedAt: "",
        resolution: "",
      });
      addHistory(`Preview caregiver alert created for ${event.medicine.name} and ${recipients.map((member) => member.name).join(", ")}. No remote message was sent.`, now.toISOString());
      if ("Notification" in window && Notification.permission === "granted") {
        try { new Notification("Tablet Time · Unconfirmed", { body: `${event.medicine.name} still has no report. A caregiver preview alert was created.` }); } catch { /* In-app alert remains visible. */ }
      }
      showToast(`${event.medicine.name} is still unconfirmed. A caregiver preview alert was created for ${recipients.map((member) => member.name).join(", ")}.`);
    } else {
      addHistory(`No caregiver alert sent for ${event.medicine.name}; no authorized recipient is selected.`, now.toISOString());
      showToast(`${event.medicine.name} remains unconfirmed. No caregiver alert was sent.`);
    }
    renderDashboard();
  }

  function resolveCaregiverAlerts(eventId, resolution, timestamp) {
    state.caregiverAlerts.forEach((alert) => {
      if (alert.doseEventId === eventId && !alert.resolvedAt) {
        alert.resolvedAt = timestamp;
        alert.resolution = resolution;
      }
    });
  }

  function deliverBrowserAlert(event, browserAlertsAllowed) {
    const doseState = getDoseState(event.id);
    if (["reported_taken", "reported_not_taken"].includes(doseState.status)) return;
    if (doseState.status === "snoozed") { doseState.status = doseState.followupSent ? "unconfirmed" : "pending"; doseState.snoozeUntil = ""; }
    doseState.deliveredAt = new Date().toISOString();
    doseState.lastDueAt = doseState.deliveredAt;
    const message = `Reminder for ${event.medicine.name} · ${formatTime(event.time)}. Follow the prescribed instructions.`;
    try {
      if (!browserAlertsAllowed) throw new Error("Browser notifications are not enabled.");
      const alert = new Notification("Tablet Time reminder", { body: message, tag: event.id, requireInteraction: true });
      alert.onclick = () => {
        window.focus();
        switchPage("today");
        [...document.querySelectorAll("[data-dose-id]")].find((row) => row.dataset.doseId === event.id)?.querySelector('[data-dose-action="report"]')?.focus();
        alert.close();
      };
      doseState.deliveredVia = "browser";
      addHistory(`Browser reminder delivered for ${event.medicine.name}.`);
    } catch {
      doseState.deliveredVia = "in-app";
      addHistory(`In-app reminder appeared for ${event.medicine.name}.`);
      showToast(message);
    }
    renderDashboard(false);
  }

  function seedExampleReport() {
    const event = getDoseEvents().find((item) => item.medicine.id === "vitamin-d3" && item.time === "08:00");
    if (!event || state.doseEvents[event.id]) return;
    const recordedAt = new Date(`${event.date}T08:12:00`).toISOString();
    state.doseEvents[event.id] = { status: "reported_taken", actor: "Arun Sharma", recordedAt, source: "sample", stockDeducted: true };
    recordStockTransaction(event.medicine, -(event.medicine.unitsPerDose || 1), {
      referenceId: event.id,
      type: "Dose report",
      reason: "Sample taken report",
      actor: "Arun Sharma",
      timestamp: recordedAt,
    });
    state.history.push({ message: "Sample taken report recorded for Vitamin D3 by Arun Sharma.", timestamp: recordedAt });
  }

  function visibleScopes(role) {
    const allowed = role === "Family member" ? ["confirmations"] : ["schedule", "confirmations", "stock", "appointments", "records"];
    return allowed.filter((scope) => state.consent.includes(scope)).map((scope) => labels[scope]);
  }

  function accessLabel(member) {
    if (member.role === "Primary caregiver") return "Can manage this family group · sees approved information";
    const scopes = visibleScopes(member.role);
    return scopes.length ? `Can view: ${scopes.join(", ")}` : "No information shared under current consent";
  }

  function renderMembers() {
    countLabel.textContent = `${state.members.length} ${state.members.length === 1 ? "member" : "members"}`;
    memberList.innerHTML = state.members.map((member) => {
      const active = member.status === "active";
      const self = member.id === "maya";
      const email = member.email ? `<small>${escapeHTML(member.email)}</small>` : "";
      return `<article class="member-card" data-member-id="${escapeHTML(member.id)}">
        <span class="member-avatar ${escapeHTML(member.color)}" aria-hidden="true">${escapeHTML(member.initials)}</span>
        <span class="member-name"><strong>${escapeHTML(member.name)}${self ? " (you)" : ""}</strong>${email}</span>
        <span class="role-chip">${escapeHTML(member.role)}</span>
        <span class="member-access"><small>${active ? "ACCESS" : "SHARING AFTER ACCEPTANCE"}</small>${escapeHTML(accessLabel(member))}</span>
        <span class="member-action"><span class="member-status ${active ? "" : "pending"}"><span></span>${active ? "Active" : "Invite pending"}</span>
        ${self ? "" : active ? `<button class="revoke-button" type="button" data-action="revoke" aria-label="Revoke access for ${escapeHTML(member.name)}">Revoke access</button>` : `<button class="revoke-button" type="button" data-action="accept">Preview accept</button><button class="revoke-button" type="button" data-action="revoke" aria-label="Revoke invitation for ${escapeHTML(member.name)}">Revoke invite</button>`}</span>
      </article>`;
    }).join("");
  }

  function renderConsent() {
    const summary = byId("consent-summary-text");
    const names = state.consent.map((scope) => labels[scope].toLowerCase());
    const approvedItems = names.join(", ").replace(/, ([^,]*)$/, " and $1");
    summary.textContent = names.length ? `${approvedItems} ${names.length === 1 ? "is" : "are"} approved for sharing.` : "No medication information is currently approved for sharing.";
    const consentBadge = document.querySelector(".consent-ok");
    consentBadge.innerHTML = state.consent.length ? "<span></span> Consent on file" : "<span></span> Sharing paused";
    consentBadge.classList.toggle("consent-paused", state.consent.length === 0);
    renderMembers();
  }

  function showToast(message) {
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 4200);
  }

  function switchPage(page) {
    const family = page === "family";
    const medicines = page === "medicines";
    const appointments = page === "appointments";
    const records = page === "records";
    const activity = page === "activity";
    byId("today").hidden = family || medicines || appointments || records || activity;
    byId("family").hidden = !family;
    byId("medicines").hidden = !medicines;
    byId("appointments").hidden = !appointments;
    byId("records").hidden = !records;
    byId("activity").hidden = !activity;
    document.querySelectorAll("[data-page]").forEach((link) => {
      const active = link.dataset.page === page;
      link.classList.toggle("active", active);
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    byId("breadcrumb-current").textContent = family ? "My family" : medicines ? "Medicines" : appointments ? "Appointments" : records ? "Medical records" : activity ? "Activity" : "Today";
    document.title = `${family ? "My family" : medicines ? "Medicines" : appointments ? "Appointments" : records ? "Medical records" : activity ? "Activity" : "Today"} · Tablet Time`;
    if (records) renderRecords();
    if (activity) renderActivity();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function showDialog(id) {
    const dialog = byId(id);
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }

  function closeDialog(dialog) {
    if (typeof dialog.close === "function") dialog.close();
    else dialog.removeAttribute("open");
  }

  function updateProfileDisplay() {
    const title = byId("patient-card-title");
    title.textContent = state.patient.name;
    const patientDescription = title.parentElement.nextElementSibling;
    patientDescription.innerHTML = `${escapeHTML(state.patient.relationship)} <span>·</span> Profile managed by Maya Sharma`;
    title.closest(".family-patient-card").querySelector(".patient-avatar").textContent = state.patient.name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
    document.querySelector(".person-switch strong").textContent = state.patient.name;
    document.querySelector(".person-switch").setAttribute("aria-label", `Viewing ${state.patient.name}'s schedule`);
    document.querySelector(".welcome-subtitle").textContent = `Here’s how ${state.patient.relationship === "Dad" ? "Dad’s" : `${state.patient.nickname || state.patient.name}’s`} day is going.`;
    document.querySelector(".patient-details>span:first-child strong").textContent = state.patient.nickname || state.patient.name;
  }

  document.querySelectorAll("[data-page]").forEach((link) => link.addEventListener("click", (event) => {
    event.preventDefault();
    const page = link.dataset.page;
    switchPage(page);
    history.replaceState(null, "", `#${page}`);
  }));

  byId("profile-open").addEventListener("click", () => {
    byId("patient-name").value = state.patient.name;
    byId("patient-nickname").value = state.patient.nickname;
    byId("patient-relationship").value = state.patient.relationship;
    showDialog("profile-dialog");
    byId("patient-name").focus();
  });
  byId("profile-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    state.patient = { name: form.get("name").trim(), nickname: form.get("nickname").trim(), relationship: form.get("relationship") };
    updateProfileDisplay();
    closeDialog(byId("profile-dialog"));
    showToast("Patient profile updated in this preview.");
    renderDashboard();
    renderAppointments();
  });

  byId("sharing-open").addEventListener("click", () => {
    document.querySelectorAll('#sharing-form input[name="share"]').forEach((checkbox) => { checkbox.checked = state.consent.includes(checkbox.value); });
    showDialog("sharing-dialog");
    document.querySelector('#sharing-form input[name="share"]').focus();
  });
  byId("sharing-form").addEventListener("submit", (event) => {
    event.preventDefault();
    state.consent = new FormData(event.currentTarget).getAll("share");
    addHistory("Sharing and consent choices updated in this preview.");
    renderConsent();
    renderDashboard();
    closeDialog(byId("sharing-dialog"));
    showToast(state.consent.length ? "Arun’s sharing choices were updated in this preview." : "Sharing is paused in this preview. Existing family access now shows no shared items.");
  });

  byId("invite-open").addEventListener("click", () => {
    byId("invite-form").reset();
    updateRolePreview();
    showDialog("invite-dialog");
    byId("invite-name").focus();
  });
  function updateRolePreview() {
    const role = byId("invite-role").value === "family" ? "Family member" : "Secondary caregiver";
    const scopes = visibleScopes(role);
    byId("role-preview").textContent = scopes.length ? `Can view ${scopes.map((scope) => scope.toLowerCase()).join(", ")} when Arun has consented.` : "Arun has paused sharing, so this person will not see health information unless consent is granted.";
  }
  byId("invite-role").addEventListener("change", updateRolePreview);
  byId("invite-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = form.get("email").trim();
    if (state.members.some((member) => member.email.toLowerCase() === email.toLowerCase())) {
      byId("invite-email").setCustomValidity("This email already has access or a pending invitation.");
      byId("invite-email").reportValidity();
      return;
    }
    byId("invite-email").setCustomValidity("");
    const name = form.get("name").trim();
    const role = form.get("role") === "family" ? "Family member" : "Secondary caregiver";
    state.members.push({ id: `invite-${Date.now()}`, name, email, role, status: "pending", initials: name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase(), color: "" });
    addHistory(`Family invitation created for ${name} (${role}).`);
    renderMembers();
    renderDashboard();
    closeDialog(byId("invite-dialog"));
    showToast(`Invitation for ${name} added to the preview. No email was sent.`);
  });

  memberList.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;
    const card = button.closest("[data-member-id]");
    const member = state.members.find((item) => item.id === card.dataset.memberId);
    if (!member) return;
    if (button.dataset.action === "accept") {
      member.status = "active";
      addHistory(`${member.name} accepted the family invitation in this preview.`);
      renderMembers();
      renderDashboard();
      showToast(`${member.name}’s invitation is now accepted in this preview.`);
      return;
    }
    const action = member.status === "pending" ? "invitation" : "access";
    if (!window.confirm(`Revoke ${action} for ${member.name}?`)) return;
    state.members = state.members.filter((item) => item.id !== member.id);
    addHistory(`${member.name} ${action} revoked in this preview.`);
    renderMembers();
    renderDashboard();
    showToast(`${member.name}’s ${action} was removed from this preview.`);
  });

  document.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", () => closeDialog(button.closest("dialog"))));
  document.querySelectorAll(".app-dialog").forEach((dialog) => dialog.addEventListener("click", (event) => {
    if (event.target === dialog) closeDialog(dialog);
  }));

  function formatTime(time) {
    if (!time) return "Time not set";
    const [hour, minute] = time.split(":").map(Number);
    const suffix = hour >= 12 ? "PM" : "AM";
    const hour12 = hour % 12 || 12;
    return `${hour12}:${String(minute).padStart(2, "0")} ${suffix}`;
  }

  function formatDate(date) {
    if (!date) return "Not set";
    const [year, month, day] = date.split("-").map(Number);
    return new Date(year, month - 1, day, 12).toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric" });
  }

  function renderRecords() {
    const query = state.recordSearch.trim().toLowerCase();
    const records = state.records.filter((record) => (state.recordFilter === "all" || record.category === state.recordFilter)
      && (!query || [record.title, record.category, record.provider, record.notes, record.fileName].some((value) => value?.toLowerCase().includes(query))))
      .sort((a, b) => b.date.localeCompare(a.date));
    byId("records-count").textContent = `${records.length} ${records.length === 1 ? "record" : "records"}${state.records.length !== records.length ? ` of ${state.records.length}` : ""}`;
    byId("records-list").innerHTML = records.length ? records.map((record) => `<article class="record-card" data-record-id="${escapeHTML(record.id)}"><div class="record-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 3.5h8l4 4v13H6z"/><path d="M14 3.5v4h4M9 12h6m-6 3h6"/></svg></div><div class="record-card-main"><div class="record-card-heading"><h3>${escapeHTML(record.title)}</h3><span class="record-category">${escapeHTML(record.category)}</span></div><p class="record-meta">${escapeHTML(formatDate(record.date))}${record.provider ? ` <span>·</span> ${escapeHTML(record.provider)}` : ""}</p>${record.notes ? `<p class="record-notes">${escapeHTML(record.notes)}</p>` : ""}<div class="record-attachment">${record.fileUrl ? `<span class="record-file-name">${escapeHTML(record.fileName)}</span><a class="secondary-button record-open" href="${escapeHTML(record.fileUrl)}" target="_blank" rel="noopener noreferrer">Open file</a>` : `<span class="record-no-file">No file attached</span>`}</div></div><button class="revoke-button record-remove" type="button" data-record-remove="${escapeHTML(record.id)}" aria-label="Remove ${escapeHTML(record.title)}">Remove</button></article>`).join("") : `<div class="records-empty"><strong>${state.records.length ? "No matching records" : "No medical records yet"}</strong><p>${state.records.length ? "Try another search or category." : "Add a report, prescription, or visit summary to keep it with the care plan."}</p>${state.records.length ? "" : `<button class="secondary-button" type="button" data-record-empty-add>Add a record</button>`}</div>`;
  }

  function renderMedicines() {
    const filtered = state.medicines.filter((medicine) => medicine.active === (state.medicineFilter === "active"));
    const activeCount = state.medicines.filter((medicine) => medicine.active).length;
    const countCopy = `${activeCount} active ${activeCount === 1 ? "medicine" : "medicines"}`;
    byId("medicine-list-count").textContent = `${countCopy} · ${state.medicines.length} total`;
    byId("medicine-nav-count").textContent = activeCount;
    byId("medicine-nav-count").setAttribute("aria-label", `${activeCount} active medicines`);
    byId("medicine-list").innerHTML = filtered.length ? filtered.map((medicine) => {
      const isEmpty = medicine.stock === 0;
      const isLow = !isEmpty && medicine.stock <= medicine.threshold;
      const stockClass = isEmpty ? "empty" : isLow ? "low" : "";
      const stockLabel = isEmpty ? "Out of stock" : isLow ? "Refill soon" : "In stock";
      const schedules = medicine.times.map(formatTime).join(" · ");
      const dailyUnits = medicine.times.length * (medicine.unitsPerDose || 1);
      const stockEstimate = dailyUnits ? `About ${Math.floor(medicine.stock / dailyUnits)} days at this schedule` : "Add schedule times to estimate";
      const thumb = medicine.photo ? `<img src="${escapeHTML(medicine.photo)}" alt="" />` : `<span class="thumb-capsule" aria-hidden="true"></span>`;
      const actions = medicine.active ? `<div class="medicine-card-actions"><button class="secondary-button" type="button" data-medicine-action="edit">Edit</button><button class="secondary-button" type="button" data-medicine-action="adjust-stock">Adjust stock</button><button class="revoke-button" type="button" data-medicine-action="discontinue">Discontinue</button></div>` : `<span class="discontinued-label">Discontinued</span>`;
      return `<article class="medicine-card" data-medicine-id="${escapeHTML(medicine.id)}"><div class="medicine-thumb ${escapeHTML(medicine.color)}">${thumb}</div><div class="medicine-card-info"><div class="medicine-card-title"><h3>${escapeHTML(medicine.name)}</h3><span class="medicine-strength">${escapeHTML(medicine.dose)}</span></div><p>${escapeHTML(medicine.instructions || "No instructions entered")}</p></div><div class="medicine-meta"><span><strong>SCHEDULE</strong><br />${escapeHTML(schedules)}</span><span><strong>COURSE</strong><br />${escapeHTML(formatDate(medicine.start))}${medicine.end ? ` – ${escapeHTML(formatDate(medicine.end))}` : " · Ongoing"}</span></div><div class="medicine-stock"><small>STOCK</small><strong>${medicine.stock} ${medicine.stock === 1 ? "unit" : "units"} left</strong><span class="stock-state ${stockClass}">${stockLabel} · threshold ${medicine.threshold}</span><small class="stock-estimate">${escapeHTML(stockEstimate)}</small></div>${actions}</article>`;
    }).join("") : `<div class="medicine-empty"><strong>${state.medicineFilter === "active" ? "No active medicines" : "No discontinued medicines"}</strong><p>${state.medicineFilter === "active" ? "Add a medicine to start keeping the details together." : "Discontinued medicines will appear here."}</p></div>`;
    renderStockUI();
  }

  function localToday() {
    const date = new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  function setScheduleInputs(times) {
    const container = byId("schedule-inputs");
    container.innerHTML = "";
    (times.length ? times : [""]).forEach((time, index) => {
      const row = document.createElement("div");
      row.className = "schedule-input-row";
      row.innerHTML = `<input class="text-input" type="time" name="schedule" value="${escapeHTML(time)}" required aria-label="Schedule time ${index + 1}" /><button class="remove-time-button" type="button" aria-label="Remove schedule time ${index + 1}" ${times.length <= 1 ? "disabled" : ""}>−</button>`;
      container.appendChild(row);
    });
  }

  function resetPhotoPreview() {
    if (draftPhotoUrl) URL.revokeObjectURL(draftPhotoUrl);
    draftPhotoUrl = "";
    byId("medicine-photo").value = "";
    byId("photo-preview").hidden = true;
    byId("photo-preview").replaceChildren();
  }

  function displayPhotoPreview(url) {
    const preview = byId("photo-preview");
    preview.replaceChildren();
    if (!url) { preview.hidden = true; return; }
    const image = document.createElement("img");
    image.src = url;
    image.alt = "Medicine package photo preview";
    preview.appendChild(image);
    preview.hidden = false;
  }

  function openMedicineEditor(medicine = null) {
    resetPhotoPreview();
    byId("medicine-form").reset();
    if (!medicine) {
      state.medicineFilter = "active";
      document.querySelectorAll("[data-filter]").forEach((button) => {
        const active = button.dataset.filter === "active";
        button.classList.toggle("active", active);
        button.setAttribute("aria-pressed", String(active));
      });
    }
    editingMedicineId = medicine ? medicine.id : null;
    byId("medicine-dialog-title").textContent = medicine ? "Edit medicine" : "Add a medicine";
    byId("medicine-form").querySelector('[type="submit"]').textContent = medicine ? "Save changes" : "Save medicine";
    byId("medicine-start").value = medicine ? medicine.start : localToday();
    byId("medicine-end").value = medicine ? medicine.end : "";
    if (medicine) {
      byId("medicine-name").value = medicine.name;
      byId("medicine-dose").value = medicine.dose;
      byId("medicine-stock").value = medicine.stock;
      byId("medicine-instructions").value = medicine.instructions;
      byId("medicine-threshold").value = medicine.threshold;
      byId("medicine-units-per-dose").value = medicine.unitsPerDose || 1;
      setScheduleInputs(medicine.times);
      displayPhotoPreview(medicine.photo);
    } else {
      setScheduleInputs([""]);
    }
    showDialog("medicine-dialog");
    byId("medicine-name").focus();
  }

  function updateStockAdjustmentMode() {
    const type = byId("stock-adjust-type").value;
    const amount = byId("stock-adjust-amount");
    const medicine = state.medicines.find((item) => item.id === stockAdjustMedicineId);
    const current = medicine?.stock || 0;
    if (type === "refill") {
      byId("stock-amount-label").textContent = "Units received";
      amount.min = "1";
      amount.max = String(Math.max(1, 99999 - current));
      byId("stock-adjust-hint").textContent = `Adds to the current count of ${current} units.`;
    } else if (type === "count") {
      byId("stock-amount-label").textContent = "Counted stock quantity";
      amount.min = "0";
      amount.max = "99999";
      byId("stock-adjust-hint").textContent = "Replaces the current quantity with the count you enter.";
    } else {
      byId("stock-amount-label").textContent = "Units removed";
      amount.min = "1";
      amount.max = String(Math.max(1, current));
      byId("stock-adjust-hint").textContent = `Removes units from the current count of ${current}.`;
    }
    const cannotApply = type === "remove" && current === 0 || type === "refill" && current >= 99999;
    if (!cannotApply && amount.value && Number(amount.value) > Number(amount.max)) amount.value = amount.max;
    if (!cannotApply && amount.value && Number(amount.value) < Number(amount.min)) amount.value = amount.min;
    amount.disabled = cannotApply;
    byId("stock-adjust-save").disabled = cannotApply;
    amount.setCustomValidity("");
  }

  function openStockAdjustment(medicine) {
    stockAdjustMedicineId = medicine.id;
    byId("stock-adjust-form").reset();
    byId("stock-adjust-title").textContent = `Adjust ${medicine.name} stock`;
    byId("stock-current-label").textContent = `Current count: ${medicine.stock} ${medicine.stock === 1 ? "unit" : "units"}. Refill threshold: ${medicine.threshold}.`;
    byId("stock-adjust-type").value = "refill";
    byId("stock-adjust-amount").value = "30";
    updateStockAdjustmentMode();
    showDialog("stock-adjust-dialog");
    byId("stock-adjust-amount").focus();
  }

  function openAppointmentEditor(appointment = null) {
    byId("appointment-form").reset();
    editingAppointmentId = appointment?.id || null;
    byId("appointment-dialog-title").textContent = appointment ? "Edit appointment" : "Add an appointment";
    byId("appointment-form").querySelector('[type="submit"]').textContent = appointment ? "Save changes" : "Save appointment";
    byId("appointment-provider").value = appointment?.provider || "";
    byId("appointment-clinic").value = appointment?.clinic || "";
    byId("appointment-date").value = appointment?.date || dateInDays(1);
    byId("appointment-time").value = appointment?.time || "10:00";
    byId("appointment-location").value = appointment?.location || "";
    byId("appointment-notes").value = appointment?.notes || "";
    byId("appointment-reminder").value = appointment?.reminder || "60";
    showDialog("appointment-dialog");
    byId("appointment-provider").focus();
  }

  function setAppointmentFilter(filter) {
    state.appointmentFilter = filter;
    document.querySelectorAll("[data-appointment-filter]").forEach((button) => {
      const active = button.dataset.appointmentFilter === filter;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    renderAppointments();
  }

  byId("medicine-add").addEventListener("click", () => openMedicineEditor());
  function openRecordEditor() {
    byId("record-form").reset();
    byId("record-date").value = localToday();
    showDialog("record-dialog");
    byId("record-title").focus();
  }
  byId("record-add").addEventListener("click", openRecordEditor);
  byId("record-search").addEventListener("input", () => { state.recordSearch = byId("record-search").value; renderRecords(); });
  byId("record-category-filter").addEventListener("change", () => { state.recordFilter = byId("record-category-filter").value; renderRecords(); });
  byId("records-list").addEventListener("click", (event) => {
    if (event.target.closest("[data-record-empty-add]")) { openRecordEditor(); return; }
    const button = event.target.closest("[data-record-remove]");
    if (!button) return;
    const record = state.records.find((item) => item.id === button.dataset.recordRemove);
    if (!record || !window.confirm(`Remove “${record.title}” from this preview?`)) return;
    if (record.fileUrl) URL.revokeObjectURL(record.fileUrl);
    state.records = state.records.filter((item) => item.id !== record.id);
    addHistory(`Medical record “${record.title}” removed from this preview.`);
    renderRecords();
    showToast("Medical record removed from this browser session.");
  });
  byId("record-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const file = form.get("file");
    const allowedTypes = ["application/pdf", "image/png", "image/jpeg", "image/webp"];
    if (file && file.size > 0 && (!allowedTypes.includes(file.type) || file.size > 10 * 1024 * 1024)) {
      showToast("Choose a PDF or image file that is 10 MB or smaller.");
      return;
    }
    const record = { id: `record-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, title: form.get("title").trim(), category: form.get("category"), date: form.get("date"), provider: form.get("provider").trim(), notes: form.get("notes").trim(), fileName: file?.size ? file.name : "", fileUrl: file?.size ? URL.createObjectURL(file) : "" };
    state.records.push(record);
    addHistory(`Medical record “${record.title}” added${record.fileName ? ` with ${record.fileName}` : ""} in this preview.`);
    closeDialog(byId("record-dialog"));
    state.recordFilter = "all";
    state.recordSearch = "";
    byId("record-category-filter").value = "all";
    byId("record-search").value = "";
    renderRecords();
    showToast("Medical record added to this browser session.");
  });
  byId("appointment-add").addEventListener("click", () => openAppointmentEditor());
  document.querySelectorAll("[data-appointment-filter]").forEach((button) => button.addEventListener("click", () => setAppointmentFilter(button.dataset.appointmentFilter)));
  byId("appointment-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const current = state.appointments.find((appointment) => appointment.id === editingAppointmentId);
    const appointment = {
      id: current?.id || `appointment-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      provider: form.get("provider").trim(),
      clinic: form.get("clinic").trim(),
      date: form.get("date"),
      time: form.get("time"),
      location: form.get("location").trim(),
      notes: form.get("notes").trim(),
      reminder: form.get("reminder"),
      status: "scheduled",
    };
    const reminderChanged = current && (current.date !== appointment.date || current.time !== appointment.time || current.reminder !== appointment.reminder);
    if (current) {
      state.appointments = state.appointments.map((item) => item.id === current.id ? appointment : item);
      if (reminderChanged) delete state.appointmentReminderStatus[current.id];
    } else {
      state.appointments.push(appointment);
    }
    addHistory(`Appointment with ${appointment.provider} ${current ? "updated" : "added"} in this preview.`);
    const future = appointmentDateTime(appointment).getTime() >= Date.now();
    setAppointmentFilter(future ? "upcoming" : "history");
    closeDialog(byId("appointment-dialog"));
    showToast(`${appointment.provider} appointment ${current ? "updated" : "added"} in this preview.`);
  });
  byId("appointment-list").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-appointment-action]");
    if (!button) return;
    const card = button.closest("[data-appointment-id]");
    const appointment = state.appointments.find((item) => item.id === card.dataset.appointmentId);
    if (!appointment) return;
    if (button.dataset.appointmentAction === "edit") { openAppointmentEditor(appointment); return; }
    if (!window.confirm(`Cancel the appointment with ${appointment.provider}?`)) return;
    appointment.status = "cancelled";
    addHistory(`Appointment with ${appointment.provider} cancelled in this preview.`);
    renderAppointments();
    showToast(`${appointment.provider} appointment cancelled in this preview.`);
  });
  document.querySelectorAll("[data-activity-filter]").forEach((button) => button.addEventListener("click", () => {
    state.activityFilter = button.dataset.activityFilter;
    document.querySelectorAll("[data-activity-filter]").forEach((filterButton) => {
      const active = filterButton === button;
      filterButton.classList.toggle("active", active);
      filterButton.setAttribute("aria-pressed", String(active));
    });
    renderActivity();
  }));
  document.querySelectorAll("[data-filter]").forEach((button) => button.addEventListener("click", () => {
    state.medicineFilter = button.dataset.filter;
    document.querySelectorAll("[data-filter]").forEach((filterButton) => {
      const active = filterButton === button;
      filterButton.classList.toggle("active", active);
      filterButton.setAttribute("aria-pressed", String(active));
    });
    renderMedicines();
  }));
  byId("add-time").addEventListener("click", () => {
    const times = [...byId("schedule-inputs").querySelectorAll('input[name="schedule"]')].map((input) => input.value);
    if (times.length >= 8) { showToast("A medicine can have up to eight schedule times in this preview."); return; }
    setScheduleInputs([...times, ""]);
    const added = byId("schedule-inputs").querySelectorAll('input[name="schedule"]');
    added[added.length - 1].focus();
  });
  byId("schedule-inputs").addEventListener("click", (event) => {
    const button = event.target.closest(".remove-time-button");
    if (!button || button.disabled) return;
    const rows = [...byId("schedule-inputs").querySelectorAll('input[name="schedule"]')];
    const rowIndex = [...byId("schedule-inputs").children].indexOf(button.parentElement);
    rows.splice(rowIndex, 1);
    setScheduleInputs(rows.map((input) => input.value));
  });
  byId("medicine-photo").addEventListener("change", (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 5 * 1024 * 1024) {
      event.target.value = "";
      showToast("Choose a PNG, JPEG, or WebP image under 5 MB.");
      return;
    }
    if (draftPhotoUrl) URL.revokeObjectURL(draftPhotoUrl);
    draftPhotoUrl = URL.createObjectURL(file);
    displayPhotoPreview(draftPhotoUrl);
  });
  byId("medicine-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const start = formData.get("start");
    const end = formData.get("end");
    if (end && end < start) {
      byId("medicine-end").setCustomValidity("End date must be on or after the start date.");
      byId("medicine-end").reportValidity();
      return;
    }
    byId("medicine-end").setCustomValidity("");
    const current = state.medicines.find((medicine) => medicine.id === editingMedicineId);
    const file = byId("medicine-photo").files?.[0];
    const previousPhoto = current?.photo || "";
    const photo = draftPhotoUrl || previousPhoto;
    const medicine = {
      id: current?.id || `medicine-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: formData.get("name").trim(),
      dose: formData.get("dose").trim(),
      instructions: formData.get("instructions").trim(),
      times: [...new Set(formData.getAll("schedule").filter(Boolean))].sort(),
      start, end,
      stock: Number(formData.get("stock")),
      threshold: Number(formData.get("threshold")),
      unitsPerDose: Number(formData.get("unitsPerDose")),
      photo,
      active: true,
      color: current?.color || "",
    };
    if (current) {
      const previousStock = current.stock;
      const previousThreshold = current.threshold;
      const requestedStock = medicine.stock;
      medicine.stock = previousStock;
      const today = localToday();
      const dateRangeChanged = current.start !== medicine.start || current.end !== medicine.end;
      const removedTimes = current.times.filter((time) => dateRangeChanged || !medicine.times.includes(time));
      const addedTimes = medicine.times.filter((time) => !current.times.includes(time));
      removedTimes.forEach((time) => {
        const versionKey = `${current.id}:${today}:${time}`;
        const oldVersion = state.scheduleVersions[versionKey] || 0;
        const oldEventId = `${current.id}-${today}-${time}-v${oldVersion}`;
        state.scheduleVersions[versionKey] = oldVersion + 1;
        const oldEvent = state.doseEvents[oldEventId];
        if (oldEvent && ["reported_taken", "reported_not_taken"].includes(oldEvent.status)) state.scheduleHistory[versionKey] = { ...oldEvent };
        else if (oldEvent) oldEvent.status = "cancelled";
      });
      if (removedTimes.length === 1 && addedTimes.length === 1) {
        const oldKey = `${current.id}:${today}:${removedTimes[0]}`;
        const oldId = `${current.id}-${today}-${removedTimes[0]}-v${state.scheduleVersions[oldKey] - 1}`;
        const oldReport = state.doseEvents[oldId];
        if (oldReport && ["reported_taken", "reported_not_taken"].includes(oldReport.status)) {
          const newKey = `${current.id}:${today}:${addedTimes[0]}`;
          const newVersion = state.scheduleVersions[newKey] || 0;
          state.doseEvents[`${current.id}-${today}-${addedTimes[0]}-v${newVersion}`] = { ...oldReport };
        }
      }
      state.medicines = state.medicines.map((item) => item.id === current.id ? medicine : item);
      if (requestedStock !== previousStock) {
        recordStockTransaction(medicine, requestedStock - previousStock, {
          type: "Count correction",
          reason: "Stock quantity edited in medicine details",
          actor: "Maya Sharma",
          previousThreshold,
        });
      } else {
        evaluateStockThreshold(medicine, previousStock, previousThreshold);
      }
      if (file && previousPhoto) URL.revokeObjectURL(previousPhoto);
    } else {
      state.medicines.push(medicine);
      evaluateStockThreshold(medicine, medicine.threshold + 1, medicine.threshold);
    }
    draftPhotoUrl = "";
    renderDashboard();
    closeDialog(byId("medicine-dialog"));
    showToast(`${medicine.name} ${current ? "updated" : "added"} in this preview.`);
  });
  byId("medicine-dialog").addEventListener("close", resetPhotoPreview);
  byId("medicine-list").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-medicine-action]");
    if (!button) return;
    const card = button.closest("[data-medicine-id]");
    const medicine = state.medicines.find((item) => item.id === card.dataset.medicineId);
    if (!medicine) return;
    if (button.dataset.medicineAction === "edit") { openMedicineEditor(medicine); return; }
    if (button.dataset.medicineAction === "adjust-stock") { openStockAdjustment(medicine); return; }
    if (!window.confirm(`Discontinue ${medicine.name}? The sample medication entry will remain in the discontinued list.`)) return;
    medicine.active = false;
    resolveStockAlertsForMedicine(medicine, "Medicine discontinued");
    renderDashboard();
    showToast(`${medicine.name} moved to discontinued medicines in this preview.`);
  });

  byId("stock-adjust-type").addEventListener("change", updateStockAdjustmentMode);
  byId("stock-adjust-amount").addEventListener("input", () => byId("stock-adjust-amount").setCustomValidity(""));
  byId("stock-adjust-reason").addEventListener("input", () => byId("stock-adjust-reason").setCustomValidity(""));
  byId("stock-adjust-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const medicine = state.medicines.find((item) => item.id === stockAdjustMedicineId);
    if (!medicine) return;
    const amountInput = byId("stock-adjust-amount");
    const amount = Number(amountInput.value);
    const formData = new FormData(event.currentTarget);
    const type = formData.get("type");
    const reason = formData.get("reason").trim();
    const delta = type === "refill" ? amount : type === "remove" ? -amount : amount - medicine.stock;
    const next = medicine.stock + delta;
    if (!reason) {
      byId("stock-adjust-reason").setCustomValidity("Enter a reason for this stock change.");
      byId("stock-adjust-reason").reportValidity();
      return;
    }
    byId("stock-adjust-reason").setCustomValidity("");
    if (next < 0 || next > 99999) {
      amountInput.setCustomValidity(next < 0 ? "The adjustment cannot reduce stock below zero." : "Stock cannot exceed 99,999 units.");
      amountInput.reportValidity();
      return;
    }
    amountInput.setCustomValidity("");
    const typeLabel = type === "refill" ? "Refill" : type === "remove" ? "Stock removal" : "Count correction";
    recordStockTransaction(medicine, delta, { type: typeLabel, reason, actor: "Maya Sharma" });
    closeDialog(byId("stock-adjust-dialog"));
    renderDashboard();
    showToast(`${medicine.name} stock updated to ${medicine.stock} ${medicine.stock === 1 ? "unit" : "units"}.`);
  });

  byId("dose-events").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-dose-action]");
    if (!button) return;
    const row = button.closest("[data-dose-id]");
    const doseEvent = getDoseEvents().find((item) => item.id === row.dataset.doseId);
    if (!doseEvent) return;
    const doseState = getDoseState(doseEvent.id);
    if (["reported_taken", "reported_not_taken"].includes(doseState.status)) return;
    const now = new Date();
    if (button.dataset.doseAction === "report") {
      doseState.status = "reported_taken";
      doseState.actor = "Maya Sharma";
      doseState.recordedAt = now.toISOString();
      doseState.snoozeUntil = "";
      if (!doseState.stockDeducted) {
        recordStockTransaction(doseEvent.medicine, -(doseEvent.medicine.unitsPerDose || 1), {
          referenceId: doseEvent.id,
          type: "Dose report",
          reason: "Taken report recorded",
          actor: doseState.actor,
          timestamp: now.toISOString(),
        });
        doseState.stockDeducted = true;
      }
      addHistory(`${doseEvent.medicine.name}: taken report recorded by ${doseState.actor}.`, now.toISOString());
      if (!doseState.followupSent) addHistory(`${doseEvent.medicine.name}: pending follow-up and escalation cancelled after the report.`, now.toISOString());
      resolveCaregiverAlerts(doseEvent.id, "Taken report recorded", now.toISOString());
      showToast(`Taken report saved for ${doseEvent.medicine.name}. This report cannot verify ingestion.`);
    } else if (button.dataset.doseAction === "not-taken") {
      doseState.status = "reported_not_taken";
      doseState.actor = "Maya Sharma";
      doseState.recordedAt = now.toISOString();
      doseState.snoozeUntil = "";
      addHistory(`${doseEvent.medicine.name}: not-taken report recorded by ${doseState.actor}.`, now.toISOString());
      if (!doseState.followupSent) addHistory(`${doseEvent.medicine.name}: pending follow-up and escalation cancelled after the report.`, now.toISOString());
      resolveCaregiverAlerts(doseEvent.id, "Not-taken report recorded", now.toISOString());
      showToast(`Not-taken report saved for ${doseEvent.medicine.name}.`);
    } else if (button.dataset.doseAction === "snooze") {
      doseState.status = "snoozed";
      doseState.actor = "Maya Sharma";
      doseState.snoozeUntil = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
      addHistory(`${doseEvent.medicine.name}: reminder snoozed for 15 minutes by ${doseState.actor}.`, now.toISOString());
      showToast("Reminder snoozed for 15 minutes. Browser alerts require permission and this page to stay open.");
    } else if (button.dataset.doseAction === "unsnooze") {
      doseState.status = "pending";
      doseState.snoozeUntil = "";
      addHistory(`${doseEvent.medicine.name}: snooze cancelled by Maya Sharma.`, now.toISOString());
      showToast(`Snooze cancelled for ${doseEvent.medicine.name}.`);
    }
    renderDashboard();
  });

  byId("grace-period").addEventListener("change", () => {
    state.reminderSettings.graceMinutes = Number(byId("grace-period").value);
    addHistory(`Unconfirmed follow-up grace period set to ${state.reminderSettings.graceMinutes} minutes.`);
    renderDashboard();
  });
  byId("caregiver-alert-toggle").addEventListener("change", () => {
    state.reminderSettings.notifyCaregivers = byId("caregiver-alert-toggle").checked;
    addHistory(`Caregiver alerts ${state.reminderSettings.notifyCaregivers ? "enabled" : "disabled"} in this preview.`);
    renderDashboard();
  });
  byId("caregiver-recipients").addEventListener("change", () => {
    state.reminderSettings.recipientIds = [...byId("caregiver-recipients").querySelectorAll('input[name="caregiver-recipient"]:checked')].map((input) => input.value);
    addHistory(`Caregiver alert recipients updated in this preview.`);
    renderDashboard();
  });
  byId("caregiver-alerts").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-alert-ack]");
    if (!button) return;
    const alert = state.caregiverAlerts.find((item) => item.id === button.dataset.alertAck);
    if (!alert || alert.acknowledgedAt || alert.resolvedAt) return;
    alert.acknowledgedAt = new Date().toISOString();
    alert.acknowledgedBy = "Maya Sharma";
    addHistory(`Caregiver alert for ${alert.medicineName} acknowledged by ${alert.acknowledgedBy}.`, alert.acknowledgedAt);
    showToast(`Caregiver alert acknowledged for ${alert.medicineName}.`);
    renderDashboard();
  });

  byId("stock-alert-toggle").addEventListener("change", () => {
    state.stockAlertSettings.notifyCaregivers = byId("stock-alert-toggle").checked;
    addHistory(`Caregiver refill alerts ${state.stockAlertSettings.notifyCaregivers ? "enabled" : "disabled"} in this preview.`);
    renderDashboard();
  });
  byId("stock-recipients").addEventListener("change", () => {
    state.stockAlertSettings.recipientIds = [...byId("stock-recipients").querySelectorAll('input[name="stock-recipient"]:checked')].map((input) => input.value);
    addHistory("Caregiver refill alert recipients updated in this preview.");
    renderDashboard();
  });
  byId("stock-alerts").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-stock-alert-ack]");
    if (!button) return;
    const alert = state.stockAlerts.find((item) => item.id === button.dataset.stockAlertAck);
    if (!alert || alert.acknowledgedAt || alert.resolvedAt) return;
    alert.acknowledgedAt = new Date().toISOString();
    alert.acknowledgedBy = "Maya Sharma";
    addHistory(`Refill alert for ${alert.medicineName} acknowledged by ${alert.acknowledgedBy}.`, alert.acknowledgedAt);
    showToast(`Refill alert acknowledged for ${alert.medicineName}.`);
    renderDashboard();
  });

  byId("notifications-button").addEventListener("click", async () => {
    if (!("Notification" in window)) {
      showToast("Browser notifications aren’t supported here. The reminder schedule still appears in the app.");
      return;
    }
    if (!window.isSecureContext) {
      showToast("Browser reminders need a secure site or localhost. The reminder schedule still appears in the app.");
      return;
    }
    try {
      const permission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
      if (permission === "granted") {
        scheduleBrowserAlerts();
        scheduleAppointmentReminders();
        addHistory("Browser reminders enabled for this open preview session.");
        showToast("Browser reminders are enabled while this page remains open.");
      } else {
        showToast("Browser notification permission wasn’t granted. You can still use the schedule on this page.");
      }
    } catch {
      showToast("Couldn’t enable browser reminders in this preview.");
    }
  });

  seedExampleReport();
  renderConsent();
  renderDashboard();
  renderAppointments();
  renderRecords();
  renderActivity();
  updateProfileDisplay();
  if (window.location.hash === "#family") switchPage("family");
  if (window.location.hash === "#medicines") switchPage("medicines");
  if (window.location.hash === "#appointments") switchPage("appointments");
  if (window.location.hash === "#records") switchPage("records");
  if (window.location.hash === "#activity") switchPage("activity");
})();
