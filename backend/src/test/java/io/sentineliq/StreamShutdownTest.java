package io.sentineliq;

import io.sentineliq.infrastructure.sse.SseBroadcasterService;
import io.sentineliq.api.controller.GlobalExceptionHandler;
import jakarta.servlet.AsyncEvent;
import jakarta.servlet.DispatcherType;
import jakarta.servlet.RequestDispatcher;
import io.sentineliq.api.controller.StreamController;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockAsyncContext;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;
import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.slf4j.LoggerFactory;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.io.IOException;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertEquals;

class StreamShutdownTest {
    @Test
    void onlyCommittedEventStreamsSkipTheJsonErrorBody() {
        var handler = new GlobalExceptionHandler();
        var request = new MockHttpServletRequest("GET", "/api/stream");
        var response = new MockHttpServletResponse();
        var failure = new IOException("stream disconnected");
        request.setDispatcherType(DispatcherType.ASYNC);
        request.setAttribute(RequestDispatcher.ERROR_EXCEPTION, failure);
        response.setContentType("text/event-stream;charset=UTF-8");
        assertEquals(500, handler.handleIoException(failure, request, response).getStatusCode().value());
        response.setCommitted(true);
        assertNull(handler.handleIoException(failure, request, response));

        var json = new MockHttpServletResponse();
        json.setContentType("application/json");
        json.setCommitted(true);
        assertEquals(500, handler.handleIoException(failure, request, json).getStatusCode().value());
    }

    @Test
    void asyncDisconnectReleasesOnlyTheClosedSubscriberAndLeavesItsBodyIntact() throws Exception {
        var stream = new SseBroadcasterService();
        var mvc = MockMvcBuilders.standaloneSetup(new StreamController(stream))
                .setControllerAdvice(new GlobalExceptionHandler()).build();
        stream.registerClient(null);
        var result = mvc.perform(get("/api/stream")).andExpect(request().asyncStarted()).andReturn();
        assertEquals(2, stream.getActiveClientCount());
        var response = result.getResponse();
        String greeting = response.getContentAsString();
        assertTrue(greeting.contains("event:CONNECTED"));
        assertTrue(response.isCommitted());

        var context = (MockAsyncContext) result.getRequest().getAsyncContext();
        var reset = new IOException("Connection reset by peer");
        result.getRequest().setAttribute(RequestDispatcher.ERROR_EXCEPTION, reset);
        for (var listener : context.getListeners()) {
            listener.onError(new AsyncEvent(context, result.getRequest(), response, reset));
        }
        mvc.perform(asyncDispatch(result)).andReturn();
        assertEquals(greeting, response.getContentAsString());
        assertEquals(1, stream.getActiveClientCount());
        stream.sendHeartbeat();
        assertEquals(1, stream.getActiveClientCount());
        stream.closeStreams();
        assertEquals(0, stream.getActiveClientCount());
    }

    @Test
    void expectedDisconnectsStayQuietButAnUnrelatedWriteFailureIsReported() {
        var logger = (Logger) LoggerFactory.getLogger(GlobalExceptionHandler.class);
        var events = new ListAppender<ILoggingEvent>();
        events.start();
        logger.addAppender(events);
        try {
            var handler = new GlobalExceptionHandler();
            var request = new MockHttpServletRequest("GET", "/api/stream");
            request.setDispatcherType(DispatcherType.ASYNC);
            var response = new MockHttpServletResponse();
            response.setContentType("text/event-stream");
            response.setCommitted(true);
            var abort = new IOException("OS socket abort");
            request.setAttribute(RequestDispatcher.ERROR_EXCEPTION, abort);
            assertNull(handler.handleIoException(abort, request, response));
            assertNull(handler.handleIoException(new AsyncRequestNotUsableException("closed"), request, response));
            assertNull(handler.handleIoException(new IOException("Connection reset by peer"), request, response));
            assertTrue(events.list.stream().noneMatch(e -> e.getLevel().isGreaterOrEqual(Level.WARN)));

            assertNull(handler.handleIoException(new IOException("application write failed"), request, response));
            assertEquals(1, events.list.stream().filter(e -> e.getLevel() == Level.ERROR
                    && e.getMessage().startsWith("SSE write failure")).count());
        } finally {
            logger.detachAppender(events);
            events.stop();
        }
    }

    @Test
    void drainsActiveClientsAndRejectsReconnectionsDuringShutdown() {
        var stream = new SseBroadcasterService();
        stream.registerClient(null);
        stream.registerClient(() -> true);
        assertEquals(2, stream.getActiveClientCount());
        stream.closeStreams();
        stream.registerClient(() -> true);
        assertEquals(0, stream.getActiveClientCount());
        stream.closeStreams();
    }
}
