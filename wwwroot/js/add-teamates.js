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
const removalDialog = document.getElementById("member-removal-modal");
const transferDeveloper = document.getElementById("transfer-developer");
const removalError = document.getElementById("member-removal-error");
const removalConfirm = document.getElementById("confirm-member-removal");
const removalCancel = document.getElementById("cancel-member-removal");

const params = new URLSearchParams(location.search);
const projectId = params.get("id");
const returnUrl = projectId
    ? `project.html?id=${encodeURIComponent(projectId)}`
    : "projects.html";

document.querySelectorAll(".back-link, .cancel-button").forEach(link => {
    link.href = returnUrl;
});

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
let isRemoving = false;
let removalContext = null;
let removalRow = null;

let users = [];
let selectedUser = null;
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

function closeRoleSelects(except = null) {
    list.querySelectorAll(".role-select").forEach(wrapper => {
        if (wrapper === except) {
            return;
        }

        wrapper.classList.remove("role-select-open");
        wrapper.querySelector(".role-select-menu").hidden = true;
    });
}

function syncRoleSelect(select) {
    const wrapper = select.closest(".role-select");

    if (!wrapper) {
        return;
    }

    const trigger = wrapper.querySelector(".role-select-trigger");
    trigger.textContent = select.selectedOptions[0]?.textContent || "Выберите роль";
    trigger.disabled = select.disabled;
    trigger.title = select.title;
    trigger.setAttribute("aria-label", `${select.title}: ${trigger.textContent}`);

    wrapper.querySelectorAll(".role-select-option").forEach(option => {
        const selected = option.dataset.value === select.value;
        option.classList.toggle("role-select-option-selected", selected);
        option.setAttribute("aria-selected", String(selected));
        option.disabled = select.disabled;
    });

    if (select.disabled) {
        wrapper.classList.remove("role-select-open");
        wrapper.querySelector(".role-select-menu").hidden = true;
        trigger.setAttribute("aria-expanded", "false");
    }
}

function createRoleSelect(select) {
    const wrapper = select.parentElement;
    wrapper.classList.add("role-select");
    select.hidden = true;

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "member-role role-select-trigger";

    const menu = document.createElement("div");
    menu.className = "role-select-menu";
    menu.hidden = true;

    for (const nativeOption of select.options) {
        const option = document.createElement("button");
        option.type = "button";
        option.className = "role-select-option";
        option.dataset.value = nativeOption.value;
        option.textContent = nativeOption.textContent;
        option.setAttribute("role", "option");

        option.addEventListener("click", () => {
            if (select.disabled) {
                return;
            }

            select.value = nativeOption.value;
            select.dispatchEvent(new Event("change", { bubbles: true }));
            syncRoleSelect(select);
            closeRoleSelects();
            trigger.focus();
        });

        menu.append(option);
    }

    function openMenu(focusOption = false) {
        if (select.disabled) {
            return;
        }

        closeRoleSelects(wrapper);
        menu.hidden = false;
        wrapper.classList.add("role-select-open");

        if (focusOption) {
            menu.querySelector(".role-select-option-selected")?.focus();
        }
    }

    trigger.addEventListener("click", () => {
        if (menu.hidden) {
            openMenu();
        } else {
            closeRoleSelects();
        }
    });

    wrapper.addEventListener("keydown", event => {
        if (event.key === "Escape") {
            closeRoleSelects();
            trigger.focus();
            event.preventDefault();
            return;
        }

        if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
            return;
        }

        event.preventDefault();

        if (menu.hidden) {
            openMenu(true);
            return;
        }

        const buttons = Array.from(menu.querySelectorAll("button:not(:disabled)"));
        const current = buttons.indexOf(document.activeElement);
        const index = event.key === "Home" ? 0
            : event.key === "End" ? buttons.length - 1
            : current < 0 ? buttons.findIndex(button => button.dataset.value === select.value)
            : (current + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;

        buttons[index]?.focus();
    });

    wrapper.addEventListener("focusout", event => {
        if (!wrapper.contains(event.relatedTarget)) {
            closeRoleSelects();
        }
    });

    select.addEventListener("change", () => syncRoleSelect(select));
    wrapper.append(trigger, menu);
    syncRoleSelect(select);
}

function updateControls() {
    const busy = isLoading || isSubmitting || isRemoving || Boolean(removalContext);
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
            (element.tagName === "SELECT" && row.dataset.saved === "true") ||
            element.dataset.fixedRole === "true";
    });

    document.getElementById("creator-role").disabled = true;

    list.querySelectorAll("select.member-role").forEach(syncRoleSelect);

    options.querySelectorAll("button").forEach(button => {
        button.disabled = busy || isAdding || !canManage;
    });

    if (busy || isAdding || !canManage) {
        options.hidden = true;
    }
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

        const option = document.createElement("button");
        option.type = "button";
        option.className = "user-option";
        option.dataset.userId = user.id;

        const name = document.createElement("span");
        name.className = "user-option-name";
        name.textContent = user.userName;

        const type = document.createElement("span");
        type.className = "user-option-type";
        type.textContent = user.isTeacher
            ? "Преподаватель"
            : "Пользователь";

        option.append(name, type);
        options.append(option);
    }

    options.hidden =
        options.children.length === 0 ||
        Boolean(selectedUser) ||
        !canManage ||
        isLoading ||
        isSubmitting ||
        isAdding ||
        isRemoving ||
        Boolean(removalContext) ||
        document.activeElement !== search;
}

function renderMember(member, saved) {
    const row = template.content.firstElementChild.cloneNode(true);

    row.dataset.userId = member.userId;
    row.dataset.saved = String(saved);
    row.dataset.memberId = saved ? member.id : "";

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

    createRoleSelect(select);

    row.querySelector("[data-remove-member]").hidden = !canManage || member.role === "TeamLead";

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
        users = [];
        selectedUser = null;
        search.value = "";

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

        if (version !== searchVersion || isSubmitting || isRemoving || removalContext) {
            return null;
        }

        users = result;

        updateOptions();

        searchStatus.textContent = options.children.length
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
    selectedUser = null;

    updateOptions();
    showError();

    searchStatus.hidden = true;

    if (
        query.length < 2 ||
        !canManage ||
        isSubmitting || isRemoving || removalContext
    ) {
        return;
    }

    searchTimer = setTimeout(() => {
        searchUsers(query, version);
    }, 300);
});

search.addEventListener("focus", updateOptions);

search.addEventListener("keydown", event => {
    if (event.key === "Escape") {
        clearTimeout(searchTimer);
        ++searchVersion;
        options.hidden = true;
        event.preventDefault();
    }

    if (event.key === "ArrowDown" && !options.hidden) {
        options.querySelector("button")?.focus();
        event.preventDefault();
    }
});

options.addEventListener("click", event => {
    const button = event.target.closest(".user-option");

    if (!button || !canManage || isLoading || isSubmitting || isAdding || isRemoving || removalContext) {
        return;
    }

    const user = users.find(user => user.id === button.dataset.userId);

    if (!user || existingUserIds.has(user.id) || pendingMembers.has(user.id)) {
        return;
    }

    clearTimeout(searchTimer);
    ++searchVersion;
    selectedUser = user;
    search.value = user.userName;
    options.hidden = true;
    searchStatus.textContent = `Выбран: ${user.userName}. Нажмите «Добавить в команду».`;
    searchStatus.hidden = false;
    showError();
    search.focus();
});

options.addEventListener("keydown", event => {
    const button = event.target.closest(".user-option");

    if (!button) {
        return;
    }

    if (event.key === "Escape") {
        search.focus();
        options.hidden = true;
        event.preventDefault();
        return;
    }

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        const buttons = Array.from(options.querySelectorAll("button"));
        const index = buttons.indexOf(button);
        const step = event.key === "ArrowDown" ? 1 : -1;
        buttons[(index + step + buttons.length) % buttons.length]?.focus();
        event.preventDefault();
    }
});

document.addEventListener("click", event => {
    if (!event.target.closest(".user-search")) {
        options.hidden = true;
    }

    if (!event.target.closest(".role-select")) {
        closeRoleSelects();
    }
});

form.addEventListener("submit", async event => {
    event.preventDefault();

    if (
        !canManage ||
        isLoading ||
        isSubmitting ||
        isAdding || isRemoving || removalContext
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
        let user = selectedUser;

        if (!user || user.userName.toLowerCase() !== query.toLowerCase()) {
            const available = await searchUsers(query, version);

            if (!available || version !== searchVersion) {
                return;
            }

            user = available.find(item =>
                item.userName.toLowerCase() === query.toLowerCase()
            );
        }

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
        selectedUser = null;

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

    if (!select || isSubmitting || isRemoving || removalContext || !canManage) {
        return;
    }

    const row = select.closest(".member-row");
    const member = pendingMembers.get(row.dataset.userId);

    if (member && !member.isTeacher) {
        member.role = select.value;
    }
});

list.addEventListener("click", async event => {
    const button = event.target.closest("[data-remove-member]");

    if (!button || isLoading || isSubmitting || isAdding || isRemoving || removalContext || !canManage) {
        return;
    }

    const row = button.closest(".member-row");

    if (row.dataset.saved === "true") {
        await beginMemberRemoval(row);
        return;
    }

    if (!pendingMembers.delete(row.dataset.userId)) {
        return;
    }

    row.remove();

    updateOptions();
    showError();
});

function showRemovalError(message = "") {
    removalError.textContent = message;
    removalError.hidden = !message;
}

function updateRemovalControls() {
    const developers = removalContext?.developers || [];
    const validTarget = developers.some(developer => developer.id === transferDeveloper.value);
    transferDeveloper.disabled = isRemoving || developers.length === 0;
    removalCancel.disabled = isRemoving;
    removalConfirm.disabled = isRemoving || !removalContext || !validTarget;
    removalConfirm.textContent = isRemoving ? "Удаляем..." : "Передать и удалить";
}

function openMemberRemoval(row, details) {
    removalRow = row;
    removalContext = details;
    transferDeveloper.replaceChildren(new Option("Выберите разработчика", ""));

    for (const developer of details.developers) {
        transferDeveloper.append(new Option(developer.userName, developer.id));
    }

    transferDeveloper.value = "";
    document.getElementById("member-removal-description").textContent =
        `У участника «${details.userName}» назначено тикетов: ${details.assignedTicketsCount}. Передайте их другому разработчику, чтобы продолжить.`;
    showRemovalError(details.developers.length
        ? ""
        : "Нет другого сохранённого разработчика. Сначала добавьте его в команду и сохраните изменения.");
    options.hidden = true;
    updateRemovalControls();
    removalDialog.showModal();
    document.body.classList.add("member-modal-open");
}

async function removeSavedMember(row, targetId = null) {
    await removeProjectMember(projectId, row.dataset.memberId, targetId);
    existingUserIds.delete(row.dataset.userId);
    project.members = project.members.filter(member => member.id !== row.dataset.memberId);
    row.remove();
    updateOptions();
}

async function beginMemberRemoval(row) {
    isRemoving = true;
    clearTimeout(searchTimer);
    ++searchVersion;
    showError();
    updateControls();

    try {
        const details = await getMemberRemovalDetails(projectId, row.dataset.memberId);

        if (details.assignedTicketsCount > 0) {
            openMemberRemoval(row, details);
        } else {
            try {
                await removeSavedMember(row);
            } catch (error) {
                if (error.status !== 409 || details.role !== "Developer") {
                    throw error;
                }

                const fresh = await getMemberRemovalDetails(projectId, row.dataset.memberId);

                if (fresh.assignedTicketsCount === 0) {
                    throw error;
                }

                openMemberRemoval(row, fresh);
            }
        }
    } catch (error) {
        showError(error.message);
    } finally {
        isRemoving = false;
        updateControls();
        updateRemovalControls();
    }
}

function closeMemberRemoval() {
    if (!isRemoving && removalDialog.open) {
        removalDialog.close();
    }
}

transferDeveloper.addEventListener("change", updateRemovalControls);
removalCancel.addEventListener("click", closeMemberRemoval);

removalDialog.addEventListener("cancel", event => {
    if (isRemoving) {
        event.preventDefault();
    }
});

removalDialog.addEventListener("close", () => {
    const previousRow = removalRow;
    removalContext = null;
    removalRow = null;
    document.body.classList.remove("member-modal-open");
    updateControls();

    if (previousRow?.isConnected) {
        previousRow.querySelector("[data-remove-member]").focus();
    } else {
        search.focus();
    }
});

removalDialog.addEventListener("click", event => {
    if (event.target !== removalDialog) {
        return;
    }

    const bounds = removalDialog.getBoundingClientRect();

    if (event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom) {
        closeMemberRemoval();
    }
});

removalConfirm.addEventListener("click", async () => {
    if (!canManage || !removalContext || !removalRow || isRemoving || !removalDialog.open ||
        !removalContext.developers.some(developer => developer.id === transferDeveloper.value)) {
        return;
    }

    isRemoving = true;
    showRemovalError();
    updateRemovalControls();

    try {
        await removeSavedMember(removalRow, transferDeveloper.value);
        isRemoving = false;
        removalDialog.close();
    } catch (error) {
        showRemovalError(`${error.message} Если состав команды изменился, закройте окно и откройте удаление заново.`);
    } finally {
        isRemoving = false;
        updateControls();
        updateRemovalControls();
    }
});

saveButton.addEventListener("click", async () => {
    if (isLoading || isSubmitting || isAdding || isRemoving || removalContext) {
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
        location.assign(returnUrl);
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

        location.assign(returnUrl);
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
        if (isSubmitting || isRemoving) {
            event.preventDefault();
        }
    });
});

createRoleSelect(document.getElementById("creator-role"));
loadProject();
