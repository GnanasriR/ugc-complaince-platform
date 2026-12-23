import { useState, useEffect, useCallback } from "react";
import {
  FileText,
  CheckCircle,
  Clock,
  AlertTriangle,
  TrendingUp,
  TrendingDown,
  Activity,
  RefreshCw,
  Sparkles,
  XCircle,
} from "lucide-react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  BarChart,
  Bar,
  Cell,
} from "recharts";
import { getAppUploadedDocs } from "../../utils/appDocs";

function isRejectedApp(app) {
  if (!app || !app.id) return false;
  let declinedIds = [];
  try {
    const savedDeclined = localStorage.getItem("ugc_declined_app_ids");
    if (savedDeclined) declinedIds = JSON.parse(savedDeclined);
  } catch {
    // Ignore storage error
  }
  if (declinedIds.includes(app.id)) return true;
  const status = (app.status || "").toLowerCase();
  return status.includes("rejected") || status.includes("declined");
}

function isDraftOrDeletedApp(app) {
  if (!app || !app.id) return true;
  const status = (app.status || "").toLowerCase();
  return status === "draft" || status.includes("draft") || status.includes("deleted");
}

function filterActiveApps(appList) {
  if (!Array.isArray(appList)) return [];
  return appList.filter((app) => !isDraftOrDeletedApp(app) && !isRejectedApp(app));
}

function filterRejectedApps(appList) {
  if (!Array.isArray(appList)) return [];
  return appList.filter((app) => !isDraftOrDeletedApp(app) && isRejectedApp(app));
}

function getRealNlpScore(app) {
  try {
    const savedVault = localStorage.getItem(`ugc_vault_items_${app.id}`);
    if (savedVault) {
      const parsed = JSON.parse(savedVault);
      if (Array.isArray(parsed)) {
        const uploaded = parsed.filter((d) => d.done).length;
        if (uploaded === 0) return 0;
        if (uploaded < 3) return Math.round((uploaded / (parsed.length || 8)) * 80);
        return Math.min(98, Math.round((uploaded / (parsed.length || 8)) * 95));
      }
    }
  } catch {
    // Ignore storage error
  }
  return typeof app.nlpScore === "number" ? app.nlpScore : 0;
}

function readAllStoredNonDraftApps() {
  try {
    const saved = localStorage.getItem("ugc_all_apps");
    return saved ? JSON.parse(saved).filter((a) => !isDraftOrDeletedApp(a)) : [];
  } catch {
    return [];
  }
}

function readStoredLiveApps() {
  return filterActiveApps(readAllStoredNonDraftApps());
}

function readStoredRejectedApps() {
  return filterRejectedApps(readAllStoredNonDraftApps());
}

function readStoredLiveAnomalies(apps) {
  let resolvedIds = new Set();
  try {
    const savedResolved = localStorage.getItem("ugc_db_resolved_anomaly_ids");
    if (savedResolved) {
      const parsed = JSON.parse(savedResolved);
      if (Array.isArray(parsed)) resolvedIds = new Set(parsed);
    }
  } catch {
    // Ignore storage error
  }

  let stored = [];
  try {
    const raw = localStorage.getItem("ugc_db_anomalies");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) stored = parsed;
    }
  } catch {
    // Ignore storage error
  }

  const activeStored = stored.filter((a) => a && !resolvedIds.has(a.id));
  const flaggedApps = apps.filter((a) => {
    const st = (a.status || "").toLowerCase();
    return st.includes("flagged") || st.includes("escalated") || st.includes("discrepancy");
  });

  return [...activeStored, ...flaggedApps.filter((fa) => !activeStored.some((s) => s.applicationId === fa.id || (Array.isArray(s.apps) && s.apps.includes(fa.id))))];
}

function buildRealtimeTrendsFromApps(apps) {
  if (!Array.isArray(apps) || apps.length === 0) return [];
  const monthBuckets = new Map();

  apps.forEach((app) => {
    const rawDate = app.submittedAt || app.submitted || app.createdAt || app.submissionDate;
    const parsedDate = rawDate ? new Date(rawDate) : new Date();
    const validDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
    const yearMonthSort = validDate.getFullYear() * 100 + validDate.getMonth();
    const monthKey = validDate.toLocaleString("en-US", { month: "short", year: "2-digit" });

    const current = monthBuckets.get(monthKey) || { month: monthKey, sortKey: yearMonthSort, apps: 0, approved: 0 };
    current.apps += 1;
    const st = (app.status || "").toLowerCase();
    if (st.includes("approved") || st.includes("granted")) {
      current.approved += 1;
    }
    monthBuckets.set(monthKey, current);
  });

  return Array.from(monthBuckets.values())
    .sort((a, b) => a.sortKey - b.sortKey)
    .map(({ month, apps: count, approved }) => ({ month, apps: count, approved }));
}

function buildRealtimeComplianceFromApps(apps) {
  if (!Array.isArray(apps) || apps.length === 0) return [];
  const typeBuckets = new Map();

  apps.forEach((app) => {
    const typeKey = app.type || "General";
    const score = getRealNlpScore(app);
    const current = typeBuckets.get(typeKey) || { totalScore: 0, count: 0 };
    current.totalScore += score;
    current.count += 1;
    typeBuckets.set(typeKey, current);
  });

  return Array.from(typeBuckets.entries()).map(([type, bucket]) => ({
    type,
    rate: bucket.count > 0 ? Math.round((bucket.totalScore / bucket.count) * 10) / 10 : 0,
  }));
}

async function fetchJsonSafe(url) {
  const token = localStorage.getItem("ugc_auth_token");
  const resp = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: token.startsWith("Bearer ") ? token : `Bearer ${token}` } : {}),
    },
  });
  if (!resp.ok) return null;
  const data = await resp.json();
  if (data && data.status === "SIMULATED") return null;
  return data;
}

export default function UGCDashboard({ applications = [] }) {
  const [liveApps, setLiveApps] = useState(() => {
    const stored = readStoredLiveApps();
    return stored.length > 0 ? stored : filterActiveApps(applications);
  });
  const [rejectedApps, setRejectedApps] = useState(() => {
    const stored = readStoredRejectedApps();
    return stored.length > 0 ? stored : filterRejectedApps(applications);
  });
  const [liveAnomalies, setLiveAnomalies] = useState(() => readStoredLiveAnomalies(readStoredLiveApps()));
  const [lastRefreshed, setLastRefreshed] = useState(() => new Date());
  const [syncing, setSyncing] = useState(false);

  const syncLocalState = useCallback(() => {
    const storedActive = readStoredLiveApps();
    const storedRejected = readStoredRejectedApps();
    const nextApps = storedActive.length > 0 ? storedActive : filterActiveApps(applications);
    const nextRejected = storedRejected.length > 0 ? storedRejected : filterRejectedApps(applications);
    setLiveApps(nextApps);
    setRejectedApps(nextRejected);
    setLiveAnomalies(readStoredLiveAnomalies(nextApps));
    setLastRefreshed(new Date());
  }, [applications]);

  const runAnalyticsSync = useCallback(async () => {
    try {
      const [appsResp, anomaliesResp] = await Promise.allSettled([
        fetchJsonSafe("/api/v1/applications"),
        fetchJsonSafe("/api/v1/anomalies"),
      ]);

      let nextApps = readStoredLiveApps();
      let nextRejected = readStoredRejectedApps();
      if (appsResp.status === "fulfilled" && Array.isArray(appsResp.value) && appsResp.value.length > 0) {
        const normalized = appsResp.value.map((item) => ({
          id: item.id || item.applicationId,
          name: item.institutionName || item.name || "Institutional Applicant",
          type: item.programmeType || item.type || "General",
          nlpScore: item.nlpScore ?? 0,
          risk: item.riskTier || item.risk || "Pending",
          mlProb: item.approvalProbability ?? item.mlProb ?? 0,
          status: item.status || "SUBMITTED",
          stage: item.stage,
          notes: item.notes,
          isTopPriority: item.isTopPriority,
          email: item.email,
          state: item.state || "",
          daysElapsed: item.daysElapsed ?? 0,
          submittedAt: item.submittedAt || item.submitted || item.createdAt,
        }));
        const allNonDraft = normalized.filter((a) => !isDraftOrDeletedApp(a));
        nextApps = filterActiveApps(allNonDraft);
        nextRejected = filterRejectedApps(allNonDraft);
        try {
          localStorage.setItem("ugc_all_apps", JSON.stringify(allNonDraft));
        } catch {
          // Ignore storage write failure
        }
      } else if (nextApps.length === 0 && nextRejected.length === 0) {
        nextApps = filterActiveApps(applications);
        nextRejected = filterRejectedApps(applications);
      }
      setLiveApps(nextApps);
      setRejectedApps(nextRejected);

      if (anomaliesResp.status === "fulfilled" && Array.isArray(anomaliesResp.value) && anomaliesResp.value.length > 0) {
        setLiveAnomalies(
          anomaliesResp.value.filter((a) => {
            if (!a) return false;
            const st = String(a.status || "").toUpperCase();
            return st !== "RESOLVED" && st !== "NOTICE_DISPATCHED";
          })
        );
      } else {
        setLiveAnomalies(readStoredLiveAnomalies(nextApps));
      }
    } finally {
      setLastRefreshed(new Date());
      setSyncing(false);
    }
  }, [applications]);

  const handleManualSync = () => {
    setSyncing(true);
    runAnalyticsSync();
  };

  useEffect(() => {
    const handleEventSync = () => {
      syncLocalState();
    };
    window.addEventListener("storage", handleEventSync);
    window.addEventListener("ugc_application_promoted", handleEventSync);
    window.addEventListener("ugc_anomaly_updated", handleEventSync);
    window.addEventListener("ugc_app_report_updated", handleEventSync);
    return () => {
      window.removeEventListener("storage", handleEventSync);
      window.removeEventListener("ugc_application_promoted", handleEventSync);
      window.removeEventListener("ugc_anomaly_updated", handleEventSync);
      window.removeEventListener("ugc_app_report_updated", handleEventSync);
    };
  }, [syncLocalState]);

  useEffect(() => {
    runAnalyticsSync();
    const interval = setInterval(runAnalyticsSync, 15000);
    return () => clearInterval(interval);
  }, [runAnalyticsSync]);

  const sortedAppsForDashboard = [...liveApps].sort((a, b) => {
    const getWeight = (app) => {
      if (app.isTopPriority) return 6;
      const st = (app.status || "").toLowerCase();
      if (st.includes("re-evaluated") || st.includes("ai verified")) return 5;
      if (st.includes("submitted") || st === "new" || st.includes("documents_uploaded")) return 4;
      if (st.includes("flagged") || st.includes("discrepancy") || st.includes("escalated")) return 3;
      if (st.includes("committee") || st.includes("pending grant") || st.includes("expert") || st.includes("under review")) return 2;
      if (st.includes("approved") || st.includes("granted")) return 1;
      return 3;
    };
    const weightDiff = getWeight(b) - getWeight(a);
    if (weightDiff !== 0) return weightDiff;
    const tA = new Date(a.submittedAt || a.submitted || 0).getTime() || 0;
    const tB = new Date(b.submittedAt || b.submitted || 0).getTime() || 0;
    return tB - tA;
  });

  // Real-time KPI calculations
  const totalAppsCount = liveApps.length;
  const approvedCount = liveApps.filter((a) => {
    const st = (a.status || "").toLowerCase();
    return st.includes("approved") || st.includes("granted");
  }).length;
  const reEvaluatedCount = liveApps.filter((a) => (a.status || "").toLowerCase().includes("re-evaluated")).length;
  const flaggedCount = liveApps.filter((a) => {
    const st = (a.status || "").toLowerCase();
    return st.includes("flagged") || st.includes("discrepancy") || st.includes("escalated");
  }).length;

  const scoresWithDocs = liveApps
    .map((app) => getRealNlpScore(app))
    .filter((score) => score > 0);
  const overallComplianceRate =
    scoresWithDocs.length > 0
      ? Math.round((scoresWithDocs.reduce((sum, s) => sum + s, 0) / scoresWithDocs.length) * 10) / 10
      : 0;

  const avgReviewDays =
    totalAppsCount > 0
      ? liveApps.reduce((sum, a) => {
          if (typeof a.daysElapsed === "number") return sum + a.daysElapsed;
          const rawDate = a.submittedAt || a.submitted || a.createdAt;
          if (!rawDate) return sum;
          const diffMs = Math.max(0, lastRefreshed.getTime() - new Date(rawDate).getTime());
          return sum + (Number.isNaN(diffMs) ? 0 : diffMs / (1000 * 60 * 60 * 24));
        }, 0) / totalAppsCount
      : 0;

  // Real-time chart series derived directly from live applications
  const displayTrends = buildRealtimeTrendsFromApps(liveApps);
  const displayCompliance = buildRealtimeComplianceFromApps(liveApps);

  return (
    <div className="p-6 space-y-6 min-h-full">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-black text-slate-900">UGC / AICTE Regulatory Analytics</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Real-time compliance monitoring, priority pipeline health &amp; risk attribution
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-[11px] text-slate-400 font-mono">
            Live sync: {lastRefreshed.toLocaleTimeString()}
          </span>
          <button
            onClick={handleManualSync}
            disabled={syncing}
            className="flex items-center gap-1.5 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer disabled:opacity-60"
          >
            <RefreshCw size={13} className={syncing ? "animate-spin" : ""} />
            {syncing ? "Syncing..." : "Sync Analytics"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-4 gap-4">
        {[
          {
            label: "Total Applications",
            value: String(totalAppsCount),
            sub: totalAppsCount > 0 || rejectedApps.length > 0
              ? `${approvedCount} Approved · ${totalAppsCount - approvedCount} Active${rejectedApps.length > 0 ? ` · ${rejectedApps.length} Rejected` : ""}`
              : "0 Active",
            icon: FileText,
            dir: totalAppsCount > 0 ? "up" : "flat",
          },
          {
            label: "Overall Compliance Rate",
            value: `${overallComplianceRate}%`,
            sub: scoresWithDocs.length > 0 ? `${scoresWithDocs.length} Evaluated` : "Awaiting Docs",
            icon: CheckCircle,
            dir: overallComplianceRate >= 75 ? "up" : overallComplianceRate > 0 ? "flat" : "down",
          },
          {
            label: "Avg. Review Cycle",
            value: `${avgReviewDays.toFixed(1)} Days`,
            sub: `${reEvaluatedCount} AI Verified`,
            icon: Clock,
            dir: "flat",
          },
          {
            label: "Anomalies Flagged",
            value: String(liveAnomalies.length),
            sub: liveAnomalies.length > 0 ? `${flaggedCount} App Flagged` : "Queue Clear",
            icon: AlertTriangle,
            dir: liveAnomalies.length > 0 ? "down" : "flat",
          },
        ].map((k) => (
          <div key={k.label} className="bg-white border border-slate-200 rounded-xl shadow-sm p-5">
            <div className="flex items-center justify-between mb-3">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <k.icon size={16} />
              </div>
              <span
                className={`flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                  k.dir === "up"
                    ? "bg-emerald-50 text-emerald-600"
                    : k.dir === "down"
                      ? "bg-red-50 text-red-600"
                      : "bg-amber-50 text-amber-600"
                }`}
              >
                {k.dir === "up" ? <TrendingUp size={10} /> : k.dir === "down" ? <TrendingDown size={10} /> : <Activity size={10} />}
                {k.sub}
              </span>
            </div>
            <div className="text-3xl font-bold text-slate-900 mb-0.5">{k.value}</div>
            <p className="text-[10px] text-slate-400">{k.label}</p>
          </div>
        ))}
      </div>

      {/* Priority Application Pipeline Queue */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <Sparkles size={16} className="text-emerald-600" />
            <h3 className="text-sm font-bold text-slate-900">UGC Priority Review Pipeline Queue</h3>
          </div>
          <span className="text-xs text-slate-500 font-mono">
            {liveApps.length} Application{liveApps.length === 1 ? "" : "s"} Live
          </span>
        </div>

        <table className="w-full">
          <thead>
            <tr className="border-b border-slate-200 text-left bg-slate-50/50">
              <th className="text-[10px] text-slate-500 font-semibold uppercase tracking-wider px-4 py-2.5 pl-5">
                Rank &amp; Application ID
              </th>
              <th className="text-[10px] text-slate-500 font-semibold uppercase tracking-wider px-4 py-2.5">
                Institution Name
              </th>
              <th className="text-[10px] text-slate-500 font-semibold uppercase tracking-wider px-4 py-2.5">
                Type
              </th>
              <th className="text-[10px] text-slate-500 font-semibold uppercase tracking-wider px-4 py-2.5">
                AI XGBoost Prob
              </th>
              <th className="text-[10px] text-slate-500 font-semibold uppercase tracking-wider px-4 py-2.5">
                NLP Compliance
              </th>
              <th className="text-[10px] text-slate-500 font-semibold uppercase tracking-wider px-4 py-2.5 pr-5">
                Status &amp; Priority
              </th>
            </tr>
          </thead>
          <tbody>
            {sortedAppsForDashboard.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-5 py-8 text-center text-xs text-slate-400">
                  No real-time applications in pipeline yet.
                </td>
              </tr>
            ) : (
              sortedAppsForDashboard.map((app, index) => {
                const realNlpScore = getRealNlpScore(app);
                const hasDocs = getAppUploadedDocs(app.id).length > 0 || realNlpScore > 0;
                return (
                  <tr
                    key={app.id}
                    className={`border-b border-slate-100 transition-colors ${
                      index === 0 && (app.isTopPriority || app.status?.includes("Re-evaluated"))
                        ? "bg-emerald-50/70 font-medium"
                        : "hover:bg-slate-50/60"
                    }`}
                  >
                    <td className="px-4 py-3 pl-5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-6 h-6 rounded-md flex items-center justify-center text-xs font-bold font-mono ${
                            index === 0
                              ? "bg-emerald-600 text-white shadow-xs"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          #{index + 1}
                        </span>
                        <span className="font-mono text-xs font-bold text-slate-800">{app.id}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs font-bold text-slate-900">{app.name}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{app.type}</td>
                    <td className="px-4 py-3">
                      <span className="font-mono text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                        {app.mlProb ?? 0}%
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {!hasDocs ? (
                        <span className="font-mono text-[11px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-200" title="No documents uploaded yet">
                          No Docs
                        </span>
                      ) : (
                        <span className="font-mono text-xs font-bold text-teal-700 bg-teal-50 px-2 py-0.5 rounded border border-teal-200">
                          {realNlpScore}%
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 pr-5">
                      {index === 0 && (app.isTopPriority || app.status?.includes("Re-evaluated")) ? (
                        <span className="text-[11px] font-bold text-emerald-800 bg-emerald-100 border border-emerald-300 px-2.5 py-1 rounded-full flex items-center gap-1 w-fit shadow-2xs">
                          <Sparkles size={12} className="text-emerald-700" /> Top Priority (AI Re-evaluated)
                        </span>
                      ) : (
                        <span className="text-xs font-medium text-slate-600 bg-slate-100 px-2.5 py-1 rounded-full">
                          {app.status || "Under Review"}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Separate Rejected Applications Card */}
      <div className="bg-white border border-red-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-red-200 flex items-center justify-between bg-red-50/70">
          <div className="flex items-center gap-2">
            <XCircle size={16} className="text-red-600" />
            <h3 className="text-sm font-bold text-red-900">Rejected Applications</h3>
          </div>
          <span className="text-xs text-red-800 font-mono font-bold bg-red-100 border border-red-200 px-2.5 py-0.5 rounded-full">
            {rejectedApps.length} Rejected
          </span>
        </div>

        {rejectedApps.length === 0 ? (
          <div className="px-5 py-6 text-center text-xs text-slate-400">
            No rejected applications.
          </div>
        ) : (
          <table className="w-full">
            <thead>
              <tr className="border-b border-red-100 text-left bg-red-50/30">
                <th className="text-[10px] text-red-700 font-semibold uppercase tracking-wider px-4 py-2.5 pl-5">
                  Application ID
                </th>
                <th className="text-[10px] text-red-700 font-semibold uppercase tracking-wider px-4 py-2.5">
                  Institution Name
                </th>
                <th className="text-[10px] text-red-700 font-semibold uppercase tracking-wider px-4 py-2.5">
                  Type
                </th>
                <th className="text-[10px] text-red-700 font-semibold uppercase tracking-wider px-4 py-2.5">
                  Stage
                </th>
                <th className="text-[10px] text-red-700 font-semibold uppercase tracking-wider px-4 py-2.5">
                  Reason / Remarks
                </th>
                <th className="text-[10px] text-red-700 font-semibold uppercase tracking-wider px-4 py-2.5 pr-5">
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {rejectedApps.map((app) => (
                <tr key={app.id} className="border-b border-red-50 hover:bg-red-50/40 transition-colors">
                  <td className="px-4 py-3 pl-5 font-mono text-xs font-bold text-red-800">{app.id}</td>
                  <td className="px-4 py-3 text-xs font-bold text-slate-900">{app.name}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">{app.type}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">{app.stage || "Declined / Rejected"}</td>
                  <td className="px-4 py-3 text-xs text-red-700">{app.notes || "Did not meet regulatory benchmarks"}</td>
                  <td className="px-4 py-3 pr-5">
                    <span className="text-[11px] font-bold text-red-800 bg-red-100 border border-red-200 px-2.5 py-1 rounded-full">
                      {app.status || "REJECTED"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="grid grid-cols-3 gap-4">
        <div className="col-span-2 bg-white border border-slate-200 rounded-xl shadow-sm p-5">
          <h3 className="text-sm font-bold text-slate-900 mb-1">Application Volume &amp; Approvals</h3>
          <p className="text-xs text-slate-500 mb-4">Real-time monthly trend from active applications</p>
          {displayTrends.length === 0 ? (
            <div className="h-[190px] flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
              No real-time application trend data available yet.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={190}>
              <AreaChart data={displayTrends}>
                <defs>
                  <linearGradient id="ag" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#059669" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#059669" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Area type="monotone" dataKey="apps" name="Applications" stroke="#059669" fill="url(#ag)" strokeWidth={2} />
                <Area type="monotone" dataKey="approved" name="Approved" stroke="#10B981" fill="none" strokeWidth={2} strokeDasharray="4 4" />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-5">
          <h3 className="text-sm font-bold text-slate-900 mb-1">Compliance Rate by Discipline</h3>
          <p className="text-xs text-slate-500 mb-4">Real-time percentage meeting UGC norms</p>
          {displayCompliance.length === 0 ? (
            <div className="h-[190px] flex items-center justify-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
              No real-time discipline compliance data available yet.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={190}>
              <BarChart data={displayCompliance} layout="vertical" margin={{ left: -10 }}>
                <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 10, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
                <YAxis dataKey="type" type="category" tick={{ fontSize: 11, fill: "#475569" }} axisLine={false} tickLine={false} width={80} />
                <Tooltip />
                <Bar dataKey="rate" radius={[0, 4, 4, 0]}>
                  {displayCompliance.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.rate >= 75 ? "#059669" : entry.rate >= 65 ? "#D97706" : "#DC2626"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>
    </div>
  );
}
