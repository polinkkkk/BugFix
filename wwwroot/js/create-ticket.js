const projectId = new URLSearchParams(location.search).get("projectId");
const projectPath = `/api/projects/${encodeURIComponent(projectId || "")}`;
const returnUrl = projectId ? `project.html?id=${encodeURIComponent(projectId)}` : "projects.html";
const form = document.getElementById("ticket-form");
const fields = document.getElementById("form-fields");
const nameInput = document.getElementById("ticket-name");
const descriptionInput = document.getElementById("ticket-description");
const stepsInput = document.getElementById("ticket-steps");
const priorityInput = document.getElementById("ticket-priority");
const deadlineInput = document.getElementById("ticket-deadline");
const calendar = document.getElementById("date-calendar");
const calendarDays = document.getElementById("calendar-days");
const fileInput = document.getElementById("attachment-input");
const dropZone = document.getElementById("file-drop-zone");
const attachmentList = document.getElementById("attachment-list");
const addFileButton = document.getElementById("add-file-button");
const createButton = document.getElementById("create-button");
const notice = document.getElementById("page-notice");
const formError = document.getElementById("form-error");
const attachmentError = document.getElementById("attachment-error");
const attachments = new Map();
const allowedExtensions = new Set(["png", "jpg", "jpeg", "webp", "pdf", "txt", "log"]);
const maxFileSize = 20 * 1024 * 1024;

let currentUser = null;
let canCreate = false;
let isSubmitting = false;
let hasSubmitted = false;
let calendarYear;
let calendarMonth;

document.getElementById("back-link").href = returnUrl;

function showNotice(title = "", description = "", isError = false) {
    notice.hidden = !title;
    notice.classList.toggle("is-error", isError);
    document.getElementById("notice-title").textContent = title;
    document.getElementById("notice-description").textContent = description;
}

function setFieldError(input, message = "") {
    input.classList.toggle("is-invalid", Boolean(message));
    const error = document.getElementById(`${input.id}-error`);
    error.textContent = message;
    error.hidden = !message;
}

function todayIso() {
    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: currentUser?.timeZoneId || Intl.DateTimeFormat().resolvedOptions().timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
    }).formatToParts(new Date());
    const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
    return `${values.year}-${values.month}-${values.day}`;
}

function dateIso(year, month, day) {
    return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function parseDeadline(value) {
    const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value.trim());
    if (!match) return null;

    const [, dayText, monthText, yearText] = match;
    const day = Number(dayText);
    const month = Number(monthText);
    const year = Number(yearText);
    if (year < 1 || month < 1 || month > 12 || day < 1) return null;

    const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const monthLengths = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return day <= monthLengths[month - 1] ? dateIso(year, month, day) : null;
}

function displayDate(iso) {
    return iso.split("-").reverse().join(".");
}

function deadlineError() {
    if (!deadlineInput.value.trim()) return "Выберите дедлайн.";
    const iso = parseDeadline(deadlineInput.value);
    if (!iso) return "Такой даты не существует. Укажите дату в формате ДД.ММ.ГГГГ.";
    if (iso < todayIso()) return `Не раньше ${displayDate(todayIso())}.`;
    return "";
}

function syncLayout() {
    form.classList.toggle("is-filled", Boolean(nameInput.value.trim() && descriptionInput.value.trim() && stepsInput.value.trim()));
}

function renderCalendar() {
    const today = todayIso();
    const selected = parseDeadline(deadlineInput.value);
    const monthDate = new Date(Date.UTC(calendarYear, calendarMonth, 1));
    document.getElementById("calendar-month").textContent = new Intl.DateTimeFormat("ru-RU", {
        month: "long", year: "numeric", timeZone: "UTC"
    }).format(monthDate);
    document.getElementById("previous-month").disabled = isSubmitting || dateIso(calendarYear, calendarMonth + 1, 1).slice(0, 7) <= today.slice(0, 7);
    document.getElementById("next-month").disabled = isSubmitting || calendarYear === 9999 && calendarMonth === 11;

    const offset = (monthDate.getUTCDay() + 6) % 7;
    const daysInMonth = new Date(Date.UTC(calendarYear, calendarMonth + 1, 0)).getUTCDate();
    const fragment = document.createDocumentFragment();
    for (let index = 0; index < offset; index++) fragment.append(document.createElement("span"));

    for (let day = 1; day <= daysInMonth; day++) {
        const iso = dateIso(calendarYear, calendarMonth + 1, day);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "calendar-day";
        button.textContent = day;
        button.title = displayDate(iso);
        button.disabled = iso < today || isSubmitting;
        button.classList.toggle("is-today", iso === today);
        button.classList.toggle("is-selected", iso === selected);
        button.addEventListener("click", () => {
            deadlineInput.value = displayDate(iso);
            calendar.hidden = true;
            setFieldError(deadlineInput);
            if (!isSubmitting) showNotice();
            deadlineInput.focus();
        });
        fragment.append(button);
    }
    calendarDays.replaceChildren(fragment);
}

function openCalendar() {
    if (!canCreate || isSubmitting) return;
    const selected = parseDeadline(deadlineInput.value);
    const start = selected && selected >= todayIso() ? selected : todayIso();
    const [year, month] = start.split("-").map(Number);
    calendarYear = year;
    calendarMonth = month - 1;
    renderCalendar();
    calendar.hidden = false;
}

document.getElementById("calendar-button").addEventListener("click", () => {
    if (calendar.hidden) openCalendar();
    else calendar.hidden = true;
});
deadlineInput.addEventListener("click", openCalendar);
deadlineInput.addEventListener("keydown", event => {
    if (event.key === "ArrowDown") {
        event.preventDefault();
        openCalendar();
    }
});
document.getElementById("previous-month").addEventListener("click", () => {
    if (--calendarMonth < 0) { calendarMonth = 11; calendarYear--; }
    renderCalendar();
});
document.getElementById("next-month").addEventListener("click", () => {
    if (++calendarMonth > 11) { calendarMonth = 0; calendarYear++; }
    renderCalendar();
});
document.addEventListener("click", event => {
    if (!event.target.closest("#deadline-wrapper")) calendar.hidden = true;
});
document.addEventListener("keydown", event => {
    if (event.key === "Escape") calendar.hidden = true;
});

function fileSize(bytes) {
    return bytes < 1024 * 1024
        ? `${Math.max(1, Math.round(bytes / 1024))} КБ`
        : `${(bytes / (1024 * 1024)).toLocaleString("ru-RU", { maximumFractionDigits: 1 })} МБ`;
}

function updateAttachment(item) {
    const busy = item.state === "uploading";
    item.row.querySelector(".attachment-name").textContent = item.file.name;
    item.row.querySelector(".attachment-meta").textContent = `${fileSize(item.file.size)} · ${busy ? `${item.progress}%` : item.state === "uploaded" ? "Загружено" : "Ошибка загрузки"}`;
    const progress = item.row.querySelector(".upload-progress");
    progress.value = item.progress;
    progress.hidden = !busy;
    const error = item.row.querySelector(".attachment-error");
    error.textContent = item.error || "";
    error.hidden = !item.error;
}

function updateControls() {
    const values = [...attachments.values()];
    const uploading = values.some(item => item.state === "uploading");
    const failed = values.some(item => item.state === "failed");
    const hasFiles = values.length > 0;
    fields.disabled = !canCreate || isSubmitting;
    createButton.disabled = !canCreate || isSubmitting || uploading || failed;
    attachmentList.hidden = !hasFiles;
    dropZone.hidden = hasFiles;
    addFileButton.hidden = !hasFiles || uploading;
    document.getElementById("file-limits").hidden = hasFiles;
    document.getElementById("upload-hint").hidden = !uploading;
    document.getElementById("button-spinner").hidden = !isSubmitting;
    document.getElementById("submit-text").textContent = isSubmitting ? "Создаём..." : "Создать";
    form.classList.toggle("is-submitting", isSubmitting);
}

async function removeAttachment(item) {
    if (isSubmitting || !attachments.has(item.key)) return;
    if (item.state === "uploading") {
        item.removeAfterUpload = true;
        item.row.querySelector(".remove-file-button").disabled = true;
        return;
    }
    const button = item.row.querySelector(".remove-file-button");
    button.disabled = true;
    try {
        if (item.id) await deleteJson(`${projectPath}/tickets/attachments/${encodeURIComponent(item.id)}`);
        attachments.delete(item.key);
        item.row.remove();
        updateControls();
    } catch (error) {
        item.error = error.message;
        updateAttachment(item);
        button.disabled = false;
    }
}

async function uploadAttachment(file) {
    const row = document.getElementById("attachment-template").content.firstElementChild.cloneNode(true);
    const item = { key: crypto.randomUUID(), file, row, state: "uploading", progress: 0, id: null };
    attachments.set(item.key, item);
    attachmentList.append(row);
    row.querySelector(".remove-file-button").addEventListener("click", () => removeAttachment(item));
    updateAttachment(item);
    updateControls();

    try {
        const result = await uploadFile(`${projectPath}/tickets/attachments`, file, progress => {
            item.progress = progress;
            updateAttachment(item);
        });
        item.id = result.id;
        item.state = "uploaded";
        item.progress = 100;
    } catch (error) {
        item.state = "failed";
        item.error = error.message;
        if (error.status === 401) location.replace("login.html");
    }
    updateAttachment(item);
    updateControls();
    if (item.removeAfterUpload) {
        row.querySelector(".remove-file-button").disabled = false;
        await removeAttachment(item);
    }
}

function addFiles(files) {
    if (!canCreate || isSubmitting) return;
    const errors = [];
    for (const file of files) {
        const extension = file.name.split(".").pop().toLowerCase();
        if (!allowedExtensions.has(extension)) errors.push(`«${file.name}»: выберите PNG, JPG, WEBP, PDF, TXT или LOG.`);
        else if (file.size === 0) errors.push(`«${file.name}»: файл пуст.`);
        else if (file.size > maxFileSize) errors.push(`«${file.name}»: размер больше 20 МБ.`);
        else uploadAttachment(file);
    }
    attachmentError.textContent = errors.join(" ");
    attachmentError.hidden = errors.length === 0;
    fileInput.value = "";
}

dropZone.addEventListener("click", () => fileInput.click());
addFileButton.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", () => addFiles([...fileInput.files]));
const attachmentSection = document.querySelector(".attachments-section");
let dragDepth = 0;
attachmentSection.addEventListener("dragenter", event => {
    event.preventDefault();
    if (canCreate && !isSubmitting && event.dataTransfer.types.includes("Files")) {
        dragDepth++;
        attachmentSection.classList.add("is-dragging");
    }
});

attachmentSection.addEventListener("dragover", event => event.preventDefault());
attachmentSection.addEventListener("dragleave", event => {
    event.preventDefault();
    if (--dragDepth <= 0) { dragDepth = 0; attachmentSection.classList.remove("is-dragging"); }
});

attachmentSection.addEventListener("drop", event => {
    event.preventDefault();
    dragDepth = 0;
    attachmentSection.classList.remove("is-dragging");
    addFiles([...event.dataTransfer.files]);
});

document.addEventListener("dragover", event => { if (event.dataTransfer.types.includes("Files")) event.preventDefault(); });
document.addEventListener("drop", event => { if (event.dataTransfer.types.includes("Files")) event.preventDefault(); });

const textFields = [
    [nameInput, "Введите название тикета."],
    [descriptionInput, "Опишите проблему."],
    [stepsInput, "Опишите шаги воспроизведения."]
];

for (const [input, message] of textFields) {
    input.addEventListener("input", () => {
        setFieldError(input, hasSubmitted && !input.value.trim() ? message : "");
        syncLayout();
        if (!isSubmitting) { formError.hidden = true; showNotice(); }
    });
}
priorityInput.addEventListener("change", () => setFieldError(priorityInput));
deadlineInput.addEventListener("input", () => { setFieldError(deadlineInput); showNotice(); });

function validateForm() {
    let valid = true;
    let otherErrors = false;
    for (const [input, message] of textFields) {
        const error = input.value.trim() ? "" : message;
        setFieldError(input, error);
        if (error) { valid = false; otherErrors = true; }
    }

    const priorityError = ["1", "2", "3"].includes(priorityInput.value) ? "" : "Выберите приоритет.";
    setFieldError(priorityInput, priorityError);

    if (priorityError) { valid = false; otherErrors = true; }
    const dateError = deadlineError();
    setFieldError(deadlineInput, dateError);

    if (dateError) valid = false;
    formError.hidden = !otherErrors;
    form.classList.toggle("has-errors", otherErrors);

    if (dateError && !otherErrors) {
        showNotice("Проверьте дедлайн", parseDeadline(deadlineInput.value)
            ? "Дата должна быть не раньше текущего дня."
            : "Укажите существующую дату в формате ДД.ММ.ГГГГ.", true);
    } else showNotice();

    if (!valid) form.querySelector(".is-invalid")?.focus();
    return valid;
}

form.addEventListener("submit", async event => {
    event.preventDefault();

    if (!canCreate || isSubmitting || [...attachments.values()].some(item => item.state !== "uploaded")) return;
    hasSubmitted = true;
    calendar.hidden = true;

    if (!validateForm()) return;

    isSubmitting = true;
    form.classList.remove("has-errors");
    showNotice("Создаём тикет", "Повторное нажатие недоступно во время отправки.");
    updateControls();
    try {
        await postJson(`${projectPath}/tickets`, {
            name: nameInput.value.trim(),
            description: descriptionInput.value.trim(),
            stepsToReproduce: stepsInput.value.trim(),
            priority: Number(priorityInput.value),
            deadline: parseDeadline(deadlineInput.value),
            attachmentIds: [...attachments.values()].map(item => item.id)
        });
        location.assign(returnUrl);
    } 
    catch (error) {
        if (error.status === 401) location.replace("login.html");
        const inputs = { name: nameInput, description: descriptionInput, stepstoreproduce: stepsInput, priority: priorityInput, deadline: deadlineInput };

        for (const [field, messages] of Object.entries(error.errors || {})) {
            const input = inputs[field.toLowerCase()];
            if (input) setFieldError(input, [].concat(messages).join(" "));
        }

        showNotice("Не удалось создать тикет", error.message, true);
        isSubmitting = false;
        updateControls();
    }
});

document.getElementById("cancel-button").addEventListener("click", async () => {
    if (isSubmitting) return;
    canCreate = false;
    updateControls();
    await Promise.allSettled([...attachments.values()].filter(item => item.id).map(item =>
        deleteJson(`${projectPath}/tickets/attachments/${encodeURIComponent(item.id)}`)));
    location.assign(returnUrl);
});
document.getElementById("back-link").addEventListener("click", event => { if (isSubmitting) event.preventDefault(); });

async function loadPage() {
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(projectId || "")) {
        showNotice("Не удалось открыть форму", "Откройте создание тикета из проекта.", true);
        return;
    }
    try {
        const [user, project] = await Promise.all([getJson("/api/auth/me"), getProject(projectId)]);
        currentUser = user;
        canCreate = project.myRole === "Tester" && !user.isTeacher;
        document.getElementById("page-description").textContent = `${project.name} · Вы — ${canCreate ? "Тестировщик" : ({ Developer: "Разработчик", TeamLead: "Тимлид", Teacher: "Преподаватель" }[project.myRole] || project.myRole)}`;
        document.getElementById("ticket-author").textContent = user.userName;
        const avatar = document.getElementById("user-avatar");

        if (avatar) {
            avatar.textContent = user.userName.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join("").toUpperCase();
            avatar.title = user.userName;
        }
        
        if (!canCreate) showNotice("Создание тикета недоступно", "Создать тикет может только тестировщик этого проекта.", true);
        updateControls();
     }
      
    catch (error) {
        document.getElementById("page-description").textContent = "Не удалось загрузить данные проекта.";
        showNotice("Не удалось открыть форму", error.message, true);
    }
}

loadPage();
