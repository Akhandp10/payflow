package com.payflow.outbox;

/** Hands an event to whoever delivers it to merchants. */
interface EventPublisher {

    /** Returns normally only if the event was accepted. Any exception means "try again later". */
    void publish(OutboxEvent event);
}
