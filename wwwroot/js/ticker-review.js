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