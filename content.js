function buildFieldKey(el) {
    let labelledText = "";
    const labelledBy = el.getAttribute("aria-labelledby");
    if (labelledBy) {
        labelledText = labelledBy
            .split(/\s+/)
            .map((id) => {
                const n = document.getElementById(id);
                return n ? n.innerText : "";
            })
            .join(" ")
            .slice(0, 200);
    }

    const label = el.closest("label");
    const labelText = label ? label.innerText.slice(0, 160) : "";

    const parts = [
        el.name,
        el.id,
        el.placeholder,
        el.getAttribute("aria-label"),
        el.getAttribute("autocomplete"),
        el.getAttribute("data-label"),
        labelledText,
        labelText,
    ];
    return parts.filter(Boolean).join(" ").toLowerCase();
}

function setNativeValue(el, value) {
    if (value == null || value === "") return false;
    const isTextarea = el.tagName === "TEXTAREA";
    const proto = isTextarea ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, "value");
    if (desc && desc.set) {
        desc.set.call(el, value);
    } else {
        el.value = value;
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
}

function fillSelect(select, value) {
    if (!value) return false;
    const v = String(value).toLowerCase().trim();
    const opts = Array.from(select.options);
    let match = opts.find((o) => o.value.toLowerCase() === v);
    if (!match) {
        match = opts.find((o) => o.text.toLowerCase().includes(v) || v.includes(o.text.toLowerCase()));
    }
    if (!match) {
        match = opts.find((o) => o.text.toLowerCase() === v);
    }
    if (match) {
        select.value = match.value;
        select.dispatchEvent(new Event("input", { bubbles: true }));
        select.dispatchEvent(new Event("change", { bubbles: true }));
        return true;
    }
    return false;
}

function base64ToFile(base64, fileName, mimeType) {
    const bin = atob(base64);
    const len = bin.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    const blob = new Blob([bytes], { type: mimeType || "application/pdf" });
    return new File([blob], fileName || "resume.pdf", { type: mimeType || blob.type });
}

function normalizeResume(resume) {
    if (!resume) return null;
    const dataBase64 = resume.dataBase64 || resume.base64 || resume.data;
    const fileName = resume.fileName || resume.name;
    if (!dataBase64 || !fileName) return null;
    return {
        dataBase64,
        fileName,
        mimeType: resume.mimeType || resume.type || "application/pdf",
    };
}

function findAllFileInputs(root) {
    const out = [];
    const visit = (r) => {
        if (!r || !r.querySelectorAll) return;
        r.querySelectorAll('input[type="file"]').forEach((el) => out.push(el));
        r.querySelectorAll("*").forEach((el) => {
            if (el.shadowRoot) visit(el.shadowRoot);
        });
    };
    visit(root && root.nodeType === 9 ? root.documentElement : root);
    return out;
}

function buildFileUploadKey(input) {
    const bits = [buildFieldKey(input)];
    let p = input.parentElement;
    for (let depth = 0; depth < 10 && p && p !== document.body; depth++) {
        bits.push(
            p.getAttribute("data-testid"),
            p.getAttribute("data-test"),
            p.getAttribute("data-field"),
            p.getAttribute("data-label"),
            p.getAttribute("data-qa"),
            p.getAttribute("aria-label"),
            p.getAttribute("title"),
            p.id,
            typeof p.className === "string" ? p.className : ""
        );
        if (depth < 3 && p.textContent) bits.push(p.textContent.slice(0, 140));
        p = p.parentElement;
    }
    return bits.filter(Boolean).join(" ").toLowerCase().replace(/\s+/g, " ");
}

function setFilesOnInputNative(input, fileList) {
    const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "files");
    if (desc && desc.set) {
        desc.set.call(input, fileList);
    } else {
        input.files = fileList;
    }
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    try {
        input.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
    } catch {
        /* older browsers */
    }
}

function tryAssignResumeFile(input, resume) {
    const normalized = normalizeResume(resume);
    if (!normalized) return false;
    try {
        const file = base64ToFile(normalized.dataBase64, normalized.fileName, normalized.mimeType);
        const dt = new DataTransfer();
        dt.items.add(file);
        setFilesOnInputNative(input, dt.files);
        return true;
    } catch (e) {
        console.warn("Job Autofill: could not attach resume to input", e);
        return false;
    }
}

function isStrictResumeField(key) {
    return (
        key.includes("resume") ||
        key.includes("résumé") ||
        key.includes("curriculum") ||
        /(^|[^a-z])cv([^a-z]|$)/.test(key) ||
        (key.includes("upload") && (key.includes("document") || key.includes("file") || key.includes("cv"))) ||
        (key.includes("attachment") && (key.includes("pdf") || key.includes("resume") || key.includes("cv")))
    );
}

function isWeakResumeField(key) {
    if (isStrictResumeField(key)) return true;
    return (
        key.includes("upload") ||
        key.includes("attach") ||
        key.includes("attachment") ||
        (key.includes("file") && (key.includes("choose") || key.includes("select") || key.includes("browse"))) ||
        key.includes("supporting document") ||
        key.includes("document upload")
    );
}

function prefersPdfOrDocAccept(input) {
    const a = (input.getAttribute("accept") || "").toLowerCase();
    if (!a) return false;
    return (
        a.includes("pdf") ||
        a.includes("doc") ||
        a.includes("msword") ||
        a.includes("wordprocessing") ||
        a.includes("officedocument")
    );
}

function attachResumeIfPossible(userData) {
    const resume = userData && userData.resume;
    if (!normalizeResume(resume)) return false;

    const inputs = findAllFileInputs(document.documentElement);
    if (!inputs.length) return false;

    const tryInputs = (predicate) => {
        for (const input of inputs) {
            const key = buildFileUploadKey(input);
            if (!predicate(key, input)) continue;
            if (tryAssignResumeFile(input, resume)) return true;
        }
        return false;
    };

    if (tryInputs((key) => isStrictResumeField(key))) return true;

    const pdfish = inputs.filter((i) => prefersPdfOrDocAccept(i));
    if (pdfish.length === 1 && tryAssignResumeFile(pdfish[0], resume)) return true;

    if (inputs.length === 1 && tryAssignResumeFile(inputs[0], resume)) return true;

    if (tryInputs((key, input) => isWeakResumeField(key) && prefersPdfOrDocAccept(input))) return true;

    if (tryInputs((key) => isWeakResumeField(key))) return true;

    return false;
}

function triStateFromText(text) {
    const t = (text || "").toLowerCase().trim();
    if (!t) return null;
    if (/^(y|yes|true|1)\b/.test(t)) return true;
    if (/^(n|no|false|0)\b/.test(t)) return false;
    if (
        t.includes("citizen") ||
        t.includes("authorized") ||
        t.includes("authorised") ||
        t.includes("eligible") ||
        t.includes("permanent resident") ||
        t.includes("green card")
    ) {
        return true;
    }
    if (t.includes("not eligible") || t.includes("require sponsorship") || t.includes("needs sponsorship")) {
        return false;
    }
    return null;
}

function radioBlob(radio) {
    const label =
        (radio.labels && radio.labels[0] && radio.labels[0].innerText) ||
        (radio.nextElementSibling && radio.nextElementSibling.innerText) ||
        "";
    return (radio.value + " " + radio.id + " " + label + " " + (radio.name || "")).toLowerCase();
}

function radioMeansYes(blob) {
    return /\byes\b/.test(blob) || blob === "y" || blob === "true" || blob === "1" || blob.includes(" i am ");
}

function radioMeansNo(blob) {
    return /\bno\b/.test(blob) || blob === "n" || blob === "false" || blob === "0";
}

function checkRadioInGroup(radios, wantYes) {
    if (wantYes === null || wantYes === undefined) return;
    for (const radio of radios) {
        const blob = radioBlob(radio);
        if (wantYes === true && radioMeansYes(blob)) {
            radio.checked = true;
            radio.dispatchEvent(new Event("change", { bubbles: true }));
            return;
        }
        if (wantYes === false && radioMeansNo(blob)) {
            radio.checked = true;
            radio.dispatchEvent(new Event("change", { bubbles: true }));
            return;
        }
    }
}

function setRadioGroup(userData) {
    const radios = document.querySelectorAll('input[type="radio"]');
    const groups = new Map();
    radios.forEach((r) => {
        if (!r.name) return;
        if (!groups.has(r.name)) groups.set(r.name, []);
        groups.get(r.name).push(r);
    });

    groups.forEach((list) => {
        const sample = list[0];
        const ctx = buildFieldKey(sample);

        if (ctx.includes("authoriz") || ctx.includes("eligible") || ctx.includes("legally work")) {
            checkRadioInGroup(list, triStateFromText(userData.workAuthorization));
        }
        if (ctx.includes("sponsor") || (ctx.includes("visa") && ctx.includes("require"))) {
            checkRadioInGroup(list, triStateFromText(userData.needSponsorship));
        }
        if (ctx.includes("relocat")) {
            checkRadioInGroup(list, triStateFromText(userData.willingToRelocate));
        }
    });
}

function autofillForm(userData) {
    if (!userData) userData = {};

    const yearsExperience = userData.yearsExperience || userData.experience || "";

    const fullName =
        userData.name ||
        [userData.firstName, userData.lastName].filter(Boolean).join(" ").trim();

    const rules = [
        { match: (k) => (k.includes("first") && k.includes("name")) || k.includes("given name"), val: userData.firstName },
        { match: (k) => k.includes("last") && k.includes("name"), val: userData.lastName },
        {
            match: (k) =>
                k.includes("fullname") ||
                (k.includes("name") &&
                    !k.includes("user name") &&
                    !k.includes("username") &&
                    !k.includes("company name") &&
                    !k.includes("employer name") &&
                    !k.includes("school name")),
            val: fullName,
        },
        { match: (k) => k.includes("email") || k.includes("e-mail"), val: userData.email },
        { match: (k) => k.includes("phone") || k.includes("mobile") || k.includes("tel"), val: userData.phone },
        { match: (k) => k.includes("linkedin"), val: userData.linkedin },
        { match: (k) => k.includes("portfolio") || k.includes("website") || k.includes("personal site"), val: userData.portfolio },
        { match: (k) => k.includes("github"), val: userData.github },
        { match: (k) => (k.includes("title") || k.includes("position")) && (k.includes("job") || k.includes("current") || k.includes("desired")), val: userData.currentTitle },
        { match: (k) => k.includes("current") && k.includes("title"), val: userData.currentTitle },
        { match: (k) => k.includes("job") && k.includes("title"), val: userData.currentTitle },
        {
            match: (k) =>
                (k.includes("current") || k.includes("present") || k.includes("employer")) &&
                (k.includes("company") || k.includes("employer") || k.includes("organization")),
            val: userData.currentCompany,
        },
        { match: (k) => k.includes("company") && k.includes("current"), val: userData.currentCompany },
        { match: (k) => k.includes("years") && k.includes("experience"), val: yearsExperience },
        {
            match: (k) =>
                k.includes("yoe") ||
                (k.includes("experience") && (k.includes("year") || k.includes("total"))) ||
                (k.includes("experience") && !k.includes("company")),
            val: yearsExperience,
        },
        { match: (k) => k.includes("skill"), val: userData.skills },
        { match: (k) => k.includes("summary") || k.includes("bio") || k.includes("about you"), val: userData.summary },
        { match: (k) => k.includes("degree") || k.includes("qualification"), val: userData.degree },
        { match: (k) => k.includes("university") || k.includes("school") || k.includes("college") || k.includes("institution"), val: userData.university },
        { match: (k) => k.includes("graduation") || (k.includes("year") && k.includes("grad")), val: userData.graduationYear },
        { match: (k) => k.includes("city") && !k.includes("opacity"), val: userData.city },
        { match: (k) => k.includes("state") || k.includes("province") || k.includes("region"), val: userData.state },
        { match: (k) => k.includes("country") || k.includes("nation"), val: userData.country },
        { match: (k) => k.includes("zip") || k.includes("postal") || k.includes("postcode"), val: userData.zip },
        { match: (k) => k.includes("notice"), val: userData.noticePeriod },
        { match: (k) => k.includes("relocat"), val: userData.willingToRelocate },
        { match: (k) => k.includes("salary") || k.includes("compensation") || k.includes("pay expectation"), val: userData.expectedSalary },
        { match: (k) => k.includes("cover") || k.includes("letter") || k.includes("why"), val: userData.coverLetter },
        { match: (k) => k.includes("authorization") || k.includes("authorised") || k.includes("authorized") || k.includes("eligible to work"), val: userData.workAuthorization },
        { match: (k) => k.includes("sponsor"), val: userData.needSponsorship },
    ];

    document.querySelectorAll("input:not([type='hidden']):not([type='radio']):not([type='checkbox']):not([type='file']), textarea").forEach((input) => {
        const type = (input.type || "text").toLowerCase();
        if (type === "submit" || type === "button") return;

        let key = "";
        try {
            key = buildFieldKey(input);
        } catch (e) {
            console.warn("Job Autofill: buildFieldKey failed", e);
            key = [input.name, input.id, input.placeholder].filter(Boolean).join(" ").toLowerCase();
        }
        for (const rule of rules) {
            if (rule.match(key) && rule.val) {
                setNativeValue(input, rule.val);
                break;
            }
        }
    });

    document.querySelectorAll("select").forEach((select) => {
        const key = buildFieldKey(select);
        if (key.includes("country")) fillSelect(select, userData.country);
        else if (key.includes("state") || key.includes("province")) fillSelect(select, userData.state);
        else if (key.includes("relocat")) fillSelect(select, userData.willingToRelocate);
        else if (key.includes("degree") || key.includes("education")) fillSelect(select, userData.degree);
    });

    const resumeOk = attachResumeIfPossible(userData);
    if (!resumeOk && userData.resume && normalizeResume(userData.resume)) {
        setTimeout(() => attachResumeIfPossible(userData), 500);
    }

    setRadioGroup(userData);
}

/* Injected on demand via chrome.scripting.executeScript (see popup.js). */
chrome.storage.local.get("userData", (data) => {
    autofillForm(data.userData || {});
});
