import { APPLICATION_CATALOGUE } from "../data";

export function getUserKeySuffix(user) {
  const email = (user?.email || "").trim().toLowerCase();
  return email || "guest";
}

export function getDeletedAppIds() {
  try {
    const raw = localStorage.getItem("ugc_deleted_app_ids");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore storage read failure
  }
  return [];
}

export function markAppDeleted(appId) {
  if (!appId) return;
  try {
    const existing = getDeletedAppIds();
    if (!existing.includes(appId)) {
      localStorage.setItem("ugc_deleted_app_ids", JSON.stringify([...existing, appId]));
    }
  } catch {
    // Ignore storage write failure
  }
}

export function isDraftApplication(app) {
  if (!app) return false;
  const st = (app.status || "").trim().toUpperCase();
  const stage = (app.stage || "").trim().toLowerCase();
  return (
    st === "DRAFT" ||
    st === "INCOMPLETE" ||
    st === "DOCUMENTS_UPLOADED" ||
    stage === "drafting form" ||
    stage === "form in progress"
  );
}

function resolveCatalogueEntry(app) {
  const allEntries = [
    ...(APPLICATION_CATALOGUE.UGC || []).map((item) => ({ ...item, module: "UGC" })),
    ...(APPLICATION_CATALOGUE.AICTE || []).map((item) => ({ ...item, module: "AICTE" })),
  ];
  const rawType = (app?.selectedType || app?.type || "").trim().toLowerCase();
  const byId = allEntries.find((e) => e.id.toLowerCase() === rawType);
  if (byId) return byId;
  const byLabel = allEntries.find(
    (e) =>
      e.label.toLowerCase() === rawType ||
      (rawType && e.label.toLowerCase().includes(rawType)) ||
      (rawType && rawType.includes(e.label.toLowerCase()))
  );
  return byLabel || null;
}

function readUploadedDocsMapForApp(appId) {
  const docsMap = {};
  try {
    const raw = localStorage.getItem(`ugc_vault_items_${appId}`);
    if (!raw) return docsMap;
    const items = JSON.parse(raw);
    if (!Array.isArray(items)) return docsMap;
    items.forEach((item) => {
      if (item && item.done && (item.name || item.item)) {
        docsMap[item.name || item.item] = {
          fileName: item.fileName || `${item.name || item.item}.pdf`,
          fileSizeMb: item.fileSizeMb || "0.50",
          fileSize: item.fileSize || 512000,
          fileType: item.fileType || "PDF",
          fileHash: item.fileHash || "",
          uploadedAt: item.uploadedAt || "Uploaded",
        };
      }
    });
  } catch {
    // Ignore vault read failure
  }
  return docsMap;
}

export function applicationToDraft(app, user) {
  if (!app || !app.id) return null;
  let parsedForm = {};
  if (app.draftPayload && typeof app.draftPayload === "string") {
    try {
      const p = JSON.parse(app.draftPayload);
      if (p && typeof p === "object" && !Array.isArray(p)) {
        parsedForm = p;
      }
    } catch {
      // Ignore invalid draft JSON
    }
  } else if (app.draftPayload && typeof app.draftPayload === "object") {
    parsedForm = app.draftPayload;
  }

  const matchedCat = resolveCatalogueEntry(app);
  const regBody = (app.regulatoryBody || matchedCat?.module || (String(app.id).startsWith("AICTE") ? "AICTE" : "UGC")).toUpperCase();
  const vaultDocs = readUploadedDocsMapForApp(app.id);
  const hasDocs = Object.keys(vaultDocs).length > 0 || (app.status || "").toUpperCase() === "DOCUMENTS_UPLOADED";
  const inferredStep = hasDocs ? 3 : matchedCat ? 2 : 1;

  return {
    id: app.id,
    institutionName: parsedForm.institutionName || app.institutionName || app.name || user?.institutionName || "Draft Application",
    selectedType: parsedForm.selectedType || app.selectedType || matchedCat?.id || null,
    typeLabel: app.type || matchedCat?.label || "Application Draft",
    module: parsedForm.module || app.module || (regBody === "AICTE" ? "AICTE" : "UGC"),
    step: parsedForm.step || app.step || inferredStep,
    form: {
      institutionName: parsedForm.institutionName || app.institutionName || app.name || user?.institutionName || "",
      programme: parsedForm.programme || "",
      cycle: parsedForm.cycle || app.cycle || app.academicYear || "2025–26",
      state: parsedForm.state || app.state || "Karnataka",
      city: parsedForm.city || "Bengaluru",
      contact: parsedForm.contact || user?.fullName || "",
      email: parsedForm.email || app.email || user?.email || "",
      phone: parsedForm.phone || user?.mobileNumber || "",
      remarks: parsedForm.remarks || "",
      ...parsedForm,
    },
    docs: { ...vaultDocs, ...(app.docs || {}) },
    status: app.status || "DRAFT",
    updatedAt: app.updatedAt || app.submitted || app.submissionDate || "Saved on server",
    ownerEmail: (app.email || user?.email || "").trim().toLowerCase(),
  };
}

export function belongsToUser(app, user) {
  if (!app || !app.id) return false;
  if (!user) return false;

  const userEmail = (user.email || "").trim().toLowerCase();
  const userInst = (user.institutionName || "").trim().toLowerCase();
  const appEmail = (app.email || app.ownerEmail || app.submittedBy || "").trim().toLowerCase();
  const appInst = (app.institutionName || app.name || "").trim().toLowerCase();

  if (appEmail && userEmail) {
    return appEmail === userEmail;
  }
  if (appInst && userInst && userInst !== "higher education institute" && userInst !== "state technological university") {
    return appInst === userInst;
  }
  return false;
}

export function getUserApplications(user, propApps = []) {
  const suffix = getUserKeySuffix(user);
  const deletedIds = new Set(getDeletedAppIds());
  const merged = new Map();

  const addApps = (list) => {
    if (!Array.isArray(list)) return;
    list.forEach((app) => {
      if (!app || !app.id || deletedIds.has(app.id)) return;
      const st = (app.status || "").toLowerCase();
      if (st.includes("deleted")) return;
      merged.set(app.id, app);
    });
  };

  try {
    const savedUserApps = localStorage.getItem(`ugc_user_my_apps_${suffix}`);
    if (savedUserApps) {
      addApps(JSON.parse(savedUserApps));
    }
  } catch {
    // Ignore storage read failure
  }

  addApps(propApps);

  // Enrich with latest status/scores from ugc_all_apps without leaking other users' apps
  try {
    const savedAll = localStorage.getItem("ugc_all_apps");
    if (savedAll) {
      const parsedAll = JSON.parse(savedAll);
      if (Array.isArray(parsedAll)) {
        parsedAll.forEach((globalApp) => {
          if (!globalApp || !globalApp.id || deletedIds.has(globalApp.id)) return;
          if (merged.has(globalApp.id)) {
            merged.set(globalApp.id, { ...merged.get(globalApp.id), ...globalApp });
          } else if (belongsToUser(globalApp, user)) {
            merged.set(globalApp.id, globalApp);
          }
        });
      }
    }
  } catch {
    // Ignore storage read failure
  }

  return Array.from(merged.values());
}

export function saveUserApplications(user, apps) {
  const suffix = getUserKeySuffix(user);
  try {
    localStorage.setItem(`ugc_user_my_apps_${suffix}`, JSON.stringify(apps));
  } catch {
    // Ignore storage write failure
  }
}

function readLegacyDraftsForUser(user) {
  const result = {};
  try {
    const raw = localStorage.getItem("ugc_institution_drafts");
    if (!raw) return result;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return result;
    const userEmail = (user?.email || "").toLowerCase();
    for (const [id, draft] of Object.entries(parsed)) {
      if (!draft || typeof draft !== "object") continue;
      const ownerEmail = (draft.ownerEmail || "").toLowerCase();
      if (!ownerEmail || !userEmail || ownerEmail === userEmail) {
        result[id] = draft;
      }
    }
  } catch {
    // Ignore legacy storage read failure
  }
  return result;
}

export function getUserDraftsMap(user) {
  const suffix = getUserKeySuffix(user);
  const deletedIds = new Set(getDeletedAppIds());
  const legacy = readLegacyDraftsForUser(user);
  let combined = { ...legacy };
  try {
    const saved = localStorage.getItem(`ugc_institution_drafts_${suffix}`);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        combined = { ...legacy, ...parsed };
      }
    }
  } catch {
    // Ignore storage read failure
  }
  Object.keys(combined).forEach((id) => {
    if (deletedIds.has(id)) delete combined[id];
  });
  return combined;
}

export function getAllDraftsForUser(user, propApps = []) {
  const localMap = getUserDraftsMap(user);
  const deletedIds = new Set(getDeletedAppIds());
  const merged = { ...localMap };

  const userApps = getUserApplications(user, propApps);
  userApps.forEach((app) => {
    if (!app || !app.id || deletedIds.has(app.id)) return;
    if (!isDraftApplication(app)) return;
    const remoteDraft = applicationToDraft(app, user);
    if (!remoteDraft) return;
    if (merged[app.id]) {
      merged[app.id] = {
        ...remoteDraft,
        ...merged[app.id],
        form: { ...remoteDraft.form, ...(merged[app.id].form || {}) },
        docs: { ...remoteDraft.docs, ...(merged[app.id].docs || {}) },
      };
    } else {
      merged[app.id] = remoteDraft;
    }
  });

  return merged;
}

export function saveUserDraft(user, draft) {
  if (!draft || !draft.id) return {};
  const suffix = getUserKeySuffix(user);
  const drafts = getUserDraftsMap(user);
  const updated = {
    ...drafts,
    [draft.id]: {
      ...draft,
      ownerEmail: (user?.email || "").trim().toLowerCase(),
      status: "DRAFT",
      updatedAt: draft.updatedAt || new Date().toLocaleTimeString(),
    },
  };
  try {
    localStorage.setItem(`ugc_institution_drafts_${suffix}`, JSON.stringify(updated));
    localStorage.setItem(`ugc_active_edit_draft_id_${suffix}`, draft.id);
    window.dispatchEvent(new CustomEvent("ugc_drafts_updated"));
  } catch {
    // Ignore storage write failure
  }
  return updated;
}

export function migrateUserDraftId(user, oldId, newId) {
  if (!oldId || !newId || oldId === newId) return;
  const suffix = getUserKeySuffix(user);
  const drafts = getUserDraftsMap(user);
  if (!drafts[oldId]) return;
  const target = { ...drafts[oldId], id: newId };
  delete drafts[oldId];
  drafts[newId] = target;
  try {
    localStorage.setItem(`ugc_institution_drafts_${suffix}`, JSON.stringify(drafts));
    if (localStorage.getItem(`ugc_active_edit_draft_id_${suffix}`) === oldId) {
      localStorage.setItem(`ugc_active_edit_draft_id_${suffix}`, newId);
    }
    const legacyRaw = localStorage.getItem("ugc_institution_drafts");
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw);
      if (legacy && typeof legacy === "object" && legacy[oldId]) {
        delete legacy[oldId];
        localStorage.setItem("ugc_institution_drafts", JSON.stringify(legacy));
      }
    }
    window.dispatchEvent(new CustomEvent("ugc_drafts_updated"));
  } catch {
    // Ignore storage write failure
  }
}

export function deleteUserDraft(user, draftId) {
  const suffix = getUserKeySuffix(user);
  const drafts = getUserDraftsMap(user);
  if (drafts[draftId]) {
    delete drafts[draftId];
  }
  try {
    localStorage.setItem(`ugc_institution_drafts_${suffix}`, JSON.stringify(drafts));
    if (localStorage.getItem(`ugc_active_edit_draft_id_${suffix}`) === draftId) {
      localStorage.removeItem(`ugc_active_edit_draft_id_${suffix}`);
    }
    const legacyRaw = localStorage.getItem("ugc_institution_drafts");
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw);
      if (legacy && typeof legacy === "object" && legacy[draftId]) {
        delete legacy[draftId];
        localStorage.setItem("ugc_institution_drafts", JSON.stringify(legacy));
      }
    }
    if (localStorage.getItem("ugc_active_edit_draft_id") === draftId) {
      localStorage.removeItem("ugc_active_edit_draft_id");
    }
    window.dispatchEvent(new CustomEvent("ugc_drafts_updated"));
  } catch {
    // Ignore storage write failure
  }
  return drafts;
}

export function getActiveUserDraft(user, propApps = []) {
  const suffix = getUserKeySuffix(user);
  const drafts = getAllDraftsForUser(user, propApps);
  try {
    const activeId =
      localStorage.getItem(`ugc_active_edit_draft_id_${suffix}`) ||
      localStorage.getItem("ugc_active_edit_draft_id");
    if (activeId && drafts[activeId]) {
      return drafts[activeId];
    }
  } catch {
    // Ignore storage read failure
  }
  const allDrafts = Object.values(drafts);
  if (allDrafts.length > 0) {
    return allDrafts[allDrafts.length - 1];
  }
  return null;
}

export function deleteUserApplicationEverywhere(user, appId) {
  if (!appId) return {};
  const suffix = getUserKeySuffix(user);
  markAppDeleted(appId);
  const remainingDrafts = deleteUserDraft(user, appId);

  try {
    const userAppsRaw = localStorage.getItem(`ugc_user_my_apps_${suffix}`);
    if (userAppsRaw) {
      const parsed = JSON.parse(userAppsRaw);
      if (Array.isArray(parsed)) {
        localStorage.setItem(
          `ugc_user_my_apps_${suffix}`,
          JSON.stringify(parsed.filter((a) => a && a.id !== appId))
        );
      }
    }
    const allAppsRaw = localStorage.getItem("ugc_all_apps");
    if (allAppsRaw) {
      const parsed = JSON.parse(allAppsRaw);
      if (Array.isArray(parsed)) {
        localStorage.setItem(
          "ugc_all_apps",
          JSON.stringify(parsed.filter((a) => a && a.id !== appId))
        );
      }
    }
    localStorage.removeItem(`ugc_vault_items_${appId}`);
    window.dispatchEvent(new CustomEvent("ugc_application_deleted", { detail: { id: appId } }));
  } catch {
    // Ignore storage cleanup error
  }
  return remainingDrafts;
}

export function setActiveUserDraftId(user, draftId) {
  const suffix = getUserKeySuffix(user);
  try {
    if (draftId) {
      localStorage.setItem(`ugc_active_edit_draft_id_${suffix}`, draftId);
    } else {
      localStorage.removeItem(`ugc_active_edit_draft_id_${suffix}`);
      localStorage.removeItem("ugc_active_edit_draft_id");
    }
  } catch {
    // Ignore storage write failure
  }
}
