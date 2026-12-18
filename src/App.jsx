import { useState, useEffect } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { useAuth } from "./context/useAuth";
import { applicationsApi } from "./services/api";
import {
  belongsToUser,
  getDeletedAppIds,
  getUserApplications,
  saveUserApplications,
} from "./utils/institutionStore";
import HomePage from "./components/home/HomePage";
import InstitutionApp from "./components/institution/InstitutionApp";
import UGCApp from "./components/ugc/UGCApp";

function filterActiveApps(appList) {
  if (!Array.isArray(appList)) return [];
  let declinedIds = [];
  try {
    const savedDeclined = localStorage.getItem("ugc_declined_app_ids");
    if (savedDeclined) declinedIds = JSON.parse(savedDeclined);
  } catch {
    declinedIds = [];
  }
  const deletedIds = new Set(getDeletedAppIds());

  return appList.filter((app) => {
    if (!app || !app.id) return false;
    if (declinedIds.includes(app.id) || deletedIds.has(app.id)) return false;
    const status = (app.status || "").toLowerCase();
    if (status.includes("rejected") || status.includes("declined") || status.includes("deleted")) return false;
    return true;
  });
}

function MainAppContent() {
  const { user } = useAuth();

  const [applications, setApplications] = useState(() => {
    const saved = localStorage.getItem("ugc_all_apps");
    const parsed = saved ? JSON.parse(saved) : [];
    return filterActiveApps(parsed);
  });

  const [myApplications, setMyApplications] = useState(() => {
    if (!user) return [];
    return getUserApplications(user);
  });

  // Sync state to localStorage & listen for declination events
  useEffect(() => {
    const active = filterActiveApps(applications);
    localStorage.setItem("ugc_all_apps", JSON.stringify(active));
  }, [applications]);

  useEffect(() => {
    if (user && user.email) {
      saveUserApplications(user, myApplications);
    }
  }, [myApplications, user]);

  useEffect(() => {
    const handleDeclinedSync = () => {
      setApplications((prev) => filterActiveApps(prev));
      setMyApplications((prev) => filterActiveApps(prev));
    };

    window.addEventListener("storage", handleDeclinedSync);
    window.addEventListener("ugc_application_promoted", handleDeclinedSync);
    window.addEventListener("ugc_application_deleted", handleDeclinedSync);
    return () => {
      window.removeEventListener("storage", handleDeclinedSync);
      window.removeEventListener("ugc_application_promoted", handleDeclinedSync);
      window.removeEventListener("ugc_application_deleted", handleDeclinedSync);
    };
  }, []);

  // Fetch live applications from backend microservice
  useEffect(() => {
    applicationsApi
      .getAll()
      .then((data) => {
        if (data && Array.isArray(data) && data.length > 0) {
          const normalized = data.map((item) => ({
            id: item.id || item.applicationId || "APP-2025-001",
            name: item.institutionName || item.name || "Institutional Applicant",
            institutionName: item.institutionName || item.name || "Institutional Applicant",
            type: item.programmeType || item.type || "Engineering",
            regulatoryBody: item.regulatoryBody,
            academicYear: item.academicYear,
            draftPayload: item.draftPayload,
            nlpScore: item.nlpScore ?? 0,
            risk: item.riskTier || item.risk || "Pending",
            mlProb: item.approvalProbability || item.mlProb || 0,
            status: item.status || "New",
            state: item.state || "Karnataka",
            stage: item.stage,
            daysElapsed: item.daysElapsed ?? 0,
            cycle: item.cycle || item.academicYear || "2025–26",
            submitted: item.submittedAt ? String(item.submittedAt).slice(0, 10) : item.submitted,
            email: item.email,
          }));
          const activeNormalized = filterActiveApps(normalized);
          setApplications(activeNormalized);
          if (user) {
            const userApps = activeNormalized.filter((a) => belongsToUser(a, user));
            if (userApps.length > 0) {
              setMyApplications((prev) => {
                const map = new Map(prev.map((p) => [p.id, p]));
                userApps.forEach((ua) => map.set(ua.id, { ...map.get(ua.id), ...ua }));
                return filterActiveApps(Array.from(map.values()));
              });
            }
          }
        }
      })
      .catch(() => {
        // Fallback silently if backend is offline
      });
  }, [user]);

  const handleSubmitApplication = (app, myApp) => {
    const ownerEmail = user?.email || app?.email || "";
    const newAppEntry = { ...app, email: ownerEmail, nlpScore: 0, risk: "Pending", mlProb: 0, status: "New" };
    const newMyAppEntry = { ...myApp, email: ownerEmail, status: "New", nlpScore: 0, stage: "Document Verification", daysElapsed: 0 };

    setApplications((prev) => filterActiveApps([newAppEntry, ...prev.filter((a) => a.id !== newAppEntry.id)]));
    setMyApplications((prev) => [newMyAppEntry, ...prev.filter((a) => a.id !== newMyAppEntry.id)]);
  };

  return (
    <Routes>
      <Route path="/" element={<HomePage />} />

      <Route path="/institution" element={<Navigate to="/institution/dashboard" replace />} />
      <Route
        path="/institution/:view"
        element={
          <InstitutionApp
            myApplications={myApplications}
            onSubmitApplication={handleSubmitApplication}
          />
        }
      />

      <Route path="/ugc" element={<Navigate to="/ugc/dashboard" replace />} />
      <Route path="/ugc/:view/:sub?" element={<UGCApp applications={applications} />} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function AppRoutes() {
  const { user } = useAuth();
  return <MainAppContent key={user?.email || "guest"} />;
}

export default function App() {
  return (
    <AuthProvider>
      <AppRoutes />
    </AuthProvider>
  );
}
