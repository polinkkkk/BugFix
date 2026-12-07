document.getElementById("back-link").href = TicketPage.projectUrl;

function renderHistory(ticket) {
    const history = document.getElementById("ticket-history");
    const template = document.getElementById("history-template");
    const actions = { Created: "создал(а) тикет", Updated: "изменил(а) тикет", TakenInWork: "взял(а) тикет в работу", SubmittedForReview: "отправил(а) тикет на проверку" };
    const fragment = document.createDocumentFragment();
    for (const entry of ticket.history || []) {
        const row = template.content.firstElementChild.cloneNode(true);
        const action = actions[entry.action] || entry.action;
        row.querySelector(".history-heading").textContent = `${TicketPage.formatTimestamp(entry.createdAtUtc)} · ${entry.actorUserName} · ${action}`;
        row.querySelector(".history-details").textContent = entry.details;
        fragment.append(row);
    }
    history.replaceChildren(fragment);
    if (!history.childElementCount) history.textContent = "История пока пуста.";
}

async function loadTicket() {
    TicketPage.loading(true);
    TicketPage.showNotice();
    document.getElementById("ticket-content").hidden = true;
    try {
        const { project, ticket, canEdit } = await TicketPage.load();
        document.title = `${TicketPage.number(ticket)} — BugFix`;
        document.getElementById("page-title").textContent = `${TicketPage.number(ticket)} · ${ticket.name}`;
        document.getElementById("page-description").textContent = `${project.name} · Создано ${ticket.author.userName} ${TicketPage.formatTimestamp(ticket.createdAtUtc)}`;
        document.getElementById("ticket-description").textContent = ticket.description;
        document.getElementById("ticket-steps").textContent = ticket.stepsToReproduce;
        renderHistory(ticket);
        const editLink = document.getElementById("edit-ticket-link");
        editLink.href = TicketPage.editUrl;
        editLink.hidden = !canEdit;
        document.getElementById("ticket-content").hidden = false;
        const key = `bugfix-ticket-saved:${TicketPage.projectId}:${TicketPage.ticketId}`;
        let saved = false;
        try {
            saved = sessionStorage.getItem(key) === ticket.version;
            sessionStorage.removeItem(key);
        } 
        
        catch {
        }
        if (saved) TicketPage.showNotice("Изменения сохранены", "Приоритет, дедлайн и ответственные обновлены.", "success");
    } catch (error) {
        TicketPage.loadFailed(error);
    } finally {
        document.getElementById("loading-panel").hidden = true;
    }
}

document.getElementById("retry-button").addEventListener("click", loadTicket);
loadTicket();
