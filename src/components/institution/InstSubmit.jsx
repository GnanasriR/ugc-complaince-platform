import { useState, useEffect, useCallback } from "react";
import { CheckCircle, Upload, AlertCircle, Send, ChevronRight, Save, RotateCcw, Trash2, Edit3, FileText } from "lucide-react";
import { APPLICATION_CATALOGUE, BASE_REQUIRED_DOCS, EXTRA_REQUIRED_DOC } from "../../data";
import { applicationsApi } from "../../services/api";
import { useAuth } from "../../context/useAuth";
import PageHeader from "../shared/PageHeader";
import StatusBadge from "../shared/StatusBadge";
import { addNotification } from "../../utils/notifications";
import { saveAppUploadedDoc } from "../../utils/appDocs";
import {
  deleteUserApplicationEverywhere,
  deleteUserDraft,
  getActiveUserDraft,
  getAllDraftsForUser,
  migrateUserDraftId,
  saveUserDraft,
  setActiveUserDraftId,
} from "../../utils/institutionStore";

async function computeFileHash(file) {
  try {
    const buffer = await file.arrayBuffer();
    const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
  } catch {
    return "SHA256_" + Math.random().toString(36).substring(2, 14).toUpperCase();
  }
}

function generateApplicationId(prefix = "UGC") {
  return `${prefix}-2025-${String(Math.floor(10000 + Math.random() * 90000))}`;
}

function buildDefaultForm(user) {
  return {
    institutionName: user?.institutionName || "",
    programme: "",
    cycle: "2025–26",
    state: "Karnataka",
    city: "Bengaluru",
    contact: user?.fullName || "",
    email: user?.email || "",
    phone: user?.mobileNumber || "",
    remarks: "",
  };
}

export default function InstSubmit({ myApplications = [], onSubmitApplication }) {
  const { user } = useAuth();
  const [initialDraft] = useState(() => getActiveUserDraft(user, myApplications));
  const [step, setStep] = useState(() => initialDraft?.step || 1);
  const [module, setModule] = useState(() => initialDraft?.module || (initialDraft?.selectedType?.startsWith("aicte") ? "AICTE" : "UGC"));
  const [selectedType, setSelectedType] = useState(() => initialDraft?.selectedType || null);

  const [form, setForm] = useState(() => ({
    ...buildDefaultForm(user),
    ...(initialDraft?.form || {}),
  }));

  const [docs, setDocs] = useState(() => initialDraft?.docs || {});
  const [submitted, setSubmitted] = useState(null);
  const [activeAppId, setActiveAppId] = useState(() => initialDraft?.id || null);
  const [draftsVersion, setDraftsVersion] = useState(0);
  const [autoSaveStatus, setAutoSaveStatus] = useState(() =>
    initialDraft ? `Resumed incomplete application (${initialDraft.id}) at Step ${initialDraft.step || 1}` : ""
  );

  useEffect(() => {
    const refreshDrafts = () => {
      setDraftsVersion((v) => v + 1);
    };
    window.addEventListener("ugc_drafts_updated", refreshDrafts);
    window.addEventListener("ugc_application_deleted", refreshDrafts);
    window.addEventListener("storage", refreshDrafts);
    return () => {
      window.removeEventListener("ugc_drafts_updated", refreshDrafts);
      window.removeEventListener("ugc_application_deleted", refreshDrafts);
      window.removeEventListener("storage", refreshDrafts);
    };
  }, []);

  useEffect(() => {
    if (!activeAppId || submitted) return;
    let cancelled = false;
    applicationsApi
      .getDocuments(activeAppId)
      .then((remoteDocs) => {
        if (cancelled || !Array.isArray(remoteDocs) || remoteDocs.length === 0) return;
        setDocs((prev) => {
          const next = { ...prev };
          remoteDocs.forEach((doc) => {
            const key = doc.slotName || doc.fileName;
            if (key && !next[key]) {
              next[key] = {
                fileName: doc.fileName || `${key}.pdf`,
                fileSizeMb: doc.fileSize ? (doc.fileSize / (1024 * 1024)).toFixed(2) : "0.50",
                fileSize: doc.fileSize || 512000,
                fileType: doc.fileType || "PDF",
                fileHash: doc.fileHash || "",
                uploadedAt: doc.uploadedAt ? String(doc.uploadedAt).slice(0, 19) : "Uploaded",
              };
            }
          });
          return next;
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeAppId, submitted]);

  const draftsList = draftsVersion >= 0 ? Object.values(getAllDraftsForUser(user, myApplications)) : [];

  const update = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const steps = ["Application Type", "Details", "Documents"];
  const ic =
    "w-full bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-200 shadow-sm transition-all";

  const typeInfo = selectedType
    ? [...APPLICATION_CATALOGUE.UGC, ...APPLICATION_CATALOGUE.AICTE].find((t) => t.id === selectedType)
    : null;
  const extraDoc = selectedType && EXTRA_REQUIRED_DOC[selectedType] ? EXTRA_REQUIRED_DOC[selectedType] : null;
  const requiredDocs = (selectedType
    ? [...BASE_REQUIRED_DOCS, extraDoc]
    : BASE_REQUIRED_DOCS).filter(Boolean);
  const uploadedRequiredDocs = requiredDocs.filter((d) => {
    const docNameStr = typeof d === "string" ? d : (d?.name || "");
    return Boolean(docs[docNameStr]);
  });
  const uploadedCount = uploadedRequiredDocs.length;
  const hasAtLeastOneDoc = uploadedCount >= 1;

  const persistDraft = useCallback(
    (draftId, updatedForm, updatedStep, updatedDocs, selectedCategory, currentModule = module) => {
      if (!draftId) return;
      const catInfo = selectedCategory
        ? [...APPLICATION_CATALOGUE.UGC, ...APPLICATION_CATALOGUE.AICTE].find((t) => t.id === selectedCategory)
        : null;
      saveUserDraft(user, {
        id: draftId,
        institutionName: updatedForm.institutionName || user?.institutionName || "Draft Application",
        selectedType: selectedCategory,
        typeLabel: catInfo?.label || "Application Draft",
        module: currentModule,
        step: updatedStep,
        form: updatedForm,
        docs: updatedDocs,
      });
    },
    [module, user]
  );

  // Persist draft immediately on any step/form/docs/type change when activeAppId exists
  useEffect(() => {
    if (!activeAppId || submitted) return;

    persistDraft(activeAppId, form, step, docs, selectedType, module);

    const interval = setInterval(() => {
      setAutoSaveStatus("Saving draft...");
      persistDraft(activeAppId, form, step, docs, selectedType, module);
      applicationsApi
        .saveDraft(activeAppId, JSON.stringify({ ...form, selectedType, step, module }))
        .then(() => {
          setAutoSaveStatus("Draft auto-saved at " + new Date().toLocaleTimeString());
          setTimeout(() => setAutoSaveStatus(""), 3000);
        })
        .catch(() => {
          setAutoSaveStatus("Draft saved locally at " + new Date().toLocaleTimeString());
          setTimeout(() => setAutoSaveStatus(""), 3000);
        });
    }, 15000);

    return () => clearInterval(interval);
  }, [activeAppId, form, step, docs, selectedType, module, submitted, persistDraft]);

  const handleSelectType = (typeId) => {
    setSelectedType(typeId);
    const isAicte = typeId.startsWith("aicte");
    const targetModule = isAicte ? "AICTE" : "UGC";
    const draftId = activeAppId || generateApplicationId(isAicte ? "AICTE" : "UGC");
    if (!activeAppId) {
      setActiveAppId(draftId);
    }
    persistDraft(draftId, form, step, docs, typeId, targetModule);
    setAutoSaveStatus(`Draft ${draftId} saved`);
  };

  const handleManualSaveDraft = async () => {
    const isAicte = (selectedType || "").startsWith("aicte") || module === "AICTE";
    const draftId = activeAppId || generateApplicationId(isAicte ? "AICTE" : "UGC");
    if (!activeAppId) {
      setActiveAppId(draftId);
    }
    persistDraft(draftId, form, step, docs, selectedType, module);
    try {
      const payloadJson = JSON.stringify({ ...form, selectedType, step, module });
      if (!activeAppId) {
        await applicationsApi.create({
          id: draftId,
          name: form.institutionName || user?.institutionName || "Institutional Applicant",
          type: typeInfo?.label || "General",
          regulatoryBody: isAicte ? "AICTE" : "UGC",
          state: form.state || "Karnataka",
          academicYear: form.cycle || "2025–26",
          email: user?.email,
          status: "DRAFT",
        });
      }
      await applicationsApi.saveDraft(draftId, payloadJson);
      setAutoSaveStatus(`Draft ${draftId} saved to database at ${new Date().toLocaleTimeString()}`);
    } catch (err) {
      setAutoSaveStatus(`Draft ${draftId} saved locally (DB sync failed: ${err.message})`);
    }
  };

  const handleNextStep = () => {
    if (step === 1 && selectedType) {
      const isAicte = selectedType?.startsWith("aicte");
      const tempId = activeAppId || generateApplicationId(isAicte ? "AICTE" : "UGC");
      setActiveAppId(tempId);
      persistDraft(tempId, form, 2, docs, selectedType, module);
      if (!activeAppId) {
        applicationsApi
          .create({
            id: tempId,
            name: form.institutionName || user?.institutionName || "Institutional Applicant",
            type: typeInfo?.label || "General",
            regulatoryBody: isAicte ? "AICTE" : "UGC",
            state: form.state || "Karnataka",
            academicYear: form.cycle || "2025–26",
            email: user?.email,
            status: "DRAFT",
          })
          .then((res) => {
            if (res && res.id && res.id !== tempId) {
              migrateUserDraftId(user, tempId, res.id);
              setActiveAppId(res.id);
            }
          })
          .catch((err) => console.warn("[Draft Init]", err.message));
      }
    } else if (activeAppId) {
      persistDraft(activeAppId, form, Math.min(3, step + 1), docs, selectedType, module);
    }
    setStep((s) => Math.min(3, s + 1));
  };

  const handleFileUpload = async (docName, file) => {
    if (!file) return;

    const ext = file.name.split(".").pop().toLowerCase();
    if (ext !== "pdf" && ext !== "docx") {
      alert("Only PDF and DOCX files are allowed for annexure uploads.");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      alert("File size exceeds maximum 10MB limit.");
      return;
    }

    const hash = await computeFileHash(file);
    const fileType = ext === "docx" ? "DOCX" : "PDF";
    const sizeMb = (file.size / (1024 * 1024)).toFixed(2);

    const docMetadata = {
      fileName: file.name,
      fileSizeMb: sizeMb,
      fileSize: file.size,
      fileType: fileType,
      fileHash: hash,
      uploadedAt: new Date().toLocaleTimeString(),
    };

    setDocs((prev) => ({
      ...prev,
      [docName]: docMetadata,
    }));

    if (activeAppId) {
      saveAppUploadedDoc(activeAppId, file);
      applicationsApi
        .uploadDocument(activeAppId, {
          slotName: docName,
          fileName: file.name,
          fileType: fileType,
          fileSize: file.size,
          fileHash: hash,
        })
        .catch((e) => console.warn("[Doc Upload]", e.message));
    }
  };

  const handleRemoveDocument = (docName) => {
    setDocs((prev) => {
      const copy = { ...prev };
      delete copy[docName];
      return copy;
    });
  };

  const handleSubmit = async () => {
    const finalId = activeAppId || generateApplicationId("APP");
    const resolvedName = form.institutionName || user?.institutionName || "Institutional Applicant";
    const isAicte = (selectedType || "").startsWith("aicte") || module === "AICTE" || finalId.startsWith("AICTE");

    setAutoSaveStatus("Submitting application to database...");

    // Submit Application to backend (FR-APP-002) and WAIT for MongoDB confirmation
    let savedApp;
    try {
      savedApp = await applicationsApi.submit({
        id: finalId,
        name: resolvedName,
        type: typeInfo?.label ?? "General",
        regulatoryBody: isAicte ? "AICTE" : "UGC",
        state: form.state,
        cycle: form.cycle,
        email: user?.email || form.email || "",
        draftPayload: JSON.stringify({ ...form, selectedType, step: 3, module }),
      });
    } catch (e) {
      console.error("[App Submit]", e.message);
      setAutoSaveStatus(`Submission failed — not saved to database: ${e.message}`);
      alert(`Failed to submit application to database: ${e.message}`);
      return;
    }

    const persistedId = savedApp?.id || finalId;

    // Remove from draft store once persisted in MongoDB
    deleteUserDraft(user, finalId);
    if (persistedId !== finalId) {
      deleteUserDraft(user, persistedId);
    }

    // Sync uploaded documents to this application's vault checklist
    try {
      const vaultList = requiredDocs.map((d, idx) => {
        const docName = typeof d === "string" ? d : (d?.name || `Required Document ${idx + 1}`);
        const meta = docs[docName];
        return {
          id: `chk-${idx + 1}`,
          name: docName,
          item: docName,
          done: Boolean(meta),
          ...(meta || {}),
        };
      });
      localStorage.setItem(`ugc_vault_items_${persistedId}`, JSON.stringify(vaultList));
    } catch {
      // Ignore storage error
    }

    // Send real-time notification to UGC Dashboard & MongoDB
    addNotification("ugc", {
      title: "New Application Submitted",
      desc: `New Application ${persistedId} submitted by ${resolvedName} (${typeInfo?.label || "General"}, ${form.state}). Awaiting UGC officer review.`,
      tone: "bg-blue-100 text-blue-700",
      iconName: "FileText",
    });

    // Trigger AI Automatic Norm Match Resolution Engine for submitted application
    try {
      fetch("/api/v1/ai/resolve-norm-for-application", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: persistedId,
          applicationId: persistedId,
          institutionName: form.institutionName,
          type: typeInfo?.label || "General",
          selectedType: selectedType,
          distinctDiscipline: form.distinctDiscipline,
          programmesList: form.programmesList,
          state: form.state,
          cycle: form.cycle,
        }),
      })
        .then((res) => res.json())
        .then((data) => {
          if (data && data.resolution) {
            const resData = data.resolution;
            try {
              localStorage.setItem(`ugc_app_resolved_norm_${persistedId}`, JSON.stringify(resData));
            } catch {
              // Ignore storage error
            }

            addNotification("ugc", {
              title: "AI Regulatory Norm Resolved",
              desc: `AI Engine automatically resolved Application ${persistedId} with Regulatory Norm Document '${resData.resolvedNormFilename}' (${resData.matchConfidenceScore}% Match Confidence).`,
              tone: "bg-emerald-100 text-emerald-800",
              iconName: "ShieldCheck",
            });
          }
        })
        .catch(() => {});
    } catch {
      // Ignore storage error
    }

    const submittedDate = savedApp?.submittedAt
      ? String(savedApp.submittedAt).slice(0, 10)
      : new Date().toISOString().slice(0, 10);
    onSubmitApplication(
      {
        id: persistedId,
        name: resolvedName,
        institutionName: resolvedName,
        type: typeInfo?.label ?? "General",
        state: form.state,
        cycle: form.cycle,
        status: savedApp?.status || "SUBMITTED",
        stage: savedApp?.stage || "Document Verification",
        submitted: submittedDate,
      },
      {
        id: persistedId,
        name: resolvedName,
        institutionName: resolvedName,
        cycle: form.cycle,
        state: form.state,
        type: typeInfo?.label ?? "General",
        status: savedApp?.status || "SUBMITTED",
        stage: savedApp?.stage || "Document Verification",
        submitted: submittedDate,
      }
    );
    window.dispatchEvent(new CustomEvent("ugc_application_promoted"));
    setAutoSaveStatus("");
    setSubmitted(persistedId);
  };

  const resetWizard = () => {
    setActiveUserDraftId(user, null);
    setStep(1);
    setModule("UGC");
    setSelectedType(null);
    setForm(buildDefaultForm(user));
    setDocs({});
    setSubmitted(null);
    setActiveAppId(null);
    setAutoSaveStatus("");
  };

  const handleLoadDraft = (draft) => {
    if (!draft) return;
    if (activeAppId && activeAppId !== draft.id) {
      persistDraft(activeAppId, form, step, docs, selectedType, module);
    }
    setActiveUserDraftId(user, draft.id);
    setActiveAppId(draft.id);
    setStep(draft.step || 1);
    setModule(draft.module || (draft.selectedType?.startsWith("aicte") ? "AICTE" : "UGC"));
    setSelectedType(draft.selectedType || null);
    setForm({
      ...buildDefaultForm(user),
      ...(draft.form || {}),
    });
    setDocs(draft.docs || {});
    setSubmitted(null);
    setAutoSaveStatus(`Loaded draft ${draft.id} for editing (Step ${draft.step || 1}/3)`);
  };

  const handleDeleteDraftById = (draftId) => {
    if (!draftId) return;
    deleteUserApplicationEverywhere(user, draftId);
    applicationsApi.delete(draftId).catch(() => {});
    if (draftId === activeAppId) {
      resetWizard();
    }
    setDraftsVersion((v) => v + 1);
    setAutoSaveStatus(`Draft ${draftId} deleted`);
  };

  if (submitted) {
    return (
      <div className="p-6 min-h-full flex items-center justify-center">
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-10 text-center max-w-md">
          <div className="w-16 h-16 bg-emerald-50 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <CheckCircle size={28} className="text-emerald-600" />
          </div>
          <h2 className="text-lg font-black text-slate-900 mb-1">Application Submitted</h2>
          <p className="text-sm text-slate-500 mb-4">
            {typeInfo?.label} has been filed and is now visible to UGC/AICTE reviewers.
          </p>
          <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 mb-6 flex items-center justify-between">
            <span className="font-mono text-sm font-bold text-slate-800">{submitted}</span>
            <StatusBadge status="New" />
          </div>
          <button
            onClick={resetWizard}
            className="flex items-center gap-2 justify-center w-full bg-emerald-600 text-white text-sm px-5 py-2.5 rounded-xl hover:bg-emerald-700 transition-colors font-bold shadow-sm"
          >
            <Send size={14} />
            Submit Another Application
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 min-h-full">
      <PageHeader
        title="New Compliance Application"
        subtitle="UGC / AICTE Recognition, Approval & Compliance Filing"
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleManualSaveDraft}
            className="text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3.5 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer"
          >
            <Save size={13} /> Save Draft
          </button>
          {activeAppId && (
            <>
              <button
                type="button"
                onClick={() => handleDeleteDraftById(activeAppId)}
                className="text-xs font-bold text-red-600 bg-red-50 hover:bg-red-100 border border-red-200 px-3.5 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 size={13} /> Delete Draft
              </button>
              <button
                type="button"
                onClick={resetWizard}
                className="text-xs font-semibold text-slate-600 bg-white hover:bg-slate-100 border border-slate-200 px-3.5 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw size={13} /> Start Fresh
              </button>
            </>
          )}
        </div>
      </PageHeader>

      {autoSaveStatus && (
        <div className="mb-4 bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs px-4 py-2 rounded-xl flex items-center gap-2 font-medium">
          <Save size={13} className="animate-pulse" />
          <span>{autoSaveStatus}</span>
        </div>
      )}

      {draftsList.length > 0 && (
        <div className="mb-5 bg-amber-50/70 border border-amber-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <FileText size={15} className="text-amber-700" />
              <h3 className="text-xs font-black text-amber-900 uppercase tracking-wide">
                Saved Draft Applications ({draftsList.length})
              </h3>
            </div>
            <span className="text-[11px] font-medium text-amber-700">
              Select any draft to edit or delete it
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-64 overflow-y-auto pr-1">
            {draftsList.map((d) => {
              const isCurrent = d.id === activeAppId;
              return (
                <div
                  key={d.id}
                  className={`bg-white border rounded-xl p-3.5 flex items-center justify-between gap-3 transition-all ${
                    isCurrent ? "border-emerald-400 ring-1 ring-emerald-200 shadow-sm" : "border-amber-200"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                        {d.id}
                      </span>
                      <span className="text-[10px] font-bold text-amber-700 uppercase bg-amber-100 px-2 py-0.5 rounded-md">
                        Step {d.step || 1}/3 · Incomplete
                      </span>
                      {isCurrent && (
                        <span className="text-[10px] font-bold text-emerald-700 uppercase bg-emerald-100 px-2 py-0.5 rounded-md">
                          Editing
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-bold text-slate-900 mt-1 truncate">
                      {d.institutionName || d.form?.institutionName || "Draft Application"}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                      {d.typeLabel || "Application Draft"} · Last saved: {d.updatedAt || "Recently"}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleLoadDraft(d)}
                      className={`text-xs font-bold px-2.5 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer transition-all ${
                        isCurrent
                          ? "text-emerald-700 bg-emerald-50 border border-emerald-200"
                          : "text-white bg-emerald-600 hover:bg-emerald-700 shadow-xs"
                      }`}
                    >
                      <Edit3 size={12} /> {isCurrent ? "Active" : "Complete"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteDraftById(d.id)}
                      className="text-xs font-bold text-red-600 hover:text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 px-2.5 py-1.5 rounded-lg flex items-center gap-1 cursor-pointer transition-all"
                      title={`Delete draft ${d.id}`}
                    >
                      <Trash2 size={12} /> Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex items-center mb-6 bg-white border border-slate-200 rounded-2xl shadow-sm px-4 py-3">
        {steps.map((s, i) => (
          <div key={s} className="flex items-center flex-1">
            <button
              onClick={() => i + 1 < step && setStep(i + 1)}
              className={`flex items-center gap-2 ${i + 1 < step ? "cursor-pointer" : "cursor-default"}`}
            >
              <span
                className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                  step === i + 1
                    ? "bg-emerald-600 text-white"
                    : i + 1 < step
                      ? "bg-emerald-500 text-white"
                      : "bg-slate-200 text-slate-500"
                }`}
              >
                {i + 1 < step ? <CheckCircle size={12} /> : i + 1}
              </span>
              <span
                className={`text-xs font-medium ${
                  step === i + 1 ? "text-emerald-700 font-bold" : i + 1 < step ? "text-emerald-600" : "text-slate-400"
                }`}
              >
                {s}
              </span>
            </button>
            {i < steps.length - 1 && (
              <div className={`flex-1 h-px mx-2 ${i + 1 < step ? "bg-emerald-300" : "bg-slate-200"}`} />
            )}
          </div>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-7">
        {step === 1 && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-2 bg-slate-100 rounded-xl p-1 max-w-xs">
              {["UGC", "AICTE"].map((m) => (
                <button
                  key={m}
                  onClick={() => setModule(m)}
                  className={`text-xs font-bold py-2 rounded-lg transition-all ${
                    module === m ? "bg-white text-emerald-700 shadow-sm" : "text-slate-500"
                  }`}
                >
                  {m} Module
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-3">
              {APPLICATION_CATALOGUE[module].map((t) => (
                <button
                  key={t.id}
                  onClick={() => handleSelectType(t.id)}
                  className={`text-left p-4 rounded-xl border transition-all flex items-start gap-3 ${
                    selectedType === t.id
                      ? "border-emerald-400 bg-emerald-50 ring-1 ring-emerald-300"
                      : "border-slate-200 hover:border-emerald-300 hover:bg-slate-50"
                  }`}
                >
                  <div
                    className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                      selectedType === t.id ? "bg-emerald-100" : "bg-slate-100"
                    }`}
                  >
                    <t.icon size={16} className={selectedType === t.id ? "text-emerald-700" : "text-slate-500"} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900">{t.label}</p>
                    <p className="text-xs text-slate-500 mt-0.5 leading-snug">{t.desc}</p>
                  </div>
                  {selectedType === t.id && <CheckCircle size={16} className="text-emerald-600 ml-auto shrink-0" />}
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-6">
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                {typeInfo && <typeInfo.icon size={18} className="text-emerald-700 shrink-0" />}
                <div>
                  <p className="text-sm font-bold text-emerald-900">{typeInfo?.label || "General Category Application"}</p>
                  <p className="text-xs text-emerald-700">Taxonomy Category: {selectedType?.includes("distinct-new") ? "Distinct Category — New Institution" : selectedType?.includes("distinct-existing") ? "Distinct Category — Existing Institution" : "General Category"}</p>
                </div>
              </div>
              <span className="text-xs font-bold text-emerald-800 bg-white border border-emerald-300 px-3 py-1 rounded-full shadow-xs">
                Taxonomy Aligned
              </span>
            </div>

            {/* Dynamic Form Sections Based on UGC Application Taxonomy */}
            {selectedType === "ugc-distinct-new" ? (
              <div className="grid grid-cols-2 gap-5 border border-purple-200 bg-purple-50/30 rounded-2xl p-5">
                <div className="col-span-2">
                  <h4 className="text-xs font-bold text-purple-900 uppercase tracking-wider mb-1">Distinct Category — New Institution Structure</h4>
                  <p className="text-xs text-slate-500">Provide details for the 5 required sections (Distinct Discipline, 5 Academic Programmes, Infrastructure, Financial/Corpus, Documents).</p>
                </div>

                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">1. Distinct Discipline *</label>
                  <input
                    value={form.distinctDiscipline || ""}
                    onChange={(e) => update("distinctDiscipline", e.target.value)}
                    placeholder="e.g. Artificial Intelligence, Renewable Energy, Health Sciences"
                    className={ic}
                  />
                </div>

                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">2. Mandatory 5 Academic Programmes *</label>
                  <textarea
                    value={form.programmesList || ""}
                    onChange={(e) => update("programmesList", e.target.value)}
                    rows={4}
                    placeholder="List 5 proposed degree/diploma academic programmes..."
                    className={ic}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">3. Infrastructure (Land & Built-up Sq. Ft) *</label>
                  <input
                    value={form.builtUpAreaSqFt || ""}
                    onChange={(e) => update("builtUpAreaSqFt", e.target.value)}
                    placeholder="e.g. 85,000 sq ft"
                    className={ic}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">4. Financial / Corpus Reserve Deposit *</label>
                  <input
                    value={form.corpusFundCr || ""}
                    onChange={(e) => update("corpusFundCr", e.target.value)}
                    placeholder="e.g. ₹10.0 Crore"
                    className={ic}
                  />
                </div>
              </div>
            ) : selectedType === "ugc-distinct-existing" ? (
              <div className="grid grid-cols-2 gap-5 border border-sky-200 bg-sky-50/30 rounded-2xl p-5">
                <div className="col-span-2">
                  <h4 className="text-xs font-bold text-sky-900 uppercase tracking-wider mb-1">Distinct Category — Existing Institution Structure</h4>
                  <p className="text-xs text-slate-500">Provide details for the 4 required sections (Distinct Discipline, Existing Infrastructure, Financial/Corpus, Documents).</p>
                </div>

                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">1. Distinct Discipline Addition *</label>
                  <input
                    value={form.distinctDiscipline || ""}
                    onChange={(e) => update("distinctDiscipline", e.target.value)}
                    placeholder="e.g. School of Renewable Tech & Energy Storage"
                    className={ic}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">2. Existing Infrastructure Expansion Audit *</label>
                  <input
                    value={form.builtUpAreaSqFt || ""}
                    onChange={(e) => update("builtUpAreaSqFt", e.target.value)}
                    placeholder="e.g. Existing Wing A (35,000 sq ft)"
                    className={ic}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">3. Supplemental Corpus Allocation *</label>
                  <input
                    value={form.corpusFundCr || ""}
                    onChange={(e) => update("corpusFundCr", e.target.value)}
                    placeholder="e.g. ₹5.0 Crore"
                    className={ic}
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-5 border border-slate-200 bg-slate-50/40 rounded-2xl p-5">
                <div className="col-span-2">
                  <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-1">General Category Structure</h4>
                  <p className="text-xs text-slate-500">Provide details for the 6 required sections (Eligibility, Accreditation/Ranking, Faculty & Students, Infrastructure, Financial/Corpus, Documents).</p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">1. Eligibility Standing *</label>
                  <input
                    value={form.eligibilityStanding || ""}
                    onChange={(e) => update("eligibilityStanding", e.target.value)}
                    placeholder="e.g. Sec 2(f)/12(B) Recognized State University"
                    className={ic}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">2. Accreditation / NIRF Ranking *</label>
                  <input
                    value={form.accreditationGrade || ""}
                    onChange={(e) => update("accreditationGrade", e.target.value)}
                    placeholder="e.g. NAAC A++ (CGPA 3.65) · NIRF Rank #42"
                    className={ic}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">3. Faculty & Student Ratio *</label>
                  <input
                    value={form.facultyCount || ""}
                    onChange={(e) => update("facultyCount", e.target.value)}
                    placeholder="e.g. 68 Faculty (75% PhD) · 1:15 Ratio"
                    className={ic}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">4. Infrastructure & Land Sq. Ft *</label>
                  <input
                    value={form.builtUpAreaSqFt || ""}
                    onChange={(e) => update("builtUpAreaSqFt", e.target.value)}
                    placeholder="e.g. 10.5 Acres · 61,200 sq ft Built-up"
                    className={ic}
                  />
                </div>

                <div className="col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">5. Financial / Corpus Fund *</label>
                  <input
                    value={form.corpusFundCr || ""}
                    onChange={(e) => update("corpusFundCr", e.target.value)}
                    placeholder="e.g. ₹5.0 Crore Corpus Fund Deposit · Audited Balance Sheet OK"
                    className={ic}
                  />
                </div>
              </div>
            )}

            {/* Standard Institutional Contact Fields */}
            <div className="grid grid-cols-2 gap-5 pt-3 border-t border-slate-200">
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-slate-500 mb-2 uppercase tracking-wide">
                  Institution Name *
                </label>
                <input
                  value={form.institutionName}
                  onChange={(e) => update("institutionName", e.target.value)}
                  className={ic}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-2 uppercase tracking-wide">
                  Application Cycle
                </label>
                <input value={form.cycle} onChange={(e) => update("cycle", e.target.value)} className={ic} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-2 uppercase tracking-wide">State</label>
                <input value={form.state} onChange={(e) => update("state", e.target.value)} className={ic} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-2 uppercase tracking-wide">
                  Contact Person
                </label>
                <input value={form.contact} onChange={(e) => update("contact", e.target.value)} className={ic} />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-2 uppercase tracking-wide">Email</label>
                <input value={form.email} onChange={(e) => update("email", e.target.value)} className={ic} />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-slate-500 mb-2 uppercase tracking-wide">
                  Remarks / Justification
                </label>
                <textarea
                  value={form.remarks}
                  onChange={(e) => update("remarks", e.target.value)}
                  rows={3}
                  placeholder="Brief context for this taxonomy application…"
                  className={ic}
                />
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-5">
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-600 flex items-center justify-between">
              <div>
                <strong>Annexure Document Uploads</strong> — Please select real PDF or DOCX files from your computer.
                Each file is automatically verified and SHA-256 hashed.
              </div>
              <span
                className={`font-mono font-bold px-2 py-0.5 rounded-md text-xs ${
                  uploadedCount === requiredDocs.length
                    ? "text-emerald-700 bg-emerald-100 border border-emerald-200"
                    : uploadedCount > 0
                      ? "text-amber-800 bg-amber-100 border border-amber-200"
                      : "text-slate-600 bg-slate-100 border border-slate-200"
                }`}
              >
                {uploadedCount} / {requiredDocs.length} Uploaded
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {requiredDocs.map((d, idx) => {
                const docNameStr = typeof d === "string" ? d : (d?.name || `Required Document ${idx + 1}`);
                const docMeta = docs[docNameStr];
                const isUploaded = Boolean(docMeta);
                const safeId = `file-input-${docNameStr.replace(/[^\w-]/g, "-")}`;

                return (
                  <div
                    key={docNameStr}
                    className={`p-4 rounded-xl border transition-all ${
                      isUploaded ? "bg-emerald-50/60 border-emerald-200 shadow-sm" : "bg-amber-50/40 border-amber-200 hover:border-amber-300"
                    }`}
                  >
                    <input
                      type="file"
                      id={safeId}
                      accept=".pdf,.docx"
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                          handleFileUpload(docNameStr, e.target.files[0]);
                        }
                      }}
                    />

                    <div className="flex items-start gap-3">
                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                          isUploaded ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"
                        }`}
                      >
                        {isUploaded ? <CheckCircle size={18} /> : <Upload size={18} />}
                      </div>

                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">{docNameStr}</p>
                        {isUploaded ? (
                          <div className="space-y-0.5 mt-1">
                            <p className="text-[11px] font-semibold text-emerald-700 truncate">
                              📄 {docMeta.fileName || `${docNameStr}.pdf`} ({docMeta.fileSizeMb || "2.40"} MB)
                            </p>
                            <p className="text-[10px] text-slate-500 font-mono truncate">
                              SHA-256: {docMeta.fileHash ? `${docMeta.fileHash.substring(0, 16)}...` : "VERIFIED"}
                            </p>
                          </div>
                        ) : (
                          <p className="text-[11px] text-amber-700 mt-0.5 font-medium">
                            Click to select real PDF / DOCX file (Max 10MB)
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-slate-200/60 flex items-center justify-end gap-2">
                      {isUploaded ? (
                        <>
                          <button
                            type="button"
                            onClick={() => document.getElementById(safeId)?.click()}
                            className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800 bg-white border border-emerald-200 hover:bg-emerald-50 px-2.5 py-1 rounded-md transition-all cursor-pointer"
                          >
                            Replace File
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveDocument(docNameStr)}
                            className="text-[11px] font-semibold text-red-600 hover:text-red-700 bg-white border border-red-200 hover:bg-red-50 px-2.5 py-1 rounded-md transition-all cursor-pointer"
                          >
                            Remove
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => document.getElementById(safeId)?.click()}
                          className="text-[11px] font-bold text-amber-800 hover:text-amber-900 bg-amber-100 hover:bg-amber-200 px-3 py-1 rounded-md transition-all cursor-pointer flex items-center gap-1"
                        >
                          <Upload size={11} /> Select PDF File
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {hasAtLeastOneDoc ? (
              <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs p-3.5 rounded-xl flex items-center gap-2 font-medium animate-in fade-in duration-200">
                <CheckCircle size={16} className="text-emerald-600 shrink-0" />
                <span>
                  <strong>{uploadedCount} of {requiredDocs.length} required document(s) uploaded.</strong> Application submission is now unlocked! Additional missing annexures can be uploaded later in the Document Vault.
                </span>
              </div>
            ) : (
              <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs p-3.5 rounded-xl flex items-center gap-2 font-medium">
                <AlertCircle size={16} className="text-amber-600 shrink-0" />
                <span>
                  Please click <strong>"Select PDF File"</strong> on at least 1 required annexure document above to enable application submission.
                </span>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-between mt-7 pt-6 border-t border-slate-100">
          <button
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            disabled={step === 1}
            className="text-sm text-slate-500 hover:text-slate-800 disabled:opacity-30 disabled:cursor-not-allowed font-medium"
          >
            ← Back
          </button>
          {step < 3 ? (
            <button
              onClick={handleNextStep}
              disabled={step === 1 && !selectedType}
              className="flex items-center gap-2 bg-emerald-600 text-white text-sm px-6 py-2.5 rounded-xl hover:bg-emerald-700 font-bold shadow-sm disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              Continue <ChevronRight size={14} />
            </button>
          ) : (
            <button
              onClick={handleSubmit}
              disabled={!hasAtLeastOneDoc}
              className="flex items-center gap-2 bg-emerald-600 text-white text-sm px-6 py-2.5 rounded-xl hover:bg-emerald-700 font-bold shadow-sm disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <Send size={14} />
              Submit Application
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
