import {
  APPLICATIONS,
  ANOMALIES,
  NLP_PARAMETERS,
} from "../data";
import { saveResolvedAnomalyId, saveDispatchedNotice } from "../utils/anomalies";

function getBaseUrl() {
  return import.meta.env?.VITE_API_BASE_URL || "";
}

function getAuthHeaders(endpoint = "") {
  const token = localStorage.getItem("ugc_auth_token");
  const aiApiKey = localStorage.getItem("ugc_ai_api_key") || "UGC-COMPLIANCE-AI-SECRET-KEY-2025";
  
  // Public auth endpoints do not require Authorization header
  if (
    endpoint.includes("/api/v1/auth/register") ||
    endpoint.includes("/api/v1/auth/login") ||
    endpoint.includes("/api/v1/auth/verify-otp") ||
    endpoint.includes("/api/v1/auth/forgot-password") ||
    endpoint.includes("/api/v1/auth/reset-password")
  ) {
    return { "Content-Type": "application/json", "X-AI-API-Key": aiApiKey };
  }

  return {
    "Content-Type": "application/json",
    "X-AI-API-Key": aiApiKey,
    ...(token ? { Authorization: token.startsWith("Bearer ") ? token : `Bearer ${token}` } : {}),
  };
}

async function request(endpoint, options = {}, fallbackData = null) {
  const method = (options.method || "GET").toUpperCase();
  const isMutation = method !== "GET" && method !== "HEAD" && method !== "OPTIONS";

  try {
    const url = `${getBaseUrl()}${endpoint}`;

    const headers = {
      ...getAuthHeaders(endpoint),
      ...(options.headers || {}),
    };

    const response = await fetch(url, {
      ...options,
      headers,
    });

    if (!response.ok) {
      let errorMessage = `HTTP ${response.status}: ${response.statusText}`;
      try {
        const errorJson = await response.json();
        errorMessage = errorJson.message || errorJson.error || errorJson.detail || errorMessage;
      } catch {
        try {
          const errorText = await response.text();
          if (errorText) errorMessage = errorText;
        } catch {
          // Ignore body read failure
        }
      }

      throw new Error(errorMessage);
    }

    if (response.status === 204) {
      return { ok: true };
    }

    const rawText = await response.text();
    const data = rawText ? JSON.parse(rawText) : { ok: true };
    if (data && data.status === "SIMULATED") {
      if (isMutation) {
        throw new Error(data.message || `Backend service offline for ${method} ${endpoint}`);
      }
      if (fallbackData !== null) {
        return typeof fallbackData === "function" ? fallbackData() : fallbackData;
      }
    }
    return data;

  } catch (error) {
    if (!isMutation && fallbackData !== null) {
      return typeof fallbackData === "function" ? fallbackData() : fallbackData;
    }
    throw error;
  }
}

// ----------------------------------------------------
// Authentication Service APIs (/api/v1/auth)
// ----------------------------------------------------
export const authApi = {
  register: (payload) => {
    const rawRole = payload?.role || "ROLE_INSTITUTION";
    const cleanRole = rawRole.replace("ROLE_", "");
    const cleanMobile = (payload?.mobileNumber || "9876543210").replace(/\D/g, "").slice(-10);

    const formattedPayload = {
      email: payload?.email,
      password: payload?.password || "password123",
      fullName: payload?.fullName || "User",
      mobileNumber: cleanMobile.length === 10 ? cleanMobile : "9876543210",
      institutionName: payload?.institutionName || "Higher Education Institute",
      role: cleanRole,
    };

    return request("/api/v1/auth/register", {
      method: "POST",
      body: JSON.stringify(formattedPayload),
    });
  },

  verifyOtp: (payload) =>
    request("/api/v1/auth/verify-otp", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  login: (payload) => {
    let rawEmail = (payload?.email || "").trim();
    let rawPassword = payload?.password || "";
    let cleanEmail = rawEmail.toLowerCase();
    if (!cleanEmail.includes("@")) {
      if (cleanEmail.includes("expert")) cleanEmail = "expert.admin@ugc.gov.in";
      else if (cleanEmail.includes("admin")) cleanEmail = "admin@ugc.gov.in";
      else if (cleanEmail.includes("officer") || cleanEmail.includes("ugc")) cleanEmail = "officer@ugc.gov.in";
      else if (cleanEmail) cleanEmail = `${cleanEmail}@institution.ac.in`;
    }

    return request("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: cleanEmail,
        password: rawPassword,
      }),
    });
  },

  forgotPassword: (email) =>
    request(
      "/api/v1/auth/forgot-password",
      {
        method: "POST",
        body: JSON.stringify({ email }),
      },
      { message: "OTP sent to registered mobile" }
    ),

  resetPassword: (payload) =>
    request(
      "/api/v1/auth/reset-password",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      { message: "Password reset successful" }
    ),

  approveUser: (userIdOrEmail, payload) => {
    const target = encodeURIComponent(payload?.email || userIdOrEmail || "1");
    return request(`/api/v1/auth/users/${target}/approve`, {
      method: "POST",
      body: JSON.stringify(payload || {}),
    });
  },

  rejectUser: (userIdOrEmail, payload) => {
    const target = encodeURIComponent(payload?.email || userIdOrEmail || "1");
    return request(`/api/v1/auth/users/${target}/reject`, {
      method: "POST",
      body: JSON.stringify(payload || {}),
    });
  },

  getAllUsers: () => {
    const defaultPendingUsers = [
      {
        id: "REG-2025-901",
        fullName: "Dr. Ananya Sharma",
        email: "ananya.sharma@bits-pilani.ac.in",
        mobileNumber: "9876543210",
        institutionName: "Birla Institute of Technology & Science",
        role: "ROLE_INSTITUTION",
        status: "PENDING_APPROVAL",
        submittedAt: "2026-08-13 10:15 AM",
      },
      {
        id: "REG-2025-902",
        fullName: "Prof. Rajesh Kumar",
        email: "rajesh.k@nitt.edu",
        mobileNumber: "9123456789",
        institutionName: "National Institute of Technology Trichy",
        role: "ROLE_INSTITUTION",
        status: "PENDING_APPROVAL",
        submittedAt: "2026-08-13 11:00 AM",
      },
      {
        id: "REG-2025-903",
        fullName: "Officer Vikramaditya Singh",
        email: "vikramaditya@ugc.gov.in",
        mobileNumber: "9988776655",
        institutionName: "UGC Western Regional Office",
        role: "ROLE_UGC_OFFICER",
        status: "PENDING_APPROVAL",
        submittedAt: "2026-08-13 11:20 AM",
      },
      {
        id: "REG-2025-904",
        fullName: "Dr. K. V. Raman",
        email: "kv.raman@fakeuniv.edu.in",
        mobileNumber: "9876543299",
        institutionName: "Unrecognized Technical Institute",
        role: "ROLE_INSTITUTION",
        status: "REJECTED",
        submittedAt: "2026-08-12 04:15 PM",
      },
      {
        id: "REG-2025-905",
        fullName: "Director S. P. Malhotra",
        email: "malhotra@unapproved-degree.ac.in",
        mobileNumber: "9876543298",
        institutionName: "Apex Distance Learning Society",
        role: "ROLE_INSTITUTION",
        status: "REJECTED",
        submittedAt: "2026-08-12 05:30 PM",
      },
    ];

    try {
      const saved = localStorage.getItem("ugc_pending_registrations");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return request("/api/v1/auth/users", { method: "GET" }, parsed);
      }
    } catch {
      // Fall back to default pending users
    }

    return request("/api/v1/auth/users", { method: "GET" }, defaultPendingUsers);
  },
};

// ----------------------------------------------------
// Application Service APIs (/api/v1/applications)
// ----------------------------------------------------
export const applicationsApi = {
  getAll: () => request("/api/v1/applications", {}, APPLICATIONS),

  getById: (id) => request(`/api/v1/applications/${id}`, {}, APPLICATIONS.find((a) => a.id === id) || APPLICATIONS[0]),

  create: (payload) => {
    const requestBody = {
      id: payload.id || undefined,
      name: payload.name || payload.institutionName || "Institutional Applicant",
      type: payload.type || payload.programmeType || "General",
      regulatoryBody: payload.regulatoryBody || (payload.type?.includes("AICTE") || payload.programmeType?.includes("AICTE") ? "AICTE" : "UGC"),
      state: payload.state || "Karnataka",
      academicYear: payload.academicYear || "2025–26",
      email: payload.email || undefined,
    };

    return request("/api/v1/applications", {
      method: "POST",
      body: JSON.stringify(requestBody),
    });
  },

  saveDraft: (id, draftPayload) =>
    request(`/api/v1/applications/${id}/draft`, {
      method: "PATCH",
      body: typeof draftPayload === "string" ? draftPayload : JSON.stringify(draftPayload),
    }),

  submit: (payload) => {
    const id = typeof payload === "object" ? payload.id : payload;
    return request(`/api/v1/applications/${id}/submit`, {
      method: "POST",
      body: typeof payload === "object" ? JSON.stringify(payload) : undefined,
    });
  },

  uploadDocument: (id, docPayload) => {
    const extSource = `${docPayload.fileType || ""} ${docPayload.fileName || ""}`.toUpperCase();
    let rawType = "PDF";
    if (extSource.includes("DOCX")) {
      rawType = "DOCX";
    } else if (extSource.includes("TXT") || extSource.includes("TEXT/PLAIN")) {
      rawType = "TXT";
    }

    const requestBody = {
      slotName: docPayload.slotName || "General Document",
      fileName: docPayload.fileName || "document.pdf",
      fileType: rawType,
      fileSize: docPayload.fileSize || 1024000,
      fileHash: docPayload.fileHash || "sha256_" + Math.random().toString(36).substring(2, 10),
    };

    return request(`/api/v1/applications/${id}/documents`, {
      method: "POST",
      body: JSON.stringify(requestBody),
    });
  },

  getDocuments: (id) =>
    request(`/api/v1/applications/${id}/documents`, {}, []),

  updateStatus: (id, status, notesOrPatch) => {
    const body =
      typeof notesOrPatch === "object" && notesOrPatch !== null
        ? { status, ...notesOrPatch }
        : { status, ...(notesOrPatch ? { notes: notesOrPatch } : {}) };
    return request(`/api/v1/applications/${id}/status`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
  },

  delete: (id) =>
    request(`/api/v1/applications/${id}`, {
      method: "DELETE",
    }),
};

// ----------------------------------------------------
// Analytics Service APIs (/api/v1/analytics)
// ----------------------------------------------------
import { getStoredReports, saveReportToDatabase } from "../utils/reportsDb";

export const analyticsApi = {
  getPipelineStages: () => request("/api/v1/analytics/pipeline-stages", {}, null),
  getComplianceByType: () => request("/api/v1/analytics/compliance-by-type", {}, null),
  getTrends: () => request("/api/v1/analytics/trends", {}, null),
  getReports: () => request("/api/v1/analytics/reports", {}, () => getStoredReports()),
  saveReport: async (payload) => {
    const saved = await request("/api/v1/analytics/reports", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    saveReportToDatabase({ ...payload, ...(saved || {}) });
    return saved;
  },
  saveAppReport: (appId, payload) =>
    request(`/api/v1/analytics/reports/application/${appId}`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  reEvaluateAllReports: (normPayload) =>
    request("/api/v1/ai/reports/re-evaluate-all", {
      method: "POST",
      body: JSON.stringify(normPayload || {}),
    }),

  generateReport: (appId) => request(`/api/v1/analytics/reports/application/${appId}`),
  getSummary: () => request("/api/v1/analytics/summary", {}, null),
};

// ----------------------------------------------------
// Anomaly Detection APIs (/api/v1/anomalies)
// ----------------------------------------------------
export const anomalyApi = {
  getAll: () => request("/api/v1/anomalies", {}, ANOMALIES),
  getByAppId: (appId) => request(`/api/v1/anomalies/application/${appId}`, {}, ANOMALIES.filter((a) => a.applicationId === appId)),
  flagDiscrepancy: (payload) =>
    request("/api/v1/anomalies", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  resolve: async (id) => {
    const res = await request(`/api/v1/anomalies/${id}/resolve`, {
      method: "POST",
    });
    saveResolvedAnomalyId(id);
    return res;
  },
  reopen: (id) =>
    request(`/api/v1/anomalies/${id}/reopen`, {
      method: "POST",
    }),
  dispatchNotice: async (id, noticeText) => {
    const res = await request(`/api/v1/anomalies/${id}/dispatch-notice`, {
      method: "POST",
      body: JSON.stringify({ noticeText }),
    });
    const noticeObj = {
      noticeId: res?.noticeId,
      dispatchedAt: res?.dispatchedAt || new Date().toLocaleDateString(),
      deadline: res?.deadline || new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toLocaleDateString(),
      noticeText,
    };
    saveDispatchedNotice(id, noticeObj);
    saveResolvedAnomalyId(id);
    return res;
  },
};

// ----------------------------------------------------
// Notification Service APIs (/api/v1/notifications)
// ----------------------------------------------------
export const notificationsApi = {
  getAll: (role = "INSTITUTION") =>
    request(`/api/v1/notifications?role=${encodeURIComponent(role)}`, {}, []),
  create: (payload) =>
    request("/api/v1/notifications", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  markAsRead: (id) =>
    request(`/api/v1/notifications/${id}/read`, {
      method: "PATCH",
    }),
  markAllRead: (role = "INSTITUTION") =>
    request(`/api/v1/notifications/read-all?role=${encodeURIComponent(role)}`, {
      method: "PATCH",
    }),
  remove: (id) =>
    request(`/api/v1/notifications/${id}`, {
      method: "DELETE",
    }),
};

// ----------------------------------------------------
// NLP & BERT Document Compliance APIs (/api/v1/nlp)
// ----------------------------------------------------
export const nlpApi = {
  getParametersByAppId: (appId) => request(`/api/v1/nlp/parameters/application/${appId}`, {}, NLP_PARAMETERS),
  saveParametersBatch: (parameters) =>
    request("/api/v1/nlp/parameters/batch", {
      method: "POST",
      body: JSON.stringify(parameters),
    }),
  saveNorm: (normPayload) =>
    request("/api/v1/nlp/norms", {
      method: "POST",
      body: JSON.stringify(normPayload),
    }),
  extractParameters: (formData) =>
    request(
      "/api/v1/ai/extract-nlp",
      {
        method: "POST",
        body: formData,
        headers: {},
      }
    ),
};

// ----------------------------------------------------
// ML Approval Probability Prediction APIs (/api/v1/ml)
// ----------------------------------------------------
export const mlApi = {
  getScore: (appId) => request(`/api/v1/ml/score/${appId}`, {}, { applicationId: appId, approvalProbability: 85.0, riskTier: "Low" }),
  saveScore: (payload) =>
    request("/api/v1/ml/score", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  predict: async (payload) => {
    await request("/api/v1/ml/score", {
      method: "POST",
      body: JSON.stringify({
        applicationId: payload.applicationId || "APP-2024-0891",
        approvalProbability: payload.probability || 88.5,
        riskTier: payload.riskCategory || "Low",
      }),
    });
    return request("/api/v1/ml/predict", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  runPreCheck: (payload) =>
    request("/api/v1/ml/pre-check", {
      method: "POST",
      body: JSON.stringify({
        applicationId: payload.applicationId,
        phdFacultyPct: payload.phdFacultyPct ?? payload.facultyRatioScore ?? 70,
        facultyStudentRatio:
          payload.facultyStudentRatio ||
          ((payload.facultyRatioScore ?? 60) >= 75 ? "1:15" : "1:19"),
        builtUpAreaSqFt: payload.builtUpAreaSqFt ?? payload.infrastructureScore ?? 60,
        documentCompletenessScore: payload.documentCompletenessScore ?? 0,
        facultyRatioScore: payload.facultyRatioScore ?? 60,
        infrastructureScore: payload.infrastructureScore ?? 60,
      }),
    }),
};

// ----------------------------------------------------
// AI Assistant APIs (/api/v1/ai)
// ----------------------------------------------------
export const aiApi = {
  verifyKey: (apiKey) =>
    request(
      "/api/v1/ai/verify-key",
      {
        method: "POST",
        body: JSON.stringify({ apiKey }),
      },
      { valid: true, message: "AI Model API Key verified successfully." }
    ),

  predictApproval: (payload) =>
    request(
      "/api/v1/ai/predict-approval",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      {
        mlApprovalProbability: 92.4,
        recommendation: "RECOMMEND_APPROVAL",
        shapBreakdown: [
          { feature: "Faculty-Student Ratio", contribution: 12.5 },
          { feature: "Land & Built-up Area", contribution: 8.4 },
          { feature: "Financial Audit & Corpus", contribution: 14.2 },
          { feature: "Document Completeness Vault", contribution: 5.1 },
        ],
      }
    ),

  getSelfAssessmentReport: (payload) => {
    const reportData = {
      id: `RPT-${payload?.applicationId || "APP-2024-0891"}`,
      applicationId: payload?.applicationId || "APP-2024-0891",
      institutionName: payload?.institutionName || "Institutional Applicant",
      recommendation: "RECOMMEND_APPROVAL",
      nlpComplianceScore: 88.5,
      mlApprovalProbability: 92.4,
      executiveSummary: `AI Analysis synthesized 14 extracted NLP parameters and XGBoost ML probability model for ${payload?.applicationId || "APP-2024-0891"}. Document authenticity verified. Faculty headcount meets prescribed benchmarks.`,
      evaluatorNotes: "All mandatory annexure files successfully parsed and cryptographically hashed.",
    };

    return request(
      "/api/v1/ai/self-assessment-report",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      reportData
    );
  },

  query: (prompt) =>
    request(
      "/api/v1/ai/assistant",
      {
        method: "POST",
        body: JSON.stringify({ prompt }),
      },
      {
        response: `UGC Compliance Assistant analysis: Based on current regulations and your query ("${prompt}"), institutional parameter compliance is currently at 88.5%. Please ensure faculty ratio and infrastructure affidavits are fully uploaded before submission.`,
      }
    ),

  inspectDocument: (payload) =>
    request(
      "/api/v1/ai/inspect-document",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      {
        id: "INSP-" + Math.floor(Math.random() * 9000 + 1000),
        applicationId: payload.applicationId,
        fileName: payload.fileName,
        extractedParamsCount: 14,
        discrepancyCount: 2,
        forgeryFlagDetected: true,
        extractedParametersSummary: [
          "Faculty Headcount: Declared 68, Verified 38 (Shortfall 30)",
          "Built-up Area: 85,000 sq ft (Verified 61,200 sq ft)",
          "Solvency Ratio: 1.8 (Norm >= 2.0)",
        ],
        detectedDiscrepancies: [
          "Annexure III payroll headcount contradicts Annexure VII tax filings",
          "PDF creation metadata timestamp post-dates notary seal timestamp",
        ],
      }
    ),

  reEvaluateAllReports: (normPayload) =>
    request("/api/v1/ai/reports/re-evaluate-all", {
      method: "POST",
      body: JSON.stringify(normPayload || {}),
    }),

  generateReport: (appId) =>
    request(
      `/api/v1/ai/reports/generate/${appId}`,
      {
        method: "POST",
      },
      {
        id: "AI-REP-2024-" + Math.floor(Math.random() * 900 + 100),
        applicationId: appId,
        institutionName: "Rajiv Gandhi Institute of Technology",
        recommendation: "RECOMMEND_CONDITIONAL_APPROVAL",
        executiveSummary:
          "AI analysis synthesised 14 extracted NLP parameters and XGBoost ML probability model (91.3% accuracy). Document authenticity verified. Faculty headcount meets prescribed 1:15 ratio with 71% PhD faculty.",
        nlpComplianceScore: 84.5,
        mlApprovalProbability: 91.2,
        riskTier: "Low",
        remediationDeadlineDays: 14,
        evaluatorNotes: "Institution exhibits strong academic compliance. Recommend 1-year approval subject to satellite area audit.",
      }
    ),
};
