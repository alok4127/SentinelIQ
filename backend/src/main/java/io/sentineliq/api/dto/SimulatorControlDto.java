package io.sentineliq.api.dto;

public class SimulatorControlDto {
    private String scenario; // NORMAL, GRADUAL_DEGRADATION, CASCADING_FAILURE
    private Integer eventsPerSecond;
    private Integer durationSeconds;

    public SimulatorControlDto() {}

    public SimulatorControlDto(String scenario, Integer eventsPerSecond, Integer durationSeconds) {
        this.scenario = scenario;
        this.eventsPerSecond = eventsPerSecond;
        this.durationSeconds = durationSeconds;
    }

    public String getScenario() { return scenario; }
    public void setScenario(String scenario) { this.scenario = scenario; }

    public Integer getEventsPerSecond() { return eventsPerSecond; }
    public void setEventsPerSecond(Integer eventsPerSecond) { this.eventsPerSecond = eventsPerSecond; }

    public Integer getDurationSeconds() { return durationSeconds; }
    public void setDurationSeconds(Integer durationSeconds) { this.durationSeconds = durationSeconds; }
}
