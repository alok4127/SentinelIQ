package io.sentineliq.domain.model;

import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;
import java.util.Arrays;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

public final class ServiceNames {
    private ServiceNames() {}

    public static String identity(String name) { return name.trim().toLowerCase(Locale.ROOT); }

    public static Set<String> decode(String stored, ObjectMapper mapper) {
        if (stored == null || stored.isBlank()) return Set.of();
        List<String> names;
        if (stored.stripLeading().startsWith("[")) {
            try {
                names = mapper.readValue(stored, new TypeReference<List<String>>() {});
            } catch (tools.jackson.core.JacksonException invalid) {
                return Set.of();
            }
        } else {
            names = Arrays.asList(stored.split(","));
        }
        Set<String> result = new LinkedHashSet<>();
        for (String name : names) if (name != null && !name.isBlank()) result.add(name.trim());
        return result;
    }
}
