const params = new URLSearchParams(location.search);
const projectId = params.get("id");
const validId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

const projectContent = document.getElementById("project-content");
const projectName = document.getElementById("project-name");
const description = document.getElementById("project-description");
const pageError = document.getElementById("page-error");
const retryProject = document.getElementById("retry-project");
const deleteButton = document.getElementById("delete-project");
const deleteDialog = document.getElementById("delete-project-modal");
const deleteCancelButton = document.getElementById("cancel-delete-project");
const deleteConfirmButton = document.getElementById("confirm-delete-project");
const deleteModalError = document.getElementById("delete-modal-error");
const filters = document.getElementById("ticket-filters");
const search = document.getElementById("ticket-search");
const statusFilter = document.getElementById("status-filter");
const priorityFilter = document.getElementById("priority-filter");
const ticketList = document.getElementById("ticket-list");
const ticketTemplate = document.getElementById("ticket-template");
const ticketsLoading = document.getElementById("tickets-loading");
const ticketsError = document.getElementById("tickets-error");
const emptyTickets = document.getElementById("empty-tickets");
const noResults = document.getElementById("no-results");

const roles = {
    Tester: "Тестировщик",
    Developer: "Разработчик",
    TeamLead: "Тимлид",
    Teacher: "Преподаватель"
};

const statuses = {
    New: "Новый",
    InProgress: "В работе",
    InReview: "На проверке",
    Closed: "Закрыт"
};

const roleForms = {
    TeamLead: ["Тимлид", "Тимлида", "Тимлидов"],
    Developer: ["Разработчик", "Разработчика", "Разработчиков"],
    Tester: ["Тестировщик", "Тестировщика", "Тестировщиков"],
    Teacher: ["Преподаватель", "Преподавателя", "Преподавателей"]
};

let project = null;
let tickets = [];
let canManage = false;
let isLoadingProject = false;
let isLoadingTickets = false;
let isDeleting = false;

function pluralize(count, forms) {
    const lastTwo = count % 100;
    const last = count % 10;

    return forms[lastTwo >= 11 && lastTwo <= 14 ? 2 : last === 1 ? 0 : last >= 2 && last <= 4 ? 1 : 2];
}

function showPageError(message = "", allowRetry = false) {
    document.getElementById("page-error-text").textContent = message;
    pageError.hidden = !message;
    retryProject.hidden = !allowRetry;
}

function renderProject(user) {
    document.title = `${project.name} — BugFix`;
    projectName.textContent = project.name;
    description.textContent = `Вы — ${roles[project.myRole] || project.myRole} · ${project.members.length} ${pluralize(project.members.length, ["участник", "участника", "участников"])}`;

    const avatar = document.getElementById("avatar");
    avatar.textContent = user.userName.trim().split(/\s+/).slice(0, 2).map(part => Array.from(part)[0]).join("").toUpperCase();
    avatar.title = user.userName;

    canManage = project.myRole === "TeamLead" && !user.isTeacher;
    const canCreate = project.myRole === "Tester" && !user.isTeacher;

    deleteButton.hidden = !canManage;
    const manageLink = document.getElementById("manage-members");
    manageLink.hidden = !canManage;
    manageLink.href = `add-teamates.html?id=${encodeURIComponent(projectId)}`;

    document.querySelectorAll(".create-ticket-link").forEach(link => {
        link.hidden = !canCreate;
        link.href = `create-ticket.html?projectId=${encodeURIComponent(projectId)}`;
    });

    const repositoryLink = document.getElementById("repository-link");
    document.getElementById("repository-name").textContent = project.repositoryUrl.replace(/^https?:\/\//i, "");
    repositoryLink.hidden = true;
    repositoryLink.removeAttribute("href");

    try {
        const url = new URL(project.repositoryUrl);

        if (["https:", "http:"].includes(url.protocol)) {
            repositoryLink.href = url.href;
            repositoryLink.hidden = false;
        }
    } catch {
        repositoryLink.hidden = true;
    }

    document.getElementById("team-summary").textContent = Object.entries(roleForms)
        .map(([role, forms]) => {
            const members = project.members.filter(member => member.role === role);

            if (!members.length) {
                return "";
            }

            const currentUserOnly = members.length === 1 && members[0].userId === user.id;
            return `${members.length} ${pluralize(members.length, forms)}${currentUserOnly ? " — вы" : ""}`;
        })
        .filter(Boolean)
        .join(" · ");
}

function renderTicket(ticket) {
    const card = ticketTemplate.content.firstElementChild.cloneNode(true);
    card.href = `ticket.html?projectId=${encodeURIComponent(projectId)}&id=${encodeURIComponent(ticket.id)}`;
    card.dataset.ticketId = ticket.id;
    card.classList.toggle("is-overdue", ticket.isOverdue);

    const number = card.querySelector(".ticket-number");
    number.textContent = `BF-${ticket.id.slice(0, 6).toUpperCase()}`;
    number.title = ticket.id;

    card.querySelector(".ticket-name").textContent = ticket.name;
    card.querySelector(".ticket-status").textContent = statuses[ticket.status] || ticket.status;

    const date = ticket.deadline.split("-").reverse().join(".");
    card.querySelector(".ticket-meta").textContent = `Приоритет: ${ticket.priority} · Дедлайн: ${date}${ticket.isOverdue ? " · Просрочен" : ""}`;

    const assignments = ticket.assignments || [];
    const names = assignments.map(member => member.userName).join(", ");
    card.querySelector(".ticket-assignments").textContent = assignments.length
        ? `${assignments.length === 1 ? "Ответственный" : "Ответственные"}: ${names}`
        : "Ответственный: не назначен";

    return card;
}

function renderTickets() {
    const query = search.value.trim().toLocaleLowerCase("ru");
    const visible = tickets.filter(ticket =>
        ticket.name.toLocaleLowerCase("ru").includes(query) &&
        (!statusFilter.value || ticket.status === statusFilter.value) &&
        (!priorityFilter.value || ticket.priority === Number(priorityFilter.value)));

    filters.hidden = tickets.length === 0;
    emptyTickets.hidden = tickets.length !== 0;
    noResults.hidden = tickets.length === 0 || visible.length !== 0;
    ticketList.hidden = visible.length === 0;
    ticketList.replaceChildren(...visible.map(renderTicket));
}

async function loadTickets() {
    if (isLoadingTickets) {
        return;
    }

    isLoadingTickets = true;
    ticketsLoading.hidden = false;
    ticketsError.hidden = true;
    filters.hidden = true;
    ticketList.hidden = true;
    emptyTickets.hidden = true;
    noResults.hidden = true;

    try {
        tickets = await getProjectTickets(projectId);
        renderTickets();
    } catch (error) {
        document.getElementById("tickets-error-text").textContent = error.message;
        ticketsError.hidden = false;
    } finally {
        isLoadingTickets = false;
        ticketsLoading.hidden = true;
    }
}

async function loadProject() {
    if (isLoadingProject) {
        return;
    }

    if (!projectId || !validId.test(projectId)) {
        description.textContent = "Откройте проект из списка проектов.";
        showPageError("Не указан корректный идентификатор проекта.");
        return;
    }

    isLoadingProject = true;
    retryProject.disabled = true;
    projectContent.hidden = true;
    deleteButton.hidden = true;
    showPageError();
    description.textContent = "Загружаем данные проекта...";

    try {
        const [user, details] = await Promise.all([
            getJson("/api/auth/me"),
            getProject(projectId)
        ]);

        project = details;
        renderProject(user);
        projectContent.hidden = false;
        await loadTickets();
    } catch (error) {
        project = null;
        canManage = false;
        description.textContent = "Не удалось загрузить проект.";
        showPageError(error.message, true);
    } finally {
        isLoadingProject = false;
        retryProject.disabled = false;
    }
}

function closeDeleteDialog() {
    if (!isDeleting && deleteDialog.open) {
        deleteDialog.close();
    }
}

function setDeletePending(pending) {
    isDeleting = pending;
    deleteButton.disabled = pending;
    deleteCancelButton.disabled = pending;
    deleteConfirmButton.disabled = pending;
    deleteConfirmButton.textContent = pending ? "Удаляем..." : "Удалить ПО";
}

deleteButton.addEventListener("click", () => {
    if (!canManage || !project || isDeleting) {
        return;
    }

    document.getElementById("delete-project-name").textContent = project.name;
    deleteModalError.textContent = "";
    deleteModalError.hidden = true;
    showPageError();

    if (!deleteDialog.open) {
        deleteDialog.showModal();
        document.body.classList.add("modal-open");
    }
});

deleteCancelButton.addEventListener("click", closeDeleteDialog);

deleteDialog.addEventListener("cancel", event => {
    if (isDeleting) {
        event.preventDefault();
    }
});

deleteDialog.addEventListener("close", () => {
    document.body.classList.remove("modal-open");
    deleteButton.focus();
});

deleteDialog.addEventListener("click", event => {
    if (event.target !== deleteDialog) {
        return;
    }

    const bounds = deleteDialog.getBoundingClientRect();
    const outside = event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom;

    if (outside) {
        closeDeleteDialog();
    }
});

deleteConfirmButton.addEventListener("click", async () => {
    if (!canManage || !project || isDeleting || !deleteDialog.open) {
        return;
    }

    setDeletePending(true);
    deleteModalError.textContent = "";
    deleteModalError.hidden = true;

    try {
        await deleteProject(projectId);
        location.assign("projects.html");
    } catch (error) {
        deleteModalError.textContent = error.message;
        deleteModalError.hidden = false;
        setDeletePending(false);
    }
});

filters.addEventListener("submit", event => event.preventDefault());
search.addEventListener("input", renderTickets);
statusFilter.addEventListener("change", renderTickets);
priorityFilter.addEventListener("change", renderTickets);

document.getElementById("reset-filters").addEventListener("click", () => {
    filters.reset();
    renderTickets();
    search.focus();
});

retryProject.addEventListener("click", loadProject);
document.getElementById("retry-tickets").addEventListener("click", loadTickets);

loadProject();
