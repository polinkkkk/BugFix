const projectHeader = (() => {
    const byId = id => document.getElementById(id);
    const actions = byId("account-actions");
    actions.innerHTML = `
            <button type="button" class="notifications" id="open-notifications"
                    aria-label="Уведомления" aria-haspopup="dialog" aria-controls="notifications-panel">
                <svg width="28" height="32" viewBox="0 0 28 32" fill="none" aria-hidden="true">
                    <path d="M5 13a9 9 0 0 1 18 0v7l3 4H2l3-4v-7ZM10 28a4 4 0 0 0 8 0" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
                <span class="notifications-count" id="unread-count" aria-hidden="true" hidden></span>
            </button>
            <button class="avatar" id="avatar" type="button" aria-label="Профиль" popovertarget="profile-menu">…</button>
    `;
    const header = actions.closest("header");
    header.insertAdjacentHTML("afterend", `
    <section id="profile-menu" class="profile-menu" popover aria-label="Профиль">
        <strong id="profile-name">Загружаем профиль…</strong>
        <p id="profile-email"></p>
        <p id="profile-role" hidden></p>
        <button id="logout" type="button" disabled class="text-button">Выйти из аккаунта</button>
        <p id="logout-error" role="alert" hidden></p>
    </section>

    <dialog id="notifications-panel" class="notifications-panel" aria-labelledby="notifications-title">
        <div class="notifications-heading">
            <h2 id="notifications-title">Уведомления</h2>
            <button type="button" id="close-notifications" aria-label="Закрыть уведомления" autofocus>×</button>
        </div>
        <div class="notifications-toolbar">
            <button id="read-all-notifications" type="button" class="text-button" hidden>Прочитать все</button>
        </div>
        <p id="notifications-action-error" hidden></p>
        <div id="notifications-loading" class="notification-stack" role="status" hidden>
            <span class="visually-hidden">Загружаем уведомления</span>
            <div class="notification-skeleton"></div>
            <div class="notification-skeleton"></div>
            <div class="notification-skeleton"></div>
        </div>
        <div id="notifications-error" class="notifications-message" hidden>
            <span class="notifications-error-icon">!</span>
            <p>Не удалось загрузить уведомления</p>
            <button id="retry-notifications" class="header-panel-button" type="button">Повторить</button>
        </div>
        <div id="notifications-empty" class="notifications-message" hidden>
            <p>Пока нет уведомлений</p>
            <small>Здесь появятся назначения тикетов<br>и результаты проверки исправлений.</small>
        </div>
        <div id="notifications-list" class="notification-stack"></div>
        <button id="more-notifications" type="button" class="header-panel-button" hidden>Показать ещё</button>
        <p id="notifications-all-read" hidden>Все уведомления прочитаны.</p>
    </dialog>
    `);

    const avatar = byId("avatar");
    const bell = byId("open-notifications");
    const badge = byId("unread-count");
    const panel = byId("notifications-panel");
    const list = byId("notifications-list");
    const readAll = byId("read-all-notifications");
    const more = byId("more-notifications");
    const actionError = byId("notifications-action-error");
    const retry = byId("retry-notifications");
    const logout = byId("logout");
    const pageSize = 30;
    const titles = {
        AddedToProject: "Вас добавили в проект",
        Assigned: "Тикет назначен вам",
        Updated: "Тикет обновлён",
        SubmittedForReview: "Исправление на проверке",
        ReturnedForRework: "Возврат на доработку",
        Closed: "Тикет закрыт",
        Reopened: "Тикет снова открыт"
    };

    let userRequest;
    let currentUser;
    let dateFormat;
    let calendarFormat;
    let timeFormat;
    let offset = 0;
    let busy = false;
    let hasOpened = false;

    function updateBadge(count) {
        badge.hidden = count === 0;
        badge.textContent = count > 99 ? "99+" : count;
        bell.setAttribute("aria-label", count ? `Уведомления, непрочитанных: ${count}` : "Уведомления");
    }

    function setTimeZone(timeZoneId) {
        dateFormat = new Intl.DateTimeFormat("ru-RU", { dateStyle: "medium", timeStyle: "short" });
        try {
            dateFormat = new Intl.DateTimeFormat("ru-RU", {
                dateStyle: "medium", timeStyle: "short", timeZone: timeZoneId
            });
        } catch (error) {
            if (!(error instanceof RangeError)) throw error;
        }
        const timeZone = dateFormat.resolvedOptions().timeZone;
        calendarFormat = new Intl.DateTimeFormat("ru-RU", {
            year: "numeric", month: "numeric", day: "numeric", timeZone
        });
        timeFormat = new Intl.DateTimeFormat("ru-RU", { timeStyle: "short", timeZone });
    }

    function getUser() {
        userRequest ??= getJson("/api/auth/me").then(user => {
            currentUser = user;
            setTimeZone(user.timeZoneId);
            avatar.textContent = user.userName.trim().split(/\s+/).slice(0, 2)
                .map(part => Array.from(part)[0]).join("").toUpperCase();
            byId("profile-name").textContent = user.userName;
            byId("profile-email").textContent = user.email;
            logout.disabled = false;
            return user;
        }).catch(error => {
            byId("profile-name").textContent = "Не удалось загрузить профиль";
            userRequest = undefined;
            throw error;
        });
        return userRequest;
    }

    function setProjectRole(role) {
        const labels = {
            TeamLead: "Тимлид", Developer: "Разработчик",
            Tester: "Тестировщик", Teacher: "Преподаватель"
        };
        const field = byId("profile-role");
        field.textContent = role ? `Текущая роль: ${labels[role] || role}` : "";
        field.hidden = !role;
    }

    async function loadBadge() {
        try {
            const data = await getJson("/api/notifications?limit=1");
            if (!hasOpened) updateBadge(data.unreadCount);
        } catch {}
    }

    function showActionError(message = "") {
        actionError.textContent = message;
        actionError.hidden = !message;
    }

    function calendarDay(date) {
        const parts = Object.fromEntries(calendarFormat.formatToParts(date)
            .map(({ type, value }) => [type, Number(value)]));
        return Date.UTC(parts.year, parts.month - 1, parts.day);
    }

    function formatTimestamp(isoDate) {
        const date = new Date(isoDate);
        const daysAgo = (calendarDay(new Date()) - calendarDay(date)) / 86_400_000;
        if (daysAgo === 0) return `Сегодня, ${timeFormat.format(date)}`;
        if (daysAgo === 1) return `Вчера, ${timeFormat.format(date)}`;
        return dateFormat.format(date);
    }

    function renderNotification(item) {
        const card = document.createElement("a");
        card.className = "notification-card";
        card.classList.toggle("is-unread", item.readAtUtc === null);
        card.dataset.notificationId = item.id;

        const target = item.ticketId
            ? new URLSearchParams({ projectId: item.projectId, id: item.ticketId })
            : new URLSearchParams({ id: item.projectId });
        card.href = `${item.ticketId ? "ticket" : "project"}.html?${target}`;

        const title = document.createElement("strong");
        const context = item.ticketId ? `BF-${item.ticketId.slice(0, 6).toUpperCase()}` : item.projectName;
        title.textContent = `${context} · ${titles[item.type] || "Уведомление"}`;
        if (item.readAtUtc === null) {
            const unread = document.createElement("span");
            unread.className = "visually-hidden";
            unread.textContent = " — непрочитано";
            title.append(unread);
        }

        const text = document.createElement("span");
        text.textContent = item.message;
        const time = document.createElement("time");
        time.dateTime = item.createdAtUtc;
        time.textContent = formatTimestamp(item.createdAtUtc);
        card.append(title, text, time);

        if (item.readAtUtc === null) {
            card.addEventListener("click", async event => {
                if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                if (busy) return;

                busy = true;
                showActionError();
                try {
                    await patchJson(`/api/notifications/${encodeURIComponent(item.id)}/read`);
                    location.assign(card.href);
                } catch (error) {
                    showActionError(error.message);
                } finally {
                    busy = false;
                }
            });
        }

        return card;
    }

    async function load({ append = false, skeleton = false } = {}) {
        if (busy) return;
        busy = true;
        more.disabled = true;
        readAll.disabled = true;
        showActionError();
        byId("notifications-error").hidden = true;

        if (skeleton) {
            list.replaceChildren();
            more.hidden = true;
            readAll.hidden = true;
            byId("notifications-empty").hidden = true;
            byId("notifications-all-read").hidden = true;
            byId("notifications-loading").hidden = false;
        }

        try {
            const start = append ? offset : 0;
            const data = await getJson(`/api/notifications?limit=${pageSize}&offset=${start}`);
            if (!append) list.replaceChildren();
            const knownIds = new Set(Array.from(list.children, card => card.dataset.notificationId));
            list.append(...data.items.filter(item => !knownIds.has(item.id)).map(renderNotification));
            offset = start + data.items.length;
            updateBadge(data.unreadCount);
            readAll.hidden = list.childElementCount === 0;
            readAll.disabled = data.unreadCount === 0;
            more.hidden = !data.hasMore;
            byId("notifications-empty").hidden = list.childElementCount !== 0;
            byId("notifications-all-read").hidden = list.childElementCount === 0 || data.unreadCount > 0;
        } catch (error) {
            if (skeleton) byId("notifications-error").hidden = false;
            else showActionError(error.message);
            readAll.disabled = false;
        } finally {
            busy = false;
            more.disabled = false;
            byId("notifications-loading").hidden = true;
        }
    }

    function positionPanels() {
        document.body.style.setProperty("--account-header-bottom",
            `${Math.max(0, header.getBoundingClientRect().bottom)}px`);
    }

    avatar.addEventListener("click", () => {
        positionPanels();
        getUser().catch(() => {});
    });
    bell.addEventListener("click", () => {
        positionPanels();
        hasOpened = true;
        panel.showModal();
        document.body.classList.add("account-panel-open");
        load({ skeleton: true });
    });
    byId("close-notifications").addEventListener("click", () => panel.close());
    panel.addEventListener("click", event => {
        if (event.target !== panel) return;
        const bounds = panel.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientY < bounds.top) panel.close();
    });
    panel.addEventListener("close", () => {
        document.body.classList.remove("account-panel-open");
        bell.focus();
    });
    retry.addEventListener("click", () => load({ skeleton: true }));
    more.addEventListener("click", () => load({ append: true }));
    readAll.addEventListener("click", async () => {
        if (busy) return;
        busy = true;
        readAll.disabled = true;
        showActionError();

        try {
            await patchJson("/api/notifications/read-all");
        } catch (error) {
            showActionError(error.message);
            readAll.disabled = false;
            return;
        } finally {
            busy = false;
        }

        await load();
    });

    logout.addEventListener("click", async () => {
        const errorMessage = byId("logout-error");
        logout.disabled = true;
        errorMessage.hidden = true;
        try {
            await postJson("/api/auth/logout");
        } catch (error) {
            if (error.status !== 401) {
                errorMessage.textContent = error.message;
                errorMessage.hidden = false;
                logout.disabled = false;
                return;
            }
        }

        try {
            sessionStorage.setItem("bugfix.logoutEmail", currentUser.email);
        } catch {}
        location.replace("login.html?loggedOut=1");
    });

    setTimeZone();
    getUser().catch(() => {});
    loadBadge();

    window.addEventListener("pageshow", event => {
        if (!event.persisted) return;

        const previousUserId = currentUser?.id;
        userRequest = undefined;
        getUser().then(user => {
            if (previousUserId && user.id !== previousUserId) {
                location.reload();
                return;
            }

            if (panel.open) {
                load();
            } else {
                hasOpened = false;
                loadBadge();
            }
        }).catch(() => {});
    });

    return { getUser, setProjectRole };
})();
