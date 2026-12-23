const apiUrl = "";

function postJson(url, body) {
    return postRequest(url, JSON.stringify(body), { "Content-Type": "application/json" });
}

async function postRequest(url, body, headers) {
    let response;

    try {
        response = await fetch(`${apiUrl}${url}`, {
            method: "POST",
            credentials: "include",
            headers,
            body
        });
    } catch {
        throw new Error(
            "Не удалось связаться с сервером. Повторите попытку."
        );
    }

    const data = await response.json().catch(() => null);

    console.log("Адрес запроса:", response.url);
    console.log("HTTP-статус:", response.status);
    console.log("Ответ сервера:", data);

    if (!response.ok) {
        const errors = Object.values(data?.errors || {}).flat().join(" ");

        const message = response.status >= 500
            ? "Ошибка сервера. Повторите попытку позже."
            : errors || data?.title || "Не удалось выполнить запрос.";

        const error = new Error(message);
        error.status = response.status;
        error.errors = data?.errors || {};
        throw error;
    }

    return data;
}

async function getJson(path) {
    let response;

    try {
        response = await fetch(`${apiUrl}${path}`, {
            credentials: "include",
            cache: "no-store"
        });
    } catch {
        throw new Error(
            "Не удалось связаться с сервером. Повторите попытку."
        );
    }

    if (response.status === 401) {
        location.replace("login.html");
        throw new Error("Войдите в аккаунт.");
    }

    const data = await response.json().catch(() => null);

    if (!response.ok) {
        const errors = Object.values(data?.errors || {})
            .flat()
            .join(" ");

        throw new Error(
            response.status >= 500
                ? "Ошибка сервера. Повторите попытку позже."
                : errors || data?.title || "Не удалось выполнить запрос."
        );
    }

    return data;
}

async function deleteJson(path) {
    let response;

    try {
        response = await fetch(`${apiUrl}${path}`, {
            method: "DELETE",
            credentials: "include"
        });
    } catch {
        throw new Error("Не удалось связаться с сервером. Повторите попытку.");
    }

    if (response.status === 401) {
        location.replace("login.html");
        throw new Error("Войдите в аккаунт.");
    }

    const data = response.status === 204
        ? null
        : await response.json().catch(() => null);

    if (!response.ok) {
        const errors = Object.values(data?.errors || {}).flat().join(" ");
        const error = new Error(
            response.status >= 500
                ? "Ошибка сервера. Повторите попытку позже."
                : errors || data?.title || "Не удалось выполнить запрос."
        );

        error.status = response.status;
        error.errors = data?.errors || {};
        throw error;
    }

    return data;
}

function getProject(projectId) {
    return getJson(`/api/projects/${encodeURIComponent(projectId)}`);
}

function getProjectTickets(projectId) {
    return getJson(`/api/projects/${encodeURIComponent(projectId)}/tickets`);
}

function deleteProject(projectId) {
    return deleteJson(`/api/projects/${encodeURIComponent(projectId)}?confirm=true`);
}

function getMemberRemovalDetails(projectId, memberId) {
    return getJson(`/api/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(memberId)}/removal`);
}

function removeProjectMember(projectId, memberId, transferToDeveloperId = null) {
    const query = transferToDeveloperId
        ? `?transferToDeveloperId=${encodeURIComponent(transferToDeveloperId)}`
        : "";

    return deleteJson(`/api/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(memberId)}${query}`);
}

function uploadFile(path, file, onProgress) {
    return new Promise((resolve, reject) => {
        const request = new XMLHttpRequest();
        request.open("POST", `${apiUrl}${path}`);
        request.withCredentials = true;
        request.responseType = "json";
        request.timeout = 120000;
        request.upload.addEventListener("progress", event => {
            if (event.lengthComputable) onProgress(Math.min(99, Math.round(event.loaded / event.total * 100)));
        });
        request.addEventListener("load", () => {
            const data = request.response;
            if (request.status >= 200 && request.status < 300) {
                resolve(data);
                return;
            }
            const errors = Object.values(data?.errors || {}).flat().join(" ");
            const error = new Error(request.status >= 500 ? "Ошибка сервера. Повторите загрузку." : errors || data?.title || "Не удалось загрузить файл.");
            error.status = request.status;
            reject(error);
        });
        request.addEventListener("error", () => reject(new Error("Не удалось связаться с сервером. Удалите файл и повторите загрузку.")));
        request.addEventListener("timeout", () => reject(new Error("Время загрузки истекло. Удалите файл и повторите загрузку.")));
        const body = new FormData();
        body.append("file", file);
        request.send(body);
    });
}

async function patchJson(path, body) {
    let response;

    try {
        response = await fetch(`${apiUrl}${path}`, {
            method: "PATCH",
            credentials: "include",
            headers: body === undefined ? undefined : { "Content-Type": "application/json" },
            body: JSON.stringify(body)
        });
    } 
    catch {
        throw new Error("Не удалось связаться с сервером. Повторите попытку.");
    }

    if (response.status === 401) {
        location.replace("login.html");
        throw new Error("Войдите в аккаунт.");
    }

    const data = await response.json().catch(() => null);

    if (!response.ok) {
        const errors = Object.values(data?.errors || {}).flat().join(" ");
        const error = new Error(
            response.status >= 500
                ? "Ошибка сервера. Попробуйте снова."
                : errors || data?.title || "Не удалось сохранить изменения. Попробуйте снова."
        );
        error.status = response.status;
        error.errors = data?.errors || {};
        throw error;
    }

    return data;
}

function ticketPath(projectId, ticketId) {
    return `/api/projects/${encodeURIComponent(projectId)}/tickets/${encodeURIComponent(ticketId)}`;
}

function getTicket(projectId, ticketId) {
    return getJson(`/api/projects/${encodeURIComponent(projectId)}/tickets/${encodeURIComponent(ticketId)}`);
}

function updateTicket(projectId, ticketId, request) {
    return patchJson(`/api/projects/${encodeURIComponent(projectId)}/tickets/${encodeURIComponent(ticketId)}`, request);
}

function takeTicket(projectId, ticketId, version) {
    return postJson(`${ticketPath(projectId, ticketId)}/take`, { version });
}

function submitTicket(projectId, ticketId, request) {
    return postJson(`${ticketPath(projectId, ticketId)}/submit`, request);
}

function closeTicket(projectId, ticketId, version) {
    return postJson(`${ticketPath(projectId, ticketId)}/close`, { version });
}

function reopenTicket(projectId, ticketId, version) {
    return postJson(`${ticketPath(projectId, ticketId)}/reopen`, { version });
}

function returnTicket(projectId, ticketId, { version, comment, files }) {
    const path = ticketPath(projectId, ticketId);
    if (!files.length) return postJson(`${path}/return`, { version, comment });

    const body = new FormData();
    body.append("Version", version);
    body.append("Comment", comment);
    for (const file of files) body.append("Attachments", file);
    return postRequest(`${path}/return-with-attachments`, body);
}

function ticketAttachmentUrl(projectId, ticketId, attachmentId) {
    return `${apiUrl}${ticketPath(projectId, ticketId)}/attachments/${encodeURIComponent(attachmentId)}`;
}
