package io.sentineliq.application.pipeline;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.sentineliq.api.dto.EventEnvelopeDto;
import jakarta.validation.Validator;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.kafka.annotation.KafkaListener;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.springframework.kafka.listener.DefaultErrorHandler;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.backoff.FixedBackOff;

@Component
@ConditionalOnProperty(name = "sentineliq.kafka.enabled", havingValue = "true")
public class RawEventConsumer {
    private final ObjectMapper mapper;
    private final Validator validator;
    private final EventOutbox outbox;

    public RawEventConsumer(ObjectMapper mapper, Validator validator, EventOutbox outbox) {
        this.mapper = mapper;
        this.validator = validator;
        this.outbox = outbox;
    }

    @Bean
    static DefaultErrorHandler rawListenerErrorHandler() {
        return new DefaultErrorHandler(new FixedBackOff(1000, FixedBackOff.UNLIMITED_ATTEMPTS));
    }

    @Transactional
    @KafkaListener(topics = "${sentineliq.kafka.topics.raw}")
    public void consume(ConsumerRecord<String, String> record) {
        String payload = record.value();
        EventEnvelopeDto event;
        try {
            event = payload == null ? null : mapper.readValue(payload, EventEnvelopeDto.class);
        } catch (JsonProcessingException malformed) {
            outbox.quarantine(deliveryId(record), null, mapper.valueToTree(payload), "Malformed raw event JSON");
            return;
        }
        if (event == null || !validator.validate(event).isEmpty()) {
            outbox.quarantine(deliveryId(record), event == null ? null : event.getEventId(), mapper.valueToTree(payload),
                    "Invalid raw event envelope");
            return;
        }
        outbox.receiveRaw(event.getEventId(), event.getService(), payload);
    }

    private static String deliveryId(ConsumerRecord<String, String> record) {
        String position = record.topic() + ":" + record.partition() + ":" + record.offset();
        return "kafka-" + java.util.UUID.nameUUIDFromBytes(position.getBytes(java.nio.charset.StandardCharsets.UTF_8));
    }
}
