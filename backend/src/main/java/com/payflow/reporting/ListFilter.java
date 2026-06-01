package com.payflow.reporting;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.Objects;
import org.springframework.format.annotation.DateTimeFormat;

/**
 * What the user chose above a list. Everything is optional.
 *
 * @param from first day, in the user's time zone
 * @param to   last day, included
 * @param zone such as Asia/Kolkata. A day starts at a different moment in every time zone.
 */
record ListFilter(
        @Min(0) @Max(10_000) Integer page,
        @Min(1) @Max(100) Integer size,
        @Size(max = 100) @Pattern(regexp = "[^\\u0000]*") String q,
        @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
        @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
        ZoneId zone) {

    ListFilter {
        page = Objects.requireNonNullElse(page, 0);
        size = Objects.requireNonNullElse(size, 20);
        zone = Objects.requireNonNullElse(zone, ZoneId.of("UTC"));
        q = q == null || q.isBlank() ? null : q.strip();
    }

    OffsetDateTime start() {
        return from == null ? null : from.atStartOfDay(zone).toOffsetDateTime();
    }

    /** The first moment after the last day. */
    OffsetDateTime end() {
        return to == null ? null : to.plusDays(1).atStartOfDay(zone).toOffsetDateTime();
    }

    ListFilter withoutSearch() {
        return new ListFilter(page, size, null, from, to, zone);
    }

    ListFilter withPage(int newPage, int newSize) {
        return new ListFilter(newPage, newSize, q, from, to, zone);
    }
}
