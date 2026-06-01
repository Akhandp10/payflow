package com.payflow.demo;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.payflow.IntegrationTest;
import com.payflow.ledger.Account;
import com.payflow.ledger.LedgerService;
import com.payflow.merchant.MerchantService;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.transaction.support.TransactionTemplate;

class DemoDataTest extends IntegrationTest {

    @Autowired
    MerchantService merchants;

    @Autowired
    TransactionTemplate transaction;

    @Autowired
    LedgerService ledger;

    @Autowired
    Clock clock;

    @Autowired
    ObjectProvider<DemoData> bean;

    private DemoData demo(String... profiles) {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles(profiles);
        return new DemoData(environment, merchants, jdbc, transaction, clock);
    }

    @Test
    void worksOnlyInDevelopment() {
        assertThat(bean.getIfAvailable()).as("not even loaded normally").isNull();
        assertThatThrownBy(() -> demo()).hasMessageContaining("only in development");
        assertThatThrownBy(() -> demo("prod")).hasMessageContaining("only in development");
    }

    /** Uses the same checks as the load tests, for the demo merchant only. */
    @Test
    void createsConsistentDataOnce() throws Exception {
        demo("dev").run(null);
        demo("dev").run(null);

        UUID id = merchants.findByPassword(DemoData.EMAIL, DemoData.PASSWORD).orElseThrow();
        long payments = jdbc.queryForObject("SELECT count(*) FROM payments WHERE merchant_id = ?", Long.class, id);
        assertThat(payments).isBetween(300L, 1_000L);
        Long expected = jdbc.queryForObject("""
                SELECT (SELECT sum(amount - fee) FROM payments WHERE merchant_id = ? AND status = 'SUCCEEDED')
                     - (SELECT sum(amount) FROM refunds WHERE merchant_id = ? AND status = 'SUCCEEDED')""",
                Long.class, id, id);
        assertThat(ledger.balance(Account.merchantPayable(id))).isEqualTo(expected).isPositive();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM orders o WHERE merchant_id = ? AND (status = 'PAID') <> "
                + "EXISTS (SELECT 1 FROM payments p WHERE p.order_id = o.id AND p.status = 'SUCCEEDED')", Long.class, id))
                .isZero();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM outbox_events WHERE merchant_id = ? AND status = 'PENDING'",
                Long.class, id)).isZero();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM payments WHERE merchant_id = ? AND created_at > now()",
                Long.class, id)).isZero();
        assertThat(Files.exists(Path.of("../scripts/demo-data.sh"))).isTrue();
    }
}
