const TicketReview = (() => {
    const form = document.getElementById("review-form");
    const fields = document.getElementById("review-fields");
    const releaseInput = document.getElementById("review-release");
    const releaseError = document.getElementById("review-release-error");
    const mainLink = document.getElementById("review-link");
    const mainLinkError = document.getElementById("review-link-error");
    const extraLinks = document.getElementById("review-extra-links");
    const addButton = document.getElementById("review-add-link");
    const submitButton = document.getElementById("review-submit");
    const maxLinks = 10;
    let nextLinkNumber = 0;
    let busy = false;

    function showFieldError(input, error, message = "") {
        input.classList.toggle("is-invalid", Boolean(message));
        error.hidden = !message;
        error.textContent = message;
    }

    function updateAddButton() {
        addButton.disabled = extraLinks.childElementCount >= maxLinks - 1;
    }

    function addLink(value = "") {
        const template = document.getElementById("review-link-template");
        const row = template.content.firstElementChild.cloneNode(true);
        const input = row.querySelector("input");
        const error = row.querySelector(".review-error");

        input.id = `review-extra-link-${++nextLinkNumber}`;
        input.value = value;
        row.querySelector("label").htmlFor = input.id;

        input.addEventListener("input", () => {
            showFieldError(input, error);
            showFieldError(mainLink, mainLinkError);
        });

        row.querySelector("button").addEventListener("click", () => {
            row.remove();
            updateAddButton();
            addButton.focus();
        });

        extraLinks.append(row);
        updateAddButton();
        return input;
    }

    function fill(ticket) {
        form.reset();
        extraLinks.replaceChildren();
        nextLinkNumber = 0;
        releaseInput.value = ticket.release ?? "";

        const [firstLink = "", ...otherLinks] = ticket.commitLinks ?? [];
        mainLink.value = firstLink;

        for (const link of otherLinks.slice(0, maxLinks - 1)) {
            addLink(link);
        }

        updateAddButton();
        showFieldError(releaseInput, releaseError);
        showFieldError(mainLink, mainLinkError);
    }

    function setReleaseOptions(releases) {
        const options = releases.map(release => {
            const option = document.createElement("option");
            option.value = release;
            return option;
        });

        document.getElementById("review-releases").replaceChildren(...options);
    }

    function setBusy(value) {
        busy = value;
        fields.disabled = value || form.hidden;
        submitButton.textContent = value ? "Отправляем…" : "Отправить на проверку";
    }

    function readRequest(version) {
        const release = releaseInput.value.trim();
        const linkFields = [
            { input: mainLink, error: mainLinkError },
            ...Array.from(extraLinks.children, row => ({
                input: row.querySelector("input"),
                error: row.querySelector(".review-error")
            }))
        ];
        const hasLink = linkFields.some(({ input }) => input.value.trim());
        const commitLinks = [];
        const uniqueLinks = new Set();
        let invalid = release ? null : releaseInput;

        showFieldError(releaseInput, releaseError, release ? "" : "Выберите релиз или введите номер версии.");

        for (const { input, error } of linkFields) {
            const link = input.value.trim();
            let message = "";

            if (!hasLink && input === mainLink) {
                message = "Добавьте хотя бы одну ссылку на коммит или MR.";
            } else if (link) {
                if (!TicketPage.httpUrl(link) || link.length > 500) {
                    message = "Введите полную ссылку HTTP или HTTPS длиной до 500 символов.";
                } else if (uniqueLinks.has(link)) {
                    message = "Эта ссылка уже добавлена.";
                }

                uniqueLinks.add(link);
                commitLinks.push(link);
            }

            showFieldError(input, error, message);
            if (message) invalid ??= input;
        }

        if (invalid) {
            if (!release || !hasLink) {
                TicketPage.showNotice("Заполните обязательные поля", "Укажите релиз и хотя бы одну ссылку на коммит или MR.", "error");
            } else {
                TicketPage.showNotice("Проверьте ссылки", "Исправьте отмеченные поля и повторите отправку.", "error");
            }

            invalid.focus();
            return null;
        }

        return { version, release, commitLinks };
    }

    addButton.addEventListener("click", () => addLink().focus());
    releaseInput.addEventListener("input", () => showFieldError(releaseInput, releaseError));
    mainLink.addEventListener("input", () => showFieldError(mainLink, mainLinkError));

    return {
        form,
        fill,
        setReleaseOptions,
        setBusy,
        readRequest,
        get busy() {
            return busy;
        }
    };
})();

const { projectId, ticketId } = TicketPage;
const backLink = document.getElementById("back-link");
const takeButton = document.getElementById("take-ticket");
const openReviewButton = document.getElementById("open-review");
const reopenButton = document.getElementById("reopen-ticket");
const closeTicketButton = document.getElementById("close-ticket");
const openReworkButton = document.getElementById("open-rework");
const ticketPage = document.getElementById("ticket-page");
const ticketContent = document.getElementById("ticket-content");
let ticketContext = null;
let takingTicket = false;
let changingResolution = false;

backLink.href = TicketPage.projectUrl;

function developerActions() {
    if (!ticketContext) return null;

    const { user, project, ticket } = ticketContext;
    if (user.isTeacher || project.myRole !== "Developer") return null;

    const assignees = ticket.assignments ?? [];
    const assignedToMe = assignees.some(member => member.userId === user.id);
    const occupied = assignees.length > 0 && !assignedToMe;

    return {
        assignees,
        canTake: ticket.status === "New" && !occupied,
        canReview: ticket.status === "InProgress" && assignedToMe,
        occupied: occupied && (ticket.status === "New" || ticket.status === "InProgress")
    };
}

function isTester() {
    return ticketContext?.project.myRole === "Tester" && !ticketContext.user.isTeacher;
}

function canCheckFix() {
    return isTester() && ticketContext.ticket.status === "InReview";
}

function latestReviewDecision(ticket) {
    return (ticket.history ?? []).findLast(entry =>
        ["SubmittedForReview", "ReturnedForRework", "Closed", "Reopened"].includes(entry.action));
}

function returnedFix() {
    if (!developerActions()?.canReview) return null;

    const decision = latestReviewDecision(ticketContext.ticket);
    return decision?.action === "ReturnedForRework" ? decision : null;
}

function renderHistory(ticket, isDeveloper, returned) {
    const history = document.getElementById("ticket-history");
    const fullHistory = document.getElementById("ticket-history-full");
    const historyDetails = document.getElementById("ticket-history-details");
    const template = document.getElementById("history-template");
    const actions = {
        Created: "создал(а) тикет",
        Updated: "изменил(а) тикет",
        TakenInWork: "взял(а) тикет в работу",
        SubmittedForReview: "отправил(а) исправление · На проверке",
        ReturnedForRework: "вернул(а) тикет · В работе",
        Reopened: "снова открыл(а) тикет · В работе",
        Closed: "закрыл(а) тикет · Закрыт",
        AssignmentsTransferred: "передал(а) назначения"
    };
    const developerHistory = {
        Created: "создал(а) тикет · Новый",
        TakenInWork: "взял(а) тикет в работу",
        SubmittedForReview: "отправил(а) исправление · На проверке"
    };

    const entries = ticket.history ?? [];
    const compact = entries.length > 0 && (isTester() || Boolean(returned));
    const rows = entries.map(entry => {
        const row = template.content.firstElementChild.cloneNode(true);
        const summary = isDeveloper && !compact ? developerHistory[entry.action] : null;
        const action = summary || actions[entry.action] || entry.action;
        const date = TicketPage.formatTimestamp(entry.createdAtUtc);

        row.querySelector(".history-heading").textContent = isDeveloper || compact
            ? `${date} · ${entry.actorUserName} ${action}`
            : `${date} · ${entry.actorUserName} · ${action}`;

        const details = row.querySelector(".history-details");
        details.hidden = Boolean(summary) || !entry.details;
        details.textContent = entry.details;

        if (returned || (isTester() && entry.action === "ReturnedForRework")) {
            renderAttachmentList(row.querySelector(".history-files"), entry.attachments ?? []);
        }
        return row;
    });

    history.hidden = compact;
    history.replaceChildren();
    fullHistory.replaceChildren();
    historyDetails.hidden = !compact;
    historyDetails.open = false;
    document.getElementById("ticket-history-title").hidden = Boolean(returned);
    if (compact) {
        const latest = returned ?? latestReviewDecision(ticket) ?? entries.at(-1);
        document.getElementById("ticket-history-summary").textContent = rows[entries.indexOf(latest)].querySelector(".history-heading").textContent;
        fullHistory.append(...rows);
    } else {
        history.append(...rows);
        if (!rows.length) history.textContent = "История пока пуста.";
    }
}

function renderAttachmentList(list, attachments) {
    const template = document.getElementById("ticket-attachment-template");

    list.replaceChildren(...attachments.map(attachment => {
        const row = template.content.firstElementChild.cloneNode(true);
        const fileSize = TicketPage.formatFileSize(attachment.sizeBytes);
        row.querySelector(".attachment-name").textContent = `${attachment.fileName} · ${fileSize}`;
        row.querySelector(".attachment-download").href = ticketAttachmentUrl(projectId, ticketId, attachment.id);

        return row;
    }));

    list.hidden = attachments.length === 0;
}

function renderAttachments(entries, returned) {
    const list = document.getElementById("ticket-attachments");
    const attachments = !returned
        ? entries.filter(entry => !isTester() || entry.action !== "ReturnedForRework")
            .flatMap(entry => entry.attachments ?? [])
        : [];
    document.getElementById("ticket-files").hidden = Boolean(returned);
    renderAttachmentList(list, attachments);
    document.getElementById("ticket-no-attachments").hidden = !list.hidden;
}

function renderReturnResult(entry) {
    document.getElementById("rework-result").hidden = !entry;
    if (!entry) return;

    const marker = "\nПричина возврата: ";
    const start = entry.details?.indexOf(marker) ?? -1;
    const comment = start < 0 ? entry.details : entry.details.slice(start + marker.length);
    document.getElementById("rework-result-comment").textContent = `${entry.actorUserName}: ${comment ?? ""}`;
    renderAttachmentList(document.getElementById("rework-result-files"), entry.attachments ?? []);
}

function renderFix(ticket) {
    const showFix = Boolean(ticket.release);
    document.getElementById("ticket-fix").hidden = !showFix;
    document.getElementById("ticket-release").hidden = !showFix;
    if (!showFix) return;

    const fixTitle = ticket.status === "InProgress" ? "Предыдущее исправление" : "Исправление";
    document.getElementById("ticket-fix-title").textContent = `${fixTitle} · ${ticket.release}`;
    document.getElementById("ticket-release-value").textContent = ticket.release;

    const links = document.getElementById("ticket-fix-links");
    links.replaceChildren();

    for (const link of ticket.commitLinks ?? []) {
        const url = TicketPage.httpUrl(link);
        if (!url) continue;

        const row = document.createElement("li");
        const anchor = document.createElement("a");
        const mergeRequest = url.pathname.match(/\/merge_requests\/(\d+)\/?$/);
        const commit = url.pathname.match(/\/commit\/([a-f0-9]+)\/?$/i);
        const title = mergeRequest ? `MR !${mergeRequest[1]}` : commit ? `Коммит ${commit[1].slice(0, 8)}` : link;

        anchor.textContent = `${title} ↗`;
        anchor.href = url.href;
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer";

        row.append(anchor);
        links.append(row);
    }
}

function setCardMode(mode = "card") {
    const { ticket, project } = ticketContext;
    const number = TicketPage.number(ticket);
    const reviewOpen = mode === "review";
    const reworkOpen = mode === "rework";
    const formOpen = reviewOpen || reworkOpen;

    ticketPage.classList.toggle("reviewing-ticket", reviewOpen);
    ticketPage.classList.toggle("returning-ticket", reworkOpen);
    ticketPage.classList.remove("close-failed");
    document.getElementById("ticket-details").hidden = formOpen;
    TicketReview.form.hidden = !reviewOpen;
    TicketRework.form.hidden = !reworkOpen;

    let title = `${number} · ${ticket.name}`;
    let description = `${project.name} · Создано ${ticket.author.userName} ${TicketPage.formatTimestamp(ticket.createdAtUtc)}`;
    if (reviewOpen) {
        description = title;
        title = "Отправить исправление на проверку";
    } else if (reworkOpen) {
        title = `Вернуть тикет ${number} на доработку`;
        description = `${project.name} · Проверка изменений`;
        if (ticket.release) description += ` · Релиз ${ticket.release}`;
    }

    document.getElementById("page-title").textContent = title;
    document.getElementById("page-description").textContent = description;
    backLink.href = reviewOpen ? TicketPage.viewUrl : TicketPage.projectUrl;
    backLink.textContent = reviewOpen ? "← К тикету" : "← Тикеты проекта";
    document.title = `${formOpen ? title : number} — BugFix`;

    TicketReview.setBusy(TicketReview.busy);
    TicketRework.setBusy(TicketRework.busy);
    renderActions();
}

function renderActions() {
    const actions = developerActions();
    const occupied = actions?.occupied ?? false;
    const formOpen = !TicketReview.form.hidden || !TicketRework.form.hidden;

    takeButton.hidden = !actions?.canTake && !occupied;
    takeButton.disabled = takingTicket || occupied;
    takeButton.textContent = takingTicket ? "Берём в работу…" : "Взять в работу";
    openReviewButton.hidden = !actions?.canReview;

    document.getElementById("ticket-occupied-hint").hidden = !occupied;
    document.getElementById("ticket-developer-actions").hidden =
        formOpen || (takeButton.hidden && openReviewButton.hidden);
    document.getElementById("ticket-tester-actions").hidden = formOpen || !canCheckFix();
    reopenButton.hidden = formOpen || !isTester() || ticketContext.ticket.status !== "Closed";
    reopenButton.disabled = changingResolution;
    closeTicketButton.disabled = changingResolution;
    closeTicketButton.textContent = changingResolution ? "Закрываем…" : "Закрыть тикет";
    openReworkButton.disabled = changingResolution;
}

function renderTicket(mode) {
    const { ticket, canEdit } = ticketContext;
    const actions = developerActions();
    const isDeveloper = Boolean(actions);
    const tester = isTester();
    const returned = returnedFix();

    document.body.classList.toggle("developer-ticket", isDeveloper);
    document.body.classList.toggle("tester-ticket", tester);
    ticketPage.classList.toggle("has-return-result", Boolean(returned));

    document.getElementById("ticket-description").textContent = ticket.description;
    document.getElementById("ticket-steps").textContent = ticket.stepsToReproduce;
    document.getElementById("ticket-assignees-label").textContent = (isDeveloper || tester) && (ticket.assignments?.length ?? 0) < 2
        ? "Ответственный"
        : "Ответственные";

    TicketPage.renderFacts(ticket);
    renderHistory(ticket, isDeveloper, returned);
    renderAttachments(ticket.history ?? [], returned);
    renderReturnResult(returned);
    renderFix(ticket);

    const editLink = document.getElementById("edit-ticket-link");
    editLink.href = TicketPage.editUrl;
    editLink.hidden = !canEdit;

    setCardMode(mode);
    ticketContent.hidden = false;
}

function showCardNotice() {
    const actions = developerActions();
    const { ticket } = ticketContext;
    const decision = latestReviewDecision(ticket);

    if (canCheckFix()) {
        const title = ticket.release ? `Проверьте исправление в ${ticket.release}` : "Проверьте исправление";
        TicketPage.showNotice(title, "Повторите шаги воспроизведения. Закройте тикет или верните его на доработку.");
    } else if (isTester() && ticket.status === "Closed" && decision?.action === "Closed") {
        const date = TicketPage.formatTimestamp(decision.createdAtUtc);
        TicketPage.showNotice("Тикет закрыт", `Баг не воспроизводится. ${decision.actorUserName} · ${date}.`, "success");
    } else if (ticket.status === "InProgress" && decision?.action === "Reopened") {
        TicketPage.showNotice("Тикет снова открыт", "Тикет возвращён в работу.");
    } else if (returnedFix()) {
        TicketPage.showNotice("Тикет возвращён в работу", "Изучите результат проверки и отправьте новое исправление.", "warning");
    } else if (actions?.occupied) {
        const names = actions.assignees.map(member => member.userName).join(", ");
        TicketPage.showNotice("Тикет уже занят", `Ответственные за тикет: ${names}.`);
    } else if (actions?.canReview) {
        TicketPage.showNotice("Тикет взят в работу", "Вы назначены ответственным. После исправления отправьте результат на проверку.");
    } else if (actions?.canTake) {
        TicketPage.showNotice(`${TicketPage.number(ticket)} · Новый`, "Изменения статуса и действия участников сохраняются в истории тикета.");
    } else {
        TicketPage.showNotice();
    }
}

async function loadTicket() {
    TicketPage.loading(true);
    TicketPage.showNotice();
    ticketContent.hidden = true;

    try {
        ticketContext = await TicketPage.load();
        renderTicket();
        showCardNotice();

        const key = `bugfix-ticket-saved:${projectId}:${ticketId}`;
        let saved = false;
        try {
            saved = sessionStorage.getItem(key) === ticketContext.ticket.version;
            sessionStorage.removeItem(key);
        } catch {
        }

        if (saved) {
            TicketPage.showNotice("Изменения сохранены", "Приоритет, дедлайн и ответственные обновлены.", "success");
        }
    } catch (error) {
        TicketPage.loadFailed(error);
    } finally {
        document.getElementById("loading-panel").hidden = true;
    }
}

async function refreshAfterChange(error) {
    if (error.status !== 409 && error.status !== 403) return false;

    try {
        ticketContext = await TicketPage.load();
        return true;
    } catch {
        return false;
    }
}

async function takeInWork() {
    if (takingTicket || !developerActions()?.canTake) return;

    takingTicket = true;
    renderActions();

    try {
        ticketContext.ticket = await takeTicket(projectId, ticketId, ticketContext.ticket.version);
        renderTicket();
        showCardNotice();
        openReviewButton.focus();
    } catch (error) {
        const refreshed = await refreshAfterChange(error);
        if (refreshed) renderTicket();

        if (refreshed && developerActions()?.occupied) {
            showCardNotice();
        } else {
            TicketPage.showNotice("Не удалось взять тикет в работу", error.message, "error");
        }
    } finally {
        takingTicket = false;
        renderActions();
    }
}

async function openReview() {
    if (!developerActions()?.canReview) return;

    TicketReview.fill(ticketContext.ticket);
    setCardMode("review");
    TicketPage.showNotice("Передача исправления тестировщику", "После отправки статус станет «На проверке», автор тикета получит уведомление.");
    document.getElementById("review-release").focus();

    try {
        const tickets = await getProjectTickets(projectId);
        const releases = [...new Set(tickets.map(ticket => ticket.release).filter(Boolean))];

        releases.sort((left, right) => left.localeCompare(right, "ru", { numeric: true }));
        TicketReview.setReleaseOptions(releases);
    } catch {
    }
}

function closeReview() {
    if (TicketReview.busy) return;

    setCardMode();
    showCardNotice();
    openReviewButton.focus();
}

async function sendForReview(event) {
    event.preventDefault();
    if (TicketReview.form.hidden || TicketReview.busy || !developerActions()?.canReview) return;

    const request = TicketReview.readRequest(ticketContext.ticket.version);
    if (!request) return;

    TicketReview.setBusy(true);

    try {
        const ticket = await submitTicket(projectId, ticketId, request);
        ticketContext.ticket = ticket;
        renderTicket();
        TicketPage.showNotice("Исправление отправлено на проверку", `Релиз ${ticket.release} и ссылки сохранены. Автор тикета получил уведомление.`, "success");
        window.scrollTo(0, 0);
    } catch (error) {
        if (await refreshAfterChange(error)) {
            const canReview = Boolean(developerActions()?.canReview);
            renderTicket(canReview ? "review" : "card");

            if (!canReview) {
                TicketPage.showNotice("Карточка тикета обновлена", error.message, "error");
                return;
            }
        }

        TicketPage.showNotice("Не удалось отправить исправление", `${error.message} Введённые данные остались в форме.`, "error");
    } finally {
        TicketReview.setBusy(false);
    }
}

function openRework() {
    if (!canCheckFix() || changingResolution) return;

    TicketRework.reset();
    setCardMode("rework");
    TicketRework.showNotice();
    TicketRework.comment.focus();
}

function cancelRework() {
    if (TicketRework.busy) return;

    TicketRework.reset();
    setCardMode();
    showCardNotice();
    openReworkButton.focus();
}

async function changeResolution(reopen) {
    if (changingResolution || !TicketRework.form.hidden) return;
    if (reopen) {
        if (!isTester() || ticketContext.ticket.status !== "Closed") return;
        if (!confirm("Снова открыть тикет и вернуть его в работу?")) return;
    } else if (!canCheckFix()) return;

    changingResolution = true;
    renderActions();

    try {
        const change = reopen ? reopenTicket : closeTicket;
        ticketContext.ticket = await change(projectId, ticketId, ticketContext.ticket.version);
        renderTicket();
        showCardNotice();
    } catch (error) {
        if (error.status === 401) {
            location.replace("login.html");
            return;
        }

        if (await refreshAfterChange(error)) renderTicket();
        if (reopen) {
            TicketPage.showNotice("Не удалось открыть тикет повторно", error.message, "error");
            return;
        }
        if (canCheckFix()) {
            ticketPage.classList.add("close-failed");
            const count = ticketContext.ticket.history?.length ?? 0;
            document.getElementById("ticket-history-summary").textContent = `История изменений (${count})`;
        }
        const description = canCheckFix() && ![403, 409].includes(error.status)
            ? "Тикет остаётся на проверке. Попробуйте ещё раз."
            : error.message;
        TicketPage.showNotice("Не удалось закрыть тикет", description, "error");
    } finally {
        changingResolution = false;
        renderActions();
        window.scrollTo(0, 0);
    }
}

async function sendBackForRework(event) {
    event.preventDefault();
    if (TicketRework.form.hidden || TicketRework.busy || !canCheckFix()) return;

    const request = TicketRework.readRequest(ticketContext.ticket.version);
    if (!request) {
        window.scrollTo(0, 0);
        return;
    }

    TicketRework.setBusy(true);

    try {
        const ticket = await returnTicket(projectId, ticketId, request);
        ticketContext.ticket = ticket;
        TicketRework.reset();
        renderTicket();

        const files = latestReviewDecision(ticket)?.attachments ?? [];
        const description = files.length
            ? `Комментарий и ${files.map(file => file.fileName).join(", ")} сохранены.`
            : "Комментарий сохранён.";
        TicketPage.showNotice("Тикет возвращён на доработку", description, "success");
    } catch (error) {
        if (error.status === 401) {
            location.replace("login.html");
            return;
        }

        if (await refreshAfterChange(error)) {
            renderTicket(canCheckFix() ? "rework" : "card");
        }
        TicketRework.showServerErrors(error.errors);
        TicketPage.showNotice("Не удалось вернуть тикет на доработку", error.message, "error");
    } finally {
        TicketRework.setBusy(false);
        window.scrollTo(0, 0);
    }
}

backLink.addEventListener("click", event => {
    if (TicketRework.busy || changingResolution) {
        event.preventDefault();
        return;
    }
    if (TicketReview.form.hidden) return;
    event.preventDefault();
    closeReview();
});

takeButton.addEventListener("click", takeInWork);
openReviewButton.addEventListener("click", openReview);
document.getElementById("review-cancel").addEventListener("click", closeReview);
TicketReview.form.addEventListener("submit", sendForReview);
closeTicketButton.addEventListener("click", () => changeResolution(false));
reopenButton.addEventListener("click", () => changeResolution(true));
openReworkButton.addEventListener("click", openRework);
document.getElementById("rework-cancel").addEventListener("click", cancelRework);
TicketRework.form.addEventListener("submit", sendBackForRework);
document.getElementById("retry-button").addEventListener("click", loadTicket);
loadTicket();
