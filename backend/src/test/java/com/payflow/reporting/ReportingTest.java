package com.payflow.reporting;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.payflow.IntegrationTest;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;

class ReportingTest extends IntegrationTest {

    /** Creates an order with a receipt, pays it, and moves the payment to the given moment. */
    private String payment(TestMerchant m, long amount, String receipt, String outcome, String createdAt)
            throws Exception {
        String json = receipt == null ? "null" : "\"" + receipt.replace("\"", "\\\"") + "\"";
        String order = mvc.perform(post("/api/v1/orders").header("X-Api-Key", m.apiKey())
                        .header("Idempotency-Key", UUID.randomUUID().toString()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amount\":" + amount + ",\"receipt\":" + json + "}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String id = JsonPath.read(pay(new TestOrder(JsonPath.read(order, "$.id"), JsonPath.read(order, "$.checkoutToken")),
                UUID.randomUUID().toString(), outcome).getContentAsString(), "$.id");
        jdbc.update("UPDATE payments SET created_at = ?::timestamptz WHERE id = ?::uuid", createdAt, id);
        return id;
    }

    private void refund(TestMerchant m, String paymentId, long amount) throws Exception {
        mvc.perform(post("/dashboard/payments/" + paymentId + "/refunds").with(m.login())
                        .header("Idempotency-Key", UUID.randomUUID().toString())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"amount\":" + amount + "}"))
                .andExpect(status().isCreated());
    }

    private ResultActions read(TestMerchant m, String path, Object... variables) throws Exception {
        return mvc.perform(get("/dashboard" + path, variables).with(m.login()));
    }

    private List<String> receipts(TestMerchant m, String query, Object... variables) throws Exception {
        return JsonPath.read(read(m, "/payments" + query, variables).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8), "$.items[*].receipt");
    }

    // ---- lists ----

    @Test
    void paymentsCanBeSearchedAndFiltered() throws Exception {
        TestMerchant m = newMerchant();
        String first = payment(m, 100, "INV-001", "SUCCESS", "2026-05-01T10:00:00Z");
        payment(m, 200, "inv-002 100%", "DECLINE", "2026-05-02T10:00:00Z");
        payment(m, 300, "Order_7", "SUCCESS", "2026-05-03T10:00:00Z");
        payment(m, 400, null, "TIMEOUT", "2026-05-04T10:00:00Z");

        assertThat(receipts(m, "")).containsExactly(null, "Order_7", "inv-002 100%", "INV-001");
        assertThat(receipts(m, "?q={q}", "inv")).containsExactly("inv-002 100%", "INV-001");
        assertThat(receipts(m, "?q={q}", "%")).as("% is ordinary text").containsExactly("inv-002 100%");
        assertThat(receipts(m, "?q={q}", "_")).containsExactly("Order_7");
        assertThat(receipts(m, "?q={q}", " " + first.substring(0, 8).toUpperCase() + " ")).containsExactly("INV-001");
        assertThat(receipts(m, "?q={q}", "' OR 1=1 --")).isEmpty();
        assertThat(receipts(m, "?status=FAILED")).containsExactly("inv-002 100%");
        assertThat(receipts(m, "?from=2026-05-02&to=2026-05-03")).containsExactly("Order_7", "inv-002 100%");
        assertThat(receipts(m, "?from=2026-05-02&status=SUCCEEDED&q=order")).containsExactly("Order_7");
    }

    @Test
    void datesFollowTheUsersTimeZone() throws Exception {
        TestMerchant m = newMerchant();
        payment(m, 100, "late evening UTC", "SUCCESS", "2026-05-01T20:00:00Z"); // 1:30 on 2 May in India
        assertThat(receipts(m, "?from=2026-05-02&to=2026-05-02&zone=Asia/Kolkata")).hasSize(1);
        assertThat(receipts(m, "?from=2026-05-02&to=2026-05-02&zone=UTC")).isEmpty();
        assertThat(receipts(m, "?from=2026-05-01&to=2026-05-01&zone=America/New_York")).hasSize(1);
    }

    @Test
    void listsArePagedByTheServerWithATotal() throws Exception {
        TestMerchant m = newMerchant();
        for (int i = 1; i <= 5; i++) {
            payment(m, i, "R" + i, "SUCCESS", "2026-05-0" + i + "T10:00:00Z");
        }
        read(m, "/payments?size=2&page=1").andExpect(jsonPath("$.items[0].receipt").value("R3"))
                .andExpect(jsonPath("$.items.length()").value(2))
                .andExpect(jsonPath("$.total").value(5)).andExpect(jsonPath("$.hasNext").value(true));
        read(m, "/payments?size=2&page=2").andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.hasNext").value(false));
    }

    @ParameterizedTest
    @ValueSource(strings = {"status=PAID", "from=yesterday", "from=2026-13-01", "zone=Mars/Base", "page=-1",
            "size=101", "q=%00"})
    void strangeFiltersAreRejected(String query) throws Exception {
        TestMerchant m = newMerchant();
        mvc.perform(get(URI.create("/dashboard/payments?" + query)).with(m.login()))
                .andExpect(status().isBadRequest());
    }

    @Test
    void ordersAndRefundsHaveFiltersToo() throws Exception {
        TestMerchant m = newMerchant();
        String payment = payment(m, 1_000, "INV-1", "SUCCESS", "2026-05-01T10:00:00Z");
        payment(m, 2_000, "INV-2", "DECLINE", "2026-05-01T10:00:00Z");
        refund(m, payment, 300);

        read(m, "/orders?status=PAID").andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].receipt").value("INV-1"));
        read(m, "/orders?q=inv-2").andExpect(jsonPath("$.items[0].status").value("CREATED"));
        read(m, "/refunds?q=inv-1").andExpect(jsonPath("$.items[0].amount").value(300))
                .andExpect(jsonPath("$.items[0].paymentId").value(payment));
        read(m, "/refunds?q=" + payment.substring(0, 13)).andExpect(jsonPath("$.total").value(1));
        read(m, "/refunds?status=FAILED").andExpect(jsonPath("$.total").value(0));
    }

    @Test
    void ledgerShowsEveryChangeWithTheBalanceAfterIt() throws Exception {
        TestMerchant m = newMerchant();
        String payment = payment(m, 10_000, null, "SUCCESS", "2026-05-01T10:00:00Z");
        refund(m, payment, 10_000);
        payment(m, 5_000, null, "SUCCESS", "2026-05-01T10:00:00Z");

        read(m, "/ledger").andExpect(jsonPath("$.total").value(3))
                .andExpect(jsonPath("$.items[2].change").value(9_800))
                .andExpect(jsonPath("$.items[2].balanceAfter").value(9_800))
                .andExpect(jsonPath("$.items[1].type").value("REFUND"))
                .andExpect(jsonPath("$.items[1].paymentId").value(payment))
                .andExpect(jsonPath("$.items[1].change").value(-10_000))
                .andExpect(jsonPath("$.items[1].balanceAfter").value(-200))
                .andExpect(jsonPath("$.items[0].balanceAfter").value(4_700));
        read(m, "/ledger?size=1").andExpect(jsonPath("$.items[0].balanceAfter").value(4_700));
    }

    // ---- overview ----

    @Test
    void overviewAddsUpTheChosenDays() throws Exception {
        TestMerchant m = newMerchant();
        String payment = payment(m, 10_000, null, "SUCCESS", "2026-05-01T20:00:00Z"); // 2 May in India
        payment(m, 5_000, null, "SUCCESS", "2026-05-03T10:00:00Z");
        payment(m, 7_000, null, "DECLINE", "2026-05-03T10:00:00Z");
        payment(m, 9_000, null, "SUCCESS", "2026-04-20T10:00:00Z"); // outside
        refund(m, payment, 1_500);
        jdbc.update("UPDATE refunds SET created_at = '2026-05-03T12:00:00Z' WHERE merchant_id = ?", m.id());

        read(m, "/overview?from=2026-05-01&to=2026-05-03&zone=Asia/Kolkata").andExpect(status().isOk())
                .andExpect(jsonPath("$.volume").value(15_000))
                .andExpect(jsonPath("$.succeeded").value(2)).andExpect(jsonPath("$.failed").value(1))
                .andExpect(jsonPath("$.refunded").value(1_500)).andExpect(jsonPath("$.refunds").value(1))
                .andExpect(jsonPath("$.days.length()").value(3))
                .andExpect(jsonPath("$.days[0].date").value("2026-05-01"))
                .andExpect(jsonPath("$.days[0].volume").value(0))
                .andExpect(jsonPath("$.days[1].volume").value(10_000))
                .andExpect(jsonPath("$.days[2].failed").value(1));
        // The clocks change on 29 March 2026 in Berlin, so that day has only 23 hours
        read(m, "/overview?from=2026-03-28&to=2026-03-30&zone=Europe/Berlin")
                .andExpect(jsonPath("$.days.length()").value(3));
    }

    @ParameterizedTest
    @ValueSource(strings = {"from=2026-05-02&to=2026-05-01", "from=2024-01-01&to=2026-01-01", "from=2026-05-01"})
    void overviewNeedsASensibleRange(String query) throws Exception {
        read(newMerchant(), "/overview?" + query).andExpect(status().isBadRequest());
    }

    // ---- one payment ----

    @Test
    void paymentDetailShowsTimelineLedgerRefundsAndWebhooks() throws Exception {
        TestMerchant m = newMerchant();
        String id = JsonPath.read(pay(newOrder(m, 10_000), "k", "SUCCESS").getContentAsString(), "$.id");
        refund(m, id, 4_000);

        String detail = read(m, "/payments/" + id + "/detail").andExpect(status().isOk())
                .andExpect(jsonPath("$.payment.refunded").value(4_000))
                .andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<String>>read(detail, "$.timeline[*].event")).containsExactly("ORDER_CREATED",
                "PAYMENT_STARTED", "PAYMENT_SUCCEEDED", "REFUND_STARTED", "REFUND_SUCCEEDED");
        assertThat(JsonPath.<List<String>>read(detail, "$.ledger[*].account")).containsExactly(
                "BANK_CLEARING", "MERCHANT_PAYABLE", "FEE_REVENUE", "MERCHANT_PAYABLE", "BANK_CLEARING");
        assertThat(JsonPath.<List<Integer>>read(detail, "$.ledger[*].amount"))
                .containsExactly(10_000, 9_800, 200, 4_000, 4_000);
        assertThat(JsonPath.<List<String>>read(detail, "$.webhooks[*].type"))
                .containsExactly("payment.succeeded", "refund.succeeded");
        assertThat(JsonPath.<List<String>>read(detail, "$.webhooks[*].status")).containsOnly("PENDING");
    }

    @Test
    void webhookInfoTellsHowToReceiveEvents() throws Exception {
        TestMerchant m = newMerchant();
        pay(newOrder(m, 100), "k", "DECLINE");
        read(m, "/webhooks").andExpect(jsonPath("$.publishing").value(false))
                .andExpect(jsonPath("$.tenantId").value(m.id().toString()))
                .andExpect(jsonPath("$.eventTypes.length()").value(3))
                .andExpect(jsonPath("$.recent[0].type").value("payment.failed"));
    }

    // ---- orders ----

    @Test
    void refundsAreShownOnOrdersWithoutChangingTheStoredStatus() throws Exception {
        TestMerchant m = newMerchant();
        refund(m, payment(m, 1_000, "FULL", "SUCCESS", "2026-05-01T10:00:00Z"), 1_000);
        refund(m, payment(m, 1_000, "PART", "SUCCESS", "2026-05-01T10:00:00Z"), 400);
        payment(m, 1_000, "NONE", "SUCCESS", "2026-05-01T10:00:00Z");
        payment(m, 1_000, "UNPAID", "DECLINE", "2026-05-01T10:00:00Z");

        read(m, "/orders?q=FULL").andExpect(jsonPath("$.items[0].refunded").value(1_000))
                .andExpect(jsonPath("$.items[0].status").value("PAID"));
        assertThat(JsonPath.<List<String>>read(read(m, "/orders?refunded=true").andReturn().getResponse()
                .getContentAsString(), "$.items[*].receipt")).containsExactlyInAnyOrder("FULL", "PART");
        read(m, "/orders?status=PAID&refunded=false").andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].receipt").value("NONE"));
        read(m, "/orders?refunded=maybe").andExpect(status().isBadRequest());
    }

    /** The bank declined or lost this refund, so the order is not "refunded". */
    @Test
    void onlySuccessfulRefundsCount() throws Exception {
        TestMerchant m = newMerchant();
        String id = payment(m, 1_000, "R", "SUCCESS", "2026-05-01T10:00:00Z");
        jdbc.update("INSERT INTO refunds (id, payment_id, merchant_id, amount, status, created_at, completed_at) VALUES "
                + "(gen_random_uuid(), ?::uuid, ?, 300, 'FAILED', now(), now()), "
                + "(gen_random_uuid(), ?::uuid, ?, 300, 'PENDING', now(), NULL)", id, m.id(), id, m.id());
        read(m, "/orders").andExpect(jsonPath("$.items[0].refunded").value(0));
        read(m, "/attention").andExpect(jsonPath("$.pendingRefunds").value(1));
    }

    @Test
    void orderDetailTellsTheWholeStoryOfAnOrder() throws Exception {
        TestMerchant m = newMerchant();
        TestOrder order = newOrder(m, 10_000);
        pay(order, "k1", "DECLINE");
        String paid = JsonPath.read(pay(order, "k2", "SUCCESS").getContentAsString(), "$.id");
        refund(m, paid, 4_000);
        jdbc.update("UPDATE outbox_events SET status = 'PUBLISHED', published_at = now() + interval '1 minute' "
                + "WHERE merchant_id = ? AND type = 'payment.succeeded'", m.id());

        String detail = read(m, "/orders/" + order.id() + "/detail").andExpect(status().isOk())
                .andExpect(jsonPath("$.order.refunded").value(4_000))
                .andExpect(jsonPath("$.payments[0].id").value(paid))
                .andExpect(jsonPath("$.payments[1].status").value("FAILED"))
                .andReturn().getResponse().getContentAsString();
        assertThat(JsonPath.<List<String>>read(detail, "$.timeline[*].event")).containsExactly("ORDER_CREATED",
                "PAYMENT_STARTED", "PAYMENT_FAILED", "PAYMENT_STARTED", "PAYMENT_SUCCEEDED",
                "REFUND_STARTED", "REFUND_SUCCEEDED", "WEBHOOK_SENT");
        assertThat(JsonPath.<String>read(detail, "$.timeline[7].detail")).isEqualTo("payment.succeeded");
        assertThat(JsonPath.<List<Integer>>read(detail, "$.ledger[?(@.direction == 'DEBIT')].amount"))
                .containsExactly(10_000, 4_000);
        assertThat(JsonPath.<List<Integer>>read(detail, "$.ledger[?(@.direction == 'CREDIT')].amount"))
                .containsExactly(9_800, 200, 4_000);

        TestOrder unpaid = newOrder(m, 500);
        read(m, "/orders/" + unpaid.id() + "/detail").andExpect(jsonPath("$.payments.length()").value(0))
                .andExpect(jsonPath("$.ledger.length()").value(0)).andExpect(jsonPath("$.timeline.length()").value(1));
    }

    // ---- attention ----

    @Test
    void attentionCountsWhatIsUnfinishedOrRetrying() throws Exception {
        TestMerchant m = newMerchant();
        read(m, "/attention").andExpect(jsonPath("$.processingPayments").value(0))
                .andExpect(jsonPath("$.nextAttemptAt").isEmpty()).andExpect(jsonPath("$.ledgerBalanced").value(true));

        payment(m, 100, null, "TIMEOUT", "2026-05-01T10:00:00Z");
        for (int i = 0; i < 3; i++) {
            payment(m, 100, null, "SUCCESS", "2026-05-01T10:00:00Z");
        }
        List<UUID> events = jdbc.queryForList("SELECT id FROM outbox_events WHERE merchant_id = ?", UUID.class, m.id());
        jdbc.update("UPDATE outbox_events SET attempts = 2, last_error = 'Hookline answered 503', "
                + "available_at = '2026-05-01T10:00:40Z' WHERE id = ?", events.get(0));
        jdbc.update("UPDATE outbox_events SET status = 'FAILED', last_error = 'x' WHERE id = ?", events.get(1));

        String answer = read(m, "/attention").andExpect(jsonPath("$.processingPayments").value(1))
                .andExpect(jsonPath("$.retryingWebhooks").value(1))
                .andExpect(jsonPath("$.nextAttemptAt").value("2026-05-01T10:00:40Z"))
                .andExpect(jsonPath("$.failedWebhooks").value(1))
                .andExpect(jsonPath("$.ledgerBalanced").value(true))
                .andReturn().getResponse().getContentAsString();
        assertThat(answer).as("internal errors stay internal").doesNotContain("503");
    }

    // ---- CSV ----

    @Test
    void csvUsesTheFiltersAndCannotRunFormulas() throws Exception {
        TestMerchant m = newMerchant();
        payment(m, 125_050, "=HYPERLINK(\"http://evil.example\")", "SUCCESS", "2026-05-01T20:00:00Z");
        payment(m, 5, "चाय, large", "SUCCESS", "2026-05-02T10:00:00Z");
        payment(m, 100, "hidden", "DECLINE", "2026-05-02T10:00:00Z");

        String csv = read(m, "/payments/export?status=SUCCEEDED&zone=Asia/Kolkata").andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", "attachment; filename=\"payflow-payments.csv\""))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);

        String[] lines = csv.split("\r\n");
        assertThat(lines).hasSize(3);
        assertThat(lines[0]).startsWith("\uFEFFPayment ID,Order ID,Receipt");
        assertThat(lines[1]).contains(",\"चाय, large\",SUCCEEDED,0.05,0.00,0.00,");
        assertThat(lines[2]).contains(",\"'=HYPERLINK(\"\"http://evil.example\"\")\",SUCCEEDED,1250.50,25.01,0.00,")
                .contains("2026-05-02 01:30:00 +05:30");
    }

    // ---- merchants stay separate ----

    @Test
    void merchantCannotSeeAnythingOfAnotherMerchant() throws Exception {
        TestMerchant a = newMerchant();
        TestMerchant b = newMerchant();
        String id = payment(a, 10_000, "SECRET-A", "SUCCESS", "2026-05-01T10:00:00Z");
        refund(a, id, 100);

        for (String list : List.of("/payments", "/orders", "/refunds", "/ledger", "/payments?q=SECRET", "/orders?q=SECRET",
                "/refunds?q=" + id)) {
            read(b, list).andExpect(status().isOk()).andExpect(jsonPath("$.total").value(0));
        }
        read(b, "/payments/" + id + "/detail").andExpect(status().isNotFound());
        String orderId = jdbc.queryForObject("SELECT order_id FROM payments WHERE id = ?::uuid", String.class, id);
        read(b, "/orders/" + orderId + "/detail").andExpect(status().isNotFound());
        read(a, "/orders/" + orderId + "/detail").andExpect(status().isOk());
        payment(a, 100, null, "TIMEOUT", "2026-05-01T10:00:00Z");
        read(b, "/attention").andExpect(jsonPath("$.processingPayments").value(0));
        read(b, "/webhooks").andExpect(jsonPath("$.recent.length()").value(0));
        read(b, "/overview?from=2026-05-01&to=2026-05-01").andExpect(jsonPath("$.volume").value(0));
        assertThat(read(b, "/payments/export").andReturn().getResponse().getContentAsString())
                .doesNotContain("SECRET-A", id);
    }

    @Test
    void merchantCanChangeOnlyItsOwnName() throws Exception {
        TestMerchant a = newMerchant();
        TestMerchant b = newMerchant();
        mvc.perform(patch("/dashboard/me").with(a.login()).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"businessName\":\"  New Name \"}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.businessName").value("New Name"));
        mvc.perform(patch("/dashboard/me").with(a.login()).contentType(MediaType.APPLICATION_JSON)
                .content("{\"businessName\":\" \"}")).andExpect(status().isBadRequest());
        read(a, "/me").andExpect(jsonPath("$.businessName").value("New Name"));
        read(b, "/me").andExpect(jsonPath("$.businessName").value("Test Shop"));
    }
}
