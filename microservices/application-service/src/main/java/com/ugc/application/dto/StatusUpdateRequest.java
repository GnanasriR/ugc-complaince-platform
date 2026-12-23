package com.ugc.application.dto;

import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class StatusUpdateRequest {
    @NotBlank(message = "Status is required")
    private String status;
    private String stage;
    private String notes;
    private Double nlpScore;
    private Double mlProb;
    private String risk;
    private Boolean isTopPriority;
}
