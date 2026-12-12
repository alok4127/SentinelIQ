package io.sentineliq.api.dto;

import java.time.Instant;
import java.util.List;

public class ErrorResponseDto {
    private String errorCode;
    private String message;
    private int status;
    private Instant timestamp;
    private List<String> details;
    private String path;

    public ErrorResponseDto() {
        this.timestamp = Instant.now();
    }

    public ErrorResponseDto(String errorCode, String message, int status, String path, List<String> details) {
        this.errorCode = errorCode;
        this.message = message;
        this.status = status;
        this.path = path;
        this.details = details;
        this.timestamp = Instant.now();
    }

    public String getErrorCode() { return errorCode; }
    public void setErrorCode(String errorCode) { this.errorCode = errorCode; }

    public String getMessage() { return message; }
    public void setMessage(String message) { this.message = message; }

    public int getStatus() { return status; }
    public void setStatus(int status) { this.status = status; }

    public Instant getTimestamp() { return timestamp; }
    public void setTimestamp(Instant timestamp) { this.timestamp = timestamp; }

    public List<String> getDetails() { return details; }
    public void setDetails(List<String> details) { this.details = details; }

    public String getPath() { return path; }
    public void setPath(String path) { this.path = path; }
}
