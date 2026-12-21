package io.sentineliq.config;

import ch.qos.logback.classic.pattern.ClassicConverter;
import ch.qos.logback.classic.spi.ILoggingEvent;
import java.util.regex.Pattern;

/** Render only sanitized messages and the exception type, never request bodies or exception details. */
public final class LogRedaction extends ClassicConverter {
    private static final Pattern HEADERS = Pattern.compile(
            "(?im)\\b(authorization|proxy-authorization|cookie|set-cookie)\\s*[:=]\\s*[^\\r\\n]*");
    private static final Pattern USERINFO = Pattern.compile("(?i)([a-z][a-z0-9+.-]*://)[^\\s/@]+@");
    private static final Pattern FIELDS = Pattern.compile(
            "(?i)([\\w.-]*(?:password|passwd|passphrase|secret|token|api[_-]?key|access[_-]?key|session[_-]?id|credential)s?[\"']?\\s*[:=]\\s*)" +
            "(?:\"(?:\\\\.|[^\"\\\\])*+(\"|$)|'(?:\\\\.|[^'\\\\])*+('|$)|[^\\s,;&}]+)");
    public static String redact(String raw) {
        if (raw == null) return "";
        String masked = HEADERS.matcher(raw).replaceAll("$1: [REDACTED]");
        masked = USERINFO.matcher(masked).replaceAll("$1[REDACTED]@");
        masked = FIELDS.matcher(masked).replaceAll("$1[REDACTED]");
        return masked.replaceAll("[\\p{Cc}\\p{Zl}\\p{Zp}]", " ");
    }
    @Override public String convert(ILoggingEvent event) {
        String error = event.getThrowableProxy() == null ? "" : " exception=" + event.getThrowableProxy().getClassName();
        return redact(event.getFormattedMessage() + error);
    }
}
