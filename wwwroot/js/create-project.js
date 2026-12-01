const form = document.getElementById("project-form");
const projectName = document.getElementById("project-name");
const repositoryUrl = document.getElementById("repository-url");

const cancelButton = document.getElementById("cancel-button");
const createButtonText = document.getElementById("create-button-text");
const buttonSpinner = document.getElementById("button-spinner");

const loadingStatus = document.getElementById("loading-status");
const errorStatus = document.getElementById("error-status");

let projectState = "idle";

function setFieldError(input, hasError) {
    const field = input.closest(".form-field");
    const error = field.querySelector(".field-error");

    field.classList.toggle("has-error", hasError);
    input.setAttribute("aria-invalid", String(hasError));
    error.hidden = !hasError;
}

function isValidRepositoryUrl(value) {
    if (!value) {
        return false;
    }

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
    const nameInvalid = !projectName.value.trim();
    const repositoryInvalid = !isValidRepositoryUrl(repositoryUrl.value.trim());

    setFieldError(projectName, nameInvalid);
    setFieldError(repositoryUrl, repositoryInvalid);

    if (nameInvalid) {
        projectName.focus();
    } else if (repositoryInvalid) {
    repositoryUrl.focus();
    }

    return !nameInvalid && !repositoryInvalid;
}

function setProjectState(state) {
    projectState = state;

    const loading = state === "loading";
    const failed = state === "error";

    loadingStatus.hidden = !loading;
    errorStatus.hidden = !failed;
    buttonSpinner.hidden = !loading;

    form.setAttribute("aria-busy", String(loading));

    form.querySelectorAll("input, button").forEach((element) => {
        element.disabled = loading;
    });

    createButtonText.textContent = loading
        ? "Создаём..."
        : failed
            ? "Повторить"
            : "Создать";
}

[projectName, repositoryUrl].forEach((input) => {
    input.addEventListener("input", () => {
        setFieldError(input, false);

        if (projectState === "error") {
            setProjectState("idle");
        }
    });
});

form.addEventListener("submit", (event) => {
    event.preventDefault();

    if (projectState === "loading") {
        return;
    }

    if (!validateProjectForm()) {
        return;
    }

    setProjectState("loading");
});