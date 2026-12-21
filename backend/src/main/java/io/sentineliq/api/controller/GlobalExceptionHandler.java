package io.sentineliq.api.controller;

import io.sentineliq.api.dto.ErrorResponseDto;
import jakarta.servlet.DispatcherType;
import jakarta.servlet.RequestDispatcher;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.http.MediaType;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.util.DisconnectedClientHelper;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<ErrorResponseDto> handleResponseStatusException(ResponseStatusException ex, HttpServletRequest request) {
        log.warn("API rejection status={} requestId={}", ex.getStatusCode(), request.getAttribute("requestId"));
        ErrorResponseDto error = new ErrorResponseDto(
                "API_ERROR",
                ex.getReason() != null ? ex.getReason() : ex.getMessage(),
                ex.getStatusCode().value(),
                request.getRequestURI(),
                List.of()
        );
        return new ResponseEntity<>(error, ex.getStatusCode());
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ErrorResponseDto> handleValidationException(MethodArgumentNotValidException ex, HttpServletRequest request) {
        List<String> details = new ArrayList<>();
        for (FieldError fieldError : ex.getBindingResult().getFieldErrors()) {
            details.add(fieldError.getField() + ": " + fieldError.getDefaultMessage());
        }

        ErrorResponseDto error = new ErrorResponseDto(
                "VALIDATION_FAILED",
                "Request payload failed validation requirements",
                HttpStatus.BAD_REQUEST.value(),
                request.getRequestURI(),
                details
        );
        return new ResponseEntity<>(error, HttpStatus.BAD_REQUEST);
    }

    @ExceptionHandler({org.springframework.http.converter.HttpMessageNotReadableException.class,
            org.springframework.web.method.annotation.MethodArgumentTypeMismatchException.class})
    public ResponseEntity<ErrorResponseDto> invalidInput(Exception ex, HttpServletRequest request) {
        return ResponseEntity.badRequest().body(new ErrorResponseDto("INVALID_REQUEST",
                "Invalid request body or parameter", 400, request.getRequestURI(), List.of()));
    }

    @ExceptionHandler({org.springframework.dao.DataAccessResourceFailureException.class,
            org.springframework.dao.TransientDataAccessException.class,
            org.springframework.transaction.CannotCreateTransactionException.class})
    public ResponseEntity<ErrorResponseDto> unavailable(Exception ex, HttpServletRequest request) {
        log.error("ALERT storage unavailable requestId={}", request.getAttribute("requestId"));
        return ResponseEntity.status(503).header("Retry-After", "5").body(new ErrorResponseDto(
                "STORAGE_UNAVAILABLE", "Storage is unavailable. Retry with the same event IDs.",
                503, request.getRequestURI(), List.of()));
    }

    @ExceptionHandler(IOException.class)
    public ResponseEntity<ErrorResponseDto> handleIoException(IOException ex, HttpServletRequest request,
                                                              HttpServletResponse response) {
        // An established stream cannot switch to a JSON error body after a transport failure.
        String type = response.getContentType();
        if (response.isCommitted() && type != null
                && MediaType.TEXT_EVENT_STREAM_VALUE.equalsIgnoreCase(type.split(";", 2)[0].trim())) {
            // A Windows socket abort can arrive as a plain IOException. Match the container's
            // async failure by identity rather than relying on a localised exception message.
            boolean disconnected = request.getDispatcherType() == DispatcherType.ASYNC
                    && (DisconnectedClientHelper.isClientDisconnectedException(ex)
                    || request.getAttribute(RequestDispatcher.ERROR_EXCEPTION) == ex);
            if (disconnected) {
                log.debug("SSE transport closed requestId={}", request.getAttribute("requestId"));
            } else {
                log.error("SSE write failure requestId={} exception={}",
                        request.getAttribute("requestId"), ex.getClass().getName());
            }
            return null;
        }
        return handleGenericException(ex, request);
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ErrorResponseDto> handleGenericException(Exception ex, HttpServletRequest request) {
        if (ex instanceof org.springframework.web.ErrorResponse error) {
            return ResponseEntity.status(error.getStatusCode()).headers(error.getHeaders()).body(new ErrorResponseDto(
                    "REQUEST_ERROR", "Request could not be processed", error.getStatusCode().value(),
                    request.getRequestURI(), List.of()));
        }
        log.error("API failure requestId={} exception={}", request.getAttribute("requestId"), ex.getClass().getName());
        ErrorResponseDto error = new ErrorResponseDto(
                "INTERNAL_SERVER_ERROR",
                "An unexpected internal error occurred. Please refer to system health and audit logs.",
                HttpStatus.INTERNAL_SERVER_ERROR.value(),
                request.getRequestURI(),
                List.of()
        );
        return new ResponseEntity<>(error, HttpStatus.INTERNAL_SERVER_ERROR);
    }
}
