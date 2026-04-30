const RESUME_MAX_BYTES = 4 * 1024 * 1024;

const FIELD_IDS = [
    "firstName",
    "lastName",
    "name",
    "email",
    "phone",
    "linkedin",
    "portfolio",
    "github",
    "currentTitle",
    "currentCompany",
    "yearsExperience",
    "skills",
    "summary",
    "degree",
    "university",
    "graduationYear",
    "city",
    "state",
    "country",
    "zip",
    "noticePeriod",
    "willingToRelocate",
    "expectedSalary",
    "workAuthorization",
    "needSponsorship",
    "coverLetter",
];

function readFormIntoUserData(existingResume) {
    const userData = {};
    for (const id of FIELD_IDS) {
        const el = document.getElementById(id);
        userData[id] = el ? el.value.trim() : "";
    }
    userData.resume = existingResume || null;
    return userData;
}

function applyUserDataToForm(userData) {
    if (!userData) return;
    for (const id of FIELD_IDS) {
        const el = document.getElementById(id);
        if (el) el.value = userData[id] || "";
    }
    updateResumeLabel(userData.resume);
}

function updateResumeLabel(resume) {
    const label = document.getElementById("resumeLabel");
    if (!label) return;
    if (resume && resume.fileName) {
        label.textContent = `Saved: ${resume.fileName}${resume.size ? ` (${formatBytes(resume.size)})` : ""}`;
    } else {
        label.textContent = "No resume saved.";
    }
}

function formatBytes(n) {
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

document.getElementById("save").addEventListener("click", () => {
    chrome.storage.local.get("userData", (existing) => {
        const prev = existing.userData || {};
        const userData = readFormIntoUserData(prev.resume || null);
        chrome.storage.local.set({ userData }, () => {
            alert("Profile saved.");
        });
    });
});

document.getElementById("fill").addEventListener("click", () => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const tab = tabs[0];
        if (!tab?.id) return;

        const url = tab.url || "";
        if (url.startsWith("chrome://") || url.startsWith("chrome-extension://") || url.startsWith("edge://")) {
            alert("Autofill cannot run on built-in browser pages. Open a normal website (https://…) and try again.");
            return;
        }
        if (url.startsWith("https://chrome.google.com/webstore") || url.includes("chromewebstore.google.com")) {
            alert("Chrome does not allow extensions to run on the Web Store. Use Autofill on your job application site instead.");
            return;
        }

        chrome.scripting.executeScript(
            {
                target: { tabId: tab.id, allFrames: true },
                files: ["content.js"],
            },
            () => {
                if (chrome.runtime.lastError) {
                    alert(
                        "Could not run on this page:\n\n" +
                            chrome.runtime.lastError.message +
                            "\n\nUse a regular tab (http/https), not PDF viewers or restricted pages. If this is a local file, enable “Allow access to file URLs” for this extension in chrome://extensions → Details."
                    );
                }
            }
        );
    });
});

document.getElementById("clearResume").addEventListener("click", () => {
    const fileInput = document.getElementById("resumeFile");
    if (fileInput) fileInput.value = "";
    chrome.storage.local.get("userData", (existing) => {
        const userData = { ...(existing.userData || {}), resume: null };
        chrome.storage.local.set({ userData }, () => {
            updateResumeLabel(null);
        });
    });
});

document.getElementById("resumeFile").addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    if (file.size > RESUME_MAX_BYTES) {
        alert(`File is too large (${formatBytes(file.size)}). Max ${formatBytes(RESUME_MAX_BYTES)}.`);
        e.target.value = "";
        return;
    }

    const reader = new FileReader();
    reader.onload = () => {
        const result = reader.result;
        if (typeof result !== "string" || !result.includes(",")) return;
        const base64 = result.split(",")[1];
        const resume = {
            fileName: file.name,
            mimeType: file.type || "application/pdf",
            dataBase64: base64,
            size: file.size,
        };

        chrome.storage.local.get("userData", (existing) => {
            const userData = { ...(existing.userData || {}), resume };
            chrome.storage.local.set({ userData }, () => {
                applyUserDataToForm(userData);
            });
        });
    };
    reader.onerror = () => alert("Could not read that file.");
    reader.readAsDataURL(file);
});

window.addEventListener("load", () => {
    chrome.storage.local.get("userData", (data) => {
        const u = data.userData || {};
        if (u.experience && !u.yearsExperience) u.yearsExperience = u.experience;
        applyUserDataToForm(u);
    });
});
