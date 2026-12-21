package io.sentineliq.config.access;

import java.io.IOException;
import java.nio.file.Path;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.*;
import org.springframework.core.Ordered;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.*;
import org.springframework.web.servlet.resource.ResourceHttpRequestHandler;
import org.springframework.web.servlet.mvc.ParameterizableViewController;
import io.sentineliq.config.access.RequiresAccess.Capability;

@Configuration
@Profile("prod")
public class ProductionAccessConfig implements WebMvcConfigurer {
    @Bean("certificateGrants")
    org.springframework.boot.health.contributor.HealthIndicator certificateGrants(
            FilterRegistrationBean<CertificateAccess> registration) {
        return () -> registration.getFilter().ready()
                ? org.springframework.boot.health.contributor.Health.up().build()
                : org.springframework.boot.health.contributor.Health.down().build();
    }
    @Bean
    FilterRegistrationBean<CertificateAccess> productionCertificateAccess(
            @Value("${sentineliq.security.grants-file}") Path file,
            @Value("${sentineliq.security.origin}") String origin) throws IOException {
        var registration = new FilterRegistrationBean<>(new CertificateAccess(file, origin));
        registration.setOrder(Ordered.HIGHEST_PRECEDENCE + 5);
        registration.setAsyncSupported(true);
        registration.setDispatcherTypes(jakarta.servlet.DispatcherType.REQUEST, jakarta.servlet.DispatcherType.ASYNC,
                jakarta.servlet.DispatcherType.FORWARD);
        return registration;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) { registry.addInterceptor(new CheckCapability()); }

    static final class CheckCapability implements HandlerInterceptor {
        @Override
        public boolean preHandle(HttpServletRequest req, HttpServletResponse res, Object handler) throws IOException {
            if (CertificateAccess.localReadiness(req)) return true;
            Capability required = null;
            if (handler instanceof HandlerMethod method) {
                RequiresAccess access = method.getMethodAnnotation(RequiresAccess.class);
                if (access != null) required = access.value();
            } else if (handler instanceof ResourceHttpRequestHandler || handler instanceof ParameterizableViewController) {
                required = Capability.READ;
            }
            if (required != null && req.getUserPrincipal() instanceof CertificateAccess.Grant identity
                    && identity.permissions().contains(required)) return true;
            CertificateAccess.reject(res, 403);
            return false;
        }
    }
}
