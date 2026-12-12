package io.sentineliq.domain.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "services")
public class ServiceEntity {

    @Id
    @Column(name = "id", length = 64)
    private String id;

    @Column(name = "name", length = 128, nullable = false, unique = true)
    private String name;

    @Column(name = "environment", length = 64, nullable = false)
    private String environment;

    @Column(name = "tier", length = 32, nullable = false)
    private String tier;

    @Column(name = "description", length = 255)
    private String description;

    @Column(name = "dependencies", columnDefinition = "TEXT")
    private String dependencies; // JSON array of dependency service IDs

    @Enumerated(EnumType.STRING)
    @Column(name = "health_status", length = 32, nullable = false)
    private HealthStatus healthStatus = HealthStatus.HEALTHY;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    public ServiceEntity() {}

    public ServiceEntity(String id, String name, String environment, String tier, String description, String dependencies) {
        this.id = id;
        this.name = name;
        this.environment = environment;
        this.tier = tier;
        this.description = description;
        this.dependencies = dependencies;
        this.healthStatus = HealthStatus.HEALTHY;
        this.updatedAt = Instant.now();
    }

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }

    public String getName() { return name; }
    public void setName(String name) { this.name = name; }

    public String getEnvironment() { return environment; }
    public void setEnvironment(String environment) { this.environment = environment; }

    public String getTier() { return tier; }
    public void setTier(String tier) { this.tier = tier; }

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }

    public String getDependencies() { return dependencies; }
    public void setDependencies(String dependencies) { this.dependencies = dependencies; }

    public HealthStatus getHealthStatus() { return healthStatus; }
    public void setHealthStatus(HealthStatus healthStatus) {
        this.healthStatus = healthStatus;
        this.updatedAt = Instant.now();
    }

    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
