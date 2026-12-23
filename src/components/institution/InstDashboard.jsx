import { useState, useEffect } from "react";
import { FileText, CheckCircle, AlertCircle, PlusCircle, Sparkles, Layers, Upload, Edit3, Trash2, XCircle } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/useAuth";
import { applicationsApi } from "../../services/api";
import { getRequiredAnnexuresList } from "../../utils/appDocs";
import {
  applicationToDraft,
  deleteUserApplicationEverywhere,
  getAllDraftsForUser,
  getUserApplications,
  isDraftApplication,
  saveUserDraft,
  setActiveUserDraftId,
} from "../../utils/institutionStore";
import StatusBadge from "../shared/StatusBadge";

function getAppVaultItems(appId) {
  try {
    const saved = localStorage.getItem(`ugc_vault_items_${appId}`);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // Ignore storage error
  }
  return getRequiredAnnexuresList();
}

function getAppRealNlpScore(app) {
  try {
    const saved = localStorage.getItem(`ugc_vault_items_${app.id}`);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const uploaded = parsed.filter((d) => d.done).length;
        if (uploaded === 0) return 0;
        if (uploaded < 3) return Math.round((uploaded / parsed.length) * 80);
        return Math.min(98, Math.round((uploaded / parsed.length) * 95));
      }
    }
  } catch {
    // Ignore storage error
  }
  if (typeof app.nlpScore === "number") return app.nlpScore;
  return 0;
}

export default function InstDashboard({ myApplications = [] }) {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [draftsTick, setDraftsTick] = useState(0);
  const [appsList, setAppsList] = useState(() => getUserApplications(user, myApplications));

  const handleEditDraft = (draftOrApp) => {
    const targetObj =
      typeof draftOrApp === "string"
        ? allDraftsMap[draftOrApp] || { id: draftOrApp }
        : isDraftApplication(draftOrApp) && !draftOrApp.form
          ? applicationToDraft(draftOrApp, user)
          : draftOrApp;
    if (!targetObj || !targetObj.id) return;
    if (!targetObj.fromStorageOnly) {
      saveUserDraft(user, targetObj);
    }
    setActiveUserDraftId(user, targetObj.id);
    navigate("/institution/submit");
  };

  const handleDeleteDraft = (draftId) => {
    if (!draftId) return;
    deleteUserApplicationEverywhere(user, draftId);
    applicationsApi.delete(draftId).catch(() => {});
    setAppsList((prev) => prev.filter((a) => a && a.id !== draftId));
    setDraftsTick((t) => t + 1);
  };

  const handleStartNewApplication = () => {
    setActiveUserDraftId(user, null);
    navigate("/institution/submit");
  };

  useEffect(() => {
    const syncDrafts = () => {
      setDraftsTick((t) => t + 1);
    };
    window.addEventListener("ugc_drafts_updated", syncDrafts);
    window.addEventListener("ugc_application_deleted", syncDrafts);
    window.addEventListener("storage", syncDrafts);
    return () => {
      window.removeEventListener("ugc_drafts_updated", syncDrafts);
      window.removeEventListener("ugc_application_deleted", syncDrafts);
      window.removeEventListener("storage", syncDrafts);
    };
  }, []);

  useEffect(() => {
    const handleSync = () => {
      setAppsList(getUserApplications(user, myApplications));
      setDraftsTick((t) => t + 1);
    };

    handleSync();

    window.addEventListener("storage", handleSync);
    window.addEventListener("ugc_application_promoted", handleSync);
    window.addEventListener("ugc_application_deleted", handleSync);
    window.addEventListener("ugc_notification_added", handleSync);

    return () => {
      window.removeEventListener("storage", handleSync);
      window.removeEventListener("ugc_application_promoted", handleSync);
      window.removeEventListener("ugc_application_deleted", handleSync);
      window.removeEventListener("ugc_notification_added", handleSync);
    };
  }, [user, myApplications]);

  const displayApps = appsList.length > 0 ? appsList : getUserApplications(user, myApplications);
  const allDraftsMap = draftsTick >= 0 ? getAllDraftsForUser(user, displayApps) : {};
  const pendingApps = displayApps.filter((a) => {
    const st = (a.status || "").toLowerCase();
    return !st.includes("approved") && !st.includes("granted") && !st.includes("rejected") && !st.includes("declined");
  });
  const rejectedApps = displayApps.filter((a) => {
    const st = (a.status || "").toLowerCase();
    return st.includes("rejected") || st.includes("declined");
  });
  const approvedAppsCount = displayApps.filter((a) => (a.status || "").toLowerCase().includes("approved")).length;
  const activeApp = pendingApps.length > 0 ? pendingApps[0] : (displayApps.length > 0 ? displayApps[0] : null);

  // Compute annexures strictly per user's active applications
  const neededAnnexuresList = [];
  let completedAnnexuresCount = 0;
  let totalRequiredAnnexuresCount = 0;

  pendingApps.forEach((app) => {
    const appChecklist = getAppVaultItems(app.id);
    totalRequiredAnnexuresCount += appChecklist.length;

    appChecklist.forEach((item) => {
      if (item.done) {
        completedAnnexuresCount += 1;
      } else {
        neededAnnexuresList.push({
          appId: app.id,
          appName: app.name || app.type || "Application Filing",
          appType: app.type || "Compliance",
          item: item.name || item.item,
          itemId: item.id,
        });
      }
    });
  });

  const draftsList = Object.values(allDraftsMap);
  const instName = user?.institutionName || "Your Institution";
  const contactName = user?.fullName || "Representative";

  return (
    <div className="p-6 space-y-5 min-h-full">
      {/* Top Banner Card */}
      <div className="rounded-2xl overflow-hidden" style={{ background: "linear-gradient(135deg,#065F46,#10B981)" }}>
        <div className="px-7 py-5 flex items-center justify-between">
          <div>
            <p className="text-emerald-200 text-xs font-semibold mb-1">Welcome back, {contactName}</p>
            <h2 className="text-xl font-black text-white">{instName}</h2>
            <p className="text-emerald-200 text-sm mt-0.5">
              {user?.email || "registrar@institution.ac.in"} · Verified Active Account
            </p>
          </div>
          <div className="text-right">
            <p className="text-emerald-200 text-xs mb-1">Pending Application Oversight</p>
            <p className="font-mono text-white font-bold text-lg">
              {activeApp ? activeApp.id : "None"}
            </p>
            <StatusBadge status={activeApp ? activeApp.status || "New" : "No Active Application"} />
          </div>
        </div>
      </div>

      {/* Dynamic Summary Cards */}
      <div className="grid grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-5 flex items-center gap-4">
          <div className="w-10 h-10 bg-emerald-50 text-emerald-600 rounded-xl flex items-center justify-center shrink-0">
            <FileText size={18} />
          </div>
          <div>
            <p className="text-2xl font-black text-slate-900">{displayApps.length}</p>
            <p className="text-xs text-slate-500 mt-0.5">
              Applications Filed ({pendingApps.length} Active / {approvedAppsCount} Approved{rejectedApps.length > 0 ? ` / ${rejectedApps.length} Rejected` : ""}{draftsList.length > 0 ? ` / ${draftsList.length} Draft` : ""})
            </p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-5 flex items-center gap-4">
          <div className="w-10 h-10 bg-emerald-50 text-emerald-600 rounded-xl flex items-center justify-center shrink-0">
            <CheckCircle size={18} />
          </div>
          <div>
            <p className="text-2xl font-black text-slate-900">
              {completedAnnexuresCount}/{totalRequiredAnnexuresCount}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">Annexures Completed (Active Applications)</p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-5 flex items-center gap-4">
          <div className="w-10 h-10 bg-amber-50 text-amber-600 rounded-xl flex items-center justify-center shrink-0">
            <AlertCircle size={18} />
          </div>
          <div>
            <p className="text-2xl font-black text-slate-900">{neededAnnexuresList.length}</p>
            <p className="text-xs text-slate-500 mt-0.5">Needed Annexures (Excludes Approved)</p>
          </div>
        </div>
      </div>

      {/* Separate Rejected Applications Card */}
      {rejectedApps.length > 0 && (
        <div className="bg-red-50/50 border border-red-200 rounded-2xl shadow-sm p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <XCircle size={16} className="text-red-600" />
              <h3 className="text-sm font-bold text-red-900">Rejected Applications</h3>
            </div>
            <span className="text-xs font-bold text-red-800 bg-red-100 border border-red-300 px-2.5 py-0.5 rounded-full font-mono">
              {rejectedApps.length} Rejected
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {rejectedApps.map((app) => (
              <div key={app.id} className="bg-white border border-red-200 rounded-xl p-4 space-y-1.5 shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-red-800 bg-red-50 border border-red-200 px-2 py-0.5 rounded-md">
                    {app.id}
                  </span>
                  <StatusBadge status={app.status || "REJECTED"} />
                </div>
                <p className="text-xs font-bold text-slate-900">
                  {app.name || app.institutionName || instName} · {app.type || "Compliance Filing"}
                </p>
                <p className="text-[11px] text-slate-500">
                  Stage: {app.stage || "Declined / Rejected"} · Cycle {app.cycle || "2025–26"}
                </p>
                <p className="text-xs text-red-700 bg-red-50 border border-red-100 rounded-lg px-2.5 py-1.5 mt-1">
                  Reason: {app.notes || "Declined during regulatory review."}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Institution Application Drafts Section (Incomplete / Editable) */}
      {draftsList.length > 0 && (
        <div className="bg-amber-50/60 border border-amber-200 rounded-2xl shadow-sm p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Edit3 size={16} className="text-amber-700" />
              <h3 className="text-sm font-bold text-slate-900">Incomplete Applications &amp; Drafts</h3>
            </div>
            <span className="text-xs font-bold text-amber-800 bg-amber-100 border border-amber-300 px-2.5 py-0.5 rounded-full font-mono">
              {draftsList.length} Draft(s) Stored
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-72 overflow-y-auto pr-1">
            {draftsList.map((d) => (
              <div key={d.id} className="bg-white border border-amber-200 rounded-xl p-4 flex items-center justify-between shadow-xs gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">{d.id}</span>
                    <span className="text-[10px] font-bold text-amber-700 uppercase bg-amber-100 px-2 py-0.5 rounded-md">
                      Step {d.step || 1}/3 · Incomplete
                    </span>
                  </div>
                  <p className="text-xs font-bold text-slate-900 mt-1 truncate">
                    {d.institutionName || d.form?.institutionName || "Draft Application"}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                    {d.typeLabel || "Application Draft"} · Last saved: {d.updatedAt || "Recently"}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => handleEditDraft(d)}
                    className="text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 rounded-lg flex items-center gap-1 shadow-xs cursor-pointer transition-all"
                  >
                    <Edit3 size={12} /> Complete
                  </button>
                  <button
                    onClick={() => handleDeleteDraft(d.id)}
                    className="text-xs font-bold text-red-600 hover:text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 px-2.5 py-1.5 rounded-lg flex items-center gap-1 transition-all cursor-pointer"
                    title="Delete Draft"
                  >
                    <Trash2 size={12} /> Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Grid Section */}
      <div className="grid grid-cols-2 gap-4">
        {/* Application History */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Application History</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {displayApps.length} submitted application(s) · {pendingApps.length} active
              </p>
            </div>
            <button
              onClick={handleStartNewApplication}
              className="text-xs font-bold text-emerald-700 hover:text-emerald-800 flex items-center gap-1 cursor-pointer"
            >
              <PlusCircle size={13} />
              New Application
            </button>
          </div>
          <div className="space-y-3 max-h-[480px] overflow-y-auto pr-1">
            {displayApps.length > 0 ? (
              displayApps.map((a, idx) => {
                const isApproved = (a.status || "").toLowerCase().includes("approved");
                const isIncomplete = isDraftApplication(a);
                const isSelected = activeApp && a.id === activeApp.id;
                const realNlp = getAppRealNlpScore(a);

                return (
                  <div
                    key={a.id ? `my-app-${a.id}` : `my-app-idx-${idx}`}
                    className={`flex items-center justify-between gap-3 p-3.5 rounded-xl border ${
                      isApproved
                        ? "bg-emerald-50/30 border-emerald-200/80"
                        : isSelected
                          ? "bg-emerald-50/70 border-emerald-300 ring-1 ring-emerald-500/20"
                          : "bg-slate-50 border-slate-100"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-mono text-xs font-bold text-slate-800">{a.id}</p>
                        {isApproved ? (
                          <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full flex items-center gap-1 font-mono">
                            <CheckCircle size={10} /> Fully Approved
                          </span>
                        ) : isSelected ? (
                          <span className="text-[10px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full flex items-center gap-1 font-mono">
                            <Sparkles size={10} /> Active Filing
                          </span>
                        ) : null}
                      </div>
                      <p className="text-xs font-semibold text-slate-700 mt-1 truncate">
                        {a.name || a.institutionName || instName} · {a.type || "Compliance Filing"}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Cycle {a.cycle || "2025–26"} · Submitted {a.submitted || a.submissionDate || "Just now"}
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {a.stage || (isApproved ? "Approved & Granted" : "Document Verification")} · {a.daysElapsed ?? 0} days
                      </p>
                    </div>
                    <div className="text-right shrink-0 flex flex-col items-end gap-1.5">
                      <StatusBadge status={a.status || "New"} />
                      <p className="font-mono text-xs font-bold text-emerald-700">
                        NLP: {realNlp}/100
                      </p>
                      {isIncomplete && (
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <button
                            type="button"
                            onClick={() => handleEditDraft(a)}
                            className="text-[11px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 rounded-lg flex items-center gap-1 cursor-pointer transition-all shadow-2xs"
                          >
                            <Edit3 size={11} /> Complete
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteDraft(a.id)}
                            className="text-[11px] font-bold text-red-600 hover:text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 px-2 py-1 rounded-lg flex items-center gap-1 cursor-pointer transition-all"
                            title={`Delete ${a.id}`}
                          >
                            <Trash2 size={11} /> Delete
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="text-center py-8 px-4 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
                <FileText size={24} className="mx-auto text-slate-300 mb-2" />
                <p className="text-xs font-bold text-slate-700">No Applications Filed Yet</p>
                <p className="text-[11px] text-slate-400 mt-1 mb-3">
                  Start your digitized compliance recognition filing for cycle 2025–26.
                </p>
                <button
                  onClick={handleStartNewApplication}
                  className="text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 px-4 py-2 rounded-xl transition-all shadow-sm cursor-pointer"
                >
                  File First Application
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Needed Annexures List across ALL Pending Applications */}
        <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-5">
          <div className="flex items-center justify-between mb-4 border-b border-slate-100 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                Needed Annexures List
                <span className="text-[10px] font-mono font-bold bg-amber-100 text-amber-800 px-2 py-0.5 rounded-full border border-amber-300">
                  {neededAnnexuresList.length} Needed
                </span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Aggregated across pending applications (Excludes {approvedAppsCount} approved)
              </p>
            </div>

            <button
              onClick={() => navigate("/institution/vault")}
              className="font-mono text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3 py-1.5 rounded-full flex items-center gap-1 cursor-pointer"
            >
              <Layers size={13} /> Open Vault
            </button>
          </div>

          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {neededAnnexuresList.length > 0 ? (
              neededAnnexuresList.map((annex, idx) => (
                <div
                  key={`${annex.appId}-${annex.itemId}-${idx}`}
                  className="flex items-center justify-between p-3 rounded-xl border border-amber-200/70 bg-amber-50/30 hover:bg-amber-50/80 transition-colors text-xs"
                >
                  <div className="min-w-0 pr-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] font-bold bg-amber-100 text-amber-900 px-2 py-0.5 rounded border border-amber-300">
                        {annex.appId}
                      </span>
                      <span className="font-bold text-slate-800 truncate">{annex.item}</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Required for {annex.appName} ({annex.appType}) · Format: PDF/DOCX
                    </p>
                  </div>

                  <button
                    onClick={() => navigate("/institution/vault")}
                    className="text-[11px] font-bold text-emerald-800 bg-white border border-emerald-300 hover:bg-emerald-100 px-3 py-1.5 rounded-lg flex items-center gap-1 shrink-0 cursor-pointer shadow-2xs"
                  >
                    <Upload size={12} /> Upload in Vault
                  </button>
                </div>
              ))
            ) : (
              <div className="text-center py-10 px-4 border border-dashed border-emerald-200 rounded-xl bg-emerald-50/30">
                <CheckCircle size={24} className="mx-auto text-emerald-600 mb-2" />
                <p className="text-xs font-bold text-emerald-900">
                  {displayApps.length > 0 ? "All Annexures Uploaded & Verified!" : "No Active Applications"}
                </p>
                <p className="text-[11px] text-emerald-700 mt-1">
                  {displayApps.length > 0
                    ? "No missing annexures pending across active filings. Approved applications are completed."
                    : "File an application to track required annexure documents here."}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
