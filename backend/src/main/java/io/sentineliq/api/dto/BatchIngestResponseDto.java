package io.sentineliq.api.dto;

import java.util.List;

public class BatchIngestResponseDto {
    private int accepted;
    private int rejected;
    private int duplicates;
    private List<String> eventIds;
    private String status;

    public BatchIngestResponseDto() {}

    public BatchIngestResponseDto(int accepted, int rejected, int duplicates, List<String> eventIds, String status) {
        this.accepted = accepted;
        this.rejected = rejected;
        this.duplicates = duplicates;
        this.eventIds = eventIds;
        this.status = status;
    }

    public int getAccepted() { return accepted; }
    public void setAccepted(int accepted) { this.accepted = accepted; }

    public int getRejected() { return rejected; }
    public void setRejected(int rejected) { this.rejected = rejected; }

    public int getDuplicates() { return duplicates; }
    public void setDuplicates(int duplicates) { this.duplicates = duplicates; }

    public List<String> getEventIds() { return eventIds; }
    public void setEventIds(List<String> eventIds) { this.eventIds = eventIds; }

    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
}
