package io.sentineliq.config;

import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.*;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
@org.springframework.core.annotation.Order(org.springframework.core.Ordered.HIGHEST_PRECEDENCE + 10)
public class IngestionBodyLimitFilter extends OncePerRequestFilter {
    static final int MAX_BYTES = 2 * 1024 * 1024;
    public static boolean ingestion(HttpServletRequest request) {
        return "POST".equals(request.getMethod()) && ("/api/ingest/events".equals(request.getServletPath())
                || (request.getContextPath() + "/api/ingest/events").equals(request.getRequestURI()));
    }
    @Override protected boolean shouldNotFilter(HttpServletRequest request) { return !ingestion(request); }
    @Override protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
            FilterChain chain) throws IOException, ServletException {
        byte[] body = request.getContentLengthLong() > MAX_BYTES ? null : request.getInputStream().readNBytes(MAX_BYTES + 1);
        if (body == null || body.length > MAX_BYTES) {
            response.setStatus(413);
            response.setContentType("application/json");
            response.getWriter().write("{\"code\":\"PAYLOAD_TOO_LARGE\",\"message\":\"Maximum ingestion body is 2 MiB\"}");
            return;
        }
        chain.doFilter(new HttpServletRequestWrapper(request) {
            @Override public ServletInputStream getInputStream() {
                var bytes = new ByteArrayInputStream(body);
                return new ServletInputStream() {
                    public int read() { return bytes.read(); }
                    public int read(byte[] b, int off, int len) { return bytes.read(b, off, len); }
                    public boolean isReady() { return true; }
                    public boolean isFinished() { return bytes.available() == 0; }
                    public void setReadListener(ReadListener listener) { throw new UnsupportedOperationException(); }
                };
            }
        }, response);
    }
}
