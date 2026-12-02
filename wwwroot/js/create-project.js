const form = document.getElementById("project-form");
const projectName = document.getElementById("project-name");
const repositoryUrl = document.getElementById("repository-url");

const cancelButton = document.getElementById("cancel-button");
const createButtonText = document.getElementById("create-button-text");
const buttonSpinner = document.getElementById("button-spinner");

const loadingStatus = document.getElementById("loading-status");
const errorStatus = document.getElementById("error-status");

let projectState = "idle";
let userLoaded = false;
let canCreate = false;

function setFieldError(input, message = "") {
    const field = input.closest(".form-field");
    const error = field.querySelector(".field-error");
    const text = error.querySelector("[data-error-text]") || error;

    field.classList.toggle("has-error", Boolean(message));

    input.setAttribute("aria-invalid", String(Boolean(message)));

    text.textContent = message;
    error.hidden = !message;
}

function isValidRepositoryUrl(value) {
    try {
        const url = new URL(value);

        return (
            (url.protocol === "https:" || url.protocol === "http:") &&
            Boolean(url.hostname)
        );
    } catch {
        return false;
    }
}

function validateProjectForm() {
    const name = projectName.value.trim();
    const repository = repositoryUrl.value.trim();

    setFieldError(
        projectName,
        !name
            ? "Укажите название ПО."
            : name.length > 200
                ? "Название не должно превышать 200 символов."
                : ""
    );

    setFieldError(
        repositoryUrl,
        !repository
            ? "Укажите ссылку на репозиторий."
            : repository.length > 2048
                ? "Ссылка слишком длинная."
                : !isValidRepositoryUrl(repository)
                    ? "Введите корректную ссылку, например https://github.com/team/project."
                    : ""
    );

    const firstInvalid = form.querySelector('[aria-invalid="true"]');

    firstInvalid?.focus();

    return !firstInvalid;
}

function setProjectState(state, message = "") {
    projectState = state;

    const loading = state === "loading";

    loadingStatus.hidden = !loading;
    errorStatus.hidden = state !== "error";

    errorStatus.querySelector(".status-description").textContent = message;

    buttonSpinner.hidden = !loading;

    form.setAttribute("aria-busy", String(loading));

    form.querySelectorAll("input, button").forEach(element => {
        element.disabled = loading;
    });

    document.getElementById("create-button").disabled =
        loading || (userLoaded && !canCreate);

    createButtonText.textContent = loading
        ? "Создаём..."
        : state === "error"
            ? "Повторить"
            : "Создать";
}

async function loadUser() {
    const user = await getJson("/api/auth/me");

    userLoaded = true;
    canCreate = !user.isTeacher;

    const avatar = document.querySelector(".profile-button");

    avatar.textContent = user.userName
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map(part => Array.from(part)[0])
        .join("")
        .toUpperCase();

    avatar.title = user.userName;

    if (!canCreate) {
        setProjectState(
            "error",
            "Преподаватель не может создавать ПО."
        );
    }
}

[projectName, repositoryUrl].forEach(input => {
    input.addEventListener("input", () => {
        setFieldError(input);

        if (projectState === "error" && canCreate) {
            setProjectState("idle");
        }
    });
});

cancelButton.addEventListener("click", () => {
    location.assign("projects.html");
});

form.addEventListener("submit", async event => {
    event.preventDefault();

    if (
        projectState === "loading" ||
        (userLoaded && !canCreate)
    ) {
        return;
    }

    if (!validateProjectForm()) {
        return;
    }

    setProjectState("loading");

    try {
        if (!userLoaded) {
            await loadUser();
        }

        if (!canCreate) {
            return;
        }

        const project = await postJson("/api/projects", {
            name: projectName.value.trim(),
            repositoryUrl: repositoryUrl.value.trim()
        });

        location.assign(
            `add-teamates.html?id=${encodeURIComponent(project.id)}&created=1`
        );
    } catch (error) {
        if (error.status === 401) {
            location.replace("login.html");
        }

        if (error.status === 409) {
            setFieldError(projectName, error.message);
            projectName.focus();
        }

        const fields = {
            name: projectName,
            repositoryurl: repositoryUrl
        };

        for (const [field, messages] of Object.entries(error.errors || {})) {
            const input = fields[field.toLowerCase()];

            if (input) {
                setFieldError(
                    input,
                    [].concat(messages).join(" ")
                );
            }
        }

        setProjectState("error", error.message);
    } finally {
        if (projectState === "loading") {
            setProjectState("idle");
        }
    }
});

loadUser().catch(error => {
    setProjectState("error", error.message);
});