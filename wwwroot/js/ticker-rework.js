const TicketRework = (() => {
    const form = document.getElementById("rework-form");
    const fields = document.getElementById("rework-fields");
    const comment = document.getElementById("rework-comment");
    const commentError = document.getElementById("rework-comment-error");
    const input = document.getElementById("rework-files");
    const list = document.getElementById("rework-file-list");
    const fileError = document.getElementById("rework-files-error");
    const template = document.getElementById("rework-file-template");
    const addButton = document.getElementById("rework-add-file");
    const submitButton = document.getElementById("rework-submit");
    const maxFiles = 3;
    const maxFileSize = 5 * 1024 * 1024;
    const allowedExtensions = /\.(png|jpe?g|webp|pdf|txt|log)$/i;
    const files = [];
    let busy = false;

    function setError(element, message = "") {
        element.textContent = message;
        element.hidden = !message;
    }

    function setCommentError(message = "") {
        comment.classList.toggle("is-invalid", Boolean(message));
        setError(commentError, message);
    }

    function renderFiles() {
        list.replaceChildren(...files.map((file, index) => {
            const row = template.content.firstElementChild.cloneNode(true);
            row.querySelector(".attachment-name").textContent = `${file.name} · ${TicketPage.formatFileSize(file.size)}`;
            row.querySelector("button").addEventListener("click", () => {
                files.splice(index, 1);
                setError(fileError);
                renderFiles();
                addButton.focus();
            });
            return row;
        }));
        list.hidden = files.length === 0;
        addButton.disabled = files.length >= maxFiles;
    }

    function addFiles() {
        const errors = [];
        for (const file of input.files) {
            if (files.length >= maxFiles) {
                errors.push("Можно прикрепить не более трёх файлов.");
                break;
            }

            if (!allowedExtensions.test(file.name)) {
                errors.push(`«${file.name}»: выберите PNG, JPEG, WEBP, PDF, TXT или LOG.`);
            } else if (file.size === 0 || file.size > maxFileSize) {
                errors.push(`«${file.name}»: файл должен быть непустым и весить не более 5 МиБ.`);
            } else {
                files.push(file);
            }
        }
        input.value = "";
        setError(fileError, errors.join(" "));
        renderFiles();
    }

    function reset() {
        form.reset();
        files.length = 0;
        setCommentError();
        setError(fileError);
        renderFiles();
    }

    function setBusy(value) {
        busy = value;
        fields.disabled = value || form.hidden;
        submitButton.textContent = value ? "Сохраняем…" : "Вернуть на доработку";
    }

    function showNotice() {
        TicketPage.showNotice("Баг воспроизводится", "Тикет вернётся в работу. Ответственные разработчики останутся прежними.");
    }

    function readRequest(version) {
        const reason = comment.value.trim();
        if (!reason) {
            setCommentError("Комментарий обязателен для возврата на доработку.");
            TicketPage.showNotice("Укажите причину возврата", "Без комментария возврат не выполняется. Добавленные вложения сохраняются.", "error");
            comment.focus();
            return null;
        }
        setCommentError();
        setError(fileError);
        return { version, comment: reason, files: [...files] };
    }

    function showServerErrors(errors = {}) {
        const fields = Object.entries(errors);
        const reasonErrors = fields.find(([field]) => field.toLowerCase() === "comment")?.[1] ?? [];
        const fileErrors = fields.filter(([field]) => field.toLowerCase().startsWith("attachments"))
            .flatMap(([, messages]) => messages);
        setCommentError(reasonErrors.join(" "));
        setError(fileError, fileErrors.join(" "));
    }

    comment.addEventListener("input", () => {
        if (commentError.hidden) return;
        setCommentError();
        showNotice();
    });
    addButton.addEventListener("click", () => input.click());
    input.addEventListener("change", addFiles);

    return {
        form, comment, reset, setBusy, showNotice, readRequest, showServerErrors,
        get busy() { return busy; }
    };
})();
