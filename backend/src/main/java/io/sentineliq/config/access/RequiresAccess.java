package io.sentineliq.config.access;

import java.lang.annotation.*;

@Retention(RetentionPolicy.RUNTIME)
@Target(ElementType.METHOD)
public @interface RequiresAccess {
    Capability value();
    enum Capability { READ, INGEST, INVESTIGATE, RESOLVE, OPERATE }
}
