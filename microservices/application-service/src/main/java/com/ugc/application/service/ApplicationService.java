package com.ugc.application.service;

import com.ugc.application.dto.*;
import com.ugc.application.entity.ApplicationEntity;
import com.ugc.application.entity.DocumentSlotEntity;
import com.ugc.application.repository.ApplicationRepository;
import com.ugc.application.repository.DocumentSlotRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Random;

@Service
@RequiredArgsConstructor
public class ApplicationService {

    private final ApplicationRepository applicationRepository;
    private final DocumentSlotRepository documentSlotRepository;

    public List<ApplicationResponse> getAllApplications() {
        return applicationRepository.findAll().stream()
                .filter(app -> app.getStatus() == null || !"DELETED".equalsIgnoreCase(app.getStatus()))
                .map(this::mapToResponse)
                .toList();
    }

    public ApplicationResponse getApplicationById(String id) {
        ApplicationEntity app = applicationRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Application not found: " + id));
        return mapToResponse(app);
    }

    public ApplicationResponse createApplication(ApplicationCreateRequest request) {
        String prefix = request.getRegulatoryBody().toUpperCase().startsWith("AICTE") ? "AICTE" : "UGC";
        String year = request.getAcademicYear().split("–")[0].split("-")[0];
        String generatedId = (request.getId() != null && !request.getId().isBlank())
                ? request.getId().trim()
                : prefix + "-" + year + "-" + String.format("%05d", new Random().nextInt(90000) + 10000);

        ApplicationEntity entity = ApplicationEntity.builder()
                .id(generatedId)
                .name(request.getName())
                .type(request.getType())
                .regulatoryBody(prefix)
                .academicYear(request.getAcademicYear())
                .state(request.getState())
                .cycle(request.getAcademicYear())
                .email(request.getEmail())
                .status("DRAFT")
                .stage("Drafting Form")
                .risk("Pending")
                .nlpScore(0.0)
                .mlProb(0.0)
                .daysElapsed(0)
                .isTopPriority(false)
                .submittedAt(LocalDateTime.now())
                .createdAt(LocalDateTime.now())
                .build();

        ApplicationEntity saved = applicationRepository.save(entity);
        return mapToResponse(saved);
    }

    public ApplicationResponse autoSaveDraft(String id, String draftPayload) {
        ApplicationEntity app = applicationRepository.findById(id)
                .orElseGet(() -> ApplicationEntity.builder()
                        .id(id)
                        .name("Draft Application")
                        .type("General")
                        .regulatoryBody(id.toUpperCase().startsWith("AICTE") ? "AICTE" : "UGC")
                        .academicYear("2025–26")
                        .cycle("2025–26")
                        .state("Karnataka")
                        .status("DRAFT")
                        .stage("Drafting Form")
                        .risk("Pending")
                        .nlpScore(0.0)
                        .mlProb(0.0)
                        .daysElapsed(0)
                        .isTopPriority(false)
                        .createdAt(LocalDateTime.now())
                        .submittedAt(LocalDateTime.now())
                        .build());

        app.setDraftPayload(draftPayload);
        app.setStage("Form In Progress");
        ApplicationEntity saved = applicationRepository.save(app);
        return mapToResponse(saved);
    }

    public ApplicationResponse submitApplication(String id) {
        return submitApplication(id, null);
    }

    public ApplicationResponse submitApplication(String id, Map<String, Object> body) {
        ApplicationEntity app = applicationRepository.findById(id)
                .orElseGet(() -> ApplicationEntity.builder()
                        .id(id)
                        .name("Institutional Applicant")
                        .type("General")
                        .regulatoryBody(id.toUpperCase().startsWith("AICTE") ? "AICTE" : "UGC")
                        .academicYear("2025–26")
                        .cycle("2025–26")
                        .state("Karnataka")
                        .risk("Pending")
                        .nlpScore(0.0)
                        .mlProb(0.0)
                        .daysElapsed(0)
                        .isTopPriority(false)
                        .createdAt(LocalDateTime.now())
                        .build());

        if (body != null) {
            if (body.get("name") != null && !String.valueOf(body.get("name")).isBlank()) {
                app.setName(String.valueOf(body.get("name")));
            }
            if (body.get("type") != null && !String.valueOf(body.get("type")).isBlank()) {
                app.setType(String.valueOf(body.get("type")));
            }
            if (body.get("regulatoryBody") != null && !String.valueOf(body.get("regulatoryBody")).isBlank()) {
                app.setRegulatoryBody(String.valueOf(body.get("regulatoryBody")));
            }
            if (body.get("state") != null && !String.valueOf(body.get("state")).isBlank()) {
                app.setState(String.valueOf(body.get("state")));
            }
            if (body.get("cycle") != null && !String.valueOf(body.get("cycle")).isBlank()) {
                app.setCycle(String.valueOf(body.get("cycle")));
                app.setAcademicYear(String.valueOf(body.get("cycle")));
            }
            if (body.get("email") != null && !String.valueOf(body.get("email")).isBlank()) {
                app.setEmail(String.valueOf(body.get("email")));
            }
            if (body.get("draftPayload") != null) {
                app.setDraftPayload(String.valueOf(body.get("draftPayload")));
            }
        }

        app.setStatus("SUBMITTED");
        app.setStage("Document Verification");
        app.setSubmittedAt(LocalDateTime.now());
        ApplicationEntity saved = applicationRepository.save(app);
        return mapToResponse(saved);
    }

    public DocumentSlotEntity uploadDocument(String id, DocumentUploadRequest request) {
        String ft = request.getFileType() != null ? request.getFileType().toUpperCase() : "";
        if (!ft.equals("PDF") && !ft.equals("DOCX") && !ft.equals("TXT")) {
            throw new IllegalArgumentException("Only PDF, DOCX, and TXT files are accepted.");
        }
        if (request.getFileSize() != null && request.getFileSize() > 10 * 1024 * 1024) {
            throw new IllegalArgumentException("File too large. Maximum size is 10MB.");
        }

        DocumentSlotEntity slot = DocumentSlotEntity.builder()
                .applicationId(id)
                .slotName(request.getSlotName())
                .fileName(request.getFileName())
                .fileType(ft)
                .fileSize(request.getFileSize())
                .fileHash(request.getFileHash())
                .uploadedAt(LocalDateTime.now())
                .build();

        DocumentSlotEntity saved = documentSlotRepository.save(slot);

        // Only move status to DOCUMENTS_UPLOADED while still in draft/incomplete stage
        ApplicationEntity app = applicationRepository.findById(id).orElse(null);
        if (app != null) {
            String curStatus = app.getStatus() != null ? app.getStatus().toUpperCase() : "";
            if (curStatus.isEmpty() || curStatus.equals("DRAFT") || curStatus.equals("INCOMPLETE")) {
                app.setStatus("DOCUMENTS_UPLOADED");
                app.setStage("NLP Document Verification");
                applicationRepository.save(app);
            }
        }

        return saved;
    }

    public List<DocumentSlotEntity> getDocuments(String id) {
        return documentSlotRepository.findByApplicationId(id);
    }

    public ApplicationResponse updateStatus(String id, StatusUpdateRequest request) {
        ApplicationEntity app = applicationRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Application not found: " + id));

        app.setStatus(request.getStatus());
        if (request.getStage() != null && !request.getStage().isBlank()) {
            app.setStage(request.getStage());
        }
        if (request.getNotes() != null) {
            app.setNotes(request.getNotes());
        }
        if (request.getNlpScore() != null) {
            app.setNlpScore(request.getNlpScore());
        }
        if (request.getMlProb() != null) {
            app.setMlProb(request.getMlProb());
        }
        if (request.getRisk() != null && !request.getRisk().isBlank()) {
            app.setRisk(request.getRisk());
        }
        if (request.getIsTopPriority() != null) {
            app.setIsTopPriority(request.getIsTopPriority());
        }

        ApplicationEntity saved = applicationRepository.save(app);
        return mapToResponse(saved);
    }

    public void deleteApplication(String id) {
        if (!applicationRepository.existsById(id)) {
            throw new IllegalArgumentException("Application not found: " + id);
        }
        documentSlotRepository.deleteByApplicationId(id);
        applicationRepository.deleteById(id);
    }

    private ApplicationResponse mapToResponse(ApplicationEntity entity) {
        return ApplicationResponse.builder()
                .id(entity.getId())
                .name(entity.getName())
                .type(entity.getType())
                .regulatoryBody(entity.getRegulatoryBody())
                .academicYear(entity.getAcademicYear())
                .draftPayload(entity.getDraftPayload())
                .nlpScore(entity.getNlpScore())
                .risk(entity.getRisk())
                .mlProb(entity.getMlProb())
                .status(entity.getStatus())
                .state(entity.getState())
                .stage(entity.getStage())
                .daysElapsed(entity.getDaysElapsed())
                .cycle(entity.getCycle())
                .email(entity.getEmail())
                .notes(entity.getNotes())
                .isTopPriority(entity.getIsTopPriority())
                .submittedAt(entity.getSubmittedAt())
                .build();
    }
}
