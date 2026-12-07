const form = document.getElementById("ticket-form");
const fields = document.getElementById("form-fields");
const priorityInput = document.getElementById("ticket-priority");
const deadlineInput = document.getElementById("ticket-deadline");
const reasonInput = document.getElementById("change-reason");
const assigneesToggle = document.getElementById("assignees-toggle");
const assigneesDropdown = document.getElementById("assignees-dropdown");
const calendar = document.getElementById("date-calendar");
const selectedDevelopers = new Set();
let developers = [];
let ticket = null;
let canEdit = false;
let isSaving = false;
let calendarYear;
let calendarMonth;

document.getElementById("back-link").href = TicketPage.viewUrl;
document.getElementById("back-link").textContent = "← К тикету";

function setFieldError(input, message = "") {
    input.classList.toggle("is-invalid", Boolean(message));
    const error = document.getElementById(`${input.id}-error`);
    error.textContent = message;
    error.hidden = !message;
}

function setAssigneesError(message = "") {
    assigneesToggle.classList.toggle("is-invalid", Boolean(message));
    const error = document.getElementById("assignees-error");
    error.textContent = message;
    error.hidden = !message;
}

function renderAssigneesSummary() {
    const names = developers.filter(member => selectedDevelopers.has(member.id)).map(member => member.userName);
    const summary = document.getElementById("assignees-summary");
    summary.textContent = names.length ? names.join("; ") : "Ответственных не назначено";
    summary.title = summary.textContent;
}

function renderDevelopers() {
    const fragment = document.createDocumentFragment();
    const template = document.getElementById("developer-template");

    for (const developer of developers) {
        const row = template.content.firstElementChild.cloneNode(true);
        const checkbox = row.querySelector("input");
        checkbox.value = developer.id;
        checkbox.checked = selectedDevelopers.has(developer.id);
        row.querySelector(".developer-name").textContent = developer.userName;
        checkbox.addEventListener("change", () => {
            if (checkbox.checked) selectedDevelopers.add(developer.id);
            else selectedDevelopers.delete(developer.id);
            setAssigneesError();
            renderAssigneesSummary();
        });
        fragment.append(row);
    }
    document.getElementById("developer-list").replaceChildren(fragment);
    document.getElementById("empty-developers").hidden = developers.length !== 0;
    renderAssigneesSummary();
}

assigneesToggle.addEventListener("click", () => {
    assigneesDropdown.hidden = !assigneesDropdown.hidden;
    calendar.hidden = true;
});

document.addEventListener("click", event => {
    if (!document.getElementById("assignees-field").contains(event.target)) assigneesDropdown.hidden = true;
    if (!document.querySelector(".deadline-field").contains(event.target)) calendar.hidden = true;
});

document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
        if (!assigneesDropdown.hidden) assigneesToggle.focus();
        if (!calendar.hidden) document.getElementById("calendar-button").focus();
        assigneesDropdown.hidden = true;
        calendar.hidden = true;
    }
});

function dateIso(year, month, day) {
    return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function renderCalendar() {
    const today = TicketPage.todayIso();
    const selected = TicketPage.parseDeadline(deadlineInput.value);
    const first = new Date(0);
    first.setUTCFullYear(calendarYear, calendarMonth, 1);
    document.getElementById("calendar-month").textContent = new Intl.DateTimeFormat("ru-RU", { month: "long", year: "numeric", timeZone: "UTC" }).format(first);
    document.getElementById("previous-month").disabled = dateIso(calendarYear, calendarMonth + 1, 1).slice(0, 7) <= today.slice(0, 7);
    document.getElementById("next-month").disabled = calendarYear === 9999 && calendarMonth === 11;
    const end = new Date(first);
    end.setUTCMonth(calendarMonth + 1, 0);
    const fragment = document.createDocumentFragment();
    const offset = (first.getUTCDay() + 6) % 7;

    for (let index = 0; index < offset; index++) fragment.append(document.createElement("span"));

    for (let day = 1; day <= end.getUTCDate(); day++) {
        const iso = dateIso(calendarYear, calendarMonth + 1, day);
        const button = document.getElementById("calendar-day-template").content.firstElementChild.cloneNode(true);
        button.textContent = day;
        button.title = TicketPage.displayDate(iso);
        button.disabled = iso < today;
        button.classList.toggle("is-today", iso === today);
        button.classList.toggle("is-selected", iso === selected);
        button.addEventListener("click", () => {
            deadlineInput.value = TicketPage.displayDate(iso);
            setFieldError(deadlineInput);
            calendar.hidden = true;
            deadlineInput.focus();
        });
        fragment.append(button);
    }
    document.getElementById("calendar-days").replaceChildren(fragment);
}

document.getElementById("calendar-button").addEventListener("click", () => {
    if (!calendar.hidden) {
        calendar.hidden = true;
        return;
    }
    const selected = TicketPage.parseDeadline(deadlineInput.value);
    const start = selected && selected >= TicketPage.todayIso() ? selected : TicketPage.todayIso();
    const [year, month] = start.split("-").map(Number);
    calendarYear = year;
    calendarMonth = month - 1;
    renderCalendar();
    assigneesDropdown.hidden = true;
    calendar.hidden = false;
});

function moveMonth(offset) {
    calendarMonth += offset;
    if (calendarMonth < 0) { calendarMonth = 11; calendarYear--; }
    if (calendarMonth > 11) { calendarMonth = 0; calendarYear++; }
    renderCalendar();
}

document.getElementById("previous-month").addEventListener("click", () => moveMonth(-1));
document.getElementById("next-month").addEventListener("click", () => moveMonth(1));
priorityInput.addEventListener("change", () => setFieldError(priorityInput));
deadlineInput.addEventListener("input", () => setFieldError(deadlineInput));
reasonInput.addEventListener("input", () => setFieldError(reasonInput));

function validateForm() {
    const priorityError = ["1", "2", "3"].includes(priorityInput.value) ? "" : "Выберите приоритет.";
    const iso = TicketPage.parseDeadline(deadlineInput.value);
    let deadlineError = "";

    if (!deadlineInput.value.trim()) deadlineError = "Укажите дедлайн.";

    else if (!iso) deadlineError = "Укажите существующую дату в формате ДД.ММ.ГГГГ.";

    else if (iso < TicketPage.todayIso()) deadlineError = "Не раньше текущей даты.";

    setFieldError(priorityInput, priorityError);
    setFieldError(deadlineInput, deadlineError);
    setFieldError(reasonInput);
    setAssigneesError();

    if (priorityError || deadlineError) {
        const missing = !priorityInput.value || !deadlineInput.value.trim();
        TicketPage.showNotice(missing ? "Заполните обязательные поля" : "Не удалось сохранить изменения",
            missing ? "Выберите приоритет и укажите дедлайн." : iso ? "Дата должна быть не раньше текущего дня." : "Укажите существующую дату в формате ДД.ММ.ГГГГ.", "error");
        form.querySelector(".is-invalid")?.focus();
        return false;
    }
    return true;
}

function updateSaving(saving) {
    isSaving = saving;
    fields.disabled = saving || !canEdit;
    document.getElementById("button-spinner").hidden = !saving;
    document.getElementById("save-text").textContent = saving ? "Сохраняем..." : "Сохранить изменения";

    if (saving) {
        assigneesDropdown.hidden = true;
        calendar.hidden = true;
    }
}

form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!canEdit || isSaving || !validateForm()) return;
    updateSaving(true);
    TicketPage.showNotice("Сохраняем изменения", "Приоритет, дедлайн и назначение пока не изменены.");
    try {
        const updated = await updateTicket(TicketPage.projectId, TicketPage.ticketId, {
            version: ticket.version,
            priority: Number(priorityInput.value),
            deadline: TicketPage.parseDeadline(deadlineInput.value),
            developerIds: [...selectedDevelopers],
            changeReason: reasonInput.value.trim() || null
        });
        try {
            sessionStorage.setItem(`bugfix-ticket-saved:${TicketPage.projectId}:${TicketPage.ticketId}`, updated.version);
        } 
        catch {
            ticket = updated;
            TicketPage.renderFacts(updated);
            TicketPage.showNotice("Изменения сохранены", "Приоритет, дедлайн и ответственные обновлены.", "success");
            updateSaving(false);
            return;
        }
        
        location.assign(TicketPage.viewUrl);
    } 
    
    catch (error) {
        const inputs = { priority: priorityInput, deadline: deadlineInput, changereason: reasonInput };
        for (const [field, messages] of Object.entries(error.errors || {})) {
            const key = field.replace(/^\$\./, "").toLowerCase();
            const message = [].concat(messages).join(" ");
            if (inputs[key]) setFieldError(inputs[key], message);
            if (key === "developerids") setAssigneesError(message);
        }
        TicketPage.showNotice("Не удалось сохранить изменения", error.message || "Попробуйте снова.", "error");
        updateSaving(false);
    }
});

document.getElementById("cancel-button").addEventListener("click", () => {
    if (!isSaving) location.assign(TicketPage.viewUrl);
});
document.getElementById("back-link").addEventListener("click", event => {
    if (isSaving) event.preventDefault();
});

async function loadEditor() {
    canEdit = false;
    fields.disabled = true;
    TicketPage.loading(true);
    TicketPage.showNotice();
    document.getElementById("ticket-content").hidden = true;
    try {
        const result = await TicketPage.load();
        ticket = result.ticket;
        document.getElementById("page-title").textContent = `Корректировка тикета ${TicketPage.number(ticket)}`;
        document.getElementById("page-description").textContent = `${result.project.name} · ${ticket.name}`;
        document.title = `Корректировка ${TicketPage.number(ticket)} — BugFix`;
        if (!result.canEdit) {
            TicketPage.showNotice("Редактирование недоступно", ticket.status === "Closed" ? "Закрытый тикет нельзя редактировать." : "Редактировать тикет может только тимлид этого ПО.", "error");
            return;
        }
        canEdit = true;
        developers = result.project.members.filter(member => member.role === "Developer").sort((left, right) => left.userName.localeCompare(right.userName, "ru"));
        selectedDevelopers.clear();
        for (const member of ticket.assignments || []) selectedDevelopers.add(member.id);
        renderDevelopers();
        priorityInput.value = ticket.priority;
        deadlineInput.value = TicketPage.displayDate(ticket.deadline);
        updateSaving(false);
        document.getElementById("ticket-content").hidden = false;
        TicketPage.showNotice("Редактирование параметров", "Можно назначить одного или нескольких разработчиков из участников ПО.");
    } catch (error) {
        TicketPage.loadFailed(error);
    } finally {
        document.getElementById("loading-panel").hidden = true;
    }
}

document.getElementById("retry-button").addEventListener("click", loadEditor);
loadEditor();
