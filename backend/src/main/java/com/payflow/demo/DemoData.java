package com.payflow.demo;

import com.payflow.common.Secrets;
import com.payflow.merchant.MerchantService;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Random;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Fills a development database with a demo merchant and 90 days of payments: scripts/demo-data.sh.
 *
 * <p>It writes the rows directly, because the normal services always use the current time. All rules
 * of the database still apply, so an unbalanced ledger transaction would be rejected here too.
 */
@Component
@ConditionalOnProperty("payflow.demo-data")
class DemoData implements ApplicationRunner {

    static final String EMAIL = "demo@payflow.example";
    static final String PASSWORD = "demo-password";

    private static final Logger log = LoggerFactory.getLogger(DemoData.class);
    private static final int DAYS = 90;
    private static final int[] PRICES = {19_900, 24_900, 49_900, 75_000, 99_900, 125_000, 149_900, 249_900, 499_900};

    private final MerchantService merchants;
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transaction;
    private final Clock clock;
    /** A fixed start value, so the numbers are the same every time. */
    private final Random random = new Random(42);

    DemoData(Environment environment, MerchantService merchants, JdbcTemplate jdbc, TransactionTemplate transaction,
            Clock clock) {
        if (!environment.acceptsProfiles(Profiles.of("dev"))) {
            throw new IllegalStateException("Demo data works only in development, with the Spring profile \"dev\"");
        }
        this.merchants = merchants;
        this.jdbc = jdbc;
        this.transaction = transaction;
        this.clock = clock;
    }

    @Override
    public void run(ApplicationArguments args) {
        if (merchants.emailIsTaken(EMAIL)) {
            log.info("Demo data is already there. Log in as {} with the password {}", EMAIL, PASSWORD);
            return;
        }
        transaction.executeWithoutResult(s -> create());
        log.info("Demo data created. Log in as {} with the password {}", EMAIL, PASSWORD);
    }

    private void create() {
        UUID merchantId = merchants.register("Chai Point Demo", EMAIL, PASSWORD).id();
        Rows rows = new Rows(merchantId);
        Instant today = clock.instant().truncatedTo(ChronoUnit.DAYS);
        for (int daysAgo = DAYS - 1; daysAgo >= 0; daysAgo--) {
            Instant day = today.minus(Duration.ofDays(daysAgo));
            // Slowly growing, with busier days every week
            int orders = 2 + (DAYS - daysAgo) / 18 + (daysAgo % 7 < 2 ? 3 : 0) + random.nextInt(3);
            for (int i = 0; i < orders; i++) {
                addOrder(rows, day.plus(Duration.ofSeconds(random.nextInt(86_400))));
            }
        }
        rows.save();
        jdbc.update("INSERT INTO api_keys (id, merchant_id, name, prefix, key_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)",
                UUID.randomUUID(), merchantId, "Website", "pf_test_demo00", Secrets.sha256(Secrets.randomToken()),
                time(today.minus(Duration.ofDays(DAYS))));
    }

    private void addOrder(Rows rows, Instant createdAt) {
        if (createdAt.isAfter(clock.instant().minus(Duration.ofHours(1)))) {
            return; // recent enough that the background jobs could still change it
        }
        long amount = PRICES[random.nextInt(PRICES.length)];
        int luck = random.nextInt(100);
        boolean paid = luck < 88;
        UUID order = rows.order(amount, paid ? "PAID" : "EXPIRED", createdAt);
        Instant attempt = createdAt.plusSeconds(20 + random.nextInt(300));
        if (luck >= 82 && luck < 95) { // a first attempt that was declined; some customers try again
            rows.payment(order, amount, false, attempt);
            attempt = attempt.plusSeconds(40);
        }
        if (paid) {
            UUID payment = rows.payment(order, amount, true, attempt);
            if (random.nextInt(100) < 6) {
                Instant refundedAt = attempt.plus(Duration.ofHours(2 + random.nextInt(60)));
                if (refundedAt.isBefore(clock.instant())) {
                    rows.refund(payment, random.nextBoolean() ? amount : amount / 2, refundedAt);
                }
            }
        }
    }

    private static OffsetDateTime time(Instant instant) {
        return instant.atOffset(ZoneOffset.UTC);
    }

    /** Collects rows and writes them in a few large batches. Ledger entries follow the time order. */
    private class Rows {

        private record Movement(Instant at, Object[] transaction, List<Object[]> entries) {
        }

        private final UUID merchantId;
        private final UUID bank = account("BANK_CLEARING", null);
        private final UUID fees = account("FEE_REVENUE", null);
        private final UUID payable;
        private final List<Object[]> orders = new ArrayList<>();
        private final List<Object[]> payments = new ArrayList<>();
        private final List<Object[]> refunds = new ArrayList<>();
        private final List<Object[]> bankOperations = new ArrayList<>();
        private final List<Object[]> events = new ArrayList<>();
        private final List<Movement> movements = new ArrayList<>();
        private int invoice = 1000;

        Rows(UUID merchantId) {
            this.merchantId = merchantId;
            this.payable = account("MERCHANT_PAYABLE", merchantId);
        }

        private UUID account(String type, UUID owner) {
            return jdbc.queryForObject("SELECT id FROM accounts WHERE type = ? AND merchant_id IS NOT DISTINCT FROM ?::uuid",
                    UUID.class, type, owner);
        }

        UUID order(long amount, String status, Instant at) {
            UUID id = UUID.randomUUID();
            orders.add(new Object[] {id, merchantId, amount, "INV-" + ++invoice, status, Secrets.randomToken(), time(at),
                    time(at.plus(Duration.ofMinutes(30)))});
            return id;
        }

        UUID payment(UUID order, long amount, boolean approved, Instant at) {
            UUID id = UUID.randomUUID();
            long fee = amount * 2 / 100;
            Instant done = at.plusSeconds(1);
            payments.add(new Object[] {id, order, merchantId, amount, fee, approved ? "SUCCEEDED" : "FAILED", time(at), time(done)});
            bankOperations.add(new Object[] {id, "CHARGE", amount, approved ? "APPROVED" : "DECLINED", time(at)});
            event(id, approved ? "payment.succeeded" : "payment.failed", done);
            if (approved) {
                UUID ledger = UUID.randomUUID();
                movements.add(new Movement(done, new Object[] {ledger, "PAYMENT", id, time(done)}, List.of(
                        new Object[] {ledger, bank, "DEBIT", amount},
                        new Object[] {ledger, payable, "CREDIT", amount - fee},
                        new Object[] {ledger, fees, "CREDIT", fee})));
            }
            return id;
        }

        void refund(UUID payment, long amount, Instant at) {
            UUID id = UUID.randomUUID();
            Instant done = at.plusSeconds(1);
            refunds.add(new Object[] {id, payment, merchantId, amount, "SUCCEEDED", time(at), time(done)});
            bankOperations.add(new Object[] {id, "REFUND", amount, "APPROVED", time(at)});
            event(payment, "refund.succeeded", done);
            UUID ledger = UUID.randomUUID();
            movements.add(new Movement(done, new Object[] {ledger, "REFUND", id, time(done)}, List.of(
                    new Object[] {ledger, payable, "DEBIT", amount},
                    new Object[] {ledger, bank, "CREDIT", amount})));
        }

        /** Already marked as sent, so demo events never go to a real webhook service. */
        private void event(UUID payment, String type, Instant at) {
            events.add(new Object[] {UUID.randomUUID(), merchantId, payment, type,
                    "{\"paymentId\":\"" + payment + "\",\"demo\":true}", time(at), time(at.plusSeconds(2))});
        }

        void save() {
            jdbc.batchUpdate("INSERT INTO orders (id, merchant_id, amount, currency, receipt, status, public_token, "
                    + "created_at, expires_at) VALUES (?, ?, ?, 'INR', ?, ?, ?, ?, ?)", orders);
            jdbc.batchUpdate("INSERT INTO payments (id, order_id, merchant_id, amount, fee, status, created_at, "
                    + "completed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", payments);
            jdbc.batchUpdate("INSERT INTO refunds (id, payment_id, merchant_id, amount, status, created_at, "
                    + "completed_at) VALUES (?, ?, ?, ?, ?, ?, ?)", refunds);
            jdbc.batchUpdate("INSERT INTO fake_bank.operations (reference, type, amount, result, created_at) "
                    + "VALUES (?, ?, ?, ?, ?)", bankOperations);
            jdbc.batchUpdate("INSERT INTO outbox_events (id, merchant_id, payment_id, type, payload, status, attempts, "
                    + "created_at, published_at) VALUES (?, ?, ?, ?, ?::jsonb, 'PUBLISHED', 1, ?, ?)", events);
            movements.sort(Comparator.comparing(Movement::at));
            jdbc.batchUpdate("INSERT INTO ledger_transactions (id, type, reference_id, created_at) VALUES (?, ?, ?, ?)",
                    movements.stream().map(Movement::transaction).toList());
            jdbc.batchUpdate("INSERT INTO ledger_entries (transaction_id, account_id, direction, amount) VALUES (?, ?, ?, ?)",
                    movements.stream().flatMap(m -> m.entries().stream()).toList());
        }
    }
}
