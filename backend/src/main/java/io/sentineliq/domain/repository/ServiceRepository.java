package io.sentineliq.domain.repository;

import io.sentineliq.domain.model.ServiceEntity;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.stereotype.Repository;

@Repository
public interface ServiceRepository extends JpaRepository<ServiceEntity, String> {
    Optional<ServiceEntity> findByName(String name);
    @Query("""
            select s from ServiceEntity s where lower(trim(s.name)) = :service
            or locate(:service, lower(s.dependencies)) > 0
            """)
    List<ServiceEntity> findNeighborsOf(String service);

    @Query("select s from ServiceEntity s where lower(trim(s.name)) in :names")
    List<ServiceEntity> configuredServices(Set<String> names);
    boolean existsByName(String name);

    @Modifying
    @Query(value = """
            insert into services(id,name,environment,tier,description,dependencies)
            values (:id,:name,:environment,'Tier 2',concat('Auto-discovered service ',:name),'[]')
            on conflict do nothing
            """, nativeQuery = true)
    int registerDiscovered(String id, String name, String environment);
}
