const form = document.getElementById("add-member-form");
const search = document.getElementById("user-search");
const options = document.getElementById("user-options");
const list = document.getElementById("team-list");
const template = document.getElementById("member-template");

const errorMessage = document.getElementById("member-error");
const statusMessage = document.getElementById("team-status");
const searchStatus = document.getElementById("search-status");

const saveButton = document.getElementById("save-team-button");
const addButton = form.querySelector("button");

const params = new URLSearchParams(location.search);
const projectId = params.get("id");

const projectPath =
    `/api/projects/${encodeURIComponent(projectId || "")}`;

const pendingMembers = new Map();
const existingUserIds = new Set();

const roles = {
    Developer: "Разработчик",
    Tester: "Тестировщик",
    Teacher: "Преподаватель",
    TeamLead: "Тимлид"
};

let project = null;
let canManage = false;

let isLoading = false;
let isSubmitting = false;
let isAdding = false;

let users = [];
let searchTimer;
let searchVersion = 0;

function getInitials(name) {
    return name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map(part => Array.from(part)[0])
        .join("")
        .toUpperCase();
}

function showError(message = "") {
    errorMessage.textContent = message;
    errorMessage.hidden = !message;
}

function updateControls() {
    const busy = isLoading || isSubmitting;
    const readOnly = Boolean(project) && !canManage;

    form.hidden = readOnly;
    saveButton.hidden = readOnly;
    document.querySelector(".team-hint").hidden = readOnly;

    search.disabled = busy || !canManage;
    addButton.disabled = busy || !canManage || isAdding;
    saveButton.disabled = busy || isAdding;

    saveButton.textContent = isLoading
        ? "Загружаем..."
        : isSubmitting
            ? "Сохраняем..."
            : !project
                ? "Повторить загрузку"
                : "Сохранить команду";

    list.querySelectorAll("select, button").forEach(element => {
        const row = element.closest(".member-row");

        element.disabled =
            busy ||
            !canManage ||
            row.dataset.saved === "true" ||
            element.dataset.fixedRole === "true";
    });

    document.getElementById("creator-role").disabled = true;

    document.querySelector(".team-card").setAttribute(
        "aria-busy",
        String(busy)
    );
}

function updateOptions() {
    options.replaceChildren();

    for (const user of users) {
        if (
            existingUserIds.has(user.id) ||
            pendingMembers.has(user.id)
        ) {
            continue;
        }

        const option = document.createElement("option");

        option.value = user.userName;
        option.label = user.isTeacher
            ? "Преподаватель"
            : "Пользователь";

        options.append(option);
    }
}

function renderMember(member, saved) {
    const row = template.content.firstElementChild.cloneNode(true);

    row.dataset.userId = member.userId;
    row.dataset.saved = String(saved);

    row.querySelector("[data-member-avatar]").textContent =
        getInitials(member.userName);

    row.querySelector("[data-member-name]").textContent =
        member.userName;

    row.querySelector("[data-member-status]").textContent = saved
        ? "Уже в команде"
        : "Будет добавлен после сохранения";

    const select = row.querySelector("[data-member-role]");

    if (saved || member.isTeacher) {
        select.replaceChildren(
            new Option(roles[member.role], member.role)
        );

        select.disabled = true;
        select.dataset.fixedRole = "true";
    }

    select.value = member.role;

    select.title = saved
        ? "Роль сохранённого участника"
        : `Роль: ${member.userName}`;

    row.querySelector("[data-remove-member]").hidden = saved;

    list.append(row);
}

async function loadProject() {
    const validId =
        /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

    if (!projectId || !validId.test(projectId)) {
        showError(
            "Не указан корректный идентификатор ПО. Откройте команду из списка проектов."
        );

        search.disabled = true;
        addButton.disabled = true;
        saveButton.hidden = true;

        return;
    }

    isLoading = true;

    statusMessage.textContent = "Загружаем команду проекта...";
    statusMessage.hidden = false;

    showError();
    updateControls();

    try {
        const [user, details] = await Promise.all([
            getJson("/api/auth/me"),
            getJson(projectPath)
        ]);

        const creator = details.members.find(member =>
            member.role === "TeamLead"
        );

        if (!creator) {
            throw new Error("В составе проекта не найден тимлид.");
        }

        project = details;

        canManage =
            details.myRole === "TeamLead" &&
            !user.isTeacher;

        pendingMembers.clear();
        existingUserIds.clear();

        list.querySelectorAll("[data-user-id]").forEach(row => {
            row.remove();
        });

        document.querySelectorAll("[data-project-name]").forEach(element => {
            element.textContent = project.name;
        });

        document.querySelector(".page-title").textContent = canManage
            ? "Добавление участников"
            : "Команда проекта";

        document.querySelector(".page-description").textContent = canManage
            ? `${project.name}${params.get("created") === "1" ? " создан" : ""}. Вы — Тимлид проекта.`
            : `${project.name}. Просмотр состава команды.`;

        document.querySelector(".card-description").textContent = canManage
            ? "Выберите пользователей и назначьте каждому роль."
            : "Изменять состав команды может только тимлид.";

        const avatar = document.querySelector(".profile-button");

        avatar.textContent = getInitials(user.userName);
        avatar.title = user.userName;

        document.getElementById("creator-avatar").textContent =
            getInitials(creator.userName);

        document.getElementById("creator-name").textContent =
            creator.userId === user.id
                ? "Вы"
                : creator.userName;

        for (const member of project.members) {
            existingUserIds.add(member.userId);

            if (member.role !== "TeamLead") {
                renderMember(member, true);
            }
        }

        updateOptions();
    } catch (error) {
        showError(error.message);
    } finally {
        isLoading = false;
        statusMessage.hidden = true;

        updateControls();
    }
}

async function searchUsers(query, version) {
    try {
        const result = await getJson(
            `${projectPath}/available-users?search=${encodeURIComponent(query)}`
        );

        if (version !== searchVersion || isSubmitting) {
            return null;
        }

        users = result;

        updateOptions();

        searchStatus.textContent = result.length
            ? "Выберите пользователя из списка."
            : "Пользователи не найдены.";

        searchStatus.hidden = false;

        return result;
    } catch (error) {
        if (version === searchVersion && !isSubmitting) {
            showError(error.message);
            searchStatus.hidden = true;
        }

        return null;
    }
}

search.addEventListener("input", () => {
    clearTimeout(searchTimer);

    const version = ++searchVersion;
    const query = search.value.trim();

    users = [];

    updateOptions();
    showError();

    searchStatus.hidden = true;

    if (
        query.length < 2 ||
        !canManage ||
        isSubmitting
    ) {
        return;
    }

    searchTimer = setTimeout(() => {
        searchUsers(query, version);
    }, 300);
});

form.addEventListener("submit", async event => {
    event.preventDefault();

    if (
        !canManage ||
        isLoading ||
        isSubmitting ||
        isAdding
    ) {
        return;
    }

    const query = search.value.trim();

    if (query.length < 2) {
        showError(
            "Введите хотя бы два символа имени пользователя."
        );

        return;
    }

    if (pendingMembers.size >= 50) {
        showError("За один раз можно добавить до 50 участников.");
        return;
    }

    clearTimeout(searchTimer);

    const version = ++searchVersion;

    isAdding = true;

    updateControls();
    showError();

    try {
        const available = await searchUsers(query, version);

        if (!available || version !== searchVersion) {
            return;
        }

        const user = available.find(item =>
            item.userName.toLowerCase() === query.toLowerCase()
        );

        if (!user) {
            showError("Выберите пользователя из списка найденных.");
            return;
        }

        if (
            existingUserIds.has(user.id) ||
            pendingMembers.has(user.id)
        ) {
            showError("Этот пользователь уже добавлен в команду.");
            return;
        }

        const member = {
            userId: user.id,
            userName: user.userName,
            isTeacher: user.isTeacher,
            role: user.isTeacher ? "Teacher" : "Developer"
        };

        pendingMembers.set(user.id, member);

        renderMember(member, false);

        search.value = "";
        users = [];

        updateOptions();

        searchStatus.hidden = true;

        search.focus();
    } finally {
        isAdding = false;
        updateControls();
    }
});

list.addEventListener("change", event => {
    const select = event.target.closest("[data-member-role]");

    if (!select || isSubmitting || !canManage) {
        return;
    }

    const row = select.closest(".member-row");
    const member = pendingMembers.get(row.dataset.userId);

    if (member && !member.isTeacher) {
        member.role = select.value;
    }
});

list.addEventListener("click", event => {
    const button = event.target.closest("[data-remove-member]");

    if (!button || isSubmitting || !canManage) {
        return;
    }

    const row = button.closest(".member-row");

    if (!pendingMembers.delete(row.dataset.userId)) {
        return;
    }

    row.remove();

    updateOptions();
    showError();
});

saveButton.addEventListener("click", async () => {
    if (isLoading || isSubmitting || isAdding) {
        return;
    }

    if (!project) {
        await loadProject();
        return;
    }

    if (!canManage) {
        return;
    }

    if (!pendingMembers.size) {
        location.assign("projects.html");
        return;
    }

    isSubmitting = true;

    clearTimeout(searchTimer);
    ++searchVersion;

    searchStatus.hidden = true;

    showError();
    updateControls();

    try {
        await postJson(`${projectPath}/members`, {
            members: Array.from(
                pendingMembers.values(),
                member => ({
                    userId: member.userId,
                    role: member.role
                })
            )
        });

        location.assign("projects.html");
    } catch (error) {
        if (error.status === 401) {
            location.replace("login.html");
        }

        showError(error.message);
    } finally {
        isSubmitting = false;
        updateControls();
    }
});

document.querySelectorAll(".back-link, .cancel-button").forEach(link => {
    link.addEventListener("click", event => {
        if (isSubmitting) {
            event.preventDefault();
        }
    });
});

loadProject();