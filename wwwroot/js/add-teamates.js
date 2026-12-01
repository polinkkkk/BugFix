(() => {
    const form = document.querySelector("#add-member-form");
    const search = document.querySelector("#user-search");
    const options = document.querySelector("#user-options");
    const list = document.querySelector("#team-list");
    const template = document.querySelector("#member-template");
    const error = document.querySelector("#member-error");

    const members = new Map();

    let users = [];
    let creatorId = null;

    function getInitials(name) {
        return name
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map(part => part[0])
            .join("")
            .toUpperCase();
    }

    function showError(message = "") {
        error.textContent = message;
        error.hidden = !message;
    }

    function updateOptions() {
        options.replaceChildren();

        for (const user of users) {
            const id = String(user.id);

            if (id === creatorId || members.has(id)) {
                continue;
            }

            const option = document.createElement("option");

            option.value = user.email;
            option.label = user.name;

            options.append(option);
        }
    }

    function addMember(user, memberRole = "Developer") {
        const id = String(user.id);

        if (creatorId === null) {
            showError("Данные создателя проекта ещё не загружены.");
            return false;
        }

        if (id === creatorId) {
            showError("Создатель проекта уже добавлен как тимлид.");
            return false;
        }

        if (members.has(id)) {
            showError("Этот пользователь уже добавлен в команду.");
            return false;
        }

        if (!["Developer", "Tester"].includes(memberRole)) {
            showError("Выберите роль: разработчик или тестировщик.");
            return false;
        }

        const row = template.content.firstElementChild.cloneNode(true);

        row.dataset.userId = id;

        row.querySelector("[data-member-avatar]").textContent =
            getInitials(user.name);

        row.querySelector("[data-member-name]").textContent =
            user.name;

        row.querySelector("[data-member-email]").textContent =
            user.email;

        const select = row.querySelector("[data-member-role]");

        select.value = memberRole;
        select.title = `Роль участника: ${user.name}`;

        row.querySelector("[data-remove-member]").title =
            `Удалить участника: ${user.name}`;

        members.set(id, {
            userId: id,
            role: memberRole
        });

        list.append(row);

        updateOptions();
        showError();

        return true;
    }

    form.addEventListener("submit", event => {
        event.preventDefault();

        const query = search.value.trim().toLowerCase();

        if (!query) {
            showError("Введите имя или email пользователя.");
            return;
        }

        const matches = users.filter(user =>
            user.email.toLowerCase() === query ||
            user.name.toLowerCase() === query
        );

        if (matches.length !== 1) {
            showError(
                matches.length
                    ? "Найдено несколько пользователей. Выберите нужный email."
                    : "Выберите пользователя из списка найденных."
            );

            return;
        }

        if (addMember(matches[0])) {
            search.value = "";
            search.focus();
        }
    });

    search.addEventListener("input", () => {
        showError();
    });

    list.addEventListener("click", event => {
        const button = event.target.closest("[data-remove-member]");

        if (!button) {
            return;
        }

        const row = button.closest(".member-row");

        members.delete(row.dataset.userId);
        row.remove();

        updateOptions();
        showError();
    });

    list.addEventListener("change", event => {
        const select = event.target.closest("[data-member-role]");

        if (!select) {
            return;
        }

        const id = select.closest(".member-row").dataset.userId;

        members.get(id).role = select.value;
    });

    function getMembers() {
        return Array.from(
            members.values(),
            member => ({ ...member })
        );
    }

    document
        .querySelector("#save-team-button")
        .addEventListener("click", () => {
            if (creatorId === null) {
                showError("Данные проекта ещё не загружены.");
                return;
            }

            document.dispatchEvent(
                new CustomEvent("team:save", {
                    detail: {
                        members: getMembers()
                    }
                })
            );
        });

    window.projectTeam = {
        init({
            projectName,
            creator,
            users: availableUsers = [],
            members: initialMembers = []
        }) {
            creatorId = String(creator.id);

            users = availableUsers.map(user => ({ ...user }));

            members.clear();

            list
                .querySelectorAll("[data-user-id]")
                .forEach(row => row.remove());

            document
                .querySelectorAll("[data-project-name]")
                .forEach(element => {
                    element.textContent = projectName;
                });

            document.querySelector("#creator-avatar").textContent =
                getInitials(creator.name);

            document.querySelector(".profile-button").textContent =
                getInitials(creator.name);

            showError();

            for (const member of initialMembers) {
                if (String(member.id) !== creatorId) {
                    addMember(member, member.role);
                }
            }

            updateOptions();
        },

        setUsers(availableUsers) {
            users = availableUsers.map(user => ({ ...user }));

            updateOptions();
        },

        addMember,

        getMembers
    };
})();


window.projectTeam.init({
    projectName: "BugFix Web",

    creator: {
        id: "1",
        name: "Павел Дмитриев"
    },

    users: [
        {
            id: "2",
            name: "Оганян Владимир",
            email: "og@example.com"
        },
        {
            id: "3",
            name: "Сарина Полина",
            email: "plnnn@example.com"
        }
    ],

    members: []
});