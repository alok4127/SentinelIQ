package io.sentineliq.config;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class LogRedactionTest {
    @Test void masksCredentialsAndControlCharacters() {
        String result = LogRedaction.redact("Authorization: Bearer alpha\nCookie: sid=bravo\r\n" +
                "postgres://user:charlie@db/example api_key=delta sessionId=echo \"password\":\"fox trot\"\u2028safe");
        for (String value : new String[]{"alpha","bravo","charlie","delta","echo","fox","trot","\r","\n","\u2028"})
            assertFalse(result.contains(value),value);
        assertTrue(result.contains("safe"));
    }
    @Test void handlesEscapedAndTruncatedValues() {
        assertEquals("password=[REDACTED] status=200",LogRedaction.redact("password=\"hidden\\\" suffix\" status=200"));
        assertEquals("access_key=[REDACTED]",LogRedaction.redact("access_key='unfinished secret"));
    }
}
