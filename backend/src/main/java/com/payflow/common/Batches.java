package com.payflow.common;

import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;
import java.util.function.Function;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/** Lets a background job walk through many rows without loading them all at once. */
public final class Batches {

    private static final Logger log = LoggerFactory.getLogger(Batches.class);
    private static final UUID BEFORE_ALL = new UUID(0, 0);

    private Batches() {
    }

    /**
     * Visits every item once, in order of ID. An item that fails is logged and skipped, so it
     * cannot block the others. The next run tries it again.
     *
     * @param findAfter returns the next items whose ID comes after the given one
     */
    public static <T> void forEach(Function<UUID, List<T>> findAfter, Function<T, UUID> id, Consumer<T> action) {
        List<T> batch = findAfter.apply(BEFORE_ALL);
        while (!batch.isEmpty()) {
            for (T item : batch) {
                try {
                    action.accept(item);
                } catch (RuntimeException e) {
                    log.error("Background job failed for {}", id.apply(item), e);
                }
            }
            batch = findAfter.apply(id.apply(batch.getLast()));
        }
    }
}
