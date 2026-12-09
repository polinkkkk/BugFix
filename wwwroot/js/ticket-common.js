const TicketPage = (() => {
    const params = new URLSearchParams(location.search);
    const projectId = params.get("projectId");
    const ticketId = params.get("id");
    const query = `projectId=${encodeURIComponent(projectId || "")}&id=${encodeURIComponent(ticketId || "")}`;
    const viewUrl = `ticket.html?${query}`;
    const editUrl = `edit-ticket.html?${query}`;
    const projectUrl = projectId ? `project.html?id=${encodeURIComponent(projectId)}` : "projects.html";
    const statusNames = { New: "Новый", InProgress: "В работе", InReview: "На проверке", Closed: "Закрыт" };
    const priorityNames = { 1: "1 — Высокий", 2: "2 — Средний", 3: "3 — Низкий" };
    let user = null;

    function updateOverflow() {
        document.body.classList.toggle("has-page-overflow", document.getElementById("ticket-page").getBoundingClientRect().bottom > innerHeight);
    }

    new ResizeObserver(updateOverflow).observe(document.getElementById("ticket-page"));
    window.addEventListener("resize", updateOverflow);

    function showNotice(title = "", description = "", type = "info") {
        const notice = document.getElementById("page-notice");
        notice.hidden = !title;
        notice.classList.toggle("is-error", type === "error");
        notice.classList.toggle("is-success", type === "success");
        notice.classList.toggle("is-warning", type === "warning");
        notice.querySelector(".notice-icon").textContent = type === "success" ? "✓" : "!";
        document.getElementById("notice-title").textContent = title;
        document.getElementById("notice-description").textContent = description;
    }

    function displayDate(iso) {
        return iso ? iso.split("-").reverse().join(".") : "Не указан";
    }

    function httpUrl(value) {
        if (!/^https?:\/\//i.test(value)) return null;
        try {
            const url = new URL(value);
            return url.hostname ? url : null;
        } catch {
            return null;
        }
    }

    function timeZone() {
        const zone = user?.timeZoneId || Intl.DateTimeFormat().resolvedOptions().timeZone;
        try {
            new Intl.DateTimeFormat("ru-RU", { timeZone: zone }).format();
            return zone;
        } catch {
            return Intl.DateTimeFormat().resolvedOptions().timeZone;
        }
    }

    function todayIso() {
        const parts = new Intl.DateTimeFormat("en-CA", {
            timeZone: timeZone(), year: "numeric", month: "2-digit", day: "2-digit"
        }).formatToParts(new Date());
        const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
        return `${values.year}-${values.month}-${values.day}`;
    }

    function parseDeadline(value) {
        const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value.trim());
        if (!match) return null;
        const [, dayText, monthText, yearText] = match;
        const day = Number(dayText);
        const month = Number(monthText);
        const year = Number(yearText);
        if (year < 1 || month < 1 || month > 12 || day < 1) return null;
        const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
        const lengths = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
        return day <= lengths[month - 1] ? `${yearText}-${monthText}-${dayText}` : null;
    }

    function formatTimestamp(value) {
        return new Intl.DateTimeFormat("ru-RU", { timeZone: timeZone(), day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(value));
    }

    function formatFileSize(bytes) {
        return bytes < 1024 ? `${bytes} Б` : `${(bytes / 1024).toLocaleString("ru-RU", { maximumFractionDigits: 1 })} КБ`;
    }

    function renderFacts(ticket) {
        document.getElementById("ticket-status").textContent = statusNames[ticket.status] || ticket.status;
        document.getElementById("ticket-author").textContent = ticket.author.userName;
        document.getElementById("ticket-priority-value").textContent = priorityNames[ticket.priority] || ticket.priority;
        document.getElementById("ticket-deadline-value").textContent = displayDate(ticket.deadline);
        document.getElementById("ticket-assignees-value").textContent = ticket.assignments?.length
            ? ticket.assignments.map(member => member.userName).join("\n")
            : "Не назначен";
    }

    async function load() {
        const guid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
        if (!guid.test(projectId || "") || !guid.test(ticketId || "")) {
            throw new Error("Откройте тикет из списка тикетов проекта.");
        }
        const [currentUser, project, ticket] = await Promise.all([
            getJson("/api/auth/me"), getProject(projectId), getTicket(projectId, ticketId)
        ]);
        user = currentUser;
        const avatar = document.getElementById("avatar");
        avatar.textContent = user.userName.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join("").toUpperCase();
        avatar.title = user.userName;
        renderFacts(ticket);
        return { user, project, ticket, canEdit: project.myRole === "TeamLead" && !user.isTeacher && ticket.status !== "Closed" };
    }

    function loading(active) {
        document.getElementById("loading-panel").hidden = !active;
        document.getElementById("retry-button").hidden = true;
    }

    function loadFailed(error) {
        document.getElementById("page-description").textContent = "Данные тикета недоступны.";
        showNotice("Не удалось открыть тикет", error.message, "error");
        document.getElementById("retry-button").hidden = false;
    }

    function number(ticket) {
        return `BF-${ticket.id.slice(0, 6).toUpperCase()}`;
    }

    return { projectId, ticketId, viewUrl, editUrl, projectUrl, showNotice, displayDate, todayIso, parseDeadline, formatTimestamp, formatFileSize, renderFacts, load, loading, loadFailed, number, httpUrl };
})();

