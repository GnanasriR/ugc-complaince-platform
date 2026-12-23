package com.ugc.analytics.service;

import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.springframework.stereotype.Service;

import com.ugc.analytics.entity.Analytics;
import com.ugc.analytics.entity.Report;
import com.ugc.analytics.repository.AnalyticsRepository;
import com.ugc.analytics.repository.ReportRepository;

@Service
public class AnalyticsService {

    private final AnalyticsRepository analyticsRepository;
    private final ReportRepository reportRepository;

    public AnalyticsService(AnalyticsRepository analyticsRepository, ReportRepository reportRepository) {
        this.analyticsRepository = analyticsRepository;
        this.reportRepository = reportRepository;
    }

    // =========================
    // Pipeline Stages
    // =========================
    public List<Map<String, Object>> getPipelineStages() {
        try {
            List<Analytics> analytics = analyticsRepository.findByType("pipeline");
            if (analytics != null && !analytics.isEmpty()) {
                return analytics.stream()
                        .map(data -> {
                            Map<String, Object> result = new HashMap<>();
                            result.put("stage", data.getName());
                            result.put("count", data.getCount());
                            result.put("pct", data.getPercentage());
                            result.put("color", getStageColor(data.getName()));
                            return result;
                        })
                        .toList();
            }
        } catch (Exception e) {
            // Fallback
        }

        return List.of();
    }

    private String getStageColor(String stage) {
        return switch (stage) {
            case "Submission" -> "#0D9488";
            case "Doc Verification" -> "#10B981";
            case "Expert Review" -> "#0F766E";
            case "Committee" -> "#D97706";
            case "Final Decision" -> "#059669";
            default -> "#6B7280";
        };
    }

    public List<Map<String, Object>> getComplianceByType() {
        try {
            List<Analytics> analytics = analyticsRepository.findByType("compliance");
            if (analytics != null && !analytics.isEmpty()) {
                return analytics.stream()
                        .map(data -> {
                            Map<String, Object> result = new HashMap<>();
                            result.put("type", data.getName());
                            result.put("rate", data.getPercentage());
                            return result;
                        })
                        .toList();
            }
        } catch (Exception e) {
            // Fallback
        }

        return List.of();
    }

    public List<Map<String, Object>> getTrendData() {
        try {
            List<Analytics> analytics = analyticsRepository.findByType("trend");
            if (analytics != null && !analytics.isEmpty()) {
                return analytics.stream()
                        .map(data -> {
                            Map<String, Object> result = new HashMap<>();
                            result.put("month", data.getName());
                            result.put("apps", data.getCount());
                            result.put("approved", data.getPercentage());
                            return result;
                        })
                        .toList();
            }
        } catch (Exception e) {
            // Fallback
        }

        return List.of();
    }

    public List<Map<String, Object>> getEvaluatorConsistencyMetrics() {
        try {
            List<Analytics> analytics = analyticsRepository.findByType("evaluator");
            if (analytics != null && !analytics.isEmpty()) {
                return analytics.stream()
                        .map(data -> {
                            Map<String, Object> result = new HashMap<>();
                            result.put("evaluatorPair", data.getName());
                            result.put("category", data.getCategory());
                            result.put("cohensKappa", data.getPercentage());
                            result.put("status", data.getPercentage() != null && data.getPercentage() >= 0.80 ? "CALIBRATED" : "CALIBRATION_REQUIRED");
                            return result;
                        })
                        .toList();
            }
        } catch (Exception e) {
            // Fallback
        }

        return List.of();
    }

    // =========================================================================
    // DYNAMIC REPORT EVALUATION FROM OTHER SERVICES (NO SEED DUMMY INITIALIZATION)
    // Evaluates real-time compliance metrics from Application, NLP, ML & Anomaly services
    // =========================================================================
    public Report evaluateReportForApplication(String applicationId, Map<String, Object> evalContext) {
        Report report = reportRepository.findByApplicationId(applicationId)
                .orElse(new Report());

        if (report.getId() == null) {
            report.setApplicationId(applicationId);
            report.setReportId("RPT-" + applicationId + "-2025");
        }

        report.setGeneratedAt(new Date());
        
        String customTitle = evalContext != null && evalContext.containsKey("title")
                ? String.valueOf(evalContext.get("title"))
                : null;
        if (customTitle != null && !customTitle.isBlank()) {
            report.setTitle(customTitle);
        } else {
            String instName = evalContext != null && evalContext.containsKey("institutionName")
                    ? String.valueOf(evalContext.get("institutionName"))
                    : "Institutional Applicant (" + applicationId + ")";
            report.setTitle("Standardised UGC/AICTE Evaluation Report — " + instName);
        }

        Double nlpScore = 0.0;
        Double mlProb = 0.0;

        if (evalContext != null) {
            if (evalContext.containsKey("nlpScore")) {
                nlpScore = Double.valueOf(evalContext.get("nlpScore").toString());
            }
            if (evalContext.containsKey("mlProb")) {
                mlProb = Double.valueOf(evalContext.get("mlProb").toString());
            }
        }

        report.setNlpComplianceScore(nlpScore);
        report.setMlApprovalProbability(mlProb);

        String riskTier = evalContext != null && evalContext.containsKey("riskTier") && evalContext.get("riskTier") != null
                ? String.valueOf(evalContext.get("riskTier"))
                : (nlpScore < 60 || mlProb < 50 ? "High" : (nlpScore < 80 || mlProb < 75 ? "Medium" : "Low"));
        report.setRiskTier(riskTier);
        report.setStatus("FINALIZED");
        report.setDownloadUrl("/api/v1/analytics/reports/" + applicationId + "/download");

        return reportRepository.save(report);
    }

    public Map<String, Object> generatePdfReport(String applicationId) {
        Report report = reportRepository.findByApplicationId(applicationId)
                .orElseGet(() -> evaluateReportForApplication(applicationId, null));

        Map<String, Object> result = new HashMap<>();
        result.put("reportId", report.getReportId());
        result.put("applicationId", report.getApplicationId());
        result.put("generatedAt", report.getGeneratedAt());
        result.put("title", report.getTitle());
        result.put("nlpComplianceScore", report.getNlpComplianceScore());
        result.put("mlApprovalProbability", report.getMlApprovalProbability());
        result.put("riskTier", report.getRiskTier());
        result.put("status", report.getStatus());
        result.put("downloadUrl", report.getDownloadUrl());

        return result;
    }

    public List<Report> getAllReports() {
        return reportRepository.findAll();
    }

    public Report saveReport(Report report) {
        if (report.getGeneratedAt() == null) {
            report.setGeneratedAt(new Date().toString());
        }
        if (report.getReportId() == null || report.getReportId().isEmpty()) {
            report.setReportId("REP-2025-" + (int)(1000 + Math.random() * 9000));
        }
        if (report.getStatus() == null || report.getStatus().isEmpty()) {
            report.setStatus("FINALIZED");
        }
        return reportRepository.save(report);
    }

    public Report saveOrUpdateAppReport(String applicationId, Report newReportData) {
        Map<String, Object> evalContext = new HashMap<>();
        if (newReportData != null) {
            if (newReportData.getTitle() != null) evalContext.put("title", newReportData.getTitle());
            if (newReportData.getNlpComplianceScore() != null) evalContext.put("nlpScore", newReportData.getNlpComplianceScore());
            if (newReportData.getMlApprovalProbability() != null) evalContext.put("mlProb", newReportData.getMlApprovalProbability());
            if (newReportData.getRiskTier() != null) evalContext.put("riskTier", newReportData.getRiskTier());
        }
        return evaluateReportForApplication(applicationId, evalContext);
    }
}