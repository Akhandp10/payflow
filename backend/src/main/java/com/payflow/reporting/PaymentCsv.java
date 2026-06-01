package com.payflow.reporting;

import com.payflow.reporting.Reports.PaymentRow;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/** Writes payments as a CSV file for a spreadsheet. */
final class PaymentCsv {

    private static final String HEADER =
            "Payment ID,Order ID,Receipt,Status,Amount (INR),Fee (INR),Refunded (INR),Created,Completed";
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss xxx");
    /** Tells Excel that the file is UTF-8, so names in Indian scripts are shown correctly. */
    private static final String UTF8_MARK = "\uFEFF";

    private PaymentCsv() {
    }

    static String write(List<PaymentRow> payments, ZoneId zone) {
        return Stream.concat(Stream.of(HEADER), payments.stream().map(p -> line(p, zone)))
                .collect(Collectors.joining("\r\n", UTF8_MARK, "\r\n"));
    }

    private static String line(PaymentRow p, ZoneId zone) {
        return String.join(",", p.id().toString(), p.orderId().toString(), text(p.receipt()), p.status().name(),
                rupees(p.amount()), rupees(p.fee()), rupees(p.refunded()),
                time(p.createdAt(), zone), time(p.completedAt(), zone));
    }

    /**
     * Receipts are written by the merchant's own systems. A spreadsheet would run a cell that starts
     * with one of these characters as a formula, so a quote in front turns it into plain text.
     */
    private static String text(String value) {
        if (value == null) {
            return "";
        }
        String safe = !value.isEmpty() && "=+-@\t\r".indexOf(value.charAt(0)) >= 0 ? "'" + value : value;
        return "\"" + safe.replace("\"", "\"\"") + "\"";
    }

    /** Moves the decimal point of a whole number, so nothing is ever rounded. */
    private static String rupees(long paise) {
        return BigDecimal.valueOf(paise, 2).toPlainString();
    }

    private static String time(Instant instant, ZoneId zone) {
        return instant == null ? "" : TIME.format(instant.atZone(zone));
    }
}
